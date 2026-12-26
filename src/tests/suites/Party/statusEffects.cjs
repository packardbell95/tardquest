"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const Service = require("../../../scripts/engine/StatusEffectService.js");
const Definitions = require("../../../scripts/engine/StatusEffectDefinitions.js");
const Repository = require("../../../scripts/engine/Entities/Party/PartyMemberDefinitionRepository.js");
global.WEAPONS = {}; global.ARMOR = {}; global.RINGS = {};
function fixture() {
    const definitions = {}, world = { getStatusEffectDefinition: id => definitions[id], statusRules: { coreStatCaps: {}, traitCaps: {} } };
    const events = [], service = new Service({ getWorld: () => world, dispatchScript: (d, s, e) => events.push([s.statusId, e]), onDiagnostic: e => events.push(e.code) });
    const member = (id, hp = 100) => { const m = Repository.create({ id, baseStats: { maxHp: hp, strength: 20 }, traits: { sightRange: 8 } }); service.attach(m, id); return m; };
    const define = (id, overrides = {}) => definitions[id] = Definitions.normalize({ id, ...overrides });
    return { service, world, events, member, define };
}
test("D2 member instances, stacks, refresh anchors and validated save state are independent", () => {
    const g = fixture(), a = g.member("a"), b = g.member("b");
    g.define("boost", { maxStacks: 2, reapply: "stackRefresh", duration: { timeUnits: 3, activations: 2 } });
    g.service.apply(a, "boost", b); g.service.apply(b, "boost", a);
    const sequence = a.statusEffects[0].appliedSequence;
    g.service.apply(a, "boost", b); g.service.apply(a, "boost", b);
    assert.equal(a.statusEffects.length, 1); assert.equal(a.statusEffects[0].stacks, 2); assert.equal(b.statusEffects[0].stacks, 1);
    assert.equal(a.statusEffects[0].appliedSequence, sequence);
    const saved = structuredClone(a.statusEffects); assert.deepEqual(g.service.validateInstances(saved), saved);
    const longOrigin = Repository.create({ id: "long-origin" });
    g.service.attach(longOrigin, "origin".repeat(400)); g.service.apply(longOrigin, "boost", longOrigin);
    assert.ok(longOrigin.statusOwnerKey.length <= 512);
    assert.deepEqual(g.service.validateInstances(longOrigin.statusEffects), longOrigin.statusEffects);
    for (const change of [s => s[0].stacks = 3, s => s[0].appliedAt.tick = 99, s => s[0].state.bad = {}, s => s.push(s[0])]) { const bad = structuredClone(saved); change(bad); assert.throws(() => g.service.validateInstances(bad)); assert.deepEqual(a.statusEffects, saved); }
});
test("D3 logical units skip partial rounds, survive interrupted rounds and fire final periodic tick before expiration", () => {
    const g = fixture(), a = g.member("a");
    g.define("poison", { duration: { timeUnits: 2 }, effects: [{ event: "timeTick", type: "damage", amount: 3 }] });
    g.service.clock.beginRound(); g.service.apply(a, "poison");
    g.service.advance("round"); assert.equal(a.stats.core.hp, 100); assert.equal(a.statusEffects[0].remainingTimeUnits, 2);
    g.service.advance("move"); assert.equal(a.stats.core.hp, 97);
    g.service.advance("wait"); assert.equal(a.stats.core.hp, 94); assert.equal(a.statusEffects.length, 0);
    assert.equal(g.events.filter(e => e[1] === "onExpire").length, 0); // No authored expire handler.
    g.service.clock.beginRound(); g.service.apply(a, "poison"); g.service.clock.cancelRound();
    g.service.advance("move"); assert.equal(a.stats.core.hp, 91); assert.equal(a.statusEffects[0].remainingTimeUnits, 1);
});
test("D4 chronological intensity, final baseline caps, zero fallback, equipment and HP/perception invariants", () => {
    const g = fixture(), a = g.member("a"), b = g.member("b");
    g.define("add", { maxStacks: 2, reapply: "stack", modifiers: [{ kind: "core", stat: "strength", operation: "add", value: 10 }] });
    g.define("double", { modifiers: [{ kind: "core", stat: "strength", operation: "multiply", value: 2 }] });
    g.service.apply(a, "add"); g.service.apply(a, "double"); g.service.apply(b, "double"); g.service.apply(b, "add");
    assert.equal(a.getEffectiveCoreStat("strength"), 60); assert.equal(b.getEffectiveCoreStat("strength"), 50);
    g.service.apply(a, "add"); assert.equal(a.getEffectiveCoreStat("strength"), 80);
    g.world.statusRules.coreStatCaps.strength = { multiplierMax: 3 }; assert.equal(a.getEffectiveCoreStat("strength"), 60);
    g.service.remove(a, "add"); assert.equal(a.getEffectiveCoreStat("strength"), 40);
    a.stats.core.strength = 0; g.service.apply(a, "add"); g.world.statusRules.coreStatCaps.strength.zeroMaximum = 7; assert.equal(a.getEffectiveCoreStat("strength"), 7);
    assert.equal(a.stats.core.strength, 0);
    g.define("blind", { modifiers: [{ kind: "trait", stat: "sightRange", operation: "multiply", value: 0.25 }, { kind: "core", stat: "maxHp", operation: "multiply", value: 0.5 }] });
    g.service.apply(a, "blind"); assert.equal(a.getEffectiveTrait("sightRange"), 2); assert.equal(a.stats.core.hp, 50);
    assert.equal(a.adjustBaseCoreStat("maxHp", -20), true); assert.equal(a.getEffectiveCoreStat("maxHp"), 40); assert.equal(a.stats.core.hp, 40);
});
test("D5 retaliation is chronological, finite, based on actual HP lost and renewed per independent exchange", () => {
    const g = fixture(), a = g.member("a"), b = g.member("b");
    g.define("reflect", { effects: [{ event: "afterDamage", type: "retaliate", ratio: 0.5 }] });
    const reactions = [];
    g.service.dispatchScript = (d, s, event, detail) => reactions.push({ owner: detail.owner, event, exchangeId: detail.exchangeId, lost: detail.actualHpLost });
    g.service.apply(a, "reflect"); g.service.apply(b, "reflect");
    const hit = g.service.resolve({ actor: a, target: b, amount: 20 });
    assert.equal(hit.actualHpLost, 20); assert.equal(a.stats.core.hp, 90); assert.equal(b.stats.core.hp, 75);
    assert.deepEqual(reactions, [
        { owner: b, event: "afterDamage", exchangeId: hit.exchangeId, lost: 20 },
        { owner: a, event: "afterDamage", exchangeId: hit.exchangeId, lost: 10 },
    ]);
    assert.equal(g.service.exchange, null);
    const nextHit = g.service.resolve({ actor: a, target: b, amount: 20 }); assert.equal(a.stats.core.hp, 80); assert.equal(b.stats.core.hp, 50);
    assert.notEqual(nextHit.exchangeId, hit.exchangeId);
    assert.deepEqual(reactions.slice(2), [
        { owner: b, event: "afterDamage", exchangeId: nextHit.exchangeId, lost: 20 },
        { owner: a, event: "afterDamage", exchangeId: nextHit.exchangeId, lost: 10 },
    ]);
    assert.equal(g.events.includes("STATUS_REACTION_BUDGET"), false);
    assert.equal(g.service.exchange, null);
});

