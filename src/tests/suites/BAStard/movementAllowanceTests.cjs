"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fixture = require("../../helpers/movementFixture.cjs");

for (const allowance of [0, 1, 2, 3]) test(`authored allowance ${allowance} resolves exactly that many steps`, () => {
    const g = fixture({ allowance });
    const results = g.map.moveEntities();
    assert.equal(g.entity.x, 2 + allowance);
    assert.equal(results.length, allowance);
    assert.ok(results.every(result => result.stepConsumed && result.kind === "moved"));
});

test("placement override and pure state allowance survive world roundtrip", () => {
    const g = fixture({ allowance: 1, placement: { properties: { movementAllowance: 3 } },
        events: { movementAllowance: 'return @walker baseMovementAllowance' } });
    g.map.moveEntities();
    assert.equal(g.entity.x, 5);
    const data = g.world.toData();
    assert.equal(data.entityDefinitions.walker.movementAllowance, 1);
    assert.equal(data.maps[0].entityPlacements[0].properties.movementAllowance, 3);
    assert.equal(g.world.fromData(data), true);
});

test("alert set during a step affects next turn only; act remains once per turn", () => {
    const g = fixture({ events: {
        movementAllowance: 'if alerted then return 3 end return 1',
        afterMove: 'set alerted to true', act: 'increment acts by 1',
    } });
    g.map.updateEntities();
    assert.equal(g.entity.x, 3);
    g.map.updateEntities();
    assert.equal(g.entity.x, 6);
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.acts, 2);
});

test("normal turning spends an opportunity; hasty turning and moving share one", () => {
    const g = fixture({ placement: { direction: 0 } });
    assert.equal(g.map.moveEntities()[0].kind, "waited");
    assert.equal(g.entity.x, 2);
    assert.equal(g.entity.direction, 1);
    assert.equal(g.map.moveEntities()[0].kind, "moved");
    g.entity.direction = 0;
    g.entity.isHastyMove = () => true;
    assert.equal(g.map.moveEntities()[0].kind, "moved");
    assert.equal(g.entity.x, 4);
});

test("a wall added after the first step blocks the second and exposes only local facts", () => {
    const g = fixture({ allowance: 3, events: {
        movementBlocked: 'set obstacle to event obstruction set spent to event stepConsumed set known to event knowledgeChanged',
    } });
    g.entity.onAfterMove = () => g.map.setCell(4, 2, "wall");
    const results = g.map.moveEntities();
    assert.equal(results[0].kind, "moved");
    assert.equal(results[1].kind, "blocked");
    assert.equal(results[1].attempted.x, 4);
    assert.equal(results[1].obstruction, "terrain");
    assert.equal(results[1].stepConsumed, true);
    const state = g.bridge.inspectEntity(g.map.id, "walker").variables;
    assert.equal(state.obstacle, "terrain");
    assert.equal(state.spent, true);
    assert.equal(state.known, true);
    assert.equal(g.entity.x, 3);
});

test("beforeMove mutation is revalidated before commit", () => {
    const g = fixture();
    let after = 0;
    g.entity.onBeforeMove = (map, actor, facts) => map.setCell(facts.toX, facts.toY, "wall");
    g.entity.onAfterMove = () => ++after;
    const [result] = g.map.moveEntities();
    assert.equal(result.kind, "blocked");
    assert.equal(g.entity.x, 2);
    assert.equal(after, 0);
});

for (const interrupt of ["battle", "remove", "transition", "pause"]) test(`${interrupt} cancels remaining steps before commit`, () => {
    const g = fixture({ allowance: 3 });
    g.entity.onBeforeMove = () => {
        if (interrupt === "battle") g.player.inCombat = true;
        if (interrupt === "remove") g.entity.isActive = false;
        if (interrupt === "transition") g.map.cancelMovement();
        if (interrupt === "pause") g.map.simulationPaused = true;
    };
    const results = g.map.moveEntities();
    assert.equal(results[0].kind, "cancelled");
    assert.equal(g.entity.x, 2);
});

