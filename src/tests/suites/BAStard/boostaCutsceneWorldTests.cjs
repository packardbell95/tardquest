"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const fixture = require("../../helpers/movementFixture.cjs"), WorldPackage = require("../../../scripts/TardQuestWorldPackage.js");

async function laboratory(t, variant) {
    const opened = await WorldPackage.open(new Blob([fs.readFileSync(path.resolve(__dirname, "../../../examples/boosta-cutscene-laboratory.tqworld"))]));
    t.after(() => opened.assetStore.close());
    const g = fixture(); assert.equal(g.world.fromData(opened.worldData), true);
    for (const entry of g.world.getScriptOwners()) assert.deepEqual(structuredClone(g.world.getScriptProgram(entry.owner).diagnostics), []);
    const map = g.world.maps[0], entrance = map.getEntrance(), player = g.MapEntityBuilder("player");
    const Repository = vm.runInContext("PartyMemberDefinitionRepository", g.context);
    player.addPartyMember(Repository.create(g.world.getPlayerPartyMemberDefinition(), g.world));
    player.party[0].stats.core.hp = 73;
    map.addEntity(player, entrance.x, entrance.y, entrance.direction);
    const bridge = new g.BAStardEventBridge(entry => g.output.push(entry));
    let now = 0, next = 0; const timers = new Map();
    bridge.sequences = new g.BAStardEventBridge.SequenceService({now: () => now, schedule: callback => {timers.set(++next, callback); return next;}, unschedule: id => timers.delete(id)});
    const video = {currentTime: 0, plays: 0, pause() {}, load() {}, removeAttribute() {}, play() {this.plays++; this.currentTime = 0; return Promise.resolve();}};
    const Adapter = vm.runInContext("BAStardOverlayAdapter", g.context), old = bridge.overlays;
    bridge.overlays = new Adapter(entry => g.output.push(entry), video, {scheduleTask: () => 1, cancelTask() {}});
    let lastCue;
    bridge.overlays.onScriptEvent = (...args) => {lastCue = args; old.onScriptEvent(...args);};
    bridge.overlays.onDeactivate = old.onDeactivate; bridge.overlays.setActive(true);
    if (variant === "spawn") {const w = map.getWaypoint("visitor_spawn"); map.setCell(w.x, w.y, "wall");}
    if (variant === "exit") {const w = map.getWaypoint("visitor_exit"); map.setCell(w.x, w.y, "wall");}
    if (variant === "error") {
        const definition = g.world.getEntityDefinition("director");
        g.world.setEntityDefinition({...definition, scripts: {events: {...definition.scripts.events,
            sequence: {source: definition.scripts.events.sequence.source.replace("    start moving", "    set invalid to 1 / 0\n    start moving")}}}});
    }
    bridge.apply(g.world, map, player, false);
    t.after(() => bridge.sequences.cancelAll());
    const vars = id => bridge.inspectEntity(map.id, id)?.variables;
    const guards = () => map.entities.filter(e => e.type.startsWith("patrol_"));
    const poses = () => guards().map(e => ({x: e.x, y: e.y, direction: e.direction, index: vars(e.placementId).stopIndex}));
    const advance = async (ms = 16) => {
        for (let elapsed = 0; elapsed < ms; elapsed += 16) {
            now += 16; bridge.sequences.tick();
            for (let i = 0; i < 8; i++) await Promise.resolve();
        }
    };
    const until = async predicate => {
        for (let n = 0; n < 1500 && !predicate(); n++) await advance();
        assert.ok(predicate(), JSON.stringify({output: g.output, vars: vars("director"), sequence: bridge.sequences.inspect()}));
    };
    const start = () => player.moveForward(map);
    const visitor = () => map.entities.find(e => e.type === "boosta_visitor" && e.isActive);
    const media = time => {video.currentTime = time; video.ontimeupdate?.();};
    const endVideo = async () => {media(3); video.onended?.(); await advance();};
    const clean = () => {
        assert.equal(bridge.sequences.active, false); assert.equal(bridge.sequences.inputLocked, false);
        assert.equal(timers.size, 0); assert.equal(video.hidden, true); assert.equal(Boolean(visitor()), false);
        assert.equal(player.scriptedFacingOwner, undefined);
        for (const guard of guards()) assert.equal(guard.resolveMovementAllowance(map), 1);
    };
    return {...g, map, player, bridge, timers, video, vars, poses, advance, until, guards, start, visitor, media, endVideo, clean, assetStore: opened.assetStore,
        repeatCue: () => old.onScriptEvent(...lastCue)};
}

