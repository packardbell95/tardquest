"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const fixture = require("../../helpers/movementFixture.cjs");
const Package = require("../../../scripts/TardQuestWorldPackage.js");
function scheduled(options = {}) {
    const g = fixture({definition: {realtimeMovement: {intervalMs: 250}}, events: {
        movePlan: 'return cell at 12 2', afterMove: 'increment steps by 1', ...options.events,
    }, ...options});
    let now = 0, next = 0, renders = 0, allowed = true;
    const timers = new Map(), poses = new Map();
    g.context.SceneRenderer = {setEntityPoseOverride: (id, pose) => poses.set(id, pose), clearEntityPoseOverride: id => poses.delete(id)};
    g.context.render = () => ++renders;
    vm.runInContext(fs.readFileSync(path.resolve(__dirname, "../../../scripts/game/Entities/Map/Movement/RealtimeMovementHandler.js"), "utf8"), g.context);
    const handler = vm.runInContext("MapEntityRealtimeMovementHandler", g.context);
    Object.assign(handler, {now: () => now, canMove: () => allowed,
        schedule: (callback, delay) => {timers.set(++next, {callback, due: now + delay}); return next;},
        unschedule: id => timers.delete(id)});
    handler.start(g.map);
    function advance(target) {
        let bound = 10000;
        while (true) {
            const timer = [...timers].filter(([, timer]) => timer.due <= target).sort((a, b) => a[1].due - b[1].due)[0];
            if (!timer) break;
            assert.ok(--bound > 0, "timers must remain bounded");
            now = timer[1].due; timers.delete(timer[0]); timer[1].callback();
        }
        now = target;
    }
    return {...g, handler, timers, poses, advance, time: value => {now = value;},
        allow: value => {allowed = value;}, renders: () => renders};
}
function add(g, id, intervalMs, y = 4, properties = {}) {
    g.world.setEntityDefinition({id, movementAllowance: 1, realtimeMovement: {intervalMs}, scripts: {events: {
        movePlan: {source: `return cell at 12 ${y}`}, afterMove: {source: 'increment steps by 1'},
    }}});
    g.map.addEntityPlacement(id, 2, y, {id, direction: 1, properties});
    g.bridge.apply(g.world, g.map, g.player, true);
    g.handler.start(g.map);
    return g.map.entities.find(e => e.placementId === id);
}
const actor = (g, id = "walker") => g.map.entities.find(e => e.placementId === id);

test("definition and placement timing reject missing, obsolete, misspelled and unsafe values", () => {
    const g = fixture();
    for (const intervalMs of [0, -1, 49, 60001, NaN, Infinity, 50.5, "250", null]) {
        const realtimeMovement = {intervalMs};
        assert.throws(() => g.world.normalizeEntityDefinition({id: "bad", realtimeMovement}));
        assert.equal(g.map.addEntityPlacement("walker", 1, 1, {properties: {realtimeMovement}}), null);
        assert.equal(g.map.updateEntityPlacement("walker", {properties: {realtimeMovement}}), false);
    }
    for (const realtimeMovement of [{}, null, [], {type: "backAndForth"}, {intervalMS: 250}, {intervalMs: 250, hasty: true}]) {
        assert.throws(() => g.world.normalizeEntityDefinition({id: "bad", realtimeMovement}));
        assert.equal(g.map.addEntityPlacement("walker", 1, 1, {properties: {realtimeMovement}}), null);
    }
    for (const intervalMs of [50, 500, 60000]) assert.equal(g.world.normalizeEntityDefinition({id: "ok", realtimeMovement: {intervalMs}}).realtimeMovement.intervalMs, intervalMs);
    assert.equal(g.world.normalizeEntityDefinition({id: "turn"}).realtimeMovement, undefined);
    const bad = g.world.toData(); bad.maps[0].entityPlacements[0].properties.realtimeMovement = {intervalMs: 0};
    assert.equal(g.world.fromData(bad), false);
});

