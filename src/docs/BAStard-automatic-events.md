# Automatic BAStard map entity events

For definition defaults and instance overrides, see
[BAStard-definition-scripts.md](BAStard-definition-scripts.md). With that
update, callback activation uses the resolved event source: an empty instance
field inherits its definition's event, if present.

This update targets `src(20260913-042725).zip`. Extract the update archive
over that project root. It contains only changed files and this note.

The instance editor exposes Common functions, Touch, Movement Destination,
Before Move, After Move, and Enter source fields. All fields are editable
without enabling checkboxes. Draft source,
including comments and invalid code, remains stored on the selected instance.

When the Test preview applies the world, each instance's scripts compile
together. The bridge registers `onTouch` or `onEnter` only if the corresponding
compiled event contains at least one instruction. Missing, empty, whitespace,
and comment-only event sources register no callback. Common functions alone
do not activate events. An explicit `return` counts as executable code;
activation does not attempt to predict whether execution will have an effect.

An active Touch callback blocks normal movement onto the entity's space.
An Enter-only entity allows movement and runs Enter after an actual step
onto its space. Both callbacks may exist, but Touch blocks ordinary entry.
Movement Destination is a pure planning callback. Before Move and After Move
run synchronously around an actual committed coordinate change and expose
`fromX`, `fromY`, `toX`, `toY`, and cardinal `direction` event facts. They do
not run for blocked movement, turns, no-op coordinates, or teleports. Commands
are allowed in these commit events, but commands that suspend are rejected.
Legacy placement `properties.blocksMovement` values remain stored but no
longer control the behavior of these authored preview instances.

Clearing an event removes its callback on the next preview application.
The existing preview state preservation and reset behavior is unchanged.
Compilation errors appear in editor diagnostics and in preview output at
load time. Because common code and events compile as one program, a compile
error anywhere in that program prevents both callbacks from registering.
Runtime errors continue to be reported when an event executes.

## Try it

Select a map entity instance. Leave Touch empty and enter this in Enter:

```text
increment visits
print "Entered {{ visits }} times."
```

Open the Test tab and step onto the entity. Move away and back to increment
the count. Move the script to Touch and clear Enter to try a blocking
interaction. Replace both sources with comments to leave both events inactive.

## Validation

The BAStard runtime, storage, and event suites pass (75 assertions registered
as tests), along with the standalone demo under Node's test runner:

```sh
node --test tests/suites/BAStard/*.cjs
```

Coverage includes callback presence, legacy collision properties, comment-only
source, shared helper calls, invalid source, editor input events, source edits,
instance state, and the game's actual movement and preview-apply functions
in a VM with host stubs. Printed output is checked in both preview output and
the battle log. No visual browser test was performed.

The uploaded battle-log printing change and Images/Definitions ordering are
preserved.
