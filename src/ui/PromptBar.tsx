import { getBird } from "../cardLookup";
import { randomAnswer } from "../engine/bot";
import { ACTION_LABEL } from "../engine/rules";
import type { Answer, GameState, Prompt } from "../engine/types";
import { foodUrl, habitatUrl, hummingbirdUrl } from "../icons";
import { type HabitatType } from "../types";
import { PaymentPicker } from "./PaymentPicker";

const FONT = { fontFamily: "CardenioModernBold, SiliciStrong, sans-serif" };

/** The prompt bar always has this height so the board below never shifts. */
export const PROMPT_BAR_HEIGHT = 60;

function Btn({
  children,
  onClick,
  tone = "default",
  title,
}: {
  children: React.ReactNode;
  onClick: () => void;
  tone?: "default" | "primary" | "muted";
  title?: string;
}) {
  const cls =
    tone === "primary"
      ? "bg-yellow-400 text-emerald-950 hover:bg-yellow-300"
      : tone === "muted"
        ? "bg-white/10 text-white/80 hover:bg-white/20"
        : "bg-emerald-700 text-white hover:bg-emerald-600 border border-emerald-400/60";
  return (
    <button
      title={title}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`px-3 py-1.5 rounded-lg text-sm font-bold cursor-pointer transition-colors flex items-center gap-1.5 ${cls}`}
      style={FONT}
    >
      {children}
    </button>
  );
}


const ACTION_NAMES: Record<string, string> = { playBird: "Play a bird", ...ACTION_LABEL };

/** Extra buttons for prompts that are easier answered from the bar than from the board. */
function PromptButtons({ prompt, send, state }: { prompt: Prompt; send: (a: Answer) => void; state: GameState }) {
  switch (prompt.kind) {
    case "action":
      return (
        <>
          {prompt.options.map((o) => (
            <Btn key={o} onClick={() => send(o)}>
              {o === "playBird" ? (
                <img src={habitatUrl("play_a_bird")} className="h-4" />
              ) : (
                <img src={habitatUrl(o)} className="h-4" />
              )}
              {ACTION_NAMES[o]}
            </Btn>
          ))}
        </>
      );
    case "choice":
      return (
        <>
          {prompt.options.map((o) => (
            <Btn key={o.value} tone={o.value === "skip" ? "muted" : "default"} onClick={() => send(o.value)}>
              {o.label}
            </Btn>
          ))}
        </>
      );
    case "food":
      return (
        <>
          {prompt.options.map((f) => (
            <Btn key={f} onClick={() => send(f)} title={f}>
              <img src={foodUrl(f)} className="h-5" />
            </Btn>
          ))}
        </>
      );
    case "payment":
      return <PaymentPicker key={prompt.id} prompt={prompt} onSubmit={send} />;
    case "habitat":
    case "hbHabitat":
      return (
        <>
          {prompt.options.map((h: HabitatType) => (
            <Btn key={h} onClick={() => send(h)}>
              <img src={habitatUrl(h)} className="h-4" />
              {h}
            </Btn>
          ))}
        </>
      );
    case "group":
      return (
        <>
          {prompt.options.map((g) => (
            <Btn key={g} onClick={() => send(g)} title={g}>
              <img src={hummingbirdUrl(g)} className="h-5" />
              {g}
            </Btn>
          ))}
        </>
      );
    case "draw":
      return prompt.options.includes("deck") ? <Btn onClick={() => send("deck")}>Draw from deck</Btn> : null;
    case "garden":
      return prompt.options.includes("deck") ? <Btn onClick={() => send("deck")}>Draw from hummingbird deck</Btn> : null;
    case "feeder":
      return prompt.canReroll ? <Btn onClick={() => send("reroll")}>Reroll feeder</Btn> : null;
    case "player":
      return (
        <>
          {prompt.options.map((pi) => (
            <Btn key={pi} onClick={() => send(pi)}>
              <span style={{ color: state.players[pi].cubeColor }}>■</span>
              {state.players[pi].name}
            </Btn>
          ))}
        </>
      );
    case "die":
      return (
        <>
          {prompt.options.map((id) => {
            const die = [...state.feederDice, ...state.takenDice].find((d) => d.id === id);
            return (
              <Btn key={id} onClick={() => send(id)}>
                Die {id + 1}: {die?.currentFace}
              </Btn>
            );
          })}
        </>
      );
    default:
      return null;
  }
}

