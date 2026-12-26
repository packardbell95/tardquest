"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");

function setup() {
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
        "scripts/BattlePresentationSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
        "scripts/editor/Editor.js",
        "scripts/editor/SpriteEditorSupport.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    const { World, Editor } = vm.runInContext("({ World, Editor })", context);
    World.clear();
    Editor.world = World;
    Editor.updateDefinitionTypeControls = () => {};
    Editor.updateDefinitionList = () => {};
    Editor.updateDefinitionEditor = () => {};
    Editor.focusPrimaryDefinitionField = () => {};
    return { context, World, Editor };
}

test("Add creates valid selected definitions for every authored leaf", () => {
    const { World, Editor } = setup();
    for (const type of [
        "entity", "move", "statusEffect", "partyMember", "partyConfiguration", "item", "weapon",
        "armor", "ring",
        "vocabularyQuality", "utterance",
    ]) {
        const first = Editor.createNewDefinition(type);
        const second = Editor.createNewDefinition(type);
        assert.ok(first);
        assert.ok(second);
        assert.notEqual(first.id, second.id);
        assert.equal(Editor.definitionEditing.selectedIds[type], second.id);
        if (["item", "weapon", "armor", "ring"].includes(type)) {
            assert.equal(World.isInventoryDefinitionId(first.id), true);
        } else {
            assert.equal(World.isDefinitionId(first.id), true);
        }
    }
});

test("Duplicate copies authored data and applies type-safe identities", () => {
    const { World, Editor } = setup();
    Editor.selectDefinitionType("weapon");
    const source = Editor.createDefinitionDefaults("sword1", "Sword");
    source.description = "A well-balanced blade.";
    assert.equal(Editor.setDefinition(source), true);
    Editor.definitionEditing.selectedIds.weapon = source.id;

    const duplicate = Editor.duplicateCurrentDefinition();
    assert.ok(duplicate);
    assert.equal(duplicate.id, "sword1Copy");
    assert.equal(duplicate.name, "Sword Copy");
    assert.equal(duplicate.description, source.description);
    assert.equal(World.isInventoryDefinitionId(duplicate.id), true);
    assert.equal(World.getWeaponDefinition(source.id).name, "Sword");
    assert.equal(Editor.definitionEditing.selectedIds.weapon, duplicate.id);
});

test("Map Entity mutations refresh palette consumers and repair stale brushes",
    () => {
    const { context, World, Editor } = setup();
    context.document = {};
    let renders = 0;
    let brushUpdates = 0;
    Editor.renderEntityDefinitionPalette = () => renders++;
    Editor.setEntityBrushFromControls = () => brushUpdates++;

    const created = Editor.createNewDefinition("entity");
    assert.ok(created);
    assert.equal(renders, 1);

    Editor.mapEditing.entities.selectedDefinitionId = created.id;
    Editor.saveDefinitionChange(created, next => {
        next.name = "Renamed palette entry";
        next.tags = ["searchable"];
    });
    assert.equal(renders, 2);
    assert.equal(World.getEntityDefinition(created.id).name,
        "Renamed palette entry");

    assert.equal(World.removeEntityDefinition(created.id), true);
    Editor.refreshEntityDefinitionConsumers();
    assert.equal(Editor.mapEditing.entities.selectedDefinitionId, null);
    assert.equal(brushUpdates, 1);
});

test("Quality duplication does not create dependent weights", () => {
    const { World, Editor } = setup();
    Editor.selectDefinitionType("vocabularyQuality");
    assert.equal(World.setPersuasionQualityDefinition({
        id: "Reassurance", description: "Calming intent.",
    }), true);
    assert.equal(World.setUtteranceDefinition({
        id: "grufta", displayText: "GRUFTA",
        qualities: { Reassurance: 0.8 },
    }), true);
    Editor.definitionEditing.selectedIds.vocabularyQuality = "Reassurance";

    const duplicate = Editor.duplicateCurrentDefinition();
    assert.equal(duplicate.id, "Reassurance Copy");
    assert.equal(duplicate.description, "Calming intent.");
    assert.equal(
        World.getUtteranceDefinition("grufta").qualities[duplicate.id],
        undefined
    );
});

