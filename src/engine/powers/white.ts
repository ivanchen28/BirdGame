/** White "when played" powers. Deferred ones (sideways birds, play-on-top, alt payment, goal tile) are not listed. */
import { getBird, getBonus } from "../../cardLookup";
import { FoodTypes, HabitatTypes, type FoodType } from "../../types";
import {
  A,
  allRefs,
  birdAt,
  cardAt,
  chooseBird,
  chooseCards,
  chooseFood,
  choosePlayer,
  discardFromHand,
  drawBonusCards,
  drawFromBirdDeck,
  feederFoods,
  gainFood,
  hooks,
  hummingbirdActionAnywhere,
  neighbors,
  playBird,
  removeEgg,
  seats,
  spendFood,
  tuckCard,
  yesNo,
  type PlayOptions,
} from "../ops";
import { shuffleInPlace } from "../rng";
import { birdName, columnOf, totalFood } from "../rules";
import {
  allPlayers,
  bonusKeep,
  cacheSupply,
  count,
  discardAll,
  discardFoodUpTo,
  drawAny,
  drawDeck,
  drawToSet,
  F,
  gainAllFromFeeder,
  gainFeeder,
  gainSupply,
  ifDone,
  keepInHand,
  layAny,
  layOnEach,
  layOnSelf,
  log,
  may,
  me,
  oneOf,
  others,
  resetFeeder,
  routeDrawn,
  S,
  self,
  seq,
  tuckFromDeck,
  tuckFromHand,
  tuckFromHandCount,
  type Ctx,
  type Effect,
} from "./lib";

import { activateBrownFn } from "./shared";

// ── Helpers specific to white powers ──

const playExtra =
  (opts: PlayOptions | ((c: Ctx) => PlayOptions)): Effect =>
  function* (c) {
    const o = typeof opts === "function" ? opts(c) : opts;
    return (yield* playBird(c.g, c.p, { ...o, text: o.text ?? "Play an additional bird (or skip)" })) != null;
  };

const inMyHabitat = (c: Ctx): PlayOptions => ({ habitats: [self(c)?.habitat ?? "forest"] });

function giveBonus(c: Ctx, from: number, to: number, id: number) {
  const s = S(c);
  s.players[from].bonusHand = s.players[from].bonusHand.filter((x) => x !== id);
  s.players[to].bonusHand.push(id);
  c.g.emit({ t: "card", kind: "bonus", faceUp: false, from: A.hand(from), to: A.hand(to) });
}

function* discardBonus(c: Ctx, max: number, min = 0, text = "Discard bonus cards"): Generator<never, number[], unknown> {
  const pl = me(c);
  const chosen = yield* (chooseCards(c.p, text, "bonus", [...pl.bonusHand], min, max) as Generator<never, number[], unknown>);
  for (const id of chosen) {
    pl.bonusHand = pl.bonusHand.filter((x) => x !== id);
    S(c).bonusDiscard.push(id);
  }
  return chosen;
}

/** Each player in turn takes 1 card from a shared draft pool; the starter keeps the leftover. */
const draft =
  (kind: "bird" | "bonus", n: (c: Ctx) => number, source: "deck" | "discard" | "bonusDeck"): Effect =>
  function* (c) {
    const s = S(c);
    let pool: number[];
    if (source === "bonusDeck") pool = drawBonusCards(c.g, n(c));
    else if (source === "discard") {
      shuffleInPlace(s.rng, s.birdDiscard);
      c.g.reveal();
      pool = s.birdDiscard.splice(0, n(c));
    } else {
      pool = [];
      for (let i = 0; i < n(c); i++) {
        const id = s.birdDeck.shift();
        if (id != null) pool.push(id);
      }
      c.g.reveal();
    }
    for (const p of seats(s, c.p)) {
      if (!pool.length) break;
      const [pick] = yield* chooseCards(p, "Choose 1 card to keep", kind, pool, 1, 1);
      pool = pool.filter((x) => x !== pick);
      if (kind === "bird") s.players[p].birdHand.push(pick);
      else s.players[p].bonusHand.push(pick);
      c.g.emit({ t: "card", kind, faceUp: false, from: A.deck, to: A.hand(p) });
    }
    for (const leftover of pool) {
      if (kind === "bird") me(c).birdHand.push(leftover);
      else me(c).bonusHand.push(leftover);
    }
    return true;
  };

function scoreBonusNow(c: Ctx, id: number): number {
  return hooks.bonusScore ? hooks.bonusScore(id, me(c)) : 0;
}

