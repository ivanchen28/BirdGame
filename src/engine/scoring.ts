import { getBird, getBonus, getGoal, getHummingbird } from "../cardLookup";
import type { BirdCard, HabitatType, HummingbirdGroup, PlayedBirdState, Player } from "../types";
import { FoodTypes, HabitatTypes, HummingbirdGroups } from "../types";
import { birdIndexAtColumn, hasSilhouette, slotsUsed, totalFood, TRACK_POINTS } from "./rules";

function birdsInColumn(p: Player, col: number) {
  return HabitatTypes.map((h) => p.habitats[h].birds[birdIndexAtColumn(p, h, col)]).filter(Boolean);
}
import type { FinalScore, GameState, GoalResult } from "./types";

// ── Board views ──

interface BoardBird {
  card: BirdCard;
  state: PlayedBirdState;
  habitat: HabitatType;
  column: number;
}

export function boardBirds(p: Player): BoardBird[] {
  const out: BoardBird[] = [];
  for (const habitat of HabitatTypes) {
    p.habitats[habitat].birds.forEach((state, column) => out.push({ card: getBird(state.id), state, habitat, column }));
  }
  return out;
}

function hummingbirdsIn(p: Player, habitat?: HabitatType): number {
  return HabitatTypes.filter((h) => (!habitat || h === habitat) && p.habitats[h].hummingbird != null).length;
}

function nestIs(card: BirdCard, nest: string): boolean {
  return card["Nest type"] === nest || card["Nest type"] === "star";
}

function powerColor(card: BirdCard): string {
  return card.Color && card["Power text"] ? card.Color : "white";
}

function countFoodIcons(p: Player, foods: string[]): number {
  return boardBirds(p).reduce((s, b) => s + (b.card.Food ?? []).filter((f) => foods.includes(f)).length, 0);
}

export function trackValue(p: Player, group: HummingbirdGroup): number {
  return TRACK_POINTS[p.hummingbirdTrack[group]];
}

function trackTotal(p: Player): number {
  return HummingbirdGroups.reduce((s, g) => s + trackValue(p, g), 0);
}

// ── Round-end goals ──

/** How many "things" a player has for a round-end goal. */
const COUNTS_DOUBLE = "This bird counts double toward the end-of-round goal, if it qualifies for the goal.";

