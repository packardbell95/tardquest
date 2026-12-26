"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Editor = require("../../../scripts/editor/BAStardCodeEditor.js");
const fixture = require("../../helpers/movementFixture.cjs");

function harness() {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("guard", { kind: "entity", mapId: "room", entityId: "guard" });
    const scopes = Object.fromEntries(["world", "region", "map", "visit", "event", "battle"].map(kind =>
        [kind, runtime.createScope(kind, { kind })]));
    const context = { owner, mapId: "room", scopes };
    const run = (source, functions = "") => runtime.run(BAStard.compile({ functions, handlers: { touch: source } }), "touch", context);
    return { runtime, owner, scopes, context, run };
}

test("declarations bind every read and write path without initializing values", () => {
    const g = harness();
    g.runtime.set(g.scopes.world, "count", 9);
    assert.equal(g.run("scope count to world return count").value, 9);
    assert.equal(g.runtime.get(g.owner, "count"), false);
    const result = g.run(`scope count to world
scope child to map visit
set count to 3 increment count by 2 decrement count
call identity @guard into child
print "{{ count }}: {{ child exists }}"
temporary count clear count
return count is set`, "function identity value return value end");
    assert.deepEqual(result.output, ["4: true"]);
    assert.equal(result.value, false);
    assert.equal(g.runtime.get(g.scopes.visit, "child"), g.owner);
    assert.equal(g.runtime.get(g.owner, "child"), false);
    assert.equal(g.run("scope count to map set count to 7 set world variable count to 12 return count").value, 7);
    assert.equal(g.runtime.get(g.scopes.world, "count"), 12);
});

test("bindings belong to individual handlers and functions, including imported function units", () => {
    const g = harness();
    const program = BAStard.compile({
        functionUnits: [{ name: "library", source: "function localValue value return value end function ownerValue return value end function sharedValue scope value to world return value end" }],
        handlers: { touch: "scope value to world set value to 42 call localValue 7 into parameterValue call ownerValue into ownerValueResult call sharedValue into sharedValueResult", other: "set value to 3" },
    });
    g.runtime.run(program, "other", g.context);
    g.runtime.run(program, "touch", g.context);
    assert.equal(g.runtime.get(g.owner, "value"), 3);
    assert.equal(g.runtime.get(g.owner, "parameterValue"), 7);
    assert.equal(g.runtime.get(g.owner, "ownerValueResult"), 3);
    assert.equal(g.runtime.get(g.owner, "sharedValueResult"), 42);
    assert.deepEqual(Object.keys(program.handlers.other.bindings ?? {}), []);
});

test("prologue errors have specific codes and original source ranges", () => {
    for (const [source, code, token] of [
        ["scope value to world scope value to map", "SCOPE_DUPLICATE", "value"],
        ["scope value to world scope VALUE to map", "SCOPE_DUPLICATE", "VALUE"],
        ["set value to false scope value to map visit", "SCOPE_LATE", "scope"],
        ["if true then scope value to world end", "SCOPE_NESTED", "scope"],
        ["loop 0 times scope value to world end", "SCOPE_NESTED", "scope"],
        ["menu option 1 scope value to world end", "SCOPE_NESTED", "scope"],
        ["scope actor to world", "SCOPE_NAME", "actor"],
        ["scope @player to world", "SCOPE_NAME", "@player"],
        ["scope value to visit", "SCOPE_KIND", "visit"],
        ["scope value to nowhere", "SCOPE_KIND", "nowhere"],
        ["scope value to map visits", "SCOPE_KIND", "visits"],
        ["scope value to", "SCOPE_KIND", ""],
        ["scope value", "EXPECTED_TOKEN", ""],
    ]) {
        assert.throws(() => BAStard.compile({ sourceName: "declarations", handlers: { touch: source } }), error => {
            assert.equal(error.code, code, source);
            assert.equal(error.source.name, "declarations:touch");
            assert.equal(source.slice(error.source.start, error.source.end), token);
            return true;
        });
    }
    for (const functions of ["function work value scope value to world end", "function work scope work to world end"]) {
        assert.throws(() => BAStard.compile({ functions }), { code: "SCOPE_NAME_CONFLICT" });
    }
    assert.doesNotThrow(() => BAStard.compile("# comment\nscope value to world ### comment ### scope otherValue to map set value to 1"));
});

test("unavailable scopes diagnose declarations even if their names are unused", () => {
    const g = harness();
    for (const [kind, phrase] of [["visit", "map visit"], ["event", "event"], ["battle", "battle"]]) {
        const scopes = { ...g.scopes }; delete scopes[kind];
        assert.throws(() => g.runtime.run(BAStard.compile(`scope value to ${phrase} return true`), "main", { ...g.context, scopes }), error =>
            error.code === "SCOPE_UNAVAILABLE" && error.message.includes(phrase) && !!error.source);
    }
});

test("declared destinations retain planning restrictions, including writes through called functions", () => {
    for (const handler of ["movePlan", "movementAllowance", "battlePlan"]) {
        for (const statement of ["set value to 1", "increment value", "clear value", "temporary value"]) {
            assert.throws(() => BAStard.compile({ handlers: { [handler]: `scope value to world ${statement}` } }), { code: "HELPER_CONTEXT" });
        }
        assert.throws(() => BAStard.compile({ functions: "function change scope value to map increment value end", handlers: { [handler]: "call change" } }), { code: "HELPER_CONTEXT" });
    }
    assert.doesNotThrow(() => BAStard.compile({ handlers: { movePlan: "set scratch to 2 return false" } }));
});

