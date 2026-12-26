"use strict";

const TardQuestResourceAccounting =
    typeof ResourceAccounting !== "undefined"
        ? ResourceAccounting
        : typeof require === "function"
            ? require("./ResourceAccounting.js") : null;

/** Tracks engine-owned decoded resources and evicts oldest inactive entries. */
class RuntimeResourceManager {
    #resources = new Map();
    #maximumCachedBytes;
    #clock = 0;

    constructor(options = {}) {
        this.#maximumCachedBytes = this.#bytes(
            options.maximumCachedBytes ??
            TardQuestResourceAccounting.miBToBytes(128)
        );
    }

    get maximumCachedBytes() { return this.#maximumCachedBytes; }
    set maximumCachedBytes(value) {
        this.#maximumCachedBytes = this.#bytes(value);
        this.evict();
    }

    register(id, resource, options = {}) {
        if (typeof id !== "string" || id === "") {
            throw new TypeError("A runtime resource requires a stable ID.");
        }
        const category = options.category ?? "other";
        if (! TardQuestResourceAccounting.categories.includes(category)) {
            throw new TypeError(`Unknown runtime resource category: ${category}`);
        }
        if (this.#resources.has(id)) this.delete(id);
        this.#resources.set(id, {
            id, resource, category, bytes: this.#bytes(options.bytes ?? 0),
            activeReferences: options.active === true ? 1 : 0,
            lastUsed: ++this.#clock,
            dispose: typeof options.dispose === "function"
                ? options.dispose : null,
        });
        this.evict();
        return resource;
    }

    has(id) { return this.#resources.has(id); }

    get(id) {
        const record = this.#resources.get(id);
        if (! record) return null;
        record.lastUsed = ++this.#clock;
        return record.resource;
    }

    touch(id) { return this.get(id) !== null; }

    acquire(id) {
        const record = this.#resources.get(id);
        if (! record) return null;
        ++record.activeReferences;
        record.lastUsed = ++this.#clock;
        return record.resource;
    }

    release(id) {
        const record = this.#resources.get(id);
        if (! record || record.activeReferences === 0) return false;
        --record.activeReferences;
        this.evict();
        return true;
    }

    setActive(ids) {
        const active = new Set(ids ?? []);
        for (const record of this.#resources.values()) {
            record.activeReferences = active.has(record.id) ? 1 : 0;
        }
        this.evict();
    }

    delete(id) {
        const record = this.#resources.get(id);
        if (! record) return false;
        this.#resources.delete(id);
        record.dispose?.(record.resource);
        return true;
    }

    evict() {
        let cachedBytes = this.#cachedBytes();
        if (cachedBytes <= this.#maximumCachedBytes) return [];
        const candidates = [...this.#resources.values()]
            .filter(record => record.activeReferences === 0)
            .sort((first, second) => first.lastUsed - second.lastUsed);
        const evicted = [];
        for (const record of candidates) {
            if (cachedBytes <= this.#maximumCachedBytes) break;
            cachedBytes -= record.bytes;
            evicted.push(record.id);
            this.delete(record.id);
        }
        return evicted;
    }

    clear() {
        for (const id of [...this.#resources.keys()]) this.delete(id);
    }

    getUsageSnapshot() {
        const categories = Object.fromEntries(
            TardQuestResourceAccounting.categories.map(category => [category, 0])
        );
        let activeBytes = 0;
        let cachedBytes = 0;
        const resources = [...this.#resources.values()].map(record => {
            const active = record.activeReferences > 0;
            cachedBytes += record.bytes;
            if (active) activeBytes += record.bytes;
            categories[record.category] += record.bytes;
            return Object.freeze({ id: record.id, type: record.category,
                bytes: record.bytes, active, warm: ! active,
                lastUsed: record.lastUsed });
        }).sort((first, second) => second.bytes - first.bytes ||
            first.id.localeCompare(second.id));
        return Object.freeze({ activeBytes, cachedBytes,
            maximumCachedBytes: this.#maximumCachedBytes,
            categories: Object.freeze(categories),
            resources: Object.freeze(resources) });
    }

    #cachedBytes() {
        let total = 0;
        for (const record of this.#resources.values()) total += record.bytes;
        return total;
    }

    #bytes(value) {
        const number = Number(value);
        if (! Number.isFinite(number) || number < 0) {
            throw new TypeError("Resource bytes must be a non-negative number.");
        }
        return Math.ceil(number);
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = RuntimeResourceManager;
}
