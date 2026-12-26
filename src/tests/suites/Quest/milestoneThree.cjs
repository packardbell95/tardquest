"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const movementFixture = require("../../helpers/movementFixture.cjs");

function fixture(definitions) {
    const game = movementFixture({ events: { touch: "" } });
    for (const definition of definitions) {
        assert.equal(game.world.setQuestDefinition(definition), true);
    }
    const QuestManager = require("node:vm").runInContext(
        "QuestManager", game.context
    );
    const manager = new QuestManager({ getWorld: () => game.world });
    game.bridge.setQuestManager(manager);
    game.bridge.apply(game.world, game.map, game.player, true);
    return { ...game, manager };
}

function execute(game, source) {
    const entity = game.map.entities.find(candidate =>
        candidate.placementId === game.placement.id
    );
    const prior = entity.scriptProgram;
    entity.scriptProgram = game.BAStard.compile({
        handlers: { touch: source },
    });
    try {
        return game.bridge.dispatch(
            entity.scriptOwner, entity, "touch", game.map, game.player
        );
    } finally {
        entity.scriptProgram = prior;
    }
}

function definition(id, scripts, properties = {}) {
    return {
        id,
        title: id,
        description: "Quest lifecycle test",
        initialProperties: properties,
        scripts,
    };
}

test("start executes once and automatic update completes the quest", () => {
    const game = fixture([
        definition("moles", {
            start: 'set quest "moles" property "started" to true',
            update: 'if quest "moles" property "count" is at least 2 ' +
                'then complete quest "moles" end',
            complete: 'set quest "moles" property "ended" to true',
        }, { count: 0, started: false, ended: false }),
    ]);
    const events = [];
    game.manager.subscribe(event => events.push(event.type));
    execute(game, 'begin quest "moles"');
    assert.equal(game.manager.getProperty("moles", "started"), true);
    assert.equal(game.manager.getStatus("moles"), "active");
    execute(game, 'increment quest "moles" property "count" by 1');
    assert.equal(game.manager.getStatus("moles"), "active");
    execute(game, 'increment quest "moles" property "count" by 1');
    assert.equal(game.manager.getStatus("moles"), "completed");
    assert.equal(game.manager.getProperty("moles", "ended"), true);
    assert.equal(execute(game, 'begin quest "moles" into changed ' +
        'return changed').value, false);
    assert.equal(events.filter(type => type === "started").length, 1);
    assert.equal(events.filter(type => type === "completed").length, 1);
});

test("two concurrent quests progress and complete independently", () => {
    const questIds = ["farm-moles", "village-moles"];
    const game = fixture(questIds.map((id, i) => definition(id, {
        update: `if quest "${id}" property "count" is at least ${i + 2} ` +
            `then complete quest "${id}" end`,
        complete: `set quest "${id}" property "done" to true`,
    }, { count: 0, done: false })));
    execute(game, questIds.map(id => `begin quest "${id}"`).join("\n"));
    const moleDefeat = questIds.map(id =>
        `if quest "${id}" is active then ` +
        `increment quest "${id}" property "count" end`
    ).join("\n");
    execute(game, moleDefeat);
    assert.equal(game.manager.getStatus("farm-moles"), "active");
    execute(game, moleDefeat);
    assert.equal(game.manager.getStatus("farm-moles"), "completed");
    assert.equal(game.manager.getStatus("village-moles"), "active");
    execute(game, moleDefeat);
    assert.equal(game.manager.getStatus("village-moles"), "completed");
    assert.equal(game.manager.getProperty("farm-moles", "count"), 2);
    assert.equal(game.manager.getProperty("village-moles", "count"), 3);
    for (const id of questIds) {
        assert.equal(game.manager.getProperty(id, "done"), true);
    }
});

test("failure runs once and terminal property changes do not update", () => {
    const game = fixture([
        definition("failed-run", {
            update: 'increment quest "failed-run" property "updates"',
            fail: 'set quest "failed-run" property "failedFlag" to true',
        }, { updates: 0, failedFlag: false, rewarded: false }),
    ]);
    execute(game, 'begin quest "failed-run"');
    execute(game, 'fail quest "failed-run"');
    assert.equal(game.manager.getProperty("failed-run", "failedFlag"), true);
    assert.equal(game.manager.getStatus("failed-run"), "failed");
    const updates = game.manager.getProperty("failed-run", "updates");
    execute(game, 'set quest "failed-run" property "rewarded" to true');
    assert.equal(game.manager.getProperty("failed-run", "updates"), updates);
    execute(game, 'fail quest "failed-run"');
    assert.equal(game.manager.getProperty("failed-run", "failedFlag"), true);
});

