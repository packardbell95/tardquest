"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fixture = require("../../helpers/movementFixture.cjs");
const { createWorld, longStops } = require("../../fixtures/createRoutePatrolWorld.cjs");
const WorldPackage = require("../../../scripts/TardQuestWorldPackage.js");
async function patrolGame(data, mapName = "Patrol room") {
    const g = fixture();
    assert.equal(g.world.fromData(data ?? await createWorld()), true);
    const map = g.world.maps.find(map => map.name === mapName);
    const player = g.MapEntityBuilder("player");
    const entrance = map.getEntrance();
    map.addEntity(player, entrance.x, entrance.y, entrance.direction);
    const bridge = new g.BAStardEventBridge(entry => g.output.push(entry));
    bridge.apply(g.world, map, player, true);
    return { ...g, map, player, bridge, vars: id => bridge.inspectEntity(map.id, id).variables };
}

test("authored patrols revisit repeated stops, continue, wrap and retain independent indices", async () => {
    const g = await patrolGame(), events = [];
    assert.deepEqual(longStops.flatMap((id, index) => id === "north_passage" ? [index + 1] : []), [3, 9, 15]);
    for (const route of g.map.routes) assert.ok(route.waypointIds.every((id, index, ids) => id !== ids[(index + 1) % ids.length]));
    let previous = 0;
    for (let step = 0; step < 500 && g.vars("amber_guard").laps < 2; step++) {
        g.map.moveRealtimeEntities();
        const amber = g.vars("amber_guard");
        if (amber.arrivals !== previous) { events.push(amber.reachedIndex); previous = amber.arrivals; }
    }
    assert.ok(g.vars("amber_guard").laps >= 2);
    assert.deepEqual(events.slice(0, 25), [...Array(24).keys(), 0]);
    assert.ok(g.vars("amber_guard").passageVisits >= 6);
    assert.ok(g.vars("blue_guard").laps > g.vars("amber_guard").laps);
    assert.equal(g.vars("amber_guard").blocked, 0);
    assert.equal(g.vars("blue_guard").blocked, 0);
    assert.equal(g.output.filter(entry => entry.level === "error").length, 0);
});

async function blockedGame() {
    const g = await patrolGame(null, "Blocked Patrol Laboratory");
    return { ...g, guard: g.map.entities.find(entity => entity.placementId === "blocked_guard"),
        blocker: g.map.entities.find(entity => entity.placementId === "patrol_blocker"),
        state: () => g.vars("blocked_guard"),
        messages: () => g.output.filter(entry => entry.code === "PRINT").map(entry => entry.message) };
}
const tick = (g, count = 1) => { for (let n = 0; n < count; n++) g.map.moveRealtimeEntities(); };
function assertClean(g) {
    assert.deepEqual(g.output.filter(entry => entry.level === "error" || entry.code === "MOVEMENT_BUDGET"), []);
}

test("blocked player stop is approached and inspected once without counting an adjacent arrival", async () => {
    const g = await blockedGame();
    tick(g, 12);
    assert.equal(Math.abs(g.guard.x - g.player.x) + Math.abs(g.guard.y - g.player.y), 1);
    assert.deepEqual([g.guard.x, g.guard.y], [5, 5], "shortest reachable cardinal neighbor");
    assert.deepEqual([g.state().stopIndex, g.state().arrivals, g.state().pendingWaypoint], [0, 0, "player_stop"]);
    assert.deepEqual(g.messages(), ["Move out of the way!"]);
    tick(g, 8); assert.deepEqual(g.messages(), ["Move out of the way!"]);
    g.player.teleportTo(6, 6, 0); tick(g);
    assert.deepEqual([g.guard.x, g.guard.y, g.state().stopIndex, g.state().arrivals], [6, 5, 1, 1]);
    assertClean(g);
});

test("nonplayer stop has its own inspection and resumes at the exact original coordinate", async () => {
    const g = await blockedGame(); g.player.teleportTo(6, 6, 0);
    for (let step = 0; step < 25 && !g.messages().includes("What's this?"); step++) tick(g);
    assert.deepEqual(g.messages(), ["What's this?"]);
    assert.equal(Math.abs(g.guard.x - g.blocker.x) + Math.abs(g.guard.y - g.blocker.y), 1);
    assert.deepEqual([g.state().stopIndex, g.state().arrivals], [1, 1]);
    tick(g, 8); assert.deepEqual(g.messages(), ["What's this?"]);
    g.blocker.onTouch(g.map, g.player); tick(g);
    assert.deepEqual([g.guard.x, g.guard.y, g.state().stopIndex, g.state().arrivals], [9, 3, 2, 2]);
    tick(g, 15); assert.ok(g.state().laps >= 1); assertClean(g);
});

test("already-adjacent inspection notices changed blocker identities without duplicate complaints", async () => {
    const g = await blockedGame(); g.guard.teleportTo(5, 5, 1);
    tick(g, 3); assert.deepEqual(g.messages(), ["Move out of the way!"]);
    g.player.teleportTo(6, 6, 0); g.blocker.teleportTo(6, 5, 0);
    tick(g, 4); assert.deepEqual(g.messages(), ["Move out of the way!", "What's this?"]);
    g.blocker.teleportTo(9, 3, 0); g.player.teleportTo(6, 5, 0);
    tick(g, 4); assert.deepEqual(g.messages(), ["Move out of the way!", "What's this?", "Move out of the way!"]);
    assert.deepEqual([g.state().stopIndex, g.state().arrivals], [0, 0]); assertClean(g);
});

