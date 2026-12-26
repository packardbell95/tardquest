"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const BAStard=require("../../../scripts/engine/Scripting/BAStard.js"),fixture=require("../../helpers/movementFixture.cjs");
const key=(...parts)=>JSON.stringify(parts);
function game(options={}) {
    const g=fixture(options);
    g.world.setEntityDefinition({id:"child",tags:["child"],spawnLifetime:"session"});
    g.run=(source,owner=g.entity)=>{
        const original=owner.scriptProgram;
        owner.scriptProgram=g.BAStard.compile({handlers:{check:source}});
        try{return g.bridge.dispatch(owner.scriptOwner,owner,"check",g.map,g.player);}
        finally{owner.scriptProgram=original;}
    };
    g.vars=()=>g.bridge.inspectEntity(g.map.id,"walker").variables;
    g.child=()=>g.map.entities.find(e=>e.runtimeEntityId);
    g.rebind=()=>{g.bridge.apply(g.world,g.map,g.player,true);g.entity=g.map.entities.find(e=>e.placementId==="walker");};
    return g;
}

test("runtime names are map-local, optional, atomic, and independent of reference incarnation/creation order",()=>{
    const r=new BAStard.Runtime();
    const a=r.createScope("opaque-a",{mapId:"one",entityId:"merchant"});
    const b=r.createScope("opaque-b",{mapId:"two",entityId:"merchant"});
    const c=r.createScope("opaque-c",{mapId:"one"});
    const before=r.inspect(a);
    assert.equal(r.entityScriptId(c),false);
    assert.equal(r.setEntityScriptId(c,"merchant"),false);assert.equal(r.entityScriptId(c),false);
    assert.equal(r.setEntityScriptId(a,"trader"),true);
    assert.equal(r.setEntityScriptId(c,"merchant"),true);
    assert.equal(r.setEntityScriptId(a,"merchant"),false);assert.equal(r.entityScriptId(a),"trader");
    assert.equal(r.setEntityScriptId(a,"trader"),true);
    for(const id of ["", "bad id", "@bad", "player", 7, null]) assert.equal(r.setEntityScriptId(a,id),false);
    assert.equal(r.inspect(a).incarnation,before.incarnation);assert.equal(r.inspect(a).creationOrder,before.creationOrder);
    const run=(s,mapId)=>r.run(BAStard.compile(s),"main",{owner:a,mapId}).value;
    assert.equal(run('return @merchant',"one"),c);assert.equal(run('return @merchant',"two"),b);
    assert.equal(run('return @trader',"two"),false);
    assert.equal(r.setEntityScriptId(c,false),true);assert.equal(run('return @merchant',"one"),false);
});

test("unload frees a name, failed reload is atomic, and destroying the old scope preserves its replacement's alias",()=>{
    const r=new BAStard.Runtime(),old=r.createScope("old",{mapId:"map",entityId:"merchant"});
    r.unload(old);
    const replacement=r.createScope("new",{mapId:"map",entityId:"merchant"});
    assert.throws(()=>r.load(old),{code:"DUPLICATE_ENTITY"});assert.equal(r.exists(old),false);
    r.destroy(old);
    assert.equal(r.run(BAStard.compile('return @merchant'),"main",{owner:replacement,mapId:"map"}).value,replacement);
    assert.equal(r.setEntityScriptId(old,"other"),false);
    r.retireEntity(replacement);assert.throws(()=>r.load(replacement),{code:"SCOPE_UNAVAILABLE"});
    const last=r.createScope("last",{mapId:"map",entityId:"merchant"});assert.notEqual(last,replacement);
});

