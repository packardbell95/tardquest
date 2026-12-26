"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "../../..");
const read = filename => fs.readFileSync(path.join(projectRoot, filename),
    "utf8");

function makeEditor() {
    const definitions = ["dirt-1", "dirt-2", "dirt-3", "stone-1"]
        .map(id => ({ id, name: id }));
    const editor = {
        world: {
            getTextureDefinition(id) {
                return definitions.find(definition => definition.id === id);
            },
            getTextureDefinitions() {
                return definitions;
            },
        },
        mapGeneratorPickerTarget: "floor",
        mapGeneratorPickerAnchorTextureId: null,
        mapGeneratorTexturePalettes: {
            floor: ["dirt-1"], wall: ["stone-1"], ceiling: [],
        },
        updateMapGeneratorTextureSummary() {},
    };
    const context = vm.createContext({
        Editor: editor,
        document: { querySelectorAll: () => [] },
    });
    vm.runInContext(read("scripts/editor/EditorMapGenerator.js"), context);
    editor.mapGeneratorPickerTarget = "floor";
    editor.updateMapGeneratorTextureSummary = () => {};
    editor.mapGeneratorTexturePalettes = {
        floor: ["dirt-1"], wall: ["stone-1"], ceiling: [],
    };
    return editor;
}

test("restores the recent compact sidebar and particle direction picker", () => {
    const html = read("editor.html");
    const css = read("assets/editor/interface.css");
    assert.match(html, /<direction-dial id="particleDirectionDial"/);
    assert.match(html, /scripts\/custom-elements\/direction-dial\.js/);
    assert.match(html, /class="map-choice-text">Terrain/);
    assert.match(css, /\.map-edit-chunk-heading/);
    assert.match(css, /\.map-edit-chunk\[data-map-edit-section="tool"\]/);
    assert.ok(fs.existsSync(path.join(projectRoot,
        "scripts/custom-elements/direction-dial.js")));
});

test("generation controls retain the grouped algorithm description", () => {
    const html = read("editor.html");
    const css = read("assets/editor/interface.css");
    assert.match(html, /class="map-generator-algorithm"/);
    assert.match(css, /#mapGeneratorDescription\s*\{\s*margin: 0\.5em/);
    assert.match(css, /\.map-generator-settings > \.editor-control-group/);
    assert.match(css, /width: 5\.25rem/);
    assert.match(css, /\.map-generator-palette-row > label\s*\{\s*font-weight: bold/);
    assert.match(css, /\.map-generator-selected-texture img/);
});

test("plain click replaces the palette and control click toggles", () => {
    const editor = makeEditor();
    assert.equal(editor.chooseMapGeneratorTexture("dirt-2"), true);
    assert.deepEqual(editor.mapGeneratorTexturePalettes.floor, ["dirt-2"]);
    assert.equal(editor.chooseMapGeneratorTexture("dirt-3", {
        ctrlKey: true,
    }), true);
    assert.deepEqual(editor.mapGeneratorTexturePalettes.floor,
        ["dirt-2", "dirt-3"]);
    assert.equal(editor.chooseMapGeneratorTexture("dirt-2", {
        metaKey: true,
    }), true);
    assert.deepEqual(editor.mapGeneratorTexturePalettes.floor, ["dirt-3"]);
    assert.equal(editor.chooseMapGeneratorTexture("dirt-3", {
        ctrlKey: true,
    }), false, "The last floor texture cannot be removed");
    assert.deepEqual(editor.mapGeneratorTexturePalettes.floor, ["dirt-3"]);
});

test("shift-click selects a range; control-shift adds that range", () => {
    const editor = makeEditor();
    const visible = ["dirt-1", "dirt-2", "dirt-3", "stone-1"];
    editor.chooseMapGeneratorTexture("dirt-1");
    editor.chooseMapGeneratorTexture("dirt-3", { shiftKey: true }, visible);
    assert.deepEqual(editor.mapGeneratorTexturePalettes.floor,
        ["dirt-1", "dirt-2", "dirt-3"]);
    editor.chooseMapGeneratorTexture("stone-1", { ctrlKey: true });
    editor.chooseMapGeneratorTexture("dirt-2", {
        ctrlKey: true, shiftKey: true,
    }, visible);
    assert.deepEqual(editor.mapGeneratorTexturePalettes.floor,
        ["dirt-1", "dirt-2", "dirt-3", "stone-1"]);
});

test("ceilings may be cleared, unlike wall and floor palettes", () => {
    const editor = makeEditor();
    editor.mapGeneratorPickerTarget = "ceiling";
    editor.mapGeneratorTexturePalettes.ceiling = ["dirt-1"];
    assert.equal(editor.chooseMapGeneratorTexture("dirt-1", {
        ctrlKey: true,
    }), true);
    assert.deepEqual(editor.mapGeneratorTexturePalettes.ceiling, []);
});
