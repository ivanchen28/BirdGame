import { allBirdIds, allBonusIds, allGoalIds, allHummingbirdIds, getGoal } from "../cardLookup";
import { BaseFaces, createPlayer, FoodTypes, HabitatTypes, NectarFaces, type Die, type HabitatType, type Player } from "../types";
import { ask, askAll, type Engine, type Flow, type GameSetup } from "./engine";
import {
  allRefs,
  A,
  birdsAt,
  chooseCards,
  chooseSpendFood,
  discardFromHand,
  drawCards,
  gainFromFeeder,
  hooks,
  hummingbirdAction,
  layEggs,
  locate,
  nameOf,
  playBird,
  playOptionsFor,
  record,
  refillGarden,
  refillTray,
  removeEgg,
  resetGarden,
  resetTray,
  rollAllDice,
  spendablePool,
  spendFood,
  spendFoodLast,
  turnFlags,
} from "./ops";
import { activateBrown, gameEndPowers, pinkPass, roundEndPowers } from "./powers";
import { randInt, seedRng, shuffleInPlace, type RngState } from "./rng";
import { ACTION_LABEL, birdsWithEggs, columnOf, eggSpace, MAT, slotsUsed, totalFood } from "./rules";
import { bonusScore, finalScores, scoreGoal } from "./scoring";
import type { ActionChoice, Answer, BirdRef, ChoiceOption, GameState, SetupAnswer } from "./types";

// ── Setup ──

function makeDie(rng: RngState, id: number, isNectar: boolean): Die {
  const possibleFaces = isNectar ? NectarFaces : BaseFaces;
  return { id, possibleFaces, currentFace: possibleFaces[randInt(rng, possibleFaces.length)], isNectar };
}

export function createGameState(setup: GameSetup): GameState {
  const rng = seedRng(setup.seed);
  const birdDeck = shuffleInPlace(rng, [...allBirdIds]);
  const bonusDeck = shuffleInPlace(rng, [...allBonusIds]);
  const hummingbirdDeck = shuffleInPlace(rng, [...allHummingbirdIds]);
  const goals = shuffleInPlace(
    rng,
    allGoalIds.filter((id) => getGoal(id).Goal !== "no goal"),
  ).slice(0, 4);

  const players: Player[] = setup.players.map(({ name, color }) => {
    const p = createPlayer(name, color);
    p.hummingbirdTrackPattern = shuffleInPlace(rng, [4, 4, 3, 2, 1]);
    p.actionCubes = 0;
    p.birdHand = birdDeck.splice(0, 5);
    p.bonusHand = bonusDeck.splice(0, 2);
    p.food = { invertebrate: 1, seed: 1, fish: 1, fruit: 1, rodent: 1, nectar: 1 };
    p.habitats.grassland.hummingbird = hummingbirdDeck.shift() ?? null;
    return p;
  });

  return {
    phase: "setup",
    round: 0,
    firstPlayer: randInt(rng, players.length),
    activePlayer: 0,
    players,
    birdTray: birdDeck.splice(0, 3),
    birdDeck,
    birdDiscard: [],
    bonusDeck,
    bonusDiscard: [],
    hummingbirdTray: hummingbirdDeck.splice(0, 5).map((id) => [id]),
    hummingbirdDeck,
    hummingbirdDiscard: [],
    roundEndGoalIds: goals,
    goalResults: [null, null, null, null],
    feederDice: [makeDie(rng, 0, false), makeDie(rng, 1, false), makeDie(rng, 2, true), makeDie(rng, 3, true), makeDie(rng, 4, true)],
    takenDice: [],
    feederRolls: 0,
    rng,
    final: null,
    turnEvents: [],
    extraTurns: players.map(() => 0),
  };
}

// ── Main flow ──

export function* mainFlow(g: Engine): Flow {
  hooks.habitatAction = habitatAction;
  hooks.bonusScore = bonusScore;
  yield* setupFlow(g);
  g.state.phase = "playing";
  for (let round = 0; round < 4; round++) {
    yield* roundFlow(g, round);
  }
  const s = g.state;
  g.logLine("── Game end powers ──");
  yield* gameEndPowers(g);
  s.phase = "ended";
  s.final = finalScores(s);
  const winners = s.final.filter((f) => f.rank === 1).map((f) => nameOf(g, f.player));
  g.logLine(`Game over! ${winners.join(" & ")} ${winners.length > 1 ? "win" : "wins"}.`);
}

