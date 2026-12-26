"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function fixture({ use = 'return battle physical damage event target 20',
    canUse = 'return true', afterUse = 'print "{{ event actualHpLost }}:{{ event powerPointsSpent }}:{{ event successful }}"',
    policy = "singleEnemy", speed = 0 } = {}) {
    const output = [];
    const context = vm.createContext({ structuredClone, performance, setTimeout, clearTimeout,
        updateBattleLog() {},
        console: { log() {}, warn() {}, error() {}, debug() {} },
        WEAPONS: {}, ARMOR: {}, RINGS: {}, ITEMS: {},
        document: { getElementById: () => ({ appendChild() {}, addEventListener() {} }),
            createElement: () => ({ pause() {}, load() {}, removeAttribute() {}, remove() {} }) } });
    for (const filename of [
        "engine/Scripting/BAStard.js", "engine/Scripting/ObjectScripts.js", "engine/Scripting/BAStardProgramCache.js",
        "MapMusicPlayer.js", "MapCellMutationService.js", "engine/Scripting/BAStardAudioAdapter.js",
        "ItemEffectService.js", "ItemUseCoordinator.js", "InventoryDefinitionRepository.js",
        "engine/Scripting/BAStardBattleAdapter.js", "engine/Scripting/BAStardOverlayAdapter.js",
        "engine/Scripting/BAStardDialogueAdapter.js", "engine/Scripting/BAStardInventoryAdapter.js",
        "engine/Scripting/BAStardEventBridge.js", "CorridorTagger.js", "EntityMovementPlanner.js", "Map.js",
        "engine/Entities/Party/PartyMemberVoice.js", "engine/Entities/Party/PartyMemberMoves.js",
        "engine/Entities/Party/PartyMemberBuilder.js", "engine/Entities/Map/MapEntityBuilder.js",
        "engine/Entities/Map/MapEntityDefinitionRepository.js", "engine/Entities/Party/PartyMemberDefinitionRepository.js",
        "BattlePresentationSchema.js", "engine/Battle/BattleAccuracy.js", "World.js", "engine/Battle/BattleSystem.js", "GameStateCoordinator.js",
    ]) vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../../../scripts", filename), "utf8"), context);
    const game = vm.runInContext('({ World, MapEntityBuilder, PartyMemberDefinitionRepository, BAStardEventBridge, BattleSystem })', context);
    const { World: world } = game;
    world.clear();
    const region = world.createRegion("Moves");
    const map = world.createMap(region.id, "Arena", 5, 5);
    assert.equal(world.setMoveDefinition({ id: "crush", name: "Crush", powerPoints: 3, speedModifier: speed,
        targetPolicy: policy, scripts: { common: { source: 'function power return 20 end' },
            events: { canUse: { source: canUse }, use: { source: use }, afterUse: { source: afterUse } } } }), true);
    world.setPartyMemberDefinition({ id: "mage", name: "Mage", baseStats: { maxHp: 50, defense: 10, speed: 10 },
        learnedMoves: [{ moveId: "crush" }] });
    world.setEntityDefinition({ id: "opponent", name: "Opponent" });
    const placement = map.addEntityPlacement("opponent", 2, 1, { id: "opponent", party: [
        { id: "first", definitionId: "mage" }, { id: "second", definitionId: "mage" }] });
    const player = game.MapEntityBuilder("player");
    for (let i = 0; i < 2; i++) player.addPartyMember(game.PartyMemberDefinitionRepository.create(world.getPartyMemberDefinition("mage"), world));
    map.addEntity(player, 2, 2, 0);
    const bridge = new game.BAStardEventBridge(entry => output.push(entry));
    bridge.apply(world, map, player, false);
    const enemy = map.entities.find(entity => entity.placementId === placement.id);
    const battle = game.BattleSystem;
    battle.onMoveCanUse = (...args) => bridge.evaluateMoveCanUse(...args);
    battle.onMoveScript = (...args) => bridge.dispatchMove(...args);
    battle.random = () => bridge.randomFraction();
    const outcomes = [];
    battle.onLearnedMoveEnd = result => outcomes.push(result);
    battle.startEncounter(player, enemy);
    battle.queuedMoves = [];
    return { ...game, world, map, player, enemy, bridge, battle, output, outcomes, context,
        actor: player.party[0], ally: player.party[1], target: enemy.party[0], other: enemy.party[1] };
}