test("one status can shield beforeDamage and retaliate afterDamage once each per exchange", () => {
    const g = fixture(), a = g.member("a"), b = g.member("b");
    g.define("shieldReflect", { effects: [
        { event: "beforeDamage", type: "adjustDamage", amount: -5 },
        { event: "afterDamage", type: "retaliate", ratio: 0.5 },
    ], scripts: { events: { afterDamage: { source: "print 1" } } } });
    g.service.apply(b, "shieldReflect");
    for (let hitNumber = 1; hitNumber <= 2; hitNumber++) {
        const hit = g.service.resolve({ actor: a, target: b, amount: 20 });
        assert.equal(hit.calculatedDamage, 15); assert.equal(hit.actualHpLost, 15);
        assert.equal(a.stats.core.hp, 100 - 7 * hitNumber);
        assert.equal(b.stats.core.hp, 100 - 15 * hitNumber);
        assert.equal(g.service.exchange, null);
    }
    assert.deepEqual(g.events, [
        ["shieldReflect", "beforeDamage"], ["shieldReflect", "afterDamage"],
        ["shieldReflect", "beforeDamage"], ["shieldReflect", "afterDamage"],
    ]);
});

test("fatal afterDamage and memberDeath on one status retain independent dead-owner eligibility", () => {
    for (const activeWhileDead of [true, false]) {
        const g = fixture(), a = g.member("a"), b = g.member("b", 5);
        g.define("death", { persistence: { throughDeath: true, activeWhileDead }, scripts: { events: {
            afterDamage: { source: "print 1" }, memberDeath: { source: "print 2" },
        } } });
        g.service.apply(b, "death"); const instance = g.service.get(b, "death");
        const hit = g.service.resolve({ actor: a, target: b, amount: 20 });
        assert.equal(hit.actualHpLost, 5); assert.equal(hit.targetWasDefeated, true);
        assert.equal(b.stats.core.hp, 0); assert.equal(a.stats.core.hp, 100);
        assert.equal(g.service.get(b, "death"), instance);
        const expected = activeWhileDead ? [["death", "afterDamage"], ["death", "memberDeath"]] : [["death", "memberDeath"]];
        assert.deepEqual(g.events, expected);
        assert.equal(g.service.resolve({ actor: a, target: b, amount: 20 }), false);
        assert.deepEqual(g.events, expected); assert.equal(g.service.exchange, null);
    }
});

