import { useEffect, useRef } from "react";
import type { Player } from "../types";

/** Game log for the side panel: fills the space it's given and sticks to the newest line. */
export function LogPanel({ log, players }: { log: { text: string; player?: number }[]; players: Player[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = log.slice(-400);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [log.length]);
  return (
    <div className="absolute inset-0 flex flex-col rounded-xl border border-white/15" style={{ background: "rgba(5,30,22,0.92)" }}>
      <div className="px-3 py-1.5 text-white/60 text-xs uppercase tracking-wide border-b border-white/10">Game log</div>
      <div ref={ref} className="flex-1 min-h-0 px-3 py-1 text-[0.8rem] leading-snug overflow-y-auto">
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
