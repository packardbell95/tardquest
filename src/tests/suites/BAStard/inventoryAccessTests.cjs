"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm");
const fs = require("node:fs"), path = require("node:path");
const fixture = require("../../helpers/movementFixture.cjs");
const vars = g => g.bridge.inspectEntity(g.map.id, "walker").variables;

test("World inventory access defaults to allowed and validates package data before applying it", () => {
    const g = fixture(), data = g.world.toData();
    assert.equal(data.playerCapabilities.canOpenInventory, true);
    data.playerCapabilities.canOpenInventory = false;
    assert.equal(g.world.fromData(data), true); assert.equal(g.world.playerCapabilities.canOpenInventory, false);
    for (const invalid of [null, [], {canOpenInventory: "false"}, {canOpenInventory: 0}, {other: true}]) {
        assert.equal(g.world.fromData({...data, playerCapabilities: invalid}), false);
        assert.equal(g.world.playerCapabilities.canOpenInventory, false);
    }
    delete data.playerCapabilities; assert.equal(g.world.fromData(data), true);
    assert.equal(g.world.playerCapabilities.canOpenInventory, true);
    g.world.clear(); assert.equal(g.world.playerCapabilities.canOpenInventory, true);
});

test("BAStard reads and changes a saved capability without changing inventory or item traits", () => {
    const g = fixture({events: {touch: 'set before to player can open inventory set player inventory access false set after to player can open inventory'}});
    g.player.inventory.contents.bitcoins = 37; const inventory = JSON.stringify(g.player.inventory.contents);
    g.entity.onTouch(g.map, g.player);
    assert.equal(vars(g).before, true); assert.equal(vars(g).after, false);
    assert.equal(g.bridge.playerCapabilities.canOpenInventory, false);
    assert.equal(JSON.stringify(g.player.inventory.contents), inventory);
    assert.throws(() => {g.bridge.playerCapabilities.canOpenInventory = true;}, TypeError);
    assert.throws(() => g.bridge.setPlayerInventoryAccess("true"), /boolean/);
});

test("gameplay saves restore the capability atomically and reject malformed or incomplete state", () => {
    const g = fixture(); g.bridge.setPlayerInventoryAccess(false);
    const state = g.bridge.exportGameplayState(); assert.equal(state.playerCapabilities.canOpenInventory, false);
    g.bridge.setPlayerInventoryAccess(true); g.bridge.restoreGameplayState(state);
    assert.equal(g.bridge.playerCapabilities.canOpenInventory, false);
    for (const invalid of [undefined, null, {}, {canOpenInventory: "false"}]) {
        g.bridge.setPlayerInventoryAccess(true);
        assert.throws(() => g.bridge.restoreGameplayState({...state, playerCapabilities: invalid}), /inventory access/);
        assert.equal(g.bridge.playerCapabilities.canOpenInventory, true);
    }
});

test("map changes and sequence cleanup preserve access, while a fresh session uses its World default", () => {
    const g = fixture(); g.world.playerCapabilities.canOpenInventory = false;
    const fresh = new g.BAStardEventBridge();
    const freshMap = g.world.createMap(g.map.regionId, "Fresh default session", 15, 11), freshPlayer = g.MapEntityBuilder("player");
    freshMap.addEntity(freshPlayer, 1, 9, 0); fresh.apply(g.world, freshMap, freshPlayer);
    assert.equal(fresh.playerCapabilities.canOpenInventory, false);
    g.bridge.apply(g.world, g.map, g.player, false);
    assert.equal(g.bridge.playerCapabilities.canOpenInventory, false);
    g.bridge.setPlayerInventoryAccess(true);
    const next = g.world.createMap(g.map.regionId, "Next", 15, 11); next.addEntity(g.player, 1, 9, 0);
    g.bridge.apply(g.world, next, g.player, true);
    assert.equal(g.bridge.playerCapabilities.canOpenInventory, true);
    g.bridge.sequences.cancelAll(); assert.equal(g.bridge.playerCapabilities.canOpenInventory, true);
    g.bridge.apply(g.world, next, g.player, false);
    assert.equal(g.bridge.playerCapabilities.canOpenInventory, false);
});

test("capability commands respect pure planning and synchronous event contracts", () => {
    const {BAStard} = fixture();
    for (const name of ["movePlan", "movementAllowance", "savePlan"]) {
        assert.throws(() => BAStard.compile({handlers: {[name]: "set player inventory access false"}}), /planning|not available|Save Plan/);
        assert.ok(BAStard.compile({handlers: {[name]: "return player can open inventory"}}));
    }
    assert.ok(BAStard.compile({handlers: {defeat: "set player inventory access true"}}));
    const invalid = fixture({events: {touch: 'set player inventory access "false"'}});
    assert.equal(invalid.entity.onTouch(invalid.map, invalid.player), null);
    assert.equal(invalid.bridge.playerCapabilities.canOpenInventory, true);
    assert.ok(invalid.output.some(entry => entry.code === "HELPER_ARGUMENT" && entry.message.includes("allowed")));
});

test("shortcut, menu and sidebar entry points share access and preserve independent control locks", () => {
    const g = fixture(), opened = [];
    g.context.window = {}; g.context.menu = {open: definition => opened.push(definition.id)};
    for (const name of ["game/GameControl.js", "game/SystemMenus.js", "InventorySidebar.js"]) {
        vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../../../scripts", name), "utf8"), g.context);
    }
    const {controls, menus, sidebar} = vm.runInContext("({controls:GameControl, menus:SystemMenus, sidebar:InventorySidebar})", g.context);
    controls.update = () => {}; controls.canOpenInventory = () => g.bridge.playerCapabilities.canOpenInventory;
    // Avoid constructing DOM controls for this entry-point test.
    sidebar.setEnabled = allowed => {sidebar.enabled = allowed;};
    g.bridge.setPlayerInventoryAccess(false);
    assert.equal(controls.canAcceptInput("inventory"), false); assert.equal(controls.canAcceptInput("up"), true);
    assert.equal(menus.openInventory(), false); assert.equal(sidebar.open("items"), false); assert.deepEqual(opened, []);
    const release = controls.acquireInputLock("another interaction");
    g.bridge.setPlayerInventoryAccess(true); controls.enableControls(); assert.equal(controls.enabled, false);
    assert.equal(menus.openInventory(), false); release(); menus.openInventory(); assert.deepEqual(opened, ["inventory"]);
});

test("waypoint spawns use the relocated map resource and retain normal ownership and removal semantics", () => {
    const g = fixture({events: {touch: "spawn entity \"dog\" at waypoint \"spawn\" facing south into dog"}});
    g.world.setEntityDefinition({id: "dog", spawnLifetime: "visit"});
    g.map.setWaypoint({id: "spawn", name: "Spawn", x: 4, y: 4}); g.entity.onTouch(g.map, g.player);
    const first = g.map.entities.find(e => e.runtimeEntityId); assert.equal(first.x, 4);
    assert.equal(g.bridge.entitySpawnerId(first), "walker");
    g.map.setWaypoint({id: "spawn", name: "Spawn", x: 8, y: 6}); g.entity.onTouch(g.map, g.player);
    const children = g.map.entities.filter(e => e.runtimeEntityId); assert.equal(children[1].x, 8); assert.equal(children[1].y, 6);
    g.map.removeWaypoint("spawn"); g.entity.onTouch(g.map, g.player);
    assert.equal(vars(g).dog, false); assert.ok(g.output.some(entry => entry.code === "SPAWN_WAYPOINT"));
});
