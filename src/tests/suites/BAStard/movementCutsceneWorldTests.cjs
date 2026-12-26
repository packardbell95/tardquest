"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const fixture = require("../../helpers/movementFixture.cjs"), WorldPackage = require("../../../scripts/TardQuestWorldPackage.js");

async function laboratory(t, mapName = "Arrival courtyard", failure = null) {
    const opened = await WorldPackage.open(new Blob([fs.readFileSync(path.resolve(__dirname, "../../../examples/movement-cutscene-laboratory.tqworld"))]));
    t.after(() => opened.assetStore.close());
    const g = fixture(); assert.equal(g.world.fromData(opened.worldData), true);
    const map = g.world.maps.find(map => map.name === mapName), entrance = map.getEntrance();
    map.addEntity(g.player, entrance.x, entrance.y, entrance.direction);
    let now = 0, next = 0; const timers = new Map();
    g.bridge.sequences = new g.BAStardEventBridge.SequenceService({now: () => now,
        schedule: callback => {timers.set(++next, callback); return next;}, unschedule: id => timers.delete(id)});
    const video = {currentTime: 0, pause() {}, load() {}, removeAttribute() {}, play() {this.currentTime = 0; return Promise.resolve();}};
    const Adapter = vm.runInContext("BAStardOverlayAdapter", g.context);
    const onDeactivate = g.bridge.overlays.onDeactivate;
    g.bridge.overlays = new Adapter(entry => g.output.push(entry), video, {scheduleTask: () => 1, cancelTask() {}});
    g.bridge.overlays.onDeactivate = onDeactivate;
    g.bridge.overlays.setActive(true);
    if (failure === "cue") g.world.setViewportOverlayDefinition({...g.world.getViewportOverlayDefinition("dog_bite"), cues: []});
    if (failure === "exit") {const exit = map.getWaypoint("dogExit"); map.setCell(exit.x, exit.y, "wall");}
    g.bridge.apply(g.world, map, g.player, false);
    const vars = id => g.bridge.inspectEntity(map.id, id)?.variables;
    const advance = async (ms = 6000) => {
        for (let elapsed = 0; elapsed < ms; elapsed += 16) {
            now += 16; g.bridge.sequences.tick();
            if (!video.hidden && failure !== "stall") {video.currentTime = .6; video.ontimeupdate?.();}
            for (let n = 0; n < 5; n++) await Promise.resolve();
        }
    };
    return {...g, map, timers, video, vars, advance};
}

test("the packaged dog scene spawns from its waypoint, tracks, bites and exits without changing contents or access", async t => {
    const g = await laboratory(t); g.player.inventory.contents.bitcoins = 37;
    const inventory = JSON.stringify(g.player.inventory.contents), dog = g.map.entities.find(e => e.type === "intro_dog");
    assert.ok(dog?.runtimeEntityId); assert.equal(g.bridge.entitySpawnerId(dog), "director");
    assert.equal(dog.x, g.map.getWaypoint("dogSpawn").x); assert.equal(g.bridge.sequences.inputLocked, true);
    await g.advance(); const vars = g.vars("director");
    assert.equal(vars.approachOutcome, "arrived"); assert.equal(vars.biteOutcome, "cue"); assert.equal(vars.exitOutcome, "arrived");
    assert.equal(vars.sceneDone, true); assert.equal(dog.isActive, false); assert.equal(g.player.direction, 1);
    assert.equal(g.bridge.playerCapabilities.canOpenInventory, false); assert.equal(g.bridge.sequences.active, false);
    assert.equal(g.timers.size, 0); assert.equal(g.bridge.statusEffects.clock.tick, 0);
    assert.equal(JSON.stringify(g.player.inventory.contents), inventory);
    assert.ok(!g.output.some(entry => entry.level === "error"), JSON.stringify(g.output));
});

for (const failure of ["cue", "exit"]) test(`the authored ${failure} fallback removes the dog, restores controls and keeps inventory denied`, async t => {
    const g = await laboratory(t, "Arrival courtyard", failure); await g.advance();
    const vars = g.vars("director"); assert.equal(vars.sceneDone, true);
    assert.equal(vars[failure === "cue" ? "biteOutcome" : "exitOutcome"], failure === "cue" ? "failed" : "blocked");
    assert.equal(g.bridge.playerCapabilities.canOpenInventory, false); assert.equal(g.bridge.sequences.active, false);
    assert.ok(!g.map.entities.some(e => e.type === "intro_dog" && e.isActive));
});

test("Test deactivation cancels a dog scene during media playback without granting inventory", async t => {
    const g = await laboratory(t, "Arrival courtyard", "stall");
    for (let n = 0; n < 300 && g.video.hidden; n++) await g.advance(16);
    assert.equal(g.video.hidden, false); assert.equal(g.bridge.sequences.inputLocked, true);
    const dog = g.map.entities.find(e => e.type === "intro_dog"), position = {x: dog.x, y: dog.y};
    g.bridge.overlays.setActive(false); await g.advance();
    assert.equal(g.bridge.sequences.active, false); assert.equal(g.bridge.playerCapabilities.canOpenInventory, false);
    assert.equal(g.video.hidden, true); assert.equal(dog.scriptedMovementOwner, undefined); assert.equal(g.timers.size, 0);
    assert.deepEqual({x: dog.x, y: dog.y}, position); assert.notEqual(g.vars("director").sceneDone, true);
});

