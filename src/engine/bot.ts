import { FoodTypes, type FoodType } from "../types";
import { answerOptions } from "./engine";
import type { Answer, GameState, Prompt } from "./types";

/** A random-but-legal answer for any prompt. Used by tests (fuzzing) and the debug "auto" button. */
export function randomAnswer(prompt: Prompt, state: GameState, rand: () => number = Math.random): Answer {
  const pick = <T,>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];

  if (prompt.kind === "setup") {
    const pl = state.players[prompt.player];
    const birds = prompt.birds.filter(() => rand() < 0.6);
    const supply = { ...pl.food };
    const discard: FoodType[] = [];
    for (let i = 0; i < birds.length; i++) {
      const avail = FoodTypes.filter((f) => f !== "nectar" && supply[f] > 0);
      const f = pick(avail);
      supply[f]--;
      discard.push(f);
    }
    return { birds, bonus: pick(prompt.bonus), discard };
  }

  if (prompt.kind === "cards") {
    const k = prompt.min + Math.floor(rand() * (prompt.max - prompt.min + 1));
    const pool = [...prompt.cards];
    const out: number[] = [];
    for (let i = 0; i < k && pool.length; i++) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
    return out;
  }

  const options = answerOptions(prompt);
  if (prompt.optional && (options.length === 0 || rand() < 0.08)) return null;
  // Prefer not to stop early or skip bonuses too often, but do sometimes.
  return pick(options);
}
