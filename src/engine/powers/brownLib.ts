/** Helpers used mostly by brown powers. */
import { getBird, getHummingbird } from "../../cardLookup";
import { FoodTypes, HabitatTypes, type FoodType, type HabitatType, type HummingbirdGroup } from "../../types";
import { ask, type Flow } from "../engine";
import {
  A,
  allRefs,
  birdAt,
  cacheFood,
  cardAt,
  chooseCards,
  choosePlayer,
  discardBird,
  drawFromBirdDeck,
  gainFood,
  moveBird,
  neighbors,
  refillTray,
  resetTray,
  hummingbirdAction,
  hummingbirdActionAnywhere,
  playBird,
  removeFromHand,
  seats,
  takeDie,
  tuckCard,
  yesNo,
} from "../ops";
import { nextFloat } from "../rng";
import { birdName, canLive, DIE_FACE_FOODS, FOOD_LABEL, hasRoom, spanOf } from "../rules";
import type { BirdRef } from "../types";
import { cacheSupply, chooseOption, count, drawAny, drawToSet, F, gainFeeder, keepInHand, layOnSelf, log, me, others, S, self, tuckSpecific, when, discardAll, type CardPred, type Ctx, type Effect, type FoodSpec } from "./lib";
import { activateBrownFn } from "./shared";

export function rand(c: Ctx): number {
  c.g.reveal();
  return nextFloat(S(c).rng);
}

// ── "Roll any N dice": the player picks real dice (outside or in the birdfeeder) ──

function findDie(c: Ctx, id: number) {
  const s = S(c);
  return s.feederDice.find((d) => d.id === id) ?? s.takenDice.find((d) => d.id === id);
}

/** Choose n dice from all 5 (outside the feeder or in it). */
export function* chooseDice(c: Ctx, n: number): Flow<number[]> {
  const s = S(c);
  const all = [...s.takenDice, ...s.feederDice].map((d) => d.id);
  if (n >= all.length) return all;
  const chosen: number[] = [];
  for (let i = 0; i < n; i++) {
    const options = all.filter((id) => !chosen.includes(id));
    const id = (yield* ask<number>(c.p, { kind: "die", text: `Choose a die to roll (${i + 1}/${n})`, options }))!;
    chosen.push(id);
  }
  return chosen;
}

/** Roll the given dice for real (their faces change). Returns the foods each shows. */
export function rollDiceIds(c: Ctx, ids: number[]): FoodType[][] {
  const out: FoodType[][] = [];
  for (const id of ids) {
    const d = findDie(c, id);
    if (!d) continue;
    d.currentFace = d.possibleFaces[Math.floor(rand(c) * d.possibleFaces.length)];
    out.push(DIE_FACE_FOODS[d.currentFace]);
  }
  log(c, `Rolled ${out.map((f) => f.join("/")).join(", ") || "nothing"}.`);
  return out;
}

/** Dice rolled from the birdfeeder are taken out of it afterwards. */
export function takeOutOfFeeder(c: Ctx, ids: number[]) {
  for (const id of ids) takeDie(c.g, id);
}

/** Choose n dice, roll them, and take any birdfeeder dice out. */
export function* rollAny(c: Ctx, n: number): Flow<FoodType[][]> {
  const ids = yield* chooseDice(c, n);
  const res = rollDiceIds(c, ids);
  takeOutOfFeeder(c, ids);
  return res;
}

/** Choose 1 die and roll it `times` times (stops early if `until` matches). */
export function* rollOneDie(c: Ctx, times: number, until?: (foods: FoodType[]) => boolean): Flow<FoodType[][]> {
  if (times <= 0) return [];
  const [id] = yield* chooseDice(c, 1);
  const res: FoodType[][] = [];
  for (let i = 0; i < times; i++) {
    const [r] = rollDiceIds(c, [id]);
    if (!r) break;
    res.push(r);
    if (until?.(r)) break;
  }
  takeOutOfFeeder(c, [id]);
  return res;
}

/** The food on the face opposite the current one (faces are stored in pairs: i and i+3). */
export function oppositeFoods(c: Ctx, id: number): FoodType[] {
  const d = findDie(c, id);
  if (!d) return [];
  const i = d.possibleFaces.indexOf(d.currentFace);
  return DIE_FACE_FOODS[d.possibleFaces[(i + 3) % d.possibleFaces.length]];
}

