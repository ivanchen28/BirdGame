import { useLayoutEffect, useRef, useState } from "react";
import { getBird, getBonus, getHummingbird, resolvePlayedBird } from "../cardLookup";
import { ActionCube } from "../components/ActionCube";
import { BirdCardDisplay } from "../components/BirdCardDisplay";
import { BonusCardDisplay } from "../components/BonusCardDisplay";
import { HummingbirdCardDisplay } from "../components/HummingbirdCardDisplay";
import { PlayedBirdCardDisplay } from "../components/PlayedBirdCardDisplay";
import type { GameState } from "../engine/types";
import firstPlayerIcon from "../../assets/icons/first_player.webp";
import { foodUrl, iconUrl } from "../icons";
import { FoodTypes, HabitatTypes, type HabitatType, type Player } from "../types";
import { anchor } from "./anchors";
import { LogPanel } from "./LogPanel";

const FONT = { fontFamily: "CardenioModernBold, SiliciStrong, sans-serif" };
const birdBackUrl = new URL("../../assets/cards/backgrounds/bird-background.jpg", import.meta.url).href;
const bonusBackUrl = new URL("../../assets/cards/backgrounds/bonus-background.jpg", import.meta.url).href;

export const SIDE_PANEL_WIDTH = "21rem";

/** A card the pointer is over, shown large in the panel. */
export type HoverCard = {
  kind: "bird" | "bonus" | "hummingbird";
  id: number;
  /** Set when the card is a bird on someone's board. */
  played?: { p: number; habitat: HabitatType; index: number };
};

function eggsOnBoard(p: Player) {
  return HabitatTypes.reduce((t, h) => t + p.habitats[h].birds.reduce((s, b) => s + b.eggsLaid, 0), 0);
}

function PlayerSummary({
  player,
  index,
  state,
  viewing,
  isMe,
  deciding,
  onView,
}: {
  player: Player;
  index: number;
  state: GameState;
  viewing: boolean;
  isMe: boolean;
  deciding: boolean;
  onView: () => void;
}) {
  const active = state.phase === "playing" && state.activePlayer === index;
  return (
    <div
      {...anchor(`ptab:${index}`)}
      onClick={onView}
      title={`Show ${player.name}'s board`}
      className={`relative rounded-lg px-2.5 py-2 cursor-pointer transition-colors border-2 ${viewing ? "bg-white/10" : "bg-black/25 hover:bg-white/5"}`}
      style={{
        borderColor: viewing ? player.cubeColor : "rgba(255,255,255,0.08)",
        boxShadow: active ? "0 0 0 2px rgba(250,204,21,0.9), 0 0 14px rgba(250,204,21,0.45)" : undefined,
      }}
    >
      <div className="flex items-center gap-2">
        <ActionCube color={player.cubeColor} size={16} />
        <span className="font-bold truncate text-lg leading-tight" style={{ ...FONT, color: player.cubeColor }}>
          {player.name}
        </span>
        {isMe && <span className="text-white/50 text-[10px] uppercase">you</span>}
        {state.firstPlayer === index && <img src={firstPlayerIcon} className="h-5" title="First player this round" />}
        <div className="ml-auto flex items-center gap-1.5">
          {viewing && <span className="text-[10px] uppercase tracking-wide text-white/60">viewing</span>}
          {active && (
            <span className="flex items-center gap-1 rounded-full bg-yellow-400 text-emerald-950 text-[10px] font-bold uppercase px-1.5 py-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-950 animate-pulse" />
              turn
            </span>
          )}
          {!active && deciding && <span className="text-[10px] text-yellow-300/80 animate-pulse">deciding…</span>}
        </div>
      </div>
      <div className="flex items-center gap-2 mt-1.5">
        {FoodTypes.map((f) => (
          <span key={f} className={`flex items-center gap-0.5 ${player.food[f] ? "" : "opacity-35"}`}>
            <img src={foodUrl(f)} alt={f} className="h-4" />
            <span className="text-white text-xs">{player.food[f]}</span>
          </span>
        ))}
      </div>
      <div className="flex items-center gap-3 mt-1.5 text-white text-xs">
        <span className="flex items-center gap-1" title="Bird cards in hand">
          <img src={birdBackUrl} className="h-5 w-[13px] object-cover rounded-sm" />
          {player.birdHand.length}
        </span>
        <span className="flex items-center gap-1" title="Bonus cards">
          <img src={bonusBackUrl} className="h-5 w-[13px] object-cover rounded-sm" />
          {player.bonusHand.length}
        </span>
        <span className="flex items-center gap-1" title="Eggs on birds">
          <img src={iconUrl("egg")} className="h-4" />
          {eggsOnBoard(player)}
        </span>
        <span className="flex items-center gap-1 ml-auto text-white/60" title="Actions left this round">
          <ActionCube color={player.cubeColor} size={12} />
          {player.actionCubes} left
        </span>
      </div>
    </div>
  );
}

