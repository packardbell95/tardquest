"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),http=require("node:http"),fs=require("node:fs/promises"),path=require("node:path");
let firefox;try{({firefox}=require("playwright"));}catch{}
test("Firefox: script IDs, stale references, map-local names, saves and fresh Test sessions",{timeout:120000,skip:!firefox},async t=>{
    const root=path.resolve(__dirname,"../../..");
    const server=http.createServer(async(req,res)=>{
        const file=path.resolve(root,`.${new URL(req.url,"http://localhost").pathname}`);
        if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
        try{res.setHeader("Content-Type",{".js":"text/javascript",".html":"text/html",".css":"text/css"}[path.extname(file)]??"application/octet-stream");res.end(await fs.readFile(file));}catch{res.writeHead(404).end();}
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
    const browser=await firefox.launch({headless:true,firefoxUserPrefs:{"media.autoplay.default":0,"media.autoplay.blocking_policy":0}});t.after(()=>browser.close());t.diagnostic(`Firefox ${browser.version()}`);
    const page=await browser.newPage({viewport:{width:1440,height:1100}});page.setDefaultTimeout(20000);
    const errors=[];page.on("pageerror",e=>errors.push(e.message));const origin=`http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);await page.waitForFunction(()=>typeof Editor!=="undefined"&&Editor.world?.maps.length);
    assert.equal(await page.evaluate(async()=>Editor.loadWorldFile(new File([await(await fetch("examples/entity-identities.tqworld")).blob()],"entity-identities.tqworld"))),true);
    const preview={
        evaluate:callback=>page.locator("#testPreviewFrame").evaluate((element,source)=>element.contentWindow.eval(`(${source})()`),callback.toString()),
        wait:()=>page.waitForFunction(()=>{try{return document.getElementById("testPreviewFrame").contentWindow.TardQuestWorldRuntime?.map?.entities.some(e=>e.placementId==="namer");}catch{return false;}}),
    };
    const exercise=async host=>{
        const result=await host.evaluate(async()=>{
            menu.closeAll();MapEntityRealtimeMovementHandler.stop();const session=TardQuestWorldRuntime,bridge=session.scriptBridge;
            const owner=()=>session.map.entities.find(e=>e.placementId==="namer");
            const vars=()=>bridge.inspectEntity(session.map.id,"namer").variables;
            const fresh=vars().complete===undefined;
            owner().onTouch(session.map,session.player);
            const v=vars(),flags=[v.anonymous,v.named,v.duplicate,v.originalHeldName,v.reused,v.oldReferenceInvalid,v.currentIsReplacement,v.renamed,v.priorNameFreed,v.currentNameWorks];
            const live=session.map.entities.find(e=>e.runtimeEntityId),internal=live.runtimeEntityId;
            const before=bridge.inspectRuntimeEntity(internal),save=session.captureGameState();
            // Resolve aliases through actual scripts after crossing a map boundary.
            await session.teleport({mapName:"Annex",x:4,y:7,direction:0});
            const otherMap=session.map,other=otherMap.entities.find(e=>e.placementId==="merchant");
            const check=(entity,source)=>{
                const program=entity.scriptProgram;entity.scriptProgram=BAStard.compile({handlers:{check:source}});
                try{return bridge.dispatch(entity.scriptOwner,entity,"check",session.map,session.player)?.value;}
                finally{entity.scriptProgram=program;}
            };
            const elsewhere=check(other,'return entity name @merchant'),player=check(other,'return @player is actor');
            const noCourier=check(other,'return @courier is false');
            await session.teleport({mapName:"Market",x:4,y:7,direction:0});
            const returned=check(owner(),'return @courier is replacement and not exists original');
            const current=bridge.inspectRuntimeEntity(internal);
            await session.restoreGameState(save);
            const restored=check(owner(),'return @courier is replacement and not exists original');
            const final=bridge.inspectRuntimeEntity(internal);
            return{fresh,flags,merchant:v.localMerchant,elsewhere,player,noCourier,returned,restored,
                stable:current.creationOrder===before.creationOrder&&final.creationOrder===before.creationOrder,
                internalStable:session.map.entities.some(e=>e.runtimeEntityId===internal),tick:session.gameplayClock.tick};
        });
        assert.deepEqual(result,{fresh:true,flags:[true,true,false,true,true,true,true,true,true,true],merchant:"Market merchant",
            elsewhere:"Annex merchant",player:true,noCourier:true,returned:true,restored:true,stable:true,internalStable:true,tick:0});
    };
    await page.locator('label[for="tabTest"]').click();await preview.wait();
    await t.test("editor Test preserves identity through names, map changes and full save restoration",()=>exercise(preview));
    await page.locator('label[for="tabMap"]').click();await page.waitForFunction(()=>document.getElementById("testPreviewFrame").contentWindow.location.href==="about:blank");
    await page.locator('label[for="tabTest"]').click();await preview.wait();
    await t.test("fresh Test has no prior aliases or suspended invocations",()=>exercise(preview));
    await page.goto(`${origin}/game.html?world=examples/entity-identities.tqworld`);
    await page.waitForFunction(()=>typeof TardQuestStandaloneRuntime?.start==="function");await page.locator("#startGameBtn").click();
    await page.waitForFunction(()=>TardQuestWorldRuntime?.map?.entities.some(e=>e.placementId==="namer"));
    await t.test("standalone uses the same lifetime and naming behavior",()=>exercise(page));
    assert.deepEqual(errors,[]);
});
