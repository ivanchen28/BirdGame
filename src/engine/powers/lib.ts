/**
 * Building blocks for bird powers. Every power is an Effect: a generator that runs with a
 * context (whose bird, which player) and returns whether it "did" something — which drives
 * "If you do…" clauses and predator success.
 */
import { getBird } from "../../cardLookup";
import { FoodTypes, HabitatTypes, type BirdCard, type FoodType, type HabitatType, type Player } from "../../types";
import { ask, type Engine, type Flow } from "../engine";
import {
  A,
  allRefs,
  birdAt,
  cacheFood,
  cardAt,
  chooseBird,
  chooseCards,
  chooseFood,
  chooseFoodType,
  chooseOption,
  choosePlayer,
  deckToHand,
  discardBird,
  discardFromHand,
  drawBonusKeep,
  drawCards,
  drawFromBirdDeck,
  feederFoods,
  gainFood,
  gainFromFeeder,
  layEggOn,
  layEggs,
  locate,
  nameOf,
  removeEgg,
  removeFromHand,
  rollAllDice,
  rollOutsideDice,
  seats,
  chooseSpendFood,
  spendablePool,
  spendFoodLast,
  takeDie,
  tuckCard,
  yesNo,
} from "../ops";
import { birdName, columnsOf, DIE_FACE_FOODS, eggSpace, FOOD_LABEL, slotsUsed, totalFood } from "../rules";
import type { BirdRef } from "../types";

export interface Ctx {
  g: Engine;
  /** The player using the power. */
  p: number;
  /** The bird whose power this is (owned by `owner`, normally the same as `p`). */
  birdId: number;
  owner: number;
  /** For pink powers: the player whose turn triggered it. */
  actor?: number;
}

export type Effect = (c: Ctx) => Flow<boolean>;

// ── Context helpers ──

export const S = (c: Ctx) => c.g.state;
export const me = (c: Ctx): Player => c.g.state.players[c.p];
export const owner = (c: Ctx): Player => c.g.state.players[c.owner];
export function self(c: Ctx): BirdRef | null {
  return locate(owner(c), c.birdId);
}
export function log(c: Ctx, text: string) {
  c.g.logLine(text, c.p);
}
export const others = (c: Ctx) => seats(S(c), c.p).slice(1);

// ── Bird filters (relative to a player's board) ──

export type BirdFilter = (pl: Player, ref: BirdRef, c: Ctx) => boolean;

export const F = {
  any: (() => true) as BirdFilter,
  nest: (...nests: string[]): BirdFilter => (pl, r) => {
    const n = cardAt(pl, r)["Nest type"];
    return nests.includes(n) || (n === "star" && !nests.includes("star-only"));
  },
  nestExact: (...nests: string[]): BirdFilter => (pl, r) => nests.includes(cardAt(pl, r)["Nest type"]),
  habitat: (h: HabitatType): BirdFilter => (_pl, r) => r.habitat === h,
  wingspanLt: (cm: number): BirdFilter => (pl, r) => Number(cardAt(pl, r).Wingspan) < cm,
  wingspanGt: (cm: number): BirdFilter => (pl, r) => Number(cardAt(pl, r).Wingspan) > cm,
  eats: (...foods: string[]): BirdFilter => (pl, r) => (cardAt(pl, r).Food ?? []).some((f) => foods.includes(f)),
  eggLimitAtLeast: (n: number): BirdFilter => (pl, r) => cardAt(pl, r)["Egg limit"] >= n,
  noEggs: ((pl, r) => birdAt(pl, r).eggsLaid === 0) as BirdFilter,
  hasEggs: ((pl, r) => birdAt(pl, r).eggsLaid > 0) as BirdFilter,
  notBrown: ((pl, r) => cardAt(pl, r).Color !== "brown") as BirdFilter,
  color: (col: string): BirdFilter => (pl, r) => cardAt(pl, r).Color === col,
  predator: ((pl, r) => !!cardAt(pl, r).Predator) as BirdFilter,
  flocking: ((pl, r) => !!cardAt(pl, r).Flocking) as BirdFilter,
  bonusIcon: ((pl, r) => !!cardAt(pl, r)["Bonus card"]) as BirdFilter,
  isSelf: ((pl, r, c) => birdAt(pl, r).id === c.birdId) as BirdFilter,
  notSelf: ((pl, r, c) => birdAt(pl, r).id !== c.birdId) as BirdFilter,
  sameRow: ((_pl, r, c) => self(c)?.habitat === r.habitat) as BirdFilter,
  sameColumn: ((pl, r, c) => {
    const s = self(c);
    if (!s) return false;
    const mine = columnsOf(owner(c), s);
    return columnsOf(pl, r).some((x) => mine.includes(x));
  }) as BirdFilter,
  rowOrColumn: ((pl, r, c) => {
    const s = self(c);
    if (!s) return false;
    const mine = columnsOf(owner(c), s);
    return s.habitat === r.habitat || columnsOf(pl, r).some((x) => mine.includes(x));
  }) as BirdFilter,
  adjacent: ((pl, r, c) => {
    const s = self(c);
    if (!s) return false;
    const hi = HabitatTypes.indexOf(s.habitat);
    const ri = HabitatTypes.indexOf(r.habitat);
    if (s.habitat === r.habitat) return Math.abs(s.index - r.index) === 1;
    const mine = columnsOf(owner(c), s);
    return Math.abs(hi - ri) === 1 && columnsOf(pl, r).some((x) => mine.includes(x));
  }) as BirdFilter,
  leftRight: ((_pl, r, c) => {
    const s = self(c);
    return !!s && s.habitat === r.habitat && Math.abs(s.index - r.index) === 1;
  }) as BirdFilter,
  and: (...fs: BirdFilter[]): BirdFilter => (pl, r, c) => fs.every((f) => f(pl, r, c)),
  or: (...fs: BirdFilter[]): BirdFilter => (pl, r, c) => fs.some((f) => f(pl, r, c)),
  not: (f: BirdFilter): BirdFilter => (pl, r, c) => !f(pl, r, c),
};

