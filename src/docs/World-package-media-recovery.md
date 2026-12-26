# World package media integrity — follow-up to Stage 8

A user-supplied `mole-quest.tqworld` loaded its JSON definition but failed in the
Test preview with `Unable to load texture: blob:null/…`.

## Finding

The archive's ten PNG surface entries did not contain valid PNG bytes. Instead,
they contained portions of an earlier ZIP archive, including embedded ZIP local
file headers. The 24 WebM overlays were similarly damaged. The added
`assets/sprite-sheets/mole-sheet.png` entry was intact.

All 34 damaged entries corresponded by path and uncompressed size to the valid
assets in `examples/battle-presentation-stage-2-lab.tqworld`. The repaired World
was produced by copying **only** these 34 binary assets from the clean example.
`world.json` and the Mole sprite sheet were preserved byte-for-byte. No World
definitions were changed.

The source of the malformed binary data in the saved package could not be
reproduced from the Node-based archive read/write path. Do not assume the error
was specific to Firefox or to Stage 8.

## Safeguards

`TardQuestWorldPackage` now checks well-known PNG, WebM, JPEG, GIF, and WebP
signatures on package import and before export. After writing a ZIP it reopens
its entries, validates ZIP sizes/CRC checksums, and checks media signatures
again. This prevents delivering a package whose assets are obviously malformed.
It does not prove that every otherwise-valid media file will decode completely.

If an asset is damaged, World loading/saving reports the asset's path and type
instead of failing only when the game tries to display it. Authors can reimport
the affected binary asset; the engine does not substitute bundled media.

The editor now confirms successful saves with **World saved.** rather than
claiming the browser's suggested filename was necessarily used. For downloads,
`worldFileEditing.filename` remains unknown, while picker-backed file handles
retain the actual handle name.

## Validation

- Load the repaired World, enter Test, and confirm its surfaces and overlays.
- Save it, reopen the resulting `.tqworld`, and enter Test again.
- Rename a Save As download and check that the editor only says `World saved.`.
- The new regression suites cover valid package round trips, preview bundle
  transfers, malformed PNG/WebM rejection, and the Save As status.
