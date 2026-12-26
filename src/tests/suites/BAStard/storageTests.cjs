"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const ObjectScripts = require("../../../scripts/engine/Scripting/ObjectScripts.js");
const BAStardProgramCache = require(
    "../../../scripts/engine/Scripting/BAStardProgramCache.js"
);
const projectRoot = path.resolve(__dirname, "../../..");
const plain = value => JSON.parse(JSON.stringify(value));

function scripts(source = "return twice 3") {
    return {
        common: { source: "function twice amount return amount * 2 end" },
        events: { touch: { source }, enter: { source: "" } },
    };
}

function loadGame() {
    const messages = [];
    const context = vm.createContext({
        structuredClone,
        window: {},
        console: Object.fromEntries(["log", "warn", "error", "debug"].map(
            level => [level, (...args) => messages.push({ level, args })]
        )),
    });
    const load = filename => vm.runInContext(
        fs.readFileSync(path.join(projectRoot, filename), "utf8"), context,
        { filename }
    );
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
        "scripts/BattlePresentationSchema.js",
        "scripts/ImageAssetSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
        "scripts/editor/Editor.js",
        "scripts/editor/SpriteEditorSupport.js",
    ]) {
        load(filename);
    }
    const game = vm.runInContext("({World, GameMap, Editor, BAStard})", context);
    return { ...game, context, load, messages };
}

function populate(game) {
    const { World } = game;
    World.clear();
    const region = World.createRegion("Crypt");
    const map = World.createMap(region.id, "Entrance", 5, 5);
    World.setEntityDefinition({ id: "guard", scripts: scripts() });
    World.setPartyMemberDefinition({ id: "soldier", scripts: scripts() });
    const placement = map.addEntityPlacement("guard", 1, 1, {
        scripts: scripts(),
        party: [{ definitionId: "soldier", scripts: scripts() }],
    });
    World.scripts = scripts();
    region.scripts = scripts();
    map.scripts = scripts();
    return { region, map, placement, assignment: placement.party[0] };
}

test("legacy empty and missing scripts become independent canonical units", () => {
    const first = ObjectScripts.fromData({});
    const second = ObjectScripts.fromData();
    assert.deepEqual(first, { common: { source: "" }, events: {} });
    first.events.touch = { source: "return 1" };
    assert.deepEqual(second.events, {});
    assert.notEqual(first.common, second.common);
});

test("event absence and explicit empty source survive serialization", () => {
    const saved = ObjectScripts.toData({ events: { enter: { source: "" } } });
    assert.equal(Object.hasOwn(saved.events, "enter"), true);
    assert.equal(Object.hasOwn(saved.events, "touch"), false);
    assert.equal(saved.events.enter.source, "");
});

test("legacy turn events load as Act and serialize only the canonical key", () => {
    const scripts = ObjectScripts.fromData({ events: {
        turn: { source: "increment actions" },
    } });
    assert.equal(scripts.events.act.source, "increment actions");
    assert.equal(Object.hasOwn(scripts.events, "turn"), false);
    const saved = ObjectScripts.toData(scripts);
    assert.equal(saved.events.act.source, "increment actions");
    assert.equal(Object.hasOwn(saved.events, "turn"), false);

    const actWins = ObjectScripts.fromData({ events: {
        turn: { source: "return 1" },
        act: { source: "return 2" },
    } });
    assert.equal(actWins.events.act.source, "return 2");
});

test("World loading migrates legacy Turn definitions and saves Act", () => {
    const game = loadGame();
    populate(game);
    const data = plain(game.World.toData());
    const events = data.entityDefinitions.guard.scripts.events;
    events.turn = { source: "increment actions" };
    delete events.act;
    assert.equal(game.World.fromData(data), true);
    assert.equal(game.World.getEntityDefinition("guard")
        .scripts.events.act.source, "increment actions");
    const savedEvents = plain(game.World.toData())
        .entityDefinitions.guard.scripts.events;
    assert.equal(savedEvents.act.source, "increment actions");
    assert.equal(Object.hasOwn(savedEvents, "turn"), false);
});

