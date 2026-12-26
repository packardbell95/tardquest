"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function fixture() {
    const runtime = new BAStard.Runtime({ randomSeed: 123 });
    const owner = runtime.createScope("owner", { kind: "entity" });
    const player = runtime.createScope("player", { kind: "entity",
        properties: { name: "Hero" } });
    const scopes = Object.fromEntries(["world", "region", "map", "event", "battle"]
        .map(kind => [kind, runtime.createScope(kind, { kind,
            properties: kind === "event" ? { name: "touch", actor: player,
                kind: "manual", entity: owner, target: player, damage: 5 } : {} })]));
    const run = source => runtime.run(BAStard.compile(source), "main", {
        owner, entities: { player }, scopes,
    });
    return { runtime, owner, player, scopes, run };
}

test("explicit variable destinations and reads work for every scope and dynamic reference", () => {
    const { run } = fixture();
    for (const target of ["@player", "recipient", "world", "region", "map", "event", "battle"]) {
        assert.equal(run(`
            set recipient to @player
            set ${target} variable reputation to 10
            increment ${target} variable reputation by 5
            decrement ${target} variable reputation by 2
            temporary ${target} variable scratch
            set ${target} variable scratch to 4
            clear ${target} variable scratch
            if ${target} variable scratch is set then return -1 end
            if ${target} variable reputation is not set then return -2 end
            set ${target} variable handle to @player
            if not exists ${target} variable handle then return -3 end
            return ${target} variable reputation
        `).value, 13, target);
    }
    assert.equal(run("set localCounter to 1 increment localCounter return localCounter").value, 2);
});

test("implicit custom scoped reads and destinations fail with source diagnostics", () => {
    for (const target of ["@player", "recipient", "world", "region", "map", "event", "battle"]) {
        for (const source of [
            `set ${target} reputation to 10`,
            `increment ${target} reputation by 5`,
            `decrement ${target} reputation by 1`,
            `clear ${target} reputation`,
            `temporary ${target} reputation`,
            `return ${target} reputation`,
            `if ${target} reputation then return true end`,
            `return exists ${target} reputation`,
            `print "{{ ${target} reputation }}"`,
            `return echo ${target} reputation`,
        ]) {
            assert.throws(() => BAStard.compile({
                functions: "function echo value return value end",
                handlers: { touch: `set recipient to @player\n${source}` },
            }), error => {
                assert.match(error.message, /variable/);
                assert.equal(error.source.line, 2);
                assert.ok(error.source.column > 0);
                return true;
            }, source);
        }
    }
});

test("registered facts and custom variables use independent stores across save and rebind", () => {
    const { runtime, player, scopes, run } = fixture();
    assert.equal(run("return @player variable name").value, false);
    assert.equal(run('set @player variable name to "Alias" return @player name').value, "Hero");
    assert.equal(run('set event variable name to "Custom" return event name').value, "touch");
    assert.equal(run('set event variable damage to 99 return event damage').value, 5);
    assert.equal(run("return event actor is @player and event target is @player").value, true);
    assert.equal(run("return event entity").value, runtime.get(scopes.event, "entity"));
    assert.equal(run("return event kind").value, "manual");
    const saved = runtime.exportState();
    runtime.replaceProperties(player, { name: "Renamed" });
    runtime.importState(saved);
    assert.equal(run("return @player name").value, "Renamed");
    assert.equal(run("return @player variable name").value, "Alias");
    // A registered fact absent from host metadata must not fall through to variables.
    run("set map variable name to 42");
    assert.equal(run("return map name").value, false);
    assert.equal(run("return map name is set").value, false);
    assert.equal(run("return map variable name is set").value, true);
});

test("standalone entity arguments do not consume the next positional variable", () => {
    const { runtime, owner, player, scopes } = fixture();
    const program = BAStard.compile({
        functions: "function choose recipient reputation return reputation end",
        handlers: { touch: "set reputation to 7 return choose @player reputation" },
    });
    assert.equal(runtime.run(program, "touch", { owner, scopes,
        entities: { player } }).value, 7);
});

test("bad RNG or scope data rejects atomically and deterministic rolls consume no state", () => {
    const game = fixture();
    game.run("set memory to 10 roll into decision roll into decision roll into decision");
    const saved = game.runtime.exportState();
    for (const randomState of [undefined, null, -1, 2 ** 32, 1.5, "42", {}, NaN, Infinity]) {
        const corrupt = structuredClone(saved);
        corrupt.randomState = randomState;
        corrupt.scopes.find(scope => scope.key === "owner").variables.memory = 999;
        assert.throws(() => game.runtime.importState(corrupt), { code: "STATE_FORMAT" });
        assert.deepEqual(game.runtime.exportState(), saved);
    }
    const corrupt = structuredClone(saved);
    corrupt.scopes.at(-1).variables.invalid = {};
    assert.throws(() => game.runtime.importState(corrupt), { code: "STATE_FORMAT" });
    assert.deepEqual(game.runtime.exportState(), saved);
    game.run(`roll 0% into value roll -20% into value roll 100% into value
        roll 200% into value roll between 7 and 7 into value`);
    assert.equal(game.runtime.exportState().randomState, saved.randomState);
    const other = fixture();
    other.runtime.importState(saved);
    assert.equal(game.run("roll into value return value").value,
        other.run("roll into value return value").value);
});
