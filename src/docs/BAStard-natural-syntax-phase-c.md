# Entity tags and ranked lookups — Phase C

Phase C of the [implementation plan](../TardQuest-BAStard-Natural-Syntax-Events-and-Entity-Lookups-Implementation-Plan.md) shipped in BAStard **29**. [Phase D](BAStard-natural-syntax-phase-d.md) added runtime identity and map-local script IDs in version **30**. [Phase E](BAStard-natural-syntax-phase-e.md) shipped version **31** with spatial, spawn and sequence grammar; [Phase F](BAStard-natural-syntax-phase-f.md) completes the migration in version **32**; see the [current authoring reference](BAStard-natural-syntax.md). The grammar, subject predicates, unordered modifiers, highlighting, diagnostics and completion come from the production helper registry.

## Tag predicates and unranked selection

```text
if tagged with "rollingHazard" then
    trigger "rebound"
end
if actor is not false and actor is tagged with "rollingHazard" then
    trigger "rebound" on actor
end
set chosenEnemy to entity tagged with "enemy"
```

`tagged with <tag>` tests the current entity. `<reference> is tagged with <tag>` tests that exact entity; `is` may be omitted after subjects such as `actor`, `@guard` or a reference-valued variable. Predicates return booleans. False, stale, pending-removal or otherwise unavailable subjects return false and report `ENTITY_TAG_SUBJECT` as an error; they never fall back to the player. A different scope type is rejected by normal helper argument validation.

**`entity tagged with <tag>` is a map-wide query**, including World/Map handlers with no current entity. It returns the oldest matching live entity handle, or false. It does not require known terrain, proximity, or visibility. This is the explicit exception to the ranked query's knowledge rules. The complete registered query phrase wins over an optional-`is` predicate; write `entity is tagged with "x"` when testing the current entity rather than selecting one.

Tags are exact, case-sensitive strings. Each tag argument accepts an ordinary simple string expression, including a variable. These forms operate on Map Entity tags; `event sound has tag` retains its separate recognized-sound semantics. Phase F removes the old `entity has tag` and `entity with tag` helpers; use the predicate and map-wide lookup forms above.

## Ranked selection

```text
set knownEnemy to closest entity tagged with "enemy"
set geometricEnemy to closest direct entity tagged with "enemy"
set signal to closest direct absolute entity tagged with "pingResponder"
set visibleEnemy to closest absolute visible entity tagged with "enemy"
set distantLoot to farthest entity tagged with "treasure"
```

The grammar is `closest|farthest [modifiers] entity tagged with <tag>`. `direct`, `absolute` and `visible` can each appear once, in any order. Repetition reports `HELPER_MODIFIER_DUPLICATE` at the repeated token; unknown words or missing required keywords report `HELPER_KEYWORD` with the expected words. A successful lookup returns an opaque entity handle. No eligible candidate returns false.

| Choice | Effect |
| --- | --- |
| Default candidate eligibility | Candidate's current cell must be known to the current entity: its private knowledge cell is nonzero. This does not require remembering or previously seeing that occupant. |
| Default distance | Shortest cardinal travel distance using that entity's terrain beliefs and unknown-cell policy. Each step costs one, as in `GameMap.findPath`. Unreachable candidates are excluded. |
| `direct` | Compare squared Euclidean distance; walls, detours and reachability do not affect the score. Known-cell gating still applies. |
| `absolute` | Consider all live tagged candidates on the actual current map and route using actual terrain. It does not teach the querying entity any terrain. |
| `visible` | Additionally require the engine's current sight perception, including field of view, walls, fog and illumination. Absolute does not override sight. |
| `closest` | Lowest eligible distance. |
| `farthest` | Highest of the candidates' shortest eligible distances; no looping detours are sought. |
| Equal distances | Lowest monotonic runtime creation ordinal, independent of script ID, entity array order or numeric-looking ID strings. |

Blocking targets are approached through their nearest reachable adjacent cell; nonblocking targets use their own cells. Occupancy follows navigation's current-perception rule for believed paths: clearly perceived blockers are excluded, while unseen occupants do not become hidden knowledge. Absolute paths use actual blockers. Self is eligible if it carries the requested tag, at distance zero; there is no implicit self-exclusion.

Ranked queries require a current live Map Entity. A World/Map handler without one returns false and reports `ENTITY_LOOKUP_OBSERVER`, without selecting an implicit player origin. An entity with no knowledge has no default known-cell candidates; absolute queries still work. Stale map-visit contexts report `ENTITY_LOOKUP_CONTEXT`. Can Use queries use invocation-local typed snapshots for their returned references, with the same actual candidates and observer rules.

## Purity, budgets and ordering

Queries do not change terrain memory, sightings, points of interest, hazards, movement goals, routes or gameplay-clock ticks. They expose a selected handle, not a computed route. Seeing a candidate as a filter does not call the knowledge-observation/update pipeline.

`GameMap.findEntityTravelDistances` builds one bounded breadth-first distance field for all candidates, consistent with cardinal uniform-cost navigation, rather than calling A* for every target. It stops when all eligible goals have distances. Queries cap entity scans at 4,096 and distance fields at 65,536 visited cells; exceeding these caps returns false with `ENTITY_LOOKUP_BUDGET`, discarding partial selections. Candidate scans, perception work and distance-field traversal also consume the VM's existing invocation/movement operation budgets, so repeated expensive queries cannot bypass those limits. Budget diagnostics are throttled within the invocation's map helper context.

Entity scopes carry a monotonic numeric creation ordinal and the runtime saves its next ordinal. The additive saved `creationOrder` / `nextEntityCreationOrder` fields retain tie order across save/import/rebind, including `runtime_2` versus `runtime_10`. Invalid/duplicate ordinals are rejected before state replacement. Imports without these formerly absent fields use their runtime creation order; earlier saves cannot reconstruct historical order they did not record. Phase C left opaque reference incarnation and public script IDs unchanged; [Phase D](BAStard-natural-syntax-phase-d.md) now provides naming/renaming and the full identity-lifecycle contract.

## Example and verification

Open [entity-lookups.tqworld](../examples/entity-lookups.tqworld) in the editor or standalone player and touch the Observer. The authored maze selects **Known Direct**, **Unknown Near**, **Known Path**, and **Visible Far** respectively for known direct, absolute direct, absolute path, and visible lookup. Unknown Near is isolated; farthest path selects Known Direct's longer shortest route. The Observer's unknown cell stays unknown.

Regenerate it with `node tests/fixtures/createEntityLookupWorld.cjs` from `src/`. The shared Boulding Ball's rolling-hazard predicate also uses the new syntax, guarded for engine contacts with unnamed/unbound participants; its movement/cutscene package was regenerated from its builder.

`naturalSyntaxLookupsTests.cjs` exercises production modifier subsets/permutations, comparison precedence, exact subjects, the four-choice maze, visibility, stale terrain, unknown policies, occupied goals, unreachable targets, budgets, saved ordinals and package round trips. Firefox checks exercise actual editor completion/diagnostics and the same laboratory in Test, a fresh Test session and standalone play.

Phase C validation passed: 56 non-browser BAStard test files (including 19 focused lookup cases), 12 additional entity/party/World/perception test files, the Firefox editor suite (17 tests), and the lookup laboratory's editor Test/fresh-session/standalone checks (4 tests).
