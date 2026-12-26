"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const MapRegionMatcher = require(
    "../../../scripts/editor/MapRegionMatcher.js"
);

const cell = (isWall = false, floor = "dirt", ceiling = null) => ({
    isWall,
    floorTextureId: floor,
    ceilingTextureId: ceiling,
    floorTextureTransform: {
        direction: "north", flipHorizontal: false, flipVertical: false,
    },
    ceilingTextureTransform: {
        direction: "north", flipHorizontal: false, flipVertical: false,
    },
    wallTextureIds: {
        north: "stone", east: "stone", south: "stone", west: "stone",
    },
    wallTextureTransforms: {
        north: { rotation: 0 }, east: { rotation: 0 },
        south: { rotation: 0 }, west: { rotation: 0 },
    },
    ambientLight: { r: 1, g: 1, b: 1 },
    fogDensity: 0,
    fogColor: { r: 0, g: 0, b: 0 },
    atmosphericParticles: { density: 0 },
});

const map = rows => ({
    width: rows[0].length,
    height: rows.length,
    getCell(x, y) { return rows[y]?.[x] ?? null; },
});

test("selected-texture boundaries cross varied sources and stop at every destination", () => {
    const rows = [
        ["outside", "outside", "outside", "outside", "outside"],
        ["outside", "r", "s", "r", "outside"],
        ["outside", "s", "a", "s", "outside"],
        ["outside", "r", "s", "r", "outside"],
        ["outside", "outside", "outside", "outside", "outside"],
    ].map(row => row.map(id => cell(false, id)));
    const options = { gameMap: map(rows), startX: 2, startY: 2,
        boundary: "selected-textures", selectedTextureIds: ["r", "s"],
        mode: "global", surface: "floor" };
    assert.equal(MapRegionMatcher.find(options).count, 1, "always contiguous");
    assert.equal(MapRegionMatcher.find({ ...options, startY: 1 }).count, 0);
    assert.equal(MapRegionMatcher.find({ ...options, startX: 1, startY: 1 }).count, 0);
    rows[1][2].floorTextureId = "b"; // Open the outline.
    assert.equal(MapRegionMatcher.find(options).count, 18);
    rows[0][2].floorTextureId = "c";
    assert.equal(MapRegionMatcher.find(options).count, 18);
    assert.equal(MapRegionMatcher.find({ ...options, boundary: "matching",
        mode: "contiguous" }).count, 1, "normal texture matching remains seed-based");
});

test("selected boundaries retain walls, connectivity, and wall-start domains", () => {
    const rows = [[cell(false, "a"), cell(true, "b")],
        [cell(true, "c"), cell(false, "d")]];
    const options = { gameMap: map(rows), startX: 0, startY: 0,
        boundary: "selected-textures", selectedTextureIds: ["r", "s"] };
    assert.equal(MapRegionMatcher.find({ ...options, connectivity: 8 }).count, 1);
    assert.equal(MapRegionMatcher.find({ ...options, stopAtWalls: false }).count, 4);
    assert.equal(MapRegionMatcher.find({ ...options, startX: 1,
        connectivity: 8 }).count, 2, "wall-start fills stay on connected walls");
    rows[0][1].floorTextureId = "r";
    assert.equal(MapRegionMatcher.find({ ...options, startX: 1 }).count, 0);
    const diagonal = map([[cell(false, "a"), cell(false, "r")],
        [cell(false, "s"), cell(false, "b")]]);
    assert.equal(MapRegionMatcher.find({ ...options, gameMap: diagonal }).count, 1);
    assert.equal(MapRegionMatcher.find({ ...options, gameMap: diagonal,
        connectivity: 8 }).count, 2);
});

test("selected boundaries compare ceilings and the selected wall faces", () => {
    const rows = [[cell(true, "a", "roof"), cell(true, "a", "r"),
        cell(true, "a", "roof")]];
    rows[0][1].wallTextureIds.east = "s";
    const options = { gameMap: map(rows), startX: 0, startY: 0,
        boundary: "selected-textures", selectedTextureIds: ["r", "s"] };
    assert.equal(MapRegionMatcher.find({ ...options, surface: "ceiling" }).count, 1);
    assert.equal(MapRegionMatcher.find({ ...options, surface: "wall" }).count, 1);
    assert.equal(MapRegionMatcher.find({ ...options, surface: "wall",
        wallFace: "north" }).count, 3);
    assert.equal(MapRegionMatcher.find({ ...options, surface: "wall",
        wallFace: "east" }).count, 1);
});

