"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fixture = require("../../helpers/movementFixture.cjs");
function setup() {
    const g = fixture({events:{movePlan:"return false"}});
    g.world.setEntityDefinition({id:"vampire",name:"Vampire",spawnLifetime:"visit",scripts:{events:{movePlan:{source:'return cell at 12 5'}}}});
    g.world.setEntityDefinition({id:"sigil",name:"Sigil",scripts:{events:{
        mapLoad:{source:'if visit variable initialized is false then\nset visit variable initialized to true\nset visit variable defeats to 0\nset visit variable countdown to 0\nset visit variable child to false\nend'},
        act:{source:"if visit variable child is false then\nif visit variable countdown is greater than 0 then\ndecrement visit variable countdown by 1\nelse\nspawn entity \"vampire\" at cell x 5 facing east into visit variable child\nset steps to visit variable defeats + 1\nset entity movement allowance visit variable child steps\nend\nend"},
        childEnded:{source:'set lastChild to event childId\nset lastReason to event lifecycleReason\nif event child is visit variable child then\nset visit variable child to false\nif event lifecycleReason is "defeated" then\nincrement visit variable defeats by 1\nset visit variable countdown to 2\nend\nend'},
        touch:{source:'defeat entity visit variable child'},
        enter:{source:'remove visit variable child'},
        explode:{source:"remove entity"},
    }}});
    g.map.addEntityPlacement("sigil",3,3,{id:"sigil_a"});
    g.map.addEntityPlacement("sigil",8,3,{id:"sigil_b"});
    g.bridge.apply(g.world,g.map,g.player,false);
    const get=id=>g.map.entities.find(e=>e.placementId===id);
    const fire=(entity,event)=>g.bridge.dispatch(entity.scriptOwner,entity,event,g.map,g.player);
    const vars=id=>g.bridge.inspectEntity(g.map.id,id).variables;
    const visit=id=>g.bridge.inspectVisit(id).variables;
    return {...g,get,fire,vars,visit};
}

test("two Sigils own exact children and independently progress 1 → 2 → 3 steps",()=>{
    const g=setup(),a=g.get("sigil_a"),b=g.get("sigil_b");
    g.fire(a,"act");g.fire(b,"act");
    let child=g.map.entities.find(e=>e.runtimeEntityId&&e.x===3);
    const other=g.map.entities.find(e=>e.runtimeEntityId&&e.x===8);
    assert.equal(child.resolveMovementAllowance(g.map),1);
    assert.equal(g.bridge.entitySpawnerId(child),"sigil_a");
    g.fire(a,"touch");assert.equal(g.visit("sigil_a").defeats,1);assert.equal(g.visit("sigil_b").defeats,0);
    assert.equal(g.vars("sigil_a").lastReason,"defeated");
    assert.equal(g.bridge.dispatchCombatDefeat(child),false);child.die();
    assert.equal(g.visit("sigil_a").defeats,1,"defeat notification is exactly once");
    for(let i=0;i<3;i++)g.fire(a,"act");
    child=g.map.entities.find(e=>e.runtimeEntityId&&e.isActive&&e!==other);
    assert.equal(child.resolveMovementAllowance(g.map),2);g.fire(a,"touch");
    for(let i=0;i<3;i++)g.fire(a,"act");
    child=g.map.entities.find(e=>e.runtimeEntityId&&e.isActive&&e!==other);
    assert.equal(child.resolveMovementAllowance(g.map),3);
    assert.equal(other.resolveMovementAllowance(g.map),1);
    assert.equal(g.bridge.statusEffects.clock.tick,0);
    assert.ok(!g.output.some(e=>e.level==="error"),JSON.stringify(g.output));
});

test("script removal notifies the owner with a distinct reason and no defeat increment",()=>{
    const g=setup(),a=g.get("sigil_a");g.fire(a,"act");g.fire(a,"enter");
    assert.equal(g.vars("sigil_a").lastReason,"removedByScript");assert.equal(g.visit("sigil_a").defeats,0);
    assert.equal(g.visit("sigil_a").child,false);
});

