"use strict";

/** Editor-only generation and installation of ordinary starter texture assets. */
const StarterTextureGenerator = (() => {
    const size = 32;
    const definitions = Object.freeze({
        white: Object.freeze({ name: "White", base: [255, 255, 255],
            variation: 0, seed: 0x13a5f17 }),
        "dirt-1": Object.freeze({ name: "Dirt 1", base: [104, 72, 42],
            variation: 24, seed: 0x4d2c917 }),
        "dirt-2": Object.freeze({ name: "Dirt 2", base: [104, 72, 42],
            variation: 24, seed: 0x61f8a23 }),
        "dirt-3": Object.freeze({ name: "Dirt 3", base: [104, 72, 42],
            variation: 24, seed: 0x9b37e51 }),
        "stone-1": Object.freeze({ name: "Stone 1", base: [112, 116, 118],
            variation: 28, seed: 0x73e19ab }),
        "stone-2": Object.freeze({ name: "Stone 2", base: [112, 116, 118],
            variation: 28, seed: 0x15c6d83 }),
        "stone-3": Object.freeze({ name: "Stone 3", base: [112, 116, 118],
            variation: 28, seed: 0xa42f769 }),
        "moss-1": Object.freeze({ name: "Moss 1", base: [45, 78, 39],
            variation: 22, seed: 0x28bd541 }),
        "moss-2": Object.freeze({ name: "Moss 2", base: [45, 78, 39],
            variation: 22, seed: 0x57d13cb }),
        "moss-3": Object.freeze({ name: "Moss 3", base: [45, 78, 39],
            variation: 22, seed: 0xc839a17 }),
    });
    const legacyMapping = Object.freeze({
        default: "white", floor: "dirt-1", dirt: "dirt-1",
        stone: "stone-1", moss: "moss-1", ceiling: "white",
    });

    function hash(seed, x, y) {
        let value = seed ^ Math.imul(x + 1, 0x9e3779b1) ^
            Math.imul(y + 1, 0x85ebca77);
        value = Math.imul(value ^ value >>> 16, 0x7feb352d);
        value = Math.imul(value ^ value >>> 15, 0x846ca68b);
        return (value ^ value >>> 16) >>> 0;
    }

    function createPixels(id) {
        const recipe = definitions[id];
        if (! recipe) throw new RangeError(`Unknown starter texture: ${id}`);
        const pixels = new Uint8ClampedArray(size * size * 4);
        for (let y = 0; y < size; ++y) {
            for (let x = 0; x < size; ++x) {
                // Matching opposite edges makes nearest-neighbor repetition
                // seamless while preserving seeded pixel-scale variation.
                const sampleX = x === size - 1 ? 0 : x;
                const sampleY = y === size - 1 ? 0 : y;
                const noise = hash(recipe.seed, sampleX, sampleY);
                const delta = recipe.variation === 0 ? 0 :
                    noise % (recipe.variation * 2 + 1) - recipe.variation;
                const index = (x + y * size) * 4;
                for (let channel = 0; channel < 3; ++channel) {
                    pixels[index + channel] = Math.max(0, Math.min(255,
                        recipe.base[channel] + delta));
                }
                pixels[index + 3] = 255;
            }
        }
        return pixels;
    }

    function dataUrlToBlob(dataUrl) {
        const [header, encoded] = dataUrl.split(",", 2);
        const mimeType = header.match(/^data:([^;]+)/)?.[1] ?? "image/png";
        const bytes = Uint8Array.from(atob(encoded), character =>
            character.charCodeAt(0));
        return new Blob([bytes], { type: mimeType });
    }

    function createBlob(id) {
        if (typeof document === "undefined") {
            throw new Error("Starter PNG encoding requires an editor document.");
        }
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        const imageData = context.createImageData(size, size);
        imageData.data.set(createPixels(id));
        context.putImageData(imageData, 0, 0);
        return dataUrlToBlob(canvas.toDataURL("image/png"));
    }

    return Object.freeze({ size, definitions, legacyMapping, createPixels,
        createBlob });
})();