function hint(prompt: Prompt): string | null {
  switch (prompt.kind) {
    case "action":
      return "or click a row on your board";
    case "handBird":
      return "Click a highlighted card in your hand";
    case "handCard":
      return "Click a card in your hand";
    case "habitat":
      return `Click a highlighted space for ${getBird(prompt.birdId)["Common name"]}`;
    case "boardBird":
      return "Click a highlighted bird";
    case "player":
      return "Choose a player";
    case "cards":
      return "Choose in the card window";
    case "die":
      return "Click a die in the birdfeeder";
    case "feeder":
      return "Click a die (for split dice, click the half you want)";
    case "draw":
      return "Click a tray card, or draw from the deck";
    case "garden":
      return prompt.mode === "attract" ? "Click a hummingbird in the garden" : "Click a garden space";
    case "hbHabitat":
      return "or click a hummingbird space on your board";
    case "group":
      return "or click a token on your track";
    default:
      return null;
  }
}

export function PromptBar({
  prompt,
  state,
  waitingText,
  onAnswer,
  canUndo,
  onUndo,
  speed,
  onSpeed,
}: {
  prompt: Prompt | null;
  state: GameState;
  waitingText: string | null;
  onAnswer: (prompt: Prompt, a: Answer) => void;
  canUndo: boolean;
  onUndo: () => void;
  speed: number;
  onSpeed: (s: number) => void;
}) {
  const send = (a: Answer) => prompt && onAnswer(prompt, a);
  return (
    <div
      className="relative shrink-0 z-40 w-full flex items-center gap-3 px-4 border-b border-yellow-400/40 overflow-hidden"
      style={{ height: PROMPT_BAR_HEIGHT, background: "linear-gradient(180deg, rgba(6,40,30,0.97), rgba(6,40,30,0.9))" }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex flex-col justify-center min-w-[220px] max-w-[42%] shrink-0">
        {prompt ? (
          <>
            <span className="text-yellow-300 text-lg leading-tight truncate" style={FONT} title={prompt.text}>
              {prompt.text}
            </span>
            {hint(prompt) && <span className="text-white/60 text-xs truncate">{hint(prompt)}</span>}
          </>
        ) : (
          <span className="text-white/80 text-lg truncate" style={FONT} title={waitingText ?? undefined}>
            {waitingText ?? ""}
          </span>
        )}
      </div>
      {prompt && (
        <div className="flex flex-nowrap items-center gap-2 min-w-0 overflow-x-auto py-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          <PromptButtons prompt={prompt} send={send} state={state} />
          {prompt.optional && (
            <Btn tone="muted" onClick={() => send(null)}>
              {prompt.skipLabel ?? "Done"}
            </Btn>
          )}
        </div>
      )}
      <div className="ml-auto flex items-center gap-2 shrink-0">
        {canUndo && (
          <Btn tone="muted" onClick={onUndo} title="Undo your last choice">
            ↶ Undo
          </Btn>
        )}
        {prompt && (
          <Btn
            tone="muted"
            title="Pick a random legal answer (for testing)"
            onClick={() => send(randomAnswer(prompt, state))}
          >
            🎲
          </Btn>
        )}
        <label className="text-white/50 text-xs flex items-center gap-1" title="Animation speed">
          Speed
          <select
            value={speed}
            onChange={(e) => onSpeed(Number(e.target.value))}
            className="bg-black/40 text-white rounded px-1 py-0.5 text-xs"
          >
            <option value={0.6}>Slow</option>
            <option value={1}>Normal</option>
            <option value={1.8}>Fast</option>
            <option value={100}>Off</option>
          </select>
        </label>
      </div>
    </div>
  );
}
