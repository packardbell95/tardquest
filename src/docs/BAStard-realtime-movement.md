# Real-time movement scheduling

The engine schedules opportunities; BAStard decides movement; the World owns the
rules. Any World-authored Map Entity can use this definition:

```javascript
{
    id: "courier",
    movementAllowance: 1,
    realtimeMovement: {intervalMs: 500},
    scripts: {events: {
        movePlan: {source: 'return waypoint location "delivery"'}
    }}
}
```

`realtimeMovement` accepts exactly one key, `intervalMs`, a finite integer in
50–60,000 ms. Missing, fractional, misspelled and obsolete fields are rejected.
An absent record means turn-based autonomy. A record with no Move Plan leaves
the entity stationary and produces an editor warning. Scheduling supplies no
forward move, default attack, patrol, reversal, touch handler or hastiness.

A placement can override timing with:

```javascript
properties: {realtimeMovement: {intervalMs: 250}}
```

The placement takes precedence over the definition, like movement allowance.
Deleting the override restores inheritance, including Turn-based when the
definition has no record. `null` is invalid. Placement add/update and World import
validate the same schema. BAStard spawns use the definition interval; the current
spawn commands do not accept arbitrary placement properties.

Definitions → Entities & Parties → Map Entities has Movement timing beside
Steps per movement turn. Selecting Real-time creates an explicit 500 ms interval.
The interval input appears only in Real-time mode. The placement inspector's
Movement interval (ms) field shows Use definition when blank.

## Scheduling and lifecycle

One handler runs for the active map, with a single cancellable timer shared by
movement deadlines and midpoint poses. It uses `performance.now()` and wakes at
the nearest deadline or a maximum 25 ms heartbeat. Runtime object identity keeps
reincarnated placements and spawned entities separate. The clock and timer
functions are injectable for deterministic tests.

- Registration begins a fresh full interval. Dead, inactive, removed and outgoing
  instances lose their entries and poses. Interval edits re-anchor only affected
  entities; definition and placement timing edits notify the host, including
  enabling or disabling the map's first participant.
- Deadlines are inclusive: 250 ms gets opportunities at 250, 500 and 750 ms;
  750 ms gets one at 750 ms. Due actors run in deadline order, then the planner's
  stable placement/runtime ID order for ties, in one shared bounded batch.
- A slightly late callback preserves the scheduled cadence. If the next period
  is already overdue, one opportunity runs and its deadline resets to now plus
  its interval. There is no backlog replay.
- Each opportunity resolves movement allowance once. Multiple steps are bounded,
  individually validated, and processed through `EntityMovementPlanner`.
  Its physical-attempt and script-operation limits apply to the whole wakeup.
  Unattempted actors retain priority and retry after 25 ms, with the existing
  `MOVEMENT_BUDGET` diagnostic; partially executed allowances are cancelled.
  This prevents a faster actor starving actors deferred by the shared budget.
- Stunned, disabled and sequence-owned actors skip opportunities on their
  authored cadence. Movement callbacks cannot recursively enter another batch.
- Actual simulation pauses suppress movement and reset deadlines. Resume starts
  a fresh interval. Visibility and editor-preview suspension explicitly notify
  the handler so throttled/absent background timers cannot create overdue debt.
  Input-only sequence locks leave simulation running.
- Realtime opportunities never call `GameplayClock.tick`, advance status turns,
  invoke Act, or grant combat actions.

Midpoint poses are presentation only and expire at half the moving entity's
own interval. Faster actors do not clear slower actors' poses. Multi-step routes
are never interpolated as a straight chord across corners. Simultaneous moves
render after the batch. Disabling interpolation, pausing, removing an actor,
stopping or changing maps clears relevant poses. Session and map-generation
checks reject outgoing callbacks and batches.

World packages persist authored intervals and placement overrides. Gameplay saves
preserve the existing variables, pose, knowledge, movement goals, spawn ownership
and allowance state. Deadlines and midpoint poses are transient. Restoring a save
or starting a visit rebuilds scheduling with fresh intervals; absolute monotonic
deadlines are never serialized.

## Authored contact and rebounds

For realtime movement, a script returning an adjacent cell requests a local
attempt against authoritative terrain/occupancy, even if that neighbor is known
blocked. Longer goals retain ordinary believed pathfinding and Path Unavailable
behavior. Turning can still spend a step. This local-attempt rule makes contact
with walls or occupants observable without teaching the scheduler any behavior.

Movement Blocked provides obstruction, attempted coordinates, step-consumption
and knowledge-change facts. For entity obstructions, `actor` is the live
blocking occupant. Blocking occupants, including the player and inert entities,
are not overlapped. The movement script explicitly triggers its own Wall Impact
or Collision handler; the neutral adapter never duplicates those events.
Nonblocking cells still use the existing Enter lifecycle.

The general `face ENTITY toward cell X Y` command changes facing without a
physical step or clock tick. It is unavailable in read-only planning/effect
contexts. The laboratory's rebound handler uses a local coordinate to avoid
ambiguity between host properties and command arguments:

