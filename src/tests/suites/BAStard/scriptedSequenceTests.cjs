"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const fixture=require("../../helpers/movementFixture.cjs");
function setup(events,options={}){
    const g=fixture({...options,events});let now=0,next=0;const timers=new Map();
    g.bridge.sequences=new g.BAStardEventBridge.SequenceService({now:()=>now,schedule:callback=>{timers.set(++next,callback);return next;},unschedule:id=>timers.delete(id)});
    const advance=async(ms=200)=>{for(let n=0;n<ms;n+=16){now+=16;g.bridge.sequences.tick();await Promise.resolve();await Promise.resolve();}};
    return {...g,advance,timers,vars:()=>g.bridge.inspectEntity(g.map.id,"walker").variables};
}

test("sequence movement and concurrent facing use one-step execution and release input on completion",async()=>{
    const g=setup({touch:"lock sequence input track player facing toward @walker every 16 milliseconds within 2000 milliseconds into tracking start moving @walker toward waypoint \"post\" every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome"});
    g.map.setWaypoint({id:"post",name:"Post",x:6,y:2});g.player.direction=3;
    const result=g.entity.onTouch(g.map,g.player);assert.equal(result.suspended,true);assert.equal(g.bridge.sequences.inputLocked,true);
    await g.advance();await result.completion;
    assert.equal(g.vars().outcome,"arrived");assert.equal(g.entity.x,6);assert.equal(g.player.direction,0);
    assert.equal(g.bridge.sequences.active,false);assert.equal(g.bridge.sequences.inputLocked,false);
    assert.equal(g.entity.scriptedMovementOwner,undefined);assert.equal(g.player.scriptedFacingOwner,undefined);
    assert.equal(g.bridge.statusEffects.clock.tick,0);
});

test("scripted player movement works under input lock without ticking other NPCs or the gameplay clock",async()=>{
    const g=setup({touch:"lock sequence input start moving @player toward location \"5,9\" every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome"});
    const result=g.entity.onTouch(g.map,g.player);await g.advance();await result.completion;
    assert.equal(g.player.x,5);assert.equal(g.vars().outcome,"arrived");assert.equal(g.entity.x,2);
    assert.equal(g.bridge.statusEffects.clock.tick,0);
});

test("a changed wall produces a bounded blocked outcome and ordinary knowledge feedback",async()=>{
    const g=setup({touch:"start moving @walker toward location \"8,2\" every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome",movementBlocked:'set learned to event knowledgeChanged'});
    const result=g.entity.onTouch(g.map,g.player);await g.advance(16);assert.equal(g.entity.x,3);
    g.map.setCell(4,2,"wall");await g.advance();await result.completion;
    assert.equal(g.entity.x,3);assert.equal(g.vars().outcome,"blocked");assert.equal(g.vars().learned,true);
});

test("entity destinations stop on an adjacent free cell and re-resolve a moving target",async()=>{
    const g=setup({touch:"start moving @player toward @walker every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome"});
    const result=g.entity.onTouch(g.map,g.player);await g.advance(32);g.entity.teleportTo(7,5,0);await g.advance(400);await result.completion;
    assert.equal(g.vars().outcome,"arrived");assert.equal(Math.abs(g.player.x-g.entity.x)+Math.abs(g.player.y-g.entity.y),1);
});

test("a removed target resolves target unavailable instead of leaving a wait suspended",async()=>{
    const g=setup({touch:"start moving @player toward @walker every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome"});
    // The target is also the invocation owner; remove a separate target instead.
    g.world.setEntityDefinition({id:"target"});g.map.addEntityPlacement("target",10,8,{id:"target"});
    g.world.setObjectScripts(g.placement,{events:{touch:{source:'set destination to @target start moving @player toward destination every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome if outcome is "target unavailable" then set unavailableBranch to true end' }}});
    g.bridge.apply(g.world,g.map,g.player,true);const owner=g.map.entities.find(e=>e.placementId==="walker"),target=g.map.entities.find(e=>e.placementId==="target");
    const result=owner.onTouch(g.map,g.player);target.isActive=false;await g.advance();await result.completion;
    assert.equal(g.vars().outcome,"target unavailable");
    assert.equal(g.vars().unavailableBranch,true);
});

