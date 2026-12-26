"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const CodeEditor = require("../../../scripts/editor/BAStardCodeEditor.js");
const ProgramCache = require(
    "../../../scripts/engine/Scripting/BAStardProgramCache.js"
);

test("editor registry supports lookup and iteration without WeakMap errors", () => {
    assert.ok(CodeEditor.instances instanceof WeakMap);
    assert.ok(CodeEditor.activeEditors instanceof Set);
    assert.equal(typeof CodeEditor.activeEditors[Symbol.iterator],
        "function");
});

test("font size updates the root and rejects invalid values", () => {
    const properties = new Map();
    const editor = Object.create(CodeEditor.prototype);
    editor.root = {
        style: {
            setProperty(name, value) {
                properties.set(name, value);
            },
        },
    };
    editor.synchronizeScroll = () => {};
    editor.setFontSize(20);
    assert.equal(editor.fontSize, 20);
    assert.equal(properties.get("--bce-font-size"), "20px");
    editor.setFontSize(999);
    assert.equal(editor.fontSize, 14);
    assert.equal(properties.get("--bce-font-size"), "14px");
    editor.setFontSize("12");
    assert.equal(editor.fontSize, 12);
});

test("highlighting preserves source including whitespace and malformed input", () => {
    for (const source of [
        "", " ", "# comment\r\nset count to 7", "### unclosed",
        'print "unfinished {{ @player name',
        'print "<img src=x onerror=alert(1)>"',
        'print """first\n{{ 2 ** 3 }}\nlast"""',
    ]) {
        const tokens = CodeEditor.tokens(source);
        assert.equal(tokens.map(token => source.slice(token.start, token.end))
            .join(""), source);
        assert.ok(tokens.every(token => token.end > token.start));
    }
});

test("comments, floor division, interpolation, and quoted markers stay distinct", () => {
    const source = 'print "# {{ @player name }}" # note\nreturn 9 // 2';
    const tokens = CodeEditor.tokens(source);
    const matching = kind => tokens.filter(token => token.kind === kind)
        .map(token => source.slice(token.start, token.end));
    assert.deepEqual(matching("comment"), ["# note"]);
    assert.deepEqual(matching("reference"), ["@player"]);
    assert.deepEqual(matching("interpolation"), ["{{", "}}"]);
    assert.ok(matching("operator").includes("//"));
    assert.ok(matching("string").includes("# "));
});

test("nested quoted expressions and escaped braces do not corrupt highlighting", () => {
    const source = 'print "Literal \\{{ value }} and {{ "inner" }}"';
    const tokens = CodeEditor.tokens(source);
    assert.equal(tokens.filter(token => token.kind === "interpolation")
        .length, 2);
    assert.equal(tokens.at(-1).kind, "string");
});

test("diagnostic ranges preserve compiler offsets and clamp EOF locations", () => {
    assert.deepEqual(CodeEditor.range("print", { start: 5, end: 6 }),
        { start: 5, end: 5 });
    assert.deepEqual(CodeEditor.range("first\nsecond", { line: 2, column: 3 }),
        { start: 8, end: 9 });
    assert.deepEqual(CodeEditor.range("text", { start: -3, end: 50 }),
        { start: 0, end: 4 });
});

test("compiler errors retain original source names for each section", () => {
    assert.throws(() => BAStard.compile({
        sourceNames: { handlers: { touch: "special:touch" } },
        handlers: { touch: "set count = 1" },
    }), error => error.source.name === "special:touch" &&
        error.source.start === 10);
    assert.throws(() => BAStard.compile({
        sourceNames: { functions: "special:common" },
        functions: "function greeting return 1",
    }), error => error.source.name === "special:common");
});

test("resolved diagnostics distinguish inherited source from instance overrides", () => {
    const cache = new ProgramCache();
    const definition = { id: "guard", scripts: {
        events: { touch: { source: "set count = 1" } },
    } };
    const owner = { scripts: {} };
    let result = cache.get(owner, "map:crypt/entity:one", definition);
    assert.equal(result.diagnostics[0].source.name,
        "entityDefinition:guard:touch");
    owner.scripts = { events: { touch: { source: "### unclosed" } } };
    result = cache.get(owner, "map:crypt/entity:one", definition);
    assert.equal(result.diagnostics[0].source.name,
        "map:crypt/entity:one:touch");
    owner.scripts = { common: { source: "# use defaults" } };
    definition.scripts = { common: { source: "function bad" } };
    result = cache.get(owner, "map:crypt/entity:one", definition);
    assert.equal(result.diagnostics[0].source.name,
        "entityDefinition:guard:functions");
});

