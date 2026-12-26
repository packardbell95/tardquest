# BAStard: milestone 1

Implemented September 6, 2026 against the supplied TardQuest source snapshot.
This is a standalone synchronous compiler and interpreter, a browser workbench,
and a dependency-free Node test suite. The module does not yet dispatch live
TardQuest events or call its movement, combat, dialog, or save systems.

The package contains additive files only. Extract it into the project root, or
into an empty directory to try the standalone workbench and tests. Existing game
files need no modifications for this milestone.

## Try it

Open `tests/BAStard.html` in a browser. It uses ordinary script tags and local
files, with no build step, server, package installation, or network requests.
It provides separate function/event source editors, output, scope inspection,
compiled instructions, and an execution trace. Repeated runs retain variables.
The unload/reload button clears temporary values while preserving other state.
Selecting an example resets the simulated scopes.

From the extracted package or TardQuest project root:

```sh
node --test tests/suites/BAStard/allTests.cjs
node tests/suites/BAStard/demo.cjs
```

The tests and CLI examples were verified with Node 24.19.0. The classic-script
entry point was also executed in a Node VM without CommonJS globals. An actual
browser executable was unavailable in the implementation environment, so visual
browser verification remains outstanding. The Node suite does not require the
browser workbench or any third-party dependencies.

## What this milestone settles

- `set name to expression`; `then` is mandatory in conditional headers.
- Whitespace and newlines are insignificant between tokens. Commands and fixed
  grammatical forms establish boundaries; there are no statement terminators.
- Calls take a known number of simple positional arguments, without commas or
  parentheses. Functions may be referenced before their definition.
- Explicit scoped access takes precedence over splitting arguments.
- Unqualified names address the owner, except for a shadowing function parameter.
  Each function call receives its own parameter bindings.
- Missing state reads as boolean `false`, adds numerically as zero, and renders
  as `false`. Reading it does not create a variable.
- Ordinary state survives simulated scope unloading. `temporary` marks state
  to clear at unload; it does not make an invocation-local variable.
- Strings use double quotes and `{{ expression }}` interpolation.
- Counted loops obey an engine-configured iteration ceiling. Hitting that ceiling
  exits only that loop and execution continues afterward.
- Missing event handlers log `MISSING_HANDLER` and return an empty result.
  There is no inherited handler or default AI fallback.

These rules implement the latest decisions. Earlier proposed spellings in the
language outline are not compatibility aliases. This is a versioned experimental
subset, not a promise that every control in the full outline is implemented.

## File layout

| File | Purpose |
|---|---|
| `scripts/engine/Scripting/BAStard.js` | Lexer, compiler, instruction interpreter, simulated scopes |
| `tests/BAStard.html` | Offline inspection workbench |
| `tests/suites/BAStard/workbench.js` | Workbench controls |
| `tests/suites/BAStard/examples.js` | Shared browser/Node examples |
| `tests/suites/BAStard/demo.cjs` | Runnable CLI examples |
| `tests/suites/BAStard/allTests.cjs` | Behavioral and diagnostic tests |
| `docs/BAStard-milestone-1.md` | Implemented grammar and host contract |

## Example

The function editor/source contains:

```text
function boost amount
    increment amount by 5
    return amount
end
```

A separately stored event body contains:

```text
increment visits
set amount to 100
call boost 2 into answer

temporary chosenTarget
set chosenTarget to @player

if visits is 1 then
    print "Hello, {{ @player name }}."
else
    print "Visit {{ visits }}. Welcome back."
end

print "The helper returned {{ answer }}; my amount is {{ amount }}."
return visits
```

`answer` becomes 7. The owner's `amount` remains 100 because the helper changed
its parameter. A subsequent event invocation increments the same `visits` state.
Unloading/reloading the owner clears `target` but preserves `visits`, `amount`,
and `answer`.

## Lexical rules

Keywords are case-insensitive. Function, variable, and authored entity names are
case-sensitive, ASCII names matching `[A-Za-z_][A-Za-z0-9_]*`. An entity reference
is `@` followed by such a name. The engine maps these authored names to actual
objects; numeric runtime entity IDs are not authored script identifiers.
`player` is an ordinary entity name, with no special lexer behavior.

