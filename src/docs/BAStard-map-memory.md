# Per-entity map memory — Phase C

Map Entity Definitions now have **Starting knowledge** controls under Movement.
The same `startingKnowledge` object can override a definition in a placement's
`properties`. NPCs with Movement Destination scripts, real-time movement, or an
explicit knowledge configuration receive private terrain memory. Decorative
entities without these capabilities do not allocate or save memory.

```json
{
  "movementAllowance": 2,
  "startingKnowledge": {
    "mode": "snapshot",
    "unknown": "avoid"
  }
}
```

Modes:

- `snapshot` (default): complete **terrain-only** snapshot when the actor is
  created. It never follows subsequent terrain mutations automatically.
- `none`: unknown terrain, apart from the actor's physically occupied cell.
- `local`: snapshot within a Manhattan `radius` of the actor (default 6, 0–256).
- `authored`: explicit `cells`, for example
  `[{"x":3,"y":2,"blocked":false},{"x":4,"y":2,"blocked":true}]`.
  Coordinates outside a particular map are cropped, allowing definition reuse.

`unknown: "avoid"` forbids unknown terrain in route planning. `"attempt"` allows
planning through it; the actual step can still fail. Knowing a waypoint's
coordinates does not reveal terrain along its route. Duplicate authored
coordinates, invalid policies, and invalid coordinate/value types are rejected.
No new BAStard grammar is required: existing `return cell at`, `return waypoint
location`, `return route waypoint`, and entity destinations use these policies.

## Observation and execution order

1. Before a scripted destination decision, refresh terrain observations using
   `GameMap.observeCell` and the existing sight range, sensitivity, field of
   view, occlusion, fog, illumination, and World sight thresholds. Only **clear**
   observations identify terrain; ambiguous observations do not reveal geometry.
2. Resolve the script destination. Adjacent entity destinations and the shared
   A* pathfinder use the observer's belief view. Unknown/remembered walls never
   silently fall back to actual terrain. Visible occupants may
   constrain a route; unseen remote occupants do not.
3. Validate the attempted physical step against current terrain and occupancy,
   including a second validation after `beforeMove` callbacks.
4. Successful contact learns the occupied floor. A blocked terrain attempt
   learns the attempted wall. Update memory **before** `movementBlocked` or
   `destinationReached`; `event knowledgeChanged` reports contact changes.
   Existing `afterMove`/Enter ordering stays unchanged.
5. Refresh sight transitions and terrain observations after the opportunity;
   changed memory revisions invalidate cached routes before the next attempt.

A temporary creature never becomes a remembered wall. Its blocked cell is
excluded for the rest of the current movement turn, then may be retried. A
failed believed route dispatches `pathUnavailable`, with no physical attempted
coordinate or hidden-obstacle details. Failed physical attempts still spend an
opportunity. Neither observation nor extra NPC steps tick the gameplay clock.

Sound enters the same updater as a bounded remembered point of interest and
never reveals unseen floor geometry. Terrain observations and creation snapshots
never copy hidden traps, entity tags, inventories, or other hidden properties.
The host observation API `entity.knowledge.observe({source:"contact",x,y,hazard})`
can retain an explicitly detected/contacted hazard. These records are
informational; they do not introduce automatic trap classification or AI rules.

## Engine and save contract

`GameMap.Knowledge` owns a byte per cell (`0` unknown, `1` floor, `2` wall), a
revision, explicit hazard records, up to 32 sound points, and the last in-bounds
blocked attempt. Terrain memory supports maps up to 1024×1024, without retaining
rich `MapCell` objects or live references. Saves encode terrain as a compact
string and validate dimensions against the owning map, cell values, revisions,
unique hazard coordinates, and observation bounds before restoring runtime state.

Memory follows the existing entity-state lifetime: preserved bridge applications,
map re-entry with preserved entity state, and gameplay saves retain it. A fresh
World/Test session initializes new snapshots. Spawned actors initialize their own
memory from their definition/placement at creation, independently of the parent;
same-session save restoration reinstates the child's saved memory.

`map.findBelievedPath(entity,start,goal,blocked)` reuses the existing bounded A*
with an injected passability view. No second pathfinding algorithm is introduced.
`map.findPath(start,goal,blocked,view)` is the lower-level engine interface;
omitting `view` explicitly queries actual terrain. Existing direct BAStard cell
queries are privileged authored World inspection, not ordinary NPC route queries.
There is no new automatic omniscient routing mode.

## Test viewer and acceptance laboratory

Open [movement-knowledge.tqworld](../examples/movement-knowledge.tqworld) in the
editor. Under **Test**, expand **NPC belief map (debug)** inside the preview and
select a navigator. The viewer shows unknown/floor/wall/hazard cells, the current
believed route query and goal, memory revision, unknown policy, and last blocked
attempt. It reads memory without observing or learning cells. It pauses when
Test is inactive and is absent in standalone gameplay.

The upper navigator is blind, the lower navigator is sighted. Both initially
remember their corridors. Map Load builds walls at `(5,2)` and `(5,6)` and opens
remembered walls at `(9,2)` and `(9,6)`. Wait to advance their two-step movement:
the blind navigator discovers the new wall on contact and reroutes; the sighted
navigator learns before attempting it. The blind actor retains the old wall
until it obtains an appropriate observation. Both patrol ordinary named routes
through editable BAStard handlers. There are no hardcoded navigator behaviors.

The package runs directly with
`game.html?world=examples/movement-knowledge.tqworld`. Rebuild it with
`node tests/fixtures/createMovementKnowledgeWorld.cjs` from `src`.

## Verification

From `src`:

```sh
node tests/suites/BAStard/entityKnowledgeTests.cjs
node tests/suites/Editor/entityKnowledgeBrowser.cjs
```

The Node suite covers contact rerouting, sight/fog/occlusion, unknown policies,
private and spawned state, hidden hazards, sound, bounded save validation,
deterministic routing and the packaged laboratory. Firefox acceptance covers
actual definition controls, World package round-trip, the Test viewer and its
cleanup, save/restore, and the same authored behavior in standalone gameplay.
Verified October 31, 2026: all 18 focused memory cases pass, along with all 78
non-browser Node test files. The 92-event regression cases also pass after the
memory-listener integration. Firefox 157.0 passes the new acceptance suite and
the existing movement-allowance, waypoint and script-movement suites (nine total
browser cases including nested checks). The separate menu browser suite passes
all three cases. Syntax checks pass for all 295 JavaScript/CJS files.
Browser execution requires localhost/browser access outside the restricted
sandbox; no browser tests are skipped in these verification results.
