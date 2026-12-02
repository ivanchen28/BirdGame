/**
 * Shared game operations used by the turn flow and by bird powers.
 * Every operation mutates state, emits animation events, and (when the active player acts)
 * records TurnEvents that pink powers react to.
 */
import { getBird, getBonus, getHummingbird } from "../cardLookup";
import {
  FoodTypes,
  HabitatTypes,
  HummingbirdGroups,
  toPlayedBirdState,
  type BirdCard,
  type FoodSupply,
  type FoodType,
  type HabitatType,
  type HummingbirdGroup,
  type PlayedBirdState,
  type Player,
} from "../types";
import { ask, type Engine, type Flow } from "./engine";
import { randInt, shuffleInPlace } from "./rng";
import {
  birdName,
  birdsWithEggs,
  canLive,
  hasRoom,
  isSideways,
  slotsUsed,
  DIE_FACE_FOODS,
  eggSpace,
  FOOD_LABEL,
  hasSilhouette,
  MAT,
  isValidPayment,
  paymentOptions,
  totalEggs,
  type Payment,
  totalFood,
  TRACK_TOP,
} from "./rules";
import type { BirdRef, FeederPick, GameState, TurnEvent } from "./types";

// ── Anchors (DOM targets for animations; each list is tried in order) ──

export const A = {
  hand: (p: number) => [`hand:${p}`, `ptab:${p}`],
  supply: (p: number, f: FoodType) => [`supply:${p}:${f}`, `supply:${p}`, `ptab:${p}`],
  slot: (p: number, h: HabitatType, col: number) => [`slot:${p}:${h}:${col}`, `board:${p}`, `ptab:${p}`],
  hb: (p: number, h: HabitatType) => [`hb:${p}:${h}`, `board:${p}`, `ptab:${p}`],
  nectar: (p: number, h: HabitatType) => [`nectar:${p}:${h}`, `board:${p}`, `ptab:${p}`],
  cubes: (p: number) => [`cubes:${p}`, `ptab:${p}`],
  usedCubes: (p: number, h: HabitatType) => [`used:${p}:${h}`, `nectar:${p}:${h}`, `board:${p}`, `ptab:${p}`],
  pab: (p: number) => [`pab:${p}`, `board:${p}`, `ptab:${p}`],
  track: (p: number, g: HummingbirdGroup, row: number) => [`track:${p}:${g}:${row}`, `track:${p}`, `ptab:${p}`],
  deck: ["deck"],
  discard: ["discard"],
  tray: (i: number) => [`tray:${i}`, "tray"],
  bonusDeck: ["bonusDeck"],
  bonusDiscard: ["bonusDiscard"],
  hbDeck: ["hbDeck"],
  hbDiscard: ["hbDiscard"],
  garden: (i: number) => [`garden:${i}`, "garden"],
  die: (id: number) => [`die:${id}`, "feeder"],
  feeder: ["feeder"],
  foodBank: ["foodBank"],
  eggBank: ["eggBank"],
  goal: (round: number, placement: number) => [`goal:${round}:${placement}`, `goal:${round}`],
};

// ── Hooks filled in by the powers module (avoids an import cycle) ──

export const hooks: {
  whenPlayed?: (g: Engine, p: number, birdId: number) => Flow;
  activateBrown?: (g: Engine, p: number, birdId: number) => Flow<boolean>;
  /** Take a habitat action (gain food / lay eggs / draw cards), including brown powers. */
  habitatAction?: (g: Engine, p: number, h: HabitatType) => Flow;
  /** Score one bonus card for a player right now (for "score it now" powers). */
  bonusScore?: (bonusId: number, pl: Player) => number;
} = {};

/** Per-turn flags powers can set to change the flow of the current action. */
export const turnFlags: { redirect?: HabitatType } = {};

// ── Lookups ──

export function nameOf(g: Engine, p: number) {
  return g.state.players[p].name;
}

export function locate(pl: Player, birdId: number): BirdRef | null {
  for (const habitat of HabitatTypes) {
    const index = pl.habitats[habitat].birds.findIndex((b) => b.id === birdId);
    if (index >= 0) return { habitat, index };
  }
  return null;
}

export function birdAt(pl: Player, ref: BirdRef): PlayedBirdState {
  return pl.habitats[ref.habitat].birds[ref.index];
}

export function allRefs(pl: Player): BirdRef[] {
  const out: BirdRef[] = [];
  for (const habitat of HabitatTypes) pl.habitats[habitat].birds.forEach((_, index) => out.push({ habitat, index }));
  return out;
}

export function birdsAt(pl: Player, h: HabitatType): PlayedBirdState[] {
  return pl.habitats[h].birds;
}

export function cardAt(pl: Player, ref: BirdRef): BirdCard {
  return getBird(birdAt(pl, ref).id);
}

/** Record a turn event if the acting player is the active player (pink powers react to these). */
export function record(g: Engine, p: number, ev: TurnEvent) {
  if (g.state.phase === "playing" && p === g.state.activePlayer) g.state.turnEvents.push(ev);
}

export function seats(s: GameState, from: number): number[] {
  const n = s.players.length;
  return Array.from({ length: n }, (_, i) => (from + i) % n);
}

export function neighbors(s: GameState, p: number): { left: number; right: number } {
  const n = s.players.length;
  return { left: (p + 1) % n, right: (p - 1 + n) % n };
}

// ── Decks ──

export function drawFromBirdDeck(g: Engine): number | null {
  const s = g.state;
  if (s.birdDeck.length === 0) {
    if (s.birdDiscard.length === 0) return null;
    s.birdDeck = shuffleInPlace(s.rng, s.birdDiscard);
    s.birdDiscard = [];
    g.emit({ t: "sound", name: "deck" });
    g.logLine("The bird deck ran out — the discard pile was shuffled into a new deck.");
  }
  g.reveal();
  return s.birdDeck.shift() ?? null;
}

export function deckToHand(g: Engine, p: number, n = 1): number {
  let got = 0;
  for (let i = 0; i < n; i++) {
    const id = drawFromBirdDeck(g);
    if (id == null) break;
    g.state.players[p].birdHand.push(id);
    g.emit({ t: "card", kind: "bird", faceUp: false, from: A.deck, to: A.hand(p) });
    got++;
  }
  return got;
}

export function discardBird(g: Engine, id: number, from: string[]) {
  g.state.birdDiscard.push(id);
  g.emit({ t: "card", kind: "bird", cardId: id, faceUp: true, from, to: A.discard });
}