export function birdsMatching(c: Ctx, filter: BirdFilter, p = c.p): BirdRef[] {
  const pl = S(c).players[p];
  return allRefs(pl).filter((r) => filter(pl, r, c));
}

export function count(filter: BirdFilter) {
  return (c: Ctx) => birdsMatching(c, filter).length;
}

// ── Card predicates (for cards not on the board) ──

export type CardPred = (b: BirdCard) => boolean;
export const C = {
  wingspanLt: (cm: number): CardPred => (b) => Number(b.Wingspan) < cm,
  wingspanGt: (cm: number): CardPred => (b) => Number(b.Wingspan) > cm,
  eats: (...foods: string[]): CardPred => (b) => (b.Food ?? []).some((f) => foods.includes(f)),
  habitat: (h: HabitatType): CardPred => (b) => !!b[({ forest: "Forest", grassland: "Grassland", wetland: "Wetland" } as const)[h]],
  nest: (...nests: string[]): CardPred => (b) => nests.includes(b["Nest type"]) || b["Nest type"] === "star",
  brown: ((b) => b.Color === "brown") as CardPred,
  predator: ((b) => !!b.Predator) as CardPred,
};

// ── Combinators ──

export const seq =
  (...effects: Effect[]): Effect =>
  function* (c) {
    let any = false;
    for (const e of effects) any = (yield* e(c)) || any;
    return any;
  };

/** "Do X. If you do, Y." */
export const ifDone =
  (cost: Effect, then: Effect): Effect =>
  function* (c) {
    if (!(yield* cost(c))) return false;
    yield* then(c);
    return true;
  };

/** Repeat an effect N times (N computed from the context). */
export const times =
  (n: number | ((c: Ctx) => number), effect: Effect): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    let any = false;
    for (let i = 0; i < k; i++) any = (yield* effect(c)) || any;
    return any;
  };

/** Let the player choose one of several effects. */
export const oneOf =
  (...options: [string, Effect][]): Effect =>
  function* (c) {
    const choice = yield* chooseOption(
      c.p,
      "Choose one",
      options.map(([label], i) => ({ value: String(i), label })),
    );
    return yield* options[Number(choice)][1](c);
  };

/** Ask "use this?" before an effect (for optional effects with a downside). */
export const may =
  (question: string, effect: Effect): Effect =>
  function* (c) {
    if (!(yield* yesNo(c.p, question))) return false;
    return yield* effect(c);
  };

/** Run for every player, starting with the power's owner. */
export const allPlayers =
  (effect: Effect, startWithMe = true): Effect =>
  function* (c) {
    let any = false;
    const order = seats(S(c), c.p);
    if (!startWithMe) order.push(order.shift()!);
    for (const p of order) any = (yield* effect({ ...c, p })) || any;
    return any;
  };

