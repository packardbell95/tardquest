"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { Blob } = require("node:buffer");
const Package = require("../../../scripts/TardQuestWorldPackage.js");
const SpriteSchema = require("../../../scripts/SpriteDefinitionSchema.js");
const root = path.resolve(__dirname, "../../..");

function editorFiles(name) {
    return fs.readFileSync(path.join(root, name), "utf8");
}

test("retired Sprite Sheet records are not part of the World schema", () => {
    const context = vm.createContext({ console, structuredClone });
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
        "scripts/ImageAssetSchema.js",
        "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
    ]) {
        vm.runInContext(editorFiles(filename), context, { filename });
    }
    const world = vm.runInContext("World", context);
    world.clear();
    const authored = world.toData();
    assert.equal(Object.hasOwn(authored, "spriteSheetDefinitions"), false);
    assert.equal(typeof world.getSpriteSheetDefinitions, "undefined");
    assert.equal(typeof world.setSpriteSheetDefinition, "undefined");
    assert.deepEqual(SpriteSchema.worldErrors(authored), []);
    const retired = { ...authored, spriteSheetDefinitions: {} };
    assert.throws(() => SpriteSchema.assertWorld(retired),
        /spriteSheetDefinitions is retired/);
    assert.equal(world.fromData(retired), false);
});

test("editor loads only shared-Image Sprite authoring services", () => {
    const page = editorFiles("editor.html");
    const support = editorFiles("scripts/editor/SpriteEditorSupport.js");
    const importer = editorFiles("scripts/editor/ImagePoolSheetImport.js");
    assert.match(page, /scripts\/editor\/SpriteEditorSupport\.js/);
    assert.match(page, /scripts\/editor\/PortraitImageSource\.js/);
    assert.match(page, /id="extractPoolSheet"/);
    assert.doesNotMatch(page, /id="extractPoolExistingSheet"/);
    assert.doesNotMatch(page, /SpriteSheetRepository|ImageDefinitionRepository/);
    assert.doesNotMatch(importer, /getSpriteSheetUsages/);
    assert.match(importer, /SpriteSheetExtraction\.crop/);
    assert.match(support, /renderSpriteWorkspace/);
    assert.match(support, /spriteDrafts/);
    assert.equal(fs.existsSync(path.join(root,
        "scripts/editor/SpriteSheetRepository.js")), false);
});

test("all packaged example Worlds use the canonical Image collection",
    async () => {
        const directory = path.join(root, "examples");
        const filenames = fs.readdirSync(directory)
            .filter(filename => filename.endsWith(".tqworld"));
        assert.ok(filenames.length >= 10);
        for (const filename of filenames) {
            const bytes = fs.readFileSync(path.join(directory, filename));
            const opened = await Package.open(new Blob([bytes]));
            try {
                const data = opened.worldData;
                assert.equal(Object.hasOwn(data,
                    "spriteSheetDefinitions"), false, filename);
                assert.deepEqual(SpriteSchema.worldErrors(data), [],
                    filename);
                const paths = opened.archive.paths();
                assert.equal(paths.some(asset =>
                    asset.startsWith("assets/sprite-sheets/")), false,
                filename);
            } finally {
                opened.assetStore.close();
            }
        }
    });

test("development example builders use the shared Image model", async () => {
    const builders = [
        "createRoutePatrolWorld.cjs",
        "createBoostaCutsceneWorld.cjs",
        "createMovementCutsceneWorld.cjs",
    ];
    for (const filename of builders) {
        const createWorld = require(path.join(root, "tests/fixtures",
            filename)).createWorld;
        const worldData = await createWorld();
        assert.equal(Object.hasOwn(worldData,
            "spriteSheetDefinitions"), false, filename);
        assert.ok(Object.keys(worldData.imageDefinitions).length > 0,
            filename);
        assert.ok(Object.keys(worldData.spriteDefinitions).length > 0,
            filename);
        assert.deepEqual(SpriteSchema.worldErrors(worldData), [], filename);
    }
});