test("no timing record retains turn-based autonomy and receives no realtime opportunities", () => {
    const g = scheduled({definition: {}});
    assert.equal(g.entity.isRealtime, false); g.advance(750); assert.equal(g.entity.x, 2);
    g.map.moveEntities(); assert.equal(g.entity.x, 3); g.handler.stop();
});

test("250 and 750 ms receive three and one opportunities through the inclusive 750 ms boundary", () => {
    const g = scheduled(); const slow = add(g, "slow", 750);
    g.advance(249); assert.equal(actor(g).x, 2); g.advance(250); assert.equal(actor(g).x, 3);
    g.advance(750); assert.equal(actor(g).x, 5); assert.equal(slow.x, 3);
    assert.equal(g.bridge.statusEffects.clock.tick, 0); assert.equal(g.timers.size, 1); g.handler.stop();
});

test("same-definition instances inherit or override independently and clearing restores inheritance", () => {
    const g = scheduled();
    g.map.addEntityPlacement("walker", 2, 4, {id: "fast", direction: 1, properties: {realtimeMovement: {intervalMs: 100}}});
    g.bridge.apply(g.world, g.map, g.player, true); const fast = actor(g, "fast");
    // Both use the same script; supply a horizontal route at this row.
    fast.prepareScriptMovement = () => fast.setTarget(12, 4, "script");
    g.handler.start(g.map); g.advance(300); assert.equal(fast.x, 5); assert.equal(actor(g).x, 3);
    assert.equal(g.world.getEntityDefinition("walker").realtimeMovement.intervalMs, 250);
    g.map.updateEntityPlacement("fast", {properties: {}}); g.handler.start(g.map);
    g.advance(549); assert.equal(fast.x, 5); g.advance(550); assert.equal(fast.x, 6);
    assert.equal(fast.realtimeIntervalMs, 250); g.handler.stop();
});

test("interval edits re-anchor only that entity and do not change an unrelated deadline", () => {
    const g = scheduled(); const slow = add(g, "slow", 750);
    g.advance(100); g.world.setEntityDefinition({...g.world.getEntityDefinition("walker"), realtimeMovement: {intervalMs: 500}});
    g.handler.start(g.map); g.advance(599); assert.equal(actor(g).x, 2);
    g.advance(600); assert.equal(actor(g).x, 3); assert.equal(slow.x, 2);
    g.advance(750); assert.equal(slow.x, 3); g.handler.stop();
});

for (const pause of ["gate", "battle", "map"]) test(`${pause} pause resets deadlines and resumes with a fresh interval`, () => {
    const g = scheduled(); g.advance(100);
    const toggle = value => {if (pause === "gate") g.allow(!value); if (pause === "battle") g.player.inCombat = value; if (pause === "map") g.map.simulationPaused = value;};
    toggle(true); g.advance(2000); assert.equal(g.entity.x, 2); toggle(false);
    g.advance(2025); g.advance(2274); assert.equal(g.entity.x, 2); g.advance(2275); assert.equal(g.entity.x, 3);
    assert.equal(g.bridge.statusEffects.clock.tick, 0); g.handler.stop();
});

test("a late wakeup performs one opportunity and discards missed periods", () => {
    const g = scheduled(); g.time(10000); g.handler._tick(); assert.equal(g.entity.x, 3);
    g.handler._tick(); assert.equal(g.entity.x, 3); g.time(10250); g.handler._tick(); assert.equal(g.entity.x, 4);
    g.handler.stop();
});