/** Take a face-up tray card matching a predicate (optionally reset/refill the tray first). */
export const trayPick =
  (pred: CardPred, opts: { mayResetOrRefill?: boolean; tuck?: boolean; text?: string } = {}): Effect =>
  function* (c) {
    if (opts.mayResetOrRefill) {
      const s0 = S(c);
      const canRefill = s0.birdTray.some((x) => x == null) && s0.birdDeck.length + s0.birdDiscard.length > 0;
      const choice = yield* chooseOption(c.p, "Before taking a card:", [
        { value: "none", label: "Use the tray as it is" },
        ...(canRefill ? [{ value: "refill", label: "Refill the tray" }] : []),
        { value: "reset", label: "Reset the tray" },
      ]);
      if (choice === "refill") refillTray(c.g);
      if (choice === "reset") resetTray(c.g);
    }
    const s = S(c);
    const options = s.birdTray.map((id, i) => (id != null && pred(getBird(id)) ? i : -1)).filter((i) => i >= 0);
    if (!options.length) return false;
    const i = yield* ask<number>(c.p, { kind: "draw", text: opts.text ?? "Take a highlighted card from the tray", options, remaining: 1 });
    const id = s.birdTray[i]!;
    s.birdTray[i] = null;
    if (opts.tuck) {
      const ref = self(c);
      if (!ref) return false;
      tuckCard(c.g, c.p, ref, id, A.tray(i));
    } else {
      me(c).birdHand.push(id);
      c.g.emit({ t: "card", kind: "bird", cardId: id, faceUp: true, from: A.tray(i), to: A.hand(c.p) });
    }
    log(c, `${me(c).name} took ${birdName(id)} from the tray.`);
    return true;
  };

/** Steal 1 food of a type from another player; they gain 1 die from the feeder. */
export const steal =
  (food: FoodType | "wild", cacheHere: boolean): Effect =>
  function* (c) {
    const s = S(c);
    const opts = others(c).filter((o) =>
      food === "wild" ? Object.values(s.players[o].food).some((x) => x > 0) : s.players[o].food[food] > 0,
    );
    if (!opts.length) return false;
    const victim = yield* choosePlayer(c.g, c.p, `Steal from whom?`, opts);
    const vp = s.players[victim];
    let f: FoodType;
    if (food === "wild") {
      const types = (Object.keys(vp.food) as FoodType[]).filter((k) => vp.food[k] > 0);
      f = (yield* ask<FoodType>(c.p, { kind: "food", text: "Steal which food?", options: types }))!;
    } else f = food;
    vp.food[f]--;
    const ref = self(c);
    if (cacheHere && ref) {
      me(c).food[f]++;
      cacheFood(c.g, c.p, ref, f, 1, false);
    } else gainFood(c.g, c.p, f, 1, A.supply(victim, f));
    log(c, `${me(c).name} stole 1 ${FOOD_LABEL[f]} from ${vp.name}.`);
    yield* gainFeeder("any", 1)({ ...c, p: victim });
    return true;
  };

export type Who = "left" | "right" | "leftOrRight" | "another";
export function playersFor(c: Ctx, who: Who): number[] {
  const { left, right } = neighbors(S(c), c.p);
  if (who === "left") return [left].filter((x) => x !== c.p);
  if (who === "right") return [right].filter((x) => x !== c.p);
  if (who === "leftOrRight") return [...new Set([left, right])].filter((x) => x !== c.p);
  return others(c);
}
export const someoneHas = (who: Who, food: FoodType) => (c: Ctx) => playersFor(c, who).some((p) => S(c).players[p].food[food] > 0);

/**
 * Push-your-luck: roll `dice` dice up to 3 times; each time any shows one of `foods`, cache 1 here.
 * If a roll misses, stop and return everything cached this turn.
 */
export const pushYourLuck =
  (dice: number | ((c: Ctx) => number), foods: FoodType[], rolls = 3): Effect =>
  function* (c) {
    const ref = self(c);
    if (!ref) return false;
    const n = typeof dice === "number" ? dice : dice(c);
    const ids = yield* chooseDice(c, n);
    const got: FoodType[] = [];
    for (let i = 0; i < rolls; i++) {
      if (i > 0 && !(yield* yesNo(c.p, `You have ${got.length} cached this turn. Roll again?`, "Roll again", "Stop"))) break;
      const res = rollDiceIds(c, ids);
      const hit = res.flat().find((f) => foods.includes(f));
      if (!hit) {
        log(c, "Missed — returning the food cached this turn.");
        const b = birdAt(me(c), ref);
        for (const f of got) b.cachedFood[f] = Math.max(0, b.cachedFood[f] - 1);
        takeOutOfFeeder(c, ids);
        return false;
      }
      cacheFood(c.g, c.p, ref, hit, 1, true);
      got.push(hit);
    }
    takeOutOfFeeder(c, ids);
    return got.length > 0;
  };

