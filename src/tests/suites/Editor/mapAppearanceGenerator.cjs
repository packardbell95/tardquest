"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const TextureMixer = require("../../../scripts/editor/TextureMixer.js");
const SurfaceTransformRandomizer = require(
    "../../../scripts/editor/SurfaceTransformRandomizer.js");
const MapLayoutGenerator = require(
    "../../../scripts/editor/MapLayoutGenerator.js");

const source = fs.readFileSync(path.join(__dirname,
    "../../../scripts/editor/MapAppearanceGenerator.js"), "utf8");
const context = vm.createContext({ TextureMixer, SurfaceTransformRandomizer });
vm.runInContext(source, context);
const MapAppearanceGenerator = vm.runInContext("MapAppearanceGenerator", context);

const palettes = {
    floor: ["dirt-1", "dirt-2", "dirt-3"],
    wall: ["stone-1", "stone-2", "stone-3"],
    ceiling: [],
};

function makeMap(mapId, seed = "geometry") {
    const layout = MapLayoutGenerator.generate({
        algorithm: "rooms-corridors", width: 31, height: 21, seed,
    });
    const cells = layout.cells.map(row => row.map(wall => ({
        isWall: wall, floorTextureId: null, ceilingTextureId: null,
        wallTextureIds: {},
    })));
    return {
        id: mapId, width: layout.width, height: layout.height,
        getCell(x, y) {
            return cells[y][x];
        },
        updateCell(x, y, updates) {
            Object.assign(cells[y][x], updates);
        },
        snapshot() {
            return JSON.parse(JSON.stringify(cells));
        },
    };
}

test("seeded appearance is reproducible across different map IDs", () => {
    const first = makeMap("map-a");
    const second = makeMap("map-b");
    assert.equal(MapAppearanceGenerator.apply(first, {
        seed: "same-seed", palettes,
    }), true);
    MapAppearanceGenerator.apply(second, { seed: "same-seed", palettes });
    assert.deepEqual(first.snapshot(), second.snapshot());
    const allCells = first.snapshot().flat();
    assert.deepEqual([...new Set(allCells.map(cell =>
        cell.floorTextureId))].sort(), palettes.floor);
    assert.deepEqual([...new Set(allCells.filter(cell => cell.isWall).map(
        cell => cell.wallTextureIds.north))].sort(), palettes.wall);
    assert.ok(allCells.every(cell => cell.ceilingTextureId === null));
    assert.ok(allCells.some(cell =>
        cell.floorTextureTransform.direction !== "north"));
    assert.ok(allCells.some(cell =>
        cell.floorTextureTransform.flipHorizontal));
    assert.ok(allCells.some(cell =>
        cell.wallTextureTransforms.north?.rotation === 270));
});

test("texture selection or generation seed changes the appearance", () => {
    const first = makeMap("map-a");
    const second = makeMap("map-a");
    const third = makeMap("map-a");
    MapAppearanceGenerator.apply(first, { seed: "first", palettes });
    MapAppearanceGenerator.apply(second, { seed: "second", palettes });
    MapAppearanceGenerator.apply(third, { seed: "first",
        palettes: { ...palettes, floor: ["only-floor"] } });
    assert.notDeepEqual(first.snapshot(), second.snapshot());
    assert.notDeepEqual(first.snapshot(), third.snapshot());
    assert.ok(third.snapshot().flat().every(cell =>
        cell.floorTextureId === "only-floor"));
});

test("ceiling palette is optional and can be assigned explicitly", () => {
    const gameMap = makeMap("sky");
    MapAppearanceGenerator.apply(gameMap, { seed: "roof", palettes: {
        ...palettes, ceiling: ["roof-a", "roof-b", "roof-c"],
    } });
    assert.deepEqual([...new Set(gameMap.snapshot().flat().map(cell =>
        cell.ceilingTextureId))].sort(), ["roof-a", "roof-b", "roof-c"]);
});

test("palette normalization removes duplicates and invalid IDs", () => {
    const result = MapAppearanceGenerator.normalizePalettes({
        floor: ["a", "a", null, "not-in-world"],
        wall: ["b"],
    }, ["a", "b"]);
    assert.deepEqual(JSON.parse(JSON.stringify(result)), {
        floor: ["a"], wall: ["b"], ceiling: [],
    });
});

test("new-world starter map picks all three dirt and stone definitions", () => {
    const Editor = { world: {
        getTextureDefinitions() {
            return [...palettes.floor, ...palettes.wall].map(id => ({ id }));
        },
    } };
    const starterContext = vm.createContext({ Editor, MapAppearanceGenerator,
        TextureMixer, SurfaceTransformRandomizer });
    vm.runInContext(fs.readFileSync(path.join(__dirname,
        "../../../scripts/editor/StarterTextureGenerator.js"), "utf8"),
    starterContext);
    assert.deepEqual(JSON.parse(JSON.stringify(
        Editor.getStarterMapAppearancePalettes())), palettes);
    const gameMap = makeMap("starter");
    Editor.initializeEditorMapTextures(gameMap, { seed: "new-world" });
    assert.deepEqual([...new Set(gameMap.snapshot().flat().map(cell =>
        cell.floorTextureId))].sort(), palettes.floor);
});
