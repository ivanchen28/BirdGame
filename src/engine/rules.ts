import { getBird } from "../cardLookup";
import type { BirdCard, DieFace, FoodSupply, FoodType, HabitatType, Player } from "../types";
import { FoodTypes, HabitatTypes } from "../types";
import type { BirdRef } from "./types";

// ── Player mat (Oceania mat, as drawn in GameBoard) ──

export const MAT = {
  /** Base amount gained for the column the cube lands in (index 5 = row end). */
  baseAmount: [1, 2, 2, 2, 3, 4],
  /** Columns with an optional "discard X → +1" trade, and how many times it may be used. */
  tradeTimes: (habitat: HabitatType, column: number): number => {
    if (![0, 2, 3, 4].includes(column)) return 0;
    return habitat === "grassland" && column === 3 ? 2 : 1;
  },
  /** Forest/wetland columns where you may discard 1 food to reset the feeder/tray. */
  hasReset: (habitat: HabitatType, column: number): boolean =>
    (habitat === "forest" || habitat === "wetland") && (column === 1 || column === 3),
  /** Egg cost to play a bird into column 0..4. */
  eggCost: [0, 1, 1, 2, 2],
  cubesPerRound: [8, 7, 6, 5],
};

export const HABITAT_KEY: Record<HabitatType, "Forest" | "Grassland" | "Wetland"> = {
  forest: "Forest",
  grassland: "Grassland",
  wetland: "Wetland",
};

export const HABITAT_LABEL: Record<HabitatType, string> = {
  forest: "forest",
  grassland: "grassland",
  wetland: "wetland",
};

export const ACTION_LABEL: Record<HabitatType, string> = {
  forest: "Gain food",
  grassland: "Lay eggs",
  wetland: "Draw cards",
};

export const FOOD_LABEL: Record<FoodType, string> = {
  invertebrate: "invertebrate",
  seed: "seed",
  fish: "fish",
  fruit: "fruit",
  rodent: "rodent",
  nectar: "nectar",
};

export function emptyFood(): FoodSupply {
  return { invertebrate: 0, seed: 0, fish: 0, fruit: 0, rodent: 0, nectar: 0 };
}

export function totalFood(f: Partial<FoodSupply>): number {
  return FoodTypes.reduce((s, t) => s + (f[t] ?? 0), 0);
}

export const DIE_FACE_FOODS: Record<DieFace, FoodType[]> = {
  invertebrate: ["invertebrate"],
  seed: ["seed"],
  fish: ["fish"],
  rodent: ["rodent"],
  fruit: ["fruit"],
  invertebrateSeed: ["invertebrate", "seed"],
  seedNectar: ["seed", "nectar"],
  fruitNectar: ["fruit", "nectar"],
};

// ── Board helpers ──

export function canLive(bird: BirdCard, habitat: HabitatType): boolean {
  return !!bird[HABITAT_KEY[habitat]];
}

export function allBirdRefs(p: Player): BirdRef[] {
  const refs: BirdRef[] = [];
  for (const habitat of HabitatTypes) {
    p.habitats[habitat].birds.forEach((_, index) => refs.push({ habitat, index }));
  }
  return refs;
}

export function totalEggs(p: Player): number {
  return allBirdRefs(p).reduce((s, r) => s + p.habitats[r.habitat].birds[r.index].eggsLaid, 0);
}

export function eggSpace(p: Player, r: BirdRef): number {
  const b = p.habitats[r.habitat].birds[r.index];
  return getBird(b.id)["Egg limit"] - b.eggsLaid;
}

export function birdsWithEggSpace(p: Player): BirdRef[] {
  return allBirdRefs(p).filter((r) => eggSpace(p, r) > 0);
}

export function birdsWithEggs(p: Player): BirdRef[] {
  return allBirdRefs(p).filter((r) => p.habitats[r.habitat].birds[r.index].eggsLaid > 0);
}

export function birdName(id: number): string {
  return getBird(id)["Common name"];
}

// ── Food cost payment ──

type Req = FoodType | "wild";

/** A way to pay a food cost. `wild` = cached food spent as "any food" (from a bird power). */
export type Payment = Partial<FoodSupply> & { wild?: number };

type Spent = FoodSupply & { wild: number };

function key(f: Partial<Spent>): string {
  return [...FoodTypes.map((t) => f[t] ?? 0), f.wild ?? 0].join(",");
}

function total(f: Partial<Spent>): number {
  return totalFood(f) + (f.wild ?? 0);
}

function compact(f: Spent): Payment {
  const out: Payment = {};
  for (const t of FoodTypes) if (f[t] > 0) out[t] = f[t];
  if (f.wild > 0) out.wild = f.wild;
  return out;
}

/**
 * Every distinct way to pay a bird's food cost from a supply:
 * exact food, nectar as wild, any 2 food for 1 (the [wild][wild] → [wild] rule),
 * or (with `wildPool`) cached food that a power lets you spend as any non-nectar food.
 * Dominated payments (spending a superset of another payment) are removed.
 */
/** The parts of a bird card that matter for paying its food cost. */
export type FoodCost = { Food: BirdCard["Food"] | string[] | null; OrFoodCost: boolean };

