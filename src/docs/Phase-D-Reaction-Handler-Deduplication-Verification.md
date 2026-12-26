# Phase D reaction-handler deduplication correction

Implemented the October 17, 2026 correction plan in `StatusEffectService.js`.
The queued dispatcher and synchronous pre-damage dispatcher now suppress repeats
using the status instance **and event name**. A status's `beforeDamage` no longer
blocks its `afterDamage`, and eligible `afterDamage` no longer blocks `memberDeath`.
Repeated execution of the same handler within a causal exchange is still blocked.

The production change is limited to those suppression keys. Existing eligibility,
instance revalidation, chronological order, activation counters, reaction/depth
budgets, cancellation, saves, definitions, clock and presentation behavior remain
in place. The authoring guide now describes the corrected handler-level rule.

## Regression evidence

The new regression tests were first run against the original dispatcher. They
reproduced both reported failures: shield-plus-Retaliation left the attacker at
100 HP instead of 93, and fatal `afterDamage` suppressed the same instance's
`memberDeath` callback.

The corrected service suite covers:

- One status shielding a 20-point direct hit by 5, then reflecting half the
  actual 15 HP lost: attacker 93 HP, defender 85 HP. Both callbacks run once;
  another independent hit permits both again.
- Eligible fatal `afterDamage` followed by `memberDeath` on one instance, with
  `throughDeath` retaining the status. With `activeWhileDead: false`, ordinary
  after-damage work remains skipped while the death subscription still runs.
- Two Retaliation owners reacting once each in the same exchange, with exact
  callback order/HP values, no budget diagnostics, a cleared exchange and fresh
  callbacks in a subsequent independent exchange.
- Expiration after either pre-damage or after-damage activation invalidating
  later distinct handlers, one `onExpire`, and explicit removal producing one
  `onRemove`. The existing earlier-subscriber-removes-later test is retained.
- Existing budgets, handler exceptions, death cleanup, replacement identities,
  persistence/off-map behavior and battle cancellation.

The focused service suite passed **13/13**. The focused service, real bridge,
Move execution and battle-response run passed **58/58**. The complete non-browser
Node set passed **825/825**, with **0 skipped/cancelled**:

```sh
node --test tests/suites/Party/statusEffects.cjs

rg --files tests/suites -g '*.cjs' | \
  rg -v '(Browser|browser|Menu/directMenus)' | \
  xargs node --test --test-concurrency=4
```

Syntax checks over every JavaScript/CommonJS source under `scripts/` and `tests/`
passed, and `git diff --check` passed.

## Browser and repository checks

The requested Firefox command uses serial execution to avoid unrelated preview
startup contention:

```sh
BASTARD_BROWSER=firefox node --test --test-concurrency=1 \
  tests/suites/Editor/statusEffectsBrowser.cjs \
  tests/suites/Editor/learnedMoveBattleBrowser.cjs \
  tests/suites/Editor/scriptBattleBrowser.cjs \
  tests/suites/Editor/itemTargetingBrowser.cjs
```

The repository-wide command includes the installed browser tests:

```sh
find tests/suites -type f -name '*.cjs' -print0 | \
  xargs -0 node --test --test-concurrency=2
```

Firefox 157.0 passed **17/17**, with **0 skipped/cancelled**, including Test and
standalone status gameplay, the existing example package, learned Moves,
ordinary battle responses/cancellation and C4. Browser fixtures and UI code
required no changes for this correction.

## Completed repository-wide verification

The October 17 continuation confirmed that the engine correction and required
regression tests were already implemented. No additional engine, UI, definition,
or browser-fixture changes were needed. The focused service tests passed
**13/13** again, JavaScript/CommonJS syntax checks passed, and the requested
Firefox regression set passed **17/17**, with **0 skipped/cancelled**, in
138 seconds. This run used Firefox 157.0.

The complete repository run finished in 311 seconds:

```sh
find tests/suites -type f -name '*.cjs' -print0 | \
  xargs -0 node --test --test-reporter=tap --test-concurrency=2
```

It reported **983 tests: 966 passed, 17 failed, 0 skipped/cancelled**. All status
service, real-bridge and status browser checks passed, including the packaged
example. The 17 failures match the suites documented in the
[original Phase D repository gate](Phase-D-Status-Effects-and-Gameplay-Clock-Verification.md#repository-wide-gate)
and [Phase C baseline audit](Phase-C-Defense-and-Response-Timing-Verification.md):

| Browser suite | Failures |
| --- | ---: |
| `environmentPresentationBrowser.cjs` | 1 |
| `scriptEquipmentBrowser.cjs` | 1 |
| `scriptItemsBrowser.cjs` | 1 |
| `scriptMenuDialogueBrowser.cjs` | 1 |
| `scriptMenusBrowser.cjs` | 1 |
| `scriptMovementBrowser.cjs` | 1 |
| `scriptOverlaysBrowser.cjs` | 11 (10 child cases and their enclosing test) |

The failures retain their previously documented signatures: initial Stat
Allocation breadcrumbs, outdated or ambiguous editor selectors, and older
live-script fixtures. For example, environment presentation expects
`INVENTORY > ITEMS` but receives `Stat Allocation > INVENTORY`; equipment's
editor click is intercepted by the definitions header. No failed or skipped
checks are counted as successful coverage.

Browser runs required execution outside the sandbox because its local HTTP
server bind fails with `listen EPERM` on `127.0.0.1`. Those sandbox attempts are
excluded from the results above. The completed run logs are
`/tmp/reaction-dedup-firefox.log` and `/tmp/reaction-dedup-full.log`.

The contained engine correction and focused acceptance are complete. The
repository-wide green requirement in acceptance criterion 6 remains unmet, so
Phase D is not marked fully closed. Repairing the existing browser suites is a
separate follow-up outside this correction's defined scope.
