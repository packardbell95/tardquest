"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const TardQuestWorldSession = require(
    "../../../scripts/TardQuestWorldSession.js"
);

function fixture() {
    const context = vm.createContext({
        console,
        structuredClone,
        performance,
        crypto: require("node:crypto").webcrypto,
        Image: class {},
    });
    const root = path.resolve(__dirname, "../../..");
    for (const filename of [
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
        "scripts/SceneRenderer.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    return {
        GameMap: vm.runInContext("GameMap", context),
        MapCell: vm.runInContext("MapCell", context),
        renderer: vm.runInContext("SceneRenderer", context),
    };
}

function assertClose(actual, expected, epsilon = 1e-6) {
    assert.ok(Math.abs(actual - expected) <= epsilon,
        `${actual} is not within ${epsilon} of ${expected}`);
}

test("map ceiling height validates and round trips", () => {
    const { GameMap } = fixture();
    assert.equal(new GameMap(5, 5).ceilingHeight, 1);
    for (const ceilingHeight of [1, 8]) {
        const map = new GameMap(5, 5, { ceilingHeight });
        assert.equal(GameMap.fromData(map.toData()).ceilingHeight, ceilingHeight);
    }
    for (const ceilingHeight of [0, -1, 1.5, 9]) {
        assert.throws(
            () => new GameMap(5, 5, { ceilingHeight }),
            /ceilingHeight/
        );
    }
});

test("map render pixel size validates, revises, defaults, and round trips",
    () => {
    const { GameMap } = fixture();
    const defaultMap = new GameMap(5, 5);
    assert.equal(defaultMap.renderPixelSize, 8);
    const revision = defaultMap.revision;
    defaultMap.renderPixelSize = 1;
    assert.equal(defaultMap.revision, revision + 1);
    defaultMap.renderPixelSize = 1;
    assert.equal(defaultMap.revision, revision + 1);
    assert.equal(GameMap.fromData(defaultMap.toData()).renderPixelSize, 1);
    const omitted = defaultMap.toData();
    delete omitted.renderPixelSize;
    assert.equal(GameMap.fromData(omitted).renderPixelSize, 8);
    for (const value of [0, 21, 1.5, NaN]) {
        assert.equal(GameMap.isValidRenderPixelSize(value), false);
        assert.throws(() => new GameMap(5, 5, {
            renderPixelSize: value,
        }), /renderPixelSize/);
    }
});

test("strip-square changes rebuild all ray projection arrays", () => {
    const { renderer } = fixture();
    renderer.$canvas = null;
    renderer.context = null;
    renderer.width = 50;
    renderer.displayWidth = 50;
    renderer.displayHeight = 28;
    renderer.stripWidth = 8;
    renderer.wallHeightStep = 8;
    renderer.rayCount = Math.ceil(50 / 8);
    renderer.createRayAngles();

    assert.equal(renderer.setStripSquare(8), false);
    for (const size of [1, 20, 1]) {
        assert.equal(renderer.setStripSquare(size), true);
        assert.equal(renderer.stripWidth, size);
        assert.equal(renderer.wallHeightStep, size);
        assert.equal(renderer.rayCount, Math.ceil(50 / size));
        for (const values of [renderer.rayAngles,
            renderer.rayScreenOffsets, renderer.rayStripStartXs,
            renderer.rayStripEndXs]) {
            assert.equal(values.length, renderer.rayCount);
        }
        assert.equal(renderer.wallDepthByStrip.length, renderer.rayCount);
        assert.equal(renderer.sceneDirty, true);
    }

    renderer.$canvas = {};
    renderer.context = { createImageData: (width, height) => ({
        width, height, data: new Uint8ClampedArray(width * height * 4),
    }) };
    assert.equal(renderer.setStripSquare(20), true);
    assert.equal(renderer.baseBuffer.width, 50);
    assert.equal(renderer.baseBuffer.height, 28);
    assert.equal(renderer.fogProfilesByStrip.length, renderer.rayCount);
    assert.equal(renderer.wallDepthByStrip.length, renderer.rayCount);
    assert.equal(renderer.backBuffer, null);
});

test("surface ambient lighting interpolates cell-center RGB continuously", () => {
    const { GameMap, renderer } = fixture();
    const uniform = new GameMap(5, 5);
    for (let y = 0; y < uniform.height; y++) {
        for (let x = 0; x < uniform.width; x++) {
            uniform.updateCell(x, y, {
                ambientLight: { r: 0.5, g: 0.5, b: 0.5 },
            });
        }
    }
    renderer.createEnvironmentMap(uniform);
    const scratch = { red: 0, green: 0, blue: 0 };
    for (const [x, y] of [[0.01, 0.01], [2.5, 2.5], [3, 2.5],
        [4.99, 4.99]]) {
        assert.equal(renderer.sampleSurfaceAmbientLight(x, y, scratch),
            scratch);
        assertClose(scratch.red, 0.5);
        assertClose(scratch.green, 0.5);
        assertClose(scratch.blue, 0.5);
    }

    const transition = new GameMap(6, 5);
    transition.updateCell(2, 2, {
        ambientLight: { r: 0.25, g: 0.1, b: 0.8 },
    });
    transition.updateCell(3, 2, {
        ambientLight: { r: 0.75, g: 0.9, b: 0.2 },
    });
    renderer.createEnvironmentMap(transition);
    const centerLeft = renderer.sampleSurfaceAmbientLight(2.5, 2.5,
        { red: 0, green: 0, blue: 0 });
    assertClose(centerLeft.red, 0.25);
    assertClose(centerLeft.green, 0.1);
    assertClose(centerLeft.blue, 0.8);
    const boundary = renderer.sampleSurfaceAmbientLight(3, 2.5,
        { red: 0, green: 0, blue: 0 });
    assertClose(boundary.red, 0.5);
    assertClose(boundary.green, 0.5);
    assertClose(boundary.blue, 0.5);
    const before = renderer.sampleSurfaceAmbientLight(2.999, 2.5,
        { red: 0, green: 0, blue: 0 });
    const after = renderer.sampleSurfaceAmbientLight(3.001, 2.5,
        { red: 0, green: 0, blue: 0 });
    assert.ok(Math.abs(before.red - after.red) < 0.002);
    assert.ok(Math.abs(before.green - after.green) < 0.002);
    assert.ok(Math.abs(before.blue - after.blue) < 0.002);
});

test("surface ambient sampling clamps map edges and preserves zero light", () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(5, 5);
    for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
            map.updateCell(x, y, {
                ambientLight: { r: 0, g: 0, b: 0 },
            });
        }
    }
    renderer.createEnvironmentMap(map);
    for (const [x, y] of [[0.001, 0.001], [4.999, 0.001],
        [0.001, 4.999], [4.999, 4.999]]) {
        const sample = renderer.sampleSurfaceAmbientLight(x, y,
            { red: 1, green: 1, blue: 1 });
        assert.deepEqual(sample, { red: 0, green: 0, blue: 0 });
        assert.equal(Number.isFinite(sample.red), true);
    }
    const saved = renderer.environmentMap;
    renderer.environmentMap = null;
    assert.deepEqual(renderer.sampleSurfaceAmbientLight(1, 1,
        { red: 0, green: 0, blue: 0 }), { red: 1, green: 1, blue: 1 });
    renderer.environmentMap = saved;
});