test("semantic diagnostics retain their source section and offending range", () => {
    const cache = new ProgramCache();
    const cases = [
        {
            scripts: { events: { savePlan: { source: "return true\nset a to 234" } } },
            code: "IMPURE_SAVE_PLAN", section: "world:savePlan", token: "set",
            text: "return true\nset a to 234",
        },
        {
            scripts: {
                common: { source: "function change set a to 234 end" },
                events: { savePlan: { source: "call change return true" } },
            },
            code: "IMPURE_SAVE_PLAN", section: "world:savePlan", token: "call",
            text: "call change return true",
        },
        {
            scripts: { common: { source: "function again call again end" } },
            code: "RECURSION", section: "world:functions", token: "again",
            text: "function again call again end",
        },
        {
            scripts: { common: { source: "function first second return 1 end\nfunction second return 2 end" } },
            code: "PARAMETER_NAME", section: "world:functions", token: "first",
            text: "function first second return 1 end\nfunction second return 2 end",
        },
    ];
    for (const entry of cases) {
        const { diagnostics } = cache.get({ scripts: entry.scripts }, "world");
        assert.equal(diagnostics.length, 1);
        const diagnostic = diagnostics[0];
        assert.equal(diagnostic.code, entry.code);
        assert.equal(diagnostic.source?.name, entry.section);
        assert.equal(entry.text.slice(diagnostic.source.start, diagnostic.source.end), entry.token);
    }
});

test("source limits and call graph limits preserve the originating section", () => {
    const cache = new ProgramCache();
    const oversized = cache.get({ scripts: {
        events: { savePlan: { source: "#".repeat(1_000_001) } },
    } }, "world").diagnostics[0];
    assert.equal(oversized.code, "SOURCE_LIMIT");
    assert.equal(oversized.source?.name, "world:savePlan");
    const chain = Array.from({ length: 131 }, (_, index) =>
        `function f${index} ${index < 130 ? `call f${index + 1}` : "return true"} end`).join("\n");
    const deep = cache.get({ scripts: { common: { source: chain } } }, "world")
        .diagnostics[0];
    assert.equal(deep.code, "CALL_GRAPH_LIMIT");
    assert.equal(deep.source?.name, "world:functions");
    assert.match(chain.slice(deep.source.start, deep.source.end), /^f\d+$/);
});

test("program diagnostics check every section and keep invalid programs non-executable", () => {
    const cache = new ProgramCache();
    const owner = { scripts: {
        common: { source: "function shared return 3 end" },
        events: {
            mapLoad: { source: "set load = 1" },
            mapUnload: { source: "set unload = 2" },
            savePlan: { source: "set a to 234" },
        },
    } };
    const first = cache.get(owner, "world");
    assert.equal(first.program, null);
    assert.deepEqual(first.diagnostics.map(error => error.source.name).sort(),
        ["world:mapLoad", "world:mapUnload", "world:savePlan"]);
    assert.equal(cache.get(owner, "world"), first);
    owner.scripts.events.mapUnload.source = "call shared";
    const second = cache.get(owner, "world");
    assert.deepEqual(second.diagnostics.map(error => error.source.name).sort(),
        ["world:mapLoad", "world:savePlan"]);
    owner.scripts.events.mapLoad.source = "call shared";
    owner.scripts.events.savePlan.source = "return true";
    assert.equal(cache.get(owner, "world").diagnostics.length, 0);
    assert.ok(cache.get(owner, "world").program);
});

test("diagnostic recovery leaves source and fail-fast executable compilation unchanged", () => {
    const definition = { handlers: {
        mapLoad: "set first = 1", mapUnload: "set second = 2",
    } };
    const original = structuredClone(definition);
    assert.equal(BAStard.diagnose(definition).length, 2);
    assert.deepEqual(definition, original);
    assert.throws(() => BAStard.compile(definition), error =>
        error.source.name === "BAStard:mapLoad");
    assert.deepEqual(BAStard.diagnose({ handlers: { mapLoad: "return true" } }), []);
    assert.equal(BAStard.diagnose(null)[0].code, "COMPILE_INPUT");
});