function* setupFlow(g: Engine): Flow {
  const s = g.state;
  g.logLine("Choose which birds and bonus card to keep. Discard 1 food (not nectar) for each bird you keep.");
  const answers = yield* askAll(
    s.players.map((pl, p) => ({
      player: p,
      spec: {
        kind: "setup" as const,
        text: "Keep birds (1 food each) and 1 bonus card",
        options: [] as [],
        birds: [...pl.birdHand],
        bonus: [...pl.bonusHand],
      },
      validate: (a: Answer) => validSetup(pl, a),
    })),
  );
  answers.forEach((a, p) => {
    const ans = a as SetupAnswer;
    const pl = s.players[p];
    for (const id of pl.birdHand) {
      if (!ans.birds.includes(id)) {
        s.birdDiscard.push(id);
        g.emit({ t: "card", kind: "bird", cardId: id, faceUp: true, from: A.hand(p), to: A.discard });
      }
    }
    pl.birdHand = pl.birdHand.filter((id) => ans.birds.includes(id));
    for (const id of pl.bonusHand) if (id !== ans.bonus) s.bonusDiscard.push(id);
    pl.bonusHand = [ans.bonus];
    for (const f of ans.discard) spendFood(g, p, f);
    g.logLine(`${pl.name} kept ${ans.birds.length} bird${ans.birds.length === 1 ? "" : "s"}.`, p);
  });
  g.reveal();
}

function validSetup(pl: Player, a: Answer): boolean {
  if (!a || typeof a !== "object" || Array.isArray(a)) return false;
  const ans = a as Partial<SetupAnswer>;
  if (!Array.isArray(ans.birds) || !Array.isArray(ans.discard) || typeof ans.bonus !== "number") return false;
  if (new Set(ans.birds).size !== ans.birds.length) return false;
  if (!ans.birds.every((id) => pl.birdHand.includes(id))) return false;
  if (!pl.bonusHand.includes(ans.bonus)) return false;
  if (ans.discard.length !== ans.birds.length) return false;
  const left = { ...pl.food };
  for (const f of ans.discard) {
    if (!(FoodTypes as readonly string[]).includes(f) || f === "nectar" || left[f] <= 0) return false;
    left[f]--;
  }
  return true;
}

function* roundFlow(g: Engine, round: number): Flow {
  const s = g.state;
  s.round = round;
  for (const pl of s.players) {
    pl.actionCubes = MAT.cubesPerRound[round] + (s.bonusTurns ?? 0);
    pl.actionsThisRound = [];
  }
  g.logLine(`── Round ${round + 1} begins (${MAT.cubesPerRound[round] + (s.bonusTurns ?? 0)} actions each). ${nameOf(g, s.firstPlayer)} goes first. ──`);
  let current = s.firstPlayer;
  while (s.players.some((pl) => pl.actionCubes > 0)) {
    if (s.players[current].actionCubes > 0) {
      s.activePlayer = current;
      yield* turnFlow(g, current);
    }
    current = (current + 1) % s.players.length;
  }
  yield* roundEndFlow(g, round);
}

function* turnFlow(g: Engine, p: number): Flow {
  const s = g.state;
  const pl = s.players[p];
  s.turnEvents = [];
  pl.pinkUsed = [];
  g.emit({ t: "sound", name: "nextturn" });
  const options: ActionChoice[] = [];
  const playable = playOptionsFor(pl, { isAction: true }).map((o) => o.birdId);
  if (playable.length) options.push("playBird");
  options.push("forest", "grassland", "wetland");
  // Clicking a playable bird in the hand answers { play: id }: play a bird, with that bird already chosen.
  const answer = yield* ask<ActionChoice | { play: number }>(
    p,
    { kind: "action", text: "Choose an action", options, playable },
    {
      noAuto: true,
      validate: (a) =>
        (typeof a === "string" && options.includes(a as ActionChoice)) ||
        (!!a && typeof a === "object" && !Array.isArray(a) && playable.includes((a as { play: number }).play)),
    },
  );
  const choice: ActionChoice = typeof answer === "string" ? answer : "playBird";
  const preselect = typeof answer === "string" ? undefined : answer.play;
  pl.actionCubes--;
  pl.actionsThisRound.push(choice);
  if (choice === "playBird") {
    g.emit({ t: "cube", color: pl.cubeColor, from: A.cubes(p), to: A.pab(p) });
    pl.playABirdCubes++;
    yield* playBird(g, p, { isAction: true, preselect });
  } else {
    yield* habitatAction(g, p, choice);
  }
  yield* endOfTurnDiscards(g, p);
  settleCubes(g, p);
  refillTray(g);
  refillGarden(g);
  yield* pinkPass(g, p);
}

