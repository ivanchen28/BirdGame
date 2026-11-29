/** Brown "when activated" powers (part 2 of 2). */
import { getBird } from "../../cardLookup";
import { FoodTypes, type FoodType } from "../../types";
import { ask } from "../engine";
import {
  A,
  birdAt,
  chooseBird,
  chooseCards,
  discardBird,
  discardFromHand,
  drawFromBirdDeck,
  feederFoods,
  gainFood,
  hummingbirdAction,
  hummingbirdActionAnywhere,
  refillTray,
  removeFromHand,
  resetTray,
  rollAllDice,
  seats,
  takeDie,
  yesNo,
} from "../ops";
import { birdName, DIE_FACE_FOODS, eggSpace, totalEggs, totalFood } from "../rules";
import { ALL_BROWN } from "./brown";
import {
  adjacentNest,
  birdIdsOf,
  copyBrown,
  drawUntilStop,
  giveCard,
  giveFood,
  hbAction,
  lookTuck,
  playExtra,
  playersFor,
  pushYourLuck,
  repeatBrown,
  rollOutsideFor,
  someoneHas,
  startingWithChoice,
  steal,
  trayDiscardAnyThenRefill,
  trayPick,
  rollAny,
  rollOneDie,
  drawDiscardCount,
} from "./brownLib";
import {
  allPlayers,
  both,
  C,
  cacheFeeder,
  cacheFromOwn,
  cacheOnBirds,
  cacheSupply,
  count,
  discardAll,
  discardCards,
  discardEgg,
  discardFood,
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
  me,
  oneOf,
  otherPlayers,
  others,
  resetFeeder,
  routeDrawn,
  S,
  self,
  seq,
  tuckFromDeck,
  tuckFromHand,
  tuckOnBirds,
  tuckSpecific,
  when,
  withOtherPlayer,
  type Ctx,
  type Effect,
} from "./lib";

const drawMayTuck = (n: number): Effect =>
  function* (c) {
    const drawn = drawToSet(c, n);
    if (!drawn.length) return false;
    const t = yield* chooseCards(c.p, "Tuck any of these behind this bird (the rest go to your hand)", "bird", drawn, 0, drawn.length);
    yield* tuckSpecific(c, t);
    keepInHand(c, drawn.filter((x) => !t.includes(x)));
    return true;
  };

/** Cache a die from the feeder on this bird, and report which food. */
function* cacheOneFromFeeder(c: Ctx, foods: FoodType[]): Generator<never, FoodType | null, unknown> {
  const picks = S(c).feederDice.flatMap((d) => DIE_FACE_FOODS[d.currentFace].filter((f) => foods.includes(f)).map((food) => ({ die: d.id, food })));
  if (!picks.length) return null;
  const pick = (yield* (ask<{ die: number; food: FoodType }>(c.p, {
    kind: "feeder",
    text: "Choose a die to cache on this bird",
    options: picks,
    remaining: 1,
    canReroll: false,
  }) as Generator<never, { die: number; food: FoodType }, unknown>))!;
  takeDie(c.g, pick.die);
  const ref = self(c);
  if (ref) {
    const { cacheFood } = OPS;
    cacheFood(c.g, c.p, ref, pick.food, 1, true);
  }
  return pick.food;
}
import * as OPS from "../ops";

const rollOneUntil = (food: FoodType, tries: number): Effect =>
  function* (c) {
    const rolls = yield* rollOneDie(c, tries, (f) => f.includes(food));
    if (!rolls.some((f) => f.includes(food))) return false;
    return yield* cacheSupply(food, 1)(c);
  };

const rollsPerBird = (h: "forest" | "grassland", needEgg: boolean): Effect =>
  function* (c) {
    const n = count(F.and(F.habitat(h), needEgg ? F.hasEggs : F.any))(c);
    if (!n) return false;
    const foods = [...new Set((yield* rollOneDie(c, n)).flat())];
    return yield* gainSupply(foods, 1)(c);
  };

