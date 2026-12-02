/**
 * Power registry and trigger points.
 * Powers are keyed by their exact power text, so one implementation covers every bird sharing it.
 */
import { getBird } from "../../cardLookup";
import { HabitatTypes } from "../../types";
import type { Engine, Flow } from "../engine";
import { hooks, locate, seats } from "../ops";
import { birdName } from "../rules";
import type { TurnEvent } from "../types";
import { BROWN } from "./brown";
import { EXTRA_BROWN, EXTRA_TEAL, EXTRA_WHITE, EXTRA_YELLOW, EXTRA_YELLOW_SCORING } from "./extra";
import type { Ctx, Effect } from "./lib";
import { PINK, type PinkPower } from "./pink";
import { TEAL } from "./teal";
import { WHITE } from "./white";
import { YELLOW } from "./yellow";

export const REGISTRY: Record<string, Record<string, Effect>> = {
  brown: { ...BROWN, ...EXTRA_BROWN },
  white: { ...WHITE, ...EXTRA_WHITE },
  teal: { ...TEAL, ...EXTRA_TEAL },
  yellow: { ...YELLOW, ...EXTRA_YELLOW, ...EXTRA_YELLOW_SCORING },
};

export function powerText(birdId: number): string | null {
  return getBird(birdId)["Power text"];
}

export function isImplemented(birdId: number): boolean {
  const b = getBird(birdId);
  const text = b["Power text"];
  if (!text || !b.Color) return true;
  if (b.Color === "pink") return text in PINK;
  return text in (REGISTRY[b.Color] ?? {});
}

function ctx(g: Engine, p: number, birdId: number): Ctx {
  return { g, p, owner: p, birdId };
}

function* run(g: Engine, p: number, birdId: number, color: string): Flow<boolean> {
  const text = powerText(birdId);
  if (!text) return false;
  const effect = REGISTRY[color]?.[text];
  if (!effect) {
    g.logLine(`${birdName(birdId)}: power not automated yet — "${text}"`, p);
    return false;
  }
  g.emit({ t: "sound", name: "activate" });
  g.emit({ t: "pulse", at: [`bird:${birdId}`] });
  return yield* effect(ctx(g, p, birdId));
}

/** Brown "when activated" power. Records predator success for pink powers. */
export function* activateBrown(g: Engine, p: number, birdId: number): Flow<boolean> {
  const bird = getBird(birdId);
  if (bird.Color !== "brown") return false;
  const ok = yield* run(g, p, birdId, "brown");
  if (ok && bird.Predator) {
    if (p === g.state.activePlayer) g.state.turnEvents.push({ t: "predator" });
    g.logLine(`${birdName(birdId)}'s predator power succeeded.`, p);
  }
  return ok;
}

/** White "when played" power. */
export function* whenPlayed(g: Engine, p: number, birdId: number): Flow {
  if (getBird(birdId).Color !== "white") return;
  yield* run(g, p, birdId, "white");
}

function* forEachBirdInOrder(g: Engine, color: string, fn: (p: number, birdId: number) => Flow): Flow {
  for (const p of seats(g.state, g.state.firstPlayer)) {
    const pl = g.state.players[p];
    for (const h of HabitatTypes) {
      for (const b of [...pl.habitats[h].birds]) {
        if (getBird(b.id).Color === color && locate(pl, b.id)) yield* fn(p, b.id);
      }
    }
  }
}

/** Teal "round end" powers, before goal scoring. */
export function* roundEndPowers(g: Engine): Flow {
  yield* forEachBirdInOrder(g, "teal", function* (p, id) {
    yield* run(g, p, id, "teal");
  });
}

/** Yellow "game end" powers, before final scoring. */
export function* gameEndPowers(g: Engine): Flow {
  yield* forEachBirdInOrder(g, "yellow", function* (p, id) {
    yield* run(g, p, id, "yellow");
  });
}

/**
 * Pink powers: after the active player's turn, each other player (clockwise) may use each
 * pink power that was triggered by what happened this turn — once between their own turns.
 */
export function* pinkPass(g: Engine, actor: number): Flow {
  const events: TurnEvent[] = [...g.state.turnEvents];
  if (events.length === 0) return;
  for (const p of seats(g.state, actor).slice(1)) {
    const pl = g.state.players[p];
    for (const h of HabitatTypes) {
      for (const b of [...pl.habitats[h].birds]) {
        const bird = getBird(b.id);
        if (bird.Color !== "pink" || !bird["Power text"] || pl.pinkUsed.includes(b.id)) continue;
        const power: PinkPower | undefined = PINK[bird["Power text"]];
        if (!power) continue;
        const c = ctx(g, p, b.id);
        if (!power.when(events, c, actor)) continue;
        pl.pinkUsed.push(b.id);
        g.emit({ t: "sound", name: "activate" });
        g.emit({ t: "pulse", at: [`slot:${p}:${h}:${pl.habitats[h].birds.indexOf(b)}`, `ptab:${p}`] });
        g.logLine(`${pl.name}'s ${bird["Common name"]} reacts (pink power).`, p);
        yield* power.effect({ ...c, actor } as Ctx);
      }
    }
  }
}

hooks.whenPlayed = whenPlayed;
hooks.activateBrown = activateBrown;

export type { PinkPower };
