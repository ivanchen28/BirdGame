import { describe, expect, it } from "vitest";
import birdsData from "../../assets/data/birds.json";
import { toPlayedBirdState, type BirdCard } from "../types";
import { answerOptions, Engine, type Flow } from "./engine";
import { createGameState, habitatAction } from "./flow";
import { hooks, playBird, spendablePool } from "./ops";
import { whenPlayed } from "./powers";
import { rollAny } from "./powers/brownLib";
import { discardFood } from "./powers/lib";
import type { Answer, GameState, Prompt } from "./types";

const birds = birdsData as BirdCard[];
const byText = (prefix: string) => birds.find((b) => (b["Power text"] ?? "").startsWith(prefix))!.id;
const SEED_ANYTIME = byText("Gain 1 [seed] from the supply and cache it on this card. At any time");
const WILD_WHEN_PLAYING = byText("Cache 1 [seed] or [fruit] from the birdfeeder on this bird, if available. When playing a bird");
const TWO_SEED_BIRD = birds.find((b) => !b.OrFoodCost && JSON.stringify(b.Food) === JSON.stringify(["seed", "seed"]) && b.Forest)!.id;

function state(): GameState {
  const s = createGameState({ seed: "cache", players: [{ name: "A", color: "#f00" }, { name: "B", color: "#00f" }] });
  s.phase = "playing";
  const pl = s.players[0];
  pl.food = { invertebrate: 0, seed: 0, fish: 0, fruit: 0, rodent: 0, nectar: 0 };
  pl.birdHand = [];
  return s;
}

function run(s: GameState, flow: (g: Engine) => Flow<unknown>, choose: (p: Prompt) => Answer | undefined = () => undefined) {
  hooks.whenPlayed = whenPlayed;
  hooks.habitatAction = habitatAction;
  const g = new Engine(s, function* (eng) {
    yield* flow(eng);
    eng.state.phase = "ended";
  });
  let guard = 0;
  while (g.pending.length) {
    const p = g.pending[0];
    let a = choose(p);
    if (a === undefined) a = p.kind === "cards" ? p.cards.slice(0, p.min) : (answerOptions(p)[0] ?? null);
    if (!g.apply({ p: p.player, id: p.id, a }).ok) throw new Error(`rejected ${p.kind}`);
    if (++guard > 100) throw new Error("stuck");
  }
}

describe("spending cached food", () => {
  it("pays from the supply first and only then from cached seed", () => {
    const s = state();
    const pl = s.players[0];
    const store = toPlayedBirdState(SEED_ANYTIME);
    store.cachedFood.seed = 2;
    pl.habitats.wetland.birds.push(store);
    pl.food.seed = 1;
    pl.birdHand = [TWO_SEED_BIRD];
    expect(spendablePool(pl, "play").seed).toBe(3);
    run(s, (g) => playBird(g, 0, { isAction: true }), (p) => (p.kind === "habitat" ? "forest" : p.kind === "payment" ? { seed: 2 } : undefined));
    expect(pl.food.seed).toBe(0);
    expect(store.cachedFood.seed).toBe(1);
    expect(pl.habitats.forest.birds.some((b) => b.id === TWO_SEED_BIRD)).toBe(true);
  });

  it("cached food on the 'spend as any food when playing' bird counts as any food", () => {
    const s = state();
    const pl = s.players[0];
    const store = toPlayedBirdState(WILD_WHEN_PLAYING);
    store.cachedFood.fruit = 2;
    pl.habitats.wetland.birds.push(store);
    pl.birdHand = [TWO_SEED_BIRD];
    run(s, (g) => playBird(g, 0, { isAction: true }), (p) => (p.kind === "habitat" ? "forest" : undefined));
    expect(store.cachedFood.fruit).toBe(0);
    expect(pl.habitats.forest.birds.some((b) => b.id === TWO_SEED_BIRD)).toBe(true);
  });

  it("power costs can use cached seed after the supply", () => {
    const s = state();
    const pl = s.players[0];
    const store = toPlayedBirdState(SEED_ANYTIME);
    store.cachedFood.seed = 1;
    pl.habitats.wetland.birds.push(store);
    let ok = false;
    run(s, function* (g) {
      ok = yield* discardFood("seed")({ g, p: 0, owner: 0, birdId: SEED_ANYTIME });
    });
    expect(ok).toBe(true);
    expect(store.cachedFood.seed).toBe(0);
  });
});

describe("roll any N dice", () => {
  it("takes birdfeeder dice out of the feeder after rolling them", () => {
    const s = state();
    s.takenDice = [];
    const chosen = s.feederDice[2].id;
    run(
      s,
      function* (g) {
        yield* rollAny({ g, p: 0, owner: 0, birdId: SEED_ANYTIME }, 1);
      },
      (p) => (p.kind === "die" ? chosen : undefined),
    );
    expect(s.feederDice.some((d) => d.id === chosen)).toBe(false);
    expect(s.takenDice.some((d) => d.id === chosen)).toBe(true);
  });
});
