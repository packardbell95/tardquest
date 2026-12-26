"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const GameSavePolicy = require("../../../scripts/GameSavePolicy.js");

function policy(options = {}) {
    const world = {
        savePolicy: {
            manual: true,
            quick: false,
            automaticSlots: 0,
            ...options.settings,
        },
    };
    return new GameSavePolicy({
        getWorld: () => world,
        getEngineRestriction: options.getEngineRestriction ?? (() => null),
        evaluateSavePlan: options.evaluateSavePlan ??
            (() => ({ implemented: false })),
    });
}

test("World defaults allow manual saves but disable quick and automatic saves",
    () => {
        const saves = policy();
        assert.equal(saves.evaluate({ kind: "manual" }).allowed, true);
        assert.equal(saves.evaluate({ kind: "quick" }).code,
            "WORLD_SETTING");
        assert.equal(saves.evaluate({ kind: "automatic" }).code,
            "WORLD_SETTING");
        const enabled = policy({ settings: {
            quick: true,
            automaticSlots: 3,
        } });
        assert.equal(enabled.evaluate({ kind: "quick" }).allowed, true);
        assert.equal(enabled.evaluate({ kind: "automatic" }).allowed, true);
    });

test("engine restrictions precede World settings and Save Plan", () => {
    let evaluations = 0;
    const saves = policy({
        getEngineRestriction: () => "Finish the battle first.",
        evaluateSavePlan: () => {
            ++evaluations;
            return { implemented: true, value: true };
        },
    });
    const decision = saves.evaluate({ kind: "manual" });
    assert.equal(decision.code, "ENGINE_RESTRICTION");
    assert.equal(decision.reason, "Finish the battle first.");
    assert.equal(evaluations, 0);
});

test("Save Plan accepts true and uses false or text as a denial", () => {
    for (const [value, allowed, reason] of [
        [true, true, null],
        [false, false, "Saving is not allowed here."],
        ["The cursed item prevents saving.", false,
            "The cursed item prevents saving."],
    ]) {
        const saves = policy({
            evaluateSavePlan: () => ({ implemented: true, value }),
        });
        const decision = saves.evaluate({ kind: "manual" });
        assert.equal(decision.allowed, allowed);
        assert.equal(decision.reason, reason);
    }
});

test("Save Plan invalid results and evaluation errors deny saving", () => {
    const invalid = policy({
        evaluateSavePlan: () => ({ implemented: true, value: 7 }),
    }).evaluate();
    assert.equal(invalid.code, "SAVE_PLAN_RESULT");
    const failed = policy({
        evaluateSavePlan: () => ({ implemented: true,
            error: { code: "SCRIPT_ERROR" } }),
    }).evaluate();
    assert.equal(failed.code, "SCRIPT_ERROR");
});

test("save request contexts use a fixed typed vocabulary", () => {
    let received;
    const saves = policy({
        evaluateSavePlan: context => {
            received = context;
            return { implemented: false };
        },
    });
    assert.equal(saves.evaluate({
        kind: "manual",
        source: "item",
        trigger: "campKit",
        mapId: "crypt",
        regionId: "underworld",
    }).allowed, true);
    assert.deepEqual(received, {
        kind: "manual",
        source: "item",
        trigger: "campKit",
        mapId: "crypt",
        regionId: "underworld",
        requester: false,
    });
    assert.equal(saves.evaluate({ kind: "instant" }).code,
        "INVALID_REQUEST");
    assert.equal(saves.evaluate({ source: "unknown" }).code,
        "INVALID_REQUEST");
});

test("Save Plan handlers must be pure", () => {
    const pure = BAStard.compile({
        handlers: {
            savePlan: `
                if event kind is "manual" then
                    return "Manual saving is blocked."
                end
                return true
            `,
        },
    });
    assert.equal(pure.handlers.savePlan.pure, true);
    assert.throws(() => BAStard.compile({
        handlers: { savePlan: "set attempted to true return true" },
    }), error => error.code === "IMPURE_SAVE_PLAN");
});
