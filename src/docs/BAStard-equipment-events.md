# Equipment events

Definitions → Equipment → Weapons, Armor, and Rings now expose **Common
functions**, **Equip**, and **Remove** script editors. They use the same syntax,
highlighting, completion, and clickable diagnostics as other BAStard editors.

Source is stored in `scripts.common.source`, `scripts.events.equip.source`, and
`scripts.events.remove.source`. Common functions are shared between the two
events and do not run automatically. Blank/comment-only events do nothing.
Malformed source data is rejected atomically; invalid BAStard source remains
editable and reports compilation errors.

## Event order

The engine performs equipment validation, inventory transfers, and the
equipment change first. On replacement, the old definition's Remove event
runs, followed by the new definition's Equip event. Both observe the completed
replacement, including effective stat and trait changes. Explicit removal runs
Remove once.
Removing from an empty equipment position, missing stock, unmet requirements,
invalid ring hands,
and failed inventory deduction do not run events.

Failed armor/ring deductions now retain the previous equipment. Script errors
are reported without undoing a successful change or preventing the subsequent
Equip event. Existing UI equipment-change callbacks remain in place.

Re-equipping the same definition from another available inventory unit is still
a replacement: Remove followed by Equip. Two rings of the same definition share
script variables but provide different hands.

## Context

| Value | Meaning |
| --- | --- |
| `event name` | `"equip"` or `"remove"` |
| `event equipmentId` | Equipment definition ID |
| `event equipmentType` | `"weapon"`, `"armor"`, or `"ring"` |
| `event hand` | `"left"` or `"right"` for rings; otherwise `false` |
| `event actor` | Party member whose equipment changed |
| `event entity` | That member's map entity |

`event target` equals `event actor` (the member), and `event targetEntity`
equals `event entity` (the parent Map Entity). The bare contextual aliases
`entity`, `actor` and `target` all refer to that parent. Member fact queries (`member id`, `member type`, `member name`,
`member hp`, `member max hp`, `member alive`) work in both events. Member facts
are read-only snapshots after the equipment change. Battle decision helpers
remain limited to Battle plan.

Audio and sprite commands work as in Touch, Enter, and item Use. For example:

Common:

```text
function announce
    print "{{ member name event actor }}: {{ event name }} {{ event equipmentId }}."
end
```

Equip:

```text
increment equips by 1
call announce
play sound "equip"
```

Remove:

```text
call announce
print "Hand: {{ event hand }}."
```

Replace `"equip"` with an imported sound ID. These scripts respond to equipment
changes; engine definitions still control requirements, modifiers, and inventory
ownership. Assigning initial equipment directly to a member's fields bypasses
these hooks; runtime equip/unequip methods invoke them.

## Lifetime and preview

Unqualified variables belong to the equipment definition's runtime scope,
separately for each equipment type and ID. They are shared across wearers and
ring hands, survive preview Apply and map changes, and clear on Reset. State
can now be exported through the BAStard save-state foundation. Store scalar
facts or stable IDs rather than retaining transient event/member references
between invocations. Complete gameplay saves combine this state with party,
inventory, map, and entity state.

The editor preview dispatches events for bound, active map entities. Retired
actors cannot trigger current-world scripts. Equipment definitions and sources
survive world serialization. There are no per-inventory-unit overrides in this
milestone.

## Validation

149 regression checks pass, including real PartyMember equipment methods,
replacement ordering, deduction failures, callback failures, source round-trip,
actual editor fields, live preview dispatch, both ring hands, and state across
preview updates. Focused preview tests invoke equipment methods directly rather
than navigating the complete inventory UI.
