"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const MapLayoutGenerator = require(
    "../../../scripts/editor/MapLayoutGenerator.js"
);

function generate(overrides = {}) {
    return MapLayoutGenerator.generate({
        algorithm: "agent-dungeon",
        seed: "test-seed",
        width: 30,
        height: 11,
        floorPercent: 40,
        ...overrides,
    });
}

const generationCases = [
    { algorithm: "empty" },
    { algorithm: "agent-dungeon", floorPercent: 40 },
    { algorithm: "labyrinth" },
    { algorithm: "blocks" },
    { algorithm: "rooms-corridors" },
    { algorithm: "caverns" },
    ...Object.keys(MapLayoutGenerator.openAreaStyles).flatMap(style =>
        style === "town-square"
            ? Object.keys(MapLayoutGenerator.townVariants).map(variant =>
                ({ algorithm: "open-areas", style, variant }))
            : [{ algorithm: "open-areas", style }]),
    { algorithm: "ruins" },
];

function label(options) {
    return [options.algorithm, options.style, options.variant]
        .filter(Boolean).join(" / ");
}

function assertLayoutContract(result, width, height) {
    assert.equal(result.width, width);
    assert.equal(result.height, height);
    assert.equal(result.cells.length, height);
    assert.ok(result.cells.every(row => row.length === width &&
        row.every(cell => typeof cell === "boolean")));
    assert.ok(result.cells[0].every(Boolean));
    assert.ok(result.cells.at(-1).every(Boolean));
    assert.ok(result.cells.every(row => row[0] && row.at(-1)));
    const floorCount = result.cells.reduce((total, row) => total +
        row.filter(cell => ! cell).length, 0);
    assert.equal(result.floorCount, floorCount);
    assert.equal(result.actualFloorPercent, floorCount * 100 / (width * height));
    assert.equal(result.cells[result.entrance.y][result.entrance.x], false);
    assert.equal(MapLayoutGenerator.floorComponents(result.cells).length, 1);
}

test("Empty algorithm matches the original blank-map geometry", () => {
    const preview = generate({ algorithm: "empty", width: 30, height: 11 });
    assertLayoutContract(preview, 30, 11);
    assert.equal(preview.floorCount, 28 * 9);
    assert.equal(preview.entrance.x, 15);
    assert.equal(preview.entrance.y, 5);
    assert.equal(preview.entrance.direction, 0);
    assert.ok(preview.cells.slice(1, -1).every(row =>
        row.slice(1, -1).every(wall => ! wall)));
    assert.deepEqual(preview.cells, generate({ algorithm: "empty",
        width: 30, height: 11, seed: "another-seed" }).cells);
});

test("the same seed and settings produce the same layout", () => {
    const first = generate();
    const second = generate();

    assert.deepEqual(first.cells, second.cells);
    assert.deepEqual(first.entrance, second.entrance);
});

test("different seeds can produce different layouts", () => {
    const first = generate({ seed: "first" });
    const second = generate({ seed: "second" });

    assert.notDeepEqual(first.cells, second.cells);
});

test("generated layouts retain perimeter walls and reach coverage", () => {
    const result = generate({ floorPercent: 55 });

    assert.ok(result.actualFloorPercent >= 55);
    assert.ok(result.entrance);
    assert.equal(result.cells[result.entrance.y][result.entrance.x], false);
    assert.ok(result.cells[0].every(Boolean));
    assert.ok(result.cells[result.height - 1].every(Boolean));
    for (const row of result.cells) {
        assert.equal(row[0], true);
        assert.equal(row[result.width - 1], true);
    }
});

test("impossible or unsupported settings report errors", () => {
    assert.throws(
        () => generate({ width: 4 }),
        /Dimensions must be integers/
    );
    assert.throws(
        () => generate({ width: 5, height: 5, floorPercent: 80 }),
        /at most 36% floor/
    );
    assert.throws(
        () => generate({ algorithm: "unknown" }),
        /Unknown map algorithm/
    );
});

test("every algorithm, Open Areas style, and Town variant is deterministic " +
    "and connected", async t => {
    for (const options of generationCases) {
        await t.test(label(options), () => {
            const first = generate({ ...options, width: 40, height: 29 });
            const second = generate({ ...options, width: 40, height: 29 });
            assert.deepEqual(first.cells, second.cells);
            assert.deepEqual(first.entrance, second.entrance);
            assertLayoutContract(first, 40, 29);
        });
    }
});

