"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function fixture() {
    const context = vm.createContext({
        console,
        performance,
        structuredClone,
        crypto: require("node:crypto").webcrypto,
    });
    const root = path.resolve(__dirname, "../../..");

    for (const script of [
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
        "scripts/SceneRenderer.js",
    ]) {
        const filename = path.join(root, script);
        vm.runInContext(fs.readFileSync(filename, "utf8"), context, {
            filename,
        });
    }

    return {
        GameMap: vm.runInContext("GameMap", context),
        renderer: vm.runInContext("SceneRenderer", context),
    };
}

function approximately(actual, expected, tolerance = 1e-8) {
    assert.ok(Math.abs(actual - expected) < tolerance,
        `${actual} differs from ${expected}`);
}

test("pixel size 1 retains continuous samples; larger sizes anchor to cells",
    () => {
    const { renderer } = fixture();

    renderer.setStripSquare(1);
    approximately(renderer.quantizeLightingCoordinate(2.01), 2.01);
    approximately(renderer.quantizeLightingCoordinate(-0.03), -0.03);

    renderer.setStripSquare(8);
    approximately(renderer.quantizeLightingCoordinate(2.01), 2.0625);
    approximately(renderer.quantizeLightingCoordinate(2.12), 2.0625);
    approximately(renderer.quantizeLightingCoordinate(2.13), 2.1875);
    approximately(renderer.quantizeLightingCoordinate(-0.03), -0.0625);
    approximately(renderer.quantizeLightingCoordinate(3.99), 3.9375);

    renderer.setStripSquare(20);
    approximately(renderer.quantizeLightingCoordinate(2.01), 2.025);
    approximately(renderer.quantizeLightingCoordinate(2.04), 2.025);
});

test("surface fog depth reuses one sample inside each world-space square",
    () => {
    const { renderer } = fixture();
    renderer.fogSampleStep = 0.25;
    renderer.fogProfilesByStrip = [{
        transmittance: new Float32Array(40),
    }];
    renderer.currentFogCameraPose = { x: 0, y: 0, angle: 0 };
    renderer.currentFogCameraCosine = 1;
    renderer.currentFogCameraSine = 0;

    renderer.setStripSquare(1);
    assert.equal(renderer.getSurfaceFogSampleIndex(
        0, 1.99, 2.01, 1.01), 7);
    assert.equal(renderer.getSurfaceFogSampleIndex(
        0, 2.01, 2.04, 1.04), 8);

    renderer.setStripSquare(8);
    renderer.fogProfilesByStrip = [{
        transmittance: new Float32Array(40),
    }];
    const firstX = renderer.quantizeLightingCoordinate(2.01);
    const lastX = renderer.quantizeLightingCoordinate(2.04);
    const firstY = renderer.quantizeLightingCoordinate(1.01);
    const lastY = renderer.quantizeLightingCoordinate(1.04);
    assert.equal(renderer.getSurfaceFogSampleIndex(
        0, 1.99, firstX, firstY), 8);
    assert.equal(renderer.getSurfaceFogSampleIndex(
        0, 2.01, lastX, lastY), 8);
});

test("floor textures use precise UVs while lighting and fog are quantized",
    () => {
    const { renderer } = fixture();
    renderer.setStripSquare(8);
    renderer.backBuffer = {
        width: 2,
        height: 1,
        data: new Uint8ClampedArray(8),
    };
    renderer.currentFogCameraPose = { x: 0, y: 0, angle: 0 };
    renderer.currentFogCameraCosine = 1;
    renderer.currentFogCameraSine = 0;
    renderer.fogProfilesByStrip = [{
        transmittance: new Float32Array(40),
    }];

    const imageData = {
        width: 128,
        height: 1,
        data: new Uint8ClampedArray(128 * 4),
    };
    for (let x = 0; x < 128; x++) {
        imageData.data[x * 4] = x;
        imageData.data[x * 4 + 3] = 255;
    }

    const ambientPoints = [];
    const dynamicPoints = [];
    const fogIndexes = [];
    renderer.sampleSurfaceAmbientLight = (x, y) => {
        ambientPoints.push([x, y]);
        return { red: 1, green: 1, blue: 1 };
    };
    renderer.getDynamicLightSampleAt = (x, y) => {
        dynamicPoints.push([x, y]);
        return { red: 0, green: 0, blue: 0, visibility: 1 };
    };
    renderer.getSurfaceShadingSample = (
        environmentIndex, dynamicLight, strip, fogIndex
    ) => {
        fogIndexes.push(fogIndex);
        return {
            lightRed: 1,
            lightGreen: 1,
            lightBlue: 1,
            fogTransmittance: 1,
            fogRed: 0,
            fogGreen: 0,
            fogBlue: 0,
        };
    };
    renderer.getEnvironmentIndex = () => 0;

    for (const [column, worldX] of [[0, 1.01], [1, 1.04]]) {
        renderer.drawTextureSampleToStrip(
            imageData, worldX, 2.03, 1, 2, column, column + 1,
            0, 0, worldX, 0, 1, "floor", 0
        );
    }

    assert.deepEqual(ambientPoints, [
        [1.0625, 2.0625],
        [1.0625, 2.0625],
    ]);
    assert.deepEqual(dynamicPoints, ambientPoints);
    assert.deepEqual(fogIndexes, [4, 4]);
    assert.deepEqual([
        renderer.backBuffer.data[0],
        renderer.backBuffer.data[4],
    ], [1, 5]);
});

