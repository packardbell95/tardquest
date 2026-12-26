# BAStard engine helper interface — draft 4

This is a proposed implementation contract, grounded in the current compiler,
interpreter, event bridge, movement planner, and asset repositories. Examples
using the helpers below are proposed syntax and will become runnable after the
registry is implemented. Existing movement returns remain supported.

## Readiness

BAStardCodeEditor already supports independent instances, themes, completion,
source ranges, and clickable diagnostics. Entity definitions and placements use
it for Common, Touch, Enter, and movePlan. Generalization across all owners is
not complete: EditorEntityScripts still lists entity events explicitly and
hardcodes their diagnostic groups. We can proceed with the helper contract;
owner/event metadata should replace those lists when adding other owner types.

The compiler currently obtains function signatures only from Common source.
The runtime invokes only compiled BAStard functions. The event bridge exposes
name, x, y, direction, and event actor, and resolves active entity references.
There is no native helper registry yet.

## Calling convention

Helpers use ordinary punctuation-free function calls with fixed arity and the
accepted simple-value argument rule. Helper names are registered phrases such as
`reference exists` and `play sound`. Every helper has explicit parameter types;
arguments do not coerce automatically except where its contract says so.
Compound calculations and nested calls are stored first.

```text
set destinationX to patrolX + 1
set destination to cell at destinationX patrolY
return destination
```

Action phrases put the verb first: `play music track`, `play sound`,
`add sprite`, and `remove sprite`. Clarifying nouns such as `track` and `effect`
are required words in the registered phrase, not arguments or optional filler.
Queries retain their natural subject-first form: `entity name`, `reference exists`,
and `cell at`.

Commands are recognized directly at statement starts; no `call` prefix is
required. Queries appear in expressions. The helper registry supplies complete
phrases, fixed arity, and command/query classification before parsing begins.

```text
play music track "trackId"
play sound "door_open" at volume 1
stop music
restore map music
add sprite actorReference "floor_shadow"
remove sprite actorReference "floor_shadow"
```

Keep `call` for authored BAStard function statements and their existing `into`
form. The existing explicit `call` path may also dispatch registered helpers;
bare commands are the preferred helper syntax. Both paths compile to the same
native invocation and retain identical validation and context restrictions.
Bare query statements are rejected; use a query in an expression instead.

```text
play sound "door_open" at volume 1
set actorReference to actor
set actorName to entity name actorReference
print "Hello, {{ actorName }}."
```

Scoped-access precedence stays unchanged. A direct reference followed by an
identifier is a member access; bind a reference to a variable before passing it
beside another identifier argument. A following quoted string or numeric literal
has no such ambiguity.

Reserve complete helper phrases in statement/call/expression positions, not every word in
those phrases. Existing language keywords and reserved scope words retain their
existing restrictions. A variable or authored single-word function named `sound` or `sprite` remains valid.
`entity`, `actor` and `target` are reserved contextual references as of BAStard 28. Assignment destinations and function headers
continue to parse as ordinary names, without helper-phrase matching.

At statement starts, match complete command phrases. At expression starts, match
query phrases; after explicit `call`, match either kind. In each position use the
longest complete permitted phrase before interpreting its first word as an
authored function or variable. Consume exactly that phrase, then parse the descriptor's fixed number
of simple arguments. Recognize phrase words by token text, including an existing
keyword such as `exists`; do not require every phrase word to be an identifier.
`exists` alone retains its current operator meaning.

```text
set selectedEntity to @guard_2
if selectedEntity exists then
    set targetName to entity name selectedEntity
    print "Following {{ targetName }}."
end
```

`selectedEntity` is an authored variable; the postfix `exists` invokes the entity-existence predicate. `entity`, `actor`, and `target` are reserved read-only contextual references.

At statement starts, preserve a complete built-in assignment header before
matching a helper with the same prefix. In particular, `set sprite to ...` assigns
the owner variable `sprite`, while `set sprite actorReference "spriteId"` invokes
the sprite replacement command. The required `to` distinguishes the assignment;
helper arguments cannot use `to` as an unqualified identifier. Reject additional
registry phrases that would make a complete built-in header ambiguous.

