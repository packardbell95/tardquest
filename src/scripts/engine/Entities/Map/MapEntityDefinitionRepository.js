"use strict";

const MapEntityDefinitionBuilder = typeof MapEntityBuilder !== "undefined"
    ? MapEntityBuilder
    : typeof require === "function"
        ? require("./MapEntityBuilder.js")
        : null;

/** Creates and configures runtime map entities from World definitions. */
const MapEntityDefinitionRepository = {
    inventoryCategories: Object.freeze({
        items: "getItemDefinition",
        weapons: "getWeaponDefinition",
        armor: "getArmorDefinition",
        rings: "getRingDefinition",
    }),

    create(definition, world = null) {
        if (! definition || typeof definition !== "object" ||
            Array.isArray(definition) || typeof definition.id !== "string" ||
            definition.id.length === 0) {
            throw new TypeError("A valid map entity definition is required.");
        }
        return this.apply(
            MapEntityDefinitionBuilder(definition.id),
            definition,
            world,
            { resetInventory: true }
        );
    },

    normalizeInventory(inventory = {}, world = null) {
        const source = inventory && typeof inventory === "object" &&
            ! Array.isArray(inventory) ? inventory : {};
        const contents = {
            bitcoins: Number.isSafeInteger(source.bitcoins) &&
                source.bitcoins >= 0 ? source.bitcoins : 0,
        };
        for (const [category, getter] of
            Object.entries(this.inventoryCategories)) {
            const values = source[category];
            contents[category] = values && typeof values === "object" &&
                ! Array.isArray(values)
                ? Object.fromEntries(Object.entries(values).filter(
                    ([id, quantity]) => id &&
                        Number.isSafeInteger(quantity) && quantity > 0 &&
                        (! world || world[getter]?.(id))
                ))
                : {};
        }
        return contents;
    },

    apply(entity, definition, world = null, options = {}) {
        if (! entity || typeof entity !== "object") {
            throw new TypeError("A runtime map entity is required.");
        }
        if (! definition || typeof definition !== "object" ||
            Array.isArray(definition) || typeof definition.id !== "string" ||
            definition.id.length === 0) {
            throw new TypeError("A valid map entity definition is required.");
        }

        if (options.preserveType !== true) {
            entity.type = definition.id;
        }
        entity.definitionId = definition.id;
        entity.name = definition.name ?? definition.id;
        entity.mapCharacter = typeof definition.mapCharacter === "string"
            ? definition.mapCharacter
            : null;
        entity.className = "generic-entity";
        entity.tags = Array.isArray(definition.tags)
            ? [...new Set(definition.tags.filter(tag =>
                typeof tag === "string" && tag.length > 0))]
            : [];
        entity.spriteIds = Array.isArray(definition.spriteIds)
            ? [...new Set(definition.spriteIds.filter(Boolean))]
            : definition.spriteId ? [definition.spriteId] : [];
        if (Number.isSafeInteger(definition.maxPartyMembers) &&
            definition.maxPartyMembers >= 1) {
            entity.maxPartyMembers = definition.maxPartyMembers;
        }
        if (options.resetInventory !== false) {
            entity.inventory.contents = this.normalizeInventory(
                definition.inventory,
                world
            );
        }
        return entity;
    },
};

if (typeof module !== "undefined") {
    module.exports = MapEntityDefinitionRepository;
}