test("malformed shapes and bytecode-only units cannot silently erase source", () => {
    for (const data of [
        null, [], { src: "return 1" }, { touch: "return 1" },
        { common: "return 1" }, { common: { bytecode: [] } },
        { events: [] }, { events: { touch: { source: 42 } } },
        { events: { "bad event": { source: "" } } },
    ]) {
        assert.throws(() => ObjectScripts.fromData(data, "map:crypt.scripts"),
            error => error.code === "SCRIPT_DATA" &&
                error.path.startsWith("map:crypt.scripts"));
    }
});

test("source-only cloning drops derived units and does not alias object data", () => {
    const owner = { properties: { label: "Guard" }, scripts: scripts() };
    owner.scripts.common.bytecode = () => {};
    owner.scripts.events.touch.bytecode = [{ op: "return" }];
    const copy = ObjectScripts.copyOwner(owner);
    assert.deepEqual(copy.scripts, scripts());
    copy.properties.label = "Other";
    copy.scripts.common.source = "";
    assert.equal(owner.properties.label, "Guard");
    assert.ok(owner.scripts.common.source.length);
});

test("CommonJS cache defaults compile one owner and run its separate events", () => {
    const owner = { scripts: scripts() };
    const result = new BAStardProgramCache().get(owner, "map:crypt");
    assert.deepEqual(result.diagnostics, []);
    const runtime = new BAStard.Runtime();
    const scope = runtime.createScope("map", { kind: "map" });
    assert.equal(runtime.run(result.program, "touch", { owner: scope }).value, 6);
    assert.equal(runtime.run(result.program, "enter", { owner: scope }).logs.length, 0);
    assert.equal(runtime.run(result.program, "missing", { owner: scope }).logs[0].code,
        "MISSING_HANDLER");
});

test("cache detects common/event edits, additions, deletions, and empty events", () => {
    const owner = { scripts: scripts() };
    const cache = new BAStardProgramCache();
    const original = cache.get(owner);
    assert.equal(cache.get(owner), original);
    owner.scripts.common.source = "function twice amount return amount * 3 end";
    const changed = cache.get(owner);
    assert.notEqual(changed.program, original.program);
    owner.scripts.events.touch.source = "return 4";
    assert.notEqual(cache.get(owner).program, changed.program);
    owner.scripts.events.leave = { source: "" };
    assert.ok(cache.get(owner).program.handlers.leave);
    delete owner.scripts.events.leave;
    assert.equal(Object.hasOwn(cache.get(owner).program.handlers, "leave"), false);
});

test("cache keys ignore event dictionary insertion order, but include source labels", () => {
    const owner = { scripts: scripts() };
    const cache = new BAStardProgramCache();
    const first = cache.get(owner, "entity:first");
    owner.scripts.events = Object.fromEntries(
        Object.entries(owner.scripts.events).reverse()
    );
    assert.equal(cache.get(owner, "entity:first"), first);
    const renamed = cache.get(owner, "entity:renamed");
    assert.notEqual(renamed, first);
    assert.equal(renamed.program.handlers.touch.instructions[0].source.name,
        "entity:renamed:touch");
});

test("invalid edits replace cached success; common signature edits recheck callers", () => {
    let compilations = 0;
    const compiler = {
        ...BAStard,
        compile: definition => {
            ++compilations;
            return BAStard.compile(definition);
        },
    };
    const cache = new BAStardProgramCache(compiler);
    const owner = { scripts: scripts() };
    assert.ok(cache.get(owner, "guard").program);
    owner.scripts.common.source = "function twice first second return first end";
    const invalid = cache.get(owner, "guard");
    assert.equal(invalid.program, null);
    assert.equal(invalid.diagnostics[0].owner, "guard");
    assert.equal(invalid.diagnostics[0].source.name, "guard:touch");
    assert.equal(cache.get(owner, "guard"), invalid);
    assert.equal(compilations, 2);
    owner.scripts.events.touch.source = "return twice 3 4";
    assert.ok(cache.get(owner, "guard").program);
    owner.scripts.events.touch.source = null;
    assert.equal(cache.get(owner, "guard").program, null);
    owner.scripts.events.touch.source = "return 1";
    assert.ok(cache.get(owner, "guard").program);
});

