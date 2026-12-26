"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const Moves = require("../../../scripts/engine/Entities/Party/PartyMemberMoves.js");
const Repository = require("../../../scripts/engine/Entities/Party/PartyMemberDefinitionRepository.js");
global.WEAPONS = {}; global.ARMOR = {}; global.RINGS = {};
const plain = value => JSON.parse(JSON.stringify(value));
function fixture() {
    const context = vm.createContext({ structuredClone, console: { log() {}, warn() {}, error() {} } });
    for (const filename of ["engine/Scripting/BAStard.js", "engine/Scripting/ObjectScripts.js",
        "engine/Scripting/BAStardProgramCache.js", "CorridorTagger.js", "EntityMovementPlanner.js",
        "Map.js", "engine/Entities/Party/PartyMemberVoice.js",
        "engine/Entities/Party/PartyMemberMoves.js", "SpriteDefinitionSchema.js", "BattlePresentationSchema.js", "engine/Battle/BattleAccuracy.js", "World.js"]) {
        vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../../../scripts", filename), "utf8"), context);
    }
    const World = vm.runInContext("World", context);
    World.clear();
    const region = World.createRegion("Moves");
    const map = World.createMap(region.id, "First", 5, 5);
    assert.equal(World.setMoveDefinition({ id: "fire ball!", name: "Fireball", powerPoints: 10,
        speedModifier: -2, targetPolicy: "singleEnemy" }), true);
    World.setMoveDefinition({ id: "heal", name: "Heal", powerPoints: 5, targetPolicy: "singleAlly" });
    World.setPartyMemberDefinition({ id: "mage", name: "Mage",
        learnedMoves: [{ moveId: "fire ball!" }, { moveId: "heal", maxPowerPoints: 8, currentPowerPoints: 3 }] });
    World.setEntityDefinition({ id: "npc", name: "NPC" });
    return { World, map };
}

test("move definitions and ordered authored assignments round-trip without format changes", () => {
    const { World } = fixture();
    const data = plain(World.toData());
    assert.equal(World.fromData(data), true);
    assert.deepEqual(plain(World.toData()), data);
    assert.equal(World.getMoveDefinition("fire ball!").speedModifier, -2);
    const old = plain(data);
    delete old.moveDefinitions;
    delete old.partyMemberDefinitions.mage.learnedMoves;
    assert.equal(World.fromData(old), true);
    assert.deepEqual(plain(World.moveDefinitions), {});
    assert.deepEqual(plain(World.getPartyMemberDefinition("mage").learnedMoves), []);
});

test("bad move definitions and learned references reject a whole World atomically", () => {
    const { World } = fixture();
    const before = plain(World.toData());
    for (const update of [
        data => { data.moveDefinitions.heal.id = "wrong"; },
        data => { data.moveDefinitions.heal.powerPoints = 0; },
        data => { data.moveDefinitions.heal.speedModifier = 0.5; },
        data => { data.partyMemberDefinitions.mage.learnedMoves = null; },
        data => { data.partyMemberDefinitions.mage.learnedMoves.push({ moveId: "missing" }); },
        data => { data.partyMemberDefinitions.mage.learnedMoves.push({ moveId: "heal" }); },
        data => { data.partyMemberDefinitions.mage.learnedMoves[0].currentPowerPoints = 11; },
    ]) {
        const bad = plain(before); update(bad);
        assert.equal(World.fromData(bad), false);
        assert.deepEqual(plain(World.toData()), before);
    }
    for (const value of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, null, "5"]) {
        assert.throws(() => Moves.normalizeDefinition({ id: "bad", name: "Bad", powerPoints: value }));
        assert.throws(() => Moves.normalize([{ moveId: "heal", maxPowerPoints: value }], World.moveDefinitions));
    }
    assert.throws(() => Moves.normalizeDefinition({ id: "m", name: "M", powerPoints: 3, scripts: { events: { use: "invalid" } } }));
});

test("configuration and placement references rename together and prevent used-move deletion", () => {
    const { World, map } = fixture();
    World.setPartyConfigurationDefinition({ id: "mages", name: "Mages", variants: [{ id: "default", name: "Default",
        members: [{ slotId: "a", definitionId: "mage" }, { slotId: "b", definitionId: "mage",
            overrides: { learnedMoves: [] } }, { slotId: "c", definitionId: "mage",
            overrides: { learnedMoves: [{ moveId: "heal" }] } }] }] });
    const placed = map.addEntityPlacement("npc", 1, 1, { overrideParty: true,
        party: [{ definitionId: "mage", overrides: { learnedMoves: [{ moveId: "heal" }] } }] });
    assert.equal(World.removeMoveDefinition("heal"), false);
    assert.equal(World.renameMoveDefinition("heal", "restoring touch"), true);
    assert.equal(World.getMoveDefinitionReferences("restoring touch").length, 3);
    assert.equal(placed.party[0].overrides.learnedMoves[0].moveId, "restoring touch");
    const members = World.getPartyConfigurationDefinition("mages").variants[0].members;
    assert.equal(Object.hasOwn(members[0].overrides, "learnedMoves"), false);
    assert.deepEqual(plain(members[1].overrides.learnedMoves), []);
    const inherited = Repository.create(World.getPartyMemberDefinition("mage"), World);
    const replaced = Repository.create({ ...World.getPartyMemberDefinition("mage"), ...members[1].overrides }, World);
    assert.equal(inherited.getLearnedMoves().length, 2);
    assert.equal(replaced.getLearnedMoves().length, 0);
    const copy = { ...plain(World.getMoveDefinition("restoring touch")), id: "copy" };
    assert.equal(World.setMoveDefinition(copy), true);
    copy.powerPoints = 99;
    assert.equal(World.getMoveDefinition("copy").powerPoints, 5);
    assert.equal(World.removeMoveDefinition("copy"), true);
    const data = plain(World.toData());
    data.maps[0].entityPlacements[0].party[0].overrides.learnedMoves = [{ moveId: "unknown" }];
    assert.equal(World.fromData(data), false);
});

