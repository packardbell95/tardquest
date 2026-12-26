"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fixture = require("../../helpers/movementFixture.cjs");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Editor = require("../../../scripts/editor/BAStardCodeEditor.js");
const vars = (g, id = "walker") => g.bridge.inspectEntity(g.map.id, id).variables;
const dispatch = (g, name, entity = g.entity, actor = g.player, facts = {}) =>
    g.bridge.dispatch(entity.scriptOwner, entity, name, g.map, actor, facts);
function pair(events, otherEvents) {
    const g = fixture({ events });
    g.world.setEntityDefinition({ id: "lamp", scripts: { events: Object.fromEntries(
        Object.entries(otherEvents).map(([name, source]) => [name, { source }])) } });
    g.map.addEntityPlacement("lamp", 3, 2, { id: "lamp" });
    g.bridge.apply(g.world, g.map, g.player, true);
    g.entity = g.map.entities.find(e => e.placementId === "walker");
    g.lamp = g.map.entities.find(e => e.placementId === "lamp");
    return g;
}

test("contextual references are read-only, typed, case insensitive, and never read authored variables", () => {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("owner", { kind: "entity" });
    const actor = runtime.createScope("actor", { kind: "entity" });
    const member = runtime.createScope("member", { kind: "member" });
    runtime.set(owner, "actor", owner);
    const event = runtime.createScope("event", { kind: "event", properties: { entity: owner, actor, target: member } });
    const run = source => runtime.run(BAStard.compile(source), "main", { owner, scopes: { event } });
    assert.equal(run("return ENTITY").value, owner);
    assert.equal(run("return actor").value, actor);
    assert.equal(run("return target").value, false, "member handles do not leak into entity aliases");
    const emptyEvent = runtime.createScope("emptyEvent", { kind: "event" });
    runtime.set(emptyEvent, "actor", owner);
    assert.equal(runtime.run(BAStard.compile("return actor"), "main", { owner, scopes: { event: emptyEvent } }).value, false);
    runtime.destroy(actor);
    assert.equal(run("return actor").value, false);
    for (const name of ["entity", "actor", "target", "ACTOR"]) {
        for (const source of [`set ${name} to @player`, `temporary ${name}`, `clear ${name}`,
            `increment ${name}`, `decrement ${name}`, `roll into ${name}`,
            `set world variable ${name} to 1`, `function choose amount ${name} return amount end`,
            `function ${name} return 1 end`]) {
            assert.throws(() => BAStard.compile(source.startsWith("function") ? { functions: source } : source), { code: "CONTEXTUAL_REFERENCE_READ_ONLY" }, source);
        }
    }
    const world = runtime.createScope("world", { kind: "world" });
    assert.equal(runtime.run(BAStard.compile("return entity or actor or target"), "main", { owner: world }).value, false);
});

test("trigger is statement-only and editor completion follows the production grammar", () => {
    for (const source of ['return trigger "flash"', 'call trigger "flash"', 'trigger "flash" into result'])
        assert.throws(() => BAStard.compile(source), { code: "HELPER_STATEMENT_ONLY" });
    assert.ok(BAStard.helperRegistry.continuation('trigger "flash" ').keywords.includes("on"));
    assert.equal(BAStard.helperRegistry.continuation('trigger ').parameters[0].completionKind, "entityEvent",
        "the event name is an argument, with contextual event-name completion");
    assert.ok(BAStard.helperRegistry.continuation('trigger "flash" on ').parameters.some(p => p.completionKind === "entityReference"));
    assert.ok(BAStard.helperRegistry.continuation('trigger "flash" on entities ').keywords.includes("at"));
    assert.equal(Editor.tokens("entity actor target").filter(t => t.kind === "keyword").length, 3);
});

test("queued triggers bind recipient entity and initiating actor, keeping the sender intact", () => {
    const g = pair({ start: 'trigger "flash" on @lamp set stillSelf to entity is @walker' }, {
        flash: 'increment flashes set own to entity is @lamp set sender to actor is @walker set oldFacts to event actor is actor',
    });
    dispatch(g, "start");
    assert.equal(vars(g).stillSelf, true);
    assert.equal(vars(g, "lamp").flashes, 1);
    assert.equal(vars(g, "lamp").own, true);
    assert.equal(vars(g, "lamp").sender, true);
    assert.equal(vars(g, "lamp").oldFacts, true);
    assert.deepEqual(g.output.filter(e => e.level === "error"), []);
});

