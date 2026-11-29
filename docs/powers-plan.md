# Bird Powers Plan

707 birds have 701 powers, but only **561 distinct power texts**. Powers are keyed by **text**, so a power written once covers every bird that shares it.

| Colour | Distinct texts | Trigger | When it runs |
|---|---|---|---|
| Brown | 317 | "When activated" | During gain food / lay eggs / draw cards, after the base action, right to left |
| White | 105 | "When played" | Right after the bird is placed (also for birds played by other powers) |
| Teal | 56 | "Round end" | At round end, **before** goal scoring. First player first, then clockwise; each player's birds go forest→wetland, left→right |
| Pink | 46 | "Once between turns" | **At the end of another player's turn** (see below) |
| Yellow | 39 | "Game end" | At game end, before final scoring, in the same order as teal |

## Framework

### 1. Effect combinators (`src/engine/powers/lib.ts`)
Each power is an `Effect`: a small generator `(ctx) => Flow<boolean>`. It returns whether it "did" something, which is what drives "If you do…" and predator success.

The building blocks are typed, data-like calls, composed instead of written from scratch:

```ts
"Tuck 1 [card] from your hand behind this bird. If you do, draw 1 [card].":
  ifDone(tuckFromHand(1), drawDeck(1)),
"Roll all dice not in birdfeeder. If any are [fish], cache 1 [fish] from the supply on this bird.":
  ifDone(rollOutside("fish"), cacheSupply("fish", 1)),
"All players gain 1 [fruit] from the supply.":
  allPlayers(gainSupply("fruit", 1)),
```

- **Resources:** gain from the supply or feeder, cache, lay eggs (with filters), draw from deck or tray, tuck from hand, deck or tray, discard food/egg/card, bonus cards (draw N keep K), hummingbird actions, move eggs.
- **Combinators:** `seq`, `ifDone(cost, effect)`, `oneOf(...)` (player chooses), `allPlayers`, `otherPlayers`, `chooseOtherPlayer`, `repeat`, `forEach(count, effect)`.
- **Filters:** the same `matches`-style predicates used for scoring (nest, habitat, wingspan, food in cost, power colour).
- **Escape hatch:** a power can be a hand-written generator using the same context. That's how the few truly unique cards are done.

### 2. Registries (`src/engine/powers/{brown,white,pink,teal,yellow}.ts`)
- Each file is a map from power text to Effect.
- A coverage test lists every power text that has no implementation.
- Unimplemented powers log "not automated yet" and do nothing, so the game is always playable.

### 3. Input rules
- **Optional powers ("you may"):**
  - Pure-benefit powers run automatically.
  - Powers with a cost ask through their cost step, which has a skip button, so declining the cost means not using the power.
- **Forced choices auto-resolve,** as everywhere else in the engine.

### 4. Pink powers: end of the other player's turn
- **Recording:** during a player's turn, the engine records **turn events**:
  - the action taken (gain food / lay eggs / draw cards)
  - birds played (habitat, cost, power colour, nest)
  - food gained (type, from feeder or supply)
  - cache and tuck events (including tucks onto flocking birds)
  - feeder resets (with the faces rolled)
  - bonus card draws
  - predator successes
  - upgrade trades
- **Checking:** at the end of that turn, each **other** player in clockwise order (starting left of the active player) checks their pink birds against the recorded events.
- **Resolving:** each matching pink power resolves then (asking its owner only when there is a real choice).
- **Once between turns:** each pink bird can fire **once between its owner's turns**. The flag resets when the owner's own turn starts.

### 5. Teal and yellow
- **Teal:** runs at round end before goal scoring.
- **Yellow:** runs at game end before scoring.
- **Scoring modifiers:** some yellow and teal birds change scoring rather than doing something. Examples are "counts double toward the round goal", "counts double for bonus cards" and "copy a neighbour's bonus card". These are handled as flags read by `scoring.ts`.

