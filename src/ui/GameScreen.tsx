import { useEffect, useMemo, useState } from "react";
import { getBird, getBonus, getGoal, getHummingbird } from "../cardLookup";
import { BirdCardDisplay } from "../components/BirdCardDisplay";
import { BirdDeck } from "../components/BirdDeck";
import { BirdDiscardPile } from "../components/BirdDiscardPile";
import { BirdFeeder } from "../components/BirdFeeder";
import { BirdTray } from "../components/BirdTray";
import { BonusCardDisplay } from "../components/BonusCardDisplay";
import { BonusDeck } from "../components/BonusDeck";
import { BonusDiscardPile } from "../components/BonusDiscardPile";
import { CardDock } from "../components/CardDock";
import { CardListModal } from "../components/CardListModal";
import { GameBoard } from "../components/GameBoard";
import { HummingbirdCardDisplay } from "../components/HummingbirdCardDisplay";
import { HummingbirdDeck } from "../components/HummingbirdDeck";
import { HummingbirdDiscardPile } from "../components/HummingbirdDiscardPile";
import { HummingbirdTrack } from "../components/HummingbirdTrack";
import { HummingbirdTray } from "../components/HummingbirdTray";
import { PersonalSupplyDisplay } from "../components/PersonalSupplyDisplay";
import { RoundEndGoalBoard } from "../components/RoundEndGoalBoard";
import type { FeederPick, Prompt } from "../engine/types";
import firstPlayerIcon from "../../assets/icons/first_player.webp";
import { foodUrl, iconUrl } from "../icons";
import type { GameInfo } from "../liveblocks.config";
import { useGame } from "../net/useGame";
import type { BirdCard, BonusCard, HummingbirdCard, RoundEndSpot } from "../types";
import { anchor } from "./anchors";
import { randomAnswer } from "../engine/bot";
import { AnimationLayer } from "./AnimationLayer";
import { CardPickModal } from "./CardPickModal";
import { FinalScores } from "./FinalScores";
import { LogPanel } from "./LogPanel";
import { PromptBar } from "./PromptBar";
import { SetupModal } from "./SetupModal";

const birdBackUrl = new URL("../../assets/cards/backgrounds/bird-background.jpg", import.meta.url).href;

const HAND_CARD_HEIGHT = 185;
const HAND_CARD_WIDTH = HAND_CARD_HEIGHT * 0.655;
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

