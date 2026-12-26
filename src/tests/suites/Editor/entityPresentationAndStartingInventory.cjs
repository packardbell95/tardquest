"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const BAStard = require(
    "../../../scripts/engine/Scripting/BAStard.js"
);

function makeElement(tag = "div") {
    return {
        tagName: tag.toUpperCase(), children: [], dataset: {},
        attributes: {}, style: {}, listeners: {}, value: "", scrollTop: 0,
        append(...nodes) {
            this.children.push(...nodes);
            if (this.tagName === "SELECT" && ! this.value) {
                this.value = nodes[0]?.value ?? "";
            }
        },
        appendChild(node) {
            this.append(node);
            return node;
        },
        replaceChildren(...nodes) {
            this.children = [];
            this.append(...nodes);
        },
        setAttribute(name, value) {
            this.attributes[name] = String(value);
        },
        removeAttribute(name) {
            delete this.attributes[name];
        },
        addEventListener(name, callback) {
            this.listeners[name] = callback;
        },
        trigger(name, extra = {}) {
            return this.listeners[name]?.({ currentTarget: this, ...extra });
        },
        get valueAsNumber() {
            return this.value === "" ? NaN : Number(this.value);
        },
        reportValidity() {
            return false;
        },
    };
}

function findNode(rootNode, predicate) {
    if (predicate(rootNode)) {
        return rootNode;
    }
    for (const node of rootNode.children ?? []) {
        const match = findNode(node, predicate);
        if (match) {
            return match;
        }
    }
    return null;
}

function fixture() {
    const nodes = new Map();
    const document = {
        createElement: makeElement,
        getElementById: id => nodes.get(id) ?? null,
        querySelector: () => null,
    };
    const context = vm.createContext({
        console, BAStard, document, structuredClone,
        Option: class {
            constructor(label, value) {
                this.textContent = label;
                this.value = value;
            }
        },
    });
    for (const filename of [
        "scripts/editor/BAStardScriptSectionWorkspace.js",
        "scripts/editor/Editor.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename),
            "utf8"), context, { filename });
    }
    const Editor = vm.runInContext("Editor", context);
    const Workspace = vm.runInContext(
        "BAStardScriptSectionWorkspace", context);
    return { editor: Object.create(Editor), Workspace, nodes };
}

function scriptSources(instance, definition, view = "instance") {
    const { Workspace } = fixture();
    const section = { label: "Movement Blocked", diagnostics: [] };
    const option = { textContent: "" };
    const workspace = Object.create(Workspace.prototype);
    workspace.options = { entityInstanceIndicators: true };
    workspace.sections = new Map([["blocked", section]]);
    workspace.sectionOptions = new Map([["blocked", option]]);
    workspace.current = "blocked";
    workspace.view = view;
    workspace.input = { value: view === "default"
        ? definition : instance };
    workspace.defaultSource = () => definition;
    workspace.read = () => instance;
    workspace.updateSectionOptionLabels();
    return option.textContent;
}

test("instance section indicators use two dots in tab order", () => {
    assert.equal(scriptSources("", ""), "◦◦ Movement Blocked");
    assert.equal(scriptSources("say 1", ""), "•◦ Movement Blocked");
    assert.equal(scriptSources("", "say 2"), "◦• Movement Blocked");
    assert.equal(scriptSources("say 1", "say 2"),
        "•• Movement Blocked");
    assert.equal(scriptSources("# a comment", "# another"),
        "◦◦ Movement Blocked");
    assert.equal(scriptSources("", "say 2", "default"),
        "◦• Movement Blocked");
});

test("definition tabs are hidden when there is no inherited code", () => {
    const { Workspace } = fixture();
    const instance = Object.create(Workspace.prototype);
    instance.sections = new Map([["blocked", {}], ["touch", {}]]);
    instance.current = "blocked";
    instance.view = "default";
    instance.viewControls = { hidden: false };
    instance.instanceButton = { setAttribute() {} };
    instance.defaultButton = { setAttribute() {} };
    instance.input = {};
    instance.editor = {
        options: { autocomplete: true },
        setAutocomplete() {}, help: { textContent: "" },
    };
    instance.defaultSource = () => "# comment only";
    instance.updateDefaultControls();
    assert.equal(instance.viewControls.hidden, true);
    assert.equal(instance.view, "instance");
    instance.defaultSource = name => name === "touch"
        ? 'say "Hello"' : "";
    instance.updateDefaultControls();
    assert.equal(instance.viewControls.hidden, true);
    instance.current = "touch";
    instance.updateDefaultControls();
    assert.equal(instance.viewControls.hidden, false);
});

