"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fixture = require("../../helpers/movementFixture.cjs");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const Editor = require("../../../scripts/editor/BAStardCodeEditor.js");
function setup(options = {}) {
    const g = fixture(options);
    g.add = (id, x, y, { tags = ["enemy"], blocking = false } = {}) => {
        g.world.setEntityDefinition({ id, name: id, tags, scripts: { events: blocking ? { touch: { source: "return true" } } : {} } });
        g.map.addEntityPlacement(id, x, y, { id });
    };
    g.bind = () => {
        g.bridge.apply(g.world, g.map, g.player, true);
        g.entity = g.map.entities.find(e => e.placementId === "walker");
    };
    g.query = (source, { observer = g.entity, actor = g.player } = {}) => {
        const original = observer.scriptProgram;
        observer.scriptProgram = g.BAStard.compile({ handlers: { lookup: source } });
        try { return g.bridge.dispatch(observer.scriptOwner, observer, "lookup", g.map, actor); }
        finally { observer.scriptProgram = original; }
    };
    g.name = expression => g.query(`set found to ${expression} return entity name found`)?.value;
    return g;
}
function maze() {
    const g = setup();
    for (let y = 1; y <= 8; ++y) g.map.setCell(5, y, "wall");
    for (const [x, y] of [[3,5], [4,6], [4,8], [3,7]]) g.map.setCell(x, y, "wall");
    g.add("unknownNear", 4, 7); g.add("knownDirect", 6, 5);
    g.add("knownPath", 2, 5); g.add("visibleFar", 4, 1);
    g.bind();
    Object.assign(g.entity, { x: 4, y: 5, sightRange: 30, sightSensitivity: 1, fieldOfView: 360 });
    g.entity.knowledge = new g.GameMap.Knowledge(g.map, g.entity);
    g.entity.knowledge.cells[7 * g.map.width + 4] = 0;
    return g;
}
const permutations = values => values.length ? values.flatMap((v, i) => permutations(values.filter((_, j) => i !== j)).map(p => [v, ...p])) : [[]];

test("production predicates have explicit, implicit and optional-is subjects without changing comparisons", () => {
    const g = setup({ definition: { tags: ["observer"] } });
    for (const expression of ['tagged with "observer"', 'entity is tagged with "observer"',
        '@walker tagged with "observer"', 'not actor is tagged with "observer"',
        'entity is tagged with "observer" and 1 + 2 is 3', '2 is less than 3 and entity is not false']) {
        assert.equal(g.query(`return ${expression}`).value, true, expression);
    }
    g.add("victim", 4, 2); g.bind();
    const victim = g.map.entities.find(e => e.placementId === "victim");
    assert.equal(g.query('return actor is tagged with "enemy"', { actor: victim }).value, true);
    assert.equal(g.query('set chosen to @victim return chosen tagged with "enemy"').value, true);
    assert.equal(g.query('return "{{ actor is tagged with "enemy" }}"', { actor: victim }).value, "true");
    assert.equal(g.query('return false is tagged with "enemy"').value, false);
    assert.ok(g.output.some(e => e.code === "ENTITY_TAG_SUBJECT"));
    assert.throws(() => BAStard.compile('return actor is tagged with "enemy" is true'), { code: "CHAINED_COMPARISON" });
    assert.equal(g.query('return 7 is tagged with "enemy"'), null);
    assert.ok(g.output.some(e => e.code === "HELPER_ARGUMENT"));
});

test("a two-region maze separates known direct, absolute direct, absolute route and visible selection", () => {
    const g = maze();
    const before = JSON.stringify(g.entity.knowledge.snapshot()), revision = g.map.perceptionRevision;
    assert.equal(g.name('closest direct entity tagged with "enemy"'), "knownDirect");
    assert.equal(g.name('closest direct absolute entity tagged with "enemy"'), "unknownNear");
    assert.equal(g.name('closest absolute entity tagged with "enemy"'), "knownPath");
    assert.equal(g.name('closest visible entity tagged with "enemy"'), "visibleFar");
    assert.equal(g.name('closest visible absolute entity tagged with "enemy"'), "visibleFar");
    assert.equal(g.name('farthest absolute entity tagged with "enemy"'), "knownDirect");
    assert.equal(g.name('farthest direct absolute entity tagged with "enemy"'), "visibleFar");
    assert.equal(JSON.stringify(g.entity.knowledge.snapshot()), before);
    assert.equal(g.map.perceptionRevision, revision);
    assert.equal(g.bridge.statusEffects.clock.tick, 0);
    assert.deepEqual(g.output.filter(e => e.level === "error"), []);
});

