"use strict";

const TardQuestLoaderPackage =
    typeof TardQuestWorldPackage !== "undefined"
        ? TardQuestWorldPackage
        : (typeof require === "function"
            ? require("./TardQuestWorldPackage.js")
            : null);

/** Loads complete TardQuest World packages for the standalone game. */
class TardQuestWorldLoader {
    #assetStore = null;
    #fetch;
    #package;

    constructor(options = {}) {
        this.#fetch = options.fetch ?? globalThis.fetch?.bind(globalThis);
        this.#package = options.worldPackage ?? TardQuestLoaderPackage;
    }

    static requestFromEnvironment(environment = globalThis) {
        const location = environment.location;
        const parameters = location
            ? new URLSearchParams(location.search)
            : new URLSearchParams();
        const startMapId = parameters.get("map") || null;

        const source = parameters.get("world");
        if (source) {
            if (! location?.href) {
                throw new TypeError(
                    "A location is required to resolve a World package URL."
                );
            }
            const url = new URL(source, location.href);
            if (! url.pathname.toLowerCase().endsWith(".tqworld")) {
                throw new TypeError(
                    "A World package URL must end in .tqworld."
                );
            }
            return Object.freeze({
                kind: "url",
                url: url.href,
                startMapId,
            });
        }
        return null;
    }

    async #readRequest(request) {
        if (request?.kind !== "url" || typeof request.url !== "string") {
            throw new TypeError("A World package request is required.");
        }
        let packageUrl;
        try {
            packageUrl = new URL(
                request.url,
                globalThis.location?.href ?? "http://tardquest.invalid/"
            );
        } catch {
            throw new TypeError("A valid World package URL is required.");
        }
        if (! packageUrl.pathname.toLowerCase().endsWith(".tqworld")) {
            throw new TypeError("A World package URL must end in .tqworld.");
        }
        if (typeof this.#fetch !== "function") {
            throw new Error("This client cannot fetch a World package.");
        }

        let response;
        try {
            response = await this.#fetch(request.url, {
                credentials: "same-origin",
            });
        } catch (error) {
            throw new Error(
                `The World package could not be downloaded: ${error.message}`
            );
        }
        if (! response?.ok) {
            const status = response?.status
                ? ` (${response.status})`
                : "";
            throw new Error(
                `The World package could not be downloaded${status}.`
            );
        }

        let packageBlob;
        try {
            packageBlob = await response.blob();
        } catch (error) {
            throw new Error(
                "The downloaded World package could not be read.",
                { cause: error }
            );
        }
        return this.#package.open(packageBlob);
    }

    #validateStartMap(worldData, startMapId) {
        if (! startMapId) {
            return;
        }
        const mapExists = Array.isArray(worldData.maps) &&
            worldData.maps.some(gameMap => gameMap?.id === startMapId);
        if (! mapExists) {
            throw new Error(
                `The authored World has no map named '${startMapId}'.`
            );
        }
    }

    async load(session, request) {
        if (! session || typeof session.applyWorld !== "function") {
            throw new TypeError("A World session is required.");
        }
        const source = await this.#readRequest(request);
        try {
            this.#validateStartMap(source.worldData, request.startMapId);
            const result = await session.applyWorld({
                worldData: source.worldData,
                startMapId: request.startMapId,
                preserveState: false,
                dispatchLifecycle: true,
            });
            if (! result?.success) {
                throw new Error(
                    result?.message ??
                        "The authored World could not be loaded."
                );
            }
            this.#assetStore?.close();
            this.#assetStore = source.assetStore;
            return Object.freeze({
                ...result,
                source: request.kind,
                sourceUrl: request.kind === "url" ? request.url : null,
            });
        } catch (error) {
            source.assetStore?.close();
            throw error;
        }
    }

    close() {
        this.#assetStore?.close();
        this.#assetStore = null;
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = TardQuestWorldLoader;
}
