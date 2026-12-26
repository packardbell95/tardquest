"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const movementFixture = require("../../helpers/movementFixture.cjs");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const BAStardCodeEditor = require("../../../scripts/editor/BAStardCodeEditor.js");

function fixture(events = {}) {
    const game = movementFixture({
        events: { touch: 'begin quest "farm-moles"', ...events },
    });
    game.world.setQuestDefinition({
        id: "farm-moles",
        title: "Mole Menace",
        description: "Kill the moles.",
        initialProperties: { "moles-killed": 0, rewarded: false },
    });
    game.world.setQuestDefinition({
        id: "village-moles",
        title: "Village Moles",
        description: "Kill more moles.",
        initialProperties: { "moles-killed": 0 },
    });
    const QuestManager = require("node:vm").runInContext(
        "QuestManager", game.context);
    game.quests = new QuestManager({
        getWorld: () => game.world,
    });
    game.bridge.setQuestManager(game.quests);
    game.bridge.apply(game.world, game.map, game.player, true);
    game.entity = game.map.entities.find(entity =>
        entity.placementId === game.placement.id);
    return game;
}

function dispatch(game, source) {
    const existing = game.entity.scriptProgram;
    game.entity.scriptProgram = game.BAStard.compile({
        handlers: { touch: source },
    });
    try {
        return game.bridge.dispatch(game.entity.scriptOwner,
            game.entity, "touch", game.map, game.player);
    } finally {
        game.entity.scriptProgram = existing;
    }
}

test("quest query grammar and commands compile in natural-language order", () => {
    const examples = [
        'begin quest "farm-moles"',
        'complete quest "farm-moles"',
        'fail quest "farm-moles"',
        'return quest "farm-moles" is active',
        'return quest "farm-moles" is completed',
        'return quest "farm-moles" is failed',
        'return quest "farm-moles" has started',
        'return quest "farm-moles" is not started',
        'return quest "farm-moles" property "moles-killed"',
        'set quest "farm-moles" property "rewarded" to true',
        'increment quest "farm-moles" property "moles-killed" by 1',
        'decrement quest "farm-moles" property "moles-killed"',
        'if quest "farm-moles" property "moles-killed" is at least 20 ' +
            'then complete quest "farm-moles" end',
    ];
    for (const source of examples) {
        assert.deepEqual(BAStard.diagnose({ handlers: { touch: source } }),
            [], source);
    }
});

test("BAStard begins quests with the executing entity as origin", () => {
    const game = fixture();
    const changes = [];
    game.quests.subscribe(event => changes.push(event.type));
    const first = dispatch(game, 'begin quest "farm-moles" into changed return changed');
    assert.equal(first.value, true, JSON.stringify(game.output));
    assert.equal(dispatch(game, 'begin quest "farm-moles" into changed return changed').value, false);
    assert.equal(game.quests.getStatus("farm-moles"), "active");
    assert.deepEqual(changes, ["started"]);
    const origin = game.quests.getState("farm-moles").origin;
    assert.equal(origin.entityId, game.entity.placementId);
    assert.equal(origin.mapId, game.map.id);
    assert.equal(origin.regionId, game.map.regionId);
    assert.equal(origin.x, game.entity.x);
    assert.equal(origin.y, game.entity.y);
});

test("two overlapping quests maintain isolated counters through BAStard", () => {
    const game = fixture();
    dispatch(game, 'begin quest "farm-moles"');
    dispatch(game, 'begin quest "village-moles"');
    const source = 'if quest "farm-moles" is active then ' +
        'increment quest "farm-moles" property "moles-killed" by 1 ' +
        'end ' +
        'if quest "village-moles" is active then ' +
        'increment quest "village-moles" property "moles-killed" by 1 ' +
        'end';
    for (let i = 0; i < 20; ++i) {
        dispatch(game, source);
    }
    assert.equal(game.quests.getProperty("farm-moles", "moles-killed"), 20);
    assert.equal(game.quests.getProperty("village-moles", "moles-killed"), 20);
    assert.equal(dispatch(game,
        'if quest "farm-moles" property "moles-killed" is at least 20 ' +
        'then complete quest "farm-moles" end').value, false);
    assert.equal(game.quests.getStatus("farm-moles"), "completed");
    assert.equal(game.quests.getStatus("village-moles"), "active");
    dispatch(game, 'set quest "farm-moles" property "rewarded" to true');
    assert.equal(game.quests.getProperty("farm-moles", "rewarded"), true);
    assert.equal(dispatch(game,
        'return quest "farm-moles" is completed').value, true);
    assert.equal(dispatch(game,
        'return quest "farm-moles" has started').value, true);
    assert.equal(dispatch(game,
        'return quest "farm-moles" is failed').value, false);
    assert.equal(dispatch(game,
        'return quest "village-moles" property "moles-killed"').value, 20);
    dispatch(game, 'fail quest "village-moles"');
    assert.equal(game.quests.getStatus("village-moles"), "failed");
});