test("round-robin order is stable and actors cannot claim the same cell", () => {
    const g = fixture({ allowance: 2 });
    const other = g.MapEntityBuilder("npc");
    other.placementId = "aaa";
    other.onTouch = () => {};
    other.movesPerTurn = 2;
    other.targetCheck = () => {};
    other.setTarget(12, 4, "script");
    g.map.addEntity(other, 2, 4, 1);
    const order = g.map.moveEntities().map(result => result.actorId);
    assert.deepEqual(Array.from(order), ["aaa", "walker", "aaa", "walker"]);
    other.teleportTo(4, 3, 0);
    other.setTarget(4, 2, "script");
    g.entity.prepareScriptMovement = () => g.entity.setTarget(4, 2, "script");
    g.entity.teleportTo(3, 2, 1);
    g.map.moveEntities();
    assert.notEqual(`${other.x},${other.y}`, `${g.entity.x},${g.entity.y}`);
});

test("large allowances and script work stop at deterministic tick budgets", () => {
    const g = fixture({ allowance: Number.MAX_SAFE_INTEGER,
        events: { movePlan: 'return "wait"' } });
    assert.equal(g.map.moveEntities().length, g.EntityMovementPlanner.maxAttemptsPerTick);
    assert.ok(g.output.some(entry => entry.code === "MOVEMENT_BUDGET"));
    g.EntityMovementPlanner.maxScriptOperationsPerTick = 8;
    g.output.length = 0;
    assert.ok(g.map.moveEntities().length < 256);
    assert.ok(g.output.some(entry => entry.code === "MOVEMENT_BUDGET"));
    assert.equal(g.map._movementBudget, undefined);
});

test("arrival and unavailable path have synchronous, separate lifecycle events", () => {
    const g = fixture({ allowance: 3, events: { movePlan: 'return cell at 3 2',
        destinationReached: 'increment arrivals by 1',
        pathUnavailable: 'increment unavailable by 1' } });
    assert.equal(g.map.moveEntities()[0].kind, "arrived");
    assert.equal(g.map.moveEntities()[0].kind, "arrived");
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.arrivals, 1);
    g.entity.teleportTo(2, 2, 1);
    g.map.setCell(3, 2, "wall");
    assert.equal(g.map.moveEntities()[0].kind, "blocked");
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.unavailable, 1);
});

test("script-origin movement works during input lock and respects explicit pause", () => {
    const g = fixture({ allowance: 2 });
    g.context._inputBlocked = true;
    assert.equal(g.map.moveScriptedEntity(g.entity, { x: 8, y: 2 }).length, 2);
    assert.equal(g.entity.x, 4);
    g.map.simulationPaused = true;
    assert.equal(g.map.moveScriptedEntity(g.entity, { x: 8, y: 2 }).length, 0);
});

test("invalid allowance schema and impure planning are rejected", () => {
    const g = fixture();
    for (const value of [-1, 1.5, "2", null, Infinity]) {
        assert.throws(() => g.world.normalizeEntityDefinition({ id: "invalid", movementAllowance: value }));
        assert.equal(g.map.addEntityPlacement("walker", 1, 1, { properties: { movementAllowance: value } }), null);
    }
    for (const source of ['set @walker variable alerted to true return 2', 'roll into result return result', 'print "side effect" return 2']) {
        for (const event of ["movePlan", "movementAllowance"]) {
            assert.throws(() => g.BAStard.compile({ handlers: { [event]: source } }));
        }
    }
});

test("planning calculations are invocation-local and cannot advance the random stream", () => {
    const g = fixture({ events: {
        movementAllowance: 'set scratch to 2 return scratch',
        movePlan: 'set goal to cell at 12 2 return goal',
    } });
    const random = g.bridge.exportGameplayState().scripts.runtime.randomState;
    g.map.moveEntities();
    assert.equal(g.entity.x, 4);
    assert.deepEqual(Object.keys(g.bridge.inspectEntity(g.map.id, "walker").variables), []);
    assert.equal(g.bridge.exportGameplayState().scripts.runtime.randomState, random);
});