test("surface ambient interpolation respects walls and opens after removal", () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(6, 5);
    map.updateCell(2, 2, {
        ambientLight: { r: 0.1, g: 0.1, b: 0.1 },
    });
    map.setCell(3, 2, "wall", {
        isWall: true,
        ambientLight: { r: 0.9, g: 0.9, b: 0.9 },
    });
    map.updateCell(2, 3, {
        ambientLight: { r: 0.1, g: 0.1, b: 0.1 },
    });
    map.updateCell(3, 3, {
        ambientLight: { r: 0.9, g: 0.9, b: 0.9 },
    });
    renderer.createEnvironmentMap(map);
    const blocked = renderer.sampleSurfaceAmbientLight(2.999, 2.5,
        { red: 0, green: 0, blue: 0 });
    assertClose(blocked.red, 0.1);
    const blockedCorner = renderer.sampleSurfaceAmbientLight(2.999, 2.999,
        { red: 0, green: 0, blue: 0 });
    assertClose(blockedCorner.red, 0.1);

    const authored = map.getCell(3, 2).toData();
    map.setCell(3, 2, "floor", { ...authored, isWall: false });
    renderer.createEnvironmentMap(map);
    const opened = renderer.sampleSurfaceAmbientLight(2.999, 2.5,
        { red: 0, green: 0, blue: 0 });
    assertClose(opened.red, 0.4992, 1e-5);
    assertClose(map.getCell(2, 2).ambientLight.r, 0.1);
    assertClose(map.getCell(3, 2).ambientLight.r, 0.9);
});

test("surface static visibility uses the same continuous ambient sample", () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(6, 5);
    map.updateCell(2, 2, {
        ambientLight: { r: 0.25, g: 0.25, b: 0.25 },
    });
    map.updateCell(3, 2, {
        ambientLight: { r: 0.75, g: 0.75, b: 0.75 },
    });
    renderer.createEnvironmentMap(map);
    renderer.currentSightDistance = 1;
    renderer.currentSightSensitivity = 1;
    renderer.defaultLightVisibilityDistance = 10;
    renderer.dynamicLightsByCell = new Array(map.width * map.height);
    const distance = 4;
    const values = [2.999, 3, 3.001].map(worldX => {
        const ambient = renderer.sampleSurfaceAmbientLight(worldX, 2.5,
            { red: 0, green: 0, blue: 0 });
        const sight = renderer.getDistanceVisibility(
            distance, renderer.currentSightDistance);
        const staticVisibility = renderer.getStaticLightVisibilityAt(
            worldX, 2.5, distance, ambient.red);
        const environmentIndex = renderer.getEnvironmentIndex(
            Math.floor(worldX), 2);
        renderer.dynamicLightsByCell[environmentIndex] = [];
        const dynamicBranch = renderer.getDynamicLightSampleAt(
            worldX, 2.5, distance, 0, environmentIndex, sight, ambient.red);
        return { ambient: ambient.red, sight, staticVisibility,
            dynamicVisibility: dynamicBranch.visibility };
    });
    assert.ok(Math.abs(values[0].ambient - values[2].ambient) < 0.002);
    assert.ok(Math.abs(values[0].staticVisibility -
        values[2].staticVisibility) < 0.002);
    for (const value of values) {
        assertClose(value.dynamicVisibility,
            Math.max(value.sight, value.staticVisibility));
    }

    renderer.fogProfilesByStrip = [{ fogTransmittance: [1] }];
    const diagnostics = renderer.getSurfaceLightingDiagnostics(
        3, 2.5, distance, 0);
    assertClose(diagnostics.authoredRed, 0.75);
    assertClose(diagnostics.ambientRed, 0.5);
    assertClose(diagnostics.dynamicRed, 0);
    assertClose(diagnostics.fogTransmittance, 1);
    assertClose(diagnostics.combinedVisibility,
        Math.max(diagnostics.sightVisibility,
            diagnostics.staticVisibility));
});

test("surface drawing shares interpolated RGB with light visibility", () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(6, 5);
    map.updateCell(2, 2, {
        ambientLight: { r: 0.2, g: 0.4, b: 0.6 },
    });
    map.updateCell(3, 2, {
        ambientLight: { r: 0.8, g: 0.6, b: 0.4 },
    });
    renderer.createEnvironmentMap(map);
    renderer.backBuffer = {
        width: 1,
        height: 1,
        data: new Uint8ClampedArray(4),
    };
    renderer.surfaceSpritesByCell = new Map();
    renderer.effects.floorDarkness = 0;
    renderer.fogProfilesByStrip = [{
        fogTransmittance: new Float32Array([0.5]),
        red: new Float32Array([0.1]),
        green: new Float32Array([0.2]),
        blue: new Float32Array([0.3]),
    }];
    let dynamicArguments;
    const getDynamic = renderer.getDynamicLightSampleAt;
    renderer.getDynamicLightSampleAt = function (...args) {
        dynamicArguments = args;
        return { red: 0, green: 0, blue: 0, visibility: 0.75 };
    };
    renderer.drawTextureSampleToStrip({
        width: 1,
        height: 1,
        data: new Uint8ClampedArray([200, 160, 120, 255]),
    }, 3, 2.5, 3, 2, 0, 1, 0, 0, 4, 0, 0.25, "floor", 0);
    renderer.getDynamicLightSampleAt = getDynamic;

    assertClose(dynamicArguments.at(-1), 0.5);
    assert.equal(renderer.backBuffer.data[0], 63);
    assert.equal(renderer.backBuffer.data[1], 81);
    assert.equal(renderer.backBuffer.data[2], 99);
    assert.equal(renderer.backBuffer.data[3], 255);
});

const plain = value => JSON.parse(JSON.stringify(value));

