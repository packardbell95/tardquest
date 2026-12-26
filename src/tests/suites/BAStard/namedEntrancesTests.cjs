"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function fixture() {
    const context = vm.createContext({
        console,
        structuredClone,
        performance,
        crypto: require("node:crypto").webcrypto,
    });
    const root = path.resolve(__dirname, "../../..");
    for (const filename of [
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Scripting/BAStard.js",
        "scripts/engine/Scripting/BAStardProgramCache.js",
        "scripts/Map.js",
        "scripts/engine/Entities/Party/PartyMemberVoice.js",
        "scripts/engine/Entities/Party/PartyMemberMoves.js",
        "scripts/SpriteDefinitionSchema.js",
        "scripts/BattlePresentationSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    return context;
}

test("named entrances and starting location round trip", () => {
    const context = fixture();
    const result = vm.runInContext(`(() => {
        World.clear();
        const region = World.createRegion("Castle");
        const first = World.createMap(region.id, "Outside", 5, 5);
        const inside = World.createMap(region.id, "Interior", 5, 5);
        inside.setNamedEntrance("leftEntrance", 1, 2, 1);
        World.startingLocation = {
            mapId: inside.id, entranceId: "leftEntrance",
        };
        const data = World.toData();
        const loaded = World.fromData(data);
        return { loaded, start: World.startingLocation,
            point: World.getMap(inside.id).getEntrance("leftEntrance"),
            defaultPoint: World.getMap(inside.id).getEntrance() };
    })()`, context);
    assert.equal(result.loaded, true);
    assert.equal(result.start.entranceId, "leftEntrance");
    assert.deepEqual({ ...result.point }, { x: 1, y: 2, direction: 1 });
    assert.equal(result.defaultPoint.direction, 0);
});

test("older Worlds retain their default entrance and first map", () => {
    const context = fixture();
    const result = vm.runInContext(`(() => {
        World.clear();
        const region = World.createRegion("Old");
        const gameMap = World.createMap(region.id, "Old Map", 5, 5);
        const data = World.toData();
        delete data.startingLocation;
        delete data.maps[0].namedEntrances;
        const loaded = World.fromData(data);
        return { loaded, mapId: World.startingLocation.mapId,
            entranceId: World.startingLocation.entranceId,
            named: World.maps[0].getNamedEntrances(),
            original: gameMap.id };
    })()`, context);
    assert.equal(result.loaded, true);
    assert.equal(result.mapId, result.original);
    assert.equal(result.entranceId, null);
    assert.deepEqual({ ...result.named }, {});
});
