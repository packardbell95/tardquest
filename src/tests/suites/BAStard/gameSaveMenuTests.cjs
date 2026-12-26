"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const GameSaveMenus = require("../../../scripts/game/GameSaveMenus.js");

function fixture(restriction = null) {
    const records = [];
    const reports = [];
    const saveRequests = [];
    let sequence = 0;
    const menu = {
        stack: [],
        blurred: false,
        renderCount: 0,
        open(definition, data = {}, onClose = null) {
            this.stack.push({ definition, data, onClose });
        },
        close() {
            this.stack.pop()?.onClose?.();
        },
        closeAll() {
            for (const frame of this.stack.reverse()) {
                frame.onClose?.();
            }
            this.stack = [];
        },
        blur() {
            this.blurred = true;
        },
        focus() {
            this.blurred = false;
        },
        render() {
            this.renderCount++;
        },
    };
    const makeRecord = (saveId, name) => ({
        saveId,
        name,
        worldId: "world",
        mapId: "crypt",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        playTimeMs: 3723000,
    });
    GameSaveMenus.configure({
        menu,
        list: async () => records.map(record => ({ ...record })),
        create: async (options, request) => {
            saveRequests.push(request);
            const record = makeRecord(`save_${++sequence}`, options.name);
            records.push(record);
            return record;
        },
        save: async (saveId, options, request) => {
            saveRequests.push(request);
            const record = records.find(value => value.saveId === saveId);
            record.name = options.name;
            return { ...record };
        },
        quickSave: async () => {
            let record = records.find(value => value.saveId === "quicksave");
            if (! record) {
                record = makeRecord("quicksave", "Quick Save");
                records.push(record);
            }
            return { ...record };
        },
        load: async saveId => records.find(value => value.saveId === saveId),
        delete: async saveId => {
            const index = records.findIndex(value => value.saveId === saveId);
            if (index === -1) {
                return false;
            }
            records.splice(index, 1);
            return true;
        },
        requestText: async () => "Named save",
        report: (message, level) => reports.push({ message, level }),
        getSaveRestriction: request => typeof restriction === "function"
            ? restriction(request)
            : restriction,
        getLoadRestriction: () => restriction,
    });
    return { menu, records, reports, saveRequests };
}

test("save menu creates named records without a fixed slot count", async () => {
    const game = fixture();
    assert.equal(await GameSaveMenus.openSaveMenu(), true);
    const definition = game.menu.stack.at(-1).definition;
    for (let i = 0; i < 20; ++i) {
        await definition.select("_new");
    }
    assert.equal(game.records.length, 20);
    assert.ok(game.records.every(record => record.name === "Named save"));
    assert.equal(definition.getOptions().length, 22);
    assert.equal(game.menu.blurred, false);
});

test("save restrictions disable creation and loading", async () => {
    const game = fixture("Finish the battle first.");
    await GameSaveMenus.openSaveMenu();
    const save = game.menu.stack.at(-1).definition.getOptions()[0];
    assert.equal(save.disabled, true);
    assert.equal(save.description, "Finish the battle first.");
    game.records.push({
        saveId: "save_1",
        name: "Before battle",
        mapId: "crypt",
        updatedAt: "2026-01-01T00:00:00.000Z",
        playTimeMs: 0,
    });
    await GameSaveMenus.openLoadMenu();
    const load = game.menu.stack.at(-1).definition.getOptions()[0];
    assert.equal(load.disabled, true);
    assert.equal(load.description, "Finish the battle first.");
});

test("save deletion returns to the list and removes only one record",
    async () => {
    const game = fixture();
    game.records.push(
        {
            saveId: "save_1",
            name: "First",
            mapId: "crypt",
            updatedAt: "2026-01-01T00:00:00.000Z",
            playTimeMs: 0,
        },
        {
            saveId: "save_2",
            name: "Second",
            mapId: "crypt",
            updatedAt: "2026-01-01T00:00:00.000Z",
            playTimeMs: 0,
        }
    );
    await GameSaveMenus.openSaveMenu();
    const list = game.menu.stack.at(-1).definition;
    list.select("save_1");
    const recordFrame = game.menu.stack.at(-1);
    const deleteOption = recordFrame.definition
        .getOptions(recordFrame.data)[1];
    deleteOption.select();
    const confirmation = game.menu.stack.at(-1);
    await confirmation.definition.getOptions(confirmation.data)[0].select();
    assert.deepEqual(game.records.map(record => record.saveId), ["save_2"]);
    assert.equal(game.menu.stack.length, 1);
    assert.match(game.reports.at(-1).message, /Deleted First/);
});

