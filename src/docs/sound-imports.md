# Sounds editor

Extract this update into the directory containing `editor.html`, after applying
`TardQuest-image-imports.zip`.

The main tabs now read World, Sounds, Images, Definitions, Map, Test.
Sounds contains separate Sound Effects and Music collections. Each supports:

- Loading one or more audio files or scanning a folder recursively.
- IDs and names derived from filenames, editable after import.
- Search, selection, playback controls, replacement, disk reload, and deletion.
- Separate identity spaces: a sound effect and music track may share an ID.

Folder imports ignore unrelated files. Audio that the browser cannot decode is
reported without creating an entry. Playback support depends on the browser and
codec. Common audio extensions include WAV, MP3, OGG, FLAC, M4A, AAC and Opus.
Nothing plays automatically; switching sections stops the current preview.

New IDs receive a numeric suffix on collision. Reimporting the same source path
updates the existing entry while retaining its edited identity. Reload uses a
retained browser file handle when available; otherwise it asks for the file again.
File and folder inputs provide the fallback for browsers without native pickers.

World data now includes `soundEffectDefinitions` and `musicDefinitions`.
Definitions contain `id`, `name`, a runtime `src`, `sourceName`, `sourcePath`,
`mimeType`, `byteSize`, `lastModified`, and `durationSeconds`. Imported files use
temporary object URLs while editing and are saved as binary `.tqworld` package
entries. File paths are metadata rather than dependencies. File handles,
temporary URLs, and playback objects are not serialized. Old worlds without the
two collections load with empty collections.

This update adds asset importing, storage, editor previewing, and package export.

## Verification

Four browser scenarios pass on the real editor page, covering tab order, imports,
identity editing, audio decoding, recursive folders, malformed files, separate
collections, replacement, reload, world serialization, deletion and native pickers.
The existing 27 image-import and script-storage tests also pass.

```sh
node --test tests/suites/Editor/soundImportsBrowser.cjs
```

The browser tests require Playwright and Chromium. Set
`BASTARD_BROWSER_EXECUTABLE` to use an existing Chromium executable. The game and
editor have no new runtime dependency.