export function refillTray(g: Engine) {
  const s = g.state;
  for (let i = 0; i < s.birdTray.length; i++) {
    if (s.birdTray[i] != null) continue;
    const id = drawFromBirdDeck(g);
    if (id == null) return;
    s.birdTray[i] = id;
    g.emit({ t: "card", kind: "bird", cardId: id, faceUp: true, from: A.deck, to: A.tray(i) });
  }
}

export function resetTray(g: Engine) {
  const s = g.state;
  s.birdTray.forEach((id, i) => {
    if (id != null) discardBird(g, id, A.tray(i));
  });
  s.birdTray = s.birdTray.map(() => null);
  refillTray(g);
}

export function drawFromHummingbirdDeck(g: Engine): number | null {
  const s = g.state;
  if (s.hummingbirdDeck.length === 0) {
    if (s.hummingbirdDiscard.length === 0) return null;
    s.hummingbirdDeck = shuffleInPlace(s.rng, s.hummingbirdDiscard);
    s.hummingbirdDiscard = [];
    g.emit({ t: "sound", name: "deck" });
  }
  g.reveal();
  return s.hummingbirdDeck.shift() ?? null;
}

export function refillGarden(g: Engine) {
  const s = g.state;
  for (let i = 0; i < s.hummingbirdTray.length; i++) {
    if (s.hummingbirdTray[i].length > 0) continue;
    const id = drawFromHummingbirdDeck(g);
    if (id == null) return;
    s.hummingbirdTray[i] = [id];
    g.emit({ t: "card", kind: "hummingbird", cardId: id, faceUp: true, from: A.hbDeck, to: A.garden(i) });
  }
}

export function resetGarden(g: Engine) {
  const s = g.state;
  s.hummingbirdTray.forEach((stack, i) => {
    for (const id of stack) {
      s.hummingbirdDiscard.push(id);
      g.emit({ t: "card", kind: "hummingbird", cardId: id, faceUp: true, from: A.garden(i), to: A.hbDiscard });
    }
  });
  s.hummingbirdTray = s.hummingbirdTray.map(() => []);
  refillGarden(g);
}

export function drawBonusCards(g: Engine, n: number): number[] {
  const s = g.state;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (s.bonusDeck.length === 0) {
      if (s.bonusDiscard.length === 0) break;
      s.bonusDeck = shuffleInPlace(s.rng, s.bonusDiscard);
      s.bonusDiscard = [];
      g.emit({ t: "sound", name: "deck" });
    }
    g.reveal();
    out.push(s.bonusDeck.shift()!);
  }
  return out;
}

// ── Feeder ──

/** Roll every die (feeder + taken) back into the feeder. `reset` marks it as a player resetting it. */
export function rollAllDice(g: Engine, resetBy?: number) {
  const s = g.state;
  const dice = [...s.feederDice, ...s.takenDice].sort((a, b) => a.id - b.id);
  s.feederDice = dice.map((d) => ({ ...d, currentFace: d.possibleFaces[randInt(s.rng, d.possibleFaces.length)] }));
  s.takenDice = [];
  s.feederRolls++;
  g.reveal();
  g.emit({ t: "sound", name: "diceroll", times: 5 });
  g.emit({ t: "roll" });
  if (resetBy != null) record(g, resetBy, { t: "reset", faces: s.feederDice.map((d) => d.currentFace) });
}

/** Roll the dice outside the feeder (predator powers). Returns the foods shown. */
export function rollOutsideDice(g: Engine): FoodType[] {
  const s = g.state;
  s.takenDice = s.takenDice.map((d) => ({ ...d, currentFace: d.possibleFaces[randInt(s.rng, d.possibleFaces.length)] }));
  g.reveal();
  const faces = s.takenDice.map((d) => d.currentFace);
  g.logLine(faces.length ? `Rolled ${faces.join(", ")}.` : "No dice outside the birdfeeder to roll.");
  return faces.flatMap((f) => DIE_FACE_FOODS[f]);
}

/** Roll n dice (taken from outside first, then any) without moving them; returns the faces' food lists. */
export function rollDice(g: Engine, n: number): FoodType[][] {
  const s = g.state;
  const pool = [...s.takenDice, ...s.feederDice].slice(0, n);
  const results = pool.map((d) => DIE_FACE_FOODS[d.possibleFaces[randInt(s.rng, d.possibleFaces.length)]]);
  g.reveal();
  g.logLine(`Rolled ${results.map((r) => r.join("/")).join(", ")}.`);
  return results;
}

export function feederFoods(s: GameState): FoodType[] {
  return [...new Set(s.feederDice.flatMap((d) => DIE_FACE_FOODS[d.currentFace]))];
}

/** Take one die from the feeder; returns false if not present. */
export function takeDie(g: Engine, dieId: number): boolean {
  const s = g.state;
  const die = s.feederDice.find((d) => d.id === dieId);
  if (!die) return false;
  s.feederDice = s.feederDice.filter((d) => d.id !== dieId);
  s.takenDice.push(die);
  return true;
}

// ── Food ──

export function gainFood(g: Engine, p: number, food: FoodType, n = 1, from: string[] = A.foodBank) {
  const pl = g.state.players[p];
  for (let i = 0; i < n; i++) {
    pl.food[food]++;
    g.emit({ t: "food", food, from, to: A.supply(p, food) });
    record(g, p, { t: "gain", food, fromFeeder: from !== A.foodBank });
  }
}

/** Spend one food from a player's supply. Nectar spent during an action goes onto that habitat. */
export function spendFood(g: Engine, p: number, food: FoodType, habitat?: HabitatType) {
  const pl = g.state.players[p];
  if (pl.food[food] <= 0) return;
  pl.food[food]--;
  if (food === "nectar" && habitat) {
    pl.habitats[habitat].spentNectar++;
    g.emit({ t: "food", food, from: A.supply(p, food), to: A.nectar(p, habitat) });
  } else {
    g.emit({ t: "food", food, from: A.supply(p, food), to: A.foodBank });
  }
}

