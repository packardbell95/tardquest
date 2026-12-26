# BAStard commerce

Buying and selling are atomic inventory operations. The script owner is the
merchant or other trading entity, and the referenced entity is the
counterparty.

## Syntax

Sell stock from the script owner to another entity:

```text
sell 1 "smallHeal" item to @player for 8 bitcoins
```

Buy stock from another entity into the script owner's inventory:

```text
buy 1 "smallHeal" item from @player for 4 bitcoins
```

The bitcoin value is the total price for the complete transaction, not a
per-unit price. A script can calculate that value first when it needs bulk,
trait, reputation, or merchant-specific pricing:

```text
set totalPrice to unitPrice * requestedQuantity
call sell requestedQuantity "smallHeal" items to @player
    for totalPrice bitcoins into completed
```

Singular and plural inventory categories and `bitcoin`/`bitcoins` are
interchangeable.

## Results and validation

A bare statement performs the transaction without retaining its result. Use
`call ... into variable` when the script needs to react to success or failure:

```text
call sell 1 "smallHeal" item to @player for 8 bitcoins into completed
if completed then
    print "Thank you."
else
    print "The trade could not be completed."
end
```

Before committing, the engine validates:

- both participants and their inventories;
- the inventory definition and category;
- the source's complete requested stock;
- the payer's complete bitcoin amount;
- the recipient's carrying capacity; and
- safe integer limits for resulting quantities and balances.

If any check fails, the operation returns `false` and neither inventory is
changed. On success, stock and bitcoins are committed together before
inventory-change events observe the result.

Commerce commands are side effects and cannot run from decision handlers such
as `movePlan` or `battlePlan`.

## Merchant scope

This milestone uses an entity's ordinary inventory. It does not restore random
stock chances or impose one global merchant. Each merchant entity can carry
different stock and calculate different prices in its own scripts.

The generated trade menu below enumerates authored wares and builds persistent
Menu actions around these atomic operations. A separate merchant-stock field
can still be added later without changing the BAStard transaction wording.

## Generated trade menus

`trade with` opens a persistent Menu interaction using the script owner's
inventory as merchant stock:

```text
trade with @player
```

The default selling rate is 100 percent of each definition's base price. The
default buying rate is 50 percent. A script can override either rate:

```text
call trade with @player selling at 125 percent and buying at 40 percent
    into tradeOutcome
```

Each merchant can also name a pricing function:

```text
function merchantPrice action category definitionId
    basePrice listedPrice customer
    if definitionId is "smallHeal" then
        return 12
    end
    return listedPrice
end

trade with @player using prices from merchantPrice
```

The six parameters are:

1. `action`: `"buy"` when the customer buys from the merchant, or `"sell"`
   when the customer sells to the merchant;
2. `category`: `"items"`, `"weapons"`, `"armor"`, or `"rings"`;
3. `definitionId`: the ware's definition ID;
4. `basePrice`: the definition's unmodified base price;
5. `listedPrice`: the price after the command's selling or buying percentage;
   and
6. `customer`: the entity passed to `trade with`.

The function must return a nonnegative whole-number unit price. Returning
`false` omits that ware from this merchant's menu. Percentage rates run first,
so a callback can accept `listedPrice`, replace it outright, or adjust it using
merchant state and read-only engine queries.

Pricing functions must be pure: they can read state and use query helpers, but
cannot set persistent variables, print, open menus, play effects, or run other
commands. The compiler rejects an effectful pricing function. This is important
because the Menu system reevaluates prices whenever it refreshes its pages.

The command blocks only that script invocation until the trade menu closes.
Its result is `"completed"`, `"cancelled"`, or `"failed"`. As with other
suspending commands, retriggering or unloading its owner cancels the old
interaction.

The root page offers **Buy**, **Sell**, and **Leave**. Buy uses the script
owner's current stock; Sell uses the counterparty's current inventory. Each
path first lists the nonempty **Items**, **Weapons**, **Armor**, and **Rings**
categories in that order. Category pages show the number of distinct wares and
their total units. Selecting a category opens its current stock list.

Each stock entry shows its calculated per-unit price and available quantity.
Selecting an entry asks for a quantity through the normal player text input.
The quantity must be an unpadded positive whole number no greater than the
available stock.

The complete quantity and total price are submitted as one atomic transaction.
Afterward, the menu refreshes from committed inventory state, so exhausted
stock disappears immediately. Cancelling the quantity request does not attempt
a transaction or close the trade menu.

Prices are rounded to the nearest whole bitcoin before the optional pricing
function runs. Rates must be between 0 and 10,000 percent. Definitions with no
valid nonnegative base price are omitted. Invalid pricing results are reported
and omitted without closing the menu. The same atomic transaction checks apply
to every menu selection.

The root title and portrait follow normal Menu defaults: the owner's leader,
then the owner entity. Child Buy and Sell pages inherit the portrait and add
their titles to the breadcrumb trail.

Generated trade menus use ordinary entity inventory. A separate merchant-stock
field can still be added later without changing the basic `trade with` command.

## Complete merchant example

Suppose an entity definition named `villageMerchant` has this authored
inventory in the editor:

| Inventory | Definition | Quantity |
|---|---|---:|
| Bitcoins | — | 200 |
| Items | `smallHeal` | 8 |
| Items | `antidote` | 3 |
| Weapons | `ironSword` | 1 |
| Rings | `rubyRing` | 1 |

The IDs must refer to existing inventory definitions. The quantities become
this merchant instance's starting stock; the generated menu reads its current
runtime inventory whenever it refreshes.

Place the pricing function in the entity definition's **Common** script:

```text
function merchantPrice action category definitionId
    basePrice listedPrice customer
    # The merchant refuses to purchase this item.
    if action is "sell" and definitionId is "cursedTonic" then
        return false
    end

    # This merchant always sells Small Heal for seven bitcoins.
    if action is "buy" and definitionId is "smallHeal" then
        return 7
    end

    # Another interaction can persistently unlock this discount.
    if discountUnlocked and action is "buy" then
        return listedPrice * 90 // 100
    end

    # Give customers with little money a larger buying discount.
    if action is "buy" and quantity of bitcoins in inventory of customer
        is less than 20 then
        return listedPrice * 80 // 100
    end

    return listedPrice
end
```

Then place the interaction in the entity definition's **Touch** event:

```text
dialog "Welcome. Take a look at what I have."

call trade with @player selling at 120 percent and buying at 45 percent
    using prices from merchantPrice into tradeOutcome

if tradeOutcome is "failed" then
    print "The merchant menu could not be opened."
else
    dialog "Come again."
end
```

Touching an instance now opens its trade menu. The player buys from that
instance's current inventory and sells from the player's inventory. The base
percentage is calculated first, then `merchantPrice` can replace it, discount
it, or hide the ware. Each placed merchant keeps independent inventory and
BAStard state even when several instances share this definition.
