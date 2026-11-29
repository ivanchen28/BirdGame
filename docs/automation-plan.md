# Automation Plan: Manual Sandbox → Rules Engine

Goal: replace the manual "move any piece anywhere" sandbox with a rules engine that runs the game itself. Players only make real decisions ("Lay 1 egg — click a bird"). Everything forced or automatic just happens, with short animations so everyone can follow it.

**Bird powers are implemented last.** Until then, every power falls back to a "resolve manually" prompt, so the game stays playable at every phase.

---

## 1. Rules digest (what the engine must enforce)

These rules are taken from the base, European, Oceania and Americas rules, plus the rulings already in `assets/data/general.json`. The mat numbers come from what `GameBoard.tsx` already draws (an Oceania-style mat with a hummingbird overlay). **Items marked ❓ are listed in §9 for you to confirm against your physical copy.**

### Setup
- Bird deck: shuffle it. Bird tray: 3 cards face up. Bonus deck: shuffle it. Hummingbird deck: shuffle it, and put 5 in the garden. Feeder: roll 5 dice (2 base + 3 nectar, as in `createFeederDice`). Round-end goals: draw 4 at random.
- Each player gets:
  - 5 birds and 2 bonus cards.
  - 1 of each food: invertebrate, seed, fish, fruit, rodent, nectar.
  - 1 hummingbird placed on the grassland.
  - A random hummingbird track pattern.
- **Keep step (simultaneous):** each player keeps any number of their 5 birds and discards 1 food per bird kept. They also keep 1 of the 2 bonus cards.
  - ❓ The current Lobby code skips this step. It deals everything and keeps all of it.
- A random player is first.

### Round structure
- 4 rounds. Each player gets 8 / 7 / 6 / 5 action cubes in rounds 1 / 2 / 3 / 4. Turns go clockwise from the first player, one cube per turn, until everyone is out of cubes.

### Turn: choose 1 of 4 actions

**Play a bird**
1. Choose a bird from your hand and a habitat it can live in. It goes in the leftmost empty slot.
2. Pay the egg cost for that column: `[0, 1, 1, 2, 2]`.
3. Pay the food cost:
   - "/" means you pay any one of the listed foods. `*` marks an alternate cost.
   - Nectar is wild.
   - Any 2 food can substitute for 1 food of any type (`[wild][wild] → [wild]`).
4. A cube goes on the play-a-bird row.
5. The bird's white "when played" power resolves.

**Gain food / Lay eggs / Draw cards**
1. The cube goes on the leftmost uncovered space in that habitat row, which is the column given by the number of birds in the row.
2. Gain that column's base amount (`COLUMN_ICON_COUNTS = [1, 2, 2, 2, 3]`, plus the row-end space).
3. Take the column's optional trade:
   - Forest: discard 1 card → +1 die.
   - Grassland: discard 1 card or food → +1 egg.
   - Wetland: discard 1 egg or nectar → +1 card.
4. In forest and wetland columns 1 and 3, you may discard 1 food to **reset** the feeder or the tray.
5. Other players' pink powers that trigger on this action resolve next. Each player resolves theirs in clockwise order, after you collect your resources and before any brown powers.
6. **Hummingbird action** (Americas):
   - If the space where your cube ended is empty, attract a hummingbird and gain its benefit.
   - If it's occupied, return that hummingbird to the garden and advance your track.
   - ❓ The exact timing relative to brown powers and to the space is unclear.
7. **The cube moves left**, activating each brown power in that row from right to left. Every brown power is optional ("you may").

### Gaining food from the feeder
- Take dice one at a time.
- Before each take, if every die left in the feeder shows the same face (even if only 1 die is left), you may reroll all of them.
- If the feeder runs empty, reroll all 5 dice.
- A two-food face (for example invertebrate/seed) means you choose which food to take.
- **Every gain is "up to":** you may take less than you're allowed.

### Laying eggs
- Spread the eggs over any of your birds, up to each bird's egg limit.

### Drawing cards
- Each card comes from either the tray or the deck, so you can mix them.
- The tray doesn't refill until the end of your turn.

### End of turn
- Resolve any "at the end of your turn" effects, in any order.
- Refill the tray to 3 and the garden to 5.
- Pass the turn to the next player.

### End of round, in this order (per the Oceania end-of-round reference)
1. Teal round-end powers.
2. Discard unused nectar (Oceania rules). Spent nectar stays on the habitats.
3. Score the round-end goal (competitive placements, with tied players splitting the points, rounded down).
4. Remove the action cubes.
5. Discard and refill the tray. Discard and refill the garden.
6. If this was round 4, go to game end. Otherwise pass the first-player token clockwise.