test("a removed mover resolves exactly target unavailable for its waiting owner", async () => {
    const g = setup({ touch: 'spawn entity "child" at cell 6 3 facing east into child start moving child toward @player every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome' });
    g.world.setEntityDefinition({ id: "child" });
    const result = g.entity.onTouch(g.map, g.player);
    g.map.entities.find(entity => entity.runtimeEntityId).isActive = false;
    await g.advance();
    await result.completion;
    assert.equal(g.vars().outcome, "target unavailable");
    assert.equal(g.bridge.sequences.active, false);
});

for (const ending of ["complete", "cancel", "error"]) test(`canonical deferred removal owns the exact actor on ${ending}`, async () => {
    const g = setup({ touch: 'spawn entity "child" at cell 6 3 facing east with script id "guest" into child remove child after sequence wait for event "finish" within 2000 milliseconds' +
        (ending === "error" ? ' set invalid to 1 / 0' : '') });
    g.world.setEntityDefinition({ id: "child" });
    const result = g.entity.onTouch(g.map, g.player);
    const child = g.map.entities.find(entity => entity.runtimeEntityId);
    assert.ok(child?.isActive, "registration must not remove immediately");
    assert.equal(g.bridge.sequences.active, true);
    if (ending === "cancel") g.bridge.sequences.cancelAll();
    else g.bridge.sequences.notify(g.entity, "finish");
    if (ending === "error") await assert.rejects(result.completion, { code: "DIVISION_BY_ZERO" });
    else await result.completion;
    assert.equal(child.isActive, false);
    assert.equal(g.bridge.sequences.active, false);
    assert.equal(g.bridge.sequences.inputLocked, false);
    assert.equal(g.timers.size, 0);
});

test("early canonical removal is idempotent and deferred cleanup cannot remove a reused script ID", async () => {
    const g = setup({
        touch: 'spawn entity "child" at cell 6 3 facing east with script id "guest" into child remove child after sequence wait for event "finish" within 2000 milliseconds',
        replace: 'remove child remove child',
        respawn: 'spawn entity "child" at cell 6 3 facing east with script id "guest" into replacement',
    });
    g.world.setEntityDefinition({ id: "child" });
    const result = g.entity.onTouch(g.map, g.player);
    const child = g.map.entities.find(entity => entity.runtimeEntityId);
    g.bridge.dispatch(g.entity.scriptOwner, g.entity, "replace", g.map, g.player);
    g.bridge.dispatch(g.entity.scriptOwner, g.entity, "respawn", g.map, g.player);
    const replacement = g.map.entities.find(entity => entity.runtimeEntityId && entity.isActive);
    assert.equal(child.isActive, false);
    assert.ok(replacement && replacement !== child);
    g.bridge.sequences.notify(g.entity, "finish");
    await result.completion;
    assert.equal(replacement.isActive, true);
    assert.ok(!g.output.some(entry => entry.level === "error"), JSON.stringify(g.output));
});

test("tracking samples live positions, turns one cardinal step, and pauses during explicit simulation pause",async()=>{
    const g=setup({touch:"lock sequence input track player facing toward @walker every 16 milliseconds within 2000 milliseconds into tracking wait for event \"finish\" within 2000 milliseconds into outcome"});
    g.player.direction=2;const result=g.entity.onTouch(g.map,g.player);await g.advance(16);assert.equal(g.player.direction,3);
    await g.advance(16);assert.equal(g.player.direction,0);
    g.entity.teleportTo(8,9,0);g.map.simulationPaused=true;await g.advance(48);assert.equal(g.player.direction,0);
    g.map.simulationPaused=false;await g.advance(16);assert.equal(g.player.direction,1);
    g.bridge.sequences.notify(g.entity,"finish");await result.completion;assert.equal(g.vars().outcome,"event");
    assert.equal(g.bridge.statusEffects.clock.tick,0);
});

test("independent invocation locks cannot unlock one another",async()=>{
    const g=setup({touch:"lock sequence input wait for event \"first\" within 2000 milliseconds",enter:"lock sequence input wait for event \"second\" within 2000 milliseconds"});
    const first=g.entity.onTouch(g.map,g.player),second=g.entity.onEnter(g.map,g.player);
    assert.equal(g.bridge.sequences.inspect().length,2);g.bridge.sequences.notify(g.entity,"first");await first.completion;
    assert.equal(g.bridge.sequences.inputLocked,true);g.bridge.sequences.notify(g.entity,"second");await second.completion;
    assert.equal(g.bridge.sequences.inputLocked,false);
});