The scope words `world`, `region`, `map`, `event`, and `battle` are reserved.
Command words, operators written as words, boolean literals, log levels, and
header words are also reserved. To avoid accidentally treating future commands
as missing variables, this draft additionally reserves `while`, `for`, `each`,
`in`, `do`, `dialog`, `input`, `prompt`, `option`, `cancel`, `wait`, `send`, `give`,
`take`, `transfer`, `teleport`, `go`, `public`, `undefined`, `self`, and `local`.
`__proto__`, `prototype`, and `constructor` are not accessible member names.
Function names cannot also be parameter names or assignment destinations in
the same compiled program. The workbench uses `main` as an event name, but the
host may supply any event name in the handler dictionary.

Numeric literals have digits, an optional fractional part, and an optional
exponent: `12`, `12.5`, `1e3`, `1.5e-2`. Signs are unary operators. `.5`, `1.`, hex,
BigInt, and nonfinite numeric literals are not part of this subset.

`#` starts a line comment. `###` starts a nonnesting block comment ending at the
next `###`; the lexer checks the longer delimiter first. `//` is floor division,
not a comment. Comments and whitespace can separate tokens. Newlines matter only
inside strings and for ending line comments. There is no punctuation for grouping
an expression in this milestone; use an intermediate variable when needed.

## Grammar

The following EBNF uses braces for repetition and square brackets for optional
parts; those symbols are not BAStard source punctuation. `expression` uses the
precedence table below. `simple` is described under calls.

```ebnf
function-source = { function-definition } ;
function-definition = "function", name, { name }, block, "end" ;
event-source = block ;
block = { statement } ;

statement = "set", destination, "to", expression
          | "clear", destination
          | "temporary", destination
          | ("increment" | "decrement"), destination, [ "by", expression ]
          | "if", expression, "then", block,
              { "else", "if", expression, "then", block },
              [ "else", block ], "end"
          | "loop", expression, "times", block, "end"
          | "break"
          | "continue"
          | "call", function-name, arguments, [ "into", destination ]
          | "return", [ expression ]
          | "print", expression
          | "log", [ level ], expression ;

destination = name | scope, "variable", name | entity-reference, "variable", name
            | reference-variable, "variable", name ;
scope = "world" | "region" | "map" | "event" | "battle" ;
level = "debug" | "info" | "warn" | "error" | "log" ;
arguments = (* exactly one simple value per declared parameter *) ;
```

`break` and `continue` require an enclosing loop. One `end` closes the entire
`if`/`else if`/`else` chain. A function header's parameter names end when its first
statement keyword, or its closing `end`, is reached. Nested function definitions
are rejected. Function definitions belong in `functions`; event bodies contain
statements directly, without an `on ... end` wrapper.

Bare `return`, or falling off a routine's end, yields false. The execution result
also reports whether a handler explicitly returned. `increment` and `decrement`
default to a change of one.

### Calls and scoped access

The compiler collects function signatures before compiling bodies. A bare helper
name in an expression invokes that helper; its known arity determines how many
arguments to consume. A simple argument is a literal, ordinary variable, entity
reference, or one explicit scoped member access. Unary `+`, `-`, and `~` are
allowed on simple arguments. Nested calls and infix argument expressions require
intermediate variables. An interpolated string remains one argument; expressions
inside its interpolation are compiled normally.

```text
set total to product 3 4 6
call product 3 4 6 into total
```

A call's arguments end after its known arity; arithmetic after them applies to the
call result. For a one-parameter helper, `double 2 + 1` means its result plus one.
It does not pass `2 + 1` as the argument. This deterministic rule does not inspect
runtime variable types.

```text
@player name                  # one value: the player's name
call describe @player world variable name
                              # two arguments: player reference, custom world variable
set participant to @player
call describe participant name      # two ordinary variables
```

Custom scoped reads and destinations require `variable`: `@guard variable amount`,
`world variable amount`, or `participant variable amount` for a reference-valued local.
A bare entity argument stays a reference when followed by another positional
variable. Only registered read-only context facts (`name`, `x`, `y`, `direction`)
and event facts retain bare access. `BAStard.hostFacts` is the explicit registry;
these reads never fall back to custom variables. Party member paths compose and
use zero-based slots; see `README-BAStard-party-properties-and-randomness.md`.