test("packaged Enter scene: independent patrols, time-spaced approach, midpoint boost, full playback, tracked exact exit and one shot", async t => {
    const g = await laboratory(t);
    assert.equal(g.bridge.sequences.active, false); assert.equal(g.visitor(), undefined);
    assert.equal(g.world.maps.length, 1); assert.equal(g.map.routes.length, 2);
    g.map.entities.find(e => e.placementId === "director").onEnter(g.map, g.guards()[0]);
    assert.equal(g.bridge.sequences.active, false);
    const before = g.poses(); g.map.moveRealtimeEntities(); assert.ok(g.poses().every((p, i) => p.x !== before[i].x || p.y !== before[i].y));
    const frozen = g.poses(); g.start(); assert.equal(g.player.y, 11); assert.equal(g.bridge.sequences.inputLocked, true);
    assert.throws(() => g.bridge.exportGameplayState(), /sequence/);
    const visitor = g.visitor(); assert.ok(visitor.runtimeEntityId); assert.deepEqual([visitor.x, visitor.y], [2, 8]);
    await g.advance(); const position = [visitor.x, visitor.y]; await g.advance(); assert.deepEqual([visitor.x, visitor.y], position);
    g.map.moveRealtimeEntities(); assert.deepEqual(g.poses(), frozen);
    await g.until(() => !g.video.hidden); assert.equal(g.vars("director").approachOutcome, "arrived");
    assert.equal(Math.abs(visitor.x - g.player.x) + Math.abs(visitor.y - g.player.y), 1);
    const adjacent = [visitor.x, visitor.y], direction = g.player.direction;
    g.media(1.49); assert.equal(g.player.party[0].stats.core.maxHp, 100);
    g.media(1.5); g.media(1.55); g.media(1.7); g.repeatCue(); await g.advance(400);
    assert.equal(g.video.hidden, false); assert.equal(g.player.party[0].stats.core.maxHp, 200); assert.equal(g.player.party[0].stats.core.hp, 73);
    assert.equal(g.output.filter(e => e.message === "BOOSTA!").length, 1); assert.equal(g.video.plays, 1);
    assert.deepEqual([visitor.x, visitor.y], adjacent); assert.equal(g.player.direction, direction); assert.equal(g.player.scriptedFacingOwner, undefined);
    assert.equal(g.vars("director").departure, undefined); g.map.moveRealtimeEntities(); assert.deepEqual(g.poses(), frozen);
    const clock = g.bridge.statusEffects.clock.tick; await g.endVideo(); assert.equal(g.vars("director").overlayOutcome, "completed");
    assert.ok(g.player.scriptedFacingOwner); await g.until(() => g.vars("director").sceneDone);
    assert.deepEqual([visitor.x, visitor.y], [17, 3]); assert.equal(g.vars("director").escaped, true); assert.notEqual(g.player.direction, direction);
    assert.equal(g.bridge.statusEffects.clock.tick, clock); g.clean();
    g.map.moveRealtimeEntities(); assert.notDeepEqual(g.poses(), frozen);
    g.player.teleportTo(9, 12, 0); g.start(); await g.advance(); assert.equal(g.visitor(), undefined); assert.equal(g.video.plays, 1);
    // A new visit in the same World run must retain the World one-shot flag.
    const other = g.world.createMap(g.world.regions[0].id, "Revisit test", 5, 5);
    other.addEntity(g.player, 2, 2, 0); g.bridge.apply(g.world, other, g.player, true);
    g.map.addEntity(g.player, 9, 12, 0); g.bridge.apply(g.world, g.map, g.player, true); g.start(); await g.advance();
    assert.equal(g.visitor(), undefined); assert.equal(g.player.party[0].stats.core.maxHp, 200);
    assert.ok(!g.output.some(e => e.level === "error"), JSON.stringify(g.output));
});

test("the imported World re-exports its embedded media, routes and scripts", async t => {
    const g = await laboratory(t);
    const exported = await WorldPackage.create(g.world.toData(), {assetStore: g.assetStore, zip: {date: new Date(0)}});
    const reopened = await WorldPackage.open(exported); t.after(() => reopened.assetStore.close());
    const data = reopened.worldData;
    assert.equal(data.id, "world_boosta_cutscene_laboratory");
    assert.deepEqual(data.maps[0].routes, structuredClone(g.map.routes));
    assert.deepEqual(data.entityDefinitions.director.scripts, structuredClone(g.world.getEntityDefinition("director").scripts));
    const overlay = data.viewportOverlayDefinitions.boosta_overlay;
    assert.equal(overlay.cues[0].startMs, 1500); assert.ok((await (await fetch(overlay.src)).blob()).size > 0);
    assert.equal(g.world.fromData(data), true);
});

