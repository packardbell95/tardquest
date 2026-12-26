"use strict";
const fs = require("node:fs/promises"), path = require("node:path");
const fixture = require("../helpers/movementFixture.cjs");
const WorldPackage = require("../../scripts/TardQuestWorldPackage.js");

// The movement laboratory's guardScripts pattern, without pursuit/distraction:
// a map-scoped route binding supplies movePlan and arrival advances actor state.
const patrolScripts = { events: {
    movePlan: { source: "set patrol to patrol route of entity\nreturn route waypoint patrol stopIndex" },
    destinationReached: { source: `set reachedIndex to stopIndex
increment arrivals by 1
if entity at waypoint entity "north_passage" then increment passageVisits by 1 end
increment stopIndex by 1
set patrol to patrol route of entity
set stopCount to route length patrol
if stopIndex is stopCount then
    set stopIndex to 0
    increment laps by 1
end
set displayStop to reachedIndex + 1
print "{{ name }} reached stop {{ displayStop }}; next route index {{ stopIndex }}."` },
    movementBlocked: { source: "increment blocked by 1" },
} };
const longStops = [
    "west_post", "north_mid", "north_passage", "east_post", "south_mid", "home_post",
    "west_post", "north_mid", "north_passage", "east_post", "south_mid", "home_post",
    "west_post", "north_mid", "north_passage", "east_post", "south_mid", "home_post",
    "west_post", "north_mid", "east_post", "south_mid", "home_post", "north_mid",
];
// Reaction handlers own state. movePlan only chooses an exact route goal or a
// currently perceived occupant to approach through the existing entity primitive.
const blockedPatrolScripts = {
    common: { source: `function inspectObstruction
set candidate to false
if entity can see entity @player and entity at waypoint @player pendingWaypoint then set candidate to @player end
if entity can see entity @patrol_blocker and entity at waypoint @patrol_blocker pendingWaypoint then set candidate to @patrol_blocker end
if event obstruction is "entity" and entity at waypoint actor pendingWaypoint then set candidate to actor end
if candidate is not approachTarget then set notifiedBlocker to false end
set approachTarget to candidate
if candidate is false then return end
set dx to entity x entity - entity x candidate
set dy to entity y entity - entity y candidate
set separation to dx * dx + dy * dy
if separation is 1 and notifiedBlocker is not candidate then
    if candidate is @player then
        print "Move out of the way!"
    else
        print "What's this?"
    end
    set notifiedBlocker to candidate
end
end` },
    events: {
        movePlan: { source: `if approachTarget is not false and entity can see entity approachTarget and entity at waypoint approachTarget pendingWaypoint then return approachTarget end
set patrol to patrol route of entity
return route waypoint patrol stopIndex` },
        pathUnavailable: { source: "call inspectObstruction" },
        movementBlocked: { source: "call inspectObstruction" },
        destinationReached: { source: `if entity at waypoint entity pendingWaypoint then
    increment arrivals by 1
    increment stopIndex by 1
    if stopIndex is 3 then set stopIndex to 0 increment laps by 1 end
    if stopIndex is 0 then
        set pendingWaypoint to "player_stop"
    else if stopIndex is 1 then
        set pendingWaypoint to "porter_stop"
    else
        set pendingWaypoint to "inspection_home"
    end
    set approachTarget to false
    set notifiedBlocker to false
else
    call inspectObstruction
end` },
    },
};
const svgSource = source => `data:image/svg+xml;base64,${Buffer.from(source).toString("base64")}`;
async function createWorld() {
    const { world } = fixture(); world.clear();
    world.id = "world_route_patrol_laboratory";
    world.name = "Repeated route patrol laboratory";
    world.description = "Patrol room: Amber follows a 24-stop circuit with North Passage at stops 3, 9 and 15; Blue follows a separate triangle. Blocked Patrol Laboratory: stand on the entrance waypoint to block the Inspecting guard, then move aside; the stationary porter demonstrates a nonplayer blockage. All patrols run every 500 ms. Inspect NPC Belief Map and BAStard Output in Test.";
    const region = world.createRegion("Patrol laboratory");
    const map = world.createMap(region.id, "Patrol room", 19, 15);
    map.setEntrance(10, 11, 0);
    for (const [id, color, accent] of [["slate", "#414b57", "#566475"], ["amber_floor", "#65512b", "#8a7139"], ["blue_floor", "#294d66", "#3a6c8c"]]) {
        const src = svgSource(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path fill="${color}" d="M0 0h32v32H0z"/><path fill="${accent}" d="M0 0h16v16H0zM16 16h16v16H16z"/></svg>`);
        if (! world.setImageDefinition({
            id: `image_${id}`, name: id, src, width: 32, height: 32,
            mimeType: "image/svg+xml",
        }) || ! world.setTextureDefinition({
            id, name: id, imageId: `image_${id}`,
        })) {
            throw new Error(`Invalid texture ${id}`);
        }
    }
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
        const border = x === 0 || y === 0 || x === map.width - 1 || y === map.height - 1;
        map.setCell(x, y, border ? "wall" : "floor", {
            floorTextureId: y <= 8 ? x <= 10 ? "amber_floor" : "blue_floor" : "slate",
            wallTextureIds: { north: "slate", east: "slate", south: "slate", west: "slate" },
        });
    }
    for (const [id, name, x, y] of [
        ["west_post", "West post", 3, 3], ["north_mid", "North mid", 6, 3],
        ["north_passage", "North Passage", 9, 3], ["east_post", "East post", 9, 6],
        ["south_mid", "South mid", 6, 6], ["home_post", "Amber home", 3, 6],
        ["blue_north", "Blue north", 14, 3], ["blue_east", "Blue east", 16, 6], ["blue_home", "Blue home", 13, 7],
    ]) map.setWaypoint({ id, name, x, y });
    map.setRoute({ id: "repeated_patrol", name: "Amber circuit — repeated passage", waypointIds: longStops });
    map.setRoute({ id: "short_patrol", name: "Blue triangle", waypointIds: ["blue_north", "blue_east", "blue_home"] });
    world.setPartyMemberDefinition({ id: "observer", name: "Observer", baseStats: { maxHp: 100 },
        traits: { sightRange: 20, sightSensitivity: 1, fieldOfView: 360, isPlayerCharacter: true, canUse: true } });
    world.playerPartyMemberDefinitionId = "observer";
    world.setPartyMemberDefinition({ id: "patroller", name: "Patroller", baseStats: { maxHp: 100 },
        traits: { sightRange: 20, sightSensitivity: 1, fieldOfView: 360 } });
    for (const [id, name, color, route, home, x, y, stopIndex] of [
        ["amber_guard", "Amber courier", "#ffbd4a", "repeated_patrol", "home_post", 3, 6, 0],
        ["blue_guard", "Blue porter", "#59c7ff", "short_patrol", "blue_home", 13, 7, 1],
    ]) {
        // Simple code-native vector figures keep the package self-contained.
        const src = svgSource(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="48"><circle cx="16" cy="9" r="7" fill="#f0d7b3"/><path d="M8 18h16l4 19H4z" fill="${color}"/><path d="M9 37h5v10H9zm9 0h5v10h-5z" fill="#20252d"/><path d="M8 5h16v5H8z" fill="${color}"/></svg>`);
        if (!world.setImageDefinition({
            id: `image_${id}`, name, src, width: 32, height: 48,
            mimeType: "image/svg+xml",
        })) {
            throw new Error(`Invalid Image for ${id}`);
        }
        if (!world.setSpriteDefinition({
            id, name, type: "billboard", directional: false,
            worldWidth: 0.65, worldHeight: 0.95, depthOffset: 0,
            defaultAnimation: "idle",
            animations: {
                idle: {frameDurationMs: 500, loop: true},
            },
            lods: [{
                frames: {idle: [{imageId: `image_${id}`}]},
            }],
        })) {
            throw new Error(world.lastSpriteError);
        }
        world.setEntityDefinition({ id, name, mapCharacter: id === "amber_guard" ? "A" : "B", spriteIds: [id],
            movementAllowance: 1, realtimeMovement: { intervalMs: 500 },
            startingKnowledge: { mode: "snapshot", unknown: "avoid" }, scripts: patrolScripts });
        map.addEntityPlacement(id, x, y, { id, direction: 0,
            properties: { patrolRouteId: route, homeWaypointId: home },
            variables: { stopIndex, reachedIndex: -1, arrivals: 0, passageVisits: 0, laps: 0, blocked: 0 },
            overrideParty: true, party: [{ id: `${id}_leader`, definitionId: "patroller", overrides: {} }] });
    }
    const blockedMap = world.createMap(region.id, "Blocked Patrol Laboratory", 13, 11);
    blockedMap.setEntrance(6, 5, 2);
    for (let y = 0; y < blockedMap.height; y++) for (let x = 0; x < blockedMap.width; x++) {
        blockedMap.setCell(x, y, x === 0 || y === 0 || x === 12 || y === 10 ? "wall" : "floor", {
            floorTextureId: x === 6 && y === 5 ? "amber_floor" : "slate",
            wallTextureIds: { north: "slate", east: "slate", south: "slate", west: "slate" },
        });
    }
    for (const [id, name, x, y] of [["player_stop", "Stand here — player stop", 6, 5],
        ["porter_stop", "Stationary porter stop", 9, 3], ["inspection_home", "Inspection home", 2, 5]])
        blockedMap.setWaypoint({ id, name, x, y });
    blockedMap.setRoute({ id: "inspection_patrol", name: "Exact stops with obstruction inspection", waypointIds: ["player_stop", "porter_stop", "inspection_home"] });
    world.setEntityDefinition({ id: "blocked_guard", name: "Inspecting guard", mapCharacter: "G", spriteIds: ["amber_guard"],
        movementAllowance: 1, realtimeMovement: { intervalMs: 500 },
        startingKnowledge: { mode: "none", unknown: "attempt" }, scripts: blockedPatrolScripts });
    world.setEntityDefinition({ id: "patrol_blocker", name: "Stationary porter (bump to dismiss)", mapCharacter: "P", spriteIds: ["blue_guard"],
        movementAllowance: 0, scripts: { events: { touch: { source: "if actor is @player then remove entity end" } } } });
    blockedMap.addEntityPlacement("blocked_guard", 2, 5, { id: "blocked_guard", direction: 1,
        properties: { patrolRouteId: "inspection_patrol", homeWaypointId: "inspection_home" },
        variables: { stopIndex: 0, pendingWaypoint: "player_stop", arrivals: 0, laps: 0, approachTarget: false, notifiedBlocker: false },
        overrideParty: true, party: [{ id: "blocked_guard_leader", definitionId: "patroller", overrides: {} }] });
    blockedMap.addEntityPlacement("patrol_blocker", 9, 3, { id: "patrol_blocker" });
    const data = world.toData();
    if (!world.fromData(data)) throw new Error("Invalid route patrol laboratory");
    for (const entry of world.getScriptOwners()) {
        const result = world.getScriptProgram(entry.owner);
        if (result.diagnostics.length) throw new Error(`${entry.path}: ${JSON.stringify(result.diagnostics)}`);
    }
    return data;
}
module.exports = { createWorld, patrolScripts, longStops, blockedPatrolScripts };
if (require.main === module) createWorld().then(async data => {
    const blob = await WorldPackage.create(data, { zip: { date: new Date(0) } });
    await fs.writeFile(path.resolve(__dirname, "../../examples/route-patrol-laboratory.tqworld"), Buffer.from(await blob.arrayBuffer()));
}).catch(error => { console.error(error); process.exitCode = 1; });