if (typeof Editor !== "undefined") Object.assign(Editor, {
    starterTextureDefaults: { floor: "dirt-1", wall: "stone-1", ceiling: "white" },

    detectLegacyTextureReferences() {
        const counts = Object.fromEntries(Object.keys(
            StarterTextureGenerator.legacyMapping).map(id => [id, 0]));
        for (const gameMap of this.world.maps) {
            for (const row of gameMap.cells) {
                for (const cell of row) {
                    const references = [cell.floorTextureId,
                        cell.ceilingTextureId,
                        ...Object.values(cell.wallTextureIds ?? {})];
                    for (const id of references) {
                        if (Object.hasOwn(counts, id) &&
                            ! this.world.getTextureDefinition(id)) ++counts[id];
                    }
                }
            }
        }
        return { counts, total: Object.values(counts).reduce(
            (total, count) => total + count, 0) };
    },

    getUnresolvedTextureReferences() {
        const unresolved = new Set();
        for (const gameMap of this.world.maps) {
            for (const row of gameMap.cells) {
                for (const cell of row) {
                    for (const id of [cell.floorTextureId,
                        cell.ceilingTextureId,
                        ...Object.values(cell.wallTextureIds ?? {})]) {
                        if (typeof id === "string" &&
                            ! this.world.getTextureDefinition(id)) {
                            unresolved.add(id);
                        }
                    }
                }
            }
        }
        return [...unresolved].sort();
    },

    addStarterTextures(options = {}) {
        const added = [];
        for (const [id, recipe] of Object.entries(
            StarterTextureGenerator.definitions)) {
            if (this.world.getTextureDefinition(id)) continue;
            const blob = StarterTextureGenerator.createBlob(id);
            const src = this.registerWorldAsset(blob, `starter-${id}.png`);
            const imageId = this.createPoolImageId(`starter-${id}.png`);
            const image = {
                id: imageId, name: recipe.name, src,
                width: StarterTextureGenerator.size,
                height: StarterTextureGenerator.size,
                sourceName: `starter-${id}.png`,
                sourcePath: `generated/starter-${id}.png`,
                mimeType: "image/png", byteSize: blob.size,
            };
            if (! this.world.setImageDefinition(image)) {
                throw new Error(`Could not create Image ${imageId}`);
            }
            const definition = {
                id, name: recipe.name, imageId, labels: ["Starter"],
            };
            if (this.world.setTextureDefinition(definition)) added.push(id);
        }
        let remapped = 0;
        if (options.upgradeLegacy) {
            for (const gameMap of this.world.maps) {
                for (const row of gameMap.cells) {
                    for (const cell of row) {
                        const remap = id => {
                            if (typeof id !== "string" ||
                                this.world.getTextureDefinition(id)) return id;
                            const target = StarterTextureGenerator
                                .legacyMapping[id];
                            if (! target ||
                                ! this.world.getTextureDefinition(target)) return id;
                            ++remapped;
                            return target;
                        };
                        cell.floorTextureId = remap(cell.floorTextureId);
                        cell.ceilingTextureId = remap(cell.ceilingTextureId);
                        for (const face of Object.keys(
                            cell.wallTextureIds ?? {})) {
                            cell.wallTextureIds[face] = remap(
                                cell.wallTextureIds[face]);
                        }
                    }
                }
            }
        }
        this.ensureTerrainTextureSelections?.();
        this.textureRepositoryChanged?.();
        this.scheduleInformationArchitectureUpdate?.();
        return { added, remapped,
            unresolved: this.getUnresolvedTextureReferences() };
    },

    getStarterMapAppearancePalettes() {
        const available = this.world.getTextureDefinitions().map(({ id }) => id);
        const preferred = (prefix, fallback) => {
            const starter = [1, 2, 3].map(number => `${prefix}-${number}`)
                .filter(id => available.includes(id));
            if (starter.length) {
                return starter;
            }
            const choices = this.getTerrainTexturePalette?.(fallback) ?? [];
            const selected = choices.filter(id => available.includes(id));
            return selected.length ? selected : available.slice(0, 1);
        };
        return {
            floor: preferred("dirt", "floor"),
            wall: preferred("stone", "wall"),
            ceiling: [],
        };
    },

    initializeEditorMapTextures(gameMap, options = {}) {
        if (! gameMap) {
            return false;
        }
        const palettes = options.palettes ??
            this.getStarterMapAppearancePalettes();
        const seed = options.seed ?? this.createMapGeneratorSeed?.() ??
            `starter-${gameMap.id}`;
        return MapAppearanceGenerator.apply(gameMap, { seed, palettes });
    },

    getEditorCellTextureOptions(type) {
        const floorTextureId = this.getValidTerrainTextureId?.(
            this.mapEditing?.terrain?.textureIds?.floor,
            this.starterTextureDefaults.floor) ?? null;
        const wallTextureId = this.getValidTerrainTextureId?.(
            this.mapEditing?.terrain?.textureIds?.wall,
            this.starterTextureDefaults.wall) ?? null;
        const options = { floorTextureId, ceilingTextureId: null };
        if (type === "wall") options.wallTextureIds = Object.fromEntries(
            this.wallFaces.map(face => [face, wallTextureId]));
        return options;
    },
});

if (typeof module !== "undefined" && module.exports) {
    module.exports = StarterTextureGenerator;
}
