"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { element: domElement } = require("../../helpers/editorDom.cjs");
const root = path.resolve(__dirname, "../../..");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const plain = value => JSON.parse(JSON.stringify(value));
const starterWorldData = () => {
    const context = vm.createContext({ window: {} });
    vm.runInContext(fs.readFileSync(path.join(
        root, "tests/fixtures/development-world.js"), "utf8"), context);
    return plain(context.TARDQUEST_DEVELOPMENT_WORLD_FIXTURE);
};

const placementSourceIds = [...fs.readFileSync(path.join(root, "editor.html"), "utf8")
    .matchAll(/<textarea\s+id="(entityScriptCommon|entitySource_[^"]+)"/g)]
    .map(match => match[1]);

function fixture(events = {}, properties = {}, persuasionMember = false) {
    const output = [];
    const speechRequests = [];
    let appearanceChanges = 0;
    const battleLog = [];
    const elements = new Map();
    const element = id => {
        if (! elements.has(id)) {
            elements.set(id, domElement("div", {
            id, labels: [],
            value: "", checked: false, disabled: false, textContent: "",
            dataset: {}, scrollTop: 0, scrollHeight: 0,
            listeners: {},
            addEventListener(type, callback) { this.listeners[type] = callback; },
            closest() { return scriptHost; },
        }));
        }
        return elements.get(id);
    };
    const scriptHost = {
        querySelectorAll: () => placementSourceIds.map(element),
    };
    const context = vm.createContext({
        structuredClone, performance,
        WEAPONS: {}, ARMOR: {}, RINGS: {}, ITEMS: {},
        console: { log() {}, warn() {}, error() {}, debug() {} },
        __speechRequests: speechRequests,
        updateBattleLog: message => battleLog.push(message),
        document: {
            getElementById: element,
            createElement: tagName => domElement(tagName),
        },
    });
    vm.runInContext(`globalThis.SamJs = class {
        constructor(options) { this.options = options; }
        speak(message) {
            globalThis.__speechRequests.push({ message, options: this.options });
        }
        buf32() { return new Float32Array([0, 0.25, -0.25]); }
    }`, context);
    const load = filename => vm.runInContext(
        fs.readFileSync(path.join(root, filename), "utf8"), context, { filename }
    );
    for (const filename of [
        "scripts/engine/Scripting/BAStard.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Scripting/BAStardProgramCache.js",
        "scripts/MapMusicPlayer.js",
        "scripts/MapCellMutationService.js",
        "scripts/engine/Scripting/BAStardAudioAdapter.js",
        "scripts/ItemEffectService.js",
        "scripts/ItemUseCoordinator.js",
        "scripts/engine/Scripting/BAStardBattleAdapter.js",
        "scripts/engine/Scripting/BAStardOverlayAdapter.js",
        "scripts/engine/Scripting/BAStardMenuAdapter.js",
        "scripts/engine/Scripting/BAStardDialogueAdapter.js",
        "scripts/engine/Scripting/BAStardInventoryAdapter.js",
        "scripts/engine/Perception/EnvironmentPerception.js",
        "scripts/engine/Perception/SightPerceptionService.js",
        "scripts/engine/Perception/HearingPerceptionService.js",
        "scripts/engine/Perception/SoundPropagationService.js",
        "scripts/engine/Perception/SensoryEventTracker.js",
        "scripts/SpeechSynthesizer.js",
        "scripts/engine/Scripting/BAStardEventBridge.js",
        "scripts/CorridorTagger.js", "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
        "scripts/engine/Entities/Party/PartyMemberVoice.js",
        "scripts/engine/Entities/Party/PartyMemberMoves.js",
        "scripts/SpriteDefinitionSchema.js",
        "scripts/QuestDefinitionSchema.js",
        "scripts/QuestManager.js",
        "scripts/BattlePresentationSchema.js",
        "scripts/ImageAssetSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
        "scripts/engine/Entities/Map/MapEntityBuilder.js",
        "scripts/engine/Entities/Map/MapEntityDefinitionRepository.js",
        "scripts/engine/Entities/Party/PartyMemberBuilder.js",
        "scripts/engine/Entities/Party/PartyMemberDefinitionRepository.js",
        "scripts/engine/Entities/Map/Traits/Movement/Realtime/RuntimeEntityRealtimeAdapter.js",
        "scripts/editor/Editor.js",
        "scripts/editor/SpriteEditorSupport.js", "scripts/editor/EditorEntityScripts.js",
    ]) {
        load(filename);
    }
    const game = vm.runInContext(
        "({ World, GameMap, MapEntityBuilder, PartyMemberBuilder, " +
        "BAStardEventBridge, Editor, SpeechSynthesizer })", context
    );
    const { World, MapEntityBuilder, PartyMemberBuilder, Editor } = game;
    const region = World.createRegion("Crypt");
    const map = World.createMap(region.id, "Entrance", 5, 5);
    World.setEntityDefinition({ id: "guard", name: "Guard", mapCharacter: "G" });
    if (persuasionMember) {
        World.setPartyMemberDefinition({
            id: "guardMember", name: "Guard",
            scripts: {
                common: { source: "" },
                events: events.persuade
                    ? { persuade: { source: events.persuade } } : {},
            },
        });
    }
    const entityEvents = Object.fromEntries(Object.entries(events)
        .filter(([name]) => name !== "persuade"));
    const placement = map.addEntityPlacement("guard", 2, 1, {
        id: "guard", properties,
        party: persuasionMember ? [{
            id: "guardMember1", definitionId: "guardMember",
            scripts: { common: { source: "" }, events: {} },
        }] : [],
        scripts: {
            common: { source: "function greeting return 7 end" },
            events: Object.fromEntries(Object.entries(entityEvents).map(
                ([name, source]) => [name, { source }]
            )),
        },
    });
    const player = MapEntityBuilder("player");
    player.name = "Adventurer";
    player.party = [];
    const actor = persuasionMember
        ? PartyMemberBuilder("Adventurer", {
            core: { hp: 10, maxHp: 10, defense: 0, strength: 1,
                persuasion: 10, endurance: 0, speed: 1, luck: 0 },
            progression: { level: 1, experience: 0, totalExperience: 0 },
        }) : null;
    if (actor) {
        player.addPartyMember(actor);
    }
    map.addEntity(player, 2, 2, 0);
    const bridge = new game.BAStardEventBridge(
        entry => output.push(entry), () => appearanceChanges++
    );
    Editor.world = World;
    Editor.currentMapId = map.id;
    Editor.mapSelection.entityPlacementId = placement.id;
    bridge.apply(World, map, player, false);
    const entity = map.entities.find(entity => entity.placementId === placement.id);
    const target = entity.party[0] ?? null;
    const battle = {
        isActive: true, responseVersion: 1,
        playerEntity: player, enemyEntity: entity,
        responseRoster: { player: actor ? [actor] : [],
            enemy: target ? [target] : [] },
        attackRestricted: () => false,
        useItemRestricted: () => false,
        removePartyMemberFromBattle: () => true,
        endEncounter: () => {},
    };
    return {
        ...game, context, load, element, output, region, map, placement,
        player, bridge, entity, actor, target, battle, battleLog,
        speechRequests,
        getAppearanceChanges: () => appearanceChanges,
    };
}

test("blocking touch executes shared functions and leaves the player in place", () => {
    const game = fixture({ touch:
        'increment visits print "Hello, {{ @player name }}: {{ greeting }}"' });
    assert.equal(game.map.touchEntitiesAt(game.player, 2, 1), true);
    assert.equal(game.map.isObstructed(2, 1), true);
    assert.equal(game.player.y, 2);
    assert.equal(game.output[0].message, "Hello, Adventurer: 7");
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard").variables.visits, 1);
    assert.equal(game.entity.isAutonomous, false);
});

test("map scripts query, adjust, and heal individual live party members", () => {
    const game = fixture({ touch:
        "set leader to party leader @player " +
        "set follower to party member at @player 1 " +
        "set baseLuck to member base stat leader \"luck\" " +
        "set effectiveLuck to member effective stat leader \"luck\" " +
        "heal party member fraction leader 0.3 into leaderFraction " +
        "adjust member core stat leader \"maxHp\" 5 " +
        "heal party member leader 5 into leaderHealed " +
        "heal party member fraction follower 0.1 into followerHealed " +
        "print \"{{ party member count @player }}:{{ baseLuck }}:" +
            "{{ effectiveLuck }}:{{ leaderFraction }}:{{ leaderHealed }}:" +
            "{{ followerHealed }}\""
    });
    vm.runInContext(
        "RINGS.fortune = { coreStatModifiers: { luck: 3 } }", game.context
    );
    const leader = game.PartyMemberBuilder("Leader", {
        core: { hp: 7, maxHp: 10, defense: 1, strength: 1,
            persuasion: 1, endurance: 1, speed: 1, luck: 4 },
        progression: { level: 1, experience: 0, totalExperience: 0 },
    });
    leader.equipped.ring.left = "fortune";
    const follower = game.PartyMemberBuilder("Follower", {
        core: { hp: 5, maxHp: 11, defense: 1, strength: 1,
            persuasion: 1, endurance: 1, speed: 1, luck: 1 },
        progression: { level: 1, experience: 0, totalExperience: 0 },
    });
    game.player.addPartyMember(leader);
    game.player.addPartyMember(follower);
    game.bridge.apply(game.World, game.map, game.player, false);

    game.map.touchEntitiesAt(game.player, 2, 1);

    assert.equal(leader.stats.core.maxHp, 15);
    assert.equal(leader.stats.core.hp, 15);
    assert.equal(follower.stats.core.hp, 7);
    assert.equal(game.output.find(entry => entry.code === "PRINT")?.message,
        "2:4:7:3:5:2");
});

test("scripted member stat changes survive gameplay restore and map rebind", () => {
    const game = fixture({ touch:
        "set guard to party leader entity " +
        "adjust member core stat guard \"maxHp\" 5 " +
        "adjust member core stat guard \"luck\" 2 " +
        "heal party member guard 5"
    }, {}, true);
    game.target.stats.core.hp = 3;

    game.map.touchEntitiesAt(game.player, 2, 1);
    assert.deepEqual({
        hp: game.target.stats.core.hp,
        maxHp: game.target.stats.core.maxHp,
        luck: game.target.stats.core.luck,
    }, { hp: 8, maxHp: 15, luck: 2 });
    const saved = game.bridge.exportGameplayState();

    game.target.stats.core.hp = 1;
    game.target.stats.core.maxHp = 2;
    game.target.stats.core.luck = 0;
    game.bridge.restoreGameplayState(saved);
    assert.deepEqual({
        hp: game.target.stats.core.hp,
        maxHp: game.target.stats.core.maxHp,
        luck: game.target.stats.core.luck,
    }, { hp: 8, maxHp: 15, luck: 2 });

    game.bridge.apply(game.World, game.map, game.player, true);
    const rebound = game.map.entities.find(entity =>
        entity.placementId === game.placement.id).party[0];
    assert.deepEqual({
        hp: rebound.stats.core.hp,
        maxHp: rebound.stats.core.maxHp,
        luck: rebound.stats.core.luck,
    }, { hp: 8, maxHp: 15, luck: 2 });
});

test("party member mutations are rejected in canUse", () => {
    assert.throws(() => BAStard.compile({ handlers: { canUse:
            "adjust member core stat event actor \"luck\" 1 return true"
        } }), error => error.code === "HELPER_CONTEXT");
});

test("explicit member paths compose, copy values, and persist Gambler stat changes", () => {
    const game = fixture({ touch: `
        set hero to @player party leader
        set companion to @player party member 1
        set copied to hero effective core stat luck
        increment copied by 5
        set @player variable reputation to 4
        increment @player variable reputation by 5
        adjust companion base core stat strength by 5
        print "{{ @player party count }}:{{ copied }}:{{ hero base core stat luck }}:{{ hero effective core stat luck }}:{{ companion progression stat level }}:{{ companion base trait hearingRange }}:{{ companion effective trait hearingRange }}:{{ @player party effective core stat endurance }}:{{ @player variable reputation }}"
        return @player party member 1 effective core stat strength
    ` }, {}, true);
    const companion = game.PartyMemberBuilder("Companion", {
        core: { hp: 10, maxHp: 10, strength: 3, endurance: 5 },
        progression: { level: 2, experience: 1 },
    });
    companion.traits.hearingRange = 6;
    game.player.addPartyMember(companion);
    game.actor.stats.core.luck = 4;
    game.context.RINGS.fortune = { coreStatModifiers: { luck: 3 },
        coreTraitModifiers: { hearingRange: 2 } };
    game.actor.equipped.ring.left = "fortune";
    companion.equipped.ring.left = "fortune";
    game.bridge.apply(game.World, game.map, game.player, true);
    const liveEntity = game.map.entities.find(entity => entity.placementId === "guard");
    const result = liveEntity.onTouch(game.map, game.player);
    assert.equal(result?.value, 8, JSON.stringify(game.output));
    assert.equal(game.actor.stats.core.luck, 4);
    assert.equal(companion.stats.core.strength, 8);
    assert.equal(game.output.find(entry => entry.code === "PRINT")?.message,
        "2:12:4:7:2:6:8:5:9");
    // Raw player members are saved by GameStateCoordinator; the bridge saves
    // authored members, so exercise that path with the guard's assignment.
    game.placement.scripts.events.touch.source = `
        adjust @guard party leader base core stat luck by 2
        return @guard party leader base core stat luck`;
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    game.bridge.apply(game.World, game.map, game.player, true);
    const guard = game.map.entities.find(entity => entity.placementId === "guard");
    assert.equal(guard.onTouch(game.map, game.player)?.value, 2, JSON.stringify(game.output));
    const saved = game.bridge.exportGameplayState();
    guard.party[0].stats.core.luck = 0;
    game.bridge.restoreGameplayState(saved);
    assert.equal(guard.party[0].stats.core.luck, 2);
    game.bridge.apply(game.World, game.map, game.player, true);
    assert.equal(game.map.entities.find(entity => entity.placementId === "guard")
        .party[0].stats.core.luck, 2);
});

test("party paths use zero-based live slots, including duplicate definitions and empty parties", () => {
    const game = fixture({ touch: `
        set first to @player party member 0
        set second to @player party member 1
        set index to 2
        set third to @player party member index
        if first is not @player party leader then return -1 end
        if second is not party member at @player 1 then return -2 end
        if third is not party member at @player 2 then return -3 end
        if @player party member 3 is not false then return -4 end
        adjust first base core stat luck by 1
        adjust second base core stat luck by 2
        adjust third base core stat luck by 3
        return @player party count
    ` }, {}, true);
    for (let index = 0; index < 2; ++index) {
        const member = game.PartyMemberBuilder("Twin", {
            core: { hp: 10, maxHp: 10, luck: 0 },
            progression: { level: 1, experience: 0 },
        });
        member.type = "twin";
        game.player.addPartyMember(member);
    }
    assert.equal(game.entity.onTouch(game.map, game.player).value, 3, JSON.stringify(game.output));
    assert.deepEqual(game.player.party.map(member => member.stats.core.luck), [1, 2, 3]);
    for (const index of ["-1", "1.5", "+1.5", "-1.5"]) {
        assert.throws(() => BAStard.compile(`return @player party member ${index}`),
            { code: "PARTY_INDEX" });
        game.World.setObjectScripts(game.placement, { events: { touch: { source:
            `set index to ${index} return @player party member index` } } });
        game.bridge.apply(game.World, game.map, game.player, true);
        const entity = game.map.entities.find(value => value.placementId === "guard");
        assert.equal(entity.onTouch(game.map, game.player), null);
        assert.equal(game.output.at(-1).code, "HELPER_ARGUMENT");
    }
    game.player.party = [];
    game.World.setObjectScripts(game.placement, { events: { touch: { source:
        "if @player party count is not 0 then return -1 end return @player party member 0" } } });
    game.bridge.apply(game.World, game.map, game.player, true);
    assert.equal(game.map.entities.find(value => value.placementId === "guard")
        .onTouch(game.map, game.player).value, false);
});

test("raw player member handles stay live across map transitions and same-map rebinds", () => {
    const game = fixture({ touch: `
        adjust @player party member 0 base core stat luck by 1
        return @player party leader base core stat luck
    ` }, {}, true);
    assert.equal(game.entity.onTouch(game.map, game.player).value, 1);
    const other = game.World.createMap(game.region.id, "Next", 5, 5);
    // Instance source deliberately matches the outgoing fixture.
    other.addEntityPlacement("guard", 2, 1, { id: "next", scripts: game.placement.scripts });
    for (const expected of [2, 3]) {
        other.addEntity(game.player, 2, 2, 0);
        game.bridge.apply(game.World, other, game.player, true);
        assert.equal(other.entities.find(entity => entity.placementId === "next")
            .onTouch(other, game.player).value, expected, JSON.stringify(game.output));
        assert.equal(game.actor.stats.core.luck, expected);
    }
});