/** End of turn: an action cube still on a hummingbird space moves to the bottom of its row. */
function settleCubes(g: Engine, p: number) {
  const pl = g.state.players[p];
  for (const h of HabitatTypes) {
    const hab = pl.habitats[h];
    if (hab.activeCube == null) continue;
    hab.activeCube = null;
    hab.actionCubes++;
    g.emit({ t: "cube", color: pl.cubeColor, from: A.hb(p, h), to: A.usedCubes(p, h) });
  }
}

function* endOfTurnDiscards(g: Engine, p: number): Flow {
  const pl = g.state.players[p];
  const n = Math.min(pl.endOfTurnDiscard, pl.birdHand.length);
  pl.endOfTurnDiscard = 0;
  if (n <= 0) return;
  const chosen = yield* chooseCards(p, `End of turn: discard ${n} card${n > 1 ? "s" : ""} from your hand`, "bird", [...pl.birdHand], n, n);
  for (const id of chosen) discardFromHand(g, p, id);
}

// ── Gain food / lay eggs / draw cards ──

function tradeOptions(h: HabitatType, pl: Player, s: GameState): ChoiceOption[] {
  const opts: ChoiceOption[] = [];
  // Only offer an exchange whose extra egg / card could actually be gained.
  if (h === "grassland" && !allRefs(pl).some((r) => eggSpace(pl, r) > 0)) return opts;
  if (h === "wetland" && s.birdDeck.length + s.birdDiscard.length === 0) return opts;
  const hasEggs = birdsWithEggs(pl).length > 0;
  if (h === "forest" && pl.birdHand.length > 0) opts.push({ value: "card", label: "Discard 1 card → +1 food" });
  if (h === "grassland") {
    if (pl.birdHand.length > 0) opts.push({ value: "card", label: "Discard 1 card → +1 egg" });
    if (totalFood(spendablePool(pl, "other")) > 0) opts.push({ value: "food", label: "Discard 1 food → +1 egg" });
  }
  if (h === "wetland") {
    if (hasEggs) opts.push({ value: "egg", label: "Discard 1 egg → +1 card" });
    if (pl.food.nectar > 0) opts.push({ value: "nectar", label: "Discard 1 nectar → +1 card" });
  }
  if (opts.length) opts.push({ value: "skip", label: "No thanks" });
  return opts;
}

export function* habitatAction(g: Engine, p: number, h: HabitatType): Flow {
  const pl = g.state.players[p];
  const hab = pl.habitats[h];
  const col = slotsUsed(pl, h);
  hab.activeCube = col + 1;
  g.emit({ t: "cube", color: pl.cubeColor, from: A.cubes(p), to: A.slot(p, h, hab.birds.length) });
  g.logLine(`${pl.name} chose ${ACTION_LABEL[h].toLowerCase()}.`, p);
  record(g, p, { t: "action", action: h });

  // Optional reset (forest: birdfeeder, wetland: bird tray), offered together with the first pick of the
  // action itself — taking food / drawing straight away just skips it.
  const what = h === "forest" ? "birdfeeder" : "bird tray";
  const reset =
    MAT.hasReset(h, col) && totalFood(spendablePool(pl, "other")) > 0
      ? function* (): Flow<boolean> {
          const f = yield* chooseSpendFood(p, pl, "other", `Discard 1 food to reset the ${what}`, FoodTypes, true);
          if (!f) return false;
          spendFoodLast(g, p, f, "other", h);
          record(g, p, { t: "upgrade", kind: "food", food: f });
          if (h === "forest") rollAllDice(g, p);
          else resetTray(g);
          g.logLine(`${pl.name} reset the ${what}.`, p);
          return true;
        }
      : undefined;

  // The space's action
  const gainOne = function* (amount: number, withReset?: () => Flow<boolean>) {
    if (h === "forest") yield* gainFromFeeder(g, p, amount, { reset: withReset });
    else if (h === "grassland") yield* layEggs(g, p, amount);
    else yield* drawCards(g, p, amount, { reset: withReset });
  };
  yield* gainOne(MAT.baseAmount[col], reset);

  // Then the optional exchange(s) on this space for one more
  for (let t = 0; t < MAT.tradeTimes(h, col); t++) {
    const opts = tradeOptions(h, pl, g.state);
    if (opts.length === 0) break;
    const choice = yield* ask<string>(p, { kind: "choice", text: "Use the bonus on this space?", options: opts }, { noAuto: true });
    if (choice === "skip") break;
    if (choice === "card") {
      const card = yield* ask<number>(p, { kind: "handCard", text: "Choose a card to discard", options: [...pl.birdHand] });
      discardFromHand(g, p, card);
      record(g, p, { t: "upgrade", kind: "card" });
    } else if (choice === "food") {
      const f = yield* chooseSpendFood(p, pl, "other", "Choose a food to discard");
      if (f) {
        spendFoodLast(g, p, f, "other", h);
        record(g, p, { t: "upgrade", kind: "food", food: f });
      }
    } else if (choice === "egg") {
      const ref = yield* ask<BirdRef>(p, {
        kind: "boardBird",
        purpose: "removeEgg",
        text: "Choose a bird to discard an egg from",
        options: birdsWithEggs(pl),
      });
      removeEgg(g, p, ref);
      record(g, p, { t: "upgrade", kind: "egg" });
    } else if (choice === "nectar") {
      spendFood(g, p, "nectar", h);
      record(g, p, { t: "upgrade", kind: "food", food: "nectar" });
    }
    yield* gainOne(1);
  }

  // Brown powers, right to left (birds are looked up by id, since powers can move birds).
  const ids = birdsAt(pl, h)
    .map((b) => b.id)
    .reverse();
  const finalHabitat = yield* brownPass(g, p, h, ids);

  // Then one hummingbird action for this habitat: the cube waits on the hummingbird space
  // and drops to the bottom of the row at the end of the turn.
  const fh = pl.habitats[finalHabitat];
  fh.activeCube = 0;
  g.emit({ t: "cube", color: pl.cubeColor, from: A.slot(p, finalHabitat, finalHabitat === h ? fh.birds.length : 0), to: A.hb(p, finalHabitat) });
  yield* hummingbirdAction(g, p, finalHabitat);
}

