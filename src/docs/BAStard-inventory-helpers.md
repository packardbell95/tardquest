# BAStard inventory helpers

This milestone exposes inventory data through neutral engine helpers. It does
not require an entity to be a particular merchant type, and it does not reuse
the random-stock behavior in the legacy merchant factory.

## Queries

Queries default to the script owner:

```text
set potionCount to quantity of "smallHeal" items
set availableMoney to quantity of bitcoins
set potionName to name of "smallHeal" item
set basePrice to price of "smallHeal" item
```

An explicit inventory owner can be selected when necessary:

```text
set playerMoney to quantity of bitcoins in inventory of @player
set playerPotions to quantity of "smallHeal" items in inventory of @player
```

Categories are contextual grammar terms rather than strings. Singular and
plural forms are interchangeable: `item`/`items`, `weapon`/`weapons`,
`ring`/`rings`, and `bitcoin`/`bitcoins`. `armor` uses the same spelling in
either case. Missing inventories and quantities read as zero. An unknown
definition's name or price reads as `false`.

## Changes

Changes also default to the script owner:

```text
give 2 "smallHeal" items
take 1 "smallHeal" item
give 5 bitcoins
take 3 bitcoin
```

Use a labeled entity clause when the recipient is different:

```text
give 1 "smallHeal" item to @player
take 1 "smallHeal" item from @player
give 10 bitcoins to @player
take 10 bitcoin from @player
```

These commands return a Boolean when called with `call ... into result`.
Unknown definitions, unavailable entities, insufficient stock, and
insufficient currency return `false`. Inventory-changing commands are rejected
in `movePlan` and `battlePlan`, like other side-effecting commands.

The earlier category-string forms such as `inventory count "items" ...` and
`give inventory "items" ...` are intentionally not retained as aliases.

## Equipment expressions

Equipment belongs to party members rather than map entities. Conditions accept
an optional `a` or `an`; the interpreter does not enforce grammatical agreement:

```text
if healer has an "ironSword" weapon equipped then
    print "The sword is ready."
end

if healer has a "rubyRing" ring equipped on left hand then
    print "The left ring matches."
end
```

A ring check without a hand accepts either hand. Retrieval requires a hand for
rings because two different rings may be equipped:

```text
set weaponId to weapon equipped by healer
set armorId to armor equipped by healer
set leftRingId to ring equipped by healer on left hand
```

These expressions require a party-member reference. Passing an entity reference
produces a type diagnostic.

## Runtime state

Preview entity inventories now retain bitcoins, items, weapons, armor, and
rings across Apply and map revisits. Reset restores the authored starting
inventory. A change to authored starting inventory also replaces the retained
preview inventory on the next Apply.

## Commerce boundary

Atomic buying and selling are now available. See
[BAStard commerce](BAStard-commerce.md). These operations use the script
owner's inventory as the merchant inventory and accept a price calculated by
the script. This permits prices to depend on the merchant, player traits, or
script state without putting those rules in the inventory adapter.

A separate authored merchant-stock model remains future work. Generated stock
menus use direct `Menu` definitions, and commerce operations intentionally do
not use legacy random stock chances.
