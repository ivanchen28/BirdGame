import type { Engine, Flow } from "../engine";
import { hooks } from "../ops";

/** Activate another bird's brown power (goes through the registry via the hook). */
export function* activateBrownFn(g: Engine, p: number, birdId: number): Flow<boolean> {
  if (!hooks.activateBrown) return false;
  return yield* hooks.activateBrown(g, p, birdId);
}

/** Run another bird's white power. */
export function* whenPlayedFn(g: Engine, p: number, birdId: number): Flow {
  if (hooks.whenPlayed) yield* hooks.whenPlayed(g, p, birdId);
}