test("unknown obstruction and unreachable neighbors cannot cause distant inspection or route progress", async () => {
    const g = await blockedGame();
    // The enclosing walls keep the occupant out of sight and prevent every approach.
    for (const [x, y] of [[6, 4], [7, 5], [6, 6], [5, 5]]) g.map.setCell(x, y, "wall");
    assert.notEqual(g.map.observeEntity(g.guard, g.player).classification, "clear");
    tick(g, 15);
    assert.deepEqual(g.messages(), []);
    assert.deepEqual([g.state().stopIndex, g.state().arrivals], [0, 0]);
    assert.ok(Math.abs(g.guard.x - 6) + Math.abs(g.guard.y - 5) > 1);
    assert.equal(g.map.getCell(g.guard.x, g.guard.y).isWall, false);
    assertClean(g);
});

test("a visible blocker with all four approach cells occupied cannot be inspected remotely", async () => {
    const g = await blockedGame();
    for (const [index, [x, y]] of [[6, 4], [7, 5], [6, 6], [5, 5]].entries())
        g.map.addEntityPlacement("patrol_blocker", x, y, { id: `ring_${index}` });
    g.bridge.apply(g.world, g.map, g.player, true);
    assert.equal(g.map.observeEntity(g.guard, g.player).classification, "clear");
    tick(g, 10);
    assert.deepEqual([g.state().stopIndex, g.state().arrivals], [0, 0]);
    assert.ok(Math.abs(g.guard.x - 6) + Math.abs(g.guard.y - 5) > 1);
    assert.deepEqual(g.messages(), []); assertClean(g);
});

test("blocked gameplay save restores the intended stop and notification latch before resuming", async () => {
    const g = await blockedGame(); tick(g, 10);
    const saved = g.bridge.exportGameplayState();
    // The bridge stores NPC/script state; the full game save separately owns the player pose.
    const playerPose = { x: g.player.x, y: g.player.y, direction: g.player.direction };
    assert.deepEqual(g.messages(), ["Move out of the way!"]);
    g.player.teleportTo(6, 6, 0); tick(g, 3);
    g.bridge.restoreGameplayState(saved);
    g.player.teleportTo(playerPose.x, playerPose.y, playerPose.direction); tick(g, 5);
    assert.deepEqual([g.state().pendingWaypoint, g.state().stopIndex, g.state().arrivals], ["player_stop", 0, 0]);
    assert.deepEqual(g.messages(), ["Move out of the way!"]);
    g.player.teleportTo(6, 6, 0); tick(g);
    assert.deepEqual([g.guard.x, g.guard.y, g.state().arrivals], [6, 5, 1]); assertClean(g);
});

test("patrol scopes and positions survive gameplay save/restore and keep progressing", async () => {
    const g = await patrolGame();
    for (let step = 0; step < 40; step++) g.map.moveRealtimeEntities();
    const saved = g.bridge.exportGameplayState();
    const scopes = ["amber_guard", "blue_guard"].map(id => structuredClone(g.vars(id)));
    const positions = g.map.entities.filter(entity => entity.placementId).map(entity => [entity.placementId, entity.x, entity.y]);
    for (let step = 0; step < 15; step++) g.map.moveRealtimeEntities();
    g.bridge.restoreGameplayState(saved);
    assert.deepEqual(structuredClone(["amber_guard", "blue_guard"].map(id => g.vars(id))), scopes);
    assert.deepEqual(g.map.entities.filter(entity => entity.placementId).map(entity => [entity.placementId, entity.x, entity.y]), positions);
    for (let step = 0; step < 50; step++) g.map.moveRealtimeEntities();
    for (const [index, id] of ["amber_guard", "blue_guard"].entries()) assert.ok(g.vars(id).arrivals > scopes[index].arrivals);
});

test("patrol destinations follow edited waypoints and the self-contained package reopens", async () => {
    const opened = await WorldPackage.open(await WorldPackage.create(await createWorld()));
    try {
        assert.ok(opened.worldData.maps.some(map => map.name === "Blocked Patrol Laboratory"));
        const g = await patrolGame(opened.worldData);
        const point = g.map.getWaypoint("north_passage");
        g.map.setWaypoint({ ...point, x: 10 });
        const amber = g.map.entities.find(entity => entity.placementId === "amber_guard");
        let reached = false;
        for (let step = 0; step < 70; step++) {
            g.map.moveRealtimeEntities();
            if (g.vars("amber_guard").reachedIndex === 2) {
                assert.equal(amber.x, 10); assert.equal(amber.y, point.y); reached = true; break;
            }
        }
        assert.equal(reached, true);
        assert.deepEqual(g.map.getRoute("repeated_patrol").waypointIds, longStops);
        assert.equal(g.map.getEntityPlacement("amber_guard").properties.patrolRouteId, "repeated_patrol");
        assert.equal(g.output.filter(entry => entry.level === "error").length, 0);
    } finally { opened.assetStore.close(); }
});
