import type { Die, FoodSupply, FoodType, HabitatType, HummingbirdGroup, Player } from "../types";

// ── Game state ──

export type Phase = "setup" | "playing" | "ended";

export interface FinalScore {
  player: number;
  birds: number;
  bonus: number;
  goals: number;
  eggs: number;
  cached: number;
  tucked: number;
  nectar: number;
  hummingbirds: number;
  total: number;
  leftoverFood: number;
  rank: number;
}

export interface GoalResult {
  count: number;
  placement: number; // 0..2 = 1st..3rd, 3 = no points
  points: number;
}

export interface GameState {
  phase: Phase;
  round: number; // 0..3
  firstPlayer: number;
  activePlayer: number;
  players: Player[];
  birdDeck: number[];
  birdTray: (number | null)[];
  birdDiscard: number[];
  bonusDeck: number[];
  bonusDiscard: number[];
  hummingbirdDeck: number[];
  /** The hummingbird garden: 5 stacks, top of stack = last element. */
  hummingbirdTray: number[][];
  hummingbirdDiscard: number[];
  roundEndGoalIds: number[];
  /** goalResults[round][player] */
  goalResults: (GoalResult[] | null)[];
  feederDice: Die[];
  takenDice: Die[];
  /** Increments every time the whole feeder is (re)rolled; drives the roll animation. */
  feederRolls: number;
  rng: number[];
  final: FinalScore[] | null;
  /** What the active player did this turn (pink powers check this at the end of the turn). */
  turnEvents: TurnEvent[];
  /** Number of turns taken this round, per player (for "one more turn" style effects). */
  extraTurns: number[];
  /** Revealed bonus cards that every player scores at game end. */
  sharedBonus?: number[];
  /** Rounds whose goal tile was taken (no goal scored). */
  goalCancelled?: boolean[];
  /** Extra turns per round for the rest of the game (from taking a goal tile). */
  bonusTurns?: number;
}

/** Things that happened on the active player's turn that pink powers react to. */
export type TurnEvent =
  | { t: "action"; action: "forest" | "grassland" | "wetland" }
  | { t: "play"; birdId: number; habitat: HabitatType }
  | { t: "gain"; food: FoodType; fromFeeder: boolean }
  | { t: "cache"; food: FoodType }
  | { t: "tuck"; onBirdId: number }
  | { t: "reset"; faces: string[] }
  | { t: "bonusDraw" }
  | { t: "predator" }
  | { t: "layEgg"; birdId: number }
  | { t: "upgrade"; kind: "food" | "egg" | "card"; food?: FoodType };

// ── Prompts (what the engine asks a player) ──

export type ActionChoice = "playBird" | HabitatType;

export interface BirdRef {
  habitat: HabitatType;
  index: number;
}

export interface FeederPick {
  die: number;
  food: FoodType;
}

export type Answer = null | string | number | boolean | Answer[] | { [key: string]: Answer };

export interface SetupAnswer {
  birds: number[];
  bonus: number;
  discard: FoodType[];
  [key: string]: Answer;
}

export interface ChoiceOption {
  value: string;
  label: string;
}

interface PromptCommon {
  id: number;
  player: number;
  text: string;
  optional?: boolean;
  /** Label for the "decline" button when optional (default "Done"). */
  skipLabel?: string;
}

export type Prompt = PromptCommon &
  (
    | {
        kind: "action";
        options: ActionChoice[];
        /** Birds that can be played right now; answering { play: id } plays that bird directly. */
        playable?: number[];
      }
    | { kind: "handBird"; options: number[] }
    | { kind: "habitat"; options: HabitatType[]; birdId: number }
    | {
        kind: "payment";
        /** A few legal payments (used by the random bot; the UI builds its own). */
        options: (Partial<FoodSupply> & { wild?: number })[];
        birdId: number;
        /** The cost being paid (after any discounts). */
        cost: string[];
        orCost: boolean;
        /** Food available to pay with (supply + spendable cached food). */
        pool: FoodSupply;
        /** Cached food usable as any food. */
        wildPool: number;
      }
    | { kind: "boardBird"; options: BirdRef[]; purpose: string; owner?: number }
    | {
        kind: "feeder";
        /** "reset" (when offered) pays 1 food to reroll the whole birdfeeder first. */
        options: (FeederPick | "reroll" | "reset")[];
        remaining: number;
        canReroll: boolean;
      }
    /** "reset" (when offered) pays 1 food to replace the whole tray first. */
    | { kind: "draw"; options: (number | "deck" | "reset")[]; remaining: number }
    | { kind: "choice"; options: ChoiceOption[] }
    | { kind: "food"; options: FoodType[] }
    | { kind: "handCard"; options: number[] }
    | { kind: "garden"; options: (number | "deck")[]; mode: "attract" | "return" }
    | { kind: "group"; options: HummingbirdGroup[] }
    | { kind: "hbHabitat"; options: HabitatType[] }
    | { kind: "setup"; options: []; birds: number[]; bonus: number[] }
    | { kind: "player"; options: number[] }
    | { kind: "die"; options: number[] }
    | {
        kind: "cards";
        options: [];
        cardKind: CardKind;
        cards: number[];
        min: number;
        max: number;
        /** Optional extra rule: total wingspan of the chosen cards must be below this. */
        maxTotalWingspan?: number;
      }
  );

export type PromptKind = Prompt["kind"];

/** A prompt spec before the engine assigns it an id/player. */
export type PromptSpec = DistributiveOmit<Prompt, "id" | "player">;
type DistributiveOmit<T, K extends keyof any> = T extends any ? Omit<T, K> : never;

// ── Actions (what players send; the whole game is the list of these) ──

export interface Action {
  /** player index */
  p: number;
  /** prompt id being answered */
  id: number;
  /** the answer */
  a: Answer;
  [key: string]: Answer;
}

// ── Events (what happened; drives animations and the log) ──

export type CardKind = "bird" | "bonus" | "hummingbird";

export type GameEvent =
  | { t: "log"; text: string; player?: number }
  | { t: "card"; kind: CardKind; cardId?: number; faceUp: boolean; from: string[]; to: string[] }
  | { t: "food"; food: FoodType; from: string[]; to: string[] }
  | { t: "egg"; from: string[]; to: string[] }
  | { t: "cube"; color: string; from: string[]; to: string[] }
  | { t: "token"; group: HummingbirdGroup; from: string[]; to: string[] }
  | { t: "pulse"; at: string[] }
  | { t: "roll" }
  /** A sound cue (played in order with the animations; `times` plays overlapping copies a moment apart). */
  | { t: "sound"; name: SoundName; times?: number };

/** Sound effects, named after their files in /sound. Some are also inferred from other events (see the UI's sounds.ts). */
export type SoundName =
  | "summon"
  | "specialsummon"
  | "activate"
  | "addcounter"
  | "coinflip"
  | "gainlp"
  | "draw"
  | "equip"
  | "destroyed"
  | "set"
  | "diceroll"
  | "phase"
  | "nextturn"
  | "damage"
  | "deck";

export interface EventFrame {
  event: GameEvent;
  /** State right after this event (only recorded when the engine is animating). */
  state: GameState | null;
}
