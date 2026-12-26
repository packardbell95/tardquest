"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const createMovementFixture = require("../../helpers/movementFixture.cjs");

const validGradient = {
    id: "twilight-gradient",
    name: "Twilight",
    type: "linear",
    angle: 40,
    stops: [
        { color: "#091125", position: 0 },
        { color: "#885899", position: 0.7 },
        { color: "#f4af73", position: 1 },
    ],
};

test("procedural background definitions survive world serialization", () => {
    const { world, map } = createMovementFixture();
    assert.equal(world.setBackgroundDefinition(validGradient), true);
    assert.equal(world.setBackgroundDefinition({
        id: "single-color", name: "Single Color",
        type: "solid", color: "#334455", quantize: false,
    }), true);
    assert.equal(world.setBackgroundDefinition({
        id: "glow", name: "Glow", type: "radial",
        centerX: 0.4, centerY: 0.5, radius: 0.7,
        stops: validGradient.stops,
    }), true);

    map.backgroundId = validGradient.id;
    assert.equal(world.fromData(structuredClone(world.toData())), true);
    assert.equal(world.getMap(map.id).backgroundId, validGradient.id);
    const restored = world.getBackgroundDefinition(validGradient.id);
    assert.equal(restored.projection, "fixed");
    assert.equal(restored.quantize, true);
    assert.equal(restored.frameCount, 1);
    assert.deepEqual(restored.stops, validGradient.stops);
    assert.equal(world.getBackgroundDefinition("single-color")
        .quantize, false);
});

test("shared Image backgrounds default to panorama projection", () => {
    const { world } = createMovementFixture();
    world.setImageDefinition({ id: "sky", name: "Sky",
        src: "data:image/png;base64,AA==", width: 400, height: 100 });
    assert.equal(world.setBackgroundDefinition({
        id: "legacy-sky", name: "Legacy Sky", imageId: "sky",
    }), true);
    const definition = world.getBackgroundDefinition("legacy-sky");
    assert.equal(definition.type, "image");
    assert.equal(definition.projection, "panorama");
    assert.equal(definition.quantize, false);
});

test("background quantization overrides survive serialization", () => {
    const { world } = createMovementFixture();
    const legacyBackground = {
        id: "legacy-unquantized",
        name: "Legacy Unquantized",
        type: "solid",
        color: "#112233",
        quantize: false,
    };
    assert.equal(world.setBackgroundDefinition(legacyBackground), true);
    assert.equal(world.getBackgroundDefinition(legacyBackground.id)
        .quantize, false);
    assert.equal(world.toData().backgroundDefinitions[legacyBackground.id]
        .quantize, false);
});

test("background definitions reject malformed color and gradient data", () => {
    const { world } = createMovementFixture();
    const invalid = [
        { type: "unknown" },
        { type: "solid", color: "red" },
        { ...validGradient, angle: 700 },
        { ...validGradient, stops: [] },
        { ...validGradient, stops: [{ color: "#ffffff", position: 2 }] },
        { ...validGradient, stops: [
            { color: "#abc", position: 0 },
            { color: "#ffffff", position: 1 },
        ] },
        { type: "radial", centerX: 0.5, centerY: 1.5,
            radius: 1, stops: validGradient.stops },
    ];
    for (const [index, definition] of invalid.entries()) {
        assert.equal(world.setBackgroundDefinition({
            id: `bad-${index}`, name: `Bad ${index}`, ...definition,
        }), false);
    }
});


test("procedural backgrounds need no packaged image assets", () => {
    const { world } = createMovementFixture();
    assert.equal(world.setBackgroundDefinition(validGradient), true);
    const TardQuestWorldPackage = require(
        "../../../scripts/TardQuestWorldPackage.js"
    );
    const bundle = TardQuestWorldPackage.createPreviewBundle(
        world.toData(), null
    );
    const background = bundle.worldData.backgroundDefinitions
        [validGradient.id];
    assert.equal(background.type, "linear");
    assert.equal(background.src, undefined);
    assert.equal(bundle.assets.length, 0);
});


test("converting an image to a gradient discards unused raster metadata", () => {
    const { world } = createMovementFixture();
    assert.equal(world.setBackgroundDefinition({
        ...validGradient,
        src: "blob:unused-image",
        width: 800,
        height: 200,
        sourceName: "old.png",
    }), true);
    const definition = world.getBackgroundDefinition(validGradient.id);
    assert.equal(definition.src, undefined);
    assert.equal(definition.width, undefined);
    assert.equal(definition.sourceName, undefined);
});

test("shared Image backgrounds resolve after a package load", async () => {
    const { world, map } = createMovementFixture();
    const imageBytes = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC" +
        "AAAAC0lEQVR42mP8/x8AAwMCAO+/yQAAAABJRU5ErkJggg==";
    world.setImageDefinition({ id: "shared-sky", name: "Shared Sky",
        src: `data:image/png;base64,${imageBytes}`,
        width: 1, height: 1 });
    const original = { id: "old-background", name: "Old Background",
        imageId: "shared-sky", frameCount: 1, frameDelayMs: 100 };
    assert.equal(world.setBackgroundDefinition(original), true);
    map.backgroundId = original.id;

    const WorldPackage = require(
        "../../../scripts/TardQuestWorldPackage.js"
    );
    const archive = await WorldPackage.create(world.toData());
    const opened = await WorldPackage.open(archive);
    try {
        const restoredData = opened.worldData.backgroundDefinitions
            [original.id];
        assert.equal(restoredData.type, "image");
        assert.equal(restoredData.projection, "panorama");
        assert.equal(restoredData.src, undefined);
        assert.equal(restoredData.imageId, "shared-sky");
        assert.match(opened.worldData.imageDefinitions["shared-sky"].src,
            /^blob:/);
        assert.ok(opened.assetStore.resolve(
            opened.worldData.imageDefinitions["shared-sky"].src));
        assert.equal(world.fromData(opened.worldData), true);
        assert.equal(world.getMap(map.id).backgroundId, original.id);
        assert.equal(world.getBackgroundDefinition(original.id).src,
            opened.worldData.imageDefinitions["shared-sky"].src);
    } finally {
        opened.assetStore.close();
    }
});
