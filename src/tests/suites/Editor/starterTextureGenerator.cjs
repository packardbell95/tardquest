"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const StarterTextureGenerator = require(
    "../../../scripts/editor/StarterTextureGenerator.js"
);

test("starter texture pixels are deterministic, varied, and tileable", () => {
    assert.equal(StarterTextureGenerator.size, 32);
    assert.deepEqual(Object.keys(StarterTextureGenerator.definitions),
        ["white", "dirt-1", "dirt-2", "dirt-3", "stone-1", "stone-2", "stone-3",
            "moss-1", "moss-2", "moss-3"]);

    for (const id of Object.keys(StarterTextureGenerator.definitions)) {
        const first = StarterTextureGenerator.createPixels(id);
        const second = StarterTextureGenerator.createPixels(id);
        assert.equal(first.length, 32 * 32 * 4);
        assert.deepEqual(first, second, `${id} must have repeatable pixels`);

        for (let coordinate = 0; coordinate < 32; ++coordinate) {
            for (let channel = 0; channel < 4; ++channel) {
                assert.equal(first[(coordinate * 32) * 4 + channel],
                    first[(coordinate * 32 + 31) * 4 + channel],
                    `${id} must join horizontally`);
                assert.equal(first[coordinate * 4 + channel],
                    first[((31 * 32 + coordinate) * 4) + channel],
                    `${id} must join vertically`);
            }
        }

        const colors = new Set();
        const recipe = StarterTextureGenerator.definitions[id];
        for (let index = 0; index < first.length; index += 4) {
            assert.equal(first[index + 3], 255);
            for (let channel = 0; channel < 3; ++channel) {
                assert.ok(Math.abs(first[index + channel] -
                    recipe.base[channel]) <= recipe.variation, id);
            }
            colors.add(`${first[index]},${first[index + 1]},${first[index + 2]}`);
        }
        assert.equal(colors.size === 1, id === "white");
    }

    assert.deepEqual([...StarterTextureGenerator.createPixels("white")]
        .filter((_, index) => index % 4 !== 3)
        .every(channel => channel === 255), true);
});

test("numbered first starters retain the original recipes and pixel hashes", () => {
    // Captured from the November 6 baseline before adding the six variants.
    const originals = {
        white: { name: "White", base: [255, 255, 255], variation: 0,
            seed: 0x13a5f17,
            sha256: "f47a8ec3e9aff2318d896942282ad4fe37d6391c82914f54a5da8a37de1300c6" },
        "dirt-1": { name: "Dirt 1", base: [104, 72, 42], variation: 24,
            seed: 0x4d2c917,
            sha256: "d34e335a425da43f161966ed5f970fc93e767df7a2c7de2852a782236da705eb" },
        "stone-1": { name: "Stone 1", base: [112, 116, 118], variation: 28,
            seed: 0x73e19ab,
            sha256: "fd38a97e165de3102bda26467946121430b91e43b3cd84b2472f7f0545aa0dd0" },
        "moss-1": { name: "Moss 1", base: [45, 78, 39], variation: 22,
            seed: 0x28bd541,
            sha256: "d1b1a416dc3eacac93840a2158ea7d7713c43966ad97f576b3683b94ced46e96" },
    };
    for (const [id, { sha256, ...recipe }] of Object.entries(originals)) {
        assert.deepEqual(StarterTextureGenerator.definitions[id], recipe);
        assert.equal(createHash("sha256").update(
            StarterTextureGenerator.createPixels(id)).digest("hex"), sha256, id);
    }
});

test("each material has three distinct seeds and pixels with the same palette", () => {
    for (const material of ["dirt", "stone", "moss"]) {
        const ids = [1, 2, 3].map(number => `${material}-${number}`);
        const original = StarterTextureGenerator.definitions[ids[0]];
        const seeds = new Set();
        const buffers = new Set();
        ids.forEach((id, index) => {
            const recipe = StarterTextureGenerator.definitions[id];
            assert.equal(recipe.name, material[0].toUpperCase() +
                material.slice(1) + ` ${index + 1}`);
            assert.deepEqual(recipe.base, original.base);
            assert.equal(recipe.variation, original.variation);
            seeds.add(recipe.seed);
            buffers.add(Buffer.from(StarterTextureGenerator.createPixels(id)).toString("hex"));
        });
        assert.equal(seeds.size, 3);
        assert.equal(buffers.size, 3);
    }
});

test("legacy starter mapping preserves ceiling presence", () => {
    assert.deepEqual(StarterTextureGenerator.legacyMapping, {
        default: "white",
        floor: "dirt-1",
        dirt: "dirt-1",
        stone: "stone-1",
        moss: "moss-1",
        ceiling: "white",
    });
});
