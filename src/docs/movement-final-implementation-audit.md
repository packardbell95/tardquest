# Movement, memory and cutscenes — final implementation audit

Audited November 1, 2026 against the entire
[implementation plan](../TardQuest-BAStard-Movement-Waypoints-Map-Memory-and-Cutscene-Implementation-Plan.md).
**The planned scope is sufficiently implemented, with evidence for all 22
mandatory acceptance scenarios.** This pass inspected the runtime, editor,
save/load paths and tests, corrected the gaps below, and exercised the combined
World through its authored portals in both editor Test and standalone play.

## Corrections made during the audit

- **Failure cleanup:** a throwing media/effect cleanup previously interrupted
  sequence teardown before input release. Teardown now retires the session,
  attempts every cleanup, settles task waits, releases input and cancels its
  invocation even when individual callbacks fail. Failures report
  `SEQUENCE_CLEANUP`; a failing reporter cannot prevent another owner's teardown.
- **Input-lock acquisition:** a UI refresh failure could insert a token without
  returning its release function. Acquisition now rolls back the token and
  resynchronizes input before propagating the original error.
- **Modal arbitration:** ordinary dialogs now pause both real-time NPCs and
  sequence movement/facing. Closing the dialog resumes presentation; an
  input-only lock still allows simulation. Battle cancellation and the existing
  wall-clock timeout policy are preserved.
- **Guard example:** its shared script now demonstrates distraction and fright.
  Alternating Touch interactions stop it for three Act opportunities, then make
  it flee toward its placement's home waypoint with a three-step allowance for
  three Act opportunities. Patrol progress and other Guards' state remain
  independent. These are BAStard events, without a new engine AI behavior.
- **Laboratory navigation:** the memory room is in another region, but its portal
  omitted the region. Forward and return portals now specify the region and use
  the destination's authored default entrance. The browser tour invokes these
  authored Touch handlers instead of bypassing them with direct map activation.
- **Spatial diagnostics:** missing waypoint/route queries keep their `false`
  result and now report their owner and source location. Missing spawn-waypoint
  warnings also carry the call site. Identical messages are deduplicated within
  an invocation, with a 32-message limit. An out-of-range route index remains a
  normal silent `false` for scripts that probe route stops.
- **Spatial bounds:** IDs and placement bindings are limited to 1–128 characters.
  Runtime setters now enforce the same 10,000-resource/stop limits as imports,
  preventing an editor-created count from exporting into an unloadable World.

## Phase and architecture assessment

| Phase | Implementation and evidence |
| --- | --- |
| A | One shared executor serves turn, real-time and scripted movement. Quotas freeze before step passes; order is stable, physical commits are revalidated and script/step work is bounded. Turning and logical-clock semantics are documented and tested. |
| B | Maps own waypoints/routes and placement bindings. The editor provides markers, dragging and coordinate alternatives, ordered route editing, dependency warnings and completion. Routes are metadata rather than autonomous controllers. |
| C | NPCs own terrain memory and revisions. Sight, contact and sound feed the common observation pipeline. A* accepts the believed passability view while actual movement validates current terrain/occupancy; hidden hazards are not copied by terrain sight. |
| D | Visit identities/scopes distinguish local progression from persistent World state. Spawn provenance, exactly-once terminal reasons, owner detachment, logical countdowns and validated saves cover independent Sigils and faster replacement Vampires. |
| E | Invocation-owned tasks coordinate movement, facing, events, media and input locks with bounded outcomes and visit/generation checks. Input-only locks do not pause simulation; transient sequences cannot be saved. |
| F | Saved inventory access is independent of contents, item eligibility and transient input locks. All inventory entry points and owned inventory dialogs respect it. The combined World implements the Dog introduction and later victory alongside the other examples, with optional Test-only diagnostics. |

The existing back-and-forth trait remains available for engine compatibility.
The laboratory Boulding Ball chooses its goals, reversal and contact policy in
BAStard using the shared executor. No Guard, Dog, Vampire or Sigil engine class
was introduced.

## Mandatory acceptance evidence

Test paths below are relative to `src/tests/suites`.

