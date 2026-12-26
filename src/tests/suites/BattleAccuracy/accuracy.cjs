"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Accuracy = require("../../../scripts/engine/Battle/BattleAccuracy.js");
const { fixture } = require("../../fixtures/status-runtime.cjs");
const Schema = require("../../../scripts/BattlePresentationSchema.js");
const Controller = require("../../../scripts/game/BattlePresentationController.js");

test("natural level curve, fractional rules, cap before modifiers, and deterministic endpoints", () => {
    const chance = (attackerLevel, targetLevel, options = {}) =>
        Accuracy.calculateHitChance({ attackerLevel, targetLevel, ...options });
    for (const [attacker, target, expected] of [
        [1, 20, 90], [5, 10, 90], [7, 10, 92], [10, 10, 95],
        [12, 10, 97], [15, 10, 100], [20, 10, 100],
    ]) assert.equal(chance(attacker, target), expected);
    assert.equal(chance(1, 20, { accuracyModifier: -30 }), 60);
    assert.equal(chance(20, 1, { evasionModifier: 15 }), 85);
    assert.equal(chance(10, 10, { moveAccuracyModifier: -5 }), 90);
    assert.equal(chance(1, 2, { rules: { baseMissChancePercent: 2.5, missChancePerLevelDifferencePercent: 0.25 } }), 97.25);
    assert.equal(chance(1, 2, { rules: { maximumNaturalMissChancePercent: 0 }, evasionModifier: 20 }), 80);
    assert.equal(chance(1, 2, { accuracyModifier: -200 }), 0);
    assert.equal(chance(1, 2, { accuracyModifier: 200 }), 100);
    for (const value of ["", null, NaN, Infinity, -1, 101])
        assert.throws(() => Accuracy.normalizeRules({ baseMissChancePercent: value }));
    assert.throws(() => chance(undefined, 2));
    let draws = 0;
    assert.equal(Accuracy.roll(0, () => ++draws), false);
    assert.equal(Accuracy.roll(100, () => ++draws), true);
    assert.equal(draws, 0);
    assert.equal(Accuracy.roll(95, () => 0.95), false);
    assert.equal(Accuracy.roll(95, () => 0.94999), true);
});

test("both rings, equipment and signed active status stacks use runtime levels", () => {
    const g = fixture();
    const { world, battle, actor, target, bridge } = g;
    const weapon = { id: "sight", name: "Sight", accuracyModifier: 2.5 };
    assert.equal(world.setWeaponDefinition(weapon), true);
    assert.equal(world.setArmorDefinition({ id: "cloak", name: "Cloak", evasionModifier: 10 }), true);
    assert.equal(world.setRingDefinition({ id: "ring", name: "Ring", accuracyModifier: 1 }), true);
    actor.equipped.weapon = "sight";
    actor.equipped.ring.left = actor.equipped.ring.right = "ring";
    target.equipped.armor = "cloak";
    assert.equal(battle.getHitChance(actor, target), 89.5);
    assert.equal(world.setStatusEffectDefinition({ id: "blind", maxStacks: 3, reapply: "stack",
        modifiers: [{ kind: "accuracy", operation: "add", value: -10 },
            { kind: "accuracy", operation: "add", value: -2, perStack: false }] }), true);
    bridge.statusEffects.apply(actor, "blind");
    bridge.statusEffects.apply(actor, "blind");
    assert.equal(battle.getHitChance(actor, target), 67.5);
    bridge.statusEffects.remove(actor, "blind");
    actor.stats.progression.level += 5;
    assert.equal(battle.getHitChance(actor, target), 94.5);
    assert.equal(battle.getHitChance(target, actor), 90);
    assert.equal(world.setStatusEffectDefinition({ id: "bad", modifiers: [{ kind: "evasion", operation: "multiply", value: 1 }] }), false);
});

test("a miss commits one response without damage draws or damage hooks, while turn-end effects run", async () => {
    const g = fixture();
    const { battle, actor, target, world, bridge } = g;
    world.setStatusEffectDefinition({ id: "thorn", includeZero: true,
        effects: [{ event: "afterDamage", type: "retaliate", amount: 7 }] });
    world.setStatusEffectDefinition({ id: "poison", effects: [{ event: "turnEnd", type: "damage", amount: 3 }] });
    bridge.statusEffects.apply(target, "thorn");
    bridge.statusEffects.apply(actor, "poison");
    let draws = 0;
    battle.random = () => { draws++; return 0.95; };
    const responses = [];
    battle.onBattleResponse = (name, detail) => responses.push([name, detail]);
    let presented;
    battle.onAttackEnd = (...args) => presented = args[4];
    await battle.performAttack(actor, target);
    assert.equal(draws, 1);
    assert.equal(actor.stats.core.hp, 47);
    assert.equal(target.stats.core.hp, 50);
    const detail = responses[0][1];
    assert.equal(responses.length, 1);
    for (const facts of [detail, presented]) {
        assert.equal(facts.hitResult, "miss");
        assert.equal(facts.hitChance, 95);
        assert.equal(facts.successful, false);
        assert.equal(facts.committed, true);
        assert.equal(facts.accuracyChecked, true);
        assert.equal(facts.criticalHit, false);
        assert.equal(facts.actualHpLost, 0);
    }
});

