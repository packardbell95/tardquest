"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Cache = require("../../../scripts/engine/Scripting/BAStardProgramCache.js");
const Adapter = require("../../../scripts/engine/Scripting/BAStardBattleAdapter.js");

function harness(source = 'set chosenMember to battle actor ' +
    'return use "small" item on chosenMember') {
    const context = vm.createContext({ structuredClone, performance,
        console: { log() {}, warn() {}, error() {} } });
    vm.runInContext('let ITEMS = {}; const WEAPONS = {}; ' +
        'const ARMOR = {}; const RINGS = {};', context);
    for (const filename of ["ItemEffectService.js", "ItemUseCoordinator.js",
        "InventoryDefinitionRepository.js",
        "engine/Entities/Party/PartyMemberVoice.js",
        "engine/Entities/Party/PartyMemberMoves.js",
        "engine/Entities/Party/PartyMemberBuilder.js",
        "engine/Entities/Map/MapEntityBuilder.js",
        "engine/Battle/BattleAccuracy.js", "engine/Battle/BattleSystem.js"]) {
        vm.runInContext(fs.readFileSync(path.resolve(__dirname,
            "../../../scripts", filename), "utf8"), context);
    }
    const game = vm.runInContext(`(() => {
        ITEMS = InventoryDefinitionRepository.createRuntimeDefinitions([
            { id: "small", name: "Small heal", effect: { type: "heal", amount: 5 } },
            { id: "large", name: "Large heal", effect: { type: "heal", amount: 50 } },
            { id: "phial", name: "Percentage heal",
                effect: { type: "healPercentage", percentage: 0.4 },
                usePolicy: {
                    contexts: ["exploration", "battle"],
                    actor: { role: "playerCharacter" },
                    target: { kind: "member", allegiance: "sameParty",
                        allowSelf: false, living: true, wounded: true,
                        required: true },
                    consumption: "onSuccess", effectMode: "builtIn",
                } },
            { id: "scripted", name: "Scripted item", usePolicy: {
                contexts: ["exploration", "battle"],
                target: { kind: "none" },
                consumption: "onSuccess", effectMode: "scripted",
            } },
            { id: "explosive", name: "Explosive", usePolicy: {
                contexts: ["exploration", "battle"],
                target: { kind: "member", allegiance: "enemy",
                    allowSelf: true, required: false },
                consumption: "onSuccess", effectMode: "scripted",
            } },
            { id: "unknown", name: "Unknown" },
        ], "item");
        const enemy = MapEntityBuilder("enemy");
        const player = MapEntityBuilder("player");
        const create = name => PartyMemberBuilder(name, {
            core: { hp: 7, maxHp: 10 }, progression: { level: 1, experience: 0 },
        });
        const actor = create("Healer");
        actor.traits.canUse = true;
        const target = create("Friend");
        const opponent = create("Opponent");
        enemy.addPartyMember(actor);
        enemy.addPartyMember(target);
        player.addPartyMember(opponent);
        enemy.inventory.addItem("small", 2);
        enemy.inventory.addItem("large", 1);
        enemy.inventory.addItem("phial", 1);
        enemy.inventory.addItem("scripted", 1);
        enemy.inventory.addItem("explosive", 1);
        Object.assign(BattleSystem, { isActive: true, enemyEntity: enemy,
            playerEntity: player, queuedMoves: [] });
        return { actor, target, opponent, enemy, player,
            battle: BattleSystem, items: ITEMS, effects: ItemEffectService,
            coordinator: ItemUseCoordinator };
    })()`, context);
    const messages = [];
    const adapter = new Adapter(entry => messages.push(entry), game.items);
    const world = { scriptPrograms: new Cache() };
    game.actor.scriptScopeKey = "map/healer/member_1";
    game.actor.scriptOwner = { scripts: {} };
    game.actor.scriptDefaults = { id: "healer", scripts: {
        events: { battlePlan: { source } },
    } };
    game.actor.planBattle = battle => adapter.plan(game.actor, battle, world);
    return { ...game, context, adapter, world, messages,
        run: () => adapter.plan(game.actor, game.battle, world) };
}

test("item inspection estimates capped heals without changing HP or inventory", () => {
    const game = harness('set chosenMember to battle actor ' +
        'set quantity to quantity of "small" items ' +
        'set healing to item heal amount "small" chosenMember ' +
        'if quantity is 2 and healing is 3 then ' +
        'return use "small" item on chosenMember end return false');
    assert.equal(game.run()?.type, "use item");
    assert.equal(game.actor.stats.core.hp, 7);
    assert.equal(game.enemy.inventory.contents.items.small, 2);
});