export function goalCount(goalText: string, p: Player): number {
  const birds = boardBirds(p);
  // Birds with "counts double toward the end-of-round goal" appear twice when counting birds.
  const birdsW = birds.flatMap((b) => (b.card["Power text"] === COUNTS_DOUBLE ? [b, b] : [b]));
  const inHabitat = (h: HabitatType) => birdsW.filter((b) => b.habitat === h).length;
  const habitatMatch = goalText.match(/^\[(bird|egg)\] in \[(forest|grassland|wetland)\]$/);
  if (habitatMatch) {
    const habitat = habitatMatch[2] as HabitatType;
    if (habitatMatch[1] === "bird") return inHabitat(habitat) + hummingbirdsIn(p, habitat);
    return p.habitats[habitat].birds.reduce((s, b) => s + b.eggsLaid, 0);
  }
  const eggInNest = goalText.match(/^\[egg\] in \[(bowl|cavity|ground|platform)\]$/);
  if (eggInNest) return birdsW.filter((b) => nestIs(b.card, eggInNest[1])).reduce((s, b) => s + b.state.eggsLaid, 0);
  const nestWithEgg = goalText.match(/^\[(bowl|cavity|ground|platform)\] \[bird\] with \[egg\]$/);
  if (nestWithEgg) return birdsW.filter((b) => nestIs(b.card, nestWithEgg[1]) && b.state.eggsLaid > 0).length;
  const birdWithNest = goalText.match(/^\[bird\] with \[(bowl|cavity|ground|platform)\]$/);
  if (birdWithNest) return birdsW.filter((b) => nestIs(b.card, birdWithNest[1])).length;
  const group = goalText.match(/^\[(bee|brilliant|emerald|mango|topaz)\]$/);
  if (group) return p.hummingbirdTrack[group[1] as HummingbirdGroup];

  switch (goalText) {
    case "[bird] with no [egg]":
      return birdsW.filter((b) => b.state.eggsLaid === 0).length;
    case "[bird] worth >4 [point]":
      return birdsW.filter((b) => b.card["Victory points"] > 4).length;
    case "[bird] worth ≤3 [point]":
      return birdsW.filter((b) => b.card["Victory points"] <= 3).length;
    case "[wild] in personal supply":
      return totalFood(p.food);
    case "[card] in hand":
      return p.birdHand.length;
    case "brown powers":
      return birdsW.filter((b) => b.card.Color === "brown" && !!b.card["Power text"]).length;
    case "white & no powers":
      return birdsW.filter((b) => b.card.Color === "white" || !b.card["Power text"]).length;
    case "filled columns":
      return [0, 1, 2, 3, 4].filter((c) => HabitatTypes.every((h) => slotsUsed(p, h) > c)).length;
    case "[bird] in one row":
      return Math.max(...HabitatTypes.map((h) => inHabitat(h)));
    case "food cost of played [bird]":
      return birds.reduce((s, b) => s + (b.card["Total food cost"] ?? 0), 0);
    case "[card] birds with tucked cards":
      return birdsW.filter((b) => b.state.tuckedCardIds.length > 0).length;
    case "sets of [egg][egg][egg] in [wetland][grassland][forest]":
      return Math.min(...HabitatTypes.map((h) => p.habitats[h].birds.reduce((s, b) => s + b.eggsLaid, 0)));
    case "total [bird]":
      return birdsW.length + hummingbirdsIn(p);
    case 'Action cubes on "play a bird"':
      return p.playABirdCubes;
    case "[beak_pointing_left] beak pointing left":
      return birdsW.reduce((s, b) => s + (b.card["Beak direction"] === "LL" ? 2 : /L/.test(b.card["Beak direction"] ?? "") ? 1 : 0), 0);
    case "[beak_pointing_right] beak pointing right":
      return birdsW.reduce((s, b) => s + (b.card["Beak direction"] === "RR" ? 2 : /R/.test(b.card["Beak direction"] ?? "") ? 1 : 0), 0);
    case "[fruit] + [seed] in food cost of your birds":
      return countFoodIcons(p, ["fruit", "seed"]);
    case "[invertebrate] in food cost of your birds":
      return countFoodIcons(p, ["invertebrate"]);
    case "[rodent] + [fish] in food cost of your birds":
      return countFoodIcons(p, ["rodent", "fish"]);
    case "Birds worth EVEN points":
      return birdsW.filter((b) => b.card["Victory points"] % 2 === 0).length;
    case "Birds worth ODD points":
      return birdsW.filter((b) => b.card["Victory points"] % 2 === 1).length;
    case "Total of egg limits":
      return birds.reduce((s, b) => s + b.card["Egg limit"], 0);
    case "Hummingbird Points":
      return trackTotal(p);
    case "Different point values on birds":
      return new Set(birds.map((b) => b.card["Victory points"])).size;
    case "no goal":
      return 0;
    default:
      return 0;
  }
}

export const GOAL_POINTS = [
  [4, 1, 0],
  [5, 2, 1],
  [6, 3, 2],
  [7, 4, 3],
];

/** Competitive (green side) scoring: tied players split the points of the places they span, rounded down. */
export function scoreGoal(state: GameState, round: number): GoalResult[] {
  const goal = getGoal(state.roundEndGoalIds[round]);
  const counts = state.players.map((p) => goalCount(goal.Goal, p));
  const results: GoalResult[] = counts.map((count) => ({ count, placement: 3, points: 0 }));
  if (goal.Goal === "no goal") return results;
  const distinct = [...new Set(counts.filter((c) => c > 0))].sort((a, b) => b - a);
  let place = 0;
  for (const value of distinct) {
    const tied = counts.map((c, i) => (c === value ? i : -1)).filter((i) => i >= 0);
    if (place <= 2) {
      let sum = 0;
      for (let k = place; k < place + tied.length; k++) sum += GOAL_POINTS[round][k] ?? 0;
      const pts = Math.floor(sum / tied.length);
      for (const i of tied) results[i] = { count: value, placement: place, points: pts };
    }
    place += tied.length;
  }
  return results;
}

// ── Bonus cards ──