test("cancel sequence stops later statements and releases only its own tasks",async()=>{
    const g=setup({touch:"lock sequence input start moving @player toward location \"8,9\" every 16 milliseconds within 2000 milliseconds into walking cancel sequence set stale to true"});
    const result=g.entity.onTouch(g.map,g.player);await result.completion;await g.advance();
    assert.equal(result.cancelled,true);assert.equal(g.vars().stale,undefined);assert.equal(g.player.x,1);assert.equal(g.bridge.sequences.active,false);
});

test("cancellation during Before Move prevents a stale physical commit",async()=>{
    const g=setup({touch:"lock sequence input start moving @walker toward location \"8,2\" every 16 milliseconds within 2000 milliseconds into walking wait for task walking"});
    const result=g.entity.onTouch(g.map,g.player);g.entity.onBeforeMove=()=>g.bridge.sequences.cancelAll();
    await g.advance();await result.completion;assert.equal(g.entity.x,2);assert.equal(result.cancelled,true);
});

test("timeout resolves failed, while Test stop and map reapply cancel all owned resources",async()=>{
    const g=setup({touch:"lock sequence input wait for event \"never\" within 32 milliseconds into outcome"});
    const result=g.entity.onTouch(g.map,g.player);await g.advance(64);await result.completion;
    assert.equal(g.vars().outcome,"failed");assert.ok(g.output.some(entry=>entry.code==="SEQUENCE_TIMEOUT"));
    const pending=g.entity.onTouch(g.map,g.player);g.bridge.overlays.setActive(false);await pending.completion;
    assert.equal(pending.cancelled,true);assert.equal(g.bridge.sequences.active,false);
    const last=g.entity.onTouch(g.map,g.player);g.bridge.apply(g.world,g.map,g.player,true);await last.completion;
    assert.equal(last.cancelled,true);await g.advance();assert.equal(g.bridge.sequences.active,false);
});

test("script failure releases locks and cancels outstanding movement",async()=>{
    const g=setup({touch:"lock sequence input start moving @walker toward location \"8,2\" every 16 milliseconds within 2000 milliseconds into walking set invalid to 1 / 0"});
    assert.equal(g.entity.onTouch(g.map,g.player),null);assert.equal(g.bridge.sequences.active,false);assert.equal(g.entity.scriptedMovementOwner,undefined);
    await g.advance();assert.equal(g.entity.x,2);assert.ok(g.output.some(e=>e.level==="error"));
});

test("saves reject active transient sequences and work after cleanup",async()=>{
    const g=setup({touch:"lock sequence input wait for event \"finish\" within 2000 milliseconds"});
    const result=g.entity.onTouch(g.map,g.player);assert.throws(()=>g.bridge.exportGameplayState(),/sequence/);
    g.bridge.sequences.notify(g.entity,"finish");await result.completion;assert.ok(g.bridge.exportGameplayState().visit);
});

test("effect and planning contexts reject sequence side effects with source diagnostics",()=>{
    const g=setup({});
    for(const event of ["movePlan","movementAllowance","act","beforeMove","afterMove"]){
        assert.throws(()=>g.BAStard.compile({handlers:{[event]:"start moving @player toward waypoint \"post\" every 16 milliseconds within 1000 milliseconds"}}));
        assert.throws(()=>g.BAStard.compile({handlers:{[event]:'lock sequence input'}}));
    }
});

test("control tokens survive legacy enable calls and distinguish user actions from simulation",()=>{
    const g=setup({});g.context.window={};
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../../../scripts/game/GameControl.js"),"utf8"),g.context);
    const controls=vm.runInContext("GameControl",g.context);controls.update=()=>{};
    const first=controls.acquireInputLock("scene one"),second=controls.acquireInputLock("scene two");
    controls.enableControls();assert.equal(controls.enabled,false);first();assert.equal(controls.enabled,false);first();
    controls.disableControls();second();assert.equal(controls.enabled,false);controls.enableControls();assert.equal(controls.enabled,true);
    const release=controls.inputLocks.acquire("movement",{movement:true,actions:false});
    assert.equal(controls.canAcceptInput("up"),false);assert.equal(controls.canAcceptInput("inventory"),true);release();
});

