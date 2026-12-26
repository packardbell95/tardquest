"use strict";

const TardQuestAssetStoreZip =
    typeof TardQuestZipArchive !== "undefined"
        ? TardQuestZipArchive
        : (typeof require === "function"
            ? require("./TardQuestZipArchive.js")
            : null);

/** Owns the binary assets and temporary URLs for one active World. */
class TardQuestAssetStore {
    #createObjectUrl;
    #revokeObjectUrl;
    #assetsByUrl = new Map();
    #assetsByPath = new Map();
    #closed = false;

    constructor(options = {}) {
        this.#createObjectUrl = options.createObjectUrl ??
            (blob => URL.createObjectURL(blob));
        this.#revokeObjectUrl = options.revokeObjectUrl ??
            (url => URL.revokeObjectURL(url));
    }

    register(path, blob) {
        if (this.#closed) {
            throw new Error("The World asset store is closed.");
        }
        TardQuestAssetStoreZip.validatePath(path);
        if (! (blob instanceof Blob)) {
            throw new TypeError("A World asset must be a Blob or File.");
        }
        if (this.#assetsByPath.has(path)) {
            throw new Error(`Duplicate World asset path: ${path}`);
        }
        const url = this.#createObjectUrl(blob);
        const asset = Object.freeze({ path, blob, url });
        this.#assetsByPath.set(path, asset);
        this.#assetsByUrl.set(url, asset);
        return url;
    }

    resolve(source) {
        return this.#assetsByUrl.get(source)?.blob ?? null;
    }

    get(path) {
        return this.#assetsByPath.get(path) ?? null;
    }

    entries() {
        return Object.freeze([...this.#assetsByPath.values()]);
    }

    remove(path) {
        const asset = this.#assetsByPath.get(path);
        if (! asset) return false;
        this.#revokeObjectUrl(asset.url);
        this.#assetsByPath.delete(path);
        this.#assetsByUrl.delete(asset.url);
        return true;
    }

    close() {
        if (this.#closed) {
            return;
        }
        this.#closed = true;
        for (const asset of this.#assetsByPath.values()) {
            this.#revokeObjectUrl(asset.url);
        }
        this.#assetsByPath.clear();
        this.#assetsByUrl.clear();
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = TardQuestAssetStore;
}
