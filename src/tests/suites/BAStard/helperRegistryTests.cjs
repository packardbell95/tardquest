"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Cache = require("../../../scripts/engine/Scripting/BAStardProgramCache.js");
const { HelperRegistry } = BAStard;

function harness(registry = BAStard.helperRegistry) {
    const runtime = new BAStard.Runtime({ helperRegistry: registry });
    const owner = runtime.createScope("owner", {
        kind: "entity", mapId: "map", entityId: "guard_1",
        properties: { name: "Guard", x: 0, y: 4 },
    });
    const mapEvents = [];
    const context = { owner, mapId: "map",
        helperContext: { map: {
            width: 9,
            height: 9,
            isWall: (x, y) => x === 2 && y === 3,
            isExplored: (x, y) => x === 4 && y === 5,
            isOccupied: (x, y) => x === 6 && y === 7,
            entityCanSee: (observer, target) => Boolean(observer && target),
            entitySightVisibility: (observer, target) =>
                observer && target ? 0.625 : false,
            entitySightClassification: (observer, target) =>
                observer && target ? "ambiguous" : false,
            entityCanSeeCell: (observer, x, y) =>
                Boolean(observer && x === 2 && y === 3),
            cellSightVisibility: (observer, x, y) =>
                observer && x === 2 && y === 3 ? 0.5 : false,
            cellSightClassification: (observer, x, y) =>
                observer && x === 2 && y === 3 ? "ambiguous" : false,
            lightLevelAt: (x, y) => x === 2 && y === 3 ? 0.75 : false,
            setCellLighting: (...args) => {
                mapEvents.push(["lighting", ...args]);
                return args[0] >= 0 && args[0] < 9 &&
                    args[1] >= 0 && args[1] < 9;
            },
            setCellFog: (...args) => {
                mapEvents.push(["fog", ...args]);
                return args[0] >= 0 && args[0] < 9 &&
                    args[1] >= 0 && args[1] < 9;
            },
            setCellParticleDensity: (...args) => {
                mapEvents.push(["particleDensity", ...args]);
                return args[0] >= 0 && args[0] < 9 &&
                    args[1] >= 0 && args[1] < 9;
            },
            setCellParticleColor: (...args) => {
                mapEvents.push(["particleColor", ...args]); return true;
            },
            setCellParticleOpacity: (...args) => {
                mapEvents.push(["particleOpacity", ...args]); return true;
            },
            setCellParticleSize: (...args) => {
                mapEvents.push(["particleSize", ...args]); return true;
            },
            setCellParticleVerticalSpeed: (...args) => {
                mapEvents.push(["particleVerticalSpeed", ...args]);
                return true;
            },
            setCellParticleVelocity: (...args) => {
                mapEvents.push(["particleVelocity", ...args]); return true;
            },
            setCellParticleSway: (...args) => {
                mapEvents.push(["particleSway", ...args]); return true;
            },
            clearCellParticles: (...args) => {
                mapEvents.push(["clearParticles", ...args]); return true;
            },
            beginTerrainBatch: () => { mapEvents.push("begin"); return true; },
            setTerrain: (...args) => { mapEvents.push(args); return true; },
            setSurface: (...args) => { mapEvents.push(args); return true; },
            setExplored: (...args) => { mapEvents.push(args); return true; },
            commitTerrainBatch: () => { mapEvents.push("commit"); return true; },
            revealCell: (...args) => { mapEvents.push(args); return true; },
            revealMap: () => { mapEvents.push("reveal"); return true; },
        } } };
    const run = (source, functions = "", event = "main") => {
        const program = BAStard.compile({ helperRegistry: registry,
            functions, handlers: { [event]: source } });
        return runtime.run(program, event, context);
    };
    return { runtime, owner, context, run, mapEvents };
}

