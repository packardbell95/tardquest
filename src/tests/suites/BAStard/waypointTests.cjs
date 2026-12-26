"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fixture = require("../../helpers/movementFixture.cjs");

test("map spatial resources validate, clone, and round-trip with placement bindings", () => {
    const g = fixture({ placement: { properties: { homeWaypointId: "post", patrolRouteId: "patrol" } } });
    assert.equal(g.map.setWaypoint({ id: "post", name: "Post", x: 5, y: 2 }), true);
    assert.equal(g.map.setWaypoint({ id: "bad", name: "Bad", x: -1, y: 2 }), false);
    assert.equal(g.map.setRoute({ id: "patrol", name: "Patrol", waypointIds: ["post"] }), true);
    const points = g.map.waypoints; points[0].x = 10; assert.equal(g.map.getWaypoint("post").x, 5);
    const data = g.world.toData(); assert.equal(g.world.fromData(data), true);
    const map = g.world.maps[0]; assert.equal(map.getWaypoint("post").x, 5);
    assert.equal(map.getRoute("patrol").waypointIds[0], "post");
    assert.equal(map.entityPlacements[0].properties.patrolRouteId, "patrol");
    const bad = map.toData(); bad.waypoints.push(bad.waypoints[0]);
    assert.equal(map.constructor.fromData(bad), null);
});

test("spatial replacements validate atomically and preserve unrelated placement properties", () => {
    const g = fixture({ placement: { properties: { homeWaypointId: "post", name: "Keep", custom: { value: 7 } } } });
    g.map.setWaypoint({ id: "post", name: "Post", x: 3, y: 2 });
    g.map.setRoute({ id: "patrol", name: "Patrol", waypointIds: ["post", "post"] });
    const before = JSON.stringify(g.map.toData());
    const next = { waypoints: [{ id: "renamed", name: "Post", x: 3, y: 2 }],
        routes: [{ id: "patrol", name: "Patrol", waypointIds: ["renamed", "renamed"] }],
        bindings: [{ id: "walker", homeWaypointId: "renamed", patrolRouteId: "patrol" }] };
    for (const invalid of [
        { ...next, waypoints: [...next.waypoints, ...next.waypoints] },
        { ...next, routes: [{ ...next.routes[0], waypointIds: ["bad id"] }] },
        { ...next, bindings: [{ id: "missing", homeWaypointId: "renamed" }] },
        { ...next, bindings: [{ id: "walker", homeWaypointId: "bad id" }] },
        { ...next, waypoints: [{ ...next.waypoints[0], x: -1 }] },
    ]) {
        assert.equal(g.map.replaceSpatialResources(invalid), false);
        assert.equal(JSON.stringify(g.map.toData()), before);
    }
    assert.equal(g.map.replaceSpatialResources(next), true);
    assert.equal(g.map.getWaypoint("post"), null);
    assert.deepEqual(g.map.getRoute("patrol").waypointIds, ["renamed", "renamed"]);
    assert.equal(g.map.getEntityPlacement("walker").properties.name, "Keep");
    assert.deepEqual(g.map.getEntityPlacement("walker").properties.custom, { value: 7 });
    next.routes[0].waypointIds[0] = "mutated";
    assert.equal(g.map.getRoute("patrol").waypointIds[0], "renamed");
});

test("script route destinations follow relocated markers and retain independent actor state", () => {
    const g = fixture({ events: { movePlan: 'return route waypoint "patrol" 0', destinationReached: 'increment visits by 1' } });
    g.map.setWaypoint({ id: "post", name: "Post", x: 3, y: 2 });
    g.map.setRoute({ id: "patrol", name: "Patrol", waypointIds: ["post"] });
    assert.equal(g.map.moveEntities()[0].kind, "arrived");
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.visits, 1);
    g.map.setWaypoint({ id: "post", name: "Post", x: 5, y: 2 });
    g.map.moveEntities(); assert.equal(g.entity.x, 4);
    const saved = g.bridge.exportGameplayState();
    assert.equal(saved.scripts.runtime !== undefined, true);
    g.map.moveEntities(); assert.equal(g.entity.x, 5);
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.visits, 2);
});

test("binding queries, arrival queries and missing stops use typed helper results", () => {
    const g = fixture({ placement: { properties: { homeWaypointId: "post", patrolRouteId: "patrol" } }, events: {
        movePlan: "set home to home waypoint of @walker return waypoint location home",
        act: "set routeId to patrol route of @walker set stops to route length routeId set atPost to entity at waypoint @walker \"post\" set missing to route waypoint routeId 9",
    } });
    g.map.setWaypoint({ id: "post", name: "Post", x: 3, y: 2 });
    g.map.setRoute({ id: "patrol", name: "Patrol", waypointIds: ["post"] });
    g.map.updateEntities();
    const state = g.bridge.inspectEntity(g.map.id, "walker").variables;
    assert.equal(state.routeId, "patrol"); assert.equal(state.stops, 1);
    assert.equal(state.atPost, true); assert.equal(state.missing, false);
    assert.deepEqual(g.output, []);
});

test("unwalkable waypoint reports pathUnavailable, metadata never creates entities", () => {
    const g = fixture({ events: { movePlan: 'return waypoint location "post"', pathUnavailable: 'increment failures by 1' } });
    const count = g.map.entities.length;
    g.map.setWaypoint({ id: "post", name: "Post", x: 3, y: 2 }); g.map.setCell(3, 2, "wall");
    g.entity.knowledge.observe({source: "contact", x: 3, y: 2, blocked: true});
    g.map.moveEntities(); assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.failures, 1);
    assert.equal(g.map.entities.length, count);
});

