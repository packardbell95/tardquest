# BAStard Phase A final verification

Date: 2026-10-16. Tested source: the current workspace after implementing
`TardQuest-BAStard-Phase-A-Final-Corrections-and-Browser-Verification-Plan.md`.
Phase B remains deferred.

## Implemented contract

- Party paths and native helpers use zero-based slots. Leader and slot 0 share
  live identity; duplicate definitions retain separate instances. Invalid literals
  have source diagnostics; computed indices retain native integer/minimum checks.
- Custom scoped reads and destinations require `variable`, including dynamic
  references, helpers, presence checks, and interpolation. Ordinary owner/local
  variables retain their behavior.
- `BAStard.hostFacts` explicitly lists the existing read-only context and event
  facts supplied by the bridge, battle adapter, and movement/perception services.
  Context `name`, `x`, `y`, and `direction` retain their documented bare syntax;
  event metadata retains its documented syntax. Fact reads never fall back to
  script variables. Explicit variables can share a fact's name without modifying
  host data. Other engine data uses existing explicit helpers/member paths.
- Existing RNG serialization is retained. Runtime, bridge, coordinator, and World
  session tests verify exact continuation, restoration before map-load rolls,
  map transitions, deterministic outcomes that consume no randomness, and atomic
  rejection of corrupt RNG/scope data. Missing RNG state is an unsupported
  development-era save format; no seed fallback or migration was introduced.

Browser testing found and fixed a handle lifecycle defect: raw player members
use `runtime:<id>` keys, while rebinding previously retained only authored
assignment keys. Current member keys now survive rebinding, and existing handles
are loaded before lifecycle scripts execute. Regression tests cover another map,
a same-map rebind, and saved-state restoration before map-load stat adjustments.
No party/combat/interpreter redesign was introduced.

The battle browser cancellation fixture now explicitly replaces the incarnation's
captured compiled program when simulating a second interaction with new source.
This preserves the production behavior that outgoing incarnations retain their
program for lifecycle cleanup.

## Automated results

Implementation and Node/syntax checks completed before Firefox acceptance.
After the browser-discovered handle fix, those checks passed again before the
final Firefox pass.

| Check | Result |
| --- | --- |
| Required full `find ... | xargs node --test` command | 99 test files passed; zero failures |
| Detailed individual Node case inventory | 760 passed; 30 optional browser cases skipped; zero failures |
| Required parallel `node --check` command | All 251 JS/CJS files under `scripts` and `tests` passed |
| Packaged World source inventory | All 56 script owners in the five workspace `.tqworld` files compiled |
| Firefox `partyFoundationBrowser.cjs` | 4 passed; zero failures/skips |
| Firefox `scriptBattleBrowser.cjs` | 6 passed; zero failures/skips |
| Firefox `saveStateBrowser.cjs` | 1 passed; zero failures/skips |

The default Node command reports at file level, so its zero skip count does not
expose optional checks inside those files. The individual case inventory above
records those skips separately. Browser results are actual executions, not skips.

Firefox: **157.0**, Playwright **1.64.1**, headless Ubuntu 22.04 fallback build
`firefox-1555`. The Foundation package was authored and exported by the editor in
the test, then loaded by standalone `game.html`. Its tested SHA-256 was
`b5292adbc61b8f8716428e3f38cd7e09b32d60f25b66cef474371df1f117b25e`.
The test prints the browser version and generated package hash on every run.
Other browser checks use the authored fixtures in their named suite files.

## Firefox acceptance scenarios

All rows below were automated. No manual-only scenario remains pending for this
Phase A gate.