test("every modifier subset and permutation has identical production results for both ranks", () => {
    const g = maze(), modifiers = ["direct", "absolute", "visible"];
    const expectedByMask = [
        ["knownPath", "knownDirect"], ["knownDirect", "visibleFar"],
        ["knownPath", "knownDirect"], ["unknownNear", "visibleFar"],
        ["visibleFar", "visibleFar"], ["visibleFar", "visibleFar"],
        ["visibleFar", "visibleFar"], ["visibleFar", "visibleFar"],
    ];
    const before = JSON.stringify(g.entity.knowledge.snapshot());
    for (const rank of ["closest", "farthest"]) for (let mask = 0; mask < 8; ++mask) {
        const chosen = modifiers.filter((_, i) => mask & 1 << i);
        const expected = expectedByMask[mask][Number(rank === "farthest")];
        for (const order of permutations(chosen)) assert.equal(g.name(`${rank} ${order.join(" ")} entity tagged with "enemy"`), expected);
    }
    assert.equal(JSON.stringify(g.entity.knowledge.snapshot()), before);
    assert.equal(g.bridge.statusEffects.clock.tick, 0);
});

test("direct uses Euclidean distance and ignores unreachable terrain", () => {
    const g = setup(); g.add("horizontal", 5, 2); g.add("diagonal", 4, 4); g.bind();
    assert.equal(g.name('closest direct absolute entity tagged with "enemy"'), "diagonal");
    for (const [x, y] of [[3,4], [5,4], [4,3], [4,5]]) g.map.setCell(x, y, "wall");
    assert.equal(g.name('closest absolute entity tagged with "enemy"'), "horizontal");
    assert.equal(g.name('closest direct absolute entity tagged with "enemy"'), "diagonal");
});

test("known destination eligibility is independent from unknown intermediate traversal policy", () => {
    const g = setup(); g.add("known", 6, 2); g.add("unknown", 3, 2); g.bind();
    g.entity.knowledge = new g.GameMap.Knowledge(g.map, g.entity, { mode: "none", unknown: "avoid" });
    for (const x of [2, 6]) g.entity.knowledge.cells[2*g.map.width+x] = 1;
    assert.equal(g.name('closest entity tagged with "enemy"'), false);
    assert.equal(g.name('closest direct entity tagged with "enemy"'), "known");
    g.entity.knowledge.unknown = "attempt";
    const before = JSON.stringify(g.entity.knowledge.snapshot());
    assert.equal(g.name('closest entity tagged with "enemy"'), "known");
    assert.equal(g.name('closest direct entity tagged with "enemy"'), "known");
    assert.equal(g.name('closest direct absolute entity tagged with "enemy"'), "unknown");
    assert.equal(JSON.stringify(g.entity.knowledge.snapshot()), before);
    // Eligibility is about the current cell, not memory of this occupant.
    g.map.entities.find(e => e.placementId === "unknown").x = 6;
    assert.equal(g.name('closest direct entity tagged with "enemy"'), "known", "creation order resolves equal current cells");
    g.map.entities.find(e => e.placementId === "known").tags = [];
    assert.equal(g.name('closest direct entity tagged with "enemy"'), "unknown");
});

test("path distance follows stale beliefs; absolute uses actual walls without learning them", () => {
    const g = setup(); g.add("near", 4, 2); g.add("far", 2, 6); g.bind();
    for (let y = 1; y < 10; ++y) g.map.setCell(3, y, "wall");
    const before = JSON.stringify(g.entity.knowledge.snapshot());
    assert.equal(g.name('closest entity tagged with "enemy"'), "near");
    assert.equal(g.name('closest absolute entity tagged with "enemy"'), "far");
    assert.equal(JSON.stringify(g.entity.knowledge.snapshot()), before);
});

test("blocking targets use reachable approach cells; free entities use their own cells", () => {
    const g = setup(); g.add("blockedNear", 3, 2, { blocking: true }); g.add("freeFar", 2, 4); g.bind();
    let candidates = [g.map.entities.find(e => e.placementId === "blockedNear"), g.map.entities.find(e => e.placementId === "freeFar")];
    const field = g.map.findEntityTravelDistances(g.entity, candidates, { absolute: true });
    assert.equal(field.distances.get(candidates[0]), 0);
    assert.equal(field.distances.get(candidates[1]), 2);
    assert.equal(g.name('closest absolute entity tagged with "enemy"'), "blockedNear");
    assert.equal(g.name('farthest absolute entity tagged with "enemy"'), "freeFar");
    candidates[0].x = 6; candidates[0].y = 6;
    for (const [x,y] of [[5,6], [7,6], [6,5], [6,7]]) g.map.setCell(x,y,"wall");
    assert.equal(g.name('farthest absolute entity tagged with "enemy"'), "freeFar", "unreachable approach goals are excluded");
});

