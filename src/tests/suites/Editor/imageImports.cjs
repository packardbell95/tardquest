"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Schema = require("../../../scripts/SpriteDefinitionSchema.js");
const Package = require("../../../scripts/TardQuestWorldPackage.js");
const root = path.resolve(__dirname, "../../..");

function setup() {
    const context = vm.createContext({ console, structuredClone, File });
    for (const filename of [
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
        "scripts/ImageAssetSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
        "scripts/editor/Editor.js",
        "scripts/editor/SpriteEditorSupport.js",
        "scripts/editor/SpriteCompositionEditor.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename),
            "utf8"), context, { filename });
    }
    const { World, Editor } = vm.runInContext(
        "({ World, Editor })", context);
    World.clear();
    Editor.world = World;
    return { World, Editor };
}

const pixel = "data:image/png;base64," +
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC" +
    "AAAAC0lEQVR42mP8/x8AAwMCAO+/yQAAAABJRU5ErkJggg==";

function addImage(world, id) {
    assert.equal(world.setImageDefinition({ id, name: id, src: pixel,
        width: 1, height: 1 }), true);
}

function sprite() {
    return {
        id: "mole", name: "Mole", type: "billboard",
        directional: false, worldWidth: 1,
        worldHeight: 1, depthOffset: 0,
        defaultAnimation: "idle",
        animations: {
            idle: { frameDurationMs: 150, loop: true },
            hurt: { frameDurationMs: 75, loop: false },
        },
        lods: [{ frames: {
            idle: [{ imageId: "idle" }],
            hurt: [{ imageId: "hurt" }],
        } }],
    };
}

test("Sprite authors can combine separately imported idle and hurt Images",
    () => {
        const { World } = setup();
        addImage(World, "idle");
        addImage(World, "hurt");
        assert.equal(World.setSpriteDefinition(sprite()), true);
        assert.equal(World.getSpriteDefinition("mole")
            .lods[0].frames.hurt[0].imageId, "hurt");
        assert.equal(World.getImageUsages("idle").length, 1);
        assert.equal(World.getImageUsages("hurt").length, 1);
    });

test("Used Sprite Images cannot be deleted, but can be renamed safely", () => {
    const { World } = setup();
    addImage(World, "idle");
    addImage(World, "hurt");
    World.setSpriteDefinition(sprite());
    assert.equal(World.removeImageDefinition("hurt"), false);
    assert.equal(World.renamePoolImageDefinition("hurt", "damaged"), true);
    assert.equal(World.getSpriteDefinition("mole")
        .lods[0].frames.hurt[0].imageId, "damaged");
    assert.equal(World.getImageUsages("damaged").length, 1);
});

test("Sprite Images serialize without sheets and survive World loading", () => {
    const { World } = setup();
    addImage(World, "idle");
    addImage(World, "hurt");
    World.setSpriteDefinition(sprite());
    const data = World.toData();
    assert.equal(Object.hasOwn(data, "spriteSheetDefinitions"), false);
    World.clear();
    assert.equal(World.fromData(data), true);
    assert.equal(World.getSpriteDefinitions().length, 1);
    assert.equal(World.getSpriteDefinition("mole")
        .animations.hurt.loop, false);
});

test("Missing Image frames and mismatched LOD sequences are rejected", () => {
    const images = { idle: {}, hurt: {} };
    const missing = sprite();
    missing.lods[0].frames.hurt[0].imageId = "missing";
    assert.match(Schema.spriteErrors(missing, images).join(" "),
        /requires an existing Image/);
    const uneven = sprite();
    uneven.lods.push({ frames: {
        idle: [{ imageId: "idle" }, { imageId: "idle" }],
        hurt: [{ imageId: "hurt" }],
    } });
    assert.match(Schema.spriteErrors(uneven, images).join(" "),
        /match LOD 1/);
});

test("Directional frames reference exactly eight independently pooled Images",
    () => {
        const directional = sprite();
        directional.directional = true;
        for (const frames of Object.values(directional.lods[0].frames)) {
            frames[0] = { directions: Array.from({ length: 8 },
                () => ({ imageId: "idle" })) };
        }
        assert.deepEqual(Schema.spriteErrors(directional,
            { idle: {}, hurt: {} }), []);
        directional.lods[0].frames.idle[0].directions.pop();
        assert.match(Schema.spriteErrors(directional,
            { idle: {}, hurt: {} }).join(" "), /requires 8 view/);
});

test("Old sheet-based sprite formats are rejected without compatibility",
    () => {
        const old = sprite();
        old.lods = [{ sheetId: "old", frameWidth: 32,
            frameHeight: 32 }];
        assert.notEqual(Schema.spriteErrors(old, {}).length, 0);
        assert.match(Schema.worldErrors({
            spriteSheetDefinitions: { old: {} },
            spriteDefinitions: {}, imageDefinitions: {},
        }).join(" "), /spriteSheetDefinitions is retired/);
});

test("World packages store each image once regardless of Sprite reuse",
    async () => {
        const { World } = setup();
        addImage(World, "idle");
        addImage(World, "hurt");
        World.setSpriteDefinition(sprite());
        const second = sprite();
        second.id = "second";
        World.setSpriteDefinition(second);
        const zip = await Package.create(World.toData());
        const Archive = require("../../../scripts/TardQuestZipArchive.js");
        const archive = await Archive.open(zip);
        const paths = archive.paths();
        assert.equal(paths.filter(path => path.startsWith(
            "assets/images/")).length, 2);
        assert.equal(paths.some(path => path.startsWith(
            "assets/sprite-sheets/")), false);
    });

test("Sprite editor defaults and frame composition use shared Image IDs",
    () => {
        const { Editor } = setup();
        const defaults = Editor.createSpriteDefaults();
        assert.equal(defaults.lods[0].frames.idle[0].imageId, "");
        assert.equal(defaults.animations.idle.frameCount, undefined);
        assert.equal(typeof Editor.spriteImagePicker, "function");
        assert.equal(typeof Editor.renderSpriteWorkspace, "function");
    });