test("learned move helpers copy reads and restrict every PP mutation to committed contexts", () => {
    const game = fixture({}, {}, true);
    game.World.setMoveDefinition({ id: "spark", name: "Spark", powerPoints: 10 });
    const definition = game.World.getPartyMemberDefinition("guardMember");
    game.World.setPartyMemberDefinition({ ...definition, learnedMoves: [{ moveId: "spark" }] });
    game.World.setObjectScripts(game.placement, { events: { touch: { source: `
        set member to @guard party member 0
        set copied to member move power points member "spark"
        increment copied
        spend member move power points member "spark" 4 into spent
        adjust member move maximum power points member "spark" 2 into adjusted
        restore member move power points member "spark" 1 into restored
        print "{{ copied }}:{{ member move power points member \"spark\" }}:{{ member move maximum power points member \"spark\" }}"
        return member knows move member "spark"
    ` } } });
    game.bridge.apply(game.World, game.map, game.player, false);
    const entity = game.map.entities.find(value => value.placementId === "guard");
    assert.equal(entity.onTouch(game.map, game.player).value, true, JSON.stringify(game.output));
    assert.equal(game.output.at(-1).message, "11:7:12");
    assert.deepEqual(plain(entity.party[0].getLearnedMoves()), [
        { moveId: "spark", currentPowerPoints: 7, maxPowerPoints: 12 }]);
    assert.equal(game.World.getPartyMemberDefinition("guardMember").learnedMoves[0].currentPowerPoints, undefined);
    game.World.setItemDefinition({ id: "ppUp", name: "PP Up", scripts: { events: {
        canUse: { source: 'return member move power points event target "spark" is less than member move maximum power points event target "spark"' },
        use: { source: 'adjust member move maximum power points event target "spark" 1 return member move maximum power points event target "spark"' },
    } } });
    assert.equal(game.bridge.evaluateItemCanUse("ppUp", game.actor, entity.party[0]), true);
    assert.equal(game.bridge.dispatchItem("ppUp", "use", game.actor, entity.party[0], {}).value, 13);
    assert.equal(entity.party[0].getMovePowerPoints("spark"), 7);
    for (const event of ["canUse", "battlePlan", "movePlan", "savePlan"]) {
        for (const command of ['learn member move member "spark"', 'forget member move member "spark"',
            'spend member move power points member "spark" 1',
            'restore member move power points member "spark" 1',
            'adjust member move maximum power points member "spark" 1']) {
            assert.throws(() => BAStard.compile({ handlers: { [event]: command } }),
                error => ["HELPER_CONTEXT", "IMPURE_SAVE_PLAN"].includes(error.code));
        }
        assert.doesNotThrow(() => BAStard.compile({ handlers: { [event]:
            'return member move power points member "spark"' } }));
    }
    game.World.setObjectScripts(game.placement, { events: { touch: { source: `
        set member to @guard party member 0
        say "Hold"
        spend member move power points member "spark" 1 into spent
        return spent` } } });
    // Detached handles must not resolve to a replacement party member.
    game.bridge.apply(game.World, game.map, game.player, true);
    const current = game.map.entities.find(value => value.placementId === "guard");
    let finish;
    current.party[0].say = (message, portrait, done) => { finish = done; };
    const pending = current.onTouch(game.map, game.player);
    const removed = current.party.pop();
    finish();
    return pending.completion.then(() => {
        assert.equal(pending.value, false);
        assert.equal(removed.getMovePowerPoints("spark"), 7);
    });
});

test("Healing Tile restores the leader fraction without reviving or healing other slots", () => {
    const game = fixture({ touch: `
        set hero to @player party leader
        heal party member fraction hero 0.3 into recovered
        return recovered
    ` }, {}, true);
    const companion = game.PartyMemberBuilder("Companion", {
        core: { hp: 1, maxHp: 10 }, progression: { level: 1, experience: 0 },
    });
    game.player.addPartyMember(companion);
    game.actor.stats.core.hp = 9;
    assert.equal(game.entity.onTouch(game.map, game.player).value, 1);
    assert.equal(companion.stats.core.hp, 1);
    assert.equal(game.entity.onTouch(game.map, game.player).value, 0);
    game.actor.stats.core.hp = 0;
    assert.equal(game.entity.onTouch(game.map, game.player).value, 0);
    assert.equal(game.actor.stats.core.hp, 0);
});

test("one-shot Healing Tile heals NPC slots using actual effective maxima", () => {
    const game = fixture({ enter: `
        set entrant to actor
        set slot to 0
        set recovered to 0
        loop entrant party count times
            set patient to entrant party member slot
            set fraction to 0.1
            if slot is 0 then set fraction to 0.3 end
            heal party member fraction patient fraction into amount
            increment recovered by amount
            increment slot
        end
        remove entity
        return recovered
    ` }, {}, true);
    const follower = game.PartyMemberBuilder("Follower", {
        core: { hp: 1, maxHp: 11 }, progression: { level: 1, experience: 0 },
    });
    const corpse = game.PartyMemberBuilder("Corpse", {
        core: { hp: 0, maxHp: 11 }, progression: { level: 1, experience: 0 },
    });
    game.entity.addPartyMember(follower);
    game.entity.addPartyMember(corpse);
    game.context.RINGS.vigor = { coreStatModifiers: { maxHp: 5 } };
    game.target.equipped.ring.left = "vigor";
    game.target.stats.core.hp = 13;
    const result = game.entity.onEnter(game.map, game.entity);
    assert.equal(result.value, 4, JSON.stringify(game.output));
    assert.equal(game.target.stats.core.hp, 15);
    assert.equal(follower.stats.core.hp, 3);
    assert.equal(corpse.stats.core.hp, 0);
    assert.equal(game.entity.isActive, false);
    assert.equal(game.actor.stats.core.hp, 10);
    assert.equal(game.entity.onEnter(game.map, game.entity), null);
});

test("Erok penalties use base Luck, cap at ten, preserve zero, and survive rebind", () => {
    for (const [luck, expected] of [[0, 0], [1, 1], [5, 1], [30, 20]]) {
        const game = fixture({ explode: `
            if actor is @player then
                set hero to @player party leader
                set penalty to hero base core stat luck - 1
                if penalty is greater than 10 then set penalty to 10 end
                if penalty is greater than 0 then
                    adjust hero base core stat luck by -penalty
                end
            end
        ` }, {}, true);
        game.context.RINGS.fortune = { coreStatModifiers: { luck: 10 } };
        game.actor.equipped.ring.left = "fortune";
        game.actor.stats.core.luck = luck;
        game.entity.onExplode(game.map, game.entity);
        assert.equal(game.actor.stats.core.luck, luck);
        game.entity.onExplode(game.map, null);
        assert.equal(game.actor.stats.core.luck, luck);
        game.entity.onExplode(game.map, game.player);
        assert.equal(game.actor.stats.core.luck, expected, JSON.stringify(game.output));
        assert.equal(game.actor.getEffectiveCoreStat("luck"), expected + 10);
        assert.equal(game.getAppearanceChanges() > 0, expected !== luck);
        game.bridge.apply(game.World, game.map, game.player, true);
        assert.equal(game.actor.stats.core.luck, expected);
    }
});

test("Gambler branches persist max HP, defense and persuasion independently of gear", () => {
    for (const [stat, delta] of [["maxHp", 5], ["maxHp", 10],
        ["defense", 1], ["defense", 2], ["persuasion", 1], ["persuasion", 2]]) {
        const game = fixture({ touch: `
            set patient to entity party leader
            adjust patient base core stat ${stat} by ${delta}
            ${stat === "maxHp" ? `heal party member patient ${delta} into actual` : ""}
            return patient base core stat ${stat}
        ` }, {}, true);
        game.context.RINGS.vigor = { coreStatModifiers: {
            maxHp: 3, defense: 3, persuasion: 3,
        } };
        game.target.equipped.ring.left = "vigor";
        game.target.stats.core.hp = 7;
        const initial = game.target.stats.core[stat];
        assert.equal(game.entity.onTouch(game.map, game.player).value, initial + delta,
            JSON.stringify(game.output));
        assert.equal(game.target.getEffectiveCoreStat(stat), initial + delta + 3);
        assert.equal(game.target.stats.core.hp, stat === "maxHp" ? 7 + delta : 7);
        // Rebind before saving, so this also catches unsaved stat resets.
        game.bridge.apply(game.World, game.map, game.player, true);
        const rebound = game.map.entities.find(entity => entity.placementId === "guard").party[0];
        assert.equal(rebound.stats.core[stat], initial + delta);
        const saved = plain(game.bridge.exportGameplayState());
        rebound.stats.core[stat] = initial;
        game.bridge.restoreGameplayState(saved);
        assert.equal(rebound.stats.core[stat], initial + delta);
    }
});

test("anonymous map lifecycle chains do not inherit the player as actor", () => {
    const game = fixture({ explode: "set responsible to actor" });
    game.map.scripts = { events: { mapLoad: { source:
        "trigger \"explode\" on @guard" } } };
    game.bridge.apply(game.World, game.map, game.player, true);
    game.bridge.dispatchRestoredMapLoad();
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard").variables.responsible, false);
});

test("explicit scoped variables never read host properties", () => {
    const game = fixture({ touch: `
        set recipient to entity
        set recipient variable reputation to 5
        increment recipient variable reputation by 2
        print "{{ @player variable name }}:{{ @player name }}"
        return recipient variable reputation
    ` });
    const result = game.entity.onTouch(game.map, game.player);
    assert.equal(result.value, 7, JSON.stringify(game.output));
    assert.equal(game.output.at(-1).message, "false:Adventurer");
});

test("property grammar diagnoses implicit leaders, unqualified stats and unsupported aggregates", () => {
    for (const [source, code] of [
        ["return @player effective core stat luck", "PARTY_MEMBER_REQUIRED"],
        ["return @player party leader core stat luck", "PROPERTY_QUALIFIER"],
        ["return @player party member -1", "PARTY_INDEX"],
        ["return @player party effective core stat speed", "PARTY_AGGREGATE"],
        ["adjust @player party leader effective core stat luck by 1", "STAT_ADJUSTMENT"],
    ]) {
        assert.throws(() => BAStard.compile({ handlers: { touch: source } }), { code });
    }
});

test("member handles cannot mutate a member detached during suspension", async () => {
    const game = fixture({ touch: `
        set hero to @player party leader
        say "Hold"
        adjust hero base core stat luck by 5
        return hero effective core stat luck
    ` }, {}, true);
    let finishSpeech;
    game.target.say = (message, portrait, done) => { finishSpeech = done; };
    const result = game.entity.onTouch(game.map, game.player);
    assert.equal(result.suspended, true);
    game.player.party.splice(0, 1);
    finishSpeech();
    await result.completion;
    assert.equal(game.actor.stats.core.luck, 0);
    assert.equal(result.value, false);
});

test("custom event chains use their sending entity while engine events retain their participant", () => {
    const game = fixture({
        touch: 'set originWasPlayer to actor is @player set originMissing to actor is false trigger "relay" on @guard',
        relay: "trigger \"explode\" on entities at 2 1",
        explode: `if actor is @player then
            increment @player variable penalty
        end
        set lastActor to actor
        set lastRecipient to entity`,
    }, {}, true);
    game.entity.onTouch(game.map, game.entity);
    let inspection = game.bridge.inspectEntity(game.map.id, "guard");
    assert.deepEqual(plain(inspection.variables.lastActor), plain(inspection.variables.lastRecipient));
    assert.equal(game.bridge.exportGameplayState().scripts.runtime.scopes
        .find(scope => scope.key.includes("player"))?.variables.penalty, undefined);
    game.entity.onTouch(game.map, game.player);
    inspection = game.bridge.inspectEntity(game.map.id, "guard");
    assert.equal(inspection.variables.originWasPlayer, true);
    assert.deepEqual(plain(inspection.variables.lastActor), plain(inspection.variables.lastRecipient));
    assert.equal(game.bridge.exportGameplayState().scripts.runtime.scopes
        .find(scope => scope.key.includes("player"))?.variables.penalty, undefined);
    game.entity.onTouch(game.map, game.target);
    inspection = game.bridge.inspectEntity(game.map.id, "guard");
    assert.deepEqual(plain(inspection.variables.lastActor), plain(inspection.variables.lastRecipient));
    game.entity.onTouch(game.map, null);
    inspection = game.bridge.inspectEntity(game.map.id, "guard");
    assert.equal(inspection.variables.originMissing, true);
    assert.deepEqual(plain(inspection.variables.lastActor), plain(inspection.variables.lastRecipient));
    // A direct engine event still uses the actual participant.
    game.bridge.dispatch(game.placement, game.entity, "explode", game.map, game.player);
    const playerScope = game.bridge.exportGameplayState().scripts.runtime.scopes
        .find(scope => Object.hasOwn(scope.variables, "penalty"));
    assert.equal(playerScope.variables.penalty, 1);
});

test("item-triggered events attribute the member's entity without a player fallback", () => {
    const game = fixture({ explode:
        "set responsible to actor set recipient to entity"
    }, {}, true);
    game.World.setItemDefinition({ id: "charge", name: "Charge", scripts: {
        events: { use: { source: "trigger \"explode\" on @guard return true" } },
    } });
    assert.equal(game.bridge.dispatchItem("charge", "use", game.target, game.actor).value, true);
    let facts = game.bridge.inspectEntity(game.map.id, "guard").variables;
    assert.deepEqual(plain(facts.responsible), plain(facts.recipient));
    assert.equal(game.bridge.dispatchItem("charge", "use", game.actor, game.target).value, true);
    facts = game.bridge.inspectEntity(game.map.id, "guard").variables;
    assert.notDeepEqual(plain(facts.responsible), plain(facts.recipient));
});

test("a suspended script retains its engine actor and custom-event sender across another invocation", async () => {
    const game = fixture({
        touch: 'set touchActor to actor trigger "explode" on @guard',
        ignite: 'set initialActor to actor say "Ready" set resumedActor to actor trigger "explode" on @guard',
        explode: "set responsible to actor set recipient to entity",
    }, {}, true);
    let finishSpeech;
    game.target.say = (message, portrait, done) => { finishSpeech = done; };
    const pending = game.bridge.dispatch(game.placement, game.entity, "ignite",
        game.map, game.entity);
    assert.equal(pending.suspended, true);
    game.entity.onTouch(game.map, game.player);
    let facts = game.bridge.inspectEntity(game.map.id, "guard").variables;
    assert.deepEqual(plain(facts.responsible), plain(facts.recipient));
    assert.notDeepEqual(plain(facts.initialActor), plain(facts.touchActor));
    finishSpeech();
    await pending.completion;
    facts = game.bridge.inspectEntity(game.map.id, "guard").variables;
    assert.deepEqual(plain(facts.responsible), plain(facts.recipient));
    assert.deepEqual(plain(facts.resumedActor), plain(facts.initialActor));
});

test("session rolls survive bridge save/reload and map rebind", () => {
    const game = fixture({ touch: "roll into decision return decision" });
    game.entity.onTouch(game.map, game.player);
    const saved = plain(game.bridge.exportGameplayState());
    const expected = game.entity.onTouch(game.map, game.player).value;
    game.bridge.restoreGameplayState(saved);
    game.bridge.apply(game.World, game.map, game.player, true);
    const rebound = game.map.entities.find(entity => entity.placementId === "guard");
    assert.equal(rebound.onTouch(game.map, game.player).value, expected);
});

test("complete World session saves resume RNG before map-load rolls and reject corruption atomically", async () => {
    const game = fixture({ touch: "increment visits roll into decision return decision" }, {}, true);
    for (const file of ["GameStateCoordinator", "GameSavePolicy", "GameSaveSlotManager",
        "TardQuestWorldSession"]) game.load(`scripts/${file}.js`);
    const Session = vm.runInContext("TardQuestWorldSession", game.context);
    const records = new Map();
    const repository = {
        async create(worldId, state, options) {
            const record = { worldId, saveId: "current", state: plain(state),
                playTimeMs: options.playTimeMs };
            records.set(record.saveId, record);
            return record;
        },
        async load(worldId, saveId) { return plain(records.get(saveId)); },
    };
    game.map.setEntrance(2, 2, 0);
    const other = game.World.createMap(game.region.id, "Other", 5, 5);
    other.setEntrance(2, 2, 0);
    game.World.setObjectScripts(game.map, { events: { mapLoad: { source:
        "roll into loaded increment world variable loads " +
        "adjust @player party member 0 base core stat luck by 1" } } });
    const session = new Session({ world: game.World, player: game.player,
        initialMap: game.map, scriptBridge: game.bridge, saveRepository: repository,
        scheduleTask: () => {},
        createPartyMember: state => game.PartyMemberBuilder(state.name, state.stats),
    });
    const draw = () => session.map.entities.find(value => value.placementId === "guard")
        .onTouch(session.map, session.player).value;
    for (let index = 0; index < 3; ++index) draw();
    const record = await session.createSave({ name: "RNG checkpoint" });
    const expected = Array.from({ length: 5 }, draw);
    // Restore a save, then compare the mapLoad draw followed by five event draws.
    await session.loadSave(record.saveId);
    assert.equal(session.player.leader.stats.core.luck,
        record.state.player.party[0].stats.core.luck + 1);
    const loaded = game.bridge.exportSaveState().runtime.scopes
        .find(scope => scope.key === JSON.stringify(["map", game.map.id]));
    assert.equal(loaded.variables.loaded, expected[0]);
    assert.deepEqual(Array.from({ length: 4 }, draw), expected.slice(1));
    const beforeTransition = session.captureGameState().bridge.scripts.runtime.randomState;
    assert.equal((await session.applyWorld({ worldData: session.world.toData(),
        startMapId: other.id, preserveState: true })).success, true);
    assert.equal(session.captureGameState().bridge.scripts.runtime.randomState, beforeTransition);
    await session.loadSave(record.saveId);
    assert.deepEqual(Array.from({ length: 4 }, draw), expected.slice(1));
    for (const randomState of [undefined, null, -1, 1.5, 2 ** 32, "corrupt"]) {
        const before = plain(session.captureGameState());
        const corrupt = plain(record.state);
        corrupt.bridge.scripts.runtime.randomState = randomState;
        corrupt.player.party[0].stats.core.luck = 999;
        await assert.rejects(() => session.restoreGameState(corrupt), /random state/);
        assert.deepEqual(plain(session.captureGameState()), before);
        // A failed load cannot consume the next value either.
        const savedBridge = plain(game.bridge.exportGameplayState());
        const expectedNext = draw();
        game.bridge.restoreGameplayState(savedBridge);
        await assert.rejects(() => session.restoreGameState(corrupt), /random state/);
        assert.equal(draw(), expectedNext);
    }
});

