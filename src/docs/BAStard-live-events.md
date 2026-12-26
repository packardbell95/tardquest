# BAStard: live touch and enter events

This update adds instance script editing to the map entity inspector and runs
those scripts in the editor's game preview. It builds on the supplied September 5
source snapshot and the BAStard script-storage update. The ZIP contains replacement
files and the earlier scripting modules, not a complete game distribution. Merge
replacement files if the corresponding local files have changed since that base.

## Try a touch interaction

1. Create an entity definition in Definitions and place it on the map.
2. Select the placed instance. Its Entity inspector now has a BAStard scripts
   section, separate from the shared entity definition.
3. Check **Handle touch (onTouch)** and leave **Blocks movement** checked.
4. Enter this source in the touch box:

```text
increment visits
print "Hello, {{ @player name }}. You have touched me {{ visits }} times."
```

5. Select the Test tab. Walk toward the entity's occupied cell. The player stays
   outside it, and the message appears in **BAStard output** below the preview.
6. Repeat to see the counter increase. Return to Map, change the message, then
   select Test again. The new source runs and the counter retains its value.

Edits apply immediately to the in-memory placement; selecting Test transmits the
world through the existing preview bridge. No world-file save or Apply button is
required. Reset restarts the preview at the currently selected map and clears
preview script state. Normal reapplication retains the current preview map and
player position when still valid, following the existing preview behavior.

## Try an enter interaction

Enable **Handle enter (onEnter)** and uncheck **Blocks movement**. Use:

```text
increment crossings
print "You stepped onto the trigger {{ crossings }} times."
```

An enter-only instance defaults to walk-through when it has no explicit blocking
setting. Once changed, the checkbox stores an explicit instance setting.

| Configuration | Behavior |
|---|---|
| Blocking, touch enabled | A bump invokes touch without moving the player |
| Walk-through, enter enabled | A completed step onto the entity invokes enter |
| Walk-through, both enabled | Touch runs before movement, enter after movement |
| Blocking, both enabled | Touch runs on a bump; ordinary movement cannot reach enter |

Moving onto a cell with multiple walk-through triggers invokes each enter handler.
Repeatedly setting the same coordinates does not fire another enter event. Initial
placement of the player during preview loading also does not fire enter events.
When a blocking entity occupies the destination, it handles the bump; walk-through
triggers stacked on that cell are not entered.

An unchecked event is absent. An enabled event with empty source is intentionally
empty. A missing callback relevant to the entity's interaction mode produces the
runtime's missing-handler warning. There is no inherited event or default AI
fallback. Unchecking a handler removes its stored source; enable it with an empty
body when an explicit no-op is desired.

## Common functions and diagnostics

Common functions remain separate from event bodies. For example:

```text
function greeting
    return "Welcome back, {{ @player name }}."
end
```

The touch body can then contain:

```text
print greeting
```

Compilation diagnostics appear below the source editors as text is edited. Source
errors remain stored for correction. A failure in any part of an instance's
compiled program prevents its events from running until fixed. Dispatch reports
the error in the preview output instead of using old compiled instructions.

`print` and `log` output appears below the preview, tagged with map/placement and
event names. Runtime failures appear there too and are contained so they do not
leave player movement disabled. Successful variable changes made before a runtime
error remain applied, matching the synchronous milestone 1 runtime semantics.

The output view retains the last 100 messages, showing at most 2,000 characters
per message. It uses plain text, not HTML rendering. Reset clears the display.

## Scope and state

Each placement has an independent runtime scope. Unqualified variables belong to
that instance, with the existing isolated function-parameter rules. Script state
survives source edits and reapplication within the preview. Reset clears it.
Actual unloading clears temporary variables while retaining persistent variables;
removing an instance invalidates its scope. Old preview entity callbacks are
retired when the world is reapplied.

The bridge exposes world, region, map, and invocation event scopes. `event name`
is `"touch"` or `"enter"`; `event actor` is a reference to the interacting actor
when it is registered with the bridge. The actual player is always bound as
`@player`, independently of authored placement names.

Read-only facts include `name`, `x`, `y`, and `direction`; values are refreshed
before dispatch. A fact that does not apply to a scope reads as false. Other
variables remain script-owned. Example:

```text
if actor is @player then
    increment world variable encounters
    print "{{ name }} is at {{ x }}, {{ y }}."
end
```

Authored placement IDs matching BAStard identifiers can be referenced with `@id`.
The editor's generated IDs may contain hyphens; such instances still have working
owner scopes and events, but their IDs cannot yet be written directly in BAStard
reference syntax. Quoted IDs and an authored-ID editing control remain later work.

This is preview state, not a durable game-save implementation. It is kept separate
from the editor's authored variable defaults and is not copied back into them.

## Rendering and integration boundary

Authored placements now become stationary preview actors. They use their assigned
map sprite when available, and their definition's display character on the
minimap. Without a sprite, use the minimap to locate the interaction. World sprite
definitions are loaded into the scene renderer during preview application.

The implementation maps stored `touch`/`enter` bodies to runtime `onTouch`/`onEnter`
callbacks. It does not instantiate their full combat parties, run battle logic,
plan autonomous movement, or expose game-mechanic mutations to BAStard. Definition
scripts are not merged into instance scripts. The edits here are specifically to
placed instances.

The GameMap contact helper preserves legacy blocking behavior unless an entity
explicitly has `blocksMovement: false`. Walk-through contacts are dispatched only
for walkable destination cells. The player's existing coordinate-change method
continues to dispatch entry after a successful move.

## Files and verification

- `BAStardEventBridge.js`: preview actor/scoping lifecycle and event dispatch.
- `EditorEntityScripts.js`: instance editing, diagnostics, and preview output.
- `Map.js`: contact dispatch and explicit walk-through occupancy handling.
- `game.html`: preview placement activation and player-contact wiring.
- `Editor.js`, `editor.html`, `interface.css`: inspector and Test-tab integration.
- `EditorPreviewProtocol.js`: script-output messages from the preview.
- `eventTests.cjs`: live dispatch, lifecycle, editor, and movement integration tests.

From the project root:

```sh
node --test tests/suites/BAStard/allTests.cjs \
    tests/suites/BAStard/storageTests.cjs \
    tests/suites/BAStard/eventTests.cjs
```

All 73 tests pass. The new tests include execution of the actual player movement
and preview-application functions with renderer/audio services stubbed, plus the
actual map, entity, scripting, and editor modules. Editor field tests use a minimal
DOM fixture. Full browser rendering and a manual keyboard playthrough have not
been verified in this environment because no browser executable is installed.
