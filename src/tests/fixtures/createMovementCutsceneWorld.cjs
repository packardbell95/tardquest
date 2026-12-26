"use strict";
const fs = require("node:fs/promises"), path = require("node:path"), vm = require("node:vm");
const fixture = require("../helpers/movementFixture.cjs"), memoryWorld = require("./createMovementKnowledgeWorld.cjs");
const {ballScripts} = require("./realtimeScripts.cjs");
const {sigilScripts} = require("./createSpawnedEntityWorld.cjs");
const WorldPackage = require("../../scripts/TardQuestWorldPackage.js");

const dogSequence = `scope dog to map visit
lock sequence input
set player inventory access false
spawn entity "intro_dog" at waypoint "dogSpawn" facing south into dog
if dog exists then
    track player facing toward dog every 80 milliseconds within 10 seconds into tracking
    start moving dog toward waypoint "dogApproach" every 80 milliseconds within 10 seconds into approach
    wait for task approach into approachOutcome
    cancel sequence task tracking
    if approachOutcome is "arrived" then
        play viewport overlay cue "dog_bite" "bite" into biteOutcome
    else
        print "The dog cannot approach. It runs for the exit."
    end
    track player facing toward dog every 80 milliseconds within 10 seconds into tracking
    start moving dog toward waypoint "dogEscape" every 80 milliseconds within 10 seconds into escaping
    wait for task escaping into escapeOutcome
    if escapeOutcome is "arrived" then
        start moving dog toward waypoint "dogExit" every 80 milliseconds within 10 seconds into leaving
        wait for task leaving into exitOutcome
    else
        set exitOutcome to escapeOutcome
    end
    cancel sequence task tracking
    if exitOutcome is not "arrived" then print "The exit is blocked. The scene removes the dog as its fallback." end
    remove dog
else
    print "The dog could not spawn. The introduction is skipped."
end
set world variable introFinished to true
set sceneDone to true
print "The dog escaped. Confront it in the Dog yard to restore inventory access."`;

const guardScripts = {
    common: {source: `function rememberPlayer
if distractedTurns is greater than 0 or frightenedTurns is greater than 0 then return end
if target is @player and event sightClassification is "clear" then
    set lastSeenX to event targetX
    set lastSeenY to event targetY
    set investigating to true
    set searchTurns to 4
end
end`},
    events: {
        movePlan: {source: `if distractedTurns is greater than 0 then return false end
if frightenedTurns is greater than 0 then
    set home to home waypoint of entity
    return waypoint location home
end
if entity can see entity @player then return @player end
if investigating then return cell at lastSeenX lastSeenY end
set patrol to patrol route of entity
return route waypoint patrol stopIndex`},
        movementAllowance: {source: 'if distractedTurns is greater than 0 then return 0 end if frightenedTurns is greater than 0 then return 3 end if investigating then return 2 end return baseMovementAllowance'},
        sightEnter: {source: "call rememberPlayer"}, sightChange: {source: "call rememberPlayer"},
        sightLeave: {source: "if target is @player then set searchTurns to 4 end"},
        act: {source: `if distractedTurns is greater than 0 then decrement distractedTurns by 1 end
if frightenedTurns is greater than 0 then decrement frightenedTurns by 1 end
if investigating and entity can see entity @player is false then
    decrement searchTurns by 1
    if searchTurns is less than 1 then set investigating to false end
end`},
        destinationReached: {source: `if frightenedTurns is greater than 0 or distractedTurns is greater than 0 then return end
if investigating then
    set investigating to false
else
    set stopIndex to 1 - stopIndex
end`},
        distract: {source: 'set distractedTurns to 3 set frightenedTurns to 0 set investigating to false print "The Guard stops to investigate a distraction for three turns."'},
        frighten: {source: 'set frightenedTurns to 3 set distractedTurns to 0 set investigating to false print "The frightened Guard runs toward its home post for three turns."'},
        touch: {source: `if nextFright then
    set nextFright to false
    trigger "frighten"
else
    set nextFright to true
    trigger "distract"
end`},
    },
};