test("Power Points survive player, placed, spawned, transferred, map, and full session save paths", async () => {
    const game = fixture({}, {}, true);
    game.World.setMoveDefinition({ id: "spark", name: "Spark", powerPoints: 10 });
    game.World.setMoveDefinition({ id: "heal", name: "Heal", powerPoints: 5, targetPolicy: "singleAlly" });
    const learnedMoves = [{ moveId: "spark" }, { moveId: "heal" }];
    game.World.setPartyMemberDefinition({ ...game.World.getPartyMemberDefinition("guardMember"), learnedMoves });
    game.World.setPartyMemberDefinition({ id: "hero", name: "Hero", learnedMoves });
    const Repository = vm.runInContext("PartyMemberDefinitionRepository", game.context);
    Repository.apply(game.actor, game.World.getPartyMemberDefinition("hero"), { world: game.World });
    const companion = Repository.create(game.World.getPartyMemberDefinition("hero"), game.World);
    game.player.addPartyMember(companion);
    game.World.setPartyConfigurationDefinition({ id: "casters", name: "Casters", variants: [{
        id: "twins", name: "Twins", members: ["first", "second"].map(slotId => ({
            slotId, definitionId: "guardMember" })) }] });
    game.World.setEntityDefinition({ id: "caster", name: "Caster", partyConfigurationId: "casters" });
    game.World.setObjectScripts(game.placement, { events: { touch: { source:
        "spawn entity \"caster\" at cell 3 3 facing north into spawned return spawned exists" } } });
    game.bridge.apply(game.World, game.map, game.player, false);
    let guard = game.map.entities.find(value => value.placementId === "guard");
    assert.equal(guard.onTouch(game.map, game.player).value, true, JSON.stringify(game.output));
    let spawned = game.map.entities.find(value => value.runtimeEntityId);
    const spawnedId = spawned.runtimeEntityId;
    assert.equal(spawned.party[0].spendMovePowerPoints("spark", 4), true);
    assert.equal(spawned.party[1].getMovePowerPoints("spark"), 10);
    game.actor.spendMovePowerPoints("spark", 3);
    game.actor.adjustMoveMaximumPowerPoints("spark", 2);
    companion.forgetMove("spark"); companion.learnMove("spark");
    companion.spendMovePowerPoints("heal", 2);
    guard.party[0].spendMovePowerPoints("spark", 5);
    guard.party[0].adjustMoveMaximumPowerPoints("spark", 1);
    const authoredBefore = plain(game.World.toData());
    const other = game.World.createMap(game.region.id, "Other", 5, 5);
    game.map.setEntrance(2, 2, 0); other.setEntrance(2, 2, 0);
    for (const map of [other, game.map]) {
        map.addEntity(game.player, 2, 2, 0);
        game.bridge.apply(game.World, map, game.player, true);
    }
    guard = game.map.entities.find(value => value.placementId === "guard");
    spawned = game.map.entities.find(value => value.runtimeEntityId === spawnedId);
    assert.equal(guard.party[0].getMovePowerPoints("spark"), 5);
    assert.equal(guard.party[0].getMovePowerPoints("spark", true), 11);
    assert.equal(spawned.party[0].getMovePowerPoints("spark"), 6);
    assert.equal(game.actor.getMovePowerPoints("spark"), 7);
    const bridgeSaved = plain(game.bridge.exportGameplayState());
    for (const entries of [[{ moveId: "unknown", currentPowerPoints: 1, maxPowerPoints: 1 }],
        [{ moveId: "spark", currentPowerPoints: -1, maxPowerPoints: 10 }],
        [{ moveId: "spark", currentPowerPoints: 11, maxPowerPoints: 10 }],
        [{ moveId: "spark", currentPowerPoints: "3", maxPowerPoints: 10 }],
        [{ moveId: "spark", currentPowerPoints: 1, maxPowerPoints: 10 },
            { moveId: "spark", currentPowerPoints: 2, maxPowerPoints: 10 }]]) {
        const corrupt = plain(bridgeSaved);
        corrupt.partyMembers.at(-1).state.learnedMoves = entries;
        assert.throws(() => game.bridge.restoreGameplayState(corrupt), /[Mm]ove|Power Points/);
        assert.deepEqual(plain(game.bridge.exportGameplayState()), bridgeSaved);
    }
    spawned.party[0].forgetMove("spark");
    game.bridge.restoreGameplayState(bridgeSaved);
    spawned = game.map.entities.find(value => value.runtimeEntityId === spawnedId);
    assert.equal(spawned.party[0].getMovePowerPoints("spark"), 6);
    // Transfer an authored member to the player: save identity remains its assignment.
    const transferred = guard.party.pop();
    game.player.addPartyMember(transferred);
    game.bridge.apply(game.World, game.map, game.player, true);
    assert.equal(transferred.getMovePowerPoints("spark"), 5);
    for (const file of ["GameStateCoordinator", "GameSavePolicy", "GameSaveSlotManager", "TardQuestWorldSession"])
        game.load(`scripts/${file}.js`);
    const Session = vm.runInContext("TardQuestWorldSession", game.context);
    const records = new Map();
    const session = new Session({ world: game.World, player: game.player, initialMap: game.map,
        scriptBridge: game.bridge, scheduleTask: () => {},
        createPartyMember: state => Repository.create({ id: state.type ?? "restored", name: state.name }, game.World),
        saveRepository: {
            async create(worldId, state, options) {
                const record = { saveId: "moves", worldId, state: plain(state), playTimeMs: options.playTimeMs };
                records.set("moves", record); return record;
            },
            async load(worldId, saveId) { return plain(records.get(saveId)); },
        } });
    const saved = await session.createSave();
    const expected = saved.state.player.party.map(member => member.learnedMoves);
    game.actor.forgetMove("spark"); companion.restoreMovePowerPoints("heal", 5);
    transferred.forgetMove("heal"); spawned.party[0].forgetMove("spark");
    await session.loadSave(saved.saveId);
    assert.deepEqual(plain(session.player.party.map(member => member.getLearnedMoves())), expected);
    assert.equal(session.map.entities.find(value => value.runtimeEntityId === spawnedId)
        .party[0].getMovePowerPoints("spark"), 6);
    for (const change of [entries => entries[0].moveId = "missing",
        entries => entries.push({ ...entries[0] }), entries => entries[0].currentPowerPoints = -1,
        entries => entries[0].currentPowerPoints = entries[0].maxPowerPoints + 1,
        entries => entries[0].maxPowerPoints = "12"]) {
        const before = plain(session.captureGameState());
        const corrupt = plain(saved.state); change(corrupt.player.party.at(-1).learnedMoves);
        corrupt.player.party[0].stats.core.luck = 999;
        await assert.rejects(() => session.restoreGameState(corrupt), /[Mm]ove|Power Points/);
        assert.deepEqual(plain(session.captureGameState()), before);
    }
    assert.deepEqual(plain(game.World.getPartyMemberDefinition("hero").learnedMoves),
        authoredBefore.partyMemberDefinitions.hero.learnedMoves);
    assert.deepEqual(plain(game.World.getMoveDefinition("spark")), authoredBefore.moveDefinitions.spark);
});

test("shared party variants build independent persistent runtime members", () => {
    const game = fixture();
    assert.equal(game.World.setPartyMemberDefinition({
        id: "rat", name: "Rat", baseStats: { maxHp: 9 },
    }), true);
    assert.equal(game.World.setPartyConfigurationDefinition({
        id: "rats", name: "Rats", variants: [{
            id: "solo", name: "Default", members: [{
                slotId: "rat_1", definitionId: "rat", overrides: {},
                scripts: { common: { source: "function squeak return 1 end" },
                    events: {} },
            }],
        }],
    }), true);
    assert.equal(game.World.setEntityDefinition({
        id: "guard", name: "Guard", mapCharacter: "G",
        partyConfigurationId: "rats",
    }), true);
    game.map.updateEntityPlacement(game.placement.id, {
        overrideParty: false,
    });
    const secondPlacement = game.map.addEntityPlacement("guard", 3, 1, {
        id: "guard_2",
    });

    game.bridge.apply(game.World, game.map, game.player, false);
    const first = game.map.entities.find(entity =>
        entity.placementId === game.placement.id);
    const second = game.map.entities.find(entity =>
        entity.placementId === secondPlacement.id);
    assert.equal(first.party.length, 1);
    assert.equal(second.party.length, 1);
    assert.notEqual(first.party[0], second.party[0]);
    assert.notEqual(first.party[0].assignmentId,
        second.party[0].assignmentId);
    assert.equal(game.World.getScriptProgram(first.party[0].scriptOwner)
        .program.functions.squeak.instructions.length > 0, true);

    first.party[0].stats.core.hp = 2;
    game.bridge.apply(game.World, game.map, game.player, true);
    const restored = game.map.entities.find(entity =>
        entity.placementId === game.placement.id);
    assert.equal(restored.party[0].stats.core.hp, 2);
});

test("variant loadouts initialize authored and spawned entities without resetting state",
    () => {
        const game = fixture();
        assert.equal(game.World.setItemDefinition({
            id: "ration", name: "Ration",
        }), true);
        assert.equal(game.World.setWeaponDefinition({
            id: "knife", name: "Knife",
            coreStatModifiers: { endurance: 3 },
        }), true);
        game.context.WEAPONS.knife = {
            coreStatModifiers: { endurance: 3 }, weight: 0,
        };
        assert.equal(game.World.setPartyMemberDefinition({
            id: "rat", name: "Rat",
            baseStats: { maxHp: 9, endurance: 2 },
        }), true);
        assert.equal(game.World.setPartyConfigurationDefinition({
            id: "rats", name: "Rats", variants: [{
                id: "solo", name: "Solo",
                inventory: { bitcoins: 8, items: { ration: 2 } },
                members: [{
                    slotId: "rat_1", definitionId: "rat",
                    overrides: { equipped: { weapon: "knife" } },
                }],
            }, {
                id: "empty", name: "Empty",
                inventory: {
                    bitcoins: 0, items: {}, weapons: {}, armor: {}, rings: {},
                },
                members: [{
                    slotId: "rat_1", definitionId: "rat", overrides: {},
                }],
            }],
        }), true);
        assert.equal(game.World.setEntityDefinition({
            id: "guard", name: "Guard", mapCharacter: "G",
            partyConfigurationId: "rats",
            inventory: { bitcoins: 1, items: { ration: 1 } },
        }), true);
        game.map.updateEntityPlacement(game.placement.id, {
            overrideParty: false,
        });
        const emptyPlacement = game.map.addEntityPlacement("guard", 3, 1, {
            id: "empty_variant", partyVariantId: "empty",
        });
        const overridePlacement = game.map.addEntityPlacement("guard", 4, 1, {
            id: "empty_loadout",
            properties: { inventory: { bitcoins: 0, items: {} } },
        });
        game.bridge.apply(game.World, game.map, game.player, false);
        let authored = game.map.entities.find(entity =>
            entity.placementId === game.placement.id);
        const explicitlyEmpty = game.map.entities.find(entity =>
            entity.placementId === emptyPlacement.id);
        const placementOverride = game.map.entities.find(entity =>
            entity.placementId === overridePlacement.id);
        assert.equal(authored.party[0].equipped.weapon, "knife");
        assert.equal(authored.getWeightCapacity(), 35);
        assert.equal(authored.inventory.contents.bitcoins, 8);
        assert.equal(authored.inventory.contents.items.ration, 2);
        assert.equal(explicitlyEmpty.inventory.contents.bitcoins, 0);
        assert.deepEqual(plain(explicitlyEmpty.inventory.contents.items), {});
        assert.equal(placementOverride.inventory.contents.bitcoins, 0);
        assert.deepEqual(plain(placementOverride.inventory.contents.items), {});

        authored.party[0].equipped.weapon = null;
        authored.inventory.contents.bitcoins = 3;
        assert.equal(authored.getWeightCapacity(), 26);
        game.bridge.apply(game.World, game.map, game.player, true);
        authored = game.map.entities.find(entity =>
            entity.placementId === game.placement.id);
        assert.equal(authored.party[0].equipped.weapon, null);
        assert.equal(authored.inventory.contents.bitcoins, 3);

        game.placement.scripts.events.touch = { source:
            "spawn entity \"guard\" at cell 3 3 facing north as party variant \"solo\" into spawned " +
            'return spawned exists' };
        game.World.setObjectScripts(game.placement, game.placement.scripts);
        game.bridge.apply(game.World, game.map, game.player, true);
        game.map.touchEntitiesAt(game.player, 2, 1);
        const spawned = game.map.entities.find(entity =>
            entity.runtimeEntityId);
        assert.equal(spawned.party[0].equipped.weapon, "knife");
        assert.equal(spawned.inventory.contents.bitcoins, 8);
        assert.equal(spawned.inventory.contents.items.ration, 2);

        const saved = game.bridge.exportGameplayState();
        spawned.party[0].equipped.weapon = null;
        spawned.inventory.contents.bitcoins = 2;
        const changed = game.bridge.exportGameplayState();
        game.bridge.restoreGameplayState(saved);
        let restored = game.map.entities.find(entity =>
            entity.runtimeEntityId === spawned.runtimeEntityId);
        assert.equal(restored.party[0].equipped.weapon, "knife");
        assert.equal(restored.inventory.contents.bitcoins, 8);
        game.bridge.restoreGameplayState(changed);
        restored = game.map.entities.find(entity =>
            entity.runtimeEntityId === spawned.runtimeEntityId);
        assert.equal(restored.party[0].equipped.weapon, null);
        assert.equal(restored.inventory.contents.bitcoins, 2);
    });

test("spawned party variants are independent and persist their resolved state",
    () => {
        const game = fixture();
        assert.equal(game.World.setPartyMemberDefinition({
            id: "rat", name: "Rat", baseStats: { maxHp: 9 },
            scripts: { common: { source: "function squeak return 1 end" },
                events: {} },
        }), true);
        assert.equal(game.World.setPartyConfigurationDefinition({
            id: "rats", name: "Rats", variants: [{
                id: "solo", name: "Solo", members: [{
                    slotId: "rat_1", definitionId: "rat", overrides: {},
                }],
            }, {
                id: "pack", name: "Pack", members: [1, 2, 3].map(index => ({
                    slotId: `rat_${index}`,
                    definitionId: "rat",
                    overrides: { name: `Rat ${index}` },
                })),
            }],
        }), true);
        assert.equal(game.World.setEntityDefinition({
            id: "ratMob", name: "Rat Mob", mapCharacter: "R",
            partyConfigurationId: "rats",
        }), true);
        assert.equal(game.World.setEntityDefinition({
            id: "emptyHazard", name: "Empty Hazard", mapCharacter: "O",
        }), true);
        game.placement.scripts.events.touch = { source:
            "spawn entity \"ratMob\" at cell 1 1 facing north into first " +
            "spawn entity \"ratMob\" at cell 3 3 facing north as party variant \"pack\" into second " +
            "spawn entity \"ratMob\" at cell 2 3 facing north as party variant \"typo\" " +
            "spawn entity \"emptyHazard\" at cell 1 3 facing north as party variant \"unused\" " +
            'return second exists' };
        game.World.setObjectScripts(game.placement, game.placement.scripts);
        game.bridge.apply(game.World, game.map, game.player, true);
        assert.equal(game.map.touchEntitiesAt(game.player, 2, 1), true);

        const spawned = game.map.entities.filter(entity =>
            entity.runtimeEntityId).sort((first, second) =>
            first.runtimeEntityId.localeCompare(second.runtimeEntityId));
        assert.deepEqual(plain(spawned.map(entity => entity.party.length)),
            [1, 3, 1, 0]);
        assert.notEqual(spawned[0].party[0], spawned[1].party[0]);
        assert.notEqual(spawned[0].party[0].assignmentId,
            spawned[1].party[0].assignmentId);
        spawned[1].party[0].stats.core.hp = 2;
        assert.equal(spawned[1].party[1].stats.core.hp, 9);
        assert.equal(spawned[0].party[0].stats.core.hp, 9);
        assert.equal(game.World.getScriptProgram(
            spawned[1].party[0].scriptOwner
        ).program.functions.squeak.instructions.length > 0, true);
        assert.equal(game.output.some(entry =>
            entry.code === "SPAWN_PARTY_VARIANT"), true);

        const beforeRejected = game.bridge.exportGameplayState();
        game.placement.scripts.events.touch.source =
            "spawn entity \"missing\" at cell 1 1 facing north " +
            "spawn entity \"ratMob\" at cell 0 0 facing north " +
            "spawn entity \"ratMob\" at cell 1 1 facing direction 4";
        game.World.setObjectScripts(game.placement, game.placement.scripts);
        game.bridge.apply(game.World, game.map, game.player, true);
        game.map.touchEntitiesAt(game.player, 2, 1);
        const afterRejected = game.bridge.exportGameplayState();
        assert.equal(afterRejected.runtimeEntities.length,
            beforeRejected.runtimeEntities.length);
        assert.equal(afterRejected.partyMembers.length,
            beforeRejected.partyMembers.length);

        const saved = afterRejected;
        assert.equal(saved.runtimeEntities[0].partyVariantId, "solo");
        assert.equal(saved.runtimeEntities[1].partyVariantId, "pack");
        const other = game.World.createMap(game.region.id, "Other", 5, 5);
        other.addEntity(game.player, 2, 2, 0);
        game.bridge.apply(game.World, other, game.player, true);
        game.bridge.apply(game.World, game.map, game.player, true);
        let restored = game.map.entities.find(entity =>
            entity.runtimeEntityId === spawned[1].runtimeEntityId);
        assert.equal(restored.party[0].stats.core.hp, 2);

        const configuration = structuredClone(
            game.World.getPartyConfigurationDefinition("rats"));
        configuration.variants.reverse();
        assert.equal(game.World.setPartyConfigurationDefinition(
            configuration), true);
        game.placement.scripts.events.touch.source =
            "spawn entity \"ratMob\" at cell 3 2 facing north into next " +
            'return next exists';
        game.World.setObjectScripts(game.placement, game.placement.scripts);
        game.bridge.apply(game.World, game.map, game.player, true);
        game.map.touchEntitiesAt(game.player, 2, 1);
        const newest = game.map.entities.filter(entity =>
            entity.runtimeEntityId).sort((first, second) =>
            first.runtimeEntityId.localeCompare(second.runtimeEntityId)).at(-1);
        assert.equal(newest.party.length, 3);
        restored = game.map.entities.find(entity =>
            entity.runtimeEntityId === spawned[0].runtimeEntityId);
        assert.equal(restored.party.length, 1);

        restored.party[0].stats.core.hp = 1;
        game.bridge.restoreGameplayState(saved);
        restored = game.map.entities.find(entity =>
            entity.runtimeEntityId === spawned[1].runtimeEntityId);
        assert.equal(restored.party[0].stats.core.hp, 2);
        assert.equal(game.bridge.exportGameplayState().runtimeEntities.some(
            record => record.partyVariantId === "pack" &&
                record.partyAssignments.length === 3
        ), true);
    });