test("contiguous and global matching use stable map order", () => {
    const gameMap = map([
        [cell(false, "a"), cell(true), cell(false, "a")],
        [cell(false, "a"), cell(true), cell(false, "a")],
    ]);
    const options = { gameMap, startX: 0, startY: 0, layer: "terrain",
        surface: "floor", matchBy: "texture", stopAtWalls: true };
    assert.deepEqual(MapRegionMatcher.find(options).coordinates,
        [{ x: 0, y: 0 }, { x: 0, y: 1 }]);
    assert.deepEqual(MapRegionMatcher.find({ ...options, mode: "global" })
        .coordinates, [
        { x: 0, y: 0 }, { x: 2, y: 0 },
        { x: 0, y: 1 }, { x: 2, y: 1 },
    ]);
});

test("normal terrain surface, texture, and exact predicates remain distinct", () => {
    const first = cell(false, "a", "roof");
    const second = cell(false, "a", "roof");
    second.floorTextureTransform.direction = "east";
    const third = cell(false, "b", null);
    const options = { gameMap: map([[first, second, third]]), startX: 0, startY: 0 };
    assert.equal(MapRegionMatcher.find({ ...options, matchBy: "surface" }).count, 3);
    assert.equal(MapRegionMatcher.find({ ...options, matchBy: "texture" }).count, 2);
    assert.equal(MapRegionMatcher.find({ ...options, matchBy: "exact" }).count, 1);
    assert.equal(MapRegionMatcher.find({ ...options, surface: "ceiling",
        matchBy: "surface" }).count, 2);
});

test("open floor stops at walls unless explicitly allowed through", () => {
    const gameMap = map([[
        cell(false, "a"), cell(true, "a"), cell(false, "a"),
    ]]);
    const options = { gameMap, startX: 0, startY: 0, layer: "terrain",
        surface: "floor", matchBy: "texture" };
    assert.equal(MapRegionMatcher.find(options).count, 1);
    assert.equal(MapRegionMatcher.find({ ...options, stopAtWalls: false }).count,
        3);
});

test("floor and ceiling matches begun on walls ignore hidden textures", () => {
    const gameMap = map([
        [cell(true, "a", null), cell(true, "b", "roof"), cell(false)],
        [cell(false), cell(true, "c", null), cell(false)],
        [cell(false), cell(false), cell(true, "d", "other")],
    ]);
    for (const surface of ["floor", "ceiling"]) {
        const result = MapRegionMatcher.find({
            gameMap, startX: 0, startY: 0, layer: "terrain", surface,
            matchBy: "exact", stopAtWalls: false,
        });
        assert.equal(result.domain, "wall-connected");
        assert.deepEqual(result.coordinates, [
            { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 },
        ]);
        const global = MapRegionMatcher.find({
            gameMap, startX: 0, startY: 0, layer: "terrain", surface,
            matchBy: "texture", mode: "global",
        });
        assert.equal(global.count, 4);
        assert.ok(global.coordinates.every(({ x, y }) =>
            gameMap.getCell(x, y).isWall));
    }
});

test("eight-way matching cannot cut between two wall barriers", () => {
    const gameMap = map([
        [cell(false, "a"), cell(true), cell(false, "b")],
        [cell(true), cell(false, "a"), cell(false, "b")],
        [cell(false, "b"), cell(false, "b"), cell(false, "a")],
    ]);
    const result = MapRegionMatcher.find({
        gameMap, startX: 0, startY: 0, layer: "terrain", surface: "floor",
        matchBy: "texture", connectivity: 8, stopAtWalls: true,
    });
    assert.deepEqual(result.coordinates, [{ x: 0, y: 0 }]);
});

test("large maps are iterative and invalid seeds are safe", () => {
    const shared = cell(false, "a");
    const rows = Array.from({ length: 200 }, () =>
        Array.from({ length: 200 }, () => shared));
    assert.equal(MapRegionMatcher.find({
        gameMap: map(rows), startX: 0, startY: 0, layer: "terrain",
        surface: "floor", matchBy: "texture",
    }).count, 40000);
    assert.equal(MapRegionMatcher.find({
        gameMap: map(rows), startX: -1, startY: 0,
    }).count, 0);
});