test("broken Common functions do not hide independent event errors or invent missing functions", () => {
    const cache = new ProgramCache();
    for (const common of ["function shared value return + end",
        'function shared value print "unclosed']) {
        const result = cache.get({ scripts: {
            common: { source: common },
            events: {
                mapLoad: { source: "call shared 1" },
                mapUnload: { source: "set bad = 2" },
                savePlan: { source: "set bad to 3" },
            },
        } }, "world");
        assert.equal(result.program, null);
        assert.deepEqual(result.diagnostics.map(error => error.source.name).sort(),
            ["world:functions", "world:mapUnload", "world:savePlan"]);
    }
});

test("all-section diagnostics preserve inherited sources, libraries, and handler context", () => {
    const cache = new ProgramCache();
    const defaults = { id: "guard", scripts: {
        common: { source: "function local_value return + end" },
        events: { touch: { source: "set bad = 1" } },
    } };
    const owner = { scripts: { events: {
        act: { source: '### unclosed' },
        mapLoad: { source: 'dialog "not synchronous"' },
        enter: { source: 'call shared' },
    } } };
    const result = cache.get(owner, "map:crypt/entity:one", defaults, null,
        [{ name: "world:functions", source: "function shared return 3 end" }],
        { synchronousHandlers: ["mapLoad"] });
    assert.equal(result.program, null);
    assert.deepEqual(result.diagnostics.map(error => error.source.name).sort(), [
        "entityDefinition:guard:functions", "entityDefinition:guard:touch",
        "map:crypt/entity:one:act", "map:crypt/entity:one:mapLoad",
    ]);
    assert.equal(result.diagnostics.find(error => error.source.name.endsWith(":mapLoad")).code,
        "HELPER_CONTEXT");
});


test("helper highlighting recognizes complete phrases without reserving words", () => {
    const source = 'play ### note ### sound "door" 1 ' +
        'set sound to 3 set sprite to "plain" print "play sound"';
    const tokens = CodeEditor.tokens(source, BAStard.helperRegistry);
    const keywordWords = tokens.filter(token => token.kind === "keyword")
        .map(token => source.slice(token.start, token.end));
    assert.deepEqual(keywordWords,
        ["play", "sound", "set", "to", "set", "to", "print"]);
    assert.equal(tokens.map(token => source.slice(token.start, token.end))
        .join(""), source);
});

test("cell environment descriptors drive syntax tooling", () => {
    const phrases = [
        "set cell lighting",
        "set cell fog",
        "set cell particle density",
        "set cell particles color",
        "set cell particles vertical speed",
    ];
    const registered = BAStard.helperRegistry.descriptors
        .map(descriptor => descriptor.phrase);
    for (const phrase of phrases) {
        assert.ok(registered.includes(phrase));
    }
    const source = "set cell lighting 1 2 0.1 0.2 0.3 " +
        "set cell fog 1 2 0.4 0.5 0.6 0.7 " +
        "set cell particle density at 1 2 to 0.8 " +
        "set cell particles vertical speed 1 2 -2";
    const tokens = CodeEditor.tokens(source, BAStard.helperRegistry);
    const keywordWords = tokens.filter(token => token.kind === "keyword")
        .map(token => source.slice(token.start, token.end));
    assert.deepEqual(keywordWords, [
        "set", "cell", "lighting",
        "set", "cell", "fog",
        "set", "cell", "particle", "density", "at", "to",
        "set", "cell", "particles", "vertical", "speed",
    ]);
    assert.doesNotThrow(() => BAStard.compile({ handlers: { touch: source } }));
});

test("natural inventory and equipment patterns highlight contextual words", () => {
    const source = 'set count to quantity of "small" items in inventory of ' +
        '@player if healer has an "staff" weapon equipped then ' +
        'return use "small" item on healer end ' +
        'set ringId to ring equipped by healer on left hand';
    const tokens = CodeEditor.tokens(source, BAStard.helperRegistry);
    const keywordWords = tokens.filter(token => token.kind === "keyword")
        .map(token => source.slice(token.start, token.end));
    assert.deepEqual(keywordWords, [
        "set", "to", "quantity", "of", "items", "in", "inventory", "of",
        "if", "has", "an", "weapon", "equipped", "then", "return",
        "use", "item", "on", "end", "set", "to", "ring", "equipped",
        "by", "on", "left", "hand",
    ]);
});