test("wall lighting is quantized along the face, not through its thickness",
    () => {
    const { renderer } = fixture();
    renderer.setStripSquare(8);
    renderer.currentFogCameraPose = { x: 0, y: 0, angle: 0 };
    renderer.currentFogCameraCosine = 1;
    renderer.currentFogCameraSine = 0;
    renderer.fogProfilesByStrip = [{
        transmittance: new Float32Array(40),
        fogTransmittance: new Float32Array(40).fill(1),
        red: new Float32Array(40),
        green: new Float32Array(40),
        blue: new Float32Array(40),
    }];
    renderer.environmentMap = {
        width: 5,
        height: 5,
        lightR: new Float32Array(25).fill(0.5),
        lightG: new Float32Array(25).fill(0.5),
        lightB: new Float32Array(25).fill(0.5),
    };
    renderer.viewDist = 10;
    renderer.getFrontCellLightBonus = () => 0;

    const ambientPoints = [];
    const dynamicPoints = [];
    const stripCalls = [];
    renderer.sampleSurfaceAmbientLight = (x, y) => {
        ambientPoints.push([x, y]);
        return { red: 0.5, green: 0.5, blue: 0.5 };
    };
    renderer.getDynamicLightSampleAt = (x, y) => {
        dynamicPoints.push([x, y]);
        return { red: 0, green: 0, blue: 0, visibility: 1 };
    };
    renderer.drawWallStrip = (...args) => stripCalls.push(args);
    renderer.drawWallSurfaceSprites = () => {};

    const horizontalHit = {
        strip: 0, correctDistance: 2, horizontal: true, vertical: false,
        hitX: 2.04, hitY: 3, cellX: 2, cellY: 2,
        lightCellX: 2, lightCellY: 3, textureOffset: 0.04,
    };
    renderer.drawRayHit(horizontalHit, 0);
    assert.deepEqual(ambientPoints[0], [2.0625, 3.5]);
    assert.deepEqual(dynamicPoints[0], [2.0625, 3]);
    assert.equal(stripCalls[0][1], 8);

    const verticalHit = {
        ...horizontalHit,
        horizontal: false, vertical: true, hitX: 3, hitY: 2.04,
        lightCellX: 2, lightCellY: 2,
    };
    renderer.drawRayHit(verticalHit, 0);
    assert.deepEqual(ambientPoints[1], [2.5, 2.0625]);
    assert.deepEqual(dynamicPoints[1], [3, 2.0625]);
});

test("fog ray integration keeps its step but samples dynamic fields on grid",
    () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(5, 5);
    renderer.createEnvironmentMap(map);
    renderer.displayWidth = 16;
    renderer.rayCount = 1;
    renderer.fogSampleStep = 0.25;
    renderer.currentVisibilityDistance = 1;
    renderer.currentSightDistance = 1;
    renderer.rayAngles = [0];
    renderer.ensureFogProfiles(1);

    const positions = [];
    renderer.getDynamicFogLayersAt = (x, y) => {
        positions.push([x, y]);
        return {
            uncapped: { density: 0, red: 0, green: 0, blue: 0 },
            ceiling: { density: 0, red: 0, green: 0, blue: 0 },
        };
    };
    renderer.setStripSquare(8);
    renderer.rayCount = 1;
    renderer.rayAngles = [0];
    renderer.updateFogProfiles({ x: 1.01, y: 1.03, angle: 0 }, 1, 0);
    assert.deepEqual(positions[0], [1.1875, 1.0625]);
    assert.deepEqual(positions[1], [1.4375, 1.0625]);

    positions.length = 0;
    renderer.setStripSquare(1);
    renderer.rayCount = 1;
    renderer.rayAngles = [0];
    renderer.updateFogProfiles({ x: 1.01, y: 1.03, angle: 0 }, 1, 0);
    approximately(positions[0][0], 1.135);
    approximately(positions[0][1], 1.03);
});