test("atmospheric particles normalize and serialize", () => {
    const { MapCell } = fixture();
    const authored = {
        density: 0.65,
        color: { r: 0.2, g: 0.4, b: 0.8 },
        opacity: 0.7,
        size: 4.5,
        verticalSpeed: -3,
        horizontalVelocity: { x: 1.25, y: -0.75 },
        sway: { amplitude: 0.3, frequency: 2 },
    };
    const cell = new MapCell("floor", { atmosphericParticles: authored });
    const data = cell.toData();
    const restored = MapCell.fromData(data, 2, 3);
    assert.deepEqual(plain(restored.atmosphericParticles), authored);
    assert.equal("precipitation" in data, false);
    assert.equal("type" in data.atmosphericParticles, false);

    const clamped = new MapCell("floor", { atmosphericParticles: {
        density: 5, color: { r: -1, g: 2, b: Infinity }, opacity: -1,
        size: 99, verticalSpeed: -99,
        horizontalVelocity: { x: 99, y: -99 },
        sway: { amplitude: 2, frequency: 99 },
    } }).atmosphericParticles;
    assert.deepEqual(plain(clamped), {
        density: 1, color: { r: 0, g: 1, b: 1 }, opacity: 0, size: 16,
        verticalSpeed: -8, horizontalVelocity: { x: 8, y: -8 },
        sway: { amplitude: 0.5, frequency: 8 },
    });
});

test("procedural atmospheric particles support signed and static motion", () => {
    const { GameMap, renderer } = fixture();
    const short = new GameMap(5, 5, { ceilingHeight: 1 });
    const tall = new GameMap(5, 5, { ceilingHeight: 4 });
    for (const map of [short, tall]) {
        map.updateCell(2, 2, {
            atmosphericParticles: { density: 0.5, verticalSpeed: 2 },
        });
    }
    const first = renderer.getAtmosphericParticles(short, 1000);
    const repeated = renderer.getAtmosphericParticles(short, 1000);
    const advanced = renderer.getAtmosphericParticles(short, 1100);
    const taller = renderer.getAtmosphericParticles(tall, 1000);
    assert.deepEqual(first, repeated);
    assert.notEqual(first[0].z, advanced[0].z);
    assert.equal(first.length, 8);
    assert.equal(taller.length, first.length);
    assert.equal(taller[0].ceilingHeight, 4);
    assert.ok(taller.some((particle, index) => particle.z > first[index].z));

    short.updateCell(2, 2, {
        atmosphericParticles: { density: 1, verticalSpeed: -2 },
    });
    const risingStart = renderer.getAtmosphericParticles(short, 1000);
    const risingNext = renderer.getAtmosphericParticles(short, 1050);
    assert.notEqual(risingStart[0].z, risingNext[0].z);
    assert.ok(renderer.getAtmosphericParticles(short, 1000).length >
        first.length);
    short.updateCell(2, 2, {
        atmosphericParticles: { density: 0, verticalSpeed: 0 },
    });
    assert.equal(renderer.getAtmosphericParticles(short, 1000).length, 0);
});

test("particle vertical wrapping, horizontal velocity, and sway are generic",
    () => {
    const { MapCell, renderer } = fixture();
    const create = (overrides, timeMs) => renderer.createAtmosphericParticle(
        4, 6, 0,
        MapCell.normalizeAtmosphericParticles({ density: 1, ...overrides }),
        2,
        timeMs
    );
    const wrap = value => (value % 1 + 1) % 1;
    const fallingStart = create({ verticalSpeed: 1 }, 0);
    const fallingNext = create({ verticalSpeed: 1 }, 100);
    assert.ok(Math.abs(wrap((fallingNext.z - fallingStart.z) / 2) - 0.95) <
        1e-9);
    const risingStart = create({ verticalSpeed: -1 }, 0);
    const risingNext = create({ verticalSpeed: -1 }, 100);
    assert.ok(Math.abs(wrap((risingNext.z - risingStart.z) / 2) - 0.05) <
        1e-9);
    assert.equal(create({ verticalSpeed: 0 }, 0).z,
        create({ verticalSpeed: 0 }, 1000).z);

    const driftingStart = create({
        horizontalVelocity: { x: 0.25, y: -0.5 },
    }, 0);
    const driftingNext = create({
        horizontalVelocity: { x: 0.25, y: -0.5 },
    }, 100);
    assert.ok(Math.abs(wrap(driftingNext.x - driftingStart.x) - 0.025) <
        1e-9);
    assert.ok(Math.abs(wrap(driftingNext.y - driftingStart.y) - 0.95) <
        1e-9);
    assert.ok(driftingNext.x >= 4 && driftingNext.x < 5);
    assert.ok(driftingNext.y >= 6 && driftingNext.y < 7);

    const noSway = create({ sway: { amplitude: 0, frequency: 2 } }, 0);
    const noSwayLater = create({
        sway: { amplitude: 0, frequency: 2 },
    }, 250);
    assert.equal(noSway.x, noSwayLater.x);
    const zeroFrequency = create({
        sway: { amplitude: 0.25, frequency: 0 },
    }, 0);
    const zeroFrequencyLater = create({
        sway: { amplitude: 0.25, frequency: 0 },
    }, 250);
    assert.equal(zeroFrequency.x, zeroFrequencyLater.x);
    assert.equal(renderer.atmosphericParticlesAreAnimated(
        MapCell.normalizeAtmosphericParticles({
            sway: { amplitude: 0.25, frequency: 0 },
        })
    ), false);
    const swaying = create({
        sway: { amplitude: 0.25, frequency: 2 },
    }, 250);
    assert.notEqual(noSway.x, swaying.x);
});

test("chunky particle drawing uses authored color, opacity, and bounded size",
    () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(5, 5);
    map.updateCell(2, 2, { atmosphericParticles: {
        density: 1, color: { r: 1, g: 0, b: 0 }, opacity: 0.5, size: 4,
    } });
    renderer.displayWidth = 20;
    renderer.displayHeight = 20;
    renderer.backBuffer = { data: new Uint8ClampedArray(20 * 20 * 4) };
    renderer.projectAtmosphericParticle = () => ({
        screenX: 10, screenY: 10, depth: 1, strip: 0,
    });
    renderer.fogProfilesByStrip = [{ fogTransmittance: [1] }];
    renderer.getFogSampleIndex = () => 0;
    const state = {
        visible: true, animated: false,
        bounds: { minimumX: 2, maximumX: 2, minimumY: 2, maximumY: 2 },
        cellsConsidered: 1, activeCellsConsidered: 1,
        cellsRejectedByVisibility: 0,
        particlesGenerated: 0, particlesProjected: 0,
        particlesDrawn: 0, pixelsBlended: 0,
        cellVisibilityByCoordinate: new Map([["2,2", 1]]),
    };
    renderer.drawAtmosphericParticles(map, {}, 0, state);
    assert.equal(state.particlesGenerated, 16);
    assert.equal(state.particlesDrawn, 16);
    assert.equal(state.pixelsBlended, 16 * 4 * 4);
    const center = (10 + 10 * 20) * 4;
    assert.ok(renderer.backBuffer.data[center] > 250);
    assert.equal(renderer.backBuffer.data[center + 1], 0);
});

