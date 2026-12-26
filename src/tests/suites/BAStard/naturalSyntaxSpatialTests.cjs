"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Editor = require("../../../scripts/editor/BAStardCodeEditor.js");
const fixture = require("../../helpers/movementFixture.cjs");

function host() {
    const runtime = new BAStard.Runtime(), owner = runtime.createScope("owner", {mapId:"map", entityId:"guard"});
    const calls = [], map = {}, sequences = {};
    for (const name of ["spawnEntity", "spawnEntityAtWaypoint", "faceEntityToward", "setCellParticleDensity", "spatialBinding", "entitySpawner"]) {
        map[name] = (...args) => { calls.push([name, ...(["spawnEntity", "spawnEntityAtWaypoint"].includes(name) ? args.slice(0,-1) : args)]); return name.startsWith("spawn") || name === "entitySpawner" ? owner : name === "spatialBinding" ? "post" : true; };
    }
    sequences.move = (...args) => { calls.push(["move", ...args]); return "task"; };
    const run = source => runtime.run(BAStard.compile({handlers:{touch:source}}), "touch", {
        owner, mapId:"map", contextualReferences:{entity:owner}, helperContext:{map,sequences},
    });
    return {runtime, owner, calls, run};
}

test("spawn grammar binds cardinal constants, numeric expressions, variants, names and waypoint destinations", () => {
    const h = host();
    for (const [index, direction] of ["north", "east", "south", "west"].entries()) {
        h.run(`spawn entity "rat" at cell 2 3 facing ${direction} into spawned return spawned`);
        assert.deepEqual(h.calls.pop(), ["spawnEntity", "rat", false, 2, 3, index, false]);
    }
    h.run('set heading to 3 call spawn entity "rat" at cell 4 5 facing direction heading as party variant "pair" with script id "messenger" into spawned');
    assert.deepEqual(h.calls.pop(), ["spawnEntity", "rat", "pair", 4, 5, 3, "messenger"]);
    h.run('spawn entity "rat" at waypoint "post" facing east with script id false');
    assert.deepEqual(h.calls.pop(), ["spawnEntityAtWaypoint", "rat", "post", 1, false, false]);
});

test("one movement grammar preserves every destination and default or explicit timeout", () => {
    const h = host();
    for (const [destination, kind, value] of [
        ['waypoint "post"', "waypoint", "post"], ['location "6,4"', "location", "6,4"],
        ["cell 6 4", "location", "6,4"], ["@guard", "entity", h.owner],
    ]) {
        h.run(`start moving @guard toward ${destination} every 80 milliseconds into walking`);
        assert.deepEqual(h.calls.pop(), ["move", h.owner, kind, value, 80, 10000]);
        h.run(`start moving @guard toward ${destination} every 16 milliseconds within 2000 milliseconds`);
        assert.deepEqual(h.calls.pop(), ["move", h.owner, kind, value, 16, 2000]);
    }
    h.run('set destination to "6,4" start moving @guard toward location destination every 80 milliseconds');
    assert.deepEqual(h.calls.pop(), ["move", h.owner, "location", "6,4", 80, 10000]);
    h.run('start moving @guard toward entity every 80 milliseconds');
    assert.deepEqual(h.calls.pop(), ["move", h.owner, "entity", h.owner, 80, 10000]);
    assert.throws(() => h.run('start moving @guard toward "6,4" every 80 milliseconds'), { code: "HELPER_ARGUMENT" });
    assert.throws(() => h.run('start moving @guard toward location @guard every 80 milliseconds'), { code: "HELPER_ARGUMENT" });
});

test("facing has an explicit cell and a current-entity default; binding queries retain their values", () => {
    const h = host();
    h.run('face toward cell 6 4 face @guard toward cell 6 4 face false toward cell 1 1 set cell particle density at 2, 3 to 0.5');
    assert.deepEqual(h.calls, [["faceEntityToward", h.owner, 6, 4], ["faceEntityToward", h.owner, 6, 4],
        ["faceEntityToward", false, 1, 1], ["setCellParticleDensity", 2, 3, 0.5]]);
    assert.equal(h.run('return home waypoint of @guard').value, "post");
    assert.equal(h.run('return patrol route of @guard').value, "post");
    assert.equal(h.run('return spawner of @guard').value, h.owner);
});

