"use strict";
const fs = require("node:fs/promises"), path = require("node:path"), {spawnSync} = require("node:child_process");
const fixture = require("../helpers/movementFixture.cjs"), WorldPackage = require("../../scripts/TardQuestWorldPackage.js");

const sequenceSource = `scope visitor to map visit
scope boostaSceneActive to world
lock sequence input
set sequence movement allowance @patrol_nw 0
set sequence movement allowance @patrol_se 0
set boostaSceneActive to true
set sceneOutcome to "spawn failed"
spawn entity "boosta_visitor" at waypoint "visitor_spawn" facing east into visitor
if visitor exists then
    remove visitor after sequence
    start moving visitor toward @player every 80 milliseconds within 20 seconds into approach
    wait for task approach into approachOutcome
    set sceneOutcome to approachOutcome
    if approachOutcome is "arrived" then
        play viewport overlay "boosta_overlay" into overlayOutcome
        set sceneOutcome to overlayOutcome
        if overlayOutcome is "completed" then
            track player facing toward visitor every 80 milliseconds within 20 seconds into departureTracking
            start moving visitor toward waypoint "visitor_exit" every 80 milliseconds within 20 seconds into departure
            wait for task departure into departureOutcome
            cancel sequence task departureTracking
            set sceneOutcome to departureOutcome
            if departureOutcome is "arrived" then
                set escaped to entity at waypoint visitor "visitor_exit"
            end
        end
    end
end
if escaped then
    print "The visitor reached the exit."
else
    print "BOOSTA scene fallback cleanup: {{ sceneOutcome }}."
end
if visitor exists then remove visitor end
set boostaSceneActive to false
set sceneDone to true`;

