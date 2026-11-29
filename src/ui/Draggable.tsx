import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";

/**
 * Movable table pieces. Each piece keeps its normal place in the layout and is shifted by an offset
 * the player sets by dragging its grip. Offsets are saved per browser, so the layout sticks.
 */
type Offset = { x: number; y: number };
const KEY = "wingspan-layout";
let offsets: Record<string, Offset> = load();
const listeners = new Set<() => void>();
let topZ = 10;

function load(): Record<string, Offset> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}
function save(next: Record<string, Offset>) {
  offsets = next;
  localStorage.setItem(KEY, JSON.stringify(offsets));
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Put every piece back where it started. */
export function resetLayout() {
  save({});
}
export function useLayoutChanged() {
  return useSyncExternalStore(subscribe, () => Object.keys(offsets).length > 0);
}

export function Draggable({ id, label, children, className = "" }: { id: string; label: string; children: ReactNode; className?: string }) {
  const saved = useSyncExternalStore(subscribe, () => offsets[id]);
  const [live, setLive] = useState<Offset | null>(null);
  const [z, setZ] = useState<number | undefined>(undefined);
  const start = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const pos = live ?? saved ?? { x: 0, y: 0 };

  const onDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    start.current = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
    document.body.style.userSelect = "none";
    setZ(++topZ);
  };
  const latest = useRef<Offset | null>(null);
  const onMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    latest.current = { x: s.x + e.clientX - s.px, y: s.y + e.clientY - s.py };
    setLive(latest.current);
  };
  const onUp = (e: React.PointerEvent) => {
    if (!start.current) return;
    onMove(e);
    start.current = null;
    document.body.style.userSelect = "";
    if (latest.current) save({ ...offsets, [id]: latest.current });
    latest.current = null;
    setLive(null);
  };

  return (
    <div
      className={`relative group/drag ${className}`}
      style={{ transform: pos.x || pos.y ? `translate(${pos.x}px, ${pos.y}px)` : undefined, zIndex: z }}
    >
      <div
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClick={(e) => e.stopPropagation()}
        title={`Drag to move the ${label}`}
        className={`absolute -top-2 -left-2 z-30 flex items-center justify-center w-5 h-5 rounded-full bg-black/60 border border-white/40 text-white/80 text-[11px] leading-none select-none touch-none transition-opacity ${
          live ? "opacity-100 cursor-grabbing" : "opacity-0 group-hover/drag:opacity-100 cursor-grab"
        }`}
      >
        ⠿
      </div>
      {children}
    </div>
  );
}