async function createWorld() {
    const base = await memoryWorld(), g = fixture(), {world} = g;
    if (!world.fromData(base)) throw new Error("Invalid memory laboratory base");
    world.id = "world_movement_cutscene_laboratory";
    world.name = "Movement, memory and dog encounter laboratory";
    world.description = "A dog approaches, bites and escapes while you watch. Inventory access stays unavailable until the later Dog yard victory. The courtyard portals also lead to guard patrols, remembered corridors, independent Sigils and a real-time Boulding Ball. All behavior is editable BAStard; no inventory contents are removed.";
    world.playerCapabilities.canOpenInventory = false;
    const region = world.createRegion("Movement and cutscene laboratory");
    const arrival = world.createMap(region.id, "Arrival courtyard", 15, 13);
    const patrol = world.createMap(region.id, "Patrol hall", 17, 11);
    const sigils = world.createMap(region.id, "Two Sigils", 15, 13);
    const realtime = world.createMap(region.id, "Realtime hazard", 15, 11);
    const yard = world.createMap(region.id, "Dog yard", 13, 11);
    arrival.setEntrance(6, 7, 3); patrol.setEntrance(8, 8, 0); sigils.setEntrance(7, 10, 0);
    realtime.setEntrance(7, 8, 0); yard.setEntrance(6, 8, 0);
    world.maps = [arrival, ...world.maps.filter(map => map !== arrival)];
    world.startingLocation = {mapId: arrival.id, entranceId: null};
    world.setPartyMemberDefinition({id: "viewer", name: "Observer", baseStats: {maxHp: 200, strength: 35, speed: 20},
        traits: {sightRange: 12, sightSensitivity: 1, isPlayerCharacter: true, canUse: true}});

    // These test-only PNGs are extracted frames, not World-stored sheets.
    const artRoot = path.resolve(__dirname, "sprite-art");
    const art = JSON.parse(await fs.readFile(
        path.join(artRoot, "definitions.json"), "utf8"));
    for (const [imageId, image] of Object.entries(art.images)) {
        const png = await fs.readFile(path.join(artRoot, `${imageId}.png`));
        const src = `data:image/png;base64,${png.toString("base64")}`;
        if (!world.setImageDefinition({...image, src})) {
            throw new Error(`Invalid frame Image ${imageId}`);
        }
    }
    for (const sprite of Object.values(art.sprites)) {
        if (!world.setSpriteDefinition(sprite)) {
            throw new Error(world.lastSpriteError);
        }
    }
    const bite = await fs.readFile(path.resolve(__dirname, "../../assets/viewport-overlays/dog-bite.webm"));
    world.setViewportOverlayDefinition({id: "dog_bite", name: "Dog bite", src: `data:video/webm;base64,${bite.toString("base64")}`,
        cues: [{event: "bite", startMs: 500}]});
    for (const [id, x, y] of [["dogSpawn", 2, 2], ["dogApproach", 5, 7], ["dogEscape", 7, 8], ["dogExit", 11, 8]]) {
        arrival.setWaypoint({id, name: id, x, y});
    }
    arrival.setRoute({id: "dog_path", name: "Dog scene destinations", waypointIds: ["dogSpawn", "dogApproach", "dogEscape", "dogExit"]});
    world.setEntityDefinition({id: "intro_dog", name: "Dog", mapCharacter: "D", spriteIds: ["stupidDog"], spawnLifetime: "visit", movementAllowance: 0,
        startingKnowledge: {mode: "snapshot", unknown: "avoid"}});
    world.setEntityDefinition({id: "director", name: "Dog introduction", mapCharacter: "S", scripts: {events: {
        mapLoad: {source: `scope started to map visit
if world variable introFinished is false and started is false then
    set started to true
    trigger "sequence"
end`}, sequence: {source: dogSequence},
    }}});
    arrival.addEntityPlacement("director", 1, 10, {id: "director"});
    world.setEntityDefinition({id: "gatekeeper", name: "Courtyard gatekeeper", mapCharacter: "G", scripts: {events: {touch: {source: `if world variable dogDefeated then
    print "The gate is open."
    remove entity
else
    print "The gate stays shut until you confront the dog. Use the Dog yard entrance."
end`}}}});
    arrival.addEntityPlacement("gatekeeper", 12, 7, {id: "gatekeeper"});

    world.setPartyMemberDefinition({id: "dog_member", name: "Dog", battleSpriteId: "stupidDog", baseStats: {maxHp: 12, strength: 1, speed: 1},
        traits: {sightRange: 12, sightSensitivity: 1, fieldOfView: 360}});
    world.setPartyConfigurationDefinition({id: "dog_party", name: "Dog", variants: [{id: "one", name: "Dog", members: [{slotId: "leader", definitionId: "dog_member", overrides: {}}]}]});
    world.setEntityDefinition({...world.getEntityDefinition("intro_dog"), partyConfigurationId: "dog_party"});
    world.setEntityDefinition({id: "later_dog", name: "Dog", mapCharacter: "D", spriteIds: ["stupidDog"], partyConfigurationId: "dog_party", scripts: {events: {
        touch: {source: "start battle"},
        defeat: {source: 'set world variable dogDefeated to true set player inventory access true print "The dog is defeated. Inventory access is restored."'},
    }}});
    yard.addEntityPlacement("later_dog", 6, 5, {id: "later_dog"});

    for (const [id, x, y] of [["west_post", 2, 2], ["east_post", 13, 2]]) patrol.setWaypoint({id, name: id, x, y});
    patrol.setRoute({id: "guard_patrol", name: "Shared guard patrol", waypointIds: ["west_post", "east_post"]});
    world.setPartyMemberDefinition({id: "guard_member", name: "Guard", baseStats: {maxHp: 100}, traits: {sightRange: 6, sightSensitivity: 1, fieldOfView: 180}});
    world.setEntityDefinition({id: "guard", name: "Guard", mapCharacter: "G", movementAllowance: 1, scripts: guardScripts});
    for (const [id, x, home, stopIndex] of [["guard_west", 2, "west_post", 1], ["guard_east", 13, "east_post", 0]]) {
        patrol.addEntityPlacement("guard", x, 2, {id, direction: 2, variables: {stopIndex, investigating: false},
            properties: {homeWaypointId: home, patrolRouteId: "guard_patrol"}, overrideParty: true,
            party: [{id: `${id}_leader`, definitionId: "guard_member", overrides: {}}]});
    }
    world.setPartyMemberDefinition({id: "vampire_member", name: "Vampire", battleSpriteId: "vampire", baseStats: {maxHp: 20, strength: 2, speed: 1}, traits: {sightRange: 12, sightSensitivity: 1}});
    world.setPartyConfigurationDefinition({id: "vampire_party", name: "Vampire", variants: [{id: "one", name: "One Vampire", members: [{slotId: "leader", definitionId: "vampire_member", overrides: {}}]}]});
    world.setEntityDefinition({id: "vampire", name: "Vampire", mapCharacter: "V", spriteIds: ["vampire"], spawnLifetime: "visit", partyConfigurationId: "vampire_party", movementAllowance: 1,
        scripts: {events: {movePlan: {source: "return @player"}, touch: {source: "start battle"}}}});
    world.setEntityDefinition({id: "sigil", name: "Sigil", mapCharacter: "S", spriteIds: ["sigil"], scripts: sigilScripts});
    sigils.addEntityPlacement("sigil", 3, 2, {id: "sigil_west", properties: {name: "West Sigil"}});
    sigils.addEntityPlacement("sigil", 11, 2, {id: "sigil_east", properties: {name: "East Sigil"}});

    world.setEntityDefinition({id: "ball", name: "Boulding Ball", mapCharacter: "O", spriteIds: ["bouldingBall"], movementAllowance: 1,
        realtimeMovement: {intervalMs: 500}, tags: ["rollingHazard"], scripts: ballScripts});
    realtime.setWaypoint({id: "delivery", name: "Courier destination", x: 12, y: 6});
    world.setEntityDefinition({id: "realtime_courier", name: "Realtime courier", mapCharacter: "C", movementAllowance: 1,
        realtimeMovement: {intervalMs: 750}, scripts: {events: {
            movePlan: {source: 'return waypoint location "delivery"'},
            afterMove: {source: 'increment deliveries by 1'},
        }}});
    realtime.addEntityPlacement("realtime_courier", 2, 6, {id: "courier_slow", direction: 1});
    realtime.addEntityPlacement("realtime_courier", 2, 7, {id: "courier_fast", direction: 1,
        properties: {realtimeMovement: {intervalMs: 250}}});
    realtime.addEntityPlacement("ball", 2, 3, {id: "ball", direction: 1, variables: {reverse: false}});
    arrival.addEntityPlacement("ball", 2, 11, {id: "courtyard_ball", direction: 1, variables: {reverse: false}});
    for (const [index, map] of [patrol, world.maps.find(map => map.name === "Remembered corridors"), sigils, realtime, yard].entries()) {
        const id = `portal_${index}`;
        const destinationRegion = world.getRegion(map.regionId);
        world.setEntityDefinition({id, name: `${map.name} entrance`, mapCharacter: "E", scripts: {events: {touch: {source: `teleport to region "${destinationRegion.name}" map "${map.name}" at entrance`}}}});
        arrival.addEntityPlacement(id, 3 + index * 2, 10, {id});
        const back = `return_${index}`;
        world.setEntityDefinition({id: back, name: "Return to courtyard", mapCharacter: "R", scripts: {events: {touch: {source: `teleport to region "${region.name}" map "Arrival courtyard" at entrance`}}}});
        map.addEntityPlacement(back, map.getEntrance().x, map.getEntrance().y + 1, {id: back});
    }
    const data = world.toData();
    if (!world.fromData(data)) throw new Error("Invalid movement/cutscene laboratory");
    for (const entry of world.getScriptOwners()) {
        const result = world.getScriptProgram(entry.owner);
        if (result.diagnostics.length) throw new Error(`${entry.path}: ${JSON.stringify(result.diagnostics)}`);
    }
    return data;
}
module.exports = {createWorld, dogSequence, guardScripts};
if (require.main === module) createWorld().then(async data => {
    const blob = await WorldPackage.create(data, {zip: {date: new Date(0)}});
    await fs.writeFile(path.resolve(__dirname, "../../examples/movement-cutscene-laboratory.tqworld"), Buffer.from(await blob.arrayBuffer()));
}).catch(error => {console.error(error); process.exitCode = 1;});
