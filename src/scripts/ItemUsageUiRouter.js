"use strict";

/**
 * Handles the UI routing for item usage
 */
const ItemUsageUiRouter = {
    route: function(itemId, actor, onItemUsed) {
        const item = ITEMS[itemId];
        if (! item) {
            console.error("Failed to find item", { itemId });
            return;
        }

        const usageFunction = async (itemId, actor, target, context) => {
            let itemUsedSuccessfully = true;

            if (BattleSystem.isActive) {
                // We can't check if the item was used successfully since this
                // just queues the item's use for the battle's action phase
                itemUsedSuccessfully = BattleSystem.useItem(
                    actor, itemId, target, context);
            } else {
                itemUsedSuccessfully =
                    await actor.useItem(itemId, target, context);
                InventorySidebar.refreshItem(itemId);
            }

            console.log({ itemId, itemUsedSuccessfully });
            onItemUsed?.(itemUsedSuccessfully);
            GameControl.showPlayerPartySection(); // Reset click handlers
            GameControl.CursorUi.close();
            menu.focus();
        };

        const policy = ItemUseCoordinator.normalizePolicy(item);
        const context = {
            name: BattleSystem.isActive ? "battle" : "exploration",
        };
        let routePath = item.usage.uiRoute?.path ?? null;
        if (policy.target.kind === "member") {
            routePath = policy.target.allegiance === "enemy"
                ? BattleSystem.isActive ? "enemyPartyPicker" : null
                : "playerPartyPicker";
        }

        console.log("🎒 Using item", { itemId, actor, path: routePath });

        switch (routePath) {
            case "inputBox":
                GameControl.openPlayerTextInputBox(
                    playerMessage => usageFunction(
                        itemId,
                        actor,
                        null,
                        { message: playerMessage.trim() }
                    ),
                    null, // @TODO Do we need to close the UI here?
                    item.usage.uiRoute?.options,
                );
                break;

            case "playerPartyPicker":
                const eligibleTargets = ItemUseCoordinator.eligibleTargets(
                    item,
                    actor,
                    actor.parent?.party,
                    context,
                    itemId
                );
                const canOpenPartyPicker = eligibleTargets.length > 0;

                if (! canOpenPartyPicker) {
                    if (! policy.target.required && ! BattleSystem.isActive) {
                        usageFunction(itemId, actor, null, {});
                    }
                    break;
                }

                menu.blur();
                GameControl.CursorUi.initialize("player party", true);
                GameControl.showPlayerPartySection(selectedTarget =>
                    usageFunction(itemId, actor, selectedTarget, {}),
                    true,
                    eligibleTargets
                );
                break;

            case "enemyPartyPicker":
                const eligibleEnemies = ItemUseCoordinator.eligibleTargets(
                    item,
                    actor,
                    BattleSystem.enemyEntity?.party,
                    context,
                    itemId
                );
                if (eligibleEnemies.length === 0) {
                    break;
                }

                menu.blur();
                GameControl.CursorUi.initialize("enemy party", true);
                GameControl.showEnemyPartySection(selectedTarget =>
                    usageFunction(itemId, actor, selectedTarget, {}),
                    true,
                    eligibleEnemies
                );
                break;

            default:
                usageFunction(itemId, actor, null, {});
                break;
        }
    },
};