### 6. Playing extra birds (white and some brown/teal/yellow)
- **One routine:** `playBird(g, p, opts)` is the same routine as the play-a-bird action. Options include:
  - allowed habitats
  - egg discount, or ignoring the egg cost
  - ignoring 1 food or egg
  - free play
  - playing from the tray or from a drawn set of cards
  - whether the new bird's power runs
- **Powers of the new bird:** a bird played this way triggers its own white power.

## Order of work
1. **Framework:** move the shared game operations into `ops.ts`, then add the power context, the combinators, the registry and a coverage test.
2. **Hooks:** add the trigger hooks (white, brown, teal, yellow), the turn-event log and the pink end-of-turn pass.
3. **One-shot colours:** implement yellow, teal and pink. They are mostly single-sentence effects.
4. **White:** most white powers are bonus cards, "play an additional bird", or "lay/tuck/draw for each…".
5. **Brown:** the most common templates first, then the long tail.
6. **Fuzz:** a bot plays full games with real powers, and every implemented power is run on random boards to check it never crashes or deadlocks.

## Deferred (hard; come back at the end)
- **Southern Cassowary:** replace a forest bird with this one.
- **Sideways birds:** cover 2 spaces. This needs a board-model change.
- **"Play this bird on top of another bird":** 4 cards.
- **Paying costs another way:** "pay 1 card instead of each rodent" (Bonelli's/Eastern Imperial Eagle) and "spend food cached on this bird when paying".
- **Copying powers or bonus cards:** copying another player's power, copying a neighbour's bonus card, and revealing a bonus card that all players score.
- **Moving birds between player mats:** moving this bird to a neighbour's player mat.
- **Goal-tile tricks:** caching the round goal tile, and placing eggs on empty slots that pay future egg costs.

## Status (2026-11-28)
- **All 707 birds are automated** (all 561 power texts).
- **Play-time powers** are handled inside `playBird` (`src/engine/ops.ts`):
  - **Sideways birds:** cover 2 columns (`span: 2`). They pay the egg cost of their first column.
  - **"Play on top of another bird":** free. The covered bird becomes a tucked card, and its eggs and food are discarded.
  - **Southern Cassowary:** replaces a forest bird with no egg cost, then lays 4 eggs and gains 2 fruit.
  - **Bonelli's / Eastern Imperial / Eurasian Sparrowhawk / Northern Goshawk:** may pay a card per rodent. The cards are tucked.
- **Columns:** board columns are computed with `slotsUsed` / `columnOf` / `birdIndexAtColumn` (`rules.ts`). Column-based powers, goals and bonus cards use these, so they handle sideways birds.
- **Daurian Jackdaw:** caches the round's goal tile. That round has no goal scoring, every later round has 1 more turn, and the tile scores as 1 cached food.
- **Rufous Hornero:** puts an egg on the first empty slot of each habitat. It counts toward the next bird's egg cost there.
- **Western Yellow Wagtail:** counts twice for count-based bonus cards.
- **Tests:**
  - `src/engine/powers.test.ts` checks every registry key against the card texts, runs every power on 3 randomized boards, and prints coverage.
  - `src/engine/deferred.test.ts` covers the play-time and scoring powers above.
- **Spending cached food:** birds whose power lets you spend food cached on them do so through `spendablePool` / `spendFoodLast` (`ops.ts`). The supply is always used first and cached food last.
  - "At any time" seed birds work everywhere: bird costs, power costs and the trades on the player mat.
  - The invertebrate bird works whenever it has an egg on it.
  - The discard-pile bird works only for power costs.
  - The seed/fruit bird's cached food counts as any non-nectar food when paying for a bird.
- **"Roll any N dice":** the player picks real dice (outside or in the birdfeeder), and their faces change. Any birdfeeder dice picked are taken out of the feeder afterwards.
- **Optional powers:** brown powers that are pure benefit always run. Powers with a cost let you decline at the cost step.