test("legacy internal battle-action wording is no longer accepted", () => {
    for (const source of [
        "return attack action battle actor",
        'return use item action "small" battle actor',
    ]) {
        assert.throws(() => BAStard.compile(source), BAStard.ScriptError);
    }
});

test("a healer can choose the smaller item for minimal damage", () => {
    const game = harness('set chosenMember to battle actor ' +
        'set smallHeal to item heal amount "small" chosenMember ' +
        'set largeHeal to item heal amount "large" chosenMember ' +
        'if smallHeal is largeHeal then ' +
        'return use "small" item on chosenMember end ' +
        'return use "large" item on chosenMember');
    assert.equal(game.run()?.itemId, "small");
});

test("dead, opposing, full-health and unstocked targets/actions are unavailable", () => {
    const game = harness();
    game.actor.stats.core.hp = 10;
    assert.equal(game.run(), null);
    game.actor.stats.core.hp = 7;
    game.enemy.inventory.contents.items.small = 0;
    assert.equal(game.run(), null);
    game.enemy.inventory.contents.items.small = 2;
    game.actor.traits.canUse = false;
    assert.equal(game.run(), null);
    game.actor.traits.canUse = true;
    game.battle.battleRestrictions = ["enemyEntityUseItem"];
    assert.equal(game.run(), null);
    assert.equal(game.effects.canUse(game.items.small, game.actor,
        game.opponent), false);
    game.target.stats.core.hp = 0;
    assert.equal(game.effects.canUse(game.items.small, game.actor,
        game.target), false);
});

test("enemy-targeted scripted items reject allies but allow no exploration target", () => {
    const game = harness();
    assert.equal(game.coordinator.canUse(game.items.explosive, game.actor,
        game.target, { name: "battle" }), false);
    assert.equal(game.coordinator.canUse(game.items.explosive, game.actor,
        game.opponent, { name: "battle" }), true);
    assert.equal(game.coordinator.canUse(game.items.explosive, game.actor,
        null, { name: "exploration" }), true);
});

test("unsupported effects are never executed to obtain an estimate", () => {
    const game = harness('set chosenMember to battle actor ' +
        'return use "unknown" item on chosenMember');
    assert.equal(game.run(), null);
    assert.equal(game.effects.estimateHeal(game.items.unknown, game.actor,
        game.actor), false);
    for (const amount of [-1, 0, 1.5, Infinity]) {
        assert.equal(game.effects.healAmount({ effect: {
            type: "heal", amount,
        } }), false);
    }
});

test("actual queue and execution heal once, consume once, and complete afterward", async () => {
    const game = harness();
    // We isolate the actor's turn from encounter presentation callbacks.
    game.target.planBattle = () => null;
    game.battle.queueEnemyMoves();
    const move = game.battle.queuedMoves[0];
    assert.equal(move.type, "use item");
    assert.equal(game.actor.stats.core.hp, 7);
    let advanced = 0;
    game.battle.onUseItemEnd = () => {
        ++advanced;
        assert.equal(game.actor.stats.core.hp, 10);
        assert.equal(game.enemy.inventory.contents.items.small, 1);
    };
    assert.equal(await game.battle.performUseItem(move.actor,
        move.itemId, move.target), true);
    assert.equal(advanced, 1);
});

test("execution rejects changed availability without consuming, then completes", async () => {
    const game = harness();
    const decision = game.run();
    game.actor.stats.core.hp = 10;
    let advanced = 0;
    game.battle.onUseItemEnd = () => { ++advanced; };
    assert.equal(await game.battle.performUseItem(decision.actor,
        decision.itemId, decision.target), false);
    assert.equal(game.enemy.inventory.contents.items.small, 2);
    assert.equal(advanced, 1);
});

test("healing estimate and execution use effective maximum HP", async () => {
    const game = harness();
    vm.runInContext('ARMOR.boost = {coreStatModifiers: {maxHp: 5}}', game.context);
    game.actor.equipped.armor = "boost";
    game.actor.stats.core.hp = 12;
    assert.equal(game.effects.estimateHeal(game.items.small, game.actor,
        game.actor), 3);
    assert.equal(await game.actor.useItem("small", game.actor), true);
    assert.equal(game.actor.stats.core.hp, 15);
});

test("percentage healing uses effective max HP and stable player identity", async () => {
    const game = harness();
    game.actor.traits.isPlayerCharacter = true;
    vm.runInContext('ARMOR.boost = {coreStatModifiers: {maxHp: 5}}', game.context);
    game.target.equipped.armor = "boost";
    game.target.stats.core.hp = 1;
    // The player character deliberately is not the party leader.
    game.enemy.party = [game.target, game.actor];

    assert.equal(game.effects.estimateHeal(
        game.items.phial, game.actor, game.target), 6);
    assert.equal(await game.actor.useItem("phial", game.target,
        { name: "exploration" }), true);
    assert.equal(game.target.stats.core.hp, 7);
    assert.equal(game.enemy.inventory.contents.items.phial ?? 0, 0);
});

