"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

global.ITEMS = {};
global.WEAPONS = {};
global.ARMOR = {};
global.RINGS = {};
global.ItemEffectService = { effectType: () => false };
global.ItemUseCoordinator = {
    normalizePolicy: definition => definition.usePolicy ?? {
        contexts: [],
        actor: { role: "partyMember", living: true, canUseItems: true },
        target: { kind: "none", allegiance: "sameParty", allowSelf: true,
            living: true, wounded: false, required: false },
        consumption: "never",
        effectMode: "scripted",
    },
};

const Repository = require(
    "../../../scripts/InventoryDefinitionRepository.js"
);

test("matching IDs do not inherit behavior or metadata", () => {
    const definitions = Repository.createRuntimeDefinitions([{
        id: "brickOfC4",
        name: "Healing sandwich",
        icon: { src: "sandwich.png" },
    }], "item");

    assert.equal(definitions.brickOfC4.name, "Healing sandwich");
    assert.equal(definitions.brickOfC4.icon.src, "sandwich.png");
    assert.equal(definitions.brickOfC4.price, undefined);
    assert.equal(definitions.brickOfC4.use(), false);
    assert.equal(definitions.brickOfC4.usePolicy.effectMode, "scripted");
});

test("equipment definitions contain only authored fields and runtime hooks", () => {
    const definitions = Repository.createRuntimeDefinitions(
        [{ id: "ringOfStinky", price: 1 }], "ring");

    assert.equal(definitions.ringOfStinky.price, 1);
    assert.equal(definitions.ringOfStinky.coreStatModifiers, undefined);
    assert.equal(typeof definitions.ringOfStinky.afterEquip, "function");
    assert.equal(typeof definitions.ringOfStinky.afterRemove, "function");
});
