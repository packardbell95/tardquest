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

function createEditor(document) {
    const context = vm.createContext({
        document,
        console,
        structuredClone,
    });
    vm.runInContext(source("scripts/editor/Editor.js"), context);
    return Object.create(vm.runInContext("Editor", context));
}

test("map controls expose paired colors and the compass dial", () => {
    const markup = source("editor.html");
    for (const control of ["lightingColor", "fogColor", "particleColor"]) {
        assert.match(markup, new RegExp(`id="${control}Hex"`));
        assert.match(markup, new RegExp(`id="${control}" type="color"`));
    }
    assert.match(markup, /<direction-dial id="particleDirectionDial"/);
    assert.match(markup, /id="particleHorizontalDirection"\s+type="number"/);
    assert.match(markup, /id="mapBackgroundPreview"/);
    assert.match(markup, /id="mapBackgroundPicker"/);
});

test("direction dial points north at zero and east at 90 degrees", () => {
    let constructor;
    const fakeNeedle = {
        attributes: {},
        setAttribute(key, value) {
            this.attributes[key] = value;
        },
    };
    class FakeElement {
        constructor() {
            this.attributes = new Map();
            this.handlers = new Map();
        }
        attachShadow() {
            this.shadowRoot = {
                querySelector: () => fakeNeedle,
                innerHTML: "",
            };
            return this.shadowRoot;
        }
        addEventListener(name, handler) {
            this.handlers.set(name, handler);
        }
        setAttribute(name, value) {
            this.attributes.set(name, String(value));
        }
        getAttribute(name) {
            return this.attributes.get(name) ?? null;
        }
        hasAttribute(name) {
            return this.attributes.has(name);
        }
    }
    vm.runInNewContext(
        source("scripts/custom-elements/direction-dial.js"),
        {
            HTMLElement: FakeElement,
            customElements: {
                define(name, dial) {
                    assert.equal(name, "direction-dial");
                    constructor = dial;
                },
            },
        }
    );
    const dial = new constructor();
    dial.value = 0;
    dial.updateNeedle();
    assert.equal(fakeNeedle.attributes.x2, "32");
    assert.equal(fakeNeedle.attributes.y2, "13");
    dial.value = 90;
    dial.updateNeedle();
    assert.ok(Number(fakeNeedle.attributes.x2) > 50);
    assert.ok(Math.abs(Number(fakeNeedle.attributes.y2) - 32) < 0.01);
    dial.value = -90;
    assert.equal(dial.value, 270);
    dial.value = 360;
    assert.equal(dial.value, 0);
});

test("waypoint layer hides the selection count without clearing the mask", () => {
    const status = { hidden: false };
    const separator = { hidden: false };
    const elements = {
        mapRegionSelectionCount: status,
        editorStatusSelectionSeparator: separator,
    };
    const editor = createEditor({
        getElementById: id => elements[id] ?? null,
    });
    editor.mapEditing = { layer: "waypoints" };
    editor.mapRegionSelection = {
        width: 2,
        height: 2,
        count: 2,
        mask: new Uint8Array([1, 0, 0, 1]),
    };
    editor.mapSelectionContentsScope = "all";
    editor.updateMapSelectionContentsControls = () => {};
    editor.updateMapRegionControls = () => {};
    editor.updateMapRegionSelectionStatus();
    assert.equal(status.hidden, true);
    assert.equal(separator.hidden, true);
    assert.equal(editor.mapRegionSelection.count, 2);
    editor.mapEditing.layer = "terrain";
    editor.updateMapRegionSelectionStatus();
    assert.equal(status.hidden, false);
    assert.equal(separator.hidden, false);
});

