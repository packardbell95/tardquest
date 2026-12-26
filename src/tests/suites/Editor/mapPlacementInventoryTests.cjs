"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");

function createFakeElement(tagName = "div") {
    const element = {
        tagName: tagName.toUpperCase(),
        children: [],
        attributes: {},
        dataset: {},
        listeners: {},
        value: "",
        disabled: false,
        checked: false,
        _text: "",
        append(...children) {
            for (const child of children) {
                this.children.push(child);
                if (this.tagName === "SELECT" && ! this.value &&
                    child.value) {
                    this.value = child.value;
                }
            }
        },
        appendChild(child) {
            this.append(child);
            return child;
        },
        replaceChildren(...children) {
            this.children = [];
            this._text = "";
            this.append(...children);
        },
        set textContent(value) {
            this.replaceChildren();
            this._text = String(value);
        },
        get textContent() {
            return this._text + this.children.map(child =>
                child.textContent).join("");
        },
        get valueAsNumber() {
            return this.value === "" ? NaN : Number(this.value);
        },
        setAttribute(key, value) {
            this.attributes[key] = String(value);
        },
        addEventListener(type, listener) {
            this.listeners[type] = listener;
        },
        trigger(type) {
            this.listeners[type]?.({ currentTarget: this });
        },
        reportValidity() {
            return false;
        },
    };
    return element;
}

function findNode(parent, predicate) {
    if (predicate(parent)) {
        return parent;
    }
    for (const child of parent.children) {
        const found = findNode(child, predicate);
        if (found) {
            return found;
        }
    }
    return null;
}

function createEditorFixture() {
    const inventory = createFakeElement("div");
    const controls = [createFakeElement("div"),
        createFakeElement("div"), createFakeElement("div")];
    for (let i = 0; i < controls.length; i++) {
        controls[i].hasAttribute = name =>
            name === "data-map-lighting-fog-brush-controls" && i === 2;
        controls[i].querySelectorAll = () => [createFakeElement("input")];
    }
    const document = {
        getElementById: id => id === "mapEntityInventory" ?
            inventory : null,
        querySelectorAll: selector => selector ===
            "[data-map-brush-controls]" ? controls : [],
        createElement: createFakeElement,
        createTextNode: text => {
            const node = createFakeElement("text");
            node.textContent = text;
            return node;
        },
    };
    const context = vm.createContext({
        document, console, structuredClone,
        BAStardProgramCache: class {},
        Option: class {
            constructor(label, value) {
                this.textContent = label;
                this.value = value;
                this.children = [];
            }
        },
    });
    for (const script of [
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
        "scripts/editor/Editor.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, script), "utf8"),
            context, { filename: script });
    }
    const worldPrototype = vm.runInContext("World", context);
    const editorPrototype = vm.runInContext("Editor", context);
    const variants = [{
        id: "first",
        inventory: {
            bitcoins: 12, items: { potion: 3 }, weapons: {},
            armor: {}, rings: {},
        },
    }, {
        id: "second",
        inventory: {
            bitcoins: 18, items: { potion: 5 }, weapons: {},
            armor: {}, rings: {},
        },
    }];
    const entityDefinition = {
        id: "monster", partyConfigurationId: "party",
        inventory: {
            bitcoins: 2, items: { potion: 1 },
            weapons: { sword: 1 },
        },
    };
    const placement = {
        id: "monster_1", definitionId: "monster",
        partyVariantId: "first", properties: {},
    };
    const gameMap = {
        getEntityPlacement: id => id === placement.id ? placement : null,
        updateEntityPlacement(id, update) {
            if (id !== placement.id) {
                return false;
            }
            placement.properties = structuredClone(update.properties);
            return true;
        },
    };
    const world = Object.create(worldPrototype);
    world.getEntityDefinition = id => id === entityDefinition.id ?
        entityDefinition : null;
    world.getPartyConfigurationDefinition = id => id === "party" ?
        { id, variants } : null;
    world.getItemDefinitions = () => [{ id: "potion", name: "Potion" }];
    world.getWeaponDefinitions = () => [{ id: "sword", name: "Sword" }];
    world.getArmorDefinitions = () => [];
    world.getRingDefinitions = () => [];
    const editor = Object.create(editorPrototype);
    editor.world = world;
    editor.getCurrentMap = () => gameMap;
    editor.mapEditing = {
        layer: "entities", tool: "brush",
        brushSettings: { shape: "square", radius: 3 },
    };
    editor.updateMapRegionControls = () => {};
    editor.refreshMapBrushPreview = () => {};
    return { editor, world, placement, inventory, controls };
}

function category(container, id) {
    return container.children.find(child =>
        child.dataset.inventoryCategory === id);
}

function overrideCheckbox(section) {
    return findNode(section, node => node.tagName === "INPUT" &&
        node.type === "checkbox");
}