/** "If this bird is to the right of all other birds in its habitat, move it to another habitat." */
export const moveIfRightmost: Effect = function* (c) {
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
    text: `Move ${card["Common name"]} to another habitat?`,
    options,
    birdId: c.birdId,
    optional: true,
    skipLabel: "Stay",
  });
  if (!h) return false;
  moveBird(c.g, c.p, ref, h);
  return true;
};

/** Copy a brown power from a set of birds (runs it as if it were printed on this bird). */
export const copyBrown =
  (sources: (c: Ctx) => number[], registry: () => Record<string, Effect>): Effect =>
  function* (c) {
    const reg = registry();
    const opts = sources(c).filter((id) => id !== c.birdId && getBird(id).Color === "brown" && reg[getBird(id)["Power text"] ?? ""]);
    if (!opts.length) return false;
    const [pick] = yield* chooseCards(c.p, "Copy which brown power?", "bird", opts, 0, 1);
    if (pick == null) return false;
    log(c, `${birdName(c.birdId)} copies ${birdName(pick)}.`);
    return yield* reg[getBird(pick)["Power text"]!](c);
  };

export function birdIdsOf(c: Ctx, p: number, h?: HabitatType): number[] {
  const pl = S(c).players[p];
  return allRefs(pl)
    .filter((r) => !h || r.habitat === h)
    .map((r) => birdAt(pl, r).id);
}

/** Repeat (activate) another brown power among birds matching a filter on your own board. */
export const repeatBrown =
  (filter: (r: BirdRef, c: Ctx) => boolean): Effect =>
  function* (c) {
    const pl = me(c);
    const opts = allRefs(pl)
      .filter((r) => filter(r, c) && birdAt(pl, r).id !== c.birdId && cardAt(pl, r).Color === "brown")
      .map((r) => birdAt(pl, r).id)
      .filter((id) => !(getBird(id)["Power text"] ?? "").startsWith("Repeat"));
    if (!opts.length) return false;
    const [pick] = yield* chooseCards(c.p, "Repeat which brown power?", "bird", opts, 0, 1);
    if (pick == null) return false;
    return yield* activateBrownFn(c.g, c.p, pick);
  };

/** Draw cards one at a time (up to `max`); when you stop, tuck them all if `ok(cards)`, else discard. */
export const drawUntilStop =
  (max: number, ok: (cards: number[]) => boolean, describe: string): Effect =>
  function* (c) {
    const drawn: number[] = [];
    for (let i = 0; i < max; i++) {
      if (i > 0 && !(yield* yesNo(c.p, `Drawn: ${drawn.map(birdName).join(", ")}. ${describe} Draw another?`, "Draw", "Stop"))) break;
      const id = drawFromBirdDeck(c.g);
      if (id == null) break;
      drawn.push(id);
    }
    const ref = self(c);
    if (ok(drawn) && ref) {
      for (const id of drawn) tuckCard(c.g, c.p, ref, id, A.deck);
      log(c, `Success: tucked ${drawn.length} cards.`);
      return true;
    }
    for (const id of drawn) discardBird(c.g, id, A.deck);
    log(c, "Too much — the cards were discarded.");
    return false;
  };

/** Draw 1 card from the deck and route it by a rule. */
export const drawAndCheck =
  (route: (card: ReturnType<typeof getBird>, c: Ctx) => Generator<never, "tuck" | "discard" | "keep", unknown> | ("tuck" | "discard" | "keep"), after?: (card: ReturnType<typeof getBird>, result: string) => Effect): Effect =>
  function* (c) {
    const id = drawFromBirdDeck(c.g);
    if (id == null) return false;
    const card = getBird(id);
    const r = route(card, c);
    const result = typeof r === "string" ? r : yield* r;
    const ref = self(c);
    if (result === "tuck" && ref) tuckCard(c.g, c.p, ref, id, A.deck);
    else if (result === "keep") {
      me(c).birdHand.push(id);
      c.g.emit({ t: "card", kind: "bird", faceUp: false, from: A.deck, to: A.hand(c.p) });
    } else discardBird(c.g, id, A.deck);
    log(c, `${birdName(c.birdId)} drew ${card["Common name"]} → ${result}.`);
    if (after) yield* after(card, result)(c);
    return result !== "discard";
  };

