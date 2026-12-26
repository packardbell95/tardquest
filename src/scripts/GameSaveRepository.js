"use strict";

/** Stores any number of independent save records for each authored world. */
class GameSaveRepository {
    static formatVersion = 1;

    #storage;
    #namespace;
    #now;
    #createId;
    #mutationQueue = Promise.resolve();

    constructor(options = {}) {
        this.#storage = this.#normalizeStorage(options.storage);
        this.#namespace = options.namespace ?? "tardquest:saves";
        this.#now = options.now ?? (() => new Date());
        this.#createId = options.createId ?? (() => {
            if (typeof globalThis.crypto?.randomUUID === "function") {
                return globalThis.crypto.randomUUID();
            }
            const random = Math.random().toString(36).slice(2);
            return `${Date.now().toString(36)}_${random}`;
        });
        if (typeof this.#namespace !== "string" || ! this.#namespace) {
            throw new TypeError("The save namespace must be nonempty.");
        }
    }

    #normalizeStorage(storage) {
        if (! storage && typeof GameSaveIndexedDBStorage !== "undefined") {
            storage = new GameSaveIndexedDBStorage();
        }
        const asynchronous = storage && ["get", "set", "delete", "keys"]
            .every(name => typeof storage[name] === "function");
        if (asynchronous) {
            return storage;
        }
        const webStorage = storage &&
            typeof storage.getItem === "function" &&
            typeof storage.setItem === "function" &&
            typeof storage.removeItem === "function" &&
            typeof storage.key === "function";
        if (! webStorage) {
            throw new TypeError("An asynchronous save storage is required.");
        }
        return {
            get: key => Promise.resolve(storage.getItem(key)),
            set: (key, value) => Promise.resolve(
                storage.setItem(key, value)
            ),
            delete: key => Promise.resolve(storage.removeItem(key)),
            keys: prefix => Promise.resolve(
                Array.from({ length: storage.length }, (_, index) =>
                    storage.key(index)
                ).filter(key => key?.startsWith(prefix))
            ),
        };
    }

    #isIdentifier(value) {
        return typeof value === "string" &&
            /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(value);
    }

    #identifier(value, label) {
        if (! this.#isIdentifier(value)) {
            throw new TypeError(`${label} must be a stable identifier.`);
        }
        return value;
    }

    #key(worldId, saveId) {
        return `${this.#namespace}:v${GameSaveRepository.formatVersion}:` +
            `${encodeURIComponent(worldId)}:${encodeURIComponent(saveId)}`;
    }

    #worldPrefix(worldId) {
        return `${this.#namespace}:v${GameSaveRepository.formatVersion}:` +
            `${encodeURIComponent(worldId)}:`;
    }

    #clone(value, label) {
        try {
            return structuredClone(value);
        } catch {
            throw new TypeError(`${label} must contain cloneable data.`);
        }
    }

    async #read(key, expectedWorldId = null, expectedSaveId = null) {
        const source = await this.#storage.get(key);
        if (source === null) {
            return null;
        }
        let record;
        try {
            record = JSON.parse(source);
        } catch {
            throw new Error("Stored save data is not valid JSON.");
        }
        const valid = record && typeof record === "object" &&
            ! Array.isArray(record) && record.format === "tardquest-save" &&
            record.formatVersion === GameSaveRepository.formatVersion &&
            typeof record.worldId === "string" &&
            typeof record.saveId === "string" &&
            typeof record.name === "string" &&
            typeof record.createdAt === "string" &&
            typeof record.updatedAt === "string" &&
            Number.isFinite(Date.parse(record.createdAt)) &&
            Number.isFinite(Date.parse(record.updatedAt)) &&
            Number.isSafeInteger(record.playTimeMs) &&
            record.playTimeMs >= 0 &&
            (record.mapId === null || typeof record.mapId === "string") &&
            this.#isIdentifier(record.worldId) &&
            this.#isIdentifier(record.saveId) &&
            (expectedWorldId === null ||
                record.worldId === expectedWorldId) &&
            (expectedSaveId === null || record.saveId === expectedSaveId) &&
            record.name.trim().length > 0 && record.name.length <= 128 &&
            record.state &&
            typeof record.state === "object" &&
            ! Array.isArray(record.state);
        if (! valid) {
            throw new Error("Stored save data has an unsupported format.");
        }
        return record;
    }

    #saveIdFromKey(key, prefix) {
        try {
            const saveId = decodeURIComponent(key.slice(prefix.length));
            return this.#isIdentifier(saveId) ? saveId : null;
        } catch {
            return null;
        }
    }

    #invalidSummary(worldId, saveId, error) {
        return {
            format: "tardquest-save",
            formatVersion: GameSaveRepository.formatVersion,
            worldId,
            saveId,
            name: `Corrupted save (${saveId})`,
            createdAt: "",
            updatedAt: "",
            playTimeMs: 0,
            mapId: null,
            invalid: true,
            error: error.message,
        };
    }

    #timestamp() {
        const value = this.#now();
        if (! (value instanceof Date) || ! Number.isFinite(value.getTime())) {
            throw new TypeError("The save clock returned an invalid date.");
        }
        return value.toISOString();
    }

    #mutate(operation) {
        const pending = this.#mutationQueue.then(operation, operation);
        this.#mutationQueue = pending.then(
            () => undefined,
            () => undefined
        );
        return pending;
    }

    create(worldId, state, options = {}) {
        return this.#mutate(async () => {
            worldId = this.#identifier(worldId, "World ID");
            let saveId;
            do {
                saveId = this.#identifier(
                    String(this.#createId()),
                    "Save ID"
                );
            } while (await this.#storage.get(
                this.#key(worldId, saveId)
            ) !== null);
            return this.#save(worldId, saveId, state, options);
        });
    }

    save(worldId, saveId, state, options = {}) {
        return this.#mutate(() =>
            this.#save(worldId, saveId, state, options)
        );
    }

    async #save(worldId, saveId, state, options = {}) {
        worldId = this.#identifier(worldId, "World ID");
        saveId = this.#identifier(saveId, "Save ID");
        const key = this.#key(worldId, saveId);
        const previous = await this.#read(key, worldId, saveId);
        const name = options.name ?? previous?.name ?? "Save";
        if (typeof name !== "string" || ! name.trim() || name.length > 128) {
            throw new TypeError("Save names must contain 1 to 128 characters.");
        }
        const playTimeMs = options.playTimeMs ?? previous?.playTimeMs ?? 0;
        if (! Number.isSafeInteger(playTimeMs) || playTimeMs < 0) {
            throw new TypeError("Play time must be nonnegative milliseconds.");
        }
        const mapId = options.mapId ?? previous?.mapId ?? null;
        if (mapId !== null && typeof mapId !== "string") {
            throw new TypeError("Map ID must be a string or null.");
        }
        const stateCopy = this.#clone(state, "Save state");
        if (! stateCopy || typeof stateCopy !== "object" ||
            Array.isArray(stateCopy)) {
            throw new TypeError("Save state must be an object.");
        }
        const updatedAt = this.#timestamp();
        const record = {
            format: "tardquest-save",
            formatVersion: GameSaveRepository.formatVersion,
            worldId,
            saveId,
            name: name.trim(),
            createdAt: previous?.createdAt ?? updatedAt,
            updatedAt,
            playTimeMs,
            mapId,
            state: stateCopy,
        };
        await this.#storage.set(key, JSON.stringify(record));
        return this.#clone(record, "Save record");
    }

    async load(worldId, saveId) {
        worldId = this.#identifier(worldId, "World ID");
        saveId = this.#identifier(saveId, "Save ID");
        const record = await this.#read(
            this.#key(worldId, saveId),
            worldId,
            saveId
        );
        return record ? this.#clone(record, "Save record") : null;
    }

    async list(worldId) {
        worldId = this.#identifier(worldId, "World ID");
        const prefix = this.#worldPrefix(worldId);
        const records = [];
        const keys = await this.#storage.keys(prefix);
        for (const key of keys) {
            const saveId = this.#saveIdFromKey(key, prefix);
            if (! saveId) {
                continue;
            }
            try {
                const record = await this.#read(key, worldId, saveId);
                const { state, ...summary } = record;
                records.push(summary);
            } catch (error) {
                records.push(this.#invalidSummary(worldId, saveId, error));
            }
        }
        return records.sort((first, second) =>
            second.updatedAt.localeCompare(first.updatedAt) ||
            first.saveId.localeCompare(second.saveId)
        );
    }

    delete(worldId, saveId) {
        return this.#mutate(async () => {
            worldId = this.#identifier(worldId, "World ID");
            saveId = this.#identifier(saveId, "Save ID");
            const key = this.#key(worldId, saveId);
            const existed = await this.#storage.get(key) !== null;
            await this.#storage.delete(key);
            return existed;
        });
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = GameSaveRepository;
}
