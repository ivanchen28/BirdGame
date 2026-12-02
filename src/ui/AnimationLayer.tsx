import { useEffect, useRef, useState } from "react";
import { getHummingbird } from "../cardLookup";
import type { EventFrame, GameEvent } from "../engine/types";
import { birdImageUrl, foodUrl, hummingbirdUrl, iconUrl } from "../icons";
import { findAnchor } from "./anchors";
import { playSound, soundFor } from "./sounds";

const birdBackUrl = new URL("../../assets/cards/backgrounds/bird-background.jpg", import.meta.url).href;
const bonusBackUrl = new URL("../../assets/cards/backgrounds/bonus-background.jpg", import.meta.url).href;

const BASE_MS = 300;

/** Duration for one event, shortened when the queue backs up. */
function durationFor(queueLength: number, speed: number): number {
  if (speed >= 50) return 0; // "Off"
  const base = BASE_MS / speed;
  if (queueLength > 40) return 0;
  if (queueLength > 16) return base * 0.4;
  if (queueLength > 6) return base * 0.7;
  return base;
}

function ghostContent(ev: GameEvent): { html: string; w: number; h: number } | null {
  switch (ev.t) {
    case "card": {
      if (ev.kind === "bonus") return { html: img(bonusBackUrl, "border-radius:6px"), w: 56, h: 86 };
      if (ev.kind === "hummingbird") {
        const group = ev.cardId != null ? getHummingbird(ev.cardId).Group : "bee";
        return {
          html: `<div style="width:100%;height:100%;border-radius:6px;background:#fff7ed;border:2px solid #f59e0b;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,0,0,.45)">${img(hummingbirdUrl(group), "width:60%;height:auto")}</div>`,
          w: 46,
          h: 70,
        };
      }
      const src = ev.faceUp && ev.cardId != null ? birdImageUrl(ev.cardId) : birdBackUrl;
      const bg = ev.faceUp ? "background:#fdf6e3;" : "";
      return {
        html: `<div style="width:100%;height:100%;border-radius:6px;overflow:hidden;${bg}box-shadow:0 4px 14px rgba(0,0,0,.45);border:2px solid rgba(255,255,255,.8)">${img(src, "width:100%;height:100%;object-fit:cover")}</div>`,
        w: 60,
        h: 92,
      };
    }
    case "food":
      return { html: img(foodUrl(ev.food), "width:100%;height:100%;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6))"), w: 30, h: 30 };
    case "egg":
      return { html: img(iconUrl("egg"), "width:100%;height:100%;filter:drop-shadow(0 2px 4px rgba(0,0,0,.6))"), w: 26, h: 30 };
    case "cube":
      return {
        html: `<div style="width:100%;height:100%;background:${ev.color};border-radius:4px;border:2px solid rgba(0,0,0,.45);box-shadow:0 3px 8px rgba(0,0,0,.5)"></div>`,
        w: 22,
        h: 22,
      };
    case "token":
      return { html: img(hummingbirdUrl(ev.group), "width:100%;height:100%"), w: 24, h: 24 };
    default:
      return null;
  }
}

function img(src: string, style: string) {
  return `<img src="${src}" style="${style}" draggable="false" />`;
}

function center(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function flyGhost(layer: HTMLElement, ev: GameEvent & { from: string[]; to: string[] }, ms: number): Promise<void> {
  const content = ghostContent(ev);
  const fromEl = findAnchor(ev.from);
  const toEl = findAnchor(ev.to);
  if (!content || (!fromEl && !toEl) || ms === 0) return Promise.resolve();
  // With no on-screen source (e.g. the general supply) the piece pops in at its target;
  // with no target it fades away where it was.
  const a = center((fromEl ?? toEl)!);
  const b = center((toEl ?? fromEl)!);
  const ghost = document.createElement("div");
  ghost.innerHTML = content.html;
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${a.x - content.w / 2}px`,
    top: `${a.y - content.h / 2}px`,
    width: `${content.w}px`,
    height: `${content.h}px`,
    pointerEvents: "none",
    zIndex: "1000",
  });
  layer.appendChild(ghost);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (!fromEl || !toEl) {
    const appear = !fromEl;
    const pop = ghost.animate(
      [
        { transform: `translateY(${appear ? -18 : 0}px) scale(${appear ? 0.4 : 1})`, opacity: appear ? 0 : 1 },
        { transform: `translateY(${appear ? 0 : -18}px) scale(${appear ? 1 : 0.4})`, opacity: appear ? 1 : 0 },
      ],
      { duration: ms * 0.7, easing: "ease-out" },
    );
    return settle(pop, ms * 0.7).then(() => ghost.remove());
  }
  const anim = ghost.animate(
    [
      { transform: "translate(0,0) scale(0.9)", opacity: 0.6 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 24}px) scale(1.12)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1 },
    ],
    { duration: ms, easing: "cubic-bezier(0.33, 0, 0.2, 1)" },
  );
  return settle(anim, ms).then(() => ghost.remove());
}

/** Resolves when the animation ends, or shortly after it should have (background tabs can stall animations). */
function settle(anim: Animation, ms: number): Promise<void> {
  const timeout = new Promise<void>((r) => setTimeout(r, ms + 250));
  return Promise.race([anim.finished.then(() => undefined, () => undefined), timeout]).then(() => {
    try {
      anim.cancel();
    } catch {
      /* already finished */
    }
  });
}

function pulse(ids: string[], ms: number): Promise<void> {
  const el = findAnchor(ids);
  if (!el || ms === 0) return Promise.resolve();
  const anim = el.animate(
    [
      { boxShadow: "0 0 0 0 rgba(250,204,21,0)", filter: "brightness(1)" },
      { boxShadow: "0 0 0 6px rgba(250,204,21,0.85)", filter: "brightness(1.25)", offset: 0.4 },
      { boxShadow: "0 0 0 0 rgba(250,204,21,0)", filter: "brightness(1)" },
    ],
    { duration: ms * 1.2, easing: "ease-out" },
  );
  return settle(anim, ms * 1.2);
}

/**
 * Plays queued event frames one by one: a ghost flies from the source anchor to the target,
 * then the frame's state is shown. Log-only frames apply instantly.
 */
export function AnimationLayer({
  frames,
  onFrameDone,
  speed = 1,
}: {
  frames: EventFrame[];
  onFrameDone: (frame: EventFrame) => void;
  speed?: number;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (busy.current || frames.length === 0 || !layerRef.current) return;
    const frame = frames[0];
    const ev = frame.event;
    const hidden = document.visibilityState === "hidden";
    const ms = hidden ? 0 : durationFor(frames.length, speed);
    busy.current = true;
    // Sounds play with their animation (not when catching up instantly, e.g. a hidden tab or speed "Off").
    const cue = ms > 0 ? soundFor(ev) : null;
    if (cue) playSound(cue.name, cue.times);
    let p: Promise<void>;
    if (ev.t === "log" || ev.t === "sound") p = Promise.resolve();
    else if (ev.t === "pulse") p = pulse(ev.at, ms);
    else if (ev.t === "roll") p = ms === 0 ? Promise.resolve() : new Promise((r) => setTimeout(r, 650 / speed));
    else p = flyGhost(layerRef.current, ev, ms);
    p.then(() => {
      busy.current = false;
      onFrameDone(frame);
      setTick((t) => t + 1);
    });
  }, [frames, onFrameDone, speed, tick]);

  return <div ref={layerRef} className="fixed inset-0 pointer-events-none" style={{ zIndex: 1000 }} />;
}
