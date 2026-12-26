# BAStard object script storage

This update implements the agreed common/event source structure in TardQuest's
content model and connects it to the milestone 1 compiler. It is based on the
supplied `src(20260905-185807).zip` and the previously delivered BAStard runtime.

## Install and try

The ZIP is an update package, not a complete game distribution. Extract it into
the project root, preserving its paths. It contains replacement game/editor entry
points and model files, the scripting modules, and the workbench/tests. If those
replacement files have changed locally since the supplied snapshot, merge the
changes rather than overwriting newer work.

The milestone 1 runtime is included. No external dependencies or build step are
needed. Open `tests/BAStard.html`, then compile or run an example. Expand **Stored
script source** to see the exact object data and **Compiled instructions** to see
the separate runtime program.

From the project root, run:

```sh
node --test tests/suites/BAStard/allTests.cjs \
    tests/suites/BAStard/storageTests.cjs
```

All 58 Node tests pass, including a compatibility check that executes the existing
world texture, background, definition-ID, and inventory-definition suites. Model
integration is tested using the actual classic-script modules in a Node VM. The
browser workbench has not been visually verified in a browser in this environment.

## Stored shape

Every supported owner stores:

```js
{
    scripts: {
        common: {
            source: "function twice amount return amount * 2 end",
        },
        events: {
            touch: {
                source: "return twice 3",
            },
            enter: {
                source: "",
            },
        },
    },
}
```

`common.source` contains function definitions, not automatically executed setup
statements. Each event's source is its body, without an `on ... end` wrapper.
Common functions and all event bodies compile together as one owner program.

| Owner | Where scripts are stored |
|---|---|
| World | `worldData.scripts` / `World.scripts` |
| Region | `region.scripts` |
| Map | `mapData.scripts` / `gameMap.scripts` |
| Entity definition | `definition.scripts` |
| Party-member definition | `definition.scripts` |
| Placed map entity | `placement.scripts` |
| Party-member assignment | `assignment.scripts` |

An assignment's scripts are a direct field beside `id`, `definitionId`, and
`overrides`. This update does not put scripts inside `overrides`, merge definitions
with instance scripts, or add event inheritance. Definition and instance sources
are stored independently; choosing the script binding for a live instance belongs
to the upcoming runtime adapter.

An absent event is different from an event with empty source:

- Absence means the owner has no implementation for that event. Dispatch through
  the BAStard runtime produces its existing missing-handler diagnostic.
- An event with `source: ""` is an explicit, empty implementation. It executes no
  instructions and does not produce a missing-handler warning.

Compilation itself does not report every absent event. The engine's event
contracts and the future editor checker will determine which events are required.
Event names currently accept ASCII identifiers; no fixed event catalog is imposed.

## Serialization and compatibility

`ObjectScripts` centralizes source normalization, cloning, and schema validation.
`World.toData()` and `GameMap.toData()` now include their own scripts and normalize
scripts on their contained objects. Corresponding load paths restore them.
Editor-created entity and party-member definitions use the canonical shape.
Normal definition edits, duplication by cloning, and renaming retain the source.

Old objects with no `scripts` field, or the existing `scripts: {}` placeholder,
load as `{ common: { source: "" }, events: {} }`. Defaults are independently
allocated. The world format remains version 1 because these are additive fields
with defaults for earlier files. Earlier application versions may drop the new
fields when saving, so use the updated models for round trips.

If a script unit is present, it must have a string `source` field. Invalid shapes
such as `common: null`, a raw event string, or a bytecode-only unit are rejected.
Only `common` and `events` are recognized at the collection level. Source-bearing
units serialize only their `source` field; attached derived bytecode or metadata
is omitted. This prevents stale compilation data from entering saved worlds.

Syntax errors are separate from malformed storage data:

- **Malformed storage:** loading returns failure and preserves the current world.
  Invalid placement script updates are rejected before changing the placement.
- **Invalid BAStard syntax:** the source remains stored and editable. World loading
  succeeds, while compilation returns diagnostics and no program for that owner.

## World API

Use `World.setObjectScripts(owner, scripts)` for a validated, copied replacement
of a registered owner's scripts. It returns a boolean and invalidates that owner's
cache entry. Script syntax may remain invalid while an author is editing.

For example, after creating a region and map through the editor, this can be run
in the editor's developer console:

```js
const gameMap = World.maps[0];

World.setObjectScripts(gameMap, {
    common: {
        source: "function twice amount return amount * 2 end",
    },
    events: {
        touch: { source: "return twice 3" },
        enter: { source: "" },
    },
});

const { program, diagnostics } = World.getScriptProgram(gameMap);
console.log(diagnostics);
```

`World.getScriptProgram(owner)` returns the cached compilation result and rejects
objects that do not belong to the current world. It never runs the program.

```js
{
    program: compiledProgramOrNull,
    diagnostics: [],
}
```

`World.getScriptOwners()` enumerates supported owners with descriptive paths.
`World.compileScripts()` compiles/checks them all and returns:

```js
{
    entries: [
        { owner, path, program, diagnostics },
    ],
    diagnostics: [],
}
```

The aggregate diagnostics identify owners such as `map:map-1/entity:entity-2`,
plus compiler source locations identifying the event or common functions.
The compiler uses `:functions` as the source-name suffix for the common section.
Each owner currently reports the first compilation error; comprehensive linting
and recovery to find multiple errors are future editor work.

`World.fromData()` warms this cache and logs compilation diagnostics. Subsequent
loads and `World.clear()` reset the cache. Direct source edits are also detected
on the next `getScriptProgram()` or `compileScripts()` call, even if the setter
was not used. The cache does not run a background compilation watcher.

## Compiled-program cache

`BAStardProgramCache` uses a WeakMap keyed by owner object. Cache identity includes
the compiler version, diagnostic source name, common source, and all event names
and sources in sorted order. It compares exact source identity rather than a
lossy hash. Reordering event dictionary entries does not trigger recompilation.
Changing common function parameters rechecks event callers.

Both successful compilation and syntax failures are cached. If a new revision
fails, `program` is null; an earlier successful program is never returned for the
new source. Fixing the source recompiles normally. Any error in the owner's
program prevents that whole program from being used until corrected.

The cache offers `get(owner, sourceName)`, `invalidate(owner)`, and `clear()`.
It can be used independently of World:

```js
const cache = new BAStardProgramCache();
const result = cache.get(object, "guard-script");
```

In Node:

```js
const BAStardProgramCache = require(
    "./scripts/engine/Scripting/BAStardProgramCache.js"
);
const cache = new BAStardProgramCache();
```

The browser entry points load `BAStard.js`, `ObjectScripts.js`, and
`BAStardProgramCache.js` before the map/world models. The compiler and cache are
available in the editor, game preview, and test runner. Compiled programs are
runtime memory, never fields added to a saved script unit. Saving still uses
`World.toData()`; serializing the World singleton directly is not a save format.

## Boundary of this update

This implements content storage, load-time compilation, cache invalidation, and
author-facing diagnostics in the workbench. Existing editor-to-preview world
serialization now carries script source, but live `touch`, `enter`, `movePlan`,
and combat event dispatch are not wired yet. There are no new script-editing
panels in the production editor in this update.

Script source persistence is also separate from script variable persistence.
The milestone 1 simulated scopes still manage their own variables. Connecting
those variables to world save data, binding live game objects, staging planning
state, and adding the next-step movement query remain the next integration work.