Elsewhere, a complete registered phrase takes precedence even when its first
word is also an authored function name. This is a small, explicit syntactic reservation; it
cannot be promised to avoid every possible collision with adjacent names. Keep
single-word authored function names in the initial implementation. If authored
multiword function names are added later, reject an exact helper-phrase collision
with a source-located diagnostic.

Match token sequences, not substrings: `entityName` is not `entity name`. Preserve
the current tokenizer's case rules; spaces and newlines can separate phrase words,
and existing comments remain insignificant. Do not combine text across quoted
strings or punctuation tokens. Never match a phrase across a completed simple
argument or statement boundary. A command consumes exactly its fixed simple
arguments, then parsing continues with the next statement, regardless of newlines.
A zero-argument command such as `stop music` ends immediately after its phrase.

Partial phrases do not consume tokens. At expression starts ordinary expression
parsing applies; at statement starts an unsupported action phrase reports an
unknown statement/helper. An unknown name after `call` reports an unknown
function/helper. Matched helpers with missing arguments report an arity error
without consuming the following complete command or structural boundary.

Expression-start detection must recognize complete commands as boundaries, not
ordinary variable expressions. For example, `return stop music` is an empty
return followed by a command, not a reference to a variable named `stop`; the
command is unreachable because return ends the handler. `return stop` still
reads a valid variable named `stop`. This preserves insignificant newlines and
makes the complete-phrase reservation explicit.

Use the same phrase matcher in interpolated expressions. Nested helper calls
remain excluded from simple arguments; store the result first. Do not add
unregistered synonyms or camelCase aliases implicitly.

Helper availability, phrase matching, arity, and source spans are shared by
compilation, execution, editor completion, and diagnostics. Completion offers the
whole phrase as typing progresses, replacing the partially entered phrase rather
than appending a duplicate first word. Compilation stores a stable helper ID;
execution dispatches that ID without reparsing the display phrase.

## Registry

Each immutable descriptor contains:

| Field | Meaning |
| --- | --- |
| id | Stable internal helper identifier |
| phrase | Ordered words visible in BAStard, such as reference exists |
| parameters | Ordered names, types, and validation constraints |
| returns | BAStard return type |
| kind | query or command |
| contexts | Events where invocation is permitted |
| capability | Required host service, such as audio or navigation |
| version | Helper contract version |
| documentation | Description and example for editor help |

Implementations live in host adapters, separate from descriptors. The compiler
receives signatures and context rules; the runtime receives the same registry
identity and host adapters. Compiled programs record the registry version/hash.
The program cache includes this identity, Common/event source, and owner/event
context in its cache key. Changing phrases, signatures, or restrictions
invalidates programs.
Reject duplicate phrases and phrases that consume structural grammar markers
such as `then`, `end`, or `to`; these markers retain their boundary roles.

This extends the existing compiler/runtime API; it is not a new API already
available in the current build. Keep source authoritative and caches derived.

Do not expose arbitrary JavaScript functions, DOM objects, paths, or engine
objects. The host supplies an invocation context containing the owner reference,
event name, active map, actor, battle snapshot when applicable, permitted services,
and source location. References are resolved by the host and checked for scope,
activity, and type on each call.

## Queries and commands

Queries read a consistent invocation view and perform no mutation, random draw,
media playback, or nested event dispatch. Path queries do not reserve cells or
advance the movement planner. Planner results describe a snapshot, not a guarantee.

Commands request changes through the engine. Engine validation owns occupancy,
combat rules, inventory consumption, and media policy. Presentation commands are
permitted in Touch/Enter and future reaction events; disallow them in movePlan and
battlePlan. Enforce restrictions both during compilation and execution, including
through calls to shared BAStard functions.

Movement remains once per actual entity turn. A script chooses its destination;
the existing priority planner handles turning, steps, and transient occupancy.
Do not invoke BAStard again for every speculative future cell. Existing movement
variable changes commit at destination selection, including blocked turns; this
contract does not silently introduce rollback or change that behavior.

Common functions execute in the caller's context and with the caller's permitted
capabilities. World Common is linked into each caller with source-aware
compilation and cache invalidation. It does not automatically execute or switch
variable ownership. See BAStard-world-map-events.md.

