# Shared World session runtime

`TardQuestWorldSession` is the presentation-independent owner of an authored
World play session. The editor preview and a standalone game can now use the
same map, scripting, and persistence lifecycle instead of maintaining separate
implementations.

## Responsibilities

The session owns:

- the active World, map, and player;
- construction and application of the BAStard event bridge;
- World and Map load/unload dispatch through that bridge;
- map selection and same-map position preservation;
- gameplay-state capture and transactional restoration;
- manual, quick, and automatic save policy;
- client-side save records and play-time accounting; and
- deferred automatic saves after transient interactions settle.

Rendering, controls, menus, text input, package decoding, asset ownership, and
output presentation remain host responsibilities. The session receives
callbacks for these tasks. This keeps browser UI objects out of the reusable
runtime.

## Host boundary

The constructor accepts the World and player plus adapters such as:

```js
const session = new TardQuestWorldSession({
    world: World,
    player: playerEntity,
    setMap(gameMap) {
        MAP = gameMap;
    },
    configureMap: configureGameMap,
    loadTextureDefinitions: definitions =>
        SceneRenderer.loadTextureDefinitions(definitions),
    loadSpriteDefinitions: definitions =>
        SceneRenderer.loadSpriteDefinitions(definitions),
    refresh: refreshWorldSessionView,
});
```

The game host provides a `createScriptBridge` callback when it needs to control
construction. Otherwise, the session creates `BAStardEventBridge` directly.
Script output and appearance changes are returned through callbacks rather than
being sent directly to the editor.

## Loading and map changes

`applyWorld()` validates and installs authored World data, chooses its requested
map, loads visual definitions, places the player, applies the BAStard bridge,
and refreshes the host. An editor update can request `preserveState`; the player
position is retained only when the same map remains active and that cell is
still walkable.

A transition between two active maps requests the `mapEntered` automatic save.
State restoration calls the same map-loading path with lifecycle dispatch and
automatic saving suppressed. This prevents loading a save from rerunning Map
Load effects or producing another save.

## Persistence API

The shared methods are:

| Method | Purpose |
| --- | --- |
| `captureGameState()` | Capture mutable game and BAStard state. |
| `restoreGameState(state)` | Transactionally restore captured state. |
| `createSave(options, request)` | Create a manual save with a client ID. |
| `save(saveId, options, request)` | Replace a specific record. |
| `loadSave(saveId)` | Load and restore a record. |
| `listSaves()` | List records belonging to the active World. |
| `deleteSave(saveId)` | Delete one record belonging to the active World. |
| `quickSave(source)` | Update the stable quick-save record. |
| `automaticSave(trigger, source)` | Write a rotating automatic save. |
| `requestAutomaticSave(...)` | Defer an automatic save until safe. |

The editor keeps `TardQuestEditorPreviewRuntime` as a compatibility facade. Its
methods now delegate to the shared session. The underlying instance is exposed
as `TardQuestWorldRuntime`, which gives the standalone loader a stable runtime
entry point without depending on editor messaging.

## Standalone loading

The ordinary game host uses `TardQuestWorldLoader` to open exported `.tqworld`
packages. The loader validates the archive and an explicitly requested starting
map, resolves packed assets through one owned asset store, and applies the
result through this same session. See
`TardQuest-standalone-world-loading.md` for launch options and error behavior.

Archive loading remains outside the session. The loader supplies ordinary World
data and resolved asset URLs, so the session does not depend on ZIP or browser
URL APIs.