test("expiration and removal still invalidate a later distinct handler in the same exchange", () => {
    for (const retireAt of ["beforeDamage", "afterDamage"]) {
        const g = fixture(), a = g.member("a"), b = g.member("b", 5);
        g.define("once", { duration: { activations: 1 }, persistence: { throughDeath: true, activeWhileDead: true }, scripts: { events: {
            ...(retireAt === "beforeDamage" ? { beforeDamage: { source: "print 0" } } : {}),
            afterDamage: { source: "print 1" }, memberDeath: { source: "print 2" },
            onExpire: { source: "print 3" }, onRemove: { source: "print 4" },
        } } });
        g.service.apply(b, "once");
        g.service.resolve({ actor: a, target: b, amount: 20 });
        assert.deepEqual(g.events, [["once", retireAt], ["once", "onExpire"]]);
        assert.equal(g.service.get(b, "once"), null);
        assert.equal(g.service.remove(b, "once"), false);
        assert.equal(g.service.exchange, null);
    }
    const g = fixture(), a = g.member("a"), b = g.member("b");
    g.define("removed", { scripts: { events: { beforeDamage: { source: "print 0" }, afterDamage: { source: "print 1" }, onRemove: { source: "print 2" } } } });
    g.service.apply(b, "removed");
    const dispatch = g.service.dispatchScript;
    g.service.dispatchScript = (...args) => { dispatch(...args); if (args[2] === "beforeDamage") g.service.remove(b, "removed"); };
    g.service.resolve({ actor: a, target: b, amount: 20 });
    assert.deepEqual(g.events, [["removed", "beforeDamage"], ["removed", "onRemove"]]);
    assert.equal(b.stats.core.hp, 80); assert.equal(g.service.exchange, null);
});
module.exports = { fixture };

test("time/activation exhaustion fires onExpire once; scope/death policies and queued invalidation are independent", () => {
    const g = fixture(), a = g.member("a"), b = g.member("b");
    g.define("once", { duration: { timeUnits: 5, activations: 1 }, effects: [{ event: "afterDamage", type: "retaliate", ratio: 0.5 }], scripts: { events: { onExpire: { source: 'print "expired"' } } } });
    g.service.apply(b, "once"); g.service.resolve({ actor: a, target: b, amount: 10 });
    assert.equal(b.statusEffects.length, 0); assert.equal(a.stats.core.hp, 95);
    assert.equal(g.events.filter(e => e[0] === "once" && e[1] === "onExpire").length, 1);
    g.service.advance("wait"); assert.equal(g.events.filter(e => e[1] === "onExpire").length, 1);
    g.define("battle", { duration: { activations: 1 }, effects: [{ event: "afterDamage", type: "retaliate", amount: 9, battleOnly: true }] });
    g.service.apply(b, "battle"); g.service.resolve({ actor: a, target: b, amount: 1 }); assert.equal(b.statusEffects[0].remainingActivations, 1);
});

