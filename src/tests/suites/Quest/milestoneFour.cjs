"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const fixture = require("../../helpers/movementFixture.cjs");
const ZipArchive = require("../../../scripts/TardQuestZipArchive.js");
const WorldPackage = require("../../../scripts/TardQuestWorldPackage.js");
const QuestJournal = require("../../../scripts/game/QuestJournal.js");

const demoPath = path.resolve(
    __dirname, "../../../examples/quest-milestone-4-demo.tqworld"
);

async function loadDemo() {
    const buffer = fs.readFileSync(demoPath);
    const zip = await ZipArchive.open(new Blob([buffer]));
    return JSON.parse(await zip.text("world.json"));
}

function dispatch(game, map, eventName, placementId) {
    const entity = map.entities.find(candidate =>
        candidate.placementId === placementId
    );
    assert.ok(entity, `Missing demo entity: ${placementId}`);
    return game.bridge.dispatch(
        entity.scriptOwner, entity, eventName, map, game.player
    );
}

test("demo World loads with all three quests and valid BAStard sources",
    async () => {
        const game = fixture();
        const data = await loadDemo();
        assert.equal(game.world.fromData(data), true);
        assert.deepEqual(
            Array.from(game.world.getQuestDefinitions(), entry => entry.id),
            ["eat-the-bagel", "farm-moles", "village-moles"]
        );
        for (const entry of game.world.getScriptOwners()) {
            const compiled = game.world.getScriptProgram(entry.owner);
            assert.equal(compiled.diagnostics.length, 0,
                JSON.stringify(compiled.diagnostics));
        }
        assert.equal(
            game.world.getMap("map-1").entityPlacements.length, 11
        );
        const source = new Blob([fs.readFileSync(demoPath)]);
        const packaged = await WorldPackage.open(source);
        try {
            assert.equal(packaged.worldData.name, "Bagels and Mole Trouble");
            assert.equal(Object.keys(packaged.worldData.textureDefinitions)
                .length, Object.keys(data.textureDefinitions).length);
        } finally {
            packaged.assetStore.dispose?.();
        }
    }
);

test("defeating moles completes two quests at independent thresholds",
    async () => {
        const game = fixture();
        const data = await loadDemo();
        assert.equal(game.world.fromData(data), true);
        const map = game.world.getMap("map-1");
        const Manager = vm.runInContext("QuestManager", game.context);
        const manager = new Manager({getWorld: () => game.world});
        game.bridge.setQuestManager(manager);
        game.bridge.apply(game.world, map, game.player, true);
        const updates = [];
        manager.subscribe(event => updates.push(event));
        dispatch(game, map, "touch", "farmer-quest-giver");
        dispatch(game, map, "touch", "warden-quest-giver");
        assert.equal(manager.getStatus("farm-moles"), "active");
        assert.equal(manager.getStatus("village-moles"), "active");
        assert.equal(manager.getState("farm-moles").origin.entityId,
            "farmer-quest-giver");
        assert.equal(manager.getState("village-moles").origin.entityId,
            "warden-quest-giver");
        for (let i = 1; i <= 5; ++i) {
            dispatch(game, map, "defeat", `mole-${i}`);
            assert.equal(manager.getProperty("farm-moles", "moles-killed"),
                Math.min(i, 3));
            assert.equal(manager.getProperty("village-moles", "moles-killed"),
                i);
        }
        assert.equal(manager.getStatus("farm-moles"), "completed");
        assert.equal(manager.getStatus("village-moles"), "completed");
        assert.equal(manager.getStatus("eat-the-bagel"), "notStarted");
        assert.equal(updates.filter(event =>
            event.type === "completed" && event.questId === "farm-moles"
        ).length, 1);
        assert.equal(updates.filter(event =>
            event.type === "completed" && event.questId === "village-moles"
        ).length, 1);
        assert.equal(manager.setProperty("farm-moles", "rewarded", true),
            true);
        assert.equal(manager.setProperty("farm-moles", "rewarded", true),
            false);
        const savedState = manager.exportState();
        manager.restoreState(savedState);
        assert.equal(manager.getProperty("farm-moles", "rewarded"), true);
        assert.equal(manager.getProperty("village-moles", "moles-killed"), 5);
    }
);

test("journal displays current statuses and reacts to quest notifications",
    () => {
        const game = fixture();
        for (const quest of [
            {id: "moles", title: "Mole Trouble", description: "Stop moles",
                initialProperties: {count: 0}},
            {id: "bagel", title: "Bagel Quest", description: "Find a bagel",
                initialProperties: {}},
        ]) {
            assert.equal(game.world.setQuestDefinition(quest), true);
        }
        const Manager = vm.runInContext("QuestManager", game.context);
        const manager = new Manager({getWorld: () => game.world});
        const originalDocument = global.document;
        const originalMenu = global.menu;
        const button = {textContent: ""};
        let opened = null;
        let renders = 0;
        global.document = {
            getElementById: id => id === "questJournalButton" ? button : null,
        };
        global.menu = {
            open: definition => {opened = definition;},
            isOpen: () => Boolean(opened),
            isOpenInBreadcrumbs: id => Boolean(opened) &&
                id === "questJournal",
            render: () => {renders++;},
        };
        try {
            QuestJournal.connect(manager);
            assert.equal(button.textContent, "Quests");
            assert.equal(QuestJournal.open(), true);
            assert.equal(opened.id, "questJournal");
            assert.equal(opened.getOptions().length, 1);
            manager.begin("moles", {
                regionId: "field", mapId: "farm", entityId: "farmer",
                x: 5, y: 6,
            });
            assert.equal(button.textContent, "Quests (1)");
            assert.ok(renders > 0);
            assert.equal(opened.getOptions()[0].displayText, "Mole Trouble");
            assert.match(QuestJournal.formatDetails(
                QuestJournal.getEntries()[0]
            ), /Given by: farmer/);
            manager.setProperty("moles", "count", 2);
            assert.match(QuestJournal.formatDetails(
                QuestJournal.getEntries()[0]
            ), /count: 2/);
            manager.complete("moles");
            assert.equal(button.textContent, "Quests");
            assert.equal(opened.getOptions()[0].trailText, "Completed");
            manager.restoreState({});
            assert.equal(opened.getOptions().length, 1);
            assert.equal(button.textContent, "Quests");
        } finally {
            QuestJournal.connect(null);
            global.document = originalDocument;
            global.menu = originalMenu;
        }
    }
);