### Game end
1. Yellow game-end powers.
2. Score:
   - Bird VP
   - Bonus cards
   - Round goals
   - 1 point per egg, per cached food and per tucked card
   - Nectar majority per habitat (5 points for the most, 2 for second most; ties split)
   - Hummingbird track (`POINTS_BY_ROW = [-3, 0, 1, 2, 3, 4, 6, 8, 10]`)
3. Tiebreak: unused food.

---

## 2. Architecture

```
src/engine/            ← pure TypeScript: no React, no Liveblocks, no Math.random
  state.ts             GameState type + createGame(config, seed)
  rng.ts               seeded RNG whose state lives inside GameState
  actions.ts           Action union (what players send)
  prompts.ts           Prompt union (what the engine asks for)
  events.ts            GameEvent union (what happened → drives animations + log)
  engine.ts            replay(actions) → { state, prompts, events, log }
  flow/                setup, turn, actions (playBird/gainFood/layEggs/drawCards), roundEnd, gameEnd
  rules/               costs, feeder, matches() filters, scoring, mat definition
  powers/              (last phase) effect pieces + interpreter + custom registry
src/net/               Liveblocks adapter: subscribe to the action log, push actions
src/ui/                existing components, now driven by engine state + prompts
```

### Core loop
1. Liveblocks stores **only** the config, the seed and an append-only `LiveList<Action>`.
2. Every client runs `replay(actions)` and gets the identical `GameState`, the open `Prompt`s, and the `GameEvent`s produced by the newest action.
3. A player answers a prompt, which pushes an `Action`. Liveblocks orders it, every client applies it, and every client animates the resulting events.
4. Invalid or stale actions (wrong player, illegal choice, or a prompt that has already been answered) are **skipped the same way on every client**. That's the only validation you need for honest friends.

### Prompts with generators
- The game flow is written as TypeScript generator functions that `yield` a prompt and receive the answer:
  ```ts
  function* layEggs(ctx, count) {
    for (let i = 0; i < count; i++) {
      const target = yield* ctx.ask(ctx.active, { kind: "chooseBird", filter: hasEggSpace, optional: true,
                                     label: `Lay ${count - i} more egg(s)` });
      if (!target) break;
      ctx.layEgg(target);          // emits { kind: "eggLaid", bird } event
    }
  }
  ```
- Generators can't be saved to storage. That's fine, because state is always rebuilt by replay: the generator reruns, and each `ask` is fed the logged answer until the log runs out.
- **Replay is incremental.** Clients keep the live engine instance and feed it only the new actions. A full replay happens only when a client joins or someone undoes. A whole game is a few hundred actions, so even a full replay takes milliseconds.
- Prompts are addressed to a player, and **several can be open at once.** That covers the simultaneous keep step at setup, pink powers, and "all players" effects. The engine resumes once the answers it needs have arrived.

### "As little input as possible" (auto-resolution rules in the engine)
- **Forced choices are auto-answered.** If there's exactly one legal answer, or every legal answer gives the same result, the engine picks it. Examples: only one bird can take an egg, or the feeder offers one food type.
- **Gains you're entitled to happen without a click.** Draws from the deck happen automatically when the tray is empty. "Gain X from supply" happens automatically.
- **Some prompts need a real choice, but default to the common answer.** Taking dice from the feeder, a tray card versus a deck draw, and choosing birds or targets are prompts. They highlight the legal targets and offer a "Skip / done" button.
- **Optional powers prompt once.** The default is "Use", and there's a per-player setting to auto-use or auto-skip some of them later.

### Escape hatch (kept from the current app)
- The current manual mutations become logged `adjust` actions: add or remove food, eggs or cards.
- They're available behind a "Fix" menu, and the log shows them to everyone.
- They're also how players resolve powers that aren't implemented yet.

---

## 3. Liveblocks changes

| Change | Needed? | Notes |
|---|---|---|
| **New room id per game** (e.g. `wingspan-v2-<code>`) | **Yes** | `initialStorage` only applies to brand-new rooms, so the existing `wingspan-game` room keeps its old storage shape. The lobby creates or joins a room by code. This also allows more than one game at a time and keeps finished games around for stats. |
| New storage shape | Yes (code only) | `{ version, config, seed, players: {name,color}[], actions: LiveList<Action> }`. Per-player fields move into the engine state. |
| Dashboard settings | Probably none | Rooms are created automatically with the public key. If creating a room gets denied, check the public key's room permissions in the Liveblocks dashboard. |
| Storage size | Fine | The Free plan allows 10 MB per room, and an action log is about 100 KB. |
| Presence | Keep | Names and colors, plus "hovering card X" later if wanted. |
| Secret key + REST API | Later (stats) | A GitHub Action reads finished rooms using a secret key stored as a repository secret. It never goes to the browser. |

