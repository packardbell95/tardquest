"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function harness(type) {
    const context = vm.createContext({ structuredClone, performance,
        console: { log() {}, info() {}, warn() {}, error() {} } });
    vm.runInContext("let ITEMS = {}, WEAPONS = {}, ARMOR = {}, RINGS = {};",
        context);
    for (const filename of ["ItemEffectService.js",
        "InventoryDefinitionRepository.js",
        "engine/Entities/Party/PartyMemberVoice.js",
        "engine/Entities/Party/PartyMemberMoves.js",
        "engine/Entities/Party/PartyMemberBuilder.js",
        "engine/Entities/Map/MapEntityBuilder.js"]) {
        vm.runInContext(fs.readFileSync(path.resolve(__dirname,
            "../../../scripts", filename), "utf8"), context);
    }
    context.equipmentType = type;
    return { context, ...vm.runInContext(`(() => {
        const definitions = InventoryDefinitionRepository.createRuntimeDefinitions(
            [{ id: "first" }, { id: "second" },
                { id: "heavy", coreStatRequirements: { strength: 999 } }],
            equipmentType);
        if (equipmentType === "weapon") {
            WEAPONS = definitions;
        } else if (equipmentType === "armor") {
            ARMOR = definitions;
        } else {
            RINGS = definitions;
        }
        const entity = MapEntityBuilder("actor");
        const member = PartyMemberBuilder("Actor", {
            core: { hp: 10, maxHp: 10, strength: 1 },
            progression: { level: 1, experience: 0 },
        });
        entity.addPartyMember(member);
        for (const id of ["first", "second", "heavy"]) {
            const method = equipmentType === "weapon" ? "addWeapon" :
                equipmentType === "armor" ? "addArmor" : "addRing";
            entity.inventory[method](id);
        }
        return { entity, member };
    })()`, context) };
}

for (const type of ["weapon", "armor", "ring"]) {
    test(`${type} scripts observe committed changes without duplicate removal`, () => {
        const game = harness(type);
        const observed = [];
        const slot = type === "ring" ? "left" : type;
        game.context.recordEvent = (kind, id, event, member, actualSlot) => {
            observed.push({ kind, id, event, slot: actualSlot,
                equipped: kind === "ring" ? member.equipped.ring.left :
                    member.equipped[kind] });
        };
        vm.runInContext("InventoryDefinitionRepository.equipmentDispatcher = " +
            "recordEvent;", game.context);
        const title = type[0].toUpperCase() + type.slice(1);
        const equip = id => type === "ring"
            ? game.member.equipRing("left", id)
            : game.member[`equip${title}`](id);
        const remove = () => type === "ring"
            ? game.member.unequipRing("left")
            : game.member[`unequip${title}`]();
        assert.equal(equip("first"), true);
        assert.equal(equip("heavy"), false);
        assert.equal(equip("absent"), false);
        assert.equal(equip("second"), true);
        assert.equal(remove(), true);
        assert.equal(remove(), true);
        assert.deepEqual(observed, [
            { kind: type, id: "first", event: "equip", slot, equipped: "first" },
            { kind: type, id: "first", event: "remove", slot, equipped: "second" },
            { kind: type, id: "second", event: "equip", slot, equipped: "second" },
            { kind: type, id: "second", event: "remove", slot, equipped: null },
        ]);
    });

    test(`${type} deduction failures retain equipment and emit no scripts`, () => {
        const game = harness(type);
        const title = type[0].toUpperCase() + type.slice(1);
        const equip = id => type === "ring"
            ? game.member.equipRing("right", id)
            : game.member[`equip${title}`](id);
        assert.equal(equip("first"), true);
        game.entity.inventory[`deduct${title}`] = () => false;
        let calls = 0;
        game.context.recordEvent = () => { ++calls; };
        vm.runInContext("InventoryDefinitionRepository.equipmentDispatcher = " +
            "recordEvent;", game.context);
        assert.equal(equip("second"), false);
        assert.equal(type === "ring" ? game.member.equipped.ring.right :
            game.member.equipped[type], "first");
        assert.equal(calls, 0);
    });
}

test("equipment script failures preserve the swap and still call the next hook", () => {
    const game = harness("weapon");
    game.member.equipWeapon("first");
    const events = [];
    game.context.recordEvent = (type, id, event) => {
        events.push(event);
        throw new Error("Presentation failure");
    };
    vm.runInContext("InventoryDefinitionRepository.equipmentDispatcher = " +
        "recordEvent;", game.context);
    assert.equal(game.member.equipWeapon("second"), true);
    assert.equal(game.member.equipped.weapon, "second");
    assert.deepEqual(events, ["remove", "equip"]);
});
