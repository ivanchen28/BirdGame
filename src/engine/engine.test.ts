import { describe, expect, it } from "vitest";
import { getBird } from "../cardLookup";
import { randomAnswer } from "./bot";
import { createEngine, replay, type GameSetup } from "./game";
import { nextFloat, seedRng } from "./rng";
import { paymentOptions } from "./rules";
import { goalCount, scoreGoal } from "./scoring";
import type { Action } from "./types";
import goalsData from "../../assets/data/goals.json";

const COLORS = ["#e11d48", "#2563eb", "#16a34a", "#f59e0b"];

function setupFor(n: number, seed: string): GameSetup {
  return { seed, players: Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, color: COLORS[i] })) };
}

/** Plays a whole game with random legal answers. Returns the action log. */
function playRandomGame(setup: GameSetup, botSeed: string) {
  const engine = createEngine(setup);
  const rng = seedRng(botSeed);
  const rand = () => nextFloat(rng);
  const actions: Action[] = [];
  let steps = 0;
  while (engine.state.phase !== "ended") {
    expect(engine.pending.length, "engine stuck with no prompts").toBeGreaterThan(0);
    const prompt = engine.pending[Math.floor(rand() * engine.pending.length)];
    const action: Action = { p: prompt.player, id: prompt.id, a: randomAnswer(prompt, engine.state, rand) };
    const res = engine.apply(action);
    expect(res.ok, `rejected answer for ${prompt.kind}: ${JSON.stringify(action.a)}`).toBe(true);
    actions.push(action);
    if (++steps > 20000) throw new Error("game did not finish");
  }
  return { engine, actions };
}

describe("engine", () => {
  it("is deterministic: replaying the log reproduces the state", () => {
    const setup = setupFor(3, "determinism");
    const { engine, actions } = playRandomGame(setup, "bot-a");
    const again = replay(setup, actions);
    expect(JSON.stringify(again.state)).toEqual(JSON.stringify(engine.state));
  });

  it("plays complete random games for 1-4 players without getting stuck", () => {
    for (let n = 1; n <= 4; n++) {
      for (let i = 0; i < 6; i++) {
        const { engine } = playRandomGame(setupFor(n, `fuzz-${n}-${i}`), `bot-${n}-${i}`);
        expect(engine.state.final).not.toBeNull();
        expect(engine.state.final!.length).toBe(n);
        for (const s of engine.state.final!) expect(Number.isFinite(s.total)).toBe(true);
      }
    }
  });

  it("ignores stale and invalid answers", () => {
    const engine = createEngine(setupFor(2, "stale"));
    const prompt = engine.pending[0];
    expect(engine.apply({ p: prompt.player, id: prompt.id + 99, a: null }).ok).toBe(false);
    expect(engine.apply({ p: prompt.player, id: prompt.id, a: { nonsense: true } }).ok).toBe(false);
    expect(engine.pending.length).toBe(2);
  });

  it("gives each player 8/7/6/5 actions per round", () => {
    const { actions } = playRandomGame(setupFor(2, "cubes"), "bot-cubes");
    // Each turn starts with exactly one "action" prompt answered; count via replay
    const setup = setupFor(2, "cubes");
    const engine = createEngine(setup);
    let actionPrompts = 0;
    for (const a of actions) {
      const prompt = engine.pending.find((p) => p.id === a.id);
      if (prompt?.kind === "action") actionPrompts++;
      engine.apply(a);
    }
    expect(actionPrompts).toBe(2 * (8 + 7 + 6 + 5));
  });
});

describe("rules", () => {
  it("finds payment options including nectar and 2-for-1", () => {
    const bird = getBird([...Array(2000).keys()].find((id) => {
      try {
        const b = getBird(id);
        return !b.OrFoodCost && JSON.stringify(b.Food) === JSON.stringify(["fish"]);
      } catch {
        return false;
      }
    })!);
    const supply = { invertebrate: 2, seed: 0, fish: 0, fruit: 0, rodent: 0, nectar: 1 };
    const opts = paymentOptions(bird, supply);
    expect(opts).toContainEqual({ nectar: 1 });
    expect(opts).toContainEqual({ invertebrate: 2 });
    expect(paymentOptions(bird, { invertebrate: 1, seed: 0, fish: 0, fruit: 0, rodent: 0, nectar: 0 })).toEqual([]);
  });

  it("scores competitive round goals with ties split", () => {
    const s = createEngine(setupFor(3, "goal")).state;
    s.roundEndGoalIds[0] = findGoal("[card] in hand");
    s.players[0].birdHand = [1, 2, 3];
    s.players[1].birdHand = [4, 5, 6];
    s.players[2].birdHand = [7];
    expect(goalCount("[card] in hand", s.players[2])).toBe(1);
    // Round 1 points: 4 / 1 / 0. Two tied for 1st split floor((4+1)/2) = 2; next player is 3rd (0 pts).
    expect(scoreGoal(s, 0).map((r) => r.points)).toEqual([2, 2, 0]);
  });
});

function findGoal(text: string): number {
  return (goalsData as { Goal: string; id: number }[]).find((g) => g.Goal === text)!.id;
}