test("both sides hit, miss, block or are prevented through the same execution path", async () => {
    const g = fixture();
    const { battle, actor, target, world } = g;
    let response;
    battle.onBattleResponse = (name, detail) => { if (name === "actionResolved") response = detail; };
    world.combatRules = { maximumNaturalMissChancePercent: 0 };
    let draws = 0;
    battle.random = () => { ++draws; return 0; };
    target.stats.core.defense = 1000;
    actor.stats.core.luck = 100;
    await battle.performAttack(actor, target);
    assert.equal(response.hitResult, "blocked");
    assert.equal(response.successful, true);
    assert.equal(response.criticalHit, true);
    assert.equal(response.hitChance, 100);
    assert.equal(draws, 2);
    battle.attackRestricted = () => true;
    await battle.performAttack(target, actor);
    assert.equal(response.hitResult, "prevented");
    assert.equal(response.committed, false);
    assert.equal(response.accuracyChecked, false);
    assert.equal(draws, 2);
    battle.attackRestricted = () => false;
    world.combatRules = { baseMissChancePercent: 100, maximumNaturalMissChancePercent: 100 };
    await battle.performAttack(target, actor);
    assert.equal(response.hitResult, "miss");
    assert.equal(response.hitChance, 0);
    assert.equal(draws, 2);
});

test("checked Moves snapshot 0% in Can Use and enforce a miss through nested damage and status helpers", async () => {
    const g = fixture({ accuracyCheck: true, accuracyModifier: -100,
        canUse: 'set chance to event hitChance if chance is 0 then return true end return false',
        common: 'function strike recipient set applied to battle direct damage recipient 20 return battle physical damage recipient 20 end',
        use: 'print "{{ event hitResult }}:{{ event hitChance }}" call strike event target apply member status event target "blind" apply member status event actor "blind" return true',
        afterUse: 'print "{{ event hitResult }}:{{ event hitChance }}:{{ event successful }}"' });
    g.world.setStatusEffectDefinition({ id: "blind", modifiers: [{ kind: "accuracy", operation: "add", value: -10 }] });
    let draws = 0;
    g.battle.random = () => { ++draws; return 0; };
    assert.equal(g.battle.getMoveAvailability(g.actor, "crush", g.target).allowed, true);
    assert.equal(g.bridge.evaluateMoveCanUse("crush", g.actor, null), false);
    assert.equal(g.bridge.evaluateMoveCanUse("crush", g.actor, g.ally), false);
    assert.equal(draws, 0);
    const outcome = await g.battle.performMove({ type: "learned move", moveId: "crush", actor: g.actor, target: g.target });
    assert.equal(outcome.hitChance, 0);
    assert.equal(outcome.hitResult, "miss");
    assert.equal(outcome.successful, false);
    assert.equal(g.actor.getMovePowerPoints("crush"), 2);
    assert.equal(g.target.stats.core.hp, 50);
    assert.equal(g.target.statusEffects.length, 0);
    assert.equal(g.actor.statusEffects.length, 1);
    assert.equal(draws, 0);
    assert.equal(g.output.filter(entry => entry.message === "miss:0").length, 1);
    assert.equal(g.output.filter(entry => entry.message === "miss:0:false").length, 1);
});

test("Move outcomes distinguish checked status-only contact, unchecked healing and blocked damage", async () => {
    for (const [configuration, outcomeName] of [
        [{ accuracyCheck: true, accuracyModifier: 100, use: "return true" }, "hit"],
        [{ use: "return battle direct damage event target 0" }, "blocked"],
        [{ policy: "singleAlly", use: "return battle healing event target 5" }, false],
    ]) {
        const g = fixture(configuration);
        g.battle.random = () => { throw new Error("Unexpected accuracy draw"); };
        const target = configuration.policy === "singleAlly" ? g.ally : g.target;
        const outcome = await g.battle.performMove({ type: "learned move", moveId: "crush", actor: g.actor, target });
        assert.equal(outcome.hitResult, outcomeName);
        assert.equal(outcome.actualHpLost, 0);
        assert.equal(outcome.successful, true);
    }
});