export const otherPlayers =
  (effect: Effect): Effect =>
  function* (c) {
    let any = false;
    for (const p of others(c)) any = (yield* effect({ ...c, p })) || any;
    return any;
  };

/** Choose another player; `both` runs the effect for you and them. */
export const withOtherPlayer =
  (effect: (other: number) => Effect): Effect =>
  function* (c) {
    const opts = others(c);
    if (opts.length === 0) return false;
    const other = yield* choosePlayer(c.g, c.p, "Choose another player", opts);
    return yield* effect(other)(c);
  };

export const both = (effect: Effect) => (other: number) => seq(effect, (c) => effect({ ...c, p: other }));

export const asPlayer = (p: (c: Ctx) => number, effect: Effect): Effect => (c) => effect({ ...c, p: p(c) });

export const when =
  (cond: (c: Ctx) => boolean, effect: Effect): Effect =>
  function* (c) {
    if (!cond(c)) return false;
    return yield* effect(c);
  };

export const noop: Effect = function* () {
  return false;
};

// ── Food ──

type FoodSpec = FoodType | FoodType[] | "wild" | "wildNoNectar";
function foodsOf(spec: FoodSpec): FoodType[] {
  if (spec === "wild") return [...FoodTypes];
  if (spec === "wildNoNectar") return FoodTypes.filter((f) => f !== "nectar");
  return Array.isArray(spec) ? spec : [spec];
}
function* pickFoodType(c: Ctx, spec: FoodSpec, text: string): Flow<FoodType> {
  const foods = foodsOf(spec);
  if (foods.length === 1) return foods[0];
  return yield* chooseFoodType(c.p, text, foods);
}

/** Gain food from the general supply (spec with several foods = choose each time). */
export const gainSupply =
  (spec: FoodSpec, n: number | ((c: Ctx) => number) = 1): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    for (let i = 0; i < k; i++) {
      const f = yield* pickFoodType(c, spec, "Choose a food to gain from the supply");
      gainFood(c.g, c.p, f);
      log(c, `${me(c).name} gained 1 ${FOOD_LABEL[f]}.`);
    }
    return k > 0;
  };

/** Gain food from the birdfeeder (optionally only certain foods); optionally offer to cache it here. */
export const gainFeeder =
  (spec: FoodSpec | "any" = "any", n = 1, opts: { cache?: "may" | "must"; resetFirst?: "may" } = {}): Effect =>
  function* (c) {
    if (opts.resetFirst === "may" && (yield* yesNo(c.p, "Reset the birdfeeder first?"))) rollAllDice(c.g, c.p);
    const foods = spec === "any" ? undefined : foodsOf(spec);
    const gained = yield* gainFromFeeder(c.g, c.p, n, { foods });
    const ref = self(c);
    if (opts.cache && ref && c.p === c.owner) {
      for (const f of gained) {
        if (opts.cache === "must" || (yield* yesNo(c.p, `Cache the ${FOOD_LABEL[f]} on this bird?`, "Cache it", "Keep it"))) {
          me(c).food[f]--;
          cacheFood(c.g, c.p, ref, f, 1, true);
        }
      }
    }
    return gained.length > 0;
  };

/** Cache food from the general supply on this bird. */
export const cacheSupply =
  (spec: FoodSpec, n: number | ((c: Ctx) => number) = 1): Effect =>
  function* (c) {
    const ref = self(c);
    const k = typeof n === "number" ? n : n(c);
    if (!ref || k <= 0) return false;
    for (let i = 0; i < k; i++) {
      const f = yield* pickFoodType(c, spec, "Choose a food to cache on this bird");
      cacheFood(c.g, c.owner, ref, f, 1, true);
    }
    log(c, `${birdName(c.birdId)} cached ${k} food.`);
    return true;
  };

/** Cache food from the birdfeeder on this bird ("if available"). */
export const cacheFeeder =
  (spec: FoodSpec, n = 1): Effect =>
  function* (c) {
    const ref = self(c);
    if (!ref) return false;
    let done = 0;
    for (let i = 0; i < n; i++) {
      const foods = foodsOf(spec);
      const dice = S(c).feederDice.filter((d) => DIE_FACE_FOODS[d.currentFace].some((f) => foods.includes(f)));
      if (dice.length === 0) break;
      const pick = yield* gainFromFeederPick(c, foods, "Choose a die to cache on this bird");
      if (!pick) break;
      takeDie(c.g, pick.die);
      cacheFood(c.g, c.owner, ref, pick.food, 1, true);
      done++;
    }
    return done > 0;
  };