test("the universal player stays reserved across maps, anonymous host bindings and suspended code",async()=>{
    const r=new BAStard.Runtime(),player=r.createScope("playerScope"),owner=r.createScope("owner",{mapId:"one"});
    r.bindPlayer(player);
    assert.equal(r.setEntityScriptId(player,"renamed"),false);
    assert.equal(r.entityScriptId(player),"player");
    assert.equal(r.setEntityScriptId(owner,"player"),false);
    assert.throws(()=>r.createScope("fake",{mapId:"two",entityId:"player"}),{code:"DUPLICATE_ENTITY"});
    const first=r.run(BAStard.compile('wait 1 milliseconds return @player'),"main",{owner,mapId:"two",entities:{player:owner}});
    await first.completion;assert.equal(first.value,player);
    r.unload(player);
    assert.equal(r.run(BAStard.compile('return @player'),"main",{owner,entities:{player:owner}}).value,false);
});

test("spawned actors are anonymous and assignment/clear never changes internal records or tag ordering",()=>{
    const g=game();
    assert.equal(g.run("spawn entity \"child\" at cell 4 2 facing east into saved return script id of saved").value,false);
    const child=g.child(),id=child.runtimeEntityId,before=g.bridge.inspectRuntimeEntity(id);
    assert.equal(g.run('return @runtime_1').value,false);
    assert.equal(g.run('set script id of saved to "merchant" into named return named').value,true);
    assert.equal(g.run('return @merchant is saved').value,true);
    assert.equal(g.run('return script id of @merchant').value,"merchant");
    assert.equal(g.run('set script id of saved to "trader" return @merchant is false and @trader is saved').value,true);
    assert.equal(g.run("spawn entity \"child\" at cell 5 3 facing east into next set script id of next to \"trader\" into duplicate return duplicate").value,false);
    assert.equal(g.run('return script id of next').value,false);
    assert.equal(g.run('return entity tagged with "child" is saved').value,true);
    assert.equal(g.run('set script id of saved to false return @trader is false').value,true);
    const after=g.bridge.inspectRuntimeEntity(id);
    assert.equal(after.incarnation,before.incarnation);assert.equal(after.creationOrder,before.creationOrder);
    assert.equal(child.runtimeEntityId,id);assert.equal(child.placementId,id);
    assert.equal(g.run('return script id of @player').value,"player");
});

test("isolated Can Use snapshots preserve anonymous and renamed IDs without exposing internal spawn IDs",()=>{
    const {fixture:items}=require("../../fixtures/status-runtime.cjs");
    const g=items({canUse:'set candidate to entity tagged with "courier" if script id of candidate is false then return candidate is not false and @runtime_1 is false and @courier is false and script id of @player is "player" end return @courier is candidate and script id of candidate is "courier" and @runtime_1 is false'});
    g.world.setEntityDefinition({id:"courier",tags:["courier"]});
    const compiler=vm.runInContext("BAStard",g.context);
    const run=source=>{
        const original=g.enemy.scriptProgram;g.enemy.scriptProgram=compiler.compile({handlers:{check:source}});
        try{return g.bridge.dispatch(g.enemy.scriptOwner,g.enemy,"check",g.map,g.player);}
        finally{g.enemy.scriptProgram=original;}
    };
    assert.notEqual(run("spawn entity \"courier\" at cell 3 3 facing east into courier return courier").value,false);
    assert.equal(g.bridge.evaluateMoveCanUse("crush",g.actor,g.target),true,JSON.stringify(g.output));
    assert.equal(run('set script id of courier to "courier" into named return named').value,true);
    assert.equal(g.bridge.evaluateMoveCanUse("crush",g.actor,g.target),true,JSON.stringify(g.output));
});

test("invalid, reserved, authored and stale naming requests leave existing identities intact",()=>{
    const g=game();g.run("spawn entity \"child\" at cell 4 2 facing east into saved set script id of saved to \"merchant\"");
    for(const source of ['set script id of saved to "player"','set script id of saved to "bad id"',
        'set script id of saved to "walker"','set script id of @walker to "other"','set script id of @player to false',
        'set script id of false to "other"']) {
        assert.equal(g.run(`${source} into success return success`).value,false,source);
        assert.equal(g.run('return script id of saved').value,"merchant");
    }
    g.run('remove saved');
    assert.equal(g.run('set script id of saved to "other" into success return success').value,false);
    assert.ok(g.output.some(e=>e.code==="ENTITY_SCRIPT_ID"));
    assert.equal(g.run('return @merchant').value,false);
    assert.throws(()=>BAStard.compile({handlers:{canUse:'set script id of actor to "bad"'}}),{code:"HELPER_CONTEXT"});
});