test("malformed clauses and facing produce source-located authoring diagnostics", () => {
    for (const [source, token, hint] of [
        ['spawn entity "rat" 2 3 0', "2", "at"],
        ['spawn entity "rat" at cell 2 3', "", "facing"],
        ['spawn entity "rat" at cell 2 3 facing northeast', "northeast", "north"],
        ['spawn entity "rat" at cell 2 3 facing 1', "1", "direction"],
        ['spawn entity "rat" at cell 2 3 facing east with script id "a" with script id "b"', "with", "Duplicate"],
        ['spawn entity "rat" at cell 2 3 facing east with script id "a" as party variant "pair"', "as", "out of order"],
        ['start moving @guard toward cell 2 3 every 80', "", "milliseconds"],
        ['start moving @guard toward waypoint "post" 80 milliseconds', "80", "every"],
        ['wait for event "done" 1000', "1000", "within"],
        ['wait for event "done" within 1000', "", "milliseconds"],
        ['face @guard toward 2 3', "2", "cell"],
        ['set cell particle density at 2 3 0.5', "0.5", "to"],
    ]) {
        const [error] = BAStard.diagnose({handlers:{touch:source}});
        assert.ok(error, source); assert.equal(source.slice(error.source.start,error.source.end), token, source);
        assert.ok(error.message.includes(hint), error.message);
    }
    for (const source of ['start waypoint movement @guard "post" 80 1000', 'wait sequence task walking',
        'wait sequence event "done" 1000', 'set cell particles density 2 3 0.5', 'return entity home waypoint @guard']) {
        assert.ok(BAStard.diagnose({handlers:{touch:source}}).length, source);
    }
});

test("production completion follows branches, units, optional clauses and resource slots", () => {
    const next = source => BAStard.helperRegistry.continuation(source);
    assert.deepEqual(next('spawn entity "rat" ').keywords, ["at"]);
    assert.deepEqual(next('spawn entity "rat" at ').keywords, ["cell", "waypoint"]);
    assert.deepEqual(next('spawn entity "rat" at cell 2 3 facing ').keywords, ["north","east","south","west","direction"]);
    assert.deepEqual(next('spawn entity "rat" at cell 2 3 facing east ').keywords, ["as","with","into"]);
    assert.equal(next('spawn entity "rat" at waypoint ').parameters[0].completionKind,"waypoint");
    assert.deepEqual(next('start moving @guard toward ').keywords, ["waypoint","location","cell"]);
    assert.deepEqual(next('start moving @guard toward cell 2 3 every 80 ').keywords,
        ["millisecond", "milliseconds", "second", "seconds",
            "minute", "minutes", "hour", "hours"]);
    assert.deepEqual(next('start moving @guard toward cell 2 3 every 80 milliseconds ').keywords,["within","into"]);
    assert.deepEqual(next('wait for event "done" ').keywords,["within"]);
    assert.deepEqual(next('face ').keywords,["toward"]);
    const partial = 'spawn entity "rat" at cell 2 3 facing so';
    assert.deepEqual(Editor.grammarContext(partial,partial.length,BAStard.helperRegistry).keywords,["south"]);
    const resource = 'spawn entity "rat" at waypoint "po';
    assert.equal(Editor.resourceContext(resource,resource.length,BAStard.helperRegistry).kind,"waypoint");
    for (const obsolete of ["spawn entity at waypoint", "face entity toward", "start waypoint movement", "wait sequence task"]) {
        assert.ok(!BAStard.helperRegistry.descriptors.some(d=>d.phrase===obsolete));
    }
});

function game(events={}) {
    const g=fixture({events}); g.world.setEntityDefinition({id:"child",tags:["child"]});
    g.run=source=>{
        const original=g.entity.scriptProgram;g.entity.scriptProgram=g.BAStard.compile({handlers:{check:source}});
        try{return g.bridge.dispatch(g.entity.scriptOwner,g.entity,"check",g.map,g.player);}
        finally{g.entity.scriptProgram=original;}
    };
    return g;
}

