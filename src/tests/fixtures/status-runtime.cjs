"use strict";
const assert = require("node:assert/strict"), fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
function fixture({ use = 'return battle physical damage event target 20',
    canUse = 'return true', afterUse = 'print "{{ event actualHpLost }}:{{ event powerPointsSpent }}:{{ event successful }}"',
    policy = "singleEnemy", speed = 0, accuracyCheck = false, accuracyModifier = 0,
    common = "function power return 20 end" } = {}) {
    const output = [];
    const context = vm.createContext({ structuredClone, performance, setTimeout, clearTimeout,
        updateBattleLog() {},
        console: { log() {}, warn() {}, error() {}, debug() {} },
        WEAPONS: {}, ARMOR: {}, RINGS: {}, ITEMS: {},
        document: { getElementById: () => ({ appendChild() {}, addEventListener() {} }),
            createElement: () => ({ pause() {}, load() {}, removeAttribute() {}, remove() {} }) } });
    for (const filename of [
        "engine/Scripting/BAStard.js", "engine/Scripting/ObjectScripts.js", "engine/Scripting/BAStardProgramCache.js",
        "MapMusicPlayer.js", "MapCellMutationService.js", "engine/Scripting/BAStardAudioAdapter.js",
        "ItemEffectService.js", "ItemUseCoordinator.js", "InventoryDefinitionRepository.js",
        "engine/Scripting/BAStardBattleAdapter.js", "engine/Scripting/BAStardOverlayAdapter.js",
        "engine/Scripting/BAStardDialogueAdapter.js", "engine/Scripting/BAStardInventoryAdapter.js",
        "engine/Scripting/BAStardEventBridge.js", "CorridorTagger.js", "EntityMovementPlanner.js", "Map.js",
        "engine/Entities/Party/PartyMemberVoice.js", "engine/Entities/Party/PartyMemberMoves.js",
        "engine/Entities/Party/PartyMemberBuilder.js", "engine/Entities/Map/MapEntityBuilder.js",
        "engine/Entities/Map/MapEntityDefinitionRepository.js", "engine/Entities/Party/PartyMemberDefinitionRepository.js",
        "engine/StatusEffectDefinitions.js", "engine/GameplayClock.js", "engine/StatusEffectService.js",
        "SpriteDefinitionSchema.js", "ImageAssetSchema.js", "QuestDefinitionSchema.js",
        "BattlePresentationSchema.js", "engine/Battle/BattleAccuracy.js", "World.js", "engine/Battle/BattleSystem.js", "GameStateCoordinator.js",
    ]) vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../../scripts", filename), "utf8"), context);
    const game = vm.runInContext('({ World, MapEntityBuilder, PartyMemberDefinitionRepository, BAStardEventBridge, BattleSystem })', context);
    const { World: world } = game;
    world.clear();
    const region = world.createRegion("Moves");
    const map = world.createMap(region.id, "Arena", 5, 5);
    assert.equal(world.setMoveDefinition({ id: "crush", name: "Crush", powerPoints: 3, speedModifier: speed,
        targetPolicy: policy, accuracyCheck, accuracyModifier, scripts: { common: { source: common },
            events: { canUse: { source: canUse }, use: { source: use }, afterUse: { source: afterUse } } } }), true);
    world.setPartyMemberDefinition({ id: "mage", name: "Mage", baseStats: { maxHp: 50, defense: 10, speed: 10 },
        learnedMoves: [{ moveId: "crush" }] });
    world.setEntityDefinition({ id: "opponent", name: "Opponent" });
    const placement = map.addEntityPlacement("opponent", 2, 1, { id: "opponent", party: [
        { id: "first", definitionId: "mage" }, { id: "second", definitionId: "mage" }] });
    const player = game.MapEntityBuilder("player");
    for (let i = 0; i < 2; i++) player.addPartyMember(game.PartyMemberDefinitionRepository.create(world.getPartyMemberDefinition("mage"), world));
    map.addEntity(player, 2, 2, 0);
    const bridge = new game.BAStardEventBridge(entry => output.push(entry));
    bridge.apply(world, map, player, false);
    const enemy = map.entities.find(entity => entity.placementId === placement.id);
    const battle = game.BattleSystem;
    battle.onMoveCanUse = (...args) => bridge.evaluateMoveCanUse(...args);
    battle.onMoveScript = (...args) => bridge.dispatchMove(...args);
    battle.random = () => bridge.randomFraction();
    battle.onBattleResponse = (...args) => bridge.dispatchBattleResponse(...args);
    const outcomes = [];
    battle.onLearnedMoveEnd = result => outcomes.push(result);
    battle.startEncounter(player, enemy);
    battle.queuedMoves = [];
    return { ...game, world, map, player, enemy, bridge, battle, output, outcomes, context,
        actor: player.party[0], ally: player.party[1], target: enemy.party[0], other: enemy.party[1] };
}

module.exports = { fixture };
