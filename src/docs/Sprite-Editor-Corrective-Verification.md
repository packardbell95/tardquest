# Sprite editor corrective review

Sprites are authored under **Images → Sprites**. Sprite Sheets remains the single
full import/scan/rename/reload/delete library. The Sprite list has a focused
picker for existing sheets, beside an independently scrolling composition pane
and game-rendered preview. Frame-grid information and viewport-overlay settings
are disclosed on demand. Creation suggestions appear only after import; accepting
creation stays in Images.

Ordinary edits preserve the iframe, document, selected animation, playback clock,
warm image data, input focus and independent pane scroll. Adding/removing/reordering
slots rebuilds the affected cards. Changing animations rebuilds their cards only
when animation IDs change. Viewer controls update the existing scene. Texture and
image sources reload only when their resource inputs change. Renderer projection,
LOD, direction, lighting, fog and sight-sensitivity calculations remain unchanged.

## Preview boot and origins

`sprite-preview.html` already existed in the working tree but was absent from the
supplied `src.zip`. The current handoff command, `node scripts/build/source-archive.cjs /tmp/tardquest-source.zip`, includes the host and current editor/preview resources.
`spritePreviewBoot.cjs` builds and inspects a fresh source archive even when
Playwright is unavailable; it does not require a historical `src.zip` to match a changing working tree. The styles are in the editor's loaded stylesheet,
`assets/editor/interface.css`.

The parent and child use a per-frame capability token and check the sending window.
HTTP(S) also requires exact origin equality. File documents use `*` only for that
validated preview window. A Chromium probe reproduced this warning with the old
origin handling:

> The target origin provided ('file://') does not match the recipient window's origin ('null').

Chromium exposes `location.origin` as `file://` for these documents while message
origins are opaque. Therefore both protocol and origin determine the local-file
path. Firefox's opaque `null` origin is supported too. This does not establish
which launch mode caused the user's earlier exception.

Chromium also rejects decoding the parent's opaque Blob URLs in the file preview.
The parent now transfers only needed sheet/map asset Blobs through the shared
World-package source traversal. The child owns and reuses its own URLs through
`TardQuestAssetStore`, and releases them on replacement/unmount. Source ID ownership
and archive deduplication remain unchanged.

A missing host, missing scripts or boot timeout produces a visible error. Scene
validation/decode errors are separate from the short distance/LOD/sheet/visibility
line. The console retains original exception objects and stacks. Reporting
failures are caught, so they cannot hide the original exception or recurse.

## Reproduction

From `src`:

```sh
node --test tests/suites/Editor/spritePreviewBoot.cjs tests/suites/Editor/imageImports.cjs
BASTARD_BROWSER=firefox node tests/suites/Editor/spriteSheetsBrowser.cjs
BASTARD_BROWSER=chromium node tests/suites/Editor/spriteSheetsBrowser.cjs
```

The browser acceptance covers HTTP and direct local-file authoring, a forced 404,
forged message rejection, folder import and reviewed creation, persistent focus
and preview/document identity, warm image reuse after timing changes, perspective,
eight directions, animated backgrounds, low vision, fog/occlusion, sheet replacement,
three surface planes, package round-trip, Test and standalone play.

The three-column workspace screenshot is written to
`/tmp/tardquest-sprite-composer.png`.

## Results

- Source-host/dependency checks and source-bundle verification: **5 passed**, no
  browser dependency or browser-skip loophole.
- Data/unit run: **77 test files passed**. Sprite import/model/package tests pass.
- Firefox: complete Sprite acceptance passed, including HTTP, forced missing-page
  errors and direct local-file authoring with imported Blob assets.
- Chromium: the same HTTP/local-file acceptance passed. No relaxed file-access
  browser flag is used. The opaque-origin Blob case is exercised by an actual
  imported File, not just a data URL.
- Timing edits retain the same iframe, document and decoded image data, keep the
  field focused and preserve animation time. Returning from Definitions restores
  the selected Images workspace. Invalid drafts, package export/open/reexport,
  standalone play, editor Test and URL teardown pass.
- Full regression run: **983 passed / 16 failed / 999 checks**. The same six
  previously recorded menu/item/script browser suites still account for the 16
  failures; see [the earlier failure table](Sprite-Sheets-Verification.md#remaining-full-suite-failures).
  No new failing suite appeared. Existing map keyboard/clipboard/region checks,
  both Firefox Move/combat suites, standalone startup, save-state and World-file
  browser suites passed.

Logs: `/tmp/sprite-corrective-full-suite.log`,
`/tmp/sprite-corrective-firefox.log`, `/tmp/sprite-corrective-chromium.log`,
`/tmp/sprite-corrective-node-suite.log`, and `/tmp/sprite-file-probe.log`.
