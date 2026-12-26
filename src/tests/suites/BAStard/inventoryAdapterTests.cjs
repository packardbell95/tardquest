"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const BAStardInventoryAdapter = require(
    "../../../scripts/engine/Scripting/BAStardInventoryAdapter.js"
);

function inventory() {
    return {
        contents: {
            bitcoins: 12,
            items: { potion: 2 },
            weapons: {},
            armor: {},
            rings: {},
        },
        giveBitcoins(quantity) {
            this.contents.bitcoins += quantity;
            return true;
        },
        takeBitcoins(quantity) {
            if (this.contents.bitcoins < quantity) {
                return false;
            }
            this.contents.bitcoins -= quantity;
            return true;
        },
        _add(category, id, quantity) {
            this.contents[category][id] ??= 0;
            this.contents[category][id] += quantity;
        },
        _take(category, id, quantity) {
            if ((this.contents[category][id] ?? 0) < quantity) {
                return false;
            }
            this.contents[category][id] -= quantity;
            return true;
        },
        addItem(id, quantity) { this._add("items", id, quantity); },
        addWeapon(id, quantity) { this._add("weapons", id, quantity); },
        addArmor(id, quantity) { this._add("armor", id, quantity); },
        addRing(id, quantity) { this._add("rings", id, quantity); },
        deductItem(id, quantity) {
            return this._take("items", id, quantity);
        },
        deductWeapon(id, quantity) {
            return this._take("weapons", id, quantity);
        },
        deductArmor(id, quantity) {
            return this._take("armor", id, quantity);
        },
        deductRing(id, quantity) {
            return this._take("rings", id, quantity);
        },
    };
}

function harness() {
    const messages = [];
    const ownerEntity = { inventory: inventory() };
    const playerEntity = { inventory: inventory() };
    const entities = new Map();
    const definitions = {
        potion: { id: "potion", name: "Small Potion", price: 8, weight: 2 },
        sword: { id: "sword", name: "Rusty Sword", price: 30 },
    };
    const world = {
        getItemDefinition: id => definitions[id] ?? null,
        getWeaponDefinition: id => definitions[id] ?? null,
        getArmorDefinition: () => null,
        getRingDefinition: () => null,
    };
    const adapter = new BAStardInventoryAdapter(
        reference => entities.get(reference) ?? null,
        entry => messages.push(entry)
    );
    adapter.apply(world);
    return { adapter, entities, messages, ownerEntity, playerEntity };
}

function run(source, setup = () => {}) {
    const { adapter, entities, messages, ownerEntity, playerEntity } = harness();
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("owner-reference", {
        kind: "entity",
        mapId: "map",
        entityId: "merchant",
    });
    const player = runtime.createScope("player-reference", {
        kind: "entity",
        mapId: "map",
        entityId: "player",
    });
    entities.set(owner, ownerEntity);
    entities.set(player, playerEntity);
    setup({ runtime, owner, player, ownerEntity, playerEntity });
    const result = runtime.run(BAStard.compile(source), "main", {
        owner,
        mapId: "map",
        entities: { player },
        helperContext: {
            inventory: adapter,
            origin: { owner: "merchant", event: "touch" },
        },
    });
    return { runtime, owner, player, result, messages, ownerEntity,
        playerEntity };
}

test("inventory queries default to the script owner", () => {
    const result = run(
        'set count to quantity of "potion" items ' +
        'set coins to quantity of bitcoins ' +
        'set label to name of "potion" item ' +
        'set price to price of "potion" item'
    );
    assert.equal(result.runtime.get(result.owner, "count"), 2);
    assert.equal(result.runtime.get(result.owner, "coins"), 12);
    assert.equal(result.runtime.get(result.owner, "label"), "Small Potion");
    assert.equal(result.runtime.get(result.owner, "price"), 8);
});

test("inventory queries can explicitly select an entity", () => {
    const result = run(
        'set count to quantity of "potion" items in inventory of @player ' +
        'set coins to quantity of bitcoins in inventory of @player'
    );
    assert.equal(result.runtime.get(result.owner, "count"), 2);
    assert.equal(result.runtime.get(result.owner, "coins"), 12);
});

test("inventory commands mutate owner and selected inventories", () => {
    const result = run(
        'give 1 "sword" weapon ' +
        'take 1 "potion" item ' +
        'give 5 bitcoins to @player ' +
        'take 3 bitcoin'
    );
    assert.equal(result.ownerEntity.inventory.contents.weapons.sword, 1);
    assert.equal(result.ownerEntity.inventory.contents.items.potion, 1);
    assert.equal(result.ownerEntity.inventory.contents.bitcoins, 9);
    assert.equal(result.playerEntity.inventory.contents.bitcoins, 17);
});