test("freed names resolve replacements while stale handles remain retired before and after save restoration",()=>{
    const g=game();
    g.run("spawn entity \"child\" at cell 4 2 facing east into prior set script id of prior to \"merchant\"");
    const prior=g.child(),identity=g.bridge.inspectRuntimeEntity(prior.runtimeEntityId);
    g.run('remove prior');
    assert.equal(g.bridge.inspectRuntimeEntity(prior.runtimeEntityId).retired,true);
    assert.equal(g.run("spawn entity \"child\" at cell 4 2 facing east into replacement set script id of replacement to \"merchant\" into named return named").value,true);
    assert.equal(g.run('return @merchant is replacement and prior is not replacement and not exists prior').value,true);
    const current=g.map.entities.find(e=>e.runtimeEntityId && e!==prior);
    assert.ok(g.bridge.inspectRuntimeEntity(current.runtimeEntityId).creationOrder>identity.creationOrder);
    const saved=g.bridge.exportGameplayState();g.bridge.restoreGameplayState(saved);
    assert.equal(g.run('return @merchant is replacement and not exists prior').value,true);
    assert.equal(g.bridge.inspectRuntimeEntity(prior.runtimeEntityId).retired,true);
});

test("save restoration swaps aliases atomically and can retire a replacement while reviving the saved instance",()=>{
    const g=game();
    g.run("spawn entity \"child\" at cell 4 2 facing east into first spawn entity \"child\" at cell 6 2 facing east into second set script id of first to \"alpha\" set script id of second to \"beta\"");
    const saved=g.bridge.exportGameplayState();
    g.run('set script id of first to false set script id of second to "alpha" set script id of first to "beta"');
    assert.equal(g.run('return @alpha is second and @beta is first').value,true);
    g.bridge.restoreGameplayState(saved);
    assert.equal(g.run('return @alpha is first and @beta is second').value,true);
    g.run('remove second');g.run("spawn entity \"child\" at cell 6 2 facing east into third set script id of third to \"beta\"");
    const retired=g.map.entities.find(e=>e.runtimeEntityId==="runtime_3");
    g.bridge.restoreGameplayState(saved);
    assert.equal(retired.isActive,false);
    assert.equal(g.run('return @alpha is first and @beta is second and exists second').value,true);
    assert.equal(g.bridge.inspectRuntimeEntity("runtime_2").creationOrder,
        saved.scripts.runtime.scopes.find(s=>s.key===key("runtimeEntity","runtime_2")).creationOrder);
});

test("restoring an earlier save never reuses a discarded instance's runtime ID or creation ordinal",()=>{
    const g=game();
    const saved=g.bridge.exportGameplayState();
    const prior=g.run("spawn entity \"child\" at cell 4 2 facing east into future set script id of future to \"merchant\" return future").value;
    const priorId=g.child().runtimeEntityId,priorInfo=g.bridge.inspectRuntimeEntity(priorId);
    g.bridge.restoreGameplayState(saved);
    const replacement=g.run("spawn entity \"child\" at cell 4 2 facing east into replacement set script id of replacement to \"merchant\" return replacement").value;
    const next=g.child(),nextInfo=g.bridge.inspectRuntimeEntity(next.runtimeEntityId);
    assert.notEqual(next.runtimeEntityId,priorId);assert.notEqual(prior,replacement);
    assert.ok(nextInfo.creationOrder>priorInfo.creationOrder);
    assert.equal(g.run('return @merchant is replacement').value,true);
    assert.equal(g.bridge.inspectRuntimeEntity(priorId),null);
    const nextSave=g.bridge.exportGameplayState();g.bridge.restoreGameplayState(nextSave);
    assert.equal(g.run('return @merchant is replacement').value,true);
});