test("direct death and combat defeat share the same queued exactly-once owner notification",()=>{
    const g=setup(),a=g.get("sigil_a");g.fire(a,"act");
    let child=g.map.entities.find(e=>e.runtimeEntityId);child.die(g.player);child.die(g.player);
    assert.equal(g.visit("sigil_a").defeats,1);
    for(let i=0;i<3;i++)g.fire(a,"act");child=g.map.entities.find(e=>e.runtimeEntityId&&e.isActive);
    assert.equal(g.bridge.dispatchCombatDefeat(child,g.player),true);
    assert.equal(g.bridge.dispatchCombatDefeat(child,g.player),false);
    assert.equal(g.visit("sigil_a").defeats,2);
});

test("save/restore retains visit identity, countdown, child reference and movement override",()=>{
    const g=setup(),a=g.get("sigil_a"),b=g.get("sigil_b");g.fire(a,"act");g.fire(b,"act");g.fire(a,"touch");
    const save=g.bridge.exportGameplayState(),id=g.bridge.currentVisit.id;
    for(let i=0;i<3;i++)g.fire(a,"act");
    g.bridge.restoreGameplayState(save);g.bridge.dispatchRestoredMapLoad();
    assert.equal(g.bridge.currentVisit.id,id);assert.equal(g.visit("sigil_a").defeats,1);assert.equal(g.visit("sigil_a").countdown,2);
    g.fire(b,"touch");assert.equal(g.visit("sigil_b").defeats,1,"restored live reference resolves to that child");
    for(let i=0;i<3;i++)g.fire(a,"act");
    assert.equal(g.map.entities.find(e=>e.runtimeEntityId&&e.isActive).resolveMovementAllowance(g.map),2);
    const second=g.bridge.exportGameplayState();g.bridge.restoreGameplayState(second);
    assert.equal(g.map.entities.find(e=>e.runtimeEntityId&&e.isActive).resolveMovementAllowance(g.map),2);
    assert.ok(!g.output.some(e=>e.level==="error"),JSON.stringify(g.output));
});

test("map exit despawns children without defeat and re-entry creates a new independent visit",()=>{
    const g=setup(),a=g.get("sigil_a");g.fire(a,"act");g.fire(a,"touch");for(let i=0;i<3;i++)g.fire(a,"act");
    const old=g.bridge.currentVisit.id,other=g.world.createMap(g.map.regionId,"Other",15,11);
    other.addEntity(g.player,1,9,0);g.bridge.apply(g.world,other,g.player,true);
    assert.equal(g.vars("sigil_a").lastReason,"despawnedOnVisitEnd");
    assert.equal(g.bridge.exportGameplayState().runtimeEntities.length,0);
    g.map.addEntity(g.player,1,9,0);g.bridge.apply(g.world,g.map,g.player,true);
    assert.notEqual(g.bridge.currentVisit.id,old);assert.equal(g.visit("sigil_a").defeats,0);
    g.fire(g.get("sigil_a"),"act");assert.equal(g.map.entities.find(e=>e.runtimeEntityId&&e.isActive).resolveMovementAllowance(g.map),1);
});

test("removing a spawner cancels pending work and detaches surviving children",()=>{
    const g=setup(),a=g.get("sigil_a");g.fire(a,"act");const child=g.map.entities.find(e=>e.runtimeEntityId);
    g.fire(a,"explode");assert.equal(g.bridge.entitySpawnerId(child),false);assert.equal(child.isAlive,true);
    child.die();assert.equal(g.vars("sigil_a").lastReason,undefined);
});

test("invalid visit IDs, provenance, counters and allowance overrides reject before mutation",()=>{
    const g=setup();g.fire(g.get("sigil_a"),"act");
    for(const change of [s=>s.visit.id="bad",s=>s.nextVisitId=0,s=>s.nextRuntimeEntityId=0,
        s=>s.runtimeEntities[0].visitId="visit_999",s=>s.runtimeEntities[0].spawnedByKey='["world"]',
        s=>s.runtimeEntities[0].state.movementAllowanceOverride=-1]){
        const save=g.bridge.exportGameplayState(),before=g.bridge.currentVisit.id;change(save);
        assert.throws(()=>g.bridge.restoreGameplayState(save));assert.equal(g.bridge.currentVisit.id,before);
    }
});