test("commerce statements highlight their natural-language structure", () => {
    const source = 'call sell 1 "small" item to @player for 8 bitcoins ' +
        'into sold trade with @player selling at 125 percent and buying ' +
        'at 40 percent using prices from merchantPrice';
    const tokens = CodeEditor.tokens(source, BAStard.helperRegistry);
    const keywordWords = tokens.filter(token => token.kind === "keyword")
        .map(token => source.slice(token.start, token.end));
    assert.deepEqual(keywordWords, [
        "call", "sell", "item", "to", "for", "bitcoins", "into",
        "trade", "with", "selling", "at", "percent", "and", "buying",
        "at", "percent", "using", "prices", "from",
    ]);
});

test("helper completion metadata is validated, immutable, and semantic-free",
    () => {
        const descriptor = BAStard.helperRegistry.get("playSound");
        assert.equal(descriptor.parameters[0].completionKind, "soundEffect");
        assert.ok(Object.isFrozen(descriptor.parameters[0]));
        assert.ok(BAStard.completionKinds.includes("soundEffect"));
        assert.throws(() => new BAStard.HelperRegistry([{
            id: "badCompletion", phrase: "bad completion", kind: "query",
            parameters: [{ name: "id", type: "string",
                completionKind: "notAResource" }],
            invoke: () => true,
        }]), /Invalid helper metadata/);
        assert.doesNotThrow(() => BAStard.compile({ handlers: {
            touch: 'play sound "door"',
        } }));
    });

test("resource contexts follow helper and pattern-only grammar metadata", () => {
    const context = source => CodeEditor.resourceContext(
        source,
        source.length,
        BAStard.helperRegistry
    );
    assert.equal(context("play sound ").kind, "soundEffect");
    assert.equal(context("play music ").kind, "music");
    assert.equal(context("emit sound ").kind, "soundEffect");
    assert.equal(context("emit repeating sound ").kind, "soundEffect");
    assert.equal(context("stop sound ").kind, "soundEffect");
    assert.equal(context("stop repeating sound ").kind, "soundEffect");
    assert.equal(context("use ").kind, "item");
    assert.equal(context("show viewport sprite ").kind, "sprite");
    assert.equal(context("spawn entity ").kind, "entityDefinition");
    assert.equal(context('say "Hello" as party member ').kind,
        "partyMemberDefinition");
    assert.equal(context('set cell surface 1 2 "floor" false ').kind,
        "texture");
    assert.equal(context('print "spl'), null);
    assert.equal(context('# emit repeating sound "spl'), null);
    assert.equal(context('print emit repeating sound '), null);
    assert.equal(context('return play sound '), null);
    assert.equal(context('set message to "spl'), null);
});

test("resource literal ranges preserve quotes and following clauses", () => {
    const registry = BAStard.helperRegistry;
    for (const [source, caret, expected] of [
        ["emit repeating sound ", 21, { start: 21, end: 21, partial: "" }],
        ['emit repeating sound "spl', 25,
            { start: 21, end: 25, partial: "spl" }],
        ['emit repeating sound "spl"', 25,
            { start: 21, end: 26, partial: "spl" }],
        ['emit repeating sound "spl" from @ghost', 25,
            { start: 21, end: 26, partial: "spl" }],
    ]) {
        const completion = CodeEditor.resourceContext(source, caret, registry);
        assert.deepEqual({
            start: completion.replacementStart,
            end: completion.replacementEnd,
            partial: completion.partial,
        }, expected);
    }
    assert.equal(CodeEditor.resourceInsertion('door_open'), '"door_open"');
    assert.equal(CodeEditor.resourceInsertion('ghost', "reference"), "@ghost");
    assert.equal(CodeEditor.resourceInsertion('a"b\\c'), '"a\\"b\\\\c"');
});

test("teleport contexts require statically known preceding destinations", () => {
    const context = source => CodeEditor.resourceContext(
        source, source.length, BAStard.helperRegistry
    );
    assert.deepEqual(context('teleport to region "North" map ').details,
        { regionName: "North" });
    assert.deepEqual(context('teleport to map "Castle" at entrance ').details,
        { regionName: null, mapName: "Castle" });
    assert.equal(context("return teleport to map "), null);
    assert.equal(context("teleport to region regionName map "), null);
    assert.equal(context("teleport to map destination at entrance "), null);
});