test("midpoints expire independently, simultaneous due actors render as one batch, disabled animation clears poses", () => {
    const g = scheduled({definition: {realtimeMovement: {intervalMs: 100}}}); const slow = add(g, "slow", 750);
    g.advance(750); assert.ok(g.poses.has(slow.id)); const slowPose = g.poses.get(slow.id);
    g.advance(800); assert.equal(g.poses.get(slow.id), slowPose);
    g.advance(1124); assert.equal(g.poses.get(slow.id), slowPose); g.advance(1125); assert.equal(g.poses.has(slow.id), false);
    g.advance(1500); assert.ok(g.poses.has(slow.id)); g.handler.animationsEnabled = false; g.advance(1525); assert.equal(g.poses.size, 0);
    g.handler.stop();
    const same = scheduled(); add(same, "same", 250); const before = same.renders(); same.advance(250);
    assert.equal(same.renders() - before, 1); same.handler.stop();
});

test("multiple committed steps and corner routes are never drawn as a single chord", () => {
    const g = scheduled({allowance: 2}); g.advance(250); assert.equal(g.entity.x, 4);
    assert.equal(g.poses.size, 0); assert.equal(g.bridge.statusEffects.clock.tick, 0); g.handler.stop();
});

test("removal, replacement and cancelled map generations discard old poses and callbacks", () => {
    const g = scheduled(); g.advance(250); const old = g.entity; assert.ok(g.poses.has(old.id));
    old.isActive = false; g.advance(275); assert.equal(g.handler._entries.has(old), false); assert.equal(g.poses.size, 0);
    g.bridge.apply(g.world, g.map, g.player, false); g.handler.start(g.map); const replacement = actor(g);
    assert.notEqual(replacement, old); g.advance(524); assert.equal(replacement.x, 2); g.advance(525); assert.equal(replacement.x, 3);
    g.map.cancelMovement(); g.advance(550); assert.equal(g.poses.size, 0); g.advance(799); assert.equal(replacement.x, 3);
    const stale = [...g.timers.values()][0].callback; g.handler.stop(); stale();
    assert.equal(g.timers.size, 0); assert.equal(g.handler._entries.size, 0); assert.equal(g.poses.size, 0);
    assert.equal(replacement.x, 3);
});

test("movement handlers cannot recursively enter a scheduler wakeup", () => {
    const g = scheduled(); let called = 0;
    g.entity.onAfterMove = () => {++called; g.handler._tick();}; g.advance(250);
    assert.equal(called, 1); assert.equal(g.entity.x, 3); g.handler.stop();
});

test("shared wakeup budgets defer unattempted actors ahead of later opportunities without starvation", () => {
    const g = scheduled(); add(g, "aaa", 250); add(g, "bbb", 250, 6);
    g.EntityMovementPlanner.maxAttemptsPerTick = 1;
    g.advance(250); assert.equal(actor(g, "aaa").x, 3); assert.equal(actor(g, "bbb").x, 2); assert.equal(actor(g).x, 2);
    g.advance(275); assert.equal(actor(g, "bbb").x, 3); g.advance(300); assert.equal(actor(g).x, 3);
    assert.ok(g.output.some(e => e.code === "MOVEMENT_BUDGET")); assert.equal(g.bridge.statusEffects.clock.tick, 0); g.handler.stop();
});

test("World packages preserve authored definition and placement intervals, without runtime deadlines", async t => {
    const g = scheduled({placement: {properties: {realtimeMovement: {intervalMs: 750}}}});
    g.advance(750); const before = g.entity.x;
    const data = g.world.toData();
    assert.equal(data.entityDefinitions.walker.realtimeMovement.intervalMs, 250);
    assert.equal(data.maps[0].entityPlacements[0].properties.realtimeMovement.intervalMs, 750);
    const blob = await Package.create(data), opened = await Package.open(blob); t.after(() => opened.assetStore.close());
    assert.equal(JSON.stringify(opened.worldData).includes("nextDueMs"), false);
    assert.equal(g.world.fromData(opened.worldData), true);
    const saved = g.bridge.exportGameplayState(); assert.equal(JSON.stringify(saved).includes("nextDueMs"), false);
    g.handler.stop(); g.bridge.restoreGameplayState(saved); g.handler.start(g.map);
    const restored = actor(g); assert.equal(restored.realtimeIntervalMs, 750); assert.equal(restored.x, before);
    g.advance(1499); assert.equal(restored.x, before); g.advance(1500); assert.equal(restored.x, before + 1); g.handler.stop();
});

