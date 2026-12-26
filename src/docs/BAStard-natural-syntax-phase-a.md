# Natural syntax grammar foundations — Phase A

Phase A of the [implementation plan](../TardQuest-BAStard-Natural-Syntax-Events-and-Entity-Lookups-Implementation-Plan.md) shipped BAStard **27**. [Phase B](BAStard-natural-syntax-phase-b.md) added contextual references and queued triggers in version **28**, [Phase C](BAStard-natural-syntax-phase-c.md) added tag predicates and ranked lookups in version **29**, and [Phase D](BAStard-natural-syntax-phase-d.md) added runtime identity and map-local script IDs in version **30**. [Phase E](BAStard-natural-syntax-phase-e.md) shipped version **31** with spatial, spawn and sequence grammar. [Phase F](BAStard-natural-syntax-phase-f.md) completes the migration in version **32**; see the [current authoring reference](BAStard-natural-syntax.md).

The isolated [grammar contract fixture](../tests/fixtures/naturalSyntaxGrammar.cjs) exercises trigger syntax, subject predicates and ranked lookup grammar. Trigger and contextual aliases are now production features in Phase B; natural tag predicates and ranked lookups are now production features in Phase C. Phase B adds separate runtime coverage for causal event-cycle protection and read-only contextual bindings.

## Declarative grammar contract

`HelperRegistry` accepts a `grammar` array describing the tokens **after** its fixed `phrase`. The registry validates, normalizes and freezes it. `Parser.nativeInvocation`, source diagnostics and `HelperRegistry.continuation` walk the same nodes. Parameter names bind to the existing typed positional host arguments; grammar order does not change host argument order.

| Node | Meaning |
| --- | --- |
| `"at"` | Required keyword, case insensitive in authored source |
| `{ parameter: "x" }` | One existing simple argument expression, with the parameter's type, bounds and resource-completion metadata |
| `{ optional: ["on", { parameter: "recipient" }] }` | Keyword-led optional clause; omitted bindings require declared defaults |
| `{ choice: [["entities", "at", ...], [{ parameter: "recipient" }]] }` | Deterministic branch: distinct initial keywords win; at most one argument-led fallback is permitted |
| `{ modifiers: [{ keyword: "visible", parameter: "visible" }, ...] }` | Zero or more unordered, single-use keywords, binding boolean parameters whose defaults are `false` |

An illustrative future spatial helper tail is:

```js
grammar: ["at", { parameter: "x" }, { parameter: "y" },
    "to", { parameter: "density" }]
```

An illustrative ranked query tail is:

```js
grammar: [{ modifiers: [
    { keyword: "direct", parameter: "direct" },
    { keyword: "absolute", parameter: "absolute" },
    { keyword: "visible", parameter: "visible" },
] }, "entity", "tagged", "with", { parameter: "tag" }]
```

Required parameters must be bound exactly once on every possible branch. Optional branches must start with a keyword. Ambiguous optional/modifier prefixes, repeated branch discriminators, duplicate parameter bindings, unknown nodes, excessive grammar depth/size and missing bindings fail registry construction. Modifier duplicates in source report `HELPER_MODIFIER_DUPLICATE`; repeated completed clauses report `HELPER_CLAUSE_DUPLICATE`. Missing prepositions and unknown modifiers report `HELPER_KEYWORD` at the offending token, with expected keywords. Missing arguments report their names and types at the missing/invalid argument position. Keywords are token grammar, not source regex rewrites; comments and whitespace retain the lexer’s existing behavior.

Adjacent argument nodes retain optional coordinate commas. Arguments retain the existing simple-expression restriction: store nested calls in variables first. This phase does not introduce arbitrary English parsing, arbitrary-order optional value clauses or custom-event payload arguments.

Existing descriptors without explicit `grammar` derive it from their positional parameters and ordered optional `parameter.clause` metadata. This provides one walker for existing helpers without migrating gameplay syntax early. The existing `wait <duration> milliseconds` helper now declares its required suffix in `grammar`, replacing its native-invocation parser exception.

