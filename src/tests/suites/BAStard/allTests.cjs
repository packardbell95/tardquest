"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function environment(configuration = {}) {
    const runtime = new BAStard.Runtime(configuration);
    const world = runtime.createScope("world", { kind: "world" });
    const map = runtime.createScope("crypt", { kind: "map" });
    const owner = runtime.createScope("crypt:guard", {
        entityId: "guard", mapId: "crypt",
    });
    const player = runtime.createScope("crypt:player", {
        entityId: "player", mapId: "crypt", properties: { name: "Adventurer", hp: 15 },
    });
    const context = { owner, scopes: { world, map } };
    const run = (source, functions = "", options = {}) => runtime.run(
        BAStard.compile({ functions, handlers: { main: source } }),
        "main", { ...context, ...options }
    );
    return { runtime, owner, world, map, player, context, run };
}

function expectError(callback, code) {
    assert.throws(callback, error => {
        assert.ok(error instanceof BAStard.ScriptError, String(error));
        assert.equal(error.code, code);
        return true;
    });
}

test("browser classic script and CommonJS expose the same public API", () => {
    const sandbox = vm.createContext({});
    const source = fs.readFileSync(path.join(__dirname,
        "../../../scripts/engine/Scripting/BAStard.js"), "utf8");
    vm.runInContext(source, sandbox);
    assert.equal(vm.runInContext("BAStard.VERSION", sandbox), BAStard.VERSION);
    assert.equal(vm.runInContext(`
        const runtime = new BAStard.Runtime();
        const owner = runtime.createScope("world", {kind: "world"});
        runtime.run(BAStard.compile("return 42"), "main", {owner}).value;
    `, sandbox), 42);
});

test("statement boundaries do not depend on whitespace layout", () => {
    const source = "set count to 2 if count is 2 then increment count end return count";
    assert.equal(environment().run(source).value, 3);
    assert.equal(environment().run(source.replaceAll(" ", "\n")).value, 3);
    assert.equal(environment().run("SET count TO 2 RETURN count").value, 2);
});

test("required words and misplaced punctuation report diagnostics", () => {
    expectError(() => BAStard.compile("set count = 1"), "EXPECTED_TOKEN");
    expectError(() => BAStard.compile("if true print 1 end"), "EXPECTED_TOKEN");
    for (const source of ["print (1)", "print 1;"]) {
        expectError(() => BAStard.compile(source), "UNEXPECTED_CHARACTER");
    }
    expectError(() => BAStard.compile("print 1, 2"),
        "UNKNOWN_STATEMENT");
    assert.throws(() => BAStard.compile("print 1\nset count = 2"), error => {
        assert.equal(error.source.line, 2);
        assert.equal(error.source.column, 11);
        return true;
    });
});

test("line and block comments coexist with floor division and string contents", () => {
    const result = environment().run(`
        # ignored return 0
        ### block
            return 0 ###
        print "# not a comment // {{ 7 // 2 }}"
        return 7 // 2
    `);
    assert.equal(result.value, 3);
    assert.deepEqual(result.output, ["# not a comment // 3"]);
    expectError(() => BAStard.compile("### no end"), "UNTERMINATED_COMMENT");
});

test("strings interpolate expressions and nested quoted strings", () => {
    const result = environment().run(String.raw`
        set amount to 7
        print "Hello, {{ @player name }}. {{ amount + 1 }} {{ "yes" }}"
        print "\{{ literal }} \"quoted\" \\ \n \t"
        return "{single braces}"
    `);
    assert.deepEqual(result.output, [
        "Hello, Adventurer. 8 yes", '{{ literal }} "quoted" \\ \n \t',
    ]);
    assert.equal(result.value, "{single braces}");
});

test("triple strings dedent literal text before inserting multiline values", () => {
    const result = environment().run(`
        set value to "a\\nb"
        print """
            🙂 {{ value }}
              next
            """
    `);
    assert.deepEqual(result.output, ["🙂 a\nb\n  next"]);
});

test("missing values read as false, without inserting a variable", () => {
    const { run, runtime, owner } = environment();
    const result = run(`
        set sum to 1 + absent
        set copy to absent
        print "{{ absent }}"
        if absent is false then set matched to true end
        return absent is set
    `);
    assert.equal(runtime.get(owner, "sum"), 1);
    assert.equal(runtime.get(owner, "copy"), false);
    assert.equal(runtime.has(owner, "copy"), true);
    assert.equal(runtime.has(owner, "absent"), false);
    assert.equal(runtime.get(owner, "matched"), true);
    assert.equal(result.value, false);
    assert.deepEqual(result.output, ["false"]);
});

