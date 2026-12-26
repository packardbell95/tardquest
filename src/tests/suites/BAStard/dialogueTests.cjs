"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function harness() {
    const requests = [];
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("speaker");
    const dialogue = { present(message, options) {
        let resolve;
        const completion = new Promise(callback => { resolve = callback; });
        const request = { message, options, resolve, cancelled: false };
        completion.cancel = () => { request.cancelled = true; resolve(false); };
        requests.push(request);
        return completion;
    } };
    const run = (source, functions = "") => runtime.run(BAStard.compile({
        functions, handlers: { touch: source },
    }), "touch", { owner, helperContext: { dialogue } });
    return { runtime, owner, requests, run };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test("dialog suspends before continuing and interpolates owner state", async () => {
    const game = harness();
    const result = game.run('set name to "Guard" dialog "Hello {{ name }}" print "after"');
    assert.equal(result.suspended, true);
    assert.equal(game.requests[0].message, "Hello Guard");
    assert.equal(game.requests[0].options, null);
    assert.deepEqual(result.output, []);
    game.requests[0].resolve("completed");
    await result.completion;
    assert.deepEqual(result.output, ["after"]);
});

for (const selected of [0, 1, false]) {
    test(`prompt executes only selected branch ${selected}`, async () => {
        const game = harness();
        const result = game.run('prompt "Where?" option "North" print "north" ' +
            'option "South" print "south" cancel print "cancel" end print "after"');
        assert.deepEqual(game.requests[0].options, ["North", "South"]);
        game.requests[0].resolve(selected);
        await result.completion;
        assert.deepEqual(result.output, [selected === false ? "cancel" :
            selected === 0 ? "north" : "south", "after"]);
    });
}

test("cancel without a branch skips the prompt and continues", async () => {
    const game = harness();
    const result = game.run('prompt "Q" option "A" print "selected" end print "after"');
    game.requests[0].resolve(false);
    await result.completion;
    assert.deepEqual(result.output, ["after"]);
});

test("nested choices and dialogue preserve function parameters and loop frames", async () => {
    const game = harness();
    const result = game.run('call greet "Sam"',
        'function greet name loop 2 times prompt "{{ name }}?" ' +
        'option "Yes" prompt "Really?" option "Sure" dialog name end ' +
        'option "No" print "no" end end end');
    for (let iteration = 0; iteration < 2; ++iteration) {
        const start = iteration * 3;
        assert.equal(game.requests[start].message, "Sam?");
        game.requests[start].resolve(0);
        await flush();
        game.requests[start + 1].resolve(0);
        await flush();
        assert.equal(game.requests[start + 2].message, "Sam");
        game.requests[start + 2].resolve("completed");
        await flush();
    }
    await result.completion;
    assert.equal(game.runtime.get(game.owner, "name"), false);
});

for (const action of ["cancelAll", "unload", "destroy"]) {
    test(`${action} cancels dialogue without executing a cancel branch`, async () => {
        const game = harness();
        const result = game.run('prompt "Q" option "A" print "a" ' +
            'cancel print "cancel" end print "after"');
        if (action === "cancelAll") {
            game.runtime.cancelAll();
        } else {
            game.runtime[action](game.owner);
        }
        await result.completion;
        assert.equal(game.requests[0].cancelled, true);
        assert.deepEqual(result.output, []);
    });
}

test("prompt requires options and source errors remain local", () => {
    assert.throws(() => BAStard.compile('prompt "Q" end'),
        error => error.code === "CHOICE_OPTIONS" && error.source.line === 1);
    assert.throws(() => BAStard.compile('prompt "Q" option "A" print "a"'));
});

test("planning handlers cannot show dialogue directly or through Common", () => {
    for (const eventName of ["movePlan", "battlePlan"]) {
        for (const command of ['dialog "Hello"', 'prompt "Q" option "A" end']) {
            assert.throws(() => BAStard.compile({ handlers: { [eventName]: command } }),
                error => error.code === "HELPER_CONTEXT");
            assert.throws(() => BAStard.compile({ functions:
                `function greet ${command} end`, handlers: { [eventName]: 'call greet' } }),
                error => error.code === "HELPER_CONTEXT");
        }
    }
    assert.throws(() => BAStard.compile({ functions:
        'function greet dialog "Hello" return 1 end', handlers: { touch: 'set x to greet' } }),
        error => error.code === "EFFECTFUL_EXPRESSION");
});

test("choice result validation rejects an out-of-range host selection", async () => {
    const game = harness();
    const result = game.run('prompt "Q" option "A" print "a" end');
    game.requests[0].resolve(7);
    await assert.rejects(result.completion, error => error.code === "HELPER_RESULT");
});

test("a missing dialogue host reports a capability diagnostic", () => {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("actor");
    assert.throws(() => runtime.run(BAStard.compile('dialog "Hello"'), "main", { owner }),
        error => error.code === "HELPER_CAPABILITY");
});


test("prompt descriptions are evaluated without changing branch indexes", async () => {
    const requests = [];
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("speaker");
    const program = BAStard.compile({ handlers: { touch:
        'set count to 3 prompt "Choose" option "Yes" description "Count {{ count }}" '
        + 'print "yes" option "No" print "no" end'
    } });
    const result = runtime.run(program, "touch", { owner, helperContext: {
        dialogue: { present(message, labels, descriptions) {
            requests.push({ message, labels, descriptions });
            return Promise.resolve(1);
        } },
    } });
    await result.completion;
    assert.deepEqual(requests[0].labels, ["Yes", "No"]);
    assert.deepEqual(requests[0].descriptions, ["Count 3", ""]);
    assert.deepEqual(result.output, ["no"]);
});
