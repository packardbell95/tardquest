"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function run(source, equipped = {}) {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("owner", { kind: "entity" });
    const healer = runtime.createScope("healer", { kind: "member" });
    runtime.set(owner, "healer", healer);
    const equipment = {
        equipped(reference, category, slot = false) {
            if (reference !== healer) {
                return false;
            }
            if (category === "rings") {
                return equipped.rings?.[slot] ?? false;
            }
            return equipped[category] ?? false;
        },
        has(reference, id, category, slot = false) {
            if (category !== "rings" || slot) {
                return this.equipped(reference, category, slot) === id;
            }
            return ["left", "right"].some(hand =>
                this.equipped(reference, category, hand) === id
            );
        },
    };
    runtime.run(BAStard.compile(source), "main", {
        owner,
        helperContext: { equipment },
    });
    return { runtime, owner, healer };
}

test("has-equipment predicates accept optional articles", () => {
    const result = run(
        'if healer has an "ironSword" weapon equipped then ' +
            'set articleMatch to true end ' +
        'if healer has "ironSword" weapons equipped then ' +
            'set conciseMatch to true end',
        { weapons: "ironSword" }
    );
    assert.equal(result.runtime.get(result.owner, "articleMatch"), true);
    assert.equal(result.runtime.get(result.owner, "conciseMatch"), true);
});

test("equipment articles are optional prose rather than grammar validation", () => {
    const result = run(
        'if healer has a "ironSword" weapon equipped then ' +
            'set articleMatch to true end',
        { weapons: "ironSword" }
    );
    assert.equal(result.runtime.get(result.owner, "articleMatch"), true);
});

test("ring predicates can check either ring or one explicit hand", () => {
    const result = run(
        'if healer has a "ruby" ring equipped then set anyRing to true end ' +
        'if healer has an "onyx" ring equipped on right hand then ' +
            'set rightRing to true end ' +
        'if healer has "ruby" ring equipped on right hand then ' +
            'set wrongSlot to true end',
        { rings: { left: "ruby", right: "onyx" } }
    );
    assert.equal(result.runtime.get(result.owner, "anyRing"), true);
    assert.equal(result.runtime.get(result.owner, "rightRing"), true);
    assert.equal(result.runtime.get(result.owner, "wrongSlot"), false);
});

test("equipped-by expressions return definition IDs", () => {
    const result = run(
        'set weaponId to weapon equipped by healer ' +
        'set armorId to armor equipped by healer ' +
        'set leftRingId to ring equipped by healer on left hand',
        { weapons: "staff", armor: "robe", rings: { left: "moon" } }
    );
    assert.equal(result.runtime.get(result.owner, "weaponId"), "staff");
    assert.equal(result.runtime.get(result.owner, "armorId"), "robe");
    assert.equal(result.runtime.get(result.owner, "leftRingId"), "moon");
});

test("equipment grammar diagnoses incompatible categories and hands", () => {
    for (const source of [
        'set ringId to ring equipped by healer',
        'set ringId to ring equipped by healer in left slot',
        'set weaponId to weapon equipped by healer on left hand',
        'if healer has "potion" item equipped then print "bad" end',
    ]) {
        assert.throws(() => BAStard.compile(source), BAStard.ScriptError);
    }
});

test("equipment helpers retain explicit member typing", () => {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("owner", { kind: "entity" });
    runtime.set(owner, "chosenHandle", owner);
    const program = BAStard.compile(
        'if chosenHandle has "sword" weapon equipped then print "bad" end'
    );
    assert.throws(() => runtime.run(program, "main", {
        owner,
        helperContext: { equipment: { has: () => true } },
    }), error => error.code === "HELPER_ARGUMENT");
});