test("particle visibility follows sight and static and dynamic light", () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(9, 5);
    const camera = { x: 0.5, y: 2.5, angle: 0 };
    renderer.currentSightDistance = 6;
    renderer.currentSightSensitivity = 1;
    map.updateCell(1, 2, { ambientLight: { r: 0, g: 0, b: 0 } });
    map.updateCell(3, 2, { ambientLight: { r: 0, g: 0, b: 0 } });
    map.updateCell(5, 2, { ambientLight: { r: 0, g: 0, b: 0 } });
    renderer.createEnvironmentMap(map);
    renderer.dynamicLightsByCell = new Array(map.width * map.height);
    const near = renderer.getAtmosphericParticleCellVisibility(
        1, 2, camera, 0
    );
    const middle = renderer.getAtmosphericParticleCellVisibility(
        3, 2, camera, 0
    );
    const far = renderer.getAtmosphericParticleCellVisibility(
        5, 2, camera, 0
    );
    assert.ok(near > middle && middle > far && far > 0);

    renderer.currentSightDistance = 3;
    map.updateCell(5, 2, { ambientLight: { r: 0.8, g: 0.2, b: 0.1 } });
    renderer.createEnvironmentMap(map);
    const staticReveal = renderer.getAtmosphericParticleCellVisibility(
        5, 2, camera, 0
    );
    assert.ok(staticReveal > 0);

    map.updateCell(5, 2, { ambientLight: { r: 0, g: 0, b: 0 } });
    renderer.createEnvironmentMap(map);
    const targetIndex = 5 + 2 * map.width;
    renderer.dynamicLightsByCell[targetIndex] = [{
        x: 5.5,
        y: 2.5,
        lightRuntime: {
            radiusSquared: 4,
            edgeStartSquared: 1,
            inverseSoftness: 1,
            pulseMultiplier: 1,
            intensity: 1,
            colorStrength: 1,
            visibilityDistance: 10,
            red: 1,
            green: 1,
            blue: 1,
        },
    }];
    const dynamicReveal = renderer.getAtmosphericParticleCellVisibility(
        5, 2, camera, 0
    );
    assert.ok(dynamicReveal > 0);
});

test("zero-visibility particle cells reject all procedural work", () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(9, 5);
    map.updateCell(5, 2, {
        ambientLight: { r: 0, g: 0, b: 0 },
        atmosphericParticles: {
            density: 1,
            opacity: 1,
            verticalSpeed: 4,
        },
    });
    renderer.createEnvironmentMap(map);
    renderer.dynamicLightsByCell = new Array(map.width * map.height);
    renderer.currentSightDistance = 2;
    renderer.currentSightSensitivity = 1;
    renderer.currentVisibilityDistance = 10;
    const camera = { x: 0.5, y: 2.5, angle: 0 };
    const state = renderer.getAtmosphericParticleFrameState(
        map, camera, 10, 0
    );
    assert.equal(state.activeCellsConsidered, 1);
    assert.equal(state.cellsRejectedByVisibility, 1);
    assert.equal(state.visible, false);
    assert.equal(state.animated, false);
    assert.equal(state.particlesGenerated, 0);
    assert.equal(state.particlesProjected, 0);
    assert.equal(state.particlesDrawn, 0);
});

test("particle cells behind the camera are culled and turning reactivates them",
    () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(7, 7);
    map.updateCell(1, 3, { atmosphericParticles: {
        density: 1,
        opacity: 1,
        verticalSpeed: 1,
    } });
    renderer.createEnvironmentMap(map);
    renderer.dynamicLightsByCell = new Array(map.width * map.height);
    renderer.currentSightDistance = 6;
    renderer.currentVisibilityDistance = 6;
    renderer.fovRadians = Math.PI / 2;
    renderer.viewDist = 50;
    const camera = { x: 3.5, y: 3.5, angle: 0 };

    const away = renderer.getAtmosphericParticleFrameState(
        map, camera, 6, 0
    );
    assert.equal(away.cellsRejectedByView, 1);
    assert.equal(away.visible, false);
    assert.equal(away.animated, false);
    renderer.backBuffer = { data: new Uint8ClampedArray(4) };
    renderer.drawAtmosphericParticles(map, camera, 0, away);
    assert.equal(away.particlesGenerated, 0);

    camera.angle = Math.PI;
    const toward = renderer.getAtmosphericParticleFrameState(
        map, camera, 6, 0
    );
    assert.equal(toward.cellsRejectedByView, 0);
    assert.equal(toward.visible, true);
    assert.equal(toward.animated, true);
    renderer.displayWidth = 1;
    renderer.displayHeight = 1;
    renderer.projectAtmosphericParticle = () => null;
    renderer.drawAtmosphericParticles(map, camera, 0, toward);
    assert.equal(toward.particlesGenerated, 16);
    assert.equal(toward.particlesDrawn, 0);
    assert.equal(renderer.animatedAtmosphericParticlesPresent, true);

    map.updateCell(1, 3, { atmosphericParticles: { verticalSpeed: 0 } });
    camera.angle = 0;
    const staticAway = renderer.getAtmosphericParticleFrameState(
        map, camera, 6, 0
    );
    assert.equal(staticAway.visible, false);
    assert.equal(staticAway.animated, false);
    camera.angle = Math.PI;
    const staticToward = renderer.getAtmosphericParticleFrameState(
        map, camera, 6, 0
    );
    assert.equal(staticToward.visible, true);
    assert.equal(staticToward.animated, false);
});

test("particle cell view relevance conservatively retains FOV edges", () => {
    const { renderer } = fixture();
    renderer.fovRadians = Math.PI / 2;
    renderer.viewDist = 50;
    const camera = { x: 0.5, y: 0.5, angle: 0 };
    assert.equal(renderer.isAtmosphericParticleCellViewRelevant(
        4, -5, camera
    ), true);
    assert.equal(renderer.isAtmosphericParticleCellViewRelevant(
        -4, 0, camera
    ), false);
});

