"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Adapter = require("../../../scripts/engine/Scripting/BAStardOverlayAdapter.js");

function harness(configuration = {}) {
    const runtime = new BAStard.Runtime(configuration);
    const owner = runtime.createScope("actor");
    const event = runtime.createScope("interaction", { kind: "event",
        properties: { name: "touch" } });
    const pending = [];
    const context = { owner, scopes: { event }, helperContext: { overlays: {
        play(id, context) {
            let resolve;
            const completion = new Promise(callback => { resolve = callback; });
            completion.cancel = () => resolve("cancelled");
            pending.push({ id, locked: context.lockInput, resolve });
            return completion;
        },
    } } };
    const run = (source, functions = "") => runtime.run(BAStard.compile({
        functions, handlers: { touch: source },
    }), "touch", context);
    return { runtime, owner, event, pending, context, run };
}

for (const outcome of ["completed", "cancelled", "replaced", "failed"]) {
    test(`overlay outcome ${outcome} is assigned before continuation`, async () => {
        const game = harness();
        const result = game.run('set status to "old" play viewport overlay "heal" ' +
            'into status and wait set after to status print "{{ event name }}"');
        assert.equal(result.suspended, true);
        assert.equal(game.runtime.get(game.owner, "status"), "old");
        assert.equal(game.runtime.get(game.owner, "after"), false);
        assert.equal(game.pending[0].locked, true);
        game.pending[0].resolve(outcome);
        await result.completion;
        assert.equal(result.suspended, false);
        assert.equal(game.runtime.get(game.owner, "after"), outcome);
        assert.deepEqual(result.output, ["touch"]);
    });
}

test("bare playback suspends without an input lock or result variable", async () => {
    const game = harness();
    const result = game.run('play viewport overlay "heal" increment after by 1');
    assert.equal(result.suspended, true);
    assert.equal(game.pending[0].locked, false);
    game.pending[0].resolve("completed");
    await result.completion;
    assert.equal(game.runtime.get(game.owner, "after"), 1);
});

test("function parameters, nested calls and loop state survive repeated suspension", async () => {
    const game = harness();
    const result = game.run('set amount to 99 call outer 3 return total',
        'function inner amount loop 2 times play viewport overlay "heal" ' +
        'into status increment total by amount end end ' +
        'function outer amount call inner amount increment total by amount end');
    game.pending[0].resolve("completed");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(game.pending.length, 2);
    assert.equal(game.runtime.get(game.owner, "total"), 3);
    game.pending[1].resolve("completed");
    await result.completion;
    assert.equal(result.value, 9);
    assert.equal(game.runtime.get(game.owner, "amount"), 99);
});

for (const action of ["unload", "destroy", "cancelAll"]) {
    test(`${action} terminates a suspended invocation without its continuation`, async () => {
        const game = harness();
        const result = game.run('play viewport overlay "heal" into status ' +
            'set after to true');
        if (action === "cancelAll") {
            game.runtime.cancelAll();
        } else {
            game.runtime[action](game.event);
        }
        await result.completion;
        game.pending[0].resolve("completed");
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(result.cancelled, true);
        assert.equal(game.runtime.get(game.owner, "after"), false);
        assert.equal(game.runtime.get(game.owner, "status"), false);
    });
}

test("a suspended invocation allows other handlers and retains its operation budget", async () => {
    const game = harness();
    const pending = game.run('play viewport overlay "heal" set done to true');
    const other = game.run('set independent to true');
    assert.equal(other.suspended, undefined);
    assert.equal(game.runtime.get(game.owner, "independent"), true);
    game.pending[0].resolve("completed");
    await pending.completion;
    assert.equal(game.runtime.get(game.owner, "done"), true);
    assert.ok(pending.operations > 1);
});

test("overlay clauses have a fixed order and planning handlers cannot suspend", () => {
    for (const source of ['play viewport overlay "heal" and wait into status',
        'play viewport overlay "heal" ending status',
        'play viewport overlay "heal" and stop music']) {
        assert.throws(() => BAStard.compile({ handlers: { touch: source } }));
    }
    assert.throws(() => BAStard.compile({ handlers: { movePlan:
        'play viewport overlay "heal" into status and wait' } }));
});

test("playback completion, replacement, cancellation and failure settle their own locks", async () => {
    let rejectPlayback;
    const video = { currentTime: 0, pause() {}, load() {}, removeAttribute() {},
        play() { return new Promise((resolve, reject) => { rejectPlayback = reject; }); } };
    const adapter = new Adapter(() => {}, video);
    adapter.apply({ getViewportOverlayDefinition: id => id === "missing"
        ? null : { src: `video:${id}` } }, { id: "map" });
    adapter.setActive(true);
    const first = adapter.playRequest("first", { lockInput: true });
    const oldEnd = video.onended;
    const second = adapter.playRequest("second", { lockInput: true });
    assert.equal(await first, "replaced");
    oldEnd();
    first.cancel();
    assert.equal(adapter.inputLocked, true);
    video.onended();
    assert.equal(await second, "completed");
    assert.equal(adapter.inputLocked, false);
    const cancelled = adapter.playRequest("third", { lockInput: true });
    adapter.stop();
    assert.equal(await cancelled, "cancelled");
    const failed = adapter.playRequest("fourth", { lockInput: true });
    rejectPlayback(new Error("decode failure"));
    assert.equal(await failed, "failed");
    assert.equal(adapter.inputLocked, false);
    assert.equal(await adapter.playRequest("missing"), "failed");
});


test("suspension does not replenish the invocation operation budget", async () => {
    const game = harness({ maxOperations: 3 });
    const result = game.run('play viewport overlay "heal" set after to true');
    assert.equal(result.suspended, true);
    game.pending[0].resolve("completed");
    await assert.rejects(result.completion, error => error.code === "OPERATION_LIMIT");
    assert.equal(game.runtime.get(game.owner, "after"), false);
});

test("an invalidated owner cannot resume after playback resolves", async () => {
    const game = harness();
    let valid = true;
    game.context.isValid = () => valid;
    const result = game.run('play viewport overlay "heal" set after to true');
    valid = false;
    game.pending[0].resolve("completed");
    await result.completion;
    assert.equal(result.cancelled, true);
    assert.equal(game.runtime.get(game.owner, "after"), false);
});