function commands(onCommand = () => {}, version = "1") {
    return new HelperRegistry([
        ...BAStard.helperRegistry.descriptors.filter(descriptor =>
            descriptor.kind === "query").map(descriptor => ({
            ...descriptor,
            invoke: (args, context) =>
                BAStard.helperRegistry.invoke(descriptor.id, args, context),
        })),
        { id: "playSound", phrase: "play sound", kind: "command",
            parameters: [{ name: "id", type: "string" },
                { name: "volume", type: "number", minimum: 0, maximum: 1 }],
            returns: "boolean", contexts: ["main", "touch", "enter"],
            invoke: args => {
                onCommand(args);
                return true;
            } },
        { id: "stopMusic", phrase: "stop music", kind: "command",
            invoke: () => {
                onCommand("stop");
                return true;
            } },
        { id: "setSprite", phrase: "set sprite", kind: "command",
            parameters: [{ name: "entity", type: "entityOrFalse" },
                { name: "id", type: "string" }],
            invoke: args => {
                onCommand(args);
                return true;
            } },
    ], version);
}

const throwsCode = (callback, code) => assert.throws(callback,
    error => error.code === code);

test("cell queries validate bounds without asking terrain reachability", () => {
    const { run } = harness();
    assert.equal(run("return cell at 6 4").value, "6,4");
    assert.equal(run("return cell at -1 4").value, false);
    assert.equal(run("return cell at 9 4").value, false);
    throwsCode(() => run("return cell at 1.5 4"), "HELPER_ARGUMENT");
    throwsCode(() => run('return cell at "6" 4'), "HELPER_ARGUMENT");
});

test("terrain helpers accept coordinate commas and dispatch bounded operations",
    () => {
    const { run, mapEvents } = harness();
    assert.equal(run("return cell is wall at 2, 3").value, true);
    assert.equal(run("return cell is explored at 4 5").value, true);
    assert.equal(run("return cell is occupied at 6, 7").value, true);
    run('begin terrain batch set cell terrain 1, 2 "floor" ' +
        'set cell surface 1, 2 "floor" false "rubble" ' +
        "set cell explored 1, 2 true " +
        "commit terrain batch into committed reveal cell 1, 2 1 " +
        "reveal current map");
    assert.equal(run("reveal current map into revealed return revealed").value,
        true);
    assert.deepEqual(mapEvents, [
        "begin",
        [1, 2, "floor"],
        [1, 2, "floor", false, "rubble"],
        [1, 2, true],
        "commit",
        [1, 2, 1],
        "reveal",
        "reveal",
    ]);
});

test("cell environment commands apply synchronously and validate arguments",
    () => {
    const { run, mapEvents } = harness();
    const result = run(
        "set cell lighting 1 2 0.4 0.3 0.2 " +
        "set cell fog 1 2 0.7 0.3 0.4 0.5 " +
        "set cell particle density at 1 2 to 0.8 " +
        "set cell particles color 1 2 0.2 0.6 1 " +
        "set cell particles opacity 1 2 0.7 " +
        "set cell particles size 1 2 4 " +
        "set cell particles vertical speed 1 2 -2 " +
        "set cell particles velocity 1 2 1 -1 " +
        "set cell particles sway 1 2 0.25 3 " +
        "clear cell particles 1 2 into changed " +
        "return changed"
    );
    assert.equal(result.value, true);
    assert.deepEqual(mapEvents, [
        ["lighting", 1, 2, 0.4, 0.3, 0.2],
        ["fog", 1, 2, 0.7, 0.3, 0.4, 0.5],
        ["particleDensity", 1, 2, 0.8],
        ["particleColor", 1, 2, 0.2, 0.6, 1],
        ["particleOpacity", 1, 2, 0.7],
        ["particleSize", 1, 2, 4],
        ["particleVerticalSpeed", 1, 2, -2],
        ["particleVelocity", 1, 2, 1, -1],
        ["particleSway", 1, 2, 0.25, 3],
        ["clearParticles", 1, 2],
    ]);
    assert.equal(run(
        "set cell particle density at 99 2 to 0.5 into changed return changed"
    ).value, false);
    assert.equal(run(
        "set cell lighting 99 2 0.4 0.3 0.2 into changed return changed"
    ).value, false);
    throwsCode(() => run("set cell fog 1 2 1.1 0 0 0"),
        "HELPER_ARGUMENT");
    throwsCode(() => run(
        "set cell particle density at 1 2 to nope"
    ), "HELPER_ARGUMENT");
    assert.equal(run(
        "set cell particles size 1 2 16 into changed return changed"
    ).value, true);
    throwsCode(() => run("set cell particles size 1 2 17"),
        "HELPER_ARGUMENT");
    assert.throws(() => run("set cell lighting 1 2 0.4 0.3"));
});

