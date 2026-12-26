# Party-member assignment script editors

Select a placed entity in Map. Each member in its **Party** list now has a
collapsible **BAStard overrides** section, labeled with the member assignment
ID. It contains independent **Common functions** and **Battle plan** editors.
They provide the same line numbers, highlighting, completion, themes, and
clickable diagnostics as definition editors.

## Inheritance

- Blank or valid comment-only fields inherit the Party Member definition.
- Common and Battle plan override independently.
- A Common override replaces the complete definition Common section.
- `return false` in Battle plan explicitly takes no action.
- Invalid overrides remain editable and report an error; they do not silently
  fall back to the definition.

Changing a Party Member definition's script refreshes diagnostics for its
currently displayed assignments. An inherited error opens the definition's
original source read-only. A local error selects the range in that assignment's
editor. The collapsed summary also indicates when scripts contain errors.

## Example

Give a Party Member definition this default Battle plan:

```text
set chosenTarget to battle member with lowest hp "opponents"
return attack chosenTarget
```

Assign it twice to a placed entity. Leave one assignment's fields blank and
put the following in the other's Battle plan:

```text
return false
```

In Test, the first member attacks and the second waits. Both retain separate
variable state. Reordering the party changes roster order, while the source
and state remain associated with each stable assignment ID.

## Data and lifecycle

Assignment source uses the existing `assignment.scripts.common.source` and
`assignment.scripts.events.battlePlan.source` fields. No new storage format is
required. Changes save into the in-memory world immediately and apply when
Test is selected. They survive world serialization. Runtime variables and HP
retain the previous Apply/Reset behavior and participate in game saves.
Recruited members retain the stable authored assignment that owns their script;
loading a save or revisiting the source map does not duplicate them or return
them to their former entity.

Removing members, switching selections, or hiding the inspector disposes the
retired editor instances and their input listeners. Editing source does not
rebuild its editor, preserving focus and undo during normal typing.

## Verification

138 focused checks pass across compiler, storage, registry, battle, item,
audio, code editor, movement, and map-music suites. Chromium covers independent
assignment editing, world round-tripping, local and inherited diagnostic
navigation, reordering, retired listener cleanup, removal, hiding, and actual
preview attack/wait queues. Full animated combat remains a manual check.

The legacy eventTests.cjs suite's obsolete checkbox/DOM assertions remain
outside this gate.