test("real World Move scripts share functions and commit independent PP once", async () => {
    const g = fixture({ use: 'set amount to power return battle physical damage event target amount' });
    for (let i = 0; i < 3; i++) assert.equal(g.battle.getMoveAvailability(g.actor, "crush", g.target).allowed, true, JSON.stringify(g.output));
    assert.equal(g.battle.useMove(g.actor, "crush", g.target), true);
    assert.equal(g.battle.useMove(g.ally, "crush", g.target), true);
    assert.equal(g.actor.getMovePowerPoints("crush"), 3);
    const starts = [], ends = [];
    g.battle.onMoveStart = move => starts.push(move.actor);
    g.battle.onMoveEnd = move => ends.push(move.actor);
    await g.battle.commit();
    assert.equal(g.target.stats.core.hp, 20);
    assert.deepEqual(Array.from(g.player.party, member => member.getMovePowerPoints("crush")), [2, 2]);
    assert.equal(starts.length, 2); assert.deepEqual(ends, starts);
    assert.equal(g.outcomes.length, 2);
    assert.equal(g.outcomes[0].calculatedDamage, 15);
    assert.equal(g.outcomes[0].actualHpLost, 15);
    assert.equal(g.outcomes[0].committed, true);
    assert.equal(g.outcomes[0].successful, true);
    assert.equal(g.output.filter(entry => entry.message === "15:1:true").length, 2);
});

test("offensive targets retarget deterministically; dead allies cancel without PP", async () => {
    const g = fixture();
    g.target.stats.core.hp = 5;
    g.battle.tiebreakerScale = [g.actor.id, g.ally.id, g.target.id, g.other.id];
    g.battle.useMove(g.actor, "crush", g.target); g.battle.useMove(g.ally, "crush", g.target);
    await g.battle.commit();
    assert.equal(g.outcomes.length, 2);
    const redirected = g.outcomes.find(outcome => outcome.target === g.other);
    assert.equal(redirected.initialTarget, g.target);
    assert.equal(redirected.actualHpLost, 15);
    assert.equal(g.outcomes.find(outcome => outcome.target === g.target).actualHpLost, 5);
    const heal = fixture({ policy: "singleAlly", use: 'return battle healing event target 10' });
    heal.battle.useMove(heal.actor, "crush", heal.ally);
    heal.ally.stats.core.hp = 0;
    await heal.battle.commit();
    assert.equal(heal.actor.getMovePowerPoints("crush"), 3);
    assert.equal(heal.outcomes.length, 0);
});

test("execution rejects forgotten moves, drained PP, dead pools, missing handlers and malformed canUse", async () => {
    for (const change of [g => g.actor.forgetMove("crush"),
        g => g.actor.spendMovePowerPoints("crush", 3),
        g => { g.target.stats.core.hp = g.other.stats.core.hp = 0; }]) {
        const g = fixture(); g.battle.useMove(g.actor, "crush", g.target); change(g);
        await g.battle.commit(); assert.equal(g.outcomes.length, 0);
    }
    for (const options of [{ use: "" }, { use: "// no effect" }, { canUse: 'return 7' },
        { canUse: 'roll into value return true' }, { canUse: 'return battle direct damage event target 3' }]) {
        const g = fixture(options);
        assert.equal(g.battle.useMove(g.actor, "crush", g.target), false);
        assert.equal(g.actor.getMovePowerPoints("crush"), 3);
        assert.equal(g.target.stats.core.hp, 50);
    }
    const g = fixture();
    assert.equal(g.battle.useMove(g.actor, "unknown", g.target), false);
    assert.equal(g.battle.useMove(g.actor, "crush", g.ally), false);
});

test("direct damage bypasses Defense, healing clamps, and unsuccessful/errors retain committed PP", async () => {
    for (const [use, hp, success] of [
        ['return battle direct damage event target 20', 30, true],
        ['set result to battle direct damage event target 20 return false', 30, false],
        ['set result to battle direct damage event target 20 return 1 / 0', 30, false],
        ['return battle physical damage event target 0', 50, true],
        ['return battle direct damage event target -1', 50, false],
    ]) {
        const g = fixture({ use }); g.battle.useMove(g.actor, "crush", g.target);
        await g.battle.commit(); assert.equal(g.target.stats.core.hp, hp);
        assert.equal(g.actor.getMovePowerPoints("crush"), 2);
        assert.equal(g.outcomes[0].successful, success);
    }
    const g = fixture({ policy: "self", use: 'return battle healing event target 20' });
    g.actor.stats.core.hp = 45; g.battle.useMove(g.actor, "crush", g.actor);
    await g.battle.commit(); assert.equal(g.actor.stats.core.hp, 50);
    assert.equal(g.outcomes[0].actualHpGained, 5);
});