test("particle alpha multiplies visibility and fog independently of size",
    () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(5, 5);
    map.updateCell(2, 2, { atmosphericParticles: {
        density: 0.01,
        color: { r: 1, g: 0, b: 0 },
        opacity: 0.8,
        size: 8,
    } });
    renderer.displayWidth = 20;
    renderer.displayHeight = 20;
    renderer.projectAtmosphericParticle = () => ({
        screenX: 10, screenY: 10, depth: 2, strip: 0,
    });
    renderer.fogProfilesByStrip = [{ fogTransmittance: [0.5] }];
    renderer.getFogSampleIndex = () => 0;
    const drawAtVisibility = visibility => {
        renderer.backBuffer = {
            data: new Uint8ClampedArray(20 * 20 * 4),
        };
        const state = {
            visible: true, animated: false,
            bounds: { minimumX: 2, maximumX: 2,
                minimumY: 2, maximumY: 2 },
            cellsConsidered: 1, activeCellsConsidered: 1,
            cellsRejectedByVisibility: 0,
            particlesGenerated: 0, particlesProjected: 0,
            particlesDrawn: 0, pixelsBlended: 0,
            cellVisibilityByCoordinate: new Map([["2,2", visibility]]),
        };
        renderer.drawAtmosphericParticles(map, {}, 0, state);
        return {
            red: renderer.backBuffer.data[(10 + 10 * 20) * 4],
            pixels: state.pixelsBlended,
        };
    };
    const brighter = drawAtVisibility(0.5);
    const fainter = drawAtVisibility(0.25);
    assert.equal(brighter.red, 51);
    assert.equal(fainter.red, 26);
    assert.equal(brighter.pixels, 16);
    assert.equal(fainter.pixels, brighter.pixels);
});

test("particle raster size uses authored near size and shrinks with depth",
    () => {
    const { renderer } = fixture();
    const near = renderer.getAtmosphericParticleRasterSize(8, 0.5);
    const middle = renderer.getAtmosphericParticleRasterSize(8, 2);
    const far = renderer.getAtmosphericParticleRasterSize(8, 8);
    assert.equal(near, 8);
    assert.ok(near > middle && middle > far);
    assert.equal(far, 1);
    assert.equal(renderer.getAtmosphericParticleRasterSize(16, 0.25), 16);
});

test("atmospheric-particle projection respects wall-strip depth", () => {
    const { renderer } = fixture();
    renderer.displayWidth = 50;
    renderer.displayHeight = 28;
    renderer.viewDist = 25;
    renderer.fovRadians = Math.PI / 2;
    renderer.rayCount = 50;
    renderer.stripWidth = 1;
    renderer.currentVisibilityDistance = 10;
    const particle = { x: 2.5, y: 2.5, z: 0.75 };
    const camera = { x: 1.5, y: 2.5, angle: 0 };
    renderer.wallDepthByStrip = new Float64Array(50).fill(Infinity);
    assert.ok(renderer.projectAtmosphericParticle(particle, camera));
    renderer.wallDepthByStrip.fill(0.5);
    assert.equal(renderer.projectAtmosphericParticle(particle, camera), null);
});

test("particle tracking stays synchronized and restores from map data",
    () => {
    const { GameMap } = fixture();
    const map = new GameMap(7, 7);
    assert.equal(map.hasActiveAtmosphericParticles(), false);
    map.updateCell(2, 2, {
        atmosphericParticles: { density: 0.5 },
    });
    assert.equal(map.hasActiveAtmosphericParticles(), true);
    assert.equal(map.activeAtmosphericParticleCellCount, 1);
    map.updateCell(3, 3, {
        atmosphericParticles: { density: 1, opacity: 0 },
    });
    assert.equal(map.activeAtmosphericParticleCellCount, 1);
    map.updateCell(2, 2, {
        atmosphericParticles: { density: 0 },
    });
    assert.equal(map.hasActiveAtmosphericParticles(), false);
    map.setCell(2, 2, "floor", {
        atmosphericParticles: { density: 0.4, size: 3 },
    });
    const restored = GameMap.fromData(map.toData());
    assert.equal(restored.hasActiveAtmosphericParticles(), true);
    assert.equal(restored.activeAtmosphericParticleCellCount, 1);
});

test("visible particle work is local and static fields are not animated", () => {
    const { GameMap, renderer } = fixture();
    const fill = size => {
        const map = new GameMap(size, size);
        for (let y = 1; y < size - 1; y++) {
            for (let x = 1; x < size - 1; x++) {
                map.updateCell(x, y, {
                    atmosphericParticles: { density: 1 },
                });
            }
        }
        return map;
    };
    const camera = { x: 10.5, y: 10.5, angle: 0 };
    const small = renderer.getAtmosphericParticleFrameState(
        fill(40), camera, 4
    );
    const large = renderer.getAtmosphericParticleFrameState(
        fill(120), camera, 4
    );
    assert.equal(small.visible, true);
    assert.equal(large.visible, true);
    assert.equal(large.animated, false);
    assert.equal(large.cellsConsidered, small.cellsConsidered);
    assert.ok(large.cellsConsidered < 200);

    const distant = new GameMap(80, 80);
    distant.updateCell(70, 70, {
        atmosphericParticles: { density: 1, verticalSpeed: -1 },
    });
    const distantState = renderer.getAtmosphericParticleFrameState(
        distant, { x: 5.5, y: 5.5, angle: 0 }, 5
    );
    assert.equal(distant.hasActiveAtmosphericParticles(), true);
    assert.equal(distantState.visible, false);
    assert.equal(distantState.particlesGenerated, 0);
    assert.equal(distantState.particlesProjected, 0);
    assert.equal(distantState.particlesDrawn, 0);
});