test("entity queries support ordinary variables and active authored references", () => {
    const { run } = harness();
    assert.equal(run("set selectedEntity to @guard_1 return selectedEntity exists").value,
        true);
    assert.equal(run("return entity name @guard_1").value, "Guard");
    assert.equal(run("return entity x @guard_1").value, 0);
    assert.equal(run('return "{{ entity name @guard_1 }}"').value, "Guard");
    assert.equal(run("return @missing exists").value, false);
});

test("spawning supports default and explicit party-variant forms", () => {
    const { run, context } = harness();
    const calls = [];
    context.helperContext.map.spawnEntity = (...args) => {
        args.pop(); // Invocation context carries diagnostics and omission flags.
        calls.push(args);
        return context.owner;
    };
    assert.equal(run(
        "spawn entity \"rat\" at cell 2 3 facing north print \"next\""
    ).output[0], "next");
    assert.deepEqual(calls.shift(), ["rat", false, 2, 3, 0, false]);
    assert.equal(run(
        'set variant to "pack" set spawnX to 4 set spawnY to 5 ' +
        'set spawnDirection to 2 ' +
        "spawn entity \"rat\" at cell spawnX spawnY facing direction spawnDirection as party variant variant into spawned " +
        'return spawned exists'
    ).value, true);
    assert.deepEqual(calls.shift(), ["rat", "pack", 4, 5, 2, false]);
    assert.equal(run(
        "call spawn entity \"rat\" at cell 6 7 facing east into spawned " +
        'return spawned exists'
    ).value, true);
    assert.deepEqual(calls.shift(), ["rat", false, 6, 7, 1, false]);
    assert.throws(() => BAStard.compile(
        "spawn entity \"rat\" at cell 2 3 facing direction print \"not direction\""
    ), error => error.code === "HELPER_ARITY");
    assert.throws(() => BAStard.compile(
        "spawn entity \"rat\" at cell 2 3 facing north as party variant \"pack\" 99"
    ));
    assert.throws(() => run("spawn entity \"rat\" at cell 2 3 facing direction \"north\""),
        error => error.code === "HELPER_ARGUMENT");
});

test("sight helpers expose entity, cell, and illumination queries", () => {
    const { run } = harness();
    assert.equal(run(
        "return entity can see @guard_1 @guard_1"
    ).value, true);
    assert.equal(run(
        "return entity sight visibility @guard_1 @guard_1"
    ).value, 0.625);
    assert.equal(run(
        "return entity sight classification @guard_1 @guard_1"
    ).value, "ambiguous");
    assert.equal(run("return entity can see cell @guard_1 2 3").value,
        true);
    assert.equal(run("return cell sight visibility @guard_1 2 3").value,
        0.5);
    assert.equal(run("return cell sight classification @guard_1 2 3").value,
        "ambiguous");
    assert.equal(run("return light level at 2 3").value, 0.75);
    assert.equal(run(
        "return entity sight visibility @missing @guard_1"
    ).value, false);
});

test("spatial sound helper dispatches event, coordinate, and entity emissions", () => {
    const { run, context } = harness();
    const calls = [];
    context.helperContext.audio = {
        emitSound: (id, source, commandContext) => {
            calls.push([id, source, commandContext.owner]);
            return true;
        },
    };
    assert.equal(run('emit sound "step"').value, false);
    assert.equal(run('emit sound "bell" from cell 2 3').value, false);
    assert.equal(run('emit sound "bell" from cell 2, 3').value, false);
    assert.equal(run('emit sound "growl" from @guard_1').value, false);
    assert.deepEqual(calls, [
        ["step", { kind: "eventEntity", entity: false, x: false, y: false },
            context.owner],
        ["bell", { kind: "cell", entity: false, x: 2, y: 3 },
            context.owner],
        ["bell", { kind: "cell", entity: false, x: 2, y: 3 },
            context.owner],
        ["growl", { kind: "entity", entity: context.owner, x: false, y: false },
            context.owner],
    ]);
    assert.throws(() => BAStard.compile('emit sound at "legacy" 2 3'),
        error => error.code === "EXPECTED_EXPRESSION");
    assert.throws(() => BAStard.compile('emit sound from "legacy" @guard_1'),
        error => error.code === "EXPECTED_EXPRESSION");
});