test("compiling common functions does not execute them or synthesize handlers", () => {
    const owner = { scripts: {
        common: { source: 'function announce print "hello" end' },
        events: {},
    } };
    const compiled = new BAStardProgramCache().get(owner).program;
    assert.deepEqual(Object.keys(compiled.handlers), []);
    assert.deepEqual(Object.keys(compiled.functions), ["announce"]);
    owner.scripts.common.source = 'print "hello"';
    assert.equal(new BAStardProgramCache().get(owner).program, null);
});

test("every supported game object round-trips scripts through world JSON", () => {
    const game = loadGame();
    populate(game);
    const saved = game.World.toData();
    assert.equal(saved.scripts.events.touch.source, "return twice 3");
    assert.equal(game.World.fromData(plain(saved)), true);
    const owners = game.World.getScriptOwners();
    assert.equal(owners.length, 7);
    for (const { owner } of owners) {
        assert.deepEqual(plain(owner.scripts), scripts());
    }
    assert.equal(game.World.compileScripts().diagnostics.length, 0);
    assert.deepEqual(plain(game.World.toData()), plain(saved));
    assert.equal(Object.hasOwn(saved, "scriptPrograms"), false);
});

test("old world data without scripts upgrades without sharing defaults", () => {
    const game = loadGame();
    populate(game);
    const data = plain(game.World.toData());
    delete data.scripts;
    delete data.maps[0].scripts;
    data.regions[0].scripts = {};
    delete data.entityDefinitions.guard.scripts;
    delete data.partyMemberDefinitions.soldier.scripts;
    delete data.maps[0].entityPlacements[0].scripts;
    delete data.maps[0].entityPlacements[0].party[0].scripts;
    assert.equal(game.World.fromData(data), true);
    const owners = game.World.getScriptOwners();
    for (const { owner } of owners) {
        assert.deepEqual(plain(owner.scripts), ObjectScripts.create());
    }
    owners[0].owner.scripts.events.touch = { source: "return 1" };
    assert.deepEqual(plain(owners[1].owner.scripts.events), {});
});

test("World save policy defaults, round-trips, and rejects invalid data", () => {
    const game = loadGame();
    populate(game);
    const legacy = plain(game.World.toData());
    delete legacy.savePolicy;
    assert.equal(game.World.fromData(legacy), true);
    assert.deepEqual(plain(game.World.savePolicy), {
        manual: true,
        quick: false,
        automaticSlots: 0,
    });
    const data = plain(game.World.toData());
    data.savePolicy = {
        manual: false,
        quick: true,
        automaticSlots: 4,
    };
    assert.equal(game.World.fromData(data), true);
    assert.deepEqual(plain(game.World.toData().savePolicy), data.savePolicy);
    const previous = game.World.savePolicy;
    assert.equal(game.World.fromData({
        ...data,
        savePolicy: { manual: true, quick: false, automaticSlots: 11 },
    }), false);
    assert.equal(game.World.savePolicy, previous);
});

test("World player definitions migrate, round-trip, rename, and remove", () => {
    const { World } = loadGame();
    World.clear();
    assert.equal(World.setPartyMemberDefinition({
        id: "player",
        name: "Hero",
    }), true);
    const legacy = plain(World.toData());
    delete legacy.playerPartyMemberDefinitionId;

    assert.equal(World.fromData(legacy), true);
    assert.equal(World.playerPartyMemberDefinitionId, "player");
    assert.equal(World.getPlayerPartyMemberDefinition().name, "Hero");
    assert.equal(World.toData().playerPartyMemberDefinitionId, "player");

    assert.equal(World.renamePartyMemberDefinition("player", "hero"), true);
    assert.equal(World.playerPartyMemberDefinitionId, "hero");
    assert.equal(World.removePartyMemberDefinition("hero"), true);
    assert.equal(World.playerPartyMemberDefinitionId, null);
});

test("World player entity definitions migrate, rename, and remove", () => {
    const { World } = loadGame();
    World.clear();
    assert.equal(World.setEntityDefinition({
        id: "player",
        name: "Player Entity",
        inventory: { items: { ration: 2 } },
    }), true);
    const legacy = plain(World.toData());
    delete legacy.playerEntityDefinitionId;

    assert.equal(World.fromData(legacy), true);
    assert.equal(World.playerEntityDefinitionId, "player");
    assert.equal(World.getPlayerEntityDefinition().name, "Player Entity");
    assert.equal(World.renameEntityDefinition("player", "heroEntity"), true);
    assert.equal(World.playerEntityDefinitionId, "heroEntity");
    assert.equal(World.removeEntityDefinition("heroEntity"), true);
    assert.equal(World.playerEntityDefinitionId, null);
});

