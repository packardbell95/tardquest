"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const flush = () => new Promise(resolve => setImmediate(resolve));
function harness(configuration = {}) {
    const runtime = new BAStard.Runtime(configuration);
    const owner = runtime.createScope("speaker");
    const sessions = [];
    const menus = { open(definition) {
        const session = { definition, closed: false, next(updated) {
            session.definition = updated;
            const completion = new Promise(resolve => { session.select = resolve; });
            completion.cancel = () => { session.closed = true; };
            return completion;
        }, close() { session.closed = true; } };
        sessions.push(session);
        return session;
    } };
    const run = source => runtime.run(BAStard.compile({
        handlers: { touch: source },
    }), "touch", { owner, helperContext: { menus } });
    return { runtime, owner, sessions, run };
}

test("persistent actions refresh text and labels until explicitly closed", async () => {
    const game = harness();
    const result = game.run(`set visits to 0
        menu "Shop" text "Visits {{ visits }}"
            option "Visit {{ visits }}" description "Browse stock"
                increment visits
            option "Leave" close menu
        end print "after"`);
    assert.equal(result.suspended, true);
    const session = game.sessions[0];
    assert.equal(session.definition.options[0].description, "Browse stock");
    session.select(0);
    await flush();
    assert.equal(game.sessions.length, 1);
    assert.equal(session.definition.text, "Visits 1");
    assert.equal(session.definition.options[0].label, "Visit 1");
    assert.deepEqual(result.output, []);
    session.select(1);
    await result.completion;
    assert.equal(session.closed, true);
    assert.deepEqual(result.output, ["after"]);
});

test("nested Back restores parent and option action continues", async () => {
    const game = harness();
    const result = game.run(`menu option "Child"
        menu "Child" option "Exit" close menu end
        print "child finished"
        option "Leave" close menu end print "done"`);
    const parent = game.sessions[0];
    parent.select(0);
    await flush();
    game.sessions[1].select(false);
    await flush();
    assert.equal(game.sessions[1].closed, true);
    assert.equal(parent.closed, false);
    assert.deepEqual(result.output, ["child finished"]);
    parent.select(false);
    await result.completion;
    assert.deepEqual(result.output, ["child finished", "done"]);
});

test("many menu selections get fresh bounded budgets without script loops", async () => {
    const game = harness({ maxOperations: 30, maxLoopIterations: 2 });
    const result = game.run(`menu option "Again" increment visits
        option "Leave" close menu end`);
    for (let index = 0; index < 20; ++index) {
        game.sessions[0].select(0);
        await flush();
    }
    game.sessions[0].select(1);
    await result.completion;
    assert.equal(game.runtime.get(game.owner, "visits"), 20);
    assert.ok(result.operations > 30);
});

test("return and cancellation close every active menu frame", async () => {
    const game = harness();
    const returned = game.run('menu option "Return" return 5 end');
    game.sessions[0].select(0);
    await returned.completion;
    assert.equal(returned.value, 5);
    assert.equal(game.sessions[0].closed, true);
    const cancelled = game.run('menu option "Child" menu option "Wait" print "x" end end');
    game.sessions[1].select(0);
    await flush();
    game.runtime.cancelAll();
    await cancelled.completion;
    assert.equal(cancelled.cancelled, true);
    assert.equal(game.sessions[1].closed, true);
    assert.equal(game.sessions[2].closed, true);
});

test("menu syntax, context and host capability errors identify their source", () => {
    for (const source of ['close menu', 'menu option "A" print "x"',
        'menu text "hi" description "bad" end']) {
        assert.throws(() => BAStard.compile({ handlers: { touch: source } }));
    }
    assert.throws(() => BAStard.compile({ handlers: {
        battlePlan: 'menu option "Attack" end',
    } }), error => error.code === "HELPER_CONTEXT");
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("speaker");
    const program = BAStard.compile({ handlers: { touch: 'menu end' } });
    assert.throws(() => runtime.run(program, "touch", { owner }),
        error => error.code === "HELPER_CAPABILITY");
});


test("breaking an outer loop releases the menu before later work", async () => {
    const game = harness();
    const result = game.run('loop 2 times menu option "Break" break end end print "after"');
    game.sessions[0].select(0);
    await result.completion;
    assert.equal(game.sessions[0].closed, true);
    assert.deepEqual(result.output, ["after"]);
});

test("invalid selection closes frames without running an action", async () => {
    const game = harness();
    const result = game.run('menu option "Action" print "unexpected" end');
    game.sessions[0].select(9);
    await assert.rejects(result.completion,
        error => error.code === "HELPER_RESULT");
    assert.equal(game.sessions[0].closed, true);
    assert.deepEqual(result.output, []);
});