test("Phial policy rejects self, companions as actors, and stale targets", async () => {
    const game = harness();
    game.actor.traits.isPlayerCharacter = true;
    const policy = vm.runInContext("ItemUseCoordinator", game.context);

    assert.equal(policy.canUse(game.items.phial, game.actor, game.actor,
        { name: "battle" }), false);
    assert.equal(policy.canUse(game.items.phial, game.target, game.actor,
        { name: "battle" }), false);
    assert.equal(game.battle.useItem(game.actor, "phial", game.target), true);

    game.enemy.party = [game.actor];
    let advanced = 0;
    game.battle.onUseItemEnd = () => { ++advanced; };
    assert.equal(await game.battle.performUseItem(
        game.actor, "phial", game.target), false);
    assert.equal(game.enemy.inventory.contents.items.phial, 1);
    assert.equal(advanced, 1);
});

test("pending scripted uses reserve stock and consume once at commit", async () => {
    const game = harness();
    let complete;
    game.context.startItemScript = () => ({
        suspended: true,
        cancelled: false,
        completion: new Promise(resolve => { complete = resolve; }),
    });
    vm.runInContext(
        "InventoryDefinitionRepository.primaryUseDispatcher = startItemScript",
        game.context
    );

    const pending = game.actor.useItem(
        "scripted", null, { name: "exploration" });
    assert.equal(await game.actor.useItem(
        "scripted", null, { name: "exploration" }), false);
    assert.equal(game.enemy.inventory.contents.items.scripted, 1);
    complete(true);
    assert.equal(await pending, true);
    assert.equal(game.enemy.inventory.contents.items.scripted ?? 0, 0);
});

test("custom Can Use rejection does not run the effect or consume", async () => {
    const game = harness();
    game.context.rejectItem = () => false;
    vm.runInContext(
        "InventoryDefinitionRepository.canUseDispatcher = rejectItem",
        game.context
    );
    assert.equal(await game.actor.useItem(
        "small", game.actor, { name: "exploration" }), false);
    assert.equal(game.actor.stats.core.hp, 7);
    assert.equal(game.enemy.inventory.contents.items.small, 2);
});


test("shared inventory cannot be spent twice by queued healer decisions", async () => {
    const game = harness();
    game.enemy.inventory.contents.items.small = 1;
    const first = game.run();
    const second = game.run();
    let advanced = 0;
    game.battle.onUseItemEnd = () => { ++advanced; };
    assert.equal(await game.battle.performUseItem(first.actor,
        first.itemId, first.target), true);
    game.actor.stats.core.hp = 7;
    assert.equal(await game.battle.performUseItem(second.actor,
        second.itemId, second.target), false);
    assert.equal(game.actor.stats.core.hp, 7);
    assert.equal(game.enemy.inventory.contents.items.small ?? 0, 0);
    assert.equal(advanced, 2);
});

test("item IDs that match object methods remain valid inventory keys", () => {
    const game = harness();
    game.enemy.inventory.addItem("hasOwnProperty", 1);
    assert.equal(game.enemy.inventory.hasItem("hasOwnProperty"), true);
    assert.equal(game.enemy.inventory.deductItem("hasOwnProperty"), true);
    assert.equal(game.enemy.inventory.hasItem("hasOwnProperty"), false);
});


test("Use callbacks see the committed effect and stock; errors do not undo use", async () => {
    const game = harness();
    const observations = [];
    game.context.observeUse = (id, actor, target) => {
        observations.push({ id, hp: target.stats.core.hp,
            stock: actor.parent.inventory.contents.items.small });
        throw new Error("Broken presentation response");
    };
    vm.runInContext("InventoryDefinitionRepository.scriptDispatcher = observeUse;",
        game.context);
    assert.equal(await game.actor.useItem("small", game.target, "battle"), true);
    assert.deepEqual(observations, [{ id: "small", hp: 10, stock: 1 }]);
    assert.equal(await game.actor.useItem("small", game.target, "battle"), false);
    assert.equal(observations.length, 1);
});

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

