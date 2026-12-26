# Spawned entity ownership and map visits — Phase D

Phase D adds map-visit state, ownership of specific spawned instances, terminal
child notifications, and a generic movement-allowance override. The engine has
no Sigil or Vampire behavior; the laboratory implements both in ordinary BAStard.

## Entity state and visit state

Ordinary unqualified variables still belong to the entity and retain the existing
session/save behavior. The **`map visit` declaration** belongs to that entity during
one activation of a map:

```text
scope defeats to map visit
set defeats to 0
increment defeats by 1
set steps to defeats + 1
```

Declare bindings in each routine's prologue; they apply to reads and writes without initializing values. Explicit `visit variable defeats` remains available for occasional qualified access. A placement and another placement of the same definition have separate
visit scopes. Spawned instances also receive independent scopes. Map/world
scripts do not share or implicitly own an entity's visit scope.

A map visit has its own stable `visit_N` identity, separate from the map ID.
Reapplying scripts on the same active map preserves the visit. Leaving and
returning creates a fresh identity and fresh visit scopes. Ordinary entity
variables, persistent terrain/party state, and default session-lived spawns keep
their established lifetimes.

Gameplay save/load restores the saved visit identity and scope values, including
a countdown and an exact child reference. Map Load is dispatched again after
restoration: initialize a visit using a guard so it does not reset resumed state:

```text
scope initialized to map visit
scope defeats to map visit
scope countdown to map visit
scope child to map visit
if initialized is false then
    set initialized to true
    set defeats to 0
    set countdown to 0
    set child to false
end
```

Map/entity lifecycle facts include `event visitId` and `event restored`.
`restored` is true during the resumed Map Load pass, including map and World
handlers. The initialization guard works both on fresh visits and save reloads.

## Spawn provenance and lifetime

The existing command still returns an entity handle:

```text
scope child to map visit
spawn entity "vampire" at cell 3 3 facing south into child
```

When an entity's script spawns a child, the runtime record stores the spawner's
**instance scope key**, the visit identity, the child runtime ID, and its lifetime.
It never substitutes the definition ID for either actor's identity. Map/World
spawns have no owning entity. Query a live child's live owner with:

```text
set parent to spawner of entity
```

The query returns `false` for missing actors, unowned children, expired ownership,
and a removed/defeated spawner. When a spawner ends, its pending invocations are
cancelled and its children become independent. Surviving children do not call
back into a removed owner. Their authored lifetime still applies.

Map Entity Definitions expose **Spawned instance lifetime** under Movement:

```json
{
  "id": "vampire",
  "spawnLifetime": "visit",
  "movementAllowance": 1
}
```

- `"session"` is the default and preserves existing spawned-entity behavior:
  children can survive map revisits and gameplay saves. Ownership detaches when
  the creating visit ends; it is not reattached to a later incarnation of a Sigil.
- `"visit"` despawns a runtime instance when its map visit ends. This is the
  correct choice for the laboratory's replacement Vampires.

This option applies to **spawned instances**, not authored placements. A new
spawn takes fresh initial state from its definition; it does not clone the
parent's variables, map memory, movement override or visit scope.

## Child Ended event and ordering

The **Spawned child ended** script section (`childEnded`) receives:

| Fact | Meaning |
| --- | --- |
| `event child` | Exact child handle; it is already inactive, but can be compared with a stored handle. |
| `event childId` | Stable runtime instance ID, such as `runtime_3`. |
| `event lifecycleReason` | `"defeated"`, `"removedByScript"`, or `"despawnedOnVisitEnd"`. |
| `event visitId` | The ownership visit's identity. |
| `actor` | The attributable actor when one is available; otherwise `false`. |
| `entity` | The spawner receiving the notification. |

For a defeat/removal, the engine queues the child's own Before Defeat/Before
Removal callback, commits the terminal state, then queues its live owner's Child
Ended notification. The terminal reason is recorded before notification. Repeated
combat settlement, direct `die()`, party death and scripted defeat converge on
the same exactly-once terminal path. Save restoration does not replay a recorded
terminal notification.

For visit exit, pending invocations are cancelled, Map Unload handlers run, live
visit-lived children receive `despawnedOnVisitEnd` termination, queued owners are
notified, then visit scopes and visit-lived runtime records are discarded.
Spawning is disabled during this boundary, including in unload/child callbacks.
Session-lived children detach and remain eligible for later restoration.
If a party member was already recruited from a visit-lived actor, its inactive
assignment-origin metadata survives so recruitment scripts and party state can
still be restored; the source actor is not recreated.

Queued events carry the originating visit identity; stale events cannot affect a
later visit. Entity Map Load/Unload, Before Removal/Defeat, and Child Ended are
synchronous callbacks. Suspension receives the usual source-located compiler
diagnostic. Script errors still allow terminal cleanup to finish.