test("restoring quest state never replays lifecycle scripts", () => {
    const game = fixture([
        definition("restorable", {
            start: 'increment quest "restorable" property "starts"',
            update: 'if quest "restorable" property "count" is at least 5 ' +
                'then complete quest "restorable" end',
            complete: 'increment quest "restorable" property "ends"',
        }, { starts: 0, count: 0, ends: 0 }),
    ]);
    execute(game, 'begin quest "restorable"');
    assert.equal(game.manager.getProperty("restorable", "starts"), 1);
    const saved = game.manager.exportState();
    game.manager.restoreState(saved);
    assert.equal(game.manager.getProperty("restorable", "starts"), 1);
    assert.equal(game.manager.getProperty("restorable", "ends"), 0);
    execute(game, 'set quest "restorable" property "count" to 5');
    assert.equal(game.manager.getStatus("restorable"), "completed");
    assert.equal(game.manager.getProperty("restorable", "ends"), 1);
    game.manager.restoreState(game.manager.exportState());
    assert.equal(game.manager.getProperty("restorable", "ends"), 1);
});

test("self-updating quest handlers stop at the bounded update budget", () => {
    const game = fixture([
        definition("loop", {
            update: 'increment quest "loop" property "count"',
        }, { count: 0 }),
    ]);
    execute(game, 'begin quest "loop"');
    execute(game, 'increment quest "loop" property "count"');
    assert.equal(game.manager.getProperty("loop", "count"), 17);
    assert.ok(game.output.some(entry =>
        entry.code === "QUEST_UPDATE_LIMIT"
    ), JSON.stringify(game.output));
});

test("quest handlers can start other quests without reentrant execution", () => {
    const game = fixture([
        definition("first", {
            start: 'begin quest "second"',
        }),
        definition("second", {
            start: 'set quest "second" property "started" to true',
        }, { started: false }),
    ]);
    const events = [];
    game.manager.subscribe(event => events.push(event.type + ":" +
        event.questId));
    execute(game, 'begin quest "first"');
    assert.equal(game.manager.getStatus("first"), "active");
    assert.equal(game.manager.getStatus("second"), "active");
    assert.equal(game.manager.getProperty("second", "started"), true);
    assert.deepEqual(events.slice(0, 2), ["started:first", "started:second"]);
});

test("restoration leaves saved progress unchanged", () => {
    const game = fixture([
        definition("restore-boundary", {
            start: 'increment quest "restore-boundary" property "starts"',
            update: 'if quest "restore-boundary" property "count" is at least 10 ' +
                'then complete quest "restore-boundary" end',
        }, { starts: 0, updates: 0, count: 0 }),
    ]);
    game.manager.begin("restore-boundary");
    const prior = game.manager.exportState();
    game.manager.restoreState(prior);
    assert.equal(game.manager.getProperty("restore-boundary", "starts"), 1);
    assert.equal(game.manager.getProperty("restore-boundary", "updates"), 0);
});

test("a faulty quest handler reports diagnostics without undoing its state", () => {
    const game = fixture([
        definition("broken", { start: 'if' }),
    ]);
    execute(game, 'begin quest "broken"');
    assert.equal(game.manager.getStatus("broken"), "active");
    assert.ok(game.output.some(entry => entry.level === "error"));
});

test("direct quest service changes also drive lifecycle handlers", () => {
    const game = fixture([
        definition("direct", {
            start: 'set quest "direct" property "started" to true',
            update: 'if quest "direct" property "count" is at least 3 ' +
                'then complete quest "direct" end',
            complete: 'set quest "direct" property "done" to true',
        }, { started: false, count: 0, done: false }),
    ]);
    assert.equal(game.manager.begin("direct"), true);
    assert.equal(game.manager.getProperty("direct", "started"), true);
    assert.equal(game.manager.setProperty("direct", "count", 3), true);
    assert.equal(game.manager.getStatus("direct"), "completed");
    assert.equal(game.manager.getProperty("direct", "done"), true);
    assert.equal(game.manager.setProperty("direct", "count", 3), false);
    game.bridge.setQuestManager(game.manager);
    assert.equal(game.manager.setProperty("direct", "done", false), true);
    assert.equal(game.manager.getProperty("direct", "done"), false);
});
