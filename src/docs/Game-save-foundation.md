# Game-save foundation

Authored World data and runtime save data are separate. Loading a save never
rewrites maps, definitions, scripts, or imported assets in the World. Instead,
the save record identifies its World and contains only mutable play state.

## Multiple saves

`GameSaveRepository` stores independent records using two stable identifiers:

- `worldId` groups saves belonging to one authored World;
- `saveId` identifies one save within that World.

There is no fixed slot count. A menu may present the records as numbered slots,
named manual saves, autosaves, or quick saves without changing storage. Saving
to an existing `saveId` overwrites that record while preserving its original
creation time. Creating another ID produces another save.

World data includes a stable internal `id`. The editor generates this opaque
identity automatically and does not expose it as an author setting. The ID is
serialized with exported World data, so edited or redistributed copies remain
associated with the correct saves on each client even when the display name
changes. Older World data without an ID receives one when loaded; exporting it
then preserves that identity.

## Record format

Each version-1 record contains:

```json
{
    "format": "tardquest-save",
    "formatVersion": 1,
    "worldId": "example_world",
    "saveId": "manual_1",
    "name": "Before the boss",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-01T00:30:00.000Z",
    "playTimeMs": 1800000,
    "mapId": "castle",
    "state": {}
}
```

The default browser backend is IndexedDB. Save operations use an asynchronous
storage contract with `get`, `set`, `delete`, and prefix-filtered `keys`
operations, so desktop filesystem or cloud adapters can be added without
changing record semantics. IndexedDB transactions must commit before save
operations report success. Repository mutations are serialized in request
order to prevent overlapping quick or automatic saves from racing.

On its first successful database initialization, the browser backend imports
version-1 records from the former `localStorage` namespace. Existing IndexedDB
records take precedence, and the legacy records are not deleted. A migration
marker prevents repeated scans. If IndexedDB cannot be opened, the adapter
falls back to the legacy browser storage when it is available.

Typical usage is:

```js
const saves = new GameSaveRepository();
const record = await saves.create(World.id, state, {
    name: "Before the boss",
    mapId: MAP.id,
    playTimeMs,
});

const available = await saves.list(World.id);
const restored = await saves.load(World.id, record.saveId);
```

`list()` returns metadata without copying the potentially large `state`
payload. `load()` returns an isolated clone. `delete()` affects only the exact
World/save pair. All repository operations return promises.

Storage corruption is isolated per record. If one record contains invalid
JSON, unsupported metadata, or identities that do not match its storage key,
`list()` returns an `invalid` summary for that record and continues listing
healthy saves. Save and Load menus label the damaged entry **Invalid**. It
cannot be loaded or silently overwritten, but it can be deleted through the
normal confirmation flow. This preserves recoverable saves and makes cleanup
possible without clearing every save belonging to the World.

Automatic-save rotation never selects a corrupted occupied slot for
replacement. It continues rotating through the remaining healthy slots until
the damaged record is deleted. If every configured automatic slot is damaged,
the request fails with a cleanup message instead of repeatedly attempting to
overwrite corrupted data.

## BAStard state

`BAStard.Runtime.exportState()` serializes persistent variables by stable scope
key. Temporary variables are omitted. Stable references are represented by
scope keys rather than runtime object identity, allowing them to resolve to new
scope incarnations after loading.

`BAStard.Runtime.importState()` restores scopes that have already been bound
and reports counts for restored and unavailable scopes. By default, it does
not invent missing maps or entities. The game bridge uses its trusted
`createMissing` restoration mode to retain saved scopes belonging to unloaded
maps as inactive placeholders. When an authored map, entity, or party member
later loads, the bridge reconnects that owner to the saved scope and refreshes
its read-only engine properties. Persistent variables and stable references
therefore survive saving on another map; temporary variables remain omitted.

`BAStardEventBridge.exportSaveState()` and `restoreSaveState()` expose this
World-wide script state to the game save coordinator. A standalone runtime can
retain the stricter bind-first behavior by omitting `createMissing`.

## Gameplay state coordinator

`GameStateCoordinator` now assembles the repository payload. It captures the
current map, player position and facing, inventories, party composition, party
stats and equipment, entity positions and active state, movement goals, sprite
overrides, explored cells for every map, and BAStard variables. Restore first
instantiates the saved map from the authoritative World, then applies mutable
state to those fresh runtime objects. Current field-of-view visibility remains
transient and is recalculated from the restored player position. A save whose
`worldId` differs from the loaded World is rejected before the active map
changes.

Map construction during restoration is silent: it does not dispatch Map or
World `mapUnload` and `mapLoad` handlers. Those handlers describe actual play
transitions and could otherwise grant inventory, open interactions, play
media, or request saves before the stored state has been applied. Ordinary
map transitions continue to dispatch both lifecycle events.

Gameplay and BAStard bridge data receive a read-only preflight before map
construction begins. BAStard also validates every saved scope and value before
changing any runtime variables. Malformed state therefore rejects the load
without moving the player to another map or partially importing script state.
The coordinator also verifies the destination map and player cell, entity
movement fields, sprite IDs, inventories, party-member identities, stats,
equipment, portraits, speech, and script origins. Duplicate party members or
map-exploration records are rejected rather than ambiguously overwriting one
another.

After preflight, restoration is transactional across map loading, exploration,
player and party state, inventories, and BAStard state. The coordinator captures
the current live state before applying the save. If an adapter fails during
application, it reloads and reapplies that checkpoint before reporting the
original failure. If rollback itself fails, both causes are retained in an
aggregate error so the client can distinguish an ordinary rejected load from an
unrecoverable adapter failure.