export function cacheFood(g: Engine, p: number, ref: BirdRef, food: FoodType, n = 1, fromSupply = true) {
  const pl = g.state.players[p];
  const bird = birdAt(pl, ref);
  for (let i = 0; i < n; i++) {
    if (!fromSupply) {
      if (pl.food[food] <= 0) return;
      pl.food[food]--;
    }
    bird.cachedFood[food]++;
    g.emit({ t: "sound", name: "addcounter" });
    g.emit({
      t: "food",
      food,
      from: fromSupply ? A.foodBank : A.supply(p, food),
      to: A.slot(p, ref.habitat, ref.index),
    });
    record(g, p, { t: "cache", food });
  }
}

export function* chooseFood(
  p: number,
  text: string,
  food: FoodSupply,
  allowed: readonly FoodType[] = FoodTypes,
  optional = false,
): Flow<FoodType | null> {
  const options = allowed.filter((f) => food[f] > 0);
  return yield* ask<FoodType | null>(p, { kind: "food", text, options, optional, skipLabel: "Skip" });
}

/** Choose a food type freely (e.g. "gain 1 [wild] from the supply"). */
export function* chooseFoodType(p: number, text: string, allowed: readonly FoodType[] = FoodTypes): Flow<FoodType> {
  return (yield* ask<FoodType>(p, { kind: "food", text, options: [...allowed] }))!;
}

// ── Spending cached food (some birds let you spend food cached on them) ──

/** When food is being spent: paying for a bird, paying a power's cost, or anything else (trades). */
export type SpendContext = "play" | "power" | "other";

const SPEND_ANYTIME = [
  "Gain 1 [seed] from the supply and cache it on this card. At any time, you may spend [seed] cached on this card.",
  "If fewer than 2 [seed] are cached on this bird, cache 2 [seed] from the supply on this bird. At any time, you may spend [seed] cached on this bird.",
];
const SPEND_WITH_EGG =
  "Cache 2 [invertebrate] from the supply on this bird. You may spend [invertebrate] cached on this bird whenever there is an egg on it.";
const SPEND_FOR_POWERS =
  "Choose a food in the cost of the [card] on top of the discard pile. Cache 1 of that food from the supply on this bird. You may spend food on this bird when activating a bird power.";
const SPEND_AS_WILD_WHEN_PLAYING =
  "Cache 1 [seed] or [fruit] from the birdfeeder on this bird, if available. When playing a bird, you may spend [wild] cached on this bird as any food type (except [nectar]).";

interface CacheSource {
  ref: BirdRef;
  /** Food types usable as themselves. */
  typed: FoodType[];
  /** Any cached food here counts as "any food" (only when playing a bird). */
  asWild: boolean;
}

export function cacheSources(pl: Player, ctx: SpendContext): CacheSource[] {
  const out: CacheSource[] = [];
  for (const ref of allRefs(pl)) {
    const b = birdAt(pl, ref);
    const text = getBird(b.id)["Power text"] ?? "";
    if (SPEND_ANYTIME.includes(text)) out.push({ ref, typed: ["seed"], asWild: false });
    else if (text === SPEND_WITH_EGG && b.eggsLaid > 0) out.push({ ref, typed: ["invertebrate"], asWild: false });
    else if (text === SPEND_FOR_POWERS && ctx === "power") out.push({ ref, typed: [...FoodTypes], asWild: false });
    else if (text === SPEND_AS_WILD_WHEN_PLAYING && ctx === "play") out.push({ ref, typed: [], asWild: true });
  }
  return out;
}

/** Supply plus cached food usable as its own type. */
export function spendablePool(pl: Player, ctx: SpendContext): FoodSupply {
  const pool = { ...pl.food };
  for (const src of cacheSources(pl, ctx)) {
    const cached = birdAt(pl, src.ref).cachedFood;
    for (const f of src.typed) pool[f] += cached[f];
  }
  return pool;
}

/** Cached food usable as "any food" (only when playing a bird). */
export function wildCachePool(pl: Player, ctx: SpendContext): number {
  return cacheSources(pl, ctx)
    .filter((s) => s.asWild)
    .reduce((t, s) => t + FoodTypes.reduce((x, f) => x + birdAt(pl, s.ref).cachedFood[f], 0), 0);
}

/** Spend 1 food: from the supply first, and only then from food cached on a bird that allows it. */
export function spendFoodLast(g: Engine, p: number, food: FoodType, ctx: SpendContext, habitat?: HabitatType): boolean {
  const pl = g.state.players[p];
  if (pl.food[food] > 0) {
    spendFood(g, p, food, habitat);
    return true;
  }
  for (const src of cacheSources(pl, ctx)) {
    const b = birdAt(pl, src.ref);
    if (src.typed.includes(food) && b.cachedFood[food] > 0) {
      b.cachedFood[food]--;
      g.emit({ t: "food", food, from: A.slot(p, src.ref.habitat, src.ref.index), to: A.foodBank });
      g.logLine(`${pl.name} spent 1 cached ${FOOD_LABEL[food]} from ${birdName(b.id)}.`, p);
      return true;
    }
  }
  return false;
}

/** Spend 1 cached food as "any food" (when playing a bird). */
export function spendWildFromCache(g: Engine, p: number): boolean {
  const pl = g.state.players[p];
  for (const src of cacheSources(pl, "play")) {
    if (!src.asWild) continue;
    const b = birdAt(pl, src.ref);
    const f = FoodTypes.find((x) => b.cachedFood[x] > 0);
    if (!f) continue;
    b.cachedFood[f]--;
    g.emit({ t: "food", food: f, from: A.slot(p, src.ref.habitat, src.ref.index), to: A.foodBank });
    g.logLine(`${pl.name} spent 1 cached food from ${birdName(b.id)} as any food.`, p);
    return true;
  }
  return false;
}

/** Choose a food to spend, offering cached food a power allows (spent after the supply). */
export function* chooseSpendFood(
  p: number,
  pl: Player,
  ctx: SpendContext,
  text: string,
  allowed: readonly FoodType[] = FoodTypes,
  optional = false,
): Flow<FoodType | null> {
  const pool = spendablePool(pl, ctx);
  const options = allowed.filter((f) => pool[f] > 0);
  return yield* ask<FoodType | null>(p, { kind: "food", text, options, optional, skipLabel: "Skip" });
}

// ── Eggs & cards on birds ──

export function layEggOn(g: Engine, p: number, ref: BirdRef, overLimit = 0): boolean {
  const pl = g.state.players[p];
  if (eggSpace(pl, ref) + overLimit <= 0) return false;
  birdAt(pl, ref).eggsLaid++;
  g.emit({ t: "egg", from: A.eggBank, to: A.slot(p, ref.habitat, ref.index) });
  record(g, p, { t: "layEgg", birdId: birdAt(pl, ref).id });
  return true;
}

