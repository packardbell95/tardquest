"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), vm = require("node:vm");
const { fixture } = require("../../fixtures/status-runtime.cjs");
const plain = value => JSON.parse(JSON.stringify(value));
test("D2/D3 real bridge poison persists across flee, off-map ticks, re-entry and save restoration", async () => {
    const g = fixture();
    g.world.setStatusEffectDefinition({ id: "poison", duration: { timeUnits: 10 }, effects: [{ event: "timeTick", type: "damage", amount: 7 }] });
    const service = g.bridge.statusEffects;
    assert.equal(service.apply(g.target, "poison", g.actor), true);
    await g.battle.endEncounter("enemy ran");
    g.bridge.advanceGameplayTime("wait"); assert.equal(g.target.stats.core.hp, 43);
    const map = g.world.createMap(g.map.regionId, "Other", 5, 5);
    g.bridge.apply(g.world, map, g.player, true);
    const snapshot = plain(g.bridge.exportGameplayState());
    g.bridge.advanceGameplayTime("move"); assert.equal(g.target.stats.core.hp, 36);
    g.bridge.apply(g.world, g.map, g.player, true);
    assert.equal(g.map.entities.find(e => e.placementId === "opponent").party[0], g.target);
    assert.equal(g.target.stats.core.hp, 36);
    g.bridge.apply(g.world, map, g.player, true); g.bridge.restoreGameplayState(snapshot);
    g.bridge.advanceGameplayTime("wait");
    g.bridge.apply(g.world, g.map, g.player, true);
    assert.equal(g.map.entities.find(e => e.placementId === "opponent").party[0].stats.core.hp, 36);
    const before = plain(g.bridge.exportGameplayState()), bad = structuredClone(before);
    bad.gameplayClock.tick = -1; assert.throws(() => g.bridge.restoreGameplayState(bad)); assert.deepEqual(plain(g.bridge.exportGameplayState()), before);
});
test("D3 off-map poison kills without remote map simulation or resurrection/rewards on reactivation", async () => {
    const g = fixture();
    g.world.setStatusEffectDefinition({ id: "poison", effects: [{ event: "timeTick", type: "damage", amount: 50 }] });
    const service = g.bridge.statusEffects;
    service.apply(g.target, "poison"); service.apply(g.other, "poison");
    await g.battle.endEncounter("scripted");
    const map = g.world.createMap(g.map.regionId, "Other", 5, 5); g.bridge.apply(g.world, map, g.player, true);
    let remoteMoves = 0; g.map.updateEntities = () => remoteMoves++;
    g.bridge.advanceGameplayTime("wait");
    assert.equal(g.target.stats.core.hp, 0); assert.equal(remoteMoves, 0);
    g.bridge.apply(g.world, g.map, g.player, true);
    assert.equal(g.map.entities.some(e => e.placementId === "opponent"), false);
    g.bridge.apply(g.world, map, g.player, true); g.bridge.apply(g.world, g.map, g.player, true);
    assert.equal(g.map.entities.some(e => e.placementId === "opponent"), false);
});
test("D6 Move helpers apply statuses once and synchronous status scripts queue validated effects", async () => {
    const g = fixture({ use: 'apply member status event target "poison" return true' });
    g.world.setStatusEffectDefinition({ id: "poison", duration: { timeUnits: 2 }, scripts: { events: {
        timeTick: { source: 'increment ticks by 1 queue status damage event owner 4' },
        onExpire: { source: 'print "Expired"' },
    } } });
    const definition = g.world.getStatusEffectDefinition("poison");
    assert.equal(g.world.getScriptProgram(definition).diagnostics.length, 0);
    assert.equal(g.world.getStatusEffectReferences("poison").length, 1);
    assert.equal(g.world.removeStatusEffectDefinition("poison"), false);
    g.battle.queuedMoves = []; g.battle.useMove(g.actor, "crush", g.target); await g.battle.commit();
    assert.equal(g.actor.getMovePowerPoints("crush"), 2); assert.equal(g.target.statusEffects.length, 1);
    assert.equal(g.bridge.statusEffects.clock.tick, 1); assert.equal(g.target.stats.core.hp, 50);
    await g.battle.endEncounter("scripted");
    g.bridge.advanceGameplayTime("wait"); assert.equal(g.target.stats.core.hp, 46);
    assert.equal(g.target.statusEffects[0].state.ticks, 1);
    g.bridge.advanceGameplayTime("move"); assert.equal(g.target.stats.core.hp, 42);
    assert.equal(g.target.statusEffects.length, 0); assert.equal(g.output.filter(e => e.message === "Expired").length, 1);
});
test("D5 before-damage and retaliation settle before the Phase C immutable response", async () => {
    const g = fixture({ use: 'return battle direct damage event target 20' });
    g.world.setStatusEffectDefinition({ id: "shield", effects: [{ event: "beforeDamage", type: "adjustDamage", amount: -5 }] });
    g.world.setStatusEffectDefinition({ id: "reflect", effects: [{ event: "afterDamage", type: "retaliate", ratio: 0.5 }] });
    g.bridge.statusEffects.apply(g.target, "shield"); g.bridge.statusEffects.apply(g.target, "reflect");
    const responses = [];
    g.battle.onBattleResponse = (name, detail) => { responses.push(name); if (name === "actionResolved") {
        assert.equal(g.target.stats.core.hp, 35); assert.equal(g.actor.stats.core.hp, 43); assert.equal(detail.actualHpLost, 15); assert.equal(Object.isFrozen(detail), true);
    } };
    g.battle.useMove(g.actor, "crush", g.target); await g.battle.commit();
    assert.deepEqual(responses, ["actionResolved"]);
});
test("D5 Speed changes reorder only pending actors and final PP cost revalidates at execution", async () => {
    const g = fixture({ use: 'return true' });
    g.actor.stats.core.speed = 30; g.ally.stats.core.speed = 20; g.target.stats.core.speed = 10;
    g.world.setStatusEffectDefinition({ id: "haste", modifiers: [{ kind: "core", stat: "speed", operation: "add", value: 100 }] });
    g.world.setStatusEffectDefinition({ id: "expensive", modifiers: [{ kind: "ppCost", operation: "add", value: 3 }] });
    const starts = [];
    g.battle.onLearnedMoveEnd = outcome => { if (outcome.actor === g.actor) { g.bridge.statusEffects.apply(g.target, "haste"); g.bridge.statusEffects.apply(g.ally, "expensive"); } };
    g.battle.onMoveStart = move => starts.push(move.actor);
    g.battle.useMove(g.actor, "crush", g.target); g.battle.useMove(g.ally, "crush", g.target); g.battle.useMove(g.target, "crush", g.actor);
    await g.battle.commit();
    assert.deepEqual(starts, [g.actor, g.target, g.ally]); assert.equal(new Set(starts).size, 3);
    assert.equal(g.ally.getMovePowerPoints("crush"), 3); assert.equal(g.actor.getMovePowerPoints("crush"), 2);
});