test("sell transfers stock and payment as one transaction", () => {
    const result = run(
        'call sell 1 "potion" item to @player for 8 bitcoins into sold'
    );
    assert.equal(result.runtime.get(result.owner, "sold"), true);
    assert.equal(result.ownerEntity.inventory.contents.items.potion, 1);
    assert.equal(result.playerEntity.inventory.contents.items.potion, 3);
    assert.equal(result.ownerEntity.inventory.contents.bitcoins, 20);
    assert.equal(result.playerEntity.inventory.contents.bitcoins, 4);
});

test("buy transfers stock and payment as one transaction", () => {
    const result = run(
        'call buy 1 "potion" item from @player for 5 bitcoin into bought'
    );
    assert.equal(result.runtime.get(result.owner, "bought"), true);
    assert.equal(result.ownerEntity.inventory.contents.items.potion, 3);
    assert.equal(result.playerEntity.inventory.contents.items.potion, 1);
    assert.equal(result.ownerEntity.inventory.contents.bitcoins, 7);
    assert.equal(result.playerEntity.inventory.contents.bitcoins, 17);
});

test("failed commerce leaves both inventories unchanged", () => {
    const result = run(
        'call sell 2 "potion" items to @player for 20 bitcoins into sold'
    );
    assert.equal(result.runtime.get(result.owner, "sold"), false);
    assert.deepEqual(result.ownerEntity.inventory.contents, {
        bitcoins: 12, items: { potion: 2 }, weapons: {}, armor: {}, rings: {},
    });
    assert.deepEqual(result.playerEntity.inventory.contents, {
        bitcoins: 12, items: { potion: 2 }, weapons: {}, armor: {}, rings: {},
    });
});

test("unknown commerce definitions and entities return false", () => {
    const result = run(
        'call sell 1 "missing" item to @player for 1 bitcoin into missing ' +
        'call sell 1 "potion" item to @nobody for 1 bitcoin into absent'
    );
    assert.equal(result.runtime.get(result.owner, "missing"), false);
    assert.equal(result.runtime.get(result.owner, "absent"), false);
    assert.equal(result.ownerEntity.inventory.contents.items.potion, 2);
    assert.equal(result.playerEntity.inventory.contents.bitcoins, 12);
});

test("commerce checks the recipient's carrying capacity", () => {
    const result = run(
        'call sell 1 "potion" item to @player for 1 bitcoin into sold',
        ({ playerEntity }) => {
            playerEntity.getWeight = () => 9;
            playerEntity.getWeightCapacity = () => 10;
        }
    );
    assert.equal(result.runtime.get(result.owner, "sold"), false);
    assert.equal(result.ownerEntity.inventory.contents.items.potion, 2);
    assert.equal(result.playerEntity.inventory.contents.bitcoins, 12);
});

test("invalid definitions and insufficient quantities fail safely", () => {
    const result = run(
        'call give 1 "missing" item into added ' +
        'call take 3 "potion" items into taken'
    );
    assert.equal(result.runtime.get(result.owner, "added"), false);
    assert.equal(result.runtime.get(result.owner, "taken"), false);
    assert.equal(result.messages[0].code, "INVENTORY_REQUEST");
});

test("decision handlers cannot mutate inventories", () => {
    for (const source of [
        'give 1 "potion" item',
        'sell 1 "potion" item to @player for 8 bitcoins',
    ]) {
        assert.throws(() => BAStard.compile({ handlers: {
            movePlan: source,
        } }), error => error.code === "HELPER_CONTEXT");
    }
});

test("legacy category-string helper syntax is no longer accepted", () => {
    for (const source of [
        'set count to inventory count "items" "potion"',
        'give inventory "items" "potion" 1',
        'give bitcoins 1 to entity @player',
    ]) {
        assert.throws(() => BAStard.compile(source), BAStard.ScriptError);
    }
});

test("commerce clauses and categories are mandatory", () => {
    for (const source of [
        'sell 1 "potion" item @player for 8 bitcoins',
        'sell 1 "potion" item to @player at 8 bitcoins',
        'sell 1 bitcoins to @player for 8 bitcoins',
    ]) {
        assert.throws(() => BAStard.compile(source), BAStard.ScriptError);
    }
});