function tier(n: number, tiers: [number, number][]): number {
  // tiers: [minCount, points], highest matching wins
  let pts = 0;
  for (const [min, p] of tiers) if (n >= min) pts = p;
  return pts;
}

function longestMonotonic(values: number[]): number {
  if (values.length === 0) return 0;
  let best = 1;
  let up = 1;
  let down = 1;
  for (let i = 1; i < values.length; i++) {
    up = values[i] > values[i - 1] ? up + 1 : 1;
    down = values[i] < values[i - 1] ? down + 1 : 1;
    best = Math.max(best, up, down);
  }
  return best;
}

function nestTypesIn(p: Player, habitat: HabitatType): number {
  const cards = p.habitats[habitat].birds.map((b) => getBird(b.id));
  const types = new Set(cards.map((c) => c["Nest type"]).filter((n) => n !== "star" && n !== "none"));
  const stars = cards.filter((c) => c["Nest type"] === "star").length;
  return Math.min(5, types.size + stars);
}

function onlyHabitat(c: BirdCard, h: HabitatType): boolean {
  const flags = { forest: c.Forest, grassland: c.Grassland, wetland: c.Wetland };
  return flags[h] && HabitatTypes.filter((x) => flags[x]).length === 1;
}

const TOKEN_TIERS: [number, number][] = [
  [3, 3],
  [6, 4],
  [10, 6],
];

function keywordCount(p: Player, key: "Anatomist" | "Cartographer" | "Historian" | "Photographer"): number {
  let n = boardBirds(p)
    .filter((b) => !!b.card[key])
    .reduce((t, b) => t + (b.card["Power text"] === BONUS_DOUBLE ? 2 : 1), 0);
  if (key !== "Historian") {
    for (const h of HabitatTypes) {
      const hb = p.habitats[h].hummingbird;
      if (hb != null && getHummingbird(hb)[key]) n++;
    }
  }
  return n;
}

const BONUS_DOUBLE = "For each bonus card you score for which this bird qualifies, it counts double.";