for (const event of ["touch", "enter", "movementBlocked", "defeat"]) test(`${event} keeps the engine's other participant mapping`, () => {
    const g = fixture({ events: { [event]: 'set own to entity is @walker set other to actor is @player set legacy to event actor is actor' } });
    dispatch(g, event);
    assert.equal(vars(g).own, true); assert.equal(vars(g).other, true); assert.equal(vars(g).legacy, true);
});

test("self, distinct nested events and cross-entity cycles use causal ancestry", () => {
    const g = pair({ start: 'increment starts trigger "relay" on @lamp trigger "done"',
        done: 'increment completions', self: 'increment selfCalls trigger "self"',
        first: 'increment firstCalls trigger "second"', second: 'increment secondCalls trigger "first"' }, {
        relay: 'increment relays trigger "start" on @walker trigger "done" on @walker',
    });
    dispatch(g, "start"); dispatch(g, "self"); dispatch(g, "first");
    assert.equal(vars(g).starts, 1); assert.equal(vars(g).completions, 2);
    assert.equal(vars(g).selfCalls, 1); assert.equal(vars(g).firstCalls, 1); assert.equal(vars(g).secondCalls, 1);
    assert.equal(g.output.filter(e => e.code === "EVENT_CYCLE").length, 3);
    assert.match(g.output.find(e => e.code === "EVENT_CYCLE").message, /start.*relay.*start/);
    assert.equal(g.output.some(e => e.code === "EVENT_CASCADE_LIMIT"), false);
});

test("siblings and independent external roots remain independent", () => {
    const g = pair({ start: 'trigger "flash" on @lamp trigger "flash" on @lamp' }, { flash: 'increment flashes' });
    dispatch(g, "start"); dispatch(g, "start");
    assert.equal(vars(g, "lamp").flashes, 4);
    assert.equal(g.output.some(e => e.code === "EVENT_CYCLE"), false);
});

test("wait/resume retains ancestry while overlapping engine roots stay independent", async () => {
    const g = pair({ start: 'increment starts wait 10 milliseconds trigger "relay" on @lamp' }, {
        relay: 'increment relays trigger "start" on @walker',
    });
    const first = dispatch(g, "start"), second = dispatch(g, "start");
    assert.equal(first.suspended, true); assert.equal(second.suspended, true);
    await Promise.all([first.completion, second.completion]);
    assert.equal(vars(g).starts, 2); assert.equal(vars(g, "lamp").relays, 2);
    assert.equal(g.output.filter(e => e.code === "EVENT_CYCLE").length, 2);
});

test("cell broadcast keeps stable recipient order and explode dispatchable", () => {
    const g = pair({ start: 'trigger "explode" on entities at 3 2' }, { explode: 'increment explosions print "first"' });
    g.world.setEntityDefinition({ id: "lamp2", scripts: { events: { explode: { source: 'increment explosions print "second"' } } } });
    g.map.addEntityPlacement("lamp2", 3, 2, { id: "lamp2" });
    g.bridge.apply(g.world, g.map, g.player, true);
    g.entity = g.map.entities.find(e => e.placementId === "walker");
    dispatch(g, "start");
    assert.equal(vars(g, "lamp").explosions, 1); assert.equal(vars(g, "lamp2").explosions, 1);
    assert.deepEqual(g.output.filter(e => ["first", "second"].includes(e.message)).map(e => e.message), ["second", "first"]);
});

test("invalid recipients, missing handlers and engine-owned events report without aborting siblings", () => {
    const g = fixture({ events: { start: 'trigger "flash" on false trigger "flash" on @missing trigger "absent" trigger "mapLoad" trigger "movePlan" trigger "done"', done: 'set complete to true' } });
    dispatch(g, "start");
    assert.equal(vars(g).complete, true);
    assert.ok(g.output.some(e => e.code === "TRIGGER_RECIPIENT"));
    assert.ok(g.output.some(e => e.code === "TRIGGER_HANDLER_MISSING" && e.level === "debug"));
    assert.equal(g.output.filter(e => e.code === "TRIGGER_EVENT").length, 2);
});