test("cell environment revisions refresh renderer and perception once", () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(7, 7);
    renderer.createEnvironmentMap(map);
    const initialAmbientStencil = renderer.environmentMap.surfaceAmbientStencil;
    const revision = map.revision;
    const perceptionRevision = map.perceptionRevision;
    map.updateCell(2, 2, {
        ambientLight: { r: 0.2, g: 0.3, b: 0.4 },
        fogDensity: 0.6,
        fogColor: { r: 0.1, g: 0.2, b: 0.3 },
    });
    assert.equal(map.revision, revision + 1);
    assert.equal(map.perceptionRevision, perceptionRevision + 1);
    assert.equal(map.getLightLevelAt(2, 2), 0.4);
    assert.equal(map.getFogDensityAt(2, 2), 0.6);

    renderer.collectEnvironmentDynamics = () => {};
    renderer.raycast = () => {};
    renderer.renderScene(map, 0);
    const index = 2 + 2 * map.width;
    assert.equal(renderer.environmentMapRevision, map.revision);
    assert.notEqual(
        renderer.environmentMap.surfaceAmbientStencil,
        initialAmbientStencil
    );
    assert.equal(
        renderer.environmentMap.surfaceAmbientStencil.length,
        map.width * map.height * 16
    );
    assert.equal(renderer.environmentMap.lightR[index],
        Math.fround(0.2));
    assert.equal(renderer.environmentMap.lightG[index],
        Math.fround(0.3));
    assert.equal(renderer.environmentMap.lightB[index],
        Math.fround(0.4));
    assert.equal(renderer.environmentMap.fogDensity[index],
        Math.fround(0.6));
    assert.equal(renderer.environmentMap.fogR[index], Math.fround(0.1));
    assert.equal(renderer.environmentMap.fogG[index], Math.fround(0.2));
    assert.equal(renderer.environmentMap.fogB[index], Math.fround(0.3));
});

test("switching maps rebuilds surface ambient state at equal revisions", () => {
    const { GameMap, renderer } = fixture();
    const firstMap = new GameMap(5, 5);
    const secondMap = new GameMap(5, 5);
    firstMap.updateCell(2, 2, {
        ambientLight: { r: 0.2, g: 0.2, b: 0.2 },
    });
    secondMap.updateCell(2, 2, {
        ambientLight: { r: 0.8, g: 0.8, b: 0.8 },
    });
    assert.equal(firstMap.revision, secondMap.revision);
    renderer.createEnvironmentMap(firstMap);
    const initialAmbientStencil = renderer.environmentMap.surfaceAmbientStencil;
    renderer.collectEnvironmentDynamics = () => {};
    renderer.raycast = () => {};

    renderer.renderScene(secondMap, 0);

    const index = 2 + 2 * secondMap.width;
    assert.equal(renderer.environmentMapGameMap, secondMap);
    assert.equal(renderer.environmentMapRevision, secondMap.revision);
    assert.equal(renderer.environmentMap.lightR[index], Math.fround(0.8));
    assert.notEqual(
        renderer.environmentMap.surfaceAmbientStencil,
        initialAmbientStencil
    );
});

test("background animation frame selection loops", () => {
    const { renderer } = fixture();
    renderer.backgroundDefinition = { frameCount: 3, frameDelayMs: 100 };
    renderer.backgroundStartedAtMs = 1000;
    assert.equal(renderer.getBackgroundFrameIndex(1000), 0);
    assert.equal(renderer.getBackgroundFrameIndex(1100), 1);
    assert.equal(renderer.getBackgroundFrameIndex(1200), 2);
    assert.equal(renderer.getBackgroundFrameIndex(1300), 0);
});

function backgroundLoadingFixture() {
    const animationFrames = [];
    let nextAnimationFrameId = 1;
    const cancelledAnimationFrames = [];
    const errors = [];

    class MockImage {
        constructor() {
            this.complete = false;
            this.naturalWidth = 0;
            this.naturalHeight = 0;
            this.listeners = new Map();
            this.throwOnDraw = false;
        }

        addEventListener(type, callback, options = {}) {
            const listeners = this.listeners.get(type) ?? [];
            listeners.push({ callback, once: options.once === true });
            this.listeners.set(type, listeners);
        }

        emit(type) {
            const listeners = [...(this.listeners.get(type) ?? [])];
            this.listeners.set(type, listeners.filter(listener =>
                ! listener.once));
            for (const listener of listeners) listener.callback();
        }

        succeed(width = 8, height = 1) {
            this.complete = true;
            this.naturalWidth = width;
            this.naturalHeight = height;
            this.emit("load");
        }
    }

    const createCanvas = () => {
        const drawingContext = {
            imageSmoothingEnabled: true,
            sourceImage: null,
            sourceY: 0,
            clearRect() {},
            drawImage(image, sourceX, sourceY) {
                if (image.throwOnDraw) throw new Error("decode failed");
                this.sourceImage = image;
                this.sourceY = sourceY;
            },
            getImageData(x, y, width, height) {
                const data = new Uint8ClampedArray(width * height * 4);
                data.fill((this.sourceImage?.pixelValue ?? 1) + this.sourceY);
                return { width, height, data };
            },
        };
        return {
            width: 0,
            height: 0,
            getContext: () => drawingContext,
        };
    };
    const testConsole = Object.create(console);
    testConsole.error = (...args) => errors.push(args);
    const context = vm.createContext({
        console: testConsole,
        structuredClone,
        performance,
        Image: MockImage,
        document: { createElement: () => createCanvas() },
        requestAnimationFrame: callback => {
            const id = nextAnimationFrameId++;
            animationFrames.push({ id, callback });
            return id;
        },
        cancelAnimationFrame: id => cancelledAnimationFrames.push(id),
    });
    const filename = path.resolve(__dirname,
        "../../../scripts/SceneRenderer.js");
    vm.runInContext(fs.readFileSync(filename, "utf8"), context, { filename });
    const renderer = vm.runInContext("SceneRenderer", context);
    renderer.displayWidth = 2;
    renderer.displayHeight = 1;
    renderer.context = {
        setTransform() {}, clearRect() {}, drawImage() {},
        save() {}, translate() {}, rotate() {}, transform() {}, scale() {},
        restore() {}, fillRect() {},
    };
    renderer.mapEntity = { gameMap: {} };
    const renders = [];
    const presentations = [];
    renderer.renderScene = (gameMap, timeMs) => {
        renders.push({ gameMap, timeMs,
            frame: renderer.getBackgroundFrameIndex(timeMs) });
        renderer.sceneDirty = false;
    };
    const originalPresentFrame = renderer.presentFrame.bind(renderer);
    renderer.presentFrame = timeMs => presentations.push(timeMs);

    return {
        renderer,
        MockImage,
        animationFrames,
        errors,
        renders,
        presentations,
        cancelledAnimationFrames,
        originalPresentFrame,
        flushAnimationFrame(timeMs) {
            const frame = animationFrames.shift();
            assert.ok(frame, "an animation frame should be scheduled");
            frame.callback(timeMs);
        },
    };
}