test("background previews resolve built-in and world image sources", () => {
    const elements = {
        mapBackgroundPreview: { disabled: true, title: "" },
        mapBackgroundPreviewImage: {
            hidden: true,
            src: "",
            alt: "",
            removeAttribute(name) {
                if (name === "src") this.src = "";
            },
        },
        mapBackgroundPreviewEmpty: { hidden: false, textContent: "" },
    };
    const document = {
        getElementById: id => elements[id] ?? null,
    };
    const editor = createEditor(document);
    const context = vm.createContext({
        Editor: editor,
        GameMap: { defaultBackgroundId: "default" },
        document,
        console,
    });
    vm.runInContext(source("scripts/editor/BackgroundRepository.js"),
        context);
    const customBackground = {
        id: "forest",
        name: "Forest",
        src: "data:image/png;base64,AAAA",
    };
    editor.world = { getBackgroundDefinitions: () => [customBackground] };
    const gameMap = { backgroundId: "forest" };
    editor.getCurrentMap = () => gameMap;
    editor.updateMapBackgroundPreview();
    assert.equal(elements.mapBackgroundPreview.disabled, false);
    assert.equal(elements.mapBackgroundPreviewImage.src,
        customBackground.src);
    assert.equal(elements.mapBackgroundPreviewImage.hidden, false);
    gameMap.backgroundId = "missing";
    editor.updateMapBackgroundPreview();
    assert.equal(elements.mapBackgroundPreviewImage.hidden, true);
    assert.equal(elements.mapBackgroundPreviewEmpty.hidden, false);
});

test("route stop controls remain accessible and deletion selects a neighbor", () => {
    const sourceText = source("scripts/editor/EditorSpatialResources.js");
    assert.match(sourceText, /\[\["▴", -1\], \["▾", 1\], \["×", 0\]\]/);
    assert.match(sourceText, /control\.classList\.add\("route-stop-remove"\)/);
    assert.match(sourceText, /window\.confirm\(confirmation\)/);
    assert.match(sourceText, /Remove stop \$\{index \+ 1\}/);
    assert.match(sourceText, /next\.waypoints\[Math\.max\(0, deletedIndex - 1\)\]/);
});

test("background picker selects on click and closes on double-click", () => {
    class Node {
        constructor() {
            this.children = [];
            this.handlers = new Map();
            this.attributes = {};
            this.dataset = {};
        }
        append(...children) {
            this.children.push(...children);
        }
        appendChild(child) {
            this.children.push(child);
            return child;
        }
        replaceChildren(...children) {
            this.children = children;
        }
        addEventListener(name, handler) {
            this.handlers.set(name, handler);
        }
        setAttribute(name, value) {
            this.attributes[name] = value;
        }
        click(detail = 1) {
            this.handlers.get("click")?.({ detail });
        }
        doubleClick() {
            this.handlers.get("click")?.({ detail: 2 });
            this.handlers.get("dblclick")?.({
                ctrlKey: false,
                metaKey: false,
                shiftKey: false,
            });
        }
    }
    const list = new Node();
    const dialog = new Node();
    const selector = new Node();
    let changeCount = 0;
    dialog.showModal = () => dialog.open = true;
    dialog.close = () => dialog.open = false;
    selector.dispatchEvent = event => {
        assert.equal(event.type, "change");
        gameMap.backgroundId = selector.value;
        changeCount++;
    };
    const elements = {
        mapBackgroundPicker: dialog,
        mapBackgroundPickerList: list,
        mapBackground: selector,
    };
    const document = {
        getElementById: id => elements[id] ?? null,
        createElement: () => new Node(),
    };
    const editor = createEditor(document);
    const context = vm.createContext({
        Editor: editor,
        GameMap: { defaultBackgroundId: "default" },
        document,
        console,
        Event,
    });
    vm.runInContext(source("scripts/editor/BackgroundRepository.js"),
        context);
    editor.world = { getBackgroundDefinitions: () => [
        { id: "forest", name: "Forest", src: "forest.png" },
    ] };
    const gameMap = { backgroundId: "default" };
    editor.getCurrentMap = () => gameMap;
    editor.openMapBackgroundPicker();
    assert.equal(dialog.open, true);
    assert.equal(list.children.length, 2);
    list.children[1].click();
    assert.equal(selector.value, "forest");
    assert.equal(gameMap.backgroundId, "forest");
    assert.equal(changeCount, 1);
    assert.equal(dialog.open, true);
    assert.equal(list.children[1].attributes["aria-pressed"], "true");
    assert.equal(list.children[0].attributes["aria-pressed"], "false");

    list.children[0].click(0);
    assert.equal(gameMap.backgroundId, "default");
    assert.equal(dialog.open, true);
    assert.equal(list.children[0].attributes["aria-pressed"], "true");

    list.children[1].doubleClick();
    assert.equal(gameMap.backgroundId, "forest");
    assert.equal(dialog.open, false);
    assert.equal(changeCount, 3);
});