test("one distance field handles blockers and agrees with existing cardinal path costs", () => {
    const g = maze(), candidates = g.map.entities.filter(e => e.tags?.includes("enemy"));
    let pathCalls = 0; const findPath = g.map.findPath.bind(g.map);
    g.map.findPath = (...args) => { ++pathCalls; return findPath(...args); };
    const field = g.map.findEntityTravelDistances(g.entity, candidates, { absolute: true });
    assert.equal(pathCalls, 0, "selection does not perform A* per candidate");
    for (const e of candidates) assert.equal(field.distances.get(e), findPath([4,5],[e.x,e.y])?.length - 1 || undefined);
    g.add("obstacle", 3, 4, { tags: [], blocking: true }); g.bind();
    g.entity.x=4; g.entity.y=5;
    const visibleBlocker = g.map.entities.find(e => e.placementId === "obstacle");
    const target = g.map.entities.find(e => e.placementId === "knownPath");
    const blocked = g.map.findEntityTravelDistances(g.entity, [target], { absolute: true });
    assert.equal(blocked.distances.get(target), g.map.findPath([4,5],[target.x,target.y],[visibleBlocker])?.length - 1 || undefined);
});

test("bare lookup is map-wide, returns false for no match and ties follow creation rather than names or array order", () => {
    const g = setup(); g.add("zOld", 3, 3); g.add("aYoung", 1, 3); g.bind();
    g.entity.knowledge.cells.fill(0);
    const old = g.map.entities.find(e=>e.placementId==="zOld");
    g.map.detachEntity(old);
    assert.equal(g.name('entity tagged with "enemy"'), "aYoung", "detached objects are excluded even when their scope remains live");
    g.map.addEntity(old,3,3,0);
    assert.equal(g.name('entity tagged with "enemy"'), "zOld");
    assert.equal(g.name('closest direct absolute entity tagged with "enemy"'), "zOld");
    assert.equal(g.name('farthest direct absolute entity tagged with "enemy"'), "zOld");
    assert.equal(g.name('entity tagged with "missing"'), false);
    old.isAlive = false;
    assert.equal(g.name('entity tagged with "enemy"'), "aYoung");
    const young = g.map.entities.find(e=>e.placementId==="aYoung"); young.pendingScriptRemoval = true;
    assert.equal(g.name('entity tagged with "enemy"'), false);
});

test("self is an eligible candidate at distance zero and stale handles are never reused by a tag query", () => {
    const g = setup({ definition: { tags: ["self"] }, events: { start: "spawn entity \"child\" at cell 6 2 facing east into saved remove saved" } });
    assert.equal(g.query('return closest absolute entity tagged with "self" is entity').value, true);
    g.world.setEntityDefinition({id:"child", tags:["child"]});
    g.bridge.dispatch(g.entity.scriptOwner,g.entity,"start",g.map,g.player);
    assert.equal(g.name('entity tagged with "child"'), false);
    assert.equal(g.query("spawn entity \"child\" at cell 6 2 facing east into replacement set selected to entity tagged with \"child\" return selected is not saved").value, true);
    assert.equal(g.query('return saved exists').value, false);
});

test("query budgets reject incomplete results and share the VM operation allowance", () => {
    const g = maze();
    g.BAStardEventBridge.maximumEntityLookupCells = 1;
    assert.equal(g.name('closest absolute entity tagged with "enemy"'), false);
    assert.ok(g.output.some(e=>e.code==="ENTITY_LOOKUP_BUDGET"));
    g.BAStardEventBridge.maximumEntityLookupCandidates = 1;
    assert.equal(g.name('entity tagged with "enemy"'), false);
    assert.ok(g.output.some(e=>e.code==="ENTITY_LOOKUP_BUDGET"));
    const repeated = setup({width:70}); repeated.add("distant",65,8); repeated.bind();
    assert.equal(repeated.query('loop 1000 times set selected to closest absolute entity tagged with "enemy" end'), null);
    assert.ok(repeated.output.some(e=>e.code==="OPERATION_LIMIT"));
});