export function removeEgg(g: Engine, p: number, ref: BirdRef) {
  const b = birdAt(g.state.players[p], ref);
  if (b.eggsLaid <= 0) return;
  b.eggsLaid--;
  g.emit({ t: "egg", from: A.slot(p, ref.habitat, ref.index), to: A.eggBank });
}

export function tuckCard(g: Engine, p: number, ref: BirdRef, cardId: number, from: string[]) {
  const pl = g.state.players[p];
  const bird = birdAt(pl, ref);
  bird.tuckedCardIds.push(cardId);
  g.emit({ t: "sound", name: "set" });
  g.emit({ t: "card", kind: "bird", cardId, faceUp: false, from, to: A.slot(p, ref.habitat, ref.index) });
  record(g, p, { t: "tuck", onBirdId: bird.id });
}

export function removeFromHand(g: Engine, p: number, cardId: number) {
  const pl = g.state.players[p];
  const i = pl.birdHand.indexOf(cardId);
  if (i >= 0) pl.birdHand.splice(i, 1);
}

export function discardFromHand(g: Engine, p: number, cardId: number) {
  removeFromHand(g, p, cardId);
  discardBird(g, cardId, A.hand(p));
}

// ── Interactive building blocks ──

export function* gainFromFeeder(
  g: Engine,
  p: number,
  n: number,
  opts: {
    foods?: readonly FoodType[];
    optional?: boolean;
    text?: string;
    /** Offered alongside the first pick: pay to reroll the birdfeeder first. Returns whether it happened. */
    reset?: () => Flow<boolean>;
  } = {},
): Flow<FoodType[]> {
  const s = g.state;
  const pl = s.players[p];
  const gained: FoodType[] = [];
  let reset = opts.reset;
  while (gained.length < n) {
    if (s.feederDice.length === 0) {
      rollAllDice(g);
      g.logLine("The birdfeeder was empty, so all dice were rerolled.");
    }
    const canReroll = new Set(s.feederDice.map((d) => d.currentFace)).size === 1;
    const picks: FeederPick[] = s.feederDice.flatMap((d) =>
      DIE_FACE_FOODS[d.currentFace]
        .filter((food) => !opts.foods || opts.foods.includes(food))
        .map((food) => ({ die: d.id, food })),
    );
    if (picks.length === 0 && !canReroll) break;
    const answer = yield* ask<FeederPick | "reroll" | "reset" | null>(
      p,
      {
        kind: "feeder",
        text: opts.text ?? `Take ${n - gained.length} food from the birdfeeder`,
        options: [...picks, ...(canReroll ? (["reroll"] as const) : []), ...(reset ? (["reset"] as const) : [])],
        remaining: n - gained.length,
        canReroll,
        optional: true,
        skipLabel: "Stop",
      },
      { noAuto: true },
    );
    if (answer === null) break;
    if (answer === "reset") {
      const r = reset!;
      reset = undefined;
      if (!(yield* r())) reset = r; // backed out of paying: keep offering it
      continue;
    }
    reset = undefined;
    if (answer === "reroll") {
      rollAllDice(g);
      g.logLine(`${pl.name} rerolled the birdfeeder.`, p);
      continue;
    }
    takeDie(g, answer.die);
    gainFood(g, p, answer.food, 1, A.die(answer.die));
    g.logLine(`${pl.name} took 1 ${FOOD_LABEL[answer.food]} from the birdfeeder.`, p);
    gained.push(answer.food);
  }
  return gained;
}

export function* layEggs(
  g: Engine,
  p: number,
  n: number,
  opts: { filter?: (ref: BirdRef) => boolean; text?: string; overLimit?: number } = {},
): Flow<number> {
  const pl = g.state.players[p];
  let laid = 0;
  while (laid < n) {
    const targets = allRefs(pl).filter(
      (r) => eggSpace(pl, r) + (opts.overLimit ?? 0) > 0 && (!opts.filter || opts.filter(r)),
    );
    if (targets.length === 0) break;
    const ref = yield* ask<BirdRef | null>(p, {
      kind: "boardBird",
      purpose: "layEgg",
      text: opts.text ?? `Lay ${n - laid} egg${n - laid === 1 ? "" : "s"} — click a bird`,
      options: targets,
      optional: targets.length > 1,
      skipLabel: "Stop",
    });
    if (ref === null) break;
    layEggOn(g, p, ref, opts.overLimit ?? 0);
    laid++;
  }
  if (laid > 0) g.logLine(`${pl.name} laid ${laid} egg${laid === 1 ? "" : "s"}.`, p);
  return laid;
}

export function* drawCards(
  g: Engine,
  p: number,
  n: number,
  opts: { trayOnly?: boolean; /** Offered alongside the first draw: pay to replace the tray first. */ reset?: () => Flow<boolean> } = {},
): Flow<number> {
  const s = g.state;
  const pl = s.players[p];
  let drawn = 0;
  let reset = opts.reset;
  const fromTray: string[] = [];
  let fromDeck = 0;
  while (drawn < n) {
    const trayIdx = s.birdTray.map((id, i) => (id != null ? i : -1)).filter((i) => i >= 0);
    const deckAvailable = !opts.trayOnly && s.birdDeck.length + s.birdDiscard.length > 0;
    const options: (number | "deck" | "reset")[] = [...trayIdx, ...(deckAvailable ? (["deck"] as const) : [])];
    if (options.length === 0) break;
    if (reset) options.push("reset");
    const choice = yield* ask<number | "deck" | "reset">(p, {
      kind: "draw",
      text: `Draw ${n - drawn} card${n - drawn === 1 ? "" : "s"}${opts.trayOnly ? " from the tray" : " — from the tray or the deck"}`,
      options,
      remaining: n - drawn,
    });
    if (choice === "reset") {
      const r = reset!;
      reset = undefined;
      if (!(yield* r())) reset = r; // backed out of paying: keep offering it
      continue;
    }
    reset = undefined;
    if (choice === "deck") {
      if (!deckToHand(g, p)) break;
      fromDeck++;
    } else {
      const id = s.birdTray[choice]!;
      s.birdTray[choice] = null;
      pl.birdHand.push(id);
      fromTray.push(birdName(id));
      g.emit({ t: "card", kind: "bird", cardId: id, faceUp: true, from: A.tray(choice), to: A.hand(p) });
    }
    drawn++;
  }
  const parts = [...fromTray, ...(fromDeck ? [`${fromDeck} from the deck`] : [])];
  if (parts.length) g.logLine(`${pl.name} drew ${parts.join(", ")}.`, p);
  return drawn;
}