test("two maps can share authored and spawned script names without player fallback or cross-map handle aliasing",()=>{
    const g=game();g.map.addEntityPlacement("child",4,4,{id:"merchant"});g.rebind();
    const other=g.world.createMap(g.map.regionId,"Elsewhere",9,9);other.addEntityPlacement("child",4,4,{id:"merchant"});
    g.run("set world variable firstMerchant to @merchant spawn entity \"child\" at cell 6 6 facing east into saved set script id of saved to \"signal\"");
    g.map.detachEntity(g.player);other.addEntity(g.player,2,2,0);g.bridge.apply(g.world,other,g.player,true);
    const owner=other.entities.find(e=>e.placementId==="merchant");
    const check=s=>{const p=owner.scriptProgram;owner.scriptProgram=g.BAStard.compile({handlers:{check:s}});try{return g.bridge.dispatch(owner.scriptOwner,owner,"check",other,g.player);}finally{owner.scriptProgram=p;}};
    assert.equal(check('return @merchant is entity and @merchant is not world variable firstMerchant and not exists world variable firstMerchant and @signal is false and @player is actor').value,true);
    assert.equal(check("spawn entity \"child\" at cell 6 6 facing east into localSpawn set script id of localSpawn to \"signal\" into named return named").value,true);
    other.detachEntity(g.player);g.map.addEntity(g.player,1,9,0);g.rebind();
    assert.equal(g.run('return @merchant is world variable firstMerchant and @signal is saved and @player is actor').value,true);
});

test("renames cannot bypass queued or resumed event-cycle protection and siblings still deliver",async()=>{
    const g=game();
    g.world.setEntityDefinition({id:"child",scripts:{events:{
        start:{source:'increment starts wait 1 milliseconds set script id of entity to "after" trigger "relay" on @walker'},
        flash:{source:'increment flashes'},
    }}});
    g.world.setObjectScripts(g.placement,{events:{relay:{source:'trigger "start" on @after'}}});g.rebind();
    g.run("spawn entity \"child\" at cell 4 2 facing east into saved set script id of saved to \"before\"");
    const child=g.child();const pending=g.bridge.dispatch(child.scriptOwner,child,"start",g.map,g.player);
    await pending.completion;
    assert.equal(g.bridge.inspectRuntimeEntity(child.runtimeEntityId).variables.starts,1);
    assert.ok(g.output.some(e=>e.code==="EVENT_CYCLE"));
    assert.equal(g.run('trigger "flash" on @after set script id of saved to "final" trigger "flash" on @final return @after is false').value,true);
    assert.equal(g.bridge.inspectRuntimeEntity(child.runtimeEntityId).variables.flashes,2);
});

test("renaming an actor preserves a live movement task and its exact handle",async()=>{
    const g=game();let now=0;
    g.bridge.sequences=new g.BAStardEventBridge.SequenceService({now:()=>now,schedule:()=>1,unschedule:()=>{}});
    g.run("spawn entity \"child\" at cell 4 2 facing east into saved set script id of saved to \"courier\"");
    const child=g.child(),id=child.runtimeEntityId;
    const pending=g.run("start moving saved toward location \"8,2\" every 16 milliseconds within 2000 milliseconds into task wait for task task into outcome");
    assert.equal(pending.suspended,true);
    assert.equal(g.run('set script id of saved to "arriving" return @courier is false and @arriving is saved').value,true);
    assert.ok(child.scriptedMovementOwner);
    for(let i=0;i<40;++i){now+=16;g.bridge.sequences.tick();await Promise.resolve();await Promise.resolve();}
    await pending.completion;
    assert.equal(g.vars().outcome,"arrived");assert.equal(child.x,8);assert.equal(child.runtimeEntityId,id);
    assert.equal(g.bridge.statusEffects.clock.tick,0);
});