/** Choose 1 of your bonus cards (or a given set), score it now, and cache that many of a food here. */
const scoreBonusToCache =
  (food: FoodType | "wild", discardAfter: boolean): Effect =>
  function* (c) {
    const pl = me(c);
    if (!pl.bonusHand.length) return false;
    const [id] = yield* chooseCards(c.p, "Choose a bonus card to score now", "bonus", [...pl.bonusHand], 1, 1);
    const pts = scoreBonusNow(c, id);
    log(c, `${getBonus(id)["Bonus card"]} is worth ${pts} now.`);
    if (pts) yield* cacheSupply(food === "wild" ? "wild" : food, pts)(c);
    if (discardAfter) {
      pl.bonusHand = pl.bonusHand.filter((x) => x !== id);
      S(c).bonusDiscard.push(id);
      yield* bonusKeep(1, 1)(c);
    }
    return true;
  };

/** Discard any 2 resources (food, egg or card). */
function* discardResources(c: Ctx, n: number): Generator<never, boolean, unknown> {
  const pl = me(c);
  const total = totalFood(pl.food) + allRefs(pl).reduce((t, r) => t + birdAt(pl, r).eggsLaid, 0) + pl.birdHand.length;
  if (total < n) return false;
  for (let i = 0; i < n; i++) {
    const opts: [string, Effect][] = [];
    if (totalFood(pl.food) > 0)
      opts.push([
        "Discard 1 food",
        function* (cc) {
          const f = yield* chooseFood(cc.p, "Discard which food?", me(cc).food);
          if (f) spendFood(cc.g, cc.p, f);
          return true;
        },
      ]);
    if (allRefs(pl).some((r) => birdAt(pl, r).eggsLaid > 0))
      opts.push([
        "Discard 1 egg",
        function* (cc) {
          const ref = yield* chooseBird(cc.g, cc.p, "Discard an egg from which bird?", (r) => birdAt(me(cc), r).eggsLaid > 0);
          if (ref) removeEgg(cc.g, cc.p, ref);
          return true;
        },
      ]);
    if (pl.birdHand.length)
      opts.push([
        "Discard 1 card",
        function* (cc) {
          const [id] = yield* chooseCards(cc.p, "Discard which card?", "bird", [...me(cc).birdHand], 1, 1);
          discardFromHand(cc.g, cc.p, id);
          return true;
        },
      ]);
    yield* (oneOf(...opts)(c) as Generator<never, boolean, unknown>);
  }
  return true;
}

const foodTypesOf = (p: (c: Ctx) => number): Effect =>
  function* (c) {
    const target = S(c).players[p(c)];
    const types = FoodTypes.filter((f) => target.food[f] > 0);
    for (const f of types) gainFood(c.g, c.p, f);
    log(c, `${me(c).name} gained ${types.length} food.`);
    return types.length > 0;
  };

const bonusForEach = (n: (c: Ctx) => number) => bonusKeep(n, 1);