test("every generator degrades safely at minimum and extreme dimensions", () => {
    for (const [width, height] of [[5, 5], [5, 200], [200, 5]]) {
        for (const options of generationCases) {
            const adjusted = options.algorithm === "agent-dungeon"
                ? { ...options, floorPercent: 30 } : options;
            assertLayoutContract(generate({ ...adjusted, width, height }),
                width, height);
        }
    }
});

test("algorithm-specific parameters validate independently", () => {
    assert.doesNotThrow(() => generate({ algorithm: "caverns",
        floorPercent: -100 }));
    assert.throws(() => generate({ algorithm: "blocks",
        minimumBlockSize: 8, maximumBlockSize: 3 }),
    /minimumBlockSize cannot exceed maximumBlockSize/);
    assert.throws(() => generate({ algorithm: "rooms-corridors",
        minimumRoomSize: 10, maximumRoomSize: 4 }),
    /minimumRoomSize cannot exceed maximumRoomSize/);
    assert.throws(() => generate({ algorithm: "open-areas", style: "unknown" }),
        /Unknown Open Areas style/);
    assert.throws(() => generate({ algorithm: "open-areas",
        style: "town-square", variant: "unknown" }),
    /Unknown Town Square variant/);
    assert.throws(() => generate({ algorithm: "open-areas", style: "arena",
        arenaShape: "triangle" }), /Unknown Arena shape/);
});

test("zero-density fields are open and Town variants have distinct geometry",
    () => {
    const field = generate({ algorithm: "open-areas", style: "open-field",
        obstacleDensity: 0, width: 20, height: 15 });
    assert.equal(field.floorCount, (field.width - 2) * (field.height - 2));

    const variants = Object.keys(MapLayoutGenerator.townVariants).map(variant =>
        generate({ algorithm: "open-areas", style: "town-square", variant,
            width: 40, height: 29, seed: "town-variants" }).cells);
    assert.notDeepEqual(variants[0], variants[1]);
    assert.notDeepEqual(variants[0], variants[2]);
    assert.notDeepEqual(variants[1], variants[2]);
});

test("labyrinth braiding opens loops while preserving the maze", () => {
    const perfect = generate({ algorithm: "labyrinth", braidPercent: 0,
        width: 41, height: 31, seed: "braid-test" });
    const braided = generate({ algorithm: "labyrinth", braidPercent: 100,
        width: 41, height: 31, seed: "braid-test" });
    assert.ok(braided.floorCount > perfect.floorCount);
    assert.equal(MapLayoutGenerator.floorComponents(braided.cells).length, 1);
});

test("Blocks places separate footprints with protected lane clearance", () => {
    for (const [width, height, minimumCount] of [
        [15, 15, 4], [25, 25, 4], [40, 29, 8],
    ]) {
        for (const seed of ["test-seed", "blocks-alpha", "blocks-beta"]) {
            const result = generate({ algorithm: "blocks", width, height, seed });
            assertLayoutContract(result, width, height);
            assert.ok(result.blockCount >= minimumCount,
                `${width}x${height} ${seed} created ${result.blockCount} blocks`);
            assert.equal(result.blocks.length, result.blockCount);
            for (const block of result.blocks) {
                for (let y = block.y; y < block.y + block.height; ++y) {
                    for (let x = block.x; x < block.x + block.width; ++x) {
                        assert.equal(result.cells[y][x], true);
                    }
                }
            }
            for (let index = 0; index < result.blocks.length; ++index) {
                const first = result.blocks[index];
                for (const second of result.blocks.slice(index + 1)) {
                    const clearanceOverlaps =
                        first.x <= second.x + second.width - 1 +
                            result.passageWidth &&
                        first.x + first.width - 1 >= second.x -
                            result.passageWidth &&
                        first.y <= second.y + second.height - 1 +
                            result.passageWidth &&
                        first.y + first.height - 1 >= second.y -
                            result.passageWidth;
                    assert.equal(clearanceOverlaps, false);
                }
            }
        }
    }
});

test("Blocks density is factual, monotonic, and bounded for impossible goals",
    () => {
    for (const seed of ["density-a", "density-b", "density-c"]) {
        const results = [0, 25, 70].map(blockDensity => generate({
            algorithm: "blocks", width: 40, height: 29, seed, blockDensity,
        }));
        assert.equal(results[0].blockCount, 0);
        assert.equal(results[0].achievedBlockDensity, 0);
        assert.ok(results[1].achievedBlockDensity > 0);
        assert.ok(results[2].achievedBlockDensity >=
            results[1].achievedBlockDensity);
        for (const result of results) {
            const wallCells = result.blocks.reduce((total, block) =>
                total + block.width * block.height, 0);
            assert.equal(result.achievedBlockDensity, wallCells * 100 /
                ((result.width - 2) * (result.height - 2)));
        }
    }
    assertLayoutContract(generate({ algorithm: "blocks", width: 5, height: 5,
        minimumBlockSize: 20, maximumBlockSize: 40, passageWidth: 8,
        blockDensity: 70 }), 5, 5);
});

