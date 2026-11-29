/** Powers that change scoring or the turn flow rather than just moving resources. */
import { getBird } from "../../cardLookup";
import { HabitatTypes, type HabitatType } from "../../types";
import { ask } from "../engine";
import { A, allRefs, birdAt, chooseCards, deckToHand, drawBonusCards, moveBird, neighbors, turnFlags } from "../ops";
import { birdName, canLive, hasRoom, slotsUsed, spanOf } from "../rules";
import { log, me, S, self, type Ctx, type Effect } from "./lib";
import { YELLOW } from "./yellow";

/** "Move it with the action cube to another habitat and continue your turn in the new habitat." */
const moveWithCube: Effect = function* (c) {
  const ref = self(c);
  if (!ref) return false;
  const pl = me(c);
  if (ref.index !== pl.habitats[ref.habitat].birds.length - 1) return false;
  const card = getBird(c.birdId);
  const span = spanOf(pl.habitats[ref.habitat].birds[ref.index]);
  const options = HabitatTypes.filter((h) => h !== ref.habitat && canLive(card, h) && hasRoom(pl, h, span));
  if (!options.length) return false;
  const h = yield* ask<HabitatType | null>(c.p, {
    kind: "habitat",
    text: `Move ${card["Common name"]} (with the action cube) to another habitat?`,
    options,
    birdId: c.birdId,
    optional: true,
    skipLabel: "Stay",
  });
  if (!h) return false;
  moveBird(c.g, c.p, ref, h);
  turnFlags.redirect = h;
  return true;
};

/** "If this bird has no birds to the right of it, you may move it (only the card) to a neighbour's mat. If you do, draw 3." */
const moveToNeighbor =
  (side: "left" | "right"): Effect =>
  function* (c) {
    const ref = self(c);
    if (!ref) return false;
    const pl = me(c);
    if (ref.index !== pl.habitats[ref.habitat].birds.length - 1) return false;
    const target = neighbors(S(c), c.p)[side];
    if (target === c.p) return false;
    const tp = S(c).players[target];
    const card = getBird(c.birdId);
    const options = HabitatTypes.filter((h) => canLive(card, h) && hasRoom(tp, h, spanOf(pl.habitats[ref.habitat].birds[ref.index])));
    if (!options.length) return false;
    const h = yield* ask<HabitatType | null>(c.p, {
      kind: "habitat",
      text: `Move ${card["Common name"]} to ${tp.name}'s player mat? Choose the habitat.`,
      options,
      birdId: c.birdId,
      optional: true,
      skipLabel: "Keep it",
    });
    if (!h) return false;
    const [bird] = pl.habitats[ref.habitat].birds.splice(ref.index, 1);
    // Only the card moves: eggs, cached food and tucked cards stay behind (discarded).
    const col = tp.habitats[h].birds.length;
    tp.habitats[h].birds.push({
      id: bird.id,
      eggsLaid: 0,
      tuckedCardIds: [],
      cachedFood: { invertebrate: 0, seed: 0, fish: 0, fruit: 0, rodent: 0, nectar: 0 },
      ...(bird.span ? { span: bird.span } : {}),
    });
    c.g.emit({ t: "card", kind: "bird", cardId: bird.id, faceUp: true, from: A.slot(c.p, ref.habitat, ref.index), to: A.slot(target, h, col) });
    log(c, `${me(c).name} moved ${birdName(bird.id)} to ${tp.name}'s ${h}.`);
    deckToHand(c.g, c.p, 3);
    return true;
  };

/** Copy one of a neighbour's bonus cards (scored at game end as if it were yours). */
const copyBonus =
  (side: "left" | "right"): Effect =>
  function* (c) {
    const target = neighbors(S(c), c.p)[side];
    if (target === c.p) return false;
    const cards = S(c).players[target].bonusHand;
    if (!cards.length) return false;
    const [pick] = yield* chooseCards(c.p, `Copy one of ${S(c).players[target].name}'s bonus cards`, "bonus", [...cards], 1, 1);
    const pl = me(c);
    pl.copiedBonus = [...(pl.copiedBonus ?? []), pick];
    return true;
  };

const copyYellow: Effect = function* (c) {
  const s = S(c);
  const { left, right } = neighbors(s, c.p);
  const ids = [...new Set([c.p, left, right])].flatMap((p) => allRefs(s.players[p]).map((r) => birdAt(s.players[p], r).id));
  const options = ids.filter((id) => id !== c.birdId && getBird(id).Color === "yellow" && YELLOW[getBird(id)["Power text"] ?? ""]);
  if (!options.length) return false;
  const [pick] = yield* chooseCards(c.p, "Copy which game-end power?", "bird", options, 1, 1);
  log(c, `${birdName(c.birdId)} copies ${birdName(pick)}.`);
  return yield* YELLOW[getBird(pick)["Power text"]!](c);
};