export function bonusScore(bonusId: number, p: Player): number {
  // A bird with BONUS_DOUBLE counts twice for every count-based bonus card it qualifies for.
  const birds = boardBirds(p).flatMap((b) => (b.card["Power text"] === BONUS_DOUBLE ? [b, b] : [b]));
  const count = (f: (b: BoardBird) => boolean) => birds.filter(f).length;
  const eats = (food: string) => count((b) => (b.card.Food ?? []).includes(food));
  const tokenTier = (g: HummingbirdGroup) => {
    const v = trackValue(p, g);
    return v >= 10 ? 6 : v >= 6 ? 4 : v >= 3 ? 3 : 0;
  };
  switch (bonusId) {
    case 1000:
      return tier(keywordCount(p, "Anatomist"), [[2, 3], [4, 7]]);
    case 1052:
      return tokenTier("bee");
    case 1039:
      return tier(count((b) => b.card["Egg limit"] > 0 && b.state.eggsLaid >= b.card["Egg limit"]), [[5, 4], [7, 7]]);
    case 1001:
      return tier(count((b) => b.card["Victory points"] < 4), [[4, 4], [6, 7]]);
    case 1002: {
      let cols = 0;
      for (let c = 0; c < 5; c++) {
        const colBirds = birdsInColumn(p, c);
        if (colBirds.length === 3 && new Set(colBirds.map((b) => powerColor(getBird(b.id)))).size === 3) cols++;
      }
      return cols * 3;
    }
    case 1003:
      return tier(count((b) => [b.card.Forest, b.card.Grassland, b.card.Wetland].filter(Boolean).length > 1), [[5, 4], [7, 7]]);
    case 1004:
      return 2 * count((b) => b.card.Flocking);
    case 1005:
      return tier(eats("seed"), [[5, 3], [8, 7]]);
    case 1006:
      return 2 * count((b) => b.state.eggsLaid >= 4);
    case 1053:
      return tokenTier("brilliant");
    case 1007:
      return tier(keywordCount(p, "Cartographer"), [[2, 3], [4, 7]]);
    case 1008:
      return tier(count((b) => b.state.tuckedCardIds.length > 0), [[4, 5], [7, 9]]);
    case 1009:
      return tier(count((b) => b.card["Total food cost"] === 3), [[2, 3], [4, 6]]);
    case 1054: {
      const values = HummingbirdGroups.map((g) => trackValue(p, g));
      const diff = Math.max(...values) - Math.min(...values);
      return diff <= 2 ? 6 : diff === 3 ? 3 : 0;
    }
    case 1010: {
      const fewest = Math.min(...HabitatTypes.map((h) => p.habitats[h].birds.length));
      return 2 * fewest;
    }
    case 1055:
      return tokenTier("emerald");
    case 1011:
      return tier(count((b) => nestIs(b.card, "ground")), [[4, 4], [6, 7]]);
    case 1040:
      return 2 * count((b) => b.card["Bonus card"]);
    case 1012:
      return 2 * Math.max(...HabitatTypes.map((h) => new Set(p.habitats[h].birds.map((b) => powerColor(getBird(b.id)))).size));
    case 1013:
      return 2 * count((b) => b.card.Predator);
    case 1014:
      return tier(eats("fish"), [[2, 3], [4, 8]]);
    case 1015:
      return 3 * count((b) => (b.card.Food ?? []).length > 0 && (b.card.Food ?? []).every((f) => f === "invertebrate"));
    case 1034:
    case 1035:
    case 1038: {
      const h: HabitatType = bonusId === 1034 ? "forest" : bonusId === 1035 ? "grassland" : "wetland";
      const run = longestMonotonic(p.habitats[h].birds.map((b) => getBird(b.id).Wingspan ?? 0));
      return run >= 5 ? 8 : run === 4 ? 5 : run === 3 ? 3 : 0;
    }
    case 1041:
    case 1043:
    case 1047: {
      const h: HabitatType = bonusId === 1041 ? "forest" : bonusId === 1043 ? "grassland" : "wetland";
      return tier(nestTypesIn(p, h), [[2, 3], [4, 5], [5, 8]]);
    }
    case 1042:
    case 1044:
    case 1048: {
      const h: HabitatType = bonusId === 1042 ? "forest" : bonusId === 1044 ? "grassland" : "wetland";
      const run = longestMonotonic(p.habitats[h].birds.map((b) => getBird(b.id)["Victory points"]));
      return run >= 5 ? 8 : run === 4 ? 5 : run === 3 ? 3 : 0;
    }
    case 1016:
      return tier(count((b) => onlyHabitat(b.card, "forest")), [[3, 4], [5, 8]]);
    case 1017:
      return 3 * keywordCount(p, "Historian");
    case 1056:
      return HummingbirdGroups.reduce((s, g, i) => {
        let n = 0;
        for (let row = 1; row <= p.hummingbirdTrack[g]; row++) if (hasSilhouette(p.hummingbirdTrackPattern[i], row)) n++;
        return s + n;
      }, 0);
    case 1057:
      return 2 * HummingbirdGroups.filter((g) => trackValue(p, g) >= 4).length;
    case 1018:
      return tier(count((b) => (b.card.Wingspan ?? 0) > 65), [[4, 3], [6, 6]]);
    case 1058:
      return tokenTier("mango");
    case 1036: {
      const nests = ["bowl", "cavity", "ground", "platform"];
      const counts = nests.map((n) => count((b) => b.card["Nest type"] === n));
      const stars = count((b) => b.card["Nest type"] === "star");
      let sets = 0;
      for (let k = 1; k <= 10; k++) {
        const need = counts.reduce((s, c) => s + Math.max(0, k - c), 0);
        if (need <= stars) sets = k;
      }
      return sets >= 2 ? 7 : sets === 1 ? 3 : 0;
    }
    case 1019:
      return tier(count((b) => nestIs(b.card, "cavity")), [[4, 4], [6, 7]]);
    case 1020:
      return 2 * count((b) => (b.card.Food ?? []).includes("wild"));
    case 1021:
      return tier(count((b) => b.state.eggsLaid >= 1), [[7, 3], [9, 6]]);
    case 1022:
      return tier(count((b) => (b.card.Wingspan ?? 999) <= 30), [[4, 3], [6, 6]]);
    case 1045:
      return tier(birds.reduce((s, b) => s + b.state.cachedFood.fish + b.state.cachedFood.rodent, 0), [[2, 3], [4, 6]]);
    case 1023:
      return tier(keywordCount(p, "Photographer"), [[4, 3], [6, 7]]);
    case 1024:
      return tier(count((b) => nestIs(b.card, "platform")), [[4, 4], [6, 7]]);
    case 1025:
      return tier(count((b) => onlyHabitat(b.card, "grassland")), [[2, 3], [4, 8]]);
    case 1026:
      return 2 * eats("rodent");
    case 1037: {
      let pts = 0;
      for (let c = 0; c < 5; c++) {
        const nests = birdsInColumn(p, c).map((b) => getBird(b.id)["Nest type"]);
        const stars = nests.filter((n) => n === "star").length;
        const real = nests.filter((n) => n !== "star" && n !== "none");
        const maxSame = Math.max(0, ...real.map((n) => real.filter((x) => x === n).length));
        const best = Math.min(nests.length, maxSame + stars);
        pts += best >= 3 ? 3 : best === 2 ? 1 : 0;
      }
      return pts;
    }
    case 1046:
      return tier(count((b) => b.card["Egg limit"] <= 2), [[5, 3], [8, 7]]);
    case 1059:
      return tokenTier("topaz");
    case 1027:
      return tier(p.birdHand.length, [[5, 4], [8, 7]]);
    case 1028:
      return tier(eats("fruit"), [[2, 3], [4, 7]]);
    case 1029:
      return tier(count((b) => onlyHabitat(b.card, "wetland")), [[3, 3], [5, 7]]);
    case 1030:
      return tier(count((b) => nestIs(b.card, "bowl")), [[4, 4], [6, 7]]);
    case 1049:
      return tier(totalFood(p.food), [[4, 4], [7, 7]]);
    default:
      // Unknown card: fall back to nothing rather than crash.
      void getBonus(bonusId);
      return 0;
  }
}