test("sequence-owned effects cannot clear a newer interaction's animation",()=>{
    const g=setup({});const Adapter=vm.runInContext("BAStardOverlayAdapter",g.context),calls=[];
    const adapter=new Adapter(()=>{},null,{renderer:{effects:{bite:0},transitionEffect:(...args)=>calls.push(args)},scheduleTask:()=>1,cancelTask:()=>{}});
    adapter.setActive(true);const old=adapter.ownTransient("pulseEffect",["bite",1,10,100,10]);
    adapter.pulseEffect("bite",0.5,10,100,10);old.cancel();assert.equal(calls.at(-1)[1],0.5);
    const own=adapter.ownTransient("pulseEffect",["bite",0.8,10,100,10]);own.cancel();assert.equal(calls.at(-1)[1],0);
});

test("a sequence opened after an earlier wait still owns cancellation and async error cleanup",async()=>{
    const g=setup({touch:"wait 1 milliseconds lock sequence input wait for event \"never\" within 2000 milliseconds"});
    const result=g.entity.onTouch(g.map,g.player);await new Promise(resolve=>setTimeout(resolve,10));
    assert.equal(g.bridge.sequences.active,true);g.bridge.sequences.cancelAll();await result.completion;
    assert.equal(result.cancelled,true);assert.equal(g.bridge.sequences.inputLocked,false);
    g.world.setObjectScripts(g.placement,{events:{touch:{source:'lock sequence input wait 1 milliseconds set invalid to 1 / 0'}}});
    g.bridge.apply(g.world,g.map,g.player,true);const current=g.map.entities.find(e=>e.placementId==="walker");
    const broken=current.onTouch(g.map,g.player);await assert.rejects(broken.completion);await Promise.resolve();assert.equal(g.bridge.sequences.active,false);
});

test("an owned actor receives no competing AI movement and cannot clip through the player",async()=>{
    const g=setup({touch:"start moving @walker toward location \"8,2\" every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome"});
    g.player.teleportTo(4,2,0);const result=g.entity.onTouch(g.map,g.player);
    assert.equal(g.map.moveEntities().length,0);await g.advance();await result.completion;
    assert.equal(g.vars().outcome,"blocked");assert.notEqual(g.entity.x,g.player.x);
});

test("sequence and task budgets diagnose excess work and enforce an invocation watchdog",async()=>{
    const g=setup({touch:'lock sequence input wait 5000 milliseconds set stale to true'});
    const Service=g.BAStardEventBridge.SequenceService,old=Service.maximumDurationMs;Service.maximumDurationMs=32;
    try{const result=g.entity.onTouch(g.map,g.player);await g.advance(64);await result.completion;
        assert.equal(result.cancelled,true);assert.equal(g.vars().stale,undefined);assert.equal(g.bridge.sequences.inputLocked,false);
    }finally{Service.maximumDurationMs=old;}
    assert.ok(g.output.some(e=>e.code==="SEQUENCE_TIMEOUT"));
});

test("battle interruption cancels presentation work and releases its input lock",async()=>{
    const g=setup({touch:"lock sequence input start moving @player toward location \"8,9\" every 16 milliseconds within 2000 milliseconds into walking wait for task walking"});
    const result=g.entity.onTouch(g.map,g.player);g.context.BattleSystem={isActive:true};await g.advance();await result.completion;
    assert.equal(result.cancelled,true);assert.equal(g.player.x,1);assert.equal(g.bridge.sequences.active,false);
});