```text
if reverse then set reverse to false else set reverse to true end
if reverse then set faceX to x - 1 else set faceX to x + 1 end
face event entity toward cell faceX y
```

The movement/cutscene laboratory's ball scripts use a `rollingHazard` tag and an
explicit Rebound event to reverse a second ball. One attempted contact emits one
Collision, and both separate under their independently scheduled opportunities.
Touch handles incoming player interactions. The compatibility World's Boulding
Ball retains authored damage, flying/projectile immunity, victim defeat,
crater/chest debris, sound, explosion removal and saved-pose behavior. Its tag
check explicitly decides which other projectiles rebound without damage.

Migration deliberately changes old trait timing: the striking ball reverses
without entering a blocking cell, then moves away at its next opportunity.
There is no hidden `hasty` reverse-and-hop within the same attempted step.
The other ball may move away in that same batch if it is also due. Immediate
facing is authored with the general facing helper. No legacy collision group or
behavior identifier is retained. Damage immunity still prevents damage; it does
not permit overlapping a blocking player's cell.

## Examples and verification

`examples/movement-cutscene-laboratory.tqworld` includes the scripted ball at
500 ms and ordinary waypoint couriers at 750 ms and a same-definition placement
override of 250 ms. The Dog scene's courtyard ball continues while input is
locked. `examples/scripted-sequences.tqworld`, the development fixture and the
compatibility World also use neutral interval records.

Node contracts and regressions:

```sh
node tests/suites/BAStard/realtimeSchedulingTests.cjs
node tests/suites/BAStard/runtimeRealtimeTests.cjs
node tests/suites/BAStard/movementAllowanceTests.cjs
node tests/suites/BAStard/movementCutsceneWorldTests.cjs
```

Firefox acceptance (run browser files sequentially; includes editor Test and
exported standalone checks, with parent-page iframe access):

```sh
BASTARD_BROWSER=firefox node --test --test-reporter=tap --test-concurrency=1 \
  tests/suites/Editor/realtimeSchedulingBrowser.cjs \
  tests/suites/Editor/movementAllowanceBrowser.cjs \
  tests/suites/Editor/scriptMovementBrowser.cjs \
  tests/suites/Editor/waypointsBrowser.cjs \
  tests/suites/Editor/entityKnowledgeBrowser.cjs \
  tests/suites/Editor/spawnedEntityLifecycleBrowser.cjs \
  tests/suites/Editor/scriptedSequenceBrowser.cjs \
  tests/suites/Editor/dogCutsceneBrowser.cjs
```

## Implementation files

| Area | Files |
| --- | --- |
| Schema and movement entry point | `scripts/World.js`, `scripts/Map.js` |
| Neutral registration and scripted facing | `scripts/engine/Entities/Map/Traits/Movement/Realtime/RuntimeEntityRealtimeAdapter.js`, `scripts/engine/Scripting/BAStardEventBridge.js`, `scripts/engine/Scripting/BAStard.js` |
| Shared validation and contact facts | `scripts/EntityMovementPlanner.js` |
| Independent scheduling and interpolation | `scripts/game/Entities/Map/Movement/RealtimeMovementHandler.js`, `game.html` |
| Authoring and warnings | `scripts/editor/Editor.js`, `scripts/editor/EditorEntityScripts.js`, `editor.html` |
| Authored behavior and packages | `tests/fixtures/realtimeScripts.cjs`, movement/cutscene and sequence fixture builders, `tests/fixtures/development-world.js`, both corresponding example packages, `worlds/TardQuest-Legacy-Compatibility-Laboratory.tqworld` |
| Focused Node tests | `tests/suites/BAStard/realtimeSchedulingTests.cjs`, `runtimeRealtimeTests.cjs`; migrated allowance, event, cutscene and sequence coverage |
| Browser coverage | `tests/suites/Editor/realtimeSchedulingBrowser.cjs`, updated allowance and Dog assertions, neutral executor check in `tests/suites/EntityMovementPlanner/realtimeMovementTest.js` |
| Retired dependency | Removed `BackAndForth.js`, its script tags and fixture imports; runtime helpers and documentation use intervals only |

## Verification result — November 2, 2026

All 85 non-browser Node `.cjs` suite files passed (each process exited zero),
including the 20 deterministic scheduler cases and seven neutral-registration /
authored-contact cases. The eight Firefox acceptance files above passed all
23 reported tests with zero failures and zero skips, using Firefox 157.0.
They exercise movement, waypoints, knowledge, spawned lifecycle, sequences,
Dog/input locks, timing controls, package export, standalone loading and saves.
JavaScript syntax checks and `git diff --check` also passed.

For the Node portion separately from the sequential browser command:

```sh
rg --files tests/suites -g '*.cjs' -0 |
  xargs -0 rg --files-without-match -0 'playwright|puppeteer' |
  xargs -0 node --test --test-reporter=tap --test-concurrency=2
```
