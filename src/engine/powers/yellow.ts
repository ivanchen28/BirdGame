/** Yellow "game end" powers. Deferred ones (scoring tricks / copying) are not listed yet. */
import { getBird } from "../../cardLookup";
import { FoodTypes, HabitatTypes } from "../../types";
import { A, allRefs, birdAt, cacheFood, cardAt, drawFromBirdDeck, layEggOn, playBird, removeEgg, tuckCard } from "../ops";
import { birdName } from "../rules";
import type { BirdRef } from "../types";
import {
  bonusKeep,
  cacheFromOwn,
  cacheSupply,
  choosePlayer,
  count,
  discardAll,
  drawToSet,
  eggsIn,
  F,
  layOnEach,
  layOnSelf,
  log,
  me,
  resetFeeder,
  S,
  self,
  tuckFromDeck,
  tuckFromHand,
  tuckFromHandCount,
  withOtherPlayer,
  type Ctx,
  type Effect,
} from "./lib";
import { activateBrownFn } from "./shared";

/** Largest orthogonally-connected group of birds sharing a nest type (star counts as any). */
function contiguousNestGroup(c: Ctx): BirdRef[] {
  const pl = me(c);
  const refs = allRefs(pl);
  let best: BirdRef[] = [];
  for (const nest of ["bowl", "cavity", "ground", "platform", "star"]) {
    const ok = refs.filter((r) => {
      const n = cardAt(pl, r)["Nest type"];
      return n === nest || n === "star";
    });
    const key = (r: BirdRef) => `${r.habitat}:${r.index}`;
    const set = new Set(ok.map(key));
    const seen = new Set<string>();
    for (const start of ok) {
      if (seen.has(key(start))) continue;
      const group: BirdRef[] = [];
      const stack = [start];
      seen.add(key(start));
      while (stack.length) {
        const r = stack.pop()!;
        group.push(r);
        const hi = HabitatTypes.indexOf(r.habitat);
        const nbrs: BirdRef[] = [
          { habitat: r.habitat, index: r.index - 1 },
          { habitat: r.habitat, index: r.index + 1 },
          ...(hi > 0 ? [{ habitat: HabitatTypes[hi - 1], index: r.index }] : []),
          ...(hi < 2 ? [{ habitat: HabitatTypes[hi + 1], index: r.index }] : []),
        ];
        for (const nb of nbrs) {
          if (set.has(key(nb)) && !seen.has(key(nb))) {
            seen.add(key(nb));
            stack.push(nb);
          }
        }
      }
      if (group.length > best.length) best = group;
    }
  }
  return best;
}