test("members own independent move state and validated finite Power Point operations", () => {
    const { World } = fixture();
    const definition = World.getPartyMemberDefinition("mage");
    const first = Repository.create(definition, World);
    const second = Repository.create(definition, World);
    const restoredShell = Repository.createRestoreShell({ type: "mage" }, World);
    assert.deepEqual(restoredShell.getLearnedMoves(), first.getLearnedMoves());
    assert.notEqual(restoredShell.learnedMoves, first.learnedMoves);
    let notifications = 0;
    first.onLearnedMovesChanged = () => ++notifications;
    assert.equal(first.spendMovePowerPoints("fire ball!", 4), true);
    assert.equal(first.getMovePowerPoints("fire ball!"), 6);
    assert.equal(second.getMovePowerPoints("fire ball!"), 10);
    assert.equal(first.learnMove("fire ball!"), false);
    assert.equal(first.getMovePowerPoints("fire ball!"), 6);
    assert.equal(first.adjustMoveMaximumPowerPoints("fire ball!", 2), true);
    assert.equal(first.getMovePowerPoints("fire ball!"), 6);
    assert.equal(first.getMovePowerPoints("fire ball!", true), 12);
    assert.equal(first.restoreMovePowerPoints("fire ball!", Number.MAX_SAFE_INTEGER), 6);
    assert.equal(first.restoreMovePowerPoints("fire ball!", 1), 0);
    assert.equal(first.adjustMoveMaximumPowerPoints("fire ball!", -12), true);
    assert.equal(first.getMovePowerPoints("fire ball!"), 0);
    assert.equal(first.knowsMove("fire ball!"), true);
    assert.equal(first.getMovePowerPoints("absent"), false);
    for (const amount of [-1, 0.5, Infinity, "2"]) {
        const before = first.getLearnedMoves();
        assert.equal(first.spendMovePowerPoints("heal", amount), false);
        assert.equal(first.restoreMovePowerPoints("heal", amount), false);
        if (amount !== -1) assert.equal(first.adjustMoveMaximumPowerPoints("heal", amount), false);
        assert.deepEqual(first.getLearnedMoves(), before);
    }
    assert.equal(first.spendMovePowerPoints("heal", 4), false);
    assert.equal(first.adjustMoveMaximumPowerPoints("heal", Number.MAX_SAFE_INTEGER), false);
    assert.equal(first.adjustMoveMaximumPowerPoints("heal", -9), false);
    assert.equal(first.forgetMove("heal"), true);
    assert.equal(first.forgetMove("heal"), false);
    assert.equal(second.knowsMove("heal"), true);
    assert.equal(first.learnMove("heal"), true);
    assert.equal(first.getMovePowerPoints("heal"), 5);
    for (const invalidId of [null, undefined, 7, "", "   "]) {
        assert.equal(first.learnMove(invalidId), false);
        assert.equal(first.forgetMove(invalidId), false);
        assert.equal(first.knowsMove(invalidId), false);
    }
    const snapshot = first.getLearnedMoves(); snapshot[0].maxPowerPoints = 999;
    assert.equal(first.getMovePowerPoints("fire ball!", true), 0);
    assert.equal(notifications, 6);
    assert.deepEqual(plain(definition.learnedMoves), [{ moveId: "fire ball!" },
        { moveId: "heal", maxPowerPoints: 8, currentPowerPoints: 3 }]);
});

test("literal script references are warned on rename without rewriting script text", () => {
    const { World } = fixture();
    const source = 'set hero to @player party leader return member knows move hero "heal"';
    World.setEntityDefinition({ id: "reader", name: "Reader", scripts: { events: { touch: { source } } } });
    assert.equal(World.getMoveScriptReferences("heal").length, 1);
    assert.equal(World.renameMoveDefinition("heal", "restoration"), true);
    assert.equal(World.getEntityDefinition("reader").scripts.events.touch.source, source);
    const problem = World.getMoveProblems().find(problem => problem.path === "entityDefinition:reader");
    assert.match(problem.diagnostic.message, /missing Move 'heal'/);
    assert.equal(problem.diagnostic.source.line, 1);
});
