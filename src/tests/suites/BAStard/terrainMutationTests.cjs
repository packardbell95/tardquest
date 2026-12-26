"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const MapCellMutationService = require(
    "../../../scripts/MapCellMutationService.js");

function createMap() {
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
        "scripts/Map.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    return vm.runInContext("new GameMap(5, 5, { id: 'map' })", context);
}

test("exploration reports concealed and out-of-bounds cells correctly", () => {
    const gameMap = createMap();
    gameMap.conceal();
    assert.equal(gameMap.isExplored(1, 1), false);
    assert.equal(gameMap.isExplored(-1, -1), false);
    gameMap.revealSpot(1, 1);
    assert.equal(gameMap.isExplored(1, 1), true);
});

test("terrain batches change geometry and surfaces atomically", () => {
    const gameMap = createMap();
    const service = new MapCellMutationService({
        textureExists: id => ["rubble", "bramble"].includes(id),
    });
    assert.equal(service.applyBatch(gameMap, [
        { x: 0, y: 1, type: "floor", floorTextureId: "rubble" },
        { x: 1, y: 1, type: "wall",
            wallTextureIds: { north: "bramble" } },
    ]), true);
    assert.equal(gameMap.getCell(0, 1).isWall, false);
    assert.equal(gameMap.getCell(0, 1).floorTextureId, "rubble");
    assert.equal(gameMap.getCell(1, 1).isWall, true);
    assert.equal(gameMap.getCell(1, 1).wallTextureIds.north, "bramble");

    const before = gameMap.getCell(1, 2).toData();
    assert.equal(service.applyBatch(gameMap, [
        { x: 1, y: 2, type: "wall" },
        { x: 99, y: 99, type: "floor" },
    ]), false);
    assert.deepEqual(gameMap.getCell(1, 2).toData(), before);
});

test("terrain batches protect actors and entrances", () => {
    const gameMap = createMap();
    const service = new MapCellMutationService();
    assert.equal(service.applyBatch(gameMap,
        [{ x: 2, y: 2, type: "wall" }]), false);
    assert.equal(service.applyBatch(gameMap,
        [{ x: 1, y: 1, type: "wall" }],
        { actors: [{ x: 1, y: 1, isAlive: true }] }), false);
    assert.equal(gameMap.getCell(1, 1).isWall, false);
});

test("runtime wall destruction preserves authored floor and ceiling surfaces",
    () => {
        const gameMap = createMap();
        gameMap.setCell(1, 1, "wall", {
            floorTextureId: "buried-floor",
            floorTextureTransform: { direction: "east",
                flipHorizontal: true, flipVertical: false },
            ceilingTextureId: "hidden-ceiling",
            ceilingTextureTransform: { direction: "south",
                flipHorizontal: false, flipVertical: true },
            wallTextureIds: { north: "wall", east: "wall",
                south: "wall", west: "wall" },
        });

        const cell = gameMap.getPopulatedCell(1, 1);
        cell.onExplode(gameMap, null);

        assert.equal(cell.isWall, false);
        assert.equal(cell.floorTextureId, "buried-floor");
        assert.deepEqual({ ...cell.floorTextureTransform }, {
            direction: "east", flipHorizontal: true, flipVertical: false,
        });
        assert.equal(cell.ceilingTextureId, "hidden-ceiling");
        assert.deepEqual({ ...cell.ceilingTextureTransform }, {
            direction: "south", flipHorizontal: false, flipVertical: true,
        });
});

test("runtime terrain overrides export, restore, and reset to authored data",
    () => {
    const gameMap = createMap();
    const service = new MapCellMutationService({
        textureExists: id => id === "rubble",
    });
    assert.equal(service.applyBatch(gameMap,
        [{ x: 0, y: 1, type: "floor", floorTextureId: "rubble" }]), true);
    const saved = gameMap.exportRuntimeCellOverrides();
    assert.equal(saved.length, 1);

    assert.equal(gameMap.restoreRuntimeCellOverrides([]), true);
    assert.equal(gameMap.getCell(0, 1).isWall, true);

    const restoredMap = createMap();
    assert.equal(restoredMap.restoreRuntimeCellOverrides(saved), true);
    assert.equal(restoredMap.getCell(0, 1).isWall, false);
    assert.equal(restoredMap.getCell(0, 1).floorTextureId, "rubble");
});

