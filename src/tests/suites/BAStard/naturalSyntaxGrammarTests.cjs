"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Editor = require("../../../scripts/editor/BAStardCodeEditor.js");
const Cache = require("../../../scripts/engine/Scripting/BAStardProgramCache.js");
const { registry: createRegistry } = require("../../fixtures/naturalSyntaxGrammar.cjs");

function harness() {
    const calls = [];
    const registry = createRegistry(args => calls.push(args));
    const runtime = new BAStard.Runtime({ helperRegistry: registry });
    const owner = runtime.createScope("owner", { kind: "entity", mapId: "map", entityId: "guard" });
    const event = runtime.createScope("event", { kind: "event", properties: { actor: owner } });
    const run = (source, handler = "touch") => runtime.run(BAStard.compile({
        helperRegistry: registry, handlers: { [handler]: source },
    }), handler, { owner, mapId: "map", scopes: { event } });
    return { registry, runtime, owner, calls, run };
}

test("required keywords, optional recipient and spatial branches preserve native arity", () => {
    const { run, calls, owner } = harness();
    run('trigger "rebound" trigger "rebound" on actor trigger "explode" on entities at 2, 3');
    assert.deepEqual(calls, [["rebound", false, false, false],
        ["rebound", owner, false, false], ["explode", false, 2, 3]]);
    run('set cell particle density at 2 3 to 0.5');
    run('SET CELL PARTICLE DENSITY AT 2, 3 ### labels are tokens ### TO 0.5');
    assert.throws(() => run('set cell particle density at 2 3 to 2'),
        error => error.code === "HELPER_ARGUMENT");
    for (const context of ["touch", "enter", "explode", "custom"]) {
        assert.doesNotThrow(() => run('trigger "rebound"', context));
    }
    assert.throws(() => run('trigger "rebound"', "mapLoad"),
        error => error.code === "HELPER_CONTEXT");
    assert.equal(run("compute value 4 into answer return answer").value, 8);
});

test("subject predicates bind before boolean operators and preserve ordinary is comparisons", () => {
    const { run } = harness();
    for (const source of [
        'if actor is tagged with "enemy" then return true end return false',
        'if actor tagged with "enemy" then return true end return false',
        'if tagged with "enemy" then return true end return false',
        'return actor is tagged with "enemy" and 1 + 2 is 3',
        'return not actor is tagged with "other" or false',
        'return 2 is less than 3 and 4 is at least 4',
        'return false is not true',
    ]) assert.equal(run(source).value, true, source);
    assert.equal(run('return actor is false').value, false);
    assert.equal(run('set tagged to 2 return 2 is tagged').value, true);
    assert.equal(run('return entity tagged with "enemy"').value, false);
    assert.throws(() => run('return actor is tagged with "enemy" is true'),
        error => error.code === "CHAINED_COMPARISON");
});

function permutations(values) {
    return values.length ? values.flatMap((value, index) => permutations(
        values.filter((_, other) => other !== index)).map(rest => [value, ...rest])) : [[]];
}

test("lookup modifiers accept every subset and permutation with deterministic parameter order", () => {
    const { run } = harness();
    const modifiers = ["direct", "absolute", "visible"];
    for (const rank of ["closest", "farthest"]) {
        for (let mask = 0; mask < 8; ++mask) {
            const chosen = modifiers.filter((_, index) => mask & (1 << index));
            for (const order of permutations(chosen)) {
                const source = `return ${rank} ${order.join(" ")} entity tagged with "enemy"`;
                assert.deepEqual(JSON.parse(run(source).value), [
                    ...modifiers.map(modifier => chosen.includes(modifier)), "enemy",
                ], source);
            }
        }
    }
});

test("malformed grammar has actionable diagnostics at the offending source token", () => {
    const { registry } = harness();
    const cases = [
        ['trigger "x" on entities 1 2', "HELPER_KEYWORD", "1", "at"],
        ['trigger "x" on', "HELPER_KEYWORD", "", "entities"],
        ['trigger "x" on @guard on @guard', "HELPER_CLAUSE_DUPLICATE", "on", "Duplicate"],
        ['set cell particle density 1 2 to 0.5', "HELPER_KEYWORD", "1", "at"],
        ['set cell particle density at 1 2 0.5', "HELPER_KEYWORD", "0.5", "to"],
        ['set cell particle density at 1 2 to', "HELPER_ARITY", "", "value"],
        ['return closest direct visible direct entity tagged with "x"',
            "HELPER_MODIFIER_DUPLICATE", "direct", "once"],
        ['return closest sideways entity tagged with "x"', "HELPER_KEYWORD", "sideways", "entity"],
        ['trigger "x" into answer', "HELPER_STATEMENT_ONLY", "answer", "into"],
        ['call trigger "x"', "HELPER_STATEMENT_ONLY", "trigger", "statement"],
        ['return trigger "x"', "HELPER_STATEMENT_ONLY", "trigger", "expression"],
        ['set result to trigger "x"', "HELPER_STATEMENT_ONLY", "trigger", "expression"],
    ];
    for (const [source, code, token, hint] of cases) {
        const diagnostics = BAStard.diagnose({ helperRegistry: registry,
            sourceNames: { handlers: { touch: "natural:touch" } }, handlers: { touch: source } });
        const error = diagnostics[0];
        assert.equal(error.code, code, source);
        assert.equal(error.source.name, "natural:touch");
        assert.equal(source.slice(error.source.start, error.source.end), token, source);
        assert.ok(error.message.includes(hint), error.message);
    }
});

