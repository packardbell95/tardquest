"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

global.WEAPONS = {};
global.ARMOR = {};
global.RINGS = {};

const PartyMemberBuilder = require(
    "../../../scripts/engine/Entities/Party/PartyMemberBuilder.js"
);

const createMember = (overrides = {}) => PartyMemberBuilder("Hero", {
    core: {
        hp: 8, maxHp: 10, defense: 2, strength: 3, persuasion: 4,
        endurance: 5, speed: 6, luck: 7, ...overrides,
    },
    progression: { level: 1, experience: 0, totalExperience: 0 },
});

test("bounded base-stat adjustments are atomic and reconcile maximum HP", () => {
    const member = createMember();
    const changes = [];
    member.statEventHandlers.core.maxHp = (effective, base) =>
        changes.push(["maxHp", effective, base]);
    member.statEventHandlers.core.hp = (effective, base) =>
        changes.push(["hp", effective, base]);

    assert.equal(member.adjustBaseCoreStat("maxHp", -4), true);
    assert.equal(member.stats.core.maxHp, 6);
    assert.equal(member.stats.core.hp, 6);
    assert.deepEqual(changes, [["maxHp", 6, 6], ["hp", 6, 6]]);

    const before = structuredClone(member.stats.core);
    assert.equal(member.adjustBaseCoreStat("maxHp", -6), false);
    assert.equal(member.adjustBaseCoreStat("luck", -8), false);
    assert.equal(member.adjustBaseCoreStat("hp", 1), false);
    assert.equal(member.adjustBaseCoreStat("luck", Number.MAX_SAFE_INTEGER),
        false);
    assert.deepEqual(member.stats.core, before);
});

test("healing reports actual recovery and never revives dead members", () => {
    const member = createMember();
    let hpUpdates = 0;
    member.statEventHandlers.core.hp = () => ++hpUpdates;

    assert.equal(member.healCoreHp(5), 2);
    assert.equal(member.stats.core.hp, 10);
    assert.equal(member.healCoreHp(1), 0);
    assert.equal(member.healCoreHp(-1), 0);
    assert.equal(hpUpdates, 1);

    member.stats.core.hp = 0;
    assert.equal(member.healCoreHp(10), 0);
    assert.equal(member.stats.core.hp, 0);
});

test("effective maximum HP, including equipment, caps healing", () => {
    global.RINGS.vigor = { coreStatModifiers: { maxHp: 5 } };
    const member = createMember({ hp: 10 });
    member.equipped.ring.left = "vigor";
    assert.equal(member.healCoreHp(20), 5);
    assert.equal(member.stats.core.hp, 15);
    delete global.RINGS.vigor;
});