/** Take a die showing `food` from the feeder if any; returns the die id or null. */
export function takeFoodDie(c: Ctx, foods: FoodType[]): FoodType | null {
  for (const d of S(c).feederDice) {
    const f = DIE_FACE_FOODS[d.currentFace].find((x) => foods.includes(x));
    if (f) {
      takeDie(c.g, d.id);
      return f;
    }
  }
  return null;
}

export const cacheFromDiceRoll =
  (spec: FoodSpec, n: number): Effect =>
  function* (c) {
    return yield* cacheSupply(spec, n)(c);
  };

// ── Helpers moved from brown.ts ──

export const rollOutsideFor = (food: FoodType): Effect =>
  function* (c) {
    const s = S(c);
    s.takenDice = s.takenDice.map((d) => ({ ...d, currentFace: d.possibleFaces[Math.floor(rnd(c) * d.possibleFaces.length)] }));
    const hit = s.takenDice.some((d) => DIE_FACE_FOODS[d.currentFace].includes(food));
    log(c, `${birdName(c.birdId)} rolled ${s.takenDice.map((d) => d.currentFace).join(", ") || "no dice"}${hit ? " — success!" : "."}`);
    return hit;
  };
export function rnd(c: Ctx) {
  c.g.reveal();
  const st = S(c).rng;
  // sfc32 step via shared RNG
  return nextFloat(st);
}

/** Draw now; discard from hand at the end of your turn. */
export const drawLater = (n: number | ((c: Ctx) => number), discard: number | ((c: Ctx) => number)): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    const got = yield* drawAny(k)(c);
    const d = typeof discard === "number" ? discard : discard(c);
    if (got) me(c).endOfTurnDiscard += Math.min(d, k);
    return got;
  };

/** Player(s) with the fewest birds in a habitat get the effect. */
export const fewest = (h: "forest" | "grassland" | "wetland", effect: Effect): Effect =>
  function* (c) {
    const s = S(c);
    const counts = s.players.map((p) => p.habitats[h].birds.length);
    const min = Math.min(...counts);
    let any = false;
    for (const p of seats(s, c.p)) if (counts[p] === min) any = (yield* effect({ ...c, p })) || any;
    return any;
  };

/** Run an effect for every player, starting with a player chosen by the power's owner. */
export const startingWithChoice = (effect: Effect): Effect =>
  function* (c) {
    const s = S(c);
    const start = yield* choosePlayer(c.g, c.p, "Which player starts?", seats(s, c.p));
    let any = false;
    for (const p of seats(s, start)) any = (yield* effect({ ...c, p })) || any;
    return any;
  };

export const hbIn = (h: "forest" | "grassland" | "wetland") => (c: Ctx) => me(c).habitats[h].hummingbird != null;
export const returnHb = (h: "forest" | "grassland" | "wetland"): Effect =>
  function* (c) {
    return yield* hummingbirdAction(c.g, c.p, h, { mode: "return" });
  };
export const attract = (exclude?: boolean): Effect =>
  function* (c) {
    return yield* hummingbirdActionAnywhere(c.g, c.p, { mode: "attract", exclude: exclude ? self(c)?.habitat : undefined });
  };
export const hbAction = (groups?: HummingbirdGroup[]): Effect =>
  function* (c) {
    return yield* hummingbirdActionAnywhere(c.g, c.p, { groups });
  };

export const playExtra = (habitats: ("forest" | "grassland" | "wetland")[]): Effect =>
  function* (c) {
    return (yield* playBird(c.g, c.p, { habitats, text: `Play another bird in your ${habitats.join("/")} (or skip)` })) != null;
  };

export const giveFood = (spec: FoodType | "wild"): Effect =>
  function* (c) {
    const pl = me(c);
    const foods = spec === "wild" ? [...FoodTypes] : [spec];
    if (!foods.some((f) => pl.food[f] > 0) || !others(c).length) return false;
    const f = yield* ask<FoodType | null>(c.p, {
      kind: "food",
      text: `Give 1 ${spec === "wild" ? "food" : FOOD_LABEL[spec]} to another player?`,
      options: foods.filter((x) => pl.food[x] > 0),
      optional: true,
      skipLabel: "Don't",
    });
    if (!f) return false;
    const o = yield* choosePlayer(c.g, c.p, "Give it to whom?", others(c));
    pl.food[f]--;
    gainFood(c.g, o, f, 1, A.supply(c.p, f));
    return true;
  };