test("failed and missing quest writes are safe, and counters stay finite", () => {
    const game = fixture();
    assert.equal(dispatch(game, 'return quest "missing" is active').value,
        false);
    assert.equal(dispatch(game,
        'return quest "farm-moles" is not started').value, true);
    assert.equal(dispatch(game,
        'increment quest "farm-moles" property "moles-killed" by 1 ' +
        'into changed return changed').value, false);
    dispatch(game, 'begin quest "farm-moles"');
    assert.equal(dispatch(game,
        'set quest "farm-moles" property "rewarded" to true ' +
        'into changed return changed').value, true);
    assert.equal(dispatch(game,
        'decrement quest "farm-moles" property "moles-killed" by 2 ' +
        'into changed return changed').value, true);
    assert.equal(game.quests.getProperty("farm-moles", "moles-killed"), -2);
    assert.equal(game.quests.incrementProperty("farm-moles", "rewarded", 1),
        false);
    assert.equal(game.quests.incrementProperty("farm-moles", "moles-killed",
        Infinity), false);
    assert.equal(dispatch(game,
        'set quest "farm-moles" property "__proto__" to 1 ' +
        'into changed return changed').value, false);
});

test("quest ID and quest-property completion detect quoted slots", () => {
    const registry = BAStard.helperRegistry;
    assert.equal(BAStardCodeEditor.resourceContext(
        'begin quest "far', 16, registry)?.kind, "quest");
    const source = 'if quest "farm-moles" property "mol';
    const result = BAStardCodeEditor.resourceContext(source,
        source.length, registry);
    assert.equal(result?.kind, "questProperty");
    assert.equal(result?.details.questId, "farm-moles");
});

test("editor completions offer quest IDs and their own property IDs", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const vm = require("node:vm");
    const root = path.resolve(__dirname, "../../..");
    const context = vm.createContext({ console, structuredClone });
    for (const filename of [
        "scripts/engine/Scripting/BAStard.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Scripting/BAStardProgramCache.js",
        "scripts/CorridorTagger.js", "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
        "scripts/engine/Entities/Party/PartyMemberVoice.js",
        "scripts/engine/Entities/Party/PartyMemberMoves.js",
        "scripts/engine/StatusEffectDefinitions.js",
        "scripts/SpriteDefinitionSchema.js",
        "scripts/QuestDefinitionSchema.js", "scripts/BattlePresentationSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
        "scripts/editor/Editor.js",
        "scripts/editor/EditorEntityScripts.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    const editor = vm.runInContext("Editor", context);
    const world = vm.runInContext("World", context);
    world.clear();
    editor.world = world;
    world.setQuestDefinition({
        id: "farm-moles", title: "Moles", description: "Moles",
        initialProperties: { "moles-killed": 0, rewarded: false },
    });
    world.setQuestDefinition({
        id: "second-quest", title: "Other", description: "Other",
        initialProperties: { other: 0 },
    });
    const ids = editor.getBAStardResourceCompletions({
        kind: "quest",
    });
    assert.deepEqual([...ids.map(entry => entry.id)],
        ["farm-moles", "second-quest"]);
    const properties = editor.getBAStardResourceCompletions({
        kind: "questProperty", details: { questId: "farm-moles" },
    });
    assert.deepEqual([...properties.map(entry => entry.id)].sort(),
        ["moles-killed", "rewarded"]);
    assert.equal(editor.getBAStardResourceCompletions({
        kind: "questProperty", details: { questId: "missing" },
    }).length, 0);
});

test("grammar completion suggests status and property clauses", () => {
    const registry = BAStard.helperRegistry;
    const source = 'quest "farm-moles" ';
    assert.deepEqual(BAStardCodeEditor.grammarContext(
        source, source.length, registry).keywords.sort(),
        ["has", "is", "property"]);
    const state = 'quest "farm-moles" is ';
    assert.deepEqual(BAStardCodeEditor.grammarContext(state,
        state.length, registry).keywords.sort(),
        ["active", "completed", "failed", "not"]);
});

test("world sessions bind their quest manager to BAStard automatically", () => {
    const Session = require("../../../scripts/TardQuestWorldSession.js");
    const manager = { begin() {}, getStatus() {} };
    let bound = null;
    const scriptBridge = {
        apply() {},
        setQuestManager(value) {
            bound = value;
        },
    };
    const session = new Session({
        world: { fromData() {} },
        player: { x: 1, y: 2 },
        questManager: manager,
        scriptBridge,
        saveRepository: {},
        stateCoordinator: {},
        savePolicy: {},
        saveSlots: {},
    });
    assert.equal(session.questManager, manager);
    assert.equal(bound, manager);
});