test("Before Move and After Move bracket committed coordinate changes", () => {
    const game = fixture({
        beforeMove: 'print "before {{ event fromX }},{{ event fromY }} ' +
            '{{ event toX }},{{ event toY }} {{ event direction }} @{{ @guard x }},{{ @guard y }}"',
        afterMove: 'print "after {{ event fromX }},{{ event fromY }} ' +
            '{{ event toX }},{{ event toY }} {{ event direction }} @{{ @guard x }},{{ @guard y }}"',
    });
    const order = [];
    const beforeMove = game.entity.onBeforeMove;
    const afterMove = game.entity.onAfterMove;
    const entityMoved = game.map.entityMoved.bind(game.map);
    const triggerEnterEvents = game.map.triggerEnterEventsForActor.bind(game.map);
    game.entity.onBeforeMove = (...args) => {
        order.push("before");
        return beforeMove(...args);
    };
    game.map.entityMoved = (...args) => {
        order.push("moved");
        return entityMoved(...args);
    };
    game.entity.onAfterMove = (...args) => {
        order.push("after");
        return afterMove(...args);
    };
    game.map.triggerEnterEventsForActor = (...args) => {
        order.push("enter");
        return triggerEnterEvents(...args);
    };
    game.entity.setCoordinate(game.map, { x: 3, y: 1 });
    assert.deepEqual(order, ["before", "moved", "after", "enter"]);
    assert.deepEqual(game.output.map(entry => entry.message), [
        "before 2,1 3,1 east @2,1",
        "after 2,1 3,1 east @3,1",
    ]);
    assert.equal(game.entity.stepsTakenOnCurrentFloor, 1);

    game.output.length = 0;
    game.entity.setCoordinate(game.map, { x: 3, y: 1 });
    game.entity.teleportTo(2, 1);
    game.map.updateCell(2, 0, { isWall: true });
    assert.equal(game.entity.moveForward(game.map), false);
    assert.equal(game.output.length, 0);
});

test("After Move emits one footstep from each committed destination", () => {
    const game = fixture({
        afterMove: 'emit sound "footstep"',
        hear: 'print "step {{ event sourceX }},{{ event sourceY }}"',
    });
    game.entity.hearingRange = 8;
    game.entity.hearingSensitivity = 1;
    assert.equal(game.World.setSoundEffectDefinition({
        id: "footstep", name: "Footstep", src: "missing.wav",
        spatial: { propagationMode: "direct",
            baseAmplitude: 1, distanceLoss: 0, wallTransmission: 1 },
    }), true);
    game.entity.setCoordinate(game.map, { x: 3, y: 1 });
    assert.equal(game.output.filter(entry =>
        entry.message === "step 3,1").length, 1);
    game.entity.setCoordinate(game.map, { x: 3, y: 1 });
    game.entity.teleportTo(2, 1);
    assert.equal(game.output.filter(entry =>
        entry.message?.startsWith("step ")).length, 1);
});

test("cell environment commands immediately mutate and persist map state", () => {
    const game = fixture({ touch:
        "set cell lighting 1 1 0.4 0.3 0.2 " +
        "set cell fog 1 1 0.7 0.3 0.4 0.5 " +
        "set cell particle density at 1 1 to 0.8 " +
        "set cell particles color 1 1 0.2 0.6 1 " +
        "set cell particles vertical speed 1 1 -2" });
    const perceptionRevision = game.map.perceptionRevision;
    game.map.touchEntitiesAt(game.player, 2, 1);
    const cell = game.map.getCell(1, 1);
    assert.deepEqual(plain(cell.ambientLight), { r: 0.4, g: 0.3, b: 0.2 });
    assert.equal(cell.fogDensity, 0.7);
    assert.deepEqual(plain(cell.fogColor), { r: 0.3, g: 0.4, b: 0.5 });
    assert.equal(cell.atmosphericParticles.density, 0.8);
    assert.deepEqual(plain(cell.atmosphericParticles.color),
        { r: 0.2, g: 0.6, b: 1 });
    assert.equal(cell.atmosphericParticles.verticalSpeed, -2);
    assert.equal(game.map.hasActiveAtmosphericParticles(), true);
    assert.equal(game.map.perceptionRevision, perceptionRevision + 5);
    assert.equal(game.getAppearanceChanges(), 5);
    assert.equal(game.map.exportRuntimeCellOverrides().length, 1);
});

test("touch remains blocking when legacy placement collision is false", () => {
    const game = fixture({
        touch: 'print "touch"',
        enter: 'increment visits print "enter {{ visits }} at {{ @player y }}"',
    }, { blocksMovement: false });
    assert.equal(game.map.touchEntitiesAt(game.player, 2, 1), true);
    assert.equal(game.map.isObstructed(2, 1), true);
    assert.equal(game.map.cellIsOccupied(2, 1), true);
    assert.deepEqual(game.output.map(entry => entry.message), ["touch"]);
});

test("enter-only instances default to walk-through and do not warn about touch", () => {
    const game = fixture({ enter: 'print "entered"' });
    assert.equal(game.entity.blocksMovement, undefined);
    assert.equal(game.entity.onTouch, undefined);
    game.map.touchEntitiesAt(game.player, 2, 1);
    game.player.setCoordinate(game.map, { x: 2, y: 1 });
    assert.deepEqual(game.output.map(entry => entry.message), ["entered"]);
});

test("empty and missing handlers both leave placements inert", () => {
    const empty = fixture({ touch: "" });
    empty.map.touchEntitiesAt(empty.player, 2, 1);
    assert.equal(empty.output.length, 0);
    const missing = fixture();
    missing.map.touchEntitiesAt(missing.player, 2, 1);
    assert.equal(missing.output.length, 0);
});

test("compile/runtime errors are visible and do not strand movement dispatch", () => {
    const game = fixture({ touch: "set visits = 1" });
    assert.doesNotThrow(() => game.map.touchEntitiesAt(game.player, 2, 1));
    assert.equal(game.output[0].level, "error");
    game.placement.scripts.events.touch.source = "increment visits\nreturn 1 / 0";
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    game.bridge.apply(game.World, game.map, game.player, true);
    game.map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(game.output.at(-1).code, "DIVISION_BY_ZERO");
    game.placement.scripts.events.touch.source = 'print "fixed"';
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    game.bridge.apply(game.World, game.map, game.player, true);
    game.map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(game.output.at(-1).message, "fixed");
});

test("actor references and explicitly scoped world/map state are exposed", () => {
    const game = fixture({ touch: `
        if actor is @player then
            increment map variable contacts increment world variable contacts
            print "{{ event name }} {{ map variable contacts }} {{ world variable contacts }}"
        end
    ` });
    game.map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(game.output[0].message, "touch 1 1");
});

test("the targeted Party Member receives order-independent Persuade phrases",
    async () => {
        const game = fixture({ persuade: `
            if player used utterance "ancient_name" and
                player used utterance "grufta" and
                player used utterance "klik" then
                return "join"
            end
            return "reject"
        ` }, {}, true);
        const result = await game.bridge.dispatchPersuade(
            game.actor,
            game.target,
            [
                { id: "ancient_name" },
                { id: "grufta" },
                { id: "klik" },
            ],
            game.battle
        );
        assert.equal(result, "join", JSON.stringify(game.output));
    });

test("entities without Persuade scripts defer to normal behavior", async () => {
    const game = fixture({ touch: 'print "hello"' }, {}, true);
    assert.equal(await game.bridge.dispatchPersuade(
        game.actor,
        game.target,
        [{ id: "one" }, { id: "two" }, { id: "three" }],
        game.battle
    ), null);
    assert.deepEqual(game.output, []);
});

test("party-member scripts default say to that member instead of its leader",
    async () => {
        const game = fixture({ persuade:
            'say "My line" return "spoken"' }, {}, true);
        const decoyLeader = game.PartyMemberBuilder("Decoy");
        decoyLeader.type = "decoy";
        decoyLeader.parent = game.entity;
        decoyLeader.say = () => assert.fail("entity leader must not speak");
        game.entity.party.unshift(decoyLeader);
        let finishSpeech;
        game.target.say = (message, showPortrait, onComplete) => {
            assert.equal(message, "My line");
            assert.equal(showPortrait, true);
            finishSpeech = onComplete;
        };
        const pending = game.bridge.dispatchPersuade(
            game.actor, game.target, [], game.battle
        );
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(typeof finishSpeech, "function");
        finishSpeech();
        assert.equal(await pending, "spoken");
    });

test("sight events emit classification transitions with read-only facts", () => {
    const game = fixture({
        sightEnter: 'print "{{ event name }} {{ event sightClassification }} ' +
            '{{ event previousSightClassification }} ' +
            "{{ entity name target }} " +
            "{{ entity name actor }}\"",
        sightChange: 'print "{{ event name }} {{ event sightClassification }}"',
        sightLeave: 'print "{{ event name }} {{ event sightClassification }}"',
    });
    game.entity.sightRange = 8;
    game.entity.sightSensitivity = 2;
    game.entity.fieldOfView = 90;
    game.entity.direction = 0;
    game.bridge.updateSightPerception(0, { force: true, silent: true });

    game.entity.direction = 2;
    game.map.entityChanged(game.entity);
    assert.equal(game.map.observeEntity(game.entity, game.player, {
        thresholds: game.World.sensory.sight,
        timeMs: 1,
    }).classification, "clear");
    assert.equal(game.bridge.updateSightPerception(1, { force: true }), 1,
        JSON.stringify(game.output));
    assert.equal(game.output.at(-1).message,
        "sightEnter clear hidden Adventurer Guard");

    // Only the target-side half of this cell is traversed by the sight ray.
    game.map.updateCell(game.player.x, game.player.y, { fogDensity: 1 });
    assert.equal(game.bridge.updateSightPerception(2, { force: true }), 1);
    assert.equal(game.output.at(-1).message, "sightChange ambiguous");

    game.entity.direction = 0;
    game.map.entityChanged(game.entity);
    assert.equal(game.bridge.updateSightPerception(3, { force: true }), 1);
    assert.equal(game.output.at(-1).message, "sightLeave hidden");
    assert.equal(game.bridge.updateSightPerception(4, { force: true }), 0);
});

test("spatial emission dispatches one Hear event with acoustic facts", () => {
    const game = fixture({ hear:
        'print "{{ event sound }} {{ event relativeDirection }} ' +
        '{{ event sourceX }},{{ event sourceY }} ' +
        '{{ event soundEventId }}"' });
    game.entity.hearingRange = 8;
    game.entity.hearingSensitivity = 1;
    game.entity.direction = 2;
    assert.equal(game.World.setSoundEffectDefinition({
        id: "step", name: "Step", src: "missing.wav",
        spatial: { propagationMode: "direct",
            baseAmplitude: 1, distanceLoss: 0.1,
            wallTransmission: 1 },
    }), true);
    assert.equal(game.bridge.emitSoundAt(
        "step", game.player.x, game.player.y, game.player
    ), true);
    assert.match(game.output.at(-1).message,
        /^step front 2,2 soundEvent_\d+$/);
});

test("sound definitions always serialize spatial defaults without diegetic", () => {
    const game = fixture();
    assert.equal(game.World.setSoundEffectDefinition({
        id: "fresh", name: "Fresh", src: "fresh.wav",
    }), true);
    const fresh = game.World.getSoundEffectDefinition("fresh");
    assert.equal(fresh.spatial.propagationMode, "environment");
    assert.equal(Object.hasOwn(fresh.spatial, "diegetic"), false);
    assert.equal(game.World.setSoundEffectDefinition({
        id: "legacy", name: "Legacy", src: "legacy.wav",
        spatial: { diegetic: false, propagationMode: "direct" },
    }), true);
    const serialized = plain(game.World.toData().soundEffectDefinitions);
    assert.equal(serialized.legacy.spatial.propagationMode, "direct");
    assert.equal(Object.hasOwn(serialized.legacy.spatial, "diegetic"), false);
});

test("emit sound resolves bare, entity, and cell sources through Hear", () => {
    const game = fixture({
        touch: 'emit sound "step" emit sound "step" from @player ' +
            'emit sound "step" from cell 2, 2',
        hear: 'print "{{ event sourceX }},{{ event sourceY }}"',
    });
    game.entity.hearingRange = 8;
    game.entity.hearingSensitivity = 1;
    assert.equal(game.World.setSoundEffectDefinition({
        id: "step", name: "Step", src: "missing.wav",
        spatial: { propagationMode: "direct",
            baseAmplitude: 1, distanceLoss: 0, wallTransmission: 1 },
    }), true);
    assert.equal(typeof game.entity.onTouch, "function", JSON.stringify(game.output));
    game.entity.onTouch(game.map, game.player);
    assert.deepEqual(game.output.filter(entry => entry.code === "PRINT")
        .map(entry => entry.message), ["2,1", "2,2", "2,2"],
        JSON.stringify(game.output));
});

test("repeating emitters are idempotent and stops remain owner scoped", () => {
    const game = fixture({ touch:
        'emit repeating sound "wind" from cell 1, 2 ' +
        'emit repeating sound "wind" from cell 1, 2 ' +
        'emit repeating sound "wind" from cell 1, 2' });
    game.World.setSoundEffectDefinition({
        id: "wind", name: "Wind", src: "wind.wav",
        spatial: { propagationMode: "direct", loudness: 1 },
    });
    game.player.hearingRange = 10;
    game.player.hearingSensitivity = 1;
    const stops = [];
    game.bridge.audio.playPersistentSpatialSound = (
        definition, result, playback
    ) => {
        playback.onStarted({ duration: 10, offset: 0 });
        return playback.voiceId;
    };
    game.bridge.audio.stopSpatialVoice = (id, graceful) => {
        stops.push([id, graceful]);
        return true;
    };
    game.entity.onTouch(game.map, game.player);
    const [emitter] = game.bridge.getSpatialEmitters();
    assert.equal(game.bridge.getSpatialEmitters().length, 1);
    assert.equal(emitter.soundId, "wind");
    assert.equal(emitter.repeating, true);
    assert.equal(emitter.state, "active");

    const updates = [];
    game.bridge.audio.updateSpatialVoice = (id, result) => {
        updates.push([id, result.relativeBearing, result.perceivedAmplitude]);
        return true;
    };
    assert.equal(game.bridge.updateSpatialAudio({ force: true }), 1);
    game.player.turnRight();
    assert.equal(game.bridge.updateSpatialAudio(), 1);
    assert.equal(updates.length, 2);
    assert.ok(updates.every(update => update[0] === emitter.id));
    assert.notEqual(updates[0][1], updates[1][1]);

    assert.equal(game.bridge.stopSpatialSound("wind",
        { kind: "cell", x: 1, y: 2 }, true,
        { owner: emitter.owner, origin: {} }), true);
    assert.equal(game.bridge.getSpatialEmitters()[0].state,
        "pendingNaturalStop");
    assert.deepEqual(stops, [[emitter.id, true]]);

    assert.equal(game.bridge.stopSpatialSound(false, { kind: "any" }, false,
        { owner: {}, origin: {} }), true);
    assert.equal(game.bridge.getSpatialEmitters().length, 1,
        "a different owner cannot stop the emitter");
    game.bridge.stopSpatialSound(false, { kind: "any" }, false,
        { owner: emitter.owner, origin: {} });
    assert.equal(game.bridge.getSpatialEmitters().length, 0);
});

