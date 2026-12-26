"use strict";

const TardQuestWorldPackageZip =
    typeof TardQuestZipArchive !== "undefined"
        ? TardQuestZipArchive
        : (typeof require === "function"
            ? require("./TardQuestZipArchive.js")
            : null);
const TardQuestWorldPackageAssets =
    typeof TardQuestAssetStore !== "undefined"
        ? TardQuestAssetStore
        : (typeof require === "function"
            ? require("./TardQuestAssetStore.js")
            : null);

const TardQuestPackageSpriteSchema = typeof SpriteDefinitionSchema !== "undefined" ? SpriteDefinitionSchema
    : typeof require === "function" ? require("./SpriteDefinitionSchema.js") : null;

const TardQuestPackageImageSchema = typeof ImageAssetSchema !== "undefined"
    ? ImageAssetSchema
    : typeof require === "function"
        ? require("./ImageAssetSchema.js") : null;

/** Creates and opens complete, archive-based TardQuest World files. */
class TardQuestWorldPackage {
    static manifestPath = "world.json";

    static collectionFolders = Object.freeze({
        imageDefinitions: "images",
        textureDefinitions: "surfaces",
        backgroundDefinitions: "backgrounds",
        portraitDefinitions: "portraits",
        soundEffectDefinitions: "sound-effects",
        musicDefinitions: "music",
        viewportOverlayDefinitions: "viewport-overlays",
        itemDefinitions: "inventory/items",
        weaponDefinitions: "inventory/weapons",
        armorDefinitions: "inventory/armor",
        ringDefinitions: "inventory/rings",
    });

    static mimeTypes = Object.freeze({
        aac: "audio/aac",
        aif: "audio/aiff",
        aiff: "audio/aiff",
        apng: "image/apng",
        avif: "image/avif",
        bmp: "image/bmp",
        flac: "audio/flac",
        gif: "image/gif",
        jpeg: "image/jpeg",
        jpg: "image/jpeg",
        m4a: "audio/mp4",
        mp3: "audio/mpeg",
        mp4: "video/mp4",
        oga: "audio/ogg",
        ogg: "audio/ogg",
        ogv: "video/ogg",
        opus: "audio/ogg",
        png: "image/png",
        svg: "image/svg+xml",
        wav: "audio/wav",
        weba: "audio/webm",
        webm: "video/webm",
        webp: "image/webp",
    });

    static extensions = Object.freeze(Object.fromEntries(
        Object.entries(this.mimeTypes).map(([extension, mimeType]) => [
            mimeType,
            extension === "jpeg" || extension === "oga" ||
                extension === "opus"
                ? null
                : extension,
        ]).filter(([, extension]) => extension)
    ));

