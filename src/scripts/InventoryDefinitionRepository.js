"use strict";

/** Materializes serializable World inventory definitions for the game runtime. */
const InventoryDefinitionRepository = {
    scriptDispatcher: null,
    primaryUseDispatcher: null,
    afterUseDispatcher: null,
    canUseDispatcher: null,
    equipmentDispatcher: null,

    applyWorld(world) {
        ITEMS = this.createRuntimeDefinitions(
            world.getItemDefinitions(),
            "item"
        );
        WEAPONS = this.createRuntimeDefinitions(
            world.getWeaponDefinitions(),
            "weapon"
        );
        ARMOR = this.createRuntimeDefinitions(
            world.getArmorDefinitions(),
            "armor"
        );
        RINGS = this.createRuntimeDefinitions(
            world.getRingDefinitions(),
            "ring"
        );

        return {
            items: ITEMS,
            weapons: WEAPONS,
            armor: ARMOR,
            rings: RINGS,
        };
    },

    createRuntimeDefinitions(definitions, type) {
        const runtimeDefinitions = {};
        for (const definition of definitions ?? []) {
            const runtimeDefinition = structuredClone(definition);

            if (type === "item") {
                const declaredEffect =
                    ItemEffectService.effectType(runtimeDefinition) !== false;
                runtimeDefinition.afterUse = (actor, target, context) =>
                    (this.afterUseDispatcher ?? this.scriptDispatcher)?.(
                        definition.id, actor, target, context);
                runtimeDefinition.usePolicy =
                    ItemUseCoordinator.normalizePolicy(runtimeDefinition);
                runtimeDefinition.usage = {
                    availability: runtimeDefinition.usePolicy.contexts,
                    uiRoute: runtimeDefinition.usePolicy.target.kind === "member"
                        ? { path: runtimeDefinition.usePolicy.target.allegiance ===
                            "enemy" ? "enemyPartyPicker" : "playerPartyPicker",
                            options: {} }
                        : null,
                    consumedAfterUse:
                        runtimeDefinition.usePolicy.consumption === "onSuccess",
                };
                runtimeDefinition.use = declaredEffect ? (actor, target) =>
                    ItemEffectService.use(runtimeDefinition, actor,
                        target ?? actor) : (() => {
                    console.warn(
                        "This item does not have a configured use effect",
                        { itemId: definition.id }
                    );
                    return false;
                });
            }

            if (["weapon", "armor", "ring"].includes(type)) {
                runtimeDefinition.afterEquip = (actor, slot) =>
                    this.equipmentDispatcher?.(type, definition.id,
                        "equip", actor, slot);
                runtimeDefinition.afterRemove = (actor, slot) =>
                    this.equipmentDispatcher?.(type, definition.id,
                        "remove", actor, slot);
            }

            runtimeDefinitions[definition.id] = Object.freeze(
                runtimeDefinition
            );
        }

        return Object.freeze(runtimeDefinitions);
    },

};

if (typeof module !== "undefined" && module.exports) {
    module.exports = InventoryDefinitionRepository;
}