test("host suspension resets overdue intervals even when hidden-document timers never ran", () => {
    const g = scheduled(); g.advance(100); g.handler.suspend(); g.time(10000); g.handler._tick();
    assert.equal(g.entity.x, 2); g.time(10249); g.handler._tick(); assert.equal(g.entity.x, 2);
    g.time(10250); g.handler._tick(); assert.equal(g.entity.x, 3); g.handler.stop();
});

test("stunned, disabled and sequence-owned entities skip opportunities at their authored cadence", () => {
    for (const reason of ["stunned", "disabled", "owned"]) {
        const g = scheduled();
        if (reason === "stunned") g.entity.isStunned = () => true;
        if (reason === "disabled") g.entity.movementDisabled = true;
        if (reason === "owned") g.entity.scriptedMovementOwner = "sequence";
        g.advance(250); assert.equal(g.entity.x, 2);
        g.entity.isStunned = () => false; g.entity.movementDisabled = false; g.entity.scriptedMovementOwner = null;
        g.advance(499); assert.equal(g.entity.x, 2); g.advance(500); assert.equal(g.entity.x, 3);
        g.handler.stop();
    }
});

test("sequence allowance freezes consume ordinary deadlines and resume without catch-up", async t => {
    const g = scheduled({events: {movePlan: 'return cell at 12 2',
        touch: 'set sequence movement allowance @walker 0 wait for event "resume" within 20000 milliseconds'}});
    t.after(() => {g.handler.stop(); g.bridge.sequences.cancelAll();});
    g.advance(250); assert.equal(g.entity.x, 3);
    const pending = g.entity.onTouch(g.map, g.player);
    g.advance(5250); assert.equal(g.entity.x, 3);
    g.bridge.sequences.notify(g.entity, "resume"); await pending.completion;
    assert.equal(g.entity.resolveMovementAllowance(g.map), 1);
    g.handler._tick(); assert.equal(g.entity.x, 3);
    g.advance(5499); assert.equal(g.entity.x, 3);
    g.advance(5500); assert.equal(g.entity.x, 4);
    assert.equal(g.bridge.statusEffects.clock.tick, 0);
});

test("an authored spawn during movement joins on a fresh deadline and removal clears that incarnation", () => {
    const g = scheduled({events: {movePlan: 'return cell at 12 2',
        afterMove: "if spawned is false then spawn entity \"runner\" at cell 2 4 facing east into spawned end"}});
    g.world.setEntityDefinition({id: "runner", realtimeMovement: {intervalMs: 100}, scripts: {events: {
        movePlan: {source: 'return cell at 12 4'}, afterMove: {source: 'increment steps by 1'},
        removeMe: {source: "remove entity"},
    }}});
    g.advance(250); const child = g.map.entities.find(e => e.runtimeEntityId);
    assert.ok(child?.isRealtime); assert.equal(child.x, 2);
    g.advance(349); assert.equal(child.x, 2); g.advance(350); assert.equal(child.x, 3);
    assert.ok(g.poses.has(child.id));
    g.entity.onAfterMove = () => {};
    g.bridge.dispatch(child.scriptOwner, child, "removeMe", g.map, g.player);
    g.handler.start(g.map); assert.equal(g.handler._entries.has(child), false); assert.equal(g.poses.has(child.id), false);
    g.advance(500); assert.equal(child.x, 3); g.handler.stop();
});

test("a map change during movement discards the outgoing batch's presentation", () => {
    const g = scheduled(), other = g.world.createMap(g.world.regions[0].id, "Next map", 9, 9);
    g.entity.onAfterMove = () => g.handler.start(other);
    g.advance(250); assert.equal(g.handler._gameMap, other); assert.equal(g.poses.size, 0);
    assert.equal(g.entity.x, 3); g.advance(1000); assert.equal(g.entity.x, 3); g.handler.stop();
});

