"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const createMovementFixture = require("../../helpers/movementFixture.cjs");

test("definition IDs accept dashes and underscores, but not unsafe keys", () => {
    const { world } = createMovementFixture();
    for (const valid of ["healing-potion", "rusty_sword_01", "5goblins",
        "enemy-2_3", "a", "-"]) {
        assert.equal(world.isDefinitionId(valid), true, valid);
        assert.equal(world.isInventoryDefinitionId(valid), true, valid);
    }
    for (const invalid of ["", "a b", "a.b", "a/b", "a:b", "a@b",
        "__proto__", "constructor", "prototype", "toString", null, 12]) {
        assert.equal(world.isDefinitionId(invalid), false, String(invalid));
        assert.equal(world.isInventoryDefinitionId(invalid), false,
            String(invalid));
    }
    assert.equal(world.setEntityDefinition({ id: "__proto__" }), false);
    assert.equal(world.setItemDefinition({ id: "constructor" }), false);
    assert.equal(world.setItemDefinition({ id: "bad name" }), false);
});

test("hyphenated definitions and item references survive renames and loading", () => {
    const { world, map } = createMovementFixture();
    assert.equal(world.setItemDefinition({
        id: "healing-potion", name: "Healing Potion",
    }), true);
    assert.equal(world.setPartyMemberDefinition({
        id: "goblin_mage", name: "Goblin Mage",
    }), true);
    assert.equal(world.setEntityDefinition({
        id: "goblin-king", name: "Goblin King",
        inventory: { items: { "healing-potion": 2 } },
    }), true);
    const placement = map.addEntityPlacement("goblin-king", 3, 3, {
        id: "goblin-king_02",
        properties: { inventory: { items: { "healing-potion": 1 } } },
    });
    assert.ok(placement);
    assert.equal(world.renameItemDefinition(
        "healing-potion", "healing_potion-01"
    ), true);
    assert.equal(world.getEntityDefinition("goblin-king")
        .inventory.items["healing_potion-01"], 2);
    assert.equal(placement.properties.inventory.items["healing_potion-01"],
        1);
    assert.equal(world.renameEntityDefinition(
        "goblin-king", "goblin_king-02"
    ), true);
    assert.equal(placement.definitionId, "goblin_king-02");

    const data = structuredClone(world.toData());
    assert.equal(world.fromData(data), true);
    const restored = world.getMap(map.id);
    const restoredPlacement = restored.getEntityPlacement("goblin-king_02");
    assert.equal(restoredPlacement.definitionId, "goblin_king-02");
    assert.equal(world.getItemDefinition("healing_potion-01").id,
        "healing_potion-01");
    assert.equal(restoredPlacement.properties.inventory.items
        ["healing_potion-01"], 1);
    assert.equal(world.getPartyMemberDefinition("goblin_mage").id,
        "goblin_mage");
});