for (const state of ["pending removal", "detached"]) test(`trigger diagnoses a recipient that is ${state}`, () => {
    const g = pair({ start: `${state === "pending removal" ? "remove @lamp " : ""}trigger "flash" on @lamp trigger "done"`,
        done: 'set complete to true' }, { flash: 'increment flashes' });
    if (state === "detached") g.map.detachEntity(g.lamp);
    dispatch(g, "start");
    assert.equal(vars(g, "lamp").flashes, undefined);
    assert.equal(vars(g).complete, true);
    const diagnostic = g.output.find(entry => entry.code === "TRIGGER_RECIPIENT");
    assert.ok(diagnostic, "unavailable explicit recipients must not be silently ignored");
    assert.equal(diagnostic.event, "start");
    assert.ok(diagnostic.source, "the diagnostic identifies the trigger statement");
});

test("teardown cancels suspended cascades and prevents old work entering a new visit", async () => {
    const g = pair({ start: 'wait 30 milliseconds trigger "flash" on @lamp' }, { flash: 'increment flashes' });
    const old = dispatch(g, "start");
    g.bridge.apply(g.world, g.map, g.player, false);
    await old.completion;
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(vars(g, "lamp").flashes, undefined);
    g.entity = g.map.entities.find(e => e.placementId === "walker");
    const next = dispatch(g, "start"); await next.completion;
    assert.equal(vars(g, "lamp").flashes, 1);
});

test("authored data collisions are diagnosed and cache invalidates after a rename", () => {
    const Cache = require("../../../scripts/engine/Scripting/BAStardProgramCache.js");
    const cache = new Cache();
    const owner = { variables: { Actor: 4 }, scripts: { events: { touch: { source: "return actor" } } } };
    assert.equal(cache.get(owner).diagnostics[0].code, "CONTEXTUAL_REFERENCE_READ_ONLY");
    owner.variables = { savedActor: 4 };
    assert.ok(cache.get(owner).program);
    assert.equal(cache.get(owner, "placement", { variables: { target: false } }).diagnostics[0].code, "CONTEXTUAL_REFERENCE_READ_ONLY");
});

test("ancestry depth and shared work budgets also bound acyclic and suspended branches", async () => {
    const g = fixture({ events: {
        start: 'trigger "second"', second: 'trigger "third"', third: 'trigger "fourth"', fourth: 'set tooDeep to true',
        fan: 'wait 1 milliseconds loop 8 times trigger "leaf" end', leaf: 'increment leaves',
    } });
    g.BAStardEventBridge.maximumEventAncestryDepth = 3;
    dispatch(g, "start");
    assert.equal(vars(g).tooDeep, undefined);
    assert.equal(g.output.at(-1).code, "EVENT_ANCESTRY_LIMIT");
    g.BAStardEventBridge.maximumEventsPerCascade = 5;
    await dispatch(g, "fan").completion;
    assert.equal(vars(g).leaves, 4);
    assert.equal(g.output.filter(e => e.code === "EVENT_CASCADE_LIMIT").length, 1);
});

test("Map lifecycle has no implicit recipient, but can explicitly trigger an entity", () => {
    const g = fixture({ events: { flash: 'increment flashes set noActor to actor is false' } });
    g.world.setObjectScripts(g.map, { events: { mapLoad: { source: 'set noEntity to entity is false trigger "flash" trigger "flash" on @walker' } } });
    g.bridge.apply(g.world, g.map, g.player, false);
    assert.equal(vars(g).flashes, 1); assert.equal(vars(g).noActor, true);
    assert.ok(g.output.some(e => e.code === "TRIGGER_RECIPIENT"));
});

