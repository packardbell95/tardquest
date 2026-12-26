"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function harness(source) {
    const requests = [];
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("speaker");
    const speech = { say(message, definitionId) {
        let resolve;
        const completion = new Promise(callback => { resolve = callback; });
        const request = { message, definitionId, resolve, cancelled: false };
        completion.cancel = () => {
            request.cancelled = true;
            resolve(false);
        };
        requests.push(request);
        return completion;
    } };
    const result = runtime.run(BAStard.compile({
        handlers: { touch: source },
    }), "touch", { owner, helperContext: { speech } });
    return { runtime, owner, requests, result };
}

test("say suspends a handler until the selected speaker finishes", async () => {
    const game = harness(
        'say "First line" as party member "mage" increment continued'
    );
    assert.equal(game.result.suspended, true);
    assert.equal(game.runtime.get(game.owner, "continued"), false);
    assert.deepEqual(game.requests.map(({ message, definitionId }) => ({
        message, definitionId,
    })), [{ message: "First line", definitionId: "mage" }]);
    game.requests[0].resolve(true);
    await game.result.completion;
    assert.equal(game.runtime.get(game.owner, "continued"), 1);
});

test("say defaults to the current speaker and cancellation skips continuation",
    async () => {
        const game = harness('say "Hello" increment continued');
        assert.equal(game.requests[0].definitionId, false);
        game.runtime.cancelAll();
        await game.result.completion;
        assert.equal(game.requests[0].cancelled, true);
        assert.equal(game.runtime.get(game.owner, "continued"), false);
    });

test("say is rejected in planning contexts and requires a speech host", () => {
    for (const eventName of ["movePlan", "battlePlan", "canUse"]) {
        assert.throws(() => BAStard.compile({
            handlers: { [eventName]: 'say "No"' },
        }), error => error.code === "HELPER_CONTEXT");
    }
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("speaker");
    assert.throws(() => runtime.run(
        BAStard.compile('say "Hello"'), "main", { owner }
    ), error => error.code === "HELPER_CAPABILITY");
});

