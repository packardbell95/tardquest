"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const TextureMixer = require("../../../scripts/editor/TextureMixer.js");
const SurfaceTransformRandomizer = require(
    "../../../scripts/editor/SurfaceTransformRandomizer.js");

const root = path.join(__dirname, "../../../scripts/editor");
const moduleSource = file => fs.readFileSync(path.join(root, file),
    "utf8");

test("Add Map assigns selected palettes using the generation seed", () => {
    const names = ["dirt-1", "dirt-2", "stone-1", "stone-2", "roof-1"];
    const definitions = names.map(id => ({ id, name: id }));
    const preview = {
        width: 9, height: 7, entrance: { x: 4, y: 3, direction: 0 },
        cells: Array.from({ length: 7 }, (_, y) => Array.from(
            { length: 9 }, (_, x) =>
                x === 0 || y === 0 || x === 8 || y === 6)),
    };
    const $name = { value: "Test Map" };
    const Editor = {
        currentRegionId: "region-1",
        currentMapId: "original-map",
        mapGeneratorPreview: preview,
        mapGeneratorPreviewSignature: "current",
        world: {
            maps: [],
            getTextureDefinitions: () => definitions,
        },
        createNewMap(regionId, name, width, height, appearance) {
            assert.equal(appearance, false);
            const cells = Array.from({ length: height }, () =>
                Array.from({ length: width }, () => ({ isWall: false })));
            const gameMap = {
                id: "new-map", width, height, name,
                getCell: (x, y) => cells[y][x],
                updateCell(x, y, props) {
                    Object.assign(cells[y][x], props);
                },
                setCell(x, y, type, props) {
                    cells[y][x] = { isWall: type === "wall", ...props };
                },
                setEntrance(x, y, direction) {
                    this.entrance = { x, y, direction };
                },
                snapshot: () => JSON.parse(JSON.stringify(cells)),
            };
            this.world.maps.push(gameMap);
            return gameMap;
        },
        selectMap(id) {
            this.currentMapId = id;
        },
        getStarterMapAppearancePalettes() {
            return { floor: ["dirt-1"], wall: ["stone-1"], ceiling: [] };
        },
        setMapGeneratorStatus() {},
    };
    const context = vm.createContext({ Editor, TextureMixer,
        SurfaceTransformRandomizer,
        document: {
            getElementById(id) {
                return id === "mapGeneratorName" ? $name : null;
            },
        },
    });
    vm.runInContext(moduleSource("MapAppearanceGenerator.js"), context);
    vm.runInContext(moduleSource("EditorMapGenerator.js"), context);
    vm.runInContext(moduleSource("StarterTextureGenerator.js"), context);
    Editor.mapGeneratorPreview = preview;
    Editor.mapGeneratorPreviewSignature = "current";
    Editor.getMapGeneratorSignature = () => "current";
    Editor.getMapGeneratorOptions = () => ({
        algorithm: "empty", seed: "reproducible-seed",
    });
    Editor.mapGeneratorTexturePalettes = {
        floor: ["dirt-1", "dirt-2"], wall: ["stone-1", "stone-2"],
        ceiling: ["roof-1"],
    };

    const generated = Editor.applyGeneratedMapPreview();
    assert.equal(generated.id, "new-map");
    assert.equal(Editor.currentMapId, "new-map");
    assert.deepEqual(JSON.parse(JSON.stringify(generated.entrance)),
        preview.entrance);
    assert.deepEqual([...new Set(generated.snapshot().flat().map(cell =>
        cell.floorTextureId))].sort(), ["dirt-1", "dirt-2"]);
    assert.deepEqual([...new Set(generated.snapshot().flat()
        .filter(cell => cell.isWall).map(cell =>
            cell.wallTextureIds.north))].sort(), ["stone-1", "stone-2"]);
    assert.ok(generated.snapshot().flat().every(cell =>
        cell.ceilingTextureId === "roof-1"));
    assert.ok(generated.snapshot().flat().every(cell =>
        cell.isExplored === false));
});
