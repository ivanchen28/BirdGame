import { describe, expect, it } from "vitest";
import { allBirdIds, getBird } from "../cardLookup";
import { Engine } from "./engine";
import { createGameState } from "./flow";
import { createEngine } from "./game";
import { playBird } from "./ops";
import type { EventFrame, GameState } from "./types";

const sounds = (frames: EventFrame[]) => frames.flatMap((f) => (f.event.t === "sound" ? [f.event.name] : []));

function playing(): GameState {
  const s = createGameState({ seed: "sounds", players: [{ name: "A", color: "#f00" }, { name: "B", color: "#00f" }] });
  s.phase = "playing";
  return s;
}

describe("sound cues", () => {
  it("a white bird is summoned first, then its power activates", () => {
    const s = playing();
    const pl = s.players[0];
    const white = allBirdIds.find((id) => {
      const b = getBird(id);
      return b.Color === "white" && b.Forest && !b.OrFoodCost && JSON.stringify(b.Food) === JSON.stringify(["seed"]);
    })!;
    pl.birdHand = [white];
    pl.food = { invertebrate: 0, seed: 1, fish: 0, fruit: 0, rodent: 0, nectar: 0 };
    const g = new Engine(s, function* (eng) {
      yield* playBird(eng, 0, { isAction: true });
    });
    const frames: EventFrame[] = [];
    const answer = (a: Parameters<Engine["apply"]>[0]["a"]) => frames.push(...g.apply({ p: 0, id: g.pending[0].id, a }).frames);
    answer(white);
    answer("forest");
    answer({ seed: 1 });
    const names = sounds(frames);
    expect(names).toContain("summon");
    expect(names).toContain("activate");
    expect(names.indexOf("summon")).toBeLessThan(names.indexOf("activate"));
    // The card lands between the two.
    const order = frames.map((f) => (f.event.t === "sound" ? f.event.name : f.event.t === "card" ? "card" : null)).filter(Boolean);
    expect(order.indexOf("card")).toBeGreaterThan(order.indexOf("summon"));
    expect(order.indexOf("card")).toBeLessThan(order.indexOf("activate"));
  });

  it("a power-granted play is a special summon", () => {
    const s = playing();
    const pl = s.players[0];
    const plain = allBirdIds.find((id) => {
      const b = getBird(id);
      return b.Color !== "white" && b.Forest && !b.OrFoodCost && JSON.stringify(b.Food) === JSON.stringify(["seed"]);
    })!;
    pl.birdHand = [plain];
    pl.food = { invertebrate: 0, seed: 1, fish: 0, fruit: 0, rodent: 0, nectar: 0 };
    const g = new Engine(s, function* (eng) {
      yield* playBird(eng, 0, {});
    });
    const frames: EventFrame[] = [];
    for (const a of [plain, "forest", { seed: 1 }] as const) frames.push(...g.apply({ p: 0, id: g.pending[0].id, a }).frames);
    expect(sounds(frames)).toContain("specialsummon");
    expect(sounds(frames)).not.toContain("summon");
  });

  it("each turn starts with the next-turn cue", () => {
    const e = createEngine({ seed: "turn-sound", players: [{ name: "A", color: "#f00" }] });
    const setup = e.pending[0];
    if (setup.kind !== "setup") throw new Error("expected setup");
    const food = (["invertebrate", "seed", "fish", "fruit", "rodent"] as const).find((f) => e.state.players[0].food[f] > 0)!;
    const { frames } = e.apply({ p: 0, id: setup.id, a: { birds: [setup.birds[0]], bonus: setup.bonus[0], discard: [food] } });
    expect(sounds(frames)).toContain("nextturn");
  });
});
