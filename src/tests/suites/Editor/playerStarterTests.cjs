"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const editorSource = fs.readFileSync(
    path.join(root, "scripts/editor/Editor.js"), "utf8"
);
const gameSource = fs.readFileSync(
    path.join(root, "game.html"), "utf8"
);

function createEditorHarness(existing = {}, playerId = null) {
    const definitions = structuredClone(existing);
    const world = {
        playerPartyMemberDefinitionId: playerId,
        getPartyMemberDefinitions() {
            return Object.values(definitions);
        },
        setPartyMemberDefinition(definition) {
            definitions[definition.id] = structuredClone(definition);
            return true;
        },
        removePartyMemberDefinition(id) {
            if (!definitions[id]) {
                return false;
            }
            delete definitions[id];
            if (this.playerPartyMemberDefinitionId === id) {
                this.playerPartyMemberDefinitionId = null;
            }
            return true;
        },
    };
    const context = vm.createContext({
        console,
        structuredClone,
        PartyMemberVoice: { normalize: () => ({ pitch: 48 }) },
        ObjectScripts: { create: () => ({ common: "", events: {} }) },
    });
    vm.runInContext(editorSource + "\nthis.editor = Editor;", context);
    context.editor.world = world;
    return { editor: context.editor, world, definitions };
}

test("new-world template creates an editable, assigned player", () => {
    const { editor, world, definitions } = createEditorHarness();
    assert.equal(editor.initializeNewWorldPlayerDefinition(), true);
    assert.equal(world.playerPartyMemberDefinitionId, "player");
    assert.deepEqual(Object.keys(definitions), ["player"]);
    const player = definitions.player;
    assert.equal(player.name, "Player");
    assert.equal(player.baseStats.level, 1);
    assert.equal(player.baseStats.maxHp, 10);
    assert.equal(player.baseStats.strength, 0);
    assert.deepEqual(player.voice, { pitch: 48 });
    assert.deepEqual(player.scripts.events, {});
    assert.equal(editor.initializeNewWorldPlayerDefinition(), false);
    assert.deepEqual(Object.keys(definitions), ["player"]);

    // Authors can remove or replace the assigned player like any other member.
    assert.equal(world.removePartyMemberDefinition("player"), true);
    assert.equal(world.playerPartyMemberDefinitionId, null);
    assert.deepEqual(Object.keys(definitions), []);
});

test("template does not modify existing authored party members", () => {
    const existing = { hero: { id: "hero", name: "Hero" } };
    const { editor, world, definitions } = createEditorHarness(existing, "hero");
    assert.equal(editor.initializeNewWorldPlayerDefinition(), false);
    assert.equal(world.playerPartyMemberDefinitionId, "hero");
    assert.deepEqual(definitions, existing);

    const unset = createEditorHarness(existing);
    assert.equal(unset.editor.initializeNewWorldPlayerDefinition(), false);
    assert.equal(unset.world.playerPartyMemberDefinitionId, null);
    assert.deepEqual(unset.definitions, existing);
});

test("the game no longer opens character allocation during startup", () => {
    const startupSection = gameSource.slice(
        gameSource.indexOf("        function trySkipPreload()"),
        gameSource.indexOf("        const gambleFrames = [")
    );
    assert.doesNotMatch(startupSection, /openStatAllocation\s*\(/);
    assert.doesNotMatch(startupSection, /autoDicerollEnabled/);
    assert.match(gameSource, /function startLevelUpAllocation\s*\(/);
    assert.match(gameSource, /SystemMenus\.openStatAllocation\(\)/);
});