test("repeating spatial emit and owner-scoped stop grammar dispatch filters", () => {
    const { run, context } = harness();
    const calls = [];
    context.helperContext.audio = {
        emitRepeatingSound: (id, source, commandContext) => {
            calls.push(["emit", id, source, commandContext.owner]);
            return true;
        },
        stopSpatialSound: (id, source, graceful, commandContext) => {
            calls.push(["stop", id, source, graceful, commandContext.owner]);
            return true;
        },
        playSound: id => { calls.push(["play", id]); return true; },
    };
    run('emit repeating sound "wind" from cell 12, 7');
    run('emit repeating sound "hum" from @guard_1');
    run('stop repeating sound "wind" at cell 12, 7');
    run('stop repeating sound');
    run('stop sound "hum"');
    run('stop sound at cell 12 7');
    run('stop sound play sound "door"');
    assert.deepEqual(calls, [
        ["emit", "wind", { kind: "cell", entity: false, x: 12, y: 7 },
            context.owner],
        ["emit", "hum", { kind: "entity", entity: context.owner,
            x: false, y: false }, context.owner],
        ["stop", "wind", { kind: "cell", x: 12, y: 7 }, true,
            context.owner],
        ["stop", false, { kind: "any", x: false, y: false }, true,
            context.owner],
        ["stop", "hum", { kind: "any", x: false, y: false }, false,
            context.owner],
        ["stop", false, { kind: "cell", x: 12, y: 7 }, false,
            context.owner],
        ["stop", false, { kind: "any", x: false, y: false }, false,
            context.owner],
        ["play", "door"],
    ]);
});

test("persuasion helpers query phrase membership and control battle lifecycle",
    () => {
        const { run, context } = harness();
        const events = [];
        context.helperContext.battle = {
            usedUtterance: id => ["grufta", "moi", "klik"].includes(id),
            leave: () => { events.push("leave"); return true; },
            end: () => { events.push("end"); return true; },
        };
        const source = 'if player used utterance "moi" then leave battle end ' +
            'if player used utterance "skrak" then return false end ' +
            'end battle return true';
        assert.equal(run(source, "", "persuade").value, true);
        assert.deepEqual(events, ["leave", "end"]);
    });

test("queries tolerate stale/cross-map entities but reject wrong scope types", () => {
    const { runtime, owner, run } = harness();
    const other = runtime.createScope("other", {
        kind: "entity", mapId: "otherMap", entityId: "other",
    });
    runtime.set(owner, "chosenHandle", other);
    assert.equal(run("return chosenHandle exists").value, false);
    runtime.unload(other);
    assert.equal(run("return entity name chosenHandle").value, false);
    const world = runtime.createScope("world", { kind: "world" });
    runtime.set(owner, "chosenHandle", world);
    throwsCode(() => run("return chosenHandle exists"), "HELPER_ARGUMENT");
});

test("bare commands and explicit calls share fixed arity and effects", () => {
    const events = [];
    const { run } = harness(commands(args => events.push(args)));
    run('play sound "door" 0.5 stop music call play sound "step" 1');
    assert.deepEqual(events, [["door", 0.5], "stop", ["step", 1]]);
    throwsCode(() => run('play sound "door" stop music'), "HELPER_ARITY");
    throwsCode(() => run('play sound "door" 2'), "HELPER_ARGUMENT");
});

test("built-in assignment headers survive helper prefixes", () => {
    const events = [];
    const { run, runtime, owner } = harness(commands(args => events.push(args)));
    run('set sprite to "default" set sprite @guard_1 "shadow"');
    assert.equal(runtime.get(owner, "sprite"), "default");
    assert.equal(events.length, 1);
});

test("command boundaries do not become optional return expressions", () => {
    const events = [];
    const { run } = harness(commands(args => events.push(args)));
    assert.equal(run("set stop to 7 return stop").value, 7);
    assert.equal(run("return stop music").value, false);
    assert.deepEqual(events, []);
});