test("sight reactions change the next step while the allowance stays frozen", () => {
    const g = fixture({ allowance: 3, events: {
        movePlan: 'if spotted then return false end return cell at 12 2',
        sightEnter: 'set spotted to true',
    } });
    Object.assign(g.entity, { sightRange: 5, sightSensitivity: 2, fieldOfView: 90 });
    g.bridge.updateSightPerception(0, { force: true, silent: true });
    g.player.teleportTo(7, 2, 0);
    g.map.setCell(7, 2, "floor", { ambientLight: { r: 1, g: 1, b: 1 }, fogDensity: 0 });
    assert.deepEqual(Array.from(g.map.moveEntities(), result => result.kind), ["moved", "waited", "waited"]);
    assert.equal(g.entity.x, 3);
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.spotted, true);
});

for (const timing of ["between opportunities", "in After Move"]) test(`teleport ${timing} discards the old route`, () => {
    const g = fixture({ allowance: 3 });
    let count = 0;
    const teleport = () => {
        if (++count === 1) g.entity.teleportTo(8, 2, 1);
    };
    if (timing === "in After Move") g.entity.onAfterMove = teleport;
    else g.map.onMovementOpportunityResolved = teleport;
    g.map.moveEntities();
    assert.equal(g.entity.x, 10);
});

test("teleport in Before Move cancels the stale physical attempt", () => {
    const g = fixture({ allowance: 3 });
    g.entity.onBeforeMove = () => g.entity.teleportTo(8, 2, 1);
    const results = g.map.moveEntities();
    assert.equal(results.length, 1);
    assert.equal(results[0].kind, "cancelled");
    assert.equal(g.entity.x, 8);
});

for (const interrupt of ["battle", "transition", "modal"]) test(`${interrupt} prevents subsequent Act callbacks`, () => {
    const g = fixture({ allowance: 3, events: { act: 'increment acts by 1' } });
    g.entity.onAfterMove = () => {
        if (interrupt === "battle") g.player.inCombat = true;
        if (interrupt === "transition") g.map.cancelMovement();
        if (interrupt === "modal") g.map.canSimulateMovement = () => false;
    };
    assert.equal(g.map.updateEntities().length, 1);
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.acts, undefined);
});

test("realtime allowances use the shared executor without advancing logical time", () => {
    const g = fixture({ allowance: 3, definition: { realtimeMovement: { intervalMs: 500 } },
        events: { movePlan: "return cell at 12 2", afterMove: "increment steps by 1" } });
    g.context._inputBlocked = true;
    assert.equal(g.map.moveRealtimeEntities().length, 3);
    assert.equal(g.entity.x, 5);
    assert.equal(g.bridge.inspectEntity(g.map.id, "walker").variables.steps, 3);
    assert.equal(g.bridge.statusEffects.clock.tick, 0);
    g.bridge.advanceGameplayTime("wait");
    assert.equal(g.bridge.statusEffects.clock.tick, 1);
    g.map.moveRealtimeEntities();
    assert.equal(g.bridge.statusEffects.clock.tick, 1);
});

test("realtime movePlan can choose a destination or wait", () => {
    const g = fixture({ allowance: 2, definition: { realtimeMovement: { intervalMs: 500 } },
        events: { movePlan: 'if stopped then return false end return cell at 12 2', afterMove: 'set stopped to true' } });
    assert.deepEqual(Array.from(g.map.moveRealtimeEntities(), r => r.kind), ["moved", "waited"]);
    assert.equal(g.entity.x, 3);
});

