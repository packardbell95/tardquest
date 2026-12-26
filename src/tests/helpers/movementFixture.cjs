"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
module.exports = function fixture(options = {}) {
    const output = [];
    const context = vm.createContext({ structuredClone, performance, setTimeout, clearTimeout,
        console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
        WEAPONS: {}, ARMOR: {}, RINGS: {}, ITEMS: {}, updateBattleLog() {},
        document: { getElementById: () => ({ appendChild() {}, addEventListener() {} }),
            createElement: () => ({ pause() {}, load() {}, removeAttribute() {}, remove() {} }) } });
    for (const filename of [
        "engine/Scripting/BAStard.js", "engine/Scripting/ObjectScripts.js", "engine/Scripting/BAStardProgramCache.js",
        "SpriteDefinitionSchema.js", "engine/GameplayClock.js", "engine/StatusEffectDefinitions.js", "engine/StatusEffectService.js",
        "engine/Perception/EnvironmentPerception.js", "engine/Perception/SightPerceptionService.js", "engine/Perception/SensoryEventTracker.js",
        ...(options.hearing ? ["engine/Perception/HearingPerceptionService.js", "engine/Perception/SoundPropagationService.js"] : []),
        "MapMusicPlayer.js", "MapCellMutationService.js", "engine/Scripting/BAStardAudioAdapter.js",
        "ItemEffectService.js", "ItemUseCoordinator.js", "InventoryDefinitionRepository.js",
        "engine/Scripting/BAStardBattleAdapter.js", "engine/Scripting/BAStardOverlayAdapter.js",
        "engine/Scripting/BAStardDialogueAdapter.js", "engine/Scripting/BAStardInventoryAdapter.js",
        "engine/Scripting/BAStardEventBridge.js", "CorridorTagger.js", "EntityMovementPlanner.js", "Map.js",
        "engine/Entities/Party/PartyMemberVoice.js", "engine/Entities/Party/PartyMemberMoves.js",
        "engine/Entities/Party/PartyMemberBuilder.js", "engine/Entities/Map/MapEntityBuilder.js",
        "engine/Entities/Map/Traits/Movement/Realtime/RuntimeEntityRealtimeAdapter.js",
        "engine/Entities/Map/MapEntityDefinitionRepository.js", "engine/Entities/Party/PartyMemberDefinitionRepository.js",
        "QuestDefinitionSchema.js", "QuestManager.js", "BattlePresentationSchema.js",
        "ImageAssetSchema.js", "engine/Battle/BattleAccuracy.js", "World.js",
    ]) vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../../scripts", filename), "utf8"), context, { filename });
    const game = vm.runInContext('({ World, GameMap, MapEntityBuilder, BAStardEventBridge, BAStard, EntityMovementPlanner, GameplayClock })', context);
    const { World: world } = game;
    world.clear();
    const region = world.createRegion("Movement laboratory");
    const map = world.createMap(region.id, "Movement", options.width ?? 15, 11);
    world.setEntityDefinition({ id: "walker", name: "Walker", movementAllowance: options.allowance ?? 1,
        ...options.definition, scripts: { events: Object.fromEntries(Object.entries({
            movePlan: 'return cell at 12 2', ...options.events,
        }).map(([name, source]) => [name, { source }])) } });
    const placement = map.addEntityPlacement("walker", 2, 2, { id: "walker", direction: 1, ...options.placement });
    const player = game.MapEntityBuilder("player");
    map.addEntity(player, 1, 9, 0);
    const bridge = new game.BAStardEventBridge(entry => output.push(entry));
    bridge.apply(world, map, player, false);
    const entity = map.entities.find(entity => entity.placementId === placement.id);
    return { ...game, world, map, player, entity, bridge, output, context, placement };
};