Functions called inside expressions must have no external effects. The compiler
infers this property transitively: parameter changes are allowed; owner/scope
writes, lifetime changes, printing, and logging require statement-form `call`.
A `call` can also invoke a pure helper. There is no recursion, including mutual
recursion. Missing explicitly called functions are compilation errors; this is
separate from a missing engine-dispatched event handler.

### Expressions, highest precedence first

| Group | Operators/forms | Associativity/behavior |
|---|---|---|
| Primary | literals, variables, scoped access, fixed-arity helper calls | Scoped access binds first |
| Power | `**` | Right-associative |
| Unary numeric/reference | `+`, `-`, `~`, `exists` | Prefix; power binds inside numeric unary |
| Multiplicative | `*`, `/`, `//`, `mod` | Left-associative |
| Additive | `+`, `-` | Numeric only, left-associative |
| Shifts | `<<`, `>>`, `>>>` | Left-associative |
| Bitwise AND | `&` | Left-associative |
| Bitwise XOR | `^` | Left-associative |
| Bitwise OR | `|` | Left-associative |
| Comparison/presence | `is`, `is not`, `is less than`, `is greater than`, `is at most`, `is at least`, `is set`, `is not set` | Cannot chain |
| Logical NOT | `not` | Prefix |
| Logical AND | `and` | Short-circuit; returns boolean |
| Logical OR | `or` | Short-circuit; returns boolean |

The ordered comparison phrases also accept `not` after `is`. `is set` tests
whether a variable/property is present, not whether its value is truthy.
A parameter remains present even after `clear` assigns false to its binding.
`exists` tests whether a reference identifies an active, nondestroyed scope in
this runtime. An ordinary stored reference can become stale: use `exists` to
check availability. Stale references remain values that can be copied and tested
for identity; their truthiness alone does not establish availability.

Examples: `-2 ** 2` is -4; `2 ** -2` is 0.25; `2 ** 3 ** 2` is 512;
`flags & 4 is not 0` compares the masked result with zero.

### Values and conversions

Values are finite JavaScript numbers, booleans, strings, and opaque scope
references. There are no script arrays, record literals, null, undefined, or
arbitrary JavaScript objects in this milestone.

- Missing variables and unavailable scoped reads return false without insertion.
- Arithmetic accepts numbers and booleans (`false` → 0, `true` → 1).
- Number/boolean equality compares numerically. Strings are not implicitly
  converted: `false is 0` is true; `false is "false"` is false.
- String/string ordering is lexicographic. Other ordered comparisons require
  numbers/booleans. References compare by runtime identity, not display name.
- Conditions treat false, numeric zero, and empty text as false. Other values
  are true. `and`, `or`, and `not` return actual booleans.
- String conversion prints booleans as `true`/`false`. Entity references render
  as `@id`; other scope references render as `<kind:key>`. These representations
  are descriptive text, not round-trip reference serialization.
- `+` never concatenates strings. Use interpolation.
- `/`, `//`, and `mod` reject division by zero. `//` rounds toward negative
  infinity; nonzero `mod` results have the divisor's sign. Nonfinite calculation
  results are errors. Negative zero is normalized to zero after arithmetic.
- Numbers use the host's binary64 arithmetic; this is not fixed-point decimal
  arithmetic or arbitrary-precision integer arithmetic.

Bitwise operands, after boolean conversion, must be integers in the range
-2,147,483,648 through 4,294,967,295. Operations use their 32-bit representation.
Shift counts must be integers from 0 through 31, with no masking of invalid
counts. Results are signed 32-bit numbers except `>>>`, which is unsigned.
For example, `4294967295 | 0` is -1; `-1 >>> 0` is 4,294,967,295.

### Strings

Only double quotes delimit strings. Interpolation uses `{{ expression }}` and
accepts the normal expression grammar, with effect-free helper calls. Nested
quoted strings inside interpolation are parsed as expressions. Literal single
braces are ordinary text. Interpolated values are not reparsed as source.