| # | Requirement | Verification |
| --- | --- | --- |
| 1 | Revalidate a newly obstructed second step | `BAStard/movementAllowanceTests.cjs`: walls inserted after step one and inside Before Move cannot be entered. |
| 2 | Allowance boundaries, haste/fear/stun, no extra actions | Movement allowance, lifecycle and status execution suites; added mid-turn stun and authored Guard distraction/fright cases. |
| 3 | Deterministic contested occupancy across save/load | Stable round-robin coverage plus a new replay comparing both actors' movement results and distinct positions after restoring the same save. |
| 4 | Established gameplay-clock rules | `BAStard/statusExecution.cjs`, movement/sequence suites and the combined browser tour verify ordinary movement/Wait/battle rules and zero extra ticks from NPC steps/media. |
| 5 | Waypoint persistence and relocation | `BAStard/waypointTests.cjs`, `inventoryAccessTests.cjs` and `Editor/waypointsBrowser.cjs`: package round-trip, relocated destinations and relocated spawn. |
| 6 | Shared patrol, independent progress | Waypoint tests and the two-Guard laboratory; distraction/fright preserve patrol progress and other instances' state. |
| 7 | Sight versus contact learning | `BAStard/entityKnowledgeTests.cjs`, the combined-World suite and both browser hosts. |
| 8 | Unseen changes do not rewrite memory | Memory suites retain the blind actor's remembered wall while the sighted actor observes the open passage. |
| 9 | Hidden traps require appropriate detection | Knowledge tests: snapshots/terrain sight omit hazards; explicit contact records them. |
| 10 | Specific-child defeat and independent Sigils | `BAStard/spawnedEntityLifecycleTests.cjs` and browser tours cover exactly-once ownership and distinct defeated/removed/visit-ended reasons. |
| 11 | Same-visit restoration, fresh re-entry | Full `TardQuestWorldSession` capture/restore and actual return/entry portals preserve or reset visit state appropriately. |
| 12 | Faster Vampires remain bounded and clock-independent | Lifecycle progression/override and movement-budget tests; the combined browser tour restores a two-step child. |
| 13 | Real-time motion under an input-only lock | `runtimeRealtimeTests.cjs`, allowance tests and the combined tour cover physical wall feedback, script reactions and continued motion. |
| 14 | Named Dog spawn, approach, facing and blocked input | `Editor/dogCutsceneBrowser.cjs` and `BAStard/movementCutsceneWorldTests.cjs`; keyboard/mouse blocking also remains covered by the sequence browser suite. |
| 15 | Cue/failure fallback cannot hang | Actual bite cue in both hosts; missing cue, decode failure, stalled playback/watchdog, blocked escape and removed targets have bounded outcomes. |
| 16 | Controls return while inventory remains denied | Dog acceptance checks completion, independent input ownership, sidebar state and saved capability. |
| 17 | Later defeat enables access without changing contents | Actual combat settlement in both hosts, direct defeat lifecycle coverage and sentinel contents comparisons across save restoration. |
| 18 | All inventory opening paths use the gate | Shortcut/gamepad routing, menu entry, sidebar sections, stale button callbacks and owned ring confirmations share the capability; unrelated dialogs/locks remain independent. |
| 19 | Test exit cancels owned async resources | Sequence unit/browser suites, cancellation during bite playback, Test stop/reset and generation/visit changes. |
| 20 | Pending-sequence saves reject clearly | UI policy/direct capture reject with “Finish the active scripted sequence before saving.” Ordinary captures work after completion/cancellation. |
| 21 | Useful invalid-resource/failure diagnostics | Added source-located spatial warnings; missing actors resolve `target unavailable`; no-route attempts dispatch `pathUnavailable` or return `blocked`. |
| 22 | Same authored behaviors in Test and standalone | The expanded browser suite tours every room via actual portals and verifies Guard moods/pursuit, memory, Sigil restoration/re-entry and real-time movement in each host. |

## Final verification

All **84 non-browser Node suite files** pass. Focused coverage includes 34
movement-allowance cases, 32 sequence cases, nine waypoint cases, nine combined
World cases and seven inventory-capability cases. All **20 Firefox 157.0 checks**
pass: the four expanded laboratory checks and 16 existing movement, waypoint,
memory, lifecycle and sequence checks. There are no failures or skips. Syntax
and whitespace checks pass for the changed sources.

The artifact is
[movement-cutscene-laboratory.tqworld](../examples/movement-cutscene-laboratory.tqworld).
It contains six maps, embeds its media/sprite sheets and rebuilds byte-for-byte
from checked-in inputs (97,675 bytes after the corrections). No external service
or FFmpeg installation is needed to play it.

From `src`, the complete Node regression command is:

```sh
rg --files tests/suites -g '*.cjs' -g '!*Browser*' -g '!*browser*' -g '!directMenus.cjs' -0 | xargs -0 node --test --test-reporter=tap --test-concurrency=2
```

`directMenus.cjs` uses Playwright despite its filename and is excluded from that
Node-only command. Browser checks require browser-process and localhost access:

```sh
node tests/suites/Editor/dogCutsceneBrowser.cjs
BASTARD_BROWSER=firefox node --test --test-reporter=tap --test-concurrency=2 tests/suites/Editor/movementAllowanceBrowser.cjs tests/suites/Editor/waypointsBrowser.cjs tests/suites/Editor/entityKnowledgeBrowser.cjs tests/suites/Editor/spawnedEntityLifecycleBrowser.cjs tests/suites/Editor/scriptMovementBrowser.cjs tests/suites/Editor/scriptedSequenceBrowser.cjs
```

The documented operating choices remain deliberate: cardinal facing, real-time
presentation sequences, ordinary gameplay actions for logical turns, and
rejection of saves during transient sequences. Smooth camera interpolation,
cross-map autonomous navigation, mid-sequence serialization and the plan's other
explicitly excluded features remain out of scope. Bridge gameplay saves remain
version 3; this audit does not introduce another save-format change.
