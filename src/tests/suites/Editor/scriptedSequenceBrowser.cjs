"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");
const test=require("node:test"),assert=require("node:assert/strict"),http=require("node:http"),fs=require("node:fs/promises"),path=require("node:path");
let firefox;try{({firefox}=require("playwright"));}catch{}
test("Firefox: owned sequences, live camera tracking, media cues, input locks, saves and Test cleanup",{timeout:150000,skip:!firefox},async t=>{
    const root=path.resolve(__dirname,"../../..");
    const server=http.createServer(async(req,res)=>{
        const file=path.resolve(root,`.${new URL(req.url,"http://localhost").pathname}`);
        if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
        try{res.setHeader("Content-Type",{".js":"text/javascript",".html":"text/html",".css":"text/css",".webm":"video/webm"}[path.extname(file)]??"application/octet-stream");res.end(await fs.readFile(file));}catch{res.writeHead(404).end();}
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
    const browser=await firefox.launch({headless:true,firefoxUserPrefs:{"media.autoplay.default":0,"media.autoplay.blocking_policy":0}});t.after(()=>browser.close());t.diagnostic(`Firefox ${browser.version()}`);
    const page=await browser.newPage({viewport:{width:1440,height:1100}});page.setDefaultTimeout(20000);
    const errors=[];page.on("pageerror",error=>errors.push(error.message));const origin=`http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);await page.waitForFunction(()=>typeof Editor!=="undefined"&&Editor.world?.maps.length);
    assert.equal(await page.evaluate(async()=>Editor.loadWorldFile(new File([await(await fetch("examples/scripted-sequences.tqworld")).blob()],"scripted-sequences.tqworld"))),true);
    await page.locator('label[for="tabDefinitions"]').click();await page.evaluate(()=>{Editor.definitionEditing.type="entity";Editor.selectDefinition("director");});
    assert.equal(await page.locator("#definitionSource_sequence").count(),1);
    assert.match(await page.locator("#definitionSource_sequence").inputValue(),/start moving @courier toward/);
    await page.locator('label[for="tabMap"]').click();await page.evaluate(()=>{Editor.setMapEditingTool("select");Editor.mapSelection.entityPlacementId="director";Editor.updateMapEntityInspector();});
    assert.equal(await page.locator("#entitySource_sequence").count(),1);
    await selectScriptSection(page, "#entitySource_sequence");
    await page.locator("#entitySource_sequence").fill("wait for event \"test\" within 1000 milliseconds");
    assert.equal(await page.evaluate(()=>Editor.getCurrentMap().getEntityPlacement("director").scripts.events.sequence.source),"wait for event \"test\" within 1000 milliseconds");
    await selectScriptSection(page, "#entitySource_sequence");
    await page.locator("#entitySource_sequence").fill("");
    const preview={
        evaluate:callback=>page.locator("#testPreviewFrame").evaluate((element,source)=>element.contentWindow.eval(`(${source})()`),callback.toString()),
        wait:callback=>page.waitForFunction(source=>{try{return document.getElementById("testPreviewFrame").contentWindow.eval(`(${source})()`);}catch{return false;}},callback.toString()),
    };
    const exercise=async host=>{
        await host.wait(()=>window.TardQuestWorldRuntime?.scriptBridge.sequences.active);
        await host.evaluate(()=>menu.closeAll());
        await host.wait(()=>TardQuestWorldRuntime.scriptBridge.sequences.active&&MapEntityRealtimeMovementHandler.canMove());
        const locked=await host.evaluate(()=>{
            const session=TardQuestWorldRuntime,bridge=session.scriptBridge,p=session.player;
            window.sequenceTestRelease=GameControl.acquireInputLock("independent browser interaction");GameControl.enableControls();
            PlayerInput.up();turnLeft();
            document.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowUp",bubbles:true,cancelable:true}));
            document.querySelector('#navigationInput button[name="forward"]').dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true}));
            let captureError="";try{session.captureGameState();}catch(error){captureError=error.message;}
            return{locked:bridge.sequences.inputLocked,enabled:GameControl.enabled,x:p.x,y:p.y,
                canSimulate:MapEntityRealtimeMovementHandler.canMove(),restriction:session.getSaveRestriction(),captureError};
        });
        assert.deepEqual({locked:locked.locked,enabled:locked.enabled,x:locked.x,y:locked.y,canSimulate:locked.canSimulate},
            {locked:true,enabled:false,x:6,y:7,canSimulate:true});
        assert.match(locked.restriction,/sequence/);assert.match(locked.captureError,/sequence/);
        await host.wait(()=>TardQuestWorldRuntime.scriptBridge.inspectEntity(TardQuestWorldRuntime.map.id,"marker")?.variables.steps>0&&TardQuestWorldRuntime.scriptBridge.sequences.active);
        await host.wait(()=>TardQuestWorldRuntime.scriptBridge.inspectEntity(TardQuestWorldRuntime.map.id,"director")?.variables.sceneDone===true&&!TardQuestWorldRuntime.scriptBridge.sequences.active);
        const finished=await host.evaluate(()=>{
            const session=TardQuestWorldRuntime,bridge=session.scriptBridge,vars=bridge.inspectEntity(session.map.id,"director").variables;
            const beforeRelease=GameControl.enabled,remaining=GameControl.inputLocks.inspect().length;
            window.sequenceTestRelease();const enabled=GameControl.enabled;
            const save=session.captureGameState();
            return{approach:vars.approachOutcome,cue:vars.cueOutcome,escape:vars.escapeOutcome,
                courierGone:!session.map.entities.some(e=>e.placementId==="courier"),direction:session.player.direction,x:session.player.x,y:session.player.y,
                beforeRelease,remaining,enabled,locks:GameControl.inputLocks.inspect().length,clock:session.gameplayClock.tick,saved:Boolean(save.bridge.visit),
                overlayHidden:document.getElementById("scriptViewportOverlay").hidden};
        });
        assert.deepEqual(finished,{approach:"arrived",cue:"cue",escape:"arrived",courierGone:true,direction:1,x:6,y:7,
            beforeRelease:false,remaining:1,enabled:true,locks:0,clock:0,saved:true,overlayHidden:true});
    };
    await page.locator('label[for="tabTest"]').click();await t.test("editor Test: locked input, independent realtime simulation, live tracking and actual cue",()=>exercise(preview));
    await page.locator('label[for="tabMap"]').click();
    await page.locator('label[for="tabTest"]').click();
    await preview.wait(()=>window.TardQuestWorldRuntime?.scriptBridge.sequences.active);
    await preview.evaluate(()=>menu.closeAll());
    await preview.wait(()=>window.TardQuestWorldRuntime?.scriptBridge.sequences.active &&
        !document.getElementById("scriptViewportOverlay").hidden);
    await preview.evaluate(()=>{
        window.parent.retiredSequence = {
            session: TardQuestWorldRuntime,
            handler: MapEntityRealtimeMovementHandler,
            overlay: document.getElementById("scriptViewportOverlay"),
            controls: GameControl,
        };
    });
    await page.locator('label[for="tabMap"]').click();
    await page.waitForFunction(()=>document.getElementById("testPreviewFrame").contentWindow.location.href === "about:blank");
    assert.deepEqual(await page.evaluate(()=>({
        active: retiredSequence.session.scriptBridge.sequences.active,
        locks: retiredSequence.controls.inputLocks.inspect().length,
        timer: retiredSequence.handler._timerId,
        overlayHidden: retiredSequence.overlay.hidden,
    })), {active:false, locks:0, timer:null, overlayHidden:true});
    await page.locator('label[for="tabTest"]').click();
    await t.test("fresh preview is unaffected by cancelled timers or old locks",()=>exercise(preview));
    await page.goto(`${origin}/game.html?world=examples/scripted-sequences.tqworld`);
    await page.waitForFunction(()=>typeof TardQuestStandaloneRuntime?.start==="function");await page.locator("#startGameBtn").click();
    await t.test("standalone package uses the same sequence and cleanup",()=>exercise({evaluate:callback=>page.evaluate(callback),wait:callback=>page.waitForFunction(callback)}));
    assert.deepEqual(errors,[]);
});
