import { describe, expect, it } from "vitest";
import birdsData from "../../assets/data/birds.json";
import { allBirdIds, getBird } from "../cardLookup";
import { toPlayedBirdState, type BirdCard } from "../types";
import { randomAnswer } from "./bot";
import { Engine } from "./engine";
import { createGameState, habitatAction } from "./flow";
import { hooks } from "./ops";
import { isImplemented, REGISTRY } from "./powers";
import { PINK } from "./powers/pink";
import { nextFloat, seedRng } from "./rng";
import { bonusScore } from "./scoring";

const birds = birdsData as BirdCard[];

/** A mid-game board: every player has birds in every habitat, eggs, food and cards. */
function richState(seed: string, focusBird: number) {
  const s = createGameState({
    seed,
    players: [
      { name: "A", color: "#f00" },
      { name: "B", color: "#0f0" },
      { name: "C", color: "#00f" },
    ],
  });
  s.phase = "playing";
  const rng = seedRng(seed + "board");
  const pool = allBirdIds.filter((id) => id !== focusBird && s.birdDeck.includes(id));
  let k = 0;
  s.players.forEach((pl, pi) => {
    for (const h of ["forest", "grassland", "wetland"] as const) {
      const n = 2 + Math.floor(nextFloat(rng) * 3);
      for (let i = 0; i < n; i++) {
        const id = pool[k++];
        s.birdDeck.splice(s.birdDeck.indexOf(id), 1);
        const b = toPlayedBirdState(id);
        b.eggsLaid = Math.min(getBird(id)["Egg limit"], Math.floor(nextFloat(rng) * 3));
        b.cachedFood.seed = Math.floor(nextFloat(rng) * 2);
        pl.habitats[h].birds.push(b);
      }
      pl.habitats[h].actionCubes = Math.floor(nextFloat(rng) * 3);
    }
    if (pi === 0) {
      // Put the bird under test in the middle of a row it can live in.
      const card = getBird(focusBird);
      const h = card.Forest ? "forest" : card.Grassland ? "grassland" : "wetland";
      const row = pl.habitats[h].birds;
      if (row.length >= 5) row.pop();
      row.splice(1, 0, toPlayedBirdState(focusBird));
      if (s.birdDeck.includes(focusBird)) s.birdDeck.splice(s.birdDeck.indexOf(focusBird), 1);
    }
    pl.food = { invertebrate: 2, seed: 2, fish: 2, fruit: 2, rodent: 2, nectar: 1 };
    pl.birdHand = s.birdDeck.splice(0, 4);
    pl.bonusHand = s.bonusDeck.splice(0, 2);
    pl.actionsThisRound = ["playBird", "forest", "grassland", "wetland"];
  });
  s.takenDice = s.feederDice.splice(0, 2);
  s.turnEvents = [
    { t: "action", action: "grassland" },
    { t: "gain", food: "seed", fromFeeder: true },
    { t: "reset", faces: ["invertebrate", "fish", "seedNectar"] },
    { t: "tuck", onBirdId: s.players[1].habitats.forest.birds[0].id },
    { t: "cache", food: "seed" },
    { t: "predator" },
  ];
  return s;
}

function runEffect(seed: string, birdId: number, run: (g: Engine) => Generator<never, unknown, never> | ReturnType<typeof Object>) {
  hooks.habitatAction = habitatAction;
  hooks.bonusScore = bonusScore;
  const state = richState(seed, birdId);
  const engine = new Engine(state, function* (g) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    yield* (run(g) as any);
    g.state.phase = "ended";
  });
  const rng = seedRng(seed + "bot");
  let steps = 0;
  while (engine.pending.length) {
    const prompt = engine.pending[0];
    const res = engine.apply({ p: prompt.player, id: prompt.id, a: randomAnswer(prompt, engine.state, () => nextFloat(rng)) });
    if (!res.ok) throw new Error(`rejected answer for ${prompt.kind}: ${prompt.text}`);
    if (++steps > 400) throw new Error(`power did not finish (stuck on "${prompt.text}")`);
  }
  // Sanity: no negative counts anywhere
  for (const pl of engine.state.players) {
    for (const v of Object.values(pl.food)) expect(v).toBeGreaterThanOrEqual(0);
    for (const h of ["forest", "grassland", "wetland"] as const)
      for (const b of pl.habitats[h].birds) {
        expect(b.eggsLaid).toBeGreaterThanOrEqual(0);
        for (const v of Object.values(b.cachedFood)) expect(v).toBeGreaterThanOrEqual(0);
      }
  }
}

describe("bird powers", () => {
  const byText = new Map<string, number>();
  for (const b of birds) if (b["Power text"] && !byText.has(b["Power text"])) byText.set(b["Power text"], b.id);

  it("every registry key matches a real power text of that colour", () => {
    const bad: string[] = [];
    for (const [color, reg] of Object.entries({ ...REGISTRY, pink: PINK })) {
      for (const text of Object.keys(reg)) {
        if (!birds.some((b) => b.Color === color && b["Power text"] === text)) bad.push(`${color}: ${text}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("reports coverage", () => {
    const missing = birds.filter((b) => !isImplemented(b.id));
    const texts = [...new Set(missing.map((b) => `${b.Color}: ${b["Power text"]}`))];
    console.log(`Implemented ${birds.length - missing.length}/${birds.length} birds. Missing ${texts.length} texts:\n` + texts.join("\n"));
    expect(missing.length).toBeLessThan(60);
  });

  for (const color of ["brown", "white", "teal", "yellow"] as const) {
    it(`runs every ${color} power without crashing (3 random boards each)`, () => {
      for (const [text, effect] of Object.entries(REGISTRY[color])) {
        const id = byText.get(text)!;
        for (let i = 0; i < 3; i++) {
          try {
            runEffect(`${color}-${id}-${i}`, id, (g) => effect({ g, p: 0, owner: 0, birdId: id }) as never);
          } catch (e) {
            throw new Error(`${getBird(id)["Common name"]} — "${text}": ${(e as Error).message}\n${(e as Error).stack}`);
          }
        }
      }
    });
  }

  it("runs every pink power without crashing", () => {
    for (const [text, power] of Object.entries(PINK)) {
      const id = byText.get(text)!;
      for (let i = 0; i < 3; i++) {
        try {
          runEffect(`pink-${id}-${i}`, id, (g) => {
            const c = { g, p: 0, owner: 0, birdId: id, actor: 1 };
            power.when(g.state.turnEvents, c, 1);
            return power.effect(c) as never;
          });
        } catch (e) {
          throw new Error(`${getBird(id)["Common name"]} — "${text}": ${(e as Error).message}`);
        }
      }
    }
  });
});
