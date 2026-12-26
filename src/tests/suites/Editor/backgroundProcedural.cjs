"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
function source(file) {
    return fs.readFileSync(path.join(root, file), "utf8");
}

function fixture() {
    const context = vm.createContext({
        document: {}, console, structuredClone,
        GameMap: { defaultBackgroundId: "default-background" },
    });
    vm.runInContext(source("scripts/editor/Editor.js"), context);
    vm.runInContext(source("scripts/editor/BackgroundRepository.js"),
        context);
    const editor = Object.create(vm.runInContext("Editor", context));
    const definitions = new Map();
    editor.world = {
        getBackgroundDefinitions: () => [...definitions.values()],
        getBackgroundDefinition: id => definitions.get(id),
        setBackgroundDefinition(background) {
            definitions.set(background.id, structuredClone(background));
            return true;
        },
    };
    editor.backgroundEditing = { selectedId: null };
    editor.backgroundRepositoryChanged = () => {};
    editor.setBackgroundStatus = () => {};
    return { editor, definitions };
}

test("procedural backgrounds can be created and selected", () => {
    const { editor, definitions } = fixture();
    assert.equal(editor.createProceduralBackground("linear"), true);
    assert.equal(editor.backgroundEditing.selectedId, "linear-gradient");
    const definition = definitions.get("linear-gradient");
    assert.equal(definition.type, "linear");
    assert.equal(definition.stops.length, 2);
    assert.equal(definition.quantize, true);
    assert.equal(editor.createProceduralBackground("linear"), true);
    assert.equal(editor.backgroundEditing.selectedId, "linear-gradient-2");
    assert.equal(editor.createProceduralBackground("bad"), false);
});

test("creation defaults to a solid background without a type picker", () => {
    const { editor, definitions } = fixture();
    assert.equal(editor.createProceduralBackground(), true);
    const background = definitions.get("solid-color");
    assert.equal(background.type, "solid");
    assert.equal(background.quantize, true);
    assert.equal(editor.backgroundEditing.selectedId, "solid-color");
});

test("procedural previews include their gradient colors", () => {
    const { editor } = fixture();
    assert.equal(editor.getBackgroundCssPreview({
        type: "solid", color: "#123456",
    }), "#123456");
    const style = editor.getBackgroundCssPreview({
        type: "linear", angle: 0,
        stops: [
            { color: "#000000", position: 0 },
            { color: "#ffffff", position: 1 },
        ],
    });
    assert.match(style, /linear-gradient\(180deg/);
    assert.match(style, /#000000 0%/);
    assert.match(style, /#ffffff 100%/);
});

test("editor exposes background authoring controls", () => {
    const markup = source("editor.html");
    assert.doesNotMatch(markup, /id="newBackgroundType"/);
    assert.match(markup, /id="createBackground"/);
    const editorSource = source("scripts/editor/BackgroundRepository.js");
    assert.match(editorSource, /"Fixed \(one screen wide\)"/);
    assert.match(editorSource, /"Color Stops"/);
    assert.match(editorSource, /"Quantize"/);
    assert.match(editorSource, /this\.createProceduralBackground\(\)/);
});