function* gainFromFeederPick(c: Ctx, foods: FoodType[], text: string): Flow<{ die: number; food: FoodType } | null> {
  const picks = S(c).feederDice.flatMap((d) =>
    DIE_FACE_FOODS[d.currentFace].filter((f) => foods.includes(f)).map((food) => ({ die: d.id, food })),
  );
  if (picks.length === 0) return null;
  return yield* ask<{ die: number; food: FoodType }>(c.p, {
    kind: "feeder",
    text,
    options: picks,
    remaining: 1,
    canReroll: false,
  });
}


/** Cache food from your own supply on this bird (up to max). Returns true if any. */
export const cacheFromOwn =
  (spec: FoodSpec, max: number, min = 0): Effect =>
  function* (c) {
    const ref = self(c);
    if (!ref) return false;
    let done = 0;
    while (done < max) {
      const f = yield* chooseFood(c.p, `Cache food from your supply on this bird (${done}/${max})`, me(c).food, foodsOf(spec), done >= min);
      if (!f) break;
      cacheFood(c.g, c.owner, ref, f, 1, false);
      done++;
    }
    return done > 0;
  };

/** Pay food from your supply as a cost. Returns true only if fully paid. */
export const discardFood =
  (spec: FoodSpec, n = 1, opts: { optional?: boolean; habitat?: HabitatType } = { optional: true }): Effect =>
  function* (c) {
    const foods = foodsOf(spec);
    const pool = spendablePool(me(c), "power");
    const have = foods.reduce((t, f) => t + pool[f], 0);
    if (have < n) return false;
    for (let i = 0; i < n; i++) {
      const f = yield* chooseSpendFood(c.p, me(c), "power", `Discard ${n - i} ${spec === "wild" ? "food" : foods.map((x) => FOOD_LABEL[x]).join("/")}`, foods, !!opts.optional && i === 0);
      if (!f) return false;
      spendFoodLast(c.g, c.p, f, "power", opts.habitat);
    }
    return true;
  };

/** Discard up to `max` food; returns how many via the provided continuation. */
export const discardFoodUpTo =
  (spec: FoodSpec, max: number, then: (k: number) => Effect): Effect =>
  function* (c) {
    const foods = foodsOf(spec);
    let k = 0;
    while (k < max) {
      const f = yield* chooseSpendFood(c.p, me(c), "power", `Discard food (${k} so far, up to ${max})`, foods, true);
      if (!f) break;
      spendFoodLast(c.g, c.p, f, "power");
      k++;
    }
    if (k === 0) return false;
    return yield* then(k)(c);
  };

/** Gain every die of the given food from the feeder. */
export const gainAllFromFeeder =
  (spec: FoodSpec, opts: { cache?: "may" | "must" } = {}): Effect =>
  function* (c) {
    const foods = foodsOf(spec);
    let got = 0;
    for (const d of [...S(c).feederDice]) {
      const match = DIE_FACE_FOODS[d.currentFace].find((f) => foods.includes(f));
      if (!match) continue;
      takeDie(c.g, d.id);
      const ref = self(c);
      if (opts.cache === "must" && ref) cacheFood(c.g, c.owner, ref, match, 1, true);
      else {
        gainFood(c.g, c.p, match, 1, A.die(d.id));
        if (opts.cache === "may" && ref && (yield* yesNo(c.p, `Cache the ${FOOD_LABEL[match]} on this bird?`, "Cache it", "Keep it"))) {
          me(c).food[match]--;
          cacheFood(c.g, c.owner, ref, match, 1, true);
        }
      }
      got++;
    }
    log(c, `${me(c).name} took ${got} food from the birdfeeder.`);
    return got > 0;
  };

export const resetFeeder: Effect = function* (c) {
  rollAllDice(c.g, c.p);
  log(c, `${me(c).name} reset the birdfeeder.`);
  return true;
};

/** Predator dice roll: roll the dice outside the feeder; succeeds if any show the food. */
export const rollOutside = (spec: FoodSpec): Effect =>
  function* (c) {
    const foods = foodsOf(spec);
    const rolled = rollOutsideDice(c.g);
    return rolled.some((f) => foods.includes(f));
  };

// ── Eggs ──