test("direct cell environment mutations validate, track, and persist", () => {
    const gameMap = createMap();
    const service = new MapCellMutationService();

    assert.equal(gameMap.hasActiveAtmosphericParticles(), false);
    assert.equal(service.setLighting(gameMap, 1, 1, 0.4, 0.3, 0.2), true);
    assert.deepEqual({ ...gameMap.getCell(1, 1).ambientLight },
        { r: 0.4, g: 0.3, b: 0.2 });
    assert.equal(service.setFog(gameMap, 1, 1, 0.7, 0.3, 0.4, 0.5), true);
    assert.equal(gameMap.getCell(1, 1).fogDensity, 0.7);
    assert.deepEqual({ ...gameMap.getCell(1, 1).fogColor },
        { r: 0.3, g: 0.4, b: 0.5 });

    assert.equal(service.setParticleDensity(gameMap, 1, 1, 0.8), true);
    assert.equal(service.setParticleColor(
        gameMap, 1, 1, 0.2, 0.6, 1), true);
    assert.equal(service.setParticleOpacity(gameMap, 1, 1, 0.7), true);
    assert.equal(service.setParticleSize(gameMap, 1, 1, 4), true);
    assert.equal(service.setParticleVerticalSpeed(gameMap, 1, 1, -2), true);
    assert.equal(service.setParticleVelocity(gameMap, 1, 1, 1, -1), true);
    assert.equal(service.setParticleSway(gameMap, 1, 1, 0.25, 3), true);
    assert.equal(gameMap.hasActiveAtmosphericParticles(), true);
    assert.equal(gameMap.activeAtmosphericParticleCellCount, 1);
    assert.equal(service.setParticleDensity(gameMap, 1, 2, 0), true);
    assert.equal(gameMap.activeAtmosphericParticleCellCount, 1);
    assert.equal(service.clearParticles(gameMap, 1, 1), true);
    assert.equal(gameMap.getCell(1, 1).atmosphericParticles.density, 0);
    assert.equal(gameMap.hasActiveAtmosphericParticles(), false);

    assert.equal(service.setFog(gameMap, 1, 1, 1.1, 0, 0, 0), false);
    assert.equal(service.setParticleSize(gameMap, 1, 1, 16), true);
    assert.equal(service.setParticleSize(gameMap, 1, 1, 17), false);
    assert.equal(service.setParticleSize(gameMap, 1, 1, 4), true);
    assert.equal(service.setParticleVelocity(gameMap, 1, 1, Infinity, 0),
        false);
    assert.equal(service.setLighting(gameMap, 99, 1, 0, 0, 0), false);

    assert.equal(service.setParticleDensity(gameMap, 1, 1, 0.4), true);
    const saved = gameMap.exportRuntimeCellOverrides();
    const restoredMap = createMap();
    assert.equal(restoredMap.restoreRuntimeCellOverrides(saved), true);
    assert.deepEqual({ ...restoredMap.getCell(1, 1).ambientLight },
        { r: 0.4, g: 0.3, b: 0.2 });
    assert.equal(restoredMap.getCell(1, 1).fogDensity, 0.7);
    assert.deepEqual(
        JSON.parse(JSON.stringify(
            restoredMap.getCell(1, 1).atmosphericParticles
        )),
        {
            density: 0.4,
            color: { r: 0.2, g: 0.6, b: 1 },
            opacity: 0.7,
            size: 4,
            verticalSpeed: -2,
            horizontalVelocity: { x: 1, y: -1 },
            sway: { amplitude: 0.25, frequency: 3 },
        }
    );
    assert.equal(restoredMap.hasActiveAtmosphericParticles(), true);
});
