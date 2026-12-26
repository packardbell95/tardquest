"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function fixture() {
    const context = vm.createContext({
        console,
        structuredClone,
        document: {},
        GameMap: { defaultBackgroundId: "darkness" },
    });
    vm.runInContext(read("scripts/editor/Editor.js"), context);
    vm.runInContext(read("scripts/editor/StarterBackgroundPresets.js"),
        context);
    vm.runInContext(read("scripts/editor/BackgroundRepository.js"), context);
    const editor = Object.create(vm.runInContext("Editor", context));
    const definitions = new Map();
    editor.world = {
        maps: [{ backgroundId: "darkness" }],
        getBackgroundDefinition: id => definitions.get(id) ?? null,
        getBackgroundDefinitions: () => [...definitions.values()],
        setBackgroundDefinition(definition) {
            definitions.set(definition.id, structuredClone(definition));
            return true;
        },
    };
    editor.backgroundEditing = { selectedId: null };
    editor.backgroundRepositoryChanged = () => {};
    editor.setBackgroundStatus = () => {};
    return { editor, definitions };
}

function plain(value) {
    return JSON.parse(JSON.stringify(value));
}

test("new editor worlds receive the four editable authored gradients", () => {
    const { editor, definitions } = fixture();
    editor.addStarterBackgrounds();
    assert.deepEqual([...definitions.keys()], [
        "darkness", "sea-blue", "sunrise", "sunset",
    ]);
    assert.deepEqual(plain(definitions.get("darkness").stops), [
        { position: 0, color: "#000000" },
        { position: 1, color: "#010311" },
    ]);
    assert.equal(definitions.get("sunset").stops[4].color, "#f4a63a");
    assert.equal(definitions.get("sea-blue").centerY, 0.8);
    assert.equal(definitions.get("sunrise").stops.length, 6);
    for (const definition of definitions.values()) {
        assert.equal(definition.quantize, true);
        assert.equal(definition.src, undefined);
    }
    editor.addStarterBackgrounds();
    assert.equal(definitions.size, 4);
});

test("a new stop is interpolated and inserted into the last interval", () => {
    const { editor } = fixture();
    const stops = [
        { position: 0, color: "#000000" },
        { position: 1, color: "#ffffff" },
    ];
    const middle = editor.createIntermediateBackgroundStop(stops);
    assert.deepEqual(plain(middle), {
        position: 0.5, color: "#808080",
    });
    stops.push(middle);
    const next = editor.createIntermediateBackgroundStop(stops);
    assert.deepEqual(plain(next), {
        position: 0.75, color: "#c0c0c0",
    });
});

test("reverse mirrors both color positions and color ordering", () => {
    const { editor } = fixture();
    const stops = [
        { position: 0, color: "#0000ff" },
        { position: 0.25, color: "#ff0000" },
        { position: 1, color: "#00ff00" },
    ];
    assert.deepEqual(plain(editor.reverseBackgroundStops(stops)), [
        { position: 0, color: "#00ff00" },
        { position: 0.75, color: "#ff0000" },
        { position: 1, color: "#0000ff" },
    ]);
});

test("reordering a dragged stop maintains stop positions", () => {
    const { editor } = fixture();
    const stops = [
        { position: 0, color: "#000000" },
        { position: 0.1, color: "#0000ff" },
        { position: 0.6, color: "#ff0000" },
        { position: 1, color: "#008080" },
    ];
    assert.deepEqual(plain(editor.reorderBackgroundStops(stops, 3, 1)), [
        { position: 0, color: "#000000" },
        { position: 0.1, color: "#008080" },
        { position: 0.6, color: "#0000ff" },
        { position: 1, color: "#ff0000" },
    ]);
});

test("stop percentages clamp and discard float artifacts", () => {
    const { editor } = fixture();
    assert.equal(editor.getBackgroundStopPercent(0.390000001), 39);
    assert.equal(editor.getBackgroundStopPercent(-1), 0);
    assert.equal(editor.getBackgroundStopPercent(4), 100);
    assert.equal(editor.getBackgroundStopPercent(0.39123), 39.12);
});

test("ordinary changes update previews without rebuilding inputs", () => {
    const { editor, definitions } = fixture();
    definitions.set("sky", { id: "sky", type: "solid",
        color: "#000000", quantize: true });
    let refreshed;
    editor.backgroundRepositoryChanged = options => {
        refreshed = options.refreshEditor;
    };
    assert.equal(editor.saveBackgroundChange("sky", background => {
        background.color = "#123456";
    }), true);
    assert.equal(refreshed, false);
    assert.equal(definitions.get("sky").color, "#123456");
    assert.equal(editor.saveBackgroundChange("sky", background => {
        background.type = "linear";
    }, { refreshEditor: true }), true);
    assert.equal(refreshed, true);
});

test("background controls are consolidated in the selector sidebar", () => {
    const html = read("editor.html");
    const pane = html.indexOf("background-list-pane");
    const load = html.indexOf('id="loadBackgroundFiles"');
    const scan = html.indexOf('id="scanBackgroundDirectory"');
    const create = html.indexOf('id="createBackground"');
    const search = html.indexOf('id="backgroundSearch"');
    const list = html.indexOf('id="backgroundList"');
    const remove = html.indexOf('id="deleteBackground"');
    const editor = html.indexOf('id="backgroundEditor"');
    assert.ok([pane, load, scan, create, search, list, remove, editor]
        .every(index => index >= 0));
    assert.ok(pane < load && load < scan && scan < create &&
        create < search && search < list && list < remove &&
        remove < editor);
    const script = read("scripts/editor/BackgroundRepository.js");
    assert.match(script, /background-stop-handle/);
    assert.match(script, /Reverse Stops/);
    assert.match(script, /getBackgroundStopPercent/);
});

test("old image fallback is replaced with a procedural dark sky", () => {
    const game = read("game.html");
    assert.doesNotMatch(game, /assets\/backgrounds\/bg1.png/);
    assert.match(game, /useFallbackBackground/);
    assert.match(read("scripts/Map.js"),
        /static defaultBackgroundId = "darkness"/);
});