## First registry release

Keep the first release compatible with the current scalar/reference runtime.

| Helper | Parameters | Result | Context |
| --- | --- | --- | --- |
| cell at | x: integer, y: integer | canonical coordinate string, or false outside the active map | map events |
| reference exists | entity: entity reference or false | boolean | map events |
| entity name | entity: entity reference or false | name string, or false when unavailable | map events |
| entity x | entity: entity reference or false | cell x, or false when unavailable | map events |
| entity y | entity: entity reference or false | cell y, or false when unavailable | map events |
| play sound | soundId: string; optional volume: number 0..1 | boolean indicating accepted direct playback request | reaction events |
| emit sound | soundId plus current entity, explicit entity, or cell source | boolean indicating accepted spatial emission | synchronous/reaction events |
| play music track | musicId: string | boolean indicating accepted looping playback request | reaction events |
| restore map music | none | boolean indicating restored current-map music request | reaction events |
| stop music | none | boolean indicating stopped game music | reaction events |
| set sprite | entity: entity reference, spriteId: string | boolean indicating replaced sprite list with this sprite | reaction events |
| add sprite | entity: entity reference, spriteId: string | boolean indicating sprite attached; already attached counts as success | reaction events |
| remove sprite | entity: entity reference, spriteId: string | boolean indicating sprite detached; already absent counts as success | reaction events |

cell at validates integer coordinates and bounds, not terrain reachability. A valid
wall destination remains a goal that may later become reachable. It returns the
existing "x,y" representation, avoiding a new language value type prematurely.

```text
# Movement destination: approach an active entity by its map placement ID.
return @guard_2
```

```text
# Movement destination: ask the current priority planner to reach a cell.
set destination to cell at 6 4
return destination
```

```text
# Enter: react with a sound and attach a surface shadow.
play sound "footstep" at volume 0.5
set actorReference to actor
add sprite actorReference "floor_shadow"
```

Sound Effects IDs resolve exclusively against soundEffectDefinitions; Music IDs
resolve against musicDefinitions. Commands take asset IDs, never filenames.
Replaying the same active music track preserves its position. Music overrides
are local to the current game map and clear on map change; restore map music restores
that map's assigned track. `stop music` also clears the override and leaves music
silent until play music track, restore map music, or the next map transition.

Game music follows the existing editor/Test ownership boundary. Scripts do not
control editor background music or Sounds previews. Apply future mute/volume
policy in the shared game audio service, rather than bypassing it from helpers.

set sprite replaces the entire runtime list. add sprite and remove sprite preserve
other attachments, so billboard, directional, and surface layers can coexist.
Sprite IDs resolve against the current world's loaded definitions. These changes
must update renderer state and remain instance-local; never mutate definitions.
Complete saves capture explicit instance appearance state separately from the
BAStard variable exporter. Authored sprite assignments stay as the initial data.

Sprite commands retain explicit target references and their current fixed arity:

```text
set actorReference to actor
add sprite actorReference "floor_shadow"
remove sprite actorReference "floor_shadow"
```

`remove sprite` requires both the entity and sprite ID. This avoids introducing
an implicit owner or optional arguments while changing the wording. A future
`remove sprite ... from ...` form would be a separate grammar decision.

## Failure and asynchronous work

Wrong argument types/ranges, a command in a prohibited context, incompatible
registry versions, or unavailable required services produce source-located errors
and stop the invocation. Preserve the current interpreter's partial-state behavior;
previous successful commands are not rolled back.

An expected missing entity yields false from tolerant entity queries. Invalid or
stale references supplied to mutation commands, missing assets, and a denied
engine request return false with a diagnostic explaining why. Argument errors
remain errors, rather than becoming false. Because false also converts numerically
to zero, authors must check before exists interpreting coordinates.

Command return values acknowledge acceptance, not completed playback or completed
action. Media loading/playback happens after validation, without returning a
Promise to BAStard. Asynchronous failures go to script output with the initiating
owner, event, source range, helper, and a stable request ID. Browser playback
rejection must be reported, and failed requests must not duplicate committed game
effects on retry. Do not resume a completed BAStard invocation from a callback.