export const BROWN2: Record<string, Effect> = {
  "Draw 1 [card] from the deck. If it has [seed] in its cost, tuck it behind this bird. If not, discard it and gain 1 [seed] from the supply.": function* (c) {
    const id = drawFromBirdDeck(c.g);
    if (id == null) return false;
    if ((getBird(id).Food ?? []).includes("seed")) yield* tuckSpecific(c, [id]);
    else {
      discardBird(c.g, id, A.deck);
      yield* gainSupply("seed", 1)(c);
    }
    return true;
  },
  "Discard 1 [seed]. If you do, lay up to 2 [egg] on this bird.": ifDone(discardFood("seed"), layOnSelf(2)),
  "Discard up to 3 [card] from your hand to draw that many [card].": function* (c) {
    const chosen = yield* chooseCards(c.p, "Discard up to 3 cards to draw that many", "bird", [...me(c).birdHand], 0, 3);
    for (const id of chosen) discardFromHand(c.g, c.p, id);
    if (chosen.length) yield* drawAny(chosen.length)(c);
    return chosen.length > 0;
  },
  "If this bird has 2–3 [egg] on it, lay 1 [egg] on this bird.": when((c) => {
    const ref = self(c);
    const n = ref ? birdAt(me(c), ref).eggsLaid : 0;
    return n >= 2 && n <= 3;
  }, layOnSelf(1)),
  "Choose a food in the cost of the [card] on top of the discard pile. Cache 1 of that food from the supply on this bird. You may spend food on this bird when activating a bird power.":
    function* (c) {
      const d = S(c).birdDiscard;
      if (!d.length) return false;
      const foods = (getBird(d[d.length - 1]).Food ?? []).filter((f) => (FoodTypes as readonly string[]).includes(f)) as FoodType[];
      if (!foods.length) return false;
      return yield* cacheSupply([...new Set(foods)], 1)(c);
    },
  "Discard any number of [wild] to draw that many [card].": discardFoodUpTo("wild", 99, (k) => drawAny(k)),
  "If the player to your left has a [nectar] in their personal supply, gain 1 [nectar] from the general supply.": when(someoneHas("left", "nectar"), gainSupply("nectar", 1)),
  "If you have fewer than 4 [wild] in your supply, gain 1 [die] from the birdfeeder.": when((c) => totalFood(me(c).food) < 4, gainFeeder("any", 1)),
  "Discard any number of [rodent] to gain that many [nectar] from the supply.": discardFoodUpTo("rodent", 99, (k) => gainSupply("nectar", k)),
  "Cache 1 [wild] from your supply on any bird. If you do, you may tuck 1 [card] from your hand behind this bird.": ifDone(cacheOnBirds("wild", 1, F.any, true), tuckFromHand(1)),
  "Reset the birdfeeder. If you do, gain 1 [invertebrate], [fish], or [rodent], if there is one.": seq(resetFeeder, gainFeeder(["invertebrate", "fish", "rodent"], 1)),
  "All players lay 1 [egg] on any 1 [bowl] bird. You may lay 1 [egg] on 1 additional [bowl] bird.": seq(allPlayers(layAny(1, F.nest("bowl"))), layAny(1, F.nest("bowl"))),
  "All players may discard 1 [egg] from a [wetland] bird. Each player that discards an [egg] gains 1 [wild] from the supply.": allPlayers(
    ifDone(discardEgg(F.habitat("wetland")), gainSupply("wild", 1)),
  ),
  "Discard 1 [invertebrate] to lay 2 [egg] on this bird.": ifDone(discardFood("invertebrate"), layOnSelf(2)),
  "Choose 1 other player. You both gain 1 [nectar] from the supply.": withOtherPlayer(both(gainSupply("nectar", 1))),
  "Discard 1 [card] with [invertebrate] in its food cost from the bird tray or your hand. If you do, cache 1 [invertebrate] from the supply on this bird.":
    function* (c) {
      const s = S(c);
      const inHand = me(c).birdHand.filter((id) => C.eats("invertebrate")(getBird(id)));
      const inTray = s.birdTray.filter((id): id is number => id != null && C.eats("invertebrate")(getBird(id)));
      const picked = yield* chooseCards(c.p, "Discard a card with invertebrate in its cost (hand or tray)", "bird", [...inHand, ...inTray], 0, 1);
      if (!picked.length) return false;
      const id = picked[0];
      if (inHand.includes(id)) discardFromHand(c.g, c.p, id);
      else {
        const i = s.birdTray.indexOf(id);
        s.birdTray[i] = null;
        discardBird(c.g, id, A.tray(i));
      }
      return yield* cacheSupply("invertebrate", 1)(c);
    },
  "Draw 1 [card] from the deck and add it to your hand. All other players draw 1 [card] from the deck and keep it if it can live in [wetland].": seq(
    drawDeck(1),
    otherPlayers(function* (c) {
      const id = drawFromBirdDeck(c.g);
      if (id == null) return false;
      if (getBird(id).Wetland) keepInHand(c, [id]);
      else discardBird(c.g, id, A.deck);
      return true;
    }),
  ),
  "For each bird in this column with an [egg] on it, draw 1 [card]. Keep 1 and discard the rest.": routeDrawn(count(F.and(F.sameColumn, F.hasEggs)), { hand: 1 }),
  "Steal 1 [rodent] from another player's supply and cache it on this bird. They gain 1 [die] from the birdfeeder.": steal("rodent", true),
  "Draw and discard 5 [card] from the deck. For each [fish] in their food costs, cache 1 [fish] from the supply on this bird.": drawDiscardCount("fish"),
  "Discard 1 [card] from your hand. If you do, lay 1 [egg] on this bird.": ifDone(discardCards(1), layOnSelf(1)),
  "All players may discard 1 [egg] from their [forest] to gain 1 [wild] (but not nectar) from the supply.": allPlayers(
    ifDone(discardEgg(F.habitat("forest")), gainSupply("wildNoNectar", 1)),
  ),
  "Up to 3 times, draw 1 [card] from the deck. When you stop, if the total point value is less than 6, tuck all drawn cards behind this bird. Otherwise discard them.":
    drawUntilStop(3, (ids) => ids.reduce((t, id) => t + getBird(id)["Victory points"], 0) < 6, "Tuck if total points < 6."),
  "Tuck 1 [card] from your hand behind this bird. If you do, all players gain 1 [seed] from the supply.": ifDone(tuckFromHand(1), allPlayers(gainSupply("seed", 1))),
  "Draw 1 [card].": drawAny(1),
  "Tuck up to 3 [card] from your hand behind this bird. If you tuck at least 1 [card], gain 1 [seed] from the supply.": ifDone(tuckFromHand(3), gainSupply("seed", 1)),
  "All players gain 1 [fruit] from the supply. You gain 1 additional [fruit] from the supply.": seq(allPlayers(gainSupply("fruit", 1)), gainSupply("fruit", 1)),
  "Gain 1 [fruit] from the supply, or discard 1 [fruit] to gain 1 [nectar] from the supply.": oneOf(
    ["Gain 1 fruit", gainSupply("fruit", 1)],
    ["Discard 1 fruit for 1 nectar", ifDone(discardFood("fruit"), gainSupply("nectar", 1))],
  ),
  "Draw 1 face-up [card] from the tray with a [ground] or [star] nest. You may reset or refill the tray before doing so.": trayPick(C.nest("ground"), { mayResetOrRefill: true }),
  "Choose 1-3 birds in your [wetland]. Tuck 1 [card] from your hand behind each. If you tuck at least 1 card, draw 1 [card].": tuckOnBirds(F.habitat("wetland"), 3, () => drawAny(1)),
  "Tuck 1 from your hand behind this bird. If you do, copy a brown power on the player mat of the player to your right.": ifDone(
    tuckFromHand(1),
    copyBrown((c) => playersFor(c, "right").flatMap((o) => birdIdsOf(c, o)), () => ALL_BROWN),
  ),
  "Gain 1 [nectar] from the birdfeeder, if there is one.": gainFeeder("nectar", 1),
  "Draw 3 [card] from the deck. Keep 1 of them, place 1 of them on the top of the deck, and discard the third.": function* (c) {
    const drawn = drawToSet(c, 3);
    if (!drawn.length) return false;
    const [keep] = yield* chooseCards(c.p, "Keep 1", "bird", drawn, 1, 1);
    keepInHand(c, [keep]);
    const rest = drawn.filter((x) => x !== keep);
    if (rest.length) {
      const [top] = yield* chooseCards(c.p, "Place 1 on top of the deck (the other is discarded)", "bird", rest, 1, 1);
      S(c).birdDeck.unshift(top);
      discardAll(c, rest.filter((x) => x !== top));
    }
    return true;
  },
  "Tuck 1 bird with wingspan less than 65 cm from your hand behind this bird. If you do, cache 1 [rodent] from the supply on this bird.": ifDone(
    tuckFromHand(1, { filter: C.wingspanLt(65) }),
    cacheSupply("rodent", 1),
  ),
  "Draw 1 [card] from the deck. If it has [invertebrate] in its food cost, discard it and gain 1 [invertebrate] from the supply. Otherwise, tuck it behind this bird.":
    function* (c) {
      const id = drawFromBirdDeck(c.g);
      if (id == null) return false;
      if ((getBird(id).Food ?? []).includes("invertebrate")) {
        discardBird(c.g, id, A.deck);
        return yield* gainSupply("invertebrate", 1)(c);
      }
      yield* tuckSpecific(c, [id]);
      return true;
    },
  "Tuck 1 [card] from your hand behind this bird. If you do, lay up to 2 [egg] on this bird. All other players may lay 1 [egg].": ifDone(
    tuckFromHand(1),
    seq(layOnSelf(2), otherPlayers(layAny(1))),
  ),
  "You may reset the birdfeeder. Then gain 1 [fruit] or [nectar] from the birdfeeder, if available.": gainFeeder(["fruit", "nectar"], 1, { resetFirst: "may" }),
  "Gain 1 [fruit] from the supply.": gainSupply("fruit", 1),
  "Roll all dice not in birdfeeder. If any are a [fish], gain that many [fish] from the supply and cache them on this bird.": function* (c) {
    yield* rollOutsideFor("fish")(c);
    const n = S(c).takenDice.filter((d) => DIE_FACE_FOODS[d.currentFace].includes("fish")).length;
    if (!n) return false;
    return yield* cacheSupply("fish", n)(c);
  },
  "Tuck 1 [card] from your hand behind this bird to draw 1 [card] from the deck; up to 2 times you may discard the last drawn card to draw 1 [card] from the deck.":
    ifDone(tuckFromHand(1), function* (c) {
      let id = drawFromBirdDeck(c.g);
      if (id == null) return false;
      for (let i = 0; i < 2; i++) {
        if (!(yield* yesNo(c.p, `You drew ${birdName(id)}. Discard it and draw again? (${2 - i} left)`, "Draw again", "Keep it"))) break;
        discardBird(c.g, id, A.deck);
        const next = drawFromBirdDeck(c.g);
        if (next == null) return false;
        id = next;
      }
      keepInHand(c, [id]);
      return true;
    }),
  "Roll all dice not in birdfeeder. If you roll at least 1 [rodent], gain 1 [rodent] from the supply and cache 1 [rodent] on this bird from the supply.": ifDone(
    rollOutsideFor("rodent"),
    seq(gainSupply("rodent", 1), cacheSupply("rodent", 1)),
  ),
  "Choose a food type. All players who do not have it in their personal supply may gain 1 of that food from the general supply.": function* (c) {
    const f = (yield* ask<FoodType>(c.p, { kind: "food", text: "Choose a food type", options: [...FoodTypes] }))!;
    for (const p of seats(S(c), c.p)) if (S(c).players[p].food[f] === 0) gainFood(c.g, p, f);
    return true;
  },
  "Each player may roll any 1 [die] and gain that food from the supply.": allPlayers(function* (c) {
    const [foods] = yield* rollAny(c, 1);
    if (!foods?.length) return false;
    return yield* gainSupply(foods, 1)(c);
  }),
  "Attract or return 1 [mango] or [topaz] hummingbird.": hbAction(["mango", "topaz"]),
  "If at least 1 [cavity] bird is adjacent to this bird, lay 1 [egg] on this bird. If at least 3 [cavity] birds are adjacent to this bird, lay 1 additional [egg] on this bird.":
    adjacentNest("cavity"),
  "All players gain 1 [fish] from the supply.": allPlayers(gainSupply("fish", 1)),
  "If there is an egg on an adjacent bird, draw 1 [card]. If not, lay 1 [egg] on this bird.": function* (c) {
    if (count(F.and(F.adjacent, F.hasEggs))(c) > 0) return yield* drawAny(1)(c);
    return yield* layOnSelf(1)(c);
  },
  "Remove any 1 [die] from the birdfeeder, then gain 1 [seed] from the supply.": function* (c) {
    const dice = S(c).feederDice;
    if (dice.length) {
      const id = (yield* ask<number>(c.p, { kind: "die", text: "Remove which die from the birdfeeder?", options: dice.map((d) => d.id) }))!;
      takeDie(c.g, id);
    }
    return yield* gainSupply("seed", 1)(c);
  },
  "Discard any number of [seed]. Lay 1 [egg] on this bird for each discarded [seed].": function* (c) {
    const ref = self(c);
    if (!ref) return false;
    return yield* discardFoodUpTo("seed", eggSpace(me(c), ref), (k) => layOnSelf(k))(c);
  },
  "If at least 1 [bowl] bird is adjacent to this bird, lay 1 [egg] on this bird. If at least 3 [bowl] birds are adjacent to this bird, lay 1 additional [egg] on this bird.":
    adjacentNest("bowl"),
  "If the player to your right has a [nectar] in their personal supply, gain 1 [nectar] from the general supply.": when(someoneHas("right", "nectar"), gainSupply("nectar", 1)),
  "Activate a “When Activated” (brown) power on an adjacent bird.": repeatBrown((r, c) => F.adjacent(me(c), r, c)),
  "All players lay 1 [egg] on any 1 [cavity] bird. You may lay 1 [egg] on 1 additional [cavity] bird.": seq(allPlayers(layAny(1, F.nest("cavity"))), layAny(1, F.nest("cavity"))),
  "Roll any 1 [die] up to 3 times. If you roll at least 1 [invertebrate], cache 1 [invertebrate] from the supply on this bird.": rollOneUntil("invertebrate", 3),
  "Draw 1 [card] from the deck and add it to your hand. All other players draw 1 [card] from the deck and add it to their hand if the bird has a [invertebrate] or [seed] in its food cost.":
    seq(
      drawDeck(1),
      otherPlayers(function* (c) {
        const id = drawFromBirdDeck(c.g);
        if (id == null) return false;
        if (C.eats("invertebrate", "seed")(getBird(id))) keepInHand(c, [id]);
        else discardBird(c.g, id, A.deck);
        return true;
      }),
    ),
  "Tuck 1 [card] from the tray with wingspan less than 65cm behind this bird, or cache 1 [rodent] from the birdfeeder on this bird, if available.": oneOf(
    ["Tuck a tray card (< 65cm)", trayPick(C.wingspanLt(65), { tuck: true })],
    ["Cache a rodent from the birdfeeder", cacheFeeder("rodent", 1)],
  ),
  "Choose 1 other player. You both lay 1 [egg].": withOtherPlayer(both(layAny(1))),
  "Draw 1 [card] from the deck, then tuck 1 [card] from your hand behind this bird.": seq(drawDeck(1), tuckFromHand(1)),
  "Choose any 2 [die]. Roll them up to 3 times. Each time, if you roll at least 1 [invertebrate] or [fish], cache 1 here. If not, stop and return all food cached here this turn.":
    pushYourLuck(2, ["invertebrate", "fish"]),
  "Reset the birdfeeder. Starting with you, each player gains 1 [die] from the birdfeeder.": seq(resetFeeder, allPlayers(gainFeeder("any", 1))),
  "Tuck 1 [card] from your hand behind this bird. If you do, gain 1 [invertebrate] or [seed] from the supply.": ifDone(tuckFromHand(1), gainSupply(["invertebrate", "seed"], 1)),
  "Lay 1 [egg] on an adjacent bird.": layAny(1, F.adjacent),
  "Discard 1 [nectar] to the “spent nectar” space for your [forest]. If you do, gain 2 [die] from the birdfeeder.": ifDone(
    discardFood("nectar", 1, { optional: true, habitat: "forest" }),
    gainFeeder("any", 2),
  ),
  "Give 1 [card] from your hand to another player. If you do, draw 2 [card].": ifDone(giveCard, drawAny(2)),
  "All players gain 1 [seed] from the supply.": allPlayers(gainSupply("seed", 1)),
  "Count the [egg] on all of your birds. If the total is fewer than 6 [egg], lay 1 [egg] on this bird.": when((c) => totalEggs(me(c)) < 6, layOnSelf(1)),
  "Steal 1 [invertebrate] from another player's supply and cache it on this bird. They gain 1 [die] from the birdfeeder.": steal("invertebrate", true),
  "Gain from the supply 1 [wild] (not nectar) of a type not in the birdfeeder.": function* (c) {
    const present = feederFoods(S(c));
    const options = FoodTypes.filter((f) => f !== "nectar" && !present.includes(f));
    if (!options.length) return false;
    return yield* gainSupply(options, 1)(c);
  },
  "Discard 1 [card] from your hand to lay 1 [egg] on any bird.": ifDone(discardCards(1), layAny(1)),
  "If the player to your left has an [invertebrate] in their personal supply, gain 1 [invertebrate] from the general supply.": when(
    someoneHas("left", "invertebrate"),
    gainSupply("invertebrate", 1),
  ),
  "Tuck 1 [card] from your hand behind this bird to gain 1 [die] from the birdfeeder.": ifDone(tuckFromHand(1), gainFeeder("any", 1)),
  "If another player has any [rodent] in their personal supply, gain 1 [rodent] from the general supply.": when(someoneHas("another", "rodent"), gainSupply("rodent", 1)),
  "From the general supply, gain 1 [wild] of a type in another player’s personal supply.": function* (c) {
    const types = FoodTypes.filter((f) => others(c).some((o) => S(c).players[o].food[f] > 0));
    if (!types.length) return false;
    return yield* gainSupply(types, 1)(c);
  },
  "Lay 1 [egg] on each bird in this column, including this one.": layOnEach(F.sameColumn),
  "Discard 1 [seed] to reset the birdfeeder. If you do, gain all [seed] from the birdfeeder, if available, and cache all [rodent] from the birdfeeder on this bird, if available.":
    ifDone(discardFood("seed"), seq(resetFeeder, gainAllFromFeeder("seed"), gainAllFromFeeder("rodent", { cache: "must" }))),
  "If the player to your left or right has an [invertebrate] in their personal supply, gain 1 [invertebrate] from the general supply.": when(
    someoneHas("leftOrRight", "invertebrate"),
    gainSupply("invertebrate", 1),
  ),
  "If you have at least 1 [fruit] in your supply, lay 1 [egg] on this bird.": when((c) => me(c).food.fruit > 0, layOnSelf(1)),
  "Discard any number of [card] from the tray, then refill it. If at least 1 of the discarded birds is a [predator], lay 1 [egg] on this bird.": trayDiscardAnyThenRefill(
    (b) => !!b.Predator,
    layOnSelf(1),
  ),
  "Give 1 [nectar] from your supply to another player. If you do, lay 2 [egg] on this bird or gain 2 [die] from the birdfeeder.": ifDone(
    giveFood("nectar"),
    oneOf(["Lay 2 eggs on this bird", layOnSelf(2)], ["Gain 2 dice from the birdfeeder", gainFeeder("any", 2)]),
  ),
  "Choose 1 other player. You both gain 1 [invertebrate] from the supply.": withOtherPlayer(both(gainSupply("invertebrate", 1))),
  "Attract or return 1 [brilliant] or [emerald] hummingbird.": hbAction(["brilliant", "emerald"]),
  "Roll any 2 [die]. If you roll at least 1 [fish], cache 1 [fish] from the supply on this bird. All players may discard 1 [card] from their hand to gain 1 [fish] from the supply.":
    seq(
      function* (c) {
        if (!(yield* rollAny(c, 2)).some((f) => f.includes("fish"))) return false;
        return yield* cacheSupply("fish", 1)(c);
      },
      allPlayers(ifDone(discardCards(1), gainSupply("fish", 1))),
    ),
  "If there are no [rodent] in the birdfeeder, gain 1 [invertebrate] from the supply.": when((c) => !feederFoods(S(c)).includes("rodent"), gainSupply("invertebrate", 1)),
  "All players lay 1 [egg]. You lay 1 additional [egg].": seq(allPlayers(layAny(1)), layAny(1)),
  "Cache 1 [seed] or [fruit] from the birdfeeder on this bird, if available. When playing a bird, you may spend [wild] cached on this bird as any food type (except [nectar]).":
    cacheFeeder(["seed", "fruit"], 1),
  "Cache 1 [wild] from your supply on this bird or tuck 1 [card] from your hand behind this bird. If you do either, tuck 1 [card] from the deck behind this bird.": ifDone(
    oneOf(["Cache 1 food from your supply", cacheFromOwn("wild", 1)], ["Tuck 1 card from your hand", tuckFromHand(1)]),
    tuckFromDeck(1),
  ),
  "Gain 1 [seed] or [fruit] from the birdfeeder, if available.": gainFeeder(["seed", "fruit"], 1),
  "Tuck up to 3 [card] from your hand behind this bird. If you tuck at least 1 [card], gain 1 [invertebrate] from the supply.": ifDone(tuckFromHand(3), gainSupply("invertebrate", 1)),
  "Draw 1 face-up [card] from the tray with a [platform] or [star] nest. You may reset or refill the tray before doing so.": trayPick(C.nest("platform"), { mayResetOrRefill: true }),
  "Draw and discard 1 [card] from the deck. If it has [invertebrate] in its food cost, gain 1 [invertebrate] from the supply.": function* (c) {
    const id = drawFromBirdDeck(c.g);
    if (id == null) return false;
    discardBird(c.g, id, A.deck);
    if (!C.eats("invertebrate")(getBird(id))) return false;
    return yield* gainSupply("invertebrate", 1)(c);
  },
  "Reset the birdfeeder. Cache 1 [invertebrate], [fish], or [rodent] from the birdfeeder on this bird, if available.": seq(resetFeeder, cacheFeeder(["invertebrate", "fish", "rodent"])),
  "Look at a [card] from the deck. If it can live in [wetland], tuck it behind this bird. If not, discard it.": lookTuck(C.habitat("wetland")),
  "Draw 1 face-up [card] from the tray with a wingspan less than 75cm and tuck it behind this bird.": trayPick(C.wingspanLt(75), { tuck: true }),
  "Discard 1 [invertebrate]. If you do, gain 1 [nectar] from the supply.": ifDone(discardFood("invertebrate"), gainSupply("nectar", 1)),
  "Discard 1 cached [wild] from any bird to lay 2 [egg] on this bird.": function* (c) {
    const pl = me(c);
    const ref = yield* chooseBird(c.g, c.p, "Discard a cached food from which bird?", (r) => FoodTypes.some((f) => birdAt(pl, r).cachedFood[f] > 0), true);
    if (!ref) return false;
    const b = birdAt(pl, ref);
    const f = FoodTypes.find((x) => b.cachedFood[x] > 0)!;
    b.cachedFood[f]--;
    return yield* layOnSelf(2)(c);
  },
  "Give 1 [fish] from your supply to another player. If you do, tuck 1 [card] from the deck behind this bird and lay 1 [egg] on this bird.": ifDone(
    giveFood("fish"),
    seq(tuckFromDeck(1), layOnSelf(1)),
  ),
  "Each player may discard 1 [egg] to draw 1 [card] from the deck.": allPlayers(ifDone(discardEgg(), drawDeck(1))),
  "Give 1 [card] from your hand to another player. If you do, lay 2 [egg] on this bird.": ifDone(giveCard, layOnSelf(2)),
  "Reset the birdfeeder. Cache 1 [invertebrate] or [rodent] from the birdfeeder on this bird, if available. If you do, all players gain 1 of that food from the supply.":
    function* (c) {
      rollAllDice(c.g, c.p);
      const f = yield* cacheOneFromFeeder(c, ["invertebrate", "rodent"]);
      if (!f) return false;
      return yield* allPlayers(gainSupply(f, 1))(c);
    },
  "Draw 2 [card]. All other players draw 1 [card] from the deck.": seq(drawAny(2), otherPlayers(drawDeck(1))),
  "Gain 1 [seed] from the supply or tuck 1 [card] from the deck behind this bird.": oneOf(["Gain 1 seed", gainSupply("seed", 1)], ["Tuck 1 card from the deck", tuckFromDeck(1)]),
  "Tuck 1 [card] from your hand behind this bird to draw 1 [card]. You may reset the bird tray first.": ifDone(
    tuckFromHand(1),
    seq(function* (c) {
      if (yield* yesNo(c.p, "Reset the bird tray first?")) resetTray(c.g);
      return true;
    }, drawAny(1)),
  ),
  "Tuck 1 [card] from your hand behind this bird to return 1 hummingbird.": ifDone(tuckFromHand(1), function* (c) {
    return yield* hummingbirdActionAnywhere(c.g, c.p, { mode: "return" });
  }),
  "You may reset the birdfeeder. Gain 1 [invertebrate] and/or 1 [fruit] from the birdfeeder. If you do, all other players may gain 1 [invertebrate] or 1 [fruit] from the supply.":
    function* (c) {
      if (yield* yesNo(c.p, "Reset the birdfeeder first?")) rollAllDice(c.g, c.p);
      const a = yield* gainFeeder("invertebrate", 1)(c);
      const b = yield* gainFeeder("fruit", 1)(c);
      if (!a && !b) return false;
      yield* otherPlayers(gainSupply(["invertebrate", "fruit"], 1))(c);
      return true;
    },
  "All players may take a hummingbird action, starting with the player of your choice.": startingWithChoice(function* (c) {
    if (!(yield* yesNo(c.p, "Take a hummingbird action?"))) return false;
    return yield* hummingbirdActionAnywhere(c.g, c.p);
  }),
  "Discard 1 [egg] from any bird. If you do, play another bird in your [forest]. Pay its normal food and egg cost.": ifDone(discardEgg(), playExtra(["forest"])),
  "All players gain 1 [nectar] from the supply.": allPlayers(gainSupply("nectar", 1)),
  "If at least 1 [platform] bird is adjacent to this bird, lay 1 [egg] on this bird. If at least 3 [platform] birds are adjacent to this bird, lay 1 additional [egg] on this bird.":
    adjacentNest("platform"),
  "Draw the [card] in the bird tray that has the largest wingspan.": function* (c) {
    const ids = S(c).birdTray.filter((x): x is number => x != null);
    if (!ids.length) return false;
    const max = Math.max(...ids.map((id) => Number(getBird(id).Wingspan) || 0));
    return yield* trayPick((b) => (Number(b.Wingspan) || 0) === max)(c);
  },
  "If the player to your right has an [invertebrate] in their supply, cache 1 [invertebrate] from the general supply on this bird.": when(
    someoneHas("right", "invertebrate"),
    cacheSupply("invertebrate", 1),
  ),
  "Discard 1 [invertebrate] to draw 2 [card]. You may tuck 1 or both of them behind this bird.": ifDone(discardFood("invertebrate"), drawMayTuck(2)),
  "Tuck 1 [card] from your hand behind this bird, or discard 1 tucked [card] from behind this bird to draw 3 [card].": oneOf(
    ["Tuck 1 card from your hand", tuckFromHand(1)],
    [
      "Discard 1 tucked card to draw 3",
      function* (c) {
        const ref = self(c);
        if (!ref) return false;
        const b = birdAt(me(c), ref);
        const id = b.tuckedCardIds.pop();
        if (id == null) return false;
        S(c).birdDiscard.push(id);
        return yield* drawAny(3)(c);
      },
    ],
  ),
  "Reset the birdfeeder. Cache 1 [rodent] from the birdfeeder on this bird, if available.": seq(resetFeeder, cacheFeeder("rodent", 1)),
  "Draw and discard 1 [card] from the deck. If it has a “When Activated” (brown) power, you may copy that power.": function* (c) {
    const id = drawFromBirdDeck(c.g);
    if (id == null) return false;
    discardBird(c.g, id, A.deck);
    const eff = getBird(id).Color === "brown" ? ALL_BROWN[getBird(id)["Power text"] ?? ""] : undefined;
    if (!eff || !(yield* yesNo(c.p, `Copy ${birdName(id)}'s power?`))) return false;
    return yield* eff(c);
  },
  "Gain 1 [seed] from the supply.": gainSupply("seed", 1),
  "Gain 1 face-up [card] that can live in [wetland].": trayPick(C.habitat("wetland")),
  "Cache 1 [wild] from your supply on this bird.": cacheFromOwn("wild", 1),
  "Roll any 1 [die]. If you roll a [invertebrate], cache 1 [invertebrate] from the supply on this bird. All players may discard 1 [card] from their hand to gain 1 [invertebrate] from the supply.":
    seq(rollOneUntil("invertebrate", 1), allPlayers(ifDone(discardCards(1), gainSupply("invertebrate", 1)))),
  "Discard 1 [wild] to draw and discard 1 [card] from the deck. If it has a beak that points left, lay 2 [egg] on this bird; otherwise, lay 1 [egg] on this bird.":
    ifDone(discardFood("wild"), function* (c) {
      const id = drawFromBirdDeck(c.g);
      if (id == null) return false;
      discardBird(c.g, id, A.deck);
      const left = /L/.test(getBird(id)["Beak direction"] ?? "");
      return yield* layOnSelf(left ? 2 : 1)(c);
    }),
  "Choose any 1 [die]. Roll it one for each of your [wetland] birds. If you roll at least 1 [fish], gain 1 from the supply. You may cache it on this bird.":
    function* (c) {
      const n = me(c).habitats.wetland.birds.length;
      if (!(yield* rollOneDie(c, n)).some((f) => f.includes("fish"))) return false;
      if (yield* yesNo(c.p, "Cache the fish on this bird?", "Cache it", "Keep it")) return yield* cacheSupply("fish", 1)(c);
      return yield* gainSupply("fish", 1)(c);
    },
  "Tuck 1 [card] from your hand behind this bird to return the hummingbird from this row.": ifDone(tuckFromHand(1), function* (c) {
    const ref = self(c);
    if (!ref) return false;
    return yield* hummingbirdAction(c.g, c.p, ref.habitat, { mode: "return" });
  }),
  "Tuck 1 [card] from your hand behind this bird. If you do, all players gain 1 [nectar] from the supply.": ifDone(tuckFromHand(1), allPlayers(gainSupply("nectar", 1))),
  "Discard 1 [egg] to draw 1 [card]. You may discard 1 additional [egg] to draw 2 additional [card].": ifDone(
    discardEgg(),
    seq(drawAny(1), ifDone(discardEgg(), drawAny(2))),
  ),
  "Copy a brown power on one bird in the [forest] of the player to your right.": copyBrown((c) => playersFor(c, "right").flatMap((o) => birdIdsOf(c, o, "forest")), () => ALL_BROWN),
  "All players draw 1 [card] from the deck. You may also trade a [card] from your hand with a [card] in the tray.": seq(allPlayers(drawDeck(1)), tradeWithTray),
  "Discard 1 [wild], [egg], or [card] to gain 2 [die] from the birdfeeder. Cache 1 of them on this bird.": function* (c) {
    const opts: [string, Effect][] = [];
    if (totalFood(me(c).food) > 0) opts.push(["Discard 1 food", discardFood("wild")]);
    if (totalEggs(me(c)) > 0) opts.push(["Discard 1 egg", discardEgg()]);
    if (me(c).birdHand.length) opts.push(["Discard 1 card", discardCards(1)]);
    opts.push(["Don't use", function* () { return false; }]);
    if (!(yield* oneOf(...opts)(c))) return false;
    const before = { ...me(c).food };
    yield* gainFeeder("any", 2)(c);
    const gained = FoodTypes.filter((f) => me(c).food[f] > before[f]);
    const ref = self(c);
    if (gained.length && ref) {
      const f = (yield* ask<FoodType>(c.p, { kind: "food", text: "Cache which of them on this bird?", options: gained }))!;
      me(c).food[f]--;
      OPS.cacheFood(c.g, c.p, ref, f, 1, true);
    }
    return true;
  },
  "Reset the birdfeeder. Cache 1 [invertebrate] or [rodent] from the birdfeeder (if available) on this bird.": seq(resetFeeder, cacheFeeder(["invertebrate", "rodent"])),
  "Discard 1 [seed] from your supply. If you do, lay 2 [egg] on this bird.": ifDone(discardFood("seed"), layOnSelf(2)),
  "Cache 1 [invertebrate] from your supply on this bird to lay 1 [egg] on this bird.": ifDone(cacheFromOwn("invertebrate", 1), layOnSelf(1)),
  "Gain 1 [invertebrate] from the supply. Other players may discard 1 [egg] to do the same.": seq(
    gainSupply("invertebrate", 1),
    otherPlayers(ifDone(discardEgg(), gainSupply("invertebrate", 1))),
  ),
  "Attract or return 1 [bee] or [topaz] hummingbird.": hbAction(["bee", "topaz"]),
  "Give 1 [invertebrate] from your personal supply to another player to gain 2 [invertebrate] from the general supply.": ifDone(giveFood("invertebrate"), gainSupply("invertebrate", 2)),
  "All players may return 1 hummingbird, starting with the player of your choice.": startingWithChoice(function* (c) {
    if (!(yield* yesNo(c.p, "Return a hummingbird?"))) return false;
    return yield* hummingbirdActionAnywhere(c.g, c.p, { mode: "return" });
  }),
  "Copy a brown power on one bird in the [forest] of the player to your left.": copyBrown((c) => playersFor(c, "left").flatMap((o) => birdIdsOf(c, o, "forest")), () => ALL_BROWN),
  "Discard 1 [seed] to lay 1 [egg] each on the bird(s) immediately to the left and right of this bird. You may discard 1 additional [seed] to lay 1 [egg] on this bird.":
    ifDone(discardFood("seed"), seq(layOnEach(F.leftRight), ifDone(discardFood("seed"), layOnSelf(1)))),
  "Tuck 1 [card] from your hand behind this bird. If you do, gain 1 [invertebrate] from the supply.": ifDone(tuckFromHand(1), gainSupply("invertebrate", 1)),
  "Discard 1 [invertebrate] to take 1 hummingbird action.": ifDone(discardFood("invertebrate"), function* (c) {
    return yield* hummingbirdActionAnywhere(c.g, c.p);
  }),
  "If you have gained a [invertebrate] from the birdfeeder on this turn, gain 1 [fruit] from the supply.": when(
    (c) => S(c).turnEvents.some((e) => e.t === "gain" && e.food === "invertebrate" && e.fromFeeder),
    gainSupply("fruit", 1),
  ),
  "Attract or return 1 [bee] or [brilliant] hummingbird.": hbAction(["bee", "brilliant"]),
  "Refill the bird tray. If you do, you may trade 1 [card] from your hand with 1 [card] in the tray.": seq(function* (c) {
    refillTray(c.g);
    return true;
  }, tradeWithTray),
  "Look at a [card] from the deck. If its wingspan is over 65cm, tuck it behind this bird and cache 1 [rodent] from the supply on this bird. If not, discard it.":
    lookTuck(C.wingspanGt(65), cacheSupply("rodent", 1)),
  "All players lay 1 [egg] on any 1 [ground] bird. You may lay 1 [egg] on 1 additional [ground] bird.": seq(allPlayers(layAny(1, F.nest("ground"))), layAny(1, F.nest("ground"))),
  "Discard 1 [fish] to draw 2 [card]. You may tuck 1 or both of them behind this bird.": ifDone(discardFood("fish"), drawMayTuck(2)),
  "Roll all [die] that are in the birdfeeder. Cache 1 [invertebrate] and/or 1 [rodent] on this bird, if available, then reset the birdfeeder.": function* (c) {
    const s = S(c);
    s.feederDice = s.feederDice.map((d) => ({ ...d, currentFace: d.possibleFaces[Math.floor(rnd(c) * d.possibleFaces.length)] }));
    s.feederRolls++;
    c.g.emit({ t: "roll" });
    const foods = feederFoods(s);
    let any = false;
    for (const f of ["invertebrate", "rodent"] as FoodType[]) if (foods.includes(f)) any = (yield* cacheSupply(f, 1)(c)) || any;
    yield* resetFeeder(c);
    return any;
  },
  "Cache 1 [invertebrate] from your supply on this bird to draw 1 [card] from the deck.": ifDone(cacheFromOwn("invertebrate", 1), drawDeck(1)),
  "Reset the birdfeeder. Gain 1 [fish] or 1 [rodent] from the birdfeeder, if there is one, and cache it on this bird.": seq(resetFeeder, cacheFeeder(["fish", "rodent"], 1)),
  "For each bird in your [forest] with an egg on it, roll any 1 [die]. Choose 1 type of food you rolled and gain 1 of that food from the supply.": rollsPerBird("forest", true),
  "Tuck 1 [card] from your hand behind this bird. If you do, gain 1 [invertebrate], [seed], or [fruit] from the birdfeeder.": ifDone(
    tuckFromHand(1),
    gainFeeder(["invertebrate", "seed", "fruit"], 1),
  ),
  "Reset the birdfeeder and gain all [fish], if there are any. You may cache any or all of them on this bird.": seq(resetFeeder, gainAllFromFeeder("fish", { cache: "may" })),
  "Choose any 1 [die]. Roll it up to 3 times. Each time, if you roll a [invertebrate], [fish], or [rodent], cache 1 here. If not, stop and return all food cached here this turn.":
    pushYourLuck(1, ["invertebrate", "fish", "rodent"]),
  "Tuck 1 [card] from your hand behind this bird. If you do, lay 1 [egg] on any bird.": ifDone(tuckFromHand(1), layAny(1)),
  "Choose 1–3 birds in this column. Tuck 1 [card] from your hand behind each. If you tuck at least 1 card, draw 1 [card].": tuckOnBirds(F.sameColumn, 3, () => drawAny(1)),
  "Draw 1 face-up [card] from the tray with a [bowl] or [star] nest. You may reset or refill the tray before doing so.": trayPick(C.nest("bowl"), { mayResetOrRefill: true }),
  "Cache 1 [invertebrate], [seed], or [fruit] from the birdfeeder on this bird, if there is one.": cacheFeeder(["invertebrate", "seed", "fruit"], 1),
  "Draw the [card] in the middle slot of the bird tray.": function* (c) {
    const s = S(c);
    const id = s.birdTray[1];
    if (id == null) return false;
    s.birdTray[1] = null;
    keepInHand(c, [id], A.tray(1));
    return true;
  },
  "All players may discard 1 [seed] from their supply to lay 1 [egg].": allPlayers(ifDone(discardFood("seed"), layAny(1))),
};

function* tradeWithTray(c: Ctx): Generator<never, boolean, unknown> {
  const s = S(c);
  const tray = s.birdTray.filter((x): x is number => x != null);
  if (!tray.length || !me(c).birdHand.length || !(yield* (yesNo(c.p, "Trade a card from your hand with one in the tray?") as Generator<never, boolean, unknown>))) return false;
  const [give] = yield* (chooseCards(c.p, "Give which card from your hand?", "bird", [...me(c).birdHand], 1, 1) as Generator<never, number[], unknown>);
  const [take] = yield* (chooseCards(c.p, "Take which tray card?", "bird", tray, 1, 1) as Generator<never, number[], unknown>);
  const i = s.birdTray.indexOf(take);
  removeFromHand(c.g, c.p, give);
  s.birdTray[i] = give;
  keepInHand(c, [take], A.tray(i));
  return true;
}

function rnd(c: Ctx): number {
  c.g.reveal();
  return OPS_RNG.nextFloat(S(c).rng);
}
import * as OPS_RNG from "../rng";

