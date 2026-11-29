import { useState } from "react";
import { getBird, getBonus } from "../cardLookup";
import { BirdCardDisplay } from "../components/BirdCardDisplay";
import { BonusCardDisplay } from "../components/BonusCardDisplay";
import type { Answer, Prompt } from "../engine/types";
import { foodUrl } from "../icons";
import { FoodTypes, type FoodSupply, type FoodType } from "../types";

const FONT = { fontFamily: "CardenioModernBold, SiliciStrong, sans-serif" };

export function SetupModal({
  prompt,
  food,
  onSubmit,
  waiting,
  onRandom,
}: {
  onRandom?: () => void;
  prompt: Extract<Prompt, { kind: "setup" }> | null;
  food: FoodSupply;
  onSubmit: (a: Answer) => void;
  /** Names still choosing (shown after you've submitted). */
  waiting: string[];
}) {
  const [birds, setBirds] = useState<number[]>(prompt ? [...prompt.birds] : []);
  const [bonus, setBonus] = useState<number | null>(prompt?.bonus[0] ?? null);
  const [discard, setDiscard] = useState<FoodType[]>([]);

  if (!prompt) {
    return (
      <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center">
        <div className="bg-emerald-950/95 border border-white/20 rounded-2xl px-10 py-8 text-white text-center" style={FONT}>
          <div className="text-2xl mb-2">Waiting for the other players…</div>
          <div className="text-white/60">{waiting.join(", ")} still choosing their starting hand</div>
        </div>
      </div>
    );
  }

  const remaining = { ...food };
  for (const f of discard) remaining[f]--;
  const need = birds.length;
  const ready = bonus != null && discard.length === need;

  const toggleBird = (id: number) => {
    setBirds((b) => {
      const next = b.includes(id) ? b.filter((x) => x !== id) : [...b, id];
      setDiscard((d) => d.slice(0, next.length));
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center overflow-auto py-6">
      <div className="bg-emerald-950/95 border border-white/20 rounded-2xl p-6 flex flex-col gap-5 max-w-[1100px]" style={FONT}>
        <div className="text-yellow-300 text-2xl">Choose your starting hand</div>
        <div className="text-white/70 text-sm -mt-3">
          Keep any of your 5 birds — discard 1 food for each bird you keep (your nectar is always kept). Keep 1 of your 2 bonus cards.
        </div>

        <div className="flex gap-3 flex-wrap">
          {prompt.birds.map((id) => {
            const kept = birds.includes(id);
            return (
              <div
                key={id}
                onClick={() => toggleBird(id)}
                className={`relative cursor-pointer rounded-lg transition-all ${kept ? "ring-4 ring-yellow-400" : "opacity-40 grayscale"}`}
              >
                <BirdCardDisplay bird={getBird(id)} cardHeight={230} />
                <div className="absolute bottom-1 left-1/2 -translate-x-1/2 bg-black/70 text-white text-xs px-2 py-0.5 rounded">
                  {kept ? "Keep" : "Discard"}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex gap-8 items-start">
          <div className="flex flex-col gap-2">
            <div className="text-white">Bonus card (keep 1)</div>
            <div className="flex gap-3">
              {prompt.bonus.map((id) => (
                <div
                  key={id}
                  onClick={() => setBonus(id)}
                  className={`cursor-pointer rounded-lg transition-all ${bonus === id ? "ring-4 ring-yellow-400" : "opacity-40"}`}
                >
                  <BonusCardDisplay card={getBonus(id)} cardHeight={200} />
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="text-white">
              Discard {need} food <span className="text-white/50">({discard.length}/{need} chosen)</span>
            </div>
            <div className="flex gap-2">
              {FoodTypes.filter((f) => f !== "nectar").map((f) => (
                <button
                  key={f}
                  disabled={remaining[f] <= 0 || discard.length >= need}
                  onClick={() => setDiscard((d) => [...d, f])}
                  className="flex flex-col items-center gap-1 rounded-lg p-2 bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer disabled:cursor-default"
                >
                  <img src={foodUrl(f)} className="h-8" />
                  <span className="text-white text-xs">{remaining[f]}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-1 min-h-[2rem] items-center">
              {discard.map((f, i) => (
                <img
                  key={i}
                  src={foodUrl(f)}
                  className="h-7 cursor-pointer opacity-80 hover:opacity-100"
                  title="Click to put back"
                  onClick={() => setDiscard((d) => d.filter((_, j) => j !== i))}
                />
              ))}
            </div>
          </div>
        </div>

        {onRandom && (
          <button onClick={onRandom} title="Pick randomly (testing)" className="self-end -mb-12 mr-64 px-3 py-2 rounded-lg bg-white/10 text-white cursor-pointer">
            🎲
          </button>
        )}
        <button
          disabled={!ready}
          onClick={() => bonus != null && onSubmit({ birds, bonus, discard })}
          className="self-end px-6 py-3 rounded-xl bg-yellow-400 text-emerald-950 text-lg disabled:opacity-40 cursor-pointer disabled:cursor-default"
        >
          Keep {birds.length} bird{birds.length === 1 ? "" : "s"} & start
        </button>
      </div>
    </div>
  );
}
