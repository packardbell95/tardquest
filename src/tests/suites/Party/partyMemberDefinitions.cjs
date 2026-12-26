"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

global.WEAPONS = {};
global.ARMOR = {};
global.RINGS = {};
const PartyMemberDefinitionRepository = require(
    "../../../scripts/engine/Entities/Party/PartyMemberDefinitionRepository.js"
);

test("authored definitions create complete runtime party members", () => {
    const member = PartyMemberDefinitionRepository.create({
        id: "hero",
        name: "Hero",
        battleSpriteId: "heroBattle",
        portraitId: "heroFace",
        portrait: { tint: "#abcdef", flipped: true },
        baseStats: { level: 3, maxHp: 24, strength: 7 },
        traits: { canUse: true, isPlayerCharacter: true },
        persuasion: { disposition: { reassurance: 0.6 } },
        voice: { pitch: 1, speed: 2, mouth: 3, throat: 4 },
        talkSlots: [],
        statPoints: 5,
        equipped: { weapon: "sword", armor: "coat",
            ring: { left: "ruby", right: null } },
    });

    assert.equal(member.type, "hero");
    assert.equal(member.name, "Hero");
    assert.equal(member.stats.core.hp, 24);
    assert.equal(member.stats.core.maxHp, 24);
    assert.equal(member.stats.core.strength, 7);
    assert.equal(member.stats.core.defense, 0);
    assert.equal(member.stats.progression.level, 3);
    assert.equal(member.traits.canUse, true);
    assert.equal(member.traits.canAttack, true);
    assert.deepEqual(member.persuasion, {
        disposition: { reassurance: 0.6 },
    });
    assert.deepEqual(member.portrait, {
        name: "heroFace", tint: "#abcdef", flipped: true,
    });
    assert.equal(member.statPoints, 5);
    assert.equal(member.equipped.weapon, "sword");
});

test("save restoration uses authored shells and supports unknown legacy types",
    () => {
        const world = {
            getPartyMemberDefinition: id => id === "dog"
                ? { id: "dog", name: "Dog", baseStats: { maxHp: 8 } }
                : null,
        };
        const authored = PartyMemberDefinitionRepository.createRestoreShell(
            { type: "dog", name: "Saved Dog", stats: {} }, world
        );
        const legacyStats = {
            core: { hp: 4, maxHp: 9 },
            progression: { level: 2, experience: 3 },
        };
        const legacy = PartyMemberDefinitionRepository.createRestoreShell(
            { type: "retiredFactoryType", name: "Legacy", stats: legacyStats },
            world
        );

        assert.equal(authored.type, "dog");
        assert.equal(authored.stats.core.maxHp, 8);
        assert.equal(legacy.name, "Legacy");
        assert.deepEqual(legacy.stats, legacyStats);
    });
