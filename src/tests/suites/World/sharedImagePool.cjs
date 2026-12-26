"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ImageAssetSchema = require("../../../scripts/ImageAssetSchema.js");
const Package = require("../../../scripts/TardQuestWorldPackage.js");
const root = path.resolve(__dirname, "../../..");

function createWorld() {
    const context = vm.createContext({ console, structuredClone });
    const sources = [
        "scripts/engine/Scripting/BAStard.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Scripting/BAStardProgramCache.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
        "scripts/engine/Entities/Party/PartyMemberVoice.js",
        "scripts/engine/Entities/Party/PartyMemberMoves.js",
        "scripts/SpriteDefinitionSchema.js",
        "scripts/BattlePresentationSchema.js",
        "scripts/ImageAssetSchema.js",
        "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
    ];
    for (const filename of sources) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    const world = vm.runInContext("World", context);
    world.clear();
    return world;
}

function image(id, src = "data:image/png;base64,AA==") {
    return {
        id,
        name: id,
        src,
        width: 16,
        height: 24,
        sourceName: `${id}.png`,
        sourcePath: `art/${id}.png`,
        byteSize: 1,
    };
}

const plain = value => JSON.parse(JSON.stringify(value));

test("Image pool stores and validates independent source images", () => {
    const world = createWorld();
    assert.equal(world.setImageDefinition(image("mole-idle")), true);
    const original = image("mole-idle");
    original.name = "Changed outside World";
    assert.equal(world.getImageDefinition("mole-idle").name, "mole-idle");
    assert.equal(world.setImageDefinition({ ...image("bad"), width: 0 }),
        false);
    assert.equal(world.getImageDefinition("bad"), null);
    const data = world.toData();
    world.clear();
    assert.equal(world.fromData(data), true);
    assert.deepEqual(plain(world.getImageDefinitions()),
        [plain(image("mole-idle"))]);
});

test("Assignments are inferred and images remain shareable", () => {
    const world = createWorld();
    world.setImageDefinition(image("one"));
    world.setImageDefinition(image("two"));
    world.setImageDefinition(image("three"));
    world.textureDefinitions.floor = {
        id: "floor", name: "Floor", imageId: "one",
    };
    world.portraitDefinitions.face = {
        id: "face", name: "Face", imageId: "one",
    };
    world.spriteDefinitions.actor = {
        id: "actor", name: "Actor", animations: {
            idle: { frames: [{ imageId: "three" }] },
        },
    };
    const images = world.getImageDefinitions();
    const ids = options => ImageAssetSchema.filter(images, world, options)
        .map(item => item.id).join(",").split(",");
    assert.deepEqual(ids(), ["two"]);
    assert.deepEqual(ids({ filter: "assigned" }), ["one", "three"]);
    assert.deepEqual(ids({ filter: "all", query: "one" }), ["one"]);
    assert.equal(world.getImageUsages("one").length, 2);
    assert.equal(world.removeImageDefinition("one"), false);
    assert.match(world.lastImageError, /Texture.*Floor.*Portrait.*Face/);
    assert.equal(world.renamePoolImageDefinition("one", "shared"), true);
    assert.equal(world.textureDefinitions.floor.imageId, "shared");
    assert.equal(world.portraitDefinitions.face.imageId, "shared");
    assert.equal(world.getImageDefinition("one"), null);
    assert.equal(world.removeImageDefinition("two"), true);
    assert.equal(world.getImageDefinition("two"), null);
});

test("Image pool rejects malformed IDs, dimensions, and data", () => {
    assert.throws(() => ImageAssetSchema.normalizeCollection({
        first: image("other"),
    }), /mismatched ID/);
    assert.throws(() => ImageAssetSchema.normalize({
        ...image("valid"), src: "",
    }), /requires a valid ID/);
    assert.throws(() => ImageAssetSchema.normalize({
        ...image("valid"), height: 2.5,
    }), /requires a valid ID/);
    assert.throws(() => ImageAssetSchema.normalizeCollection([]),
        /must be an object/);
});