test("spatial speech retains one voice and follows listener and speaker movement",
    () => {
    const game = fixture();
    game.player.hearingRange = 10;
    game.player.hearingSensitivity = 1;
    const starts = [];
    const updates = [];
    game.bridge.audio.playSpatialSpeech = (samples, result, playback) => {
        starts.push({ samples, result, playback });
        playback.onStarted();
        return playback.voiceId;
    };
    game.bridge.audio.updateSpatialVoice = (id, result, acousticProfile) => {
        updates.push({ id, result, acousticProfile });
        return true;
    };
    let ended = 0;
    const samples = vm.runInContext(
        "new Float32Array([0, 0.25, -0.25])", game.context
    );
    const playback = game.bridge.playSpatialSpeech(samples, {
        sourceEntity: game.entity,
        getAcousticProfile: () => ({ wetGain: 0.1, dryGain: 0.98,
            delayTimeSeconds: 0.01, decay: 0.2, totalDelays: 2,
            lowpassFilterCutoffHz: 18000 }),
        onEnded: () => ended++,
    });
    assert.match(playback.id, /^spatialSpeech_/);
    assert.equal(starts.length, 1);
    assert.equal(starts[0].result.propagationMode, "environment");
    assert.equal(game.bridge.getSpatialEmitters()[0].state, "active");

    game.bridge.updateSpatialAudio({ force: true });
    const first = updates.at(-1);
    game.player.setCoordinate(game.map, { x: 4, y: 4 });
    game.bridge.updateSpatialAudio();
    const far = updates.at(-1);
    assert.equal(far.id, playback.id);
    assert.ok(far.result.perceivedAmplitude < first.result.perceivedAmplitude);
    game.player.setCoordinate(game.map, { x: 2, y: 2 });
    game.bridge.updateSpatialAudio();
    const nearAgain = updates.at(-1);
    assert.equal(nearAgain.id, playback.id);
    assert.ok(nearAgain.result.perceivedAmplitude >
        far.result.perceivedAmplitude);
    game.player.turnRight();
    game.bridge.updateSpatialAudio();
    assert.equal(updates.at(-1).id, playback.id);
    assert.notEqual(updates.at(-1).result.relativeBearing,
        first.result.relativeBearing);
    game.entity.setCoordinate(game.map, { x: 3, y: 1 });
    game.bridge.updateSpatialAudio();
    assert.equal(updates.at(-1).result.sourceX, 3);
    assert.equal(updates.at(-1).acousticProfile.wetGain, 0.1);
    const beforeGeometryChange = updates.length;
    game.map.updateCell(0, 0, { isWall: true });
    game.bridge.updateSpatialAudio();
    assert.equal(updates.length, beforeGeometryChange + 1,
        "geometry revision invalidates spatial propagation");

    starts[0].playback.onEnded();
    assert.equal(ended, 1);
    assert.equal(game.bridge.getSpatialEmitters().length, 0);
});

test("spatial speech profile failure is atomic and reports only an error", () => {
    const game = fixture();
    const stops = [];
    let starts = 0;
    let ended = 0;
    const errors = [];
    game.bridge.audio.playSpatialSpeech = () => {
        starts++;
        return true;
    };
    game.bridge.audio.stopSpatialVoice = id => {
        stops.push(id);
        return true;
    };
    const samples = vm.runInContext("new Float32Array([1])", game.context);
    const result = game.bridge.playSpatialSpeech(samples, {
        sourceEntity: game.entity,
        getAcousticProfile: () => { throw new Error("profile failed"); },
        onEnded: () => ended++,
        onError: error => errors.push(error.message),
    });
    assert.equal(result, false);
    assert.equal(starts, 0);
    assert.equal(stops.length, 1);
    assert.deepEqual(errors, ["profile failed"]);
    assert.equal(ended, 0);
    assert.equal(game.bridge.getSpatialEmitters().length, 0);
});

test("throwing spatial speech adapter removes its partially started voice",
    () => {
    const game = fixture();
    const stops = [];
    let controls = null;
    let ended = 0;
    const errors = [];
    game.bridge.audio.playSpatialSpeech = (samples, result, playback) => {
        controls = playback;
        playback.onStarted();
        throw new Error("adapter failed");
    };
    game.bridge.audio.stopSpatialVoice = id => {
        stops.push(id);
        return true;
    };
    const samples = vm.runInContext("new Float32Array([1])", game.context);
    assert.equal(game.bridge.playSpatialSpeech(samples, {
        sourceEntity: game.entity,
        onEnded: () => ended++,
        onError: error => errors.push(error.message),
    }), false);
    assert.equal(stops.length, 1);
    assert.deepEqual(errors, ["adapter failed"]);
    assert.equal(ended, 0);
    assert.equal(game.bridge.getSpatialEmitters().length, 0);
    controls.onStarted();
    controls.onEnded();
    controls.onFailed(new Error("late failure"));
    assert.equal(stops.length, 2, "a late start is immediately stopped");
    assert.deepEqual(errors, ["adapter failed"]);
    assert.equal(ended, 0);
});

test("synchronous spatial speech rejection settles exactly once", () => {
    const game = fixture();
    let controls = null;
    let ended = 0;
    const errors = [];
    game.bridge.audio.playSpatialSpeech = (samples, result, playback) => {
        controls = playback;
        playback.onFailed(new Error("rejected"));
        return false;
    };
    game.bridge.audio.stopSpatialVoice = () => true;
    const samples = vm.runInContext("new Float32Array([1])", game.context);
    assert.equal(game.bridge.playSpatialSpeech(samples, {
        sourceEntity: game.entity,
        onEnded: () => ended++,
        onError: error => errors.push(error.message),
    }), false);
    controls.onStarted();
    controls.onEnded();
    controls.onFailed(new Error("late rejection"));
    assert.deepEqual(errors, ["rejected"]);
    assert.equal(ended, 0);
    assert.equal(game.bridge.getSpatialEmitters().length, 0);
});

test("spatial speech crosses hearing range without restarting its voice", () => {
    const game = fixture();
    game.player.hearingRange = 2;
    game.player.hearingSensitivity = 1;
    game.player.setCoordinate(game.map, { x: 4, y: 4 });
    const starts = [];
    const updates = [];
    game.bridge.audio.playSpatialSpeech = (samples, result, playback) => {
        starts.push({ result, playback });
        playback.onStarted();
        return playback.voiceId;
    };
    game.bridge.audio.updateSpatialVoice = (id, result) => {
        updates.push({ id, result });
        return true;
    };
    let ended = 0;
    const samples = vm.runInContext("new Float32Array([1])", game.context);
    const playback = game.bridge.playSpatialSpeech(samples, {
        sourceEntity: game.entity,
        onEnded: () => ended++,
    });
    assert.equal(starts[0].result.perceivedAmplitude, 0);

    game.player.setCoordinate(game.map, { x: 2, y: 2 });
    game.bridge.updateSpatialAudio();
    assert.equal(updates.at(-1).id, playback.id);
    assert.ok(updates.at(-1).result.perceivedAmplitude > 0);
    game.player.setCoordinate(game.map, { x: 4, y: 4 });
    game.bridge.updateSpatialAudio();
    assert.equal(updates.at(-1).result.perceivedAmplitude, 0);
    assert.equal(starts.length, 1);
    assert.equal(ended, 0);
    assert.equal(game.bridge.getSpatialEmitters().length, 1);

    starts[0].playback.onEnded();
    assert.equal(ended, 1);
});

test("player-party spatial speech is centered at full local gain", () => {
    const game = fixture();
    game.player.hearingRange = 1;
    game.player.hearingSensitivity = 1;
    let initial = null;
    game.bridge.audio.playSpatialSpeech = (samples, result, playback) => {
        initial = result;
        playback.onStarted();
        return playback.voiceId;
    };
    const samples = vm.runInContext("new Float32Array([1])", game.context);
    const playback = game.bridge.playSpatialSpeech(samples, {
        sourceEntity: game.player,
    });
    assert.ok(playback);
    assert.equal(initial.perceivedAmplitude, 1);
    assert.equal(initial.relativeBearing, 0);
    playback.stop();
});

test("removing a speech source tears down once and ignores late callbacks", () => {
    const game = fixture();
    game.player.hearingRange = 10;
    let controls = null;
    const stopped = [];
    game.bridge.audio.playSpatialSpeech = (samples, result, playback) => {
        controls = playback;
        playback.onStarted();
        return playback.voiceId;
    };
    game.bridge.audio.stopSpatialVoice = id => {
        stopped.push(id);
        return true;
    };
    let ended = 0;
    let failed = 0;
    const samples = vm.runInContext("new Float32Array([1])", game.context);
    const playback = game.bridge.playSpatialSpeech(samples, {
        sourceEntity: game.entity,
        onEnded: () => ended++,
        onError: () => failed++,
    });
    game.map.detachEntity(game.entity);
    game.bridge.updateSpatialAudio();
    assert.deepEqual(stopped, [playback.id]);
    assert.equal(ended, 1);
    assert.equal(game.bridge.getSpatialEmitters().length, 0);
    controls.onEnded();
    controls.onFailed(new Error("late rejection"));
    assert.equal(ended, 1);
    assert.equal(failed, 0);
});

test("map transition stops spatial speech and settles late playback once", () => {
    const game = fixture();
    game.player.hearingRange = 10;
    let controls = null;
    const stopped = [];
    game.bridge.audio.playSpatialSpeech = (samples, result, playback) => {
        controls = playback;
        playback.onStarted();
        return playback.voiceId;
    };
    game.bridge.audio.stopSpatialVoice = id => {
        stopped.push(id);
        return true;
    };
    let ended = 0;
    let failed = 0;
    const samples = vm.runInContext("new Float32Array([1])", game.context);
    const playback = game.bridge.playSpatialSpeech(samples, {
        sourceEntity: game.entity,
        onEnded: () => ended++,
        onError: () => failed++,
    });
    const other = game.World.createMap(game.region.id, "Speech Other", 5, 5);
    other.addEntity(game.player, 2, 2, 0);
    game.bridge.apply(game.World, other, game.player, true);
    assert.deepEqual(stopped, [playback.id]);
    assert.equal(ended, 1);
    assert.equal(game.bridge.getSpatialEmitters().length, 0);

    controls.onFailed(new Error("late map playback rejection"));
    controls.onEnded();
    assert.equal(ended, 1);
    assert.equal(failed, 0);
});

test("map transition cancels queued speech before emitter callbacks run", () => {
    const game = fixture();
    const speech = game.SpeechSynthesizer;
    const controls = [];
    const completed = [];
    const cancellationStates = [];
    const stops = [];
    speech.setMode("queue");
    speech.setSpatialPlayback((samples, options) =>
        game.bridge.playSpatialSpeech(samples, options));
    game.bridge.audio.playSpatialSpeech = (samples, result, playback) => {
        controls.push(playback);
        playback.onStarted();
        return playback.voiceId;
    };
    game.bridge.audio.stopSpatialVoice = id => {
        stops.push(id);
        return true;
    };
    speech.speak("A", {}, () => {
        completed.push("A");
        cancellationStates.push(speech._isStopping);
        speech.speak("old callback", {}, () => completed.push("old callback"), {
            spatialSource: game.entity,
        });
    }, { spatialSource: game.entity });
    speech.speak("B", {}, () => completed.push("B"), {
        spatialSource: game.entity,
    });
    speech.speak("C", {}, () => completed.push("C"), {
        spatialSource: game.entity,
    });

    const other = game.World.createMap(game.region.id, "Queue Other", 5, 5);
    other.addEntity(game.player, 2, 2, 0);
    game.bridge.apply(game.World, other, game.player, true);
    assert.deepEqual(cancellationStates, [true]);
    assert.deepEqual(completed, ["A", "B", "C"]);
    assert.equal(controls.length, 1);
    assert.equal(stops.length, 1);
    assert.equal(speech.isSpeaking, false);
    assert.equal(speech.queue.length, 0);
    assert.equal(game.bridge.getSpatialEmitters().length, 0);
    controls[0].onStarted();
    controls[0].onEnded();
    controls[0].onFailed(new Error("late old-map failure"));
    assert.equal(controls.length, 1);
    assert.deepEqual(completed, ["A", "B", "C"]);
});

test("removing a speaker cancels its queued speech before cleanup", () => {
    const game = fixture();
    const speech = game.SpeechSynthesizer;
    const controls = [];
    const completed = [];
    speech.setMode("queue");
    speech.setSpatialPlayback((samples, options) =>
        game.bridge.playSpatialSpeech(samples, options));
    game.bridge.audio.playSpatialSpeech = (samples, result, playback) => {
        controls.push(playback);
        playback.onStarted();
        return playback.voiceId;
    };
    game.bridge.audio.stopSpatialVoice = () => true;
    speech.speak("A", {}, () => completed.push("A"), {
        spatialSource: game.entity,
    });
    speech.speak("B", {}, () => completed.push("B"), {
        spatialSource: game.entity,
    });
    game.map.detachEntity(game.entity);
    game.bridge.updateSpatialAudio();
    assert.deepEqual(completed, ["A", "B"]);
    assert.equal(controls.length, 1);
    assert.equal(speech.isSpeaking, false);
    assert.equal(speech.queue.length, 0);
    assert.equal(game.bridge.getSpatialEmitters().length, 0);
});

test("direct play does not propagate and missing emit sources fail cleanly", () => {
    const game = fixture({
        touch: 'play sound "step"',
        hear: 'print "heard"',
    });
    game.entity.hearingRange = 8;
    assert.equal(game.World.setSoundEffectDefinition({
        id: "step", name: "Step", src: "missing.wav",
        spatial: { propagationMode: "direct",
            baseAmplitude: 1, distanceLoss: 0, wallTransmission: 1 },
    }), true);
    game.entity.onTouch(game.map, game.player);
    assert.equal(game.output.some(entry => entry.message === "heard"), false);
    assert.equal(game.bridge.emitSound("step", { kind: "eventEntity" }, {
        owner: false, origin: { owner: "test", event: "test" },
    }), false);
    assert.equal(game.output.at(-1).code, "SOUND_SOURCE");
});

test("recursive Hear emission is rejected by causal ancestry", () => {
    const game = fixture({ hear: 'emit sound "echo"' });
    game.entity.hearingRange = 8;
    game.entity.hearingSensitivity = 1;
    assert.equal(game.World.setSoundEffectDefinition({
        id: "echo", name: "Echo", src: "missing.wav",
        spatial: { propagationMode: "direct",
            baseAmplitude: 1, distanceLoss: 0, wallTransmission: 1 },
    }), true);
    assert.equal(game.bridge.emitSoundAt("echo", game.entity.x, game.entity.y,
        game.entity), true);
    assert.equal(game.output.at(-1).code, "EVENT_CYCLE");
});

test("a stationary authored placement Acts with direct and spatial sound", () => {
    const game = fixture({
        act: 'increment actions play sound "wail" emit sound "wail"',
        hear: 'print "heard {{ event sourceX }},{{ event sourceY }}"',
    });
    game.entity.hearingRange = 8;
    game.entity.hearingSensitivity = 1;
    assert.equal(game.World.setSoundEffectDefinition({
        id: "wail", name: "Wail", src: "missing.wav",
        spatial: { propagationMode: "direct",
            baseAmplitude: 1, distanceLoss: 0, wallTransmission: 1 },
    }), true);
    const direct = [];
    game.bridge.audio.playSound = (...args) => {
        direct.push(args);
        return true;
    };
    const before = [game.entity.x, game.entity.y,
        game.entity.stepsTakenOnCurrentFloor];
    game.entity.turnRight();
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard")
        .variables.actions, undefined);
    game.map.tickEntities();
    assert.deepEqual([game.entity.x, game.entity.y,
        game.entity.stepsTakenOnCurrentFloor], before);
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard")
        .variables.actions, 1);
    assert.equal(direct.length, 1);
    assert.equal(direct[0][0], "wail");
    assert.equal(direct[0][2].origin.event, "act");
    assert.equal(game.output.some(entry =>
        entry.message === "heard 2,1"), true, JSON.stringify(game.output));
});

test("Act follows committed movement without replacing movement callbacks", () => {
    const game = fixture({
        act: 'print "act"',
        movePlan: 'return "3, 1"',
        beforeMove: 'print "before"',
        afterMove: 'print "after"',
    });
    game.entity.direction = 1;
    game.map.updateEntities();
    assert.deepEqual(game.output.map(entry => entry.message),
        ["before", "after", "act"]);
    assert.deepEqual([game.entity.x, game.entity.y], [3, 1]);
});

test("Act is synchronous and reports event-specific suspension diagnostics", () => {
    const game = fixture({ act: "wait 1 milliseconds" });
    const result = game.World.getScriptProgram(game.placement);
    assert.equal(result.program, null);
    assert.equal(result.diagnostics[0].code, "HELPER_CONTEXT");
    assert.match(result.diagnostics[0].message,
        /wait is not available in act because act is synchronous/i);
});

test("authored and runtime entities share Explosion handler attachment", () => {
    const game = fixture({ explode: "increment explosions" });
    assert.equal(typeof game.entity.onExplode, "function");
    game.entity.onExplode(game.map, game.player);
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard")
        .variables.explosions, 1);

    game.World.setEntityDefinition({
        id: "powder", name: "Powder", mapCharacter: "P",
        scripts: { common: { source: "" }, events: {
            explode: { source: "increment explosions" },
        } },
    });
    game.placement.scripts.events.touch = {
        source: "spawn entity \"powder\" at cell 1 1 facing north",
    };
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    game.bridge.apply(game.World, game.map, game.player, true);
    game.map.entities.find(entity => entity.placementId === "guard")
        .onTouch(game.map, game.player);
    const runtime = game.map.entities.find(entity => entity.runtimeEntityId);
    assert.equal(typeof runtime.onExplode, "function");
    runtime.onExplode(game.map, game.player);
    assert.equal(game.bridge.inspectRuntimeEntity(runtime.runtimeEntityId)
        .variables.explosions, 1);
});

test("authored realtime scripts route blocked attempts to wall-impact once", () => {
    const game = fixture();
    const definition = game.World.getEntityDefinition("guard");
    game.World.setEntityDefinition({
        ...definition,
        realtimeMovement: { intervalMs: 500 },
        scripts: { common: { source: "" }, events: {
            movePlan: { source: "set nextY to y - 1 return cell at x nextY" },
            movementBlocked: { source: "trigger \"wallImpact\" on entity" },
            wallImpact: { source: "increment impacts" },
        } },
    });
    game.bridge.apply(game.World, game.map, game.player, true);
    const guard = game.map.entities.find(entity =>
        entity.placementId === "guard");
    assert.equal(guard.isRealtime, true);
    guard.direction = 0;
    game.map.moveRealtimeEntities();
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard")
        .variables.impacts, 1);
});

