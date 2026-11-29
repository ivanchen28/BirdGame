import { ArrowPathIcon } from "@heroicons/react/24/solid";
import { useEffect, useRef, useState } from "react";
import feederBg from "../../assets/birdfeeder-background.png";
import type { FeederPick } from "../engine/types";
import { DIE_FACE_FOODS } from "../engine/rules";
import type { Die, FoodType } from "../types";
import { anchor } from "../ui/anchors";
import { DieDisplay } from "./DieDisplay";

const DIE_SIZE = 36;
const DICE_COUNT = 5;

/** Cosmetic only: where dice sit inside the feeder. */
function scatteredPositions(count: number, width: number, height: number, dieSize: number): { x: number; y: number }[] {
  const pad = 8;
  const minDist = dieSize + 6;
  const maxX = width - dieSize - pad * 2;
  const maxY = height - dieSize - pad * 2;
  for (let retry = 0; retry < 50; retry++) {
    const positions: { x: number; y: number }[] = [];
    let failed = false;
    for (let i = 0; i < count && !failed; i++) {
      let placed = false;
      for (let attempt = 0; attempt < 500; attempt++) {
        const x = pad + Math.random() * maxX;
        const y = pad + Math.random() * maxY;
        if (!positions.some((p) => Math.hypot(p.x - x, p.y - y) < minDist)) {
          positions.push({ x, y });
          placed = true;
          break;
        }
      }
      if (!placed) failed = true;
    }
    if (!failed) return positions;
  }
  const cols = Math.ceil(Math.sqrt(count));
  return Array.from({ length: count }, (_, i) => ({
    x: pad + (i % cols) * (maxX / cols),
    y: pad + Math.floor(i / cols) * (maxY / Math.ceil(count / cols)),
  }));
}

interface BirdFeederProps {
  dice: Die[];
  takenDice: Die[];
  /** Increments on every full reroll (drives the roll animation). */
  rolls: number;
  size?: number;
  /** Legal picks when it's your turn to take food. */
  picks?: FeederPick[];
  onPick?: (pick: FeederPick) => void;
  canReroll?: boolean;
  onReroll?: () => void;
}

export function BirdFeeder({ dice, takenDice, rolls, size = 186, picks, onPick, canReroll, onReroll }: BirdFeederProps) {
  const height = size;
  const [positions, setPositions] = useState(() => {
    const pos = scatteredPositions(DICE_COUNT, size, height, DIE_SIZE);
    return new Map(Array.from({ length: DICE_COUNT }, (_, i) => [i, pos[i]]));
  });
  const [rolling, setRolling] = useState(false);
  const [landed, setLanded] = useState(true);
  const [tick, setTick] = useState(0);
  const origin = useRef({ x: 0, y: 0 });
  const lastRolls = useRef(rolls);

  // Play the roll animation whenever the feeder is rerolled.
  useEffect(() => {
    if (rolls === lastRolls.current) return;
    lastRolls.current = rolls;
    const corners = [
      { x: -DIE_SIZE, y: -DIE_SIZE },
      { x: size + DIE_SIZE, y: -DIE_SIZE },
      { x: -DIE_SIZE, y: height + DIE_SIZE },
      { x: size + DIE_SIZE, y: height + DIE_SIZE },
    ];
    origin.current = corners[Math.floor(Math.random() * corners.length)];
    const pos = scatteredPositions(DICE_COUNT, size, height, DIE_SIZE);
    setPositions(new Map(Array.from({ length: DICE_COUNT }, (_, i) => [i, pos[i]])));
    setRolling(true);
    setLanded(false);
    requestAnimationFrame(() => requestAnimationFrame(() => setLanded(true)));
    let t = 0;
    const timer = setInterval(() => setTick(++t), 60);
    const done = setTimeout(() => {
      clearInterval(timer);
      setRolling(false);
      setTick(0);
    }, 600);
    return () => {
      clearInterval(timer);
      clearTimeout(done);
    };
  }, [rolls, size, height]);

  const picksFor = (dieId: number) => picks?.filter((p) => p.die === dieId) ?? [];

  const handleDieClick = (die: Die, e: React.MouseEvent) => {
    const options = picksFor(die.id);
    if (!onPick || options.length === 0) return;
    e.stopPropagation();
    if (options.length === 1) return onPick(options[0]);
    // Dual face: top-left half picks the first food, bottom-right the second.
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const foods = DIE_FACE_FOODS[die.currentFace];
    const food: FoodType = x + y < rect.width ? foods[0] : foods[1];
    onPick(options.find((o) => o.food === food) ?? options[0]);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex flex-wrap gap-2 justify-center items-center" style={{ maxWidth: size, height: 44 }}>
        {takenDice.map((die) => {
          const clickable = !!onPick && picksFor(die.id).length > 0;
          return (
            <div
              key={`taken-${die.id}`}
              {...anchor(`die:${die.id}`)}
              className={clickable ? "rounded-lg ring-2 ring-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.7)] cursor-pointer" : "opacity-60"}
              onClick={clickable ? (e) => handleDieClick(die, e) : undefined}
              title={clickable ? "Choose this die" : "Outside the birdfeeder"}
            >
              <DieDisplay face={die.currentFace} size={DIE_SIZE} isNectar={die.isNectar} />
            </div>
          );
        })}
      </div>
      <div
        {...anchor("feeder")}
        className="relative"
        style={{
          width: size,
          height,
          borderRadius: 16,
          backgroundImage: `url(${feederBg})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          border: "2px solid rgba(255,255,255,0.12)",
          boxShadow: "inset 0 2px 8px rgba(0,0,0,0.3)",
          overflow: rolling ? "visible" : "hidden",
        }}
      >
        {dice.map((die, idx) => {
          const finalPos = positions.get(die.id) ?? { x: 0, y: 0 };
          const pos = rolling && !landed ? origin.current : finalPos;
          const face = rolling ? die.possibleFaces[(tick + die.id) % die.possibleFaces.length] : die.currentFace;
          const clickable = !rolling && picksFor(die.id).length > 0;
          return (
            <div
              key={die.id}
              {...anchor(`die:${die.id}`)}
              className={`absolute rounded-lg ${clickable ? "ring-2 ring-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.7)]" : ""}`}
              style={{
                left: pos.x,
                top: pos.y,
                transition:
                  rolling && landed
                    ? `left 0.35s cubic-bezier(0.34,1.56,0.64,1) ${idx * 0.06}s, top 0.35s cubic-bezier(0.34,1.56,0.64,1) ${idx * 0.06}s`
                    : "none",
              }}
              onClick={clickable ? (e) => handleDieClick(die, e) : undefined}
              title={clickable && DIE_FACE_FOODS[die.currentFace].length > 1 ? "Click the half you want" : undefined}
            >
              <DieDisplay face={face} size={DIE_SIZE} isNectar={die.isNectar} onClick={clickable ? () => {} : undefined} />
            </div>
          );
        })}
        {dice.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-white/30 text-sm font-semibold">Empty</div>
        )}
        {canReroll && onReroll && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onReroll();
            }}
            className="absolute top-1.5 right-1.5 p-1 rounded-md cursor-pointer ring-2 ring-yellow-400 hover:bg-white/20"
            style={{ background: "rgba(0,0,0,0.5)" }}
            title="All dice show the same face — reroll the feeder"
          >
            <ArrowPathIcon className="h-4 w-4 text-white" />
          </button>
        )}
      </div>
    </div>
  );
}