test("World rejects missing explicit player definitions atomically", () => {
    const { World } = loadGame();
    World.clear();
    const saved = plain(World.toData());
    const invalid = plain(saved);
    invalid.playerPartyMemberDefinitionId = "missing";

    assert.equal(World.fromData(invalid), false);
    assert.deepEqual(plain(World.toData()), saved);

    invalid.playerPartyMemberDefinitionId = null;
    invalid.playerEntityDefinitionId = "missing";
    assert.equal(World.fromData(invalid), false);
    assert.deepEqual(plain(World.toData()), saved);
});

test("entity definition schemas normalize and reject invalid edits atomically",
    () => {
    const { World } = loadGame();
    World.clear();
    assert.equal(World.setEntityDefinition({
        id: "actor",
        name: "Actor",
        tags: ["friendly", "friendly"],
        spriteIds: ["idle", "idle"],
        inventory: { bitcoins: 2, items: { ration: 1 } },
        maxPartyMembers: 3,
    }), true);
    const original = World.getEntityDefinition("actor");
    assert.deepEqual(plain(original.tags), ["friendly"]);
    assert.deepEqual(plain(original.spriteIds), ["idle"]);

    for (const invalid of [
        { inventory: { items: { ration: 0 } } },
        { inventory: { bitcoins: -1 } },
        { maxPartyMembers: 0 },
        { spriteIds: [7] },
        { tags: [""] },
        { variables: [] },
        { realtimeMovement: { type: 7 } },
    ]) {
        assert.equal(World.setEntityDefinition({
            id: "actor", ...invalid,
        }), false);
        assert.equal(World.getEntityDefinition("actor"), original);
    }

    const saved = plain(World.toData());
    const malformed = plain(saved);
    malformed.entityDefinitions.actor.id = "different";
    assert.equal(World.fromData(malformed), false);
    assert.deepEqual(plain(World.toData()), saved);
});

test("party definition schemas reject invalid edits atomically", () => {
    const { World } = loadGame();
    World.clear();
    assert.equal(World.setPartyMemberDefinition({
        id: "hero",
        name: "Hero",
        baseStats: { level: 1, maxHp: 10 },
        traits: { canUse: true },
        talkSlots: [["Hello"]],
    }), true);
    const original = World.getPartyMemberDefinition("hero");

    for (const invalid of [
        { baseStats: { level: 0 } },
        { baseStats: { level: 1.5 } },
        { baseStats: { maxHp: 0 } },
        { baseStats: { maxHp: Number.NaN } },
        { traits: [] },
        { portrait: { flipped: "yes" } },
        { voice: { pitch: "high" } },
        { talkSlots: ["Hello"] },
        { releaseMessages: [7] },
        { statPoints: -1 },
        { equipped: { ring: [] } },
    ]) {
        assert.equal(World.setPartyMemberDefinition({
            id: "hero", ...invalid,
        }), false);
        assert.equal(World.getPartyMemberDefinition("hero"), original);
    }

    const saved = plain(World.toData());
    const malformed = plain(saved);
    malformed.partyMemberDefinitions.hero.talkSlots = [[false]];
    assert.equal(World.fromData(malformed), false);
    assert.deepEqual(plain(World.toData()), saved);
});

test("invalid source remains editable on load with owner/event diagnostics", () => {
    const game = loadGame();
    populate(game);
    const data = plain(game.World.toData());
    data.maps[0].scripts.events.touch.source = "set amount = 1";
    assert.equal(game.World.fromData(data), true);
    const result = game.World.getScriptProgram(game.World.maps[0]);
    assert.equal(result.program, null);
    assert.equal(result.diagnostics[0].source.line, 1);
    assert.match(result.diagnostics[0].source.name, /^map:.*:touch$/);
    assert.equal(game.World.toData().maps[0].scripts.events.touch.source,
        "set amount = 1");
    assert.ok(game.messages.some(entry => entry.level === "warn"));
});

