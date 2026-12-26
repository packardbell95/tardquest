"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function harness() {
    const requests = [];
    const runtime = new BAStard.Runtime({ timers: {
        wait(durationMs) {
            requests.push(["wait", durationMs]);
            return Promise.resolve("completed");
        },
    } });
    const owner = runtime.createScope("actor");
    const helperContext = {
        overlays: {
            flashSprite: (...args) => {
                requests.push(["flash", ...args]);
                return true;
            },
            transitionEffect: (...args) => {
                requests.push(["transition", ...args]);
                return true;
            },
            pulseEffect: (...args) => {
                requests.push(["pulse", ...args]);
                return true;
            },
            shake: (...args) => {
                requests.push(["shake", ...args]);
                return true;
            },
        },
        sequences: {
            move: (...args) => {
                requests.push(["move", ...args]);
                return "movement-task";
            },
            track: (...args) => {
                requests.push(["track", ...args]);
                return "facing-task";
            },
            waitEvent: (...args) => {
                requests.push(["event", ...args]);
                return Promise.resolve("event");
            },
        },
    };
    const run = source => runtime.run(BAStard.compile({
        handlers: { touch: source },
    }), "touch", { owner, helperContext });
    return { requests, runtime, owner, run };
}

test("singular, plural, fractional, and variable durations normalize to ms", () => {
    const game = harness();
    game.run('set delay to 0.5 flash viewport sprite "spark" delay seconds');
    game.run('shake viewport 1 minute 8');
    game.run('transition scene effect "drunkenness" 1 1 hour');
    game.run('pulse scene effect "drunkenness" 1 1 second 2 minutes 0.5 hours');
    assert.deepEqual(game.requests, [
        ["flash", "spark", 500],
        ["shake", 60000, 8],
        ["transition", "drunkenness", 1, 3600000],
        ["pulse", "drunkenness", 1, 1000, 120000, 600000],
    ]);
});

test("movement, tracking and event deadlines can use different units", () => {
    const game = harness();
    game.run('start moving false toward cell 4 2 every 0.08 seconds ' +
        'within 20 seconds into travel');
    game.run('track player facing toward false every 80 milliseconds ' +
        'within 1 minute into facing');
    game.run('wait for event "finish" within 2 minutes into eventResult');
    assert.deepEqual(game.requests, [
        ["move", false, "location", "4,2", 80, 20000],
        ["track", false, 80, 60000],
        ["event", "finish", 120000],
    ]);
});

test("out-of-range durations clamp and emit source-located warnings", () => {
    const game = harness();
    const result = game.run('shake viewport -1 seconds 6 ' +
        'pulse scene effect "drunkenness" 1 1 hour 2 hours 3 hours');
    assert.deepEqual(game.requests, [
        ["shake", 0, 6],
        ["pulse", "drunkenness", 1, 600000, 600000, 600000],
    ]);
    assert.equal(result.logs.length, 4);
    for (const entry of result.logs) {
        assert.equal(entry.level, "warn");
        assert.equal(entry.code, "DURATION_CLAMPED");
        assert.equal(entry.source.line, 1);
        assert.match(entry.message, /clamped to .* milliseconds/);
    }
});

test("cadence clamps after conversion and fractional ms are rounded", () => {
    const game = harness();
    const result = game.run('start moving false toward cell 4 2 ' +
        'every 0.001 seconds within 3 minutes into travel');
    assert.deepEqual(game.requests, [
        ["move", false, "location", "4,2", 16, 120000],
    ]);
    assert.equal(result.logs.length, 2);
    const second = game.run('track player facing toward false ' +
        'every 0.0165 seconds within 0.125 seconds into facing');
    assert.deepEqual(game.requests.at(-1), ["track", false, 17, 125]);
    assert.equal(second.logs.length, 0);
});

test("explicit units required in every duration-bearing helper", () => {
    for (const source of [
        'wait 10',
        'start moving false toward cell 4 2 every 50',
        'track player facing toward false every 80 milliseconds within 10',
        'wait for event "done" within 1',
        'flash viewport sprite "spark" 500',
        'shake viewport 500 8',
        'transition scene effect "drunkenness" 1 300',
        'pulse scene effect "drunkenness" 1 100 200 300',
        'wait 1 fortnight',
    ]) {
        assert.throws(() => BAStard.compile(source),
            error => error.code === "DURATION_UNIT", source);
    }
});

test("the grammar suggests all supported time units after a quantity", () => {
    const completion = BAStard.helperRegistry.continuation('wait 10 ');
    assert.ok(completion);
    for (const name of ["millisecond", "milliseconds", "second", "seconds",
        "minute", "minutes", "hour", "hours"]) {
        assert.ok(completion.keywords.includes(name), name);
    }
});