test("round-boundary poison death responds exactly once before battleEnd and a partial flee never ticks", async () => {
    const g = fixture({ use: "return true" });
    g.world.setStatusEffectDefinition({ id: "poison", effects: [{ event: "timeTick", type: "damage", amount: 50 }] });
    g.bridge.statusEffects.apply(g.target, "poison"); g.bridge.statusEffects.apply(g.other, "poison");
    const events = [];
    g.battle.onBattleResponse = (name, detail) => events.push([name, detail.deceased?.id ?? null]);
    g.battle.useMove(g.actor, "crush", g.target); await g.battle.commit();
    assert.equal(g.bridge.statusEffects.clock.tick, 1);
    assert.deepEqual(events, [["actionResolved", null], ["memberDeath", g.target.id], ["memberDeath", g.other.id], ["battleEnd", null]]);
    assert.equal(g.battle.isActive, false);
    const h = fixture({ use: "return true" });
    h.battle.onBattleResponse = async name => { if (name === "actionResolved") await h.battle.endEncounter("player ran"); };
    h.battle.useMove(h.actor, "crush", h.target); h.battle.useMove(h.ally, "crush", h.target); await h.battle.commit();
    assert.equal(h.bridge.statusEffects.clock.tick, 0); assert.equal(h.bridge.statusEffects.clock.currentUnit, null);
    h.bridge.advanceGameplayTime("move"); assert.equal(h.bridge.statusEffects.clock.tick, 1);
});