export const layOnSelf =
  (n: number | ((c: Ctx) => number) = 1, overLimit = 0): Effect =>
  function* (c) {
    const ref = self(c);
    const k = typeof n === "number" ? n : n(c);
    if (!ref) return false;
    let laid = 0;
    for (let i = 0; i < k; i++) if (layEggOn(c.g, c.owner, ref, overLimit)) laid++;
    if (laid) log(c, `${birdName(c.birdId)}: laid ${laid} egg${laid > 1 ? "s" : ""} on it.`);
    return laid > 0;
  };

/** Lay n eggs on birds of your choice matching the filter. */
export const layAny =
  (n: number | ((c: Ctx) => number) = 1, filter: BirdFilter = F.any, overLimit = 0): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    const pl = me(c);
    const laid = yield* layEggs(c.g, c.p, k, { filter: (r) => filter(pl, r, c), overLimit });
    return laid > 0;
  };

/** Lay 1 egg (or n) on every matching bird. */
export const layOnEach =
  (filter: BirdFilter, n = 1): Effect =>
  function* (c) {
    let laid = 0;
    for (const r of birdsMatching(c, filter)) for (let i = 0; i < n; i++) if (layEggOn(c.g, c.p, r)) laid++;
    if (laid) log(c, `${me(c).name} laid ${laid} egg${laid > 1 ? "s" : ""}.`);
    return laid > 0;
  };

/** Discard an egg from one of your birds as a cost. */
export const discardEgg =
  (filter: BirdFilter = F.any, optional = true): Effect =>
  function* (c) {
    const pl = me(c);
    const ref = yield* chooseBird(c.g, c.p, "Discard an egg from a bird", (r) => birdAt(pl, r).eggsLaid > 0 && filter(pl, r, c), optional);
    if (!ref) return false;
    removeEgg(c.g, c.p, ref);
    return true;
  };

// ── Cards ──

export const drawDeck =
  (n: number | ((c: Ctx) => number) = 1): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    const got = deckToHand(c.g, c.p, k);
    if (got) log(c, `${me(c).name} drew ${got} card${got > 1 ? "s" : ""} from the deck.`);
    return got > 0;
  };

/** Draw from the tray or deck (player's choice per card). */
export const drawAny =
  (n: number | ((c: Ctx) => number) = 1): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    return (yield* drawCards(c.g, c.p, k)) > 0;
  };

/** Draw now, discard from hand at the end of your turn. */
export const drawThenDiscardLater =
  (n: number, discard: number): Effect =>
  function* (c) {
    const got = deckToHand(c.g, c.p, n);
    if (got) me(c).endOfTurnDiscard += discard;
    log(c, `${me(c).name} drew ${got}; will discard ${discard} at the end of the turn.`);
    return got > 0;
  };

/** Tuck cards from your hand behind this bird. Returns true if at least `min` (≥1) tucked. */
export const tuckFromHand =
  (max = 1, opts: { filter?: CardPred; min?: number } = {}): Effect =>
  function* (c) {
    const r = yield* tuckFromHandCount(c, max, opts.filter);
    return r >= Math.max(1, opts.min ?? 1);
  };

export function* tuckFromHandCount(c: Ctx, max: number, filter?: CardPred, target?: BirdRef): Flow<number> {
  const ref = target ?? self(c);
  if (!ref) return 0;
  const hand = me(c).birdHand.filter((id) => !filter || filter(getBird(id)));
  if (hand.length === 0) return 0;
  const chosen = yield* chooseCards(c.p, `Tuck up to ${max} card${max > 1 ? "s" : ""} from your hand behind ${birdName(birdAt(S(c).players[c.p], ref).id)}`, "bird", hand, 0, max);
  for (const id of chosen) {
    removeFromHand(c.g, c.p, id);
    tuckCard(c.g, c.p, ref, id, A.hand(c.p));
  }
  if (chosen.length) log(c, `${me(c).name} tucked ${chosen.length} card${chosen.length > 1 ? "s" : ""}.`);
  return chosen.length;
}

export const tuckFromDeck =
  (n: number | ((c: Ctx) => number) = 1): Effect =>
  function* (c) {
    const ref = self(c);
    const k = typeof n === "number" ? n : n(c);
    if (!ref) return false;
    let done = 0;
    for (let i = 0; i < k; i++) {
      const id = drawFromBirdDeck(c.g);
      if (id == null) break;
      tuckCard(c.g, c.owner, ref, id, A.deck);
      done++;
    }
    if (done) log(c, `${birdName(c.birdId)}: tucked ${done} card${done > 1 ? "s" : ""} from the deck.`);
    return done > 0;
  };

