# Final migration and acceptance — Phase F

Phase F completes the source migration in BAStard **32**. The [authoring reference](BAStard-natural-syntax.md) collects the syntax, contexts, results, failure behavior, examples and completion rules from Phases A–E.

## Removed language surface

| Retired helper | Replacement |
| --- | --- |
| `entity has tag <entity> <tag>` | `<entity> is tagged with <tag>` |
| `entity with tag <tag>` | `entity tagged with <tag>` |
| `trigger entity event <entity> <name>` | `trigger <name> on <entity>` |
| `trigger entities at event <x> <y> <name>` | `trigger <name> on entities at <x> <y>` |

The descriptors and bridge adapters are removed, including the old trigger path that forwarded a previous event actor. The temporary editor `authoring` flag is removed. No parser compatibility rewrite or hidden alias remains. The BAStard version/cache identity change rejects compiled programs from earlier language versions. Earlier spatial/spawn/task parser cleanup from Phase E remains in effect.

Map Entity scripts and current guide examples use `entity`, `actor` and `target`. Typed member facts (`event actor`, `event target`) remain for exact party-member operations. Their type is tested independently from Map Entity aliases. Historical plans, host-fact tables and negative tests may still quote old spellings; the lexical inventory identifies review locations rather than treating every match as executable code.

## Reproducible authored packages

Run from `src/`:

```sh
node scripts/build/rebuildNaturalSyntaxExamples.cjs
node scripts/build/inventoryBAStardNaturalSyntax.cjs
```

The rebuild uses fixture builders for movement knowledge, spawned entities, movement/cutscenes, scripted sequences, entity lookups and entity identities. These laboratories have fixed World IDs and archive timestamps so repeated builds produce identical bytes. `tests/fixtures/archiveWorldScripts.json` is the editable source for the status example and legacy laboratory's script owners. The builder applies those sources while retaining each archive's other data and assets. This avoids silently updating package bytes without a corresponding authored source.

`naturalSyntaxAcceptanceTests.cjs` loads all 14 `.tqworld` archives, compiles their script owners, checks canonical archive scripts against their sources and rejects retired helper tokens outside quoted strings. It also compiles all authored development-fixture scripts through the production cache; media validation belongs to the package/editor checks.

## Intentional changes and acceptance corrections

- Custom triggers use the immediate sending entity as `actor`. Engine Touch/Enter/contact events still use the actual other participant. A player touching an NPC does not automatically remain the actor of all later custom events.
- Trigger has no result value or `into`; event arguments remain outside this plan.
- Spawned script names are optional and map-local. Name reuse never retargets a stale opaque handle. Existing typed member facts keep their original member semantics.
- The archived Boulding Ball now uses the canonical authored contact script, saving the victim before nested custom triggers. Its damage, immunity, rebound and debris behavior remains covered by production item/contact tests.
- Expected absence is guarded before tag predicates, including Lode Gun's empty forward cell. This avoids treating a normal empty cell as an invalid explicit subject.
- An old editor navigation test expected a definition group to be the main heading. The current UI shows the selected type there and the group in the breadcrumb; the test now checks both. No navigation behavior was changed for this migration.
- Browser fixtures that replace a live actor's authored scripts now refresh its captured compiled program explicitly. Test-exit assertions inspect saved references from the parent page after the preview iframe navigates away. The invalid-runtime save test changes only the format version, leaving the rest of its input valid.

## Coverage and verification

Existing grammar, identity, lookup and sequence suites cover required prepositions, all modifier subsets/permutations, duplicate diagnostics, read-only bindings, map-local names, player reservation, stale references, save restoration, knowledge/path/visibility rules, occupied/unreachable targets and creation-order ties.

Phase F adds package/source acceptance checks, independent expected results for every closest/farthest modifier combination, and causal-cycle tests through owned movement and held speech callbacks. Sibling completions, independent roots and cancellation into a fresh session are checked alongside timers and overlay continuations.

The full acceptance sweep ran every CJS suite under `tests/suites`: Node contracts and sequential Firefox editor/gameplay files, plus the menu browser check that uses Chromium. It covers editor diagnostics/autocomplete, Boulding Ball/Ballzooka/C4, movement, Dog/courier cutscenes, spawning, party/equipment/item/status interactions, full saves, package loading, standalone parity and fresh Test sessions.