test("an explicit death script queues one validated response, ordinary dead-owner retaliation is suppressed", async () => {
    const g = fixture({ use: 'return battle direct damage event target 50' });
    g.world.setStatusEffectDefinition({ id: "ordinary", persistence: { throughDeath: true }, effects: [{ event: "afterDamage", type: "retaliate", amount: 10 }] });
    g.world.setStatusEffectDefinition({ id: "death", persistence: { throughDeath: true }, scripts: { events: { memberDeath: { source: 'queue status damage event attacker 3' } } } });
    g.bridge.statusEffects.apply(g.target, "ordinary"); g.bridge.statusEffects.apply(g.target, "death");
    g.battle.useMove(g.actor, "crush", g.target); await g.battle.commit();
    assert.equal(g.actor.stats.core.hp, 47); assert.equal(g.target.stats.core.hp, 0);
});

test("GameStateCoordinator validates player statuses and clock before mutation and restores both before mapLoad", async () => {
    const g = fixture(); await g.battle.endEncounter("scripted");
    g.world.setStatusEffectDefinition({ id: "boost", duration: { timeUnits: 3 }, modifiers: [{ kind: "core", stat: "strength", operation: "add", value: 10 }] });
    g.bridge.statusEffects.apply(g.actor, "boost"); g.bridge.advanceGameplayTime("wait");
    const Coordinator = vm.runInContext("GameStateCoordinator", g.context);
    let current = g.map, loads = 0;
    const coordinator = new Coordinator({ getWorld: () => g.world, getMap: () => current, getPlayer: () => g.player, getScriptBridge: () => g.bridge,
        loadMap: async id => { loads++; current = g.world.getMap(id); g.bridge.apply(g.world, current, g.player, false, { dispatchLifecycle: false }); },
        createPartyMember: state => g.PartyMemberDefinitionRepository.createRestoreShell(state, g.world) });
    const snapshot = plain(coordinator.capture());
    for (const change of [s => s.bridge.gameplayClock.tick = -1, s => s.player.party[0].statusEffects[0].appliedAt.tick = 500, s => s.player.party[0].statusEffects[0].remainingTimeUnits = -1, s => s.player.party[0].statusEffects[0].statusId = "missing", s => s.bridge.gameplayClock.advance = "forged"]) {
        const bad = structuredClone(snapshot); change(bad); await assert.rejects(coordinator.restore(bad)); assert.equal(loads, 0); assert.deepEqual(plain(coordinator.capture()), snapshot);
    }
    g.bridge.advanceGameplayTime("move"); await coordinator.restore(snapshot);
    assert.equal(g.bridge.statusEffects.clock.tick, 1); assert.equal(g.player.party[0].statusEffects[0].remainingTimeUnits, 2);
    assert.equal(g.player.party[0].getEffectiveCoreStat("strength"), 10);
});

