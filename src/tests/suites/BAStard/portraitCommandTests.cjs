"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
function harness() {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("actor");
    const pending = [];
    const menus = { playPortrait(name) {
        const request = { name, cancelled: false };
        const completion = new Promise(resolve => { request.resolve = resolve; });
        completion.cancel = () => {
            request.cancelled = true;
            request.resolve("cancelled");
        };
        pending.push(request);
        return completion;
    } };
    const run = source => runtime.run(BAStard.compile({
        handlers: { touch: source },
    }), "touch", { owner, helperContext: { menus } });
    return { runtime, owner, pending, run };
}
for (const outcome of ["completed", "cancelled", "replaced", "failed"]) {
    test(`portrait ${outcome} is captured before continuation`, async () => {
        const game = harness();
        const result = game.run('play portrait "pet" ending in status print "{{ status }}"');
        assert.equal(result.suspended, true);
        assert.deepEqual(result.output, []);
        assert.equal(game.pending[0].name, "pet");
        game.pending[0].resolve(outcome);
        await result.completion;
        assert.equal(game.runtime.get(game.owner, "status"), outcome);
        assert.deepEqual(result.output, [outcome]);
    });
}

test("capture is optional and explicit call supports ending in or into", async () => {
    for (const source of ['play portrait "pet" print "done"',
        'call play portrait "pet" ending in status print "done"',
        'call play portrait "pet" into status print "done"']) {
        const game = harness();
        const result = game.run(source);
        game.pending[0].resolve("completed");
        await result.completion;
        assert.deepEqual(result.output, ["done"]);
    }
});

test("retiring a portrait invocation cancels playback without storing an outcome", async () => {
    const game = harness();
    const result = game.run('set status to "old" play portrait "pet" ending in status print "bad"');
    game.runtime.cancelAll();
    await result.completion;
    assert.equal(game.pending[0].cancelled, true);
    assert.equal(result.cancelled, true);
    assert.equal(game.runtime.get(game.owner, "status"), "old");
    assert.deepEqual(result.output, []);
});

test("portrait helper validates outcome, spelling and event context", async () => {
    const game = harness();
    const result = game.run('play portrait "pet" ending in status');
    game.pending[0].resolve("wrong");
    await assert.rejects(result.completion,
        error => error.code === "HELPER_RESULT");
    for (const source of ['play portrait "pet" ending status',
        'play portrait "pet" and wait']) {
        assert.throws(() => game.run(source));
    }
    assert.throws(() => BAStard.compile({ handlers: { battlePlan:
        'play portrait "pet"'
    } }), error => error.code === "HELPER_CONTEXT");
});
