"use strict";

/** Stores save-record JSON in IndexedDB and imports the legacy localStorage. */
class GameSaveIndexedDBStorage {
    static databaseVersion = 1;

    #indexedDB;
    #legacyStorage;
    #databaseName;
    #storeName;
    #legacyPrefix;
    #migrationKey;
    #databasePromise = null;
    #fallback = false;

    constructor(options = {}) {
        this.#indexedDB = options.indexedDB ?? globalThis.indexedDB ?? null;
        this.#legacyStorage = options.legacyStorage ??
            this.#defaultLegacyStorage();
        this.#databaseName = options.databaseName ?? "tardquest";
        this.#storeName = options.storeName ?? "save-records";
        this.#legacyPrefix = options.legacyPrefix ?? "tardquest:saves:v1:";
        this.#migrationKey = options.migrationKey ??
            "__migration__:local-storage:v1";
        if (typeof this.#databaseName !== "string" ||
            ! this.#databaseName || typeof this.#storeName !== "string" ||
            ! this.#storeName) {
            throw new TypeError("IndexedDB save storage names must be set.");
        }
        if (! this.#indexedDB && ! this.#legacyStorage) {
            throw new Error("Browser save storage is unavailable.");
        }
    }

    #defaultLegacyStorage() {
        try {
            return globalThis.localStorage ?? null;
        } catch {
            return null;
        }
    }

    #legacyIsValid() {
        const storage = this.#legacyStorage;
        return storage && typeof storage.getItem === "function" &&
            typeof storage.setItem === "function" &&
            typeof storage.removeItem === "function" &&
            typeof storage.key === "function";
    }

    #open() {
        if (this.#databasePromise) {
            return this.#databasePromise;
        }
        if (! this.#indexedDB) {
            this.#fallback = true;
            this.#databasePromise = Promise.resolve(null);
            return this.#databasePromise;
        }
        this.#databasePromise = new Promise((resolve, reject) => {
            let settled = false;
            const request = this.#indexedDB.open(
                this.#databaseName,
                GameSaveIndexedDBStorage.databaseVersion
            );
            request.onupgradeneeded = () => {
                const database = request.result;
                if (! database.objectStoreNames.contains(this.#storeName)) {
                    database.createObjectStore(this.#storeName);
                }
            };
            request.onsuccess = () => {
                if (settled) {
                    request.result.close();
                    return;
                }
                settled = true;
                const database = request.result;
                database.onversionchange = () => database.close();
                resolve(database);
            };
            request.onerror = () => {
                if (! settled) {
                    settled = true;
                    reject(request.error ??
                        new Error("IndexedDB could not be opened."));
                }
            };
            request.onblocked = () => {
                if (! settled) {
                    settled = true;
                    reject(new Error("IndexedDB upgrade is blocked."));
                }
            };
        }).then(async database => {
            await this.#migrate(database);
            return database;
        }).catch(error => {
            if (! this.#legacyIsValid()) {
                throw error;
            }
            this.#fallback = true;
            return null;
        });
        return this.#databasePromise;
    }

    #transaction(database, mode, perform) {
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(this.#storeName, mode);
            const store = transaction.objectStore(this.#storeName);
            let result;
            transaction.oncomplete = () => resolve(result);
            transaction.onerror = () => reject(transaction.error ??
                new Error("The IndexedDB transaction failed."));
            transaction.onabort = () => reject(transaction.error ??
                new Error("The IndexedDB transaction was aborted."));
            try {
                result = perform(store, transaction);
            } catch (error) {
                transaction.abort();
                reject(error);
            }
        });
    }

    #migrate(database) {
        if (! this.#legacyIsValid()) {
            return Promise.resolve();
        }
        return this.#transaction(database, "readwrite", store => {
            const markerRequest = store.get(this.#migrationKey);
            markerRequest.onsuccess = () => {
                if (markerRequest.result === true) {
                    return;
                }
                const keyRequest = store.getAllKeys();
                keyRequest.onsuccess = () => {
                    const existing = new Set(keyRequest.result);
                    try {
                        for (let i = 0;
                            i < this.#legacyStorage.length;
                            ++i) {
                            const key = this.#legacyStorage.key(i);
                            if (! key?.startsWith(this.#legacyPrefix) ||
                                existing.has(key)) {
                                continue;
                            }
                            const value = this.#legacyStorage.getItem(key);
                            if (value !== null) {
                                store.put(value, key);
                            }
                        }
                        store.put(true, this.#migrationKey);
                    } catch {
                        // We keep IndexedDB usable and retry migration later.
                    }
                };
            };
        });
    }

    #legacyKeys(prefix) {
        const keys = [];
        for (let i = 0; i < this.#legacyStorage.length; ++i) {
            const key = this.#legacyStorage.key(i);
            if (key?.startsWith(prefix)) {
                keys.push(key);
            }
        }
        return keys;
    }

    async get(key) {
        const database = await this.#open();
        if (this.#fallback) {
            return this.#legacyStorage.getItem(key);
        }
        return this.#transaction(database, "readonly", store => {
            const request = store.get(key);
            return new Promise((resolve, reject) => {
                request.onsuccess = () => resolve(request.result ?? null);
                request.onerror = () => reject(request.error);
            });
        }).then(result => result);
    }

    async set(key, value) {
        const database = await this.#open();
        if (this.#fallback) {
            this.#legacyStorage.setItem(key, value);
            return;
        }
        await this.#transaction(database, "readwrite", store => {
            store.put(value, key);
        });
    }

    async delete(key) {
        const database = await this.#open();
        if (this.#fallback) {
            this.#legacyStorage.removeItem(key);
            return;
        }
        await this.#transaction(database, "readwrite", store => {
            store.delete(key);
        });
    }

    async keys(prefix) {
        const database = await this.#open();
        if (this.#fallback) {
            return this.#legacyKeys(prefix);
        }
        return this.#transaction(database, "readonly", store => {
            const request = store.getAllKeys();
            return new Promise((resolve, reject) => {
                request.onsuccess = () => resolve(request.result.filter(key =>
                    typeof key === "string" && key.startsWith(prefix)
                ));
                request.onerror = () => reject(request.error);
            });
        }).then(result => result);
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = GameSaveIndexedDBStorage;
}