Results after focused reruns:

- All **95 Node suite files** pass, including the Chromium menu check rerun with browser launch permissions.
- **49 of 52 Firefox suite files** pass. The remaining six checks fail in the three suites below; the browser sweep is not fully green.
- All **14 World archives** load and their script owners compile. The acceptance tests also check all 190 canonical archive source owners and the development fixture's scripts.
- All **eight migrated packages** rebuild byte-for-byte on consecutive runs. The regenerated inventory reports BAStard 32 and 172 helper descriptors, with no retired event/tag helper phrases in package scripts.
- The added package acceptance, movement/speech ancestry and lookup-matrix checks pass. `git diff --check` passes.

| Existing browser failures | Observed behavior |
| --- | --- |
| [scriptBattleBrowser.cjs](../tests/suites/Editor/scriptBattleBrowser.cjs) — two checks | The manually arranged attack completes without opening the expected response dialogue, so the held-presentation and Test-exit dialogue checks cannot proceed. |
| [scriptMenuDialogueBrowser.cjs](../tests/suites/Editor/scriptMenuDialogueBrowser.cjs) — one check | Returning from a cancelled nested prompt restores the root menu, but the portrait presenter last reports `null` rather than `idle`. |
| [spriteSheetsBrowser.cjs](../tests/suites/Editor/spriteSheetsBrowser.cjs) — three checks | Dimension shortcuts, relative-facing controls and the detected-layout creation dialog fail responsive fit assertions. |

All six failures also reproduced when the test servers served the saved, unmodified Phase E (BAStard 31) compiler/runtime, event bridge and code editor instead of the Phase F versions. This comparison used the same browser, fixtures and remaining application files. These are the original Phase F checkpoint results; the follow-up below records the current battle/menu results.

## Follow-up implementation review — November 6, 2026

The review traced all six phases through the production implementation and their acceptance coverage:

| Phase | Reviewed contract |
| --- | --- |
| A | Registry-driven required clauses, modifier ordering, parser precedence, source diagnostics, editor completion and compiled-program invalidation. |
| B | Read-only typed aliases, participant attribution, queued custom triggers, independent siblings/roots, causal cycles through waits/movement/speech/dialogue/overlays, cascade limits and teardown. |
| C | Every modifier subset/permutation, known-cell eligibility, belief versus actual routing, sight, occupied/unreachable goals, stable ties, read-only queries and bounded work. |
| D | Map-local naming, atomic duplicate rejection, stale handles, rename-proof ancestry, saved creation ordinals, ownership and restored lifetimes. |
| E | Particle/facing/spatial bindings, natural spawn branches, variants/names, owned movement tasks and timed waits. |
| F | Guide examples, canonical fixture/archive sources, removed aliases, package compilation, reproducible package bytes and gameplay/browser regressions. |

Two corrections were made:

- An explicit trigger could still deliver to a detached actor whose binding remained alive; a pending-removal recipient was silently skipped. Trigger now requires active-map membership and a live runtime binding, rejects pending removal, and reports a source-located `TRIGGER_RECIPIENT` diagnostic. Regressions verify both cases and continued delivery to valid siblings. Spatial broadcasts still skip ineligible occupants and allow empty cells.
- The guide-example acceptance test incorrectly compiled the selected-member example as Touch, where `member hp` is unavailable. The example now declares `# Handler: use`; the test honors declared handler contexts and continues to compile ordinary Map Entity examples as Touch.

Current verification:

- All **94 non-browser CJS suite files** pass, including all six natural-syntax suites and the added recipient regressions.
- **57 Firefox checks across 14 suite files** pass: code-editor grammar/completion, entity lookups/identity, spatial syntax, knowledge, realtime scheduling, movement, owned sequences, Dog cutscenes, items, spawned lifecycle/full saves, battles, menu dialogue and fresh Test sessions.
- All **14 World archives** compile. All **eight migrated packages** still match their builders/canonical sources byte-for-byte and produce identical bytes on repeated in-memory rebuilds; this check did not rewrite package files.
- Changed JavaScript passes syntax checks, and `git diff --check` passes.

The battle-response and menu-dialogue suites that failed in the original checkpoint now pass in the current tree. The separate sprite responsive-layout failures were not rerun during this focused review. No further natural-syntax implementation gap was found in this pass.