function invalidRestoreSession(renderer, refresh) {
    const validationError = new TypeError("Unsupported gameplay save state.");
    const gameMap = renderer.mapEntity.gameMap;
    const session = new TardQuestWorldSession({
        world: {
            id: "world",
            fromData: () => true,
            getMap: () => gameMap,
        },
        player: {},
        initialMap: gameMap,
        scriptBridge: { apply: () => 0 },
        saveRepository: {},
        stateCoordinator: {
            restore: async () => { throw validationError; },
        },
        savePolicy: {},
        saveSlots: {},
        beginScenePresentationHold: () =>
            renderer.suspendPresentation(),
        endScenePresentationHold: token =>
            renderer.resumePresentation(token),
        refresh,
        clockMs: () => 0,
    });
    return { session, validationError };
}

test("invalid restore refresh restarts the live renderer animation loop",
    async () => {
    const fixture = backgroundLoadingFixture();
    fixture.renderer.hasAnimatedEffects = () => true;
    fixture.renderer.animatedSpritesPresent = true;
    fixture.renderer.nextSpriteAnimationTimeMs = 0;
    assert.equal(fixture.renderer.startPresentationLoop(), true);
    const staleFrame = fixture.animationFrames[0];
    const staleFrameId = staleFrame.id;
    let refreshes = 0;
    const { session, validationError } = invalidRestoreSession(
        fixture.renderer,
        () => {
            ++refreshes;
            fixture.renderer.render(fixture.renderer.mapEntity.gameMap);
        }
    );

    await assert.rejects(session.restoreGameState({}), error =>
        error === validationError);

    assert.equal(refreshes, 1);
    assert.deepEqual(fixture.cancelledAnimationFrames, [staleFrameId]);
    assert.equal(fixture.renders.length, 1);
    assert.equal(fixture.presentations.length, 1);
    assert.equal(fixture.animationFrames.length, 2,
        "the canceled callback and one new live callback are queued");
    assert.notEqual(fixture.renderer.animationFrameId, staleFrameId);

    fixture.animationFrames.shift().callback(performance.now() + 10);
    assert.equal(fixture.renders.length, 1,
        "the stale callback cannot render after presentation resumes");
    assert.equal(fixture.presentations.length, 1);
    assert.equal(fixture.animationFrames.length, 1);

    const resumedAt = performance.now();
    fixture.flushAnimationFrame(resumedAt + 60);
    fixture.flushAnimationFrame(resumedAt + 120);
    assert.equal(fixture.renders.length, 3);
    assert.equal(fixture.presentations.length, 3);
    assert.equal(fixture.animationFrames.length, 1,
        "animated presentation remains live");
});

test("invalid restore refresh does not create a static animation loop",
    async () => {
    const fixture = backgroundLoadingFixture();
    fixture.renderer.hasAnimatedEffects = () => false;
    let refreshes = 0;
    const { session } = invalidRestoreSession(fixture.renderer, () => {
        ++refreshes;
        fixture.renderer.render(fixture.renderer.mapEntity.gameMap);
    });

    await assert.rejects(session.restoreGameState({}),
        /Unsupported gameplay save state/);

    assert.equal(refreshes, 1);
    assert.equal(fixture.renders.length, 1);
    assert.equal(fixture.presentations.length, 1);
    assert.equal(fixture.animationFrames.length, 0);
    assert.equal(fixture.renderer.animationFrameId, null);
});

test("presentation holds coalesce redraws and guard direct rendering", () => {
    const fixture = backgroundLoadingFixture();
    const firstHold = fixture.renderer.suspendPresentation();
    const secondHold = fixture.renderer.suspendPresentation();
    const image = new fixture.MockImage();
    image.complete = true;
    image.naturalWidth = 8;
    image.naturalHeight = 1;

    fixture.renderer.setBackgroundImage(image, { frameCount: 1 });
    fixture.renderer.requestSceneRedraw();
    assert.equal(fixture.animationFrames.length, 0);
    assert.equal(fixture.renderer.sceneDirty, true);
    assert.equal(fixture.renderer.render(fixture.renderer.mapEntity.gameMap),
        false);
    assert.equal(fixture.originalPresentFrame(performance.now()), false);
    assert.equal(fixture.renders.length, 0);
    assert.equal(fixture.presentations.length, 0);

    assert.equal(fixture.renderer.resumePresentation(firstHold), true);
    assert.equal(fixture.renderer.isPresentationSuspended(), true);
    assert.equal(fixture.renderer.resumePresentation(firstHold), false);
    assert.equal(fixture.renderer.render(fixture.renderer.mapEntity.gameMap),
        false);
    assert.equal(fixture.renderer.resumePresentation(secondHold), true);
    assert.equal(fixture.renderer.isPresentationSuspended(), false);

    assert.equal(fixture.renderer.render(
        fixture.renderer.mapEntity.gameMap), true);
    assert.equal(fixture.renders.length, 1);
    assert.equal(fixture.presentations.length, 1);
});

test("presentation suspension invalidates an already queued animation frame",
    () => {
    const fixture = backgroundLoadingFixture();
    fixture.renderer.hasAnimatedEffects = () => true;
    assert.equal(fixture.renderer.startPresentationLoop(), true);
    const queuedId = fixture.renderer.animationFrameId;
    const hold = fixture.renderer.suspendPresentation();
    assert.deepEqual(fixture.cancelledAnimationFrames, [queuedId]);
    assert.equal(fixture.renderer.animationFrameId, null);

    // Simulate cancellation losing a race with a callback already dispatched.
    fixture.flushAnimationFrame(performance.now() + 20);
    assert.equal(fixture.renders.length, 0);
    assert.equal(fixture.presentations.length, 0);
    assert.equal(fixture.animationFrames.length, 0);

    fixture.renderer.requestSceneRedraw();
    assert.equal(fixture.animationFrames.length, 0);
    fixture.renderer.resumePresentation(hold);
    fixture.renderer.render(fixture.renderer.mapEntity.gameMap);
    assert.equal(fixture.renders.length, 1);
    assert.equal(fixture.presentations.length, 1);
    assert.equal(fixture.animationFrames.length, 1,
        "normal animation resumes after the authoritative render");
});

test("delayed background readiness stays dirty without presenting while held",
    () => {
    const fixture = backgroundLoadingFixture();
    const hold = fixture.renderer.suspendPresentation();
    const image = new fixture.MockImage();
    fixture.renderer.setBackgroundImage(image, { frameCount: 1 });
    image.succeed();
    assert.ok(fixture.renderer.backgroundImageData);
    assert.equal(fixture.renderer.sceneDirty, true);
    assert.equal(fixture.animationFrames.length, 0);
    assert.equal(fixture.presentations.length, 0);

    fixture.renderer.resumePresentation(hold);
    fixture.renderer.render(fixture.renderer.mapEntity.gameMap);
    assert.equal(fixture.presentations.length, 1);
});

