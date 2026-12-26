"use strict";

/** Authored World quest definitions. Runtime progress lives elsewhere. */
const QuestDefinitionSchema = {
    events: Object.freeze(["start", "update", "complete", "fail"]),

    isId(id) {
        return typeof id === "string" &&
            /^[A-Za-z0-9_-]+$/.test(id) &&
            id !== "prototype" && !Object.hasOwn(Object.prototype, id);
    },

    isValue(value) {
        return typeof value === "string" ||
            typeof value === "boolean" ||
            typeof value === "number" && Number.isFinite(value);
    },

    normalize(definition) {
        if (!definition || typeof definition !== "object" ||
            Array.isArray(definition) || !this.isId(definition.id)) {
            throw new TypeError("Quest requires a valid ID.");
        }
        if (typeof definition.title !== "string" ||
            !definition.title.trim() ||
            typeof definition.description !== "string") {
            throw new TypeError("Quest requires a title and description.");
        }
        const initialProperties = definition.initialProperties ?? {};
        if (!initialProperties || typeof initialProperties !== "object" ||
            Array.isArray(initialProperties)) {
            throw new TypeError("Quest initial properties must be an object.");
        }
        const properties = Object.create(null);
        for (const [id, value] of Object.entries(initialProperties)) {
            if (!this.isId(id) || !this.isValue(value)) {
                throw new TypeError(`Invalid quest property: ${id}`);
            }
            properties[id] = value;
        }
        const scripts = definition.scripts ?? {};
        if (!scripts || typeof scripts !== "object" ||
            Array.isArray(scripts) || Object.keys(scripts).some(
                name => !this.events.includes(name))) {
            throw new TypeError("Invalid quest script sections.");
        }
        const normalizedScripts = {};
        for (const eventName of this.events) {
            const source = scripts[eventName] ?? "";
            if (typeof source !== "string") {
                throw new TypeError("Quest scripts must contain text.");
            }
            normalizedScripts[eventName] = source;
        }
        return {
            id: definition.id,
            title: definition.title.trim(),
            description: definition.description,
            initialProperties: { ...properties },
            scripts: normalizedScripts,
        };
    },
};

if (typeof module !== "undefined" && module.exports) {
    module.exports = QuestDefinitionSchema;
}
