"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const sourceRoot = path.resolve(__dirname, "../../..");
const read = relativePath => fs.readFileSync(
    path.join(sourceRoot, relativePath),
    "utf8"
);

test("online gameplay modules and test harnesses are retired", () => {
    for (const relativePath of [
        "scripts/tardAPI.js",
        "scripts/pigeon.js",
        "scripts/TardBoard.js",
        "scripts/tardboard.js",
        "tests/APITest.html",
        "leaderboard.html",
        "api/leaderboard/index.php",
        "api/pigeon/delivery/index.php",
        "api/pigeon/murder/index.php",
        "api/pigeon/purchase/index.php",
        "api/pigeon/send/index.php",
        "api/start/index.php",
        "api/update/index.php",
    ]) {
        assert.equal(
            fs.existsSync(path.join(sourceRoot, relativePath)),
            false,
            `${relativePath} should not exist`
        );
    }
});

test("game startup and death flow have no online-service dependency", () => {
    const game = read("game.html");
    const titleScreen = read("data/title-screen.js");

    for (const source of [game, titleScreen]) {
        assert.doesNotMatch(source,
            /\b(?:TardAPI|TardBoard|PigeonMessaging|leaderboard)\b/i);
    }
    assert.match(game, /setTimeout\(openGameOverModal, 3000\)/);
    assert.match(game, /text: "Start over"/);
});

test("authored Worlds replace legacy entity, party, and map factories", () => {
    for (const relativePath of [
        "scripts/game/Entities/Map/MapEntityEnemyFactory.js",
        "scripts/game/Entities/Map/MapEntityFeatureFactory.js",
        "scripts/game/Entities/Map/MapEntityNpcFactory.js",
        "scripts/game/Entities/Party/TardQuestPartyMemberFactory.js",
        "scripts/game/Map/TardQuestMapGenerator.js",
    ]) {
        assert.equal(
            fs.existsSync(path.join(sourceRoot, relativePath)),
            false,
            `${relativePath} should not exist`
        );
    }

    const game = read("game.html");
    assert.doesNotMatch(game,
        /\b(?:MapEntityEnemyFactory|MapEntityFeatureFactory|MapEntityNpcFactory|TardQuestPartyMemberFactory|TardQuestMapGenerator)\b/);
});

test("the legacy carrier pigeon is explicitly unavailable and never consumed", () => {
    const items = read("data/inventory/items.js");
    const developmentWorld = read("tests/fixtures/development-world.js");
    const legacySprites = read("data/sprites.js");
    const styles = read("styles.css");

    assert.doesNotMatch(items, /carrierPigeon|PigeonMessaging|fetch\s*\(/);
    assert.doesNotMatch(developmentWorld, /"carrierPigeon"|PigeonMessaging/);
    assert.doesNotMatch(items, /\buse\s*:/);
    assert.doesNotMatch(legacySprites, /^\s*pigeon\s*:/m);
    assert.doesNotMatch(styles, /^\.pigeon\s*\{/m);
});

test("development-era World compatibility files are retired", () => {
    for (const relativePath of [
        "data/starter-world.js",
        "data/legacy-inventory-migration.js",
        "scripts/TardQuestWorldFile.js",
        "scripts/build/starter-world.mjs",
        "worlds/tardquest.tqworld",
    ]) {
        assert.equal(fs.existsSync(path.join(sourceRoot, relativePath)), false,
            `${relativePath} should not exist`);
    }
});

test("the engine preloader excludes World-owned inventory presentation", () => {
    const preloader = read("scripts/preloader-v2.js");
    const manifestStart = preloader.indexOf("const STATIC_MANIFEST");
    const manifestEnd = preloader.indexOf("];", manifestStart);
    const manifest = preloader.slice(manifestStart, manifestEnd);

    assert.doesNotMatch(manifest,
        /assets\/interface\/(?:items|weapons|armor|rings)\//);
    assert.doesNotMatch(manifest,
        /assets\/fp-anim\/fp-(?:torch|trombone)\.gif/);
    assert.doesNotMatch(manifest, /carrier-pigeon\.png/);
});

test("runtime inventory definitions have no legacy adapter fallback", () => {
    const repository = read("scripts/InventoryDefinitionRepository.js");

    assert.doesNotMatch(repository,
        /\b(?:restoreLegacy|legacyAdapterId|legacyUse)\b/);
});

test("only retired online keys are cleared", () => {
    const game = read("game.html");
    const cleanupStart = game.indexOf("function clearRetiredOnlineStorage");
    const cleanupEnd = game.indexOf("function openGameOverModal", cleanupStart);
    const cleanup = game.slice(cleanupStart, cleanupEnd);

    assert.match(cleanup, /tardquestApiFeaturesEnabled/);
    assert.match(cleanup, /tardquestAccountUser/);
    assert.match(cleanup, /pigeonPendingMessage/);
    assert.match(cleanup, /tardquestSID/);
    assert.match(cleanup, /vocaguardChallengeData/);
    assert.doesNotMatch(cleanup, /GameSave|saveId|settings/i);
});
