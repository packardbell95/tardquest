# Phase B verification: Move Definitions and Power Points

Date: 2026-10-16. Source: current workspace implementing
`TardQuest-Phase-B-Move-Definitions-and-Power-Points-Implementation-Plan.md`.
The [authoring/runtime contract](../README-BAStard-moves-and-power-points.md)
documents the final schema, helper phrases, and return semantics.

## Delivered behavior

- Normalized World Move Definitions, atomic import validation, round-trip export,
  ordinary World IDs, CRUD, reference-aware rename/deletion, and script warnings.
- Ordered member defaults, whole-list variant/direct-placement overrides, and
  independent live member records with validated learn/forget/spend/restore/max-PP
  operations. Increasing maximum never refills current PP.
- Player and bridge-owned save paths preserve exact learned state for companions,
  placed NPCs, spawned NPCs, repeated definitions, and transferred members.
  Invalid move saves reject before changing member state. Re-entry and stat
  allocation/reset retain PP changes.
- Registered native BAStard helpers, completion, and context diagnostics; stale
  handles cannot mutate detached/replaced members. Read results are scalar copies.
- Moves navigation after Map Entities, creation/editing/duplication, ordered
  learned-move pickers, inherit/replace controls, usage/dependency feedback,
  overview counts, and World Problems navigation.

No battle move action/button, combat PP spending, target execution, move event
scripts, status-effect framework, general arrays, file-version change, migration,
or canonical starter World was introduced. Existing battle production code was
not changed by Phase B. Speed Modifier and target policy are metadata for Phase C.

## Automated results

| Check | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Node-only suites (70 files, detailed cases) | 767 | 0 | 0 |
| Complete browser-enabled regression suite (915 reported cases) | 897 | 18 | 0 |
| Syntax: all 254 JS/CJS files under `scripts` and `tests` | 254 | 0 | 0 |
| New `Party/moves.cjs` model/service cases | 5 | 0 | 0 |
| Extended `BAStard/eventTests.cjs` integration cases | 92 | 0 | 0 |
| `Menu/systemMenus.cjs`, including real allocation/reset callbacks | 3 | 0 | 0 |
| New Firefox `moveDefinitionsBrowser.cjs` | 7 | 0 | 0 |
| Firefox foundation regression after harness repair | 4 | 0 | 0 |
| Updated overview/configuration browser regressions | 12 | 0 | 0 |

The focused rows overlap the complete suites; do not add them to the totals.
All 18 final failures match the failed test names reproduced on the supplied
baseline, as detailed below. The final full command exits nonzero because of
those failures. No new failed test name remains after the Firefox harness repair.

Node **24.19.0**, Playwright **1.64.1**, Firefox **157.0** (`firefox-1555`),
Chromium build **1248**. Browser tests executed against real local HTTP servers;
no optional browser check was treated as successful by skipping it. Playwright
was already present in the workspace; downloaded browser runtimes stayed outside
the repository.

## Firefox acceptance coverage

`tests/suites/Editor/moveDefinitionsBrowser.cjs` authors its own small World
through the real editor and exercises these acceptance scenarios:

| Scenario | Evidence |
| --- | --- |
| Navigation and CRUD | Map Entities → Moves → Party Members → Party Configurations; create, duplicate, delete, ordinary IDs with spaces, signed Speed Modifier, target metadata |
| Authored assignments | Add/reorder, maximum/current overrides, field preservation on name/type changes, rename propagation, referenced deletion refusal |
| Configuration | Default inheritance, one-move replacement, empty replacement, contextual Move ID completion |
| Export/import | Real `Editor.saveWorldFile` package output is imported with `Editor.loadWorldFile`; authored JSON agrees |
| Editor Test and standalone | Both load the same exported package and independent player/companion/NPC lists; standard battle UI has no Cast action |
| Gameplay management | Supported BAStard commands change one member's PP/max/list; repeated and spawned members remain independent |
| Persistence | Real session saves restore both serializers, exact PP/order, spawned state, and RNG continuation; map out/back preserves state |
| Invalid save | Corrupt PP rejects atomically, leaving serialized state unchanged |
| Authored isolation | Runtime edits leave member-definition starting lists unchanged |
| Console | No uncaught page errors or console errors in the move acceptance run; Firefox's early forced-layout warnings are recorded separately |

