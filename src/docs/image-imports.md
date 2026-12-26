# Sprite and portrait image imports

Extract this ZIP into the directory containing `editor.html`, overwriting the
included files. This update builds on `src(20260913-042725).zip` with the
`BAStard-code-editor.zip` update applied; PR #198 does not yet contain that editor.

In Images → Sprites or Portraits, use **Load Images...** for one or more files,
or **Scan Folder...** for a directory and its subdirectories. Images are decoded
before a definition is created. Unsupported files are skipped; unreadable images
and incorrectly sized portraits are reported in the status area.

The filename supplies the initial name and ID. ID collisions receive numeric
suffixes. Both fields remain editable afterward. Renaming updates entity and
party-member references, party assignment overrides, and portrait animation links.

The Sprite Sheet and Animations panels remain available. New sprites initially
use the image dimensions as their frame size; adjust these for multi-frame sheets.
Replacing or reloading an existing sprite preserves frame sizes and animations.
For legacy LOD sprites, replacement affects the nearest LOD displayed by the editor.

The Portrait Animation and Frame Timing panels remain available. Portraits still
require 220×168 frames stacked vertically. Import derives the frame count from the
sheet. Replacement preserves playback and transition settings and existing frame
delays, resizing the delay array if the frame count changes.

**Replace File...** loads a replacement into the selected definition. The reload
button rereads the original file when a browser file handle is available; otherwise
it opens a file chooser. Firefox and other browsers without the native picker APIs
use file and folder input controls. Reimporting the same source path updates the
existing entry while retaining its edited identity and animation settings.

Imported files are owned by the current editor World and receive temporary
object URLs for previewing. The editor packages their original binary bytes
under `assets/` when saving a `.tqworld` file, so the saved World does not depend
on the original directory or contain base64-expanded media. `sourceName` and
`sourcePath` remain descriptive import metadata. File handles and temporary URLs
are not serialized.

## Validation

- Seven focused Node tests pass for import identity, collisions, reimports,
  serialization, replacement, invalid images, LOD preservation, reference renaming,
  and file-handle management.
- Four browser scenarios pass against the actual editor: multi-file import and
  identity editing; portrait replacement and reload; recursive folder imports with
  invalid files; native picker and reload-handle integration. The browser suite
  also verifies that the expected animation fieldsets remain present.
- JavaScript syntax checks pass for the changed modules.
- The existing BAStard Node suites have 69 passing and 10 failing tests on both
  the unchanged baseline and this update, with the same failures. These concern
  the older event-dispatch test fixtures and are not fixed here.

Run the focused checks from the project directory:

```sh
node --test tests/suites/Editor/imageImports.cjs
node --test tests/suites/Editor/imageImportsBrowser.cjs
```

The browser check requires Playwright and Chromium. Set
`BASTARD_BROWSER_EXECUTABLE` to use an existing Chromium executable. No runtime
dependency has been added to the game or editor.
