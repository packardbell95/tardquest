# TardQuest World packages

The editor opens and saves complete authored Worlds from the World tab. Use
**Open World...**, **Save**, or **Save As...** in the World File section.

The filename convention is `world_name.tqworld`. Each file is a standard ZIP
archive containing:

```text
world.json
assets/
    backgrounds/
    music/
    portraits/
    sound-effects/
    sprites/
    surfaces/
    viewport-overlays/
```

`world.json` is the authoritative, versioned document returned by
`World.toData()`. Its asset `src` fields contain safe package-relative paths.
Images, audio, and videos remain ordinary binary files rather than base64 text.
The manifest may be compressed; media entries are stored without redundant ZIP
compression.

The current manifest requires `"formatVersion": 0`. Version 0 is a development
schema with no backward-compatibility guarantee: schema changes update current
fixtures and packages in place, and stale development packages are rejected
rather than migrated. Version 1 will be introduced only when the authored
schema is ready for its first stable compatibility baseline.

## Editor behavior

Browsers with the File System Access API retain an opened or selected file
handle. **Save** updates that file, while **Save As...** chooses another file.
Browsers without that API use a normal file input for opening and download a
new package when saving.

Opening a package validates its ZIP structure, path safety, manifest, referenced
assets, and complete World data before refreshing the editor. An invalid
package leaves the current World in place and reports the problem in the World
File section.

For this initial implementation, opening a World prepares all referenced assets
and gives each one a temporary object URL. The URLs are revoked together when
another package replaces that World. This keeps asset ownership explicit while
leaving partial loading as a future optimization.

## Standalone use

The standalone game can load the same package directly:

```text
game.html?world=worlds/world_name.tqworld
```

`.tqworld.json` is no longer a user-facing format. `world.json` remains
available inside the archive for inspection and version checks,
but it is not a complete World without its sibling `assets/` entries.

## Current archive limits

The dependency-free ZIP implementation reads stored and deflated entries. It
rejects encrypted archives, multi-disk archives, ZIP64, duplicate paths, path
traversal, invalid sizes, and invalid CRC-32 checksums. These limits produce a
small, predictable package surface for browser and standalone loading.
