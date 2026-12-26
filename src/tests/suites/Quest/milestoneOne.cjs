"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const createMovementFixture = require("../../helpers/movementFixture.cjs");

function fixture() {
    const { world, map, context } = createMovementFixture();
    const Manager = require("node:vm")
        .runInContext("QuestManager", context);
    const manager = new Manager({
        getWorld: () => world,
        getContext: () => ({
            regionId: map.regionId,
            mapId: map.id,
            entityId: "farmer-1",
            x: 3,
            y: 4,
        }),
    });
    return { world, map, manager };
}

function addQuests(world) {
    const quests = [
        { id: "farm-moles", title: "Moles", description: "Kill moles",
            initialProperties: { "moles-killed": 0, rewarded: false },
            scripts: { start: "", update: "", complete: "", fail: "" } },
        { id: "village-moles", title: "Village", description: "Kill moles",
            initialProperties: { "moles-killed": 0 }, scripts: {} },
    ];
    for (const quest of quests) {
        assert.equal(world.setQuestDefinition(quest), true);
    }
}

test("world quest definitions validate and survive serialization", () => {
    const { world } = fixture();
    addQuests(world);
    const definitions = world.getQuestDefinitions();
    assert.equal(definitions.length, 2);
    assert.equal(definitions[0].title, "Moles");
    definitions[0].initialProperties["moles-killed"] = 999;
    assert.equal(world.getQuestDefinition("farm-moles")
        .initialProperties["moles-killed"], 0);
    const data = world.toData();
    assert.equal(world.fromData(data), true);
    assert.equal(world.getQuestDefinition("village-moles").title, "Village");
    assert.equal(world.renameQuestDefinition("village-moles", "town-moles"), true);
    assert.equal(world.getQuestDefinition("town-moles").id, "town-moles");
    assert.equal(world.removeQuestDefinition("town-moles"), true);
    assert.equal(world.getQuestDefinition("town-moles"), null);
});

test("quest schema rejects invalid IDs, property values, and scripts", () => {
    const { world } = fixture();
    const source = {
        id: "farm-moles", title: "Moles", description: "Mole trouble",
        initialProperties: { "moles-killed": 0 }, scripts: {},
    };
    assert.equal(world.setQuestDefinition(source), true);
    assert.equal(world.setQuestDefinition({ ...source, id: "__proto__" }), false);
    assert.equal(world.setQuestDefinition({
        ...source, initialProperties: { other: Infinity },
    }), false);
    assert.equal(world.setQuestDefinition({
        ...source, scripts: { start: 3 },
    }), false);
    const data = world.toData();
    data.questDefinitions["farm-moles"].initialProperties.other = {};
    assert.equal(world.fromData(data), false);
});

test("overlapping quests retain independent properties and terminal states", () => {
    const { world, manager } = fixture();
    addQuests(world);
    assert.ok(manager);
    const changes = [];
    const unsubscribe = manager.subscribe(event => changes.push(event));
    assert.equal(manager.begin("farm-moles"), true);
    assert.equal(manager.begin("village-moles"), true);
    assert.equal(manager.begin("farm-moles"), false);
    assert.equal(manager.getState("farm-moles").origin.entityId, "farmer-1");
    assert.equal(manager.setProperty("farm-moles", "moles-killed", 12), true);
    assert.equal(manager.getProperty("village-moles", "moles-killed"), 0);
    assert.equal(manager.setProperty("village-moles", "moles-killed", 5), true);
    assert.equal(manager.complete("farm-moles"), true);
    assert.equal(manager.complete("farm-moles"), false);
    assert.equal(manager.fail("farm-moles"), false);
    assert.equal(manager.fail("village-moles"), true);
    assert.equal(manager.setProperty("farm-moles", "rewarded", true), true);
    assert.equal(manager.getStatus("farm-moles"), "completed");
    assert.equal(manager.getStatus("village-moles"), "failed");
    assert.deepEqual(changes.map(event => event.type), [
        "started", "started", "propertyChanged", "propertyChanged",
        "completed", "failed", "propertyChanged",
    ]);
    unsubscribe();
    manager.reset();
    assert.equal(changes.length, 7);
});

test("journal snapshots are read-only copies and restoration is atomic", () => {
    const { world, manager } = fixture();
    addQuests(world);
    manager.begin("farm-moles");
    manager.setProperty("farm-moles", "moles-killed", 7);
    const exported = manager.exportState();
    const seen = [];
    manager.subscribe(event => seen.push(event.type));
    const entries = manager.getJournalEntries();
    entries[0].properties["moles-killed"] = 999;
    assert.equal(manager.getProperty("farm-moles", "moles-killed"), 7);
    manager.begin("village-moles", { mapId: "other-map", x: 1, y: 2 });
    assert.throws(() => manager.restoreState({ ...exported,
        bogus: { status: "active", properties: {}, origin: null },
    }), /Invalid saved quest/);
    assert.equal(manager.getStatus("village-moles"), "active");
    manager.restoreState(exported);
    assert.equal(manager.getStatus("village-moles"), "notStarted");
    assert.equal(manager.getProperty("farm-moles", "moles-killed"), 7);
    assert.deepEqual(seen, ["started", "restored"]);
});

test("worlds created before quests still load with an empty collection", () => {
    const { world } = fixture();
    const data = world.toData();
    delete data.questDefinitions;
    assert.equal(world.fromData(data), true);
    assert.equal(world.getQuestDefinitions().length, 0);
});

test("subscriber exceptions never prevent a quest change", () => {
    const { world, manager } = fixture();
    addQuests(world);
    let observed = 0;
    manager.subscribe(() => {
        throw new Error("UI failed");
    });
    manager.subscribe(() => {
        observed++;
    });
    assert.equal(manager.begin("farm-moles"), true);
    assert.equal(manager.setProperty("farm-moles", "moles-killed", 1), true);
    assert.equal(observed, 2);
    assert.equal(manager.getProperty("farm-moles", "moles-killed"), 1);
});