test("new visits preserve ordinary entity variables while visit values reset",()=>{
    const g=setup(),a=g.get("sigil_a");g.fire(a,"act");g.fire(a,"touch");
    const other=g.world.createMap(g.map.regionId,"Other",15,11);other.addEntity(g.player,1,9,0);g.bridge.apply(g.world,other,g.player,true);
    g.map.addEntity(g.player,1,9,0);g.bridge.apply(g.world,g.map,g.player,true);
    assert.equal(g.vars("sigil_a").lastReason,"defeated");assert.equal(g.visit("sigil_a").defeats,0);
});

test("loading an older visit from a fresh activation restores the same countdown and live child handles",()=>{
    const g=setup(),a=g.get("sigil_a"),b=g.get("sigil_b");g.fire(a,"act");g.fire(b,"act");g.fire(a,"touch");
    const saved=g.bridge.exportGameplayState();
    g.bridge.apply(g.world,g.map,g.player,false,{dispatchLifecycle:false});
    g.bridge.restoreGameplayState(saved);g.bridge.dispatchRestoredMapLoad();
    assert.equal(g.bridge.currentVisit.id,saved.visit.id);assert.equal(g.visit("sigil_a").countdown,2);
    g.fire(g.get("sigil_b"),"touch");assert.equal(g.visit("sigil_b").defeats,1);
    assert.equal(g.map.entities.filter(e=>e.runtimeEntityId&&e.isActive).length,0);
    assert.ok(!g.output.some(e=>e.level==="error"),JSON.stringify(g.output));
});

test("movement overrides freeze at turn boundaries and clearing restores the authored calculation",()=>{
    const g=fixture({allowance:3,events:{beforeMove:"set entity movement allowance entity 0", touch:"reset entity movement allowance entity"}});
    assert.equal(g.map.moveEntities().length,3);assert.equal(g.map.moveEntities().length,0);
    g.entity.onTouch(g.map,g.player);assert.equal(g.map.moveEntities().length,3);
    assert.equal(g.bridge.statusEffects.clock.tick,0);
    for(const source of ["set entity movement allowance entity 2","reset entity movement allowance entity",'set visit variable attempts to 1']){
        assert.throws(()=>g.BAStard.compile({handlers:{movePlan:source}}),/planning|scope/i);
    }
});

test("removed spawner timers are cancelled and cannot spawn children later", async()=>{
    const g=setup();
    g.world.setEntityDefinition({id:"delayed",scripts:{events:{touch:{source:"wait 20 milliseconds spawn entity \"vampire\" at cell 4 4 facing north"},remove:{source:'print "removed delayed"'}}}});
    g.map.addEntityPlacement("delayed",4,3,{id:"delayed"});g.bridge.apply(g.world,g.map,g.player,true);
    const entity=g.get("delayed"),pending=g.fire(entity,"touch");assert.equal(pending.suspended,true);
    g.world.setObjectScripts(g.placement,{events:{touch:{source:'remove @delayed'}}});
    g.bridge.apply(g.world,g.map,g.player,true); // Rebinds the same owner, without changing visit identity.
    const current=g.get("delayed"),again=g.fire(current,"touch");
    g.fire(g.get("walker"),"touch");
    await again.completion;
    await new Promise(resolve=>setTimeout(resolve,30));
    assert.equal(g.map.entities.some(e=>e.runtimeEntityId&&e.isActive),false);
});

test("live spawn and terminal-record budgets remain bounded",()=>{
    const g=setup(),a=g.get("sigil_a");
    const limit=g.BAStardEventBridge.maximumRuntimeRecords;
    g.BAStardEventBridge.maximumRuntimeRecords=3;
    try{
        for(let n=0;n<8;n++){g.fire(a,"act");g.fire(a,"touch");for(let i=0;i<2;i++)g.fire(a,"act");}
        assert.ok(g.bridge.exportGameplayState().runtimeEntities.length<=3);
        const saved=g.bridge.exportGameplayState();g.bridge.restoreGameplayState(saved);
        assert.ok(!g.output.some(e=>e.level==="error"),JSON.stringify(g.output));
    }finally{g.BAStardEventBridge.maximumRuntimeRecords=limit;}
});