export const WHITE: Record<string, Effect> = {
  "Draw 2 new bonus cards and keep 1.": bonusKeep(2, 1),
  "Play an additional bird in your [forest]. Pay its normal cost.": playExtra({ habitats: ["forest"] }),
  "Play another bird in this column, leaving no empty spaces to its left. Pay its normal cost.": playExtra((c) => ({ column: self(c) ? columnOf(me(c), self(c)!) : 0 })),
  "Play an additional bird in your [grassland]. Pay its normal cost.": playExtra({ habitats: ["grassland"] }),
  "Draw 2 [card].": drawAny(2),
  "Draw 1 new bonus card. Then draw 3 [card] and keep 1 of them.": seq(bonusKeep(1, 1), routeDrawn(3, { hand: 1 })),
  "Draw 2 new bonus cards and keep 1. Other players may discard any 2 resources ([wild], [egg], or [card]) to do the same.": seq(
    bonusKeep(2, 1),
    function* (c) {
      for (const o of others(c)) {
        const cc = { ...c, p: o };
        if (!(yield* yesNo(o, "Discard 2 resources to draw 2 bonus cards and keep 1?"))) continue;
        if (yield* discardResources(cc, 2)) yield* bonusKeep(2, 1)(cc);
      }
      return true;
    },
  ),
  "Play an additional bird in your [wetland]. Pay its normal cost.": playExtra({ habitats: ["wetland"] }),
  "Draw 1 new bonus card. Then gain 1 [card] or lay 1 [egg] on any bird.": seq(
    bonusKeep(1, 1),
    oneOf(["Draw 1 card", drawAny(1)], ["Lay 1 egg", layAny(1)]),
  ),
  "Draw 3 bonus cards, then discard 2. You may discard bonus cards you did not draw this turn.": bonusKeep(3, 1, { canDiscardOld: true }),
  "Place the action cube used to play this bird in the corresponding habitat, then take that habitat's action, including activation of “When Activated” (brown) powers.":
    function* (c) {
      const ref = self(c);
      if (!ref || !hooks.habitatAction) return false;
      me(c).playABirdCubes = Math.max(0, me(c).playABirdCubes - 1);
      yield* hooks.habitatAction(c.g, c.p, ref.habitat);
      return true;
    },
  "Gain 3 [seed] from the supply.": gainSupply("seed", 3),
  "Draw [card] equal to the number of players +1. Starting with you and proceeding clockwise, each player selects 1 of those cards and places it in their hand. You keep the extra card.":
    draft("bird", (c) => S(c).players.length + 1, "deck"),
  "For each hummingbird on your player mat, draw 1 new bonus card; keep 1.": bonusForEach((c) => HabitatTypes.filter((h) => me(c).habitats[h].hummingbird != null).length),
  "Lay 1 [egg] on each of your birds with a [cavity] nest.": layOnEach(F.nest("cavity")),
  "Lay 2 [egg] on each other bird in this column.": layOnEach(F.and(F.sameColumn, F.notSelf), 2),
  "Play another bird in your [wetland]. Pay its normal cost with a 1 [egg] discount.": playExtra({ habitats: ["wetland"], eggDiscount: 1 }),
  "Gain all [fish] that are in the birdfeeder.": gainAllFromFeeder("fish"),
  "Draw 1 new bonus card. Then, up to 3 times, discard the most recently drawn bonus card to draw 1 new bonus card.": function* (c) {
    let [last] = drawBonusCards(c.g, 1);
    if (last == null) return false;
    for (let i = 0; i < 3; i++) {
      if (!(yield* yesNo(c.p, `Keep ${getBonus(last)["Bonus card"]}, or discard it and draw another? (${3 - i} left)`, "Draw another", "Keep it")))
        break;
      S(c).bonusDiscard.push(last);
      const [next] = drawBonusCards(c.g, 1);
      if (next == null) break;
      last = next;
    }
    me(c).bonusHand.push(last);
    return true;
  },
  "Draw and discard 3 new bonus cards and score 1 of them now: For each point, cache 1 [seed] from the supply on this bird.": function* (c) {
    const drawn = drawBonusCards(c.g, 3);
    if (!drawn.length) return false;
    const [id] = yield* chooseCards(c.p, "Score 1 of these bonus cards now", "bonus", drawn, 1, 1);
    const pts = scoreBonusNow(c, id);
    S(c).bonusDiscard.push(...drawn);
    if (pts) yield* cacheSupply("seed", pts)(c);
    return true;
  },
  "For each bird on your player mat with a [ground] nest, draw 1 new bonus card. Keep 1 and discard the rest.": bonusForEach(count(F.nest("ground"))),
  "Draw 2 new bonus cards. Starting with you, each player gives 1 bonus card to the player to their left. Discard 1 bonus card.": function* (c) {
    me(c).bonusHand.push(...drawBonusCards(c.g, 2));
    const s = S(c);
    const gifts: [number, number, number][] = [];
    for (const p of seats(s, c.p)) {
      const hand = s.players[p].bonusHand;
      if (!hand.length) continue;
      const [id] = yield* chooseCards(p, "Give 1 bonus card to the player on your left", "bonus", [...hand], 1, 1);
      gifts.push([p, neighbors(s, p).left, id]);
    }
    for (const [from, to, id] of gifts) giveBonus(c, from, to, id);
    yield* discardBonus(c, 1, 1, "Discard 1 bonus card");
    return true;
  },
  "Draw 2 new bonus cards. Keep 1, and score the other now: For each point, lay 1 [egg] on this bird. Then, discard the scored bonus card.":
    function* (c) {
      const drawn = drawBonusCards(c.g, 2);
      if (!drawn.length) return false;
      const [keep] = yield* chooseCards(c.p, "Keep 1 (the other is scored now)", "bonus", drawn, 1, 1);
      me(c).bonusHand.push(keep);
      const other = drawn.find((x) => x !== keep);
      if (other != null) {
        const pts = scoreBonusNow(c, other);
        S(c).bonusDiscard.push(other);
        if (pts) yield* layOnSelf(pts)(c);
      }
      return true;
    },
  "Play a bird from the tray. Pay its normal food and egg cost.": function* (c) {
    const cards = S(c).birdTray.filter((x): x is number => x != null);
    return (yield* playBird(c.g, c.p, { source: { cards, from: "tray" }, text: "Play a bird from the tray (or skip)" })) != null;
  },
  "Play another bird in this bird's habitat, paying its normal food and egg cost. If you do, draw 1 new bonus card.": ifDone(playExtra(inMyHabitat), bonusKeep(1, 1)),
  "Discard all [egg] from 1 of your birds with a [cavity] nest. Tuck twice that many [card] from the deck behind this bird.": function* (c) {
    const pl = me(c);
    const ref = yield* chooseBird(c.g, c.p, "Discard all eggs from a cavity-nest bird", (r) => birdAt(pl, r).eggsLaid > 0 && F.nest("cavity")(pl, r, c), true);
    if (!ref) return false;
    const n = birdAt(pl, ref).eggsLaid;
    for (let i = 0; i < n; i++) removeEgg(c.g, c.p, ref);
    return yield* tuckFromDeck(2 * n)(c);
  },
  "Lay 1 [egg] on each of your birds with a [ground] nest.": layOnEach(F.nest("ground")),
  "Draw the 3 face-up [card] in the bird tray.": function* (c) {
    const s = S(c);
    let n = 0;
    s.birdTray.forEach((id, i) => {
      if (id == null) return;
      me(c).birdHand.push(id);
      c.g.emit({ t: "card", kind: "bird", cardId: id, faceUp: true, from: A.tray(i), to: A.hand(c.p) });
      n++;
    });
    s.birdTray = s.birdTray.map(() => null);
    return n > 0;
  },
  "For each bird in your [wetland], draw 1 new bonus card; keep 1.": bonusForEach((c) => me(c).habitats.wetland.birds.length),
  "Play an additional bird in your [forest]. Pay its normal food and egg cost. If it has a “When Activated” (brown) power, you may activate it.":
    function* (c) {
      const id = yield* playBird(c.g, c.p, { habitats: ["forest"], text: "Play an additional bird in your forest (or skip)" });
      if (id == null) return false;
      if (getBird(id).Color === "brown") yield* activateBrownFn(c.g, c.p, id);
      return true;
    },
  "Gain 3 [fish] from the supply.": gainSupply("fish", 3),
  "All players may attract 1 hummingbird, starting with the player of your choice.": function* (c) {
    const s = S(c);
    const start = yield* choosePlayer(c.g, c.p, "Who starts?", seats(s, c.p));
    for (const p of seats(s, start)) {
      if (yield* yesNo(p, "Attract 1 hummingbird?")) yield* hummingbirdActionAnywhere(c.g, p, { mode: "attract" });
    }
    return true;
  },
  "Draw 1 new bonus card. Then gain 1 [die] from the birdfeeder.": seq(bonusKeep(1, 1), gainFeeder("any", 1)),
  "All players lay 1 [egg] on each of their birds with a [bowl] nest.": allPlayers(layOnEach(F.nest("bowl"))),
  "Lay 1 [egg] on this bird for each other bird in your [grassland].": layOnSelf(count(F.and(F.habitat("grassland"), F.notSelf))),
  "Draw 2 new bonus cards. Keep 1, or discard 2 [wild] to keep both.": function* (c) {
    const drawn = drawBonusCards(c.g, 2);
    if (!drawn.length) return false;
    if (drawn.length === 2 && totalFood(me(c).food) >= 2 && (yield* yesNo(c.p, "Discard 2 food to keep both bonus cards?", "Keep both", "Keep 1"))) {
      for (let i = 0; i < 2; i++) {
        const f = yield* chooseFood(c.p, "Discard which food?", me(c).food);
        if (f) spendFood(c.g, c.p, f);
      }
      me(c).bonusHand.push(...drawn);
      return true;
    }
    const [keep] = yield* chooseCards(c.p, "Keep 1 bonus card", "bonus", drawn, 1, 1);
    me(c).bonusHand.push(keep);
    S(c).bonusDiscard.push(...drawn.filter((x) => x !== keep));
    return true;
  },
  "Steal 1 [invertebrate] from each of your neighbors. Each neighbor from whom a [invertebrate] was stolen may gain 1 [wild] from the supply.":
    function* (c) {
      const s = S(c);
      const { left, right } = neighbors(s, c.p);
      let any = false;
      for (const n of [...new Set([left, right])].filter((x) => x !== c.p)) {
        if (s.players[n].food.invertebrate <= 0) continue;
        s.players[n].food.invertebrate--;
        gainFood(c.g, c.p, "invertebrate", 1, A.supply(n, "invertebrate"));
        yield* gainSupply("wild", 1)({ ...c, p: n });
        any = true;
      }
      return any;
    },
  "Each other player may give you 1 [wild] to lay 2 [egg] on any of their birds. If you receive fewer than 3 [wild], also tuck 2 [card] from the deck behind this bird.":
    function* (c) {
      let received = 0;
      for (const o of others(c)) {
        const pl = S(c).players[o];
        if (totalFood(pl.food) === 0) continue;
        if (!(yield* yesNo(o, `Give ${me(c).name} 1 food to lay 2 eggs?`))) continue;
        const f = yield* chooseFood(o, "Give which food?", pl.food);
        if (!f) continue;
        pl.food[f]--;
        gainFood(c.g, c.p, f, 1, A.supply(o, f));
        received++;
        yield* layAny(2)({ ...c, p: o });
      }
      if (received < 3) yield* tuckFromDeck(2)(c);
      return true;
    },
  "Draw 1 new bonus card. Then gain 1 [die] from the birdfeeder, lay 1 [egg] on any bird, or draw 1 [card].": seq(
    bonusKeep(1, 1),
    oneOf(["Gain 1 die from the birdfeeder", gainFeeder("any", 1)], ["Lay 1 egg", layAny(1)], ["Draw 1 card", drawAny(1)]),
  ),
  "All players draw 1 new bonus card. You draw 1 additional new bonus card.": seq(allPlayers(bonusKeep(1, 1)), bonusKeep(1, 1)),
  "Play an additional bird in this bird’s habitat. Pay its normal food and egg cost. Then lay 1 [egg] on both birds.": function* (c) {
    const id = yield* playBird(c.g, c.p, { ...inMyHabitat(c), text: "Play an additional bird in this habitat (or skip)" });
    if (id == null) return false;
    yield* layOnSelf(1)(c);
    yield* layOnSelf(1)({ ...c, birdId: id });
    return true;
  },
  "Draw 1 new bonus card. You may discard 1 bonus card to cache 3 [fish] from the supply on this bird.": seq(bonusKeep(1, 1), function* (c) {
    const d = yield* discardBonus(c, 1, 0, "You may discard 1 bonus card to cache 3 fish");
    if (d.length) yield* cacheSupply("fish", 3)(c);
    return d.length > 0;
  }),
  "All players lay 2 [egg]. You lay 2 additional [egg].": seq(allPlayers(layAny(2)), layAny(2)),
  "Play another bird in your [grassland]. Pay its normal cost with a 1 [egg] discount.": playExtra({ habitats: ["grassland"], eggDiscount: 1 }),
  "Score 1 of your bonus cards now by caching 1 [seed] from the supply on this bird for each point. Also score it normally at game end.": scoreBonusToCache(
    "seed",
    false,
  ),
  "Play another bird in your [forest]. Pay its normal cost with a 1 [egg] discount.": playExtra({ habitats: ["forest"], eggDiscount: 1 }),
  "For each bird on your player mat with a [platform] nest, draw 1 new bonus card. Keep 1 and discard the rest.": bonusForEach(count(F.nest("platform"))),
  "Play an additional bird in this bird's habitat. Pay its normal cost.": playExtra(inMyHabitat),
  "All players draw 1 [card] from the deck and gain 1 [invertebrate] from the supply. You draw 1 additional [card] from the deck.": seq(
    allPlayers(seq(drawDeck(1), gainSupply("invertebrate", 1))),
    drawDeck(1),
  ),
  "Lay 1 [egg] on each of your birds with a [platform] nest.": layOnEach(F.nest("platform")),
  "All players gain 1 [wild] from the supply, lay 1 [egg] on any bird, and draw 1 [card] from the deck. You may do all 3 a second time.": seq(
    allPlayers(seq(gainSupply("wild", 1), layAny(1), drawDeck(1))),
    may("Do all 3 a second time?", seq(gainSupply("wild", 1), layAny(1), drawDeck(1))),
  ),
  "All players draw 2 [card] from the deck. You draw 1 additional [card].": seq(allPlayers(drawDeck(2)), drawDeck(1)),
  "Draw 1 bonus card. You may discard any number of [wild] to draw that many additional bonus cards. Keep 1 of the cards you drew and discard the rest.":
    function* (c) {
      let extra = 0;
      while (totalFood(me(c).food) > 0) {
        const f = yield* chooseFood(c.p, `Discard food for extra bonus cards (${extra} so far)`, me(c).food, FoodTypes, true);
        if (!f) break;
        spendFood(c.g, c.p, f);
        extra++;
      }
      return yield* bonusKeep(1 + extra, 1)(c);
    },
  "Give 1 bonus card to another player. If you do, draw 2 new bonus cards and lay 1 [egg] on this bird.": function* (c) {
    if (!me(c).bonusHand.length || !others(c).length) return false;
    const o = yield* choosePlayer(c.g, c.p, "Give a bonus card to whom?", others(c));
    const [id] = yield* chooseCards(c.p, "Choose a bonus card to give", "bonus", [...me(c).bonusHand], 1, 1);
    giveBonus(c, c.p, o, id);
    me(c).bonusHand.push(...drawBonusCards(c.g, 2));
    yield* layOnSelf(1)(c);
    return true;
  },
  "For each bird with a [star] nest, including this one, tuck 1 [card] from the deck behind this bird.": tuckFromDeck(count(F.nestExact("star"))),
  "For each bird on your player mat with a [bowl] nest, draw 1 new bonus card. Keep 1 and discard the rest.": bonusForEach(count(F.nest("bowl"))),
  "For each type of food in the personal supply of the player to your right, gain 1 food of that type from the general supply.": foodTypesOf(
    (c) => neighbors(S(c), c.p).right,
  ),
  "Reset the birdfeeder, then, for each type of food in the birdfeeder, gain 1 of that type.": seq(resetFeeder, function* (c) {
    const types = feederFoods(S(c));
    for (const f of types) gainFood(c.g, c.p, f);
    return types.length > 0;
  }),
  "All players lay 1 [egg] on each of their birds with a [ground] nest.": allPlayers(layOnEach(F.nest("ground"))),
  "Discard 1 bonus card to draw 4 new bonus cards and keep 1. Then draw 1 [card].": function* (c) {
    const d = yield* discardBonus(c, 1, 0, "Discard 1 bonus card to draw 4 and keep 1?");
    if (d.length) yield* bonusKeep(4, 1)(c);
    yield* drawAny(1)(c);
    return true;
  },
  "Lay 1 [egg] on each bird with a [star] nest.": layOnEach(F.nestExact("star")),
  "Discard up to 3 bonus cards. For each, cache 3 [fish] from the supply on this bird. Then draw 1 new bonus card.": function* (c) {
    const d = yield* discardBonus(c, 3, 0, "Discard up to 3 bonus cards (3 fish each)");
    if (d.length) yield* cacheSupply("fish", 3 * d.length)(c);
    yield* bonusKeep(1, 1)(c);
    return true;
  },
  "Draw 1 new bonus card. Up to 2 times, you may discard 1 bonus card to draw 1 new bonus card.": seq(bonusKeep(1, 1), function* (c) {
    for (let i = 0; i < 2; i++) {
      const d = yield* discardBonus(c, 1, 0, `You may discard 1 bonus card to draw a new one (${2 - i} left)`);
      if (!d.length) break;
      me(c).bonusHand.push(...drawBonusCards(c.g, 1));
    }
    return true;
  }),
  "Discard a bonus card. If you do, draw 4 bonus cards, keep 2, and discard the other 2.": function* (c) {
    const d = yield* discardBonus(c, 1, 0, "Discard a bonus card to draw 4 and keep 2?");
    if (!d.length) return false;
    return yield* bonusKeep(4, 2)(c);
  },
  "Gain all [invertebrate] that are in the birdfeeder.": gainAllFromFeeder("invertebrate"),
  "Draw 1 bonus card for each bird in your [grassland]. Keep 1 and discard the rest.": bonusForEach((c) => me(c).habitats.grassland.birds.length),
  "Reset the birdfeeder and gain all [seed], if available. For each [die] remaining in the birdfeeder, tuck 1 [card] from the deck behind this bird.":
    seq(resetFeeder, gainAllFromFeeder("seed"), tuckFromDeck((c) => S(c).feederDice.length)),
  "Tuck up to 5 [card] from your hand behind this bird. For each, draw 1 new bonus card; keep 1.": function* (c) {
    const n = yield* tuckFromHandCount(c, 5);
    if (n) yield* bonusKeep(n, 1)(c);
    return n > 0;
  },
  "Gain 1 [nectar] from the supply for each bird with a wingspan less than 49cm in your [forest].": gainSupply(
    "nectar",
    count(F.and(F.habitat("forest"), F.wingspanLt(49))),
  ),
  "Score 1 of your bonus cards now by caching 1 [wild] from the supply on this bird for each point. Discard that bonus card and draw 1 new one.":
    scoreBonusToCache("wild", true),
  "Copy a “When Played” (white) ability on 1 of your neighbors' birds.": function* (c) {
    const s = S(c);
    const { left, right } = neighbors(s, c.p);
    const options = [...new Set([left, right])]
      .filter((n) => n !== c.p)
      .flatMap((n) => allRefs(s.players[n]).map((r) => birdAt(s.players[n], r).id))
      .filter((id) => getBird(id).Color === "white" && WHITE[getBird(id)["Power text"] ?? ""] && id !== c.birdId);
    if (!options.length) return false;
    const [pick] = yield* chooseCards(c.p, "Copy which bird's white power?", "bird", options, 1, 1);
    log(c, `${me(c).name} copies ${birdName(pick)}'s power.`);
    return yield* WHITE[getBird(pick)["Power text"]!](c);
  },
  "Draw new bonus cards equal to the number of players. Starting with you, each player keeps 1.": draft("bonus", (c) => S(c).players.length, "bonusDeck"),
  "Discard any number of bonus cards, then draw that many new bonus cards. Then draw 1 additional new bonus card.": function* (c) {
    const d = yield* discardBonus(c, me(c).bonusHand.length, 0, "Discard any number of bonus cards");
    me(c).bonusHand.push(...drawBonusCards(c.g, d.length + 1));
    return true;
  },
  "Lay 1 [egg] on each of your birds with a [bowl] nest.": layOnEach(F.nest("bowl")),
  "Draw 2 new bonus cards. You may discard any number of [rodent] to draw twice that many additional new bonus cards. Keep 1 of the bonus cards you drew.":
    function* (c) {
      let extra = 0;
      while (me(c).food.rodent > 0 && (yield* yesNo(c.p, `Discard 1 rodent for 2 more bonus cards? (${extra} discarded)`))) {
        spendFood(c.g, c.p, "rodent");
        extra++;
      }
      return yield* bonusKeep(2 + 2 * extra, 1)(c);
    },
  "Play 1 additional bird in your [forest]. You may ignore 1 [invertebrate] or 1 [egg] in its cost.": playExtra({ habitats: ["forest"], ignoreOneOf: ["invertebrate"] }),
  "Draw 4 [card]. Tuck 2 [card] behind this bird and add the other 2 [card] to your hand.": routeDrawn(4, { hand: 2, tuck: 2 }),
  "Play an additional bird in your [forest]. Pay its normal food and egg cost. You may cache any food spent to play that bird on this bird.":
    function* (c) {
      const before = { ...me(c).food };
      const id = yield* playBird(c.g, c.p, { habitats: ["forest"], text: "Play an additional bird in your forest (or skip)" });
      if (id == null) return false;
      const ref = self(c);
      for (const f of FoodTypes) {
        const spent = before[f] - me(c).food[f];
        if (spent > 0 && ref && (yield* yesNo(c.p, `Cache the ${spent} ${f} you spent on this bird?`))) yield* cacheSupply(f, spent)(c);
      }
      return true;
    },
  "Draw 2 new bonus cards. If there is more than 1 bird in this bird’s habitat, discard 1 bonus card; you may discard a bonus card you did not draw this turn.":
    function* (c) {
      const ref = self(c);
      const crowded = !!ref && me(c).habitats[ref.habitat].birds.length > 1;
      return yield* (crowded ? bonusKeep(2, 1, { canDiscardOld: true }) : bonusKeep(2, 2))(c);
    },
  "Tuck up to 5 [card] from your hand behind this bird.": tuckFromHand(5),
  "Shuffle the discarded bonus cards, then draw 3 of them and keep 1.": function* (c) {
    const s = S(c);
    shuffleInPlace(s.rng, s.bonusDiscard);
    c.g.reveal();
    const drawn = s.bonusDiscard.splice(0, 3);
    if (!drawn.length) return false;
    const [keep] = yield* chooseCards(c.p, "Keep 1 bonus card", "bonus", drawn, 1, 1);
    me(c).bonusHand.push(keep);
    s.bonusDiscard.push(...drawn.filter((x) => x !== keep));
    return true;
  },
  "Discard up to 6 [wild]. Lay 1 [egg] on this bird for each discarded food.": discardFoodUpTo("wild", 6, (k) => layOnSelf(k)),
  "For each bird on your player mat with a [cavity] nest, draw 1 new bonus card. Keep 1 and discard the rest.": bonusForEach(count(F.nest("cavity"))),
  "Draw new bonus cards equal to the number of players + 1. Starting with you, each player keeps 1 bonus card, and you also keep the last bonus card.":
    draft("bonus", (c) => S(c).players.length + 1, "bonusDeck"),
  "Activate any or all brown powers in this row, in any order.": function* (c) {
    const ref = self(c);
    if (!ref) return false;
    const done = new Set<number>();
    for (;;) {
      const pl = me(c);
      const pick = yield* chooseBird(
        c.g,
        c.p,
        "Activate a brown power in this row (or stop)",
        (r) => r.habitat === ref.habitat && cardAt(pl, r).Color === "brown" && !done.has(birdAt(pl, r).id),
        true,
      );
      if (!pick) break;
      const id = birdAt(pl, pick).id;
      done.add(id);
      yield* activateBrownFn(c.g, c.p, id);
    }
    return done.size > 0;
  },
  "Play 1 additional bird in your [grassland]. You may ignore 1 [seed] or 1 [egg] in its cost.": playExtra({ habitats: ["grassland"], ignoreOneOf: ["seed"] }),
  "Shuffle the discard pile, then draw [card] from it equal to the number of players + 1. Starting with you, each player keeps 1 of those cards, and you also keep the last card.":
    draft("bird", (c) => S(c).players.length + 1, "discard"),
  "Discard any number of [card] from your hand, then draw that many [card]. Draw 1 additional [card].": function* (c) {
    const chosen = yield* chooseCards(c.p, "Discard any number of cards", "bird", [...me(c).birdHand], 0, me(c).birdHand.length);
    for (const id of chosen) discardFromHand(c.g, c.p, id);
    yield* drawAny(chosen.length + 1)(c);
    return true;
  },
  "Tuck 1 [card] from the deck behind each bird in this habitat, including this bird.": function* (c) {
    const ref = self(c);
    if (!ref) return false;
    me(c).habitats[ref.habitat].birds.forEach((_, index) => {
      const id = drawFromBirdDeck(c.g);
      if (id != null) tuckCard(c.g, c.p, { habitat: ref.habitat, index }, id, A.deck);
    });
    return true;
  },
  "Draw 2 new bonus cards. Keep 1 and give 1 to another player.": function* (c) {
    const drawn = drawBonusCards(c.g, 2);
    if (!drawn.length) return false;
    const [keep] = yield* chooseCards(c.p, "Keep 1 bonus card (the other is given away)", "bonus", drawn, 1, 1);
    me(c).bonusHand.push(keep);
    const other = drawn.find((x) => x !== keep);
    if (other != null && others(c).length) {
      const o = yield* choosePlayer(c.g, c.p, "Give the other bonus card to whom?", others(c));
      S(c).players[o].bonusHand.push(other);
    } else if (other != null) S(c).bonusDiscard.push(other);
    return true;
  },
  "For each type of food in the personal supply of the player to your left, gain 1 food of that type from the general supply.": foodTypesOf(
    (c) => neighbors(S(c), c.p).left,
  ),
  "Lay 1 [egg] on each bird in your [grassland], including this one.": layOnEach(F.habitat("grassland")),
  "For each bird in your [forest], draw 1 new bonus card; keep 1.": bonusForEach((c) => me(c).habitats.forest.birds.length),
  "Draw 3 new bonus cards and keep 1.": bonusKeep(3, 1),
  "Look through all discarded bonus cards. Keep 1 of them.": function* (c) {
    const s = S(c);
    if (!s.bonusDiscard.length) return false;
    const [keep] = yield* chooseCards(c.p, "Keep 1 discarded bonus card", "bonus", [...s.bonusDiscard], 1, 1);
    s.bonusDiscard = s.bonusDiscard.filter((x) => x !== keep);
    me(c).bonusHand.push(keep);
    return true;
  },
  "All other players draw 2 from the deck, keep 1, and give 1 to you. Draw 2 additional cards from the deck, then keep 2 cards and discard the rest.":
    function* (c) {
      const received: number[] = [];
      for (const o of others(c)) {
        const cc = { ...c, p: o };
        const drawn = drawToSet(cc, 2);
        if (!drawn.length) continue;
        const [keep] = yield* chooseCards(o, `Keep 1 (the other goes to ${me(c).name})`, "bird", drawn, 1, 1);
        keepInHand(cc, [keep]);
        received.push(...drawn.filter((x) => x !== keep));
      }
      const pool = [...received, ...drawToSet(c, 2)];
      const keep = yield* chooseCards(c.p, "Keep 2 cards", "bird", pool, Math.min(2, pool.length), 2);
      keepInHand(c, keep);
      discardAll(c, pool.filter((x) => !keep.includes(x)));
      return true;
    },
};