test("the later dog defeat event restores access and survives bridge save/load", async t => {
    const g = await laboratory(t, "Dog yard"), dog = g.map.entities.find(e => e.placementId === "later_dog");
    const inventory = JSON.stringify(g.player.inventory.contents); assert.equal(g.bridge.playerCapabilities.canOpenInventory, false);
    // Use the same defeat pipeline as combat settlement, without a browser battle UI.
    dog.die(); assert.equal(g.bridge.playerCapabilities.canOpenInventory, true);
    const save = g.bridge.exportGameplayState(); g.bridge.setPlayerInventoryAccess(false); g.bridge.restoreGameplayState(save);
    assert.equal(g.bridge.playerCapabilities.canOpenInventory, true); assert.equal(JSON.stringify(g.player.inventory.contents), inventory);
});

test("the laboratory guards share a route, remember sightings and resume after loss of sight", async t => {
    const g = await laboratory(t, "Patrol hall"), west = g.map.entities.find(e => e.placementId === "guard_west");
    assert.notEqual(g.vars("guard_west").stopIndex, g.vars("guard_east").stopIndex);
    g.player.teleportTo(3, 3, 0); g.bridge.updateSightPerception({force: true});
    assert.equal(g.vars("guard_west").investigating, true); assert.equal(g.vars("guard_west").lastSeenX, 3);
    g.player.teleportTo(8, 9, 0); g.bridge.updateSightPerception({force: true});
    assert.equal(g.vars("guard_west").lastSeenX, 3);
    for (let n = 0; n < 4; n++) g.map.tickEntities();
    assert.equal(g.vars("guard_west").investigating, false);
    g.map.moveEntities(); assert.ok(west.hasTarget()); assert.equal(g.bridge.statusEffects.clock.tick, 0);
});

test("Guard distraction and fright interrupt patrol independently and expire on Act turns", async t => {
    const g = await laboratory(t, "Patrol hall"), west = g.map.entities.find(e => e.placementId === "guard_west");
    const otherIndex = g.vars("guard_east").stopIndex, index = g.vars("guard_west").stopIndex;
    west.onTouch(g.map, g.player);
    assert.equal(g.vars("guard_west").distractedTurns, 3); assert.equal(west.resolveMovementAllowance(g.map), 0);
    assert.ok(!g.map.moveEntities().some(result => result.actorId === "guard_west"));
    for (let n = 0; n < 3; n++) west.tick(g.map);
    assert.equal(west.resolveMovementAllowance(g.map), 1); assert.equal(g.vars("guard_west").stopIndex, index);
    west.teleportTo(8, 2, 3); west.onTouch(g.map, g.player);
    assert.equal(west.resolveMovementAllowance(g.map), 3);
    const before = {x: west.x, y: west.y}; g.map.moveEntities();
    assert.equal(west.target.x, g.map.getWaypoint("west_post").x); assert.ok(west.x < before.x);
    assert.equal(g.vars("guard_east").frightenedTurns, undefined);
    for (let n = 0; n < 3; n++) west.tick(g.map);
    assert.equal(west.resolveMovementAllowance(g.map), 1); assert.equal(g.vars("guard_west").stopIndex, index);
    assert.equal(g.vars("guard_east").stopIndex, otherIndex); assert.equal(g.bridge.statusEffects.clock.tick, 0);
    assert.ok(!g.output.some(entry => entry.level === "error"), JSON.stringify(g.output));
});

test("the combined World retains contact learning and visit-owned Sigil progression", async t => {
    const g = await laboratory(t, "Remembered corridors"), blind = g.map.entities.find(e => e.placementId === "blind");
    assert.equal(blind.knowledge.cells[2 * g.map.width + 5], 1);
    for (let n = 0; n < 8; n++) g.map.moveEntities();
    assert.ok(g.vars("blind").contacts > 0); assert.equal(blind.knowledge.cells[2 * g.map.width + 5], 2);
    const map = g.world.maps.find(map => map.name === "Two Sigils"); map.addEntity(g.player, 7, 10, 0);
    g.bridge.apply(g.world, map, g.player, true);
    const west = map.entities.find(e => e.placementId === "sigil_west"), east = map.entities.find(e => e.placementId === "sigil_east");
    west.onTouch(map, g.player); for (let n = 0; n < 3; n++) west.tick(map);
    const child = map.entities.find(e => e.runtimeEntityId && g.bridge.entitySpawnerId(e) === "sigil_west" && e.isActive);
    assert.equal(child.resolveMovementAllowance(map), 2); assert.equal(g.bridge.inspectVisit(east.placementId).variables.defeats, 0);
});

test("the authored realtime hazard reacts to a new wall and keeps moving under a player-input-only lock", async t => {
    const g = await laboratory(t, "Realtime hazard"), ball = g.map.entities.find(e => e.placementId === "ball");
    const session = g.bridge.sequences.open({valid: () => true, map: g.map}); g.bridge.sequences.lock(session);
    g.map.setCell(3, 3, "wall"); g.map.moveRealtimeEntities();
    assert.equal(g.vars("ball").impacts, 1); assert.equal(g.vars("ball").reverse, true);
    for (let n = 0; n < 8; n++) g.map.moveRealtimeEntities();
    assert.ok(g.vars("ball").steps > 0); assert.equal(g.bridge.sequences.inputLocked, true);
    g.bridge.sequences.cancelAll(); assert.equal(g.bridge.statusEffects.clock.tick, 0);
});