/** Choose cards from a set (min..max). */
export function* chooseCards(
  p: number,
  text: string,
  cardKind: "bird" | "bonus" | "hummingbird",
  cards: number[],
  min: number,
  max: number,
): Flow<number[]> {
  const lo = Math.min(min, cards.length);
  const hi = Math.min(max, cards.length);
  if (hi === 0) return [];
  if (lo === cards.length) return [...cards];
  const answer = yield* ask<number[]>(
    p,
    { kind: "cards", text, options: [], cardKind, cards, min: lo, max: hi },
    {
      validate: (a) =>
        Array.isArray(a) &&
        a.length >= lo &&
        a.length <= hi &&
        new Set(a).size === a.length &&
        a.every((x) => typeof x === "number" && cards.includes(x)),
    },
  );
  return answer;
}

/** Draw n bonus cards and keep k (the rest are discarded). */
export function* drawBonusKeep(g: Engine, p: number, n: number, keep: number, opts: { canDiscardOld?: boolean } = {}): Flow<number[]> {
  const pl = g.state.players[p];
  const drawn = drawBonusCards(g, n);
  record(g, p, { t: "bonusDraw" });
  for (const _ of drawn) g.emit({ t: "card", kind: "bonus", faceUp: false, from: A.bonusDeck, to: A.hand(p) });
  const pool = opts.canDiscardOld ? [...pl.bonusHand, ...drawn] : drawn;
  const keepCount = opts.canDiscardOld ? pl.bonusHand.length + keep : keep;
  const kept = yield* chooseCards(p, `Keep ${keep} bonus card${keep === 1 ? "" : "s"}`, "bonus", pool, keepCount, keepCount);
  if (opts.canDiscardOld) pl.bonusHand = [];
  for (const id of pool) {
    if (kept.includes(id)) {
      if (!pl.bonusHand.includes(id)) pl.bonusHand.push(id);
    } else {
      g.state.bonusDiscard.push(id);
      pl.bonusHand = pl.bonusHand.filter((x) => x !== id);
    }
  }
  if (kept.length) g.logLine(`${pl.name} drew bonus cards and kept ${kept.map((id) => getBonus(id)["Bonus card"]).join(", ")}.`, p);
  return kept;
}

/** Ask the player to pick a bird on their board (optionally from a filtered set). */
export function* chooseBird(
  g: Engine,
  p: number,
  text: string,
  filter: (ref: BirdRef) => boolean = () => true,
  optional = false,
  owner = p,
): Flow<BirdRef | null> {
  const pl = g.state.players[owner];
  const options = allRefs(pl).filter(filter);
  if (options.length === 0) return null;
  return yield* ask<BirdRef | null>(p, { kind: "boardBird", purpose: "target", text, options, optional, skipLabel: "Skip", owner });
}

export function* choosePlayer(_g: Engine, p: number, text: string, options: number[]): Flow<number> {
  return (yield* ask<number>(p, { kind: "player", text, options }))!;
}

export function* yesNo(p: number, text: string, yes = "Yes", no = "No"): Flow<boolean> {
  const a = yield* ask<string>(
    p,
    {
      kind: "choice",
      text,
      options: [
        { value: "yes", label: yes },
        { value: "no", label: no },
      ],
    },
    { noAuto: true },
  );
  return a === "yes";
}

export function* chooseOption(p: number, text: string, options: { value: string; label: string }[]): Flow<string> {
  return (yield* ask<string>(p, { kind: "choice", text, options }))!;
}

// ── Playing birds ──

export interface PlayOptions {
  habitats?: HabitatType[];
  eggDiscount?: number;
  ignoreEggCost?: boolean;
  free?: boolean;
  /** Ignore one of these food tokens in the cost (or 1 egg if the bird has none of them). */
  ignoreOneOf?: FoodType[];
  /** Play from these cards instead of the hand (e.g. the tray or freshly drawn cards). */
  source?: { cards: number[]; from: "hand" | "tray" | "drawn" };
  /** Place on the play-a-bird row (true for the normal action). */
  isAction?: boolean;
  /** The bird was already picked (clicked in the hand while choosing an action). */
  preselect?: number;
  /** Restrict to a column (play in this column). */
  column?: number;
  text?: string;
}

const ON_TOP =
  "Instead of paying any costs, you may play this bird on top of another bird on your player mat. Discard any eggs and food from that bird. It becomes a tucked card.";
const CARD_FOR_RODENT = "For each [rodent] in this bird's cost, you may pay 1 [card] from your hand instead. If you do, tuck the paid [card] behind this card.";
const CASSOWARY =
  "Discard a bird from your [forest] and put this bird in its place (do not pay an egg cost). If you do, lay 4 [egg] on this bird and gain 2 [fruit] from the supply.";

function adjustedBird(bird: BirdCard, opts: PlayOptions): { bird: BirdCard; eggDiscount: number } {
  let eggDiscount = opts.eggDiscount ?? 0;
  if (opts.free) return { bird: { ...bird, Food: [] }, eggDiscount };
  if (opts.ignoreOneOf) {
    const food = (bird.Food ?? []) as string[];
    const idx = food.findIndex((f) => (opts.ignoreOneOf as string[]).includes(f));
    if (idx >= 0) return { bird: { ...bird, Food: food.filter((_, i) => i !== idx) as BirdCard["Food"] }, eggDiscount };
    eggDiscount += 1;
  }
  return { bird, eggDiscount };
}

/** Remove up to k rodents from a cost (for the "pay a card instead of each rodent" birds). */
function withoutRodents(bird: BirdCard, k: number): BirdCard {
  const food = [...((bird.Food ?? []) as string[])];
  for (let i = 0; i < k; i++) {
    const idx = food.indexOf("rodent");
    if (idx >= 0) food.splice(idx, 1);
  }
  return { ...bird, Food: food as BirdCard["Food"] };
}

function eggCostFor(pl: Player, h: HabitatType, col: number, opts: PlayOptions, discount: number): number {
  if (opts.ignoreEggCost) return 0;
  const slotEgg = pl.habitats[h].slotEgg === col ? 1 : 0;
  return Math.max(0, MAT.eggCost[col] - discount - slotEgg);
}

