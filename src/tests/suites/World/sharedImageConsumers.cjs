"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const createMovementFixture = require("../../helpers/movementFixture.cjs");
const WorldPackage = require("../../../scripts/TardQuestWorldPackage.js");

const tinyPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC" +
    "AAAAC0lEQVR42mP8/x8AAwMCAO+/yQAAAABJRU5ErkJggg==";

function addImage(world, id = "shared") {
    assert.equal(world.setImageDefinition({
        id, name: "Shared artwork",
        src: `data:image/png;base64,${tinyPng}`,
        width: 1, height: 1,
        sourceName: `${id}.png`,
    }), true);
}

test("Textures, backgrounds and portraits share one Image by ID", () => {
    const { world } = createMovementFixture();
    addImage(world);
    assert.equal(world.setTextureDefinition({
        id: "stone", name: "Stone", imageId: "shared", labels: [],
    }), true);
    assert.equal(world.setBackgroundDefinition({
        id: "sky", name: "Sky", imageId: "shared", type: "image",
    }), true);
    assert.equal(world.setPortraitDefinition({
        id: "face", name: "Face", imageId: "shared", frameCount: 1,
        frameDelayMs: [100], playbackMode: "repeat", fit: "contain",
    }), true);
    assert.equal(world.getImageUsages("shared").length, 3);
    assert.equal(world.removeImageDefinition("shared"), false);
    const projected = [
        world.getTextureDefinition("stone"),
        world.getBackgroundDefinition("sky"),
        world.getPortraitDefinition("face"),
    ];
    assert.ok(projected.every(item => item.src ===
        world.getImageDefinition("shared").src));
    assert.ok(projected.every(item => item.width === 1));
    const data = world.toData();
    for (const collection of [
        "textureDefinitions", "backgroundDefinitions",
        "portraitDefinitions",
    ]) {
        const [definition] = Object.values(data[collection]);
        assert.equal(definition.imageId, "shared");
        assert.equal(Object.hasOwn(definition, "src"), false);
        assert.equal(Object.hasOwn(definition, "width"), false);
    }
    assert.equal(world.fromData(data), true);
    assert.equal(world.renamePoolImageDefinition("shared", "shared-new"),
        true);
    assert.equal(world.getTextureDefinition("stone").imageId,
        "shared-new");
    assert.equal(world.getBackgroundDefinition("sky").imageId,
        "shared-new");
    assert.equal(world.getPortraitDefinition("face").imageId,
        "shared-new");
});

test("Missing Image references and legacy source records are rejected", () => {
    const { world } = createMovementFixture();
    assert.equal(world.setTextureDefinition({
        id: "orphan", name: "Orphan", imageId: "absent",
    }), false);
    assert.equal(world.setBackgroundDefinition({
        id: "orphan", name: "Orphan", type: "image",
        imageId: "absent",
    }), false);
    assert.equal(world.setPortraitDefinition({
        id: "orphan", imageId: "absent",
    }), false);
    const data = world.toData();
    data.textureDefinitions.old = {
        id: "old", name: "Old", src: `data:image/png;base64,${tinyPng}`,
    };
    assert.equal(world.fromData(data), false);
    assert.match(world.lastLoadError, /requires a valid imageId/);
});

test("The World ZIP packages shared artwork exactly once", async () => {
    const { world } = createMovementFixture();
    addImage(world);
    world.setTextureDefinition({
        id: "stone", name: "Stone", imageId: "shared",
    });
    world.setBackgroundDefinition({
        id: "sky", name: "Sky", type: "image", imageId: "shared",
    });
    world.setPortraitDefinition({
        id: "face", name: "Face", imageId: "shared", frameCount: 1,
        frameDelayMs: [100], playbackMode: "repeat",
    });
    const packaged = await WorldPackage.create(world.toData());
    const archive = await require("../../../scripts/TardQuestZipArchive.js")
        .open(packaged);
    const paths = archive.paths().filter(item => item.startsWith(
        "assets/images/"));
    assert.equal(paths.length, 1);
    const opened = await WorldPackage.open(packaged);
    try {
        const imageSource = opened.worldData.imageDefinitions.shared.src;
        assert.ok(opened.assetStore.resolve(imageSource));
        assert.ok(! Object.hasOwn(
            opened.worldData.textureDefinitions.stone, "src"));
        assert.equal(opened.worldData.backgroundDefinitions.sky.imageId,
            "shared");
        assert.equal(opened.worldData.portraitDefinitions.face.imageId,
            "shared");
        assert.equal(world.fromData(opened.worldData), true);
        assert.equal(world.getPortraitDefinition("face").src, imageSource);
    } finally {
        opened.assetStore.close();
    }
});

test("Portrait drawing respects variable image sizes and fitting", () => {
    const script = fs.readFileSync(path.resolve(__dirname,
        "../../../scripts/Portrait.js"), "utf8");
    const context = vm.createContext({ console });
    vm.runInContext(script, context);
    const portrait = vm.runInContext("Portrait", context);
    const draws = [];
    portrait.context = {
        clearRect() {}, save() {}, restore() {}, beginPath() {},
        rect() {}, clip() {}, translate() {}, scale() {},
        drawImage(...args) { draws.push(args); },
    };
    portrait.animationImage = { naturalWidth: 64, naturalHeight: 128 };
    portrait.animationDefinition = { frameCount: 2, fit: "contain" };
    portrait.frame = 1;
    portrait.drawFrame();
    assert.equal(draws[0][1], 0);
    assert.equal(draws[0][2], 64);
    assert.equal(draws[0][3], 64);
    assert.equal(draws[0][4], 64);
    assert.equal(draws[0][7], 168);
    portrait.animationDefinition.fit = "cover";
    portrait.drawFrame();
    assert.ok(draws[1][7] > 168);
});