test("placed runtime_1 and a runtime instance have distinct party, inventory, movement and scheduling identities",()=>{
    const g=game();
    g.world.setPartyMemberDefinition({id:"member",name:"Member",baseStats:{maxHp:50}});
    assert.equal(g.world.setPartyConfigurationDefinition({id:"party",name:"Party",variants:[{id:"one",name:"One",members:[{slotId:"leader",definitionId:"member",overrides:{}}]}]}),true);
    g.world.setEntityDefinition({id:"child",partyConfigurationId:"party",inventory:{bitcoins:7},realtimeMovement:{intervalMs:250},
        scripts:{events:{movePlan:{source:'return cell at 10 4'}}}});
    g.map.addEntityPlacement("child",2,4,{id:"runtime_1",partyConfigurationId:null,overrideParty:true,
        party:[{id:"runtime:runtime_1:one:leader",definitionId:"member",overrides:{baseStats:{maxHp:25}}}],inventory:{bitcoins:11}});
    // Placement inventory lives in properties, independently of party identity.
    g.map.getEntityPlacement("runtime_1").properties.inventory={bitcoins:11};g.rebind();
    assert.equal(g.run("spawn entity \"child\" at cell 4 4 facing east into saved return script id of saved").value,false);
    const spawned=g.child(),placed=g.map.entities.find(e=>!e.runtimeEntityId&&e.placementId==="runtime_1");
    assert.notEqual(placed.party[0],spawned.party[0]);
    assert.equal(placed.party[0].getEffectiveCoreStat("maxHp"),25);assert.equal(spawned.party[0].getEffectiveCoreStat("maxHp"),50);
    assert.notEqual(placed.party[0].scriptScopeKey,spawned.party[0].scriptScopeKey);
    assert.equal(spawned.party[0].scriptOrigin.runtimeEntityId,"runtime_1");
    assert.equal(g.run('return @runtime_1 is not saved').value,true);
    assert.equal(g.run('set script id of saved to "runtime_1" into duplicate return duplicate').value,false);
    assert.equal(g.run('set script id of saved to "merchant" into named return named').value,true);
    g.bridge.prepareMovement(placed.scriptOwner,placed,g.map);g.bridge.prepareMovement(spawned.scriptOwner,spawned,g.map);
    const state=g.bridge.exportGameplayState();
    assert.equal(state.inventories.find(r=>r.key===key("entity",g.map.id,"runtime_1")).contents.bitcoins,11);
    assert.equal(state.inventories.find(r=>r.key===key("runtimeEntity","runtime_1")).contents.bitcoins,7);
    assert.ok(state.movementGoals.some(r=>r.key===key("entity",g.map.id,"runtime_1")));
    assert.ok(state.movementGoals.some(r=>r.key===key("runtimeEntity","runtime_1")));
    const results=g.map.moveRealtimeEntities([placed,spawned]);
    assert.equal(results.filter(r=>r.actorId==="runtime_1").length,2);
    assert.equal(new Set(results.map(r=>r.actorRuntimeId)).size,2);
    g.bridge.restoreGameplayState(state);
    assert.equal(g.run('return @merchant is saved and @runtime_1 is not saved').value,true);
});

test("invalid saved duplicate names, reserved identities and lifetime metadata fail before changing live state",()=>{
    const g=game();g.run("spawn entity \"child\" at cell 4 2 facing east into first spawn entity \"child\" at cell 6 2 facing east into second set script id of first to \"alpha\" set script id of second to \"beta\"");
    const before=g.bridge.exportGameplayState();
    for(const change of [state=>{state.scripts.runtime.scopes.find(s=>s.key===key("runtimeEntity","runtime_2")).entityId="alpha";},
        state=>{state.scripts.runtime.scopes.find(s=>s.key===key("runtimeEntity","runtime_1")).entityId="player";},
        state=>{state.scripts.runtime.playerKey=key("runtimeEntity","runtime_1");},
        state=>{state.scripts.runtime.scopes.find(s=>s.key===key("runtimeEntity","runtime_1")).retired=true;}]){
        const bad=structuredClone(before);change(bad);assert.throws(()=>g.bridge.restoreGameplayState(bad));assert.deepEqual(g.bridge.exportGameplayState(),before);
    }
    assert.equal(g.map.addEntityPlacement("child",3,3,{id:"player"}),null);
    assert.equal(g.map.renameEntityPlacement("walker","player"),false);
});