test("suspended use owns progression and cancellation prevents stale effects or double charges", async () => {
    for (const cancel of [false, true]) {
        const g = fixture({ use: 'play viewport overlay "test" return battle direct damage event target 20' });
        let release;
        g.bridge.overlays.playRequest = () => new Promise(resolve => { release = resolve; });
        g.battle.useMove(g.actor, "crush", g.target);
        const completion = g.battle.commit();
        assert.equal(g.actor.getMovePowerPoints("crush"), 2);
        assert.equal(g.target.stats.core.hp, 50);
        assert.ok(g.battle.activeAction);
        await g.battle.nextMove();
        assert.equal(g.actor.getMovePowerPoints("crush"), 2);
        assert.throws(() => vm.runInContext('GameStateCoordinator.prototype.capture.call({})', g.context), /battle action/);
        if (cancel) g.battle.invalidateResponses();
        release("completed"); await completion;
        assert.equal(g.target.stats.core.hp, cancel ? 50 : 30);
        assert.equal(g.actor.getMovePowerPoints("crush"), 2);
        assert.equal(g.battle.activeAction, null);
    }
});

test("Move speed and corrected standard modifiers preview the locked round without rerunning plans", async () => {
    const g = fixture({ speed: -5 });
    let plans = 0;
    g.other.planBattle = () => { plans++; return { type: "learned move", actor: g.other, moveId: "crush", target: g.actor }; };
    g.battle.queueEnemyMoves();
    assert.equal(plans, 1);
    const tentative = { type: "learned move", actor: g.actor, moveId: "crush" };
    g.battle.queueMove({ type: "attack", actor: g.actor, target: g.target });
    const preview = g.battle.getBackfilledOrderedMoves([tentative]);
    assert.equal(preview.find(move => move.actor === g.actor).type, "learned move");
    g.battle.getBackfilledOrderedMoves([tentative]); assert.equal(plans, 1);
    assert.equal(g.battle.getActionSpeedModifier(tentative), -5);
    assert.equal(g.battle.getActionSpeedModifier({ type: "use item" }), 7);
    assert.equal(g.battle.getActionSpeedModifier({ type: "equip ring" }), 6);
    g.battle.queuedMoves = [];
    g.actor.stats.core.speed = 20;
    g.battle.useMove(g.actor, "crush", g.target); g.battle.useMove(g.ally, "crush", g.other);
    const order = g.battle.getOrderedMoves().map(move => move.actor);
    g.battle.onCommandPhaseEnd = () => assert.deepEqual(
        Array.from(g.battle.getBackfilledOrderedMoves(), move => move.actor.id), Array.from(order, actor => actor.id));
    const actual = [];
    g.battle.onMoveStart = move => { actual.push(move.actor); g.ally.stats.core.speed = 100; };
    await g.battle.commit(); assert.deepEqual(actual, order);
});

test("battlePlan selects typed Move handles and cannot execute effects or spend PP", () => {
    const g = fixture();
    const owner = g.other.scriptOwner;
    owner.scripts.events.battlePlan = { source: 'set chosenMember to battle member at "opponents" 0 return use move "crush" on chosenMember' };
    const decision = g.other.planBattle(g.battle);
    assert.equal(decision?.type, "learned move", JSON.stringify(g.output));
    assert.equal(decision.actor, g.other); assert.equal(decision.target, g.actor);
    assert.equal(g.other.getMovePowerPoints("crush"), 3);
    owner.scripts.events.battlePlan.source = 'set chosenMember to battle actor return use move "missing" on chosenMember';
    assert.equal(g.other.planBattle(g.battle), null);
    for (const event of ["canUse", "afterUse", "battlePlan"]) {
        assert.throws(() => BAStard.compile({ handlers: { [event]: 'return battle direct damage event target 1' } }));
    }
});

