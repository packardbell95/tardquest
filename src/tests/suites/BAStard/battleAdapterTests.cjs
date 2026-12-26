"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Cache = require("../../../scripts/engine/Scripting/BAStardProgramCache.js");
const Adapter = require("../../../scripts/engine/Scripting/BAStardBattleAdapter.js");

function harness(source) {
    const messages = [];
    const adapter = new Adapter(entry => messages.push(entry));
    const world = { scriptPrograms: new Cache() };
    const member = (id, hp = 10) => ({
        id, name: `Member ${id}`, stats: { core: { hp, maxHp: 10 } },
        isDead() { return this.stats.core.hp <= 0; },
        getEffectiveCoreStat(name) { return this.stats.core[name]; },
    });
    const actor = member(1);
    const other = member(2);
    const dead = member(3, 0);
    const target = member(4);
    const enemy = { id: 10, party: [actor, other] };
    const player = { id: 11, party: [dead, target] };
    for (const combatant of enemy.party) {
        combatant.parent = enemy;
    }
    for (const combatant of player.party) {
        combatant.parent = player;
    }
    const definition = { id: "guard", scripts: { events: {
        battlePlan: { source },
    } } };
    for (const combatant of enemy.party) {
        combatant.scriptScopeKey = `map/guard/member_${combatant.id}`;
        combatant.scriptOwner = { scripts: {} };
        combatant.scriptDefaults = definition;
        combatant.planBattle = battle => adapter.plan(combatant, battle, world);
    }
    const battle = { enemyEntity: enemy, playerEntity: player,
        attackRestricted: () => false };
    const run = () => adapter.plan(actor, battle, world);
    return { run, actor, other, dead, target, battle, definition,
        adapter, messages, world };
}

const attackSecond = 'set chosenMember to battle member at "opponents" 1 ' +
    'return attack chosenMember';

test("battle snapshots include dead members and return legal attack actions", () => {
    const game = harness('set actorRef to battle actor ' +
        'set allies to battle member count "allies" ' +
        'set opponents to battle member count "opponents" ' +
        'set corpse to battle member at "opponents" 0 ' +
        'if member alive corpse then return false end ' +
        'if member hp actorRef is 10 then ' + attackSecond + ' end');
    assert.deepEqual(game.run(), {
        type: "attack", actor: game.actor, target: game.target,
    });
    assert.equal(game.messages.length, 0);
    assert.equal(game.target.stats.core.hp, 10);
});

test("Persuade handlers belong to the targeted member and query phrase IDs",
    () => {
        const game = harness(attackSecond);
        game.actor.scriptDefaults.scripts.events.persuade = { source:
            'if player used utterance "moi" then return "join" end ' +
            'return "reject"' };
        Object.assign(game.battle, {
            responseRoster: {
                enemy: [game.actor, game.other],
                player: [game.dead, game.target],
            },
            responseVersion: 1,
            isActive: true,
            removePartyMemberFromBattle: () => true,
            endEncounter: () => {},
        });
        const response = {
            name: "persuade",
            actor: game.target,
            target: game.actor,
            utteranceIds: ["klik", "grufta", "moi"],
        };
        assert.equal(game.adapter.plan(
            game.actor, game.battle, game.world, response
        ).value, "join");
        response.utteranceIds = ["klik", "grufta", "skrak"];
        assert.equal(game.adapter.plan(
            game.actor, game.battle, game.world, response
        ).value, "reject");
    });

test("per-member variables persist independently and reset with a new adapter", () => {
    const game = harness('increment turns by 1 if turns is 1 then ' +
        attackSecond + ' end return false');
    assert.equal(game.run()?.type, "attack");
    assert.equal(game.run(), null);
    assert.equal(game.other.planBattle(game.battle)?.type, "attack");
    const fresh = new Adapter();
    assert.equal(fresh.plan(game.actor, game.battle, game.world)?.type, "attack");
});

test("unload preserves ordinary variables and clears temporary variables", () => {
    const game = harness('temporary counter increment counter by 1 ' +
        'if counter is 1 then ' + attackSecond + ' end return false');
    assert.equal(game.run()?.type, "attack");
    assert.equal(game.run(), null);
    game.adapter.unloadExcept(new Set());
    assert.equal(game.run()?.type, "attack");
});