test("overlay cue release and sequence cleanup preserve a newer overlay's independent lock",async()=>{
    const g=setup({touch:"lock sequence input play viewport overlay cue \"signal\" \"impact\" into outcome and wait wait for event \"finish\" within 2000 milliseconds"});
    g.context.window={};vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../../../scripts/game/GameControl.js"),"utf8"),g.context);
    const controls=vm.runInContext("GameControl",g.context);controls.update=()=>{};
    for(const id of ["signal","other"])assert.equal(g.world.setViewportOverlayDefinition({id,name:id,src:"assets/test.webm",cues:[{event:"impact",startMs:100}]}),true);
    const video={pause(){},load(){},removeAttribute(){},play(){return Promise.resolve();},currentTime:0};
    const Adapter=vm.runInContext("BAStardOverlayAdapter",g.context);g.bridge.overlays=new Adapter(()=>{},video);
    g.bridge.overlays.apply(g.world,g.map);g.bridge.overlays.setActive(true);
    const result=g.entity.onTouch(g.map,g.player);assert.equal(controls.inputLocks.inspect().length,2);
    video.currentTime=.2;video.ontimeupdate();await Promise.resolve();await Promise.resolve();
    assert.equal(controls.inputLocks.inspect().length,1);assert.equal(g.vars().outcome,"cue");
    const other=g.bridge.overlays.playRequest("other",{lockInput:true});g.bridge.sequences.notify(g.entity,"finish");await result.completion;
    assert.equal(controls.inputLocks.inspect().length,1);assert.equal(video.hidden,false);
    other.cancel();await other;assert.equal(controls.inputLocks.inspect().length,0);
});

test("newly attached realtime actors notify the host after their timing metadata is visible",()=>{
    const g=setup({});const counts=[];g.map.onEntityChange=()=>counts.push(g.map.entities.filter(e=>e.isRealtime).length);
    g.world.setEntityDefinition({id:"marker",realtimeMovement:{intervalMs:500},scripts:{events:{movePlan:{source:"return cell at 12 6"},afterMove:{source:"increment steps by 1"}}}});
    g.map.addEntityPlacement("marker",2,6,{id:"marker",direction:1});g.bridge.apply(g.world,g.map,g.player,true);
    assert.ok(counts.includes(1));
    g.world.setObjectScripts(g.placement,{events:{touch:{source:"lock sequence input wait for event \"finish\" within 1000 milliseconds"}}});
    g.bridge.apply(g.world,g.map,g.player,true);const owner=g.map.entities.find(e=>e.placementId==="walker");
    const result=owner.onTouch(g.map,g.player),marker=g.map.entities.find(e=>e.placementId==="marker");
    assert.equal(g.bridge.sequences.inputLocked,true);g.map.moveRealtimeEntities();assert.equal(marker.x,3);
    g.bridge.sequences.cancelAll();return result.completion;
});

test("opaque task handles cannot alias another service instance after reload",()=>{
    const g=setup({}),Service=g.BAStardEventBridge.SequenceService;
    const options={now:()=>0,schedule:()=>1,unschedule(){}};
    const first=new Service(options),second=new Service(options),context={map:g.map,player:g.player,resolve:()=>g.entity,valid:()=>true};
    const one=first.open(context),two=second.open(context);
    const handle=first.startMovement(one,null,{kind:"location",value:"6,2"},16,1000);
    second.startMovement(two,null,{kind:"location",value:"6,2"},16,1000);
    assert.notEqual(one.id,two.id);assert.equal(second.outcome(two,handle),false);
    first.cancelAll();second.cancelAll();
});

test("queued tasks recheck visit validity, battle and modal pauses after another task's callback",async()=>{
    for(const boundary of ["visit","battle","modal"]){
        const g=setup({});let changed=false;
        const context={map:g.map,player:g.player,resolve:()=>g.entity,
            valid:()=>boundary!=="visit"||!changed,
            interrupted:()=>boundary==="battle"&&changed,
            paused:()=>boundary==="modal"&&changed};
        const first=g.bridge.sequences.open(context),second=g.bridge.sequences.open(context);
        g.bridge.sequences.startMovement(first,null,{kind:"location",value:"6,2"},16,1000);
        const tracking=g.bridge.sequences.track(second,null,16,1000);
        g.player.direction=2;g.entity.onAfterMove=()=>{changed=true;};
        await g.advance(16);
        assert.equal(g.entity.x,3);assert.equal(g.player.direction,2,boundary);
        assert.equal(g.bridge.sequences.outcome(second,tracking),boundary==="modal"?"running":"cancelled");
        if(boundary==="modal"){
            changed=false;g.entity.onAfterMove=()=>{};await g.advance(16);
            assert.equal(g.player.direction,3);
        }
        g.bridge.sequences.cancelAll();
    }
});