export interface PlayChoice {
  birdId: number;
  /** Habitats where it can be played normally. */
  habitats: HabitatType[];
  /** Birds it can be played on top of (Common Buzzard and co.). */
  onTop: BirdRef[];
  /** Forest birds it can replace (Southern Cassowary). */
  replace: BirdRef[];
}

export function playOptionsFor(pl: Player, opts: PlayOptions): PlayChoice[] {
  const eggs = totalEggs(pl);
  const cards = opts.source?.cards ?? pl.birdHand;
  const out: PlayChoice[] = [];
  for (const birdId of cards) {
    const card = getBird(birdId);
    const text = card["Power text"] ?? "";
    const adjusted = adjustedBird(card, opts);
    let bird = adjusted.bird;
    const eggDiscount = adjusted.eggDiscount;
    if (text === CARD_FOR_RODENT) bird = withoutRodents(bird, Math.max(0, pl.birdHand.length - 1));
    const canPay = paymentOptions(bird, spendablePool(pl, "play"), wildCachePool(pl, "play")).length > 0;
    const span = isSideways(card) ? 2 : 1;
    const habitats = canPay
      ? HabitatTypes.filter((h) => {
          if (opts.habitats && !opts.habitats.includes(h)) return false;
          const col = slotsUsed(pl, h);
          if (opts.column != null && col !== opts.column) return false;
          return canLive(card, h) && hasRoom(pl, h, span) && eggs >= eggCostFor(pl, h, col, opts, eggDiscount);
        })
      : [];
    const allowedHabitat = (h: HabitatType) => canLive(card, h) && (!opts.habitats || opts.habitats.includes(h));
    const onTop = text === ON_TOP ? allRefs(pl).filter((r) => allowedHabitat(r.habitat)) : [];
    const replace = text === CASSOWARY && canPay && allowedHabitat("forest") ? allRefs(pl).filter((r) => r.habitat === "forest") : [];
    if (habitats.length || onTop.length || replace.length) out.push({ birdId, habitats, onTop, replace });
  }
  return out;
}

function takeFromSource(g: Engine, p: number, birdId: number, opts: PlayOptions): string[] {
  const s = g.state;
  const from = opts.source?.from ?? "hand";
  let anchor = A.hand(p);
  if (from === "hand") removeFromHand(g, p, birdId);
  else if (from === "tray") {
    const i = s.birdTray.indexOf(birdId);
    if (i >= 0) {
      s.birdTray[i] = null;
      anchor = A.tray(i);
    }
  } else anchor = A.deck;
  if (opts.source) {
    const i = opts.source.cards.indexOf(birdId);
    if (i >= 0) opts.source.cards.splice(i, 1);
  }
  return anchor;
}

function* payEggs(g: Engine, p: number, n: number): Flow {
  const pl = g.state.players[p];
  for (let k = 0; k < n; k++) {
    const ref = yield* ask<BirdRef>(p, {
      kind: "boardBird",
      purpose: "removeEgg",
      text: `Remove ${n - k} egg${n - k === 1 ? "" : "s"} to pay the egg cost`,
      options: birdsWithEggs(pl),
    });
    removeEgg(g, p, ref);
  }
}

function* payFood(g: Engine, p: number, bird: BirdCard, name: string, habitat: HabitatType): Flow<string[]> {
  const pl = g.state.players[p];
  const pool = spendablePool(pl, "play");
  const wildPool = wildCachePool(pl, "play");
  // Always ask (even for free birds or a single way to pay) so the player confirms what they spend.
  const payment = yield* ask<Payment>(
    p,
    {
      kind: "payment",
      text: (bird.Food ?? []).length ? `Pay for your ${name} — pick food one at a time` : `Play your ${name} (no food cost)`,
      options: paymentOptions(bird, pool, wildPool),
      birdId: bird.id,
      cost: [...((bird.Food ?? []) as string[])],
      orCost: !!bird.OrFoodCost,
      pool,
      wildPool,
    },
    {
      noAuto: true,
      validate: (a) =>
        !!a && typeof a === "object" && !Array.isArray(a) && isValidPayment(bird, pool, wildPool, a as Payment),
    },
  );
  // Supply first; cached food only for what the supply can't cover.
  for (const f of FoodTypes) for (let i = 0; i < (payment[f] ?? 0); i++) spendFoodLast(g, p, f, "play", habitat);
  for (let i = 0; i < (payment.wild ?? 0); i++) spendWildFromCache(g, p);
  return [
    ...FoodTypes.filter((f) => payment[f]).map((f) => `${payment[f]} ${FOOD_LABEL[f]}`),
    ...(payment.wild ? [`${payment.wild} cached food`] : []),
  ];
}