test("death subscriptions fire despite inactive ordinary reactions, and removed/replaced owners never target a new incarnation", () => {
    const g = fixture(), a = g.member("a"), b = g.member("b", 5);
    g.define("death", { persistence: { throughDeath: true, activeWhileDead: false }, effects: [{ event: "memberDeath", type: "damage", amount: 1 }], scripts: { events: { memberDeath: { source: "print 1" } } } });
    g.define("plain", { persistence: { throughDeath: false } });
    g.service.apply(b, "death"); g.service.apply(b, "plain");
    g.service.resolve({ actor: a, target: b, amount: 20 });
    assert.equal(g.events.filter(e => e[0] === "death" && e[1] === "memberDeath").length, 1);
    assert.equal(g.service.get(b, "plain"), null); assert.equal(g.service.get(b, "death").stacks, 1);
    const oldKey = a.statusOwnerKey; g.service.detach(a); const replacement = g.member("a");
    assert.notEqual(replacement.statusOwnerKey, oldKey); assert.equal(g.service.apply(a, "plain"), false);
    const snapshot = structuredClone(b.statusEffects); g.service.boundary("revival", [b]); assert.deepEqual(b.statusEffects, snapshot);
});

test("reaction order revalidates later subscribers, beforeDamage scales stacks, and budgets diagnose without stranding", () => {
    const g = fixture(), a = g.member("a"), b = g.member("b");
    g.define("first", { scripts: { events: { afterDamage: { source: "print 1" } } } });
    g.define("later", { effects: [{ event: "afterDamage", type: "retaliate", amount: 9 }] });
    g.service.apply(b, "first"); g.service.apply(b, "later");
    const observed = [];
    g.service.dispatchScript = (d, s, event) => { observed.push([d.id, event]); if (d.id === "first") g.service.remove(b, "later"); };
    g.service.resolve({ actor: a, target: b, amount: 10 });
    assert.deepEqual(observed, [["first", "afterDamage"]]); assert.equal(a.stats.core.hp, 100);
    g.define("shield", { maxStacks: 2, reapply: "stack", effects: [{ event: "beforeDamage", type: "adjustDamage", amount: -2 }] });
    g.service.apply(b, "shield"); g.service.apply(b, "shield");
    assert.equal(g.service.resolve({ actor: a, target: b, amount: 10 }).actualHpLost, 6);
    g.service.dispatchScript = () => { throw new Error("Broken mechanics handler"); };
    assert.equal(g.service.resolve({ actor: a, target: b, amount: 10 }).actualHpLost, 6);
    assert.equal(g.events.includes("STATUS_HANDLER"), true); assert.equal(g.service.exchange, null);
    g.service.maximumReactions = 0; g.service.resolve({ actor: a, target: b, amount: 1 });
    assert.equal(g.events.includes("STATUS_REACTION_BUDGET"), true); assert.equal(g.service.exchange, null);
});

test("application anchors are phase-independent within a round and snapshot the entire periodic transaction", () => {
    const g = fixture(), a = g.member("a"), b = g.member("b");
    g.define("timed", { duration: { timeUnits: 2 } });
    g.service.clock.beginRound(); g.service.apply(a, "timed"); g.service.clock.nextSequence(); g.service.apply(b, "timed");
    g.service.advance("round"); assert.deepEqual([a, b].map(m => m.statusEffects[0].remainingTimeUnits), [2, 2]);
    g.service.clock.beginRound(); g.service.advance("round"); assert.deepEqual([a, b].map(m => m.statusEffects[0].remainingTimeUnits), [1, 1]);
    const c = g.member("c");
    g.define("spread", { scripts: { events: { timeTick: { source: "print 1" } } } });
    g.service.apply(a, "spread");
    g.service.dispatchScript = d => { if (d.id === "spread") g.service.apply(c, "timed"); };
    g.service.advance("wait"); assert.equal(c.statusEffects[0].remainingTimeUnits, 2);
});