test("duplicate modifiers and unknown grammar report source-located errors; completion excludes used modifiers", () => {
    for (const rank of ["closest", "farthest"]) for (const modifier of ["direct","absolute","visible"]) {
        const source=`return ${rank} ${modifier} ${modifier} entity tagged with "enemy"`;
        const [error]=BAStard.diagnose(source); assert.equal(error.code,"HELPER_MODIFIER_DUPLICATE");
        assert.equal(source.slice(error.source.start,error.source.end),modifier);
    }
    assert.equal(BAStard.diagnose('return closest sideways entity tagged with "enemy"')[0].code,"HELPER_KEYWORD");
    assert.deepEqual(BAStard.helperRegistry.continuation('return closest visible direct ').keywords,["absolute","entity"]);
    assert.deepEqual(BAStard.helperRegistry.continuation('if actor is tagged ').keywords,["with"]);
    assert.equal(Editor.grammarContext("set count to quantity o",23,BAStard.helperRegistry),null);
    assert.equal(Editor.resourceContext('teleport to region "North" map "Castle" at entrance ',52,BAStard.helperRegistry).kind,"entrance");
    const next=Editor.grammarContext('return farthest direct vi',25,BAStard.helperRegistry);
    assert.ok(next.keywords.includes("visible"));
});

test("absolute does not override field of view, occlusion or fog, and sight does not teach unknown cells", () => {
    const g=setup();g.add("east",6,2);g.bind();
    Object.assign(g.entity,{sightRange:20,sightSensitivity:1,fieldOfView:90,direction:3});
    g.entity.knowledge.cells[2*g.map.width+6]=0;
    assert.equal(g.name('closest direct absolute visible entity tagged with "enemy"'),false);
    g.entity.direction=1;
    assert.equal(g.name('closest direct visible entity tagged with "enemy"'),false);
    assert.equal(g.name('closest direct absolute visible entity tagged with "enemy"'),"east");
    const before=JSON.stringify(g.entity.knowledge.snapshot());
    g.map.setCell(4,2,"wall");
    assert.equal(g.name('closest direct absolute visible entity tagged with "enemy"'),false);
    g.map.setCell(4,2,"floor");g.map.updateCell(4,2,{fogDensity:10});
    assert.equal(g.name('closest absolute visible entity tagged with "enemy"'),false);
    assert.equal(JSON.stringify(g.entity.knowledge.snapshot()),before);
});

test("belief routes ignore unseen occupants and exclude clearly seen blockers; absolute uses all blockers",()=>{
    const g=setup();
    for(let y=1;y<10;++y)for(let x=1;x<14;++x)g.map.setCell(x,y,y===2?"floor":"wall");
    g.add("goal",7,2);g.add("blocker",4,2,{tags:[],blocking:true});g.bind();
    g.entity.knowledge=new g.GameMap.Knowledge(g.map,g.entity);
    assert.equal(g.name('closest entity tagged with "enemy"'),"goal");
    assert.equal(g.name('closest absolute entity tagged with "enemy"'),false);
    Object.assign(g.entity,{sightRange:20,sightSensitivity:1,fieldOfView:360});
    assert.equal(g.name('closest entity tagged with "enemy"'),false);
});

test("World/Map contexts have map-wide unranked queries and diagnostics for missing subjects/origins",()=>{
    const g=setup();g.add("exit",4,4);g.bind();
    g.world.setObjectScripts(g.map,{events:{mapLoad:{source:'set selected to entity tagged with "enemy" set selectedName to entity name selected set ranked to closest absolute entity tagged with "enemy" set predicate to tagged with "enemy"'}}});
    g.bridge.apply(g.world,g.map,g.player,true);
    const mapScope=g.bridge.exportSaveState().runtime.scopes.find(s=>s.kind==="map" && s.mapId===g.map.id);
    // Same-map apply preserves the visit, so explicitly dispatch restored lifecycle.
    g.bridge.dispatchRestoredMapLoad();
    const variables=g.bridge.exportSaveState().runtime.scopes.find(s=>s.key===mapScope.key).variables;
    assert.equal(variables.selectedName,"exit");assert.equal(variables.ranked,false);assert.equal(variables.predicate,false);
    assert.ok(g.output.some(e=>e.code==="ENTITY_LOOKUP_OBSERVER"));assert.ok(g.output.some(e=>e.code==="ENTITY_TAG_SUBJECT"));
});

test("isolated Can Use queries return local opaque handles for the actual candidates",()=>{
    const {fixture:items}=require("../../fixtures/status-runtime.cjs");
    const g=items({canUse:'set bare to entity tagged with "enemy" set ranked to closest direct absolute entity tagged with "enemy" return bare is target and ranked is target and target is tagged with "enemy"'});
    g.enemy.tags=["enemy"];
    assert.equal(g.bridge.evaluateMoveCanUse("crush",g.actor,g.target),true,JSON.stringify(g.output));
});

