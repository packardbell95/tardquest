"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const PixelImageDocument = require(
    "../../../scripts/editor/PixelImageDocument.js");
const ImageAssetSchema = require("../../../scripts/ImageAssetSchema.js");
const editorSource = fs.readFileSync(path.join(root,
    "scripts/editor/PixelImageEditor.js"), "utf8");
const poolSource = fs.readFileSync(path.join(root,
    "scripts/editor/ImagePoolRepository.js"), "utf8");

function makeNode(type = "div") {
    return {
        type,
        dataset: {},
        style: {},
        children: [],
        scrollTop: 0,
        classList: { add() {} },
        append(...children) {
            for (const child of children) {
                child.parentNode = this;
            }
            this.children.push(...children);
        },
        replaceChildren(...children) {
            this.children = [];
            this.append(...children);
        },
        replaceWith(replacement) {
            const index = this.parentNode.children.indexOf(this);
            this.parentNode.children.splice(index, 1, replacement);
            replacement.parentNode = this.parentNode;
        },
        setAttribute(name, value) { this[name] = value; },
        querySelectorAll(selector) {
            if (selector === ".pixel-editor-layer") {
                return this.children.filter(child =>
                    child.className === "pixel-editor-layer");
            }
            return [];
        },
        closest(selector) {
            if (selector.includes("button") && this.type === "button") {
                return this;
            }
            if (selector.includes("input") && this.type === "input") {
                return this;
            }
            return null;
        },
        getContext() { return { putImageData() {} }; },
        focus() {},
        select() {},
    };
}

test("new draft names and compact options follow the mockup", () => {
    const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
    const css = fs.readFileSync(path.join(root,
        "assets/editor/interface.css"), "utf8");
    const model = new PixelImageDocument(2, 2);
    assert.equal(model.layers[0].name, "New layer");
    assert.match(editorSource, /creating \? "Untitled Image"/);
    assert.match(html, /value="Untitled Image"/);
    assert.match(html, /id="pixelEditorBrushSettings"/);
    assert.match(css, /#pixelEditorToolHint\s*\{[^}]*min-height:/s);
    assert.match(css, /\.pixel-editor-dimensions\s*\{[^}]*flex-direction:\s*column/s);
    assert.match(css, /\.pixel-editor-brush-settings\s*\{[^}]*flex-direction:\s*column/s);
    assert.match(css, /#pixelEditorSwapColors,\s*\.pixel-editor-alpha-menu summary\s*\{[^}]*border-radius:\s*0/s);
    assert.match(css, /\.pixel-editor-transform-actions\s*\{[^}]*margin-left:\s*auto;\s*margin-right:\s*auto/s);
});

test("Images list renders new assets and highlights the selected one", () => {
    const imageList = makeNode();
    const filter = { options: [
        { value: "unassigned" },
        { value: "assigned" },
        { value: "all" },
    ] };
    const elements = {
        imagePoolList: imageList,
        imagePoolFilter: filter,
        imagePoolSearch: { value: "" },
    };
    const scope = {
        Editor: {}, ImageAssetSchema,
        document: {
            getElementById(id) { return elements[id]; },
            createElement: makeNode,
        },
    };
    vm.runInNewContext(poolSource, scope);
    const editor = scope.Editor;
    const images = [
        { id: "first", name: "First", src: "blob:first" },
        { id: "second", name: "Second", src: "blob:second" },
    ];
    editor.world = {
        getImageDefinitions: () => images,
        getImageUsages: () => [],
    };
    editor.imagePoolEditing = { filter: "all", selectedId: "second" };
    editor.updateImagePoolEditor = () => {};
    editor.updateImagePoolList();
    assert.equal(imageList.children.length, 2);
    assert.equal(imageList.children[1].dataset.imageId, "second");
    assert.equal(imageList.children[1].className,
        "image-pool-list-item");
    assert.equal(imageList.children[1]["aria-selected"], "true");
    assert.match(filter.options[2].textContent, /All Images \(2\)/);
});

test("layer names rename on double-click and locked opacity stays disabled",
    () => {
        const layers = makeNode();
        layers.id = "pixelEditorLayers";
        const model = new PixelImageDocument(2, 2);
        const locked = model.layers[0];
        locked.locked = true;
        const top = model.addLayer("Top");
        const scope = {
            Editor: {},
            document: {
                getElementById(id) {
                    return id === "pixelEditorLayers" ? layers : null;
                },
                createElement: makeNode,
            },
            ImageData: class {
                constructor(data) { this.data = data; }
            },
        };
        vm.runInNewContext(editorSource, scope);
        const editor = scope.Editor;
        const session = { model };
        editor.commitPixelEditorFloating = () => {};
        editor.renderPixelImageEditor = () => {};
        editor.refreshPixelEditor = () => {};
        editor.renderPixelEditorLayers(session);
        const bottomRow = layers.children[1];
        const opacity = bottomRow.children.at(-1);
        assert.equal(opacity.disabled, true);
        const name = bottomRow.children[3];
        bottomRow.onclick({ target: name });
        assert.equal(model.activeLayerId, locked.id);
        assert.equal(layers.children[1], bottomRow);
        name.ondblclick({ preventDefault() {}, stopPropagation() {} });
        const editorInput = bottomRow.children[3];
        assert.equal(editorInput.type, "text");
        editorInput.value = "Renamed layer";
        editorInput.onkeydown({ key: "Enter", preventDefault() {},
            stopPropagation() {} });
        assert.equal(locked.name, "Renamed layer");
        assert.equal(top.name, "Top");
    });

test("alpha menu closes when clicking outside, not when using sliders",
    () => {
        const listeners = {};
        const opacityMenu = {
            open: true,
            contains(target) { return target === this; },
        };
        const dialog = {
            addEventListener() {},
            querySelectorAll() { return []; },
            querySelector(selector) {
                return selector === ".pixel-editor-alpha-menu" ?
                    opacityMenu : null;
            },
        };
        const scope = {
            Editor: {}, PixelImageDocument, AbortController,
            document: {
                addEventListener(event, callback) {
                    listeners[event] = callback;
                },
                getElementById() { return null; },
            },
            window: { addEventListener() {} },
        };
        vm.runInNewContext(editorSource, scope);
        const session = {
            dialog,
            canvas: { addEventListener() {} },
            model: new PixelImageDocument(2, 2),
        };
        scope.Editor.bindPixelEditor(session);
        listeners.pointerdown({ target: opacityMenu });
        assert.equal(opacityMenu.open, true);
        listeners.pointerdown({ target: {} });
        assert.equal(opacityMenu.open, false);
        session.actions.abort();
    });