test("equality compares type and value without coercion", () => {
    for (const [expression, expected] of [
        ["false is 0", false], ["true is 1", false],
        ["false is false", true], ['false is ""', false],
        ['"" is ""', true], ["absent is false", true],
        ["false is not 0", true],
        ['false is "false"', false], ['0 is "0"', false],
        ['absent is ""', false], ["absent is not set", true],
        ['"ant" is less than "bee"', true],
    ]) {
        assert.equal(environment().run(`return ${expression}`).value, expected,
            expression);
    }
});

test("logical operators short circuit and return booleans", () => {
    const { run } = environment();
    assert.equal(run("return false and 1 / 0").value, false);
    assert.equal(run("return true or 1 / 0").value, true);
    assert.equal(run("return 2 and 4").value, true);
    assert.equal(run("return not 4 is 4").value, false);
    assert.equal(run('if "" then return 1 else return 2 end').value, 2);
});

test("arithmetic precedence, powers, floor division, and modulo", () => {
    const cases = [
        ["2 + 3 * 4", 14], ["2 ** 3 ** 2", 512], ["-2 ** 2", -4],
        ["2 ** -2", 0.25], ["0 ** 0", 1], ["-7 // 3", -3],
        ["7 // -3", -3], ["-7 mod 3", 2], ["7 mod -3", -2],
        ["-6 mod 3", 0], ["1.5 + 2.5", 4], ["true + 2", 3],
        ["1e2 / 4", 25],
    ];
    for (const [expression, expected] of cases) {
        assert.equal(environment().run(`return ${expression}`).value,
            expected, expression);
    }
    for (const operator of ["/", "//", "mod"]) {
        expectError(() => environment().run(`return 1 ${operator} 0`),
            "DIVISION_BY_ZERO");
    }
    expectError(() => environment().run('return "a" + "b"'), "NUMERIC_TYPE");
    expectError(() => environment().run("return 10 ** 1000"), "NUMBER_RANGE");
});

test("bitwise words preserve signed and unsigned results", () => {
    for (const [expression, expected] of [
        ["4294967295 & 1", 1], ["4294967295 | 0", -1], ["5 ^ 3", 6],
        ["~0", -1], ["1 << 31", -2147483648], ["-1 >> 1", -1],
        ["-1 >>> 1", 2147483647], ["-1 >>> 0", 4294967295],
        ["4 & 4 is not 0", true], ["1 + 1 << 2", 8],
        ["true & false", 0],
    ]) {
        assert.equal(environment().run(`return ${expression}`).value,
            expected, expression);
    }
});

test("bitwise operands and shift counts are validated before JS conversion", () => {
    for (const value of ["1.5", "4294967296", "-2147483649"]) {
        expectError(() => environment().run(`return ${value} & 1`), "BITWISE_WORD");
    }
    for (const value of ["-1", "32", "1.5", "4294967296"]) {
        expectError(() => environment().run(`return 1 << ${value}`), "SHIFT_COUNT");
    }
});

test("forward helper calls, fixed arity, and simple arguments", () => {
    const functions = `
        function outer value return product value 3 2 end
        function product first second third return first * second * third end
    `;
    const { run } = environment();
    assert.equal(run("set amount to outer 4 return amount", functions).value, 24);
    assert.equal(run("call product -2 3 4 into amount return amount", functions).value, -24);
    expectError(() => run("call product 1 2", functions), "EXPECTED_EXPRESSION");
    expectError(() => run("call product 1 2 3 4", functions), "UNKNOWN_STATEMENT");
    expectError(() => run("return outer product 1 2 3", functions), "SIMPLE_ARGUMENT");
    assert.equal(run("return outer 2 + 1", functions).value, 13);
});

test("parameters shadow owner variables and remain isolated per call", () => {
    const { run, runtime, owner } = environment();
    const functions = `
        function adjust amount
            increment amount by 5
            return amount
        end
        function ownerAmount return amount end
        function wrapper amount return ownerAmount end
    `;
    const result = run(`
        set amount to 100
        call adjust 2 into answer
        call wrapper 7 into observed
        return amount
    `, functions);
    assert.equal(result.value, 100);
    assert.equal(runtime.get(owner, "answer"), 7);
    assert.equal(runtime.get(owner, "observed"), 100);
    assert.equal(run("return adjust 2", functions).value, 7);
});