A spawner should test the exact child and the reason:

```text
if event child is visit variable child then
    set visit variable child to false
    if event lifecycleReason is "defeated" then
        increment visit variable defeats by 1
        set visit variable countdown to 2
    end
end
```

Thus another Sigil's Vampire, a scripted removal and visit cleanup do not increase
this Sigil's defeat count. Cross-map actor transfer is not introduced in Phase D.

## Movement allowance overrides

These commands operate on any live scripted entity:

```text
set steps to visit variable defeats + 1
set entity movement allowance visit variable child steps
reset entity movement allowance visit variable child
```

The override is a nonnegative safe integer, saved with the entity. It takes
precedence over the authored allowance calculation. Reset restores that
calculation. An override changes the **next** movement turn; a turn's already
frozen quota is unchanged. Neither command grants attacks/item uses or advances
the logical clock. Both are prohibited in pure planning callbacks.

A respawn countdown belongs in Act, which runs once per ordinary action
opportunity, rather than in wall-clock timers or once per NPC movement step.
The laboratory decrements two Act opportunities, then spawns on the following
Act. Every replacement gets `1 + visit defeats` steps.

## Storage and diagnostics

Spawned entity IDs and visit IDs use separately saved monotonic counters, avoiding
accidental handle reuse after restoring a save with no active child. References
use the runtime's existing scope-key encoding and resolve to the saved live
incarnation after restore.

The engine allows up to 256 live spawned instances and retains at most 512 recent
runtime records, including terminal tombstones. Excess live spawns return false
with a `SPAWN_BUDGET` diagnostic. Old terminal records and their unclaimed member
state are pruned; references to a pruned child cannot resolve to a new creature.
Existing per-tick script and movement budgets also remain in effect. Gameplay
save validation checks visit/ID bounds, provenance, scope ownership, terminal
reasons, override values, active flags, and runtime-parent creation order.

The bridge gameplay-save schema is now **version 3** (Phase F adds the saved
player inventory-access capability). Older bridge save snapshots are
rejected rather than guessing ownership/visit state. World/package format is
unchanged; `spawnLifetime` is optional and defaults to existing session behavior.

Host inspection helpers `bridge.currentVisit`, `bridge.inspectVisit(entityId)`
and `bridge.entitySpawnerId(entity)` provide read-only diagnostics.

## Acceptance laboratory and verification

Open [spawned-entity-lifecycle.tqworld](../examples/spawned-entity-lifecycle.tqworld)
in editor Test or `game.html?world=examples/spawned-entity-lifecycle.tqworld`.
The West and East Sigils each start with one Vampire. Defeat one in battle, or
touch its Sigil to simulate defeat. Wait through its countdown to see allowances
1 → 2 → 3; the other Sigil's counter stays independent. Save while waiting,
reload, and continue. The nearby exit leads to the Quiet room; return to prove
both visit counters start again at zero with one-step Vampires.

All scripts are editable under Definitions. The package uses reusable party
configurations, ordinary battle settlement, named placements, and authored map
travel. It has no external API or network-service dependency.

From `src`:

```sh
node tests/fixtures/createSpawnedEntityWorld.cjs
node tests/suites/BAStard/spawnedEntityLifecycleTests.cjs
node tests/suites/Editor/spawnedEntityLifecycleBrowser.cjs
```

The focused Node suite covers independent ownership, exactly-once death channels,
removal reasons, fresh/restored visit state, stable handles, override timing,
cancelled owner timers, bounds/validation, and the packaged laboratory. Firefox
157.0 exercises real lifetime controls and Child Ended authoring, World package
round-trip, full `TardQuestWorldSession` capture/restore, map travel and re-entry,
and the game's actual combat-defeat callback in both Test and standalone mode.

## Implementation locations

- `scripts/engine/Scripting/BAStard.js`: visit namespace, lifecycle facts and the
  spawner/allowance helper registry.
- `scripts/engine/Scripting/BAStardEventBridge.js`: visit ownership, queued terminal
  notifications, cancellation, bounded records and versioned save restoration.
- `scripts/World.js`: optional spawn lifetime and synchronous lifecycle validation.
- `scripts/editor/Editor.js`, `EditorEntityScripts.js`, `BAStardCodeEditor.js`, and
  `editor.html`: lifetime controls, definition/placement Child Ended scripts,
  highlighting and diagnostics.
- `tests/fixtures/createSpawnedEntityWorld.cjs`: reproducible authored package.

Verification on November 1, 2026: all 16 focused lifecycle tests and all 79
non-browser Node test files pass. Syntax checks pass for all 298 JavaScript/CJS
files, and the tracked-source whitespace check is clean. All 12 Firefox cases
pass across the new lifecycle laboratory and existing movement, waypoint,
script-movement and map-memory suites, with zero failures/skips. Firefox checks
run with localhost/browser permissions outside the restricted sandbox.