test("World loading and package creation reject dangling image references",
    async () => {
        const world = createWorld();
        const data = world.toData();
        data.textureDefinitions.dirt = {
            id: "dirt", name: "Dirt", imageId: "not-imported",
        };
        assert.equal(world.fromData(data), false);
        assert.match(world.lastLoadError, /unknown Image/);
        await assert.rejects(Package.create(data), /unknown Image/);
    });

test("World packages and Test preview preserve unassigned images", async () => {
    const fixturePath = path.join(root, "examples",
        "battle-presentation-stage-2-lab.tqworld");
    const opened = await Package.open(new Blob([
        fs.readFileSync(fixturePath),
    ]));
    try {
        const texture = opened.assetStore.resolve(
            opened.worldData.imageDefinitions[
                opened.worldData.textureDefinitions.white.imageId
            ].src
        );
        const src = opened.assetStore.register(
            "editor-assets/shared-image.png", texture
        );
        opened.worldData.imageDefinitions = {
            ...opened.worldData.imageDefinitions,
            spare: image("spare", src),
        };
        const blob = await Package.create(opened.worldData, {
            assetStore: opened.assetStore,
        });
        const reopened = await Package.open(blob);
        try {
            assert.equal(reopened.worldData.imageDefinitions.spare.name,
                "spare");
            const imageSource = reopened.worldData.imageDefinitions.spare.src;
            assert.match(imageSource, /^blob:/);
            assert.equal((await reopened.assetStore.resolve(imageSource)
                .slice(0, 8).arrayBuffer()).byteLength, 8);
            const previewBundle = Package.createPreviewBundle(
                reopened.worldData, reopened.assetStore
            );
            const preview = Package.resolvePreviewBundle(
                previewBundle.worldData, previewBundle.assets
            );
            try {
                const previewSource = preview.worldData
                    .imageDefinitions.spare.src;
                assert.ok(preview.assetStore.resolve(previewSource));
            } finally {
                preview.assetStore.close();
            }
        } finally {
            reopened.assetStore.close();
        }
    } finally {
        opened.assetStore.close();
    }
});

test("World splash artwork is a tracked, rename-safe Image reference",
    async () => {
        const world = createWorld();
        assert.equal(world.setImageDefinition(image("cover")), true);
        world.splashImageId = "cover";
        assert.equal(world.getImageUsages("cover")[0].type, "World");
        assert.deepEqual(Array.from(ImageAssetSchema.filter(
            world.getImageDefinitions(), world, { filter: "assigned" }
        ), item => item.id), ["cover"]);
        assert.equal(world.removeImageDefinition("cover"), false);
        assert.match(world.lastImageError, /World/);
        assert.equal(world.renamePoolImageDefinition("cover", "splash"),
            true);
        assert.equal(world.splashImageId, "splash");
        const data = world.toData();
        assert.equal(data.splashImageId, "splash");
        assert.equal(world.fromData(data), true);
        assert.equal(world.splashImageId, "splash");
        data.splashImageId = "not-imported";
        assert.throws(() => ImageAssetSchema.assertReferences(data),
            /World splashImageId refers to an unknown Image/);
        assert.equal(world.fromData(data), false);
        await assert.rejects(Package.create(data), /unknown Image/);
        world.clear();
        assert.equal(world.splashImageId, null);
    });

test("Splash image asset survives World package and preview round trips",
    async () => {
        const fixturePath = path.join(root, "examples",
            "battle-presentation-stage-2-lab.tqworld");
        const opened = await Package.open(new Blob([
            fs.readFileSync(fixturePath),
        ]));
        try {
            const imageId = opened.worldData.textureDefinitions.white.imageId;
            opened.worldData.splashImageId = imageId;
            const archive = await Package.create(opened.worldData, {
                assetStore: opened.assetStore,
            });
            const reopened = await Package.open(archive);
            try {
                assert.equal(reopened.worldData.splashImageId, imageId);
                const source = reopened.worldData.imageDefinitions[imageId].src;
                assert.ok(reopened.assetStore.resolve(source));
                const bundle = Package.createPreviewBundle(
                    reopened.worldData, reopened.assetStore
                );
                assert.equal(bundle.worldData.splashImageId, imageId);
            } finally {
                reopened.assetStore.close();
            }
        } finally {
            opened.assetStore.close();
        }
    });