test("session spawner cleanup follows immutable owners after renames and a freed name cannot change ownership",()=>{
    const g=game();g.world.setEntityDefinition({id:"child",spawnLifetime:"visit",scripts:{events:{
        create:{source:"spawn entity \"leaf\" at cell 7 5 facing east into owned"},
    }}});g.world.setEntityDefinition({id:"leaf",spawnLifetime:"visit"});
    g.run("spawn entity \"child\" at cell 5 5 facing east into spawner set script id of spawner to \"origin\" trigger \"create\" on spawner");
    const spawner=g.map.entities.find(e=>e.type==="child"),leaf=g.map.entities.find(e=>e.type==="leaf");
    const before=g.bridge.exportGameplayState().runtimeEntities.find(r=>r.id===leaf.runtimeEntityId).spawnedByKey;
    g.run("set script id of spawner to \"renamed\" spawn entity \"child\" at cell 9 5 facing east into unrelated set script id of unrelated to \"origin\"");
    assert.equal(g.bridge.exportGameplayState().runtimeEntities.find(r=>r.id===leaf.runtimeEntityId).spawnedByKey,before);
    assert.equal(g.bridge.entitySpawnerId(leaf),spawner.runtimeEntityId);
    g.run('remove spawner');
    assert.equal(g.bridge.entitySpawnerId(leaf),false);
    assert.equal(g.bridge.exportGameplayState().runtimeEntities.find(r=>r.id===leaf.runtimeEntityId).spawnedByKey,null);
    const other=g.world.createMap(g.map.regionId,"Other",9,9);g.map.detachEntity(g.player);other.addEntity(g.player,2,2,0);g.bridge.apply(g.world,other,g.player,true);
    assert.equal(leaf.isActive,false);assert.equal(g.bridge.exportGameplayState().runtimeEntities.length,0);
});

test("an authored placement's freed name is reusable without resurrecting its defeated reference",()=>{
    const g=game();g.map.addEntityPlacement("child",4,2,{id:"merchant"});g.rebind();
    g.run('set original to @merchant remove original');
    assert.equal(g.run("spawn entity \"child\" at cell 4 2 facing east into replacement set script id of replacement to \"merchant\" into named return named").value,true);
    assert.equal(g.run('return @merchant is replacement and not exists original').value,true);
    const save=g.bridge.exportGameplayState();g.bridge.restoreGameplayState(save);g.rebind();
    assert.equal(g.run('return @merchant is replacement and not exists original').value,true);
});

test("recruitment and save/rebind retain spawned member provenance and prevent duplicate parent actors",()=>{
    const g=game();g.world.setPartyMemberDefinition({id:"member",name:"Member",baseStats:{maxHp:50}});
    assert.equal(g.world.setPartyConfigurationDefinition({id:"party",name:"Party",variants:[{id:"one",name:"One",members:[{slotId:"leader",definitionId:"member",overrides:{}}]}]}),true);
    g.world.setEntityDefinition({id:"child",partyConfigurationId:"party",scripts:{events:{flash:{source:'increment flashes'}}}});
    g.run("spawn entity \"child\" at cell 4 2 facing east into recruit set script id of recruit to \"recruiter\"");
    const source=g.child(),member=source.party[0],origin=structuredClone(member.scriptOrigin),memberKey=member.scriptScopeKey;
    g.run('set script id of recruit to "renamed"');
    assert.deepEqual(structuredClone(member.scriptOrigin),origin);assert.equal(member.scriptScopeKey,memberKey);
    member.stats.core.hp=23;g.player.addPartyMember(member);source.party=[];
    const saved=g.bridge.exportGameplayState();g.bridge.restoreGameplayState(saved);g.rebind();
    assert.equal(g.player.party.includes(member),true);assert.equal(member.stats.core.hp,23);
    assert.deepEqual(structuredClone(member.scriptOrigin),origin);assert.equal(member.scriptScopeKey,memberKey);
    assert.equal(g.map.entities.some(e=>e.runtimeEntityId===source.runtimeEntityId),false);
    assert.equal(g.run('return @renamed').value,false);
});