## Explicit subjects, precedence and statements

A query can declare `subject: { parameter: "subject", connector: ["is"] }`. The subject is the expression on its left. Its phrase can follow directly or after the optional connector. A separate ordinary query descriptor can share the same phrase for the implicit-subject form. A `tagged with` fixture therefore covers both `if tagged with "enemy" ...` and `if actor is tagged with "enemy" ...` without changing the meaning of ordinary `is`, `is not`, `is set` or numeric comparisons. Subject predicates use comparison precedence, before boolean conjunction/disjunction; comparison chaining remains an error.

`statementOnly: true` marks a command that cannot be used as an expression, through `call`, or with `into`. It does not advertise a completion/success value. Other commands and explicitly called queries keep their existing `into` behavior. Event-context, capability, type and purity checks still run through the existing compiler/runtime paths. This metadata is tested with a trigger fixture, not attached to the old production event helpers.

The fixture now binds `actor` through an event scope. Phase B reserves `actor`, `entity` and `target` and tests their per-event mapping separately; this grammar precedence coverage alone does not establish runtime attribution.

## Editor contract

`registry.continuation(sourceBeforePartialWord)` returns eligible next keywords and parameter descriptors, using the same grammar walker and actual simple-expression parser as compilation. Optional keywords and unused modifiers precede the following required token. Used modifiers are excluded. The editor keeps the existing whole-phrase completion for partial helper headers; after the header it offers required prepositions and argument resources from the grammar state. Choice keywords and entity-reference resources can appear together. Accepted keywords replace just the partial token and preserve surrounding code.

The continuation scan considers the last 512 token positions and skips nonmatching phrase roots. It does not execute native helpers or modify gameplay state. Special legacy surface grammars retain their existing completion rules until their scoped migration; `patternOnly` descriptors remain excluded from generic invocation parsing.

Grammar, subject and statement metadata are part of the registry identity. BAStard's version bump and existing `BAStardProgramCache` signature prevent reuse of stale programs; runtime registry mismatches are rejected. Semantic-only implementation changes still require an explicit helper/registry version bump because function bodies are not serialized into identity.

Phase E extends this same grammar with `{ bind: { parameter, value } }` for fixed branch arguments, used for cardinal facings and movement destination kinds. Its temporary `authoring: false` flag hid the remaining legacy event/tag descriptors. Phase F removes those descriptors and the now-unused flag.

## Usage and special-parser inventory

The [generated inventory](BAStard-natural-syntax-inventory.md) includes every default helper's kind, parameters/types/defaults/clauses, return type, event contexts and resource completions. Its linked JSON contains full grammar trees, bounds, capabilities, completion rules, all migration phrase file/line locations and package JSON source paths. Regenerate from `src/` with:

```sh
node scripts/build/inventoryBAStardNaturalSyntax.cjs
```

The scan covers `scripts/`, every fixture and test, `examples/`, `worlds/`, root documentation/data and every authored `.tqworld` in the source tree. It reads JSON entries inside archives, including definition scripts and World/Map scripts, rather than searching compressed bytes. It distinguishes lexical review locations from automatic replacements. Contextual write candidates include ordinary `set actor`, `set entity`, `set target` and related destinations; Phase B must also audit function parameters and scoped destinations before reserving names.

