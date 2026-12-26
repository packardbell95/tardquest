"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const TextureMixer = require("../../../scripts/editor/TextureMixer.js");
const coordinates = (width, height) => Array.from({ length: width * height },
    (_, index) => ({ x: index % width, y: Math.floor(index / width) }));
const gameMap = { width: 200, height: 200,
    getCell: () => ({ floorTextureId: "ground" }) };
const plan = (points, palette, map = gameMap) => TextureMixer.plan({
    gameMap: map, coordinates: points, textureIds: palette,
});
const assertNoRepeats = result => {
    for (const [key, id] of result) {
        const [x, y] = key.split(",").map(Number);
        for (const next of [`${x + 1},${y}`, `${x},${y + 1}`]) {
            if (result.has(next)) assert.notEqual(id, result.get(next), key);
        }
    }
};

test("one texture assigns only the eligible coordinates", () => {
    assert.deepEqual([...plan([{ x: 2, y: 3 }, { x: 2, y: 3 }], ["a"])],
        [["2,3", "a"]]);
    assert.equal(plan(coordinates(3, 3), [null]).size, 0);
});

test("two textures use a coordinate-anchored checkerboard at every size", () => {
    const result = plan(coordinates(20, 15), ["a", "b"]);
    assertNoRepeats(result);
    for (const [key, id] of result) {
        const [x, y] = key.split(",").map(Number);
        assert.equal(plan([{ x, y }], ["a", "b"]).get(key), id);
    }
});

test("three or more textures are varied, deterministic, and avoid internal repeats", () => {
    for (const palette of [["a", "b", "c"], ["a", "b", "c", "d", "e"]]) {
        const points = coordinates(30, 20);
        const result = plan(points, palette);
        assertNoRepeats(result);
        assert.deepEqual([...new Set(result.values())].sort(), palette);
        assert.deepEqual(plan(points.reverse(), palette), result);
        const paintedMap = { ...gameMap, getCell: (x, y) => ({
            floorTextureId: result.get(`${x},${y}`) ?? "ground",
        }) };
        assert.deepEqual(plan(points, palette, paintedMap), result);
    }
});

test("strips, isolated cells, awkward outlines, and impossible boundaries finish safely", () => {
    for (const points of [coordinates(1, 100), [{ x: 5, y: 5 }],
        [{ x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 },
            { x: 1, y: 3 }, { x: 2, y: 3 }, { x: 3, y: 3 }]]) {
        const result = plan(points, ["a", "b", "c"]);
        assert.equal(result.size, points.length);
        assertNoRepeats(result);
    }
    const neighbors = { "1,0": "a", "2,1": "b", "1,2": "c", "0,1": "a" };
    const result = plan([{ x: 1, y: 1 }], ["a", "b", "c"], {
        ...gameMap, getCell: (x, y) => ({ floorTextureId: neighbors[`${x},${y}`] }),
    });
    assert.equal(result.size, 1);
    assert.notEqual(result.get("1,1"), "a", "choose the fewest boundary duplicates");
});

test("outside neighbors influence choices without being modified or returned", () => {
    const points = [{ x: 5, y: 5 }];
    const palette = ["a", "b", "c"];
    const base = plan(points, palette).get("5,5");
    const neighbor = Object.freeze({ floorTextureId: base });
    const map = { ...gameMap, getCell: () => neighbor };
    const result = plan(points, palette, map);
    assert.notEqual(result.get("5,5"), base);
    assert.deepEqual([...result.keys()], ["5,5"]);
    assert.equal(neighbor.floorTextureId, base);
});

test("surface reads distinguish ceilings, wall faces, and open cells", () => {
    const cell = { isWall: true, floorTextureId: "floor", ceilingTextureId: "roof",
        wallTextureIds: { north: "a", east: "b", south: "a", west: "c" } };
    assert.deepEqual(TextureMixer.surfaceTextureIds(cell, "ceiling"), ["roof"]);
    assert.deepEqual(TextureMixer.surfaceTextureIds(cell, "wall", "east"), ["b"]);
    assert.deepEqual(TextureMixer.surfaceTextureIds(cell, "wall"), ["a", "b", "c"]);
    assert.deepEqual(TextureMixer.surfaceTextureIds({ ...cell, isWall: false }, "wall"), []);
});

test("large maps use iterative planning", () => {
    const result = plan(coordinates(200, 200), ["a", "b", "c"]);
    assert.equal(result.size, 40000);
    assertNoRepeats(result);
});