test("placement inventory inherits variant and overrides each category", () => {
    const { editor, world, placement, inventory } = createEditorFixture();
    editor.mapEditing.tool = "select";
    editor.updateMapEntityInventoryInspector(placement);
    assert.equal(world.resolveEffectiveEntityInventory(placement).bitcoins, 12);
    assert.equal(category(inventory, "bitcoins").children.at(-1).disabled,
        true);
    assert.equal(overrideCheckbox(category(inventory, "items")).checked,
        false);
    assert.match(category(inventory, "items").textContent, /Potion/);

    let items = category(inventory, "items");
    const toggle = overrideCheckbox(items);
    toggle.checked = true;
    toggle.trigger("change");
    assert.deepEqual(placement.properties.inventory.items, { potion: 3 });
    items = category(inventory, "items");
    const quantity = findNode(items, node => node.tagName === "INPUT" &&
        node.attributes["aria-label"] === "Items potion");
    quantity.value = "6";
    quantity.trigger("change");
    assert.equal(placement.properties.inventory.items.potion, 6);

    items = category(inventory, "items");
    const remove = findNode(items, node => node.tagName === "BUTTON" &&
        node.attributes["aria-label"] === "Remove Item potion");
    remove.trigger("click");
    assert.deepEqual(placement.properties.inventory.items, {});
    assert.deepEqual(world.resolveEffectiveEntityInventory(placement).items, {});
    assert.match(category(inventory, "items").textContent,
        /No items assigned/);

    items = category(inventory, "items");
    overrideCheckbox(items).checked = false;
    overrideCheckbox(items).trigger("change");
    assert.equal(placement.properties.inventory, undefined);
    assert.equal(world.resolveEffectiveEntityInventory(placement).items.potion,
        3);

    const bitcoinToggle = overrideCheckbox(category(inventory, "bitcoins"));
    bitcoinToggle.checked = true;
    bitcoinToggle.trigger("change");
    assert.equal(placement.properties.inventory.bitcoins, 12);
    const bitcoinValue = category(inventory, "bitcoins").children.at(-1);
    bitcoinValue.value = "0";
    bitcoinValue.trigger("change");
    assert.equal(placement.properties.inventory.bitcoins, 0);
    placement.partyVariantId = "second";
    assert.equal(world.resolveEffectiveEntityInventory(placement).bitcoins, 0);
    assert.equal(world.resolveEffectiveEntityInventory(placement).items.potion,
        5);
    assert.equal(world.resolveEffectiveEntityInventory(placement, {
        includePlacementOverrides: false,
    }).bitcoins, 18);
});

test("empty category overrides survive and prevent inherited equipment", () => {
    const { editor, world, placement, inventory } = createEditorFixture();
    editor.mapEditing.tool = "select";
    placement.partyConfigurationId = null;
    editor.updateMapEntityInventoryInspector(placement);
    assert.equal(world.resolveEffectiveEntityInventory(placement)
        .weapons.sword, 1);
    const weaponToggle = overrideCheckbox(category(inventory, "weapons"));
    weaponToggle.checked = true;
    weaponToggle.trigger("change");
    const remove = findNode(category(inventory, "weapons"), node =>
        node.tagName === "BUTTON" && node.textContent === "×");
    remove.trigger("click");
    assert.deepEqual(placement.properties.inventory.weapons, {});
    assert.deepEqual(world.resolveEffectiveEntityInventory(placement).weapons,
        {});
    assert.equal(world.resolveEffectiveEntityInventory(placement).bitcoins, 2);
});

test("entity stamping hides its footprint controls without changing eraser", () => {
    const { editor, controls } = createEditorFixture();
    editor.updateMapBrushControls();
    assert.equal(controls.every(control => control.hidden), true);
    assert.equal(editor.adjustMapBrushRadius(1), false);
    assert.equal(editor.setMapBrushShape("circle"), false);
    assert.equal(editor.mapEditing.brushSettings.radius, 3);
    assert.equal(editor.mapEditing.brushSettings.shape, "square");

    editor.mapEditing.tool = "eraser";
    editor.updateMapBrushControls();
    assert.equal(controls[0].hidden, false);
    assert.equal(controls[1].hidden, false);
    assert.equal(controls[2].hidden, true);
    editor.mapEditing.layer = "lighting";
    editor.mapEditing.tool = "brush";
    editor.updateMapBrushControls();
    assert.equal(controls.every(control => ! control.hidden), true);
});

test("exhausted inventory categories hide the entire Add group", () => {
    const { editor, placement, inventory } = createEditorFixture();
    editor.mapEditing.tool = "select";
    placement.properties.inventory = { items: { potion: 1 } };
    editor.updateMapEntityInventoryInspector(placement);
    const items = category(inventory, "items");
    const add = findNode(items, node =>
        node.className === "map-entity-inventory-add");
    assert.equal(add, null);
    assert.equal(findNode(items, node =>
        node.attributes?.["aria-label"] === "Items potion") !== null,
        true);
});