test("outcome media selects one independent row and disabled animations still play impact SFX", async () => {
    const presentation = Schema.normalizePresentation({ id: "test", name: "Test",
        hitSoundId: "hit", missSoundId: "miss", blockedSoundId: "block",
        hitEffectId: "effect", blockedAnimation: "block" });
    const world = {};
    const sounds = [], events = [];
    const controller = new Controller({ worldProvider: () => world,
        playSound: id => { sounds.push(id); return () => events.push("stopped"); },
        renderer: { playBattleSpriteEffect() { throw new Error("Disabled visual"); } } });
    for (const hitResult of ["hit", "miss", "blocked", false, "prevented"]) {
        await controller.play({ presentation, hitResult, enabled: false,
            onImpact: () => events.push("impact") });
    }
    assert.deepEqual(sounds, ["hit", "miss", "block"]);
    assert.equal(events.filter(event => event === "impact").length, 5);
    assert.equal(events.filter(event => event === "stopped").length, 0);
});

test("event property completion exposes canonical accuracy facts without a new helper", () => {
    const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
    const CodeEditor = require("../../../scripts/editor/BAStardCodeEditor.js");
    const source = "set chance to event hit";
    assert.deepEqual(CodeEditor.grammarContext(source, source.length, BAStard.helperRegistry).keywords,
        ["hitChance", "hitResult"]);
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("move", { kind: "move" });
    const event = runtime.createScope("event", { kind: "event", properties: { hitChance: 0 } });
    const result = runtime.run(BAStard.compile("set chance to event hitChance return chance"),
        "main", { owner, scopes: { event } });
    assert.equal(result.value, 0);
});

test("owned presentation sounds cancel on disable, replacement and late playback completion", async () => {
    const AudioAdapter = require("../../../scripts/engine/Scripting/BAStardAudioAdapter.js");
    const originalAudio = global.Audio;
    const sounds = [];
    global.Audio = class {
        constructor(src) { this.src = src; this.paused = 0; sounds.push(this); }
        addEventListener() {}
        play() { return new Promise(resolve => { this.complete = resolve; }); }
        pause() { this.paused++; }
        removeAttribute() { this.src = ""; }
        load() {}
    };
    try {
        const world = { getSoundEffectDefinition: id => ({ src: id }), getMusicDefinition: () => null };
        const adapter = new AudioAdapter(() => {}, { update() {} });
        adapter.apply(world, { id: "arena" });
        adapter.setActive(true);
        const cancelled = adapter.playPresentationSound("hit");
        assert.equal(sounds.length, 1);
        cancelled();
        sounds[0].complete();
        await Promise.resolve();
        assert.equal(sounds[0].src, "");
        assert.ok(sounds[0].paused >= 2);
        adapter.playPresentationSound("blocked");
        adapter.setSoundEnabled(false);
        assert.equal(sounds[1].src, "");
        assert.equal(adapter.playPresentationSound("miss"), null);
        adapter.setSoundEnabled(true);
        adapter.playPresentationSound("hit");
        adapter.apply({ ...world }, { id: "arena" });
        assert.equal(sounds[2].src, "");
    } finally {
        global.Audio = originalAudio;
    }
});

test("retargeting recalculates once for the final member and rejected PP spends consume no draws", async () => {
    const g = fixture({ accuracyCheck: true, accuracyModifier: -5 });
    g.target.stats.progression.level = 1;
    g.other.stats.progression.level = 6;
    g.battle.random = () => 0.89;
    assert.equal(g.battle.getHitChance(g.actor, g.target, g.actor.resolveMoveDefinition("crush")), 90);
    g.target.stats.core.hp = 0;
    let draws = 0;
    g.battle.random = () => { draws++; return 0.89; };
    const moved = await g.battle.performMove({ type: "learned move", moveId: "crush",
        actor: g.actor, target: g.target });
    assert.equal(moved.target, g.other);
    assert.equal(moved.hitChance, 85);
    assert.equal(moved.hitResult, "miss");
    assert.equal(draws, 1);
    g.actor.spendMovePowerPoints = () => false;
    await g.battle.performMove({ type: "learned move", moveId: "crush", actor: g.actor, target: g.other });
    assert.equal(draws, 1);
});

test("checked self-target Can Use has no prospective probability when a candidate is missing", () => {
    const g = fixture({ policy: "self", accuracyCheck: true,
        canUse: 'set chance to event hitChance if chance is false then return true end return false' });
    const random = g.battle.random;
    g.battle.random = () => { throw new Error("Unexpected draw"); };
    assert.equal(g.battle.getMoveAvailability(g.actor, "crush", null).allowed, true);
    assert.equal(g.battle.getMoveAvailability(g.actor, "crush", g.actor).allowed, false);
    assert.equal(g.actor.getMovePowerPoints("crush"), 3);
    g.battle.random = random;
});

