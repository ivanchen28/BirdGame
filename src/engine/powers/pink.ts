/**
 * Pink "once between turns" powers. Each has a trigger (checked against what the active player
 * did this turn) and an effect, resolved at the end of that player's turn.
 */
import { getBird } from "../../cardLookup";
import type { FoodType, HabitatType } from "../../types";
import { DIE_FACE_FOODS } from "../rules";
import { drawCards, refillTray } from "../ops";
import type { TurnEvent } from "../types";
import {
  allPlayers,
  asPlayer,
  bonusKeep,
  cacheFeeder,
  cacheFromOwn,
  cacheSupply,
  drawAny,
  drawDeck,
  F,
  gainFeeder,
  gainSupply,
  layAny,
  layOnSelf,
  S,
  seq,
  tuckFromDeck,
  tuckFromHand,
  type Ctx,
  type Effect,
} from "./lib";

export interface PinkPower {
  when: (events: TurnEvent[], c: Ctx, actor: number) => boolean;
  effect: Effect;
}

type Ev = TurnEvent[];
const took = (a: "forest" | "grassland" | "wetland") => (ev: Ev) => ev.some((e) => e.t === "action" && e.action === a);
const playedWhere = (h: HabitatType) => (ev: Ev) => ev.some((e) => e.t === "play" && e.habitat === h);
const playedBird = (pred: (id: number) => boolean) => (ev: Ev) => ev.some((e) => e.t === "play" && pred(e.birdId));
const gained = (food: FoodType) => (ev: Ev) => ev.some((e) => e.t === "gain" && e.food === food);
const cached = (ev: Ev) => ev.some((e) => e.t === "cache");
const tucked = (ev: Ev) => ev.some((e) => e.t === "tuck");
const tuckedOnFlocking = (ev: Ev) => ev.some((e) => e.t === "tuck" && getBird(e.onBirdId).Flocking);
const reset = (ev: Ev) => ev.some((e) => e.t === "reset");
const resetShowing = (...foods: FoodType[]) => (ev: Ev) =>
  ev.some((e) => e.t === "reset" && e.faces.some((f) => DIE_FACE_FOODS[f as keyof typeof DIE_FACE_FOODS].some((x) => foods.includes(x))));
const predator = (ev: Ev) => ev.some((e) => e.t === "predator");
const bonusDrawn = (ev: Ev) => ev.some((e) => e.t === "bonusDraw");
const upgraded = (ev: Ev) => ev.some((e) => e.t === "upgrade");

function lastResetFoods(c: Ctx, foods: FoodType[]): FoodType[] {
  const r = [...S(c).turnEvents].reverse().find((e) => e.t === "reset");
  if (!r || r.t !== "reset") return [];
  return foods.filter((f) => r.faces.some((face) => DIE_FACE_FOODS[face as keyof typeof DIE_FACE_FOODS].includes(f)));
}

const p = (when: PinkPower["when"], effect: Effect): PinkPower => ({ when, effect });