/** The size cards are normally drawn at on the table; the preview is this exact card, scaled up. */
const BASE_HEIGHT = 225.5;
const CARD_RATIO = 0.655;

function CardPreview({ card, state }: { card: HoverCard; state: GameState }) {
  const ref = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(430);
  // Largest card that fits the space below the summaries (all card kinds share the same shape).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => setH(Math.max(160, Math.min(560, el.clientHeight - 20, (el.clientWidth - 20) / CARD_RATIO)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = h / BASE_HEIGHT;
  const onBoard = card.played && state.players[card.played.p]?.habitats[card.played.habitat].birds[card.played.index];
  const content =
    onBoard && onBoard.id === card.id ? (
      <PlayedBirdCardDisplay bird={resolvePlayedBird(onBoard)} cardHeight={BASE_HEIGHT} />
    ) : card.kind === "bird" ? (
      <BirdCardDisplay bird={getBird(card.id)} cardHeight={BASE_HEIGHT} />
    ) : card.kind === "bonus" ? (
      <BonusCardDisplay card={getBonus(card.id)} cardHeight={BASE_HEIGHT} />
    ) : (
      <HummingbirdCardDisplay card={getHummingbird(card.id)} cardHeight={BASE_HEIGHT} />
    );
  return (
    <div
      ref={ref}
      data-preview
      className="absolute inset-0 z-10 flex items-start justify-center pt-2.5 rounded-xl"
      style={{ background: "rgba(5,30,22,0.97)" }}
    >
      <div style={{ width: BASE_HEIGHT * CARD_RATIO * scale, height: h }}>
        <div
          style={{
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            width: BASE_HEIGHT * CARD_RATIO,
          }}
        >
          {content}
        </div>
      </div>
    </div>
  );
}

/** Right-hand column: game controls, a summary of every player, and the log (or a card preview). */
export function SidePanel({
  state,
  myIndex,
  viewing,
  onView,
  deciding,
  log,
  hover,
  controls,
}: {
  state: GameState;
  myIndex: number | null;
  viewing: number;
  onView: (i: number) => void;
  deciding: number[];
  log: { text: string; player?: number }[];
  hover: HoverCard | null;
  controls: React.ReactNode;
}) {
  return (
    <div
      className="shrink-0 flex flex-col gap-2 p-2 border-l border-white/10 min-h-0"
      style={{ width: SIDE_PANEL_WIDTH, background: "rgba(0,0,0,0.18)" }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-3 px-1 text-xs text-white/60 flex-wrap">
        <span className="text-white/90 text-sm" style={FONT}>
          {state.phase === "ended" ? "Game over" : state.phase === "setup" ? "Setting up" : `Round ${state.round + 1} of 4`}
        </span>
        {controls}
      </div>
      <div className="flex flex-col gap-1.5 shrink-0 overflow-y-auto max-h-[50%]">
        {state.players.map((p, i) => (
          <PlayerSummary
            key={i}
            player={p}
            index={i}
            state={state}
            viewing={viewing === i}
            isMe={myIndex === i}
            deciding={deciding.includes(i)}
            onView={() => onView(i)}
          />
        ))}
      </div>
      <div className="relative flex-1 min-h-0">
        <LogPanel log={log} players={state.players} />
        {hover && <CardPreview card={hover} state={state} />}
      </div>
    </div>
  );
}