test("dead, allied, absent and restricted targets yield no action", () => {
    for (const source of [
        'set chosenMember to battle member at "opponents" 0 return attack chosenMember',
        'set chosenMember to battle actor return attack chosenMember',
        'set chosenMember to battle member at "opponents" 9 return attack chosenMember',
    ]) {
        assert.equal(harness(source).run(), null);
    }
    const game = harness(attackSecond);
    game.battle.attackRestricted = () => true;
    assert.equal(game.run(), null);
});

test("missing, invalid and inappropriate results diagnose without fallback", () => {
    const missing = harness("");
    assert.equal(missing.run(), null);
    assert.equal(missing.messages[0].code, "NOT_IMPLEMENTED");
    const invalid = harness('play sound "door"');
    assert.equal(invalid.run(), null);
    assert.ok(invalid.messages[0].source.name.includes("partyMemberDefinition"));
    const wrong = harness('return battle actor');
    assert.equal(wrong.run(), null);
    assert.equal(wrong.messages[0].code, "BATTLE_ACTION");
});

test("queries reject wrong references and contexts with source diagnostics", () => {
    assert.throws(() => BAStard.compile({ handlers: {
        touch: "return battle actor",
    } }), error => error.code === "HELPER_CONTEXT");
    const wrong = harness('set chosenMember to "not a member" return member hp chosenMember');
    assert.equal(wrong.run(), null);
    assert.equal(wrong.messages[0].code, "HELPER_ARGUMENT");
});

test("source edits invalidate plans and explicit overrides supersede defaults", () => {
    const game = harness(attackSecond);
    assert.equal(game.run()?.type, "attack");
    game.actor.scriptOwner.scripts = { events: {
        battlePlan: { source: "return false" },
    } };
    assert.equal(game.run(), null);
    game.actor.scriptOwner.scripts.events.battlePlan.source = "# inherit";
    assert.equal(game.run()?.type, "attack");
});

test("actual battle queue uses authored plans, validates targets and queues waits", () => {
    const game = harness(attackSecond);
    const context = vm.createContext({ console });
    const filename = path.resolve(__dirname,
        "../../../scripts/engine/Battle/BattleSystem.js");
    vm.runInContext(fs.readFileSync(filename, "utf8"), context);
    const battle = vm.runInContext("BattleSystem", context);
    Object.assign(battle, game.battle, { isActive: true, queuedMoves: [] });
    game.other.planBattle = () => ({ type: "attack", actor: game.other,
        target: game.actor });
    battle.queueEnemyMoves();
    assert.equal(battle.queuedMoves.length, 2);
    assert.equal(battle.queuedMoves[0].target, game.target);
    assert.equal(battle.queuedMoves[1].type, "wait");
    assert.equal(game.target.stats.core.hp, 10);
});


test("waiting advances to the next engine action without an animation callback", async () => {
    const game = harness(attackSecond);
    const context = vm.createContext({ console });
    const filename = path.resolve(__dirname,
        "../../../scripts/engine/Battle/BattleSystem.js");
    vm.runInContext(fs.readFileSync(filename, "utf8"), context);
    const battle = vm.runInContext("BattleSystem", context);
    game.battle.playerEntity.leader = game.target;
    Object.assign(battle, game.battle, { isActive: true, queuedMoves: [
        { type: "wait", actor: game.actor },
        { type: "attack", actor: game.other, target: game.target },
    ] });
    let attacked = false;
    battle.performAttack = () => { attacked = true; };
    let completed = 0;
    battle.onMoveEnd = () => { ++completed; };
    await battle.nextMove();
    assert.equal(attacked, true);
    assert.equal(completed, 1);
});