export const giveCard: Effect = function* (c) {
  if (!me(c).birdHand.length || !others(c).length) return false;
  const picked = yield* chooseCards(c.p, "Give 1 card from your hand to another player?", "bird", [...me(c).birdHand], 0, 1);
  if (!picked.length) return false;
  const o = yield* choosePlayer(c.g, c.p, "Give it to whom?", others(c));
  removeFromHand(c.g, c.p, picked[0]);
  S(c).players[o].birdHand.push(picked[0]);
  c.g.emit({ t: "card", kind: "bird", faceUp: false, from: A.hand(c.p), to: A.hand(o) });
  return true;
};

export const ifHandSize = (who: "left" | "right", n: number, effect: Effect) =>
  when((c) => playersFor(c, who).some((p) => S(c).players[p].birdHand.length >= n), effect);

export const adjacentNest = (nest: string): Effect =>
  function* (c) {
    const n = count(F.and(F.adjacent, F.nest(nest)))(c);
    if (n === 0) return false;
    return yield* layOnSelf(n >= 3 ? 2 : 1)(c);
  };

export const trayDiscardAnyThenRefill = (pred: (b: ReturnType<typeof getBird>) => boolean, reward: Effect): Effect =>
  function* (c) {
    const s = S(c);
    const ids = s.birdTray.filter((x): x is number => x != null);
    const chosen = yield* chooseCards(c.p, "Discard any number of tray cards (then refill)", "bird", ids, 0, ids.length);
    let hit = false;
    for (const id of chosen) {
      const i = s.birdTray.indexOf(id);
      s.birdTray[i] = null;
      discardBird(c.g, id, A.tray(i));
      if (pred(getBird(id))) hit = true;
    }
    refillTray(c.g);
    if (hit) yield* reward(c);
    return hit;
  };

export const keepOneReturnRest = (n: number, opts: { tuckOption?: boolean; tuckPred?: (b: ReturnType<typeof getBird>) => boolean; placeTop?: boolean } = {}): Effect =>
  function* (c) {
    const drawn = drawToSet(c, n);
    if (!drawn.length) return false;
    let rest = drawn;
    if (opts.tuckPred) {
      const ok = drawn.filter((id) => opts.tuckPred!(getBird(id)));
      if (ok.length) {
        const [t] = yield* chooseCards(c.p, "Tuck 1 behind this bird", "bird", ok, 1, 1);
        yield* tuckSpecific(c, [t]);
        rest = drawn.filter((x) => x !== t);
      }
    } else {
      const [pick] = yield* chooseCards(c.p, opts.tuckOption ? "Choose 1 to keep or tuck" : "Choose 1 to keep", "bird", drawn, 1, 1);
      if (opts.tuckOption && (yield* yesNo(c.p, `Tuck ${birdName(pick)} behind this bird?`, "Tuck it", "Keep it"))) yield* tuckSpecific(c, [pick]);
      else keepInHand(c, [pick]);
      rest = drawn.filter((x) => x !== pick);
    }
    // Return the rest to the top of the deck (order doesn't matter for hidden info).
    S(c).birdDeck.unshift(...rest);
    return true;
  };


export function lookTuck(pred: (b: ReturnType<typeof getBird>) => boolean, extra?: Effect): Effect {
  return function* (c) {
    const id = drawFromBirdDeck(c.g);
    const ref = self(c);
    if (id == null || !ref) return false;
    const card = getBird(id);
    if (pred(card)) {
      tuckCard(c.g, c.p, ref, id, A.deck);
      log(c, `${birdName(c.birdId)} hunted ${card["Common name"]} (${card.Wingspan}cm) — success!`);
      if (extra) yield* extra(c);
      return true;
    }
    discardBird(c.g, id, A.deck);
    log(c, `${birdName(c.birdId)} looked at ${card["Common name"]} (${card.Wingspan}cm) — no luck.`);
    return false;
  };
}

export function drawDiscardCount(food: FoodType): Effect {
  return function* (c) {
    const drawn = drawToSet(c, 5);
    const n = drawn.reduce((t, id) => t + (getBird(id).Food ?? []).filter((f) => f === food).length, 0);
    discardAll(c, drawn);
    if (n) yield* cacheSupply(food, n)(c);
    log(c, `${birdName(c.birdId)} found ${n} ${food}.`);
    return n > 0;
  };
}

export function hbGroup(id: number): HummingbirdGroup {
  return getHummingbirdGroup(id);
}
export function getHummingbirdGroup(id: number): HummingbirdGroup {
  return getHummingbird(id).Group;
}