test("items, equipment, moves and status mechanics expose entity aliases", () => {
    const { fixture: statusFixture } = require("../../fixtures/status-runtime.cjs");
    const g = statusFixture({ canUse: "set leader to actor party leader return entity is @player and actor is @player and target is @opponent and entity x target is 2 and member hp leader is 50 and target is tagged with \"testOpponent\"",
        use: 'set aliases to entity is @player and actor is @player and target is @opponent set memberFacts to event actor is not actor return 0' });
    g.enemy.tags = ["testOpponent"];
    assert.equal(g.bridge.evaluateMoveCanUse("crush", g.actor, g.target), true, JSON.stringify(g.output));
    g.bridge.dispatchMove("crush", "use", g.actor, g.target, {}, { apply: () => true }, {});
    // Inspect persistent owner state through the gameplay save representation.
    const ownerVars = kind => g.bridge.exportGameplayState().scripts.runtime.scopes.find(s => s.kind === kind)?.variables;
    assert.equal(ownerVars("move").aliases, true); assert.equal(ownerVars("move").memberFacts, true);
    g.world.setItemDefinition({ id: "charge", scripts: { events: { use: { source:
        'set aliases to entity is @player and actor is @player and target is @opponent return true' } } } });
    assert.equal(g.bridge.dispatchItem("charge", "use", g.actor, g.target).value, true);
    assert.equal(ownerVars("item").aliases, true);
    assert.equal(g.world.setRingDefinition({ id: "testRing", name: "Test ring", scripts: { events: { equip: { source:
        'set aliases to entity is @player and actor is @player and target is @player' } } } }), true);
    assert.ok(g.bridge.dispatchEquipment("ring", "testRing", "equip", g.actor, "left"), JSON.stringify(g.output));
    assert.equal(ownerVars("equipment").aliases, true);
    g.world.setStatusEffectDefinition({ id: "marker", scripts: { events: { onApply: { source:
        'if entity is not false and actor is false and target is false then print "statusAliases" end' } } } });
    g.bridge.statusEffects.apply(g.target, "marker", g.actor);
    assert.ok(g.output.some(e => e.message === "statusAliases"));
});

test("party battle plans and responses bind the owner's parent and participant parents", async () => {
    const { fixture: statusFixture } = require("../../fixtures/status-runtime.cjs");
    const g = statusFixture();
    g.target.scriptOwner.scripts = { events: {
        battlePlan: { source: 'set aliases to entity is @opponent and actor is @opponent and target is false return false' },
        actionResolved: { source: 'set responseAliases to entity is @opponent and actor is @player and target is @opponent set legacyMember to event actor is not actor' },
    } };
    g.target.planBattle(g.battle);
    await g.bridge.dispatchBattleResponse("actionResolved", { actor: g.actor, target: g.target }, g.battle);
    const scope = g.bridge.exportGameplayState().scripts.runtime.scopes.find(s => s.key === g.target.scriptScopeKey);
    assert.equal(scope.variables.aliases, true); assert.equal(scope.variables.responseAliases, true);
    assert.equal(scope.variables.legacyMember, true);
});

test("rejected lifecycle handler delivery still finalizes entity removal", () => {
    const g = pair({ start: 'remove @lamp' }, { remove: 'set shouldNotRun to true' });
    g.BAStardEventBridge.maximumEventAncestryDepth = 1;
    dispatch(g, "start");
    assert.equal(g.lamp.isActive, false);
    assert.equal(g.lamp.isAlive, false);
    assert.ok(g.output.some(e => e.code === "EVENT_ANCESTRY_LIMIT"));
});

test("overlay cues keep resumed ancestry and retired cue callbacks cannot enter a fresh session", async () => {
    const g = fixture({ events: { start: 'increment starts wait 1 milliseconds play viewport overlay cue "signal" "impact" into outcome' } });
    assert.equal(g.world.setViewportOverlayDefinition({ id: "signal", name: "Signal", src: "data:video/webm;base64,AAAA",
        cues: [{ event: "impact", startMs: 1 }], scripts: { events: {
            impact: { source: 'print "cue ran" trigger "start" on entity' },
        } } }), true);
    let request;
    g.bridge.overlays.playUntilCue = (id, cue, context) => {
        request = context.overlayRequest; return Promise.resolve("cue");
    };
    await dispatch(g, "start").completion;
    assert.ok(request);
    const detail = { overlayId: "signal", event: "impact", cue: { startMs: 1 }, mediaTime: 0.002, cueLatenessMs: 1 };
    g.bridge.overlays.onScriptEvent(detail, request);
    assert.equal(vars(g).starts, 1);
    assert.ok(g.output.some(e => e.code === "EVENT_CYCLE"));
    const before = g.output.filter(e => e.message === "cue ran").length;
    g.bridge.apply(g.world, g.map, g.player, false);
    g.bridge.overlays.onScriptEvent(detail, request);
    assert.equal(g.output.filter(e => e.message === "cue ran").length, before);
});