/** Predator-style: look at the top card; tuck it if it matches, else discard. */
export const lookTuckIf =
  (pred: CardPred, extra?: Effect): Effect =>
  function* (c) {
    const ref = self(c);
    const id = drawFromBirdDeck(c.g);
    if (id == null || !ref) return false;
    const card = getBird(id);
    if (pred(card)) {
      tuckCard(c.g, c.owner, ref, id, A.deck);
      log(c, `${birdName(c.birdId)} hunted ${card["Common name"]} (${card.Wingspan}cm) — success!`);
      if (extra) yield* extra(c);
      return true;
    }
    discardBird(c.g, id, A.deck);
    log(c, `${birdName(c.birdId)} looked at ${card["Common name"]} (${card.Wingspan}cm) — no luck.`);
    return false;
  };

export const discardCards =
  (n = 1, filter?: CardPred, optional = true): Effect =>
  function* (c) {
    const hand = me(c).birdHand.filter((id) => !filter || filter(getBird(id)));
    if (hand.length < n) return false;
    const chosen = yield* chooseCards(c.p, `Discard ${n} card${n > 1 ? "s" : ""} from your hand`, "bird", hand, optional ? 0 : n, n);
    if (chosen.length < n) return false;
    for (const id of chosen) discardFromHand(c.g, c.p, id);
    return true;
  };

/** Draw n cards from the deck into a temporary set, then let the player route them. */
export function drawToSet(c: Ctx, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const id = drawFromBirdDeck(c.g);
    if (id == null) break;
    out.push(id);
  }
  return out;
}

export function* tuckSpecific(c: Ctx, ids: number[], from: string[] = A.deck) {
  const ref = self(c);
  if (!ref) return;
  for (const id of ids) tuckCard(c.g, c.owner, ref, id, from);
}

export function keepInHand(c: Ctx, ids: number[], from: string[] = A.deck) {
  for (const id of ids) {
    me(c).birdHand.push(id);
    c.g.emit({ t: "card", kind: "bird", cardId: id, faceUp: false, from, to: A.hand(c.p) });
  }
}

export function discardAll(c: Ctx, ids: number[], from: string[] = A.deck) {
  for (const id of ids) discardBird(c.g, id, from);
}

// ── Bonus cards ──

export const bonusKeep =
  (n: number | ((c: Ctx) => number), keep = 1, opts: { canDiscardOld?: boolean } = {}): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    if (k <= 0) return false;
    const kept = yield* drawBonusKeep(c.g, c.p, k, Math.min(keep, k), opts);
    return kept.length > 0;
  };

// ── Counting helpers ──

export const eggsIn = (h: HabitatType) => (c: Ctx) => me(c).habitats[h].birds.reduce((t, b) => t + b.eggsLaid, 0);
export const birdsIn = (h: HabitatType) => (c: Ctx) => me(c).habitats[h].birds.length;
export const emptySlots = (h: HabitatType) => (c: Ctx) => 5 - slotsUsed(me(c), h);
export const supplyTotal = (c: Ctx) => totalFood(me(c).food);
export const feederHas = (spec: FoodSpec) => (c: Ctx) => feederFoods(S(c)).some((f) => foodsOf(spec).includes(f));

export function eggSpaceOf(c: Ctx, ref: BirdRef) {
  return eggSpace(me(c), ref);
}

export { birdAt, cardAt, chooseBird, choosePlayer, chooseOption, chooseFoodType, nameOf, removeEgg, layEggOn, cacheFood, tuckCard, yesNo };

// ── Higher-level helpers shared by many powers ──

/** Gain n food (choose type each time), then cache up to `maxCache` of them on this bird. */
export const gainThenMayCache =
  (spec: FoodSpec, n: number | ((c: Ctx) => number), maxCache: number): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    if (k <= 0) return false;
    const gained: FoodType[] = [];
    for (let i = 0; i < k; i++) {
      const f = yield* pickFoodType(c, spec, "Choose a food to gain from the supply");
      gainFood(c.g, c.p, f);
      gained.push(f);
    }
    const ref = self(c);
    let cached = 0;
    while (ref && cached < maxCache) {
      const f = yield* chooseFood(c.p, `Cache gained food on this bird? (${cached}/${maxCache})`, me(c).food, [...new Set(gained)], true);
      if (!f) break;
      cacheFood(c.g, c.owner, ref, f, 1, false);
      gained.splice(gained.indexOf(f), 1);
      cached++;
      if (!gained.length) break;
    }
    log(c, `${me(c).name} gained ${k} food${cached ? `, cached ${cached}` : ""}.`);
    return true;
  };