for (const variant of ["spawn", "exit", "decode", "replace", "visitor removed", "cancel", "Test stop", "director removed", "map unload", "battle", "error", "timeout"]) {
    test(`${variant} restores allowances, visitor, tasks, media and input on the active map`, async t => {
        const g = await laboratory(t, variant); g.start(); const visitor = g.visitor();
        if (["decode", "replace", "Test stop"].includes(variant)) await g.until(() => !g.video.hidden);
        const staleUpdate = g.video.ontimeupdate, staleEnd = g.video.onended;
        if (variant === "exit") {await g.until(() => !g.video.hidden); await g.endVideo();}
        if (variant === "decode") g.video.onerror();
        if (variant === "replace") g.bridge.overlays.stop();
        if (variant === "visitor removed") visitor.isActive = false;
        if (variant === "cancel") g.bridge.sequences.cancelAll();
        if (variant === "Test stop") g.bridge.overlays.setActive(false);
        if (variant === "director removed") g.map.entities.find(e => e.placementId === "director").isActive = false;
        if (variant === "map unload") {
            const other = g.world.createMap(g.world.regions[0].id, "Interrupting visit", 5, 5);
            other.addEntity(g.player, 2, 2, 0); g.bridge.apply(g.world, other, g.player, true);
        }
        if (variant === "battle") vm.runInContext("globalThis.BattleSystem = {isActive: true}", g.context);
        if (variant === "timeout") {g.map.simulationPaused = true; await g.advance(20100); g.map.simulationPaused = false;}
        await g.until(() => !g.bridge.sequences.active); await g.advance(); g.clean();
        // Queued old media callbacks must not boost or resume after teardown.
        g.video.currentTime = 3; staleUpdate?.(); staleEnd?.(); await g.advance(); g.clean();
        if (variant === "map unload") return; // Old map is no longer scheduled.
        const before = g.poses(); g.map.moveRealtimeEntities(); assert.notDeepEqual(g.poses(), before);
        if (["spawn", "exit", "decode", "replace", "visitor removed", "timeout"].includes(variant)) {
            assert.equal(g.vars("director").sceneDone, true); assert.notEqual(g.vars("director").escaped, true);
            assert.ok(g.output.some(e => /fallback cleanup/.test(e.message)));
        }
        if (!["exit"].includes(variant)) assert.equal(g.player.party[0].stats.core.maxHp, 100);
    });
}

test("owned allowance layers preserve existing/manual changes and independently cancelled invocations", async () => {
    const g = fixture({events: {touch: 'set sequence movement allowance @walker 0 wait for event "first" within 2000 milliseconds',
        enter: 'set sequence movement allowance @walker 2 wait for event "second" within 2000 milliseconds'}});
    g.entity.movementAllowanceOverride = 3;
    const first = g.entity.onTouch(g.map, g.player), second = g.entity.onEnter(g.map, g.player);
    assert.equal(g.entity.movementAllowanceOverride, 3);
    assert.equal(g.entity.resolveMovementAllowance(g.map), 2);
    g.bridge.sequences.notify(g.entity, "first"); await first.completion;
    assert.equal(g.entity.resolveMovementAllowance(g.map), 2);
    g.entity.movementAllowanceOverride = 4;
    g.bridge.sequences.notify(g.entity, "second"); await second.completion;
    assert.equal(g.entity.resolveMovementAllowance(g.map), 4); assert.equal(g.entity.movementAllowanceOverride, 4);
});

for (const variant of ["missing member", "rejected stat"]) test(`${variant} does not report a false BOOSTA success`, async t => {
    const g = await laboratory(t); g.start(); await g.until(() => !g.video.hidden);
    if (variant === "missing member") g.player.party = [];
    else g.player.party[0].stats.core.maxHp = Number.MAX_SAFE_INTEGER;
    g.media(1.5); await g.advance();
    assert.equal(g.output.filter(e => e.message === "BOOSTA!").length, 0);
    assert.ok(g.output.some(e => /BOOSTA failed:/.test(e.message)), JSON.stringify(g.output));
    await g.endVideo(); await g.until(() => !g.bridge.sequences.active); g.clean();
});

test("new sequence cleanup commands reject synchronous/planning contexts", () => {
    const g = fixture();
    for (const event of ["movePlan", "movementAllowance", "act", "beforeMove", "afterMove"]) {
        for (const source of ["set sequence movement allowance @walker 0", "remove @walker after sequence"]) {
            assert.throws(() => g.BAStard.compile({handlers: {[event]: source}}));
        }
    }
});
