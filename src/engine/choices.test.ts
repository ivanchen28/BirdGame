import { describe, expect, it } from "vitest";
import { allBirdIds, getBird, getHummingbird } from "../cardLookup";
import { Engine } from "./engine";
import { createGameState, habitatAction } from "./flow";
import { createEngine } from "./game";
import { hummingbirdAction, playBird } from "./ops";
import { isSideways } from "./rules";
import { toPlayedBirdState } from "../types";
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

  it("returning a hummingbird asks (on the track) whether to advance the returned or the covered group", () => {
    const s = playing();
    const pl = s.players[0];
    const mine = pl.habitats.grassland.hummingbird!;
    const myGroup = getHummingbird(mine).Group;
    // A garden space whose top hummingbird is from another group.
    const slot = s.hummingbirdTray.findIndex((st) => st.length > 0 && getHummingbird(st[st.length - 1]).Group !== myGroup);
    expect(slot).toBeGreaterThanOrEqual(0);
    const covered = s.hummingbirdTray[slot][s.hummingbirdTray[slot].length - 1];
    const coveredGroup = getHummingbird(covered).Group;
    const g = new Engine(s, function* (eng) {
      yield* hummingbirdAction(eng, 0, "grassland");
    });
    g.apply({ p: 0, id: g.pending[0].id, a: slot });
    const choice = g.pending[0];
    expect(choice.kind).toBe("group");
    expect(choice.kind === "group" && [...choice.options].sort()).toEqual([myGroup, coveredGroup].sort());
    const before = pl.hummingbirdTrack[coveredGroup];
    g.apply({ p: 0, id: choice.id, a: coveredGroup });
    expect(pl.hummingbirdTrack[coveredGroup]).toBe(before + 1);
  });

  it("a space offers the reset with its action, then the exchange; the cube waits on the hummingbird space", () => {
    const s = playing();
    const pl = s.players[0];
    const plain = allBirdIds
      .filter((id) => getBird(id).Wetland && getBird(id).Color !== "brown" && !isSideways(getBird(id)))
      .slice(0, 3);
    pl.habitats.wetland.birds = plain.map((id) => ({ ...toPlayedBirdState(id), eggsLaid: id === plain[0] ? 1 : 0 }));
    pl.food = { invertebrate: 0, seed: 1, fish: 0, fruit: 0, rodent: 0, nectar: 1 };
    const g = new Engine(s, function* (eng) {
      yield* habitatAction(eng, 0, "wetland");
    });
    const order: string[] = [];
    for (let guard = 0; guard < 20 && g.pending.length; guard++) {
      const q = g.pending[0];
      if (q.kind === "draw") {
        order.push(q.options.includes("reset") ? "draw (reset offered)" : "draw");
        g.apply({ p: 0, id: q.id, a: "deck" });
      } else if (q.kind === "choice" && q.options.some((o) => o.value === "nectar")) {
        order.push("exchange");
        g.apply({ p: 0, id: q.id, a: "nectar" });
      } else break;
    }
    expect(order).toEqual(["draw (reset offered)", "draw", "exchange", "draw"]);
    expect(pl.food.nectar).toBe(0);
    // Now on the hummingbird action: the cube sits on the hummingbird space, not yet at the bottom.
    expect(pl.habitats.wetland.activeCube).toBe(0);
    expect(pl.habitats.wetland.actionCubes).toBe(0);
  });

  it("the reset is offered on the first draw itself: drawing straight away skips it, choosing it resets first", () => {
    const setup = () => {
      const s = playing();
      const pl = s.players[0];
      const plain = allBirdIds.filter((id) => getBird(id).Wetland && getBird(id).Color !== "brown" && !isSideways(getBird(id))).slice(0, 1);
      pl.habitats.wetland.birds = plain.map((id) => toPlayedBirdState(id)); // column 1: has the reset
      pl.food = { invertebrate: 0, seed: 1, fish: 0, fruit: 0, rodent: 0, nectar: 0 };
      const g = new Engine(s, function* (eng) {
        yield* habitatAction(eng, 0, "wetland");
      });
      return { s, pl, g };
    };
    // Draw straight away: no separate "reset?" question, and no food spent.
    {
      const { pl, g } = setup();
      const q = g.pending[0];
      expect(q.kind).toBe("draw");
      expect(q.kind === "draw" && q.options).toContain("reset");
      g.apply({ p: 0, id: q.id, a: "deck" });
      const next = g.pending[0];
      expect(next.kind === "draw" && next.options.includes("reset")).toBe(false);
      expect(pl.food.seed).toBe(1);
    }
    // Reset first: pay the food, the tray is replaced, then draw.
    {
      const { s, pl, g } = setup();
      const before = [...s.birdTray];
      g.apply({ p: 0, id: g.pending[0].id, a: "reset" });
      const food = g.pending[0];
      expect(food.kind).toBe("food");
      g.apply({ p: 0, id: food.id, a: "seed" });
      expect(pl.food.seed).toBe(0);
      expect(s.birdTray).not.toEqual(before);
      expect(g.pending[0].kind).toBe("draw");
    }
  });

  it("clicking a playable bird in the hand while choosing an action plays that bird", () => {
    for (const seed of ["hand-a", "hand-b", "hand-c", "hand-d", "hand-e"]) {
      const e = createEngine({ seed, players: [{ name: "A", color: "#f00" }] });
      const setup = e.pending[0];
      if (setup.kind !== "setup") throw new Error("expected setup");
      // Keep 1 bird; discard 1 non-nectar food.
      const food = (["invertebrate", "seed", "fish", "fruit", "rodent"] as const).find((f) => e.state.players[0].food[f] > 0)!;
      e.apply({ p: 0, id: setup.id, a: { birds: [setup.birds[0]], bonus: setup.bonus[0], discard: [food] } });
      const action = e.pending[0];
      if (action.kind !== "action" || !action.playable?.length) continue;
      const bird = action.playable[0];
      expect(e.apply({ p: 0, id: action.id, a: { play: 999999 } }).ok).toBe(false);
      expect(e.apply({ p: 0, id: action.id, a: { play: bird } }).ok).toBe(true);
      expect(e.pending[0].kind).not.toBe("handBird");
      expect(e.pending[0].kind).not.toBe("action");
      return;
    }
    throw new Error("no seed gave a playable starting bird");
  });

  it("asks where to place a bird even when only one habitat is possible", () => {
    const s = playing();
    const pl = s.players[0];
    const forestOnly = allBirdIds.find((id) => {
      const b = getBird(id);
      return b.Forest && !b.Grassland && !b.Wetland && !b.OrFoodCost && JSON.stringify(b.Food) === JSON.stringify(["seed"]);
    })!;
    pl.birdHand = [forestOnly];
    pl.food = { invertebrate: 0, seed: 1, fish: 0, fruit: 0, rodent: 0, nectar: 0 };
    const g = new Engine(s, function* (eng) {
      yield* playBird(eng, 0, { isAction: true });
    });
    g.apply({ p: 0, id: g.pending[0].id, a: forestOnly });
    const where = g.pending[0];
    expect(where.kind).toBe("habitat");
    expect(where.kind === "habitat" && where.options).toEqual(["forest"]);
  });
});