test("party-member definitions normalize voice and reject invalid properties",
    () => {
    const { World, Editor } = setup();
    Editor.selectDefinitionType("partyMember");
    const defaults = Editor.createDefinitionDefaults("speaker", "Speaker");
    assert.deepEqual(JSON.parse(JSON.stringify(defaults.voice)), {
        pitch: 48, speed: 45, mouth: 163, throat: 160,
    });
    assert.equal(World.setPartyMemberDefinition({
        id: "partial", voice: { pitch: 12 },
    }), true);
    assert.deepEqual(JSON.parse(JSON.stringify(
        World.getPartyMemberDefinition("partial").voice
    )), { pitch: 12, speed: 45, mouth: 163, throat: 160 });
    for (const voice of [
        { speed: 0 }, { pitch: 1.5 }, { throat: 256 }, { extra: 1 },
    ]) {
        assert.equal(World.setPartyMemberDefinition({
            id: `invalid_${Object.keys(voice)[0]}`,
            voice,
        }), false);
    }
    Editor.partyMemberVoicePreviewText = "Editor only";
    assert.equal(JSON.stringify(World.toData()).includes("Editor only"), false);
});

test("party-member voices round trip through World serialization", () => {
    const { World } = setup();
    const voice = { pitch: 0, speed: 255, mouth: 255, throat: 0 };
    assert.equal(World.setPartyMemberDefinition({
        id: "narrator", name: "Narrator", voice,
    }), true);
    const data = JSON.parse(JSON.stringify(World.toData()));
    World.clear();
    assert.equal(World.fromData(data), true);
    assert.deepEqual(JSON.parse(JSON.stringify(
        World.getPartyMemberDefinition("narrator").voice
    )), voice);
});

test("party-member voice controls persist values and preview current settings", () => {
    const { context, World, Editor } = setup();
    const elements = [];
    context.document = { createElement(tagName) {
        const node = {
            tagName, children: [], listeners: {}, className: "", id: "",
            classList: { add(...names) { node.className += names.join(" "); } },
            append(...children) { node.children.push(...children); },
            appendChild(child) { node.children.push(child); return child; },
            setAttribute(name, value) { (this.attributes ??= {})[name] = String(value); },
            addEventListener(name, listener) { this.listeners[name] = listener; },
            checkValidity() {
                const value = Number(this.value);
                return Number.isFinite(value) &&
                    (this.min === undefined || value >= Number(this.min)) &&
                    (this.max === undefined || value <= Number(this.max));
            },
            reportValidity() { this.reportedInvalid = true; },
        };
        elements.push(node);
        return node;
    } };
    const previews = [];
    context.SpeechSynthesizer = {
        preview: (...args) => previews.push(args),
        stop: () => previews.push(["stop"]),
    };
    Editor.selectDefinitionType("partyMember");
    const definition = Editor.createDefinitionDefaults("speaker", "Speaker");
    assert.equal(Editor.setDefinition(definition), true);
    const root = context.document.createElement("div");
    Editor.appendPartyMemberVoiceEditor(root, definition);
    const byId = id => elements.find(element => element.id === id);

    for (const [name, value] of Object.entries({
        Pitch: 100, Speed: 90, Mouth: 80, Throat: 70,
    })) {
        const input = byId(`partyMemberVoice${name}`);
        assert.equal(input.type, "range");
        input.value = String(value);
        input.listeners.input({ currentTarget: input });
        assert.equal(byId(`partyMemberVoice${name}Value`).value, String(value));
        input.listeners.change({ currentTarget: input });
    }
    assert.deepEqual(JSON.parse(JSON.stringify(
        World.getPartyMemberDefinition("speaker").voice
    )), { pitch: 100, speed: 90, mouth: 80, throat: 70 });
    assert.equal(World.getPartyMemberDefinition("speaker").name, "Speaker");

    const text = byId("partyMemberVoicePreviewText");
    text.value = "Testing voice";
    text.listeners.input({ currentTarget: text });
    byId("previewPartyMemberVoice").listeners.click();
    assert.deepEqual(JSON.parse(JSON.stringify(previews[0])), [
        "Testing voice", { pitch: 100, speed: 90, mouth: 80, throat: 70 },
    ]);
    byId("stopPartyMemberVoicePreview").listeners.click();
    assert.deepEqual(previews[1], ["stop"]);
    assert.equal(JSON.stringify(World.toData()).includes("Testing voice"), false);
});
