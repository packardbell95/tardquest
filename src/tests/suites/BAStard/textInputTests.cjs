"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function harness() {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("speaker");
    const requests = [];
    const dialogue = { input(message) {
        let resolve;
        const promise = new Promise(callback => { resolve = callback; });
        const request = { message, resolve, cancelled: false };
        promise.cancel = () => { request.cancelled = true; resolve(false); };
        requests.push(request);
        return promise;
    } };
    const run = (source, functions = "") => runtime.run(BAStard.compile({
        functions, handlers: { touch: source },
    }), "touch", { owner, helperContext: { dialogue } });
    return { runtime, owner, requests, run };
}

for (const answer of ["Sam", "", "false", "0", false]) {
    test(`text input stores the exact answer ${JSON.stringify(answer)}`, async () => {
        const game = harness();
        const result = game.run('set name to "Previous" input "Name?" into name ' +
            'if name is false then print "cancelled" else print "submitted" end');
        assert.equal(game.runtime.get(game.owner, "name"), "Previous");
        game.requests[0].resolve(answer);
        await result.completion;
        assert.equal(game.runtime.get(game.owner, "name"), answer);
        assert.deepEqual(result.output, [answer === false ? "cancelled" : "submitted"]);
    });
}

for (const action of ["cancelAll", "unload", "destroy"]) {
    test(`${action} retires input without assignment or continuation`, async () => {
        const game = harness();
        const result = game.run('set name to "Previous" input "Name?" into name print "after"');
        if (action === "cancelAll") {
            game.runtime.cancelAll();
        } else {
            game.runtime[action](game.owner);
        }
        await result.completion;
        assert.equal(game.requests[0].cancelled, true);
        assert.deepEqual(result.output, []);
        if (action !== "destroy") {
            game.runtime.load(game.owner);
            assert.equal(game.runtime.get(game.owner, "name"), "Previous");
        }
    });
}

test("text input preserves parameter shadowing across suspension", async () => {
    const game = harness();
    game.runtime.set(game.owner, "name", "Owner");
    const result = game.run('call greet "Parameter" into result',
        'function greet name input "Hello {{ name }}" into name return name end');
    assert.equal(game.requests[0].message, "Hello Parameter");
    game.requests[0].resolve("New parameter");
    await result.completion;
    assert.equal(game.runtime.get(game.owner, "name"), "Owner");
    assert.equal(game.runtime.get(game.owner, "result"), "New parameter");
});

test("numeric host input is rejected before assignment", async () => {
    const game = harness();
    const result = game.run('input "Name?" into name');
    game.requests[0].resolve(0);
    await assert.rejects(result.completion, error => error.code === "HELPER_RESULT");
    assert.equal(game.runtime.has(game.owner, "name"), false);
});

test("text input is prohibited in decisions and requires a destination", () => {
    for (const eventName of ["movePlan", "battlePlan"]) {
        assert.throws(() => BAStard.compile({ functions:
            'function ask input "Name?" into name end',
            handlers: { [eventName]: 'call ask' } }),
        error => error.code === "HELPER_CONTEXT");
    }
    assert.throws(() => BAStard.compile('input "Name?"'));
});
