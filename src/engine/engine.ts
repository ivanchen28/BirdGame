import type { Action, Answer, EventFrame, GameEvent, GameState, Prompt, PromptSpec } from "./types";

export type Validator = (answer: Answer) => boolean;

/** What a flow generator yields: one or more prompts that must all be answered. */
export interface Ask {
  prompts: { spec: PromptSpec; player: number; validate?: Validator }[];
}

/** Game flow is written as generators that yield Asks and receive the answers (in order). */
export type Flow<T = void> = Generator<Ask, T, Answer[]>;

/** The legal answers of a prompt (a "choice" prompt is answered with the option's value). */
export function answerOptions(prompt: PromptSpec | Prompt): Answer[] {
  if (prompt.kind === "choice") return prompt.options.map((o) => o.value);
  return prompt.options as Answer[];
}

export function answerEquals(a: Answer, b: Answer): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export interface GameSetup {
  seed: string;
  players: { name: string; color: string }[];
}

export interface ApplyResult {
  ok: boolean;
  frames: EventFrame[];
}

/**
 * The engine owns the mutable GameState and a running flow generator.
 * apply(action) feeds an answer in; the generator runs until it needs more input.
 * Every client running the same actions in the same order ends in the same state.
 */
export class Engine {
  state: GameState;
  /** Prompts currently waiting for an answer (answered ones are removed). */
  pending: Prompt[] = [];
  /** Whether to snapshot the state after every event (for step-by-step animation). */
  recordFrames = false;
  /** Index in the action log after which undo is impossible. */
  checkpoint = 0;
  /** Number of actions processed so far (valid or not). */
  processed = 0;

  private gen: Flow;
  private allPrompts: Prompt[] = [];
  private validators = new Map<number, Validator | undefined>();
  private answers = new Map<number, Answer>();
  private nextPromptId = 1;
  private frames: EventFrame[] = [];
  private revealedThisStep = false;
  readonly log: { text: string; player?: number }[] = [];

  constructor(state: GameState, main: (g: Engine) => Flow) {
    this.state = state;
    this.gen = main(this);
    this.resume(undefined);
    this.frames = [];
  }

  // ── Called by flows ──

  emit(event: GameEvent) {
    if (event.t === "log") this.log.push({ text: event.text, player: event.player });
    this.frames.push({ event, state: this.recordFrames ? structuredClone(this.state) : null });
  }

  logLine(text: string, player?: number) {
    this.emit({ t: "log", text, player });
  }

  /** Mark that hidden information was revealed or randomness consumed (blocks undo). */
  reveal() {
    this.revealedThisStep = true;
  }

  // ── Called by the network layer ──

  /** Apply one logged action. Invalid/stale actions are ignored deterministically. */
  apply(action: Action): ApplyResult {
    this.frames = [];
    this.revealedThisStep = false;
    this.processed++;
    const prompt = this.pending.find((p) => p.id === action.id && p.player === action.p);
    if (!prompt) return { ok: false, frames: [] };
    const validate = this.validators.get(prompt.id);
    if (!this.isValid(prompt, action.a, validate)) return { ok: false, frames: [] };

    this.answers.set(prompt.id, action.a);
    this.pending = this.pending.filter((p) => p.id !== prompt.id);
    if (this.pending.length === 0) {
      const input = this.allPrompts.map((p) => this.answers.get(p.id)!);
      this.allPrompts = [];
      this.answers.clear();
      this.validators.clear();
      this.resume(input);
    }
    if (this.revealedThisStep) this.checkpoint = this.processed;
    const frames = this.frames;
    this.frames = [];
    return { ok: true, frames };
  }

  /** Prompts waiting on a given player. */
  promptsFor(player: number): Prompt[] {
    return this.pending.filter((p) => p.player === player);
  }

  /** Players who still have to answer a currently open prompt. */
  waitingOn(): number[] {
    return [...new Set(this.pending.map((p) => p.player))];
  }

  private isValid(prompt: Prompt, answer: Answer, validate?: Validator): boolean {
    if (validate) return validate(answer);
    if (answer === null) return !!prompt.optional;
    return answerOptions(prompt).some((o) => answerEquals(o, answer));
  }

  private resume(input: Answer[] | undefined) {
    let result = this.gen.next(input as Answer[]);
    // Flows may yield an empty Ask (should not happen), skip through it.
    while (!result.done && result.value.prompts.length === 0) result = this.gen.next([]);
    if (result.done) {
      this.pending = [];
      return;
    }
    const prompts: Prompt[] = result.value.prompts.map(({ spec, player, validate }) => {
      const prompt = { ...spec, id: this.nextPromptId++, player } as Prompt;
      this.validators.set(prompt.id, validate);
      return prompt;
    });
    this.allPrompts = prompts;
    this.pending = [...prompts];
  }
}

// ── Helpers for flows ──

/**
 * Ask one player one question. Auto-resolves (no yield) when there is exactly one
 * legal answer and declining is not allowed, or nothing to choose and declining is allowed.
 */
export function* ask<T = Answer>(
  player: number,
  spec: PromptSpec,
  opts: { validate?: Validator; noAuto?: boolean } = {},
): Flow<T> {
  const options = answerOptions(spec);
  if (!opts.noAuto && !opts.validate) {
    if (options.length === 1 && !spec.optional) return options[0] as T;
    if (options.length === 0) return null as T;
  }
  const [answer] = yield { prompts: [{ spec, player, validate: opts.validate }] };
  return answer as T;
}

/** Ask several players at once (simultaneous decisions). Answers come back in the same order. */
export function* askAll(
  items: { player: number; spec: PromptSpec; validate?: Validator }[],
): Flow<Answer[]> {
  if (items.length === 0) return [];
  return yield { prompts: items };
}