---

## 4. UI and animations

### Prompt bar
- A fixed banner at the top shows the active prompt, e.g. "Lay 2 eggs — click a bird".
- It has `Skip` and `Done` buttons, plus `Undo` when allowed.
- Other players see "Waiting on Alex: choosing food".

### Highlighting
- Each prompt carries its legal targets. Components highlight those targets and accept clicks only on them.
- This replaces the ad-hoc `placingBird`, `layingEggs` and similar state in `App.tsx`.

### Animations (driven by `GameEvent`s, not by diffing state)
1. **Anchors:** each zone registers a DOM anchor through `useZoneAnchor(zoneId)`. Zones include the deck, tray slot *n*, a player's hand, a bird slot, the feeder, each die, and food chips.
2. **Animation layer:** one overlay plays each event as a "ghost" (card back, die, egg or food icon) flying from the source rect to the target rect. It uses `@react-spring/web`, which the project already depends on.
3. **Timing:**
   - About 250 ms per move, with events in the same batch staggered by about 60 ms.
   - The queue speeds up when it backs up.
   - There's a "speed" setting.
   - The queue is skipped for catch-up replay (joining the game, or a hidden tab).
4. **No flicker:** the item that's arriving is hidden at its destination until its ghost lands.
5. **Other players' actions:**
   - They animate if you're looking at their board.
   - If you aren't, a toast and the log line show what happened, plus a badge on their tab.
   - Optional: auto-follow the active player's board.

### Log panel
- Shows a readable line for every event, e.g. "Sam drew 2 cards (1 from tray: Mallard)".
- The log is also the base for stats later.

### Undo
- The acting player can undo back to the last point where no hidden information came out. Drawing from the deck, rolling dice, or another player answering a prompt all reveal information.
- The engine computes that checkpoint. Undo is a logged `undo` action that every client treats as "ignore the actions after index X".

---

## 5. Phases (each one ships a playable game)

### Phase 0: Engine foundation
- Add **Vitest**.
- Create `src/engine` with the state types, a seeded RNG (sfc32/mulberry32, with RNG state inside `GameState`), Action/Prompt/Event types, a replay driver, and the `ask` and auto-resolve helpers.
- Write a mat definition table for column amounts, trades, resets, egg costs and the row end, so the numbers live in one place.
- **Done when:** a test replays a log of scripted actions to a known state, and two replays of the same log give identical results.

### Phase 1: New storage and the lobby
- Room codes. Lobby join and leave become actions, and the host's "Start game" is an action with a config: which expansions are on, and the player order.
- `src/net` subscribes to the `LiveList`, feeds the engine and exposes `useGame()`, which returns `{ state, myPrompts, events, send }`.
- **Done when:** two browser tabs join the same code and see the same seeded setup.

### Phase 2: Automated setup
- Deal the cards and food.
- Run the simultaneous keep step (choose birds, discard food, keep a bonus card).
- Add the starting hummingbird and pick the first player.
- **Done when:** all players finish the keep step in parallel and the game moves into round 1 on its own.

### Phase 3: Turn engine (the core of this work)
- Turn order, cubes per round, and the choose-an-action prompt.
- Gain food:
  - Feeder rules: rerolls, emptying, dual faces, nectar.
  - The column trade and the feeder reset.
- Lay eggs: egg limits.
- Draw cards: tray or deck, the trade, and the tray reset.
- Play a bird: the cost solver for OR costs, wild 2-for-1 and nectar, plus egg costs and habitat checks.
- The brown-power walk from right to left. **Every power prompts "Resolve manually: \<power text\>"** for now.
- Pink triggers go to their owners as "Resolve manually" prompts too.
- The hummingbird action, attract and return, and track advancement.
- End of turn: refill the tray and the garden.
- **Done when:** a full 4-player round plays with no manual fixes, apart from bird powers.

### Phase 4: Filters, round end and game end
- `matches(subject, filter, ctx)`: the predicate format from our earlier discussion. It needs to be built now, because goals and bonus cards depend on it.
- Write evaluators for the **54 round-end goals**:
  - Most are just `count(matching birds or eggs)`.
  - The rest are one-off functions: "sets of eggs", "filled columns", "different point values".
