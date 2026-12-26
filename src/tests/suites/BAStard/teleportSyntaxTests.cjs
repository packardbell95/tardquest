"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

test("teleport syntax orders region, map, position, and facing", () => {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("exit", {
        kind: "entity", mapId: "start", entityId: "exit",
    });
    const calls = [];
    const source = 'teleport to region "Dungeon" map "Crypt" ' +
        'at entrance "side" facing west print "unreachable"';
    const program = BAStard.compile({ handlers: { enter: source } });
    runtime.run(program, "enter", {
        owner, mapId: "start",
        helperContext: { navigation: { teleport: args => {
            calls.push(args);
            return true;
        } } },
    });
    assert.deepEqual(calls, [["Dungeon", "Crypt", "entrance", false,
        false, "side", "west"]]);
});

test("teleport allows preserved or explicit coordinates", () => {
    const program = BAStard.compile({ handlers: {
        enter: 'teleport to map "Crypt" at 2 3',
        touch: 'teleport to map "Crypt"',
    } });
    assert.equal(program.handlers.enter.instructions[0].call.id,
        "teleportMap");
    assert.equal(program.handlers.touch.instructions[0].call.id,
        "teleportMap");
});

test("teleport coordinates accept an optional comma", () => {
    for (const coordinates of ["2 3", "2, 3", "2,3"]) {
        const calls = [];
        const runtime = new BAStard.Runtime();
        const owner = runtime.createScope("exit", {
            kind: "entity", mapId: "start", entityId: "exit",
        });
        const source = `teleport to map "Crypt" at ${coordinates} ` +
            "facing east";
        const program = BAStard.compile({
            handlers: { enter: source },
        });
        runtime.run(program, "enter", {
            owner,
            mapId: "start",
            helperContext: { navigation: { teleport: args => {
                calls.push(args);
                return true;
            } } },
        });
        assert.deepEqual(calls, [[false, "Crypt", "coordinates", 2,
            3, false, "east"]]);
    }
});
