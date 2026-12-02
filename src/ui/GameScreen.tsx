import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getBird, getBonus, getGoal } from "../cardLookup";
import { BirdCardDisplay } from "../components/BirdCardDisplay";
import { BirdDeck } from "../components/BirdDeck";
import { BirdDiscardPile } from "../components/BirdDiscardPile";
import { BirdFeeder } from "../components/BirdFeeder";
import { BirdTray } from "../components/BirdTray";
import { BonusCardDisplay, BonusScoreContext } from "../components/BonusCardDisplay";
import { bonusScore } from "../engine/scoring";
import { BonusDeck } from "../components/BonusDeck";
import { BonusDiscardPile } from "../components/BonusDiscardPile";
import { CardListModal } from "../components/CardListModal";
import { GameBoard } from "../components/GameBoard";
import { HummingbirdDeck } from "../components/HummingbirdDeck";
import { HummingbirdTrack } from "../components/HummingbirdTrack";
import { HummingbirdTray } from "../components/HummingbirdTray";
import { PersonalSupplyDisplay } from "../components/PersonalSupplyDisplay";
import { RoundEndGoalBoard } from "../components/RoundEndGoalBoard";
import type { FeederPick, Prompt } from "../engine/types";
import type { GameInfo } from "../liveblocks.config";
import { useGame } from "../net/useGame";
import type { BirdCard, BonusCard, HabitatType, RoundEndSpot } from "../types";
import { anchor } from "./anchors";
import { randomAnswer } from "../engine/bot";
import { AnimationLayer } from "./AnimationLayer";
import { CardPickModal } from "./CardPickModal";
import { HandRow } from "./HandRow";
import { FinalScores } from "./FinalScores";
import { Draggable, resetLayout, useLayoutChanged } from "./Draggable";
import { SidePanel, type HoverCard } from "./SidePanel";
import { setSoundEnabled, useSoundEnabled } from "./sounds";
import { PromptBar } from "./PromptBar";
import { SetupModal } from "./SetupModal";

const birdBackUrl = new URL("../../assets/cards/backgrounds/bird-background.jpg", import.meta.url).href;
const bonusBackUrl = new URL("../../assets/cards/backgrounds/bonus-background.jpg", import.meta.url).href;

const HAND_CARD_HEIGHT = 185;
const HAND_CARD_WIDTH = HAND_CARD_HEIGHT * 0.655;
/** Height reserved at the bottom of the page for the docked hand. */
const HAND_DOCK_HEIGHT = HAND_CARD_HEIGHT + 24;
const BONUS_CARD_WIDTH = HAND_CARD_HEIGHT * (1 / 1.526);
const DECK_CARD_HEIGHT = 150;
const DECK_CARD_WIDTH = DECK_CARD_HEIGHT * 0.655;
const DECK_BONUS_WIDTH = DECK_CARD_HEIGHT * (1 / 1.526);
const HUMMINGBIRD_SCALE = 44 / 57;
const DECK_HB_HEIGHT = DECK_CARD_HEIGHT * HUMMINGBIRD_SCALE;
const DECK_HB_WIDTH = DECK_HB_HEIGHT * 0.655;
const TRAY_CARD_HEIGHT = 180;
const TRAY_CARD_WIDTH = TRAY_CARD_HEIGHT * 0.655;

const FONT = { fontFamily: "CardenioModernBold, SiliciStrong, sans-serif" };
const RING = "ring-2 ring-yellow-400 shadow-[0_0_14px_rgba(250,204,21,0.7)] rounded-lg cursor-pointer";