| Escape | Meaning |
|---|---|
| `\"` | Double quote |
| `\\` | Backslash |
| `\n`, `\r`, `\t` | Newline, carriage return, tab |
| `\{{` | Literal interpolation opener |

Unknown escapes are errors. Ordinary strings cannot contain raw newlines.
Triple double quotes permit multiline text, normalize CRLF/CR to LF, remove an
initial newline and a final indentation-only line, and remove common indentation
from nonblank lines. Dedenting happens after escape decoding but before inserting
runtime interpolation values. Tabs count as one indentation character. Formats,
filters, localization, and rich-text markup are outside this milestone; `print`
passes plain text to the host.

## Host API

Classic browser scripts expose the lexical global `BAStard`. Node uses:

```js
const BAStard = require("./scripts/engine/Scripting/BAStard.js");
```

The API exposes `VERSION`, `compile`, `tokenize`, `Runtime`, and `ScriptError`.
No game classes need to be loaded for this module.

```js
const runtime = new BAStard.Runtime({
    maxLoopIterations: 1000,
    maxOperations: 100000,
    maxCallDepth: 32,
    maxStringLength: 65536,
    onPrint: message => console.log(message),
    onLog: entry => console[entry.level](entry.message),
});

const world = runtime.createScope("world", { kind: "world" });
const map = runtime.createScope("crypt", { kind: "map" });
const guard = runtime.createScope("crypt:guard", {
    mapId: "crypt", entityId: "guard", variables: { visits: 0 },
});
runtime.createScope("crypt:player", {
    mapId: "crypt", entityId: "player",
    properties: { name: "Adventurer", hp: 15 },
});

const program = BAStard.compile({
    sourceName: "guard-script",
    functions: "function boost amount return amount + 5 end",
    handlers: {
        touch: 'increment visits print "Hello, {{ @player name }}."',
        examplePlan: "return boost visits",
    },
});

const result = runtime.run(program, "touch", {
    owner: guard,
    scopes: { world, map },
    trace: true,
});
```

`compile(string)` is shorthand for a single `main` handler. Compiled programs
contain frozen instruction objects and expression trees with source spans. They
are independent of runtime state and can be shared across owners/runtimes.
`JSON.stringify(program)` is for inspection. Deserializing that JSON does not
produce an executable program; compile the source again. No `eval` or generated
JavaScript is used.

The compiler has per-source limits of 1,000,000 UTF-16 code units and 100,000
tokens, a structural depth ceiling of 128, and at most 64 parameters per function.
Source coordinates are one-based lines and UTF-16 columns. These limits are
implementation guards, not BAStard statements an author can raise.

### Scopes and ownership

`createScope(key, options)` returns an opaque reference. `key` is a unique host
identity; options include `kind`, `mapId`, `entityId`, `variables`, and `properties`.
Kinds are `entity` (default), `member`, `world`, `region`, `map`, `event`, and
`battle`. An authored `entityId` requires an entity scope and a nonempty `mapId`.
The same authored ID can exist in different maps; duplicates within one map are
rejected. Destroying and recreating a scope yields a distinct incarnation.

`variables` are writable script state; `properties` are read-only host facts.
Explicit `variable` access uses a separate store, so scripts may use the same
name without changing a host fact. Unqualified owner access and the native host
`get` API retain their existing host-first behavior.
The host can refresh existing properties between invocations with
`updateProperties(reference, values)`. Raw game objects are not exposed.

Every invocation requires an active owner. Function calls retain that owner,
receive isolated parameters, and never inherit the caller's parameter bindings.
Without a matching parameter, reads/writes use the owner. Explicit scope access
bypasses parameter shadowing. An entity can explicitly use its authored name,
such as `@guard variable amount`; a world-owned script can use `world variable amount`.
There is no implicit variable search through map, region, or world scopes.

`scopes` supplies active references for the reserved scope names. The owner's own
kind is bound automatically when it is one of those reserved scope names.
Unknown bindings are rejected; omitted scopes yield false on reads and an error
on writes. Entity resolution uses `context.mapId`, otherwise the owner's map ID,
otherwise the bound map's key. `context.entities` optionally supplies explicit
entity-name bindings, which take precedence over the map's entity lookup. This
lets the engine register `player` when scripts run outside a map context.

