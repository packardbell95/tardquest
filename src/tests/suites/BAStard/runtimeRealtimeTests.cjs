"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fixture = require("../../helpers/movementFixture.cjs");
const {ballScripts} = require("../../fixtures/realtimeScripts.cjs");
function ballGame() {
    const g = fixture({definition: {realtimeMovement: {intervalMs: 500}, tags: ["rollingHazard"]},
        events: Object.fromEntries(Object.entries(ballScripts.events).map(([name, script]) => [name, script.source]))});
    g.vars = id => g.bridge.inspectEntity(g.map.id, id ?? "walker").variables;
    return g;
}

test("neutral registration preserves ordinary hooks and supplies no implicit movement", () => {
    const g = fixture({definition: {realtimeMovement: {intervalMs: 250}}, events: {movePlan: ""}});
    assert.equal(g.entity.isRealtime, true);
    assert.equal(g.entity.realtimeIntervalMs, 250);
    assert.equal(g.entity.move, undefined);
    assert.equal(g.entity.previewRealtimeTouch, undefined);
    assert.equal(g.entity.isHastyMove(), false);
    assert.equal(g.map.moveRealtimeEntities().length, 0);
    assert.equal(g.entity.x, 2);
    assert.equal(g.entity.direction, 1);
});

test("unrelated authored entities move only when explicitly selected, without ticking gameplay time", () => {
    const g = fixture({definition: {realtimeMovement: {intervalMs: 250}}});
    g.world.setEntityDefinition({id: "courier", realtimeMovement: {intervalMs: 750}, scripts: {events: {movePlan: {source: 'return cell at 12 4'}}}});
    g.map.addEntityPlacement("courier", 2, 4, {id: "courier", direction: 1});
    g.bridge.apply(g.world, g.map, g.player, true);
    const walker = g.map.entities.find(e => e.placementId === "walker"), courier = g.map.entities.find(e => e.placementId === "courier");
    g.map.moveRealtimeEntities([courier]); assert.equal(courier.x, 3); assert.equal(walker.x, 2);
    g.map.moveRealtimeEntities([walker]); assert.equal(walker.x, 3); assert.equal(courier.x, 3);
    assert.equal(g.bridge.statusEffects.clock.tick, 0);
});

test("authored wall rebound reports one impact, local facts and knowledge, then moves on the next opportunity", () => {
    const g = ballGame();
    g.map.setCell(3, 2, "wall");
    const [result] = g.map.moveRealtimeEntities();
    assert.equal(result.kind, "blocked"); assert.equal(result.obstruction, "terrain");
    assert.equal(result.attempted.x, 3); assert.equal(result.stepConsumed, true);
    assert.equal(result.knowledgeChanged, true);
    assert.equal(g.vars().impacts, 1); assert.equal(g.vars().reverse, true);
    assert.equal(g.entity.direction, 3); assert.equal(g.entity.x, 2);
    g.map.moveRealtimeEntities(); assert.equal(g.entity.x, 1); assert.equal(g.vars().impacts, 1);
    assert.equal(g.output.filter(e => e.level === "error").length, 0);
});

test("two authored balls rebound apart once, without overlap or an engine collision group", () => {
    const g = ballGame();
    g.map.addEntityPlacement("walker", 3, 2, {id: "other", direction: 3, variables: {reverse: true}});
    g.bridge.apply(g.world, g.map, g.player, true);
    const first = g.map.entities.find(e => e.placementId === "walker"), second = g.map.entities.find(e => e.placementId === "other");
    // Both are due. Stable identity order chooses 'other' first.
    g.map.moveRealtimeEntities();
    assert.equal(g.vars("other").contacts, 1);
    assert.equal(g.vars().contacts, undefined);
    assert.equal(g.vars("other").reverse, false); assert.equal(g.vars().reverse, true);
    assert.equal(first.x, 1); assert.equal(second.x, 3);
    g.map.moveRealtimeEntities(); assert.equal(second.x, 4);
    assert.notEqual(first.x, second.x);
    assert.equal(g.vars("other").contacts, 1);
});

for (const victim of ["player", "ordinary"]) test(`authored contact with ${victim} reports one collision and never overlaps its blocking cell`, () => {
    const g = ballGame();
    if (victim === "player") g.player.teleportTo(3, 2, 0);
    else {
        const inert = g.MapEntityBuilder("crate"); g.map.addEntity(inert, 3, 2, 0);
    }
    const [result] = g.map.moveRealtimeEntities();
    assert.equal(result.obstruction, "entity"); assert.equal(g.entity.x, 2);
    assert.equal(g.vars().contacts, 1); assert.equal(g.vars().reverse, true);
    g.map.moveRealtimeEntities(); assert.equal(g.entity.x, 1); assert.equal(g.vars().contacts, 1);
    assert.equal(g.output.filter(e => e.level === "error").length, 0);
});

test("movementBlocked receives the exact blocking actor for script-owned contact effects", () => {
    const g = fixture({definition: {realtimeMovement: {intervalMs: 500}}, events: {
        movePlan: 'return cell at 3 2', movementBlocked: "set wasPlayer to actor is @player increment hits by 1",
    }});
    g.player.teleportTo(3, 2, 0); g.map.moveRealtimeEntities();
    const vars = g.bridge.inspectEntity(g.map.id, "walker").variables;
    assert.equal(vars.wasPlayer, true); assert.equal(vars.hits, 1);
});