test("enabling the first realtime interval through a definition or placement notifies the host", () => {
    for (const mode of ["definition", "placement"]) {
        const g = scheduled({definition: {}}); g.handler.stop();
        g.map.onEntityChange = () => g.map.entities.some(e => e.isRealtime)
            ? g.handler.start(g.map) : g.handler.stop();
        if (mode === "definition") g.world.setEntityDefinition({...g.world.getEntityDefinition("walker"), realtimeMovement: {intervalMs: 100}});
        else g.map.updateEntityPlacement("walker", {properties: {realtimeMovement: {intervalMs: 100}}});
        assert.equal(g.handler._gameMap, g.map); g.advance(100); assert.equal(g.entity.x, 3);
        if (mode === "definition") {const next = {...g.world.getEntityDefinition("walker")}; delete next.realtimeMovement; g.world.setEntityDefinition(next);}
        else g.map.updateEntityPlacement("walker", {properties: {}});
        assert.equal(g.handler._gameMap, null); assert.equal(g.timers.size, 0);
    }
});

test("production game movement gate tracks battle mechanics and exit media",
    () => {
        const g = scheduled();
        const other = add(g, "z-other", 250, 4);
        const walker = actor(g);
        const html = fs.readFileSync(path.resolve(
            __dirname, "../../../game.html"
        ), "utf8");
        const gate = html.match(
            /MapEntityRealtimeMovementHandler\.canMove = \(\) => ! \([\s\S]*?\n        \);/
        );
        assert.ok(gate, "production movement gate must be exercised");
        Object.assign(g.context, {
            animationActive: false, editorPreviewMode: false,
            previewMusicActive: true, document: { hidden: false },
            playerEntity: g.player, BattleSystem: {
                isActive: false, _endingResponse: false,
            },
            battleExitMovementHold: null,
            GameControl: { awaitingPlayerText: false },
            Modal: { isOpen: () => false },
            MAP: g.map, menu: { isOpen: () => false }, gameOver: false,
        });
        vm.runInContext(gate[0], g.context);
        g.map.canSimulateMovement = () => g.handler.canMove();

        // Battle begins in an NPC's after-move reaction, before the other
        // due actor has performed its movement opportunity.
        walker.onAfterMove = () => {
            g.context.BattleSystem.isActive = true;
            g.handler.suspend();
        };
        g.advance(250);
        assert.equal(walker.x, 3);
        assert.equal(other.x, 2);
        assert.equal(g.poses.size, 0);
        assert.equal(g.handler.canMove(), false);
        assert.equal(g.map.canRunMovement(), false);
        walker.onAfterMove = null;
        g.advance(1000);
        assert.equal(walker.x, 3);
        assert.equal(other.x, 2);

        // BattleEnd BAStard responses may continue after isActive clears.
        g.context.BattleSystem.isActive = false;
        g.context.BattleSystem._endingResponse = true;
        g.advance(1500);
        assert.equal(walker.x, 3);
        assert.equal(other.x, 2);

        // Victory media holds the map after battleEnd responses finish.
        g.context.BattleSystem._endingResponse = false;
        g.context.battleExitMovementHold = {};
        g.advance(2000);
        assert.equal(walker.x, 3);
        assert.equal(other.x, 2);
        g.context.battleExitMovementHold = null;
        g.advance(2025);
        assert.equal(g.handler.canMove(), true);
        assert.equal(g.map.canRunMovement(), true);
        g.advance(2274);
        assert.equal(walker.x, 3);
        assert.equal(other.x, 2);
        g.advance(2275);
        assert.equal(walker.x, 4);
        assert.equal(other.x, 3);
        g.handler.stop();
    }
);
