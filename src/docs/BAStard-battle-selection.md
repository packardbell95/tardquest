# Battle member selection helpers

Battle plans can now ask the engine to select or filter members without
implementing those scans in BAStard. Queries read the current battle snapshot;
they do not change HP, spend items, queue attacks, or alter script variables.
They are available in battlePlan and Common functions invoked by battlePlan.
The code editor obtains their highlighting and completion from the registry.

## Queries

| Syntax | Result |
| --- | --- |
| `battle member with lowest hp "opponents"` | Living member with the smallest current HP, or false |
| `battle member with most missing hp "allies"` | Living injured member with the largest HP deficit, or false |
| `battle member count of type "opponents" "minion"` | Number of living members matching that type |
| `battle member of type at "opponents" "minion" 0` | Member at index zero of the living matching group, or false |
| `member type reference` | Type ID, or false for an absent member reference |

The only sides are `"allies"` and `"opponents"`, relative to the planning actor.
The acting member participates in ally selection. These queries exclude dead
members. The existing `battle member count` and `battle member at` continue
to include dead members in their original roster.

Lowest HP compares absolute current HP. Most missing HP compares
`effective maximum HP - current HP`, excluding members with no deficit.
For example, 3/5 HP is lower current HP than 8/20, but 8/20 has more damage
to heal. Both selectors resolve equal scores by original party roster order.

For authored members, type means the Party Member definition ID, independent
of the assignment ID, display name, sprite, or owning Map Entity definition.
For legacy members it uses their runtime `type`, or empty text when untyped.
Type IDs are case-sensitive; there are no wildcard or substring matches.
Unknown types count as zero. Filtered indexes are zero-based; beyond the
matching group returns false, and negative/noninteger indexes are errors.

## Optional type filtering on HP selectors

Both HP selectors accept an optional `of type` clause:

```text
set chosenTarget to battle member with lowest hp "opponents" of type "minion"
return attack chosenTarget
```

```text
set chosenTarget to battle member with most missing hp "allies" of type "fighter"
return use "smallHeal" item on chosenTarget
```

Omitting the clause considers all types; a filter value of false does the same.
If no living member matches, the selector returns false. The missing-HP
selector also returns false when every matching member is healthy.

## Example: attack the weakest living opponent

```text
set chosenTarget to battle member with lowest hp "opponents"
return attack chosenTarget
```

## Example: heal the party member with the most damage

Configure smallHeal and largeHeal as healing items, stock them on the Entity
definition, and enable Can use items on the acting Party Member definition.
This selects the biggest deficit, then prefers a small heal when it can fully
cover that deficit. If no item action is usable, it attacks instead.

```text
set chosenTarget to battle member with most missing hp "allies"
if chosenTarget then
    set currentHp to member hp chosenTarget
    set maximumHp to member max hp chosenTarget
    set missingHp to maximumHp - currentHp
    set smallAmount to item heal amount "smallHeal" chosenTarget
    if smallAmount is missingHp then
        set decision to use "smallHeal" item on chosenTarget
        if decision then
            return decision
        end
    end
    set decision to use "largeHeal" item on chosenTarget
    if decision then
        return decision
    end
    set decision to use "smallHeal" item on chosenTarget
    if decision then
        return decision
    end
end
set chosenTarget to battle member with lowest hp "opponents"
return attack chosenTarget
```

## Example: favor minions while they remain alive

```text
set count to battle member count of type "opponents" "minion"
if count is greater than 0 then
    set chosenTarget to battle member of type at "opponents" "minion" 0
else
    set chosenTarget to battle member with lowest hp "opponents"
end
return attack chosenTarget
```

Filtering identifies candidates. Action queries and the engine still decide
whether a selected member is a legal target. Current selectors do not themselves
filter by attack restrictions, item stock, visibility, or abilities.

## Verification

131 focused checks pass across compiler, registry, storage, battle, item,
audio, code editor, movement, and map-music suites. Tests cover living/dead
members, ties, differing maximum HP, healthy parties, exact type identity,
filtered indexes, optional clauses, and source diagnostics. Chromium checks
exercise these selectors through the actual editor fields and preview attack
and heal queues. Full animated combat remains a manual check.

General custom predicates, status/ability filters, and new action/effect types
remain future additions to the same helper registry.
