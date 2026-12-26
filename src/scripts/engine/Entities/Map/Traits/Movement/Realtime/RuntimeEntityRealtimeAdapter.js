"use strict";

/** Scheduling metadata only. BAStard and the shared planner own all movement. */
const RuntimeEntityRealtimeAdapter = Object.freeze({
    attach(entity, options = {}) {
        if (!entity || typeof entity !== "object") return false;
        const resolve = options.resolveInterval ?? (() => options.intervalMs);
        Object.defineProperties(entity, {
            realtimeIntervalMs: { configurable: true, get() {
                const interval = resolve();
                return GameMap.isValidMovementInterval(interval) ? interval : undefined;
            } },
            isRealtime: { configurable: true, get() {
                return this.realtimeIntervalMs !== undefined;
            } },
        });
        return true;
    },
});

if (typeof module !== "undefined" && module.exports) {
    module.exports = RuntimeEntityRealtimeAdapter;
}
