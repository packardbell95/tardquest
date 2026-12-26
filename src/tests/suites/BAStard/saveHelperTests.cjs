"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function harness(source, eventName = "touch", saves = null) {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("entity:guard", {
        kind: "entity",
        mapId: "crypt",
        entityId: "guard",
    });
    const program = BAStard.compile({
        handlers: { [eventName]: source },
    });
    const result = runtime.run(program, eventName, {
        owner,
        mapId: "crypt",
        helperContext: {
            origin: { owner: "entity:guard", event: eventName },
            ...(saves ? { saves } : {}),
        },
    });
    return { runtime, owner, result };
}

test("open save menu suspends until the client menu closes", async () => {
    let resolveMenu;
    let receivedContext;
    const completion = new Promise(resolve => {
        resolveMenu = resolve;
    });
    const game = harness(
        'open save menu set resumed to true print "done"',
        "touch",
        {
            openMenu(context) {
                receivedContext = context;
                return completion;
            },
        }
    );
    assert.equal(game.result.suspended, true);
    assert.equal(game.runtime.get(game.owner, "resumed"), false);
    assert.equal(receivedContext.event, "touch");
    assert.equal(receivedContext.origin.owner, "entity:guard");
    resolveMenu("closed");
    await game.result.completion;
    assert.equal(game.runtime.get(game.owner, "resumed"), true);
    assert.deepEqual(game.result.output, ["done"]);
});

test("automatic save requests receive their authored trigger and origin", () => {
    let received;
    const game = harness(
        'request automatic save "healingShrine" set after to true',
        "use",
        {
            requestAutomatic(trigger, context) {
                received = { trigger, event: context.event,
                    owner: context.origin.owner };
                return true;
            },
        }
    );
    assert.equal(Boolean(game.result.suspended), false);
    assert.equal(game.runtime.get(game.owner, "after"), true);
    assert.deepEqual(received, {
        trigger: "healingShrine",
        event: "use",
        owner: "entity:guard",
    });
});

test("manual save menus are limited to interaction and load events", () => {
    for (const eventName of ["touch", "enter", "use", "mapLoad"]) {
        assert.doesNotThrow(() => BAStard.compile({
            handlers: { [eventName]: "open save menu" },
        }));
    }
    for (const eventName of ["equip", "remove", "actionResolved"]) {
        assert.throws(() => BAStard.compile({
            handlers: { [eventName]: "open save menu" },
        }), error => error.code === "HELPER_CONTEXT");
    }
});

test("save commands require the host save service", () => {
    assert.throws(
        () => harness('request automatic save "checkpoint"').result,
        error => error.code === "HELPER_CAPABILITY"
    );
});
