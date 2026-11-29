import { Fragment } from "react";
import boardBg from "../../assets/board-background.jpg";
import birdBack from "../../assets/cards/backgrounds/bird-background.jpg";
import { getHummingbird, resolvePlayedBird } from "../cardLookup";
import { foodUrl, habitatUrl, hummingbirdUrl, iconUrl, powerBgUrl } from "../icons";
import type { ActionChoice, BirdRef } from "../engine/types";
import { birdIndexAtColumn, columnOf, slotsUsed } from "../engine/rules";
import { HabitatTypes, type HabitatType, type PlayedBirdCard, type Player } from "../types";
import { anchor } from "../ui/anchors";
import { ActionCube } from "./ActionCube";
import { HummingbirdCardDisplay } from "./HummingbirdCardDisplay";

import { PlayedBirdCardDisplay } from "./PlayedBirdCardDisplay";

const CARD_RATIO = 0.655; // width / height
const HUMMINGBIRD_SCALE = 44 / 57; // hummingbird card is smaller than normal
const EGG_COSTS = [0, 0, 1, 1, 2, 2];
const ROW_END_ICONS: { type: "die" | "egg" | "card" }[] = [{ type: "die" }, { type: "egg" }, { type: "card" }];

const HABITAT_TITLES: Record<HabitatType, string> = {
  forest: "GAIN FOOD",
  grassland: "LAY EGGS",
  wetland: "DRAW CARDS",
};

const RightArrow: React.FC<{ className?: string }> = ({ className = "h-4 w-4 text-white drop-shadow" }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinejoin="miter"
  >
    <path d="M1 7h11v-5l11 10-11 10v-5H1" />
  </svg>
);

const COLUMN_ICON_COUNTS = [1, 2, 2, 2, 3];

const HABITAT_ICON: Record<HabitatType, { src: string; alt: string; extra?: string }> = {
  forest: { src: iconUrl("die"), alt: "die" },
  grassland: { src: iconUrl("egg"), alt: "egg" },
  wetland: { src: birdBack, alt: "card", extra: "rounded-sm" },
};

