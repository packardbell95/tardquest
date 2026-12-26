# Spatial commands, spawning and sequence tasks — Phase E

Phase E of the [implementation plan](../TardQuest-BAStard-Natural-Syntax-Events-and-Entity-Lookups-Implementation-Plan.md) shipped in BAStard **31**. [Phase F](BAStard-natural-syntax-phase-f.md) completes the repository migration and removes obsolete helpers in version **32**; see the [current authoring reference](BAStard-natural-syntax.md).

## Cells, facing and bindings

```text
set cell particle density at 10 8 to 0.5 into changed
face toward cell 10 8
face actor toward cell 10 8 into faced
set home to home waypoint of entity
set patrol to patrol route of entity
set owner to spawner of child
```

Particle density accepts integer cell coordinates and a number from 0 through 1. It retains persistent runtime cell overrides, terrain batching and the previous boolean result. Other particle/environment helpers keep their existing wording in this phase.

`face [<entity>] toward cell <x> <y>` returns a boolean and preserves the cardinal facing calculation. Omitting the subject means the current live entity; explicit false never defaults to the player. World/Map contexts without a current entity cannot use the implicit form successfully. Facing grants no movement opportunity or gameplay tick. The separate `face player toward <entity>` command still turns the player at most one cardinal step toward a live target; it remains distinct from facing a cell.

`home waypoint of <entity>` and `patrol route of <entity>` return the placement's map-local binding or false. `spawner of <entity>` returns its exact live owning entity in the current visit or false. The wording changes do not change binding, ownership or reference lifetime semantics.

## Spawning

```text
spawn entity "courier" at cell 6 5 facing east into courier
spawn entity "courier" at waypoint "arrival" facing south into courier
spawn entity "creature" at cell 6 5 facing north as party variant "pair" into pair
spawn entity "courier" at cell 6 5 facing west with script id "messenger" into courier
spawn entity "creature" at waypoint "arrival" facing north as party variant "pair" with script id "visitors" into pair
```

Definition and waypoint IDs are string expressions resolved in the active World/map. Cell coordinates are integers. Named facings are `north`, `east`, `south`, `west`, mapped to the engine's unchanged numeric directions 0–3. All keywords are case-insensitive.

For an existing numeric heading expression, write an explicit numeric-facing branch:

```text
set heading to direction
spawn entity "projectile" at cell targetX targetY facing direction heading into projectile
```

`facing` is required. A bare number or unknown cardinal word reports `HELPER_KEYWORD` with the accepted facing choices. The `direction` branch accepts an ordinary integer expression bounded to 0–3; invalid values receive the normal source-located helper argument error.

Optional clauses are ordered: `as party variant <stringOrFalse>`, then `with script id <stringOrFalse>`, then `into <destination>`. A missing/false variant keeps the definition's default. An unknown variant retains the existing `SPAWN_PARTY_VARIANT` warning and default-variant fallback. Authored party assignments, loadouts and provenance are preserved.

Omitted/false script ID creates an anonymous instance. A requested name uses the [Phase D identifier and map-local uniqueness rules](BAStard-natural-syntax-phase-d.md). Invalid, reserved or occupied names return false with `SPAWN_SCRIPT_ID`, before allocating an instance ID, creation ordinal, party, inventory or Enter event. No fallback name is generated. The name exists before a successfully spawned entity's queued Enter handler runs. A missing waypoint returns false with `SPAWN_WAYPOINT`; invalid definitions/cells retain normal spawn failure behavior.

The result is an opaque entity handle or false. Names can later be changed or cleared with `set script id of … to …`. Spawner ownership, visit/session lifetime, saved identity and budgets remain unchanged.

## Movement and waits

```text
start moving courier toward waypoint "exit" every 80 milliseconds within 10 seconds into walking
start moving courier toward cell 10 8 every 80 milliseconds into walking
start moving courier toward location destination every 80 milliseconds into walking
start moving courier toward @player every 80 milliseconds into walking
wait for task walking into outcome

track player facing toward courier every 80 milliseconds within 10 seconds into tracking
wait for event "finish" within 2 seconds into eventOutcome
```

Movement always specifies the actor, destination, cadence and an explicit
unit such as `milliseconds` or `seconds`. Destination branches are waypoint ID, integer cell coordinates, a location string such as `"10,8"` (including existing waypoint/route query results), or an entity reference. A live entity destination is sampled each step and approached through a valid adjacent cell. Existing knowledge, pathfinding and obstruction rules apply.

Cadence is clamped to 16–60,000 milliseconds after conversion. Movement and
facing tracking accept an optional `within <timeout> <unit>`, defaulting to
**10 seconds**; timeouts clamp to 16–120,000 milliseconds. `wait for event` requires its timeout and units. It waits for a future event on the current invocation's entity and preserves ordinary event delivery/causal ancestry.

Starting movement/tracking returns the invocation-owned task handle or false on rejection. Starting does not await completion. `wait for task` retains the existing suspension behavior and returns `arrived`, `blocked`, `target unavailable`, `cancelled` or `failed`. An event wait returns `event`, `failed` on timeout, or `cancelled`. Task-outcome queries, explicit cancellation, locks, modal pauses, map/session teardown and the invocation watchdog retain their existing behavior. These tasks do not advance gameplay-clock ticks and are not serialized as live timers.

## Grammar, editor and migration

All these phrases use the shared declarative registry, including cardinal constants and movement destination selection. A small `bind` grammar node supplies a branch's fixed native argument without consuming another authored token. Registry validation, immutable metadata and cache identity cover these bindings. No special spawn-arity parser remains.

The editor completes `at`, destination branches, named facings, `toward`, `every`, `within`, units and optional clauses from the same grammar. Definition/waypoint/reference resource slots keep contextual completion. Missing prepositions/units report `HELPER_KEYWORD`; missing expressions report `HELPER_ARITY`; repeated clauses report `HELPER_CLAUSE_DUPLICATE`; a late optional clause reports `HELPER_CLAUSE_ORDER`.

Old positional spellings for the converted helpers are removed. Phase E temporarily kept the old event/tag helpers executable with `authoring: false`, excluding them from editor suggestions. Phase F removes those helpers, their host adapters and the now-unused flag. Current authoring guides use the natural forms.

The original Dog, courier, Sigil, Boulding Ball, Ballzooka, C4, Lode Gun and affected test scripts have been migrated. Movement/cutscene, scripted-sequence, spawned-entity and identity packages were regenerated from their fixture builders. The legacy compatibility archive's 23 affected authored sections were migrated and repackaged with its existing assets and customization preserved.

`naturalSyntaxSpatialTests.cjs` exercises all direction/destination branches, optional defaults, `call`/`into`, malformed syntax, completion, collision atomicity, Enter timing, variant provenance, waits and cleanup. Existing sequence, identity, environment and gameplay regressions verify behavior after migration. Rebuild fixture packages with their `tests/fixtures/create*World.cjs` builders from `src/`.

Validation passed: 70 Node files including the language demo, all nine focused spatial cases, 14 World archives loaded with 391 script owners compiling, 19 Firefox editor tests, 21 gameplay Firefox tests, and three direct spatial Firefox tests. The direct browser checks cover particle persistence, implicit facing, named-spawn collision rejection, spawner identity, owned movement/event waits, save restoration and standalone parity.

See [duration units](BAStard-duration-units.md) for all commands, units, and warning behavior.