export function GameScreen({ game, myName, onLeave }: { game: GameInfo; myName: string | null; onLeave: () => void }) {
  const view = useGame(game, myName);
  // Dev-only handle for debugging in the browser console.
  if (import.meta.env.DEV) (window as unknown as { __view?: unknown }).__view = view;
  const { state, myIndex } = view;
  const [speed, setSpeed] = useState(() => Number(localStorage.getItem("wingspan-speed") ?? 1));
  const [viewing, setViewing] = useState<number>(myIndex ?? 0);
  const [follow, setFollow] = useState(true);
  const [discardModal, setDiscardModal] = useState<"bird" | "bonus" | "hummingbird" | null>(null);
  const [showFinal, setShowFinal] = useState(true);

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
  const handTargets = prompt?.kind === "handBird" || prompt?.kind === "handCard" ? (prompt.options as number[]) : [];
  const dockItems = useMemo(() => {
    if (!me) return [];
    const bonus = me.bonusHand.map((id) => ({
      key: `bonus-${id}`,
      baseWidth: BONUS_CARD_WIDTH,
      render: (h: number) => <BonusCardDisplay card={getBonus(id)} cardHeight={h} />,
    }));
    const birds = me.birdHand.map((id) => {
      const target = handTargets.includes(id);
      return {
        key: `bird-${id}`,
        baseWidth: HAND_CARD_WIDTH,
        render: (h: number) => (
          <div
            className={target ? RING : handTargets.length ? "opacity-50" : ""}
            onClick={
              target
                ? (e) => {
                    e.stopPropagation();
                    answer(id);
                  }
                : undefined
            }
          >
            <BirdCardDisplay bird={getBird(id)} cardHeight={h} />
          </div>
        ),
      };
    });
    return [...bonus, ...birds];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.bonusHand, me?.birdHand, handTargets.join(","), prompt?.id]);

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
      ? (prompt.options.filter((o) => o !== "reroll") as FeederPick[])
      : prompt?.kind === "die"
        ? prompt.options.map((id) => ({ die: id, food: "seed" as const }))
        : undefined;
  const trayTargets = prompt?.kind === "draw" ? (prompt.options.filter((o) => o !== "deck") as number[]) : undefined;
  const deckTarget = prompt?.kind === "draw" && prompt.options.includes("deck");
  const gardenTargets = prompt?.kind === "garden" ? (prompt.options.filter((o) => o !== "deck") as number[]) : undefined;
  const hbDeckTarget = prompt?.kind === "garden" && prompt.options.includes("deck");
  const trackTargets = onMine && prompt?.kind === "group" ? prompt.options : undefined;
  const setupWaiting = view.pending.filter((p) => p.kind === "setup").map((p) => state.players[p.player].name);

  const goal = state.roundEndGoalIds[state.round];

  return (
    <div className="fixed inset-0 bg-gradient-to-br from-emerald-800 to-emerald-950 overflow-auto" onClick={() => undefined}>
      <PromptBar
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
      <div className="flex">
        <div className="flex-1 flex flex-col py-2 px-4 min-w-0">
          <div className="flex items-start gap-4">
            <div className="flex flex-col gap-1">
              {/* Player tabs + supply */}
              <div className="flex items-center justify-between pl-2 gap-4">
                <div className="flex items-center gap-4">
                  {state.players.map((p, i) => (
                    <span
                      key={p.name}
                      {...anchor(`ptab:${i}`)}
                      onClick={() => {
                        setViewing(i);
                        setFollow(false);
                      }}
                      className={`relative font-bold drop-shadow cursor-pointer transition-all border-b-2 ${
                        i === viewing ? "" : "border-transparent opacity-50 hover:opacity-80"
                      }`}
                      style={{ ...FONT, fontSize: "1.8rem", color: p.cubeColor, borderColor: i === viewing ? p.cubeColor : "transparent" }}
                      title={`${p.birdHand.length} cards in hand`}
                    >
                      {p.name}
                      {state.phase === "playing" && state.activePlayer === i && (
                        <span className="absolute -top-1 -right-3 w-2.5 h-2.5 rounded-full bg-yellow-300 animate-pulse" />
                      )}
                      {state.firstPlayer === i && <img src={firstPlayerIcon} className="inline h-6 ml-1 align-middle" />}
                    </span>
                  ))}
                  <label className="text-white/60 text-xs flex items-center gap-1 cursor-pointer">
                    <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
                    follow turn
                  </label>
                </div>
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
            </div>

            {/* Feeder, supply piles, track */}
            <div className="flex flex-col items-center gap-2 self-start">
              <div className="text-white/80 text-sm" style={FONT}>
                {state.phase === "ended" ? "Game over" : `Round ${state.round + 1} of 4`}
              </div>
              <BirdFeeder
                dice={state.feederDice}
                takenDice={state.takenDice}
                rolls={state.feederRolls}
                picks={feederPicks}
                onPick={(pick) => (prompt?.kind === "die" ? answer(pick.die) : answer({ die: pick.die, food: pick.food }))}
                canReroll={prompt?.kind === "feeder" && prompt.canReroll}
                onReroll={() => answer("reroll")}
              />
              <div className="flex items-center gap-3">
                <div {...anchor("foodBank")} className="flex items-center gap-1 rounded-full bg-black/30 px-3 py-1" title="Food supply">
                  {(["invertebrate", "seed", "fruit", "fish", "rodent", "nectar"] as const).map((f) => (
                    <img key={f} src={foodUrl(f)} className="h-5" />
                  ))}
                </div>
                <div {...anchor("eggBank")} className="rounded-full bg-black/30 p-1.5" title="Egg supply">
                  <img src={iconUrl("egg")} className="h-6" />
                </div>
              </div>
              <HummingbirdTrack
                player={viewed}
                playerIndex={viewing}
                targets={trackTargets}
                onPick={(g) => answer(g)}
              />
            </div>

            {/* Decks, goals, tray, garden */}
            <div className="flex flex-col gap-3 self-start pt-2 items-start">
              <div className="flex items-start gap-4">
                <div className="flex flex-col gap-3">
                  <div className="flex items-start gap-3">
                    <div {...anchor("bonusDeck")}>
                      <BonusDeck count={state.bonusDeck.length} width={DECK_BONUS_WIDTH} height={DECK_CARD_HEIGHT} onDraw={() => {}} disabled />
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
                </div>
                <div className="flex flex-col gap-1">
                  <RoundEndGoalBoard
                    state={{ goals: state.roundEndGoalIds.map(getGoal), spots: roundEndSpots }}
                    currentRound={state.phase === "playing" ? state.round : undefined}
                    cancelled={state.goalCancelled}
                  />
                  {goal != null && state.phase === "playing" && (
                    <div className="text-white/70 text-xs max-w-[260px]">This round: {getGoal(goal).Goal.replace(/\[|\]/g, "")}</div>
                  )}
                </div>
              </div>
              <div className="flex items-start gap-3">
                <BirdTray
                  cards={state.birdTray}
                  cardWidth={TRAY_CARD_WIDTH}
                  cardHeight={TRAY_CARD_HEIGHT}
                  targets={trayTargets}
                  onPick={(i) => answer(i)}
                />
              </div>
              <div className="flex items-start gap-3">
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
                  <div {...anchor("hbDiscard")}>
                    <HummingbirdDiscardPile
                      cards={state.hummingbirdDiscard.map(getHummingbird)}
                      width={DECK_HB_WIDTH}
                      onClick={() => state.hummingbirdDiscard.length > 0 && setDiscardModal("hummingbird")}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Hand */}
          <div className="flex items-end mt-2" style={{ minHeight: HAND_CARD_HEIGHT + 12 }} {...anchor(myIndex != null ? `hand:${myIndex}` : "hand")}>
            <div className="flex-1 min-w-0">
              {me ? (
                dockItems.length > 0 ? (
                  <CardDock items={dockItems} baseHeight={HAND_CARD_HEIGHT} maxScale={1.8} />
                ) : (
                  <div className="text-white/40 px-4">Your hand is empty</div>
                )
              ) : (
                <div className="text-white/50 px-4">You are spectating.</div>
              )}
            </div>
            {viewing !== myIndex && (
              <div className="flex items-center gap-2 px-4 text-white/70" style={FONT}>
                <img src={birdBackUrl} className="h-12 rounded" />
                {viewed.name}: {viewed.birdHand.length} cards
              </div>
            )}
          </div>
        </div>
        <LogPanel log={view.log} players={state.players} />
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
      {prompt?.kind === "cards" && <CardPickModal key={prompt.id} prompt={prompt} onSubmit={(a) => view.answer(prompt, a)} />}
      {state.phase === "ended" && showFinal && <FinalScores state={state} onClose={() => setShowFinal(false)} />}
      {state.phase === "ended" && !showFinal && (
        <button
          onClick={() => setShowFinal(true)}
          className="fixed bottom-4 right-[22rem] z-40 px-4 py-2 rounded-lg bg-yellow-400 text-emerald-950 cursor-pointer"
          style={FONT}
        >
          Show scores
        </button>
      )}
      <button
        onClick={onLeave}
        className="fixed bottom-3 left-3 z-30 text-white/40 hover:text-white/80 text-xs cursor-pointer"
      >
        ← Leave room
      </button>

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
      {discardModal === "hummingbird" && (
        <CardListModal
          title="Hummingbird discard pile"
          cards={state.hummingbirdDiscard.map(getHummingbird)}
          renderCard={(card, h) => <HummingbirdCardDisplay card={card as HummingbirdCard} cardHeight={h} />}
          onClose={() => setDiscardModal(null)}
        />
      )}
    </div>
  );
}