test("longest phrase, comments and case use token matching", () => {
    const registry = new HelperRegistry([
        { id: "short", phrase: "sample value", kind: "query",
            returns: "number", invoke: () => 1 },
        { id: "long", phrase: "sample value extra", kind: "query",
            returns: "number", invoke: () => 2 },
    ]);
    assert.equal(harness(registry).run("return SAMPLE ### note ### value\nextra").value, 2);
    assert.equal(harness(registry).run("return sample value").value, 1);
    throwsCode(() => harness(registry).run('return sample "value"'),
        "UNKNOWN_STATEMENT");
});

test("commands are forbidden in decision handlers through Common functions", () => {
    const { run } = harness(commands());
    throwsCode(() => run('play sound "door" 1', "", "movePlan"), "HELPER_CONTEXT");
    throwsCode(() => run("call react", 'function react play sound "door" 1 end',
        "battlePlan"), "HELPER_CONTEXT");
    throwsCode(() => run("return react", 'function react stop music return 1 end'),
        "EFFECTFUL_EXPRESSION");
});

test("movement commit events allow synchronous effects but reject suspension", () => {
    assert.doesNotThrow(() => BAStard.compile({ handlers: {
        beforeMove: 'print "leaving"',
        afterMove: 'emit sound "step"',
    } }));
    for (const eventName of ["beforeMove", "afterMove"]) {
        assert.throws(() => BAStard.compile({ handlers: {
            [eventName]: "wait 1 milliseconds",
        } }), error => error.code === "HELPER_CONTEXT");
        assert.throws(() => BAStard.compile({ handlers: {
            [eventName]: 'play sound performance "step"',
        } }), error => error.code === "HELPER_CONTEXT");
    }
    assert.throws(() => BAStard.compile({ handlers: {
        movePlan: 'emit sound "step"',
    } }), error => error.code === "HELPER_CONTEXT");
});

test("runtime rejects incompatible helper registries", () => {
    const registry = commands();
    const { runtime, context } = harness(registry);
    const program = BAStard.compile({ helperRegistry: registry,
        handlers: { touch: 'play sound "door" 1' } });
    const restricted = new HelperRegistry(registry.descriptors.map(entry => ({
        ...entry, invoke: () => true,
    })), "changed");
    const other = harness(restricted);
    throwsCode(() => other.runtime.run(program, "touch", other.context),
        "HELPER_VERSION");
    assert.equal(runtime.run(program, "touch", context).returned, false);
});

test("missing capabilities, bad native results and promises fail at source", () => {
    const { runtime, context } = harness();
    const program = BAStard.compile("return cell at 1 2");
    throwsCode(() => runtime.run(program, "main", { ...context,
        helperContext: {} }), "HELPER_CAPABILITY");
    for (const result of [{ arbitrary: true }, Promise.resolve(true)]) {
        const registry = new HelperRegistry([{ id: "bad", phrase: "bad result",
            kind: "query", returns: "boolean", invoke: () => result }]);
        assert.throws(() => harness(registry).run("return bad result"),
            error => error.code === "HELPER_RESULT" && error.source.start === 7);
    }
});

test("registry metadata is immutable and invalid descriptors are rejected", () => {
    const registry = commands();
    assert.equal(Object.isFrozen(registry.descriptors[0].parameters), true);
    const entry = { id: "test", phrase: "test phrase", kind: "query",
        invoke: () => true };
    throwsCode(() => new HelperRegistry([entry, entry]), "HELPER_REGISTRY");
    throwsCode(() => new HelperRegistry([{ ...entry, phrase: "test then" }]),
        "HELPER_REGISTRY");
    throwsCode(() => new HelperRegistry([{ ...entry, returns: "object" }]),
        "HELPER_REGISTRY");
});

test("registry identity participates in program cache invalidation", () => {
    const cache = new Cache();
    const owner = { scripts: { common: { source: "" },
        events: { touch: { source: "return cell at 1 2" } } } };
    const first = cache.get(owner);
    assert.equal(cache.get(owner), first);
    cache.helperRegistry = commands(() => {}, "2");
    const second = cache.get(owner);
    assert.notEqual(second, first);
    assert.notEqual(second.program.helperIdentity, first.program.helperIdentity);
});