test("execution computes the full effective cost after retargeting and rejects insufficient PP", async () => {
    const g = fixture();
    g.battle.useMove(g.actor, "crush", g.target);
    g.target.stats.core.hp = 0;
    g.actor.spendMovePowerPoints("crush", 2);
    let chargedTarget;
    g.battle.getMovePowerPointCost = (actor, definition, target) => { chargedTarget = target; return 2; };
    await g.battle.commit();
    assert.equal(chargedTarget, g.other);
    assert.equal(g.actor.getMovePowerPoints("crush"), 1);
    assert.equal(g.other.stats.core.hp, 50);
    assert.equal(g.outcomes.length, 0);
    // A future target modifier can supply an allied pool to the same resolver.
    assert.equal(g.battle.resolveMoveTarget(g.actor, g.target, "singleEnemy", true, [g.ally]), g.ally);
});

test("animations on/off consume the identical session RNG stream and preserve effects", async () => {
    const results = [];
    for (const animationsEnabled of [true, false]) {
        const g = fixture({ use: 'roll between 1 and 20 into amount return battle direct damage event target amount',
            afterUse: 'play viewport overlay "test" return event actualHpLost' });
        const state = g.bridge.exportSaveState(); state.runtime.randomState = 1234;
        g.bridge.restoreSaveState(state);
        let plays = 0;
        g.bridge.overlays.playRequest = () => { plays++; return Promise.resolve("completed"); };
        g.battle.animationsEnabled = animationsEnabled;
        g.battle.useMove(g.actor, "crush", g.target);
        await g.battle.commit();
        assert.equal(plays, animationsEnabled ? 1 : 0);
        results.push({ hp: g.target.stats.core.hp, pp: g.actor.getMovePowerPoints("crush"),
            rng: g.bridge.exportSaveState().runtime.randomState });
    }
    assert.deepEqual(results[0], results[1]);
});

test("all standard actions have one central awaitable completion owner", async () => {
    for (const type of ["attack", "use item", "persuade", "run"]) {
        const g = fixture();
        let release;
        const order = [];
        const handler = { attack: "performAttack", "use item": "performUseItem", persuade: "performPersuade", run: "performRun" }[type];
        g.battle[handler] = () => new Promise(resolve => { release = resolve; order.push("start"); });
        g.battle.onMoveEnd = () => order.push("end");
        g.battle.onCommandPhaseStart = () => order.push("commands");
        g.battle.queueMove({ type, actor: g.actor, target: g.target });
        const round = g.battle.commit();
        await g.battle.nextMove();
        assert.deepEqual(order, ["start"]);
        release(); await round;
        assert.deepEqual(order, ["start", "end", "commands"]);
    }
});

test("Move owners serialize canonical scripts, compile with source identity, and protect pure checks", () => {
    const g = fixture();
    const owner = g.world.getMoveDefinition("crush");
    assert.equal(g.world.getScriptOwners().find(entry => entry.owner === owner).path, "moveDefinition:crush");
    assert.equal(g.world.getScriptProgram(owner).diagnostics.length, 0);
    const before = JSON.stringify(owner.scripts);
    assert.equal(g.world.setObjectScripts(owner, { events: { battlePlan: { source: "return true" } } }), false);
    assert.equal(JSON.stringify(owner.scripts), before);
    assert.equal(g.world.setObjectScripts(owner, { ...owner.scripts, events: {
        ...owner.scripts.events, canUse: { source: 'roll into amount return true' } } }), true);
    const diagnostic = g.world.getScriptProgram(owner).diagnostics[0];
    assert.equal(diagnostic.source.name, "moveDefinition:crush:canUse");
    assert.equal(g.battle.useMove(g.actor, "crush", g.target), false);
    const metadata = BAStard.helperRegistry.descriptors;
    assert.ok(metadata.some(helper => helper.id === "useMoveAction" && helper.contexts.includes("battlePlan")));
});

test("a real map transition cancels the encounter and cannot resume its suspended Move", async () => {
    const g = fixture({ use: 'play viewport overlay "test" return battle direct damage event target 20' });
    let release;
    g.bridge.overlays.playRequest = () => new Promise(resolve => { release = resolve; });
    g.battle.useMove(g.actor, "crush", g.target);
    const action = g.battle.commit();
    const nextMap = g.world.createMap(g.map.regionId, "Other", 5, 5);
    g.bridge.apply(g.world, nextMap, g.player, true);
    release("completed"); await action;
    assert.equal(g.battle.isActive, false);
    assert.equal(g.battle.queuedMoves.length, 0);
    assert.equal(g.battle.activeAction, null);
    assert.equal(g.target.stats.core.hp, 50);
    assert.equal(g.actor.getMovePowerPoints("crush"), 2);
});

