"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function harness() {
    const waits = [];
    const particles = { density: 0 };
    const runtime = new BAStard.Runtime({ timers: {
        wait(durationMs) {
            let resolve;
            const completion = new Promise(callback => { resolve = callback; });
            const request = { durationMs, resolve, cancelled: false };
            completion.cancel = () => {
                request.cancelled = true;
                resolve("cancelled");
            };
            waits.push(request);
            return completion;
        },
    } });
    const owner = runtime.createScope("actor");
    const run = (source, functions = "") => runtime.run(BAStard.compile({
        functions, handlers: { touch: source },
    }), "touch", { owner, helperContext: { map: {
        setCellParticleDensity: (x, y, density) => {
            particles.density = density;
            return Number.isInteger(x) && Number.isInteger(y);
        },
    } } });
    return { runtime, owner, waits, particles, run };
}

test("timed waits accept a duration variable and resume the original program", async () => {
    const game = harness();
    const result = game.run("set delayMs to 125.5 wait delayMs milliseconds " +
        "increment resumed by 1");
    assert.equal(result.suspended, true);
    assert.equal(game.waits[0].durationMs, 125.5);
    assert.equal(game.runtime.get(game.owner, "resumed"), false);
    game.waits[0].resolve("completed");
    await result.completion;
    assert.equal(game.runtime.get(game.owner, "resumed"), 1);
});

test("timed waits preserve nested function parameters and loop positions", async () => {
    const game = harness();
    const result = game.run("call repeat 7 return total",
        "function repeat amount loop 2 times wait amount milliseconds " +
        "increment total by amount end end");
    game.waits[0].resolve("completed");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(game.waits[1].durationMs, 7);
    game.waits[1].resolve("completed");
    await result.completion;
    assert.equal(result.value, 14);
});

test("cell particles remain changed while a script is suspended", async () => {
    const game = harness();
    const result = game.run(
        "set cell particle density at 1 1 to 1 " +
        "wait 20 milliseconds set cell particle density at 1 1 to 0"
    );
    assert.equal(result.suspended, true);
    assert.deepEqual(game.particles, { density: 1 });
    game.waits[0].resolve("completed");
    await result.completion;
    assert.deepEqual(game.particles, { density: 0 });
});

for (const action of ["cancelAll", "unload", "destroy"]) {
    test(`${action} cancels the timer and prevents late continuation`, async () => {
        const game = harness();
        const result = game.run("wait 500 milliseconds set after to true");
        if (action === "cancelAll") {
            game.runtime.cancelAll();
        } else {
            game.runtime[action](game.owner);
        }
        await result.completion;
        assert.equal(game.waits[0].cancelled, true);
        game.waits[0].resolve("completed");
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(result.cancelled, true);
        assert.equal(game.runtime.get(game.owner, "after"), false);
    });
}

test("invalid durations are rejected and out-of-range waits are clamped", () => {
    for (const duration of ['"slow"', "false"]) {
        const game = harness();
        assert.throws(() => game.run(`wait ${duration} milliseconds`),
            error => error.code === "HELPER_ARGUMENT");
        assert.equal(game.waits.length, 0);
    }
    const game = harness();
    const negative = game.run("wait -1 seconds");
    assert.equal(game.waits.at(-1).durationMs, 0);
    assert.equal(negative.logs[0].code, "DURATION_CLAMPED");
    const excessive = game.run("wait 1000000 hours");
    assert.equal(game.waits.at(-1).durationMs, 2147483647);
    assert.equal(excessive.logs[0].code, "DURATION_CLAMPED");
    assert.throws(() => BAStard.compile({ handlers: { touch: "wait 500" } }),
        error => error.code === "DURATION_UNIT");
});

test("planning handlers cannot wait directly or through Common", () => {
    for (const name of ["movePlan", "battlePlan"]) {
        assert.throws(() => BAStard.compile({ handlers: {
            [name]: "wait 500 milliseconds",
        } }), error => error.code === "HELPER_CONTEXT");
        assert.throws(() => BAStard.compile({ functions:
            "function pause wait 500 milliseconds end",
        handlers: { [name]: "call pause" } }),
        error => error.code === "HELPER_CONTEXT");
    }
});

test("zero-duration default timers yield beyond the current microtask turn", async () => {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("actor");
    const result = runtime.run(BAStard.compile({ handlers: {
        touch: "wait 0 milliseconds set resumed to true",
    } }), "touch", { owner });
    assert.equal(result.suspended, true);
    await Promise.resolve();
    assert.equal(runtime.get(owner, "resumed"), false);
    await result.completion;
    assert.equal(runtime.get(owner, "resumed"), true);
});

test("suspension metadata rejects a suspending query", () => {
    assert.throws(() => new BAStard.HelperRegistry([{ id: "pauseQuery",
        phrase: "pause query", kind: "query", suspends: true,
        returns: "string", invoke: () => Promise.resolve("completed"),
    }]), error => error.code === "HELPER_REGISTRY");
    const descriptor = BAStard.helperRegistry.get("waitDuration");
    assert.equal(descriptor.suspends, true);
    assert.equal(descriptor.capability, "timers");
});
