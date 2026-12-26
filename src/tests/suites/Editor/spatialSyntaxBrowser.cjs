"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), http = require("node:http");
const fs = require("node:fs/promises"), path = require("node:path");
let firefox; try { ({firefox} = require("playwright")); } catch {}

test("Firefox: natural spatial commands preserve runtime effects and full saves", {timeout:120000,skip:!firefox}, async t => {
    const root = path.resolve(__dirname,"../../..");
    const server = http.createServer(async (req,res) => {
        const file = path.resolve(root,`.${new URL(req.url,"http://localhost").pathname}`);
        if (!file.startsWith(root+path.sep)) return res.writeHead(403).end();
        try {
            res.setHeader("Content-Type",{".js":"text/javascript",".html":"text/html",".css":"text/css"}[path.extname(file)]??"application/octet-stream");
            res.end(await fs.readFile(file));
        } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
    const browser = await firefox.launch({headless:true,firefoxUserPrefs:{"media.autoplay.default":0,"media.autoplay.blocking_policy":0}});
    t.after(()=>browser.close());t.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({viewport:{width:1440,height:1100}});page.setDefaultTimeout(20000);
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    const origin=`http://127.0.0.1:${server.address().port}`;
    const exercise=async host=>{
        const result=await host.evaluate(async()=>{
            menu.closeAll();MapEntityRealtimeMovementHandler.stop();
            const session=TardQuestWorldRuntime,bridge=session.scriptBridge;
            const owner=()=>session.map.entities.find(entity=>entity.placementId==="namer");
            const run=source=>{
                const entity=owner(),original=entity.scriptProgram;
                entity.scriptProgram=BAStard.compile({handlers:{check:source}});
                try{return bridge.dispatch(entity.scriptOwner,entity,"check",session.map,session.player);}
                finally{entity.scriptProgram=original;}
            };
            const invocation=run(`set cell particle density at 2 3 to 0.35 into changed
face toward cell 12 5 into faced
spawn entity "courier" at cell 2 3 facing south with script id "helper" into courier
spawn entity "courier" at cell 2 4 facing west with script id "helper" into duplicate
set owned to spawner of courier is entity
start moving courier toward cell 4 3 every 16 milliseconds within 2000 milliseconds into walking
wait for task walking into outcome
wait for event "never" within 32 milliseconds into timedOut`);
            const suspended=invocation.suspended;await invocation.completion;
            const vars=bridge.inspectEntity(session.map.id,"namer").variables;
            const child=session.map.entities.find(entity=>entity.runtimeEntityId);
            const id=child.runtimeEntityId,ordinal=bridge.inspectRuntimeEntity(id).creationOrder;
            const before={changed:vars.changed,faced:vars.faced,duplicate:vars.duplicate,owned:vars.owned,
                outcome:vars.outcome,timedOut:vars.timedOut,density:session.map.getCell(2,3).atmosphericParticles.density,
                x:child.x,y:child.y,facing:owner().direction,count:session.map.entities.filter(entity=>entity.runtimeEntityId).length};
            const saved=session.captureGameState();
            run('set cell particle density at 2 3 to 0 set script id of courier to "other"');
            await session.restoreGameState(saved);menu.closeAll();MapEntityRealtimeMovementHandler.stop();
            return {suspended,before,restoredDensity:session.map.getCell(2,3).atmosphericParticles.density,
                restoredName:run('return @helper is courier and @other is false').value,
                stable:bridge.inspectRuntimeEntity(id).creationOrder===ordinal,ticks:session.gameplayClock.tick,
                tasks:bridge.sequences.active};
        });
        assert.deepEqual(result,{suspended:true,before:{changed:true,faced:true,duplicate:false,owned:true,outcome:"arrived",timedOut:"failed",
            density:0.35,x:4,y:3,facing:1,count:1},restoredDensity:0.35,restoredName:true,stable:true,ticks:0,tasks:false});
    };
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(()=>typeof Editor!=="undefined"&&Editor.world?.maps.length);
    assert.equal(await page.evaluate(async()=>Editor.loadWorldFile(new File([await(await fetch("examples/entity-identities.tqworld")).blob()],"entity-identities.tqworld"))),true);
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(()=>{try{return document.getElementById("testPreviewFrame").contentWindow.TardQuestWorldRuntime?.map?.entities.some(entity=>entity.placementId==="namer");}catch{return false;}});
    const preview={evaluate:callback=>page.locator("#testPreviewFrame").evaluate((element,source)=>element.contentWindow.eval(`(${source})()`),callback.toString())};
    await t.test("editor Test executes effects, owned waits and save restoration",()=>exercise(preview));
    await page.goto(`${origin}/game.html?world=examples/entity-identities.tqworld`);
    await page.waitForFunction(()=>typeof TardQuestStandaloneRuntime?.start==="function");await page.locator("#startGameBtn").click();
    await page.waitForFunction(()=>TardQuestWorldRuntime?.map?.entities.some(entity=>entity.placementId==="namer"));
    await t.test("standalone executes the same grammar and effects",()=>exercise(page));
    assert.deepEqual(errors,[]);
});