test("two guards share a route with independently restored visit counters", () => {
    const g = fixture({ events: { movePlan: 'return route waypoint "patrol" 0', act: 'increment visits by 1' } });
    g.map.setWaypoint({ id: "post", name: "Post", x: 8, y: 2 });
    g.map.setRoute({ id: "patrol", name: "Patrol", waypointIds: ["post"] });
    g.map.addEntityPlacement("walker", 2, 4, { id: "other", direction: 1, variables: { visits: 10 } });
    g.bridge.apply(g.world, g.map, g.player, true);
    g.map.updateEntities();
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.visits, 1);
    assert.equal(g.bridge.inspectEntity(g.map.id, "other").variables.visits, 11);
    const save = g.bridge.exportGameplayState();
    g.map.updateEntities();
    g.bridge.restoreGameplayState(save);
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.visits, 1);
    assert.equal(g.bridge.inspectEntity(g.map.id, "other").variables.visits, 11);
    assert.equal(g.map.getRoute("patrol").waypointIds[0], "post");
});

test("entity destinations choose a free adjacent stop when the nearest stop is occupied", () => {
    const g = fixture({ events: { movePlan: "return @player" } });
    g.player.teleportTo(7, 2, 0);
    const blocker = g.MapEntityBuilder("blocker"); blocker.onTouch = () => {};
    g.map.addEntity(blocker, 6, 2, 0);
    // The actor can see this occupant; unseen occupancy is not omniscient.
    g.entity.sightRange = 20; g.entity.sightSensitivity = 1; g.entity.fieldOfView = 360;
    g.map.moveEntities();
    assert.notDeepEqual({ x: g.entity.target.x, y: g.entity.target.y }, { x: 6, y: 2 });
    assert.equal(Math.abs(g.entity.target.x - 7) + Math.abs(g.entity.target.y - 2), 1);
});

test("an entity with no reachable adjacent stop reports pathUnavailable", () => {
    const g = fixture({ events: { movePlan: "return @player", pathUnavailable: "increment failures by 1" } });
    g.player.teleportTo(7, 5, 0);
    for (const [x, y] of [[7, 4], [8, 5], [7, 6], [6, 5]]) {
        g.map.setCell(x, y, "wall");
        g.entity.knowledge.observe({source: "contact", x, y, blocked: true});
    }
    g.map.moveEntities();
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.failures, 1);
});

test("missing spatial resources return false with bounded source-located diagnostics", () => {
    const g = fixture({events: {touch: 'set point to waypoint location "gone"\nset route to route waypoint "missing" 0\nset length to route length "missing"\nset again to waypoint location "gone"'}});
    g.entity.onTouch(g.map, g.player);
    const values = g.bridge.inspectEntity(g.map.id, "walker").variables;
    assert.equal(values.point, false); assert.equal(values.route, false); assert.equal(values.length, false);
    assert.equal(g.output.length, 2); assert.equal(g.output[0].code, "WAYPOINT_REFERENCE");
    assert.equal(g.output[0].source.line, 1); assert.equal(g.output[1].code, "ROUTE_REFERENCE");
    assert.equal(g.output[1].source.line, 2); assert.match(g.output[1].message, /missing/);
    g.map.setWaypoint({id: "gone", name: "Restored", x: 4, y: 4});
    g.map.setRoute({id: "missing", name: "Restored", waypointIds: ["gone"]});
    g.output.length = 0; g.entity.onTouch(g.map, g.player); assert.equal(g.output.length, 0);
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.point, "4,4");
});

test("spatial IDs, placement bindings and resource counts enforce the same bounds before export and import", () => {
    const g = fixture(), id = "p".repeat(128), long = id + "p";
    assert.equal(g.map.setWaypoint({id, name: "Bound", x: 3, y: 3}), true);
    assert.equal(g.map.setWaypoint({id: long, name: "Too long", x: 3, y: 3}), false);
    assert.equal(g.map.setRoute({id: long, name: "Too long", waypointIds: []}), false);
    assert.equal(g.map.setRoute({id: "bad_stop", name: "Bad stop", waypointIds: [long]}), false);
    assert.equal(g.map.addEntityPlacement("walker", 3, 3, {properties: {homeWaypointId: long}}), null);
    assert.equal(g.map.updateEntityPlacement("walker", {properties: {patrolRouteId: long}}), false);
    const bad = g.map.toData(); bad.waypoints[0].id = long;
    assert.equal(g.GameMap.fromData(bad), null);
    const limit = g.GameMap.maximumSpatialResources; g.GameMap.maximumSpatialResources = 2;
    try {
        assert.equal(g.map.setWaypoint({id: "second", name: "Second", x: 4, y: 3}), true);
        assert.equal(g.map.setWaypoint({id: "third", name: "Third", x: 5, y: 3}), false);
        assert.equal(g.map.setWaypoint({id, name: "Edited", x: 3, y: 4}), true);
        for (const route of ["one", "two"]) assert.equal(g.map.setRoute({id: route, name: route, waypointIds: [id]}), true);
        assert.equal(g.map.setRoute({id: "three", name: "Three", waypointIds: []}), false);
        assert.equal(g.map.setRoute({id: "one", name: "Edited", waypointIds: [id, "second"]}), true);
        assert.equal(g.map.setRoute({id: "one", name: "Too many stops", waypointIds: [id, id, id]}), false);
        assert.ok(g.GameMap.fromData(g.map.toData()));
    } finally {g.GameMap.maximumSpatialResources = limit;}
});
