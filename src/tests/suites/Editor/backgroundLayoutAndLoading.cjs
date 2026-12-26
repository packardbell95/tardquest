"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("background creation is distinct from importing images", () => {
    const markup = read("editor.html");
    assert.match(markup, /class="background-list-actions"/);
    assert.match(markup, /class="textures-list form background-list-pane"/);
    assert.match(markup, /Load Image/);
    assert.match(markup, /id="scanBackgroundDirectory"/);
    assert.doesNotMatch(markup, /id="newBackgroundType"/);
    assert.match(markup, /id="createBackground"/);
});

test("field rows use a compact nine-rem label column", () => {
    const css = read("assets/editor/interface.css");
    assert.match(css,
        /\.editor-control-group\.editor-field-row\s*\{[^}]*?minmax\(8rem, 9rem\)/s);
});

test("the image editor does not permit changing image type", () => {
    const script = read("scripts/editor/BackgroundRepository.js");
    assert.match(script, /if \(! isImage\) \{\s*const \$type/);
    assert.doesNotMatch(script, /\["image", "Image"\]/);
    assert.match(script, /className = "background-editor-columns"/);
    assert.match(script, /\$imageLayout\.append\(\$preview, \$imageControls\)/);
    assert.match(script, /\$stage\.style\.aspectRatio/);
});

function createLoadFixture(backgrounds, selectedBackgroundId) {
    const context = vm.createContext({
        Editor: {},
        document: { querySelectorAll: () => [] },
        console,
    });
    vm.runInContext(read("scripts/editor/EditorWorldFiles.js"), context);
    const editor = context.Editor;
    const map = { id: "map-1", backgroundId: selectedBackgroundId };
    const noop = () => {};
    const sourceHandles = () => ({ clear: noop });
    editor.world = {
        startingLocation: { mapId: map.id },
        maps: [map],
        getMap: () => map,
        getBackgroundDefinition: id => backgrounds.find(item =>
            item.id === id) ?? null,
        getBackgroundDefinitions: () => backgrounds,
    };
    editor.informationArchitecture = {};
    editor.textureEditing = { sourceHandles: sourceHandles() };
    editor.backgroundEditing = {
        sourceHandles: sourceHandles(), selectedId: null,
    };
    editor.imageDefinitionEditing = { sourceHandles: sourceHandles() };
    editor.spriteDrafts = { clear: noop };
    editor.collectionUiState = { clear: noop };
    editor.soundEditing = { sourceHandles: sourceHandles() };
    editor.definitionEditing = { selectedIds: {} };
    editor.mapEditing = { entities: {} };
    editor.facetScriptOwners = {};
    editor.selectWorldTab = noop;
    editor.clearDefinitionPreviews = noop;
    editor.updateWorldControls = noop;
    editor.updateTextureList = noop;
    editor.updateTextureEditor = noop;
    editor.updateBackgroundList = noop;
    editor.updateBackgroundEditor = noop;
    editor.updateDefinitionList = noop;
    editor.updateDefinitionEditor = noop;
    editor.refreshEntityDefinitionConsumers = noop;
    editor.selectMap = noop;
    editor.getTestPreviewElements = () => ({ $tab: { checked: false } });
    return editor;
}

test("opening a world selects its map's imported background", () => {
    const editor = createLoadFixture([
        { id: "sky-1" }, { id: "sky-2" },
    ], "sky-2");
    editor.refreshEditorAfterWorldLoad();
    assert.equal(editor.backgroundEditing.selectedId, "sky-2");
});

test("background editor falls back to the first imported definition", () => {
    const editor = createLoadFixture([
        { id: "sky-1" }, { id: "sky-2" },
    ], "missing-sky");
    editor.refreshEditorAfterWorldLoad();
    assert.equal(editor.backgroundEditing.selectedId, "sky-1");
});