test("a stationary runtime entity can emit spatial sound from Act", () => {
    const game = fixture({
        touch: "spawn entity \"wailer\" at cell 2 2 facing north",
        hear: 'print "heard {{ event sourceX }},{{ event sourceY }}"',
    });
    game.entity.hearingRange = 8;
    game.entity.hearingSensitivity = 1;
    game.World.setEntityDefinition({
        id: "wailer", name: "Wailer", mapCharacter: "W",
        scripts: { common: { source: "" }, events: {
            act: { source: 'emit sound "wail"' },
        } },
    });
    assert.equal(game.World.setSoundEffectDefinition({
        id: "wail", name: "Wail", src: "missing.wav",
        spatial: { propagationMode: "direct",
            baseAmplitude: 1, distanceLoss: 0, wallTransmission: 1 },
    }), true);
    game.entity.onTouch(game.map, game.player);
    const wailer = game.map.entities.find(entity => entity.runtimeEntityId);
    assert.ok(wailer);
    const before = wailer.stepsTakenOnCurrentFloor;
    game.map.tickEntities();
    assert.equal(wailer.stepsTakenOnCurrentFloor, before);
    assert.equal(game.output.some(entry =>
        entry.message === "heard 2,2"), true, JSON.stringify(game.output));
});

test("Hear events use listener sensitivity and expose audible sound tags",
    () => {
        const game = fixture({ hear: `
            if event sound has tag "footstep" then
                if event sound has tag "gunshot" then
                    print "wrong tag"
                else
                    print "heard {{ event sound }} {{ event soundRecognition }} {{ event soundTags }}"
                end
            else
                print "wrong tags"
            end
        ` });
        game.entity.hearingRange = 8;
        game.entity.hearingSensitivity = 0;
        assert.equal(game.World.setSoundEffectDefinition({
            id: "guardStep", name: "Guard Step", src: "missing.wav",
            tags: ["footstep", "movement"],
            recognition: { recognitionThreshold: 0.3 },
            spatial: { propagationMode: "direct",
                baseAmplitude: 0.2, distanceLoss: 0,
                wallTransmission: 1 },
        }), true);

        assert.equal(game.bridge.emitSoundAt(
            "guardStep", game.player.x, game.player.y, game.player
        ), true);
        assert.equal(game.output.length, 0);

        game.entity.hearingSensitivity = 0.1;
        assert.equal(game.bridge.emitSoundAt(
            "guardStep", game.player.x, game.player.y, game.player
        ), true);
        assert.equal(game.output.at(-1).message,
            'heard guardStep recognized ["footstep","movement"]');
    });

test("source replacement preserves state and retires previous callback objects", () => {
    const game = fixture({ touch: "increment visits temporary scratch set scratch to 1" });
    game.map.touchEntitiesAt(game.player, 2, 1);
    const saved = plain(game.World.toData());
    saved.maps[0].entityPlacements[0].scripts.events.touch.source =
        'increment visits print "{{ visits }} {{ scratch }}"';
    assert.equal(game.World.fromData(saved), true);
    const map = game.World.maps[0];
    map.addEntity(game.player, 2, 2, 0);
    game.bridge.apply(game.World, map, game.player, true);
    assert.equal(game.entity.isActive, false);
    game.entity.onTouch(game.map, game.player);
    assert.equal(game.output.length, 0);
    map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(game.output.at(-1).message, "2 1");
    assert.equal(map.entities.filter(entity => entity.placementId).length, 1);
});

test("map unload clears temporary state while retaining persistent instance state", () => {
    const game = fixture({ touch: "increment visits temporary scratch " +
        'set scratch to 1 emit repeating sound "ambience"' });
    game.World.setSoundEffectDefinition({ id: "ambience", name: "Ambience",
        src: "ambience.wav", spatial: { propagationMode: "direct" } });
    game.player.hearingRange = 10;
    game.map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(game.bridge.getSpatialEmitters().length, 1);
    const other = game.World.createMap(game.region.id, "Other", 5, 5);
    other.addEntity(game.player, 2, 2, 0);
    game.bridge.apply(game.World, other, game.player, true);
    assert.equal(game.bridge.getSpatialEmitters().length, 0);
    const unloaded = game.bridge.inspectEntity(game.map.id, "guard");
    assert.equal(unloaded.active, false);
    assert.equal(unloaded.variables.visits, 1);
    assert.equal(Object.hasOwn(unloaded.variables, "scratch"), false);
    game.bridge.apply(game.World, game.map, game.player, true);
    game.map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard").variables.visits, 2);
});

test("entity lifecycle ordering is stable and instance handlers override defaults",
    () => {
    const game = fixture();
    const definition = game.World.getEntityDefinition("guard");
    game.World.setObjectScripts(definition, { events: {
        mapLoad: { source: 'print "entity default load"' },
        mapUnload: { source: 'print "entity default unload"' },
    } });
    game.map.addEntityPlacement("guard", 3, 1, { id: "guard_2" });
    game.World.setObjectScripts(game.World, { events: {
        mapLoad: { source: 'print "world load"' },
        mapUnload: { source: 'print "world unload"' },
    } });
    game.World.setObjectScripts(game.map, { events: {
        mapLoad: { source: 'print "map one load"' },
        mapUnload: { source: 'print "map one unload"' },
    } });
    // Reconstructing an unchanged map binds the new placement but is not a
    // lifecycle transition.
    game.bridge.apply(game.World, game.map, game.player, true);
    game.output.length = 0;

    const other = game.World.createMap(game.region.id, "Other", 5, 5);
    other.addEntityPlacement("guard", 1, 1, { id: "other_1" });
    const override = other.addEntityPlacement("guard", 3, 1, {
        id: "other_2", scripts: { events: {
            mapLoad: { source: 'print "entity override load"' },
        } },
    });
    game.World.setObjectScripts(override, override.scripts);
    game.World.setObjectScripts(other, { events: {
        mapLoad: { source: 'print "map two load"' },
        mapUnload: { source: 'print "map two unload"' },
    } });
    other.addEntity(game.player, 2, 2, 0);

    game.bridge.apply(game.World, other, game.player, true);

    assert.deepEqual(game.output.filter(entry => entry.code === "PRINT")
        .map(entry => entry.message), [
            "entity default unload", "entity default unload",
            "map one unload", "world unload",
            "world load", "map two load",
            "entity default load", "entity override load",
        ]);
});

test("all entity load handlers run when earlier handlers remove themselves", () => {
    const game = fixture();
    game.placement.scripts.events.mapLoad = { source:
        "print \"first\" remove entity" };
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    game.map.addEntityPlacement("guard", 3, 1, {
        id: "second", scripts: { events: { mapLoad: { source:
            "print \"second\" remove entity" } } },
    });
    game.output.length = 0;

    game.bridge.apply(game.World, game.map, game.player, false);

    assert.deepEqual(game.output.filter(entry => entry.code === "PRINT")
        .map(entry => entry.message), ["first", "second"]);
    assert.equal(game.map.entities.some(entity => entity.placementId), false);
});

test("restored runtime entities receive lifecycle events but fresh spawns do not",
    () => {
    const game = fixture({ touch:
        "spawn entity \"guard\" at cell 3 3 facing north into spawned return spawned exists" });
    const definition = game.World.getEntityDefinition("guard");
    definition.scripts.events.mapLoad = { source: 'print "entity load"' };
    definition.scripts.events.mapUnload = { source: 'print "entity unload"' };
    game.World.setObjectScripts(definition, definition.scripts);
    game.bridge.apply(game.World, game.map, game.player, true);
    game.output.length = 0;

    game.map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(game.map.entities.filter(entity =>
        entity.runtimeEntityId).length, 1);
    assert.equal(game.output.some(entry => entry.message === "entity load"),
        false);

    const other = game.World.createMap(game.region.id, "Other", 5, 5);
    other.addEntity(game.player, 2, 2, 0);
    game.bridge.apply(game.World, other, game.player, true);
    assert.equal(game.output.filter(entry =>
        entry.message === "entity unload").length, 2);

    game.bridge.apply(game.World, game.map, game.player, true);
    assert.equal(game.output.filter(entry =>
        entry.message === "entity load").length, 2);
});

test("entity lifecycle scripts reject suspending helpers", () => {
    const game = fixture();
    const definition = game.World.getEntityDefinition("guard");
    game.World.setObjectScripts(definition, { events: {
        mapLoad: { source: 'dialog "Not during activation"' },
    } });
    const result = game.World.getScriptProgram(definition);
    assert.equal(result.program, null);
    assert.equal(result.diagnostics[0].code, "HELPER_CONTEXT");
    assert.match(result.diagnostics[0].message, /not allowed in mapLoad/);
});

test("combat defeat dispatch is exactly once and ordinary removal is not defeat",
    () => {
    const defeated = fixture({ defeat: 'print "defeated"' });
    assert.equal(defeated.bridge.dispatchCombatDefeat(
        defeated.entity, defeated.player), true);
    assert.equal(defeated.bridge.dispatchCombatDefeat(
        defeated.entity, defeated.player), false);
    assert.equal(defeated.entity.isActive, false);
    assert.deepEqual(defeated.output.filter(entry => entry.code === "PRINT")
        .map(entry => entry.message), ["defeated"]);

    const removed = fixture({
        touch: "remove entity",
        defeat: 'print "wrong defeat"',
    });
    removed.map.touchEntitiesAt(removed.player, 2, 1);
    assert.equal(removed.entity.isActive, false);
    assert.equal(removed.output.some(entry =>
        entry.message === "wrong defeat"), false);
});

test("authored Merchant permadeath survives maps and a gameplay-state reload",
    () => {
    const game = fixture();
    game.load("scripts/engine/Battle/BattleSystem.js");
    const battle = vm.runInContext("BattleSystem", game.context);
    const worldVariables = () => game.bridge.exportSaveState().runtime.scopes
        .find(scope => scope.key === '["world"]').variables;

    assert.equal(game.World.setPartyMemberDefinition({
        id: "merchantMember", name: "Merchant",
        baseStats: { maxHp: 10, defense: 0, speed: 1 },
    }), true);
    assert.equal(game.World.setEntityDefinition({
        id: "guard", name: "Merchant", mapCharacter: "M",
        scripts: { events: {
            mapLoad: { source: "if world variable merchantDead then " +
                "remove entity end" },
            defeat: { source: "increment world variable merchantDefeats " +
                "set world variable merchantDead to true" },
        } },
    }), true);
    assert.ok(game.map.addPartyMemberAssignment(
        game.placement.id, "merchantMember"));

    const other = game.World.createMap(game.region.id, "Market", 5, 5);
    const otherMerchant = other.addEntityPlacement("guard", 1, 1, {
        id: "marketMerchant",
    });
    assert.ok(other.addPartyMemberAssignment(
        otherMerchant.id, "merchantMember"));
    assert.equal(game.World.setEntityDefinition({
        id: "witness", name: "Witness", mapCharacter: "W",
        scripts: { events: { mapLoad: { source:
            "increment world variable witnessLoads" } } },
    }), true);
    other.addEntityPlacement("witness", 3, 1, { id: "witness" });

    const hero = game.PartyMemberBuilder("Hero", {
        core: { hp: 10, maxHp: 10, defense: 0, strength: 10,
            persuasion: 0, endurance: 0, speed: 2, luck: 0 },
        progression: { level: 1, experience: 0, totalExperience: 0 },
    });
    game.player.addPartyMember(hero);
    game.bridge.apply(game.World, game.map, game.player, false);
    const merchant = game.map.entities.find(entity =>
        entity.placementId === game.placement.id);
    let combatDefeats = 0;
    battle.onEntityDefeat = (entity, actor) => {
        ++combatDefeats;
        game.bridge.dispatchCombatDefeat(entity, actor);
    };

    battle.startEncounter(game.player, merchant);
    merchant.party[0].damage(merchant.party[0].stats.core.hp);
    assert.equal(merchant.isAlive, true,
        "combat settlement owns final enemy deactivation");
    battle.settleBattleEntity(merchant);
    battle.settleBattleEntity(merchant);
    assert.equal(merchant.isActive, false);
    assert.equal(combatDefeats, 1);
    assert.equal(worldVariables().merchantDead, true);
    assert.equal(worldVariables().merchantDefeats, 1);

    other.addEntity(game.player, 2, 2, 0);
    game.bridge.apply(game.World, other, game.player, true);
    assert.equal(other.entities.some(entity =>
        entity.placementId === otherMerchant.id), false);
    assert.equal(other.entities.some(entity =>
        entity.placementId === "witness"), true);
    assert.equal(worldVariables().witnessLoads, 1);
    assert.equal(worldVariables().merchantDefeats, 1);
    const saved = game.bridge.exportGameplayState();

    // Save loading first binds the destination without lifecycle dispatch,
    // then restores scopes/entities and performs exactly one restored load.
    game.bridge.apply(game.World, other, game.player, false, {
        dispatchLifecycle: false,
    });
    game.bridge.restoreGameplayState(saved);
    game.bridge.dispatchRestoredMapLoad();
    assert.equal(other.entities.some(entity =>
        entity.placementId === otherMerchant.id), false);
    assert.equal(worldVariables().merchantDead, true);
    assert.equal(worldVariables().merchantDefeats, 1);
    assert.equal(worldVariables().witnessLoads, 2);
    assert.equal(combatDefeats, 1);

    game.bridge.apply(game.World, game.map, game.player, true);
    assert.equal(game.map.entities.some(entity =>
        entity.placementId === game.placement.id), false);
    game.bridge.apply(game.World, other, game.player, true);
    assert.equal(other.entities.some(entity =>
        entity.placementId === otherMerchant.id), false);
    assert.equal(worldVariables().merchantDefeats, 1);
});

test("reset clears preview variables and deleted placements lose their incarnation", () => {
    const game = fixture({ touch: "increment visits" });
    game.map.touchEntitiesAt(game.player, 2, 1);
    game.bridge.apply(game.World, game.map, game.player, false);
    game.map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard").variables.visits, 1);
    game.map.removeEntityPlacement("guard");
    game.bridge.apply(game.World, game.map, game.player, true);
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard"), null);
});

test("stacked blockers suppress entry; stacked walk-through handlers each run once", () => {
    const game = fixture({ enter: 'print "first"' });
    game.map.addEntityPlacement("guard", 2, 1, {
        id: "second", scripts: { events: { enter: { source: 'print "second"' } } },
    });
    game.bridge.apply(game.World, game.map, game.player, true);
    game.player.setCoordinate(game.map, { x: 2, y: 1 });
    assert.deepEqual(game.output.map(entry => entry.message), ["first", "second"]);
});

test("runtime hazards spawn, receive events, tick, and stay removed", () => {
    const game = fixture({ touch: "return false" });
    game.World.setEntityDefinition({
        id: "pit", name: "Pit", mapCharacter: "O", tags: ["hazard"],
        variables: { turns: 2, entered: 0, explosions: 0 },
        scripts: {
            common: { source: "" },
            events: {
                enter: { source: "increment entered" },
                explode: { source: "increment explosions" },
                act: { source: "decrement turns if turns is at most 0 then remove entity end" },
            },
        },
    });
    game.placement.scripts.events.touch.source =
        "spawn entity \"pit\" at cell 2 2 facing north into spawned " +
        "trigger \"explode\" on spawned " +
        "return spawned is tagged with \"hazard\"";
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    game.bridge.apply(game.World, game.map, game.player, true);

    const result = game.map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(result, true);
    const hazard = game.map.entities.find(entity => entity.runtimeEntityId);
    assert.ok(hazard);
    assert.equal(typeof hazard.onEnter, "function");
    const runtime = game.bridge.inspectRuntimeEntity(hazard.runtimeEntityId);
    assert.ok(runtime, JSON.stringify(game.bridge.exportGameplayState()));
    assert.equal(runtime.variables.entered, 1);
    assert.equal(runtime.variables.explosions, 1);

    game.map.tickEntities();
    assert.equal(hazard.isActive, true);
    game.map.tickEntities();
    assert.equal(hazard.isActive, false);
    game.map.clearDeactivatedEntities();
    game.bridge.apply(game.World, game.map, game.player, true);
    assert.equal(game.map.entities.some(entity => entity.runtimeEntityId), false);
    const saved = game.bridge.exportGameplayState();
    assert.equal(saved.runtimeEntities[0].state.isActive, false);
});

test("active runtime entities survive map revisits and gameplay saves", () => {
    const game = fixture({ touch:
        "spawn entity \"marker\" at cell 1 1 facing west into spawned return spawned exists" });
    game.World.setEntityDefinition({
        id: "marker", name: "Marker", mapCharacter: "M", tags: ["debris"],
        scripts: { common: { source: "" }, events: {} },
    });
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    game.bridge.apply(game.World, game.map, game.player, true);
    game.map.touchEntitiesAt(game.player, 2, 1);
    const spawned = game.map.entities.find(entity => entity.runtimeEntityId);
    assert.ok(spawned);
    const saved = game.bridge.exportGameplayState();

    const other = game.World.createMap(game.region.id, "Other", 5, 5);
    other.addEntity(game.player, 2, 2, 0);
    game.bridge.apply(game.World, other, game.player, true);
    assert.equal(other.entities.some(entity => entity.runtimeEntityId), false);
    game.bridge.apply(game.World, game.map, game.player, true);
    assert.equal(game.map.entities.some(entity =>
        entity.runtimeEntityId === spawned.runtimeEntityId), true);

    game.map.entities.find(entity => entity.runtimeEntityId).isActive = false;
    game.map.clearDeactivatedEntities();
    game.bridge.restoreGameplayState(saved);
    assert.equal(game.map.entities.some(entity =>
        entity.runtimeEntityId === spawned.runtimeEntityId), true);
});

