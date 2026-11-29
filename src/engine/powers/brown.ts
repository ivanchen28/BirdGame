/** Brown "when activated" powers (part 1 of 2; see brown2.ts). */
import { getBird } from "../../cardLookup";
import { FoodTypes, HabitatTypes, HummingbirdGroups, type FoodType, type HummingbirdGroup } from "../../types";
import { ask } from "../engine";
import {
  A,
  advanceTrack,
  birdAt,
  cardAt,
  chooseBird,
  chooseCards,
  choosePlayer,
  deckToHand,
  discardBird,
  discardFromHand,
  drawFromBirdDeck,
  feederFoods,
  gainFood,
  layEggOn,
  refillTray,
  removeEgg,
  removeFromHand,
  resetTray,
  rollAllDice,
  seats,
  spendFood,
  takeDie,
  tuckCard,
  yesNo,
} from "../ops";
import { shuffleInPlace } from "../rng";
import { birdName, DIE_FACE_FOODS, eggSpace, slotsUsed, totalFood } from "../rules";
import { BROWN2 } from "./brown2";
import {
  adjacentNest,
  attract,
  drawDiscardCount,
  drawLater,
  fewest,
  giveFood,
  hbAction,
  hbGroup,
  hbIn,
  ifHandSize,
  keepOneReturnRest,
  lookTuck,
  playExtra,
  returnHb,
  rollOutsideFor,
  startingWithChoice,
  trayDiscardAnyThenRefill,
  birdIdsOf,
  copyBrown,
  drawAndCheck,
  drawUntilStop,
  moveIfRightmost,
  playersFor,
  pushYourLuck,
  repeatBrown,
  someoneHas,
  steal,
  trayPick,
  chooseDice,
  oppositeFoods,
  rollAny,
  rollDiceIds,
  rollOneDie,
  takeOutOfFeeder,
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
  layOnSelf,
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
  tuckOnBirds,
  tuckSpecific,
  when,
  withOtherPlayer,
  type Effect,
} from "./lib";