test("Attack and scripted physical damage floor half Defense without signed-32-bit conversion", async () => {
    for (const defense of [0, 1, 2, 3, 2 ** 31 + 3, 2 ** 32 + 3]) {
        for (const mode of ["attack", "physical", "direct"]) {
            const g = fixture({ use: `return battle ${mode === "direct" ? "direct" : "physical"} damage event target 20` });
            g.target.stats.core.defense = defense;
            const expected = mode === "direct" ? 20 : Math.max(0, 20 - Math.floor(defense / 2));
            if (mode === "attack") {
                g.actor.stats.core.strength = 19;
                g.actor.stats.core.luck = 0;
                g.battle.random = () => 0;
                let resolved;
                g.battle.onBattleResponse = (name, detail) => { if (name === "actionResolved") resolved = detail; };
                assert.equal(await g.battle.performAttack(g.actor, g.target), true);
                assert.equal(resolved.damage, expected);
            } else {
                g.battle.useMove(g.actor, "crush", g.target);
                await g.battle.commit();
                assert.equal(g.outcomes[0].calculatedDamage, expected);
                assert.equal(g.outcomes[0].actualHpLost, expected);
                assert.equal(g.outcomes[0].successful, true);
            }
            assert.equal(g.target.stats.core.hp, 50 - expected, `${mode}, Defense ${defense}`);
        }
    }
});

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

test("lethal Move awaits responses, death, presentation, then battleEnd exactly once", { timeout: 10000 }, async () => {
    const g = fixture({ afterUse: 'play viewport overlay "test" print "{{ event actualHpLost }}"' });
    g.target.stats.core.hp = 5; g.other.stats.core.hp = 0;
    g.actor.stats.core.speed = 20;
    g.battle._responseDeaths = new Set([g.other]);
    const events = [];
    const response = deferred(), responseEntered = deferred();
    const media = deferred(), mediaEntered = deferred();
    const ending = deferred(), endingEntered = deferred();
    const dispatch = g.battle.onMoveScript;
    let presentedFacts;
    g.battle.onMoveScript = (...args) => {
        events.push(args[1]);
        if (args[1] === "afterUse") presentedFacts = args[4];
        return dispatch(...args);
    };
    g.bridge.overlays.playRequest = () => { events.push("media"); mediaEntered.resolve(); return media.promise; };
    g.battle.onBattleResponse = (name, detail) => {
        events.push(name);
        if (name === "actionResolved") { responseEntered.resolve(detail); return response.promise; }
        if (name === "memberDeath") assert.equal(detail.deceased, g.target);
        if (name === "battleEnd") { endingEntered.resolve(); return ending.promise; }
    };
    g.battle.onLearnedMoveEnd = () => events.push("completion");
    g.battle.onMoveEnd = () => events.push("turnEnd");
    g.battle.onEncounterEnd = () => events.push("cleanup");
    g.battle.useMove(g.actor, "crush", g.target); g.battle.useMove(g.ally, "crush", g.target);
    const round = g.battle.commit();
    const snapshot = await responseEntered.promise;
    assert.equal(Object.isFrozen(snapshot), true);
    assert.equal(snapshot.actualHpLost, 5); assert.equal(snapshot.powerPointsSpent, 1);
    assert.equal(g.target.stats.core.hp, 0); assert.equal(g.actor.getMovePowerPoints("crush"), 2);
    assert.deepEqual(events, ["use", "actionResolved"]);
    response.resolve(); await mediaEntered.promise;
    assert.deepEqual(events, ["use", "actionResolved", "memberDeath", "afterUse", "media"]);
    assert.equal(g.battle.isActive, true); assert.equal(presentedFacts.actualHpLost, 5);
    media.resolve("completed"); await endingEntered.promise;
    assert.equal(events.includes("cleanup"), false);
    ending.resolve(); await round;
    assert.deepEqual(events, ["use", "actionResolved", "memberDeath", "afterUse", "media", "completion", "turnEnd", "battleEnd", "cleanup"]);
    assert.equal(g.ally.getMovePowerPoints("crush"), 3);
});

