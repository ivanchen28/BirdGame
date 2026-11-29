/** Teal "round end" powers. */
import { getBird } from "../../cardLookup";
import { FoodTypes, HabitatTypes, type HabitatType } from "../../types";
import { ask } from "../engine";
import {
  allRefs,
  birdAt,
  cacheFood,
  cardAt,
  chooseBird,
  deckToHand,
  gainFromFeeder,
  hummingbirdActionAnywhere,
  layEggOn,
  playBird,
  removeEgg,
  rollAllDice,
  takeDie,
} from "../ops";
import { DIE_FACE_FOODS, birdName, columnsOf, slotsUsed } from "../rules";
import {
  actionTypesUsed,
  allPlayers,
  bonusKeep,
  birdsIn,
  cacheFromOwn,
  cacheOnBirds,
  cacheSupply,
  chooseOption,
  choosePlayer,
  count,
  cubesOn,
  discardAll,
  discardFoodUpTo,
  drawDeck,
  drawToSet,
  eggsIn,
  emptySlots,
  F,
  gainAllFromFeeder,
  gainSupply,
  gainThenMayCache,
  keepInHand,
  layAny,
  layOnEach,
  layOnSelf,
  log,
  may,
  me,
  resetFeeder,
  routeDrawn,
  S,
  self,
  seq,
  times,
  tuckFromDeck,
  tuckFromHand,
  tuckFromHandCount,
  tuckOnBirds,
  tuckSpecific,
  usedAllActions,
  when,
  withOtherPlayer,
  yesNo,
  type Ctx,
  type Effect,
} from "./lib";
import { rollDiceIds } from "./brownLib";
import { activateBrownFn } from "./shared";
import { A, chooseCards, removeFromHand, tuckCard } from "../ops";
import { nextFloat } from "../rng";

const drawMayTuck = (n: number | ((c: Ctx) => number)): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    const drawn = drawToSet(c, k);
    if (!drawn.length) return false;
    const tuck = yield* chooseCards(c.p, "Tuck any of these behind this bird (the rest go to your hand)", "bird", drawn, 0, drawn.length);
    yield* tuckSpecific(c, tuck);
    keepInHand(c, drawn.filter((x) => !tuck.includes(x)));
    return true;
  };

const tuckFishFromTucked = (food: "fish" | "rodent"): Effect =>
  function* (c) {
    if ((yield* tuckFromHandCount(c, 1)) === 0) return false;
    const ref = self(c)!;
    const tucked = birdAt(me(c), ref).tuckedCardIds.slice(-1)[0];
    const n = (getBird(tucked).Food ?? []).filter((f) => f === food).length;
    if (n) cacheFood(c.g, c.p, ref, food, n);
    return true;
  };

const fromCubesOfOther = (h: HabitatType, effect: (k: number) => Effect): Effect =>
  withOtherPlayer((o) => (c) => effect(cubesOn(o, h)(c))(c));