test("background fallback preparation cannot present through a hold", () => {
    const fixture = backgroundLoadingFixture();
    const hold = fixture.renderer.suspendPresentation();
    const authored = new fixture.MockImage();
    const fallback = new fixture.MockImage();
    authored.addEventListener("error", () => {
        fixture.renderer.clearBackgroundImage();
        fixture.renderer.setBackgroundImage(fallback, { frameCount: 1 });
        fallback.succeed();
    }, { once: true });

    fixture.renderer.setBackgroundImage(authored, { id: "missing" });
    authored.emit("error");

    assert.ok(fixture.renderer.backgroundImageData);
    assert.equal(fixture.renderer.sceneDirty, true);
    assert.equal(fixture.animationFrames.length, 0);
    assert.equal(fixture.presentations.length, 0);
    fixture.renderer.resumePresentation(hold);
    fixture.renderer.render(fixture.renderer.mapEntity.gameMap);
    assert.equal(fixture.presentations.length, 1);
});

test("backgrounds resolving after release use normal redraw scheduling", () => {
    const fixture = backgroundLoadingFixture();
    const hold = fixture.renderer.suspendPresentation();
    const image = new fixture.MockImage();
    fixture.renderer.setBackgroundImage(image, { frameCount: 1 });
    fixture.renderer.resumePresentation(hold);

    image.succeed();

    assert.equal(fixture.animationFrames.length, 1);
    fixture.flushAnimationFrame(performance.now() + 20);
    assert.equal(fixture.renders.length, 1);
    assert.equal(fixture.presentations.length, 1);
});

test("delayed static background load requests exactly one presentation frame",
    () => {
    const fixture = backgroundLoadingFixture();
    const image = new fixture.MockImage();
    fixture.renderer.setBackgroundImage(image, { frameCount: 1 });
    assert.equal(fixture.animationFrames.length, 0);
    assert.equal(fixture.renderer.backgroundImageData, null);

    image.succeed();
    assert.ok(fixture.renderer.backgroundImageData);
    assert.equal(fixture.animationFrames.length, 1);
    fixture.flushAnimationFrame(performance.now() + 20);

    assert.equal(fixture.renders.length, 1);
    assert.equal(fixture.presentations.length, 1);
    assert.equal(fixture.animationFrames.length, 0);
    assert.equal(fixture.renderer.animationFrameId, null);
});

test("cached background redraw requests coalesce", () => {
    const fixture = backgroundLoadingFixture();
    const image = new fixture.MockImage();
    image.complete = true;
    image.naturalWidth = 8;
    image.naturalHeight = 1;

    fixture.renderer.setBackgroundImage(image, { frameCount: 1 });
    fixture.renderer.requestSceneRedraw();
    assert.ok(fixture.renderer.backgroundImageData);
    assert.equal(fixture.animationFrames.length, 1);
    fixture.flushAnimationFrame(performance.now() + 20);
    assert.equal(fixture.renders.length, 1);
    assert.equal(fixture.animationFrames.length, 0);
});

test("clearing a displayed background requests one fallback frame", () => {
    const fixture = backgroundLoadingFixture();
    fixture.renderer.clearBackgroundImage();
    assert.equal(fixture.animationFrames.length, 0);
    const image = new fixture.MockImage();
    image.complete = true;
    image.naturalWidth = 8;
    image.naturalHeight = 1;
    fixture.renderer.setBackgroundImage(image);
    fixture.flushAnimationFrame(performance.now() + 20);

    fixture.renderer.clearBackgroundImage();
    assert.equal(fixture.animationFrames.length, 1);
    fixture.flushAnimationFrame(performance.now() + 40);
    assert.equal(fixture.renderer.backgroundImageData, null);
    assert.equal(fixture.animationFrames.length, 0);
    assert.equal(fixture.renders.length, 2);
});

test("stale background loads neither replace pixels nor schedule redraws",
    () => {
    const fixture = backgroundLoadingFixture();
    const first = new fixture.MockImage();
    first.pixelValue = 10;
    const second = new fixture.MockImage();
    second.pixelValue = 20;
    fixture.renderer.setBackgroundImage(first, { id: "first" });
    fixture.renderer.setBackgroundImage(second, { id: "second" });

    first.succeed();
    assert.equal(fixture.renderer.backgroundImageData, null);
    assert.equal(fixture.animationFrames.length, 0);
    second.succeed();
    assert.equal(fixture.renderer.backgroundImageData.data[0], 20);
    assert.equal(fixture.animationFrames.length, 1);
});

test("delayed animated background starts and continues presentation", () => {
    const fixture = backgroundLoadingFixture();
    const image = new fixture.MockImage();
    fixture.renderer.setBackgroundImage(image, {
        frameCount: 2,
        frameDelayMs: 100,
    });
    image.succeed(8, 2);
    const startedAt = fixture.renderer.backgroundStartedAtMs;

    fixture.flushAnimationFrame(startedAt + 1);
    assert.equal(fixture.renders[0].frame, 0);
    assert.equal(fixture.animationFrames.length, 1);
    fixture.flushAnimationFrame(startedAt + 101);
    assert.equal(fixture.renders[1].frame, 1);
    assert.equal(fixture.animationFrames.length, 1);
});

test("background readiness before renderer initialization stays dirty", () => {
    const fixture = backgroundLoadingFixture();
    fixture.renderer.context = null;
    fixture.renderer.mapEntity = null;
    const image = new fixture.MockImage();
    fixture.renderer.setBackgroundImage(image, { frameCount: 1 });
    image.succeed();

    assert.ok(fixture.renderer.backgroundImageData);
    assert.equal(fixture.renderer.sceneDirty, true);
    assert.equal(fixture.animationFrames.length, 0);

    fixture.renderer.context = {};
    fixture.renderer.mapEntity = { gameMap: {} };
    fixture.renderer.render(fixture.renderer.mapEntity.gameMap);
    assert.equal(fixture.renders.length, 1);
    assert.equal(fixture.presentations.length, 1);
});

test("invalid background decode does not schedule an empty render loop", () => {
    const fixture = backgroundLoadingFixture();
    const image = new fixture.MockImage();
    image.throwOnDraw = true;
    fixture.renderer.setBackgroundImage(image, { id: "broken" });
    image.succeed();

    assert.equal(fixture.renderer.backgroundImageData, null);
    assert.equal(fixture.renderer.backgroundFrameImageData.length, 0);
    assert.equal(fixture.animationFrames.length, 0);
    assert.equal(fixture.errors.length, 1);
});