export const PINK: Record<string, PinkPower> = {
  "When another player's [predator] succeeds, gain 1 [die] from the birdfeeder.": p(predator, gainFeeder("any", 1)),
  "When another player takes the “lay eggs” action, lay 1 [egg] on a bird with a [bowl] nest.": p(took("grassland"), layAny(1, F.nest("bowl"))),
  "When another player takes the “lay eggs” action, lay 1 [egg] on another bird in this row.": p(took("grassland"), layAny(1, F.and(F.sameRow, F.notSelf))),
  "When another player takes the “lay eggs” action, lay 1 [egg] on another bird with a [ground] nest.": p(
    took("grassland"),
    layAny(1, F.and(F.nest("ground"), F.notSelf)),
  ),
  "When another player tucks a [card] on their turn, draw 1 [card] from the deck at the end of their turn.": p(tucked, drawDeck(1)),
  "When another player takes the “lay eggs” action, this bird lays 1 [egg] on another bird with a [platform] nest. You may go 3 over its egg limit while using this power.":
    p(took("grassland"), layAny(1, F.and(F.nest("platform"), F.notSelf), 3)),
  "When another player takes the “gain food” action, gain 1 [invertebrate] from the birdfeeder, if there is one, at the end of their turn.": p(
    took("forest"),
    gainFeeder("invertebrate", 1),
  ),
  "If there is an [invertebrate] in the birdfeeder immediately after another player resets it, gain 1 [invertebrate] from the supply.": p(
    resetShowing("invertebrate"),
    gainSupply("invertebrate", 1),
  ),
  "When another player takes the “lay eggs” action, lay 1 [egg] on another bird with a [cavity] nest.": p(
    took("grassland"),
    layAny(1, F.and(F.nest("cavity"), F.notSelf)),
  ),
  "When another player plays a bird in their [wetland], gain 1 [fish] from the supply.": p(playedWhere("wetland"), gainSupply("fish", 1)),
  "When another player plays a bird with a food cost of 3 food, draw 1 [card].": p(
    playedBird((id) => getBird(id)["Total food cost"] === 3),
    drawAny(1),
  ),
  "When another player caches a [wild] for any reason, cache 1 [wild] from the supply on this bird.": p(cached, cacheSupply("wild", 1)),
  "When another player takes the “lay eggs” action, tuck 1 [card] from your hand behind this bird.": p(took("grassland"), tuckFromHand(1)),
  "When another player caches a [wild] for any reason, cache 1 [wild] from your supply on this bird, then gain 1 [die] from the birdfeeder at the end of their turn.":
    p(cached, seq(cacheFromOwn("wild", 1), gainFeeder("any", 1))),
  "When another player discards [wild]/[egg]/[card] to upgrade an action, cache 1 matching [wild] from the supply on, lay that [egg] on, or tuck that [card] behind this bird, respectively.":
    p(upgraded, function* (c) {
      let any = false;
      for (const e of S(c).turnEvents) {
        if (e.t !== "upgrade") continue;
        if (e.kind === "food") any = (yield* cacheSupply(e.food ?? "seed", 1)(c)) || any;
        else if (e.kind === "egg") any = (yield* layOnSelf(1)(c)) || any;
        else any = (yield* tuckFromDeck(1)(c)) || any;
        break;
      }
      return any;
    }),
  "When another player takes the “lay eggs” action, this bird lays 1 [egg] on another bird with a [bowl] or [ground] nest.": p(
    took("grassland"),
    layAny(1, F.and(F.nest("bowl", "ground"), F.notSelf)),
  ),
  "When another player plays a bird in their [forest], gain 1 [invertebrate] from the supply.": p(playedWhere("forest"), gainSupply("invertebrate", 1)),
  "When another player gains [seed], gain 1 [seed] from the supply.": p(gained("seed"), gainSupply("seed", 1)),
  "When another player takes the “gain food” action, gain 1 [invertebrate] or [fruit] from the birdfeeder at the end of their turn.": p(
    took("forest"),
    gainFeeder(["invertebrate", "fruit"], 1),
  ),
  "When another player draws a bonus card, draw 1 new bonus card, then discard 1 at the end of their turn.": p(
    bonusDrawn,
    bonusKeep(1, 0, { canDiscardOld: true }),
  ),
  "When another player takes the “gain food” action, gain 1 [seed] from the birdfeeder at the end of their turn.": p(took("forest"), gainFeeder("seed", 1)),
  "When another player plays a bird that has a “When Played” (white) ability, gain 1 [die] from the birdfeeder.": p(
    playedBird((id) => getBird(id).Color === "white"),
    gainFeeder("any", 1),
  ),
  "When another player tucks a [card] for any reason, tuck 1 [card] from the deck behind this bird.": p(tucked, tuckFromDeck(1)),
  "When another player plays a bird that does not have a brown power, draw 1 [card] at the end of their turn.": p(
    playedBird((id) => getBird(id).Color !== "brown"),
    drawAny(1),
  ),
  "When another player plays a bird in their [grassland], tuck 1 [card] from your hand behind this bird.": p(playedWhere("grassland"), tuckFromHand(1)),
  "When another player takes the “lay eggs” action, lay 1 [egg] on a bird with a wingspan less than 30cm.": p(took("grassland"), layAny(1, F.wingspanLt(30))),
  "When another player takes the “draw cards” action, draw 1 [card] from the tray at the end of their turn. If there are no cards in the tray then, refill the tray first.":
    p(took("wetland"), function* (c) {
      if (S(c).birdTray.every((x) => x == null)) refillTray(c.g);
      return (yield* drawCards(c.g, c.p, 1, { trayOnly: true })) > 0;
    }),
  "When another player resets the birdfeeder, gain 1 [die] from the birdfeeder at the end of their turn.": p(reset, gainFeeder("any", 1)),
  "When another player takes the “gain food” action, if they gain any number of [rodent], cache 1 [rodent] from the supply on this bird.": p(
    (ev) => took("forest")(ev) && gained("rodent")(ev),
    cacheSupply("rodent", 1),
  ),
  "When another player takes the “draw cards” action, you both draw 1 [card] from the deck.": p(
    took("wetland"),
    seq(drawDeck(1), asPlayer((c) => c.actor ?? c.p, drawDeck(1))),
  ),
  "When another player tucks a [card] behind a bird with a [flocking] power, tuck 1 [card] from the deck behind this bird.": p(tuckedOnFlocking, tuckFromDeck(1)),
  "When another player takes the “lay eggs” action, all players gain 1 [fish] from the supply. You gain 1 additional [fish].": p(
    took("grassland"),
    seq(allPlayers(gainSupply("fish", 1)), gainSupply("fish", 1)),
  ),
  "When another player plays a bird with a [star] nest, lay 1 [egg] on a bird with a [star] nest.": p(
    playedBird((id) => getBird(id)["Nest type"] === "star"),
    layAny(1, F.nestExact("star")),
  ),
  "If there is a [fruit] in the birdfeeder immediately after another player resets it, gain 1 [fruit] from the supply.": p(resetShowing("fruit"), gainSupply("fruit", 1)),
  "When another player takes the “lay eggs” action, lay 1 [egg] on this bird.": p(took("grassland"), layOnSelf(1)),
  "If there is a [seed] in the birdfeeder immediately after another player resets it, gain 1 [seed] from the supply.": p(resetShowing("seed"), gainSupply("seed", 1)),
  "When another player resets the birdfeeder, lay 1 [egg] on this bird.": p(reset, layOnSelf(1)),
  "When another player takes the “gain food” action, gain 1 [invertebrate], [fish], or [rodent] from the birdfeeder, if there is one, at the end of their turn.":
    p(took("forest"), gainFeeder(["invertebrate", "fish", "rodent"], 1)),
  "When another player plays a bird in their [grassland], lay 1 [egg] on this bird.": p(playedWhere("grassland"), layOnSelf(1)),
  "When another player tucks a [card] for any reason, tuck 1 [card] from your hand behind this bird, then draw 1 [card] at the end of their turn.": p(
    tucked,
    seq(tuckFromHand(1), drawAny(1)),
  ),
  "When another player gains [invertebrate], gain 1 [invertebrate] from the supply.": p(gained("invertebrate"), gainSupply("invertebrate", 1)),
  "When another player gains [nectar], gain 1 [nectar] from the supply.": p(gained("nectar"), gainSupply("nectar", 1)),
  "When another player takes the “draw cards” action, draw 1 [card] from the deck at the end of their turn.": p(took("wetland"), drawDeck(1)),
  "When another player takes the “lay eggs” action, lay 1 [egg] on another bird with wingspan less than 30 cm. You may go 2 over its egg limit while using this power.":
    p(took("grassland"), layAny(1, F.and(F.wingspanLt(30), F.notSelf), 2)),
  "When another player resets the birdfeeder, cache 1 [die] from the birdfeeder on this bird at the end of their turn.": p(reset, cacheFeeder("wild", 1)),
  "If there is an [invertebrate] or [rodent] in the birdfeeder immediately after another player resets it, cache 1 of that food from the supply on this bird.":
    p(resetShowing("invertebrate", "rodent"), function* (c) {
      const foods = lastResetFoods(c, ["invertebrate", "rodent"]);
      if (!foods.length) return false;
      return yield* cacheSupply(foods, 1)(c);
    }),
};