test("real exploration entry points tick successful moves and Wait once; blocked/touch/turn/items/teleport tick zero", async () => {
    const g = fixture(); await g.battle.endEncounter("scripted");
    const fs = require("node:fs"), path = require("node:path");
    const html = fs.readFileSync(path.resolve(__dirname, "../../../game.html"), "utf8");
    Object.assign(g.context, { MAP: g.map, playerEntity: g.player, gameOver: false, pendingTeleport: false,
        menu: { isOpen: () => false }, SceneRenderer: { setEntityPoseOverride() {}, clearEntityPoseOverride() {}, getCameraAngle: () => 0 },
        GameControl: { update() {}, getInputDelayMs: () => 0 }, render() {}, playSFX() {}, updateSeenTiles() {}, waitForPaint: async () => {}, endOfPlayerMove: async () => {}, sleepMs: async () => {} });
    vm.runInContext(html.slice(html.indexOf("        function directionToCoordinate(direction)"), html.indexOf("        function updateBreathingSFX()")), g.context);
    g.player.setTurningDirection = () => {};
    // A wall blocks the forward cell without taking time.
    g.map.getCell(2, 1).isWall = true;
    await vm.runInContext('move("forward")', g.context); assert.equal(g.bridge.statusEffects.clock.tick, 0);
    await vm.runInContext('move("strafeLeft")', g.context); assert.equal(g.bridge.statusEffects.clock.tick, 1);
    await vm.runInContext('wait()', g.context); assert.equal(g.bridge.statusEffects.clock.tick, 2);
    await vm.runInContext('turnLeft();', g.context); assert.equal(g.bridge.statusEffects.clock.tick, 2);
    g.map.touchEntitiesAt = () => true;
    await vm.runInContext('move("forward")', g.context); assert.equal(g.bridge.statusEffects.clock.tick, 2);
    g.player.setCoordinate(g.map, { x: 3, y: 3 }); assert.equal(g.bridge.statusEffects.clock.tick, 2);
    g.world.setItemDefinition({ id: "heal", effect: { type: "heal", amount: 5 } });
    g.actor.traits.canUse = true; g.actor.stats.core.hp = 40; g.player.inventory.addItem("heal", 1);
    vm.runInContext('Object.assign(ITEMS, InventoryDefinitionRepository.createRuntimeDefinitions(World.getItemDefinitions(), "item"))', g.context);
    assert.equal(await g.actor.useItem("heal", g.actor, { name: "exploration" }), true); assert.equal(g.bridge.statusEffects.clock.tick, 2);
});

test("a poisoned NPC can heal on an active authored Healing Tile and retain HP/status on the next encounter", async () => {
    const g = fixture();
    g.world.setStatusEffectDefinition({ id: "poison", effects: [{ event: "timeTick", type: "damage", amount: 7 }] });
    g.bridge.statusEffects.apply(g.target, "poison"); await g.battle.endEncounter("enemy ran");
    g.bridge.advanceGameplayTime("wait"); assert.equal(g.target.stats.core.hp, 43);
    g.world.setEntityDefinition({ id: "spring", scripts: { events: { enter: { source: 'set recipient to event actor party leader heal party member recipient 10' } } } });
    g.map.addEntityPlacement("spring", 3, 3, { id: "spring" });
    g.bridge.apply(g.world, g.map, g.player, true);
    const enemy = g.map.entities.find(e => e.placementId === "opponent");
    enemy.setCoordinate(g.map, { x: 3, y: 3 }); g.map.triggerEnterEventsForActor(enemy);
    assert.equal(g.target.stats.core.hp, 50); assert.equal(g.target.statusEffects.length, 1); assert.equal(g.bridge.statusEffects.clock.tick, 1);
    g.battle.startEncounter(g.player, enemy); assert.equal(g.target.stats.core.hp, 50); assert.equal(g.target.statusEffects.length, 1);
});

test("scripted battle item damage uses shared shields/reactions before one response and consumes once", async () => {
    const g = fixture(); g.actor.traits.canUse = true;
    g.world.setStatusEffectDefinition({ id: "shield", effects: [{ event: "beforeDamage", type: "adjustDamage", amount: -5 }] });
    g.world.setStatusEffectDefinition({ id: "reflect", effects: [{ event: "afterDamage", type: "retaliate", ratio: 0.5 }] });
    g.bridge.statusEffects.apply(g.target, "shield"); g.bridge.statusEffects.apply(g.target, "reflect");
    vm.runInContext(`World.setItemDefinition({id:"bomb", usePolicy:ItemUseCoordinator.normalizePolicy({usePolicy:{contexts:["battle"],effectMode:"scripted",target:{kind:"member",allegiance:"enemy",required:true}}}),scripts:{events:{use:{source:'damage entity party event targetEntity 20 return true'},afterUse:{source:'print "Presented"'}}}}); Object.assign(ITEMS,InventoryDefinitionRepository.createRuntimeDefinitions(World.getItemDefinitions(),"item"));`, g.context);
    g.player.inventory.addItem("bomb", 1); const events = [];
    g.battle.onBattleResponse = name => { events.push(name); assert.equal(g.target.stats.core.hp, 35); assert.equal(g.actor.stats.core.hp, 43); assert.equal(g.player.inventory.hasItem("bomb"), false); assert.equal(g.output.some(e => e.message === "Presented"), false); };
    assert.equal(await g.battle.performUseItem(g.actor, "bomb", g.target), true);
    assert.deepEqual(events, ["actionResolved"]); assert.equal(g.output.filter(e => e.message === "Presented").length, 1);
    assert.equal(g.bridge.statusEffects.clock.tick, 0);
});