test("named spawn collisions fail atomically before IDs, ordinals, party or enter events are allocated", () => {
    const g=game();
    g.world.setPartyMemberDefinition({id:"member",name:"Member"});
    g.world.setPartyConfigurationDefinition({id:"party",name:"Party",variants:[{id:"one",name:"One",members:[{slotId:"leader",definitionId:"member"}]}]});
    g.world.setEntityDefinition({id:"child",partyConfigurationId:"party",scripts:{events:{enter:{source:'if @merchant is entity then increment world variable namedEnters end'}}}});
    assert.equal(g.run('spawn entity "child" at cell 1 9 facing west with script id "merchant" into first return @merchant is first').value,true);
    assert.equal(g.run('return world variable namedEnters').value,1);
    const before=g.bridge.exportGameplayState(), count=g.map.entities.length;
    for (const id of ["merchant","walker","player","","bad id"]) {
        assert.equal(g.run(`spawn entity "child" at cell 1 9 facing north with script id "${id}" into failed return failed`).value,false);
        const after=g.bridge.exportGameplayState();
        assert.equal(after.nextRuntimeEntityId,before.nextRuntimeEntityId);
        assert.equal(after.scripts.runtime.nextEntityCreationOrder,before.scripts.runtime.nextEntityCreationOrder);
        assert.equal(after.runtimeEntities.length,before.runtimeEntities.length);assert.equal(g.map.entities.length,count);
        assert.equal(after.partyMembers.length,before.partyMembers.length);
        assert.equal(g.run('return world variable namedEnters').value,1);
    }
    assert.equal(g.run('return @merchant is first').value,true);
    g.run('remove first');
    assert.equal(g.run('spawn entity "child" at cell 4 3 facing south with script id "merchant" into next return @merchant is next and not exists first').value,true);
    const save=g.bridge.exportGameplayState();g.bridge.restoreGameplayState(save);
    assert.equal(g.run('return @merchant is next and not exists first').value,true);
    assert.ok(g.output.some(e=>e.code==="SPAWN_SCRIPT_ID"&&e.source));
});

test("waypoint spawning preserves variant provenance, facing and unavailable-waypoint failure", () => {
    const g=game();g.map.setWaypoint({id:"post",name:"Post",x:4,y:3});
    g.world.setPartyMemberDefinition({id:"recruit",name:"Recruit"});
    g.world.setPartyConfigurationDefinition({id:"pair",name:"Pair",variants:[{id:"two",name:"Two",members:[{slotId:"one",definitionId:"recruit"},{slotId:"two",definitionId:"recruit"}]}]});
    g.world.setEntityDefinition({id:"child",partyConfigurationId:"pair"});
    assert.equal(g.run('spawn entity "child" at waypoint "post" facing south as party variant "two" with script id "duo" into duo return @duo is duo').value,true);
    const child=g.map.entities.find(e=>e.runtimeEntityId);
    assert.deepEqual([child.x,child.y,child.direction,child.party.length],[4,3,2,2]);
    const before=g.bridge.exportGameplayState();
    assert.equal(g.run('spawn entity "child" at waypoint "missing" facing east into absent return absent').value,false);
    assert.equal(g.bridge.exportGameplayState().nextRuntimeEntityId,before.nextRuntimeEntityId);
    assert.ok(g.output.some(e=>e.code==="SPAWN_WAYPOINT"));
});

test("cell movement and event waits retain owned suspension, timeout, clock and cleanup behavior", async () => {
    const g=game();let now=0;g.bridge.sequences=new g.BAStardEventBridge.SequenceService({now:()=>now,schedule:()=>1,unschedule:()=>{}});
    const result=g.run('start moving entity toward cell 5 2 every 16 milliseconds into walking wait for task walking into outcome');
    assert.equal(result.suspended,true);
    for(let i=0;i<12;++i){now+=16;g.bridge.sequences.tick();await Promise.resolve();await Promise.resolve();}
    await result.completion;
    assert.equal(g.entity.x,5);assert.equal(g.bridge.inspectEntity(g.map.id,"walker").variables.outcome,"arrived");
    const waiting=g.run('wait for event "never" within 32 milliseconds into timedOut');
    now+=32;g.bridge.sequences.tick();await waiting.completion;
    assert.equal(g.bridge.inspectEntity(g.map.id,"walker").variables.timedOut,"failed");
    assert.equal(g.bridge.statusEffects.clock.tick,0);assert.equal(g.bridge.sequences.active,false);
});

test("constant grammar bindings are validated, frozen and part of registry identity", () => {
    const base={id:"pick",phrase:"pick",kind:"query",parameters:[{name:"value",type:"integer"}],invoke:args=>args[0]};
    const grammar=[{choice:[["north",{bind:{parameter:"value",value:0}}],["east",{bind:{parameter:"value",value:1}}]]}];
    const registry=new BAStard.HelperRegistry([{...base,grammar}]);
    assert.ok(Object.isFrozen(registry.get("pick").grammar[0].choice[0][1].bind));
    for(const bind of [{parameter:"missing",value:0},{parameter:"value",value:{}},{parameter:"value",value:Infinity}]) {
        assert.throws(()=>new BAStard.HelperRegistry([{...base,grammar:[{bind}]}]),{code:"HELPER_REGISTRY"});
    }
    const changed=new BAStard.HelperRegistry([{...base,grammar:["north",{bind:{parameter:"value",value:2}}]}]);
    assert.notEqual(registry.identity,changed.identity);
});
