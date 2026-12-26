# Phase D: persistent statuses and the shared gameplay clock

Implemented the October 16, 2026 plan; final verification ran October 17 while
preserving the existing workspace changes. This report separates focused
acceptance from the repository-wide gate.

## Implementation

- World-owned Status Effect definitions, validated scripts and literal references,
  ordinary editor CRUD/forms after Moves, package round-trip, and World-configured
  modifier caps. No default World or format-version migration was introduced.
- Concrete member-owned single instances, intensity/refresh policies, chronological
  application order, stable source incarnations, bounded scalar script state, and
  configurable map/battle/death/revival persistence.
- A session-owned logical clock shared by successful player cell steps, explicit
  Wait, and fully completed battle rounds. No individual-action or wall-time ticks.
  Interrupted/fled partial rounds contribute zero units.
- Application-relative complete-unit rounding: application during a round skips
  that partial round, then receives the authored number of full units. This can
  extend duration by less than one round and never shortens it. A flee retires the
  partial unit, so the next exploration step is immediately eligible. This is the
  documented rounding alternative allowed by the plan; fractional action ticks
  are not invented.
- Off-map member-local poison/healing and expiration use the same authoritative
  member state. There is no remote scene/AI/tile simulation or replayed UI. Dead
  NPCs remain dead on re-entry and do not produce duplicate rewards.
- Equipment-aware chronological stat/trait modifiers, linear or compound stack
  scaling, safe numeric saturation, final authored caps, max-HP clamping, and live
  numeric sight invalidation without clearing remembered exploration.
- Shared HP settlement for battle effects and ordinary scripted party damage,
  validated before-damage adjustments, queued after-damage/death reactions,
  immutable per-hit outcomes, stable reaction ordering, exchange suppression,
  and diagnostic total/depth budgets. Before-damage handlers also queue authored
  damage/healing requests in that same exchange; handler failures are contained.
- Battle action restrictions/replacement/target/cost hooks, execution-time PP
  validation, pending-only Speed reorder and queue refresh. Reactions and action
  hooks settle before Phase C response facts/presentation; the central action
  loop still owns progression and cancellation.
- Clock and player/authored/spawned status save validation before mutation and
  restoration before map lifecycle/rendering. Open rounds/exchanges cannot be
  saved. Legacy status-free snapshots remain accepted.

Persuasion enrage uses the explicit existing encounter-only compatibility adapter,
cleared on start/end, with no duplicate persistent implementation. Initial authored
status arrays are explicitly rejected/deferred; gameplay scripts apply starting
statuses through the validated API. Full Confusion/Charm/etc., accuracy, Defend
balance, general resurrection and cross-party effects remain the plan's follow-ups.

The [authoring guide](../README-BAStard-status-effects.md) documents the exact
schema, helpers, permissions, counter/cap arithmetic and timing. The optional
[example package](../examples/phase-d-status-effects.tqworld) demonstrates Poison,
Strength Boost, Double Power, numeric Blindness and Retaliation using authored
definitions and scripts. Its NPC Touch starts combat and applies Retaliation;
the browser acceptance loads and plays that actual package.

## Regression evidence

The new definition/service/real-bridge tests cover independent member state,
stack caps and refresh ordering; invalid save rejection; time versus activation
exhaustion; application at different action positions and across cancellation;
transaction-wide tick snapshots; additive/multiplicative arithmetic, equipment,
zero baselines, overflow and HP invariants; shield/Retaliation/death settlement;
removed subscribers and source incarnations; budget/error containment; final PP
cost and pending Speed order; authored Healing Tiles after flee; scripted battle
and exploration item lifecycle; and spawned/off-map state restoration.

The non-browser command is:

```sh
rg --files tests/suites -g '*.cjs' | \
  rg -v '(Browser|browser|Menu/directMenus)' | \
  xargs node --test --test-concurrency=4
```

The final non-browser run passed **822/822**, with **0 skipped/cancelled**.
The new suites contribute 3 definition tests, 10 status-service tests and 13
real World/bridge gameplay tests. Syntax and whitespace checks also passed.

Real Firefox acceptance includes editor Status Effect CRUD/diagnostics/caps,
export/import, Test and standalone gameplay, poison across flee/move/Wait/map
changes, 60/50/40 Strength arithmetic, finite two-owner Retaliation, visible
Blindness and remembered cells, atomic save rejection/restore, Test-tab response
cancellation and the optional example package. Existing Phase C/C4/party/save
workflows retain their assertions, with no skipped browser cases counted as passes:

```sh
BASTARD_BROWSER=firefox node --test --test-concurrency=1 \
  tests/suites/Editor/statusEffectsBrowser.cjs \
  tests/suites/Editor/learnedMoveBattleBrowser.cjs \
  tests/suites/Editor/scriptBattleBrowser.cjs \
  tests/suites/Editor/itemTargetingBrowser.cjs \
  tests/suites/Editor/partyFoundationBrowser.cjs \
  tests/suites/Editor/saveStateBrowser.cjs
```

The final combined run passed **22/22**, with **0 skipped/cancelled**, using
**Firefox 157.0**. A subsequent focused status run, expanded to exercise switching
from core to numeric/boolean trait modifiers through ordinary controls and the
target-policy control, passed **6/6** on the final editor code.

An earlier combined attempt reported a native Firefox `NS_ERROR_FAILURE` after
its gameplay assertions passed; combined/full attempts also timed out during
status gameplay. No browser errors were filtered out. Phase and pending-state
diagnostics were added. The fixture now observes the real UI's automatic commit
promise instead of calling commit twice, including cancellation. It also scrolls
the Test iframe into view after the long cap form: movement awaits animation
frames, which Firefox can suspend for an offscreen iframe. A concurrent load
check across status, party, saves, standalone and terrain passed **21/21**.

Syntax validation checks every JavaScript/CommonJS source in `scripts/` and
`tests/`; whitespace validation uses `git diff --check`.

## Repository-wide gate

The complete command, including installed browser suites, is:

```sh
find tests/suites -type f -name '*.cjs' -print0 | \
  xargs -0 node --test --test-concurrency=2
```

The final full run reported **980 tests: 963 passed, 17 failed,
0 skipped/cancelled**, in 176 seconds. All new status browser cases, including
the example package, passed in this complete run after the fixture corrections.

All 17 failures belong to the previously reproduced baseline browser suites:
`environmentPresentationBrowser`, `scriptEquipmentBrowser`, `scriptItemsBrowser`,
`scriptMenuDialogueBrowser`, `scriptMenusBrowser`, `scriptMovementBrowser` and
`scriptOverlaysBrowser` (including child/enclosing failures). Their old editor
selectors and script fixtures were independently reproduced against the unchanged
archive during Phase C. See the
[Phase C verification](Phase-C-Learned-Move-Battle-Execution-Verification.md) and
[response-timing report](Phase-C-Defense-and-Response-Timing-Verification.md).
The repository-wide green gate remains open; focused passes do not relabel those
baseline failures as successes.