test("older spawned-resource and member keys migrate as metadata without rewriting authored scalar variables",()=>{
    const g=game();g.world.setPartyMemberDefinition({id:"member",name:"Member",baseStats:{maxHp:50}});
    g.world.setPartyConfigurationDefinition({id:"party",name:"Party",variants:[{id:"one",name:"One",members:[{slotId:"leader",definitionId:"member",overrides:{}}]}]});
    g.world.setEntityDefinition({id:"child",partyConfigurationId:"party",inventory:{bitcoins:7}});
    g.run("spawn entity \"child\" at cell 4 2 facing east into saved");
    const child=g.child(),newMemberKey=child.party[0].scriptScopeKey,oldMemberKey=key("member",g.map.id,child.runtimeEntityId,child.party[0].assignmentId);
    child.party[0].stats.core.hp=17;
    const old=g.bridge.exportGameplayState();delete old.entityIdentityVersion;
    const oldResource=key("entity",g.map.id,child.runtimeEntityId),newResource=key("runtimeEntity",child.runtimeEntityId);
    for(const record of old.inventories)if(record.key===newResource)record.key=oldResource;
    for(const record of old.partyMembers)if(record.key===newMemberKey){record.key=oldMemberKey;record.state.statusOwnerKey=oldMemberKey;}
    const driver=old.scripts.runtime.scopes.find(s=>s.key===key("entity",g.map.id,"walker"));driver.variables.key=oldMemberKey;
    for(const scope of old.scripts.runtime.scopes)if(scope.key===newMemberKey)scope.key=oldMemberKey;
    const before=JSON.stringify(old);g.bridge.restoreGameplayState(old);
    assert.equal(JSON.stringify(old),before,"normalization does not mutate the saved input");
    const restored=g.child();assert.equal(restored.party[0].scriptScopeKey,newMemberKey);assert.equal(restored.party[0].stats.core.hp,17);
    assert.equal(restored.inventory.contents.bitcoins,7);assert.equal(g.vars().key,oldMemberKey);
    assert.equal(g.bridge.exportGameplayState().entityIdentityVersion,1);
});

test("the packaged identity laboratory uses the production naming contract and retains stale-reference behavior",async()=>{
    const Package=require("../../../scripts/TardQuestWorldPackage.js");
    const opened=await Package.open(new Blob([fs.readFileSync(path.resolve(__dirname,"../../../examples/entity-identities.tqworld"))]));
    try{
        const g=game();assert.equal(g.world.fromData(opened.worldData),true);
        g.map=g.world.maps[0];g.map.addEntity(g.player,4,7,0);g.bridge.apply(g.world,g.map,g.player,false);
        const namer=g.map.entities.find(e=>e.placementId==="namer");namer.onTouch(g.map,g.player);
        const v=g.bridge.inspectEntity(g.map.id,"namer").variables;
        assert.deepEqual([v.anonymous,v.named,v.duplicate,v.originalHeldName,v.reused,v.oldReferenceInvalid,v.currentIsReplacement,v.renamed,v.priorNameFreed,v.currentNameWorks],
            [true,true,false,true,true,true,true,true,true,true]);
        assert.equal(v.localMerchant,"Market merchant");
        const save=g.bridge.exportGameplayState();g.bridge.restoreGameplayState(save);
        assert.equal(g.run('return @courier is replacement and not exists original',namer).value,true);
    }finally{opened.assetStore.close();}
});