test("fog matching uses seed-relative tolerance and canonicalizes invisibility", () => {
    const cells = [cell(), cell(), cell(), cell()];
    Object.assign(cells[0], { fogDensity: 0.5,
        fogColor: { r: 0.2, g: 0.3, b: 0.4 } });
    Object.assign(cells[1], { fogDensity: 0.5001,
        fogColor: { r: 0.21, g: 0.3, b: 0.4 } });
    Object.assign(cells[2], { fogDensity: 0.61,
        fogColor: { r: 0.2, g: 0.3, b: 0.4 } });
    Object.assign(cells[3], { fogDensity: 0.71,
        fogColor: { r: 0.2, g: 0.3, b: 0.4 } });
    const gameMap = map([cells]);
    const options = { gameMap, startX: 0, startY: 0, layer: "fog",
        matchBy: "both", mode: "global" };
    assert.equal(MapRegionMatcher.find({ ...options, tolerance: 0 }).count, 1);
    assert.equal(MapRegionMatcher.find({ ...options, tolerance: 0.12 }).count,
        3, "each candidate is compared with the seed, not its neighbor");

    cells[0].fogDensity = 0;
    cells[0].fogColor = { r: 1, g: 0, b: 0 };
    cells[1].fogDensity = 0;
    cells[1].fogColor = { r: 0, g: 1, b: 1 };
    assert.equal(MapRegionMatcher.find({ ...options, tolerance: 0 }).count, 2);
    assert.equal(MapRegionMatcher.find({ ...options, matchBy: "exact",
        tolerance: 1 }).count, 1);
});

test("effect match modes compare only their documented components", () => {
    const first = cell();
    const second = cell();
    first.fogDensity = 0.4;
    second.fogDensity = 0.45;
    first.fogColor = { r: 0.1, g: 0.2, b: 0.3 };
    second.fogColor = { r: 0.9, g: 0.8, b: 0.7 };
    const fogMap = map([[first, second]]);
    const fog = matchBy => MapRegionMatcher.find({ gameMap: fogMap,
        startX: 0, startY: 0, layer: "fog", matchBy, tolerance: 0.1 }).count;
    assert.equal(fog("density"), 2);
    assert.equal(fog("color"), 1);
    assert.equal(fog("both"), 1);

    first.ambientLight = { r: 0.4, g: 0.2, b: 0.1 };
    second.ambientLight = { r: 0.45, g: 0.25, b: 0.15 };
    const lightMap = map([[first, second]]);
    assert.equal(MapRegionMatcher.find({ gameMap: lightMap, startX: 0,
        startY: 0, layer: "lighting", matchBy: "both", tolerance: 0.051 })
        .count, 2);
    assert.equal(MapRegionMatcher.find({ gameMap: lightMap, startX: 0,
        startY: 0, layer: "lighting", matchBy: "brightness", tolerance: 0 })
        .count, 1);
});

test("particles keep heterogeneous properties exact while density is tolerant", () => {
    const first = cell();
    const second = cell();
    first.atmosphericParticles = { density: 0.3,
        color: { r: 1, g: 1, b: 1 }, size: 2,
        horizontalVelocity: { x: 0, y: 0 }, sway: { amplitude: 0 } };
    second.atmosphericParticles = { density: 0.31,
        color: { r: 1, g: 1, b: 1 }, size: 12,
        horizontalVelocity: { x: 7, y: 0 }, sway: { amplitude: 0.4 } };
    const gameMap = map([[first, second]]);
    assert.equal(MapRegionMatcher.find({ gameMap, startX: 0, startY: 0,
        layer: "particles", matchBy: "density", tolerance: 0.02 }).count, 2);
    assert.equal(MapRegionMatcher.find({ gameMap, startX: 0, startY: 0,
        layer: "particles", matchBy: "exact", tolerance: 1 }).count, 1);
});

test("effect diagonals ignore terrain wall corner barriers", () => {
    const rows = [
        [cell(), cell(true)],
        [cell(true), cell()],
    ];
    for (const row of rows) for (const item of row) {
        item.fogDensity = 0.5;
        item.fogColor = { r: 0.2, g: 0.2, b: 0.2 };
    }
    assert.equal(MapRegionMatcher.find({ gameMap: map(rows), startX: 0,
        startY: 0, layer: "fog", matchBy: "both", connectivity: 8,
        stopAtWalls: true }).count, 4);
});
