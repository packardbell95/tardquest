"use strict";

/** Source-only script data shared by world and map serialization. */
const ObjectScripts = (() => {
    const isRecord = value => value !== null &&
        typeof value === "object" && ! Array.isArray(value);

    class DataError extends Error {
        constructor(path, message) {
            super(`${path}: ${message}`);
            this.name = "ScriptDataError";
            this.code = "SCRIPT_DATA";
            this.path = path;
        }
    }

    function unit(value, path) {
        if (! isRecord(value) || typeof value.source !== "string") {
            throw new DataError(path, "Expected { source: string }.");
        }
        // We persist source, never stale compiled artifacts attached to a unit.
        return { source: value.source };
    }

    function fromData(data, path = "scripts") {
        if (data === undefined) {
            data = {};
        }
        if (! isRecord(data)) {
            throw new DataError(path, "Expected a script collection.");
        }
        const unknownKeys = Object.keys(data).filter(key =>
            key !== "common" && key !== "events"
        );
        if (unknownKeys.length) {
            throw new DataError(path, "Expected common and events sections.");
        }
        const common = data.common === undefined
            ? { source: "" }
            : unit(data.common, `${path}.common`);
        const eventData = data.events === undefined ? {} : data.events;
        if (! isRecord(eventData)) {
            throw new DataError(`${path}.events`, "Expected an event dictionary.");
        }
        const events = Object.fromEntries(Object.entries(eventData).map(
            ([name, value]) => {
                if (! /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
                    throw new DataError(`${path}.events`, "Invalid event name.");
                }
                return [name, unit(value, `${path}.events.${name}`)];
            }
        ));
        // Development format-version-0 Worlds used `turn` for the authored
        // action-opportunity event. Read that spelling temporarily, but keep
        // one canonical event key everywhere after normalization.
        if (! Object.hasOwn(events, "act") && Object.hasOwn(events, "turn")) {
            events.act = events.turn;
        }
        delete events.turn;
        return { common, events };
    }

    function copyOwner(owner, path = "object") {
        if (! isRecord(owner)) {
            throw new DataError(path, "Expected a script-owning object.");
        }
        const { scripts, ...data } = owner;
        return {
            ...structuredClone(data),
            scripts: fromData(scripts, `${path}.scripts`),
        };
    }

    function copyDefinitions(definitions, path) {
        return Object.fromEntries(Object.entries(definitions).map(
            ([id, definition]) => [id, copyOwner(definition, `${path}.${id}`)]
        ));
    }

    return Object.freeze({
        create: () => fromData(),
        fromData,
        toData: fromData,
        copyOwner,
        copyDefinitions,
        DataError,
    });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = ObjectScripts;
}