test("ceiling-capped background fog uses square screen blocks at size 8",
    () => {
    const { renderer } = fixture();
    renderer.displayHeight = 80;
    renderer.viewDist = 50;
    renderer.ceilingHeight = 1;
    renderer.fogSampleStep = 0.25;

    renderer.setStripSquare(8);
    renderer.updateCeilingFogSampleIndexes(500);
    const pixels = [...renderer.ceilingFogSampleIndexByY.slice(0, 40)];
    for (let y = 0; y < 40; y += 8) {
        assert.equal(new Set(pixels.slice(y, y + 8)).size, 1);
    }

    renderer.setStripSquare(1);
    renderer.updateCeilingFogSampleIndexes(500);
    const smooth = [...renderer.ceilingFogSampleIndexByY.slice(0, 40)];
    assert.ok(smooth.some((value, index) =>
        value !== smooth[Math.floor(index / 8) * 8]));
});

test("symmetric floor/ceiling fast path shares quantized shading, not UVs",
    () => {
    const { GameMap, renderer } = fixture();
    const map = new GameMap(10, 10);
    for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 10; x++) {
            map.updateCell(x, y, {
                floorTextureId: "floor",
                ceilingTextureId: "ceiling",
            });
        }
    }

    renderer.displayWidth = 64;
    renderer.displayHeight = 48;
    renderer.viewDist = 48;
    renderer.setStripSquare(8);
    renderer.mapEntity = { gameMap: map };
    renderer.createEnvironmentMap(map);
    renderer.currentVisibilityDistance = 10;
    renderer.currentSightDistance = 5;
    renderer.wallDepthByStrip.fill(Infinity);
    renderer.fogProfilesByStrip = Array.from(
        { length: renderer.rayCount },
        () => ({
            transmittance: new Float32Array(50),
            fogTransmittance: new Float32Array(50).fill(1),
        })
    );
    renderer.surfaceTextures.floor = { width: 2, height: 2 };
    renderer.surfaceTextures.ceiling = { width: 2, height: 2 };

    const ambientPoints = [];
    const drawCalls = [];
    renderer.sampleSurfaceAmbientLight = (x, y) => {
        ambientPoints.push([x, y]);
        return { red: 1, green: 1, blue: 1 };
    };
    renderer.getDistanceVisibility = () => 1;
    renderer.getStaticLightVisibilityAt = () => 1;
    renderer.getSurfaceShadingSample = () => ({
        lightRed: 1, lightGreen: 1, lightBlue: 1,
        fogTransmittance: 1, fogRed: 0, fogGreen: 0, fogBlue: 0,
    });
    renderer.drawTextureSampleToStrip = (
        imageData, worldX, worldY, cellX, cellY,
        x0, x1, screenY, strip, distance, fogIndex,
        sightVisibility, plane, timeMs, environmentIndex,
        dynamicLight, surfaceSprites, shading
    ) => {
        drawCalls.push({ worldX, worldY, plane, shading });
    };

    const pose = { x: 2.5, y: 5, angle: 0 };
    renderer.currentFogCameraPose = pose;
    renderer.currentFogCameraCosine = 1;
    renderer.currentFogCameraSine = 0;
    renderer.drawTexturedFloorAndCeiling(pose, 0);

    assert.ok(ambientPoints.length > 0);
    assert.ok(drawCalls.some(call => call.plane === "floor"));
    assert.ok(drawCalls.some(call => call.plane === "ceiling"));
    for (const [x, y] of ambientPoints) {
        approximately(renderer.quantizeLightingCoordinate(x), x);
        approximately(renderer.quantizeLightingCoordinate(y), y);
    }
    assert.ok(drawCalls.some(call =>
        Math.abs(call.worldX -
            renderer.quantizeLightingCoordinate(call.worldX)) > 0.0001));
});
