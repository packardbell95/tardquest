"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const projectRoot = path.resolve(__dirname, "../../..");

function loadWorld() {
    const context = vm.createContext({
        structuredClone,
        window: {},
        console,
    });
    for (const filename of [
        "scripts/engine/Scripting/BAStard.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Scripting/BAStardProgramCache.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
        "scripts/engine/Entities/Party/PartyMemberVoice.js",
        "scripts/engine/Entities/Party/PartyMemberMoves.js",
        "scripts/SpriteDefinitionSchema.js",
        "scripts/BattlePresentationSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
    ]) {
        vm.runInContext(
            fs.readFileSync(path.join(projectRoot, filename), "utf8"),
            context,
            { filename }
        );
    }
    return vm.runInContext("World", context);
}

function populate(World) {
    World.clear();
    const region = World.createRegion("Persuasion Test");
    World.createMap(region.id, "Conversation", 5, 5);
    assert.equal(World.setPersuasionQualityDefinition({
        id: "reassurance",
        name: "Legacy redundant name",
        description: "Calming intent.",
    }), true);
    assert.equal(World.setPersuasionQualityDefinition({
        id: "curiosity",
    }), true);
    assert.equal(World.setUtteranceDefinition({
        id: "grufta",
        displayText: "GRUFTA",
        qualities: { reassurance: 0.8, curiosity: 0.25 },
    }), true);
    assert.equal(World.setPartyMemberDefinition({
        id: "listener",
        persuasion: {
            disposition: { reassurance: 0.7, curiosity: -0.2 },
        },
    }), true);
}

test("World persuasion vocabulary and dispositions round-trip", () => {
    const World = loadWorld();
    populate(World);
    const data = World.toData();
    assert.equal(data.utteranceDefinitions.grufta.qualities.reassurance, 0.8);
    assert.equal(World.fromData(data), true);
    assert.equal("name" in data.persuasionQualityDefinitions.reassurance,
        false);
    assert.equal(World.getPersuasionQualityDefinition("reassurance").id,
        "reassurance");
    assert.equal(
        World.getPartyMemberDefinition("listener")
            .persuasion.disposition.curiosity,
        -0.2
    );
});

test("World rejects unknown persuasion qualities and nonfinite weights", () => {
    const World = loadWorld();
    World.clear();
    assert.equal(World.setPersuasionQualityDefinition({ id: "" }), false);
    assert.equal(World.setPersuasionQualityDefinition({
        id: "reassurance",
    }), true);
    assert.equal(World.setUtteranceDefinition({
        id: "unknown", displayText: "UNKNOWN",
        qualities: { missing: 0.5 },
    }), false);
    assert.equal(World.setPartyMemberDefinition({
        id: "listener",
        persuasion: { disposition: { reassurance: Infinity } },
    }), false);
});

test("quality renames and removals update dependent definitions", () => {
    const World = loadWorld();
    populate(World);
    assert.equal(World.renamePersuasionQualityDefinition(
        "reassurance", "comfort"
    ), true);
    assert.equal(World.getUtteranceDefinition("grufta").qualities.comfort, 0.8);
    assert.equal(
        World.getPartyMemberDefinition("listener")
            .persuasion.disposition.comfort,
        0.7
    );
    assert.equal(World.removePersuasionQualityDefinition("comfort"), true);
    assert.equal("comfort" in
        World.getUtteranceDefinition("grufta").qualities, false);
    assert.equal("comfort" in
        World.getPartyMemberDefinition("listener")
            .persuasion.disposition, false);
});

test("World rejects entity-owned and out-of-range persuasion weights", () => {
    const World = loadWorld();
    World.clear();
    assert.equal(World.setPersuasionQualityDefinition({
        id: "reassurance",
    }), true);
    assert.equal(World.setEntityDefinition({
        id: "listener",
        persuasion: { disposition: { reassurance: 0.5 } },
    }), false);
    for (const weight of [-1, 0, 1]) {
        assert.equal(World.setPartyMemberDefinition({
            id: `listener${weight}`,
            persuasion: { disposition: { reassurance: weight } },
        }), true);
    }
    assert.equal(World.setPartyMemberDefinition({
        id: "tooPositive",
        persuasion: { disposition: { reassurance: 1.01 } },
    }), false);
    assert.equal(World.setUtteranceDefinition({
        id: "tooNegative", displayText: "NO",
        qualities: { reassurance: -1.01 },
    }), false);
});
