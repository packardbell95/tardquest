# BAStard natural syntax — authoring reference

BAStard **33** extends the [six-phase implementation plan](../TardQuest-BAStard-Natural-Syntax-Events-and-Entity-Lookups-Implementation-Plan.md). The helper registry supplies grammar, native argument types, context restrictions and editor completion. Keywords are case-insensitive; tags, resource IDs, custom-event names and script IDs are exact strings.

## Scope declarations and the version 33 migration

Declare where a variable is stored once, at the start of each handler or function:

```text
scope visitor to map visit
scope sceneStarted to world
scope visits to map
spawn entity "courier" at cell 2 3 facing east into visitor
increment visits
if visitor exists then
    print "Visitor present: {{ visitor exists }}"
end
```

A declaration binds storage; it neither assigns nor initializes a value. It applies to reads, writes, `into`, `clear`, `temporary`, increment/decrement and interpolation in that routine. Another handler or function needs its own declarations, including library functions. Parameters keep their function-local values and cannot also have a scope declaration. Unqualified names without declarations retain their existing owner/local behavior. Explicit `world variable flag` remains useful for a one-off access or to override a declaration.

Available storage names are `world`, `region`, `map`, `map visit`, `event` and `battle`, subject to the invoking context. `map visit` uses the existing internal `visit` scope for the current entity: different entities have isolated visit state, and a fresh map activation resets it. `map` persists on reentry and `world` is shared across maps. Visit state retains its existing save policy. Declaring an unavailable scope reports `SCOPE_UNAVAILABLE`; it never falls back to owner storage. Planning restrictions also apply to declared plain names.

Declarations must precede executable statements in each routine. Duplicates (including case variants), late/nested declarations, contextual/reserved names, function names and parameter conflicts produce source-located errors. Whitespace and comments do not end the prologue; multiple statements on a line remain legal.

| Retired executable form | Canonical replacement |
| --- | --- |
| `entity exists visitor` | `visitor exists` |
| `start moving visitor toward entity @player every 80 milliseconds` | `start moving visitor toward @player every 80 milliseconds` |
| `remove entity visitor` | `remove visitor` |
| `remove entity after sequence visitor` | `remove visitor after sequence` |
| `play viewport overlay "clip" ending in result` | `play viewport overlay "clip" into result` |
| Movement task result `"targetUnavailable"` | `"target unavailable"` |

These retired forms are rejected with migration hints. Imported user worlds are never silently rewritten: update their editable script sources. `remove entity` remains valid when `entity` itself is the contextual operand, and `remove entity environment dynamics` remains a separate helper.

`visitor exists` checks a live, accessible entity in the current map, including the special player reference; `false` is absent and other value types are rejected. It works in boolean expressions and interpolation. Prefix `exists reference` retains its separate generic runtime-reference lifetime semantics, which can differ for references outside the current map.

Direct movement targets must be entity references or false. Spatial destinations retain the explicit `waypoint`, `cell` and `location` branches; a variable containing a location string requires `toward location destination`. Cadence and timeout values now require explicit time units; see [duration units](BAStard-duration-units.md).

Full overlay playback always suspends until completion, cancellation, replacement or failure. `into outcome` captures that result; the optional trailing `and wait` adds an input lock. Cue playback still waits only for its cue/fallback. Portrait playback retains `ending in`; standardizing that wording and renaming `and wait` are deferred changes.

## Entity references and participant types

| Expression | Meaning | Missing/unavailable value |
| --- | --- | --- |
| `entity` | Current owning/receiving Map Entity | false |
| `actor` | Other participating Map Entity supplied by the engine, or the sending entity of a custom trigger | false |
| `target` | Explicit target Map Entity when the invocation supplies one | false |
| `@player` | Universal live player reference | false |
| `@merchant` | Live named entity on the active map | false |

These expressions contain typed opaque handles. They cannot be assigned to, used as function/parameter names, or shadowed by authored variables; violations report `CONTEXTUAL_REFERENCE_READ_ONLY`. Store a handle in an ordinary variable such as `chosenTarget`. Invalid operations never borrow the player as a fallback.