test("completion uses grammar state for prepositions, branches, modifiers and argument types", () => {
    const { registry } = harness();
    const next = source => registry.continuation(source);
    assert.deepEqual(next('trigger "x" ').keywords, ["on"]);
    assert.deepEqual(next('if true then set count to 1 trigger "x" ').keywords, ["on"]);
    assert.deepEqual(next('function react set count to 1 trigger "x" ').keywords, ["on"]);
    assert.deepEqual(next('function react trigger "x" ').keywords, ["on"]);
    assert.equal(next('trigger "x" on ').parameters[0].type, "entityOrFalse");
    assert.deepEqual(next('trigger "x" on ').keywords, ["entities"]);
    assert.deepEqual(next('trigger "x" on entities ').keywords, ["at"]);
    assert.deepEqual(next('set cell particle density ').keywords, ["at"]);
    assert.deepEqual(next('set cell particle density at 1 2 ').keywords, ["to"]);
    assert.deepEqual(next('return closest ').keywords, ["direct", "absolute", "visible", "entity"]);
    assert.deepEqual(next('return closest visible direct ').keywords, ["absolute", "entity"]);
    assert.deepEqual(next('return closest direct visible ').keywords, ["absolute", "entity"]);
    assert.deepEqual(next('return closest visible direct entity ').keywords, ["tagged"]);
    assert.deepEqual(next('if actor is ').keywords, ["tagged"]);
    assert.deepEqual(next('if actor ').keywords, ["is", "tagged"]);
    assert.deepEqual(next('if actor is tagged ').keywords, ["with"]);
    assert.deepEqual(next('if tagged ').keywords, ["with"]);
    const source = 'return closest visible d';
    assert.deepEqual(Editor.grammarContext(source, source.length, registry).keywords, ["direct"]);
    const duplicate = 'return closest visible v';
    assert.deepEqual(Editor.grammarContext(duplicate, duplicate.length, registry).keywords, []);
    const subject = 'if actor is ';
    assert.deepEqual(Editor.grammarContext(subject, subject.length, registry).keywords, ["tagged"]);
    const resource = 'return closest absolute direct entity tagged with "po';
    assert.equal(Editor.resourceContext(resource, resource.length, registry).kind, "item");
    assert.equal(Editor.resourceContext(resource, resource.length, registry).partial, "po");
    assert.ok(Editor.tokens('closest direct entity tagged with "x"', registry)
        .some(token => token.kind === "keyword" && token.start === 8));
});

test("registry validates and freezes grammar, and grammar identity invalidates cached programs", () => {
    const invoke = () => true;
    const base = { id: "test", phrase: "test", kind: "query", invoke,
        parameters: [{ name: "value", type: "string" }] };
    for (const grammar of [
        [{ parameter: "missing" }], [],
        [{ optional: [{ parameter: "value" }] }],
        [{ choice: [["on", { parameter: "value" }], ["on", { parameter: "value" }]] }],
        [{ parameter: "value" }, { parameter: "value" }],
        [{ optional: ["on", { parameter: "value" }] }, "on"],
        [{ modifiers: [{ keyword: "direct", parameter: "value" }] }, { parameter: "value" }],
    ]) assert.throws(() => new BAStard.HelperRegistry([{ ...base, grammar }]),
        error => error.code === "HELPER_REGISTRY");
    const first = new BAStard.HelperRegistry([{ ...base, grammar: ["at", { parameter: "value" }] }]);
    const second = new BAStard.HelperRegistry([{ ...base, grammar: ["on", { parameter: "value" }] }]);
    assert.notEqual(first.identity, second.identity);
    assert.ok(Object.isFrozen(first.get("test").grammar));
    assert.ok(Object.isFrozen(first.get("test").grammar[1]));
    const cache = new Cache(BAStard, null, first);
    const owner = { scripts: { events: { touch: { source: 'return test at "x"' } } } };
    const old = cache.get(owner);
    assert.ok(old.program);
    cache.helperRegistry = second;
    assert.equal(cache.get(owner).program, null);
    assert.equal(cache.get(owner).diagnostics[0].code, "HELPER_KEYWORD");
    const runtime = new BAStard.Runtime({ helperRegistry: second });
    const scope = runtime.createScope("owner", { kind: "entity" });
    assert.throws(() => runtime.run(old.program, "touch", { owner: scope }),
        error => error.code === "HELPER_VERSION");
    assert.equal(BAStard.VERSION, 35);
    assert.deepEqual(BAStard.helperRegistry.get("waitDuration").grammar,
        [{ duration: "durationMs" }]);
});
