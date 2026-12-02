import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Engine } from "../engine/engine";
import { createEngine } from "../engine/game";
import type { Action, Answer, EventFrame, GameState, Prompt } from "../engine/types";
import { useMutation, useStorage, type GameInfo } from "../liveblocks.config";

interface EngineCache {
  key: string;
  engine: Engine;
  processed: number;
  lastActionJson: string;
}

export interface GameView {
  /** The state currently on screen (lags the engine while animations play). */
  state: GameState;
  /** Frames waiting to be animated, oldest first. */
  frames: EventFrame[];
  /** Called by the animation runner when it has shown a frame. */
  consumeFrame: (frame: EventFrame) => void;
  /** Skip all pending animations. */
  flush: () => void;
  animating: boolean;
  myIndex: number | null;
  /** Prompts for me (only once the screen has caught up). */
  myPrompts: Prompt[];
  /** All open prompts, for "waiting on …" display. */
  pending: Prompt[];
  log: { text: string; player?: number }[];
  answer: (prompt: Prompt, a: Answer) => void;
  canUndo: boolean;
  undo: () => void;
  engine: Engine;
}

function setupKey(game: GameInfo) {
  return `${game.seed}|${game.players.map((p) => p.name).join(",")}`;
}

/**
 * Bridges the Liveblocks action log and the local engine.
 * New actions are applied incrementally and their event frames queued for animation;
 * anything else (first load, undo, a different game) rebuilds the engine from scratch.
 */
export function useGame(game: GameInfo, myName: string | null): GameView {
  const actions = useStorage((root) => root.actions) as readonly Action[];
  const cache = useRef<EngineCache | null>(null);
  const [frames, setFrames] = useState<EventFrame[]>([]);
  const [shown, setShown] = useState<GameState | null>(null);
  const [version, setVersion] = useState(0);
  const pendingFrames = useRef<EventFrame[]>([]);
  const resetDisplay = useRef(true);

  const key = setupKey(game);

  // Sync the engine with the log. Runs during render via useMemo so the engine is always current.
  const engine = useMemo(() => {
    const c = cache.current;
    const lastJson = actions.length ? JSON.stringify(actions[actions.length - 1]) : "";
    const isExtension =
      c &&
      c.key === key &&
      actions.length >= c.processed &&
      (c.processed === 0 || JSON.stringify(actions[c.processed - 1]) === c.lastActionJson);

    if (c && isExtension) {
      if (actions.length - c.processed > 6) {
        // Big jump (reconnect, background tab): catch up without animating.
        for (let i = c.processed; i < actions.length; i++) c.engine.apply(actions[i]);
        c.processed = actions.length;
        c.lastActionJson = lastJson;
        pendingFrames.current = [];
        resetDisplay.current = true;
      } else if (actions.length > c.processed) {
        c.engine.recordFrames = true;
        const newFrames: EventFrame[] = [];
        for (let i = c.processed; i < actions.length; i++) newFrames.push(...c.engine.apply(actions[i]).frames);
        c.engine.recordFrames = false;
        c.processed = actions.length;
        c.lastActionJson = lastJson;
        pendingFrames.current.push(...newFrames);
      }
      return c.engine;
    }

    const fresh = createEngine({ seed: game.seed, players: game.players });
    for (const a of actions) fresh.apply(a);
    cache.current = { key, engine: fresh, processed: actions.length, lastActionJson: lastJson };
    pendingFrames.current = [];
    resetDisplay.current = true;
    return fresh;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actions, key]);

  const framesRef = useRef<EventFrame[]>([]);
  framesRef.current = frames;

  // Frames collected during render are moved into state after commit.
  useEffect(() => {
    if (resetDisplay.current) {
      resetDisplay.current = false;
      setFrames([]);
      setShown(structuredClone(engine.state));
      return;
    }
    if (pendingFrames.current.length) {
      const add = pendingFrames.current;
      pendingFrames.current = [];
      // Track them right away too, so the "queue drained" check below doesn't jump to the final state first.
      framesRef.current = [...framesRef.current, ...add];
      setFrames((f) => [...f, ...add]);
    }
  });

  const consumeFrame = useCallback((frame: EventFrame) => {
    // Ignore stale completions (the queue may have been reset while this frame was animating).
    if (framesRef.current[0] !== frame) return;
    framesRef.current = framesRef.current.slice(1);
    setFrames((f) => (f[0] === frame ? f.slice(1) : f));
    if (frame.state) setShown(frame.state);
  }, []);

  const flush = useCallback(() => {
    setFrames([]);
    setShown(structuredClone(engine.state));
    setVersion((v) => v + 1);
  }, [engine]);

  // When the queue drains, make sure we show exactly the engine's state.
  useEffect(() => {
    if (frames.length === 0 && framesRef.current.length === 0 && pendingFrames.current.length === 0 && cache.current) {
      setShown((s) => (s && JSON.stringify(s) === JSON.stringify(engine.state) ? s : structuredClone(engine.state)));
    }
  }, [frames.length, engine, actions]);

  const myIndex = useMemo(() => {
    if (!myName) return null;
    const i = game.players.findIndex((p) => p.name === myName);
    return i >= 0 ? i : null;
  }, [game.players, myName]);

  const push = useMutation(({ storage }, action: Action) => {
    storage.get("actions").push(action);
  }, []);

  const removeLast = useMutation(({ storage }) => {
    const list = storage.get("actions");
    if (list.length > 0) list.delete(list.length - 1);
  }, []);

  const animating = frames.length > 0 || pendingFrames.current.length > 0;
  const myPrompts = myIndex != null && !animating ? engine.promptsFor(myIndex) : [];

  const answer = useCallback(
    (prompt: Prompt, a: Answer) => {
      push({ p: prompt.player, id: prompt.id, a });
    },
    [push],
  );

  const canUndo =
    myIndex != null &&
    engine.state.phase !== "ended" &&
    actions.length > engine.checkpoint &&
    actions[actions.length - 1]?.p === myIndex;

  void version;
  return {
    state: shown ?? engine.state,
    frames,
    consumeFrame,
    flush,
    animating,
    myIndex,
    myPrompts,
    pending: engine.pending,
    log: engine.log,
    answer,
    canUndo,
    undo: removeLast,
    engine,
  };
}