test("lowest-HP selection ignores dead members and breaks ties by roster order", () => {
    const game = harness('set selected to battle member with lowest hp "allies" ' +
        'if member id selected is "1" then ' + attackSecond + ' end return false');
    assert.equal(game.run()?.target, game.target);
    game.actor.stats.core.hp = 8;
    game.other.stats.core.hp = 2;
    game.actor.scriptDefaults.scripts.events.battlePlan.source =
        'set selected to battle member with lowest hp "allies" ' +
        'if member id selected is "2" then ' + attackSecond + ' end return false';
    assert.equal(game.run()?.target, game.target);
    game.actor.scriptDefaults.scripts.events.battlePlan.source =
        'set selected to battle member with lowest hp "opponents" ' +
        'return attack selected';
    assert.equal(game.run()?.target, game.target);
    game.target.stats.core.hp = 0;
    assert.equal(game.run(), null);
});

test("most-missing-HP selection differs from lowest HP and excludes healthy members", () => {
    const game = harness(
        'set lowest to battle member with lowest hp "allies" ' +
        'set injured to battle member with most missing hp "allies" ' +
        'if member id lowest is "1" and member id injured is "2" then ' +
        attackSecond + ' end return false');
    game.actor.stats.core = { hp: 3, maxHp: 5 };
    game.other.stats.core = { hp: 8, maxHp: 20 };
    assert.equal(game.run()?.target, game.target);
    game.actor.stats.core.hp = 5;
    game.other.stats.core.hp = 20;
    game.actor.scriptDefaults.scripts.events.battlePlan.source =
        'return battle member with most missing hp "allies"';
    assert.equal(game.run(), null);
    assert.equal(game.messages.length, 0);
});

test("type filters count and index only living matching combatants", () => {
    const game = harness(
        'set count to battle member count of type "opponents" "minion" ' +
        'set total to battle member count "opponents" ' +
        'set selected to battle member of type at "opponents" "minion" 0 ' +
        'if count is 1 and total is 2 and member type selected is "minion" then ' +
        'return attack selected end return false');
    game.dead.type = "minion";
    game.target.type = "minion";
    assert.equal(game.run()?.target, game.target);
    game.actor.scriptDefaults.scripts.events.battlePlan.source =
        'set selected to battle member of type at "opponents" "minion" 1 ' +
        'return attack selected';
    assert.equal(game.run(), null);
    game.actor.scriptDefaults.scripts.events.battlePlan.source =
        'set count to battle member count of type "opponents" "MINION" ' +
        'if count is 0 then ' + attackSecond + ' end return false';
    assert.equal(game.run()?.target, game.target);
});

test("authored type identity follows the definition rather than display name", () => {
    const game = harness(
        'set count to battle member count of type "allies" "guard" ' +
        'set selected to battle member of type at "allies" "guard" 0 ' +
        'if count is 2 and member type selected is "guard" then ' +
        attackSecond + ' end return false');
    game.actor.name = "Renamed actor";
    game.actor.type = "display alias";
    assert.equal(game.run()?.target, game.target);
    assert.equal(game.actor.stats.core.hp, 10);
});

test("selection helpers validate context, argument types and index bounds", () => {
    assert.throws(() => BAStard.compile({ handlers: {
        touch: 'return battle member with lowest hp "allies"',
    } }), error => error.code === "HELPER_CONTEXT");
    const invalid = harness(
        'return battle member of type at "opponents" "minion" -1');
    assert.equal(invalid.run(), null);
    assert.equal(invalid.messages[0].code, "HELPER_ARGUMENT");
    assert.ok(invalid.messages[0].source);
});


test("HP selectors accept an optional labeled type filter", () => {
    const game = harness(
        'set selected to battle member with lowest hp "opponents" ' +
        'of type "minion" return attack selected');
    game.target.type = "boss";
    game.target.stats.core.hp = 1;
    const minion = { ...game.target, id: 5, type: "minion",
        stats: { core: { hp: 8, maxHp: 10 } } };
    game.battle.playerEntity.party.push(minion);
    assert.equal(game.run()?.target, minion);
    game.actor.scriptDefaults.scripts.events.battlePlan.source =
        'set selected to battle member with most missing hp "opponents" ' +
        'of type "minion" return attack selected';
    assert.equal(game.run()?.target, minion);
    minion.stats.core.hp = 10;
    assert.equal(game.run(), null);
    assert.equal(game.messages.length, 0);
});