test("explicit owner access bypasses shadowing; clear keeps parameter binding", () => {
    const { run, runtime, owner } = environment();
    run("set amount to 10");
    const result = run("call change 5 into answer", `
        function change amount
            set @guard variable amount to 20
            clear amount
            return amount
        end
    `);
    assert.equal(runtime.get(owner, "amount"), 20);
    assert.equal(runtime.get(owner, "answer"), false);
    assert.equal(result.returned, false);
    expectError(() => run("call mark 1", `
        function mark amount temporary amount end
    `), "PARAMETER_LIFETIME");
});

test("scope access wins; reserved scope words and reference variables disambiguate", () => {
    const { run } = environment();
    const functions = `function describe participant title
        if exists participant then return title end return "missing"
    end`;
    assert.equal(run(`
        set world variable name to "World"
        return describe @player world variable name
    `, functions).value, "World");
    assert.equal(run(`
        set participant to @player set name to "Local"
        return describe participant name
    `, functions).value, "Local");
    expectError(() => run("return describe @player name", functions),
        "EXPECTED_EXPRESSION");
    assert.equal(run('return "{{ @player name }}"').value, "Adventurer");
});

test("effectful helpers require call; purity follows transitive calls", () => {
    const { run } = environment();
    const functions = `
        function change set amount to 3 return amount end
        function wrap call change return 4 end
    `;
    assert.equal(run("call wrap into answer return answer", functions).value, 4);
    expectError(() => run("return wrap", functions), "EFFECTFUL_EXPRESSION");
    expectError(() => run('print "{{ change }}"', functions), "EFFECTFUL_EXPRESSION");
    expectError(() => BAStard.compile({ functions:
        "function f return g end function g return f end" }), "RECURSION");
});

test("shared compiled program keeps independent owner state", () => {
    const { runtime, owner, context } = environment();
    const other = runtime.createScope("crypt:other", {
        mapId: "crypt", entityId: "other",
    });
    const program = BAStard.compile("increment count return count");
    assert.equal(runtime.run(program, "main", context).value, 1);
    assert.equal(runtime.run(program, "main", context).value, 2);
    assert.equal(runtime.run(program, "main", { ...context, owner: other }).value, 1);
    assert.equal(runtime.get(owner, "count"), 2);
});

test("persistent state survives unload; temporary lifetime survives clearing", () => {
    const { run, runtime, owner } = environment();
    run(`set visits to 2 temporary recipient set recipient to 9
        clear recipient set recipient to 4`);
    runtime.unload(owner);
    assert.equal(runtime.exists(owner), false);
    assert.deepEqual(runtime.inspect(owner).variables, { visits: 2 });
    runtime.load(owner);
    assert.equal(run("return visits").value, 2);
    assert.equal(run("return recipient").value, false);
    run("set recipient to 8");
    runtime.unload(owner);
    runtime.load(owner);
    assert.equal(run("return recipient is set").value, false);
});

test("ordinary IDs are map-local and the player binding is universal and reserved", () => {
    const { runtime, run, player } = environment();
    const other = runtime.createScope("cave:traveler", {
        mapId: "cave", entityId: "traveler", properties: { name: "Other" },
    });
    assert.equal(run("return @player name").value, "Adventurer");
    assert.equal(run("return @player name", "", { mapId: "cave" }).value, "Adventurer");
    assert.equal(run("return @player name", "", { entities: { player: other } }).value, "Adventurer");
    assert.equal(run("return @traveler name").value, false);
    assert.equal(run("return @traveler name", "", { mapId: "cave" }).value, "Other");
    runtime.unload(player);
    assert.equal(run("return exists @player").value, false);
    assert.equal(run("return @player name").value, false);
    expectError(() => runtime.createScope("duplicate", {
        mapId: "cave", entityId: "player",
    }), "DUPLICATE_ENTITY");
});

test("destroyed references do not identify a replacement with the same ID", () => {
    const { runtime, run, player, owner } = environment();
    run("set recipient to @player");
    runtime.destroy(player);
    const replacement = runtime.createScope("crypt:player", {
        mapId: "crypt", entityId: "player",
    });
    assert.notEqual(replacement, player);
    assert.equal(runtime.get(owner, "recipient"), player);
    assert.equal(run("return exists recipient").value, false);
    assert.equal(run("return recipient is @player").value, false);
});

