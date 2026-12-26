"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Cache = require("../../../scripts/engine/Scripting/BAStardProgramCache.js");
const Adapter = require("../../../scripts/engine/Scripting/BAStardBattleAdapter.js");

function harness() {
    const runtime = new BAStard.Runtime();
    const adapter = new Adapter(() => {}, {}, runtime);
    const world = { scriptPrograms: new Cache() };
    const member = (id, hp) => ({ id, assignmentId: id, name: id,
        scriptScopeKey: `member:${id}`, equipped: {}, stats: { progression: { level: 1 }, core: { hp, maxHp: 10, luck: 0, strength: 10, defense: 0 } },
        getEffectiveCoreStat(name) { return this.stats.core[name]; },
        isDead() { return this.stats.core.hp <= 0; },
        damage(amount) { this.stats.core.hp = Math.max(0, this.stats.core.hp - amount); },
        scriptOwner: { scripts: {} },
        scriptDefaults: { id, scripts: { events: {} } },
    });
    const boss = member("boss", 10);
    const minion = member("minion", 0);
    const hero = member("hero", 10);
    const player = { party: [hero] };
    const enemy = { party: [boss, minion] };
    hero.parent = player;
    boss.parent = enemy;
    minion.parent = enemy;
    const battle = { playerEntity: player, enemyEntity: enemy,
        responseRoster: { player: [hero], enemy: [boss, minion] },
        attackRestricted: () => true, useItemRestricted: () => true };
    const run = (name, detail = {}, context = {}) => adapter.plan(boss, battle, world,
        { name, ...detail }, context);
    return { runtime, adapter, world, boss, minion, hero, battle, run };
}

test("responses share state with battlePlan and retain dead roster members", () => {
    const game = harness();
    game.boss.scriptDefaults.scripts.events = {
        battlePlan: { source: 'increment turns by 1 return false' },
        actionResolved: { source: 'set corpse to battle member at "allies" 1 ' +
            'if turns is 1 and not member alive corpse then set reacted to true end' },
    };
    game.adapter.plan(game.boss, game.battle, game.world);
    game.run("actionResolved");
    assert.equal(game.runtime.snapshot().find(record => record.key === "member:boss").variables.reacted, true);
});

test("death facts identify the deceased rather than the listener", () => {
    const game = harness();
    game.boss.scriptDefaults.scripts.events.memberDeath = { source:
        'set who to event deceased set fallenId to member id who ' +
        'set count to battle member count of type "allies" "minion"' };
    game.run("memberDeath", { deceased: game.minion });
    const variables = () => game.runtime.snapshot().find(record =>
        record.key === "member:boss").variables;
    assert.equal(variables().fallenId, "minion");
    assert.equal(variables().count, 0);
});

test("definition defaults and instance overrides work for responses", () => {
    const game = harness();
    game.boss.scriptDefaults.scripts.events.battleEnd = { source: 'set outcome to event outcome' };
    game.run("battleEnd", { outcome: "player won" });
    const variables = () => game.runtime.snapshot().find(record =>
        record.key === "member:boss").variables;
    assert.equal(variables().outcome, "player won");
    game.boss.scriptOwner.scripts = { events: { battleEnd: { source: 'set outcome to "override"' } } };
    game.run("battleEnd", { outcome: "enemy won" });
    assert.equal(variables().outcome, "override");
});

test("response suspension retains event facts until completion", async () => {
    const game = harness();
    let resolve;
    game.boss.scriptDefaults.scripts.events.actionResolved = { source:
        'dialog "Look" set actionType to event actionType' };
    const result = game.run("actionResolved", { actionType: "attack" }, {
        helperContext: { dialogue: { present: () => new Promise(callback => { resolve = callback; }) } },
    });
    assert.equal(result.suspended, true);
    resolve("completed");
    await result.completion;
    assert.equal(game.runtime.snapshot().find(record => record.key === "member:boss").variables.actionType, "attack");
});

function engine() {
    const context = vm.createContext({ console, WEAPONS: {}, Set, Math });
    vm.runInContext(fs.readFileSync(require.resolve("../../../scripts/engine/Battle/BattleAccuracy.js"), "utf8"), context);
    vm.runInContext(fs.readFileSync(require.resolve(
        "../../../scripts/engine/Battle/BattleSystem.js"), "utf8") + '\nthis.battle = BattleSystem;', context);
    return context.battle;
}

test("engine sends resolved action, new deaths, then presentation callback", async () => {
    const battle = engine();
    const game = harness();
    game.minion.stats.core.hp = 1;
    battle.isActive = true;
    battle.playerEntity = game.battle.playerEntity;
    battle.enemyEntity = game.battle.enemyEntity;
    battle.responseRoster = game.battle.responseRoster;
    battle.attackRestricted = () => false;
    battle.random = () => 0;
    const events = [];
    battle.onBattleResponse = async (name, detail) => { events.push([name, detail.deceased?.id]); };
    battle.onAttackEnd = () => events.push(["presentation"]);
    await battle.performAttack(game.hero, game.minion);
    assert.deepEqual(events, [["actionResolved", undefined], ["memberDeath", "minion"], ["presentation"]]);
    await battle.resolveResponse({ actionType: "attack" });
    assert.equal(events.filter(([name]) => name === "memberDeath").length, 1);
});