test("wide Labyrinth corridors retain logical divider walls", () => {
    for (const [width, height] of [[25, 25], [41, 31], [30, 24]]) {
        for (const corridorWidth of [1, 2, 3]) {
            const result = generate({ algorithm: "labyrinth", width, height,
                corridorWidth, braidPercent: 0, seed: "wide-maze" });
            assertLayoutContract(result, width, height);
            const logicalNodes = result.logicalWidth * result.logicalHeight;
            assert.equal(result.logicalConnectionCount,
                Math.max(0, logicalNodes - 1));
            assert.equal(result.braidedConnectionCount, 0);
            assert.ok(result.cells.slice(1, -1).some(row =>
                row.slice(1, -1).some(Boolean)));
            assert.deepEqual(result.cells, generate({ algorithm: "labyrinth",
                width, height, corridorWidth, braidPercent: 0,
                seed: "wide-maze" }).cells);
        }
    }
});

test("Labyrinth braiding adds only logical cross-connections", () => {
    for (const corridorWidth of [1, 2, 3]) {
        const tree = generate({ algorithm: "labyrinth", width: 41, height: 31,
            corridorWidth, braidPercent: 0, seed: "logical-braid" });
        const braided = generate({ algorithm: "labyrinth", width: 41,
            height: 31, corridorWidth, braidPercent: 100,
            seed: "logical-braid" });
        assert.ok(braided.braidedConnectionCount > 0);
        assert.ok(braided.logicalConnectionCount > tree.logicalConnectionCount);
        assert.equal(braided.logicalWidth, tree.logicalWidth);
        assert.equal(braided.logicalHeight, tree.logicalHeight);
    }
});

test("Labyrinth widths degrade safely on tiny and thin maps", () => {
    for (const [width, height] of [[5, 5], [5, 200], [200, 5]]) {
        for (const corridorWidth of [1, 2, 3]) {
            assertLayoutContract(generate({ algorithm: "labyrinth", width,
                height, corridorWidth, braidPercent: 100 }), width, height);
        }
    }
});

function floorSpans(cells) {
    return cells.map(row => {
        const floor = row.map((wall, index) => wall ? -1 : index)
            .filter(index => index >= 0);
        return floor.length ? [floor[0], floor.at(-1), floor.length] : null;
    });
}

test("rounded Arena silhouettes are symmetric and have no singleton tips",
    () => {
    for (const [width, height] of [[25, 25], [40, 29], [30, 30]]) {
        const result = generate({ algorithm: "open-areas", style: "arena",
            arenaShape: "rounded", obstacleDensity: 0, width, height,
            seed: "rounded-outline" });
        assertLayoutContract(result, width, height);
        const rows = floorSpans(result.cells);
        assert.deepEqual(rows, [...rows].reverse());
        const transposed = Array.from({ length: width }, (_, x) =>
            result.cells.map(row => row[x]));
        const columns = floorSpans(transposed);
        assert.deepEqual(columns, [...columns].reverse());
        const occupiedRows = rows.filter(Boolean);
        const occupiedColumns = columns.filter(Boolean);
        assert.ok(occupiedRows[0][2] > 1 && occupiedRows.at(-1)[2] > 1);
        assert.ok(occupiedColumns[0][2] > 1 &&
            occupiedColumns.at(-1)[2] > 1);
        assert.equal(result.cells[Math.floor(height / 2)][
            Math.floor(width / 2)], false);
    }
    assertLayoutContract(generate({ algorithm: "open-areas", style: "arena",
        arenaShape: "rounded", width: 5, height: 5 }), 5, 5);
});

test("rectangular Arena geometry remains unchanged", () => {
    const result = generate({ algorithm: "open-areas", style: "arena",
        arenaShape: "rectangular", obstacleDensity: 0, width: 25, height: 25 });
    assert.equal(result.floorCount, (result.width - 4) * (result.height - 4));
});

test("ruin deterioration removes structure without breaking connectivity", () => {
    const intact = generate({ algorithm: "ruins", deteriorationPercent: 0,
        width: 50, height: 35, seed: "ruin-test" });
    const deteriorated = generate({ algorithm: "ruins", deteriorationPercent: 80,
        openingFrequency: 100, width: 50, height: 35, seed: "ruin-test" });
    assert.ok(deteriorated.floorCount > intact.floorCount);
    assert.equal(MapLayoutGenerator.floorComponents(deteriorated.cells).length, 1);
});

