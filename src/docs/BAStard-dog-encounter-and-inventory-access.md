# Dog encounter and inventory access — Phase F

Phase F adds a saved player capability for opening inventory and a self-contained
[movement/cutscene laboratory](../examples/movement-cutscene-laboratory.tqworld).
The Dog, Guards, navigators, Sigils/Vampires and Boulding Ball are ordinary World
definitions and BAStard scripts. The engine supplies the same movement,
perception, scheduling, battle and sequence services for all of them.

## World defaults and saved state

World → Configuration → Player and Starting Location exposes **Allow opening
inventory at the start**. Its canonical World data is:

```json
{
  "playerCapabilities": {
    "canOpenInventory": false
  }
}
```

Omitting the object or its field defaults to `true`. Invalid field types and
unknown capability names are rejected. Clearing a World restores the allowed
default. Changing the authoring checkbox sets the default for a fresh game/Test
session; runtime changes do not rewrite that default.

The active bridge owns an immutable capability snapshot at
`bridge.playerCapabilities`. Its `setPlayerInventoryAccess(boolean)` host method
validates changes and notifies the presentation host. BAStard uses the same
service. Map transitions and sequence completion/cancellation preserve the
current capability. A fresh World/session takes its authored default.

Gameplay state stores a copy at `bridge.playerCapabilities.canOpenInventory`.
The bridge save schema is **version 3**, with strict validation before restoring
anything. Both denied and allowed values survive full gameplay capture/restore,
including when the authored default is denied. Earlier bridge saves are rejected;
there is no asynchronous-cutscene restoration or prototype migration layer.
The World/package format version stays unchanged with this optional field.

Inventory access is separate from item quantities, equipment, `canUse`, combat
eligibility and transient input locks. Setting it never transfers or removes
items and never releases another interaction's input tokens. Scripted inventory
effects retain their existing behavior.

## BAStard helpers

```text
set allowed to player can open inventory
set player inventory access false
set player inventory access true
```

The query returns a boolean. The command requires a boolean, returns `true`, and
may run in committing event contexts, including Before Defeat. Pure planning
(`movePlan`, `movementAllowance`, `savePlan`, etc.) may query the capability but
cannot mutate it. Existing helper typing, source diagnostics and autocomplete
apply. No new grammar or script scope is introduced.

The new spatial spawn helper resolves the current map resource at invocation:

```text
spawn entity "intro_dog" at waypoint "dogSpawn" facing south into dog
spawn entity "creature" at waypoint "spawn" facing north as party variant "pair" into child
```

Arguments are definition ID, waypoint ID and a named cardinal facing, followed
by the optional party variant and script ID clauses. Numeric headings use
`facing direction <expression>` (0–3). The result is a normal entity reference,
or `false` when spawning fails. It uses the existing spawn implementation,
ownership, budgets and authored lifetime. Moving the waypoint redirects later
spawns without editing script coordinates. A missing waypoint reports
`SPAWN_WAYPOINT`; definition and waypoint arguments receive contextual completion.

## Inventory UI behavior

The inventory keyboard/gamepad action, `SystemMenus.openInventory()` and every
sidebar section use the same capability. When denied, the sidebar buttons are
disabled and the visible status says **Inventory access is currently
unavailable.** Inventory menus, open sidebar subsections and inventory-owned ring
confirmation dialogs close safely when a script denies access. Other dialogs,
menus and owners' input locks remain in effect.
Restoring access reapplies normal control and item-eligibility restrictions.

This is an access gate. Inventory can be empty or nonempty under either value.
The laboratory starts with no inventory; automated acceptance seeds a sentinel
balance and proves that the complete intro and later victory leave contents
unchanged.

## Laboratory tour

Open `examples/movement-cutscene-laboratory.tqworld` in the editor and select
Test, or start:

```text
game.html?world=examples/movement-cutscene-laboratory.tqworld
```

The package embeds its sprite sheets and bite video. It needs no external
service, media fetch or API. Its stable World ID is
`world_movement_cutscene_laboratory`.

**Arrival courtyard.** The player begins at `(6,7)` facing west, with inventory
access denied. The director acquires a sequence-owned input token and spawns the
Dog at `dogSpawn`. The Dog reaches `dogApproach` beside the player through normal
pathfinding while the player turns to track it. Tracking stops for the canine
jaw video's `bite` cue. The Dog then passes around the player through `dogEscape`
to `dogExit`, is removed with the normal scripted-removal reason, and releases
temporary controls. Inventory stays denied. A separate courtyard Boulding Ball
continues moving during the input lock. The gatekeeper blocks the east gate
until the later Dog victory.

The Dog has ordinary sight, so it can observe and route around the player during
escape. Its waypoints and optional route are map-owned metadata. Edit the
director's **Scripted sequence** field to change timing or flow; no engine Dog
behavior exists. The `world variable introFinished` guard prevents replay after
save restoration or a later map visit.