Dialogue suspension, awaited overlays, and action completion events require an
explicit scheduler and are outside this first release.

## Battle and item extensions

Party-member planning needs distinct party-member references; a map entity can
own several combatants. Bind the planning owner to the individual combatant, and
supply an immutable encounter view containing both sides, living/dead members,
HP/status facts, inventory access rules, and legal actions.

The present runtime lacks general lists and arbitrary records. Before battle
queries, add host-managed collection references with count/member access and
transient action references. These are typed handles, not raw JavaScript arrays.
Members need stable encounter identities independently of their map owner.

Recommended later query families: battle member count, battle member at, member hp,
member max hp, action count, action at, action usable, action estimated healing, and
item action. Their exact signatures depend on battle snapshot and target rules.
A battlePlan returns an engine-validated action reference; it does not execute an
attack or consume an item. Missing behavior retains the agreed empty-turn rule.

Item use should dispatch only after engine target/availability checks. The engine
owns costs and consumption once. Keep optional scripted reactions separate from
item mechanics; do not run an effectful use event to estimate healing. Equipment
reactions run after an accepted equip/removal, with old/new equipment facts.

World/map load/unload events need lifecycle ordering: activate references before
load handlers; run unload handlers before deactivating scopes and clearing
variables marked temporary. Defer transitions requested within an event until
that invocation completes.

## Viewport overlays

Imported overlay assets and managed scripted playback are now
available. Use `play viewport overlay "id"` and `stop viewport overlay`.
See [BAStard-viewport-overlays.md](BAStard-viewport-overlays.md) for import,
replacement, cancellation, and error behavior. Overlay playback now suspends
its requesting invocation; completion script events remain future work.

## Implementation order and checks

1. Registry phrase matching and signatures, native dispatch, versioned cache keys,
   context checks,
   source-located diagnostics, and metadata-driven editor completion.
2. cell at and entity queries; prove the helper movement examples in live preview.
3. Shared game audio adapter and sound/music commands; preserve editor/Test policy.
4. Sprite commands with explicit runtime instance appearance state.
5. Battle snapshot/collection/action handles, then party-member planning and item
   reactions. Equipment and world lifecycle events follow the same interface.
6. Overlay assets and scheduler-backed interactions.

Verification should cover complete/partial/longest phrase matching, phrase words
that are existing keywords, ordinary variables/functions sharing first words,
bare and explicit calls, assignment/helper prefix conflicts, consecutive commands
without newlines, zero-argument commands, expression boundaries, whitespace/comments,
interpolation, phrase completion and error spans, arity and
collisions; restrictions through Common
functions; cache invalidation; stale and cross-map references; no helper access
to arbitrary host objects; multi-sprite preservation; media ownership and failure
reporting; and continued once-per-turn movement invocation. Completion candidates
must come from the same registry used by the compiler.

Overlay playback now suspends the requesting invocation, with optional
`into` outcome capture and `and wait` player input locking. See
[Overlay playback waits](BAStard-overlay-playback-waits.md).

`wait duration unit` suspends ordinary event invocations with
cancellable timers; see [Timed waits](BAStard-timed-waits.md).

## Dialogue and choices

Advanceable `dialog` and inline `prompt`/`option`/`cancel` blocks now suspend
the invocation through a dialogue host service. They hold gameplay input while
displayed and are prohibited in movement and battle planning. See
[Dialogue and choices](BAStard-dialogue-and-choices.md) for syntax and lifecycle
rules.

## Text input

`input "Question" into answer` suspends for a string result, or boolean false
on player cancellation. Equality now compares type and value without coercion.
See [Text input and strict equality](BAStard-text-input.md).

## Battle responses

Party members now support actionResolved, memberDeath, and battleEnd responses,
with read-only roster queries and sequential suspension. See
[Battle response events](BAStard-battle-responses.md).

## Explicit encounters

`start battle` in Touch or Enter initializes a player encounter against that
event's entity. Having a party no longer registers Touch or starts a fight.
See [Explicit battle starts](BAStard-start-battle.md).
