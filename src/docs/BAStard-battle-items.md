# Healing items in BAStard battle plans

This milestone lets a battle plan inspect inventory, estimate a heal, and
return an item action. Inspection never invokes an item's use function. The
engine validates and executes the action, then consumes the item and advances
the turn. Member-selection shortcuts are documented in
[BAStard-battle-selection.md](BAStard-battle-selection.md).

## Editor setup

1. Create or select an Item definition. Under **Use effect**, choose
   **Heal a living party member**, then set **HP restored** to a positive integer.
2. Select the Entity definition that will carry the items. Under **Starting
   items**, set the quantity for each item. Every member of that entity shares
   this inventory.
3. Select the Party Member definition that will act as the healer. Enable
   **Can use items** and enter its **Battle plan**.
4. Assign that party member to the entity in Map. In Test, bump the entity to
   start an encounter using `start battle` in its Touch script. Damage creates
   an opportunity to use a healing item.

Declarative heals are available in exploration and battle and are consumed
only after successful use. They heal living members of the actor's own party.
They cannot revive members, heal opponents, or consume items at full health.
Equipment can override the member's effective item-use permission.

## Helpers

All three queries are available within battlePlan and its Common functions.

| Syntax | Result |
| --- | --- |
| `quantity of "smallHeal" items` | Quantity in the actor's shared inventory; zero if absent |
| `item heal amount "smallHeal" target` | Estimated HP restored, capped by missing HP; false for an unsupported item or invalid target |
| `use "smallHeal" item on target` | Current legal item action reference, or false |

The heal estimate does not imply that an item is in stock or usable by the
actor. A full-health valid ally has an estimated heal of zero. The action query
checks stock, permissions, battle restrictions, party membership, and target
health. Use the action result to decide whether to return it.

The returned action describes a decision; it does not apply a heal immediately.
Like attack actions, item action references last for this invocation only.

## Example: pick a suitable heal, otherwise attack

Configure `smallHeal` to restore 5 HP and `largeHeal` to restore 50 HP. Stock
both on the Entity definition. This example heals the acting member, preferring
smallHeal when it can cover the damage. A missing largeHeal falls back to a
partial smallHeal. A healthy actor attacks the first living opponent.

```text
set actorRef to battle actor
set currentHp to member hp actorRef
set maximumHp to member max hp actorRef
set missingHp to maximumHp - currentHp
if missingHp is greater than 0 then
    set smallAmount to item heal amount "smallHeal" actorRef
    if smallAmount is missingHp then
        set decision to use "smallHeal" item on actorRef
        if decision then
            return decision
        end
    end
    set decision to use "largeHeal" item on actorRef
    if decision then
        return decision
    end
    set decision to use "smallHeal" item on actorRef
    if decision then
        return decision
    end
end
set count to battle member count "opponents"
set index to 0
loop count times
    set chosenTarget to battle member at "opponents" index
    if member alive chosenTarget then
        return attack chosenTarget
    end
    increment index by 1
end
return false
```

To heal a teammate, obtain a member reference using `battle member at "allies"`
and pass that reference to the same estimate/action helpers. Roster indexes
are zero-based and include dead members; the action query rejects dead targets.

## Data and execution

An Item definition stores `effect: { type: "heal", amount: 5 }`.
An Entity definition stores quantities in `inventory.items`, for example
`{ smallHeal: 2, largeHeal: 1 }`. A Party Member definition stores item-use
permission in `traits.canUse`. These fields survive world serialization.
The runtime repository creates the item-use adapter from the declared effect;
inspection and execution use the same effect service and effective maximum HP.

The queue validates the selected action again. Execution rechecks current
stock, effective permission, target health, and restrictions. If another member
has already used the final item, or the target has died or become healthy,
the action fails without consuming an item and the turn advances. Healing
items are not retargeted to opponents. A successful heal consumes one item
before the next turn proceeds.

Remaining inventory survives Apply and map revisits in the same preview
session. Reset restores the configured starting inventory. Changing starting
quantities replaces the preview inventory on Apply. Runtime stock is not yet
saved into world content.

## Scope and verification

This first effect contract supports fixed-amount healing. Legacy JavaScript
item behavior continues to work through its existing adapter, but its arbitrary
functions are not inspected or offered to BAStard plans. Configuring a declared
heal supplies an inspectable effect, including for an existing item ID. Damage,
revival and status effects remain subsequent work. Post-success Use handlers
are documented in [BAStard-item-use-events.md](BAStard-item-use-events.md).
Member selection and type filters are now available in
[BAStard-battle-selection.md](BAStard-battle-selection.md).

125 focused checks pass across compiler, registry, storage, battle, items,
audio, code editor, movement, and music suites. Chromium verifies the actual
editor fields, queued healing action, HP/consumption, Apply preservation, and
Reset restoration. Encounter presentation is suppressed in the focused battle
checks; a full animated combat playthrough remains a manual check. The legacy
eventTests.cjs suite's obsolete checkbox/DOM assertions remain outside this gate.

Item Common and post-success Use editors are now available; see
[BAStard-item-use-events.md](BAStard-item-use-events.md).
