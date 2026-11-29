import { useState } from "react";
import { getBird, getBonus, getHummingbird } from "../cardLookup";
import { BirdCardDisplay } from "../components/BirdCardDisplay";
import { BonusCardDisplay } from "../components/BonusCardDisplay";
import { HummingbirdCardDisplay } from "../components/HummingbirdCardDisplay";
import type { Answer, Prompt } from "../engine/types";

const FONT = { fontFamily: "CardenioModernBold, SiliciStrong, sans-serif" };

/** Answers a "cards" prompt: pick between min and max cards from a set. */
export function CardPickModal({
  prompt,
  onSubmit,
}: {
  prompt: Extract<Prompt, { kind: "cards" }>;
  onSubmit: (a: Answer) => void;
}) {
  const [picked, setPicked] = useState<number[]>([]);
  const single = prompt.max === 1 && prompt.min === 1;

  const toggle = (id: number) => {
    if (single) return onSubmit([id]);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < prompt.max ? [...p, id] : p));
  };
  const totalWingspan = picked.reduce((t, id) => t + (Number(getBird(id).Wingspan) || 0), 0);
  const withinLimit = prompt.maxTotalWingspan == null || totalWingspan < prompt.maxTotalWingspan;
  const ok = picked.length >= prompt.min && picked.length <= prompt.max && withinLimit;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center overflow-auto py-6" onClick={(e) => e.stopPropagation()}>
      <div className="bg-emerald-950/95 border border-yellow-400/40 rounded-2xl p-6 flex flex-col gap-4 max-w-[1200px]" style={FONT}>
        <div className="text-yellow-300 text-xl">{prompt.text}</div>
        <div className="text-white/60 text-sm -mt-3">
          {single ? "Click a card" : `Choose ${prompt.min === prompt.max ? prompt.min : `${prompt.min}–${prompt.max}`} (${picked.length} selected)`}
          {prompt.maxTotalWingspan != null && (
            <span className={withinLimit ? "text-white/60" : "text-red-400"}>
              {" "}
              · total wingspan {totalWingspan}cm (must be under {prompt.maxTotalWingspan}cm)
            </span>
          )}
        </div>
        <div className="flex gap-3 flex-wrap justify-center">
          {prompt.cards.map((id) => {
            const on = picked.includes(id);
            return (
              <div
                key={id}
                onClick={() => toggle(id)}
                className={`cursor-pointer rounded-lg transition-all hover:scale-[1.03] ${on ? "ring-4 ring-yellow-400" : "ring-1 ring-white/20"}`}
              >
                {prompt.cardKind === "bird" ? (
                  id >= 2000 ? (
                    <HummingbirdCardDisplay card={getHummingbird(id)} cardHeight={180} />
                  ) : (
                    <BirdCardDisplay bird={getBird(id)} cardHeight={230} />
                  )
                ) : prompt.cardKind === "bonus" ? (
                  <BonusCardDisplay card={getBonus(id)} cardHeight={210} />
                ) : (
                  <HummingbirdCardDisplay card={getHummingbird(id)} cardHeight={180} />
                )}
              </div>
            );
          })}
        </div>
        {!single && (
          <div className="flex gap-3 justify-end">
            {prompt.min === 0 && (
              <button onClick={() => onSubmit([])} className="px-4 py-2 rounded-lg bg-white/10 text-white/80 hover:bg-white/20 cursor-pointer">
                None
              </button>
            )}
            <button
              disabled={!ok}
              onClick={() => onSubmit(picked)}
              className="px-5 py-2 rounded-lg bg-yellow-400 text-emerald-950 disabled:opacity-40 cursor-pointer disabled:cursor-default"
            >
              Confirm
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
