"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "../../..");

function makeEditor() {
    const context = vm.createContext({ console, structuredClone });
    for (const filename of [
        "scripts/engine/Scripting/BAStard.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Scripting/BAStardProgramCache.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
        "scripts/engine/Entities/Party/PartyMemberVoice.js",
        "scripts/engine/Entities/Party/PartyMemberMoves.js",
        "scripts/engine/StatusEffectDefinitions.js",
        "scripts/SpriteDefinitionSchema.js",
        "scripts/QuestDefinitionSchema.js",
        "scripts/BattlePresentationSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
        "scripts/editor/Editor.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename),
            "utf8"), context, { filename });
    }
    const { World, Editor } = vm.runInContext("({ World, Editor })", context);
    World.clear();
    Editor.world = World;
    Editor.updateDefinitionTypeControls = () => {};
    Editor.updateDefinitionList = () => {};
    Editor.updateDefinitionEditor = () => {};
    Editor.focusPrimaryDefinitionField = () => {};
    return { World, Editor, context };
}

test("Definitions > Quests uses the normal definition lifecycle", () => {
    const { World, Editor } = makeEditor();
    assert.equal(Editor.selectDefinitionType("quest"), true);
    assert.equal(Editor.definitionEditing.group, "quests");
    const first = Editor.createNewDefinition();
    const second = Editor.duplicateCurrentDefinition();
    assert.ok(first);
    assert.ok(second);
    assert.equal(second.title, "New Quest Copy");
    assert.equal(Editor.getDefinitionDisplayName(second), "New Quest Copy");
    assert.equal(World.getQuestDefinitions().length, 2);
    assert.equal(Editor.renameDefinition(second.id, "another-quest"), true);
    assert.equal(World.getQuestDefinition("another-quest").id,
        "another-quest");
    assert.equal(Editor.removeDefinition(first.id), true);
    assert.equal(World.getQuestDefinitions().length, 1);
});

test("quest editor navigation and scripts are present", () => {
    const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
    const editor = fs.readFileSync(path.join(root,
        "scripts/editor/Editor.js"), "utf8");
    assert.match(html, /data-definition-group-button="quests"/);
    assert.match(html, /name="definition-type"\s+value="quest"/);
    assert.match(editor, /appendQuestDefinitionEditor\(\$editor, definition\)/);
    assert.match(editor, /Start runs when accepted/);
});

test("quest detail panel edits description and adds typed properties", () => {
    const { World, Editor, context } = makeEditor();
    assert.equal(Editor.selectDefinitionType("quest"), true);
    const definition = Editor.createNewDefinition();
    const makeElement = tag => ({
        tagName: tag.toUpperCase(),
        children: [],
        listeners: {},
        value: "",
        className: "",
        append(...children) { this.children.push(...children); },
        appendChild(child) { this.children.push(child); },
        add(option) {
            this.children.push(option);
            if (!this.value) {
                this.value = option.value;
            }
        },
        setAttribute(name, value) { this[name] = value; },
        addEventListener(type, handler) { this.listeners[type] = handler; },
    });
    context.document = { createElement: makeElement };
    context.Option = class {
        constructor(label, value) {
            this.textContent = label;
            this.value = value;
        }
    };
    const host = makeElement("div");
    Editor.appendQuestDefinitionEditor(host, definition);
    const description = host.children[0].children[1];
    description.value = "Find twenty moles in the field.";
    description.listeners.change();
    assert.equal(World.getQuestDefinition(definition.id).description,
        "Find twenty moles in the field.");
    const properties = host.children[1];
    const addButton = properties.children.at(-1);
    addButton.listeners.click();
    assert.equal(World.getQuestDefinition(definition.id)
        .initialProperties["property-1"], 0);
    const scripts = host.children[2];
    assert.equal(scripts.children.length, 6);
});
