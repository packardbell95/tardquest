# World Common and map lifecycle events

The World section exposes **Common functions**, **Map Load**, and
**Map Unload**.
Map has the same fields inside **BAStard map scripts**. They use the existing
code editor with independent source, highlighting, completion, and clickable
diagnostics. Scripts remain source-only world content.

## Lifecycle

Preview startup runs World Map Load, then the current map's Map Load. A map
transition runs the old map's Map Unload, World Map Unload, World Map Load,
then the new map's Map Load. All new-map entity bindings are available during
Load. Unload runs while the old scope and bindings are still available.

Applying edits to the same map preserves state without firing these events.
Reset unloads the active map, clears runtime script state, and loads it again.
Leaving the Test tab suspends the existing preview; it does not unload its map.
An explicitly selected start map now takes precedence over the previous preview
map, while same-map updates preserve the player's position.

Empty or comment-only event sources do nothing. Errors are reported without
preventing the remaining lifecycle events. Unload uses the previously applied
source, even when a new world payload has already replaced authored content.

| Context | Meaning |
| --- | --- |
| `event name` | `"mapLoad"` or `"mapUnload"` |
| `event mapId` | The map being loaded or unloaded |
| `event actor` | Player entity reference |
| `map` | Scope of the map being loaded or unloaded |
| `@player` | Player entity reference |

World event variables belong to the World scope. Map event variables belong
to that map. Ordinary variables survive revisits and preview updates; map
variables flagged temporary clear after Unload. World temporary variables last
for the loaded world. Reset clears all runtime state. Persistent runtime state
is included in game save files, including variables for unloaded maps.

## Shared functions

World Common functions are available to map, entity, party-member, item, and
equipment scripts. Common code is compiled together with each caller, preserving
its original source locations. World-source edits invalidate callers' cached
programs. Diagnostics in World Common open that source read-only when clicked
from another owner's editor.

A shared function uses the calling owner's variable scope. Explicit `world`
access reads or changes shared world state. An owner's Common function can
replace a same-named World function. Repeated names within a single source unit
remain invalid. Changing a function's parameters recompiles its callers.

World Common:

```text
function announceMap
    print "Welcome to {{ map name }}."
end
```

World Map Load:

```text
increment visits by 1
call announceMap
print "Maps entered: {{ visits }}."
```

Map Map Load:

```text
increment visits by 1
print "This map has been entered {{ visits }} times."
call announceMap
```

Map Map Unload:

```text
print "Leaving {{ map name }}."
```

The two `visits` counters above belong to different owners. A shared function
that needs one global counter can use `increment world variable visits by 1` explicitly.
World Common does not automatically run before events. Commands still obey
the calling event's restrictions: a movement or battle decision cannot call a
shared function that plays audio or mutates presentation.

## Stored shape

Both World and Map store:

```js
{
    scripts: {
        common: { source: "..." },
        events: {
            mapLoad: { source: "..." },
            mapUnload: { source: "..." },
        },
    },
}
```

World-wide compilation now uses the same inherited/default and shared-function
resolution as individual editor diagnostics and runtime dispatch.

## Validation

151 regression checks pass. Chromium verifies the actual World/Map fields,
shared-function calls, lifecycle order, same-map Apply, map revisits,
independent world/map counters, temporary cleanup, Reset, and shared-source
diagnostics.
These hooks now run through `TardQuestWorldSession`, which is shared by the
editor preview and the standalone game host. The gameplay save coordinator
includes BAStard runtime state, and transitions between authored maps can
request a policy-controlled automatic save after Map Load interactions settle.
Loading exported World data now uses this same bridge during ordinary game
startup.
