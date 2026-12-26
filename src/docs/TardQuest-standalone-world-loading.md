# Standalone authored World loading

`game.html` starts an exported authored World only when a `.tqworld` package
URL is supplied in the `world` query parameter:

```text
game.html?world=worlds/demo.tqworld
```

The editor creates this complete package from **World → World File**. See
`TardQuest-world-files.md` for its contents and Open, Save, and Save As
behavior.

An optional `map` parameter chooses the starting map by authored ID:

```text
game.html?world=worlds/demo.tqworld&map=crypt_depths
```

Without `map`, normal World-session map selection applies. An unknown requested
map is a startup error instead of silently choosing another map.

## No default World yet

The canonical `worlds/tardquest.tqworld` package is intentionally deferred
while the authored schema is still changing. Opening `game.html` without a
`world` parameter leaves the title screen visible and displays instructions to
supply one. It does not fall back to JavaScript starter data.

Embedded World globals and plain JSON files are not supported inputs.

## Assets and lifetime

The loader opens `world.json`, validates every referenced asset path, and
prepares all referenced binary assets before applying the World. Runtime
definitions receive temporary object URLs. Replacing or closing the loaded
World revokes the URLs as one owned group.

This version intentionally loads every referenced asset. The package boundary
and centralized asset store allow later region- or map-based loading without
changing World authoring data.

## Startup behavior

The package is fetched when the player starts the game, not while the title
screen is idle. Successful loading:

1. opens and validates the package;
2. installs the authored World through `TardQuestWorldSession`;
3. selects and configures the starting map;
4. loads the authored visual and audio definitions;
5. places the player at the map entrance; and
6. dispatches World and Map load events.

The legacy random map generator, random exploration music, and legacy asset
definitions are skipped. Editor preview startup is unchanged.

If downloading, package validation, World validation, or application fails,
the title screen remains visible and displays the error. A later start attempt
retries the load.

## Runtime API

The host exposes `window.TardQuestStandaloneRuntime`:

| Member | Purpose |
| --- | --- |
| `authoredWorld` | Whether this launch requested an authored World. |
| `request` | The resolved package URL request, or `null`. |
| `load()` | Load once and return the shared in-flight/result promise. |
| `start()` | Activate presentation, load, and leave the title screen. |

`window.TardQuestWorldRuntime` remains the shared session used by editor
preview, standalone loading, lifecycle events, and saving.