const cueSource = `scope boostaSceneActive to world
scope boostaApplied to world
if boostaSceneActive and boostaApplied is false then
    set hero to @player party leader
    if hero is not false then
        adjust member core stat hero "maxHp" 100 into adjusted
        if adjusted then
            set boostaApplied to true
            print "BOOSTA!"
        else
            print "BOOSTA failed: maxHp adjustment rejected."
        end
    else
        print "BOOSTA failed: player party leader unavailable."
    end
end`;
const patrolScripts = {events: {
    movePlan: {source: "set patrol to patrol route of entity\nreturn route waypoint patrol stopIndex"},
    destinationReached: {source: `increment arrivals by 1
increment stopIndex by 1
if stopIndex is 4 then set stopIndex to 0 increment laps by 1 end`},
}};
const svg = source => `data:image/svg+xml;base64,${Buffer.from(source).toString("base64")}`;
async function createWorld() {
    const {world} = fixture(); world.clear(); world.id = "world_boosta_cutscene_laboratory";
    world.name = "Enter-triggered BOOSTA laboratory";
    world.description = "Watch the two corner patrols, then step north onto the bright trigger. Controls and patrols stop while a visitor approaches, plays BOOSTA (+100 core max HP at the midpoint), and leaves. Facing tracks only the departure. Once per World run; Test Reset replays.";
    const region = world.createRegion("BOOSTA laboratory"), map = world.createMap(region.id, "BOOSTA courtyard", 19, 15);
    map.setEntrance(9, 12, 0);
    for (const [id, color] of [["slate", "#354754"], ["trigger", "#31bba1"], ["exit", "#288442"], ["northwest", "#785723"], ["southeast", "#254d85"]]) {
        const src = svg(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><path fill="${color}" d="M0 0h32v32H0z"/><path stroke="#99acba" stroke-opacity=".3" fill="none" d="M0 0h32v32H0z"/></svg>`);
        world.setImageDefinition({ id: `image_${id}`, name: id, src,
            width: 32, height: 32, mimeType: "image/svg+xml" });
        world.setTextureDefinition({ id, name: id,
            imageId: `image_${id}` });
    }
    for (let y = 0; y < 15; y++) for (let x = 0; x < 19; x++) map.setCell(x, y,
        x === 0 || y === 0 || x === 18 || y === 14 ? "wall" : "floor", {
            floorTextureId: x === 17 && y === 3 ? "exit" : x === 9 && y === 11 ? "trigger" : x < 6 && y < 6 ? "northwest" : x > 12 && y > 9 ? "southeast" : "slate",
            wallTextureIds: {north: "slate", east: "slate", south: "slate", west: "slate"},
        });
    const stops = [["visitor_spawn", 2, 8], ["visitor_exit", 17, 3],
        ["nw_0", 2, 2], ["nw_1", 5, 2], ["nw_2", 5, 5], ["nw_3", 2, 5],
        ["se_0", 13, 10], ["se_1", 16, 10], ["se_2", 16, 12], ["se_3", 13, 12]];
    for (const [id, x, y] of stops) map.setWaypoint({id, name: id.replaceAll("_", " "), x, y});
    world.setPartyMemberDefinition({id: "viewer", name: "Observer", baseStats: {maxHp: 100},
        traits: {sightRange: 20, sightSensitivity: 1, fieldOfView: 360, isPlayerCharacter: true, canUse: true}});
    world.playerPartyMemberDefinitionId = "viewer";
    for (const [id, name, color] of [["patrol_nw", "Northwest patrol", "#ffbd4a"], ["patrol_se", "Southeast patrol", "#59c7ff"], ["boosta_visitor", "BOOSTA visitor", "#4df5b6"]]) {
        world.setImageDefinition({
            id: `image_${id}`, name,
            src: svg(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="48"><circle cx="16" cy="9" r="7" fill="#f0d7b3"/><path d="M8 18h16l4 19H4z" fill="${color}"/><path d="M9 37h5v10H9zm9 0h5v10h-5z" fill="#20252d"/></svg>`),
            width: 32, height: 48, mimeType: "image/svg+xml",
        });
        world.setSpriteDefinition({
            id, name, type: "billboard", directional: false,
            worldWidth: .65, worldHeight: .95, depthOffset: 0,
            defaultAnimation: "idle",
            animations: {idle: {frameDurationMs: 500, loop: true}},
            lods: [{frames: {idle: [{imageId: `image_${id}`}]}}],
        });
        const patrol = id !== "boosta_visitor";
        world.setEntityDefinition({id, name, mapCharacter: patrol ? id === "patrol_nw" ? "A" : "B" : "V", spriteIds: [id],
            movementAllowance: patrol ? 1 : 0, ...(patrol && {realtimeMovement: {intervalMs: id === "patrol_nw" ? 450 : 550}}),
            startingKnowledge: {mode: "snapshot", unknown: "avoid"}, scripts: patrol ? patrolScripts : {events: {movePlan: {source: "return false"}}}});
        if (patrol) {
            const corner = id === "patrol_nw" ? "nw" : "se", route = `${corner}_circuit`, home = map.getWaypoint(`${corner}_3`);
            map.setRoute({id: route, name: `${name} circuit`, waypointIds: [0, 1, 2, 3].map(i => `${corner}_${i}`)});
            map.addEntityPlacement(id, home.x, home.y, {id, properties: {patrolRouteId: route}, variables: {stopIndex: 0, arrivals: 0, laps: 0}});
        }
    }
    world.setEntityDefinition({id: "director", name: "Enter here — BOOSTA", mapCharacter: "!", movementAllowance: 0,
        scripts: {events: {enter: {source: `if actor is @player and world variable sceneStarted is false then
set world variable sceneStarted to true
trigger "sequence"
end`}, sequence: {source: sequenceSource}}}});
    map.addEntityPlacement("director", 9, 11, {id: "director", variables: {escaped: false, sceneDone: false}});
    const videoPath = path.resolve(__dirname, "../../assets/viewport-overlays/boosta.webm"), video = await fs.readFile(videoPath);
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", videoPath], {encoding: "utf8"});
    const durationMs = Math.round(Number(probe.stdout) * 1000);
    if (probe.status !== 0 || durationMs !== 3000) throw new Error("BOOSTA clip must measure 3000 ms");
    world.setViewportOverlayDefinition({id: "boosta_overlay", name: "BOOSTA midpoint signal (3 seconds)", src: `data:video/webm;base64,${video.toString("base64")}`,
        cues: [{event: "boosta", startMs: durationMs / 2}], scripts: {events: {boosta: {source: cueSource}}}});
    const data = world.toData(); if (!world.fromData(data)) throw new Error("Invalid BOOSTA laboratory");
    for (const entry of world.getScriptOwners()) {
        const result = world.getScriptProgram(entry.owner);
        if (result.diagnostics.length) throw new Error(`${entry.path}: ${JSON.stringify(result.diagnostics)}`);
    }
    return data;
}
module.exports = {createWorld, sequenceSource, cueSource, patrolScripts};
if (require.main === module) createWorld().then(async data => {
    const blob = await WorldPackage.create(data, {zip: {date: new Date(0)}});
    await fs.writeFile(path.resolve(__dirname, "../../examples/boosta-cutscene-laboratory.tqworld"), Buffer.from(await blob.arrayBuffer()));
}).catch(error => {console.error(error); process.exitCode = 1;});
