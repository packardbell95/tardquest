"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const QuestManager = require("../../../scripts/QuestManager.js");
const GameStateCoordinator = require("../../../scripts/GameStateCoordinator.js");

function fixture() {
    const definitions = {
        "farm-moles": {
            id: "farm-moles", title: "Moles", description: "Kill moles",
            initialProperties: { kills: 0 },
        },
    };
    const gameMap = {
        id: "farm", width: 4, height: 4,
        getCell: () => ({ isWall: false, isExplored: false }),
        inBounds: (x, y) => x >= 0 && x < 4 && y >= 0 && y < 4,
        restoreRuntimeCellOverrides: () => true,
    };
    const world = {
        id: "quest-test-world", maps: [gameMap],
        getMap: id => id === "farm" ? gameMap : null,
        getQuestDefinition: id => definitions[id] ?? null,
        getQuestDefinitions: () => Object.values(definitions),
    };
    const player = {
        x: 1, y: 1, direction: 0, isActive: true, isAlive: true,
        movementDisabled: false, target: null, targetReason: null,
        targetEntityId: null, alertLevel: 0, stunTurns: 0,
        stepsTakenOnCurrentFloor: 0, spriteIds: [], party: [],
        inventory: { contents: {
            bitcoins: 0, items: {}, weapons: {}, armor: {}, rings: {},
        } },
    };
    const manager = new QuestManager({ getWorld: () => world });
    const bridge = {
        exportGameplayState: () => ({ value: 1 }),
        validateGameplayState: () => {},
        restoreGameplayState: () => {},
        dispatchRestoredMapLoad: () => {},
    };
    const coordinator = new GameStateCoordinator({
        getWorld: () => world,
        getMap: () => gameMap,
        getPlayer: () => player,
        getScriptBridge: () => bridge,
        getQuestManager: () => manager,
        loadMap: async () => {},
        createPartyMember: () => null,
    });
    return { manager, coordinator };
}

test("game saves include independent quest state and restore it", async () => {
    const { manager, coordinator } = fixture();
    assert.equal(manager.begin("farm-moles", {
        regionId: "farmland", mapId: "farm", entityId: "farmer",
        x: 2, y: 2,
    }), true);
    manager.setProperty("farm-moles", "kills", 8);
    const save = coordinator.capture();
    assert.equal(save.quests["farm-moles"].properties.kills, 8);
    manager.setProperty("farm-moles", "kills", 12);
    await coordinator.restore(save);
    assert.equal(manager.getProperty("farm-moles", "kills"), 8);
    assert.equal(manager.getState("farm-moles").origin.entityId, "farmer");
});

test("invalid quest saves are rejected before mutating current state", async () => {
    const { manager, coordinator } = fixture();
    manager.begin("farm-moles");
    const save = coordinator.capture();
    save.quests["unknown-quest"] = {
        status: "completed", properties: {}, origin: null,
    };
    await assert.rejects(coordinator.restore(save), /Invalid saved quest/);
    assert.equal(manager.getStatus("farm-moles"), "active");
});