test("battle item commits once, awaits its response, then afterUse and completion", { timeout: 10000 }, async () => {
    const g = harness();
    const events = [];
    const response = deferred(), responseEntered = deferred();
    const presentation = deferred(), presentationEntered = deferred();
    let canUseCalls = 0;
    g.context.itemCanUse = () => { canUseCalls++; return true; };
    g.context.itemAfterUse = () => {
        events.push("afterUse"); presentationEntered.resolve();
        return { suspended: true, completion: presentation.promise };
    };
    vm.runInContext('InventoryDefinitionRepository.canUseDispatcher = itemCanUse; InventoryDefinitionRepository.afterUseDispatcher = itemAfterUse', g.context);
    g.coordinator.onCommitted = () => {
        events.push("commit"); assert.equal(g.actor.stats.core.hp, 10);
        assert.equal(g.enemy.inventory.contents.items.small, 1);
    };
    g.battle.onBattleResponse = (name, detail) => {
        events.push(name); assert.equal(detail.successful, true); assert.equal(detail.committed, true);
        assert.equal(detail.actualHpGained, 3); assert.equal(detail.actualHpLost, 0);
        responseEntered.resolve(); return response.promise;
    };
    g.battle.onUseItemEnd = () => events.push("completion");
    const action = g.battle.performUseItem(g.actor, "small", g.actor);
    await responseEntered.promise;
    assert.deepEqual(events, ["commit", "actionResolved"]);
    assert.equal(g.coordinator.reserved(g.enemy.inventory, "small"), 1);
    response.resolve(); await presentationEntered.promise;
    assert.deepEqual(events, ["commit", "actionResolved", "afterUse"]);
    presentation.resolve({ value: true });
    assert.equal(await action, true);
    assert.deepEqual(events, ["commit", "actionResolved", "afterUse", "completion"]);
    assert.equal(g.coordinator.reserved(g.enemy.inventory, "small"), 0);
    assert.equal(canUseCalls, 1);
});

test("failed battle items respond once without consumption or afterUse", async () => {
    for (const itemId of ["small", "scripted", "missing"]) {
        const g = harness();
        const events = [];
        if (itemId === "small") g.actor.stats.core.hp = 10;
        g.context.itemUse = () => ({ value: false });
        g.context.itemAfterUse = () => { events.push("afterUse"); return { value: true }; };
        vm.runInContext('InventoryDefinitionRepository.primaryUseDispatcher = itemUse; InventoryDefinitionRepository.afterUseDispatcher = itemAfterUse', g.context);
        g.battle.onBattleResponse = (name, detail) => { events.push(name); assert.equal(detail.successful, false); assert.equal(detail.committed, false); };
        g.battle.onUseItemEnd = () => events.push("completion");
        const before = g.enemy.inventory.contents.items[itemId];
        assert.equal(await g.battle.performUseItem(g.actor, itemId, g.actor), false);
        assert.deepEqual(events, ["actionResolved", "completion"]);
        assert.equal(g.enemy.inventory.contents.items[itemId], before);
    }
});

test("a response ending combat preserves successful item consumption and skips presentation", async () => {
    const g = harness();
    const events = [];
    g.context.itemAfterUse = () => { events.push("afterUse"); return { value: true }; };
    vm.runInContext('InventoryDefinitionRepository.afterUseDispatcher = itemAfterUse', g.context);
    g.coordinator.onCommitted = () => events.push("commit");
    g.battle.onBattleResponse = async (name, detail) => {
        events.push(name);
        if (name === "actionResolved") { assert.equal(detail.successful, true); await g.battle.endEncounter("scripted"); }
    };
    g.battle.onEncounterEnd = () => events.push("cleanup");
    g.battle.onUseItemEnd = () => events.push("completion");
    assert.equal(await g.battle.performUseItem(g.actor, "small", g.actor), true);
    assert.deepEqual(events, ["commit", "actionResolved", "battleEnd", "cleanup"]);
    assert.equal(g.enemy.inventory.contents.items.small, 1);
    assert.equal(g.actor.stats.core.hp, 10);
    assert.equal(g.coordinator.reserved(g.enemy.inventory, "small"), 0);
});

test("exploration items ignore the battle-only settlement hook", async () => {
    const g = harness();
    const events = [];
    g.context.itemAfterUse = () => { events.push("afterUse"); return { value: true }; };
    vm.runInContext('InventoryDefinitionRepository.afterUseDispatcher = itemAfterUse', g.context);
    g.coordinator.onCommitted = () => events.push("commit");
    const context = { name: "exploration", battleSettlement: {
        isCurrent: () => false, onCommitted: () => { throw new Error("Battle hook reached exploration"); },
    } };
    assert.equal(await g.actor.useItem("small", g.actor, context), true);
    assert.deepEqual(events, ["commit", "afterUse"]);
    assert.equal(g.enemy.inventory.contents.items.small, 1);
});