    static #validateImages(worldData) {
        TardQuestPackageImageSchema.normalizeCollection(
            worldData.imageDefinitions ?? {}
        );
        TardQuestPackageImageSchema.assertReferences(worldData);
        TardQuestPackageImageSchema.assertConsumers(worldData);
    }

    static #worldRecord(value) {
        const valid = value !== null &&
            typeof value === "object" &&
            ! Array.isArray(value);
        if (! valid) {
            throw new TypeError("TardQuest World data must be an object.");
        }
        return value;
    }

    static #safeName(value, fallback = "asset") {
        const name = String(value ?? "")
            .normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^A-Za-z0-9_.-]+/g, "_")
            .replace(/^[-_.]+|[-_.]+$/g, "")
            .toLowerCase();
        return name || fallback;
    }

    static #extension(source, mimeType) {
        const cleanSource = String(source ?? "").split(/[?#]/, 1)[0];
        const match = cleanSource.match(/\.([A-Za-z0-9]{1,10})$/);
        if (match) {
            return match[1].toLowerCase();
        }
        const normalizedMimeType = String(mimeType ?? "")
            .split(";", 1)[0]
            .toLowerCase();
        return this.extensions[normalizedMimeType] ?? "bin";
    }

    static #mimeType(path, fallback = "") {
        const extension = path.split(".").pop()?.toLowerCase();
        return this.mimeTypes[extension] ?? fallback;
    }

    static visitSources(worldData, visitor) {
        this.#worldRecord(worldData);
        TardQuestPackageSpriteSchema.assertWorld(worldData);
        this.#validateImages(worldData);
        if (typeof visitor !== "function") {
            throw new TypeError("A World source visitor must be a function.");
        }
        const visit = (value, trail, definition) => {
            if (! value || typeof value !== "object") {
                return;
            }
            if (! Array.isArray(value) &&
                typeof value.src === "string" &&
                value.src.trim() !== "") {
                visitor(value, trail, definition);
            }
            if (Array.isArray(value)) {
                value.forEach((child, index) => {
                    visit(child, [...trail, String(index)], definition);
                });
                return;
            }
            for (const [key, child] of Object.entries(value)) {
                if (key !== "src") {
                    visit(child, [...trail, key], definition);
                }
            }
        };

        for (const [collectionName, folder] of Object.entries(
            this.collectionFolders
        )) {
            const collection = worldData[collectionName];
            if (! collection || typeof collection !== "object" ||
                Array.isArray(collection)) {
                continue;
            }
            for (const [key, definition] of Object.entries(collection)) {
                visit(definition, [], {
                    key,
                    folder,
                    collectionName,
                });
            }
        }
    }

    static createPreviewBundle(worldData, assetStore) {
        this.#worldRecord(worldData);
        TardQuestPackageSpriteSchema.assertWorld(worldData);
        this.#validateImages(worldData);
        const previewWorld = structuredClone(worldData);
        const assetsByUrl = new Map((assetStore?.entries?.() ?? [])
            .map(asset => [asset.url, asset]));
        const bundled = new Map();
        this.visitSources(previewWorld, (source, trail, owner) => {
            const asset = assetsByUrl.get(source.src);
            if (asset) {
                bundled.set(asset.url, Object.freeze({
                    source: asset.url,
                    path: asset.path,
                    blob: asset.blob,
                }));
                return;
            }
            if (source.src.startsWith("blob:")) {
                throw new Error(
                    `The Test preview could not resolve ${owner.collectionName} ` +
                    `'${owner.key}' asset '${source.src}'.`
                );
            }
        });
        return Object.freeze({
            worldData: previewWorld,
            assets: Object.freeze([...bundled.values()]),
        });
    }

    static resolvePreviewBundle(worldData, assets, options = {}) {
        this.#worldRecord(worldData);
        TardQuestPackageSpriteSchema.assertWorld(worldData);
        this.#validateImages(worldData);
        if (! Array.isArray(assets)) {
            throw new TypeError("Preview assets must be an array.");
        }
        const resolvedWorld = structuredClone(worldData);
        const assetStore = new TardQuestWorldPackageAssets(options.assetStore);
        const urls = new Map();
        try {
            for (const asset of assets) {
                if (! asset || typeof asset.source !== "string" ||
                    typeof asset.path !== "string" ||
                    ! (asset.blob instanceof Blob)) {
                    throw new TypeError("Invalid preview asset record.");
                }
                const existing = assetStore.get(asset.path);
                const url = existing?.url ?? assetStore.register(
                    asset.path, asset.blob
                );
                urls.set(asset.source, url);
            }
            this.visitSources(resolvedWorld, (source, trail, owner) => {
                const replacement = urls.get(source.src);
                if (replacement) {
                    source.src = replacement;
                } else if (source.src.startsWith("blob:")) {
                    throw new Error(
                        `The Test preview is missing ${owner.collectionName} ` +
                        `'${owner.key}' asset '${source.src}'.`
                    );
                }
            });
            return Object.freeze({ worldData: resolvedWorld, assetStore });
        } catch (error) {
            assetStore.close();
            throw error;
        }
    }

    /** Catch media accidentally packaged with ZIP bytes instead of files. */
    static async #validateMediaAsset(path, blob) {
        const extension = path.split(".").pop()?.toLowerCase();
        const signatures = {
            png: { name: "PNG", bytes: [137, 80, 78, 71, 13, 10, 26, 10] },
            apng: { name: "PNG", bytes: [137, 80, 78, 71, 13, 10, 26, 10] },
            webm: { name: "WebM", bytes: [26, 69, 223, 163] },
            jpg: { name: "JPEG", bytes: [255, 216, 255] },
            jpeg: { name: "JPEG", bytes: [255, 216, 255] },
            gif: { name: "GIF", bytes: [71, 73, 70, 56] },
            webp: { name: "WebP", bytes: [82, 73, 70, 70] },
        };
        const signature = signatures[extension];
        if (! signature) {
            return;
        }
        const header = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
        let valid = signature.bytes.every((byte, index) =>
            header[index] === byte
        );
        if (extension === "webp") {
            valid = valid && [87, 69, 66, 80].every((byte, index) =>
                header[index + 8] === byte
            );
        }
        if (! valid) {
            throw new Error(
                `World asset '${path}' is not a valid ${signature.name} ` +
                "file. Replace or reimport this asset."
            );
        }
    }

    static #dataUrlBlob(source) {
        const match = source.match(
            /^data:([^;,]*)(;base64)?,([\s\S]*)$/i
        );
        if (! match) {
            return null;
        }
        const mimeType = match[1] || "application/octet-stream";
        let bytes;
        if (match[2]) {
            const binary = typeof atob === "function"
                ? atob(match[3])
                : Buffer.from(match[3], "base64").toString("binary");
            bytes = Uint8Array.from(binary, character =>
                character.charCodeAt(0));
        } else {
            bytes = new TextEncoder().encode(
                decodeURIComponent(match[3])
            );
        }
        return new Blob([bytes], { type: mimeType });
    }

    static async #sourceBlob(source, options) {
        const stored = options.assetStore?.resolve(source);
        if (stored) {
            return stored;
        }
        const embedded = this.#dataUrlBlob(source);
        if (embedded) {
            return embedded;
        }
        const fetchAsset = options.fetch ??
            globalThis.fetch?.bind(globalThis);
        if (typeof fetchAsset !== "function") {
            throw new Error(`The World asset cannot be read: ${source}`);
        }
        let response;
        try {
            response = await fetchAsset(source, {
                credentials: "same-origin",
            });
        } catch (error) {
            throw new Error(
                `The World asset cannot be read: ${source}`,
                { cause: error }
            );
        }
        if (! response?.ok) {
            const status = response?.status ? ` (${response.status})` : "";
            throw new Error(
                `The World asset cannot be read${status}: ${source}`
            );
        }
        return response.blob();
    }

    static #assetPath(source, owner, trail, blob, usedPaths) {
        const definitionName = this.#safeName(
            owner.key,
            "asset"
        );
        const sourceName = typeof source.sourceName === "string"
            ? source.sourceName
            : source.src;
        const extension = this.#extension(
            sourceName,
            source.mimeType || blob.type
        );
        const suffix = trail.length
            ? `/${this.#safeName(trail.join("_"), "asset")}`
            : "";
        const basePath = `assets/${owner.folder}/${definitionName}` +
            `${suffix}.${extension}`;
        let path = basePath;
        let number = 2;
        while (usedPaths.has(path)) {
            path = basePath.replace(/(\.[^.]+)$/, `_${number}$1`);
            ++number;
        }
        usedPaths.add(path);
        return path;
    }

    static async create(worldData, options = {}) {
        this.#worldRecord(worldData);
        TardQuestPackageSpriteSchema.assertWorld(worldData);
        this.#validateImages(worldData);
        const packagedWorld = structuredClone(worldData);
        const entries = [];
        const usedPaths = new Set([this.manifestPath]);
        const sources = [];
        this.visitSources(packagedWorld, (source, trail, owner) => {
            sources.push({ source, trail, owner });
        });

        for (const reference of sources) {
            const blob = await this.#sourceBlob(
                reference.source.src,
                options
            );
            const path = this.#assetPath(
                reference.source,
                reference.owner,
                reference.trail,
                blob,
                usedPaths
            );
            await this.#validateMediaAsset(path, blob);
            reference.source.src = path;
            entries.push({ path, data: blob, compress: false });
        }

        const manifest = `${JSON.stringify(packagedWorld, null, 4)}\n`;
        entries.unshift({
            path: this.manifestPath,
            data: manifest,
            compress: true,
        });
        const packageBlob = await TardQuestWorldPackageZip.create(
            entries, options.zip
        );
        // Verify what was actually written, not just the source Blobs.
        // This also detects damaged binary assets before offering a download.
        const archive = await TardQuestWorldPackageZip.open(packageBlob);
        for (const entry of entries.slice(1)) {
            const packagedAsset = await archive.blob(entry.path);
            await this.#validateMediaAsset(entry.path, packagedAsset);
        }
        return packageBlob;
    }

    static async open(blob, options = {}) {
        const archive = await TardQuestWorldPackageZip.open(blob);
        if (! archive.has(this.manifestPath)) {
            throw new Error("The World package has no world.json file.");
        }

        let worldData;
        try {
            worldData = JSON.parse(await archive.text(this.manifestPath));
        } catch (error) {
            throw new Error("The package world.json file is not valid JSON.", {
                cause: error,
            });
        }
        this.#worldRecord(worldData);
        TardQuestPackageSpriteSchema.assertWorld(worldData);
        this.#validateImages(worldData);
        const assetStore = new TardQuestWorldPackageAssets(
            options.assetStore
        );
        try {
            const sources = [];
            this.visitSources(worldData, source => sources.push(source));
            for (const source of sources) {
                const path = TardQuestWorldPackageZip.validatePath(source.src);
                if (! path.startsWith("assets/") || ! archive.has(path)) {
                    throw new Error(
                        `The World package is missing asset '${path}'.`
                    );
                }
                const existing = assetStore.get(path);
                if (existing) {
                    source.src = existing.url;
                    continue;
                }
                const mimeType = source.mimeType || this.#mimeType(path);
                const asset = await archive.blob(path, mimeType);
                await this.#validateMediaAsset(path, asset);
                source.src = assetStore.register(path, asset);
            }
                return Object.freeze({ worldData, assetStore, archive });
        } catch (error) {
            assetStore.close();
            throw error;
        }
    }

    static suggestFilename(name) {
        return `${this.#safeName(name, "world")}.tqworld`;
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = TardQuestWorldPackage;
}
