# Movement opportunities (Phase A)

Map Entity Definitions expose **Steps per movement turn** (`movementAllowance`,
default 1). A placement can override it; leave its field blank to inherit.
Values must be nonnegative safe integers. An effective `movementAllowance` script
can replace the base value, for example:

```text
if alerted then
    return 3
end
return 1
```

`@guard baseMovementAllowance` reads a named instance's authored base value,
including its placement override. Invalid calculated allowances diagnose
`MOVE_ALLOWANCE` and resolve to zero.

## Planning and scheduling

The engine freezes all participating allowances before the first step. Actors
are ordered by placement ID (runtime ID for spawned actors), with engine ID as
the fallback for unplaced actors. Each pass gives each actor one opportunity.
A newly gained alert or status affects the next turn's allowance.

`movePlan` runs before each opportunity. It can return:

- `cell at 6 4` or `"6, 4"`: an exact destination.
- `@player` or another live entity: approach an adjacent terrain cell.
- `"continue"`: retain the current goal.
- `false`, `"wait"`, or an empty return: clear the goal and wait.

`movePlan` and `movementAllowance` are read-only calculations. Unscoped
assignments are invocation-local; they do not persist counters or AI state.
Scoped writes, gameplay commands, random rolls, and suspension are prohibited,
including through Common functions. Persistent decisions belong in reaction
handlers such as `afterMove`, `sightEnter`, or `act`. `battlePlan` retains its
separate existing permissions.

A successful cell move, a blocked attempt, or a deliberate wait spends one
opportunity. Ordinary gradual turning also spends one; hasty turning and moving
share one. Already being at the destination reports arrival without spending a
physical step and ends that actor's turn. No route reports `pathUnavailable` and
ends that actor's turn after one spent opportunity. Paths never spend additional
opportunities simply by being calculated.

Routes are recomputed after goal changes, displacement, or blocked attempts.
Every physical step checks current terrain and blocking entities, including a
second check after `beforeMove`. Sequential commits prevent overlapping claims.
The engine samples sight after each resolved opportunity, so sight reactions
can change the next decision. Actual terrain remains the pathfinding authority
in Phase A; personal remembered maps belong to Phase C.

## Events and results

For a successful step the order is `movePlan`, `beforeMove`, coordinate commit,
`afterMove`, Enter reactions, optional `destinationReached`, then sight updates.
A turn in place has no Before/After Move callbacks. A step invalidated by
`beforeMove` has no commit or After Move. Reaction handlers are synchronous;
they can issue commands but cannot suspend. `act` remains once per completed
exploration update, including stationary actors, never once per extra step.

`movementBlocked` describes a physically attempted obstructed cell.
`pathUnavailable` describes failure to plan a route and supplies no remote
obstacle details. `destinationReached` fires once per reached goal, rather than
repeating every turn while the actor stays there.

Movement result events expose `event kind`, `event actorId`, `event attemptedX`,
`event attemptedY`, `event obstruction`, `event stepConsumed`, and
`event knowledgeChanged`. Missing coordinates/obstruction are `false`.
Obstructions are `terrain` or `entity`. `knowledgeChanged` is always false until
the shared knowledge system is implemented. Existing movement-coordinate,
collision, wall-impact, sight, and hearing events remain available.

Host calls return an array of results with `kind` (`moved`, `blocked`, `waited`,
`arrived`, `cancelled`), `actorId`, `attempted` (coordinate or null),
`obstruction`, `stepConsumed`, and `knowledgeChanged`.

## Timing, pauses, and cancellation

Turn-based and realtime movement share the executor. Configure
`realtimeMovement: {intervalMs: 500}` to schedule an entity independently; its
`movePlan` chooses the goal. Each due opportunity freezes its allowance once.
An absent plan leaves it stationary. Neither realtime steps nor extra NPC steps
advance the logical gameplay clock or grant battle/item actions. See
[real-time scheduling](BAStard-realtime-movement.md) for interval overrides,
pause/resume, contact rules and authored rebound behavior.

`GameMap.moveScriptedEntity(entity, { x, y })` supplies an engine-side destination
for an NPC or player without issuing keyboard input. It uses the same allowance,
turning, collision, and cancellation rules. [Phase E scripted sequences](BAStard-scripted-sequences.md)
add invocation-owned movement tasks, player facing, input locks and bounded waits.

Player input locks alone do not pause simulation. Realtime and script-origin
movement continue while `_inputBlocked` is true. The game host pauses movement
for an open menu, player text prompt, battle, game over, or the existing animation pause; a map can
also set `simulationPaused`. The host rechecks activity between opportunities
and before each commit. Map retirement/rebind, scheduler stop, actor removal or
defeat, and `cancelMovement()` invalidate outstanding movement. Battle or map
changes also suppress remaining Act callbacks. Scheduler stop clears delayed
pose rendering and its timer.

Each movement tick permits at most 256 opportunities and 100,000 shared BAStard
operations, including movement reactions. Exhaustion emits `MOVEMENT_BUDGET`
and discards remaining opportunities. Excess allowance is not carried forward.
Individual interpreter limits still apply.

## Verification

`tests/suites/BAStard/movementAllowanceTests.cjs` covers allowances, state-based
freezing, round-robin occupancy, turning, local obstruction facts, sight-driven
replanning, cancellation, script budgets, purity, realtime movement, scripted
player movement, and logical clock independence.

`tests/suites/Editor/movementAllowanceBrowser.cjs` exercises definition and
placement controls, package export, actual editor Test and standalone gameplay
in Firefox. `scriptMovementBrowser.cjs` also supports `BASTARD_BROWSER=firefox`.
See `movement-phase-a-verification.md` for this implementation's results.
