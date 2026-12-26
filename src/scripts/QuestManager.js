"use strict";

const QuestRuntimeSchema = typeof QuestDefinitionSchema !== "undefined"
    ? QuestDefinitionSchema
    : typeof require === "function"
        ? require("./QuestDefinitionSchema.js")
        : null;

/** World-scoped quest progress, independent of BAStard and presentation. */
class QuestManager {
    #getWorld;
    #getContext;
    #states = Object.create(null);
    #listeners = new Set();

    constructor(options = {}) {
        if (typeof options.getWorld !== "function") {
            throw new TypeError("QuestManager needs getWorld().");
        }
        this.#getWorld = options.getWorld;
        this.#getContext = options.getContext ?? (() => null);
        if (typeof this.#getContext !== "function") {
            throw new TypeError("Quest context provider must be a function.");
        }
    }

    #definition(id) {
        return this.#getWorld()?.getQuestDefinition?.(id) ?? null;
    }

    #emit(type, questId = null, details = {}) {
        const event = Object.freeze({
            type,
            questId,
            ...structuredClone(details),
        });
        for (const listener of [...this.#listeners]) {
            try {
                listener(event);
            } catch (error) {
                // A UI subscriber must never interfere with quest progression.
                console.error("Quest subscriber failed", error);
            }
        }
    }

    subscribe(listener) {
        if (typeof listener !== "function") {
            throw new TypeError("Quest subscriber must be a function.");
        }
        this.#listeners.add(listener);
        return () => {
            this.#listeners.delete(listener);
        };
    }

    #origin(context) {
        if (context === null || context === undefined) {
            return null;
        }
        if (!context || typeof context !== "object" ||
            Array.isArray(context)) {
            throw new TypeError("Invalid quest origin.");
        }
        const origin = {
            regionId: context.regionId ?? null,
            mapId: context.mapId ?? null,
            entityId: context.entityId ?? null,
            x: context.x ?? null,
            y: context.y ?? null,
        };
        for (const key of ["regionId", "mapId", "entityId"]) {
            if (origin[key] !== null &&
                (typeof origin[key] !== "string" || !origin[key])) {
                throw new TypeError(`Invalid quest origin ${key}.`);
            }
        }
        for (const key of ["x", "y"]) {
            if (origin[key] !== null &&
                (!Number.isSafeInteger(origin[key]) || origin[key] < 0)) {
                throw new TypeError(`Invalid quest origin ${key}.`);
            }
        }
        return origin;
    }

    getStatus(id) {
        if (!this.#definition(id)) {
            return null;
        }
        return this.#states[id]?.status ?? "notStarted";
    }

    getState(id) {
        return this.#states[id]
            ? structuredClone(this.#states[id]) : null;
    }

    getJournalEntries(options = {}) {
        const statuses = options.statuses ?? [
            "active", "completed", "failed",
        ];
        if (!Array.isArray(statuses)) {
            throw new TypeError("Quest statuses must be an array.");
        }
        return (this.#getWorld()?.getQuestDefinitions?.() ?? [])
            .filter(definition => statuses.includes(this.getStatus(definition.id)))
            .map(definition => ({
                id: definition.id,
                title: definition.title,
                description: definition.description,
                status: this.getStatus(definition.id),
                properties: this.getState(definition.id)?.properties ?? {},
                origin: this.getState(definition.id)?.origin ?? null,
            }));
    }

    begin(id, context = undefined) {
        const definition = this.#definition(id);
        if (!definition || this.#states[id]) {
            return false;
        }
        const originContext = context === undefined
            ? this.#getContext() : context;
        const state = {
            status: "active",
            properties: structuredClone(definition.initialProperties),
            origin: this.#origin(originContext),
        };
        this.#states[id] = state;
        this.#emit("started", id, { state: this.getState(id) });
        return true;
    }

    #transition(id, status, eventType) {
        const state = this.#states[id];
        if (!state || state.status !== "active") {
            return false;
        }
        state.status = status;
        this.#emit(eventType, id, { state: this.getState(id) });
        return true;
    }

    complete(id) {
        return this.#transition(id, "completed", "completed");
    }

    fail(id) {
        return this.#transition(id, "failed", "failed");
    }

    setProperty(id, key, value) {
        const state = this.#states[id];
        if (!state || !QuestRuntimeSchema.isId(key) ||
            !QuestRuntimeSchema.isValue(value)) {
            return false;
        }
        const previousValue = state.properties[key];
        if (Object.is(previousValue, value)) {
            return false;
        }
        state.properties[key] = value;
        this.#emit("propertyChanged", id, {
            property: key,
            previousValue,
            value,
        });
        return true;
    }

    incrementProperty(id, key, amount = 1) {
        const current = this.getProperty(id, key);
        if (typeof current !== "number" ||
            !Number.isFinite(current) ||
            typeof amount !== "number" || !Number.isFinite(amount)) {
            return false;
        }
        const result = current + amount;
        if (!Number.isFinite(result)) {
            return false;
        }
        return this.setProperty(id, key, result);
    }

    getProperty(id, key) {
        const properties = this.#states[id]?.properties;
        return QuestRuntimeSchema.isId(key) && properties &&
            Object.hasOwn(properties, key) ? properties[key] : undefined;
    }

    exportState() {
        return structuredClone({ ...this.#states });
    }

    validateState(source) {
        if (!source || typeof source !== "object" ||
            Array.isArray(source)) {
            throw new TypeError("Quest state must be an object.");
        }
        const states = Object.create(null);
        for (const [id, state] of Object.entries(source)) {
            if (!this.#definition(id) || !state ||
                typeof state !== "object" || Array.isArray(state) ||
                !["active", "completed", "failed"].includes(state.status)) {
                throw new TypeError(`Invalid saved quest: ${id}`);
            }
            if (!state.properties || typeof state.properties !== "object" ||
                Array.isArray(state.properties)) {
                throw new TypeError(`Invalid quest properties: ${id}`);
            }
            const properties = Object.create(null);
            for (const [key, value] of Object.entries(state.properties)) {
                if (!QuestRuntimeSchema.isId(key) ||
                    !QuestRuntimeSchema.isValue(value)) {
                    throw new TypeError(`Invalid quest property: ${key}`);
                }
                properties[key] = value;
            }
            states[id] = {
                status: state.status,
                properties: { ...properties },
                origin: this.#origin(state.origin ?? null),
            };
        }
        return structuredClone({ ...states });
    }

    restoreState(source = {}) {
        const normalized = this.validateState(source);
        this.#states = Object.assign(Object.create(null), normalized);
        this.#emit("restored");
    }

    reset() {
        this.#states = Object.create(null);
        this.#emit("restored");
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = QuestManager;
}