test("malformed source data rejects world loads without replacing current state", () => {
    const game = loadGame();
    populate(game);
    const previousMap = game.World.maps[0];
    const data = plain(game.World.toData());
    data.regions[0].scripts.events.touch = { source: 7 };
    assert.equal(game.World.fromData(data), false);
    assert.equal(game.World.maps[0], previousMap);
    data.regions[0].scripts = scripts();
    data.maps[0].entityPlacements[0].party[0].scripts = { common: null };
    assert.equal(game.World.fromData(data), false);
    assert.equal(game.World.maps[0], previousMap);
});

test("placement updates validate scripts before changing direction or party", () => {
    const game = loadGame();
    const { map, placement } = populate(game);
    assert.equal(map.updateEntityPlacement(placement.id, {
        direction: 2, scripts: { common: null },
    }), false);
    assert.equal(placement.direction, 0);
    assert.equal(map.updateEntityPlacement(placement.id, {
        direction: 3,
        party: [{ definitionId: "soldier", scripts: { events: [] } }],
    }), false);
    assert.equal(placement.direction, 0);
    assert.equal(map.entityPlacements.length, 1);
    assert.equal(map.addEntityPlacement("guard", 2, 1, {
        scripts: scripts(),
        party: [{ definitionId: "soldier", scripts: null }],
    }), null);
    assert.equal(map.entityPlacements.length, 1);
});

test("definition and instance edits preserve independent source and cache identity", () => {
    const game = loadGame();
    const { placement, map } = populate(game);
    const supplied = scripts("return 9");
    assert.equal(game.World.setObjectScripts(placement, supplied), true);
    supplied.events.touch.source = "return 0";
    assert.equal(placement.scripts.events.touch.source, "return 9");
    const previous = game.World.getScriptProgram(placement);
    assert.equal(game.World.getScriptProgram(placement), previous);
    assert.equal(map.updateEntityPlacement(placement.id, {
        scripts: scripts("return 10"),
    }), true);
    assert.notEqual(game.World.getScriptProgram(placement), previous);
    assert.equal(game.World.getEntityDefinition("guard").scripts.events.touch.source,
        "return twice 3");
    assert.equal(game.World.setObjectScripts({}, scripts()), false);
});

test("definition renames refresh source identity and preserve scripts", () => {
    const game = loadGame();
    populate(game);
    const definition = game.World.getEntityDefinition("guard");
    assert.ok(game.World.getScriptProgram(definition).program);
    assert.equal(game.World.renameEntityDefinition("guard", "captain"), true);
    const renamed = game.World.getEntityDefinition("captain");
    assert.deepEqual(plain(renamed.scripts), scripts());
    assert.equal(game.World.getScriptProgram(renamed).program.handlers.touch
        .instructions[0].source.name, "entityDefinition:captain:touch");
    assert.throws(() => game.World.getScriptProgram(definition));
});

test("editor defaults and normal definition edits preserve the script structure", () => {
    const game = loadGame();
    game.Editor.world = game.World;
    for (const type of ["entity", "partyMember"]) {
        game.Editor.definitionEditing.type = type;
        const definition = game.Editor.createDefinitionDefaults(type, "Test");
        assert.deepEqual(plain(definition.scripts), ObjectScripts.create());
        definition.scripts = scripts();
        assert.equal(game.Editor.setDefinition(definition), true);
        const copy = structuredClone(game.Editor.getDefinitionById(type));
        copy.name = "Edited";
        assert.equal(game.Editor.setDefinition(copy), true);
        assert.deepEqual(plain(game.Editor.getDefinitionById(type).scripts), scripts());
    }
});

test("world clear drops its scripts and cached program", () => {
    const game = loadGame();
    game.World.scripts = scripts();
    const previous = game.World.getScriptProgram(game.World).program;
    game.World.clear();
    const next = game.World.getScriptProgram(game.World).program;
    assert.notEqual(previous, next);
    assert.deepEqual(plain(next.handlers), {});
});