export const YELLOW: Record<string, Effect> = {
  "Lay 1 [egg] on each of your birds with a [ground] nest, including this one.": layOnEach(F.nest("ground")),
  "Lay 1 [egg] on each bird in this bird’s row and column.": layOnEach(F.rowOrColumn),
  "Tuck 1 [card] from the deck behind each bird in your [grassland], including this one.": function* (c) {
    let n = 0;
    me(c).habitats.grassland.birds.forEach((_, index) => {
      const id = drawTop(c);
      if (id != null) {
        tuckCard(c.g, c.p, { habitat: "grassland", index }, id, A.deck);
        n++;
      }
    });
    return n > 0;
  },
  "Discard 1 [egg] from each bird in this row and column that has an [egg] on it, excluding this bird. For each discarded [egg], cache 2 [seed] from the supply on this bird.":
    function* (c) {
      const pl = me(c);
      let n = 0;
      for (const r of allRefs(pl)) {
        if (F.rowOrColumn(pl, r, c) && F.notSelf(pl, r, c) && birdAt(pl, r).eggsLaid > 0) {
          removeEgg(c.g, c.p, r);
          n++;
        }
      }
      if (n) yield* cacheSupply("seed", 2 * n)(c);
      return n > 0;
    },
  "Cache up to 5 [wild] from your supply on this bird.": cacheFromOwn("wild", 5),
  "Lay 1 [egg] on each of your birds with a wingspan over 100cm, including this one.": layOnEach(F.wingspanGt(100)),
  "For each other bird in this row and column, tuck 1 [card] from the deck behind this bird.": tuckFromDeck(
    count(F.and(F.rowOrColumn, F.notSelf)),
  ),
  "Find a contiguous group of birds in your preserve that all have the same nest type. Lay 1 [egg] on each of them. [star] nests count as any nest type.":
    function* (c) {
      const group = contiguousNestGroup(c);
      let n = 0;
      for (const r of group) if (layEggOn(c.g, c.p, r)) n++;
      log(c, `${me(c).name} laid ${n} eggs on a group of ${group.length} birds.`);
      return n > 0;
    },
  "Cache up to 8 [seed] from your supply on this bird.": cacheFromOwn("seed", 8),
  "If you have exactly 5 different food types in your personal supply, cache 4 [wild] from the general supply on this bird.":
    function* (c) {
      if (FoodTypes.filter((f) => me(c).food[f] > 0).length !== 5) return false;
      return yield* cacheSupply("wild", 4)(c);
    },
  "Choose any 1 player (including yourself). For each bird on their player mat with a “Game End” (yellow) power, draw 1 [card] from the deck. Play 1 of them for free and discard the rest.":
    function* (c) {
      const target = yield* choosePlayer(c.g, c.p, "Choose a player", S(c).players.map((_, i) => i));
      const n = allRefs(S(c).players[target]).filter((r) => cardAt(S(c).players[target], r).Color === "yellow").length;
      const drawn = drawToSet(c, n);
      if (!drawn.length) return false;
      yield* playBird(c.g, c.p, { free: true, source: { cards: drawn, from: "drawn" }, text: "Play 1 of these birds for free" });
      discardAll(c, drawn);
      return true;
    },
  "Lay 1 [egg] on each bird that has [fruit] in its food cost, including this one.": layOnEach(F.eats("fruit")),
  "Play a bird. Pay its normal food and egg cost. If it has a “when played” or “game end” power, you may use it.": function* (c) {
    return (yield* playBird(c.g, c.p, {})) != null;
  },
  "Play a bird. Pay its normal food cost, but ignore 1 [egg] in its egg cost. If it has a “when played” or “game end” power, you may use it.":
    function* (c) {
      return (yield* playBird(c.g, c.p, { eggDiscount: 1 })) != null;
    },
  "Lay 2 [egg] on each adjacent bird with a [platform] nest.": layOnEach(F.and(F.adjacent, F.nest("platform")), 2),
  "Lay 1 [egg] on each bird with [rodent] in its food cost.": layOnEach(F.eats("rodent")),
  "Draw 4 bonus cards, keep 1, and discard the other 3.": bonusKeep(4, 1),
  "Lay 1 [egg] on each of your birds with a [platform] nest, including this one.": layOnEach(F.nest("platform")),
  "Lay 1 [egg] on each bird with a [bowl] nest.": layOnEach(F.nest("bowl")),
  "Discard 2 [egg] from your [forest]. If you do, play 1 bird in your [grassland] at its normal food cost (ignore its egg cost). If it has a “when played” or “game end” power, you may use it.":
    function* (c) {
      const pl = me(c);
      if (eggsIn("forest")(c) < 2) return false;
      for (let i = 0; i < 2; i++) {
        const ref = pl.habitats.forest.birds.findIndex((b) => b.eggsLaid > 0);
        removeEgg(c.g, c.p, { habitat: "forest", index: ref });
      }
      return (yield* playBird(c.g, c.p, { habitats: ["grassland"], ignoreEggCost: true })) != null;
    },
  "Tuck up to 5 [card] from your hand behind this bird.": tuckFromHand(5),
  "Lay 1 [egg] on each bird that does not have a brown power.": layOnEach(F.notBrown),
  "For every 2 [egg] in your [wetland], lay 1 [egg] on this bird.": layOnSelf((c) => Math.floor(eggsIn("wetland")(c) / 2)),
  "For each bird with a [flocking] power, including this one, tuck 1 [card] from the deck behind this bird.": tuckFromDeck(count(F.flocking)),
  "Lay 1 [egg] on each of your birds with a [star] nest, including this one.": layOnEach(F.nestExact("star")),
  "Lay 1 [egg] on each of your birds with a wingspan less than 30cm, including this one.": layOnEach(F.wingspanLt(30)),
  "Lay 1 [egg] on each bird in your [wetland], including this one.": layOnEach(F.habitat("wetland")),
  "Lay 1 [egg] on each bird with an egg limit of 5 or more.": layOnEach(F.eggLimitAtLeast(5)),
  "Choose 1 other player. For each bird with a [bonus_cards] power on their player mat, draw 1 new bonus card. If you drew at least 1, keep 1.":
    withOtherPlayer((o) => bonusKeep((c) => allRefs(S(c).players[o]).filter((r) => cardAt(S(c).players[o], r)["Bonus card"]).length, 1)),
  "Tuck 1 [card] from your hand behind this bird. For each [rodent] in its food cost, cache 1 [rodent] from the supply on this bird.":
    function* (c) {
      const before = new Set(me(c).birdHand);
      if ((yield* tuckFromHandCount(c, 1)) === 0) return false;
      const ref = self(c)!;
      const tucked = birdAt(me(c), ref).tuckedCardIds.slice(-1)[0];
      void before;
      const rodents = (getBird(tucked).Food ?? []).filter((f) => f === "rodent").length;
      if (rodents) cacheFood(c.g, c.p, ref, "rodent", rodents);
      return true;
    },
  "Lay 1 [egg] on each bird with a [wild] symbol in its food cost.": layOnEach(F.eats("wild")),
  "For each bird in your [forest] with [invertebrate] or [fruit] in its food cost, including this one, cache 1 [invertebrate] or [fruit] on this bird from the supply.":
    cacheSupply(["invertebrate", "fruit"], count(F.and(F.habitat("forest"), F.eats("invertebrate", "fruit")))),
  "Activate each “When Activated” (brown) [predator] power. For each that succeeds, also cache 1 [wild] from the supply on this bird.":
    function* (c) {
      let any = false;
      for (const r of allRefs(me(c))) {
        const card = cardAt(me(c), r);
        if (card.Color !== "brown" || !card.Predator) continue;
        if (yield* activateBrownFn(c.g, c.p, birdAt(me(c), r).id)) {
          yield* cacheSupply("wild", 1)(c);
          any = true;
        }
      }
      return any;
    },
  "Draw 5 [card] from the deck. You may play one of those birds for free; discard the rest. If it has [fish] in its food cost, cache 2 [fish] from the supply on this bird.":
    function* (c) {
      const drawn = drawToSet(c, 5);
      const played = yield* playBird(c.g, c.p, { free: true, source: { cards: drawn, from: "drawn" }, text: "You may play 1 of these birds for free" });
      discardAll(c, drawn);
      if (played != null && (getBird(played).Food ?? []).includes("fish")) yield* cacheSupply("fish", 2)(c);
      return played != null;
    },
  "Reset the birdfeeder twice. Each time, cache all [invertebrate] rolled on this bird.": function* (c) {
    let n = 0;
    for (let i = 0; i < 2; i++) {
      yield* resetFeeder(c);
      n += S(c).feederDice.filter((d) => d.currentFace === "invertebrate" || d.currentFace === "invertebrateSeed").length;
    }
    if (n) yield* cacheSupply("invertebrate", n)(c);
    log(c, `${birdName(c.birdId)} cached ${n} invertebrates.`);
    return n > 0;
  },
};

function drawTop(c: Ctx): number | null {
  return drawFromBirdDeck(c.g);
}
