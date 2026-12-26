"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const source = filename => fs.readFileSync(
    path.join(root, filename), "utf8"
);

function createEditor(document, withInformationArchitecture = false) {
    const context = vm.createContext({
        document,
        console,
        structuredClone,
    });
    vm.runInContext(source("scripts/editor/Editor.js"), context);
    if (withInformationArchitecture) {
        vm.runInContext(source(
            "scripts/editor/EditorInformationArchitecture.js"
        ), context);
    }
    return Object.create(vm.runInContext("Editor", context));
}

function createRotationFixture() {
    const elements = {};
    for (const id of [
        "surfaceRotation", "surfaceRotationLabel",
        "surfaceFlipHorizontal", "surfaceFlipVertical",
        "surfaceRandomizeRotation", "surfaceRandomizeFlips",
    ]) {
        elements[id] = {
            id,
            disabled: false,
            checked: false,
            replaceChildren() {},
        };
    }
    const buttons = ["west", "east", "south", "random"].map(value => ({
        dataset: { surfaceRotation: value },
        setAttribute(key, newValue) {
            this[key] = newValue;
        },
    }));
    const document = {
        getElementById: id => elements[id] ?? null,
        querySelectorAll: selector => selector === "[data-surface-rotation]"
            ? buttons : [],
        createElement: () => ({}),
    };
    const editor = createEditor(document);
    editor.mapEditing = {
        layer: "terrain",
        terrain: {
            target: "floor",
            transforms: {
                floor: { direction: "north", flipHorizontal: false,
                    flipVertical: false },
                ceiling: { direction: "north", flipHorizontal: false,
                    flipVertical: false },
                wall: { rotation: 0, flipHorizontal: false,
                    flipVertical: false },
            },
            randomization: {
                floor: { rotation: false, flips: false },
                ceiling: { rotation: false, flips: false },
                wall: { rotation: false, flips: false },
            },
        },
    };
    let updated = 0;
    editor.setTerrainBrushFromControls = () => updated++;
    return { editor, elements, buttons, get updated() { return updated; } };
}

test("rotation buttons select a direction and toggle back to north", () => {
    const fixture = createRotationFixture();
    const { editor, elements, buttons } = fixture;
    assert.equal(editor.setTerrainRotationFromToggle("east"), true);
    assert.equal(editor.mapEditing.terrain.transforms.floor.direction, "east");
    assert.equal(elements.surfaceRotation.value, "east");
    assert.equal(buttons[1]["aria-pressed"], "true");
    assert.equal(editor.setTerrainRotationFromToggle("east"), true);
    assert.equal(editor.mapEditing.terrain.transforms.floor.direction, "north");
    assert.equal(buttons[1]["aria-pressed"], "false");
    assert.equal(fixture.updated, 2);
});

test("rotation buttons preserve each surface's representation", () => {
    const { editor, elements } = createRotationFixture();
    const terrain = editor.mapEditing.terrain;
    terrain.target = "wall";
    editor.setTerrainRotationFromToggle("west");
    assert.equal(terrain.transforms.wall.rotation, 270);
    assert.equal(elements.surfaceRotation.value, "270");
    terrain.target = "ceiling";
    editor.setTerrainRotationFromToggle("south");
    assert.equal(terrain.transforms.ceiling.direction, "south");
    editor.setTerrainRotationFromToggle("south");
    assert.equal(terrain.transforms.ceiling.direction, "north");
    assert.equal(terrain.transforms.wall.rotation, 270);
});

test("random rotation is exclusive and does not change flip randomization", () => {
    const { editor, buttons } = createRotationFixture();
    const terrain = editor.mapEditing.terrain;
    terrain.randomization.floor.flips = true;
    editor.setTerrainRotationFromToggle("random");
    assert.equal(terrain.randomization.floor.rotation, true);
    assert.equal(buttons[3]["aria-pressed"], "true");
    editor.setTerrainRotationFromToggle("west");
    assert.equal(terrain.randomization.floor.rotation, false);
    assert.equal(terrain.transforms.floor.direction, "west");
    assert.equal(terrain.randomization.floor.flips, true);
    editor.setTerrainRotationFromToggle("random");
    editor.setTerrainRotationFromToggle("random");
    assert.equal(terrain.randomization.floor.rotation, false);
    assert.equal(terrain.transforms.floor.direction, "north");
    editor.mapEditing.layer = "lighting";
    assert.equal(editor.setTerrainRotationFromToggle("east"), false);
});