test("failed committed Move responds before afterUse and keeps applied effects and PP cost", async () => {
    for (const use of ['set applied to battle direct damage event target 10 return false',
        'set applied to battle direct damage event target 10 return 1 / 0']) {
        const g = fixture({ use });
        const events = [];
        const dispatch = g.battle.onMoveScript;
        g.battle.onMoveScript = (...args) => { events.push(args[1]); return dispatch(...args); };
        g.battle.onBattleResponse = (name, detail) => {
            events.push(name); assert.equal(detail.successful, false);
            assert.equal(detail.committed, true); assert.equal(detail.actualHpLost, 10);
        };
        g.battle.onLearnedMoveEnd = () => events.push("completion");
        g.battle.useMove(g.actor, "crush", g.target); await g.battle.commit();
        assert.deepEqual(events, ["use", "actionResolved", "afterUse", "completion"]);
        assert.equal(g.actor.getMovePowerPoints("crush"), 2); assert.equal(g.target.stats.core.hp, 40);
    }
});

test("encounter end or map cancellation during a Move response skips presentation and the next action", { timeout: 10000 }, async () => {
    for (const cancel of ["end", "map"]) {
        const g = fixture({ use: 'return battle direct damage event target 10' });
        g.actor.stats.core.speed = 20;
        const events = [];
        const entered = deferred(), response = deferred();
        const dispatch = g.battle.onMoveScript;
        g.battle.onMoveScript = (...args) => { events.push(args[1]); return dispatch(...args); };
        g.battle.onBattleResponse = async name => {
            events.push(name);
            if (name === "actionResolved") {
                entered.resolve(); await response.promise;
                if (cancel === "end") await g.battle.endEncounter("scripted");
            }
        };
        g.battle.onEncounterEnd = () => events.push("cleanup");
        g.battle.onMoveEnd = () => events.push("stale turn completion");
        g.battle.useMove(g.actor, "crush", g.target); g.battle.useMove(g.ally, "crush", g.target);
        const round = g.battle.commit(); await entered.promise;
        if (cancel === "map") {
            const map = g.world.createMap(g.map.regionId, "Other", 5, 5);
            g.bridge.apply(g.world, map, g.player, true);
        }
        response.resolve(); await round;
        assert.deepEqual(events, cancel === "end" ? ["use", "actionResolved", "battleEnd", "cleanup"] : ["use", "actionResolved"]);
        assert.equal(g.actor.getMovePowerPoints("crush"), 2); assert.equal(g.ally.getMovePowerPoints("crush"), 3);
        assert.equal(g.target.stats.core.hp, 40); assert.equal(g.battle.activeAction, null);
    }
});

function installItem(g, definition) {
    g.actor.traits.canUse = true;
    const coordinator = vm.runInContext("ItemUseCoordinator", g.context);
    assert.equal(g.world.setItemDefinition({ ...definition, usePolicy: coordinator.normalizePolicy(definition) }), true);
    vm.runInContext('Object.assign(ITEMS, InventoryDefinitionRepository.createRuntimeDefinitions(World.getItemDefinitions(), "item"))', g.context);
    g.player.inventory.addItem(definition.id, 1);
}

test("missing Move media preserves response order and completes one committed action", async () => {
    for (const enabled of [true, false]) {
        const g = fixture({ afterUse: 'play viewport overlay "missing" print "Presented"' });
        g.battle.animationsEnabled = enabled;
        const events = [], dispatch = g.battle.onMoveScript;
        g.battle.onMoveScript = (...args) => { events.push(args[1]); return dispatch(...args); };
        g.battle.onBattleResponse = name => events.push(name);
        g.battle.onLearnedMoveEnd = () => events.push("completion");
        g.battle.onMoveEnd = () => events.push("turnEnd");
        g.battle.useMove(g.actor, "crush", g.target); await g.battle.commit();
        assert.deepEqual(events, ["use", "actionResolved", "afterUse", "completion", "turnEnd"]);
        assert.equal(g.actor.getMovePowerPoints("crush"), 2);
        assert.equal(g.target.stats.core.hp, 35);
        assert.equal(g.output.filter(entry => entry.message === "Presented").length, 1);
    }
});