Useful host methods:

| Method | Behavior |
|---|---|
| `get(reference, name)` | Read; unavailable or missing yields false |
| `has(reference, name)` | Test presence in an active scope |
| `set(reference, name, value)` | Set a writable variable |
| `exists(reference)` | Test active reference availability |
| `inspect(reference)` | JSON-compatible view, including inactive scope state |
| `snapshot()` | Inspection views of all nondestroyed scopes |
| `unload(reference)` | Clear temporary values and make this scope inactive |
| `load(reference)` | Reactivate the same scope with persistent state intact |
| `destroy(reference)` | Permanently invalidate this incarnation |

`unload` operates on one scope; the host is responsible for unloading all affected
entities/members when it unloads their containing map. Temporary lifetime metadata
survives clearing and unloading, so later assignments to that variable remain
temporary. `clear` removes an owner/scope value, but assigns false to a shadowing
parameter while preserving that parameter binding. `temporary` cannot change a
parameter's lifetime. There is no inherited-value fallback.

Persistence here means preservation through explicit unload/load within the same
Runtime instance. `snapshot()` is an inspection format, not a save/load format.
Durable game saves, restoration into a new process, schema migration, and reference
relinking will be implemented with the TardQuest persistence adapter.

### Dispatch, budgets, and errors

`run` returns `{ value, returned, operations, output, logs, trace }`.
`output` contains print messages; log entries include level, code, message, and
source. `trace` records executed instruction positions when requested. The
workbench displays prints and logs in separate groups; the CLI callbacks observe
execution order. These returned arrays are per invocation.

Loops evaluate their count once on entry. Counts must be nonnegative safe
integers after boolean conversion. The runtime clamps the count to
`maxLoopIterations` and logs `LOOP_LIMIT` if execution actually reaches that
truncated ceiling. `break` exits the nearest loop; `continue` advances it. Inner
loop limits do not terminate outer loops. A ceiling of zero is permitted.

The separate aggregate `maxOperations` budget counts instructions and expression
evaluations across helper calls. Exhausting it aborts the invocation with
`OPERATION_LIMIT`. This does not change the agreed loop-ceiling behavior.
`maxCallDepth` counts helper calls, with the handler at depth zero; its effective
ceiling is at most 128. Combined expression/call nesting is also capped at 128.
These guards prevent a large combination of individually bounded operations from
running indefinitely or exhausting the native stack.

Missing handlers log one warning per dispatch and return false with no explicit
return and zero executed operations. Empty handlers are valid and produce no
missing-handler warning. The host interprets a missing `battlePlan` as no action;
this module has no combat fallback.

Compile/runtime failures throw `BAStard.ScriptError`, with a stable `code`,
message, source location where available, and runtime call frames. Runtime errors
also expose `execution` with partial output/trace. Synchronous writes made before
a runtime error remain applied; there is no rollback or action transaction in
this milestone. Host callback failures become `HOST_ERROR`. Nested host `run`
calls and scope lifecycle changes during execution are rejected.

## Validation and next boundary

The automated suite covers grammar boundaries, escapes and interpolation,
operator precedence and rejection cases, short-circuiting, isolated parameters,
forward calls and inferred effects, scoped argument precedence, shared programs,
map-local IDs, stale references, read-only properties, unload lifetime, nested
loop limits, instruction traces, and bounded diagnostics. Bundled examples are
also executed by the suite.

The next implementation boundary is a small TardQuest adapter: stable authored
IDs, script definition storage, property/query registration, durable scope state,
and a single real event contract. Movement planning is a useful first event: the
engine should supply a next-step query, validate the returned movement string,
and retain authority over actual movement. Decision handlers will need staged
state/effects so a rejected or stale plan does not commit its changes.

Deferred from this milestone: live map/party event dispatch; movement/pathfinding
and combat estimates/actions; asynchronous dialog or waiting; cross-owner helper
calls; arbitrary member chains; lists and collection iteration; conditional
loops; script-level spawning, inventory, and event-send commands; rich text and
localization; the production editor/linter; bytecode caching; durable save-file
integration; and game-level decision commit/rollback. No game entry point or
existing NPC/battle behavior has been modified.