test("sidebar chunks hide only controls irrelevant to the current tool", () => {
    const createChunk = (key, selector, contents) => ({
        dataset: { mapEditSection: key },
        hidden: false,
        querySelector: value => value === selector ? contents : null,
        querySelectorAll: value => value === selector ? contents : [],
    });
    const brushControls = [{ hidden: true }, { hidden: false }];
    const chunks = [
        createChunk("layer", "", null),
        createChunk("tool", "", null),
        createChunk("brush", "[data-map-brush-controls]", brushControls),
        createChunk("region", "[data-map-region-controls]", {
            hidden: true,
        }),
        createChunk("terrain", "[data-map-layer-controls]", {
            hidden: true,
        }),
    ];
    const editor = createEditor({
        querySelectorAll: () => chunks,
    });
    editor.updateMapEditSectionVisibility();
    assert.deepEqual(chunks.map(chunk => chunk.hidden), [
        false, false, false, true, true,
    ]);
    brushControls[1].hidden = true;
    editor.updateMapEditSectionVisibility();
    assert.equal(chunks[2].hidden, true);
});

test("map header shows only the current region", () => {
    const breadcrumb = { textContent: "" };
    const status = { textContent: "" };
    const editor = createEditor({
        getElementById: id => ({
            mapContextBreadcrumb: breadcrumb,
            editorStatusContext: status,
        })[id] ?? null,
    }, true);
    editor.world = { regions: [{ id: "region-1", name: "Region 1" }] };
    editor.getCurrentMap = () => ({
        regionId: "region-1", name: "Map 2",
    });
    editor.updateMapQuickSwitcher = () => {};
    editor.updateMapContext();
    assert.equal(breadcrumb.textContent, "Region 1");
    assert.equal(status.textContent, "Region 1 › Map 2");
});

test("Test footer resolves the live map without the information architecture module",
    () => {
        const elements = {
            tabTest: { checked: true },
            editorStatusContext: {},
            editorStatusDimensions: {},
        };
        const editor = createEditor({
            getElementById: id => elements[id] ?? null,
        });
        const start = { id: "start", regionId: "region-1", name: "Start",
            width: 31, height: 11 };
        const field = { id: "field", regionId: "region-1", name: "Field",
            width: 31, height: 31 };
        editor.world = {
            regions: [{ id: "region-1", name: "Kingdom" }],
            getMap: id => [start, field].find(map => map.id === id),
        };
        editor.currentMapId = start.id;
        // An older module may still try to provide an authored map status.
        // The core footer must not depend on or call it.
        editor.updateStatusMapContext = () => {
            throw new Error("Legacy architecture footer called");
        };
        editor.testPreview = { isReady: true, activeMapId: start.id,
            playerPosition: { mapId: field.id, x: 15, y: 29 } };
        editor.updateEditorStatus();
        assert.equal(elements.editorStatusContext.textContent,
            "Kingdom › Field");
        assert.equal(elements.editorStatusContext.disabled, false);
        assert.equal(elements.editorStatusDimensions.value, "31 × 31");
        assert.equal(editor.currentMapId, start.id);

        // The live map link remains available with no valid player position.
        editor.testPreview.activeMapId = field.id;
        editor.testPreview.playerPosition = null;
        editor.updateEditorStatus();
        assert.equal(elements.editorStatusContext.textContent,
            "Kingdom › Field");
        assert.equal(elements.editorStatusContext.disabled, false);

        editor.testPreview.activeMapId = "missing-map";
        editor.updateEditorStatus();
        assert.equal(elements.editorStatusContext.textContent,
            "Waiting for preview map…");
        assert.equal(elements.editorStatusContext.disabled, true);
        assert.equal(elements.editorStatusDimensions.value, "--");

        elements.tabTest.checked = false;
        editor.updateEditorStatus();
        assert.equal(elements.editorStatusContext.textContent,
            "Kingdom › Start");
        assert.equal(elements.editorStatusContext.disabled, true);
        assert.equal(elements.editorStatusDimensions.value, "31 × 11");
    }
);

test("map controls provide compact section and rotation markup", () => {
    const html = source("editor.html");
    const css = source("assets/editor/interface.css");
    assert.match(html, /data-surface-rotation="west"/);
    assert.match(html, /data-surface-rotation="random"/);
    assert.match(html, /id="surfaceRotation" hidden/);
    assert.match(html, /class="map-choice-text">Paint Bucket/);
    assert.match(css, /@container map-sidebar \(max-width: 25rem\)/);
    assert.doesNotMatch(source("scripts/editor/Editor.js"),
        /renderMapKeyboardShortcutHelp\(/);
});
