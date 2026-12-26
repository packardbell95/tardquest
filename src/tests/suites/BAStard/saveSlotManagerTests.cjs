"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const GameSaveSlotManager = require(
    "../../../scripts/GameSaveSlotManager.js"
);

function fixture() {
    const records = [];
    const requests = [];
    let timestamp = 0;
    const manager = new GameSaveSlotManager({
        list: async () => records.map(record => ({ ...record })),
        async save(saveId, options, request) {
            const updatedAt = new Date(++timestamp * 1000).toISOString();
            let record = records.find(value => value.saveId === saveId);
            if (! record) {
                record = { saveId };
                records.push(record);
            }
            Object.assign(record, options, { updatedAt });
            requests.push({ ...request });
            return { ...record };
        },
    });
    return { manager, records, requests };
}

test("quick saves always replace one stable record", async () => {
    const game = fixture();
    await game.manager.quick({ marker: 1 });
    const second = await game.manager.quick({ marker: 2 }, {
        source: "systemMenu",
        kind: "manual",
    });
    assert.equal(game.records.length, 1);
    assert.deepEqual(second, {
        saveId: "quicksave",
        marker: 2,
        name: "Quick Save",
        updatedAt: "1970-01-01T00:00:02.000Z",
    });
    assert.deepEqual(game.requests.at(-1), {
        source: "systemMenu",
        kind: "quick",
    });
});

test("automatic saves fill then rotate through the oldest slot", async () => {
    const game = fixture();
    const first = await game.manager.automatic(2);
    const second = await game.manager.automatic(2);
    const third = await game.manager.automatic(2, { marker: "new" }, {
        trigger: "mapEntered",
    });
    assert.equal(first.saveId, "autosave_1");
    assert.equal(second.saveId, "autosave_2");
    assert.equal(third.saveId, "autosave_1");
    assert.deepEqual(game.records.map(record => record.saveId), [
        "autosave_1",
        "autosave_2",
    ]);
    assert.equal(game.records[0].marker, "new");
    assert.deepEqual(game.requests.at(-1), {
        trigger: "mapEntered",
        kind: "automatic",
        source: "engine",
    });
});

test("automatic saves rotate around corrupted occupied slots", async () => {
    const game = fixture();
    game.records.push(
        {
            saveId: "autosave_1",
            updatedAt: "",
            invalid: true,
        },
        {
            saveId: "autosave_2",
            updatedAt: "2026-01-02T00:00:00.000Z",
        },
        {
            saveId: "autosave_3",
            updatedAt: "2026-01-01T00:00:00.000Z",
        }
    );

    const record = await game.manager.automatic(3, { marker: "new" });

    assert.equal(record.saveId, "autosave_3");
    assert.equal(game.records[0].invalid, true);
    assert.equal(game.records[0].marker, undefined);
    assert.equal(game.records[2].marker, "new");
});

test("automatic saving explains when every slot is corrupted", async () => {
    const game = fixture();
    game.records.push({
        saveId: "autosave_1",
        updatedAt: "",
        invalid: true,
    });

    await assert.rejects(
        game.manager.automatic(1),
        /All automatic save slots are corrupted/
    );
    assert.equal(game.requests.length, 0);
});

test("automatic save slot limits are validated", async () => {
    const game = fixture();
    await assert.rejects(
        game.manager.automatic(0),
        /between 1 and 10/
    );
    await assert.rejects(
        game.manager.automatic(11),
        /between 1 and 10/
    );
    await assert.rejects(
        game.manager.automatic(1.5),
        /between 1 and 10/
    );
});

test("managed save IDs identify quick and automatic records", () => {
    assert.equal(GameSaveSlotManager.isManagedSaveId("quicksave"), true);
    assert.equal(GameSaveSlotManager.isManagedSaveId("autosave_3"), true);
    assert.equal(GameSaveSlotManager.isManagedSaveId("manual_3"), false);
    assert.equal(GameSaveSlotManager.isManagedSaveId("autosave_0"), false);
});