export function GameScreen({
  game,
  myName,
  onLeave,
  onNewGame,
}: {
  game: GameInfo;
  myName: string | null;
  onLeave: () => void;
  onNewGame?: () => void;
}) {
  const view = useGame(game, myName);
  // Dev-only handle for debugging in the browser console.
  if (import.meta.env.DEV) (window as unknown as { __view?: unknown }).__view = view;
  const { state, myIndex } = view;
  const [speed, setSpeed] = useState(() => Number(localStorage.getItem("wingspan-speed") ?? 1));
  const [viewing, setViewing] = useState<number>(myIndex ?? 0);
  const [follow, setFollow] = useState(true);
  const [discardModal, setDiscardModal] = useState<"bird" | "bonus" | null>(null);
  const [showFinal, setShowFinal] = useState(true);
  const [hover, setHover] = useState<HoverCard | null>(null);
  const hoverTimer = useRef<number | undefined>(undefined);
  const layoutChanged = useLayoutChanged();
  const soundOn = useSoundEnabled();

  // Any card under the pointer (hand, board, tray, discard…) is previewed in the side panel.
  const onPointerOver = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    window.clearTimeout(hoverTimer.current);
    // Moving over the preview itself keeps it as is.
    if (target.closest("[data-preview]")) return;
    const el = target.closest<HTMLElement>("[data-card]");
    if (el) {
      const [kind, id] = el.dataset.card!.split(":");
      // A bird on a board (its slot anchor is "slot:player:habitat:index") is previewed with its eggs, food and tucked cards.
      const slot = kind === "bird" ? el.closest<HTMLElement>('[data-anchor^="slot:"]')?.dataset.anchor?.split(":") : undefined;
      const played = slot
        ? {
            p: Number(slot[1]),
            habitat: slot[2] as HabitatType,
            index: Number(slot[3]),
          }
        : undefined;
      const next: HoverCard = {
        kind: kind as HoverCard["kind"],
        id: Number(id),
        played,
      };
      setHover((h) => (h && JSON.stringify(h) === JSON.stringify(next) ? h : next));
    } else hoverTimer.current = window.setTimeout(() => setHover(null), 150);
  };

  const setupPrompt = view.myPrompts.find((p) => p.kind === "setup") as Extract<Prompt, { kind: "setup" }> | undefined;
  const prompt = view.myPrompts.find((p) => p.kind !== "setup") ?? null;

  // The board a prompt is about (usually your own; some powers target another player's birds).
  const promptBoard = prompt?.kind === "boardBird" ? (prompt.owner ?? myIndex) : myIndex;

  // Look at the relevant board when it's your decision; otherwise follow whoever is acting.
  useEffect(() => {
    if (prompt && promptBoard != null) setViewing(promptBoard);
  }, [prompt?.id, promptBoard]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (follow && !prompt && state.phase === "playing") setViewing(state.activePlayer);
  }, [state.activePlayer, follow, state.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMine = myIndex != null && viewing === myIndex;
  const boardPrompt = promptBoard != null && viewing === promptBoard ? prompt : null;
  const viewed = state.players[viewing] ?? state.players[0];
  const answer = (a: Parameters<typeof view.answer>[1]) => prompt && view.answer(prompt, a);

  const roundEndSpots = useMemo(() => {
    const spots: RoundEndSpot[][] = Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => ({ cubeColors: [] })));
    for (const p of state.players) for (const t of p.roundEndTokens) spots[t.round]?.[t.placement]?.cubeColors.push(p.cubeColor);
    return spots;
  }, [state.players]);

  // Hand items (my hand), with highlighting for hand prompts
  const me = myIndex != null ? state.players[myIndex] : null;
  // Hand interactions: answer a hand prompt, play a bird straight from the hand while choosing an action,
  // or pick cards (to tuck / discard…) right in the hand instead of a pop-up window.
  const handTargets = prompt?.kind === "handBird" || prompt?.kind === "handCard" ? (prompt.options as number[]) : [];
  const playTargets = prompt?.kind === "action" ? (prompt.playable ?? []) : [];
  const handPool =
    prompt?.kind === "cards" && me
      ? prompt.cardKind === "bird"
        ? me.birdHand
        : prompt.cardKind === "bonus"
          ? me.bonusHand
          : []
      : [];
  const handSelect =
    prompt?.kind === "cards" && prompt.cards.length > 0 && prompt.cards.every((id) => handPool.includes(id)) ? prompt : null;
  const [handPicked, setHandPicked] = useState<number[]>([]);
  useEffect(() => setHandPicked([]), [prompt?.id]);
  const singlePick = !!handSelect && handSelect.min === 1 && handSelect.max === 1;
  const toggleHandPick = (id: number) => {
    if (!handSelect) return;
    if (singlePick) return answer([id]);
    setHandPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < handSelect.max ? [...p, id] : p));
  };
  const pickWingspan = handPicked.reduce((t, id) => t + (Number(getBird(id).Wingspan) || 0), 0);

  const handCard = (id: number, kind: "bird" | "bonus", node: React.ReactNode) => {
    const pick = kind === "bird" && handTargets.includes(id);
    const play = kind === "bird" && playTargets.includes(id);
    const selectable = !!handSelect && handSelect.cardKind === kind && handSelect.cards.includes(id);
    const selected = selectable && handPicked.includes(id);
    const busy = handTargets.length > 0 || !!handSelect;
    const onClick = pick
      ? () => answer(id)
      : selectable
        ? () => toggleHandPick(id)
        : play
          ? () => answer({ play: id })
          : undefined;
    return (
      <div
        title={play ? "Play this bird" : undefined}
        className={`transition-transform ${
          pick || selected
            ? RING
            : selectable
              ? "ring-2 ring-yellow-300/50 rounded-lg cursor-pointer"
              : play
                ? "rounded-lg cursor-pointer hover:ring-2 hover:ring-yellow-300/70"
                : busy
                  ? "opacity-50"
                  : ""
        } ${selected ? "-translate-y-3" : ""}`}
        onClick={
          onClick
            ? (e) => {
                e.stopPropagation();
                onClick();
              }
            : undefined
        }
      >
        {node}
      </div>
    );
  };

  const dockItems = (() => {
    if (!me) return [];
    const bonus = me.bonusHand.map((id) => ({
      key: `bonus-${id}`,
      baseWidth: BONUS_CARD_WIDTH,
      render: (h: number) => handCard(id, "bonus", <BonusCardDisplay card={getBonus(id)} cardHeight={h} />),
    }));
    const birds = me.birdHand.map((id) => ({
      key: `bird-${id}`,
      baseWidth: HAND_CARD_WIDTH,
      render: (h: number) => handCard(id, "bird", <BirdCardDisplay bird={getBird(id)} cardHeight={h} />),
    }));
    return [...bonus, ...birds];
  })();

  // Someone else's hand, from their side of the table: card backs only.
  const viewedIsMe = myIndex != null && viewing === myIndex;
  const backItems = useMemo(
    () => [
      ...viewed.bonusHand.map((_, i) => ({
        key: `bonus-back-${i}`,
        baseWidth: BONUS_CARD_WIDTH,
        render: (h: number) => (
          <img src={bonusBackUrl} className="rounded-lg shadow-xl object-cover" style={{ height: h, width: h / 1.526 }} />
        ),
      })),
      ...viewed.birdHand.map((_, i) => ({
        key: `bird-back-${i}`,
        baseWidth: HAND_CARD_WIDTH,
        render: (h: number) => (
          <img src={birdBackUrl} className="rounded-lg shadow-xl object-cover" style={{ height: h, width: h * 0.655 }} />
        ),
      })),
    ],
    [viewed.bonusHand.length, viewed.birdHand.length], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Waiting text
  const waitingOn = [...new Set(view.pending.map((p) => p.player))].filter((p) => p !== myIndex);
  let waitingText: string | null = null;
  if (state.phase === "ended") waitingText = "Game over";
  else if (!prompt && waitingOn.length > 0 && !view.animating) {
    const first = view.pending.find((p) => p.player !== myIndex)!;
    waitingText = `Waiting for ${waitingOn.map((p) => state.players[p].name).join(", ")}${
      first.kind === "setup" ? " to choose a starting hand" : ` — ${first.text.toLowerCase()}`
    }`;
  }

  const feederPicks =
    prompt?.kind === "feeder"
      ? (prompt.options.filter((o) => o !== "reroll" && o !== "reset") as FeederPick[])
      : prompt?.kind === "die"
        ? prompt.options.map((id) => ({ die: id, food: "seed" as const }))
        : undefined;
  const trayTargets = prompt?.kind === "draw" ? (prompt.options.filter((o) => typeof o === "number") as number[]) : undefined;
  const deckTarget = prompt?.kind === "draw" && prompt.options.includes("deck");
  const gardenTargets = prompt?.kind === "garden" ? (prompt.options.filter((o) => o !== "deck") as number[]) : undefined;
  const hbDeckTarget = prompt?.kind === "garden" && prompt.options.includes("deck");
  const trackTargets = onMine && prompt?.kind === "group" ? prompt.options : undefined;
  const setupWaiting = view.pending.filter((p) => p.kind === "setup").map((p) => state.players[p.player].name);

  // Bonus cards show (in gold) the tier you currently reach; spectators see the viewed player's.
  const scorer = me ?? viewed;
  const scoreFor = useCallback((id: number) => bonusScore(id, scorer), [scorer]);

  return (
    <BonusScoreContext.Provider value={scoreFor}>
      <div
        className="fixed inset-0 bg-gradient-to-br from-emerald-800 to-emerald-950 flex flex-col"
        onMouseOver={onPointerOver}
        onMouseLeave={() => setHover(null)}
      >
        <PromptBar
          handSelect={
            handSelect && !singlePick
              ? {
                  count: handPicked.length,
                  wingspan:
                    handSelect.maxTotalWingspan != null ? { total: pickWingspan, max: handSelect.maxTotalWingspan } : undefined,
                  onConfirm: () => answer(handPicked),
                }
              : undefined
          }
          prompt={prompt}
          state={state}
          waitingText={waitingText}
          onAnswer={view.answer}
          canUndo={view.canUndo && !view.animating}
          onUndo={view.undo}
          speed={speed}
          onSpeed={(s) => {
            setSpeed(s);
            localStorage.setItem("wingspan-speed", String(s));
          }}
        />
        <div className="flex-1 min-h-0 flex">
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Play area: scrolls on its own, so the prompt bar above and the hand below never move. */}
            <div className="flex-1 min-h-0 overflow-auto">
              <div className="flex items-start gap-4 py-3 px-4 w-max">
                <Draggable id="board" label="player board" className="flex flex-col gap-1">
                  <div className="flex items-center justify-between pl-2 gap-4">
                    <span
                      className="font-bold drop-shadow"
                      style={{
                        ...FONT,
                        fontSize: "1.6rem",
                        color: viewed.cubeColor,
                      }}
                    >
                      {viewedIsMe ? "Your board" : `${viewed.name}'s board`}
                    </span>
                    <PersonalSupplyDisplay player={viewed} playerIndex={viewing} />
                  </div>
                  <GameBoard
                    player={viewed}
                    playerIndex={viewing}
                    actionTargets={boardPrompt?.kind === "action" ? boardPrompt.options : undefined}
                    onAction={(a) => answer(a)}
                    habitatTargets={boardPrompt?.kind === "habitat" ? boardPrompt.options : undefined}
                    onHabitat={(h) => answer(h)}
                    birdTargets={boardPrompt?.kind === "boardBird" ? boardPrompt.options : undefined}
                    onBird={(r) => answer({ habitat: r.habitat, index: r.index })}
                    hbTargets={boardPrompt?.kind === "hbHabitat" ? boardPrompt.options : undefined}
                    onHbHabitat={(h) => answer(h)}
                  />
                </Draggable>

                {/* Feeder, supply, track */}
                <div className="flex flex-col items-center gap-3 self-start">
                  <Draggable id="feeder" label="birdfeeder" className="flex flex-col items-center gap-2">
                    <BirdFeeder
                      dice={state.feederDice}
                      takenDice={state.takenDice}
                      rolls={state.feederRolls}
                      picks={feederPicks}
                      onPick={(pick) => (prompt?.kind === "die" ? answer(pick.die) : answer({ die: pick.die, food: pick.food }))}
                      canReroll={prompt?.kind === "feeder" && prompt.canReroll}
                      onReroll={() => answer("reroll")}
                    />
                  </Draggable>
                  <Draggable id="track" label="hummingbird track">
                    <HummingbirdTrack player={viewed} playerIndex={viewing} targets={trackTargets} onPick={(g) => answer(g)} />
                  </Draggable>
                </div>

                {/* Decks, goals, tray, garden */}
                <div className="flex flex-col gap-3 self-start pt-2 items-start">
                  <div className="flex items-start gap-4">
                    <Draggable id="decks" label="decks" className="flex flex-col gap-3">
                      <div className="flex items-start gap-3">
                        <div {...anchor("bonusDeck")}>
                          <BonusDeck
                            count={state.bonusDeck.length}
                            width={DECK_BONUS_WIDTH}
                            height={DECK_CARD_HEIGHT}
                            onDraw={() => {}}
                            disabled
                          />
                        </div>
                        <div {...anchor("bonusDiscard")}>
                          <BonusDiscardPile
                            cards={state.bonusDiscard.map(getBonus)}
                            width={DECK_BONUS_WIDTH}
                            height={DECK_CARD_HEIGHT}
                            onClick={() => state.bonusDiscard.length > 0 && setDiscardModal("bonus")}
                          />
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <div {...anchor("deck")} className={deckTarget ? RING : ""}>
                          <BirdDeck
                            count={state.birdDeck.length}
                            width={DECK_CARD_WIDTH}
                            height={DECK_CARD_HEIGHT}
                            onDraw={() => deckTarget && answer("deck")}
                            disabled={!deckTarget}
                          />
                        </div>
                        <div {...anchor("discard")}>
                          <BirdDiscardPile
                            cards={state.birdDiscard.map(getBird)}
                            width={DECK_CARD_WIDTH}
                            height={DECK_CARD_HEIGHT}
                            onClick={() => state.birdDiscard.length > 0 && setDiscardModal("bird")}
                          />
                        </div>
                      </div>
                    </Draggable>
                    <Draggable id="goals" label="round goals" className="flex flex-col gap-1">
                      <RoundEndGoalBoard
                        state={{
                          goals: state.roundEndGoalIds.map(getGoal),
                          spots: roundEndSpots,
                        }}
                        currentRound={state.phase === "playing" ? state.round : undefined}
                        cancelled={state.goalCancelled}
                      />
                    </Draggable>
                  </div>
                  <Draggable id="tray" label="bird tray">
                    <BirdTray
                      cards={state.birdTray}
                      cardWidth={TRAY_CARD_WIDTH}
                      cardHeight={TRAY_CARD_HEIGHT}
                      targets={trayTargets}
                      onPick={(i) => answer(i)}
                    />
                  </Draggable>
                  <Draggable id="garden" label="hummingbird garden" className="flex items-start gap-3">
                    <HummingbirdTray
                      slots={state.hummingbirdTray}
                      cardWidth={DECK_HB_WIDTH}
                      cardHeight={DECK_HB_HEIGHT}
                      targets={gardenTargets}
                      onPick={(i) => answer(i)}
                    />
                    <div className="flex flex-col items-center gap-2 pt-1">
                      <div {...anchor("hbDeck")} className={hbDeckTarget ? RING : ""}>
                        <HummingbirdDeck
                          count={state.hummingbirdDeck.length}
                          width={DECK_HB_WIDTH}
                          height={DECK_HB_HEIGHT}
                          onDraw={() => hbDeckTarget && answer("deck")}
                          disabled={!hbDeckTarget}
                        />
                      </div>
                    </div>
                  </Draggable>
                </div>
              </div>
            </div>
            {/* Hand: its own strip at the bottom, always fully visible. Shows the viewed player's hand (backs if it isn't yours). */}
            <div
              className="relative z-20 shrink-0 flex items-end px-4 pb-3 border-t border-white/10"
              style={{ height: HAND_DOCK_HEIGHT }}
              {...anchor(`hand:${viewing}`)}
            >
              <div className="flex-1 min-w-0">
                {viewedIsMe ? (
                  dockItems.length > 0 ? (
                    <HandRow items={dockItems} cardHeight={HAND_CARD_HEIGHT} />
                  ) : (
                    <div className="text-white/40 px-4">Your hand is empty</div>
                  )
                ) : backItems.length > 0 ? (
                  <HandRow items={backItems} cardHeight={HAND_CARD_HEIGHT} />
                ) : (
                  <div className="text-white/40 px-4">{viewed.name}'s hand is empty</div>
                )}
              </div>
              {!viewedIsMe && (
                <div className="shrink-0 px-4 text-white/70 text-sm text-right" style={FONT}>
                  {viewed.name}'s hand
                  <div className="text-white/50 text-xs">
                    {viewed.birdHand.length} bird
                    {viewed.birdHand.length === 1 ? "" : "s"} · {viewed.bonusHand.length} bonus
                  </div>
                </div>
              )}
            </div>
          </div>
          <SidePanel
            state={state}
            myIndex={myIndex}
            viewing={viewing}
            onView={(i) => {
              setViewing(i);
              setFollow(false);
            }}
            deciding={[...new Set(view.pending.map((p) => p.player))]}
            log={view.log}
            hover={hover}
            controls={
              <>
                <label className="flex items-center gap-1 cursor-pointer" title="Show whoever is taking their turn">
                  <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
                  follow turn
                </label>
                <label className="flex items-center gap-1 cursor-pointer" title="Sound effects">
                  <input type="checkbox" checked={soundOn} onChange={(e) => setSoundEnabled(e.target.checked)} />
                  sound
                </label>
                {layoutChanged && (
                  <button
                    onClick={resetLayout}
                    className="hover:text-white cursor-pointer"
                    title="Put the table pieces back where they started"
                  >
                    Reset layout
                  </button>
                )}
                <span className="ml-auto flex gap-3">
                  {onNewGame && (
                    <button onClick={onNewGame} className="hover:text-white cursor-pointer">
                      New game
                    </button>
                  )}
                  <button onClick={onLeave} className="hover:text-white cursor-pointer">
                    ← Leave
                  </button>
                </span>
              </>
            }
          />
        </div>

        <AnimationLayer frames={view.frames} onFrameDone={view.consumeFrame} speed={speed} />

        {state.phase === "setup" && myIndex != null && (setupPrompt || setupWaiting.length > 0) && (
          <SetupModal
            key={setupPrompt?.id ?? "waiting"}
            prompt={setupPrompt ?? null}
            food={state.players[myIndex].food}
            onSubmit={(a) => setupPrompt && view.answer(setupPrompt, a)}
            onRandom={setupPrompt ? () => view.answer(setupPrompt, randomAnswer(setupPrompt, state)) : undefined}
            waiting={setupWaiting}
          />
        )}
        {prompt?.kind === "cards" && !handSelect && (
          <CardPickModal key={prompt.id} prompt={prompt} onSubmit={(a) => view.answer(prompt, a)} />
        )}
        {state.phase === "ended" && showFinal && <FinalScores state={state} onClose={() => setShowFinal(false)} />}
        {state.phase === "ended" && !showFinal && (
          <button
            onClick={() => setShowFinal(true)}
            className="fixed top-[72px] right-[22rem] z-40 px-4 py-2 rounded-lg bg-yellow-400 text-emerald-950 cursor-pointer"
            style={FONT}
          >
            Show scores
          </button>
        )}

        {discardModal === "bird" && (
          <CardListModal
            title="Bird discard pile"
            cards={state.birdDiscard.map(getBird)}
            renderCard={(card, h) => <BirdCardDisplay bird={card as BirdCard} cardHeight={h} />}
            onClose={() => setDiscardModal(null)}
          />
        )}
        {discardModal === "bonus" && (
          <CardListModal
            title="Bonus discard pile"
            cards={state.bonusDiscard.map(getBonus)}
            renderCard={(card, h) => <BonusCardDisplay card={card as BonusCard} cardHeight={h} />}
            onClose={() => setDiscardModal(null)}
          />
        )}
      </div>
    </BonusScoreContext.Provider>
  );
}
