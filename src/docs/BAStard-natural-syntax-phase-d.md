# Runtime identity and map-local script IDs — Phase D

Phase D of the [implementation plan](../TardQuest-BAStard-Natural-Syntax-Events-and-Entity-Lookups-Implementation-Plan.md) shipped in BAStard **30**. [Phase E](BAStard-natural-syntax-phase-e.md) shipped version **31** with spatial, spawn and sequence grammar. [Phase F](BAStard-natural-syntax-phase-f.md) completes the migration in version **32**; see the [current authoring reference](BAStard-natural-syntax.md).

## Authoring contract

```text
spawn entity "courier" at cell 6 5 facing east into courier
set anonymous to script id of courier is false
set script id of courier to "messenger" into named
trigger "flash" on @messenger
set script id of courier to "runner" into renamed
set sameInstance to @runner is courier
set script id of courier to false into cleared
```

Dynamic entities start **anonymous**. The spawn command and tag lookups return opaque handles whether an entity has a name or not. Generated internal strings such as `runtime_1` no longer create an implicit `@runtime_1` alias. An authored placement can still deliberately have that script ID.

`set script id of <entity> to <stringOrFalse> [into result]` names, renames or clears a **live spawned entity on the active map**. A successful assignment, including assigning the existing name or clearing an anonymous entity, returns true. Names are case-sensitive identifiers matching `[A-Za-z_][A-Za-z0-9_]*`, without `@`. `player` is reserved. False clears the name; an empty string is invalid.

Names must be unused among live named entities on that map, including authored placements. A duplicate, malformed name, unavailable/pending-removal reference, authored placement or player returns false with a throttled `ENTITY_SCRIPT_ID` warning. Failure changes neither entity's name. Assignment does not move the entity, advance the clock, change its handle or creation ordinal, cancel tasks, alter spawner/party ownership, or reset event ancestry. The command requires a map-capable mutable handler; Can Use and other read-only contexts reject it.

`script id of <entity>` returns its current name, or false for anonymous/unavailable/pending-removal entities. It returns `"player"` for the live player. The query works in read-only contexts, including isolated Can Use snapshots. Both phrases use the production helper registry for compilation, documentation and completion; the setter requires and completes `to` between its arguments. Omitting it reports `HELPER_KEYWORD`.

Authored placement IDs remain the editor's map-local script IDs and are edited through the existing placement controls. The runtime naming command does not rename placements or definitions. Placement creation, rename and World import reject the reserved placement ID `player`; a definition may still be called `player`.

## Resolution and lifetimes

`@player` is a universal canonical binding, independent of the current map and ordinary name tables. A context override cannot redirect a bound player reference. Other `@id` expressions resolve only on the current map; two maps may each contain `@merchant`. A handle to an off-map actor is unavailable there, even if that map contains another actor with the same name.

The previous live holder keeps its name until terminal Remove/Defeat finalization. A queued removal therefore cannot free a name early inside the same script; a subsequently dispatched handler may claim it after finalization. Once retired, the old handle stays invalid and never resolves to a replacement. Renaming and clearing release the previous name immediately. Reusing a name does not bypass causal event-cycle protection.

Map unload releases ordinary name bindings and suspends scope availability, while retaining the desired name and instance for session-entity re-entry. Reload reclaims names atomically and rejects conflicts before activating a scope. Terminal removal retires the scope; ordinary load cannot revive it. Restoring a saved lifetime may revive that same saved instance. Visit-owned children and their scopes end with the visit, while session-owned entities retain their identity across map changes.

## Identity audit and persistence

| Identity | Purpose and stability |
| --- | --- |
| Opaque scope reference and incarnation | Exact instance identity for variables, helpers and event ancestry. Public renames never replace it. Destroying and recreating a scope produces a different reference. |
| Numeric `creationOrder` | Monotonic deterministic lookup ordering, introduced in Phase C; unchanged by naming, array order or name reuse. Saved ordinals survive import/re-entry. |
| Internal `runtimeEntityId` / `runtime_N` | Spawn records, child ownership, internal diagnostics and provenance. It is independent of the optional script ID. Restoring an earlier save preserves the session's ID/ordinal high-water marks. |
| Authored placement ID | Editor/World identity and initial script ID, unique only within its map. It does not identify a dynamic instance with the same internal spelling. |
| Native map entity numeric ID | Scheduler results and renderer poses for the actual scene object. Recreated scene objects can have new native IDs while retaining their BAStard reference and saved ordinal. |

Spawned inventories, movement goals and sprite overrides use `['runtimeEntity', internalId]`; placed resources retain `['entity', mapId, placementId]`. Spawned member scopes use `['runtimeMember', mapId, internalId, assignmentId]`, separately from placed `member` scopes. Recruited members retain immutable `scriptOrigin`, including `runtimeEntityId` for spawned origins. Player-party saves derive member IDs from that complete origin and restore by origin before considering type, so equal local assignment IDs across maps or actor kinds remain distinct.

The realtime scheduler already tracks entries by object identity. Planner results now also carry `actorRuntimeId` to associate results with the exact scene actor when an authored placement and spawned record both have the debug label `runtime_1`; ordering uses the numeric native ID to break that label tie.

Core saves retain format version 1 and add entity `active`/`retired` flags plus the canonical `playerKey`. Gameplay saves retain their format version and add `entityIdentityVersion: 1`. Restoration validates names, player identity and actor lifetimes before mutation, restores alias changes together, retires discarded future instances, removes their visit scopes, and cancels deferred events/continuations. Names can be swapped or reclaimed since a save without causing partial alias replacement.

Older gameplay snapshots without the identity marker are normalized on a copy: runtime resource/member keys, encoded references, status ownership/source metadata and recruited origins move into their distinct namespaces; missing lifetime flags are inferred from saved actors and map context. Authored scalar variables/status state are preserved. Existing saved spawned aliases remain as recorded; newly spawned actors are anonymous. Historical collisions that already merged resources cannot reconstruct lost data.

## Example and verification

Open [entity-identities.tqworld](../examples/entity-identities.tqworld) and touch the Namer. It creates two anonymous couriers, rejects a duplicate name, retires the original, reuses its name and renames the replacement. The stale original remains invalid. Market and Annex each contain a different `@merchant`; the session courier survives travel and full save restoration.

Regenerate the package from `src/` with `node tests/fixtures/createEntityIdentityWorld.cjs`.

`naturalSyntaxIdentityTests.cjs` covers names, reservation, atomic failure, scope incarnation, saved aliases/lifetimes/ordinals, discarded future IDs, cross-map resolution, spawner cleanup, recruited provenance, isolated resource namespaces, movement tasks, resumed ancestry, legacy snapshots and the packaged example. `gameStateCoordinatorTests.cjs` also covers equal assignment IDs across maps and placed/spawned origins, including object-preserving restore after party reorder. Firefox checks cover editor completion/diagnostics, the identity laboratory in Test/fresh Test/standalone, spawned lifecycle/combat/full saves, and realtime scheduling.

Phase D validation passed: 56 non-browser BAStard test files plus the language demo, 12 additional entity/party/perception test files, all 19 focused identity cases, the 18-test Firefox code-editor suite, and 10 Firefox identity/lifecycle/realtime tests. The scheduler browser fixture measures step deltas from the start of its manual clock, excluding real movement during preview loading.