The generated `.tqworld` package is written to the operating system's temporary
directory as `tardquest-phase-b-moves.tqworld`. Each run prints its SHA-256 and
browser version. The final full-run package SHA-256 was
`59609163f86083552873f6f6d8374a9ebf39420598287884c46509fb0a7e6039`.

The old foundation browser test waited for a Playwright `framenavigated` event.
Firefox could retain an `about:blank` automation Frame despite the actual
same-origin preview completing its apply handshake. That timeout reproduced
against the baseline archive. Both foundation and move tests now await the
editor's ready/apply state and inspect the real iframe window. This is test-only
JavaScript evaluation; production interpreter behavior is unchanged.

## Baseline browser failures

Eight older Chromium browser files fail on the supplied baseline as well as the
Phase B workspace:

| File in `tests/suites/Editor/` | Observed baseline failure |
| --- | --- |
| `environmentPresentationBrowser.cjs` | Old stat-allocation menu breadcrumb expectation |
| `itemTargetingBrowser.cjs` | Clicks an inventory type radio while its group is hidden |
| `scriptEquipmentBrowser.cjs` | Clicks an inventory group control while the Definitions workspace is hidden |
| `scriptItemsBrowser.cjs` | Clicks a hidden item type control |
| `scriptMenuDialogueBrowser.cjs` | Preview-readiness timeout and old rendered-title assumptions |
| `scriptMenusBrowser.cjs` | Changes live source while expecting an incarnation's captured program to change |
| `scriptMovementBrowser.cjs` | Strict locator matches two existing help paragraphs |
| `scriptOverlaysBrowser.cjs` | Old replay/source expectations and cascading overlay/dialogue/input assertions |

The baseline reproduction ran these exact eight files with the same installed
Playwright/browser runtimes: **20 reported results, 2 passed, 18 failed, 0 skipped**
(including failed parent tests). Their source was extracted from `src/src.zip` to
`/tmp/tardquest-phase-b-baseline`; archive SHA-256:
`79cde8fd250642a9a374d6517b5d5b9b934cf28486bdb11c32bd564000e00279`.
The matching failures were not disabled or silently skipped. They are outside
the Move Definitions implementation and prevent claiming a green full suite.

Two existing browser expectations were updated for intentional UI changes:
the World overview has a ninth Moves card, and party-configuration legend checks
select the direct legend because Learned Moves adds nested fieldsets. Both
affected suites pass with the new UI.

## Reproduction

From `src`, with Playwright available on the Node module path and the browsers
installed (the verification cache was `/tmp/tardquest-phase-b-browser`):

```bash
export PLAYWRIGHT_BROWSERS_PATH=/tmp/tardquest-phase-b-browser
find tests/suites -type f -name '*.cjs' -print0 | \
    xargs -0 node --test --test-concurrency=2
find scripts tests -type f \( -name '*.js' -o -name '*.cjs' \) -print0 | \
    xargs -0 -P 12 -n 1 sh -c 'node --check "$0"'
node tests/suites/Editor/moveDefinitionsBrowser.cjs
node tests/suites/Editor/partyFoundationBrowser.cjs
```

For a Node-only inventory, explicitly select the files that do not import
Playwright; this does not mask browser skips in the full run:

```python
import pathlib, re, subprocess
files = sorted(str(p) for p in pathlib.Path("tests/suites").rglob("*.cjs")
               if not re.search(r'''require\(["']playwright["']\)''', p.read_text()))
subprocess.run(["node", "--test", "--test-concurrency=4", *files], check=True)
```

For the baseline comparison, run the eight files above from the extracted archive
with `NODE_PATH` pointing to the workspace's `src/node_modules` and the same
`PLAYWRIGHT_BROWSERS_PATH`. Logs from this run are retained in `/tmp` as
`phase-b-full.log`, `phase-b-node-only.log`, `phase-b-baseline-browsers.log`, and
`phase-b-foundation-rerun.log`.