- Run the round-end sequence: teal powers (manual for now), nectar, goal placement scoring, cube reset, tray and garden reset, passing the first player.
- Game-end scoring for the **55 bonus cards** (data plus `matches`), nectar majority, the hummingbird track, and the tiebreak. Then a final score breakdown screen.
- **Done when:** a whole game plays from start to final scores.

### Phase 5: UI pass
- The prompt bar, legal-target highlighting, the anchors and animation layer, the log panel, undo, and following other players.
- Remove the old local UI state from `App.tsx`. The 1,349-line `App.tsx` should shrink a lot.
- **Done when:** a game is comfortable to follow without anyone narrating out loud.
- **Note:** this phase can start next to Phase 3, since prompts and events are defined in Phase 0.

### Phase 6: Robustness
- A random-legal-move bot plays thousands of seeded games in Vitest. It catches crashes, deadlocks, and prompts that offer no legal answer.
- The same bot can later help with balance stats.
- Reconnect and late-join catch-up, plus tidy handling of stale actions.

### Phase 7: Bird powers (last)
- Build the effect pieces, the interpreter, and `powers.json` keyed by bird id.
- Convert the cards in batches by template, most common first. Brown and white first, then pink (which needs the interrupt prompts), then teal and yellow.
- A test per template, with each card's power text kept in the test name.
- Any card without an entry keeps the "resolve manually" fallback, so this phase can ship one batch at a time.

### Phase 8 (later): Stats
- When a game ends, write `{config, seed, actions}` into storage as "finished".
- A scheduled GitHub Action pulls finished rooms through the REST API and commits `data/games/<id>.json`.
- A stats page replays those logs.

---

## 6. Mapping from the current code

| Current | Becomes |
|---|---|
| `useStorage(root.player1..4)`, decks, tray, feeder | `useGame().state` (derived by the engine) |
| ~40 `useMutation`s in `App.tsx` / `BirdFeeder.tsx` / `Lobby.tsx` | Engine flow code plus logged `adjust` actions (Fix menu) |
| `placingBird`, `layingEggs`, `cachingFood`… local UI state | The current `Prompt` and its legal targets |
| `Math.random()` in `shuffle`, `rollDie`, the first player | The engine's seeded RNG (dice *positions* in the feeder UI can stay random, since they're cosmetic) |
| `createInitialStorage`, `startGame`, `resetGame` | `createGame(config, seed)` plus a new room |
| Display components (`BirdCardDisplay`, `GameBoard`, `HummingbirdTrack`…) | Kept. They get `highlighted`/`onPick` from prompts instead of a dozen callbacks |

---

## 7. Risks
- **Rules accuracy:** expansion rules interact with each other. The mitigation is §9's questions, the rulings file, and the manual fallback.
- **Interrupt UX:** pink powers and "all players" effects stall the active player. Mitigations: a waiting banner, a per-player "auto-decline pink powers I can't use" option, and auto-resolution of forced choices.
- **Determinism bugs:** these show up as a client desyncing. The mitigation is a state hash after each action, compared against Liveblocks presence, with a "desync detected — resync" message.
- **Scope:** Duet mode (Asia), Automa and 5+ players are out of scope unless you say otherwise.

## 8. Testing strategy
- Unit tests per rule: the cost solver, the feeder, egg limits and goal scoring.
- Scripted full-turn tests.
- The random bot fuzzing from Phase 6.
- Manual two-tab playtests at the end of each phase.

## 9. Rule decisions (answered 2026-11-28)
1. **Keep step:** players choose which birds to keep (1 food each) and keep 1 of 2 bonus cards.
2. **Mat:** the Oceania board, as drawn in `GameBoard.tsx` (encoded in `MAT` in `src/engine/rules.ts`).
3. **Hummingbird action:** after all brown powers, one hummingbird action (attract if the space is empty, return if occupied) for that habitat. Reaching a hummingbird icon on the track chains a bonus hummingbird action.
4. **Nectar:** unused nectar is discarded at round end; 5/2 majority per habitat at game end.
5. **Goal board:** green side (players compete for placements).
6. **Expansions:** always all on.
7. **Duet:** not for now.

## 10. Status
- Phases 0–5 are implemented: `src/engine` (rules engine + tests), `src/net/useGame.ts` (Liveblocks action log), and `src/ui` (prompt bar, animations, setup, log, final scores).
- **Placeholder powers:** every bird is treated as a brown power that draws 1 card from the deck. Real powers are Phase 7.
- Not yet: a "Fix" menu for manual adjustments, desync detection, and stats export.