test("runtime creation ordinals survive lexical save ordering, destruction, and partial restoration",()=>{
    const first=new BAStard.Runtime(),old=first.createScope("zOld"),young=first.createScope("aYoung");
    assert.ok(first.entityCreationOrder(old)<first.entityCreationOrder(young));
    const saved=first.exportState(),second=new BAStard.Runtime();
    second.importState(saved,{createMissing:true});
    const restoredOld=second.getScopeReference("zOld"),restoredYoung=second.getScopeReference("aYoung");
    second.load(restoredOld);second.load(restoredYoung);
    assert.equal(second.entityCreationOrder(restoredOld),first.entityCreationOrder(old));
    assert.equal(second.entityCreationOrder(restoredYoung),first.entityCreationOrder(young));
    second.destroy(restoredYoung);
    const replacement=second.createScope("aYoung");
    assert.ok(second.entityCreationOrder(replacement)>first.entityCreationOrder(young));
    const partial=new BAStard.Runtime(),extra=partial.createScope("extra");
    partial.importState(saved,{createMissing:true});
    partial.load(partial.getScopeReference("zOld"));
    assert.notEqual(partial.entityCreationOrder(extra),partial.entityCreationOrder(partial.getScopeReference("zOld")));
    for(const patch of [{nextEntityCreationOrder:0},{nextEntityCreationOrder:1}]){
        const bad={...saved,...patch},before=first.exportState();
        assert.throws(()=>first.importState(bad),{code:"STATE_FORMAT"});assert.deepEqual(first.exportState(),before);
    }
    for(const order of [0,-1,NaN,1.5,Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER+1]){
        const bad=structuredClone(saved);bad.scopes[0].creationOrder=order;
        assert.throws(()=>first.importState(bad),{code:"STATE_FORMAT"});
    }
    const duplicate=structuredClone(saved);duplicate.scopes[0].creationOrder=duplicate.scopes[1].creationOrder;
    assert.throws(()=>first.importState(duplicate),{code:"STATE_FORMAT"});
});

test("runtime_2 precedes runtime_10 and gameplay save/rebind retains that tie",()=>{
    const g=setup();g.world.setEntityDefinition({id:"child",tags:["child"]});
    assert.equal(g.query("spawn entity \"child\" at cell 7 2 facing east into doomed spawn entity \"child\" at cell 7 2 facing east into second loop 10 times spawn entity \"child\" at cell 7 2 facing east into last end remove doomed set chosen to entity tagged with \"child\" return chosen is second").value,true);
    const saved=g.bridge.exportGameplayState();g.bridge.restoreGameplayState(saved);g.bind();
    assert.equal(g.query('return entity tagged with "child" is second').value,true);
    assert.equal(g.query('return closest direct absolute entity tagged with "child" is second').value,true);
});

test("the generated lookup laboratory preserves four distinct choices and knowledge through package load/save",async()=>{
    const fs=require("node:fs"),path=require("node:path"),WorldPackage=require("../../../scripts/TardQuestWorldPackage.js");
    const opened=await WorldPackage.open(new Blob([fs.readFileSync(path.resolve(__dirname,"../../../examples/entity-lookups.tqworld"))]));
    try {
        const g=setup();assert.equal(g.world.fromData(opened.worldData),true);
        g.map=g.world.maps[0];g.map.addEntity(g.player,4,3,2);g.bridge.apply(g.world,g.map,g.player,false);
        const observer=g.map.entities.find(e=>e.placementId==="observer");
        const before=JSON.stringify(observer.knowledge.snapshot());observer.onTouch(g.map,g.player);
        const variables=g.bridge.inspectEntity(g.map.id,"observer").variables;
        assert.deepEqual([variables.directName,variables.absoluteName,variables.routeName,variables.visibleName,variables.farthestName],
            ["knownDirect","unknownNear","knownPath","visibleFar","knownDirect"]);
        assert.equal(JSON.stringify(observer.knowledge.snapshot()),before);assert.equal(g.bridge.statusEffects.clock.tick,0);
        const saved=g.bridge.exportGameplayState();observer.knowledge.cells.fill(0);g.bridge.restoreGameplayState(saved);
        assert.equal(JSON.stringify(observer.knowledge.snapshot()),before);
        assert.deepEqual(g.output.filter(e=>e.level==="error"),[]);
    } finally {opened.assetStore.close();}
});
