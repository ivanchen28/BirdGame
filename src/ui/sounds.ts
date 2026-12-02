import { useSyncExternalStore } from "react";
import type { GameEvent, SoundName } from "../engine/types";

const FILES: Record<SoundName, string> = {
  summon: new URL("../../sound/summon.wav", import.meta.url).href,
  specialsummon: new URL("../../sound/specialsummon.wav", import.meta.url).href,
  activate: new URL("../../sound/activate.wav", import.meta.url).href,
  addcounter: new URL("../../sound/addcounter.wav", import.meta.url).href,
  coinflip: new URL("../../sound/coinflip.wav", import.meta.url).href,
  gainlp: new URL("../../sound/gainlp.wav", import.meta.url).href,
  draw: new URL("../../sound/draw.wav", import.meta.url).href,
  equip: new URL("../../sound/equip.wav", import.meta.url).href,
  destroyed: new URL("../../sound/destroyed.wav", import.meta.url).href,
  set: new URL("../../sound/set.wav", import.meta.url).href,
  diceroll: new URL("../../sound/diceroll.wav", import.meta.url).href,
  phase: new URL("../../sound/phase.wav", import.meta.url).href,
  nextturn: new URL("../../sound/nextturn.wav", import.meta.url).href,
  damage: new URL("../../sound/damage.wav", import.meta.url).href,
  deck: new URL("../../sound/deck.ogg", import.meta.url).href,
};

// ── On/off setting (saved per browser) ──

const KEY = "wingspan-sound";
let enabled = localStorage.getItem(KEY) !== "off";
const listeners = new Set<() => void>();

export function setSoundEnabled(on: boolean) {
  enabled = on;
  localStorage.setItem(KEY, on ? "on" : "off");
  listeners.forEach((l) => l());
}
export function useSoundEnabled(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => enabled,
  );
}

// ── Playback ──

const cache = new Map<SoundName, HTMLAudioElement>();
const VOLUME = 0.5;

/** Play a sound; `times` overlapping copies start a moment apart (e.g. a handful of dice). */
export function playSound(name: SoundName, times = 1) {
  if (!enabled) return;
  let base = cache.get(name);
  if (!base) {
    base = new Audio(FILES[name]);
    base.preload = "auto";
    cache.set(name, base);
  }
  for (let i = 0; i < times; i++) {
    const a = base.cloneNode() as HTMLAudioElement;
    a.volume = VOLUME;
    const start = () => void a.play().catch(() => undefined); // blocked until the page has been clicked once
    if (i === 0) start();
    else setTimeout(start, i * 70);
  }
}

const isAt = (ids: string[], prefix: string) => ids.some((id) => id.startsWith(prefix));
/** Row of a hummingbird-track anchor ("track:player:group:row"). */
const trackRow = (ids: string[]) => Number(ids[0]?.split(":")[3]);

/**
 * The sound for an animation event: explicit cues from the engine, plus sounds that follow from what moves where
 * (food, eggs, track tokens, drawing, discarding, hummingbirds arriving/leaving and the action cube stepping).
 */
export function soundFor(ev: GameEvent): { name: SoundName; times?: number } | null {
  switch (ev.t) {
    case "sound":
      return { name: ev.name, times: ev.times };
    case "food":
      if (isAt(ev.to, "slot:")) return { name: "coinflip" }; // cached on a bird
      if (isAt(ev.to, "supply:")) return { name: "gainlp" }; // gained, from anywhere
      return { name: "damage" }; // spent / discarded
    case "egg":
      if (isAt(ev.to, "slot:")) return { name: "equip" }; // laid
      return { name: "damage" }; // removed
    case "token":
      return trackRow(ev.to) > trackRow(ev.from) ? { name: "addcounter" } : null;
    case "cube":
      // An action cube moving a space (not the cubes placed on the round-goal board).
      return isAt(ev.to, "goal:") ? null : { name: "phase" };
    case "card":
      if (ev.kind === "hummingbird") {
        if (isAt(ev.to, "hb:")) return { name: "equip" };
        if (isAt(ev.from, "hb:")) return { name: "destroyed" };
        return null;
      }
      if (isAt(ev.to, "discard") || isAt(ev.to, "bonusDiscard")) return { name: "damage" };
      if (isAt(ev.to, "hand:") && (isAt(ev.from, "deck") || isAt(ev.from, "tray") || isAt(ev.from, "bonusDeck"))) return { name: "draw" };
      return null;
    default:
      return null;
  }
}