test("quick saving has its own policy context and stable record", async () => {
    const requests = [];
    const game = fixture(request => {
        requests.push(request);
        return request.kind === "manual" ? "No manual saves." : null;
    });
    const first = await GameSaveMenus.quickSave();
    const second = await GameSaveMenus.quickSave();
    assert.equal(first.saveId, "quicksave");
    assert.equal(second.saveId, "quicksave");
    assert.equal(game.records.length, 1);
    assert.deepEqual(requests[0], {
        kind: "quick",
        source: "systemMenu",
    });
    assert.match(game.reports.at(-1).message, /Updated Quick Save/);
});

test("managed saves stay loadable but are not manual overwrite targets",
    async () => {
    const game = fixture();
    game.records.push(
        {
            saveId: "save_1",
            name: "Manual",
            updatedAt: "2026-01-01T00:00:00.000Z",
            playTimeMs: 0,
        },
        {
            saveId: "quicksave",
            name: "Quick Save",
            updatedAt: "2026-01-01T00:00:00.000Z",
            playTimeMs: 0,
        },
        {
            saveId: "autosave_1",
            name: "Autosave 1",
            updatedAt: "2026-01-01T00:00:00.000Z",
            playTimeMs: 0,
        }
    );
    await GameSaveMenus.openSaveMenu();
    const saveOptions = game.menu.stack.at(-1).definition.getOptions();
    assert.deepEqual(saveOptions.map(option => option.id), [
        "_new", "save_1", "_back",
    ]);
    await GameSaveMenus.openLoadMenu();
    const loadOptions = game.menu.stack.at(-1).definition.getOptions();
    assert.deepEqual(loadOptions.map(option => option.id), [
        "save_1", "quicksave", "autosave_1", "_back",
    ]);
});

test("corrupted saves remain visible and deletable but cannot load",
    async () => {
    const game = fixture();
    game.records.push({
        saveId: "broken",
        name: "Corrupted save (broken)",
        worldId: "world",
        mapId: null,
        createdAt: "",
        updatedAt: "",
        playTimeMs: 0,
        invalid: true,
        error: "Stored save data is not valid JSON.",
    });

    await GameSaveMenus.openSaveMenu();
    const saveList = game.menu.stack.at(-1).definition;
    const listedSave = saveList.getOptions()
        .find(option => option.id === "broken");
    assert.equal(listedSave.trailText, "Invalid");
    saveList.select("broken");
    const saveFrame = game.menu.stack.at(-1);
    assert.deepEqual(
        saveFrame.definition.getOptions(saveFrame.data)
            .map(option => option.id),
        ["delete", "_back"]
    );

    game.menu.closeAll();
    await GameSaveMenus.openLoadMenu();
    const loadList = game.menu.stack.at(-1).definition;
    const listedLoad = loadList.getOptions()
        .find(option => option.id === "broken");
    assert.equal(listedLoad.trailText, "Invalid");
    assert.match(listedLoad.description, /not valid JSON/);
    loadList.select("broken");
    const loadFrame = game.menu.stack.at(-1);
    const loadOptions = loadFrame.definition.getOptions(loadFrame.data);
    assert.equal(loadOptions[0].id, "confirm");
    assert.equal(loadOptions[0].disabled, true);
    assert.equal(loadOptions[1].id, "delete");
    loadOptions[1].select();
    const deleteFrame = game.menu.stack.at(-1);
    await deleteFrame.definition.getOptions(deleteFrame.data)[0].select();
    assert.equal(game.records.length, 0);
    assert.match(game.reports.at(-1).message, /Deleted Corrupted save/);
});

test("script-opened save menus retain request context until closed", async () => {
    const seenRestrictions = [];
    const game = fixture(request => {
        seenRestrictions.push(request);
        return null;
    });
    const request = {
        kind: "manual",
        source: "item",
        requester: "item:campKit",
    };
    let closed = 0;
    await GameSaveMenus.openSaveMenu(request, () => {
        ++closed;
    });
    const definition = game.menu.stack.at(-1).definition;
    await definition.select("_new");
    assert.deepEqual(game.saveRequests, [request]);
    assert.deepEqual(seenRestrictions[0], request);
    game.menu.close();
    assert.equal(closed, 1);
    assert.equal(GameSaveMenus.getSaveRestriction(), null);
    assert.deepEqual(seenRestrictions.at(-1), {});
});