Touch, Enter and movement contacts keep the exact other participant as `actor`. Custom events use their sender. World/Map lifecycle handlers have no implicit entity/actor/target. Item/move handlers map the acting member to `entity` and `actor`, and the target member to `target`, using each member's parent Map Entity. Equipment uses the wearing member's parent. Status/party-response/overlay contexts use the participants supplied for that invocation. See the complete [attribution table](BAStard-natural-syntax-phase-b.md#references).

**Member facts remain distinct.** In item/move/equipment/battle handlers, `event actor` and `event target` can be party-member handles. Use them for member-specific HP, PP, equipment or status operations; using the Map Entity aliases would change the type or lose the selected member. The existing typed host facts are not obsolete helper aliases.

```text
# Handler: use
set chosenMember to event target
set chosenParty to target
set hp to member hp chosenMember
```

Map Entity examples now use the contextual aliases. Historical plans and explicit host-fact tests still document the underlying facts.

## Queued custom events

```text
trigger "rebound"
trigger "flash" on actor
trigger "explode" on entities at 4 7
```

Trigger is a statement with no result or `into` destination. Without `on`, it targets the current live entity. Explicit references target that exact live entity; the spatial form targets all eligible entities in that integer cell in stable order. Empty cells are valid. Events are queued at script boundaries, not awaited. Invalid recipients, retired/read-only contexts and engine-owned/invalid event names report `TRIGGER_RECIPIENT`, `TRIGGER_CONTEXT` or `TRIGGER_EVENT`; unrelated siblings continue. A missing custom handler is a debug diagnostic.

The recipient sees itself as `entity` and the sending script's current entity as `actor`. A World/Map sender has no actor. Store an engine contact before triggering another event when that later handler needs the original victim:

```text
set contactEntity to actor
trigger "collision"
```

An entity/event pair cannot recur in its own causal ancestry. Direct, cross-entity, queued and resumed cycles report `EVENT_CYCLE`; distinct events and independent siblings/engine roots remain allowed. Movement, speech, timers and overlay callbacks retain their invocation's ancestry. Teardown cancels pending work. Depth, cascade and VM operation budgets bound acyclic work too. No live promise/timer/ancestry stack is serialized. [Details and examples](BAStard-natural-syntax-phase-b.md#causal-ancestry).

Completion offers the event-name slot, optional `on`, entity resources and the `entities at` branch. Engine-only names are excluded from event-name suggestions.

## Tags and ranked entity lookup

```text
if tagged with "rollingHazard" then trigger "rebound" end
if actor is not false and actor is tagged with "projectile" then
    trigger "rebound" on actor
end
set firstMatch to entity tagged with "enemy"
set nearest to closest entity tagged with "enemy"
set nearestAnywhere to closest direct absolute entity tagged with "enemy"
set visibleEnemy to closest visible absolute entity tagged with "enemy"
set farthestReachable to farthest absolute entity tagged with "enemy"
```

`tagged with <tag>` tests the current entity; `<reference> is tagged with <tag>` tests that exact subject. `is` is optional in the explicit-subject form. Both return a boolean. An unavailable/false/pending-removal subject returns false with `ENTITY_TAG_SUBJECT`; check availability first when absence is expected.

`entity tagged with <tag>` selects the oldest live match across the current map, or false. It works without a current observer and is intentionally map-wide.

`closest|farthest [direct] [absolute] [visible] entity tagged with <tag>` requires a current live observer and returns an entity handle or false. Each modifier may appear once, in any order:

| Choice | Effect |
| --- | --- |
| Default eligibility | Candidate's current cell must be known in the observer's private terrain map; prior knowledge of that occupant is unnecessary. |
| Default distance | Shortest navigable cardinal route under the observer's terrain beliefs and unknown-cell policy. Unreachable candidates are excluded. |
| `direct` | Squared Euclidean distance; walls/reachability do not affect distance. |
| `absolute` | All live candidates and actual terrain; does not teach the observer anything. |
| `visible` | Additionally requires current sight, including field of view, walls, fog and lighting. Absolute does not override sight. |
| `farthest` | Greatest of the candidates' shortest distances, not a looping detour. |
| Equal distance | Lowest saved monotonic runtime creation ordinal. |

Blocking targets use valid adjacent approach cells. Queries do not reveal terrain or advance the clock. Missing observers report `ENTITY_LOOKUP_OBSERVER`; stale contexts and exhausted bounded scan/path budgets report `ENTITY_LOOKUP_CONTEXT`/`ENTITY_LOOKUP_BUDGET`. Completion offers only unused modifiers, the next required keyword and the tag slot. Duplicates report `HELPER_MODIFIER_DUPLICATE`. [Knowledge, path and budget details](BAStard-natural-syntax-phase-c.md).

## Naming and lifetime

```text
spawn entity "courier" at cell 6 5 facing east into courier
set script id of courier to "messenger" into named
set currentName to script id of courier
set script id of courier to false into cleared
```

Spawns are anonymous unless explicitly named. IDs match `[A-Za-z_][A-Za-z0-9_]*`; `player` is reserved. Live names are unique within a map, so distinct maps may each have `@merchant`. Duplicate/invalid naming returns false without changing either entity and reports `ENTITY_SCRIPT_ID`. Only live spawned actors can be renamed through this command; authored placement IDs use the editor controls. Reading a name returns a string or false, including in read-only contexts.

Renaming never changes the handle, incarnation, ordinal, tasks, party origin, spawner or ancestry. Removal releases the name after finalization; a replacement may claim it, but old handles stay invalid. Off-map handles are unavailable and do not alias same-named actors on another map. Session entities retain identity on re-entry; visit children end with the visit. Saves preserve aliases and lifetime metadata and cancel live asynchronous work on restoration. [Identity and save contract](BAStard-natural-syntax-phase-d.md).

## Spatial commands, spawning and owned tasks

```text
set cell particle density at 10 8 to 0.5 into changed
face toward cell 10 8
face actor toward cell 10 8
set home to home waypoint of entity
set patrol to patrol route of entity
set owner to spawner of courier

spawn entity "courier" at waypoint "arrival" facing south with script id "visitor" into courier
start moving courier toward waypoint "exit" every 80 milliseconds within 10 seconds into walking
wait for task walking into outcome
wait for event "finish" within 2 seconds into eventOutcome
```

Density remains bounded 0–1 and persistent. Facing returns a boolean without moving/ticking; omitted subject means the current entity. Bindings return their map-local ID or false; spawner queries return the exact live owner or false.

Spawn destinations are `at cell <x> <y>` or `at waypoint <id>`. Facing is required: `north|east|south|west`, or `direction <integer-expression>` for numeric headings 0–3. Optional clauses are `as party variant <id>`, then `with script id <nameOrFalse>`, then `into`. Missing/false name means anonymous. Name collisions fail before allocating an actor, party or Enter event and report `SPAWN_SCRIPT_ID`. Missing waypoints report `SPAWN_WAYPOINT`.

Movement destinations are `waypoint <id>`, `cell <x> <y>`, `location <"x,y">` or a direct entity reference such as `@player` or `guard`. Cadence is bounded to 16–60,000 milliseconds and movement/tracking timeout to
16–120,000 milliseconds after unit conversion (default 10 seconds). Event waits
require an explicit timeout. Out-of-range durations are clamped with a warning. Start returns an owned task handle or false; waiting suspends only that invocation. Outcomes are `arrived`, `blocked`, `target unavailable`, `cancelled`, `failed`; event waits return `event`, `failed` or `cancelled`.

Completion and diagnostics share all branches, required prepositions, time units and resource slots. Missing tokens/arguments, duplicate clauses and clause order report `HELPER_KEYWORD`, `HELPER_ARITY`, `HELPER_CLAUSE_DUPLICATE` or `HELPER_CLAUSE_ORDER`. [Full spatial/sequence syntax and limits](BAStard-natural-syntax-phase-e.md).

## Migration and validation

The four retired helpers (`entity has tag`, `entity with tag`, `trigger entity event`, `trigger entities at event`) and their host adapters are removed. They are compile errors, not hidden aliases. Earlier positional spatial/spawn/task forms and the special spawn-arity parser were removed in Phase E. BAStard 32 invalidates earlier compiled programs. Custom-event parameters, new navigation AI and broad cosmetic rewrites remain outside this milestone.

The intentional attribution change is the custom event's immediate sender. It does not silently propagate an earlier Touch/Enter actor. Acceptance corrections include the archived Boulding Ball capturing its contact victim before nested triggers, and scripts guarding absent occupants before tag predicates. Member-valued facts remain available deliberately.

Rebuild authored examples with `node scripts/build/rebuildNaturalSyntaxExamples.cjs` from `src/`. Fixture builders own six laboratories; `tests/fixtures/archiveWorldScripts.json` owns scripts for the status and legacy archive-only Worlds, whose remaining data/assets are preserved. The acceptance suite compares those sources with packaged bytes, compiles every World owner and rejects retired helper tokens. Historical proposals and negative tests may still quote removed phrases.

The phase handoffs retain their original verification records. The final acceptance record belongs to [Phase F](BAStard-natural-syntax-phase-f.md).
