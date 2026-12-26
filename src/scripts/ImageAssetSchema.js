"use strict";

/** Shared raster assets. Usage is inferred from references, never stored. */
class ImageAssetSchema {
    static normalize(definition) {
        const isRecord = value => value !== null &&
            typeof value === "object" && ! Array.isArray(value);
        if (! isRecord(definition) ||
            typeof definition.id !== "string" ||
            ! /^[A-Za-z0-9_-]+$/.test(definition.id) ||
            ["__proto__", "constructor", "prototype"].includes(
                definition.id
            ) ||
            typeof definition.name !== "string" ||
            ! definition.name.trim() ||
            typeof definition.src !== "string" ||
            ! definition.src.trim() ||
            ! Number.isInteger(definition.width) ||
            ! Number.isInteger(definition.height) ||
            definition.width <= 0 || definition.height <= 0) {
            throw new TypeError(
                "An Image requires a valid ID, name, source, and dimensions."
            );
        }
        const result = structuredClone(definition);
        if (result.byteSize !== undefined && result.byteSize !== null &&
            (! Number.isSafeInteger(result.byteSize) ||
                result.byteSize < 0)) {
            throw new TypeError("Image byte size must be nonnegative.");
        }
        if (result.editLayers !== undefined) {
            if (!Array.isArray(result.editLayers) ||
                result.editLayers.length < 1 ||
                result.editLayers.length > 64) {
                throw new TypeError("An Image needs 1–64 editable layers.");
            }
            for (const layer of result.editLayers) {
                if (!isRecord(layer) ||
                    typeof layer.name !== "string" || !layer.name.trim() ||
                    typeof layer.src !== "string" || !layer.src.trim() ||
                    typeof layer.visible !== "boolean" ||
                    typeof layer.locked !== "boolean" ||
                    typeof layer.opacity !== "number" ||
                    !Number.isFinite(layer.opacity) ||
                    layer.opacity < 0 || layer.opacity > 1) {
                    throw new TypeError(
                        "Editable layers require an Image, name, visibility, " +
                        "lock state, and opacity between zero and one."
                    );
                }
            }
        }
        return result;
    }

    static normalizeCollection(collection) {
        const isRecord = collection && typeof collection === "object" &&
            ! Array.isArray(collection);
        if (! isRecord) {
            throw new TypeError("Image definitions must be an object.");
        }
        return Object.fromEntries(Object.entries(collection).map(
            ([id, definition]) => {
                if (definition?.id !== id) {
                    throw new TypeError(`Image '${id}' has a mismatched ID.`);
                }
                return [id, this.normalize(definition)];
            }
        ));
    }

    /** Only authored imageId fields express ownership; paths and names do not. */
    static usages(worldData, imageId) {
        const collections = {
            textureDefinitions: "Texture",
            backgroundDefinitions: "Background",
            portraitDefinitions: "Portrait",
            spriteDefinitions: "Sprite",
        };
        const usages = [];
        if (worldData.splashImageId === imageId) {
            usages.push({ type: "World", id: worldData.id,
                name: worldData.name, path: "splashImageId" });
        }
        const visit = (value, path, owner) => {
            if (! value || typeof value !== "object") {
                return;
            }
            if (Array.isArray(value)) {
                value.forEach((item, index) => {
                    visit(item, `${path}[${index}]`, owner);
                });
                return;
            }
            if (value.imageId === imageId) {
                usages.push({ ...owner, path: `${path}.imageId` });
            }
            for (const [key, child] of Object.entries(value)) {
                if (key !== "imageId") {
                    visit(child, `${path}.${key}`, owner);
                }
            }
        };
        for (const [key, type] of Object.entries(collections)) {
            for (const [id, definition] of Object.entries(
                worldData[key] ?? {}
            )) {
                visit(definition, `${key}.${id}`, {
                    type, id, name: definition.name ?? id,
                });
            }
        }
        return usages;
    }

    static assertReferences(worldData) {
        const known = new Set(Object.keys(worldData.imageDefinitions ?? {}));
        if (worldData.splashImageId !== undefined &&
            worldData.splashImageId !== null &&
            ! known.has(worldData.splashImageId)) {
            throw new TypeError(
                "World splashImageId refers to an unknown Image."
            );
        }
        for (const [collection, definitions] of Object.entries({
            textureDefinitions: worldData.textureDefinitions,
            backgroundDefinitions: worldData.backgroundDefinitions,
            portraitDefinitions: worldData.portraitDefinitions,
            spriteDefinitions: worldData.spriteDefinitions,
        })) {
            const visit = (value, path) => {
                if (! value || typeof value !== "object") {
                    return;
                }
                if (Array.isArray(value)) {
                    value.forEach((child, index) => {
                        visit(child, `${path}[${index}]`);
                    });
                    return;
                }
                if (Object.hasOwn(value, "imageId") &&
                    value.imageId !== null &&
                    ! known.has(value.imageId)) {
                    throw new TypeError(
                        `${path}.imageId refers to an unknown Image.`
                    );
                }
                for (const [key, child] of Object.entries(value)) {
                    if (key !== "imageId") {
                        visit(child, `${path}.${key}`);
                    }
                }
            };
            for (const [id, definition] of Object.entries(
                definitions ?? {}
            )) {
                visit(definition, `${collection}.${id}`);
            }
        }
    }

    /** Consumer records reference shared Images; they never own binary data. */
    static assertConsumers(worldData) {
        const collections = [
            ["textureDefinitions", "Texture"],
            ["backgroundDefinitions", "Background"],
            ["portraitDefinitions", "Portrait"],
        ];
        const known = worldData.imageDefinitions ?? {};
        for (const [key, label] of collections) {
            for (const [id, definition] of Object.entries(
                worldData[key] ?? {}
            )) {
                const required = key === "textureDefinitions" ||
                    key === "backgroundDefinitions" &&
                        (definition.type ?? "image") === "image";
                const imageId = definition.imageId;
                if (required && ! Object.hasOwn(known, imageId)) {
                    throw new TypeError(
                        `${label} '${id}' requires a valid imageId.`
                    );
                }
                if (imageId !== undefined && imageId !== null &&
                    ! Object.hasOwn(known, imageId)) {
                    throw new TypeError(
                        `${label} '${id}' refers to an unknown Image.`
                    );
                }
                for (const field of [
                    "src", "sourceName", "sourcePath", "mimeType",
                    "byteSize", "width", "height",
                ]) {
                    if (Object.hasOwn(definition, field)) {
                        throw new TypeError(
                            `${label} '${id}' stores '${field}' instead ` +
                            "of using the shared Image pool."
                        );
                    }
                }
            }
        }
    }

    static filter(images, worldData, options = {}) {
        const filter = options.filter ?? "unassigned";
        const query = String(options.query ?? "").toLowerCase().trim();
        return images.filter(image => {
            const used = this.usages(worldData, image.id).length > 0;
            const matchesFilter = filter === "all" ||
                filter === "assigned" && used ||
                filter === "unassigned" && ! used;
            const matchesQuery = ! query || [
                image.id, image.name, image.sourceName,
                image.sourcePath,
            ].some(value => String(value ?? "").toLowerCase()
                .includes(query));
            return matchesFilter && matchesQuery;
        });
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = ImageAssetSchema;
}
