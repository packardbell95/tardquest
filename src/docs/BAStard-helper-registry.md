# Helper registry

The registry is exported by the
existing BAStard module and works in classic browser scripts and CommonJS.
The [BAStard 32 authoring reference](BAStard-natural-syntax.md) describes the
current grammar and completed migration.

## Available game queries

| Phrase | Arguments | Result |
| --- | --- | --- |
| cell at | integer x, integer y | "x,y", or false outside the active map |
| reference exists | entity reference or false | whether it is active on this map |
| entity name | entity reference or false | name, or false when unavailable |
| entity x | entity reference or false | x coordinate, or false when unavailable |
| entity y | entity reference or false | y coordinate, or false when unavailable |

Cell queries check bounds, not walls or reachability. Existing priority movement
planning remains responsible for terrain, turning, occupancy, and actual steps.

Movement destination:

```text
set destination to cell at 6 4
return destination
```

Touch or Enter:

```text
set actorReference to actor
if actorReference exists then
    set actorName to entity name actorReference
    print "Hello, {{ actorName }}."
end
```

Queries also work inside interpolation. Store nested query results before passing
them as arguments. Asset words such as `sound` and `sprite` can remain ordinary
variable names; `entity`, `actor` and `target` are reserved read-only references.
False coordinates must be distinguished from valid zero coordinates by
checking first exists. Wrong scope types and noninteger cell coordinates
are source-located argument errors. Stale and cross-map entity queries return
false. Cell queries require a map service; the live event bridge supplies bounds.

## Registry API

BAStard 27 adds declarative grammar tails, subject predicates and statement-only
commands. See [Natural syntax grammar foundations](BAStard-natural-syntax-phase-a.md)
for the node contract, shared parser/completion behavior and Phase A scope. The
[usage inventory](BAStard-natural-syntax-inventory.md) lists every current helper
and all planned migration locations, including packaged World scripts.

BAStard.helperRegistry is the immutable default registry.
BAStard.HelperRegistry constructs a registry from descriptors and implementations.
Each entry has id, phrase, kind (query/command), parameters, returns, contexts,
capability, version, documentation, and invoke(args, context).

Parameter descriptors have name/type and optional minimum/maximum. A trailing
optional parameter uses clause (an array of label words) and default. For example,
play sound volume uses clause ["at", "volume"] and default 1. Label words are
consumed only when supplied; omitted parameters compile to their default value.
Clause metadata participates in registry/cache identity. Supported
types are integer, number, string, boolean, entity, entityOrFalse, stringOrFalse,
numberOrFalse, member, memberOrFalse, and actionOrFalse. Returns use the same
types. Defaults are no parameters,
boolean return, wildcard contexts, and no capability requirement. IDs and phrases
must be unique. Structural grammar words cannot appear in phrases, and commands
cannot shadow built-in statement keywords except the separately disambiguated set
form. Registry metadata and nested descriptor arrays are frozen.

To extend the default registry, copy its descriptors with invoke wrappers that
delegate to BAStard.helperRegistry.invoke, then append the new host adapters.
Construct a new registry and supply that same contract to:

- BAStard.compile({ functions, handlers, helperRegistry: registry }).
- new BAStard.Runtime({ helperRegistry: registry }).
- new BAStardProgramCache(compiler, objectScripts, registry), or assign its
  helperRegistry property before retrieving programs.
- BAStardCodeEditor.attach(input, { helperRegistry: registry }).

Registry identity includes its overall version and canonical descriptor metadata.
It participates in cache identity; compiled programs record it, and runtime
execution rejects mismatches. Increment a registry/helper version when changing
implementation semantics because function bodies are intentionally not serialized
into registry identity. Registry identities describe a contract, not a security
signature. Only trusted JavaScript code registers implementations.

## Parsing and execution

The parser recognizes the longest complete permitted phrase. Query phrases start
expressions; command phrases start bare statements, without call. Explicit call
also accepts helpers, including its existing into destination form. Fixed required arguments and explicitly labeled optional clauses
end commands without significant newlines. Zero-argument commands finish at the
end of their phrase. Missing arguments stop at following commands and structural
boundaries, with an arity diagnostic.

Command/query restrictions are checked at compilation and execution. Commands
are prohibited in movePlan and battlePlan, including calls through Common
functions. Command effects propagate through existing function purity analysis;
queries and pure functions can appear in expressions, effectful functions require
call. Both bare and explicit helper commands use the same native instruction.

Complete built-in set NAME to headers take precedence over a matching helper
prefix. A function header ends when a complete command phrase begins; this is
needed because parameter names and newlines have no delimiter. Individual phrase
words can be parameters, but an adjacent sequence matching a complete command
phrase starts the body. This is an explicit complete-phrase reservation.

Host adapters receive owner/event/source, helperContext services, and safe
entityExists/entityProperty accessors. Scripts receive scalar or runtime-reference
results, never a host service object. Parameters, ranges, return types, registry
identity, and required capabilities are validated. Promises and arbitrary object
results are rejected. Callbacks use the existing host-error and operation-budget
behavior; native adapters must remain bounded and synchronous.

The live bridge supplies a read-only snapshot of active map dimensions. Entity
queries read the properties refreshed for each invocation. No direct engine
mutation is added by the default queries.

## Editor completion

Default completion reads phrases from BAStard.helperRegistry. Editors with an
explicit helperRegistry use that registry. Typing `actor ex` and accepting the
candidate completes `actor exists`. Existing themes, diagnostics, completion controls,
keyboard navigation, and independent instances are preserved.

## Scope of this release

The registry supports command adapters. The audio/sprite follow-up now registers
play music, play sound, pause music, resume music, stop music, set sprite,
add sprite, and remove sprite in the live game. See
BAStard-audio-sprite-helpers.md for transport and runtime appearance behavior.
Battle handles, world Common linking, owner event editors, and non-blocking
viewport overlays are now integrated in the preview. See the corresponding
BAStard guides. Save helpers now expose `open save menu` and
`request automatic save "trigger"`; the former suspends until the client menu
closes, while the latter is committed after its current handler finishes. See
Game-save-foundation.md for policy and source/requester behavior. This release
does not change existing movement state commit behavior or event inheritance.

## Validation

The language, registry, storage, highlighting, and browser suites verify old
syntax, native queries, bare commands with adapters, Common-function restrictions,
registry cache changes, malformed results, phrase completion, and helper-driven
live movement. Browser tests require Playwright and Chromium; set
BASTARD_BROWSER_EXECUTABLE for a custom executable. No runtime dependencies are
added to the game.

Battle snapshot queries and action references are documented in
[BAStard-battle-planning.md](BAStard-battle-planning.md).
