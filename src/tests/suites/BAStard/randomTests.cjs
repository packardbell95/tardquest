"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function fixture(seed = 42) {
    const runtime = new BAStard.Runtime({ randomSeed: seed });
    const owner = runtime.createScope("owner", { kind: "entity" });
    const run = (source, event = "touch", functions = "") => runtime.run(
        BAStard.compile({ functions, handlers: { [event]: source } }),
        event, { owner }
    );
    return { runtime, owner, run };
}

test("all planned roll forms produce typed values in committed planning", () => {
    for (const event of ["touch", "battlePlan"]) {
        const { run } = fixture();
        const result = run(`
            roll into value
            roll with 2 decimal places into precise
            roll between -20 and 200 into bounded
            roll between 200 and -20 into reversed
            roll between -20 and 200 with 2 decimal places into decimalValue
            roll 25% into succeeded
            set probability to 100
            roll probability% into certain
            return certain
        `, event);
        assert.equal(result.value, true);
    }
});

test("signed 32-bit defaults include both endpoints", () => {
    const random = new BAStard.Random(0);
    random.nextWord = () => 0;
    assert.equal(random.between(), -2147483648);
    random.nextWord = () => 0xFFFFFFFF;
    assert.equal(random.between(), 2147483647);
});

test("reversed ranges have identical streams and exact decimal grids", () => {
    const forward = new BAStard.Random(1984);
    const backward = new BAStard.Random(1984);
    const seen = new Set();
    for (let index = 0; index < 500; ++index) {
        const value = forward.between(-0.02, 0.02, 2);
        assert.equal(backward.between(0.02, -0.02, 2), value);
        assert.ok([-0.02, -0.01, 0, 0.01, 0.02].includes(value));
        seen.add(value);
    }
    assert.equal(seen.size, 5);
    const before = forward.state;
    assert.equal(forward.between(0.29, 0.29, 2), 0.29);
    assert.equal(forward.between(-0.29, -0.29, 2), -0.29);
    assert.equal(forward.between(0.291, 0.309, 2), 0.3);
    assert.equal(forward.state, before);
});

test("range sampling rejects excess bit patterns instead of modulo bias", () => {
    const random = new BAStard.Random(7);
    const words = [3, 0, 2];
    random.nextWord = () => words.shift();
    assert.equal(random.between(3, 5), 3);
    assert.equal(random.between(3, 5), 5);
    assert.deepEqual(words, []);
});

test("large safe decimal ranges sample both words without Number overflow", () => {
    const random = new BAStard.Random(7);
    random.nextWord = () => 0;
    assert.equal(random.between(-2147483648, 2147483647, 6), -2147483648);
    const sequence = new BAStard.Random(9);
    for (let index = 0; index < 200; ++index) {
        const value = sequence.between(-2147483648, 2147483647, 6);
        assert.ok(Number.isFinite(value) && value >= -2147483648 && value <= 2147483647);
    }
});

test("clamped probability draws and invalid ranges leave random state unchanged", () => {
    const random = new BAStard.Random(0);
    for (const probability of [-100, -10, 0, 100, 150]) {
        assert.equal(random.percent(probability), probability >= 100);
        assert.equal(random.state, 0);
    }
    for (const probability of [Infinity, NaN, "25"]) {
        assert.throws(() => random.percent(probability), { code: "RANDOM_RANGE" });
    }
    for (const args of [[0, Infinity], [NaN, 1], [0, 1, -1], [0, 1, 7],
        [0, 1, 1.5], [0.1, 0.9, 0], [-1e20, 1e20, 6]]) {
        assert.throws(() => random.between(...args), { code: "RANDOM_RANGE" });
        assert.equal(random.state, 0);
    }
    assert.throws(() => new BAStard.Random(-1), { code: "RANDOM_STATE" });
});

test("eligibility, pricing, save policies and pure functions cannot draw randomness", () => {
    for (const event of ["canUse", "savePlan"]) {
        assert.throws(() => BAStard.compile({ handlers: {
            [event]: "roll into decision return decision",
        } }), error => ["RANDOM_CONTEXT", "IMPURE_SAVE_PLAN"].includes(error.code));
        assert.throws(() => BAStard.compile({
            functions: "function decide roll into decision return decision end",
            handlers: { [event]: "call decide into chosen return chosen" },
        }));
    }
    assert.throws(() => BAStard.compile({
        functions: "function decide roll into decision return decision end",
        handlers: { battlePlan: "return decide" },
    }), { code: "EFFECTFUL_EXPRESSION" });
    assert.throws(() => BAStard.compile({
        functions: `function price action category definitionId basePrice listedPrice customer
            roll into decision return listedPrice end`,
        handlers: { touch: "trade with @player using prices from price" },
    }), { code: "IMPURE_PRICING" });
    const { runtime, owner } = fixture();
    const program = BAStard.compile({
        functions: "function decide roll into decision return decision end",
        handlers: { battlePlan: "call decide into chosen return chosen" },
    });
    assert.throws(() => runtime.evaluateFunction(program, "decide", [], { owner }),
        { code: "IMPURE_FUNCTION" });
    assert.equal(typeof runtime.run(program, "battlePlan", { owner }).value, "number");
});

test("session random state is restored atomically and resumes the saved stream", () => {
    const game = fixture(123);
    game.run("roll into decision");
    const saved = JSON.parse(JSON.stringify(game.runtime.exportState()));
    const expected = Array.from({ length: 5 }, () => game.run("roll into decision return decision").value);
    const restored = fixture(999);
    restored.runtime.importState(saved);
    assert.deepEqual(Array.from({ length: 5 }, () =>
        restored.run("roll into decision return decision").value), expected);
    const before = restored.runtime.exportState();
    assert.throws(() => restored.runtime.importState({ ...saved, randomState: -1 }),
        { code: "STATE_FORMAT" });
    assert.deepEqual(restored.runtime.exportState(), before);
});

test("canUse assignments are local and cannot alter persistent AI memory", () => {
    const { runtime, owner, run } = fixture();
    runtime.set(owner, "memory", 8);
    assert.equal(run("set memory to 2 increment memory return memory", "canUse").value, 3);
    assert.equal(runtime.get(owner, "memory"), 8);
    assert.throws(() => BAStard.compile({ handlers: {
        canUse: "set @player variable reputation to 5 return true",
    } }), { code: "HELPER_CONTEXT" });
});

test("planning memory writes stay on the actor, including through dynamic handles", () => {
    const { runtime, owner, run } = fixture();
    const other = runtime.createScope("other", { kind: "entity" });
    runtime.set(owner, "other", other);
    runtime.set(owner, "actingEntity", owner);
    assert.equal(run("set actingEntity variable memory to 4 return memory", "battlePlan").value, 4);
    assert.throws(() => run("set other variable memory to 9", "battlePlan"),
        { code: "HELPER_CONTEXT" });
    assert.equal(runtime.get(other, "memory"), false);
    assert.throws(() => BAStard.compile({ handlers: {
        movePlan: "increment @player variable reputation",
    } }), { code: "HELPER_CONTEXT" });
});
