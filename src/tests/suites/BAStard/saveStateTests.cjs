"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const GameSaveRepository = require("../../../scripts/GameSaveRepository.js");

class MemoryStorage {
    #values = new Map();

    get length() {
        return this.#values.size;
    }

    key(index) {
        return [...this.#values.keys()][index] ?? null;
    }

    getItem(key) {
        return this.#values.has(key) ? this.#values.get(key) : null;
    }

    setItem(key, value) {
        this.#values.set(String(key), String(value));
    }

    removeItem(key) {
        this.#values.delete(key);
    }
}

function repository() {
    let timeMs = Date.parse("2026-01-01T00:00:00.000Z");
    let id = 0;
    return new GameSaveRepository({
        storage: new MemoryStorage(),
        namespace: "test-saves",
        now: () => new Date(timeMs++),
        createId: () => `save_${++id}`,
    });
}

test("corrupted records do not hide healthy saves", async () => {
    const storage = new MemoryStorage();
    const saves = new GameSaveRepository({
        storage,
        namespace: "test-saves",
        now: () => new Date("2026-01-01T00:00:00.000Z"),
        createId: () => "save_1",
    });
    await saves.save(
        "world",
        "healthy",
        { value: 1 },
        { name: "Healthy" }
    );
    storage.setItem("test-saves:v1:world:broken", "{");

    const mismatched = await saves.load("world", "healthy");
    mismatched.saveId = "someone_else";
    storage.setItem(
        "test-saves:v1:world:mismatch",
        JSON.stringify(mismatched)
    );

    const records = await saves.list("world");
    assert.deepEqual(records.map(record => record.saveId), [
        "healthy", "broken", "mismatch",
    ]);
    assert.equal(records[0].invalid, undefined);
    assert.equal(records[1].invalid, true);
    assert.match(records[1].error, /not valid JSON/);
    assert.equal(records[2].invalid, true);
    assert.match(records[2].error, /unsupported format/);
    await assert.rejects(
        saves.load("world", "broken"),
        /not valid JSON/
    );
    assert.equal((await saves.load("world", "healthy")).state.value, 1);
    assert.equal(await saves.delete("world", "broken"), true);
    assert.equal(await saves.delete("world", "mismatch"), true);
    assert.deepEqual((await saves.list("world")).map(record => record.saveId), [
        "healthy",
    ]);
});

test("corrupted records cannot be silently overwritten", async () => {
    const storage = new MemoryStorage();
    const saves = new GameSaveRepository({
        storage,
        namespace: "test-saves",
    });
    storage.setItem("test-saves:v1:world:broken", "not JSON");
    await assert.rejects(
        saves.save("world", "broken", { replacement: true }),
        /not valid JSON/
    );
    assert.equal(storage.getItem("test-saves:v1:world:broken"), "not JSON");
});

test("save repository supports any number of records per world", async () => {
    const saves = repository();
    for (let i = 0; i < 25; ++i) {
        await saves.create(
            "world_one",
            { value: i },
            { name: `Save ${i}` }
        );
    }
    await saves.create(
        "world_two",
        { value: 100 },
        { name: "Other world" }
    );
    assert.equal((await saves.list("world_one")).length, 25);
    assert.equal((await saves.list("world_two")).length, 1);
    assert.ok((await saves.list("world_one")).every(record =>
        ! Object.hasOwn(record, "state")));
});

test("overwriting a save preserves identity and creation time", async () => {
    const saves = repository();
    const first = await saves.save("world", "manual_1", { visits: 1 }, {
        name: "Before",
        mapId: "village",
        playTimeMs: 1000,
    });
    const second = await saves.save("world", "manual_1", { visits: 2 }, {
        name: "After",
        playTimeMs: 2500,
    });
    assert.equal(second.saveId, first.saveId);
    assert.equal(second.createdAt, first.createdAt);
    assert.notEqual(second.updatedAt, first.updatedAt);
    assert.equal(second.mapId, "village");
    assert.equal(second.state.visits, 2);
    assert.equal(second.playTimeMs, 2500);
});

test("concurrent mutations commit in request order", async () => {
    const saves = repository();
    const first = saves.save("world", "manual_1", { visits: 1 }, {
        name: "First",
    });
    const second = saves.save("world", "manual_1", { visits: 2 }, {
        name: "Second",
    });
    const [firstRecord, secondRecord] = await Promise.all([first, second]);
    const stored = await saves.load("world", "manual_1");

    assert.equal(secondRecord.createdAt, firstRecord.createdAt);
    assert.equal(stored.name, "Second");
    assert.equal(stored.state.visits, 2);
});

test("loaded save data is isolated from stored data", async () => {
    const saves = repository();
    await saves.save("world", "save_1", { nested: { value: 1 } });
    const loaded = await saves.load("world", "save_1");
    loaded.state.nested.value = 99;
    assert.equal(
        (await saves.load("world", "save_1")).state.nested.value,
        1
    );
    assert.equal(await saves.delete("world", "save_1"), true);
    assert.equal(await saves.delete("world", "save_1"), false);
    assert.equal(await saves.load("world", "save_1"), null);
});

test("save metadata and identifiers are validated", async () => {
    const saves = repository();
    await assert.rejects(saves.create("bad world", {}), TypeError);
    await assert.rejects(
        saves.save("world", "bad/save", {}),
        TypeError
    );
    await assert.rejects(saves.save("world", "save", [], {}), TypeError);
    await assert.rejects(saves.save("world", "save", {}, {
        playTimeMs: -1,
    }), TypeError);
});

test("BAStard state omits temporary values and uses stable references", () => {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("map:guard", {
        kind: "entity", mapId: "map", entityId: "guard",
    });
    const player = runtime.createScope("map:player", {
        kind: "entity", mapId: "map", entityId: "player",
    });
    runtime.run(BAStard.compile(`
        set visits to 3
        set recipient to @player
        temporary scratch
        set scratch to 9
    `), "main", { owner, mapId: "map", entities: { player } });
    const state = runtime.exportState();
    const guard = state.scopes.find(scope => scope.key === "map:guard");
    assert.equal(state.formatVersion, BAStard.STATE_VERSION);
    assert.equal(guard.variables.visits, 3);
    assert.deepEqual(guard.variables.recipient, { referenceKey: "map:player" });
    assert.equal(Object.hasOwn(guard.variables, "scratch"), false);
});

test("BAStard state restores into new scope incarnations", () => {
    const first = new BAStard.Runtime();
    const firstOwner = first.createScope("map:guard", {
        kind: "entity", mapId: "map", entityId: "guard",
    });
    const firstPlayer = first.createScope("map:player", {
        kind: "entity", mapId: "map", entityId: "player",
    });
    first.set(firstOwner, "visits", 4);
    first.set(firstOwner, "target", firstPlayer);
    const state = first.exportState();

    const second = new BAStard.Runtime();
    const secondOwner = second.createScope("map:guard", {
        kind: "entity", mapId: "map", entityId: "guard",
    });
    const secondPlayer = second.createScope("map:player", {
        kind: "entity", mapId: "map", entityId: "player",
    });
    second.set(secondOwner, "oldValue", 99);
    const result = second.importState(state);
    assert.deepEqual(result, { restoredScopes: 2, missingScopes: 0 });
    assert.equal(second.get(secondOwner, "visits"), 4);
    assert.equal(second.get(secondOwner, "target"), secondPlayer);
    assert.equal(second.has(secondOwner, "oldValue"), false);
});

test("BAStard reports unavailable scopes without creating them", () => {
    const first = new BAStard.Runtime();
    first.createScope("world", { kind: "world" });
    first.createScope("other", { kind: "map" });
    const state = first.exportState();
    const second = new BAStard.Runtime();
    second.createScope("world", { kind: "world" });
    assert.deepEqual(second.importState(state), {
        restoredScopes: 1,
        missingScopes: 1,
    });
    assert.throws(() => second.importState({}), error =>
        error.code === "STATE_FORMAT");
});

test("BAStard can retain unloaded saved scopes until their owner loads", () => {
    const first = new BAStard.Runtime();
    const player = first.createScope("player", {
        kind: "entity", mapId: "start", entityId: "player",
    });
    const guard = first.createScope("depths:guard", {
        kind: "entity", mapId: "depths", entityId: "guard",
    });
    first.set(guard, "visits", 6);
    first.set(guard, "target", player);
    first.unload(guard);

    const second = new BAStard.Runtime();
    const restoredPlayer = second.createScope("player", {
        kind: "entity", mapId: "start", entityId: "player",
    });
    const result = second.importState(first.exportState(), {
        createMissing: true,
    });
    const restoredGuard = second.getScopeReference("depths:guard");

    assert.deepEqual(result, { restoredScopes: 2, missingScopes: 0 });
    assert.equal(second.exists(restoredGuard), false);
    second.load(restoredGuard);
    second.replaceProperties(restoredGuard, {
        name: "Guard", x: 2, y: 3, direction: 1,
    });
    assert.equal(second.get(restoredGuard, "visits"), 6);
    assert.equal(second.get(restoredGuard, "target"), restoredPlayer);
    assert.deepEqual(second.inspect(restoredGuard).properties, {
        name: "Guard", x: 2, y: 3, direction: 1,
    });
});

test("BAStard validates complete state before changing any scope", () => {
    const runtime = new BAStard.Runtime();
    const first = runtime.createScope("first", { kind: "world" });
    const second = runtime.createScope("second", { kind: "map" });
    runtime.set(first, "value", 1);
    runtime.set(second, "value", 2);
    const state = runtime.exportState();
    state.scopes.find(scope => scope.key === "first").variables.value = 10;
    state.scopes.find(scope => scope.key === "second").variables.value = {
        unsupported: true,
    };

    assert.throws(() => runtime.validateState(state), error =>
        error.code === "STATE_FORMAT");
    assert.throws(() => runtime.importState(state), error =>
        error.code === "STATE_FORMAT");
    assert.equal(runtime.get(first, "value"), 1);
    assert.equal(runtime.get(second, "value"), 2);
});

test("BAStard preflights missing scopes before creating placeholders", () => {
    const runtime = new BAStard.Runtime();
    runtime.createScope("existing", {
        kind: "entity",
        mapId: "map",
        entityId: "guard",
    });
    const state = {
        formatVersion: BAStard.STATE_VERSION,
        scopes: [
            {
                key: "new_world",
                kind: "world",
                mapId: null,
                entityId: null,
                variables: {},
            },
            {
                key: "conflict",
                kind: "entity",
                mapId: "map",
                entityId: "guard",
                variables: {},
            },
        ],
    };

    assert.throws(() => runtime.importState(state, {
        createMissing: true,
    }), error => error.code === "STATE_FORMAT");
    assert.equal(runtime.getScopeReference("new_world"), null);
});
