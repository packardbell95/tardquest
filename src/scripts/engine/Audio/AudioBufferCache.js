"use strict";

const TardQuestAudioResourceAccounting =
    typeof ResourceAccounting !== "undefined" ? ResourceAccounting :
        typeof require === "function"
            ? require("../Resources/ResourceAccounting.js") : null;
const TardQuestAudioRuntimeResourceManager =
    typeof RuntimeResourceManager !== "undefined" ? RuntimeResourceManager :
        typeof require === "function"
            ? require("../Resources/RuntimeResourceManager.js") : null;

/** Lazy, byte-bounded decoded AudioBuffer cache. */
class AudioBufferCache {
    #context;
    #entries = new Map();
    #resources;
    #prefix;

    constructor(context, options = {}) {
        this.#context = context;
        this.#resources = options.resourceManager ??
            new TardQuestAudioRuntimeResourceManager({
                maximumCachedBytes: options.maximumCachedBytes ??
                    TardQuestAudioResourceAccounting.miBToBytes(64),
            });
        this.#prefix = options.resourceIdPrefix ?? "audioBuffer:";
    }

    get(source) {
        const existing = this.#entries.get(source);
        if (existing) {
            this.#resources.touch(this.#id(source));
            return existing.promise;
        }
        const entry = { promise: null, buffer: null };
        entry.promise = fetch(source)
            .then(response => {
                if (! response.ok) {
                    throw new Error("Audio asset failed to load.");
                }
                return response.arrayBuffer();
            })
            .then(encoded => this.#context.decodeAudioData(encoded))
            .then(buffer => {
                entry.buffer = buffer;
                this.#resources.register(this.#id(source), buffer, {
                    category: "soundEffects",
                    bytes: TardQuestAudioResourceAccounting
                        .estimateAudioBufferBytes(buffer),
                    dispose: cached => {
                        const current = this.#entries.get(source);
                        if (current?.buffer === cached) {
                            this.#entries.delete(source);
                        }
                    },
                });
                return buffer;
            })
            .catch(error => {
                if (this.#entries.get(source) === entry) {
                    this.#entries.delete(source);
                }
                throw error;
            });
        this.#entries.set(source, entry);
        return entry.promise;
    }

    has(source) { return this.#entries.has(source); }

    delete(source) {
        const entry = this.#entries.get(source);
        if (! entry) return false;
        this.#entries.delete(source);
        if (entry.buffer) this.#resources.delete(this.#id(source));
        return true;
    }

    clear() {
        for (const source of [...this.#entries.keys()]) this.delete(source);
    }

    getUsageSnapshot() { return this.#resources.getUsageSnapshot(); }

    #id(source) { return `${this.#prefix}${source}`; }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = AudioBufferCache;
}