test("the live entity limit returns false with diagnostics instead of unbounded spawning",()=>{
    const g=fixture({events:{touch:"loop 5 times spawn entity \"child\" at cell 5 5 facing north end"}});
    g.world.setEntityDefinition({id:"child"});const old=g.BAStardEventBridge.maximumLiveRuntimeEntities;g.BAStardEventBridge.maximumLiveRuntimeEntities=2;
    try{g.entity.onTouch(g.map,g.player);assert.equal(g.map.entities.filter(e=>e.runtimeEntityId).length,2);assert.ok(g.output.some(e=>e.code==="SPAWN_BUDGET"));}
    finally{g.BAStardEventBridge.maximumLiveRuntimeEntities=old;}
});

test("the packaged Sigil laboratory uses ordinary scripts, party instances, ownership queries and map visit state",async()=>{
    const fs=require("node:fs"),path=require("node:path"),WorldPackage=require("../../../scripts/TardQuestWorldPackage.js");
    const opened=await WorldPackage.open(new Blob([fs.readFileSync(path.resolve(__dirname,"../../../examples/spawned-entity-lifecycle.tqworld"))]));
    try{
        const g=fixture();assert.equal(g.world.fromData(opened.worldData),true);
        const map=g.world.maps[0];map.addEntity(g.player,7,10,0);g.bridge.apply(g.world,map,g.player,false);
        const west=map.entities.find(e=>e.placementId==="sigil_west"),children=map.entities.filter(e=>e.runtimeEntityId);
        assert.equal(children.length,2,JSON.stringify(g.output));assert.equal(children[0].party.length,1);
        const definition=g.world.getEntityDefinition("vampire");g.world.setObjectScripts(definition,{events:{touch:{source:"set parent to spawner of entity return parent is @sigil_west"}}});
        children[0].scriptProgram=g.world.getScriptProgram(definition).program;
        assert.equal(g.bridge.dispatch(children[0].scriptOwner,children[0],"touch",map,g.player).value,true);
        g.bridge.dispatch(west.scriptOwner,west,"touch",map,g.player);
        assert.equal(g.bridge.inspectVisit("sigil_west").variables.defeats,1);
        for(let i=0;i<3;i++)g.bridge.dispatch(west.scriptOwner,west,"act",map,g.player);
        const child=map.entities.find(e=>e.runtimeEntityId&&g.bridge.entitySpawnerId(e)==="sigil_west");
        assert.equal(child.resolveMovementAllowance(map),2);
        assert.ok(!g.output.some(e=>e.level==="error"),JSON.stringify(g.output));
    }finally{opened.assetStore.close();}
});

test("terminal and owner lifecycle callbacks reject suspension with source diagnostics",()=>{
    const g=setup();
    for(const name of ["childEnded","remove","defeat"]){
        assert.equal(g.world.setEntityDefinition({id:"invalid_lifecycle",scripts:{events:{[name]:{source:"wait 10 milliseconds"}}}}),true);
        const result=g.world.getScriptProgram(g.world.getEntityDefinition("invalid_lifecycle"));
        assert.equal(result.program,null);assert.match(result.diagnostics[0].message,new RegExp(name));
        assert.equal(result.diagnostics[0].source.line,1);
    }
});

test("visit cleanup preserves assignment provenance for an already recruited party member",async()=>{
    const {createWorld}=require("../../fixtures/createSpawnedEntityWorld.cjs"),g=fixture();
    assert.equal(g.world.fromData(await createWorld()),true);
    const map=g.world.maps[0],other=g.world.maps[1];map.addEntity(g.player,7,10,0);g.bridge.apply(g.world,map,g.player,false);
    const child=map.entities.find(e=>e.runtimeEntityId),member=child.party[0],assignmentId=member.scriptOwner.id;
    child.party=[];g.player.addPartyMember(member);member.stats.core.hp=9;
    other.addEntity(g.player,4,5,0);g.bridge.apply(g.world,other,g.player,true);
    const saved=g.bridge.exportGameplayState();
    const origin=saved.runtimeEntities.find(record=>record.id===child.runtimeEntityId);
    assert.ok(origin);assert.equal(origin.state.isActive,false);assert.equal(origin.lifetime,"session");
    g.bridge.apply(g.world,other,g.player,false,{dispatchLifecycle:false});g.bridge.restoreGameplayState(saved);
    assert.equal(g.player.party[0].scriptOwner.id,assignmentId);assert.equal(g.player.party[0].stats.core.hp,9);
    assert.equal(other.entities.some(e=>e.runtimeEntityId),false);
});
