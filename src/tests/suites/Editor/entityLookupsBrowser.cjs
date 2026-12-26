"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),http=require("node:http"),fs=require("node:fs/promises"),path=require("node:path");
let firefox;try{({firefox}=require("playwright"));}catch{}
test("Firefox: entity lookups in editor Test, fresh sessions, saves and standalone",{timeout:120000,skip:!firefox},async t=>{
    const root=path.resolve(__dirname,"../../..");
    const server=http.createServer(async(req,res)=>{
        const file=path.resolve(root,`.${new URL(req.url,"http://localhost").pathname}`);
        if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
        try{res.setHeader("Content-Type",{".js":"text/javascript",".html":"text/html",".css":"text/css"}[path.extname(file)]??"application/octet-stream");res.end(await fs.readFile(file));}
        catch{res.writeHead(404).end();}
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
    const browser=await firefox.launch({headless:true,firefoxUserPrefs:{"media.autoplay.default":0,"media.autoplay.blocking_policy":0}});t.after(()=>browser.close());t.diagnostic(`Firefox ${browser.version()}`);
    const page=await browser.newPage({viewport:{width:1440,height:1100}});page.setDefaultTimeout(20000);
    const errors=[];page.on("pageerror",error=>errors.push(error.message));const origin=`http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);await page.waitForFunction(()=>typeof Editor!=="undefined"&&Editor.world?.maps.length);
    assert.equal(await page.evaluate(async()=>Editor.loadWorldFile(new File([await(await fetch("examples/entity-lookups.tqworld")).blob()],"entity-lookups.tqworld"))),true);
    const preview={
        evaluate:callback=>page.locator("#testPreviewFrame").evaluate((element,source)=>element.contentWindow.eval(`(${source})()`),callback.toString()),
        wait:()=>page.waitForFunction(()=>{try{return Boolean(document.getElementById("testPreviewFrame").contentWindow.TardQuestWorldRuntime?.map?.entities.some(e=>e.placementId==="observer"));}catch{return false;}}),
    };
    const exercise=async host=>{
        const result=await host.evaluate(()=>{
            menu.closeAll();MapEntityRealtimeMovementHandler.stop();
            const session=TardQuestWorldRuntime,map=session.map,bridge=session.scriptBridge;
            const observer=map.entities.find(e=>e.placementId==="observer");
            const names=()=>{const v=bridge.inspectEntity(map.id,"observer").variables;return[v.directName,v.absoluteName,v.routeName,v.visibleName,v.farthestName];};
            const fresh=names().every(value=>value===undefined),memory=JSON.stringify(observer.knowledge.snapshot()),tick=session.gameplayClock.tick;
            observer.onTouch(map,session.player);
            const first=names(),pure=JSON.stringify(observer.knowledge.snapshot())===memory;
            const save=session.captureGameState();
            observer.knowledge.observe({source:"contact",x:4,y:7,blocked:false});
            bridge.restoreGameplayState(save.bridge);
            const restored=JSON.stringify(observer.knowledge.snapshot())===memory;
            observer.onTouch(map,session.player);
            return{fresh,first,second:names(),pure,restored,unknown:observer.knowledge.cells[7*map.width+4],clockDelta:session.gameplayClock.tick-tick};
        });
        const expected=["knownDirect","unknownNear","knownPath","visibleFar","knownDirect"];
        assert.deepEqual(result,{fresh:true,first:expected,second:expected,pure:true,restored:true,unknown:0,clockDelta:0});
    };
    await page.locator('label[for="tabTest"]').click();await preview.wait();
    await t.test("editor Test selects by knowledge, geometry, route and sight",()=>exercise(preview));
    await page.locator('label[for="tabMap"]').click();
    await page.waitForFunction(()=>document.getElementById("testPreviewFrame").contentWindow.location.href==="about:blank");
    await page.locator('label[for="tabTest"]').click();await preview.wait();
    await t.test("fresh Test starts with authored knowledge and no old query state",()=>exercise(preview));
    await page.goto(`${origin}/game.html?world=examples/entity-lookups.tqworld`);
    await page.waitForFunction(()=>typeof TardQuestStandaloneRuntime?.start==="function");await page.locator("#startGameBtn").click();
    await page.waitForFunction(()=>TardQuestWorldRuntime?.map?.entities.some(e=>e.placementId==="observer"));
    await t.test("standalone package produces the same choices and save behavior",()=>exercise(page));
    assert.deepEqual(errors,[]);
});