**Dog yard.** The courtyard's easternmost entrance leads to the later Dog. Bump
it to start an ordinary battle and defeat it. Its **Before defeat** (`defeat`)
script enables inventory and records `world variable dogDefeated`; the courtyard
gatekeeper subsequently lets the player through. This event is separate from
the introduction's cleanup. The intro Dog and later battle Dog are separate
authored instances, with no stolen-item storage or transfer mechanics.

The other courtyard entrances lead to:

| Room | Authored behavior |
| --- | --- |
| Patrol hall | Two Guards share `guard_patrol`, with distinct home bindings and route indices. Clear sight records the player's location; live pursuit switches to last-seen investigation, then resumes patrol after four out-of-sight Act opportunities. Alternating Touch interactions distract the Guard (zero steps) or frighten it toward home (three steps) for three Act opportunities, then resume its patrol progress. |
| Remembered corridors | Blind and sighted navigators begin with snapshots. Map Load adds new walls and opens remembered walls; the blind navigator discovers the new obstruction on contact and reroutes. |
| Two Sigils | Independent visit-local children and defeat counters. Defeat a Vampire in battle or touch its Sigil; its replacement gains a movement step. Leave/re-enter to reset the visit, or save/restore the same visit to retain progression. |
| Realtime hazard | A Boulding Ball selects its next cell in pure BAStard `movePlan`; committing path/block/contact reactions reverse its intent. A new wall produces ordinary contact learning and a Wall Impact event; an already-known unavailable route reverses without claiming a new physical impact. |

Each portal names its destination region and uses the destination's default
entrance, including travel to and from the memory room's separate region. Each
room has a return entrance near its starting position. No room's extra NPC
steps or media frames advance the gameplay clock. Normal player actions still
use the established clock rules.

## Failure, cancellation and Test diagnostics

Movement tasks retain Phase E's explicit outcomes and time limits. A failed
approach skips the bite and tries to escape. Missing/failed bite media resumes
escape. If either escape leg is blocked, the script prints its chosen fallback
and removes the Dog; it does not silently teleport it. Failure to spawn skips
the intro with a message. These fallbacks finish the scene and release its
temporary token while keeping inventory denied. A later authored victory is
still required to grant access.

Leaving Test cancels movement, tracking, timers, media and sequence locks. Reset
Test to replay a fresh intro; no old callback affects the new session. During
an active sequence, saves retain Phase E's explicit restriction. Completed or
cancelled sequences are not serialized.

In editor Test, expand **NPC belief map (debug)**. The existing viewer now also
selects authored actors without map memory. It shows goal/destination, believed
route, knowledge revision, remaining movement opportunities/last allowance,
spawner, movement owner, active sequences and input-lock owners. Reading the
viewer does not update knowledge. Its timer stops when Test becomes inactive;
the panel is absent in standalone play.

## Rebuild and verification

From `src`:

```sh
node tests/fixtures/createDogBiteOverlay.cjs
node tests/fixtures/createMovementCutsceneWorld.cjs
node tests/suites/BAStard/inventoryAccessTests.cjs
node tests/suites/BAStard/movementCutsceneWorldTests.cjs
node tests/suites/Editor/dogCutsceneBrowser.cjs
```

The optional media rebuild uses installed FFmpeg to encode a one-second,
code-authored jaw animation. Playing or rebuilding the packaged World needs no
FFmpeg installation. The World generator reuses the existing map-memory and
Sigil fixture scripts and embeds existing World-compatible sprite definitions.

The seven inventory cases cover defaults/import validation, typed helpers,
immutable runtime state, gameplay save validation/restoration, fresh-session
versus map-transition behavior, independent control ownership and relocated
waypoint spawns. The nine combined-World cases execute the actual package's
intro, media/path fallbacks, media cancellation, later defeat, Guards, contact
learning, Sigils and input-locked real-time movement.

Firefox acceptance exercises the actual configuration control and package
round-trip, keyboard/sidebar/menu entry points, live scene/cue/facing,
independent locks, full save restoration with both capability values, real combat
settlement, no inventory mutation, no replay, Test stop, debug ownership and
runtime media/path failures in Test and standalone play.

Verification on November 1, 2026: all **84 non-browser Node suite files** pass,
including all seven capability and nine combined-World cases. Firefox 157.0
passes all **20 checks**: four Dog acceptance cases plus 16 movement, waypoint,
map-memory, lifecycle and sequence regressions. There are no failures or skips.
The script-movement browser test now clicks through the stable iframe element
for its music gesture, avoiding Firefox's stale frame-locator timeout. Syntax
and whitespace checks pass; the 97,675-byte, six-map package rebuilds identically
from its checked-in assets.

The [final audit](movement-final-implementation-audit.md) adds Guard moods,
cross-region authored portal traversal and ordinary-modal pause checks to both
browser hosts, with evidence for every mandatory scenario in the plan.

Implementation: `World.js` owns the authored default; `BAStard.js` and
`BAStardEventBridge.js` provide helpers and saved capability state;
`GameControl.js`, `InventorySidebar.js`, `SystemMenus.js` and `game.html` enforce
the UI; `Editor.js`/`editor.html` expose the default; the movement planner and
`EditorPreviewBridge.js` supply read-only diagnostics. Fixtures and the package
contain all story behavior.
