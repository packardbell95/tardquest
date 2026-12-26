"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

global.WEAPONS = {};
global.ARMOR = {};
global.RINGS = {};
const MapEntityDefinitionRepository = require(
    "../../../scripts/engine/Entities/Map/MapEntityDefinitionRepository.js"
);

test("authored definitions create player entity bootstrap data", () => {
    const world = {
        getItemDefinition: id => id === "ration" ? { id } : null,
        getWeaponDefinition: () => null,
        getArmorDefinition: () => null,
        getRingDefinition: () => null,
    };
    const entity = MapEntityDefinitionRepository.create({
        id: "hero",
        name: "Hero Entity",
        tags: ["player", "player", "friendly"],
        spriteIds: ["hero", "hero"],
        maxPartyMembers: 5,
        inventory: {
            bitcoins: 8,
            items: { ration: 2, missing: 4, zero: 0 },
            weapons: { missing: 1 },
        },
    }, world);

    assert.equal(entity.type, "hero");
    assert.equal(entity.name, "Hero Entity");
    assert.deepEqual(entity.tags, ["player", "friendly"]);
    assert.deepEqual(entity.spriteIds, ["hero"]);
    assert.equal(entity.maxPartyMembers, 5);
    assert.equal(entity.persuasion, undefined);
    assert.deepEqual(entity.inventory.contents, {
        bitcoins: 8,
        items: { ration: 2 },
        weapons: {},
        armor: {},
        rings: {},
    });
});

test("player reconfiguration preserves stable runtime type", () => {
    const entity = MapEntityDefinitionRepository.create({
        id: "player",
        inventory: { items: { old: 1 } },
    });
    MapEntityDefinitionRepository.apply(entity, {
        id: "customPlayer",
        name: "Custom Player",
        inventory: { items: { next: 2 } },
    }, null, { preserveType: true });

    assert.equal(entity.type, "player");
    assert.equal(entity.name, "Custom Player");
    assert.deepEqual(entity.inventory.contents.items, { next: 2 });
});

test("authored map characters remain available to minimap renderers", () => {
    const entity = MapEntityDefinitionRepository.create({
        id: "exit",
        name: "Exit",
        mapCharacter: "E",
    });

    assert.equal(entity.mapCharacter, "E");
    assert.equal(entity.getDisplayCharacter(), "E");
});

test("experience rewards can be limited to defeated battle members", () => {
    const entity = MapEntityDefinitionRepository.create({ id: "enemies" });
    const joined = {
        rewards: { exp: { base: 100, levelMultiplier: 1 } },
        stats: { progression: { level: 1 } },
    };
    const defeated = {
        rewards: { exp: { base: 20, levelMultiplier: 1.5 } },
        stats: { progression: { level: 2 } },
    };
    entity.party = [joined, defeated];

    assert.equal(entity.getExpReward(), 160);
    assert.equal(entity.getExpReward([defeated]), 60);
});
