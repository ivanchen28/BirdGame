import { useEffect, useRef, useState } from "react";
import type { Player } from "../types";

/** Floating game log: shows the latest lines, click to expand the full history. */
export function LogPanel({ log, players }: { log: { text: string; player?: number }[]; players: Player[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const shown = open ? log.slice(-300) : log.slice(-4);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [log.length, open]);
  return (
    <div
      className="fixed bottom-3 right-3 z-30 w-80 rounded-xl border border-white/15 shadow-xl"
      style={{ background: "rgba(5,30,22,0.92)" }}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        className="w-full flex items-center justify-between px-3 py-1.5 text-white/60 text-xs uppercase tracking-wide cursor-pointer hover:text-white"
        onClick={() => setOpen((o) => !o)}
      >
        <span>Game log</span>
        <span>{open ? "▾ collapse" : "▴ expand"}</span>
      </button>
      <div ref={ref} className={`px-3 pb-2 text-[0.8rem] leading-snug overflow-y-auto ${open ? "max-h-[55vh]" : "max-h-28"}`}>
        {shown.map((l, i) => (
          <div
            key={log.length - shown.length + i}
            className={`py-0.5 ${l.text.startsWith("──") ? "text-yellow-300/90 mt-1" : "text-white/85"}`}
            style={l.player != null ? { borderLeft: `3px solid ${players[l.player]?.cubeColor}`, paddingLeft: 6 } : undefined}
          >
            {l.text}
          </div>
        ))}
      </div>
    </div>
  );
}
