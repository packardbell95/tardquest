# BAStard 33 syntax cleanup validation

Implemented in the current working tree on November 8, 2026. Existing unrelated
working-tree changes were preserved.

## Changes

- `scripts/engine/Scripting/BAStard.js`: routine-local scope declarations,
  existing-scope read/write binding, prologue diagnostics, unavailable-scope
  errors, planning safeguards, postfix entity existence, direct entity movement,
  direct/deferred removal, and viewport-overlay `into` clauses with input locks.
  Compiler `VERSION` is 33; serialized `STATE_VERSION` remains 1.
- `scripts/engine/Scripting/BAStardEventBridge.js`: all three public unavailable
  movement-task settlement paths return `"target unavailable"`.
- `scripts/editor/BAStardCodeEditor.js`: declaration highlighting and completion,
  statement-context filtering, postfix predicates and canonical helper/result
  completion. The registry uses the parser to identify declaration contexts.
- `tests/fixtures`: migrated the Director, sequence, movement, spawn, route,
  identity, realtime and development sources and `archiveWorldScripts.json`.
  The Director and its overlay cue independently declare their World bindings.
- `scripts/build/rebuildNaturalSyntaxExamples.cjs`: the common rebuild now also
  includes BOOSTA and route patrol. The inventory generator includes migration
  locations, retained contextual/portrait exceptions, and negative/history labels.
- Added `tests/suites/BAStard/scopeDeclarationSyntaxTests.cjs`; extended grammar,
  sequence, identity, lookup, overlay, package acceptance and editor tests. Updated
  the language, helper, visit, sequence, overlay and example documentation.

## Regenerated packages

The supported builders regenerated these ten packages:

- `examples/movement-knowledge.tqworld`
- `examples/spawned-entity-lifecycle.tqworld`
- `examples/movement-cutscene-laboratory.tqworld`
- `examples/scripted-sequences.tqworld`
- `examples/entity-lookups.tqworld`
- `examples/entity-identities.tqworld`
- `examples/boosta-cutscene-laboratory.tqworld`
- `examples/route-patrol-laboratory.tqworld`
- `examples/phase-d-status-effects.tqworld`
- `worlds/TardQuest-Legacy-Compatibility-Laboratory.tqworld`

Two consecutive complete rebuilds produced identical SHA-256 hashes. Acceptance
reopened all 16 first-party archives with `TardQuestWorldPackage.open`, compiled
every script owner, compared archive-backed owners to their editable sources,
and compared all eight fixture-generated packages to their builders' script owners.

## Results

| Check | Result |
| --- | --- |
| Broader Node sweep (`find tests/suites -name '*.cjs' ! -iname '*browser*' ! -path '*/Menu/directMenus.cjs'`, Node test concurrency 2) | 100 files passed, 0 failed, 0 skipped |
| Separate `Menu/directMenus.cjs` (Chromium) | 3 passed |
| Scope declarations | 9 passed |
| Natural grammar | 6 passed |
| Spatial grammar and typed movement branches | 9 passed |
| Scripted sequences, including removed targets/movers, error/cancel cleanup and reused IDs | 37 passed |
| Complete packaged BOOSTA cinematic and interruption cases | 18 passed |
| Overlay suspension and adapter runtime suites | 14 and 13 passed |
| First-party package/source acceptance | 5 passed |
| Firefox editor + BOOSTA + scripted sequence browser run | 30 passed, 0 skipped |
| Chromium editor + BOOSTA, plus the suite fixed to Firefox for scripted sequences | 30 passed, 0 skipped |
| Final editor autocomplete run, Firefox 157.0 | 20 passed |
| Final editor autocomplete run, Chromium 156.0.8078.4 | 20 passed |
| Additional Firefox movement editor regression | 3 passed |
| Additional Firefox overlay editor regression | 13 passed |
| JavaScript syntax and `git diff --check` | Passed |

The older movement browser harness now selects the inspector tool before editing
placement fields and closes its local server connections during teardown. The
overlay harness follows the active preview iframe instead of retaining a startup
frame or assuming a particular navigation URL. Its Map Load check observes the
cue output because initial playback can finish during the preview handshake;
subsequent Touch requests verify live playback and input locking.

## Compatibility

Retired executable forms fail with migration hints. Imported third-party source
is never rewritten automatically; use the [migration table](BAStard-natural-syntax.md#scope-declarations-and-the-version-33-migration).
Explicit qualified access remains available for occasional use. Contextual
`entity exists`, `remove entity` and `toward entity every ...` refer to the current
entity itself, rather than reviving the retired operand prefixes. The separate
`remove entity environment dynamics` helper is preserved.

Portrait playback retains `ending in`. Full overlay playback still waits for its
outcome; its optional `and wait` suffix retains the additional input lock. Time
units remain milliseconds. Runtime scopes and the saved-state schema are unchanged.