/** Activate brown powers for the given birds (right to left). A power may move the cube to another row. */
function* brownPass(g: Engine, p: number, h: HabitatType, ids: number[]): Flow<HabitatType> {
  const pl = g.state.players[p];
  const hab = pl.habitats[h];
  turnFlags.redirect = undefined;
  for (const id of ids) {
    const ref = locate(pl, id);
    if (!ref || ref.habitat !== h) continue;
    const col = columnOf(pl, ref) + 1;
    if (hab.activeCube !== col) g.emit({ t: "sound", name: "phase" }); // the cube steps to the next bird
    hab.activeCube = col;
    g.emit({ t: "pulse", at: A.slot(p, h, ref.index) });
    yield* activateBrown(g, p, id);
    const to = turnFlags.redirect;
    if (to) {
      // The bird moved with the action cube: continue in the new habitat, left of the bird.
      turnFlags.redirect = undefined;
      hab.activeCube = null;
      const moved = locate(pl, id);
      const rest = moved ? birdsAt(pl, to).slice(0, moved.index).map((b) => b.id).reverse() : [];
      g.logLine(`${pl.name} continues the turn in the ${to}.`, p);
      return yield* brownPass(g, p, to, rest);
    }
  }
  hab.activeCube = null;
  return h;
}

// ── Round end ──

function* roundEndFlow(g: Engine, round: number): Flow {
  const s = g.state;
  g.logLine(`── Round ${round + 1} ends ──`);
  s.turnEvents = [];
  yield* roundEndPowers(g);

  // Discard unused nectar
  s.players.forEach((pl, p) => {
    if (pl.food.nectar > 0) {
      for (let i = 0; i < pl.food.nectar; i++) g.emit({ t: "food", food: "nectar", from: A.supply(p, "nectar"), to: A.foodBank });
      pl.food.nectar = 0;
    }
  });

  // Score the round goal (unless its tile was taken by a power)
  const goal = getGoal(s.roundEndGoalIds[round]);
  const cancelled = !!s.goalCancelled?.[round];
  if (cancelled) g.logLine("The goal tile was taken this round — no goal is scored.");
  const results = cancelled ? s.players.map(() => ({ count: 0, placement: 3, points: 0 })) : scoreGoal(s, round);
  s.goalResults[round] = results;
  results.forEach((r, p) => {
    const pl = s.players[p];
    if (cancelled) return;
    pl.roundEndTokens.push({ round, placement: r.placement });
    g.emit({ t: "cube", color: pl.cubeColor, from: A.cubes(p), to: A.goal(round, r.placement) });
    g.logLine(`${pl.name}: ${r.count} for "${goal.Goal}" → ${r.points} point${r.points === 1 ? "" : "s"}.`, p);
  });

  // Clear action cubes
  for (const pl of s.players) {
    pl.playABirdCubes = 0;
    for (const h of HabitatTypes) {
      pl.habitats[h].actionCubes = 0;
      pl.habitats[h].activeCube = null;
    }
  }

  if (round < 3) {
    resetTray(g);
    resetGarden(g);
    s.firstPlayer = (s.firstPlayer + 1) % s.players.length;
  }
}