test("numeric overflow, negative debuffs, equipment changes and explicit boolean precedence stay finite", () => {
    const g = fixture(), a = g.member("a");
    g.define("huge", { maxStacks: 3, reapply: "stack", modifiers: [{ kind: "core", stat: "strength", operation: "multiply", value: Number.MAX_SAFE_INTEGER }] });
    for (let i = 0; i < 3; i++) g.service.apply(a, "huge"); assert.equal(a.getEffectiveCoreStat("strength"), Number.MAX_SAFE_INTEGER);
    g.service.remove(a, "huge");
    g.define("minus", { modifiers: [{ kind: "core", stat: "strength", operation: "add", value: -100 }] }); g.service.apply(a, "minus"); assert.equal(a.getEffectiveCoreStat("strength"), 0);
    g.service.remove(a, "minus");
    global.WEAPONS.test = { coreStatModifiers: { strength: 10 } }; a.equipped.weapon = "test";
    g.define("twice", { modifiers: [{ kind: "core", stat: "strength", operation: "multiply", value: 2 }, { kind: "trait", stat: "canRun", operation: "override", value: false }] });
    g.service.apply(a, "twice"); assert.equal(a.getEffectiveCoreStat("strength"), 60); assert.equal(g.service.actionAllowed(a, "run"), false);
    a.equipped.weapon = null; g.service.changed(a); assert.equal(a.getEffectiveCoreStat("strength"), 40);
    g.define("allowed", { modifiers: [{ kind: "trait", stat: "canRun", operation: "override", value: true }] }); g.service.apply(a, "allowed"); assert.equal(a.getEffectiveTrait("canRun"), true);
    delete global.WEAPONS.test;
    const b = g.member("b"); b.stats.core.strength = 100;
    g.define("linear", { maxStacks: 2, reapply: "stack", modifiers: [{ kind: "core", stat: "strength", operation: "multiply", value: 1.5 }] });
    g.service.apply(b, "linear"); g.service.apply(b, "linear"); assert.equal(b.getEffectiveCoreStat("strength"), 200);
    g.service.remove(b, "linear");
    g.define("compound", { maxStacks: 2, reapply: "stack", modifiers: [{ kind: "core", stat: "strength", operation: "multiply", value: 1.5, stackScaling: "compound" }] });
    g.service.apply(b, "compound"); g.service.apply(b, "compound"); assert.equal(b.getEffectiveCoreStat("strength"), 225);
});

test("beforeDamage queues authored HP effects in the same exchange and exposes complete causal facts", () => {
    const g = fixture(), owner = g.member("owner"), attacker = g.member("attacker");
    owner.stats.core.hp = 50;
    g.define("shield", { duration: { activations: 1 }, effects: [
        { event: "beforeDamage", type: "adjustDamage", amount: -5 },
        { event: "beforeDamage", type: "heal", amount: 3 },
        { event: "beforeDamage", type: "damage", amount: 2 },
    ] });
    const facts = [];
    g.service.dispatchScript = (d, s, event, detail) => { if (event === "beforeDamage") facts.push(detail); };
    g.service.apply(owner, "shield", attacker);
    const result = g.service.resolve({ actor: attacker, target: owner, amount: 20 });
    assert.equal(result.actualHpLost, 15);
    assert.equal(owner.stats.core.hp, 36);
    assert.equal(owner.statusEffects.length, 0);
    assert.equal(facts.length, 1);
    assert.equal(facts[0].statusId, "shield");
    assert.equal(facts[0].source, attacker);
    assert.equal(facts[0].tick, 0);
    assert.equal(facts[0].exchangeId, result.exchangeId);
    assert.equal(facts[0].parentEventId, result.eventId);
    assert.equal(g.service.exchange, null);
});