const revealBonus: Effect = function* (c: Ctx) {
  const drawn = drawBonusCards(c.g, 2);
  if (!drawn.length) return false;
  const [keep] = yield* chooseCards(c.p, "Keep 1 bonus card (the other is revealed for everyone)", "bonus", drawn, 1, 1);
  me(c).bonusHand.push(keep);
  const other = drawn.find((x) => x !== keep);
  if (other != null) S(c).sharedBonus = [...(S(c).sharedBonus ?? []), other];
  return true;
};

/** Scored in scoring.ts; nothing happens at round end. */
const scoringOnly: Effect = function* () {
  return false;
};

export const EXTRA_BROWN: Record<string, Effect> = {
  "If this is the rightmost bird in its habitat, move it with the action cube to another habitat and continue your turn in the new habitat.": moveWithCube,
  "If this bird has no birds to the right of it, you may move it (only the card) to the player mat of the player on your left (you choose its habitat). If you do, draw 3 [card].":
    moveToNeighbor("left"),
  "If this bird has no birds to the right of it, you may move it (only the card) to the player mat of the player on your right (you choose its habitat). If you do, draw 3 [card].":
    moveToNeighbor("right"),
};

export const EXTRA_TEAL: Record<string, Effect> = {
  "This bird counts double toward the end-of-round goal, if it qualifies for the goal.": scoringOnly,
};

export const EXTRA_YELLOW: Record<string, Effect> = {
  "Copy one bonus card of the player on your left, as if it were your own (score it based on your own birds).": copyBonus("left"),
  "Copy one bonus card of the player on your right, as if it were your own (score it based on your own birds).": copyBonus("right"),
  "Copy a “Game End” (yellow) power of another one of your birds or a neighbor’s bird.": copyYellow,
};

/** Handled while the bird is played (see playBird in ops.ts); nothing happens afterwards. */
const handledWhenPlayed: Effect = function* () {
  return false;
};

/** Daurian Jackdaw: take this round's goal tile; nobody scores it; later rounds get 1 more turn. */
const cacheGoalTile: Effect = function* (c) {
  const s = S(c);
  const ref = self(c);
  if (!ref || s.goalCancelled?.[s.round]) return false;
  s.goalCancelled = [...(s.goalCancelled ?? [false, false, false, false])];
  s.goalCancelled[s.round] = true;
  s.bonusTurns = (s.bonusTurns ?? 0) + 1;
  const bird = birdAt(me(c), ref);
  bird.goalTiles = (bird.goalTiles ?? 0) + 1;
  c.g.emit({ t: "card", kind: "bonus", faceUp: false, from: [`goal:${s.round}`], to: A.slot(c.p, ref.habitat, ref.index) });
  log(c, `${me(c).name} cached this round's goal tile. No goal is scored this round, and later rounds have 1 more turn.`);
  return true;
};

/** Rufous Hornero: an egg on the first empty slot of each habitat counts toward that slot's egg cost. */
const slotEggs: Effect = function* (c) {
  const pl = me(c);
  let any = false;
  for (const h of HabitatTypes) {
    const col = slotsUsed(pl, h);
    if (col >= 5) continue;
    pl.habitats[h].slotEgg = col;
    c.g.emit({ t: "egg", from: A.eggBank, to: A.slot(c.p, h, pl.habitats[h].birds.length) });
    any = true;
  }
  return any;
};

export const EXTRA_WHITE: Record<string, Effect> = {
  "Draw 2 new bonus cards. Keep 1 and reveal the other. All players score the revealed bonus card at game end.": revealBonus,
  "Instead of paying any costs, you may play this bird on top of another bird on your player mat. Discard any eggs and food from that bird. It becomes a tucked card.":
    handledWhenPlayed,
  "For each [rodent] in this bird's cost, you may pay 1 [card] from your hand instead. If you do, tuck the paid [card] behind this card.": handledWhenPlayed,
  "Discard a bird from your [forest] and put this bird in its place (do not pay an egg cost). If you do, lay 4 [egg] on this bird and gain 2 [fruit] from the supply.":
    handledWhenPlayed,
  "Place this bird sideways, so that it covers 2 [forest] spaces. Pay the lower egg cost.": handledWhenPlayed,
  "Place this bird sideways, so that it covers 2 [grassland] spaces. Pay the lower egg cost.": handledWhenPlayed,
  "Place this bird sideways, so that it covers 2 [wetland] spaces. Pay the lower egg cost.": handledWhenPlayed,
  "Cache this round’s goal tile on this bird (score it as 1 cached food). Players score no goal at the end of this round; following rounds have 1 more turn than otherwise.":
    cacheGoalTile,
  "Place 1 [egg] on the first empty slot in each habitat. When you play a bird on each slot, discard the egg there and count it toward the bird’s egg cost.":
    slotEggs,
};

export const EXTRA_YELLOW_SCORING: Record<string, Effect> = {
  "For each bonus card you score for which this bird qualifies, it counts double.": handledWhenPlayed,
};