test("internal World IDs generate automatically and persist invisibly", () => {
    const game = loadGame();
    populate(game);
    const generatedId = game.World.id;
    assert.match(generatedId, /^world_[a-z0-9_]+$/);
    game.World.name = "The Crypt";
    const saved = plain(game.World.toData());
    assert.equal(saved.id, generatedId);
    assert.equal(game.World.fromData(saved), true);
    game.World.name = "The Renamed Crypt";
    assert.equal(game.World.id, generatedId);
    assert.equal(game.World.toData().id, generatedId);

    delete saved.id;
    saved.name = "Legacy World Name";
    assert.equal(game.World.fromData(saved), true);
    const migratedId = game.World.id;
    assert.match(migratedId, /^world_[a-z0-9_]+$/);
    assert.notEqual(migratedId, generatedId);
    assert.equal(game.World.fromData(plain(game.World.toData())), true);
    assert.equal(game.World.id, migratedId);
    saved.id = "not a valid id";
    assert.equal(game.World.fromData(saved), false);
    assert.equal(game.World.id, migratedId);

    game.World.clear();
    assert.match(game.World.id, /^world_[a-z0-9_]+$/);
    assert.notEqual(game.World.id, migratedId);
});

test("entry points load scripting dependencies before map and world models", () => {
    for (const filename of ["editor.html", "game.html", "tests/TardTest.html"]) {
        const html = fs.readFileSync(path.join(projectRoot, filename), "utf8");
        const sources = [...html.matchAll(/<script\s+src="([^"]+)"/g)]
            .map(match => match[1].split("?")[0]);
        const positions = ["BAStard", "ObjectScripts", "BAStardProgramCache", "Map", "World"]
            .map(name => sources.findIndex(source => source.endsWith(`/${name}.js`)));
        assert.ok(positions.every((position, index) => position >= 0 &&
            (index === 0 || position > positions[index - 1])));
        for (const source of sources.filter(source => source.includes("Scripting/"))) {
            assert.ok(fs.existsSync(path.resolve(projectRoot,
                path.dirname(filename), source)));
        }
    }
});

test("existing world texture, background, definition, and inventory tests still pass", () => {
    const game = loadGame();
    game.load("tests/includes/TardTest.js");
    for (const name of ["textures", "backgrounds", "definitionIds", "inventoryDefinitions"]) {
        game.load(`tests/suites/World/${name}.js`);
        vm.runInContext(`World_${name}()`, game.context);
    }
    const results = vm.runInContext("__TestResults.flatMap(group => group.results)",
        game.context);
    const failures = results.filter(result => ! result.passed);
    assert.deepEqual(plain(failures.map(result =>
        `${result.name}: ${result.error}`)), []);
    assert.ok(results.length > 10);
});


test("v2 primary item Use scripts round-trip and malformed data rejects atomically", () => {
    const { World } = loadGame();
    World.clear();
    assert.equal(World.setItemDefinition({ id: "heal", scripts: {
        common: { source: "function message return 1 end" },
        events: { use: { source: "print message" } },
    } }), true);
    const data = plain(World.toData());
    assert.equal(World.fromData(data), true);
    const item = World.getItemDefinition("heal");
    assert.equal(World.getScriptProgram(item).diagnostics.length, 0);
    assert.equal(item.scripts.events.use.source, "print message");
    const invalid = plain(data);
    invalid.itemDefinitions.heal.scripts.events.use.source = 42;
    assert.equal(World.fromData(invalid), false);
    assert.equal(World.getItemDefinition("heal"), item);
    assert.equal(World.setItemDefinition({ id: "heal", scripts: 42 }), false);
    assert.equal(World.getItemDefinition("heal"), item);
});

test("only the current development World format is accepted", () => {
    const { World } = loadGame();
    World.clear();
    const current = plain(World.toData());
    assert.equal(current.formatVersion, 0);
    assert.equal(World.fromData(current), true);
    for (const version of [1, 2, 3, 4]) {
        assert.equal(World.fromData({ ...current, formatVersion: version }),
            false);
        assert.equal(World.lastLoadError,
            `Unsupported World format version: ${version}. ` +
            "Expected development format version: 0.");
    }
    const missing = { ...current };
    delete missing.formatVersion;
    assert.equal(World.fromData(missing), false);
    assert.equal(World.lastLoadError,
        "Unsupported World format version: undefined. " +
        "Expected development format version: 0.");
});