test("host properties are read-only and arbitrary host objects stay unavailable", () => {
    const { runtime, player, owner, run } = environment();
    expectError(() => run("set @player hp to 0"), "SCOPED_VARIABLE");
    expectError(() => run("clear @player hp"), "SCOPED_VARIABLE");
    runtime.updateProperties(player, { hp: 9 });
    assert.equal(runtime.get(player, "hp"), 9);
    assert.equal(run("set @player variable hp to 2 return @player variable hp").value, 2);
    assert.equal(runtime.get(player, "hp"), 9);
    expectError(() => runtime.set(owner, "data", { secret: 1 }), "SCOPE_UNAVAILABLE");
    expectError(() => BAStard.compile("return @player constructor"), "UNKNOWN_STATEMENT");
    expectError(() => run("set @missing variable hp to 0"), "SCOPE_UNAVAILABLE");
});

test("loop ceiling exits only that loop and preserves its effects", () => {
    const { run } = environment({ maxLoopIterations: 3 });
    const result = run(`
        set count to 0 loop 10 times increment count end
        increment count by 100 return count
    `);
    assert.equal(result.value, 103);
    assert.equal(result.logs[0].code, "LOOP_LIMIT");
    assert.equal(run("loop 0 times return 1 end return 2").value, 2);
    expectError(() => run("loop -1 times print 1 end"), "LOOP_COUNT");
    expectError(() => run("loop 1.5 times print 1 end"), "LOOP_COUNT");
});

test("nested capped loops, break, and continue preserve enclosing flow", () => {
    const { run } = environment({ maxLoopIterations: 2 });
    const result = run(`
        set total to 0
        loop 2 times
            loop 9 times increment total continue increment total by 50 end
            increment total by 10
        end
        loop 9 times increment total break end
        return total
    `);
    assert.equal(result.value, 25);
    assert.equal(result.logs.filter(entry => entry.code === "LOOP_LIMIT").length, 2);
    assert.equal(run("loop 2 times return 8 end return 0").value, 8);
    expectError(() => BAStard.compile("break"), "LOOP_CONTROL");
});

test("zero iteration budget skips loops and continues", () => {
    const result = environment({ maxLoopIterations: 0 }).run(
        "loop 1 times return 1 end return 2"
    );
    assert.equal(result.value, 2);
    assert.equal(result.logs[0].code, "LOOP_LIMIT");
});

test("loop count is evaluated once at entry", () => {
    assert.equal(environment().run(`
        set count to 3 set total to 0
        loop count times set count to 0 increment total end
        return total
    `).value, 3);
});

test("if/else-if/else branches share one closing end", () => {
    const { run } = environment();
    assert.equal(run(`
        if false then return 1
        else if true then if false then return 9 else return 2 end
        else return 3 end
    `).value, 2);
});

test("missing handlers log once per dispatch and do nothing", () => {
    const { runtime, context } = environment();
    const result = runtime.run(BAStard.compile("return 1"), "battlePlan", context);
    assert.equal(result.value, false);
    assert.equal(result.returned, false);
    assert.equal(result.operations, 0);
    assert.equal(result.logs[0].code, "MISSING_HANDLER");
});

test("log levels, output callbacks, and instruction source traces", () => {
    const printed = [];
    const logged = [];
    const { run } = environment({
        onPrint: message => printed.push(message),
        onLog: entry => logged.push(entry),
    });
    const result = run(`
        print "hello" log debug "d" log info "i" log warn "w"
        log error "e" log "plain"
    `, "", { trace: true });
    assert.deepEqual(printed, ["hello"]);
    assert.deepEqual(logged.map(entry => entry.level),
        ["debug", "info", "warn", "error", "log"]);
    assert.equal(result.trace.length, 6);
    assert.equal(result.trace[0].source.line, 2);
    assert.equal(result.trace[0].pointer, 0);
});

test("operation budget is separate from loop ceiling and reports partial effects", () => {
    const { run, runtime, owner } = environment({ maxOperations: 15 });
    assert.throws(() => run(`
        set count to 0 loop 100 times increment count end
    `), error => {
        assert.equal(error.code, "OPERATION_LIMIT");
        assert.ok(error.execution.operations > 15);
        assert.ok(runtime.get(owner, "count") > 0);
        assert.ok(error.frames.length);
        return true;
    });
});

