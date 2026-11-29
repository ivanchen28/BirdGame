import { Engine, type GameSetup } from "./engine";
import { createGameState, mainFlow } from "./flow";
import type { Action } from "./types";

export function createEngine(setup: GameSetup): Engine {
  return new Engine(createGameState(setup), mainFlow);
}

/** Rebuild a game from its setup and full action log (no animation frames). */
export function replay(setup: GameSetup, actions: readonly Action[]): Engine {
  const engine = createEngine(setup);
  for (const a of actions) engine.apply(a);
  return engine;
}

export type { GameSetup };