| Scenario | Verified behavior |
| --- | --- |
| Diagnostics | Slot 0 compiles; negative slots and bare custom access report useful locations; clicking diagnostics focuses/selects source |
| Completion | `variable`, party leader/member, base/effective core stat, and correctly cased `maxHp` |
| Player party | Three distinguishable slots, including two instances of one definition; leader equals 0; variable index 2; out-of-range false |
| Stat changes and HUD | Selected slots change independently; base/effective Luck differ with equipment; HP HUD value/maximum refresh |
| Scoped variables | Reputation persists between invocations; implicit access is rejected; event facts remain valid |
| Healing, Erok, Gambler | Healing and selected-member adjustments; NPC causal actor leaves player Luck unchanged; chained player actor applies bounded penalty; all six max HP/Defense/Persuasion reward branches apply |
| Item eligibility/use | Authored `canUse` rejects full targets, permits wounded targets, heals the chosen member, and executes `afterUse` |
| Editor Test and standalone | Same packaged source runs in both hosts; current party changes persist |
| Save/load | Real current-code save records load through session/coordinator/storage paths; next five rolls repeat exactly |
| Invalid save | Corrupt random state produces a clear rejection; gameplay snapshot and next RNG result remain unchanged |
| Map transitions/suspension | RNG state is retained; detached suspended scripts cannot change a member; fresh scripts can adjust members on the destination map |
| Battle | Battle planning and target selection, NPC/busy battle rejection, deferred start cancellation, response dialogue ordering, run-failure presentation, and cancellation on leaving Test |
| Save menus/presentation | World save controls, multiple records, party/exploration restoration, restore presentation ordering, and rejected-save recovery |
| Console/media | No uncaught JavaScript errors or console errors in the Foundation pass; no missing-media warnings |

Firefox emitted only its scroll-linked positioning and early forced-layout
warnings in the Foundation test. These are recorded separately from application
errors; neither blocked the assertions.

## Reproduction

From `src`, with Playwright and its Firefox build installed outside the repo:

```bash
find tests/suites -type f -name '*.cjs' -print0 | xargs -0 node --test
find scripts tests -type f \( -name '*.js' -o -name '*.cjs' \) -print0 | \
    xargs -0 -P 12 -n 1 sh -c 'node --check "$0"'

# Point these at your external Playwright installation and browser cache.
export NODE_PATH=/tmp/tardquest-phase-a-browser/node_modules
export PLAYWRIGHT_BROWSERS_PATH=/tmp/tardquest-phase-a-browser/browsers
node tests/suites/Editor/partyFoundationBrowser.cjs
BASTARD_BROWSER=firefox node tests/suites/Editor/scriptBattleBrowser.cjs
BASTARD_BROWSER=firefox node tests/suites/Editor/saveStateBrowser.cjs
```

The battle and save suites retain Chromium as their default and now support
`BASTARD_BROWSER=firefox` directly. Playwright remains optional for the normal
Node suite; no project dependency was added.

## Optional browser skips in the default Node run

Thirty browser cases skipped without Playwright on the default module path.
Three were subsequently executed successfully in Firefox: the Foundation,
battle, and save-state suites listed above. These other 27 browser files were
not executed in this pass; no browser result is claimed for them:

- `tests/suites/BAStard/codeEditorBrowserTests.cjs`
- `tests/suites/Editor/environmentPresentationBrowser.cjs`
- `tests/suites/Editor/imageImportsBrowser.cjs`
- `tests/suites/Editor/informationArchitectureBrowser.cjs`
- `tests/suites/Editor/itemTargetingBrowser.cjs`
- `tests/suites/Editor/mapGeneratorBrowser.cjs`
- `tests/suites/Editor/mapKeyboardEditingBrowser.cjs`
- `tests/suites/Editor/mapMusicBrowser.cjs`
- `tests/suites/Editor/mapRegionToolsBrowser.cjs`
- `tests/suites/Editor/mapSelectionClipboardBrowser.cjs`
- `tests/suites/Editor/partyConfigurationsBrowser.cjs`
- `tests/suites/Editor/partyScriptOverridesBrowser.cjs`
- `tests/suites/Editor/scriptEquipmentBrowser.cjs`
- `tests/suites/Editor/scriptItemsBrowser.cjs`
- `tests/suites/Editor/scriptLifecycleBrowser.cjs`
- `tests/suites/Editor/scriptMenuDialogueBrowser.cjs`
- `tests/suites/Editor/scriptMenusBrowser.cjs`
- `tests/suites/Editor/scriptMovementBrowser.cjs`
- `tests/suites/Editor/scriptOverlaysBrowser.cjs`
- `tests/suites/Editor/scriptPortraitBrowser.cjs`
- `tests/suites/Editor/soundImportsBrowser.cjs`
- `tests/suites/Editor/standaloneWorldBrowser.cjs`
- `tests/suites/Editor/terrainTexturesBrowser.cjs`
- `tests/suites/Editor/worldFileBrowser.cjs`
- `tests/suites/Editor/worldProblemNavigationBrowser.cjs`
- `tests/suites/Menu/directMenus.cjs`
- `tests/suites/Minimap/minimapBrowser.cjs`