/** Play a bird (the action, or an extra play from a power). Returns the played bird id, or null. */
export function* playBird(g: Engine, p: number, opts: PlayOptions = {}): Flow<number | null> {
  const pl = g.state.players[p];
  const playable = playOptionsFor(pl, opts);
  if (playable.length === 0) {
    if (!opts.isAction) g.logLine(`${pl.name} has no bird that can be played.`, p);
    return null;
  }
  let chosenId: number | null;
  if (opts.preselect != null && playable.some((o) => o.birdId === opts.preselect)) {
    chosenId = opts.preselect;
  } else if (opts.source && opts.source.from !== "hand") {
    const picked = yield* chooseCards(p, opts.text ?? "Choose a bird to play (or none)", "bird", playable.map((o) => o.birdId), 0, 1);
    chosenId = picked[0] ?? null;
  } else {
    chosenId = yield* ask<number | null>(
      p,
      {
        kind: "handBird",
        text: opts.text ?? "Choose a bird from your hand to play",
        options: playable.map((o) => o.birdId),
        optional: !opts.isAction,
        skipLabel: "Don't play",
      },
      { noAuto: true },
    );
  }
  if (chosenId == null) return null;
  const choice = playable.find((o) => o.birdId === chosenId)!;
  const original = getBird(chosenId);
  const name = original["Common name"];

  // Alternative ways to play: on top of another bird, or replacing a forest bird.
  const modes: { value: string; label: string }[] = [];
  if (choice.habitats.length) modes.push({ value: "normal", label: "Play it normally" });
  if (choice.onTop.length) modes.push({ value: "onTop", label: "Play it on top of another bird (free)" });
  if (choice.replace.length) modes.push({ value: "replace", label: "Replace a forest bird (no egg cost)" });
  const mode = yield* ask<string>(p, { kind: "choice", text: `How do you want to play your ${name}?`, options: modes });

  if (mode === "onTop" || mode === "replace") {
    const target = (yield* ask<BirdRef>(p, {
      kind: "boardBird",
      purpose: "target",
      text: mode === "onTop" ? `Choose a bird to cover with your ${name}` : `Choose a forest bird to replace with your ${name}`,
      options: mode === "onTop" ? choice.onTop : choice.replace,
    }, { noAuto: true }))!;
    let paid: string[] = [];
    if (mode === "replace") paid = yield* payFood(g, p, adjustedBird(original, opts).bird, name, "forest");
    const fromAnchor = takeFromSource(g, p, chosenId, opts);
    const old = birdAt(pl, target);
    const fresh = toPlayedBirdState(chosenId);
    if (old.span) fresh.span = old.span;
    if (mode === "onTop") {
      fresh.tuckedCardIds = [old.id, ...old.tuckedCardIds];
      g.logLine(`${pl.name} played ${name} on top of ${birdName(old.id)}, which becomes a tucked card.`, p);
    } else {
      g.state.birdDiscard.push(old.id, ...old.tuckedCardIds);
      g.logLine(`${pl.name} replaced ${birdName(old.id)} with ${name}${paid.length ? ` (paid ${paid.join(", ")})` : ""}.`, p);
    }
    pl.habitats[target.habitat].birds[target.index] = fresh;
    g.emit({ t: "sound", name: "specialsummon" });
    g.emit({ t: "card", kind: "bird", cardId: chosenId, faceUp: true, from: fromAnchor, to: A.slot(p, target.habitat, target.index) });
    if (mode === "replace") {
      for (let i = 0; i < 4; i++) layEggOn(g, p, target);
      gainFood(g, p, "fruit", 2);
    }
    record(g, p, { t: "play", birdId: chosenId, habitat: target.habitat });
    return chosenId;
  }

  // Always let the player place it, even when only one spot is legal.
  const habitat = yield* ask<HabitatType>(
    p,
    { kind: "habitat", text: `Choose a habitat for your ${name}`, options: choice.habitats, birdId: chosenId },
    { noAuto: true },
  );
  const col = slotsUsed(pl, habitat);
  const adjusted = adjustedBird(original, opts);
  let bird = adjusted.bird;

  // Pay cards from hand instead of rodents (Bonelli's Eagle and co.).
  let cardPayment: number[] = [];
  if ((original["Power text"] ?? "") === CARD_FOR_RODENT) {
    const rodents = (bird.Food ?? []).filter((f) => f === "rodent").length;
    const hand = pl.birdHand.filter((id) => id !== chosenId);
    const maxCards = Math.min(rodents, hand.length);
    let minCards = 0;
    while (minCards < maxCards && paymentOptions(withoutRodents(bird, minCards), spendablePool(pl, "play"), wildCachePool(pl, "play")).length === 0)
      minCards++;
    if (maxCards > 0) {
      cardPayment = yield* chooseCards(p, `Pay cards instead of rodents (up to ${maxCards})`, "bird", hand, minCards, maxCards);
      bird = withoutRodents(bird, cardPayment.length);
      for (const id of cardPayment) removeFromHand(g, p, id);
    }
  }

  const paid = yield* payFood(g, p, bird, name, habitat);
  const eggCost = eggCostFor(pl, habitat, col, opts, adjusted.eggDiscount);
  yield* payEggs(g, p, eggCost);
  if (pl.habitats[habitat].slotEgg === col) pl.habitats[habitat].slotEgg = null;

  const fromAnchor = takeFromSource(g, p, chosenId, opts);
  const index = pl.habitats[habitat].birds.length;
  const fresh = toPlayedBirdState(chosenId);
  if (isSideways(original)) fresh.span = 2;
  pl.habitats[habitat].birds.push(fresh);
  // A normal turn's play from the hand "summons"; plays granted by powers are special summons.
  const special = !opts.isAction || (!!opts.source && opts.source.from !== "hand");
  g.emit({ t: "sound", name: special ? "specialsummon" : "summon" });
  g.emit({ t: "card", kind: "bird", cardId: chosenId, faceUp: true, from: fromAnchor, to: A.slot(p, habitat, index) });
  for (const id of cardPayment) tuckCard(g, p, { habitat, index }, id, A.hand(p));
  const costs = [
    ...paid,
    ...(cardPayment.length ? [`${cardPayment.length} card${cardPayment.length > 1 ? "s" : ""}`] : []),
    ...(eggCost ? [`${eggCost} egg${eggCost > 1 ? "s" : ""}`] : []),
  ];
  g.logLine(`${pl.name} played ${name} in the ${habitat}${fresh.span ? " (sideways)" : ""}${costs.length ? ` (paid ${costs.join(", ")})` : ""}.`, p);
  record(g, p, { t: "play", birdId: chosenId, habitat });
  if (hooks.whenPlayed) yield* hooks.whenPlayed(g, p, chosenId);
  return chosenId;
}

/** Move a bird to the end of another habitat row (used by "move it to another habitat"). */
export function moveBird(g: Engine, p: number, ref: BirdRef, to: HabitatType) {
  const pl = g.state.players[p];
  const [bird] = pl.habitats[ref.habitat].birds.splice(ref.index, 1);
  const col = pl.habitats[to].birds.length;
  pl.habitats[to].birds.push(bird);
  g.emit({ t: "card", kind: "bird", cardId: bird.id, faceUp: true, from: A.slot(p, ref.habitat, ref.index), to: A.slot(p, to, col) });
  g.logLine(`${pl.name} moved ${birdName(bird.id)} to the ${to}.`, p);
}

// ── Hummingbirds ──

export function canAttract(s: GameState): boolean {
  return s.hummingbirdTray.some((st) => st.length > 0) || s.hummingbirdDeck.length + s.hummingbirdDiscard.length > 0;
}

