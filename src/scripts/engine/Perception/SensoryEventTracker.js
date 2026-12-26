"use strict";

const TardQuestTrackedSight = typeof SightPerceptionService !== "undefined"
    ? SightPerceptionService
    : typeof require === "function"
        ? require("./SightPerceptionService.js")
        : null;

/** Stable observer/subject transition memory reusable by sensory systems. */
class SensoryEventTracker {
    #states = new Map();

    clear() {
        this.#states.clear();
    }

    update(key, next, options = {}) {
        const previous = this.#states.get(key) ?? null;
        this.#states.set(key, Object.freeze({ ...next }));
        if (options.silent || previous === null ||
            previous.classification === next.classification) {
            return null;
        }
        const hidden = TardQuestTrackedSight.classifications.HIDDEN;
        const eventName = previous.classification === hidden
            ? "sightEnter"
            : next.classification === hidden
                ? "sightLeave"
                : "sightChange";
        return { eventName, previous, current: next };
    }

    retain(keys) {
        const retained = new Set(keys);
        for (const key of this.#states.keys()) {
            if (! retained.has(key)) {
                this.#states.delete(key);
            }
        }
    }

    entries() {
        return [...this.#states.entries()];
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = SensoryEventTracker;
}