test("current inventory IDs do not acquire legacy behavior", () => {
    const { World } = loadGame();
    World.clear();
    for (const [type, definition] of [
        ["Item", { id: "canOfHamms" }],
        ["Weapon", { id: "fingerNail" }],
        ["Armor", { id: "pectoralMass" }],
        ["Ring", { id: "ringOfStinky" }],
    ]) {
        assert.equal(World[`set${type}Definition`](definition), true);
    }
    const saved = plain(World.toData());
    assert.equal(World.fromData(saved), true);
    for (const collection of ["itemDefinitions", "weaponDefinitions",
        "armorDefinitions", "ringDefinitions"]) {
        const definition = Object.values(World[collection])[0];
        assert.equal(definition.legacyAdapterId, undefined);
        assert.equal(definition.legacyBehaviorMigration, undefined);
    }
});

test("item effects and use policies validate atomically", () => {
    const { World } = loadGame();
    World.clear();
    const valid = { id: "phial", effect: {
        type: "healPercentage", percentage: 0.4,
    }, usePolicy: {
        contexts: ["exploration", "battle"],
        actor: { role: "playerCharacter", living: true,
            canUseItems: true },
        target: { kind: "member", allegiance: "sameParty",
            allowSelf: false, living: true, wounded: true, required: true },
        consumption: "onSuccess", effectMode: "builtIn",
    } };
    assert.equal(World.setItemDefinition(valid), true);
    const original = World.getItemDefinition("phial");

    assert.equal(World.setItemDefinition({ ...valid,
        effect: { type: "healPercentage", percentage: 2 } }), false);
    assert.equal(World.getItemDefinition("phial"), original);
    assert.equal(World.setItemDefinition({ ...valid,
        usePolicy: { ...valid.usePolicy, contexts: ["menu"] } }), false);
    assert.equal(World.getItemDefinition("phial"), original);
});


test("weapon, armor and ring event source round-trips and validates atomically", () => {
    const { World } = loadGame();
    World.clear();
    for (const type of ["weapon", "armor", "ring"]) {
        const title = type[0].toUpperCase() + type.slice(1);
        assert.equal(World[`set${title}Definition`]({ id: "gear", scripts: {
            common: { source: "function value return 1 end" },
            events: { equip: { source: "print value" },
                remove: { source: "return" } },
        } }), true);
    }
    const data = plain(World.toData());
    assert.equal(World.fromData(data), true);
    for (const type of ["weapon", "armor", "ring"]) {
        const item = World.getInventoryDefinition(`${type}Definitions`, "gear");
        assert.equal(World.getScriptProgram(item).diagnostics.length, 0);
        assert.equal(item.scripts.events.equip.source, "print value");
        const invalid = plain(data);
        invalid[`${type}Definitions`].gear.scripts.events.remove.source = 42;
        assert.equal(World.fromData(invalid), false);
        assert.equal(World.getInventoryDefinition(`${type}Definitions`, "gear"),
            item);
    }
});


test("world Common libraries invalidate callers and retain diagnostic source", () => {
    const { World, BAStard } = loadGame();
    World.clear();
    const runtime = new BAStard.Runtime();
    const reference = runtime.createScope("owner");
    const run = program => runtime.run(program, "touch", { owner: reference });
    World.scripts = ObjectScripts.fromData({ common: {
        source: "function shared amount return amount * 2 end",
    } });
    World.setEntityDefinition({ id: "guard", scripts: {
        events: { touch: { source: "return shared 3" } },
    } });
    const owner = World.getEntityDefinition("guard");
    const first = World.getScriptProgram(owner).program;
    assert.equal(run(first).value, 6);
    World.scripts.common.source = "function shared amount return amount * 3 end";
    const second = World.getScriptProgram(owner).program;
    assert.notEqual(first, second);
    assert.equal(run(second).value, 9);
    owner.scripts.common.source = "function shared amount return amount + 1 end";
    assert.equal(run(World.getScriptProgram(owner).program).value, 4);
    World.scripts.common.source = "function shared return + end";
    const failure = World.getScriptProgram(owner);
    assert.equal(failure.program, null);
    assert.equal(failure.diagnostics[0].source.name, "world:functions");
});


