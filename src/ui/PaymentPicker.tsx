import { useState } from "react";
import { isValidPayment, type Payment } from "../engine/rules";
import type { Answer, Prompt } from "../engine/types";
import { foodUrl } from "../icons";
import { FoodTypes, type FoodType } from "../types";

const FONT = { fontFamily: "CardenioModernBold, SiliciStrong, sans-serif" };

/**
 * Pay a bird's food cost by clicking food one at a time (from your supply, plus any cached food
 * a power lets you spend). Confirm unlocks once the picked food is a legal way to pay.
 */
export function PaymentPicker({ prompt, onSubmit }: { prompt: Extract<Prompt, { kind: "payment" }>; onSubmit: (a: Answer) => void }) {
  const [picked, setPicked] = useState<Payment>({});
  const cost = { Food: prompt.cost, OrFoodCost: prompt.orCost };
  const count = (f: FoodType) => picked[f] ?? 0;
  const left = (f: FoodType) => prompt.pool[f] - count(f);
  const wildLeft = prompt.wildPool - (picked.wild ?? 0);
  const valid = isValidPayment(cost, prompt.pool, prompt.wildPool, picked);
  const pickedIcons: (FoodType | "wild")[] = [
    ...FoodTypes.flatMap((f) => Array.from({ length: count(f) }, () => f)),
    ...Array.from({ length: picked.wild ?? 0 }, () => "wild" as const),
  ];

  const add = (f: FoodType | "wild") => setPicked((p) => ({ ...p, [f]: (p[f] ?? 0) + 1 }));
  const remove = (f: FoodType | "wild") =>
    setPicked((p) => {
      const next = { ...p, [f]: (p[f] ?? 0) - 1 };
      if (!next[f]) delete next[f];
      return next;
    });

  const submit = () => {
    const clean: Payment = {};
    for (const f of FoodTypes) if (count(f)) clean[f] = count(f);
    if (picked.wild) clean.wild = picked.wild;
    onSubmit(clean as Answer);
  };

  return (
    <div className="flex items-center gap-3" style={FONT} onClick={(e) => e.stopPropagation()}>
      {prompt.cost.length > 0 && (
        <div className="flex items-center gap-1 bg-black/30 rounded-lg px-2 py-1" title={prompt.orCost ? "Pay any one of these" : "Pay all of these"}>
          <span className="text-white/60 text-xs mr-1">Cost</span>
          {prompt.cost.map((f, i) => (
            <span key={i} className="flex items-center">
              {i > 0 && <span className="text-white/60 text-xs mx-0.5">{prompt.orCost ? "/" : "+"}</span>}
              <img src={foodUrl(f)} alt={f} className="h-5" />
            </span>
          ))}
        </div>
      )}
      {prompt.cost.length > 0 && (
        <div className="flex items-center gap-1">
          {FoodTypes.map((f) => (
            <button
              key={f}
              disabled={left(f) <= 0}
              onClick={() => add(f)}
              title={`Add 1 ${f}`}
              className="relative flex items-center gap-0.5 rounded-lg px-1.5 py-1 bg-emerald-700 border border-emerald-400/60 hover:bg-emerald-600 disabled:opacity-25 disabled:cursor-default cursor-pointer"
            >
              <img src={foodUrl(f)} alt={f} className="h-5" />
              <span className="text-white text-xs">{Math.max(0, left(f))}</span>
            </button>
          ))}
          {prompt.wildPool > 0 && (
            <button
              disabled={wildLeft <= 0}
              onClick={() => add("wild")}
              title="Spend cached food as any food"
              className="flex items-center gap-0.5 rounded-lg px-1.5 py-1 bg-yellow-700/70 border border-yellow-300/60 hover:bg-yellow-600/70 disabled:opacity-25 cursor-pointer"
            >
              <img src={foodUrl("wild")} alt="cached" className="h-5" />
              <span className="text-white text-xs">{wildLeft}</span>
            </button>
          )}
        </div>
      )}
      {prompt.cost.length > 0 && (
        <div className="flex items-center gap-0.5 min-w-[90px] bg-black/30 rounded-lg px-2 py-1" title="Click a food to put it back">
          <span className="text-white/60 text-xs mr-1">Paying</span>
          {pickedIcons.length === 0 && <span className="text-white/40 text-xs">—</span>}
          {pickedIcons.map((f, i) => (
            <img key={i} src={foodUrl(f)} alt={f} className="h-5 cursor-pointer hover:opacity-60" onClick={() => remove(f)} />
          ))}
        </div>
      )}
      <button
        disabled={!valid}
        onClick={submit}
        className="px-3 py-1.5 rounded-lg text-sm font-bold bg-yellow-400 text-emerald-950 hover:bg-yellow-300 disabled:opacity-40 disabled:cursor-default cursor-pointer"
      >
        {prompt.cost.length ? "Pay & play" : "Play it"}
      </button>
      {pickedIcons.length > 0 && (
        <button onClick={() => setPicked({})} className="px-2 py-1.5 rounded-lg text-sm bg-white/10 text-white/80 hover:bg-white/20 cursor-pointer">
          Clear
        </button>
      )}
    </div>
  );
}