export { TOKEN_TIERS };

// ── Final scoring ──

function nectarMajority(state: GameState): number[] {
  const pts = state.players.map(() => 0);
  for (const h of HabitatTypes) {
    const counts = state.players.map((p) => p.habitats[h].spentNectar);
    const distinct = [...new Set(counts.filter((c) => c > 0))].sort((a, b) => b - a);
    const table = [5, 2];
    let place = 0;
    for (const value of distinct) {
      if (place > 1) break;
      const tied = counts.map((c, i) => (c === value ? i : -1)).filter((i) => i >= 0);
      let sum = 0;
      for (let k = place; k < place + tied.length; k++) sum += table[k] ?? 0;
      for (const i of tied) pts[i] += Math.floor(sum / tied.length);
      place += tied.length;
    }
  }
  return pts;
}

export function finalScores(state: GameState): FinalScore[] {
  const nectar = nectarMajority(state);
  const scores: FinalScore[] = state.players.map((p, i) => {
    const birds = boardBirds(p);
    const s = {
      player: i,
      birds: birds.reduce((t, b) => t + b.card["Victory points"], 0),
      bonus: [...p.bonusHand, ...(p.copiedBonus ?? []), ...(state.sharedBonus ?? [])].reduce((t, id) => t + bonusScore(id, p), 0),
      goals: state.goalResults.reduce((t, r) => t + (r?.[i]?.points ?? 0), 0),
      eggs: birds.reduce((t, b) => t + b.state.eggsLaid, 0),
      cached: birds.reduce((t, b) => t + FoodTypes.reduce((x, f) => x + b.state.cachedFood[f], 0) + (b.state.goalTiles ?? 0), 0),
      tucked: birds.reduce((t, b) => t + b.state.tuckedCardIds.length, 0),
      nectar: nectar[i],
      hummingbirds: trackTotal(p),
      total: 0,
      leftoverFood: totalFood(p.food),
      rank: 0,
    };
    s.total = s.birds + s.bonus + s.goals + s.eggs + s.cached + s.tucked + s.nectar + s.hummingbirds;
    return s;
  });
  const order = [...scores].sort((a, b) => b.total - a.total || b.leftoverFood - a.leftoverFood);
  order.forEach((s, idx) => {
    const prev = order[idx - 1];
    s.rank = prev && prev.total === s.total && prev.leftoverFood === s.leftoverFood ? prev.rank : idx + 1;
  });
  return scores;
}