test("embedded overlay assets round-trip and malformed data rejects atomically", () => {
    const { World } = loadGame();
    World.clear();
    assert.equal(World.setViewportOverlayDefinition({ id: "heal", name: "Heal",
        src: "data:video/webm;base64,AAAA", sourcePath: "heal.webm" }), true);
    const data = plain(World.toData());
    assert.equal(World.fromData(data), true);
    assert.equal(World.getViewportOverlayDefinition("heal").src,
        "data:video/webm;base64,AAAA");
    assert.equal(World.isViewportOverlayDefinition({
        id: "bundled", name: "Bundled",
        src: "assets/viewport-overlays/bundled.webm",
    }), true);
    const owner = World.getViewportOverlayDefinition("heal");
    for (const invalid of [null, [], { heal: { id: "wrong", name: "Heal",
        src: "data:video/webm;base64,AAAA" } }, { heal: { id: "heal",
        name: "Heal", src: "assets/../heal.webm" } }, { heal: { id: "heal",
        name: "Heal", src: "https://example.com/heal.webm" } }]) {
        assert.equal(World.fromData({ ...data,
            viewportOverlayDefinitions: invalid }), false);
        assert.equal(World.getViewportOverlayDefinition("heal"), owner);
    }
    const legacy = { ...data };
    delete legacy.viewportOverlayDefinitions;
    assert.equal(World.fromData(legacy), true);
    assert.equal(World.getViewportOverlayDefinitions().length, 0);
});


test("overlay cues and frame timings persist and invalid event times reject", () => {
    const { World } = loadGame();
    World.clear();
    const definition = { id: "heal", name: "Heal",
        src: "data:video/webm;base64,AAAA", frameTimesMs: [0, 10, 20],
        cues: [{ event: "flashed", startMs: 10, endMs: 210 }] };
    assert.equal(World.setViewportOverlayDefinition(definition), true);
    const data = plain(World.toData());
    assert.equal(World.fromData(data), true);
    assert.deepEqual(plain(World.getViewportOverlayDefinition("heal")),
        { ...definition, scripts: ObjectScripts.create() });
    for (const cues of [[{ event: "bad event", startMs: 10, endMs: 20 }],
        [{ event: "flashed", startMs: 10, endMs: 10 }],
        [{ event: "flashed", startMs: -10, endMs: 10 }], {}]) {
        assert.equal(World.setViewportOverlayDefinition({ ...definition, cues }),
            false);
    }
    assert.equal(World.setViewportOverlayDefinition({ ...definition,
        frameTimesMs: [10, 0] }), false);
});


test("overlay scripts compile, round-trip and reject malformed source data atomically", () => {
    const { World } = loadGame();
    World.clear();
    const definition = { id: "heal", name: "Heal",
        src: "data:video/webm;base64,AAAA",
        cues: [{ event: "flashed", startMs: 10, endMs: 210 }],
        scripts: { common: { source: "function message return 7 end" },
            events: { flashed: { source: "return message" } } } };
    assert.equal(World.setViewportOverlayDefinition(definition), true);
    const owner = World.getViewportOverlayDefinition("heal");
    assert.ok(World.getScriptProgram(owner).program.handlers.flashed);
    assert.equal(World.setObjectScripts(owner, { common: { source: "" },
        events: { functions: { source: "set incomplete to" } } }), true);
    assert.equal(World.getScriptProgram(owner).diagnostics[0].source.name,
        "viewportOverlay:heal:event:functions");
    assert.equal(World.setObjectScripts(owner, { common: { source: "" },
        events: { flashed: { source: "set incomplete to" } } }), true);
    assert.equal(World.getScriptProgram(owner).program, null);
    const data = plain(World.toData());
    assert.equal(World.fromData(data), true);
    assert.equal(World.getViewportOverlayDefinition("heal").scripts.events
        .flashed.source, "set incomplete to");
    const original = World.getViewportOverlayDefinition("heal");
    data.viewportOverlayDefinitions.heal.scripts = { events: { flashed: 7 } };
    assert.equal(World.fromData(data), false);
    assert.equal(World.getViewportOverlayDefinition("heal"), original);
});