test("call depth, strings, and runtime configuration are bounded", () => {
    expectError(() => environment({ maxCallDepth: 1 }).run("return outer", `
        function outer return inner end function inner return 1 end
    `), "CALL_DEPTH");
    expectError(() => environment({ maxStringLength: 10 }).run(
        'return "01234567890"'), "STRING_LIMIT");
    expectError(() => new BAStard.Runtime({ maxOperations: 0 }), "CONFIGURATION");
    expectError(() => BAStard.compile("print 1e999"), "NUMBER_RANGE");
});

test("compiled instructions are immutable and inspected JSON is not executable", () => {
    const { runtime, context } = environment();
    const program = BAStard.compile("return 7");
    assert.ok(Object.isFrozen(program));
    assert.ok(Object.isFrozen(program.handlers.main.instructions[0].value));
    assert.throws(() => { program.handlers.main.instructions[0].value.value = 0; },
        TypeError);
    expectError(() => runtime.run(JSON.parse(JSON.stringify(program)), "main", context),
        "PROGRAM");
    assert.equal(runtime.run(program, "main", context).value, 7);
});

test("host callback failures and reentrancy become controlled diagnostics", () => {
    const first = environment({ onPrint: () => { throw new Error("host failure"); } });
    expectError(() => first.run('print "x"'), "HOST_ERROR");
    assert.equal(first.run("return 2").value, 2);
    let nested;
    const second = environment({ onPrint: () => nested() });
    nested = () => second.run("return 0");
    expectError(() => second.run('print "x"'), "REENTRANCY");
});

test("syntax nesting and long left-associated expressions fail predictably", () => {
    expectError(() => BAStard.compile("return " + "not ".repeat(200) + "true"),
        "NESTING_LIMIT");
    expectError(() => BAStard.compile("return " + Array(200).fill("1").join(" + ")),
        "NESTING_LIMIT");
    expectError(() => BAStard.compile('print "unclosed'), "UNTERMINATED_STRING");
    expectError(() => BAStard.compile('print "{{ 1 2 }}"'),
        "INTERPOLATION_EXPRESSION");
    expectError(() => BAStard.compile("return 1 is 1 is 1"), "CHAINED_COMPARISON");
});

test("all bundled examples execute with their documented results", async () => {
    const examples = require("./examples.js");
    const expected = [1, 26, "Local title", "particles cleared",
        "sound emitted"];
    for (const [index, example] of examples.entries()) {
        const particleChanges = [];
        const { run } = environment({
            maxLoopIterations: 3,
            timers: { wait: () => Promise.resolve("completed") },
        });
        const result = run(example.handler, example.functions, {
            helperContext: { audio: {
                emitSound: () => true,
                playSound: () => true,
            }, map: {
                setCellParticleDensity: (...args) => {
                    particleChanges.push(["density", ...args]); return true;
                },
                setCellParticleColor: (...args) => {
                    particleChanges.push(["color", ...args]); return true;
                },
                setCellParticleVerticalSpeed: (...args) => {
                    particleChanges.push(["verticalSpeed", ...args]);
                    return true;
                },
                clearCellParticles: (...args) => {
                    particleChanges.push(["clear", ...args]); return true;
                },
            } },
        });
        if (result.suspended) {
            await result.completion;
        }
        assert.equal(result.value, expected[index]);
        if (index === 3) {
            assert.deepEqual(particleChanges, [
                ["density", 10, 8, 1],
                ["color", 10, 8, 0.6, 0.8, 1],
                ["verticalSpeed", 10, 8, 3],
                ["clear", 10, 8],
            ]);
        }
    }
});

test("source spans are immutable and presence comparisons cannot chain", () => {
    const program = BAStard.compile("return 7");
    assert.ok(Object.isFrozen(program.handlers.main.instructions[0].source));
    expectError(() => BAStard.compile("return missing is set is true"),
        "CHAINED_COMPARISON");
});

test("stale references remain values that can be copied and tested", () => {
    const { runtime, run, player } = environment();
    run("set recipient to @player");
    runtime.destroy(player);
    assert.equal(run("set copy to recipient return exists copy").value, false);
    assert.equal(run("return copy is recipient").value, true);
});

test("combined expression and call depth is limited before exhausting JS stack", () => {
    const tail = " + 1".repeat(65);
    expectError(() => environment().run("return outer", `
        function outer return inner${tail} end
        function inner return last${tail} end
        function last return 1 end
    `), "EVALUATION_DEPTH");
});
