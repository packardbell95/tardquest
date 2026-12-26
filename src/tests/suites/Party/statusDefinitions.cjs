"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const Definitions = require("../../../scripts/engine/StatusEffectDefinitions.js");
function worldFixture() {
    const context = vm.createContext({ structuredClone, console: { log() {}, warn() {}, error() {} } });
    for (const file of ["engine/Scripting/BAStard.js", "engine/Scripting/ObjectScripts.js", "engine/Scripting/BAStardProgramCache.js", "CorridorTagger.js", "EntityMovementPlanner.js", "Map.js", "engine/Entities/Party/PartyMemberVoice.js", "engine/Entities/Party/PartyMemberMoves.js", "engine/StatusEffectDefinitions.js", "SpriteDefinitionSchema.js", "BattlePresentationSchema.js", "engine/Battle/BattleAccuracy.js", "World.js"])
        vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../../../scripts", file), "utf8"), context);
    const world = vm.runInContext("World", context); world.clear();
    const region = world.createRegion("Statuses"); world.createMap(region.id, "Arena", 5, 5);
    return { world, context };
}
const plain = value => JSON.parse(JSON.stringify(value));
test("D1 Status Effect definitions and World caps round-trip atomically without version changes", () => {
    const { world } = worldFixture();
    assert.equal(world.setStatusEffectDefinition({ id: "boost", maxStacks: 3, reapply: "stackRefresh", duration: { timeUnits: 3 }, modifiers: [{ kind: "core", stat: "strength", operation: "multiply", value: 1.1 }] }), true);
    assert.equal(world.setStatusRules({ coreStatCaps: { strength: { multiplierMax: 5, zeroMaximum: 10 } } }), true);
    const data = plain(world.toData()); assert.equal(world.fromData(data), true); assert.deepEqual(plain(world.toData()), data);
    for (const change of [d => d.statusEffectDefinitions.boost.maxStacks = -1, d => d.statusRules.coreStatCaps.hp = { maximum: 2 }, d => d.statusEffectDefinitions.boost.duration = { timeUnits: 0 }]) {
        const bad = plain(data); change(bad); assert.equal(world.fromData(bad), false); assert.deepEqual(plain(world.toData()), data);
    }
    assert.equal(world.renameStatusEffectDefinition("boost", "might"), true);
    assert.equal(world.removeStatusEffectDefinition("might"), true);
});
test("D1 rejects invalid counters, properties, operations, callbacks and nonfinite modifiers", () => {
    for (const bad of [{ duration: { timeUnits: -1 } }, { duration: {} }, { maxStacks: 0 }, { reapply: "duplicate" }, { modifiers: [{ kind: "core", stat: "hp", operation: "add", value: 1 }] }, { modifiers: [{ kind: "trait", stat: "canRun", operation: "multiply", value: 2 }] }, { modifiers: [{ kind: "core", stat: "strength", operation: "multiply", value: Infinity }] }, { scripts: { events: { touch: { source: "" } } } }]) assert.throws(() => Definitions.normalize({ id: "test", ...bad }));
    assert.throws(() => Definitions.normalizeRules({ coreStatCaps: { maxHp: { maximum: 0 } } }));
});
test("D1 status mechanics scripts reject suspended presentation with source diagnostics", () => {
    const { world } = worldFixture();
    world.setStatusEffectDefinition({ id: "bad", scripts: { events: { timeTick: { source: 'dialog "No mechanics UI"' } } } });
    const compiled = world.getScriptProgram(world.getStatusEffectDefinition("bad"));
    assert.equal(compiled.program, null); assert.ok(compiled.diagnostics[0].source.name.includes("statusEffectDefinition:bad"));
});
module.exports = { worldFixture };