export const BROWN: Record<string, Effect> = {
  "Tuck 1 [card] from your hand behind this bird. If you do, draw 1 [card].": ifDone(tuckFromHand(1), drawAny(1)),
  "If this bird is to the right of all other birds in its habitat, move it to another habitat.": moveIfRightmost,
  "Roll all dice not in birdfeeder. If any are [rodent], cache 1 [rodent] from the supply on this bird.": ifDone(rollOutsideFor("rodent"), cacheSupply("rodent", 1)),
  "Gain 1 [seed] from the birdfeeder, if available. You may cache it on this bird.": gainFeeder("seed", 1, { cache: "may" }),
  "Roll all dice not in birdfeeder. If any are [fish], cache 1 [fish] from the supply on this bird.": ifDone(rollOutsideFor("fish"), cacheSupply("fish", 1)),
  "Look at a [card] from the deck. If less than 75cm, tuck it behind this bird. If not, discard it.": lookTuck(C.wingspanLt(75)),
  "Tuck 1 [card] from your hand behind this bird. If you do, you may also lay 1 [egg] on this bird.": ifDone(tuckFromHand(1), layOnSelf(1)),
  "All players draw 1 [card] from the deck.": allPlayers(drawDeck(1)),
  "Cache 1 [seed] from the supply on this bird.": cacheSupply("seed", 1),
  "Draw 2 [card]. If you do, discard 1 [card] from your hand at the end of your turn.": drawLater(2, 1),
  "Lay 1 [egg] on any bird.": layAny(1),
  "Gain 1 [invertebrate] from the supply.": gainSupply("invertebrate", 1),
  "Lay 1 [egg] on this bird.": layOnSelf(1),
  "Discard 1 [egg] from any of your other birds to gain 1 [wild] from the supply.": ifDone(discardEgg(F.notSelf), gainSupply("wild", 1)),
  "Draw 1 [card]. If you do, discard 1 [card] from your hand at the end of your turn.": drawLater(1, 1),
  "Discard 1 [seed] to tuck 2 [card] from the deck behind this bird.": ifDone(discardFood("seed"), tuckFromDeck(2)),
  "Discard all remaining face-up [card] and refill the tray. If you do, draw 1 of the new face-up [card].": function* (c) {
    resetTray(c.g);
    return yield* trayPick(() => true)(c);
  },
  "Look at a [card] from the deck. If less than 100cm, tuck it behind this bird. If not, discard it.": lookTuck(C.wingspanLt(100)),
  "Player(s) with the fewest birds in their [wetland] draw 1 [card].": fewest("wetland", drawDeck(1)),
  "Gain 1 [die] from the birdfeeder.": gainFeeder("any", 1),
  "Discard 1 [fish] to tuck 2 [card] from the deck behind this bird.": ifDone(discardFood("fish"), tuckFromDeck(2)),
  "Each player gains 1 [die] from the birdfeeder, starting with the player of your choice.": startingWithChoice(gainFeeder("any", 1)),
  "All players gain 1 [fruit] from the supply.": allPlayers(gainSupply("fruit", 1)),
  "Choose a food type. All players gain 1 of that food from the supply.": function* (c) {
    const f = (yield* ask<FoodType>(c.p, { kind: "food", text: "Choose a food type for all players", options: [...FoodTypes] }))!;
    return yield* allPlayers(gainSupply(f, 1))(c);
  },
  "Discard 1 [egg] from any of your other birds to gain 2 [wild] from the supply.": ifDone(discardEgg(F.notSelf), gainSupply("wild", 2)),
  "Gain 1 [seed] from the supply and cache it on this card. At any time, you may spend [seed] cached on this card.": cacheSupply("seed", 1),
  "Choose 1-5 birds in this habitat. Tuck 1 [card] from your hand behind each.": tuckOnBirds(F.sameRow, 5),
  "Tuck 1 [card] from your hand behind this bird. If you do, gain 1 [seed] from the supply.": ifDone(tuckFromHand(1), gainSupply("seed", 1)),
  "All players gain 1 [invertebrate] from the supply.": allPlayers(gainSupply("invertebrate", 1)),
  "Up to 3 times, draw 1 [card] from the deck. When you stop, if the birds' total wingspan is less than 110 cm, tuck them behind this bird. If not, discard them.":
    drawUntilStop(3, (ids) => ids.reduce((t, id) => t + Number(getBird(id).Wingspan || 0), 0) < 110, "Tuck if total wingspan < 110cm."),
  "Discard 1 [egg] to draw 2 [card].": ifDone(discardEgg(), drawAny(2)),
  "Repeat a brown power on another bird in this habitat.": repeatBrown((r, c) => r.habitat === self(c)?.habitat),
  "Draw 1 [card] for each empty card slot in this row. At the end of your turn, keep 1 and discard the rest.": function* (c) {
    const ref = self(c);
    if (!ref) return false;
    const n = 5 - slotsUsed(me(c), ref.habitat);
    return yield* drawLater(n, Math.max(0, n - 1))(c);
  },
  "Draw 2 [card] from the deck. Keep 1 and give the other to another player.": routeDrawn(2, { hand: 1, give: 1 }),
  "Gain 1 [invertebrate] or [fruit] from the birdfeeder, if available.": gainFeeder(["invertebrate", "fruit"], 1),
  "Reset the birdfeeder. Cache 1 [invertebrate] or [fish] from the birdfeeder on this bird, if available.": seq(resetFeeder, cacheFeeder(["invertebrate", "fish"])),
  "Draw and discard 1 [card] from the deck. If it has [invertebrate] in its food cost, gain 1 [invertebrate] from the supply and cache 1 [invertebrate] from the supply on this bird.":
    drawAndCheck(() => "discard", (card) => (card.Food ?? []).includes("invertebrate") ? seq(gainSupply("invertebrate", 1), cacheSupply("invertebrate", 1)) : seq()),
  "Attract 1 hummingbird to another row.": attract(true),
  "Reset the birdfeeder. Cache all [fish] from the birdfeeder on this bird, if available.": seq(resetFeeder, gainAllFromFeeder("fish", { cache: "must" })),
  "Tuck up to 2 [card] from your hand behind this bird. If you tuck at least 1, gain 1 [invertebrate] from the supply.": ifDone(tuckFromHand(2), gainSupply("invertebrate", 1)),
  "Lay 1 [egg] on a bird with no [egg].": layAny(1, F.noEggs),
  "All players may tuck 1 [card] from their hand behind a bird in their [wetland]. If you do, also tuck 1 [card] from the deck behind this bird.":
    function* (c) {
      let mine = false;
      for (const p of seats(S(c), c.p)) {
        const did = yield* tuckOnBirds(F.habitat("wetland"), 1)({ ...c, p });
        if (p === c.p) mine = did;
      }
      if (mine) yield* tuckFromDeck(1)(c);
      return mine;
    },
  "Draw 2 [card] from the deck. Tuck 1 behind this bird and keep the other.": routeDrawn(2, { hand: 1, tuck: 1 }),
  "Choose 1 other player. You both draw 1 [card] from the deck.": withOtherPlayer(both(drawDeck(1))),
  "Shuffle the discard pile, then draw 2 [card] from it. Choose 1 and tuck it behind this bird or add it to your hand. Discard the other.": function* (c) {
    const s = S(c);
    shuffleInPlace(s.rng, s.birdDiscard);
    c.g.reveal();
    const drawn = s.birdDiscard.splice(0, 2);
    if (!drawn.length) return false;
    const [pick] = yield* chooseCards(c.p, "Choose 1 to tuck or keep", "bird", drawn, 1, 1);
    if (yield* yesNo(c.p, `Tuck ${birdName(pick)} behind this bird?`, "Tuck it", "Keep it")) yield* tuckSpecific(c, [pick], A.discard);
    else keepInHand(c, [pick], A.discard);
    discardAll(c, drawn.filter((x) => x !== pick), A.discard);
    return true;
  },
  "Draw 1 face-up [card] from the tray with a [cavity] or [star] nest. You may reset or refill the tray before doing so.": trayPick(C.nest("cavity"), { mayResetOrRefill: true }),
  "If the player to your right has a [seed] in their personal supply, tuck a [card] from the deck behind this bird.": when(someoneHas("right", "seed"), tuckFromDeck(1)),
  "Gain 1 [invertebrate], [seed], or [fruit] from the supply.": gainSupply(["invertebrate", "seed", "fruit"], 1),
  "If there is a hummingbird in your [forest], return it.": when(hbIn("forest"), returnHb("forest")),
  "Look at 2 hummingbirds from the deck. If either are a type of hummingbird you have, tuck 1 behind this bird. Discard the rest.": function* (c) {
    const s = S(c);
    const mine = new Set(HabitatTypes.map((h) => me(c).habitats[h].hummingbird).filter((x): x is number => x != null).map((id) => hbGroup(id)));
    const drawn: number[] = [];
    for (let i = 0; i < 2; i++) {
      const id = s.hummingbirdDeck.shift();
      if (id != null) drawn.push(id);
    }
    c.g.reveal();
    const ok = drawn.filter((id) => mine.has(hbGroup(id)));
    const ref = self(c);
    if (ok.length && ref) {
      tuckCard(c.g, c.p, ref, ok[0], A.hbDeck);
      s.hummingbirdDiscard.push(...drawn.filter((x) => x !== ok[0]));
      return true;
    }
    s.hummingbirdDiscard.push(...drawn);
    return false;
  },
  "Tuck up to 3 [card] from your hand behind this bird. If you tuck at least 1 [card], lay 1 [egg] on this bird.": ifDone(tuckFromHand(3), layOnSelf(1)),
  "Discard any number of [card] from the tray then refill it. If at least one of the discarded birds is a [grassland] bird, lay 1 [egg] on this bird.": trayDiscardAnyThenRefill(
    (b) => !!b.Grassland,
    layOnSelf(1),
  ),
  "Reset the birdfeeder and gain all [fish], if there are any. You may discard any of these [fish] to tuck that many [card] from the deck behind this bird instead.":
    function* (c) {
      yield* resetFeeder(c);
      const before = me(c).food.fish;
      yield* gainAllFromFeeder("fish")(c);
      const got = me(c).food.fish - before;
      if (!got) return false;
      let k = 0;
      while (k < got && (yield* yesNo(c.p, `Discard a fish to tuck a card instead? (${k}/${got})`))) {
        spendFood(c.g, c.p, "fish");
        k++;
      }
      if (k) yield* tuckFromDeck(k)(c);
      return true;
    },
  "Gain all [invertebrate] that are in the birdfeeder.": gainAllFromFeeder("invertebrate"),
  "Steal 1 [wild] from another player's supply and add it to your own supply. They gain 1 [die] from the birdfeeder.": steal("wild", false),
  "Reset the birdfeeder and gain 1 [rodent], if there is one. You may give it to another player; if you do, lay up to 3 [egg] on this bird.": function* (c) {
    rollAllDice(c.g, c.p);
    const die = S(c).feederDice.find((d) => DIE_FACE_FOODS[d.currentFace].includes("rodent"));
    if (!die) return false;
    takeDie(c.g, die.id);
    gainFood(c.g, c.p, "rodent", 1, A.die(die.id));
    if (others(c).length && (yield* yesNo(c.p, "Give the rodent to another player to lay up to 3 eggs here?"))) {
      const o = yield* choosePlayer(c.g, c.p, "Give it to whom?", others(c));
      me(c).food.rodent--;
      gainFood(c.g, o, "rodent", 1, A.supply(c.p, "rodent"));
      yield* layOnSelf(3)(c);
    }
    return true;
  },
  "Roll any 1 [die]. From the supply, gain either 1 of that food or 1 food showing on the opposite side.": function* (c) {
    const [id] = yield* chooseDice(c, 1);
    const [foods] = rollDiceIds(c, [id]);
    const options = [...new Set([...(foods ?? []), ...oppositeFoods(c, id)])];
    takeOutOfFeeder(c, [id]);
    if (!options.length) return false;
    return yield* gainSupply(options, 1)(c);
  },
  "From the supply, gain 1 food of a type not in the birdfeeder.": function* (c) {
    const present = feederFoods(S(c));
    const options = FoodTypes.filter((f) => !present.includes(f));
    if (!options.length) return false;
    return yield* gainSupply(options, 1)(c);
  },
  "Reset the birdfeeder. If there are no [rodent] in the birdfeeder, lay 1 [egg] on this bird.": seq(
    resetFeeder,
    when((c) => !feederFoods(S(c)).includes("rodent"), layOnSelf(1)),
  ),
  "Copy the brown power of a bird in another player’s grassland.": copyBrown((c) => others(c).flatMap((o) => birdIdsOf(c, o, "grassland")), () => ALL_BROWN),
  "Attract 1 hummingbird to your player mat.": attract(false),
  "Draw 1 [card] from the deck. If it has [seed] or [fruit] in its food cost, discard it and gain 1 of that food from the supply. If not, tuck it behind this bird.":
    function* (c) {
      const id = drawFromBirdDeck(c.g);
      if (id == null) return false;
      const card = getBird(id);
      const foods = (["seed", "fruit"] as FoodType[]).filter((f) => (card.Food ?? []).includes(f));
      if (foods.length) {
        discardBird(c.g, id, A.deck);
        return yield* gainSupply(foods, 1)(c);
      }
      yield* tuckSpecific(c, [id]);
      return true;
    },
  "Tuck 1 [card] from your hand behind this bird to attract 1 hummingbird.": ifDone(tuckFromHand(1), attract(false)),
  "Choose any 3 [die]. Roll them up to 3 times. Each time, if you roll at least 1 [fish] or [rodent], cache 1 here. If not, stop and return all food cached here this turn.":
    pushYourLuck(3, ["fish", "rodent"]),
  "Discard up to 3 [wild]. For each, tuck 1 [card] from the deck behind this bird. If you discard at least 1 [wild], gain 1 [die] from the birdfeeder.": discardFoodUpTo(
    "wild",
    3,
    (k) => seq(tuckFromDeck(k), gainFeeder("any", 1)),
  ),
  "If the player to your right has at least 2 [card] in their hand, draw 1 [card].": ifHandSize("right", 2, drawAny(1)),
  "Choose 1 other player. They lay 1 [egg]; you draw 2 [card].": withOtherPlayer((o) => seq((c) => layAny(1)({ ...c, p: o }), drawAny(2))),
  "Look at a [card] from the deck. If its food cost includes an [invertebrate] or a [rodent], tuck it behind this bird. If not, discard it.": lookTuck(C.eats("invertebrate", "rodent")),
  "All players may cache 1 [invertebrate] from their personal supply on a bird in their [grassland].": allPlayers(cacheOnBirds("invertebrate", 1, F.habitat("grassland"), true)),
  "Discard 1 [card] in the tray with a “When Activated” (brown) power; you may copy its power. You may reset or refill the tray before discarding.":
    function* (c) {
      const canRefill = S(c).birdTray.some((x) => x == null) && S(c).birdDeck.length + S(c).birdDiscard.length > 0;
      const choice = yield* ask<string>(c.p, {
        kind: "choice",
        text: "Before discarding from the tray:",
        options: [
          { value: "none", label: "Use the tray as it is" },
          ...(canRefill ? [{ value: "refill", label: "Refill the tray" }] : []),
          { value: "reset", label: "Reset the tray" },
        ],
      });
      if (choice === "refill") refillTray(c.g);
      if (choice === "reset") resetTray(c.g);
      const s = S(c);
      const opts = s.birdTray.filter((x): x is number => x != null && getBird(x).Color === "brown");
      if (!opts.length) return false;
      const [pick] = yield* chooseCards(c.p, "Discard a brown-power bird from the tray", "bird", opts, 1, 1);
      const i = s.birdTray.indexOf(pick);
      s.birdTray[i] = null;
      discardBird(c.g, pick, A.tray(i));
      const eff = ALL_BROWN[getBird(pick)["Power text"] ?? ""];
      if (eff && (yield* yesNo(c.p, `Copy ${birdName(pick)}'s power?`))) yield* eff(c);
      return true;
    },
  "Tuck the smallest bird in the tray behind this bird.": function* (c) {
    const ids = S(c).birdTray.filter((x): x is number => x != null);
    if (!ids.length) return false;
    const min = Math.min(...ids.map((id) => Number(getBird(id).Wingspan) || 999));
    return yield* trayPick((b) => (Number(b.Wingspan) || 999) === min, { tuck: true })(c);
  },
  "Reset the birdfeeder. If you do, gain 1 [seed] or 1 [fruit] from the birdfeeder after resetting.": seq(resetFeeder, gainFeeder(["seed", "fruit"], 1)),
  "Discard 1 [card] from your hand. If you do, lay 2 [egg] on a bird with the same nest type as the discarded bird.": function* (c) {
    const picked = yield* chooseCards(c.p, "Discard 1 card to lay 2 eggs on a bird with its nest type?", "bird", [...me(c).birdHand], 0, 1);
    if (!picked.length) return false;
    const nest = getBird(picked[0])["Nest type"];
    discardFromHand(c.g, c.p, picked[0]);
    return yield* layAny(2, nest === "star" ? F.any : F.nest(nest))(c);
  },
  "Cache 1 [wild] from your personal supply on this bird and/or gain 1 food of a type cached on this bird from the general supply.": seq(
    cacheFromOwn("wild", 1),
    function* (c) {
      const ref = self(c);
      if (!ref) return false;
      const types = FoodTypes.filter((f) => birdAt(me(c), ref).cachedFood[f] > 0);
      if (!types.length) return false;
      return yield* gainSupply(types, 1)(c);
    },
  ),
  "Choose 1: All players lay 1 [egg] on any bird, or all players draw 1 [card] from the deck.": oneOf(
    ["All players lay 1 egg", allPlayers(layAny(1))],
    ["All players draw 1 card", allPlayers(drawDeck(1))],
  ),
  "Tuck 1 [card] from your hand behind this bird. If you do, gain 1 [fruit] from the supply.": ifDone(tuckFromHand(1), gainSupply("fruit", 1)),
  "If the player to your left has at least 2 [card] in their hand, draw 1 [card].": ifHandSize("left", 2, drawAny(1)),
  "If there is a hummingbird in your [wetland], return it.": when(hbIn("wetland"), returnHb("wetland")),
  "Discard 1 [seed] to choose a [card] from the tray and tuck it behind this bird.": ifDone(discardFood("seed"), trayPick(() => true, { tuck: true })),
  "Reset the birdfeeder. Cache 1 [fish] or [rodent] from the birdfeeder on this bird, if available.": seq(resetFeeder, cacheFeeder(["fish", "rodent"])),
  "If the [card] on the top of the discard pile has [seed] in its food cost, gain 1 [seed] from the supply.": when((c) => {
    const d = S(c).birdDiscard;
    return d.length > 0 && (getBird(d[d.length - 1]).Food ?? []).includes("seed");
  }, gainSupply("seed", 1)),
  "Move 1 [egg] from this bird to an adjacent bird to draw 1 [card].": function* (c) {
    const ref = self(c);
    if (!ref || birdAt(me(c), ref).eggsLaid === 0) return false;
    const to = yield* chooseBird(c.g, c.p, "Move an egg to which adjacent bird?", (r) => F.adjacent(me(c), r, c) && eggSpace(me(c), r) > 0, true);
    if (!to) return false;
    removeEgg(c.g, c.p, ref);
    layEggOn(c.g, c.p, to);
    return yield* drawAny(1)(c);
  },
  "Gain 1 [invertebrate] or [rodent] from the birdfeeder, if there is one. You may cache it on this bird.": gainFeeder(["invertebrate", "rodent"], 1, { cache: "may" }),
  "Lay 1 [egg] on another bird in this column.": layAny(1, F.and(F.sameColumn, F.notSelf)),
  "Steal 1 [fish] from another player's supply and cache it on this bird. They gain 1 [die] from the birdfeeder.": steal("fish", true),
  "Gain 1 face-up [card] that can live in [grassland].": trayPick(C.habitat("grassland")),
  "Discard 1 [wild] from your supply. If you do, play another bird in your [wetland]. Pay its normal food and egg cost.": ifDone(discardFood("wild"), playExtra(["wetland"])),
  "Copy the “When Activated” (brown) power of a bird in the [grassland] of the player on your left.": copyBrown(
    (c) => playersFor(c, "left").flatMap((o) => birdIdsOf(c, o, "grassland")),
    () => ALL_BROWN,
  ),
  "Draw 1 [card] for each bird in your [wetland] with an [egg] on it. Keep 1 and discard the rest.": routeDrawn(count(F.and(F.habitat("wetland"), F.hasEggs)), { hand: 1 }),
  "If another player has a [fish] in their personal supply, gain 1 [fish] from the general supply.": when(someoneHas("another", "fish"), gainSupply("fish", 1)),
  "If any 2 [die] in the birdfeeder show the same face, gain 1 of them.": function* (c) {
    const dice = S(c).feederDice;
    const dup = dice.filter((d) => dice.filter((x) => x.currentFace === d.currentFace).length >= 2);
    if (!dup.length) return false;
    const foods = [...new Set(dup.flatMap((d) => DIE_FACE_FOODS[d.currentFace]))];
    return yield* gainFeeder(foods, 1)(c);
  },
  "Gain 1 [invertebrate] or [fruit] from the birdfeeder, if there is one.": gainFeeder(["invertebrate", "fruit"], 1),
  "Choose 1 other player. You both gain 1 [fruit] from the supply.": withOtherPlayer(both(gainSupply("fruit", 1))),
  "Discard 1 [seed]. If you do, lay 1 [egg] on this bird.": ifDone(discardFood("seed"), layOnSelf(1)),
  "Move 1 hummingbird marker down 1 space to tuck 2 [card] from the deck behind this bird.": function* (c) {
    const groups = HummingbirdGroups.filter((g) => me(c).hummingbirdTrack[g] > 0);
    if (!groups.length || !(yield* yesNo(c.p, "Move a hummingbird marker down 1 space to tuck 2 cards?"))) return false;
    const g = (yield* ask<HummingbirdGroup>(c.p, { kind: "group", text: "Move which marker down?", options: groups }))!;
    yield* advanceTrack(c.g, c.p, g, -1);
    return yield* tuckFromDeck(2)(c);
  },
  "Discard 1 [wild] to tuck 1 [card] from the deck behind this bird.": ifDone(discardFood("wild"), tuckFromDeck(1)),
  "Give 1 [wild] from your supply to another player to lay 2 [egg] on this bird.": ifDone(giveFood("wild"), layOnSelf(2)),
  "Draw 2 [card] from the deck. Keep 1 and return 1 to the top of the deck.": keepOneReturnRest(2),
  "For each bird in your [grassland] with an [egg] on it, roll any 1 [die]. Choose 1 type of food you rolled, and gain 1 of that food from the supply.":
    function* (c) {
      const n = count(F.and(F.habitat("grassland"), F.hasEggs))(c);
      if (!n) return false;
      const foods = [...new Set((yield* rollOneDie(c, n)).flat())];
      return yield* gainSupply(foods, 1)(c);
    },
  "Lay 2 [egg] on this bird. All other players lay 1 [egg] on a bird with a [ground] nest.": seq(
    layOnSelf(2),
    function* (c) {
      for (const o of others(c)) yield* layAny(1, F.nest("ground"))({ ...c, p: o });
      return true;
    },
  ),
  "All players gain 1 [nectar] from the supply. You also gain 1 [seed] from the supply.": seq(allPlayers(gainSupply("nectar", 1)), gainSupply("seed", 1)),
  "Choose 1 other player. You both gain 1 [seed] from the supply.": withOtherPlayer(both(gainSupply("seed", 1))),
  "Discard 1 [invertebrate] to lay 1 [egg] on this bird.": ifDone(discardFood("invertebrate"), layOnSelf(1)),
  "Roll all dice not in the birdfeeder. If any are [rodent], place 1 [egg] on this card.": ifDone(rollOutsideFor("rodent"), layOnSelf(1)),
  "Gain all [seed] that are in the birdfeeder. Keep half (rounded up), then choose how to distribute the remainder among the other player(s).": function* (c) {
    const before = me(c).food.seed;
    yield* gainAllFromFeeder("seed")(c);
    const got = me(c).food.seed - before;
    const give = Math.floor(got / 2);
    for (let i = 0; i < give && others(c).length; i++) {
      const o = yield* choosePlayer(c.g, c.p, `Give a seed to whom? (${i + 1}/${give})`, others(c));
      me(c).food.seed--;
      gainFood(c.g, o, "seed", 1, A.supply(c.p, "seed"));
    }
    return got > 0;
  },
  "Tuck up to 3 [card] from your hand behind this bird.": tuckFromHand(3),
  "Steal 1 [seed] from another player's supply and cache it on this bird. They gain 1 [die] from the birdfeeder.": steal("seed", true),
  "Roll any 3 [die]. If you roll at least 1 [rodent], cache 1 [rodent] on this bird.": function* (c) {
    if (!(yield* rollAny(c, 3)).some((f) => f.includes("rodent"))) return false;
    return yield* cacheSupply("rodent", 1)(c);
  },
  "Choose 1-5 birds in your [forest]. Cache 1 [seed] from your supply on each.": cacheOnBirds("seed", 5, F.habitat("forest"), true),
  "Draw 1 face-up [card] from the tray with [seed] in its food cost. You may reset or refill the tray before doing so.": trayPick(C.eats("seed"), { mayResetOrRefill: true }),
  "If you have more [wild] in your supply than each of your neighbors has in theirs, gain 1 [die] from the birdfeeder.": when(
    (c) => playersFor(c, "leftOrRight").every((p) => totalFood(S(c).players[p].food) < totalFood(me(c).food)),
    gainFeeder("any", 1),
  ),
  "Reset the birdfeeder. If you do, gain 1 [invertebrate] from the birdfeeder after resetting.": seq(resetFeeder, gainFeeder("invertebrate", 1)),
  "Tuck 1 [card] from your hand behind this bird. If you do, each player gains 1 [die] from the birdfeeder, starting with the player of your choice.": ifDone(
    tuckFromHand(1),
    startingWithChoice(gainFeeder("any", 1)),
  ),
  "Gain all [seed] that are in the birdfeeder.": gainAllFromFeeder("seed"),
  "Tuck 1 [card] from your hand behind this bird to draw 1 [card] from the top of the discard pile.": ifDone(tuckFromHand(1), function* (c) {
    const id = S(c).birdDiscard.pop();
    if (id == null) return false;
    keepInHand(c, [id], A.discard);
    return true;
  }),
  "From the supply, gain 1 food of a type you already gained this turn.": function* (c) {
    const types = [...new Set(S(c).turnEvents.filter((e) => e.t === "gain").map((e) => (e as { food: FoodType }).food))];
    if (!types.length) return false;
    return yield* gainSupply(types, 1)(c);
  },
  "Discard all [wild] (minimum 1) from your supply to tuck 3 [card] from the deck behind this bird.": function* (c) {
    if (totalFood(me(c).food) === 0 || !(yield* yesNo(c.p, "Discard ALL your food to tuck 3 cards?"))) return false;
    for (const f of FoodTypes) while (me(c).food[f] > 0) spendFood(c.g, c.p, f);
    return yield* tuckFromDeck(3)(c);
  },
  "Tuck [card] 1 from your hand behind this bird to gain 1 [fish] from the supply.": ifDone(tuckFromHand(1), gainSupply("fish", 1)),
  "Draw 1 [card] from the deck. If it has [invertebrate] in its food cost, you may discard it to lay 1 [egg] on this bird or keep it. If not, discard it.":
    function* (c) {
      const id = drawFromBirdDeck(c.g);
      if (id == null) return false;
      if (!(getBird(id).Food ?? []).includes("invertebrate")) {
        discardBird(c.g, id, A.deck);
        return false;
      }
      if (yield* yesNo(c.p, `${birdName(id)}: discard it to lay 1 egg here, or keep it?`, "Lay an egg", "Keep it")) {
        discardBird(c.g, id, A.deck);
        yield* layOnSelf(1)(c);
      } else keepInHand(c, [id]);
      return true;
    },
  "Tuck 1 bird with a wingspan less than 75 cm from your hand behind this bird. If you do, cache 1 [invertebrate] or [rodent] from the supply on this bird.": ifDone(
    tuckFromHand(1, { filter: C.wingspanLt(75) }),
    cacheSupply(["invertebrate", "rodent"], 1),
  ),
  "Move up to 3 [egg] from other bird(s) to this bird, or move up to 3 [egg] from this bird to other bird(s).": function* (c) {
    const ref = self(c);
    if (!ref) return false;
    const toSelf = yield* yesNo(c.p, "Move eggs onto this bird, or away from it?", "Onto this bird", "Away from it");
    let moved = 0;
    while (moved < 3) {
      const pl = me(c);
      if (toSelf) {
        if (eggSpace(pl, ref) <= 0) break;
        const from = yield* chooseBird(c.g, c.p, `Take an egg from (${moved}/3)`, (r) => F.notSelf(pl, r, c) && birdAt(pl, r).eggsLaid > 0, true);
        if (!from) break;
        removeEgg(c.g, c.p, from);
        layEggOn(c.g, c.p, ref);
      } else {
        if (birdAt(pl, ref).eggsLaid <= 0) break;
        const to = yield* chooseBird(c.g, c.p, `Move an egg to (${moved}/3)`, (r) => F.notSelf(pl, r, c) && eggSpace(pl, r) > 0, true);
        if (!to) break;
        removeEgg(c.g, c.p, ref);
        layEggOn(c.g, c.p, to);
      }
      moved++;
    }
    return moved > 0;
  },
  "Choose any 2 [die]. Roll them up to 3 times. Each time, if you roll at least 1 [invertebrate] or [rodent], cache 1 here. If not, stop and return all food cached here this turn.":
    pushYourLuck(2, ["invertebrate", "rodent"]),
  "Choose 1 other player. They reset the birdfeeder and gain a [seed], if there is one. You tuck 2 [card] from the deck behind this bird.": withOtherPlayer((o) =>
    seq(
      (c) => seq(resetFeeder, gainFeeder("seed", 1))({ ...c, p: o }),
      tuckFromDeck(2),
    ),
  ),
  "Discard 1 [card] from your hand. If you do, play another bird in your [forest]. Pay its normal food and egg cost.": function* (c) {
    const picked = yield* chooseCards(c.p, "Discard 1 card to play another bird in your forest?", "bird", [...me(c).birdHand], 0, 1);
    if (!picked.length) return false;
    discardFromHand(c.g, c.p, picked[0]);
    return yield* playExtra(["forest"])(c);
  },
  "Attract or return 1 [emerald] or [mango] hummingbird.": hbAction(["emerald", "mango"]),
  "Discard 1 [egg]. If you do, gain 1 [invertebrate] from the supply.": ifDone(discardEgg(), gainSupply("invertebrate", 1)),
  "If you laid an [egg] on this bird this turn, tuck 1 [card] from the deck behind this bird.": when(
    (c) => S(c).turnEvents.some((e) => e.t === "layEgg" && e.birdId === c.birdId),
    tuckFromDeck(1),
  ),
  "Discard any number of [seed] to lay that many [egg] on this bird. Do not exceed its egg limit.": function* (c) {
    const ref = self(c);
    if (!ref) return false;
    return yield* discardFoodUpTo("seed", eggSpace(me(c), ref), (k) => layOnSelf(k))(c);
  },
  "Cache 1 [invertebrate], [seed], or [fruit] from your supply on this bird to lay 1 [egg] on a bird in your [forest].": ifDone(
    cacheFromOwn(["invertebrate", "seed", "fruit"], 1),
    layAny(1, F.habitat("forest")),
  ),
  "You may move 1 [fish] from this bird to your supply. Then, roll any 2 [die]. If any are [fish], cache 1 [fish] on this bird from the supply.": function* (c) {
    const ref = self(c);
    if (!ref) return false;
    const b = birdAt(me(c), ref);
    if (b.cachedFood.fish > 0 && (yield* yesNo(c.p, "Move 1 cached fish to your supply?"))) {
      b.cachedFood.fish--;
      gainFood(c.g, c.p, "fish", 1, A.slot(c.p, ref.habitat, ref.index));
    }
    if (!(yield* rollAny(c, 2)).some((f) => f.includes("fish"))) return false;
    return yield* cacheSupply("fish", 1)(c);
  },
  "Gain 1 [invertebrate] from the birdfeeder, if available.": gainFeeder("invertebrate", 1),
  "Gain 1 [wild] from the supply. Then, all players who have fewer of the chosen food than you do gain 1 of that food from the supply.": function* (c) {
    const f = (yield* ask<FoodType>(c.p, { kind: "food", text: "Gain which food?", options: [...FoodTypes] }))!;
    gainFood(c.g, c.p, f);
    for (const o of others(c)) if (S(c).players[o].food[f] < me(c).food[f]) gainFood(c.g, o, f);
    return true;
  },
  "Draw cards from the deck until you draw a non-[forest] bird. For each [forest] bird drawn, cache 1 [invertebrate] from the supply on this bird; discard the drawn cards.":
    function* (c) {
      let n = 0;
      for (;;) {
        const id = drawFromBirdDeck(c.g);
        if (id == null) break;
        discardBird(c.g, id, A.deck);
        if (!getBird(id).Forest) break;
        n++;
      }
      if (n) yield* cacheSupply("invertebrate", n)(c);
      return n > 0;
    },
  "Draw and discard 5 [card] from the deck. For each [rodent] in their food costs, cache 1 [rodent] from the supply on this bird.": drawDiscardCount("rodent"),
  "All players may tuck a [card] from their hand under a bird in their [forest] and/or cache 1 [fruit] from their supply on a bird in their [forest].": allPlayers(
    seq(tuckOnBirds(F.habitat("forest"), 1), cacheOnBirds("fruit", 1, F.habitat("forest"), true)),
  ),
  "Gain 1 [invertebrate] from the birdfeeder, if available. You may reset the birdfeeder first.": gainFeeder("invertebrate", 1, { resetFirst: "may" }),
  "Gain 1 [invertebrate] or [seed] from the birdfeeder, if there is one.": gainFeeder(["invertebrate", "seed"], 1),
  "Reset the birdfeeder. If you do, gain 1 [die] from the birdfeeder after resetting.": seq(resetFeeder, gainFeeder("any", 1)),
  "Either tuck 1 from the deck behind this bird, or tuck up to 3 from your hand behind this bird.": oneOf(
    ["Tuck 1 from the deck", tuckFromDeck(1)],
    ["Tuck up to 3 from your hand", tuckFromHand(3)],
  ),
  "Choose 1 other player. For each action cube on their [wetland], tuck 1 [card] from your hand behind this bird, then draw an equal number of [card].":
    withOtherPlayer((o) =>
      function* (c) {
        const k = S(c).players[o].habitats.wetland.actionCubes;
        const n = yield* tuckFromHandCount(c, k);
        if (n) deckToHand(c.g, c.p, n);
        return n > 0;
      },
    ),
  "Tuck a bird with a “When Activated” (brown) power from your hand behind this bird. You may copy its power.": function* (c) {
    const opts = me(c).birdHand.filter((id) => getBird(id).Color === "brown");
    if (!opts.length) return false;
    const picked = yield* chooseCards(c.p, "Tuck a brown-power bird (you may copy its power)", "bird", opts, 0, 1);
    if (!picked.length) return false;
    const ref = self(c)!;
    removeFromHand(c.g, c.p, picked[0]);
    tuckCard(c.g, c.p, ref, picked[0], A.hand(c.p));
    const eff = ALL_BROWN[getBird(picked[0])["Power text"] ?? ""];
    if (eff && (yield* yesNo(c.p, `Copy ${birdName(picked[0])}'s power?`))) yield* eff(c);
    return true;
  },
  "If at least 1 [ground] bird is adjacent to this bird, lay 1 [egg] on this bird. If at least 3 [ground] birds are adjacent to this bird, lay 1 additional [egg] on this bird.":
    adjacentNest("ground"),
  "Look at a [card] from the deck. If less than 50cm, tuck it behind this bird. If not, discard it.": lookTuck(C.wingspanLt(50)),
  "Draw 3 [card] from the deck. Keep 1 or tuck 1 behind this bird. Then return the other 2 to the top of the deck, in either order.": keepOneReturnRest(3, { tuckOption: true }),
  "Draw any number of [card] from the tray with total wingspan less than 45cm and tuck them behind this bird. You may refill the tray before doing so.":
    function* (c) {
      const s = S(c);
      const canRefill = s.birdTray.some((x) => x == null) && s.birdDeck.length + s.birdDiscard.length > 0;
      if (canRefill && (yield* yesNo(c.p, "Refill the tray first?"))) refillTray(c.g);
      const span = (id: number) => Number(getBird(id).Wingspan);
      const opts = s.birdTray.filter((x): x is number => x != null && span(x) < 45);
      if (!opts.length) return false;
      const picked = yield* ask<number[]>(
        c.p,
        {
          kind: "cards",
          text: "Tuck any tray birds whose total wingspan is under 45cm",
          options: [],
          cardKind: "bird",
          cards: opts,
          min: 0,
          max: opts.length,
          maxTotalWingspan: 45,
        },
        {
          validate: (a) =>
            Array.isArray(a) &&
            new Set(a).size === a.length &&
            a.every((x) => typeof x === "number" && opts.includes(x)) &&
            (a as number[]).reduce((t, id) => t + span(id), 0) < 45,
        },
      );
      for (const id of picked) {
        const i = s.birdTray.indexOf(id);
        s.birdTray[i] = null;
        tuckCard(c.g, c.p, self(c)!, id, A.tray(i));
      }
      return picked.length > 0;
    },
  "If there is at least 1 bird on the tray that has [invertebrate] in its food cost, tuck 1 of them behind this bird.": trayPick(C.eats("invertebrate"), { tuck: true }),
  "Trade 1 [wild] for any other type from the supply.": ifDone(discardFood("wild"), gainSupply("wild", 1)),
  "All players lay 1 [egg].": allPlayers(layAny(1)),
  "Look at a [card] from the deck. If its wingspan is less than 40cm, tuck it behind this bird and cache 1 [rodent] from the supply on this bird. If not, discard it.":
    lookTuck(C.wingspanLt(40), cacheSupply("rodent", 1)),
  "Reset the birdfeeder and gain all [rodent], if there are any. You may cache any or all of them on this bird.": seq(resetFeeder, gainAllFromFeeder("rodent", { cache: "may" })),
  "Look at 3 [card] from the deck. Keep 1 [wetland] bird, if there is one. You may add it to your hand or tuck it behind this bird. Discard the other cards.":
    function* (c) {
      const drawn = drawToSet(c, 3);
      const ok = drawn.filter((id) => getBird(id).Wetland);
      let kept: number | null = null;
      if (ok.length) {
        [kept] = yield* chooseCards(c.p, "Keep 1 wetland bird", "bird", ok, 1, 1);
        if (yield* yesNo(c.p, `Tuck ${birdName(kept)} behind this bird?`, "Tuck it", "Add to hand")) yield* tuckSpecific(c, [kept]);
        else keepInHand(c, [kept]);
      }
      discardAll(c, drawn.filter((x) => x !== kept));
      return kept != null;
    },
  "Draw 3 [card] from the deck. Tuck 1 with wingspan less than 100cm (if available) behind this bird; return the other cards, in any order, to the top of the deck.":
    keepOneReturnRest(3, { tuckPred: C.wingspanLt(100) }),
  "Discard 1 [invertebrate] or [fish] to tuck up to 2 [card] from the tray behind this bird.": ifDone(discardFood(["invertebrate", "fish"]), function* (c) {
    let n = 0;
    for (let i = 0; i < 2; i++) {
      if (i > 0 && !(yield* yesNo(c.p, "Tuck another tray card?"))) break;
      if (!(yield* trayPick(() => true, { tuck: true })(c))) break;
      n++;
    }
    return n > 0;
  }),
  "Cache 1 [rodent] from the supply on this bird.": cacheSupply("rodent", 1),
  "Reset the birdfeeder. If you do, gain 1 [seed] from the birdfeeder after resetting.": seq(resetFeeder, gainFeeder("seed", 1)),
  "Player(s) with the fewest birds in their [forest] gain 1 [die] from birdfeeder.": fewest("forest", gainFeeder("any", 1)),
  "All players gain 1 [seed] from the supply. You also lay 1 [egg].": seq(allPlayers(gainSupply("seed", 1)), layAny(1)),
  "Repeat 1 [predator] power in this habitat.": repeatBrown((r, c) => r.habitat === self(c)?.habitat && !!cardAt(me(c), r).Predator),
  ...BROWN2,
};

/** Every brown power, for copy/repeat effects. */
export const ALL_BROWN: Record<string, Effect> = BROWN;