test("ending combat during Move afterUse cancels its invocation and never starts the next action", { timeout: 10000 }, async () => {
    const g = fixture({ afterUse: 'dialog "Presentation" print "Stale presentation"' });
    g.actor.stats.core.speed = 20;
    const entered = deferred(), dialogue = deferred(), events = [];
    g.bridge.dialogue.present = () => { entered.resolve(); return dialogue.promise; };
    g.battle.onBattleResponse = name => events.push(name);
    g.battle.onLearnedMoveEnd = () => events.push("completion");
    g.battle.onMoveEnd = () => events.push("stale turn completion");
    g.battle.useMove(g.actor, "crush", g.target); g.battle.useMove(g.ally, "crush", g.target);
    const round = g.battle.commit(); await entered.promise;
    await g.battle.endEncounter("scripted"); await round;
    dialogue.resolve("completed"); await Promise.resolve();
    assert.deepEqual(events, ["actionResolved", "battleEnd"]);
    assert.equal(g.output.some(entry => entry.message === "Stale presentation"), false);
    assert.equal(g.actor.getMovePowerPoints("crush"), 2);
    assert.equal(g.ally.getMovePowerPoints("crush"), 3);
    assert.equal(g.battle.activeAction, null);
});

test("real battle item responses expose committed healing before afterUse under both animation settings", { timeout: 10000 }, async () => {
    for (const enabled of [true, false]) {
        const g = fixture();
        g.actor.stats.core.hp = 45;
        installItem(g, { id: "healing", name: "Healing", effect: { type: "heal", amount: 10 },
            scripts: { events: { afterUse: { source: 'play viewport overlay "test" print "Item presented"' } } } });
        const response = deferred(), entered = deferred();
        const events = [];
        g.target.scriptOwner.scripts.events.actionResolved = { source:
            'dialog "Healing response" set healed to event actualHpGained set committed to event committed' };
        g.bridge.dialogue.present = () => { events.push("dialogue"); entered.resolve(); return response.promise; };
        g.bridge.overlays.playRequest = () => { events.push("media"); return Promise.resolve("completed"); };
        g.battle.animationsEnabled = enabled;
        g.battle.onBattleResponse = (name, detail, battle) => {
            events.push(name); return g.bridge.dispatchBattleResponse(name, detail, battle);
        };
        g.battle.onUseItemEnd = () => events.push("completion");
        const action = g.battle.performUseItem(g.actor, "healing", g.actor);
        await entered.promise;
        assert.deepEqual(events, ["actionResolved", "dialogue"]);
        assert.equal(g.actor.stats.core.hp, 50);
        assert.equal(g.player.inventory.contents.items.healing ?? 0, 0);
        response.resolve("completed"); assert.equal(await action, true);
        assert.deepEqual(events, enabled ? ["actionResolved", "dialogue", "media", "completion"] : ["actionResolved", "dialogue", "completion"]);
        const facts = g.bridge.exportSaveState().runtime.scopes.find(scope => scope.key === g.target.scriptScopeKey).variables;
        assert.equal(facts.healed, 5); assert.equal(facts.committed, true);
    }
});

test("cancelled scripted battle items cannot resume use or afterUse in an ended encounter", { timeout: 10000 }, async () => {
    for (const phase of ["use", "afterUse"]) {
        const g = fixture();
        const entered = deferred(), dialogue = deferred();
        const events = [];
        installItem(g, { id: "scripted", name: "Scripted", usePolicy: {
            contexts: ["battle"], target: { kind: "none" }, effectMode: "scripted", consumption: "onSuccess",
        }, scripts: { events: {
            use: { source: phase === "use" ? 'dialog "Effect" print "Stale use" return true' : 'return true' },
            afterUse: { source: 'dialog "Presentation" print "Stale afterUse"' },
        } } });
        g.bridge.dialogue.present = () => { entered.resolve(); return dialogue.promise; };
        g.battle.onBattleResponse = name => events.push(name);
        g.battle.onUseItemEnd = () => events.push("completion");
        let outcome;
        const perform = g.battle.performUseItem.bind(g.battle);
        g.battle.performUseItem = async (...args) => { outcome = await perform(...args); return outcome; };
        assert.equal(g.battle.useItem(g.actor, "scripted"), true);
        const round = g.battle.commit(); await entered.promise;
        await g.battle.endEncounter("scripted"); await round;
        dialogue.resolve("completed"); await Promise.resolve();
        assert.equal(outcome, phase === "afterUse");
        assert.equal(g.player.inventory.contents.items.scripted ?? 0, phase === "use" ? 1 : 0);
        assert.deepEqual(events, phase === "use" ? ["battleEnd"] : ["actionResolved", "battleEnd"]);
        assert.equal(g.output.some(entry => /^Stale/.test(entry.message)), false);
        assert.equal(g.battle.activeAction, null);
    }
});
