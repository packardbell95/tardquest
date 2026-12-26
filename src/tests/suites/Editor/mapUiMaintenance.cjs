"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");

function makeEditor(document) {
    const context = vm.createContext({
        document, console, structuredClone,
    });
    const filename = path.join(root, "scripts/editor/Editor.js");
    vm.runInContext(fs.readFileSync(filename, "utf8"), context);
    const Editor = vm.runInContext("Editor", context);
    return Object.create(Editor);
}

test("definition edits refresh a visible, inherited inventory", () => {
    const placement = { id: "placed-1", definitionId: "guard" };
    const world = { getEntityDefinitions: () => [] };
    const editor = makeEditor({
        getElementById: () => ({ hidden: false }),
    });
    editor.world = world;
    editor.getActiveDefinitionType = () => "entity";
    editor.setDefinition = definition => {
        world.definition = definition;
        return true;
    };
    editor.getMapEntityInspectorPlacementId = () => placement.id;
    editor.getMapEntityInspectorMap = () => ({
        getEntityPlacement: id => id === placement.id ? placement : null,
    });
    editor.refreshEntityDefinitionConsumers = () => {};
    editor.updateDefinitionList = () => {};
    editor.updateDefinitionEditor = () => {};
    let refreshed = null;
    editor.updateMapEntityInventoryInspector = value => {
        refreshed = value;
    };
    const definition = { id: "guard", inventory: { items: {} } };
    assert.equal(editor.saveDefinitionChange(definition, next => {
        next.inventory.items.potion = 5;
    }), true);
    assert.equal(world.definition.inventory.items.potion, 5);
    assert.equal(refreshed, placement);
});

test("new worlds choose the first entity definition for the brush", () => {
    const editor = makeEditor({
        querySelector: () => null,
    });
    editor.world = {
        getEntityDefinitions: () => [{ id: "goblin" }, {
            id: "orc",
        }],
    };
    editor.mapEditing = { entities: { selectedDefinitionId: null } };
    let rebuilt = 0;
    editor.setEntityBrushFromControls = () => {
        rebuilt++;
    };
    editor.renderEntityDefinitionPalette = () => {};
    editor.updateEntityBrushPartyControls = () => {};
    editor.refreshEntityDefinitionConsumers();
    assert.equal(editor.mapEditing.entities.selectedDefinitionId, "goblin");
    assert.equal(rebuilt, 1);
});

test("Entity layer is disabled without definitions", () => {
    const label = {
        dataset: {}, attributes: { title: "old native tooltip" },
        setAttribute(key, value) {
            this.attributes[key] = value;
        },
        removeAttribute(key) {
            delete this.attributes[key];
        },
    };
    const input = { disabled: false, closest: () => label };
    const editor = makeEditor({
        querySelector: () => input,
    });
    editor.world = { getEntityDefinitions: () => [] };
    editor.mapEditing = { layer: "terrain" };
    editor.setRadioControlValue = () => {};
    editor.updateMapEntityLayerAvailability();
    assert.equal(input.disabled, true);
    assert.equal(label.attributes.title, undefined);
    assert.match(label.dataset.tooltiphtml,
        /editor-map-tooltip-info-icon/);
    assert.match(label.dataset.tooltiphtml,
        /Create a Map Entity definition first/);
    assert.equal(editor.setMapEditingLayer("entities"), false);
    assert.equal(editor.mapEditing.layer, "terrain");
    editor.world.getEntityDefinitions = () => [{ id: "orc" }];
    editor.updateMapEntityLayerAvailability();
    assert.equal(input.disabled, false);
    assert.equal(label.attributes.title, undefined);
    assert.doesNotMatch(label.dataset.tooltiphtml,
        /editor-map-tooltip-info-icon/);
});

test("Entity brush footprint remains 1x1 without a selected draft", () => {
    const editor = makeEditor({});
    editor.mapEditing = { layer: "entities" };
    editor.getMapBrushFootprint = () => {
        throw new Error("radius must not be used for Entity brushes");
    };
    const footprint = editor.getMapBrushFootprintForBrush(4, 9, null);
    assert.equal(footprint.length, 1);
    assert.equal(footprint[0].x, 4);
    assert.equal(footprint[0].y, 9);
});

test("inventory buttons use singular titles", () => {
    const editor = makeEditor({});
    assert.equal(editor.getInventoryEntryLabel("items"), "Item");
    assert.equal(editor.getInventoryEntryLabel("weapons"), "Weapon");
    assert.equal(editor.getInventoryEntryLabel("armor"), "Armor");
    assert.equal(editor.getInventoryEntryLabel("rings"), "Ring");
});

test("global window blur dismisses even focused tooltip triggers", () => {
    const events = new Map();
    const trigger = { dataset: { tooltipid: "tip-1" } };
    const context = vm.createContext({
        console,
        window: {
            addEventListener: (name, callback) => events.set(name, callback),
        },
        document: {
            addEventListener: (name, callback) => events.set(name, callback),
            querySelectorAll: () => [trigger],
        },
        MutationObserver: class {
            observe() {}
        },
        Element: class {},
    });
    vm.runInContext(fs.readFileSync(
        path.join(root, "scripts/Tooltip.js"), "utf8"
    ), context);
    const Tooltip = vm.runInContext("Tooltip", context);
    const hidden = [];
    Tooltip._hideById = id => {
        hidden.push(id);
        Tooltip._openTooltipIds.delete(id);
    };
    Tooltip._openTooltipIds.add("tip-1");
    events.get("blur")();
    assert.equal(Tooltip._suppressRestoredFocus, true);
    assert.equal(Tooltip._dismissedTooltipIds.has("tip-1"), true);
    assert.deepEqual(hidden, ["tip-1"]);
    events.get("pointerdown")();
    assert.equal(Tooltip._suppressRestoredFocus, false);
});

test("opening a tooltip closes tooltips from other groups", () => {
    const events = new Map();
    class Element {
        constructor(id) {
            this.dataset = { tooltipid: id, tooltipgroupid: id };
            this.attributes = {};
        }
        getAttribute(name) {
            return this.attributes[name] ?? null;
        }
        setAttribute(name, value) {
            this.attributes[name] = value;
        }
    }
    const older = {
        removed: false,
        getAnimations: () => [],
        remove() {
            this.removed = true;
        },
    };
    const opened = {
        id: "new-tip",
        style: {},
        classList: { add() {} },
    };
    const context = vm.createContext({
        console, Element,
        setInterval: () => 1,
        clearInterval: () => {},
        window: {
            addEventListener: (name, callback) => events.set(name, callback),
        },
        document: {
            addEventListener: (name, callback) => events.set(name, callback),
            getElementById: id => id === "old-tip" ? older : null,
            querySelectorAll: () => [],
        },
        MutationObserver: class {
            observe() {}
        },
    });
    vm.runInContext(fs.readFileSync(
        path.join(root, "scripts/Tooltip.js"), "utf8"
    ), context);
    const Tooltip = vm.runInContext("Tooltip", context);
    Tooltip._isActive = () => true;
    Tooltip._getTooltip = () => opened;
    Tooltip._updateGroup = () => true;
    Tooltip._removeDescriptionReference = () => {};
    Tooltip._openTooltipIds.add("old-tip");
    Tooltip._show(new Element("new-tip"));
    assert.equal(older.removed, true);
    assert.equal(Tooltip._openTooltipIds.has("old-tip"), false);
    assert.equal(Tooltip._openTooltipIds.has("new-tip"), true);
});