test("battle end waits for scripts before cleanup and cancels stale cleanup", async () => {
    const battle = engine();
    let resolve;
    let cleaned = 0;
    battle.onBattleResponse = () => new Promise(callback => { resolve = callback; });
    battle.onEncounterEnd = () => { ++cleaned; };
    const ending = battle.endEncounter("player won");
    assert.equal(battle.responsePending, 1);
    assert.equal(cleaned, 0);
    battle.invalidateResponses();
    resolve();
    await ending;
    assert.equal(cleaned, 0);
    assert.equal(battle.responsePending, 0);
});

test("failed actions still resolve without manufacturing a death", async () => {
    const battle = engine();
    const game = harness();
    battle.responseRoster = game.battle.responseRoster;
    battle.isActive = true;
    battle.playerEntity = game.battle.playerEntity;
    battle.enemyEntity = game.battle.enemyEntity;
    battle._responseDeaths = new Set([game.minion]);
    battle.attackRestricted = () => true;
    const events = [];
    battle.onBattleResponse = (name, detail) => { events.push([name, detail.successful]); };
    await battle.performAttack(game.hero, game.boss);
    assert.deepEqual(events, [["actionResolved", false]]);
});

test("battle end fires once and waits before cleanup", async () => {
    const battle = engine();
    const events = [];
    let resolve;
    battle.onBattleResponse = name => {
        events.push(name);
        return new Promise(callback => { resolve = callback; });
    };
    battle.onEncounterEnd = () => events.push("cleanup");
    const ending = battle.endEncounter("player won");
    await battle.endEncounter("player won");
    assert.deepEqual(events, ["battleEnd"]);
    resolve();
    await ending;
    await battle.endEncounter("player won");
    assert.deepEqual(events, ["battleEnd", "cleanup"]);
});

test("non-victory encounter endings release enemy defeat deferral", async () => {
    const battle = engine();
    const enemy = {
        deferCombatDefeat: true,
        checks: 0,
        checkForDeath() { ++this.checks; },
    };
    battle.enemyEntity = enemy;
    await battle.endEncounter("player ran");
    assert.equal(enemy.deferCombatDefeat, false);
    assert.equal(enemy.checks, 1);
});

test("settlement reports a whole enemy defeat exactly once", () => {
    const battle = engine();
    const dead = { isDead: () => true };
    const player = { party: [{ isDead: () => false }] };
    const enemy = {
        party: [dead], deferCombatDefeat: true, checks: 0,
        checkForDeath() { ++this.checks; },
    };
    dead.parent = enemy;
    battle.playerEntity = player;
    battle.enemyEntity = enemy;
    battle.responseRoster = { player: [...player.party], enemy: [dead] };
    battle.battleDepartures = new Map();
    const defeats = [];
    battle.onEntityDefeat = (entity, actor, resolution) =>
        defeats.push({ entity, actor, defeated: resolution.defeated.length });

    battle.settleBattleEntity(enemy);
    battle.settleBattleEntity(enemy);

    assert.equal(enemy.deferCombatDefeat, false);
    assert.equal(enemy.checks, 2);
    assert.deepEqual(defeats, [{ entity: enemy, actor: player, defeated: 1 }]);
});

test("settlement does not classify recruitment as entity defeat", () => {
    const battle = engine();
    const joined = { isDead: () => false };
    const player = { party: [{ isDead: () => false }] };
    const enemy = { party: [], checkForDeath() {} };
    joined.parent = enemy;
    battle.playerEntity = player;
    battle.enemyEntity = enemy;
    battle.responseRoster = { player: [...player.party], enemy: [joined] };
    battle.battleDepartures = new Map([[joined, "joined"]]);
    let defeats = 0;
    battle.onEntityDefeat = () => { ++defeats; };

    const resolution = battle.settleBattleEntity(enemy);

    assert.equal(resolution.joined.length, 1);
    assert.equal(resolution.defeated.length, 0);
    assert.equal(defeats, 0);
});

test("invalidated item mechanics cannot dispatch into a new battle", async () => {
    const battle = engine();
    let resolve;
    const actor = { useItem: () => new Promise(callback => { resolve = callback; }) };
    const events = [];
    battle.useItemRestricted = () => false;
    battle.onBattleResponse = name => events.push(name);
    battle.onUseItemEnd = () => events.push("presentation");
    const action = battle.performUseItem(actor, "potion", actor);
    battle.invalidateResponses();
    resolve(true);
    await action;
    assert.deepEqual(events, []);
});