test("map persists, world is shared, and map visit resets independently for each owner", () => {
    const g = fixture({ events: { movePlan: "return false" } });
    g.world.setObjectScripts(g.placement, { events: { touch: { source: `scope visits to map
scope ownVisits to map visit
scope shared to world
increment visits increment ownVisits increment shared set observedMap to visits set observedWorld to shared` } } });
    const second = g.map.addEntityPlacement("walker", 7, 3, { id: "second", scripts: structuredClone(g.placement.scripts) });
    g.bridge.apply(g.world, g.map, g.player, false);
    const fire = id => { const entity = g.map.entities.find(entity => entity.placementId === id); g.bridge.dispatch(entity.scriptOwner, entity, "touch", g.map, g.player); };
    fire(g.placement.id); fire(g.placement.id); fire(second.id);
    assert.equal(g.bridge.inspectVisit(g.placement.id).variables.ownVisits, 2);
    assert.equal(g.bridge.inspectVisit(second.id).variables.ownVisits, 1);
    const state = g.bridge.exportGameplayState();
    g.bridge.restoreGameplayState(state);
    assert.equal(g.bridge.inspectVisit(g.placement.id).variables.ownVisits, 2);
    const other = g.world.createMap(g.map.regionId, "Other", 15, 11);
    other.addEntity(g.player, 1, 9, 0); g.bridge.apply(g.world, other, g.player, true);
    g.map.addEntity(g.player, 1, 9, 0); g.bridge.apply(g.world, g.map, g.player, true);
    fire(g.placement.id);
    assert.equal(g.bridge.inspectVisit(g.placement.id).variables.ownVisits, 1);
    const observed = g.bridge.inspectEntity(g.map.id, g.placement.id).variables;
    assert.equal(observed.observedMap, 4);
    assert.equal(observed.observedWorld, 4);
    assert.equal(BAStard.STATE_VERSION, 1);
    assert.ok(!g.output.some(entry => entry.level === "error"), JSON.stringify(g.output));
});

test("postfix exists preserves live entity semantics and prefix exists remains distinct", () => {
    const g = harness();
    g.runtime.set(g.owner, "saved", g.owner);
    assert.equal(g.run('return saved exists and not false exists').value, true);
    assert.equal(g.run('return entity exists').value, true);
    g.runtime.set(g.owner, "generalReference", g.scopes.world);
    assert.equal(g.run("return exists generalReference").value, true);
    assert.throws(() => g.run("return generalReference exists"), { code: "HELPER_ARGUMENT" });
    assert.throws(() => g.run("return 42 exists"), { code: "HELPER_ARGUMENT" });
    assert.throws(() => BAStard.compile("return saved exists is true"), { code: "CHAINED_COMPARISON" });
    const other = g.runtime.createScope("other", { kind: "entity", mapId: "elsewhere", entityId: "other" });
    g.runtime.set(g.owner, "saved", other);
    assert.equal(g.run("return exists saved").value, true);
    assert.equal(g.run("return saved exists").value, false);
    g.runtime.retireEntity(other);
    assert.equal(g.run("return saved exists").value, false);
});

test("retired phrases give actionable diagnostics, with canonical contextual removal allowed", () => {
    for (const [source, code, hint] of [
        ["return entity exists @player", "RETIRED_ENTITY_EXISTS", "visitor exists"],
        ["remove entity visitor", "RETIRED_ENTITY_REMOVE", "remove visitor"],
        ["call remove entity visitor", "RETIRED_ENTITY_REMOVE", "remove visitor"],
        ["remove entity false", "RETIRED_ENTITY_REMOVE", "remove visitor"],
        ["remove entity after sequence visitor", "RETIRED_ENTITY_REMOVE", "remove visitor after sequence"],
        ["start moving visitor toward entity @player every 80 milliseconds", "RETIRED_MOVEMENT_TARGET", "toward @player"],
        ['play viewport overlay "clip" ending in outcome', "RETIRED_OVERLAY_RESULT", "into result"],
        ['play viewport overlay cue "clip" "cue" ending in outcome', "RETIRED_OVERLAY_RESULT", "into result"],
    ]) assert.throws(() => BAStard.compile(source), error => error.code === code && error.message.includes(hint) && !!error.source);
    for (const source of ["remove entity", "remove entity after sequence", 'remove entity environment dynamics entity "torch"']) assert.doesNotThrow(() => BAStard.compile(source));
});

test("editor highlights declarations and completes canonical scope, target, result and predicate slots", () => {
    const next = source => BAStard.helperRegistry.continuation(source);
    for (const source of ["", "# comment", "scope first to world ", "function first return 1 end function second "])
        assert.equal(BAStard.helperRegistry.canDeclareScope(source), true, source);
    for (const source of ["print ", "set value to ", "set value to 1\n", "if true then\n", "function first return 1 end "])
        assert.equal(BAStard.helperRegistry.canDeclareScope(source), false, source);
    assert.deepEqual(next("scope visitor ").keywords, ["to"]);
    assert.ok(next("scope visitor to ").keywords.includes("map visit"));
    assert.deepEqual(next("scope visitor to map ").keywords, ["visit"]);
    assert.ok(next("start moving visitor toward ").parameters.some(parameter => parameter.type === "entityOrFalse"));
    assert.ok(!next("start moving visitor toward ").keywords.includes("entity"));
    assert.ok(next('play viewport overlay "clip" ').keywords.includes("into"));
    assert.deepEqual(next('play viewport overlay "clip" into result and ').keywords, ["wait"]);
    const source = "return visitor ex";
    assert.ok(Editor.grammarContext(source, source.length, BAStard.helperRegistry).keywords.includes("exists"));
    assert.ok(Editor.tokens("scope visitor to map visit").some(token => token.kind === "keyword" && token.start === 0));
    assert.ok(!BAStard.helperRegistry.descriptors.filter(entry => !entry.patternOnly).some(entry => ["entity exists", "remove entity", "remove entity after sequence"].includes(entry.phrase)));
});