test("owned movement waits retain causal ancestry and allow independent roots and sibling completion", async () => {
    const g = pair({start:'increment starts start moving entity toward cell 4 2 every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome trigger "relay" on @lamp trigger "done"',
        done:'increment completions'}, {relay:'increment relays trigger "start" on @walker trigger "done" on @walker'});
    let now = 0;
    g.bridge.sequences = new g.BAStardEventBridge.SequenceService({now:()=>now,schedule:()=>1,unschedule:()=>{}});
    for (let root = 1; root <= 2; ++root) {
        const pending = dispatch(g,"start");
        for(let step=0;step<12;++step){now+=16;g.bridge.sequences.tick();await Promise.resolve();await Promise.resolve();}
        await pending.completion;
        assert.equal(vars(g).starts,root);assert.equal(vars(g,"lamp").relays,root);
        assert.equal(vars(g).outcome,"arrived");assert.equal(vars(g).completions,root*2);
        assert.equal(g.output.filter(entry=>entry.code==="EVENT_CYCLE").length,root);
    }
    assert.equal(g.bridge.sequences.active,false);assert.equal(g.bridge.statusEffects.clock.tick,0);
});

test("speech callbacks retain each invocation's ancestry and cannot leak into a fresh session", async () => {
    const g = pair({start:'increment starts say "Hold" trigger "relay" on @lamp'}, {relay:'increment relays trigger "start" on @walker'});
    g.world.setPartyMemberDefinition({id:"speaker",name:"Speaker"});
    g.map.addPartyMemberAssignment("walker","speaker");
    g.bridge.apply(g.world,g.map,g.player,true);
    g.entity=g.map.entities.find(entity=>entity.placementId==="walker");
    const speech=[];g.entity.leader.say=(message,portrait,done)=>speech.push(done);
    const first=dispatch(g,"start"),second=dispatch(g,"start");
    assert.equal(first.suspended,true);assert.equal(second.suspended,true);
    speech[0]();await first.completion;speech[1]();await second.completion;
    assert.equal(vars(g).starts,2);assert.equal(vars(g,"lamp").relays,2);
    assert.equal(g.output.filter(entry=>entry.code==="EVENT_CYCLE").length,2);
    const retired=dispatch(g,"start");
    g.bridge.apply(g.world,g.map,g.player,false);await retired.completion;
    speech[2]();await Promise.resolve();
    assert.equal(vars(g,"lamp").relays,undefined);
});

test("dialogue continuations keep independent causal chains and retire with the session", async () => {
    const g = pair({
        start: 'increment starts dialog "Hold" trigger "relay" on @lamp trigger "done"',
        done: 'increment completions',
    }, {
        relay: 'increment relays trigger "start" on @walker trigger "done" on @walker',
    });
    const dialogues = [];
    g.bridge.dialogue.present = () => new Promise(resolve => dialogues.push(resolve));
    const first = dispatch(g, "start"), second = dispatch(g, "start");
    assert.equal(first.suspended, true);
    assert.equal(second.suspended, true);
    dialogues[1]("completed");
    await second.completion;
    dialogues[0]("completed");
    await first.completion;
    assert.equal(vars(g).starts, 2);
    assert.equal(vars(g, "lamp").relays, 2);
    assert.equal(vars(g).completions, 4);
    assert.equal(g.output.filter(entry => entry.code === "EVENT_CYCLE").length, 2);

    const retired = dispatch(g, "start");
    g.bridge.apply(g.world, g.map, g.player, false);
    await retired.completion;
    assert.equal(retired.cancelled, true);
    dialogues[2]("completed");
    await Promise.resolve();
    assert.equal(vars(g, "lamp").relays, undefined);
    assert.equal(vars(g).completions, undefined);
});