Exploration records include the authored map dimensions. A dimension mismatch
is rejected before changing maps, preventing coordinates from being applied to
an incompatible revision. Missing maps are ignored, and older version-1 saves
without exploration records remain loadable.

Party members recruited from authored map entities retain their original map,
placement, and assignment identity. Restore reconnects their definition and
script override, keeps their BAStard member scope, and prevents the source map
from recreating a second copy when it is revisited.

`TardQuestWorldSession` owns save coordination for both preview and standalone
hosts. The editor preserves its existing facade through
`TardQuestEditorPreviewRuntime`:

```js
const first = await TardQuestEditorPreviewRuntime.createSave({
    name: "Before the boss",
});

await TardQuestEditorPreviewRuntime.save(first.saveId, {
    name: "After the boss",
});

const available = await TardQuestEditorPreviewRuntime.listSaves();
await TardQuestEditorPreviewRuntime.loadSave(first.saveId);
await TardQuestEditorPreviewRuntime.deleteSave(first.saveId);
```

Battle-in-progress state, pending menus/dialogue, active media playback, and
animation progress are not saved. The system menu therefore refuses Save and
Load operations while those transient systems are active.

## World save policy

World data contains declarative save defaults:

```json
{
    "savePolicy": {
        "manual": true,
        "quick": false,
        "automaticSlots": 0
    }
}
```

These settings are editable under **World → Saving**. Older World data receives
the defaults above. Automatic slots are limited to 0–10, with zero disabling
automatic saves. Quick saves use the stable `quicksave` ID. Automatic saves
fill stable IDs from `autosave_1` through the configured slot count, then
replace the least recently updated automatic record.

An optional World **Save Plan** handler may impose additional restrictions:

```text
if event kind is "manual" and event source is "systemMenu" then
    if map dangerLevel > 0 then
        return "Find a safe place before saving."
    end
end

return true
```

The handler receives `event kind`, `event source`, `event trigger`,
`event mapId`, `event regionId`, and `event requester`. Request kinds are
`"manual"`, `"quick"`, and `"automatic"`. Sources currently include
`"systemMenu"`, `"keyboard"`, `"item"`, `"worldScript"`, and `"engine"`.

Save Plan has a strict return contract:

- `true` allows the request;
- `false` denies it with the standard message;
- text denies it and displays that text as the reason;
- any other result diagnoses the policy and denies the request.

Save Plan is a decision handler and must be pure. It may inspect state and call
pure functions, but it cannot change variables, print or log, open menus, play
media, or call effectful helpers. The compiler reports an error in the World
editor when that contract is violated.

Engine consistency checks run before the World policy. A World may further
restrict save creation, but cannot permit saving during a battle, suspended
interaction, animation, or another unsafe transient state. World policy does
not govern loading or deleting records.

## System menu integration

Game Settings now includes **Quick save**, **Save game**, and **Load game**.
Quick save is disabled unless the World enables it and always updates its one
stable record. The manual save list can create any number of named records.
Selecting an existing manual record offers overwrite and delete operations,
both with confirmation where data would be lost. Managed quick and automatic
records are kept out of this manual overwrite list, but remain visible in the
load list. Every load entry displays its current map, last-updated time, and
accumulated play time before asking for confirmation.

The shared `Menu` class now supports genuinely disabled options rather than
visual muting alone. Save and Load are disabled during battles, script-driven
dialogue or menus, text entry, viewport overlays, and other active animations.
They are also disabled until an authored World map is active. Save names use
the existing player text-input control and are rendered as text when reported,
so authored names cannot inject battle-log markup.

The preview runtime exposes `quickSave()` and `automaticSave(trigger)` for
engine integration. A successful transition to a different authored map now
requests an automatic save with the `"mapEntered"` trigger. Same-map editor
updates, preview Reset, initial preview startup, and restoration from a save do
not create one.

When map-entry saving is immediately permitted, the map transition waits for
the IndexedDB transaction to commit. A successful transition therefore cannot
report completion while its autosave is still pending.

If Map Load starts dialogue, a menu, text input, or another transient
interaction, the request remains pending. It is written after the interaction
settles and the normal engine consistency checks pass. A World setting or Save
Plan denial discards the request rather than retrying it. Loading a save clears
any pending request before changing maps, preventing restore from generating a
new autosave.

The preview runtime also exposes `requestAutomaticSave(trigger)` for future
engine commit points that need this deferred behavior. Manual saves continue
using generated IDs without a fixed slot count.

## Authored save requests

BAStard can ask the client to save without choosing or constructing a record
ID. An interaction may open the normal manual-save interface:

```text
open save menu
set saveMenuClosed to true
```

The command suspends that script invocation until the menu closes. Policy is
checked before the menu opens and again when a record is created or
overwritten. It is available to `touch`, `enter`, `use`, and `mapLoad`
handlers; it is not available to decision handlers or unrelated reaction
events.

A script can also request a policy-controlled automatic save:

```text
request automatic save "healingShrine"
set shrineUsed to true
```

The trigger is authored context for Save Plan, not a save ID. The engine
selects and rotates `autosave_N` records according to the World setting. The
request is processed after the current script handler completes, so all state
changes made by that handler are included. Transient engine restrictions defer
it just like a map-entry autosave; a World policy denial discards it.

For these commands, item `use` handlers report `event source` as `"item"`.
Other handlers report `"worldScript"`. `event requester` contains the stable
authored origin supplied by the event bridge, allowing Save Plan to distinguish
the entity, item, map, or other owner that requested the save.