test("scripted exploration items apply/remove typed statuses without adding time or a second consumption path", async () => {
    const g = fixture(); await g.battle.endEncounter("scripted"); g.actor.traits.canUse = true;
    g.world.setStatusEffectDefinition({ id: "poison", duration: { timeUnits: 3 } });
    vm.runInContext(`for (const [id, source] of [["applyStatus", 'apply member status event target "poison" return true'], ["cureStatus", 'if member has status event target "poison" then remove member status event target "poison" return true end return false']]) World.setItemDefinition({id, usePolicy:ItemUseCoordinator.normalizePolicy({usePolicy:{contexts:["exploration","battle"],effectMode:"scripted",target:{kind:"member",required:true}}}),scripts:{events:{use:{source},afterUse:{source:'print "Item finished"'}}}}); Object.assign(ITEMS,InventoryDefinitionRepository.createRuntimeDefinitions(World.getItemDefinitions(),"item"));`, g.context);
    g.player.inventory.addItem("applyStatus", 1); g.player.inventory.addItem("cureStatus", 1);
    assert.equal(await g.actor.useItem("applyStatus", g.actor, { name: "exploration" }), true);
    assert.equal(g.actor.statusEffects[0].source.memberKey, g.actor.statusOwnerKey);
    assert.equal(await g.actor.useItem("cureStatus", g.actor, { name: "exploration" }), true);
    assert.equal(g.actor.statusEffects.length, 0); assert.equal(g.bridge.statusEffects.clock.tick, 0);
    assert.equal(g.player.inventory.hasItem("applyStatus"), false); assert.equal(g.player.inventory.hasItem("cureStatus"), false);
    assert.equal(g.output.filter(e => e.message === "Item finished").length, 2);
});

test("spawned party status identities survive off-map ticks and gameplay snapshot restoration", async () => {
    const g = fixture(); await g.battle.endEncounter("scripted");
    g.world.setStatusEffectDefinition({ id: "poison", effects: [{ event: "timeTick", type: "damage", amount: 4 }] });
    assert.equal(g.world.setPartyConfigurationDefinition({ id: "casters", name: "Casters", variants: [{ id: "solo", name: "Solo", members: [{ slotId: "first", definitionId: "mage" }] }] }), true);
    g.world.setEntityDefinition({ id: "spawned", partyConfigurationId: "casters" });
    const placement = g.map.getEntityPlacement("opponent");
    g.world.setObjectScripts(placement, { events: { touch: { source: "spawn entity \"spawned\" at cell 3 3 facing north into born return born exists" } } });
    g.bridge.apply(g.world, g.map, g.player, true);
    assert.equal(g.map.entities.find(e => e.placementId === "opponent").onTouch(g.map, g.player).value, true);
    const spawned = g.map.entities.find(e => e.runtimeEntityId), member = spawned.party[0];
    g.bridge.statusEffects.apply(member, "poison", g.actor); const instanceId = member.statusEffects[0].instanceId;
    const other = g.world.createMap(g.map.regionId, "Other", 5, 5); g.bridge.apply(g.world, other, g.player, true);
    const snapshot = plain(g.bridge.exportGameplayState()); g.bridge.advanceGameplayTime("wait");
    g.bridge.restoreGameplayState(snapshot); g.bridge.advanceGameplayTime("wait");
    g.bridge.apply(g.world, g.map, g.player, true);
    const restored = g.map.entities.find(e => e.runtimeEntityId === spawned.runtimeEntityId).party[0];
    assert.equal(restored.stats.core.hp, 46); assert.equal(restored.statusEffects[0].instanceId, instanceId);
});