test("entity list previews use minimap characters and colors, no dots", () => {
    const { editor, nodes } = fixture();
    for (const id of ["definitionList", "definitionSearch",
        "entityDefinitionList"]) {
        nodes.set(id, makeElement(id === "definitionList" ?
            "select" : "div"));
    }
    nodes.get("definitionSearch").value = "";
    nodes.get("entityDefinitionList").scrollTop = 45;
    const definitions = [{
        id: "guard", name: "Guard", mapCharacter: "G", tags: [],
        minimap: { marker: { foreground: "#ff00ff",
            background: "#112233" } },
        scripts: { events: { touch: { source: 'say "boo"' } } },
    }];
    editor.definitionEditing = { selectedIds: { entity: "guard" } };
    editor.world = { getEntityDefinitions: () => definitions };
    editor.getActiveDefinitionType = () => "entity";
    editor.getDefinitionTypePluralLabel = () => "Map Entities";
    editor.getDefinitionDisplayName = item => item.name;
    editor.getDefinitionsForCurrentType = () => definitions;
    editor.updateWorldControls = () => {};
    editor.getSelectedDefinition = () => definitions[0];
    editor.updateDefinitionList();
    const $native = nodes.get("definitionList");
    const $list = nodes.get("entityDefinitionList");
    assert.equal($native.hidden, true);
    assert.equal($native.children[0].textContent, "Guard (guard)");
    assert.equal($list.scrollTop, 45);
    const $row = $list.children[0];
    assert.equal($row.dataset.definitionId, "guard");
    assert.equal($row.attributes["aria-selected"], "true");
    const $glyph = $row.children[0];
    assert.equal($glyph.textContent, "G");
    assert.equal($glyph.style.color, "#ff00ff");
    assert.equal($glyph.style.backgroundColor, "#112233");
});

test("Starting Inventory adds, edits, removes and exhausts definitions", () => {
    const { editor } = fixture();
    const definition = { id: "monster", inventory: {
        bitcoins: 0, items: {}, weapons: {}, armor: {}, rings: {},
    } };
    const world = {
        getItemDefinitions: () => [{ id: "potion", name: "Potion" }],
        getWeaponDefinitions: () => [],
        getArmorDefinitions: () => [],
        getRingDefinitions: () => [],
    };
    editor.world = world;
    const saves = [];
    editor.saveDefinitionChange = (current, change) => {
        const next = structuredClone(current);
        change(next);
        definition.inventory = next.inventory;
        saves.push(structuredClone(next.inventory));
        return true;
    };
    editor.createDefinitionControl = (label, input) => {
        const wrapper = makeElement();
        wrapper.append(input);
        return wrapper;
    };
    const render = () => {
        const host = makeElement();
        editor.appendEntityStartingItemsEditor(host, definition);
        return host;
    };
    let rendered = render();
    const addButton = findNode(rendered, node => node.tagName ===
        "BUTTON" && node.textContent === "+");
    const addQuantity = findNode(rendered, node => node.attributes?.[
        "aria-label"] === "New Items quantity");
    assert.equal(addQuantity.min, "1");
    assert.equal(addButton.title, "Add Item");
    addQuantity.value = "0";
    addButton.trigger("click");
    assert.equal(saves.length, 0);
    addQuantity.value = "2";
    addButton.trigger("click");
    assert.equal(definition.inventory.items.potion, 2);

    rendered = render();
    assert.equal(findNode(rendered, node => node.tagName === "BUTTON" &&
        node.textContent === "+"), null);
    const existing = findNode(rendered, node =>
        node.dataset?.startingInventoryId === "potion");
    assert.equal(existing.min, "1");
    existing.value = "0";
    existing.trigger("change");
    assert.equal(definition.inventory.items.potion, 2);
    existing.value = "3";
    existing.trigger("change");
    assert.equal(definition.inventory.items.potion, 3);
    const remove = findNode(rendered, node => node.tagName ===
        "BUTTON" && node.textContent === "×");
    assert.equal(remove.title, "Remove Item");
    remove.trigger("click");
    assert.equal(Object.hasOwn(definition.inventory.items, "potion"), false);
    assert.ok(findNode(render(), node => node.tagName === "BUTTON" &&
        node.textContent === "+"));
});

test("entity picker is brush-only, not select, eraser or eyedropper", () => {
    const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
    assert.match(html, /class="entity-controls"\s+data-map-layer-controls="entities"\s+data-map-brush-only-layer-controls/);
});