| Special parser path | Surface grammar / result routing | Completion authority / next phase |
| --- | --- | --- |
| `statement`, `destination`, `roll` | Assignments, scoped variables, control flow, logs, calls, `into`, random operations | Existing keyword/syntax phrases; retain readable forms |
| `spawnEntityInvocation` (Phase A baseline; removed in Phase E) | Formerly four default or five explicit-variant arguments | Phase E uses the shared registry for locations, facings, variant/name clauses and completion |
| `teleportStatement` | `to [region] map`, coordinates/entrance, facing; emits a terminating return | Pattern-only descriptor + dependent region/map/entrance rules; unchanged |
| `emitSoundStatement`, `stopSoundStatement` | Event/entity/cell sources, repeating/stop filters | Pattern descriptors and explicit completion rules; unchanged |
| `properties` | `variable`, party/member/leader, base/effective/progression stats and traits | Pattern descriptors and syntax phrases; unchanged |
| `inventoryQuery`, `equippedBy`, `equipmentPredicate` | Quantity/name/price, equipment, `has` infix | Pattern descriptors and syntax phrases; keep sound/entity tag types separate |
| `battleAction` | Attack, move and item action expressions with target selection | Pattern descriptors; unchanged |
| `inventoryChange`, `commerceChange`, `commerceMenu` | Give/take/buy/sell/trade, rates, pricing function, result destinations | Pattern descriptors and resource rules; unchanged |
| `menu`, `dialogue`, `option`, text input | Structured blocks, choices and ending destinations | Dedicated statements and syntax phrases; unchanged |
| `overlayClauses`, `endingClause` | Playback results, `ending in`, `and wait`, portrait ending, explicit `into` | Historical baseline; viewport overlays now use `into`; portrait retains `ending in` |
| `atom`, string interpolation | Context/event facts, references, literals, nested parsers | Host-fact metadata; contextual aliases belong to Phase B |
| `expression` | Comparisons, equipment predicates, new declarative subject predicates | Registry subject metadata takes precedence only when its complete phrase matches |

At the Phase A baseline, `spawnEntity` was an inventory exception: its host parameter order included `variantId` before coordinates and its special parser inferred the optional variant from arity. Phase E replaces that branch with a complete declarative surface grammar. Similarly, old event-helper documentation said “synchronously dispatch” although its bridge queued delivery; Phase B preserved that queued behavior.

## Event-context handoff

The following is the current host-fact inventory, not a new universal alias mapping:

| Handler context | Existing facts and migration consequence |
| --- | --- |
| Entity touch/enter/collision/custom | `dispatch` binds `event entity` to the recipient and `event actor` to its supplied other participant; arbitrary target facts may be supplied separately. Preserve collision's other-participant meaning. |
| World/Map lifecycle | `#dispatchLifecycle` has `actor: false` and no owning Map Entity; aliases must not fall back to the player. |
| Item/move use and equipment | The item dispatch path creates member references for `event actor`/`event target`; `event entity` and `event targetEntity` are Map Entity handles. Parent conversion is required for entity aliases. |
| Battle responses | `BAStardBattleAdapter` supplies member actor/target handles and the owner's parent entity separately. |
| Status mechanics | Status invocation supplies member owner/actor/attacker/target references. Keep these explicit mechanics facts distinct from any new entity aliases. |
| Party-member overrides | The owning member is selected through an entity/party context; audit override and definition handlers together with the item/battle mappings. |
| Overlay cue events | Request attribution already converts acting members to parent entities and retains entity actor/target/requester across playback. Preserve that attribution through suspension. |

The generated locations identify Boulding Ball in `tests/fixtures/realtimeScripts.cjs`, Ballzooka and C4 in `tests/fixtures/development-world.js`, movement/cutscene/sequence/spawn builders and their generated packages. Bare `entity with tag` callers include non-entity contexts; Phase C should retain the plan's explicit map-wide exception for unranked lookup. Sound-tag helpers are inventoried separately from entity-tag predicates and remain unchanged.

## Verification

`naturalSyntaxGrammarTests.cjs` checks required/interleaved keywords, branch defaults/arity, event contexts, existing command results, all subsets and permutations of the three modifiers for both ranks, comparison precedence, malformed clauses and offsets, statement-only rejection, resource slots, frozen/invalid grammars and cache invalidation. `codeEditorBrowserTests.cjs` exercises the custom registry in the actual Firefox editor, including acceptance, no duplicate modifiers, and competing branch/resource completions. Existing language, bridge, movement, sequence, item, status, save and package tests cover preserved behavior.

Phase A validation: all 53 non-browser BAStard test files passed, and the Firefox code-editor suite passed (15 tests including its parent). Later phases have their own validation records; final migration and acceptance work is tracked in Phase F.
