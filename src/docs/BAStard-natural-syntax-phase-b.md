# Contextual entity references and queued events — Phase B

Phase B of the [implementation plan](../TardQuest-BAStard-Natural-Syntax-Events-and-Entity-Lookups-Implementation-Plan.md) shipped in BAStard **28**. [Phase C](BAStard-natural-syntax-phase-c.md) added tags and ranked lookups in version **29** and [Phase D](BAStard-natural-syntax-phase-d.md) added runtime identity and map-local script IDs in version **30**. [Phase E](BAStard-natural-syntax-phase-e.md) shipped version **31** with spatial, spawn and sequence grammar. [Phase F](BAStard-natural-syntax-phase-f.md) completes the migration in version **32**; see the [current authoring reference](BAStard-natural-syntax.md).

## References

`entity`, `actor`, and `target` are case-insensitive, read-only expressions containing opaque Map Entity handles. Missing, retired, or unavailable references return `false`; these expressions never read author variables. They work in helper arguments, comparisons, functions, and string interpolation.

`set actor to ...`, `temporary target`, scoped variables named `entity`, function parameters using these names, and result destinations using these names report `CONTEXTUAL_REFERENCE_READ_ONLY`. Rename authored storage to names such as `chosenTarget` or `participant`. The program cache also diagnoses collisions in owner/default `variables` data and updates after a rename. A handle's custom storage can still be addressed explicitly, for example `set actor variable reputation to 5`; this does not replace the binding.

Existing `event entity`, `event actor`, and `event target` facts retain their subsystem-specific types. In particular, party-member facts remain member handles; the new aliases convert them to their parent Map Entities.

| Invocation | `entity` | `actor` | `target` |
| --- | --- | --- | --- |
| Entity touch/enter/movement collision | Receiving entity | Exact other participant supplied by the engine | Explicit target, if provided |
| Entity defeat/remove | Entity being retired, while its before-retirement handler runs | Engine-supplied killer/remover | Explicit target, if provided |
| Custom `trigger` | Recipient | Initiating script's current `entity`, or false | False |
| World/Map lifecycle | False | False | False |
| Item/move Can Use, Use, After Use | Acting member's parent | Acting member's parent | Target member's parent (self when omitted by this API) |
| Equipment Equip/Remove | Wearing member's parent | Wearing member's parent | Wearing member's parent |
| Party-member Battle Plan | Owning member's parent | Owning member's parent | False |
| Party-member responses/persuasion | Owning member's parent | Supplied actor's parent | Supplied target's parent |
| Status mechanics | Status owner's active parent | Supplied actor's active parent, if present | Supplied target's active parent, if present |
| Overlay cue | Request's entity | Request's actor | Request's target |

Status source attribution remains `event source`; it does not invent an actor for On Apply or time ticks. Off-map/unavailable status participants yield false aliases. Isolated Can Use/status runtimes use typed entity snapshots with shared identity for members of one party, without borrowing live-runtime handles. Status state keeps its existing scalar-only persistence rule; snapshot handles are invocation-local. Other handlers use live typed handles. `@player` and map-local `@id` resolution retain their existing behavior.

## Trigger

```text
trigger "rebound"
trigger "rebound" on actor
trigger "flash" on @lamp
trigger "explode" on entities at x y
```

Trigger is a statement, with no `call`, expression use, or `into` result. It queues delivery at script boundaries and does not wait for an asynchronous recipient. Without `on`, it requires the current live `entity`. Explicit false/stale recipients are diagnosed and never fall back to an implicit recipient or the player. Broadcast coordinates must be valid integer cells; recipients retain `GameMap.getEntitiesAt`'s stable ordering. Empty cells are valid broadcasts.

Event names are string expressions following the World identifier rule (`[A-Za-z_][A-Za-z0-9_]*`). Authored custom names are dispatchable, including `explode`, `collision`, `wallImpact`, and `sequence`. Engine-owned lifecycle, movement-analysis/notification, perception, battle, inventory, and status entry points are protected. The shared `BAStard.engineOnlyEntityEvents` policy is used by dispatch and completion; see that frozen list for exact names. Only the natural trigger statement remains registered as of BAStard 32.

Invalid names/engine events report `TRIGGER_EVENT`; invalid recipients/coordinates report `TRIGGER_RECIPIENT`; read-only/retired contexts report `TRIGGER_CONTEXT`. Missing custom handlers report `TRIGGER_HANDLER_MISSING` at debug level. These failures do not stop unrelated siblings. Repeated identical diagnostics are suppressed within a cascade. Existing planning and synchronous-handler restrictions still apply.

The editor completes `on`, the `entities at` branch, entity references, and the current entity definition/placement's custom event names. Arbitrary valid string names remain allowed, including names authored on another recipient. Contextual names are highlighted as keywords and write diagnostics select their source ranges.

## Causal ancestry

Each invocation holds an immutable chain keyed by opaque owner handle and event name. Each queued child captures its parent's chain and shared cascade budget. Resumed helpers and overlay cue requests retain that invocation's chain; unrelated external events start independent roots.

`A.foo → B.bar → A.foo` and `A.foo → A.bar → A.foo` reject the final delivery with `EVENT_CYCLE` and a readable chain. `A.foo → B.bar → A.done` is allowed. Two successive triggers of `lamp.flash` both run because siblings do not inherit one another's ancestry.

Independent safeguards cap ancestry at 64 entries, total invocations per cascade at 128 (including work after waits), and deferred work per flush at 128. Rejected lifecycle-script delivery still performs mandatory finalization. Map/World transitions, fresh Test sessions, sequence cancellation and runtime cancellation retire pending work; no ancestry, promises, or timers are added to gameplay saves.

## Migration and verification

The shared laboratory Boulding Ball, development Boulding Ball, C4 broadcasts, dog/courier triggers and regenerated movement/cutscene and scripted-sequence packages use the new statements. The development ball explicitly saves its contact victim before triggering its own collision handler: a custom event's actor now identifies its sender, whereas a movement collision's actor identifies the other participant. Damage, rebound and debris behavior are preserved.

Authored variable/parameter collisions in language examples, battle/item/browser fixtures and documentation were renamed. Phase F removes the old helper spellings and migrates Map Entity examples to contextual aliases. Typed member-valued event facts remain deliberately available for item, equipment, battle and status operations; they are not interchangeable with entity aliases.

`naturalSyntaxEventsTests.cjs` covers aliases and collision diagnostics, engine attribution, statement-only grammar, queued cycles, independent siblings, overlapping waits, depth/work limits, broadcasts, teardown and cleanup. The existing BAStard suites cover items (C4/Ballzooka), entity lifecycle, movement, saves and package behavior; Firefox checks exercise editor completion/diagnostics and gameplay examples.

Phase B validation passed: all 55 non-browser BAStard test files, including 20 focused Phase B cases; the Firefox editor suite (16 tests); and Firefox dog/Boulding Ball, C4, healing-item, and scripted-sequence suites (10 tests). A final targeted runtime pass also covered event, overlay-suspension and sequence regressions.