test("World rules normalize individually and invalid authored rules reject atomically", () => {
    const g = fixture();
    const data = g.world.toData();
    delete data.combatRules;
    assert.equal(g.world.fromData(data), true);
    assert.equal(g.world.combatRules.baseMissChancePercent, 5);
    data.combatRules = { maximumNaturalMissChancePercent: 0, baseMissChancePercent: 4.5 };
    assert.equal(g.world.fromData(data), true);
    assert.equal(g.world.combatRules.maximumNaturalMissChancePercent, 0);
    assert.equal(g.world.combatRules.missChancePerLevelDifferencePercent, 1);
    data.combatRules.baseMissChancePercent = "";
    assert.equal(g.world.fromData(data), false);
    assert.equal(g.world.combatRules.baseMissChancePercent, 4.5);
});

test("cue and watchdog select exactly one configured sound and reaction for each outcome", async () => {
    const sounds = [], reactions = [], impacts = [];
    const overlay = { src: "blob:overlay", cues: [{ event: "impact", startMs: 80 }] };
    const world = { getViewportOverlayDefinition: () => overlay };
    const video = { currentTime: 0, pause() {}, play() { return Promise.resolve(); }, removeAttribute() {} };
    let watchdog;
    const controller = new Controller({
        worldProvider: () => world, video,
        playSound: id => { sounds.push(id); return () => {}; },
        renderer: { playBattleSpriteReaction: (id, name, effectId) => reactions.push([name, effectId]),
            playBattleSpriteEffect: (id, effectId) => reactions.push([null, effectId]) },
        scheduleTask: callback => { watchdog = callback; return 1; }, cancelTask() {},
    });
    const presentation = Schema.normalizePresentation({ id: "attack", name: "Attack",
        overlayId: "overlay", impactEvent: "impact", hitSoundId: "hit", missSoundId: "miss",
        blockedSoundId: "blocked", hitEffectId: "red", missEffectId: "spin", blockedEffectId: "guard",
        hitAnimation: "hurt", missAnimation: "dodge", blockedAnimation: "guard" });
    for (const outcome of ["hit", "miss", "blocked", false]) {
        video.currentTime = 0;
        const completion = controller.play({ presentation, hitResult: outcome,
            target: { id: 1 }, onImpact: () => impacts.push(outcome) });
        if (outcome === "blocked") watchdog();
        else {
            video.currentTime = 0.09;
            video.ontimeupdate(); video.ontimeupdate(); video.onended();
        }
        await completion;
    }
    assert.deepEqual(sounds, ["hit", "miss", "blocked"]);
    assert.deepEqual(reactions, [["hurt", "red"], ["dodge", "spin"], ["guard", "guard"]]);
    assert.deepEqual(impacts, ["hit", "miss", "blocked", false]);
});


test("checked status-only contact applies its status without inventing damage", async () => {
    const g = fixture({ accuracyCheck: true, accuracyModifier: 100,
        use: 'apply member status event target "blind" return true' });
    g.world.setStatusEffectDefinition({ id: "blind", modifiers: [{ kind: "accuracy", operation: "add", value: -30 }] });
    const outcome = await g.battle.performMove({ type: "learned move", moveId: "crush", actor: g.actor, target: g.target });
    assert.equal(outcome.hitResult, "hit");
    assert.equal(outcome.actualHpLost, 0);
    assert.equal(g.target.statusEffects.length, 1);
});

test("suspended checked misses retain the offensive target guard and cancellation releases the action", async () => {
    for (const cancel of [false, true]) {
        const g = fixture({ accuracyCheck: true, accuracyModifier: -100,
            use: 'play viewport overlay "pause" apply member status event target "blind" return battle direct damage event target 20' });
        g.world.setStatusEffectDefinition({ id: "blind", modifiers: [{ kind: "accuracy", operation: "add", value: -30 }] });
        let release;
        g.bridge.overlays.playRequest = () => new Promise(resolve => { release = resolve; });
        g.battle.useMove(g.actor, "crush", g.target);
        const completion = g.battle.commit();
        assert.equal(g.actor.getMovePowerPoints("crush"), 2);
        assert.equal(g.target.stats.core.hp, 50);
        assert.ok(g.battle.activeAction);
        if (cancel) g.battle.invalidateResponses();
        release("completed");
        await completion;
        assert.equal(g.target.stats.core.hp, 50);
        assert.equal(g.target.statusEffects.length, 0);
        assert.equal(g.actor.getMovePowerPoints("crush"), 2);
        assert.equal(g.outcomes.length, cancel ? 0 : 1);
        assert.equal(g.battle.activeAction, null);
    }
});