export function* hummingbirdAction(
  g: Engine,
  p: number,
  h: HabitatType,
  opts: { groups?: HummingbirdGroup[]; mode?: "attract" | "return" } = {},
): Flow<boolean> {
  const s = g.state;
  const pl = s.players[p];
  const hab = pl.habitats[h];
  g.emit({ t: "pulse", at: A.hb(p, h) });
  const groupOk = (id: number) => !opts.groups || opts.groups.includes(getHummingbird(id).Group);

  if (hab.hummingbird == null) {
    if (opts.mode === "return") return false;
    const options: (number | "deck")[] = s.hummingbirdTray
      .map((st, i) => (st.length > 0 && groupOk(st[st.length - 1]) ? i : -1))
      .filter((i) => i >= 0);
    if (!opts.groups && s.hummingbirdDeck.length + s.hummingbirdDiscard.length > 0) options.push("deck");
    if (options.length === 0) return false;
    const source = yield* ask<number | "deck">(
      p,
      { kind: "garden", mode: "attract", text: `Attract a hummingbird to your ${h}`, options },
      { noAuto: true },
    );
    let id: number | null;
    if (source === "deck") {
      id = drawFromHummingbirdDeck(g);
      if (id == null) return false;
      g.emit({ t: "card", kind: "hummingbird", cardId: id, faceUp: true, from: A.hbDeck, to: A.hb(p, h) });
    } else {
      id = s.hummingbirdTray[source].pop()!;
      g.emit({ t: "card", kind: "hummingbird", cardId: id, faceUp: true, from: A.garden(source), to: A.hb(p, h) });
    }
    hab.hummingbird = id;
    const hb = getHummingbird(id);
    g.logLine(`${pl.name} attracted a ${hb["Common name"]} to the ${h}.`, p);
    yield* hummingbirdBenefit(g, p, h, hb.Benefit);
    return true;
  }
  if (opts.mode === "attract" || !groupOk(hab.hummingbird)) return false;
  const id = hab.hummingbird;
  const hb = getHummingbird(id);
  const slot = yield* ask<number>(
    p,
    {
      kind: "garden",
      mode: "return",
      text: `Return your ${hb["Common name"]} to the garden — choose a space`,
      options: s.hummingbirdTray.map((_, i) => i),
    },
    { noAuto: true },
  );
  const stack = s.hummingbirdTray[slot];
  const covered = stack.length > 0 ? stack[stack.length - 1] : null;
  stack.push(id);
  hab.hummingbird = null;
  g.emit({ t: "card", kind: "hummingbird", cardId: id, faceUp: true, from: A.hb(p, h), to: A.garden(slot) });
  g.logLine(`${pl.name} returned a ${hb["Common name"]} to the garden.`, p);
  // Advance the token of the returned hummingbird's group or of the one it now covers — picked on the track.
  let group: HummingbirdGroup = hb.Group;
  if (covered != null) {
    const cov = getHummingbird(covered);
    const options = [...new Set([hb.Group, cov.Group])];
    group = (yield* ask<HummingbirdGroup>(p, {
      kind: "group",
      text:
        options.length > 1
          ? `Advance the ${hb.Group} token (returned) or the ${cov.Group} token (covered)`
          : `Advance the ${hb.Group} token`,
      options,
    }))!;
  }
  yield* advanceTrack(g, p, group);
  return true;
}

/** A hummingbird action where the player chooses the habitat. */
export function* hummingbirdActionAnywhere(
  g: Engine,
  p: number,
  opts: { groups?: HummingbirdGroup[]; mode?: "attract" | "return"; exclude?: HabitatType } = {},
): Flow<boolean> {
  const pl = g.state.players[p];
  const okGroup = (id: number | null) => id != null && (!opts.groups || opts.groups.includes(getHummingbird(id).Group));
  const options = HabitatTypes.filter((h) => {
    if (h === opts.exclude) return false;
    const occupied = pl.habitats[h].hummingbird != null;
    if (occupied) return opts.mode !== "attract" && okGroup(pl.habitats[h].hummingbird);
    return opts.mode !== "return" && canAttract(g.state);
  });
  if (options.length === 0) return false;
  const habitat = yield* ask<HabitatType>(p, {
    kind: "hbHabitat",
    text: "Choose a habitat for the hummingbird action",
    options,
  });
  return yield* hummingbirdAction(g, p, habitat, opts);
}

export function* hummingbirdBenefit(g: Engine, p: number, h: HabitatType, benefit: string): Flow {
  const pl = g.state.players[p];
  switch (benefit) {
    case "nectar":
      gainFood(g, p, "nectar");
      g.logLine(`${pl.name} gained 1 nectar.`, p);
      break;
    case "egg":
      yield* layEggs(g, p, 1);
      break;
    case "card":
      yield* drawCards(g, p, 1);
      break;
    case "advance": {
      const group = yield* ask<HummingbirdGroup>(p, { kind: "group", text: "Advance any hummingbird token", options: [...HummingbirdGroups] });
      yield* advanceTrack(g, p, group);
      break;
    }
    case "row":
      if (h === "forest") yield* gainFromFeeder(g, p, 1);
      else if (h === "grassland") yield* layEggs(g, p, 1);
      else yield* drawCards(g, p, 1);
      break;
  }
}

export function* advanceTrack(g: Engine, p: number, group: HummingbirdGroup, delta = 1): Flow {
  const pl = g.state.players[p];
  let chosen = group;
  if (delta < 0) {
    if (pl.hummingbirdTrack[chosen] <= 0) return;
    const from = pl.hummingbirdTrack[chosen];
    pl.hummingbirdTrack[chosen] = from - 1;
    g.emit({ t: "token", group: chosen, from: A.track(p, chosen, from), to: A.track(p, chosen, from - 1) });
    return;
  }
  if (pl.hummingbirdTrack[chosen] >= TRACK_TOP) {
    const others = HummingbirdGroups.filter((x) => pl.hummingbirdTrack[x] < TRACK_TOP);
    if (others.length === 0) return;
    chosen = (yield* ask<HummingbirdGroup>(p, {
      kind: "group",
      text: `Your ${group} token is at the top — advance another token`,
      options: others,
    }))!;
  }
  const from = pl.hummingbirdTrack[chosen];
  pl.hummingbirdTrack[chosen] = from + 1;
  g.emit({ t: "token", group: chosen, from: A.track(p, chosen, from), to: A.track(p, chosen, from + 1) });
  g.logLine(`${pl.name} advanced the ${chosen} token.`, p);
  const col = HummingbirdGroups.indexOf(chosen);
  if (hasSilhouette(pl.hummingbirdTrackPattern[col], from + 1)) {
    g.logLine(`${pl.name} reached a hummingbird space and gets a bonus hummingbird action!`, p);
    yield* hummingbirdActionAnywhere(g, p);
  }
}

export { totalFood, FoodTypes };