export function paymentOptions(bird: FoodCost, supply: FoodSupply, wildPool = 0): Payment[] {
  const tokens = (bird.Food ?? []) as Req[];
  if (tokens.length === 0) return [{}];
  const all = [...allPayments(bird, supply, wildPool, 400).values()];
  const dominated = (a: Spent, b: Spent) =>
    // a is dominated by b if b spends <= a in every type and strictly less overall
    FoodTypes.every((t) => b[t] <= a[t]) && b.wild <= a.wild && total(b) < total(a);
  const kept = all.filter((a) => !all.some((b) => b !== a && dominated(a, b)));
  // Prefer: fewest food, then no cached food, then no nectar.
  kept.sort((a, b) => total(a) - total(b) || a.wild - b.wild || a.nectar - b.nectar || key(a).localeCompare(key(b)));
  return kept.slice(0, 24).map(compact);
}

/** Is this exact set of food a legal way to pay the cost from this supply? */
export function isValidPayment(bird: FoodCost, supply: FoodSupply, wildPool: number, payment: Payment): boolean {
  const tokens = (bird.Food ?? []) as Req[];
  if (tokens.length === 0) return total(payment) === 0;
  for (const f of FoodTypes) if ((payment[f] ?? 0) > supply[f]) return false;
  if ((payment.wild ?? 0) > wildPool) return false;
  return allPayments(bird, supply, wildPool, 20000).has(key(payment));
}

function allPayments(bird: FoodCost, supply: FoodSupply, wildPool: number, limit: number): Map<string, Spent> {
  const tokens = (bird.Food ?? []) as Req[];
  const requirementSets: Req[][] = bird.OrFoodCost ? [...new Set(tokens)].map((t) => [t]) : [tokens];

  const results = new Map<string, Spent>();
  const pairs: [FoodType, FoodType][] = [];
  for (let i = 0; i < FoodTypes.length; i++)
    for (let j = i; j < FoodTypes.length; j++) pairs.push([FoodTypes[i], FoodTypes[j]]);

  const walk = (reqs: Req[], idx: number, remaining: FoodSupply, wildLeft: number, spent: Spent) => {
    if (results.size > limit) return;
    if (idx === reqs.length) {
      results.set(key(spent), { ...spent });
      return;
    }
    const r = reqs[idx];
    const tryPay = (foods: FoodType[]) => {
      const rem = { ...remaining };
      const sp = { ...spent };
      for (const f of foods) {
        if (rem[f] <= 0) return;
        rem[f]--;
        sp[f]++;
      }
      walk(reqs, idx + 1, rem, wildLeft, sp);
    };
    if (r === "wild") {
      for (const f of FoodTypes) tryPay([f]);
    } else {
      tryPay([r]);
      if (r !== "nectar") tryPay(["nectar"]);
    }
    if (wildLeft > 0 && r !== "nectar") walk(reqs, idx + 1, remaining, wildLeft - 1, { ...spent, wild: spent.wild + 1 });
    for (const [a, b] of pairs) tryPay([a, b]);
  };

  for (const reqs of requirementSets) walk(reqs, 0, { ...supply }, wildPool, { ...emptyFood(), wild: 0 });
  return results;
}

// ── Columns (a sideways bird covers 2 columns) ──

export const SIDEWAYS_PREFIX = "Place this bird sideways";

export function spanOf(b: { span?: number }): number {
  return b.span ?? 1;
}

/** Number of columns used in a habitat row. */
export function slotsUsed(p: Player, h: HabitatType): number {
  return p.habitats[h].birds.reduce((t, b) => t + spanOf(b), 0);
}

/** First column a bird occupies. */
export function columnOf(p: Player, ref: BirdRef): number {
  return p.habitats[ref.habitat].birds.slice(0, ref.index).reduce((t, b) => t + spanOf(b), 0);
}

/** All columns a bird occupies. */
export function columnsOf(p: Player, ref: BirdRef): number[] {
  const start = columnOf(p, ref);
  return Array.from({ length: spanOf(p.habitats[ref.habitat].birds[ref.index]) }, (_, i) => start + i);
}

/** Index of the bird covering a column, or -1 if the column is empty. */
export function birdIndexAtColumn(p: Player, h: HabitatType, col: number): number {
  let c = 0;
  const birds = p.habitats[h].birds;
  for (let i = 0; i < birds.length; i++) {
    const span = spanOf(birds[i]);
    if (col >= c && col < c + span) return i;
    c += span;
  }
  return -1;
}

/** Does a habitat row have room for a bird of this span? */
export function hasRoom(p: Player, h: HabitatType, span = 1): boolean {
  return slotsUsed(p, h) + span <= 5;
}

export function isSideways(bird: BirdCard): boolean {
  return (bird["Power text"] ?? "").startsWith(SIDEWAYS_PREFIX);
}

// ── Hummingbird track ──

export const TRACK_POINTS = [-3, 0, 1, 2, 3, 4, 6, 8, 10];
export const TRACK_TOP = 8;

export function hasSilhouette(pattern: number, row: number): boolean {
  return row === pattern || row === pattern + 4;
}
