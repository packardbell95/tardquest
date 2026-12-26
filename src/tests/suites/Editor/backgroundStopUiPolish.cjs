"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function createEditor() {
    const context = vm.createContext({
        console,
        structuredClone,
        document: {},
        GameMap: { defaultBackgroundId: "darkness" },
    });
    vm.runInContext(read("scripts/editor/Editor.js"), context);
    vm.runInContext(read("scripts/editor/BackgroundRepository.js"),
        context);
    return Object.create(vm.runInContext("Editor", context));
}

test("Backgrounds has one shared collection count", () => {
    const markup = read("editor.html");
    const source = read("scripts/editor/BackgroundRepository.js");
    const shared = read("scripts/editor/EditorInformationArchitecture.js");

    assert.doesNotMatch(markup, /id="backgroundListCount"/);
    assert.doesNotMatch(source, /backgroundListCount/);
    assert.match(shared, /\["backgroundList", "backgroundSearch"/);
    assert.match(source, /this\.updateCollectionEmptyStates\?\.\(\)/);
});

test("filter changes update the shared item count", () => {
    const editor = createEditor();
    const elements = {
        $list: {
            replaceChildren() {
                this.options = [];
            },
            appendChild(option) {
                this.options.push(option);
            },
        },
        $search: { value: "ss" },
        $delete: {},
    };
    editor.backgroundEditing = { selectedId: "sunset", busy: false };
    editor.world = {
        getBackgroundDefinitions: () => [
            { id: "darkness", name: "Darkness" },
            { id: "sunset", name: "Sunset" },
            { id: "sunrise", name: "Sunrise" },
        ],
    };
    editor.getBackgroundElements = () => elements;
    editor.getSelectedBackground = () => ({ id: "sunset" });
    let countUpdates = 0;
    editor.updateCollectionEmptyStates = () => {
        countUpdates++;
    };
    // We supply only the option creation used by this isolated list update.
    const contextDocument = {
        createElement: name => ({ tagName: name }),
    };
    // The loaded method executes in its own VM context, whose document
    // variable is resolved there, so replacing it through the VM is simpler.
    const methodContext = vm.createContext({
        console,
        structuredClone,
        document: contextDocument,
        Editor: {},
    });
    vm.runInContext(read("scripts/editor/BackgroundRepository.js"),
        methodContext);
    methodContext.Editor.updateBackgroundList.call(editor);
    assert.equal(countUpdates, 1);
    assert.deepEqual(elements.$list.options.map(option => option.value), [
        "darkness",
    ]);
});

test("stop handles are glyph spans with keyboard reordering", () => {
    const source = read("scripts/editor/BackgroundRepository.js");
    assert.match(source,
        /const \$handle = document\.createElement\("span"\)/);
    assert.doesNotMatch(source,
        /const \$handle = document\.createElement\("button"\)/);
    assert.match(source, /\$handle\.draggable = true/);
    assert.match(source, /\$handle\.tabIndex = 0/);
    assert.match(source, /event\.key === "ArrowUp"/);
    assert.match(source, /event\.key === "ArrowDown"/);
});

test("color-stop controls have a shared grid and bold glyph actions", () => {
    const style = read("assets/editor/interface.css");
    const source = read("scripts/editor/BackgroundRepository.js");
    assert.match(style,
        /\.background-gradient-stop\s*\{\s*display: grid;\s*grid-template-columns: 1\.15rem/s);
    assert.match(style,
        /\.background-gradient-stop > input\s*\{[^}]*height: 1\.8rem/s);
    assert.match(style,
        /\.background-stop-handle\s*\{[^}]*background: transparent/s);
    assert.match(style,
        /\.background-stop-actions\s*\{[^}]*justify-content: space-between/s);
    assert.match(style,
        /\.editor-colored-glyph-button\s*\)\s*\{\s*font-weight: 700/s);
    assert.match(source, /"background-stop-remove editor-colored-glyph-button"/);
    assert.match(style, /#routeStops \.route-stop-remove/);
    assert.match(style, /\.map-entity-inventory-add button/);
});