test("scripted player steps ignore input lock and do not advance logical time", () => {
    const g = fixture();
    g.context._inputBlocked = true;
    g.player.direction = 1;
    const result = g.map.moveScriptedEntity(g.player, { x: 3, y: 9 });
    assert.equal(result[0].kind, "moved");
    assert.equal(g.player.x, 2);
    assert.equal(g.bridge.statusEffects.clock.tick, 0);
});

test("legacy pursuit retains target Touch without entering the occupied cell", () => {
    const g = fixture({ allowance: 3 });
    delete g.entity.prepareScriptMovement;
    g.player.teleportTo(3, 2, 0);
    let touches = 0;
    g.player.onTouch = () => { ++touches; g.player.inCombat = true; };
    g.entity.setTarget(3, 2, "player", g.player.id);
    const results = g.map.moveEntities();
    assert.equal(touches, 1);
    assert.equal(results.length, 1);
    assert.equal(g.entity.x, 2);
});

test("map cancellation in After Move suppresses stale Enter callbacks", () => {
    const g = fixture({ allowance: 3 });
    const trigger = g.MapEntityBuilder("trigger");
    let entered = 0;
    trigger.onEnter = () => ++entered;
    g.map.addEntity(trigger, 3, 2, 0);
    g.entity.onAfterMove = () => g.map.cancelMovement();
    assert.equal(g.map.moveEntities().length, 1);
    assert.equal(g.entity.x, 3);
    assert.equal(entered, 0);
});

test("a pending scripted battle retires movement before its asynchronous start", async () => {
    const g = fixture({ events: { movePlan: "", enter: "start battle" } });
    g.entity.teleportTo(2, 9, 0);
    g.player.direction = 1;
    g.player.movesPerTurn = 3;
    let battles = 0;
    g.context.BattleSystem = {
        isActive: false, hasParty: () => true,
        startEncounter(actor, enemy) {
            ++battles; this.isActive = true; this.enemyEntity = enemy; actor.inCombat = true;
        },
    };
    const results = g.map.moveScriptedEntity(g.player, { x: 5, y: 9 });
    assert.equal(results.length, 1);
    assert.equal(g.player.x, 2);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(battles, 1);
});

test("a stun gained during a movement turn takes effect at the next allowance boundary", () => {
    const g = fixture({allowance: 3});
    g.entity.onAfterMove = () => g.entity.stun(3);
    assert.equal(g.map.moveEntities().length, 3); assert.equal(g.entity.x, 5);
    assert.equal(g.map.moveEntities().length, 0); assert.equal(g.entity.x, 5);
    assert.equal(g.bridge.statusEffects.clock.tick, 0);
});

test("contested-cell movement repeats deterministically after restoring the same saved actors", () => {
    const g = fixture({allowance: 2, events: {movePlan: "return cell at 4 2"}});
    g.map.addEntityPlacement("walker", 4, 4, {id: "other", direction: 0});
    g.bridge.apply(g.world, g.map, g.player, true);
    const saved = g.bridge.exportGameplayState();
    const run = () => {
        const results = g.map.moveEntities();
        const positions = g.map.entities.filter(actor => actor.placementId).map(actor => [actor.placementId, actor.x, actor.y]);
        assert.equal(new Set(positions.map(([, x, y]) => `${x},${y}`)).size, positions.length);
        return JSON.stringify({results, positions});
    };
    const first = run(); g.bridge.restoreGameplayState(saved);
    assert.equal(run(), first);
});

test("knowledge-only observers do not sample entity sight transitions", () => {
    const game = fixture({ definition: {
        startingKnowledge: { mode: "snapshot" },
    } });
    assert.ok(game.entity.knowledge);
    game.entity.sightRange = 8;
    let samples = 0;
    const observeEntity = game.map.observeEntity.bind(game.map);
    game.map.observeEntity = (...args) => {
        samples++;
        return observeEntity(...args);
    };
    game.bridge.updateSightPerception(0, { force: true });
    assert.equal(samples, 0);
});