/** Draw n from the deck; keep `hand`, tuck `tuck` behind this bird, give `give` to another player, discard the rest. */
export const routeDrawn =
  (n: number | ((c: Ctx) => number), split: { hand?: number; tuck?: number; give?: number; tuckOptional?: boolean; handOptional?: boolean }): Effect =>
  function* (c) {
    const k = typeof n === "number" ? n : n(c);
    let pool = drawToSet(c, k);
    if (!pool.length) return false;
    if (split.hand) {
      const keep = yield* chooseCards(c.p, `Add ${split.hand} to your hand`, "bird", pool, split.handOptional ? 0 : split.hand, split.hand);
      keepInHand(c, keep);
      pool = pool.filter((x) => !keep.includes(x));
    }
    if (split.tuck && pool.length) {
      const t = yield* chooseCards(c.p, `Tuck ${split.tuckOptional ? "up to " : ""}${split.tuck} behind this bird`, "bird", pool, split.tuckOptional ? 0 : split.tuck, split.tuck);
      yield* tuckSpecific(c, t);
      pool = pool.filter((x) => !t.includes(x));
    }
    if (split.give && pool.length && others(c).length) {
      const other = yield* choosePlayer(c.g, c.p, "Give a card to which player?", others(c));
      const gv = yield* chooseCards(c.p, `Give ${split.give} card to ${nameOf(c.g, other)}`, "bird", pool, split.give, split.give);
      for (const id of gv) {
        S(c).players[other].birdHand.push(id);
        c.g.emit({ t: "card", kind: "bird", faceUp: false, from: A.deck, to: A.hand(other) });
      }
      pool = pool.filter((x) => !gv.includes(x));
    }
    discardAll(c, pool);
    return true;
  };

/** Cache 1 food on each of up to `max` chosen birds (matching filter). */
export const cacheOnBirds =
  (spec: FoodSpec, max: number, filter: BirdFilter = F.any, fromOwn = false): Effect =>
  function* (c) {
    const pl = me(c);
    const used = new Set<string>();
    let n = 0;
    while (n < max) {
      if (fromOwn && !foodsOf(spec).some((f) => pl.food[f] > 0)) break;
      const ref = yield* chooseBird(
        c.g,
        c.p,
        `Choose a bird to cache food on (${n}/${max})`,
        (r) => filter(pl, r, c) && !used.has(`${r.habitat}${r.index}`),
        true,
      );
      if (!ref) break;
      const f = fromOwn
        ? yield* chooseFood(c.p, "Which food?", pl.food, foodsOf(spec))
        : yield* pickFoodType(c, spec, "Which food?");
      if (!f) break;
      cacheFood(c.g, c.p, ref, f, 1, !fromOwn);
      used.add(`${ref.habitat}${ref.index}`);
      n++;
    }
    return n > 0;
  };

/** Tuck 1 card from hand behind each of up to `max` chosen birds; returns count via continuation. */
export const tuckOnBirds =
  (filter: BirdFilter, max: number, then?: (k: number) => Effect): Effect =>
  function* (c) {
    const pl = me(c);
    const used = new Set<string>();
    let n = 0;
    while (n < max && pl.birdHand.length) {
      const ref = yield* chooseBird(c.g, c.p, `Choose a bird to tuck a card behind (${n}/${max})`, (r) => filter(pl, r, c) && !used.has(`${r.habitat}${r.index}`), true);
      if (!ref) break;
      const got = yield* tuckFromHandCount(c, 1, undefined, ref);
      if (!got) break;
      used.add(`${ref.habitat}${ref.index}`);
      n++;
    }
    if (n && then) yield* then(n)(c);
    return n > 0;
  };

export const usedAllActions = (c: Ctx) => new Set(me(c).actionsThisRound).size >= 4;
export const actionTypesUsed = (c: Ctx) => new Set(me(c).actionsThisRound).size;
export const cubesOn = (p: number, h: HabitatType) => (c: Ctx) => S(c).players[p].habitats[h].actionCubes;
export { FoodTypes, type FoodSpec };