const BirdSlot: React.FC<{
  habitat: HabitatType;
  column: number;
  anchorId: string;
  bird?: PlayedBirdCard;
  highlighted?: boolean;
  onSlotClick?: () => void;
  actionCube?: { color: string };
  /** Columns covered (2 for sideways birds). */
  span?: number;
  /** An egg placed on this empty slot by a power. */
  slotEgg?: boolean;
  /** Number of goal tiles cached on this bird. */
  goalTiles?: number;
}> = ({ habitat, column, anchorId, bird, highlighted, onSlotClick, actionCube, span = 1, slotEgg, goalTiles }) => {
  const iconCount = COLUMN_ICON_COUNTS[column];
  const icon = HABITAT_ICON[habitat];
  const showReset = (habitat === "forest" || habitat === "wetland") && (column === 1 || column === 3);
  const showTrade = column === 0 || column === 2 || column === 3 || column === 4;
  const tradeCount = habitat === "grassland" && column === 3 ? 2 : 1;

  const cubeOverlay = actionCube && (
    <div
      className="absolute top-1 right-1 pointer-events-none"
      style={{ zIndex: 50 }}
    >
      <ActionCube color={actionCube.color} size={48} />
    </div>
  );

  if (bird) {
    return (
      <div
        className={`relative rounded-lg ${span > 1 ? "flex items-center justify-center bg-black/15 border-2 border-dashed border-white/30" : ""}`}
        style={span > 1 ? { gridColumn: `span ${span}` } : undefined}
        {...anchor(anchorId)}
      >
        <PlayedBirdCardDisplay bird={bird} cardHeight={225.5} highlighted={highlighted} onSlotClick={onSlotClick} />
        {span > 1 && (
          <div className="absolute bottom-1 left-1/2 -translate-x-1/2 text-white/80 text-xs bg-black/50 rounded px-2" style={{ fontFamily: "CardenioModernBold, sans-serif" }}>
            ↔ covers {span} spaces
          </div>
        )}
        {!!goalTiles && (
          <div className="absolute top-1 left-1 text-[10px] bg-yellow-300 text-emerald-950 rounded px-1 font-bold" title="Cached round-goal tile (worth 1 point)">
            Goal tile ×{goalTiles}
          </div>
        )}
        {cubeOverlay}
      </div>
    );
  }

  return (
    <div
      {...anchor(anchorId)}
      className={`relative rounded-lg border-2 bg-black/10 ${
        highlighted ? "border-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.6)] cursor-pointer" : "border-white/40"
      }`}
      style={{ aspectRatio: `${CARD_RATIO}` }}
      onClick={
        highlighted
          ? (e) => {
              e.stopPropagation();
              onSlotClick?.();
            }
          : undefined
      }
    >
      <img
        src={habitatUrl(`${habitat}-glow`)}
        alt={habitat}
        className="absolute left-1/2 -translate-x-1/2 w-[25%] drop-shadow"
        style={{ top: "15%" }}
      />
      {showReset && (
        <div className="absolute inset-x-0 flex items-center justify-center gap-1" style={{ top: "35%" }}>
          <img src={foodUrl("wild-glow")} alt="wild" className="h-4 drop-shadow" />
          <RightArrow />
          <div className="relative">
            {habitat === "wetland" ? (
              <img
                src={birdBack}
                alt="card"
                className="h-4 rounded-sm drop-shadow"
                style={{ aspectRatio: `${CARD_RATIO}` }}
              />
            ) : (
              <img src={iconUrl("die")} alt="die" className="h-4 drop-shadow" />
            )}
            <svg
              className="absolute inset-0 m-auto w-2.5 h-2.5 text-white drop-shadow rotate-90"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M1 4v6h6" />
              <path d="M1 10a11 11 0 1 1 2.18 8" />
            </svg>
          </div>
        </div>
      )}
      <div className="absolute inset-x-0 flex justify-center" style={{ top: "47%" }}>
        <div className="flex flex-wrap justify-center gap-2">
          {Array.from({ length: iconCount }, (_, i) => (
            <img key={i} src={icon.src} alt={icon.alt} className={`h-9 drop-shadow ${icon.extra ?? ""}`} />
          ))}
        </div>
      </div>
      {cubeOverlay}
      {slotEgg && (
        <img
          src={iconUrl("egg")}
          alt="egg on this slot"
          title="An egg on this slot pays 1 egg of the next bird's egg cost here"
          className="absolute top-2 left-2 h-8 drop-shadow-lg"
          style={{ zIndex: 40 }}
        />
      )}
      {showTrade && (
        <>
          <div className="absolute inset-x-4" style={{ top: "70%" }}>
            <hr className="border-white/50 border-t-2" />
          </div>
          <div className="absolute inset-x-0 flex flex-col items-center justify-center gap-2" style={{ top: "75%" }}>
            {Array.from({ length: tradeCount }, (_, t) => (
              <div key={t} className="flex items-center justify-center gap-1">
                {habitat === "forest" && (
                  <>
                    <img
                      src={birdBack}
                      alt="card"
                      className="h-5 rounded-sm drop-shadow"
                      style={{ aspectRatio: `${CARD_RATIO}` }}
                    />
                    <RightArrow />
                    <img src={iconUrl("die")} alt="die" className="h-5 drop-shadow" />
                  </>
                )}
                {habitat === "grassland" && (
                  <>
                    <img
                      src={birdBack}
                      alt="card"
                      className="h-5 rounded-sm drop-shadow"
                      style={{ aspectRatio: `${CARD_RATIO}` }}
                    />
                    <svg
                      className="h-5 w-2 text-white -mx-0.5"
                      viewBox="0 0 8 20"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    >
                      <line x1="7" y1="1" x2="1" y2="19" />
                    </svg>
                    <img src={foodUrl("wild-glow")} alt="wild" className="h-5 drop-shadow" />
                    <RightArrow />
                    <img src={iconUrl("egg")} alt="egg" className="h-5 drop-shadow" />
                  </>
                )}
                {habitat === "wetland" && (
                  <>
                    <img src={iconUrl("egg")} alt="egg" className="h-5 drop-shadow" />
                    <svg
                      className="h-5 w-2 text-white -mx-0.5"
                      viewBox="0 0 8 20"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                    >
                      <line x1="7" y1="1" x2="1" y2="19" />
                    </svg>
                    <img src={foodUrl("nectar")} alt="nectar" className="h-5 drop-shadow" />
                    <RightArrow />
                    <img
                      src={birdBack}
                      alt="card"
                      className="h-5 rounded-sm drop-shadow"
                      style={{ aspectRatio: `${CARD_RATIO}` }}
                    />
                  </>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

/** Height of the "play a bird" strip, and of each habitat row (fits a 225.5px played card). */
const HEADER_H = 36;
const ROW_H = 720 * 0.315;
const ROW_GAP = 4;

interface GameBoardProps {
  player: Player;
  playerIndex: number;
  /** Legal actions to highlight (choose-an-action prompt). */
  actionTargets?: ActionChoice[];
  onAction?: (a: ActionChoice) => void;
  /** Habitats whose first empty slot is a legal place for the bird being played. */
  habitatTargets?: HabitatType[];
  onHabitat?: (h: HabitatType) => void;
  /** Birds on the board that can be clicked. */
  birdTargets?: BirdRef[];
  onBird?: (ref: BirdRef) => void;
  /** Hummingbird spaces that can be clicked. */
  hbTargets?: HabitatType[];
  onHbHabitat?: (h: HabitatType) => void;
}

export const GameBoard: React.FC<GameBoardProps> = ({
  player,
  playerIndex,
  actionTargets,
  onAction,
  habitatTargets,
  onHabitat,
  birdTargets,
  onBird,
  hbTargets,
  onHbHabitat,
}) => {
  const p = playerIndex;
  const isBirdTarget = (habitat: HabitatType, index: number) =>
    !!birdTargets?.some((r) => r.habitat === habitat && r.index === index);
  return (
    <div {...anchor(`board:${p}`)} className="relative rounded-xl overflow-hidden shadow-lg" style={{ minWidth: "1020px" }}>
      {/* The "play a bird" bar has its own strip; the habitat art starts below it. */}
      <div className="absolute inset-x-0 top-0 bg-emerald-950/90 border-b border-white/15" style={{ height: HEADER_H }} />
      <div
        className="absolute inset-x-0 bottom-0"
        style={{ top: HEADER_H, backgroundImage: `url(${boardBg})`, backgroundSize: "cover", backgroundPosition: "left center" }}
      />
      {/* Layout: unified grid with hummingbird + bird columns */}
      <div
        className="relative grid gap-1 px-1 pb-1"
        style={{
          rowGap: ROW_GAP,
          gridTemplateRows: `${HEADER_H}px repeat(3, ${ROW_H}px)`,
          gridTemplateColumns: `auto repeat(${5}, auto) auto`,
        }}
      >
        {/* Egg cost header row */}
        {/* Play a Bird - first header cell */}
        <div className="flex items-center gap-2 px-1" {...anchor(`pab:${p}`)}>
          <img src={habitatUrl("play_a_bird")} alt="play a bird" className="h-5 drop-shadow" />
          <span
            className="text-white drop-shadow whitespace-nowrap"
            style={{ fontFamily: "CardenioModernBold, SiliciStrong, sans-serif", fontSize: "1.2rem" }}
          >
            PLAY A BIRD
          </span>
          {player.playABirdCubes > 0 && (
            <div className="flex items-center gap-1">
              {Array.from({ length: player.playABirdCubes }, (_, i) => (
                <ActionCube key={i} color={player.cubeColor} size={20} />
              ))}
            </div>
          )}
        </div>
        {EGG_COSTS.slice(1).map((count, col) =>
          count > 0 ? (
            <div key={`eggcost-${col}`} className="w-full flex justify-center">
              <div
                key={`egg-${col + 1}`}
                className="flex justify-center items-center gap-0.5 h-full"
              >
                {Array.from({ length: count }, (_, i) => (
                  <img key={i} src={iconUrl("egg")} alt="egg" className="h-5 drop-shadow" />
                ))}
              </div>
            </div>
          ) : (
            <div key={`eggcost-${col}`} />
          ),
        )}
        <div /> {/* empty cell in header for row-end column */}
        {Array.from({ length: 3 }, (_, row) => (
          <Fragment key={`row-${row}`}>
            {/* Info + Hummingbird wrapper */}
            <div key={`infohb-${row}`} className="relative flex items-stretch">
              {/* Separator line */}
              <div
                className="absolute top-0 left-1 right-1 h-0.5 bg-white/40 rounded-full"
                style={{ transform: "translateY(-50%)" }}
              />
              {/* Habitat info */}
              <div
                className="flex flex-col items-center pt-2 gap-1 px-2 overflow-visible"
                style={{ width: "6.5rem", minWidth: "6.5rem" }}
              >
                <img
                  src={habitatUrl(`${HabitatTypes[row]}-glow`)}
                  alt={HabitatTypes[row]}
                  className="w-10 drop-shadow"
                />
                <span
                  className="text-white text-center leading-tight drop-shadow"
                  style={{
                    fontFamily: "CardenioModernBold, SiliciStrong, sans-serif",
                    fontSize: "1.4rem",
                    maxWidth: "4.5rem",
                  }}
                >
                  {HABITAT_TITLES[HabitatTypes[row]]}
                </span>
                <div
                  {...anchor(`nectar:${p}:${HabitatTypes[row]}`)}
                  className="relative grid grid-cols-[2rem_1fr] items-center gap-1 rounded-md border-2 border-white/30 px-1.5 py-1 bg-white/15"
                  style={{ width: "5.5rem", height: "2.75rem" }}
                >
                  <div className="relative w-8 h-8 flex-shrink-0">
                    {player.habitats[HabitatTypes[row]].spentNectar > 0 ? (
                      <>
                        <img
                          src={foodUrl("nectar")}
                          alt="nectar"
                          className="absolute inset-0 w-8 h-8 object-contain drop-shadow"
                        />
                        <span
                          className="absolute inset-0 flex items-center justify-center text-white font-bold drop-shadow"
                          style={{
                            fontFamily: "CardenioModernBold, SiliciStrong, sans-serif",
                            fontSize: "1.1rem",
                            textShadow: "0 0 4px rgba(0,0,0,0.8)",
                          }}
                        >
                          {player.habitats[HabitatTypes[row]].spentNectar}
                        </span>
                      </>
                    ) : (
                      <img src={iconUrl("spent_nectar")} alt="spent nectar" className="w-8 drop-shadow" />
                    )}
                  </div>
                  <div
                    className="text-white/80 text-center leading-tight drop-shadow"
                    style={{
                      fontFamily: "CardenioModernBold, SiliciStrong, sans-serif",
                      fontSize: "0.5rem",
                    }}
                  >
                    GAME END:
                    <br />
                    <span className="inline-flex items-center">
                      5/2 <img src={iconUrl("point")} alt="pts" className="inline pr-0.5 h-2.5 brightness-0 invert" />{" "}
                      FOR
                    </span>
                    <br />
                    MAJORITY
                  </div>
                </div>
                <div className="relative">
                  <img
                    src={powerBgUrl("brown")}
                    alt=""
                    className="absolute -left-5 h-9 object-fill pointer-events-none min-w-[225px] max-w-[225px]"
                    style={{ top: "53%", transform: "translateY(-50%)", zIndex: 0 }}
                  />
                  <span
                    className="relative text-white/80 text-center leading-tight drop-shadow px-1.5 py-0.5 block"
                    style={{
                      fontFamily: "CardenioModernBold, SiliciStrong, sans-serif",
                      fontSize: "0.75rem",
                      zIndex: 2,
                    }}
                  >
                    THEN ACTIVATE
                    <br />
                    BROWN POWERS
                  </span>
                </div>
                {/* Used action cubes */}
                <div
                  {...anchor(`used:${p}:${HabitatTypes[row]}`)}
                  className="flex items-center gap-1 self-start pl-1 min-h-[24px] min-w-[24px]"
                  style={{ position: "relative", zIndex: 5 }}
                >
                  {Array.from({ length: player.habitats[HabitatTypes[row]].actionCubes }, (_, i) => (
                    <ActionCube key={i} color={player.cubeColor} size={24} />
                  ))}
                </div>
              </div>
              {/* Hummingbird slot */}
              <div
                className="flex flex-col items-center pt-1"
                style={{ width: 720 * 0.315 * HUMMINGBIRD_SCALE * CARD_RATIO }}
              >
                {(() => {
                  const h = HabitatTypes[row];
                  const hbId = player.habitats[h].hummingbird;
                  const isTarget = !!hbTargets?.includes(h);
                  const cube =
                    player.habitats[h].activeCube === 0 ? (
                      <div className="absolute top-2 left-1/2 -translate-x-1/2 pointer-events-none" style={{ zIndex: 50 }}>
                        <ActionCube color={player.cubeColor} size={28} />
                      </div>
                    ) : null;
                  const click = isTarget
                    ? (e: React.MouseEvent) => {
                        e.stopPropagation();
                        onHbHabitat?.(h);
                      }
                    : undefined;
                  if (hbId != null) {
                    const hbCard = getHummingbird(hbId);
                    const slotHeight = 720 * 0.315 * HUMMINGBIRD_SCALE;
                    return (
                      <div
                        {...anchor(`hb:${p}:${h}`)}
                        className={`relative rounded-lg transition-shadow ${
                          isTarget ? "cursor-pointer ring-2 ring-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.6)]" : ""
                        }`}
                        onClick={click}
                      >
                        <HummingbirdCardDisplay card={hbCard} cardHeight={slotHeight} />
                        {cube}
                      </div>
                    );
                  }
                  return (
                    <div
                      {...anchor(`hb:${p}:${h}`)}
                      className={`relative rounded-lg border-2 z-10 ${
                        isTarget
                          ? "border-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.6)] cursor-pointer bg-black/20"
                          : "border-white/40 bg-black/10"
                      }`}
                      style={{
                        aspectRatio: `${CARD_RATIO}`,
                        height: `${HUMMINGBIRD_SCALE * 100}%`,
                      }}
                      onClick={click}
                    >
                      {cube}
                    </div>
                  );
                })()}
                <div className="flex items-center gap-1 mt-0.5">
                  <span
                    className="text-white/80 drop-shadow"
                    style={{
                      fontFamily: "CardenioModernBold, SiliciStrong, sans-serif",
                      fontSize: "0.7rem",
                    }}
                  >
                    THEN
                  </span>
                  <img
                    src={hummingbirdUrl("hummingbird")}
                    alt="hummingbird"
                    className="h-3 drop-shadow brightness-0 invert"
                  />
                </div>
              </div>
            </div>
            {/* Bird slots */}
            {Array.from({ length: 5 }, (_, col) => {
              const h = HabitatTypes[row];
              const habitatBirds = player.habitats[h].birds;
              const birdIdx = birdIndexAtColumn(player, h, col);
              const birdState = birdIdx >= 0 ? habitatBirds[birdIdx] : undefined;
              const startCol = birdIdx >= 0 ? columnOf(player, { habitat: h, index: birdIdx }) : col;
              // The second column of a sideways bird is drawn by the bird's own (spanning) cell.
              if (birdState && startCol !== col) return null;
              const bird: PlayedBirdCard | undefined = birdState ? resolvePlayedBird(birdState) : undefined;
              const used = slotsUsed(player, h);
              const isFirstEmpty = !birdState && col === used;
              const highlightForPlace = isFirstEmpty && !!habitatTargets?.includes(h);
              const highlightForBird = !!birdState && isBirdTarget(h, birdIdx);
              const span = birdState?.span ?? 1;
              const activeCubeSlot = player.habitats[h].activeCube;
              const showCube = activeCubeSlot != null && activeCubeSlot - 1 >= col && activeCubeSlot - 1 < col + span;
              const anchorId = birdState
                ? `slot:${p}:${h}:${birdIdx}`
                : isFirstEmpty
                  ? `slot:${p}:${h}:${habitatBirds.length}`
                  : `col:${p}:${h}:${col}`;
              return (
                <BirdSlot
                  key={`bird-${row}-${col}`}
                  habitat={h}
                  column={col}
                  anchorId={anchorId}
                  bird={bird}
                  span={span}
                  goalTiles={birdState?.goalTiles}
                  slotEgg={!birdState && player.habitats[h].slotEgg === col}
                  highlighted={highlightForPlace || highlightForBird}
                  actionCube={showCube ? { color: player.cubeColor } : undefined}
                  onSlotClick={
                    highlightForPlace
                      ? () => onHabitat?.(h)
                      : highlightForBird
                        ? () => onBird?.({ habitat: h, index: birdIdx })
                        : undefined
                  }
                />
              );
            })}
            {/* Row-end icons */}
            <div
              className="relative flex flex-col items-center justify-center gap-1"
              {...anchor(`slot:${p}:${HabitatTypes[row]}:5`)}
            >
              {Array.from({ length: 4 }, (_, i) => {
                const icon = ROW_END_ICONS[row];
                if (icon.type === "die") {
                  return <img key={i} src={iconUrl("die")} alt="die" className="h-6 drop-shadow" />;
                }
                if (icon.type === "egg") {
                  return <img key={i} src={iconUrl("egg")} alt="egg" className="h-6 drop-shadow" />;
                }
                return (
                  <img
                    key={i}
                    src={birdBack}
                    alt="card"
                    className="h-6 rounded-sm drop-shadow"
                    style={{ aspectRatio: `${CARD_RATIO}` }}
                  />
                );
              })}
              {(() => {
                const h = HabitatTypes[row];
                const habitatData = player.habitats[h];
                if (habitatData.activeCube === 6) {
                  return (
                    <div className="absolute top-2 left-1/2 -translate-x-1/2" style={{ zIndex: 50 }}>
                      <ActionCube color={player.cubeColor} size={28} />
                    </div>
                  );
                }
                return null;
              })()}
            </div>
          </Fragment>
        ))}
        {/* Choose-an-action overlays: highlight each legal row */}
        {actionTargets && actionTargets.length > 0 && (
          <>
            {actionTargets.includes("playBird") && (
              <div
                className="absolute rounded-lg border-2 border-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.6)] bg-yellow-400/10 cursor-pointer transition-colors hover:bg-yellow-400/25"
                style={{ top: 0, left: 0, right: 0, height: HEADER_H, zIndex: 20 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onAction?.("playBird");
                }}
              />
            )}
            {HabitatTypes.map((h, row) =>
              actionTargets.includes(h) ? (
                <div
                  key={`cube-overlay-${h}`}
                  className="absolute rounded-lg border-2 border-yellow-400 shadow-[0_0_12px_rgba(250,204,21,0.6)] bg-yellow-400/10 cursor-pointer transition-colors hover:bg-yellow-400/25"
                  style={{ top: HEADER_H + ROW_GAP + row * (ROW_H + ROW_GAP), left: 0, right: 0, height: ROW_H, zIndex: 20 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAction?.(h);
                  }}
                />
              ) : null,
            )}
          </>
        )}
      </div>
    </div>
  );
};
