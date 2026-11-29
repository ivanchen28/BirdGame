import { describe, expect, it } from "vitest";
import { allBirdIds, getBird } from "../cardLookup";

const FOREST_BIRD = allBirdIds.find((id) => id > 0 && getBird(id).Forest && getBird(id)["Egg limit"] > 0 && ![77, 78, 342].includes(id))!;
import { toPlayedBirdState } from "../types";
import { answerOptions, Engine } from "./engine";
import { createGameState, habitatAction } from "./flow";
import { hooks, playBird } from "./ops";
import { whenPlayed } from "./powers";
import { slotsUsed } from "./rules";
import { finalScores } from "./scoring";
import type { Answer, GameState, Prompt } from "./types";

const COMMON_BLACKBIRD = 77; // sideways, forest
const COMMON_BUZZARD = 78; // play on top
const BONELLIS_EAGLE = 48; // cards instead of rodents
const DAURIAN_JACKDAW = 455; // cache the goal tile
const RUFOUS_HORNERO = 670; // eggs on first empty slots
const SOUTHERN_CASSOWARY = 342; // replace a forest bird

function baseState(): GameState {
  const s = createGameState({ seed: "deferred", players: [{ name: "A", color: "#f00" }, { name: "B", color: "#00f" }] });
  s.phase = "playing";
  const pl = s.players[0];
  pl.food = { invertebrate: 3, seed: 3, fish: 3, fruit: 3, rodent: 0, nectar: 1 };
  pl.birdHand = [];
  return s;
}

/** Run playBird with a scripted chooser (falls back to the first legal option). */
function play(s: GameState, choose: (p: Prompt) => Answer | undefined) {
  hooks.whenPlayed = whenPlayed;
  hooks.habitatAction = habitatAction;
  const g = new Engine(s, function* (eng) {
    yield* playBird(eng, 0, { isAction: true });
    eng.state.phase = "ended";
  });
  let guard = 0;
  while (g.pending.length) {
    const p = g.pending[0];
    let a = choose(p);
    if (a === undefined) {
      if (p.kind === "cards") a = p.cards.slice(0, p.min);
      else a = answerOptions(p)[0] ?? null;
    }
    const res = g.apply({ p: p.player, id: p.id, a });
    if (!res.ok) throw new Error(`rejected ${p.kind}: ${JSON.stringify(a)}`);
    if (++guard > 100) throw new Error("stuck");
  }
  return g.state;
}

describe("deferred powers", () => {
  it("sideways birds cover 2 columns and pay the lower egg cost", () => {
    const s = baseState();
    s.players[0].birdHand = [COMMON_BLACKBIRD];
    play(s, () => undefined);
    const pl = s.players[0];
    expect(pl.habitats.forest.birds[0].id).toBe(COMMON_BLACKBIRD);
    expect(slotsUsed(pl, "forest")).toBe(2);
    expect(pl.habitats.forest.birds[0].span).toBe(2);
  });

  it("Common Buzzard can be played on top of another bird for free", () => {
    const s = baseState();
    const pl = s.players[0];
    pl.food = { invertebrate: 0, seed: 0, fish: 0, fruit: 0, rodent: 0, nectar: 0 };
    const under = toPlayedBirdState(FOREST_BIRD);
    under.eggsLaid = 1;
    pl.habitats.forest.birds.push(under);
    pl.birdHand = [COMMON_BUZZARD];
    play(s, (p) => (p.kind === "choice" ? "onTop" : undefined));
    const b = pl.habitats.forest.birds[0];
    expect(b.id).toBe(COMMON_BUZZARD);
    expect(b.tuckedCardIds).toEqual([FOREST_BIRD]);
    expect(b.eggsLaid).toBe(0);
  });

  it("Southern Cassowary replaces a forest bird, lays 4 eggs and gains 2 fruit", () => {
    const s = baseState();
    const pl = s.players[0];
    pl.habitats.forest.birds.push(toPlayedBirdState(FOREST_BIRD));
    pl.birdHand = [SOUTHERN_CASSOWARY];
    const fruitBefore = pl.food.fruit;
    play(s, (p) => (p.kind === "choice" ? "replace" : undefined));
    expect(pl.habitats.forest.birds[0].id).toBe(SOUTHERN_CASSOWARY);
    expect(pl.habitats.forest.birds[0].eggsLaid).toBe(Math.min(4, getBird(SOUTHERN_CASSOWARY)["Egg limit"]));
    expect(pl.food.fruit).toBeGreaterThanOrEqual(fruitBefore - 3 + 2);
    expect(s.birdDiscard).toContain(FOREST_BIRD);
  });

  it("Bonelli's Eagle can pay cards instead of rodents and tucks them", () => {
    const s = baseState();
    const pl = s.players[0];
    pl.birdHand = [BONELLIS_EAGLE, 10, 11, 12];
    play(s, (p) => (p.kind === "handBird" ? BONELLIS_EAGLE : p.kind === "cards" ? [10, 11, 12] : undefined));
    const ref = (["forest", "grassland", "wetland"] as const).map((h) => pl.habitats[h].birds.find((b) => b.id === BONELLIS_EAGLE)).find(Boolean)!;
    expect(ref.tuckedCardIds.sort()).toEqual([10, 11, 12]);
    expect(pl.birdHand).toEqual([]);
  });

  it("Rufous Hornero puts eggs on the first empty slots that pay later egg costs", () => {
    const s = baseState();
    const pl = s.players[0];
    pl.birdHand = [RUFOUS_HORNERO];
    play(s, () => undefined);
    expect(pl.habitats.forest.slotEgg).toBe(0);
    expect(pl.habitats.grassland.slotEgg).toBe(1);
  });

  it("Daurian Jackdaw cancels the round goal and adds a turn to later rounds", () => {
    const s = baseState();
    const pl = s.players[0];
    pl.birdHand = [DAURIAN_JACKDAW];
    play(s, () => undefined);
    expect(s.goalCancelled?.[0]).toBe(true);
    expect(s.bonusTurns).toBe(1);
    const final = finalScores(s);
    expect(final[0].cached).toBe(1);
  });
});
