"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

for (const accepted of [true, false]) {
    test(`start battle resumes with boolean result ${accepted}`, async () => {
        const runtime = new BAStard.Runtime();
        const owner = runtime.createScope("guard");
        const result = runtime.run(BAStard.compile({ handlers: { touch:
            'call start battle into started print "{{ started }}"' } }), "touch", {
            owner, helperContext: { encounters: { start: () => Promise.resolve(accepted) } },
        });
        assert.equal(result.suspended, true);
        await result.completion;
        assert.equal(runtime.get(owner, "started"), accepted);
        assert.deepEqual(result.output, [String(accepted)]);
    });
}

test("bare battle start needs no call prefix or arguments", () => {
    const program = BAStard.compile({ handlers: { touch: 'start battle print "after"' } });
    assert.equal(program.handlers.touch.instructions[0].call.id, "startBattle");
});

test("battle starts are limited to Touch and Enter, including Common calls", () => {
    for (const eventName of ["movePlan", "battlePlan", "actionResolved", "mapLoad"]) {
        assert.throws(() => BAStard.compile({ functions: 'function fight start battle end',
            handlers: { [eventName]: 'call fight' } }),
        error => error.code === "HELPER_CONTEXT");
    }
    assert.doesNotThrow(() => BAStard.compile({ handlers: { enter: 'start battle' } }));
});

test("asynchronous battle results are type checked", async () => {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("guard");
    const result = runtime.run(BAStard.compile({ handlers: { touch: 'start battle' } }),
        "touch", { owner, helperContext: { encounters: {
            start: () => Promise.resolve("completed"),
        } } });
    await assert.rejects(result.completion, error => error.code === "HELPER_RESULT");
});