export const TEAL: Record<string, Effect> = {
  "If you used all 4 types of actions this round, play another bird. Pay its normal food and egg cost.": when(usedAllActions, function* (c) {
    return (yield* playBird(c.g, c.p, {})) != null;
  }),
  "Choose a habitat with no [egg]. Lay 1 [egg] on each bird in that habitat.": function* (c) {
    const options = HabitatTypes.filter((h) => me(c).habitats[h].birds.length > 0 && eggsIn(h)(c) === 0);
    if (!options.length) return false;
    const h = yield* ask<HabitatType>(c.p, { kind: "habitat", text: "Choose a habitat with no eggs", options, birdId: c.birdId });
    return yield* layOnEach(F.habitat(h))(c);
  },
  "Choose any 1 player (including yourself). Cache 1 [rodent] from the supply on this bird for each [predator] that player has.":
    function* (c) {
      const t = yield* choosePlayer(c.g, c.p, "Choose a player", S(c).players.map((_, i) => i));
      const n = allRefs(S(c).players[t]).filter((r) => cardAt(S(c).players[t], r).Predator).length;
      return yield* cacheSupply("rodent", n)(c);
    },
  "Discard up to 5 [wild] from your supply. For each, tuck 1 [card] from the deck behind this bird.": discardFoodUpTo("wild", 5, (k) => tuckFromDeck(k)),
  "Draw 2 [card] from the deck. You may tuck either or both of them behind this bird.": drawMayTuck(2),
  "Return up to 2 hummingbirds.": times(
    2,
    may("Return a hummingbird?", function* (c) {
      return yield* hummingbirdActionAnywhere(c.g, c.p, { mode: "return" });
    }),
  ),
  "For each other bird in this column with an egg on it, lay 1 [egg] on this bird.": layOnSelf(count(F.and(F.sameColumn, F.notSelf, F.hasEggs))),
  "Lay 1 [egg] on each of the birds immediately to the left and right of this bird.": layOnEach(F.leftRight),
  "If you used all 4 actions this round, gain 1 [wild] from the supply, lay 1 [egg] on any bird, and draw 1 [card] from the deck.": when(
    usedAllActions,
    seq(gainSupply("wild", 1), layAny(1), drawDeck(1)),
  ),
  "Reset the birdfeeder, then for each [seed] in the birdfeeder, draw 1 [card]. You may tuck any or all of them behind this bird.": seq(
    resetFeeder,
    drawMayTuck((c) => S(c).feederDice.filter((d) => DIE_FACE_FOODS[d.currentFace].includes("seed")).length),
  ),
  "Reset the birdfeeder. Cache all [invertebrate] and [fish] from the birdfeeder on this bird, if available.": seq(
    resetFeeder,
    gainAllFromFeeder(["invertebrate", "fish"], { cache: "must" }),
  ),
  "Draw 2 [card] from the deck and add them to your hand. Then, tuck up to 2 [card] from your hand behind this bird.": seq(drawDeck(2), tuckFromHand(2)),
  "In each filled column, lay 1 [egg] on any bird.": function* (c) {
    let any = false;
    for (let col = 0; col < 5; col++) {
      if (!HabitatTypes.every((h) => slotsUsed(me(c), h) > col)) continue;
      any = (yield* layAny(1, (pl, r) => columnsOf(pl, r).includes(col))(c)) || any;
    }
    return any;
  },
  "Lay 1 [egg] on this bird for each other bird with a [cavity] nest that you have.": layOnSelf(count(F.and(F.nest("cavity"), F.notSelf))),
  "If there is a bird with at least 2 [egg] on it in each habitat, lay 3 [egg] on this bird.": when(
    (c) => HabitatTypes.every((h) => me(c).habitats[h].birds.some((b) => b.eggsLaid >= 2)),
    layOnSelf(3),
  ),
  "For each type of action you used this round, draw 1 [card] from the deck. Keep 1 or tuck 1 behind this bird, and discard the rest.":
    function* (c) {
      const drawn = drawToSet(c, actionTypesUsed(c));
      if (!drawn.length) return false;
      const [pick] = yield* chooseCards(c.p, "Choose 1 card to keep or tuck", "bird", drawn, 1, 1);
      const tuck = yield* yesNo(c.p, `Tuck ${birdName(pick)} behind this bird, or keep it in hand?`, "Tuck it", "Keep it");
      if (tuck) yield* tuckSpecific(c, [pick]);
      else keepInHand(c, [pick]);
      discardAll(c, drawn.filter((x) => x !== pick));
      return true;
    },
  "Discard up to 5 [invertebrate] from your supply. For each, tuck 1 [card] from the deck behind this bird.": discardFoodUpTo("invertebrate", 5, (k) => tuckFromDeck(k)),
  "For every 3 [egg] in your [wetland], draw 1 [card] from the deck. You may tuck up to 2 [card] from your hand behind this bird.": seq(
    drawDeck((c) => Math.floor(eggsIn("wetland")(c) / 3)),
    tuckFromHand(2),
  ),
  "Choose 1 other player. For each action cube on their [grassland], lay 1 [egg] on this bird.": fromCubesOfOther("grassland", (k) => layOnSelf(k)),
  "If this bird is in the same habitat as a bird with a [predator] power, lay 2 [egg] on this bird.": when(
    (c) => count(F.and(F.sameRow, F.notSelf, F.predator))(c) > 0,
    layOnSelf(2),
  ),
  "Choose 1 other player. For each action cube on their [grassland], cache 1 [wild] from the supply on any of your birds.": fromCubesOfOther(
    "grassland",
    (k) =>
      function* (c) {
        for (let i = 0; i < k; i++) {
          const ref = yield* chooseBird(c.g, c.p, `Cache 1 food on a bird (${i + 1}/${k})`);
          if (!ref) break;
          const f = yield* chooseFoodTypeAll(c);
          cacheFood(c.g, c.p, ref, f, 1, true);
        }
        return k > 0;
      },
  ),
  "For every 3 [egg] in your [forest], gain 1 [invertebrate] or [seed] from the supply. You may cache up to 2 of them on this bird.": gainThenMayCache(
    ["invertebrate", "seed"],
    (c) => Math.floor(eggsIn("forest")(c) / 3),
    2,
  ),
  "Reset the birdfeeder. If you do, gain all [invertebrate] in the birdfeeder after resetting.": seq(resetFeeder, gainAllFromFeeder("invertebrate")),
  "Discard up to 3 [invertebrate], [seed], or [fruit] in any combination. For each, lay 1 [egg] on this bird.": discardFoodUpTo(
    ["invertebrate", "seed", "fruit"],
    3,
    (k) => layOnSelf(k),
  ),
  "Lay 1 [egg] on this bird for each bird to its left in this row.": layOnSelf((c) => self(c)?.index ?? 0),
  "If you used all 4 types of action this round, gain 2 [wild] from the supply.": when(usedAllActions, gainSupply("wild", 2)),
  "Cache 2 [invertebrate] from the supply on this bird. You may spend [invertebrate] cached on this bird whenever there is an egg on it.": cacheSupply(
    "invertebrate",
    2,
  ),
  "Move up to 4 [egg] total from any bird(s) to any other bird(s).": function* (c) {
    let moved = 0;
    const pl = me(c);
    while (moved < 4) {
      const from = yield* chooseBird(c.g, c.p, `Move an egg (${moved}/4) — choose a bird to take it from`, (r) => birdAt(pl, r).eggsLaid > 0, true);
      if (!from) break;
      const to = yield* chooseBird(
        c.g,
        c.p,
        "Choose a bird to move the egg to",
        (r) => (r.habitat !== from.habitat || r.index !== from.index) && birdAt(pl, r).eggsLaid < cardAt(pl, r)["Egg limit"],
        true,
      );
      if (!to) break;
      removeEgg(c.g, c.p, from);
      layEggOn(c.g, c.p, to);
      moved++;
    }
    return moved > 0;
  },
  "Choose 1 other player. For each action cube on their [grassland], tuck 1 [card] from your hand behind this bird, then draw an equal number of [card].":
    fromCubesOfOther("grassland", (k) =>
      function* (c) {
        const n = yield* tuckFromHandCount(c, k);
        if (n) deckToHand(c.g, c.p, n);
        return n > 0;
      },
    ),
  "You may cache 1 [wild] from your supply on each bird in this row.": cacheOnBirds("wild", 5, F.sameRow, true),
  "Discard up to 5 [seed] from your supply. For each, tuck 1 [card] from the deck behind this bird.": discardFoodUpTo("seed", 5, (k) => tuckFromDeck(k)),
  "Choose up to 3 birds with [fruit] in their food cost. Cache 1 [fruit] from the supply on each.": cacheOnBirds("fruit", 3, F.eats("fruit")),
  "For each bird in your [wetland], lay 1 [egg] on this bird.": layOnSelf(birdsIn("wetland")),
  "Draw 5 [card] from the deck. Add 1 to your hand, tuck 1 behind this bird, give 1 to another player, and discard the rest.": routeDrawn(5, {
    hand: 1,
    tuck: 1,
    give: 1,
  }),
  "Reset the birdfeeder, then choose a [die]. Remove all [die] showing the chosen face. For each, lay 1 [egg] on this bird.": function* (c) {
    rollAllDice(c.g, c.p);
    const faces = [...new Set(S(c).feederDice.map((d) => d.currentFace))];
    const face = yield* chooseOption(
      c.p,
      "Choose a die face to remove",
      faces.map((f) => ({ value: f, label: f })),
    );
    const dice = S(c).feederDice.filter((d) => d.currentFace === face);
    for (const d of dice) takeDie(c.g, d.id);
    return yield* layOnSelf(dice.length)(c);
  },
  "Attract up to 2 hummingbirds.": times(
    2,
    may("Attract a hummingbird?", function* (c) {
      return yield* hummingbirdActionAnywhere(c.g, c.p, { mode: "attract" });
    }),
  ),
  "Activate the “When Activated” (brown) powers of all of your other [predator].": function* (c) {
    let any = false;
    for (const r of allRefs(me(c))) {
      const card = cardAt(me(c), r);
      const id = birdAt(me(c), r).id;
      if (id !== c.birdId && card.Predator && card.Color === "brown") any = (yield* activateBrownFn(c.g, c.p, id)) || any;
    }
    return any;
  },
  "For every 3 [egg] in your [grassland], gain 1 [invertebrate] or [seed] from the supply. You may cache up to 2 of them on this bird.": gainThenMayCache(
    ["invertebrate", "seed"],
    (c) => Math.floor(eggsIn("grassland")(c) / 3),
    2,
  ),
  "Tuck 1 [card] from your hand behind this bird. For each [fish] in the tucked bird’s food cost, cache 1 [fish] from the supply on this bird.":
    tuckFishFromTucked("fish"),
  "Roll all 5 [die]. You may reroll any number of [die], up to 2 times. If at least 3 [rodent] are showing when you stop, draw 2 bonus cards and keep 1. Reset the birdfeeder.":
    function* (c) {
      // Rerolls are taken automatically on every die not showing a rodent (the best strategy).
      const s = S(c);
      const dice = [...s.feederDice, ...s.takenDice];
      let faces = dice.map((d) => d.possibleFaces[Math.floor(rand(c) * d.possibleFaces.length)]);
      for (let k = 0; k < 2 && faces.filter((f) => f === "rodent").length < 3; k++) {
        faces = faces.map((f, i) => (f === "rodent" ? f : dice[i].possibleFaces[Math.floor(rand(c) * dice[i].possibleFaces.length)]));
      }
      const rodents = faces.filter((f) => f === "rodent").length;
      log(c, `${birdName(c.birdId)} rolled ${rodents} rodent${rodents === 1 ? "" : "s"}.`);
      if (rodents >= 3) yield* bonusKeep(2, 1)(c);
      yield* resetFeeder(c);
      return rodents >= 3;
    },
  "If fewer than 2 [seed] are cached on this bird, cache 2 [seed] from the supply on this bird. At any time, you may spend [seed] cached on this bird.":
    when((c) => (self(c) ? birdAt(me(c), self(c)!).cachedFood.seed < 2 : false), cacheSupply("seed", 2)),
  "Reset the birdfeeder. Cache all [invertebrate] and [rodent] from the birdfeeder on this bird, if available.": seq(
    resetFeeder,
    gainAllFromFeeder(["invertebrate", "rodent"], { cache: "must" }),
  ),
  "Draw 5 [card] from the deck. Add 1 to your hand, tuck 1 behind this bird, and discard the rest.": routeDrawn(5, { hand: 1, tuck: 1 }),
  "Tuck up to 3 [card] from your hand behind this bird. Draw 1 [card] for each card you tucked.": function* (c) {
    const n = yield* tuckFromHandCount(c, 3);
    if (n) deckToHand(c.g, c.p, n);
    return n > 0;
  },
  "For each empty slot in your [forest], gain 1 [invertebrate] from the supply. You may cache any or all of them on this bird.": gainThenMayCache(
    "invertebrate",
    emptySlots("forest"),
    5,
  ),
  "For each other bird in this habitat, tuck 1 [card] from the deck behind this bird.": tuckFromDeck(count(F.and(F.sameRow, F.notSelf))),
  "For each empty slot in your [forest], lay 1 [egg] on this bird or draw 1 [card] from the deck.": function* (c) {
    const n = emptySlots("forest")(c);
    for (let i = 0; i < n; i++) {
      const ref = self(c);
      const canLay = !!ref && birdAt(me(c), ref).eggsLaid < cardAt(me(c), ref)["Egg limit"];
      const choice = canLay
        ? yield* chooseOption(c.p, `Empty forest slot ${i + 1}/${n}`, [
            { value: "egg", label: "Lay 1 egg on this bird" },
            { value: "card", label: "Draw 1 card" },
          ])
        : "card";
      if (choice === "egg") yield* layOnSelf(1)(c);
      else yield* drawDeck(1)(c);
    }
    return n > 0;
  },
  "You may cache 1 [wild] from your supply on each of your other birds.": cacheOnBirds("wild", 15, F.notSelf, true),
  "All players draw 4 [card] from the deck, add 1 to their hands, and discard the rest. You may tuck 1 card behind this bird instead of discarding it.":
    allPlayers(function* (c) {
      const drawn = drawToSet(c, 4);
      if (!drawn.length) return false;
      const keep = yield* chooseCards(c.p, "Add 1 to your hand", "bird", drawn, 1, 1);
      keepInHand(c, keep);
      let rest = drawn.filter((x) => !keep.includes(x));
      if (c.p === c.owner && rest.length) {
        const t = yield* chooseCards(c.p, "You may tuck 1 behind this bird", "bird", rest, 0, 1);
        yield* tuckSpecific(c, t);
        rest = rest.filter((x) => !t.includes(x));
      }
      discardAll(c, rest);
      return true;
    }),
  "Roll all dice not in the birdfeeder 3 consecutive times. Each time, cache all [fish] rolled on this bird.": function* (c) {
    let n = 0;
    const ids = S(c).takenDice.map((d) => d.id);
    for (let i = 0; i < 3; i++) {
      n += rollDiceIds(c, ids).filter((f) => f.includes("fish")).length;
    }
    if (n) yield* cacheSupply("fish", n)(c);
    log(c, `${birdName(c.birdId)} rolled ${n} fish.`);
    return n > 0;
  },
  "Draw 2 [card] from the deck and add them to your hand. Then, tuck any 2 [card] from your hand behind this bird.": seq(
    drawDeck(2),
    function* (c) {
      const hand = me(c).birdHand;
      const chosen = yield* chooseCards(c.p, "Tuck 2 cards from your hand behind this bird", "bird", hand, Math.min(2, hand.length), 2);
      yield* tuckChosen(c, chosen);
      return chosen.length > 0;
    },
  ),
  "Cache up to 3 [wild] from your supply on this bird. For each, gain 1 [die] from the birdfeeder.": function* (c) {
    const before = FoodTypes.reduce((t, f) => t + me(c).food[f], 0);
    yield* cacheFromOwn("wild", 3)(c);
    const after = FoodTypes.reduce((t, f) => t + me(c).food[f], 0);
    const n = before - after;
    if (n) yield* gainFromFeeder(c.g, c.p, n);
    return n > 0;
  },
  "Choose any number of birds adjacent to this one and tuck 1 [card] from your hand behind each. For each, draw 1 [card] from the deck.": tuckOnBirds(
    F.adjacent,
    4,
    (k) => drawDeck(k),
  ),
  "Choose up to 3 birds with [seed] in their food cost. Cache 1 [seed] from the supply on each.": cacheOnBirds("seed", 3, F.eats("seed")),
  "Choose 1 other player. For each action cube on their [forest], tuck 1 [card] from the deck behind this bird.": fromCubesOfOther("forest", (k) => tuckFromDeck(k)),
};

function* chooseFoodTypeAll(c: Ctx) {
  return (yield* ask<(typeof FoodTypes)[number]>(c.p, { kind: "food", text: "Choose a food to cache", options: [...FoodTypes] }))!;
}

function* tuckChosen(c: Ctx, ids: number[]): Generator<never, void, unknown> {
  const ref = self(c);
  if (!ref) return;
  for (const id of ids) {
    removeFromHand(c.g, c.p, id);
    tuckCard(c.g, c.p, ref, id, A.hand(c.p));
  }
}

/** Deterministic random draw from the game RNG (for powers that roll dice "virtually"). */
function rand(c: Ctx): number {
  c.g.reveal();
  return nextFloat(S(c).rng);
}