test("representative maximum-size generation remains bounded", () => {
    for (const options of generationCases) {
        assertLayoutContract(generate({ ...options, width: 200, height: 200 }),
            200, 200);
    }
});

test("applying a preview creates a new map without changing the old map",
    () => {
    const preview = generate({ width: 9, height: 7, floorPercent: 30 });
    const oldMap = { id: "old-map", cells: "unchanged" };
    const created = {
        id: "new-map",
        name: "Generated Test",
        cells: [],
        setCell(x, y, type, options) {
            this.cells.push({ x, y, type, options });
        },
        setEntrance(x, y, direction) {
            this.entrance = { x, y, direction };
        },
    };
    const elements = {
        mapGeneratorName: { value: "Generated Test" },
    };
    const Editor = {
        currentRegionId: "region-1",
        mapGeneratorPreview: preview,
        world: { maps: [oldMap] },
        createNewMap(regionId, name, width, height) {
            this.createdArguments = { regionId, name, width, height };
            return created;
        },
        selectMap(mapId) {
            this.selectedMapId = mapId;
        },
        setMapGeneratorStatus(message) {
            this.status = message;
        },
    };
    const context = vm.createContext({
        Editor,
        MapLayoutGenerator,
        document: {
            getElementById(id) {
                return elements[id] ?? null;
            },
        },
        globalThis: {},
    });
    const controlsSource = fs.readFileSync(path.join(
        __dirname,
        "../../../scripts/editor/EditorMapGenerator.js"
    ), "utf8");
    vm.runInContext(controlsSource, context);
    Editor.mapGeneratorPreview = preview;
    Editor.mapGeneratorPreviewSignature = "current";
    Editor.getMapGeneratorSignature = () => "current";

    const result = Editor.applyGeneratedMapPreview();

    assert.equal(result, created);
    assert.deepEqual(Editor.createdArguments, {
        regionId: "region-1",
        name: "Generated Test",
        width: 9,
        height: 7,
    });
    assert.equal(created.cells.length, 9 * 7);
    assert.deepEqual(created.entrance, preview.entrance);
    assert.equal(Editor.selectedMapId, "new-map");
    assert.equal(oldMap.cells, "unchanged");
    }
);

test("map generator numeric controls clamp before committing or previewing",
    () => {
    const Editor = {};
    const controls = {
        mapGeneratorAlgorithm: { value: "blocks" },
        mapGeneratorWidth: {
            type: "number", value: "900", min: "5", max: "200",
            defaultValue: "30", dataset: {},
        },
        mapGeneratorHeight: {
            type: "number", value: "2", min: "5", max: "200",
            defaultValue: "11", dataset: {},
        },
        mapGeneratorBlockDensity: {
            type: "number", value: "90", min: "0", max: "70",
            defaultValue: "", dataset: {
                mapGeneratorOption: "blockDensity",
                mapGeneratorDefault: "25",
            },
        },
    };
    const document = {
        getElementById(id) {
            return controls[id] ?? null;
        },
        querySelectorAll() {
            return [controls.mapGeneratorBlockDensity];
        },
    };
    const context = vm.createContext({ Editor, document });
    const controlsSource = fs.readFileSync(path.join(
        __dirname, "../../../scripts/editor/EditorMapGenerator.js"
    ), "utf8");
    vm.runInContext(controlsSource, context);

    const options = Editor.getMapGeneratorOptions();
    assert.equal(options.width, 200);
    assert.equal(options.height, 5);
    assert.equal(options.blockDensity, 70);
    assert.equal(controls.mapGeneratorBlockDensity.value, "90",
        "Preview normalization should not interrupt typing.");

    Editor.clampMapGeneratorNumber(controls.mapGeneratorBlockDensity);
    assert.equal(controls.mapGeneratorBlockDensity.value, "70");
    controls.mapGeneratorBlockDensity.value = "-1";
    Editor.clampMapGeneratorNumber(controls.mapGeneratorBlockDensity);
    assert.equal(controls.mapGeneratorBlockDensity.value, "0");
    controls.mapGeneratorBlockDensity.value = "";
    Editor.clampMapGeneratorNumber(controls.mapGeneratorBlockDensity);
    assert.equal(controls.mapGeneratorBlockDensity.value, "25");
    controls.mapGeneratorBlockDensity.value = "26.7";
    Editor.clampMapGeneratorNumber(controls.mapGeneratorBlockDensity);
    assert.equal(controls.mapGeneratorBlockDensity.value, "27");
});