test("a battle started during Before Move cancels the invocation before physical commit",async()=>{
    const g=setup({touch:"lock sequence input start moving @walker toward location \"8,2\" every 16 milliseconds within 2000 milliseconds into walking wait for task walking set stale to true"});
    const result=g.entity.onTouch(g.map,g.player);
    g.entity.onBeforeMove=()=>{g.context.BattleSystem={isActive:true};};
    await g.advance(16);await result.completion;
    assert.equal(g.entity.x,2);assert.equal(result.cancelled,true);
    assert.equal(g.vars().stale,undefined);assert.equal(g.bridge.sequences.inputLocked,false);
});

test("one-shot facing respects a modal simulation pause",()=>{
    const g=setup({touch:'face player toward @walker into faced'});
    g.player.direction=2;g.context.document.hidden=true;
    g.entity.onTouch(g.map,g.player);
    assert.equal(g.player.direction,2);assert.equal(g.vars().faced,false);
});

test("a sight refresh that starts battle cancels movement and facing before their continuation",()=>{
    for(const action of ["movement","facing"]){
        const g=setup({});let interrupted=false;
        const context={map:g.map,player:g.player,resolve:()=>g.entity,valid:()=>true,
            interrupted:()=>interrupted,changed:()=>{interrupted=true;}};
        const session=g.bridge.sequences.open(context);
        if(action==="movement"){
            const task=g.bridge.sequences.startMovement(session,null,{kind:"location",value:"3,2"},16,1000);
            g.bridge.sequences.tick();assert.equal(g.entity.x,3);
            assert.equal(g.bridge.sequences.outcome(session,task),"cancelled");
        }else{
            g.player.direction=2;assert.equal(g.bridge.sequences.face(session,null),false);
        }
        assert.equal(session.active,false);assert.equal(g.timers.size,0);
    }
});

test("missing cues, decode errors and stalled overlays resolve a fallback and release sequence ownership",async()=>{
    for(const failure of ["missing cue","decode","stall"]){
        const g=setup({touch:'lock sequence input play viewport overlay cue "signal" "impact" into outcome set continued to true'});
        g.world.setViewportOverlayDefinition({id:"signal",name:"Signal",src:"assets/test.webm",
            cues:[{event:failure==="missing cue"?"other":"impact",startMs:100}]});
        const timers=new Map(),video={pause(){},load(){},removeAttribute(){},currentTime:0,
            play(){return failure==="decode"?Promise.reject(new Error("decode failed")):Promise.resolve();}};
        const Adapter=vm.runInContext("BAStardOverlayAdapter",g.context);
        g.bridge.overlays=new Adapter(entry=>g.output.push(entry),video,{
            scheduleTask:(callback,delay)=>{timers.set(delay,callback);return delay;},cancelTask:id=>timers.delete(id)});
        g.bridge.overlays.apply(g.world,g.map);g.bridge.overlays.setActive(true);
        const result=g.entity.onTouch(g.map,g.player);
        if(failure==="stall"){assert.ok(timers.has(30000));timers.get(30000)();}
        await result.completion;
        assert.equal(g.vars().outcome,"failed",failure);assert.equal(g.vars().continued,true);
        assert.equal(g.bridge.sequences.active,false);assert.equal(g.bridge.sequences.inputLocked,false);
        assert.equal(timers.size,0);assert.ok(g.output.some(entry=>entry.code.startsWith("OVERLAY_")));
    }
});

test("unreachable destinations fail promptly and restore the actor's earlier goal",async()=>{
    const g=setup({touch:"lock sequence input start moving @walker toward waypoint \"sealed\" every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome"});
    g.map.setWaypoint({id:"sealed",name:"Sealed",x:6,y:2});
    for(const [x,y] of [[5,2],[7,2],[6,1],[6,3]]){
        g.map.setCell(x,y,"wall");g.entity.knowledge.observe({source:"contact",x,y,blocked:true});
    }
    g.entity.setTarget(10,8,"prior goal");
    const result=g.entity.onTouch(g.map,g.player);await g.advance(16);await result.completion;
    assert.equal(g.vars().outcome,"blocked");assert.equal(g.entity.x,2);
    assert.equal(g.entity.target.x,10);assert.equal(g.entity.target.y,8);assert.equal(g.entity.targetReason,"prior goal");
    assert.equal(g.bridge.sequences.inputLocked,false);
});

