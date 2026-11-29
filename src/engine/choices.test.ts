import { describe, expect, it } from "vitest";
import { getBird, getHummingbird } from "../cardLookup";
import { Engine } from "./engine";
import { createGameState } from "./flow";
import { createEngine } from "./game";
import { hummingbirdAction, playBird } from "./ops";
import type { GameState } from "./types";

function playing(): GameState {
  const s = createGameState({ seed: "choices", players: [{ name: "A", color: "#f00" }] });
  s.phase = "playing";
  return s;
}

describe("player choices are never skipped", () => {
  it("asks which bird to play even when only one is playable, then asks to confirm the payment", () => {
    const s = playing();
    const pl = s.players[0];
    const cheap = [...pl.birdHand, ...s.birdDeck].find((id) => {
      const b = getBird(id);
      return b.Forest && !b.OrFoodCost && JSON.stringify(b.Food) === JSON.stringify(["seed"]);
    })!;
    pl.birdHand = [cheap];
    pl.food = { invertebrate: 0, seed: 1, fish: 0, fruit: 0, rodent: 0, nectar: 0 };
    const g = new Engine(s, function* (eng) {
      yield* playBird(eng, 0, { isAction: true });
    });
    expect(g.pending[0].kind).toBe("handBird");
    g.apply({ p: 0, id: g.pending[0].id, a: cheap });
    // habitat may auto-resolve; skip through any habitat prompt
    if (g.pending[0]?.kind === "habitat") g.apply({ p: 0, id: g.pending[0].id, a: "forest" });
    const pay = g.pending[0];
    expect(pay.kind).toBe("payment");
    // Paying with the wrong food is rejected; the right food is accepted.
    expect(g.apply({ p: 0, id: pay.id, a: { fish: 1 } }).ok).toBe(false);
    expect(g.apply({ p: 0, id: pay.id, a: { seed: 2 } }).ok).toBe(false);
    expect(g.apply({ p: 0, id: pay.id, a: { seed: 1 } }).ok).toBe(true);
    expect(pl.food.seed).toBe(0);
  });

  it("starting hand: nectar can't be discarded", () => {
    const e = createEngine({ seed: "nectar", players: [{ name: "A", color: "#f00" }] });
    const prompt = e.pending[0];
    if (prompt.kind !== "setup") throw new Error("expected setup");
    const bird = prompt.birds[0];
    expect(e.apply({ p: 0, id: prompt.id, a: { birds: [bird], bonus: prompt.bonus[0], discard: ["nectar"] } }).ok).toBe(false);
    expect(e.apply({ p: 0, id: prompt.id, a: { birds: [bird], bonus: prompt.bonus[0], discard: ["seed"] } }).ok).toBe(true);
    expect(e.state.players[0].food.nectar).toBe(1);
  });

  it("returning a hummingbird asks whether to advance the returned or the covered bird's token", () => {
    const s = playing();
    const pl = s.players[0];
    const mine = pl.habitats.grassland.hummingbird!;
    const slot = s.hummingbirdTray.findIndex((st) => st.length > 0);
    const covered = s.hummingbirdTray[slot][s.hummingbirdTray[slot].length - 1];
    const g = new Engine(s, function* (eng) {
      yield* hummingbirdAction(eng, 0, "grassland");
    });
    g.apply({ p: 0, id: g.pending[0].id, a: slot });
    const choice = g.pending[0];
    expect(choice.kind).toBe("choice");
    expect(choice.kind === "choice" && choice.options.map((o) => o.value)).toEqual(["returned", "covered"]);
    const coveredGroup = getHummingbird(covered).Group;
    const before = pl.hummingbirdTrack[coveredGroup];
    g.apply({ p: 0, id: choice.id, a: "covered" });
    expect(pl.hummingbirdTrack[coveredGroup]).toBe(before + 1);
    void mine;
  });
});