test("the authored pit honors flying immunity and expires after three turns", () => {
    const game = fixture({ touch:
        "spawn entity \"pit\" at cell 2 2 facing north into spawned return spawned exists" });
    game.World.setEntityDefinition(starterWorldData().entityDefinitions.pit);
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    let flying = true;
    let dead = false;
    game.player.party.push({
        getEffectiveTrait: trait => flying && trait === "isFlying",
        damage: () => { dead = true; return true; },
        isDead: () => dead,
    });
    game.bridge.apply(game.World, game.map, game.player, true);
    game.map.touchEntitiesAt(game.player, 2, 1);
    const pit = game.map.entities.find(entity => entity.runtimeEntityId);
    assert.ok(pit);
    assert.equal(game.player.isAlive, true);
    game.map.tickEntities();
    game.map.tickEntities();
    assert.equal(pit.isActive, true);
    game.map.tickEntities();
    assert.equal(pit.isActive, false);

    flying = false;
    game.map.touchEntitiesAt(game.player, 2, 1);
    assert.equal(game.player.isAlive, false);
    const collapsedPit = game.bridge.exportGameplayState().runtimeEntities.at(-1);
    assert.equal(collapsedPit.state.isActive, false);
});

test("the authored Boulding Ball damages players and restores its moving pose", () => {
    const game = fixture({ touch:
        "spawn entity \"bouldingBall\" at cell 2 3 facing north into spawned " +
        'return spawned exists' });
    game.World.setEntityDefinition(
        starterWorldData().entityDefinitions.bouldingBall
    );
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    let hp = 9;
    let flying = true;
    game.player.party.push({
        id: "hero",
        getEffectiveCoreStat: stat => stat === "maxHp" ? 9 : hp,
        getEffectiveTrait: trait => flying && trait === "isFlying",
        damage: amount => { hp = Math.max(0, hp - amount); return amount > 0; },
        isDead: () => hp === 0,
    });
    game.bridge.apply(game.World, game.map, game.player, true);
    game.map.touchEntitiesAt(game.player, 2, 1);
    const ball = game.map.entities.find(entity => entity.runtimeEntityId);
    assert.ok(ball);
    assert.equal(ball.isRealtime, true);

    game.map.moveRealtimeEntities();
    assert.equal(hp, 9);
    ball.x = 2;
    ball.y = 3;
    ball.direction = 0;
    flying = false;
    game.map.moveRealtimeEntities();
    assert.equal(hp, 6);
    assert.deepEqual([ball.x, ball.y, ball.direction], [2, 3, 2]);
    const saved = game.bridge.exportGameplayState();
    const savedBall = saved.runtimeEntities.find(record =>
        record.id === ball.runtimeEntityId);
    assert.deepEqual(
        [savedBall.state.x, savedBall.state.y, savedBall.state.direction],
        [2, 3, 2]
    );

    ball.x = 1;
    ball.y = 1;
    ball.direction = 2;
    game.bridge.restoreGameplayState(saved);
    const restored = game.map.entities.find(entity =>
        entity.runtimeEntityId === ball.runtimeEntityId);
    assert.ok(restored);
    assert.equal(restored.isRealtime, true);
    assert.deepEqual([restored.x, restored.y, restored.direction], [2, 3, 2]);
});

test("the authored Boulding Ball defeats victims and leaves crater debris", () => {
    const game = fixture({ touch:
        "spawn entity \"bouldingBall\" at cell 2 2 facing north into spawned " +
        'return spawned exists' });
    const definitions = starterWorldData().entityDefinitions;
    game.World.setEntityDefinition(definitions.bouldingBall);
    game.World.setEntityDefinition(definitions.bloodyCrater);
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    game.bridge.apply(game.World, game.map, game.player, true);
    game.map.touchEntitiesAt(game.player, 2, 1);

    game.map.moveRealtimeEntities();
    assert.equal(game.entity.isAlive, false);
    const crater = game.map.entities.find(entity =>
        entity.runtimeEntityId && entity.type === "bloodyCrater");
    assert.ok(crater, JSON.stringify(game.output));
    assert.deepEqual([crater.x, crater.y], [2, 1]);
});

test("the authored Ballzooka enforces clearance and launches at its cue",
    async () => {
    const game = fixture();
    const starter = starterWorldData();
    game.World.setEntityDefinition(starter.entityDefinitions.bouldingBall);
    game.World.setItemDefinition(starter.itemDefinitions.ballzooka);
    game.World.setViewportOverlayDefinition(
        starter.viewportOverlayDefinitions.ballzooka
    );
    game.bridge.apply(game.World, game.map, game.player, true);
    const overlayCalls = [];
    let resolveCue;
    game.bridge.overlays = {
        playUntilCue: (id, cue) => {
            overlayCalls.push([id, cue]);
            const completion = new Promise(resolve => { resolveCue = resolve; });
            completion.cancel = () => resolveCue("cancelled");
            return completion;
        },
    };
    const actor = {
        name: "Gunner", parent: game.player,
        stats: { core: { hp: 10, maxHp: 10 } },
        getEffectiveCoreStat: stat => stat === "maxHp" ? 10 : 10,
        isDead: () => false,
    };

    game.player.direction = 0;
    const blocked = game.bridge.dispatchItem(
        "ballzooka", "use", actor, null, { context: "exploration" });
    assert.equal(blocked.value, false);
    assert.equal(game.map.entities.some(entity => entity.runtimeEntityId), false);

    game.player.direction = 1;
    const launched = game.bridge.dispatchItem(
        "ballzooka", "use", actor, null, { context: "exploration" });
    assert.equal(launched.suspended, true);
    assert.deepEqual(overlayCalls, [["ballzooka", "bouldingBallSpawned"]]);
    assert.equal(game.map.entities.some(entity => entity.runtimeEntityId), false);
    resolveCue("cue");
    await launched.completion;
    assert.equal(launched.value, true);
    const ball = game.map.entities.find(entity => entity.runtimeEntityId);
    assert.ok(ball);
    assert.deepEqual([ball.x, ball.y, ball.direction], [3, 2, 1]);
    assert.equal(ball.isRealtime, true);
});

test("the authored Lode Gun forms its pit at the media cue", async () => {
    const game = fixture();
    const starter = starterWorldData();
    game.World.setEntityDefinition(starter.entityDefinitions.pit);
    game.World.setItemDefinition(starter.itemDefinitions.lodeGun);
    game.World.setViewportOverlayDefinition(
        starter.viewportOverlayDefinitions.lodeGun
    );
    game.bridge.apply(game.World, game.map, game.player, true);
    let resolveCue;
    game.bridge.overlays = {
        playUntilCue: () => {
            const completion = new Promise(resolve => { resolveCue = resolve; });
            completion.cancel = () => resolveCue("cancelled");
            return completion;
        },
    };
    const actor = {
        name: "Miner", parent: game.player,
        stats: { core: { hp: 10, maxHp: 10 } },
        getEffectiveCoreStat: () => 10,
        isDead: () => false,
    };
    game.player.direction = 1;
    const result = game.bridge.dispatchItem(
        "lodeGun", "use", actor, null, { context: "exploration" }
    );
    assert.equal(result.suspended, true);
    assert.equal(game.map.entities.some(entity => entity.type === "pit"), false);
    resolveCue("cue");
    await result.completion;
    const pit = game.map.entities.find(entity => entity.type === "pit");
    assert.equal(result.value, true);
    assert.deepEqual([pit.x, pit.y], [3, 2]);
});

test("authored C4 commits its prepared terrain batch only after its cue",
    async () => {
    const game = fixture();
    const starter = starterWorldData();
    assert.equal(game.World.setItemDefinition(
        starter.itemDefinitions.brickOfC4), true);
    game.World.setImageDefinition(starter.imageDefinitions["rubble-art"]);
    game.World.setTextureDefinition(starter.textureDefinitions.rubble);
    game.World.setViewportOverlayDefinition(
        starter.viewportOverlayDefinitions.explosion
    );
    game.bridge.apply(game.World, game.map, game.player, true);
    let resolveCue;
    game.bridge.overlays = {
        playUntilCue: () => {
            const completion = new Promise(resolve => { resolveCue = resolve; });
            completion.cancel = () => resolveCue("cancelled");
            return completion;
        },
    };
    const actor = {
        name: "Demolitionist", parent: game.player,
        stats: { core: { hp: 10, maxHp: 10 } },
        getEffectiveCoreStat: () => 10,
        isDead: () => false,
    };
    game.player.x = 0;
    game.player.y = 2;
    game.player.direction = 1;
    assert.equal(game.player.isActive, true);
    assert.equal(game.player.isAlive, true);
    const result = game.bridge.dispatchItem(
        "brickOfC4", "use", actor, null, { context: "exploration" }
    );
    assert.ok(result, JSON.stringify(game.output));
    assert.equal(result.suspended, true);
    assert.notEqual(game.map.getCell(1, 1).floorTextureId, "rubble");
    resolveCue("cue");
    await result.completion;
    assert.equal(result.value, true);
    for (const x of [1, 2, 3]) {
        for (const y of [1, 2, 3]) {
            assert.equal(game.map.getCell(x, y).floorTextureId, "rubble");
            assert.equal(game.map.getCell(x, y).isExplored, true);
        }
    }
});

test("authored Lean and torch presentation use World-owned effects", () => {
    const game = fixture();
    const starter = starterWorldData();
    game.World.setItemDefinition(starter.itemDefinitions.cupOfLean);
    game.World.setItemDefinition(starter.itemDefinitions.torch);
    for (const image of Object.values(starter.imageDefinitions ?? {})) {
        game.World.setImageDefinition(image);
    }
    game.World.setSpriteDefinition(starter.spriteDefinitions.heldTorch);
    game.bridge.apply(game.World, game.map, game.player, true);
    const calls = [];
    game.bridge.audio = {
        playSound: (id, volume) => {
            calls.push(["sound", id, volume]);
            return true;
        },
    };
    game.bridge.overlays = {
        pulseEffect: (...args) => {
            calls.push(["pulse", ...args]);
            return true;
        },
        showSprite: id => {
            calls.push(["sprite", id]);
            return true;
        },
    };
    const actor = {
        name: "Adventurer", parent: game.player,
        traits: { isPlayerCharacter: true },
        stats: { core: { hp: 5, maxHp: 10 } },
        getEffectiveCoreStat: () => 10,
        isDead: () => false,
    };
    const result = game.bridge.dispatchItem(
        "cupOfLean", "afterUse", actor, actor, { context: "exploration" });
    assert.equal(Boolean(result.suspended), false);
    assert.deepEqual(calls, [
        ["sound", "lean", 1],
        ["pulse", "drunkenness", 1, 4800, 20000, 4000],
    ]);

    calls.length = 0;
    actor.traits.isPlayerCharacter = false;
    game.bridge.dispatchItem(
        "cupOfLean", "afterUse", actor, actor, { context: "exploration" });
    assert.deepEqual(calls, [["sound", "lean", 1]]);

    calls.length = 0;
    const changesBeforeTorch = game.getAppearanceChanges();
    game.bridge.dispatchItem(
        "torch", "afterUse", actor, actor, { context: "exploration" });
    assert.deepEqual(calls, [
        ["sound", "torch", 1], ["sprite", "heldTorch"],
    ]);
    assert.deepEqual(plain(game.player.environmentDynamics), [{
        id: "torch.outer",
        light: { red: 128, green: 128, blue: 128, intensity: 0.3,
            radius: 5, softness: 3, pulseAmount: 0.2, pulseSpeed: 1,
            visibilityDistance: 10 },
    }, {
        id: "torch.middle",
        light: { red: 64, green: 64, blue: 0, intensity: 0.5,
            radius: 4, softness: 2, pulseAmount: 0.8, pulseSpeed: 2,
            visibilityDistance: 10 },
    }, {
        id: "torch.inner",
        light: { red: 64, green: 0, blue: 0, intensity: 0.8,
            radius: 3, softness: 1, pulseAmount: 0.6, pulseSpeed: 5,
            visibilityDistance: 10 },
    }]);
    assert.equal(game.getAppearanceChanges() - changesBeforeTorch, 3);
});

test("identified environment dynamics survive bridge save and restore", () => {
    const game = fixture({
        touch: "apply entity fog entity \"hazard.fog\" 0 142 3 " +
            "0.5 2 1 0.7 0.05 true return true",
    });
    game.map.touchEntitiesAt(game.player, game.entity.x, game.entity.y);
    const saved = game.bridge.exportGameplayState();
    const entityState = saved.entities.find(record =>
        record.key.includes(game.placement.id)).state;
    assert.equal(entityState.environmentDynamics[0].id, "hazard.fog");

    game.entity.environmentDynamics = [];
    game.bridge.restoreGameplayState(saved);
    assert.deepEqual(plain(game.entity.environmentDynamics),
        plain(entityState.environmentDynamics));

    saved.entities.find(record => record.key.includes(game.placement.id))
        .state.environmentDynamics[0].fog.density = 2;
    assert.throws(
        () => game.bridge.restoreGameplayState(saved),
        /fog\.density must be a finite number/
    );
});

test("the authored Ring of Stinky keeps fog until the final copy is removed", () => {
    const game = fixture();
    const definition = starterWorldData().ringDefinitions.ringOfStinky;
    assert.equal(game.World.setRingDefinition(definition), true);
    const actor = {
        name: "Adventurer", parent: game.player,
        stats: { core: { hp: 10, maxHp: 10 } },
        traits: { isPlayerCharacter: true },
        equipped: { ring: { left: definition.id, right: null } },
        getEffectiveCoreStat: stat => stat === "maxHp" ? 10 : 10,
        isDead: () => false,
    };
    game.player.party.push(actor);
    game.bridge.apply(game.World, game.map, game.player, true);

    game.bridge.dispatchEquipment("ring", definition.id, "equip", actor, "left");
    assert.deepEqual(plain(game.player.environmentDynamics.map(entry => entry.id)),
        ["ringOfStinky.inner", "ringOfStinky.outer"]);

    actor.equipped.ring.right = definition.id;
    game.bridge.dispatchEquipment("ring", definition.id, "equip", actor, "right");
    actor.equipped.ring.left = null;
    game.bridge.dispatchEquipment("ring", definition.id, "remove", actor, "left");
    assert.equal(game.player.environmentDynamics.length, 2);

    actor.equipped.ring.right = null;
    game.bridge.dispatchEquipment("ring", definition.id, "remove", actor, "right");
    assert.deepEqual(plain(game.player.environmentDynamics), []);
});

test("authored Trom-BONE performance suspends, gates reuse, and cleans its sprite",
    async () => {
    const game = fixture();
    const starter = starterWorldData();
    game.World.setItemDefinition(starter.itemDefinitions.tromBone);
    game.World.setSoundEffectDefinition(
        starter.soundEffectDefinitions.trombone
    );
    for (const image of Object.values(starter.imageDefinitions ?? {})) {
        game.World.setImageDefinition(image);
    }
    game.World.setSpriteDefinition(starter.spriteDefinitions.playedTrombone);
    game.bridge.apply(game.World, game.map, game.player, true);
    const calls = [];
    let active = false;
    let finishPerformance;
    game.bridge.audio = {
        apply() {},
        isPerformanceActive: id => {
            return id === "trombone" && active;
        },
        playSoundPerformance: (id, volume, suppressMusic) => {
            calls.push(["performance", id, volume, suppressMusic]);
            active = true;
            let resolve;
            const promise = new Promise(callback => { resolve = callback; });
            finishPerformance = outcome => {
                active = false;
                resolve(outcome);
            };
            promise.cancel = () => finishPerformance("cancelled");
            return promise;
        },
    };
    game.bridge.overlays = {
        apply() {},
        showTransientSprite: id => {
            calls.push(["show", id]);
            return true;
        },
        hideTransientSprite: id => {
            calls.push(["hide", id]);
            return true;
        },
    };
    const actor = {
        name: "Adventurer", parent: game.player,
        traits: { isPlayerCharacter: true },
        stats: { core: { hp: 10, maxHp: 10 } },
        getEffectiveCoreStat: () => 10,
        isDead: () => false,
    };

    assert.equal(game.bridge.evaluateItemCanUse("tromBone", actor, null), true);
    assert.equal(game.bridge.dispatchItem(
        "tromBone", "use", actor, null, { context: "exploration" }
    ).value, true);
    const result = game.bridge.dispatchItem(
        "tromBone", "afterUse", actor, actor, { context: "exploration" }
    );
    assert.equal(result.suspended, true);
    assert.deepEqual(calls, [
        ["show", "playedTrombone"],
        ["performance", "trombone", 1, true],
    ]);
    assert.equal(game.bridge.evaluateItemCanUse("tromBone", actor, null), false);

    finishPerformance("completed");
    await result.completion;
    assert.equal(result.suspended, false);
    assert.deepEqual(calls.at(-1), ["hide", "playedTrombone"]);
    assert.match(game.battleLog.at(-1), /shatters in your hands/);
    assert.equal(game.bridge.evaluateItemCanUse("tromBone", actor, null), true);

    const cancelled = game.bridge.dispatchItem(
        "tromBone", "afterUse", actor, actor, { context: "exploration" }
    );
    assert.equal(cancelled.suspended, true);
    game.bridge.apply(game.World, game.map, game.player, false);
    await cancelled.completion;
    assert.equal(cancelled.cancelled, true);
    assert.deepEqual(calls.at(-1), ["hide", "playedTrombone"]);
    assert.equal(active, false);
});