test("sequence, task and media bounds diagnose rejection and preserve resource cleanup",()=>{
    const g=setup({}),Service=g.BAStardEventBridge.SequenceService,limits=[Service.maximumSequences,Service.maximumTasks];
    const cancellations=[],context={map:g.map,player:g.player,resolve:()=>g.entity,valid:()=>true,report:entry=>g.output.push(entry)};
    try{
        Service.maximumSequences=1;Service.maximumTasks=1;
        const session=g.bridge.sequences.open(context);
        assert.throws(()=>g.bridge.sequences.open(context),/budget/);
        assert.ok(g.bridge.sequences.startMovement(session,null,{kind:"location",value:"6,2"},16,1000));
        assert.equal(g.bridge.sequences.track(session,null,16,1000),false);
        g.bridge.sequences.own(session,()=>cancellations.push("owned"));
        g.bridge.sequences.own(session,()=>cancellations.push("excess"));
        assert.deepEqual(cancellations,["excess"]);
        g.bridge.sequences.cancelAll();
        assert.deepEqual(cancellations,["excess","owned"]);assert.equal(g.entity.scriptedMovementOwner,undefined);
        assert.equal(g.timers.size,0);assert.equal(g.output.filter(entry=>entry.code==="SEQUENCE_BUDGET").length,3);
    }finally{
        g.bridge.sequences.cancelAll();[Service.maximumSequences,Service.maximumTasks]=limits;
    }
});

test("a throwing owned cleanup cannot strand other tasks, locks, invocations or the scheduler",async()=>{
    const g=setup({}),released=[],diagnostics=[];
    const context={map:g.map,player:g.player,resolve:()=>g.entity,valid:()=>true,
        acquireLock:()=>()=>released.push("lock"),report:entry=>diagnostics.push(entry)};
    const first=g.bridge.sequences.open(context),second=g.bridge.sequences.open(context);
    g.bridge.sequences.lock(first);g.bridge.sequences.lock(second);
    const walking=g.bridge.sequences.startMovement(first,null,{kind:"location",value:"8,2"},16,1000);
    const waiting=g.bridge.sequences.wait(first,walking);
    g.bridge.sequences.own(first,()=>{throw new Error("disposed renderer");});
    g.bridge.sequences.own(first,()=>released.push("media"));
    first.cancelInvocation=()=>{released.push("invocation");throw new Error("broken cancellation hook");};
    assert.doesNotThrow(()=>g.bridge.sequences.cancelAll());
    assert.equal(await waiting,"cancelled");assert.equal(g.bridge.sequences.active,false);
    assert.equal(g.bridge.sequences.inputLocked,false);assert.equal(g.timers.size,0);
    assert.equal(g.entity.scriptedMovementOwner,undefined);
    assert.deepEqual(released,["media","lock","invocation","lock"]);
    assert.equal(diagnostics.filter(entry=>entry.code==="SEQUENCE_CLEANUP").length,2);
});

test("an input-lock UI failure rolls back acquisition rather than leaving an unreachable token",()=>{
    const g=setup({});g.context.window={};
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,"../../../scripts/game/GameControl.js"),"utf8"),g.context);
    const Locks=vm.runInContext("ControlInputLocks",g.context);let fail=true;
    const locks=new Locks(()=>{if(fail)throw new Error("UI failed");});
    assert.throws(()=>locks.acquire("scene"),/UI failed/);assert.equal(locks.inspect().length,0);
    fail=false;const release=locks.acquire("scene");fail=true;
    assert.throws(release,/UI failed/);assert.equal(locks.inspect().length,0);
});

test("a modal pauses sequence movement and facing while an input-only lock leaves them running",async()=>{
    const g=setup({touch:"lock sequence input track player facing toward @walker every 16 milliseconds within 2000 milliseconds into tracking start moving @walker toward waypoint \"post\" every 16 milliseconds within 2000 milliseconds into walking wait for task walking into outcome"});
    g.map.setWaypoint({id:"post",name:"Post",x:6,y:2});g.player.direction=2;
    let modal=true;g.context.Modal={isOpen:()=>modal};
    const result=g.entity.onTouch(g.map,g.player);await g.advance(64);
    assert.equal(g.entity.x,2);assert.equal(g.player.direction,2);assert.equal(g.bridge.sequences.inputLocked,true);
    modal=false;await g.advance();await result.completion;
    assert.equal(g.vars().outcome,"arrived");assert.equal(g.entity.x,6);assert.equal(g.bridge.statusEffects.clock.tick,0);
});