test("replacing the World clears stale player environment dynamics", () => {
    const game = fixture();
    assert.equal(game.player.applyEnvironmentDynamics("old.light", [{
        light: { intensity: 1, radius: 2 },
    }]), true);
    game.bridge.apply(game.World, game.map, game.player, false);
    assert.deepEqual(plain(game.player.environmentDynamics), []);
});

test("say uses the entity leader and resumes only after speech completes",
    async () => {
        const game = fixture({
            touch: 'say "Hold there" increment continued',
        }, {}, true);
        let finishSpeech;
        const calls = [];
        game.target.say = (message, showPortrait, onComplete) => {
            calls.push({ message, showPortrait });
            finishSpeech = onComplete;
        };
        const result = game.entity.onTouch(game.map, game.player);
        assert.equal(result.suspended, true);
        assert.deepEqual(calls, [{ message: "Hold there", showPortrait: true }]);
        assert.equal(game.bridge.inspectEntity(game.map.id, "guard")
            .variables.continued, undefined);
        finishSpeech();
        await result.completion;
        assert.equal(game.bridge.inspectEntity(game.map.id, "guard")
            .variables.continued, 1);
    });

test("say can select an active party member by definition id", async () => {
    const game = fixture({
        touch: 'say "Cast now" as party member "mage" increment continued',
    }, {}, true);
    const mage = game.PartyMemberBuilder("Mage");
    mage.type = "mage";
    game.entity.addPartyMember(mage);
    let finishSpeech;
    game.target.say = () => assert.fail("leader must not speak");
    mage.say = (message, showPortrait, onComplete) => {
        assert.equal(message, "Cast now");
        assert.equal(showPortrait, true);
        finishSpeech = onComplete;
    };
    const result = game.entity.onTouch(game.map, game.player);
    assert.equal(result.suspended, true);
    finishSpeech();
    await result.completion;
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard")
        .variables.continued, 1);
});

test("a missing say speaker warns and safely resumes the script", async () => {
    const game = fixture({
        touch: 'say "Hello" as party member "missing" increment continued',
    }, {}, true);
    const result = game.entity.onTouch(game.map, game.player);
    assert.equal(result.suspended, true);
    await result.completion;
    assert.equal(game.bridge.inspectEntity(game.map.id, "guard")
        .variables.continued, 1);
    assert.equal(game.output.at(-1).code, "SPEAKER_NOT_FOUND");
});

test("editor edits persist immediately, preserve other events, and report syntax errors", () => {
    const game = fixture({ leave: "return 9" });
    game.Editor.initializeEntityScripts();
    game.Editor.updateEntityScripts(game.placement);
    game.element("entitySource_act").value = 'print "acting"';
    game.element("entitySource_act").listeners.input();
    assert.equal(game.placement.scripts.events.act.source, 'print "acting"');
    game.element("entitySource_touch").value = 'print "hello"';
    game.element("entitySource_touch").listeners.input();
    assert.equal(game.placement.scripts.events.touch.source, 'print "hello"');
    assert.equal(game.placement.scripts.events.leave.source, "return 9");
    game.element("entitySource_touch").value = "set amount = 1";
    game.element("entitySource_touch").listeners.input();
    assert.equal(game.element("entityScriptDiagnostics").dataset.error, "true");
    game.element("entitySource_touch").value = "";
    game.element("entitySource_touch").listeners.input();
    assert.equal(game.placement.scripts.events.touch.source, "");
});

test("editor warns when movement callbacks have no movement trigger", () => {
    const game = fixture({ beforeMove: 'print "leaving"' });
    let result = game.World.getScriptProgram(game.placement);
    assert.deepEqual(plain(game.Editor.getMovementScriptWarnings(
        game.placement, result.program
    )).map(entry => [entry.code, entry.eventName]), [
        ["MOVEMENT_EVENT_INACTIVE", "beforeMove"],
    ]);

    game.placement.scripts.events.movePlan = { source: "return false" };
    game.World.setObjectScripts(game.placement, game.placement.scripts);
    result = game.World.getScriptProgram(game.placement);
    assert.deepEqual(plain(game.Editor.getMovementScriptWarnings(
        game.placement, result.program
    )), []);
});

test("selection switching keeps instance source independent; empty enabled handlers persist", () => {
    const game = fixture({ touch: 'print "first"' });
    const second = game.map.addEntityPlacement("guard", 1, 2);
    game.Editor.initializeEntityScripts();
    game.Editor.updateEntityScripts(game.placement);
    game.Editor.mapSelection.entityPlacementId = second.id;
    game.Editor.updateEntityScripts(second);
    assert.equal(game.element("entitySource_touch").value, "");
    game.element("entitySource_enter").listeners.input();
    assert.equal(second.scripts.events.enter.source, "");
    assert.equal(game.placement.scripts.events.touch.source, 'print "first"');
    assert.equal(game.World.toData().maps[0].entityPlacements[1]
        .scripts.events.enter.source, "");
});

test("preview log treats script text as text and bounds retained messages", () => {
    const game = fixture();
    for (let i = 0; i < 110; ++i) {
        game.Editor.appendScriptPreviewOutput({
            owner: "guard", event: "touch", message: `<b>${i}</b>`,
            level: "info", code: "TEST_OUTPUT",
        });
    }
    assert.equal(game.Editor.scriptPreviewEntries.length, 100);
    assert.equal(game.Editor.scriptPreviewEntries[0].message, "<b>10</b>");
    const output = game.element("scriptPreviewOutput");
    assert.equal(output.children.length, 100);
    const latest = output.firstElementChild;
    const context = latest.children[1].children[0].children[0];
    const message = latest.children[1].children[1];
    assert.equal(context.textContent, "[TEST_OUTPUT] guard / touch");
    assert.equal(context.children[0].title, "Log message code");
    assert.equal(context.children[2].title, "Logged by guard");
    assert.equal(context.children[4].title, "An actor touched the entity");
    assert.equal(message.textContent, "<b>109</b>");
    assert.equal(message.children.length, 0, "script HTML is literal text");
    game.Editor.clearScriptPreviewOutput();
    assert.equal(game.Editor.scriptPreviewEntries.length, 0);
    assert.equal(output.children.length, 0);
    assert.equal(output.textContent, "");
});

test("structured output keeps metadata, bounds messages and names severities", () => {
    const game = fixture();
    const owner = "owner/" + "x".repeat(2100);
    const message = '<script>alert("literal");</script>\n  <b>hello</b>' +
        "x".repeat(2500);
    for (const level of ["debug", "info", "warn", "error", "log", "unknown"]) {
        game.Editor.appendScriptPreviewOutput({ owner, event: "touch",
            code: "TEST_CODE", level, message });
        const entry = game.Editor.scriptPreviewEntries.at(-1);
        assert.equal(entry.owner, owner);
        assert.equal(entry.message, message.slice(0, 2000));
        const expected = level === "unknown" ? "log" : level;
        const marker = game.element("scriptPreviewOutput")
            .firstElementChild.children[0];
        assert.equal(marker.dataset.level, expected);
        const label = expected === "warn" ? "Warning"
            : expected[0].toUpperCase() + expected.slice(1);
        assert.equal(marker.getAttribute("aria-label"), label);
        assert.equal(marker.title, label);
        assert.equal(marker.textContent, "");
    }
    game.Editor.appendScriptPreviewOutput({ message: "Partial" });
    const partial = game.Editor.scriptPreviewEntries.at(-1);
    assert.equal(Number.isFinite(partial.timestamp), true);
    assert.deepEqual(plain(partial), {
        id: 7, level: "log", owner: "preview", event: "runtime",
        code: null, message: "Partial", timestamp: partial.timestamp,
        ownerContext: null,
    });
});

test("output preference persists a view of chronological entries and rejects invalid values", () => {
    const game = fixture();
    const key = "tardquest.editor.bastard.outputOrder";
    const storage = new Map([[key, "invalid"]]);
    Object.assign(game.context, {
        localStorage: { getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value) },
        requestAnimationFrame: callback => { callback(); return 0; },
        cancelAnimationFrame() {},
    });
    game.Editor.initializeScriptPreviewOutputPreferences();
    assert.equal(game.Editor.scriptPreviewOutputOrder, "newest-first");
    for (let index = 0; index < 110; index++) {
        game.Editor.appendScriptPreviewOutput({ message: String(index) });
    }
    const chronology = JSON.stringify(game.Editor.scriptPreviewEntries);
    game.element("editorBAStardOutputOrder").value = "newest-first";
    game.element("editorBAStardOutputOrder").listeners.change();
    assert.equal(storage.get(key), "newest-first");
    assert.equal(JSON.stringify(game.Editor.scriptPreviewEntries), chronology);
    const output = game.element("scriptPreviewOutput");
    assert.match(output.firstElementChild.textContent, /109$/);
    assert.match(output.lastElementChild.textContent, /10$/);
    game.Editor.appendScriptPreviewOutput({ message: "110" });
    assert.equal(game.Editor.scriptPreviewEntries.length, 100);
    assert.equal(game.Editor.scriptPreviewEntries[0].message, "11");
    assert.match(output.firstElementChild.textContent, /110$/);
    assert.match(output.lastElementChild.textContent, /11$/);
    game.Editor.scriptPreviewOutputOrder = "newest-last";
    game.Editor.initializeScriptPreviewOutputPreferences();
    assert.equal(game.Editor.scriptPreviewOutputOrder, "newest-first");
    game.Editor.clearScriptPreviewOutput();
    assert.equal(output.children.length, 0);
    assert.equal(game.Editor.scriptPreviewOutputOrder, "newest-first");
    game.Editor.setScriptPreviewOutputOrder("invalid");
    assert.equal(game.Editor.scriptPreviewOutputOrder, "newest-first");
});

test("timestamps preserve ingestion time and reformat with a persistent clock preference", () => {
    const game = fixture();
    const key = "tardquest.editor.bastard.timeFormat";
    const storage = new Map([[key, "invalid"]]);
    Object.assign(game.context, {
        localStorage: { getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value) },
        requestAnimationFrame: callback => { callback(); return 0; },
        cancelAnimationFrame() {},
    });
    game.Editor.initializeScriptPreviewOutputPreferences();
    const localeDefault = game.Editor.getDefaultScriptPreviewTimeFormat();
    assert.equal(game.Editor.scriptPreviewTimeFormat, localeDefault);
    game.Editor.setScriptPreviewTimeFormat("24-hour");
    game.Editor.initializeScriptPreviewOutputPreferences();
    assert.equal(game.Editor.scriptPreviewTimeFormat, "24-hour",
        "a saved choice takes priority over the locale default");
    const before = Date.now();
    game.Editor.appendScriptPreviewOutput({ message: "Timestamped" });
    const entry = game.Editor.scriptPreviewEntries[0];
    assert.ok(entry.timestamp >= before && entry.timestamp <= Date.now());
    const time = game.element("scriptPreviewOutput")
        .querySelector(".script-output-time");
    assert.equal(time.tagName, "TIME");
    assert.equal(time.dateTime, new Date(entry.timestamp).toISOString());
    assert.match(time.textContent, /^\d{2}:\d{2}:\d{2}$/);
    assert.ok(time.title.includes(String(new Date(entry.timestamp).getFullYear())));
    const history = JSON.stringify(game.Editor.scriptPreviewEntries);
    game.element("editorBAStardTimeFormat").value = "12-hour";
    game.element("editorBAStardTimeFormat").listeners.change();
    assert.equal(storage.get(key), "12-hour");
    assert.equal(time.textContent, new Date(entry.timestamp).toLocaleTimeString(
        undefined, { hour: "numeric", minute: "2-digit", second: "2-digit",
            hourCycle: "h12" }));
    assert.equal(JSON.stringify(game.Editor.scriptPreviewEntries), history);
    game.Editor.initializeScriptPreviewOutputPreferences();
    assert.equal(game.Editor.scriptPreviewTimeFormat, "12-hour");
    const nine = new Date();
    nine.setHours(21, 0, 0, 0);
    game.Editor.updateScriptPreviewTimestamp(time, nine.getTime());
    assert.match(time.textContent, /^9:00:00/);
    game.Editor.setScriptPreviewTimeFormat("invalid");
    assert.equal(game.Editor.scriptPreviewTimeFormat, localeDefault);
});

test("clock defaults use the locale and fall back to 12-hour time", () => {
    const game = fixture();
    assert.equal(game.Editor.getDefaultScriptPreviewTimeFormat("en-US"), "12-hour");
    assert.equal(game.Editor.getDefaultScriptPreviewTimeFormat("en-GB"), "24-hour");
    assert.equal(game.Editor.getDefaultScriptPreviewTimeFormat("invalid_locale"),
        "12-hour");
    game.context.Intl = {};
    assert.equal(game.Editor.getDefaultScriptPreviewTimeFormat(), "12-hour");
});

test("output uses map names and @entity IDs with concise contextual tooltips", () => {
    const game = fixture();
    game.map.name = "Crossroads";
    game.Editor.appendScriptPreviewOutput({ owner: `${game.map.id}/labSign_1`,
        level: "warn", event: "touch", code: "SCRIPT_LOG", message: "Sign read" });
    const output = game.element("scriptPreviewOutput");
    const record = game.Editor.scriptPreviewEntries[0];
    const node = output.firstElementChild;
    assert.equal(record.owner, `${game.map.id}/labSign_1`);
    assert.equal(node.querySelector(".script-output-owner").textContent,
        "Crossroads: @labSign_1");
    assert.equal(node.querySelector(".script-output-owner").title,
        "Logged by @labSign_1 in the map Crossroads");
    assert.equal(node.querySelector(".script-output-event").title,
        "An actor touched @labSign_1");
    assert.equal(node.querySelector(".script-output-code").title, "Log message code");
    assert.equal(node.querySelector(".script-output-context").firstElementChild
        .className, "script-output-code");
    game.map.name = "Renamed map";
    const rerendered = game.Editor.createScriptPreviewOutputElement(record);
    assert.equal(rerendered.querySelector(".script-output-owner").textContent,
        "Crossroads: @labSign_1", "logged context survives later map renames");
    assert.equal(game.Editor.getScriptPreviewOwnerContext("missing-map/unknown"), null);
    game.Editor.appendScriptPreviewOutput({ owner: `map:${game.map.id}`,
        event: "mapLoad", message: "Map loaded" });
    assert.equal(output.firstElementChild.querySelector(".script-output-owner")
        .textContent, "Renamed map");
});

function installMovement(game) {
    Object.assign(game.context, {
        MAP: game.map, playerEntity: game.player, gameOver: false,
        pendingTeleport: false,
        BattleSystem: { isActive: false }, menu: { isOpen: () => false },
        SceneRenderer: { setEntityPoseOverride() {}, clearEntityPoseOverride() {} },
        GameControl: { update() {}, getInputDelayMs: () => 0 },
        directionToCoordinate: () => game.player.getCoordinateInFront(),
        render() {}, playSFX() {}, updateSeenTiles() {},
        waitForPaint: async () => {}, endOfPlayerMove: async () => {},
        sleepMs: async () => {},
    });
    const source = fs.readFileSync(path.join(root, "game.html"), "utf8");
    const start = source.indexOf("        async function move(direction)");
    const end = source.indexOf("        async function turnLeft()", start);
    vm.runInContext(source.slice(start, end), game.context);
}

test("the game's actual player move function dispatches blocking and entering interactions", async () => {
    const blocking = fixture({ touch: "increment visits" });
    installMovement(blocking);
    await vm.runInContext('move("forward")', blocking.context);
    assert.equal(blocking.player.y, 2);
    assert.equal(blocking.player.movementDisabled, false);
    assert.equal(blocking.bridge.inspectEntity(blocking.map.id, "guard")
        .variables.visits, 1);
    const entering = fixture({ enter: "increment visits" });
    installMovement(entering);
    await vm.runInContext('move("forward")', entering.context);
    assert.equal(entering.player.y, 1);
    assert.equal(entering.player.movementDisabled, false);
    assert.equal(entering.bridge.inspectEntity(entering.map.id, "guard")
        .variables.visits, 1);
});

test("the actual preview apply function delegates to the world session", async () => {
    const game = fixture();
    const calls = [];
    const stores = [];
    Object.assign(game.context, {
        editorPreviewMode: true,
        editorPreviewRetired: false,
        editorPreviewAssetStore: null,
        reportScriptOutput: entry => game.output.push(entry),
        TardQuestWorldPackage: {
            resolvePreviewBundle: worldData => {
                const store = { closed: false, close() { this.closed = true; } };
                stores.push(store);
                return { worldData, assetStore: store };
            },
        },
        worldSession: {
            applyWorld: async payload => {
                calls.push(payload);
                return { success: true, activePlacementCount: 1 };
            },
        },
    });
    const source = fs.readFileSync(path.join(root, "game.html"), "utf8");
    const start = source.indexOf("        async function applyEditorPreviewWorld(");
    const end = source.indexOf("        function getGameStateRestriction()", start);
    vm.runInContext(source.slice(start, end), game.context);
    game.context.payload = {
        worldData: plain(game.World.toData()), startMapId: game.map.id,
        preserveState: false,
    };
    const result = await vm.runInContext(
        "applyEditorPreviewWorld(payload)", game.context
    );
    assert.deepEqual(plain(result), {
        success: true, activePlacementCount: 1,
    });
    assert.equal(calls.length, 1);
    assert.deepEqual(plain(calls[0]), plain(game.context.payload));
    await vm.runInContext("applyEditorPreviewWorld(payload)", game.context);
    assert.equal(stores[0].closed, true);
    assert.equal(stores[1].closed, false);
    game.context.editorPreviewRetired = true;
    assert.equal((await vm.runInContext("applyEditorPreviewWorld(payload)", game.context)).success, false);
    assert.equal(calls.length, 2, "retired documents cannot apply another World");
});
