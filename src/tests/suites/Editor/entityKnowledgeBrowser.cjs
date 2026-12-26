"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs/promises"), path = require("node:path");
let firefox; try { ({firefox} = require("playwright")); } catch {}
test("Firefox: knowledge authoring, Test belief sidebar, save and standalone laboratory", {timeout:120000,skip:!firefox}, async t => {
    const root = path.resolve(__dirname,"../../..");
    const server = http.createServer(async (req,res)=>{
        const file = path.resolve(root,`.${new URL(req.url,"http://localhost").pathname}`);
        if (!file.startsWith(root+path.sep)) return res.writeHead(403).end();
        try {res.setHeader("Content-Type",{".js":"text/javascript",".html":"text/html",".css":"text/css"}[path.extname(file)]??"application/octet-stream");res.end(await fs.readFile(file));}
        catch {res.writeHead(404).end();}
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
    const browser = await firefox.launch({headless:true,firefoxUserPrefs:{"media.autoplay.default":0,"media.autoplay.blocking_policy":0}});t.after(()=>browser.close());t.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({viewport:{width:1440,height:1100}});page.setDefaultTimeout(20000);
    const errors = [];page.on("pageerror",error=>errors.push(error.message));
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(()=>typeof Editor !== "undefined" && Editor.world?.maps.length);
    await page.evaluate(async()=>{
        const opened = await TardQuestWorldPackage.open(await (await fetch("examples/movement-knowledge.tqworld")).blob());
        if (!World.fromData(opened.worldData)) throw new Error("Invalid knowledge lab");opened.assetStore.close();
        Editor.currentMapId=World.maps[0].id;Editor.currentRegionId=World.maps[0].regionId;
        Editor.updateMapSelectionControls();Editor.definitionEditing.type="entity";Editor.selectDefinition("blind");
    });
    await page.locator('label[for="tabDefinitions"]').click();
    await page.locator("#entityStartingKnowledge").selectOption("local");
    await page.locator("#entityKnowledgeRadius").fill("3");await page.locator("#entityKnowledgeRadius").dispatchEvent("change");
    assert.equal(await page.evaluate(()=>World.getEntityDefinition("blind").startingKnowledge.radius),3);
    await page.locator("#entityStartingKnowledge").selectOption("authored");
    await page.locator("#entityKnowledgeCells").fill('[{"x":3,"y":2,"blocked":true}]');await page.locator("#entityKnowledgeCells").dispatchEvent("change");
    assert.equal(await page.evaluate(()=>World.getEntityDefinition("blind").startingKnowledge.cells[0].blocked),true);
    await page.locator("#entityStartingKnowledge").selectOption("none");
    await page.locator("#entityUnknownTerrain").selectOption("attempt");
    assert.equal(await page.evaluate(()=>World.getEntityDefinition("blind").startingKnowledge.unknown),"attempt");
    await page.locator("#entityStartingKnowledge").selectOption("snapshot");await page.locator("#entityUnknownTerrain").selectOption("avoid");
    assert.equal(await page.evaluate(async()=>{
        const blob=await TardQuestWorldPackage.create(World.toData()), opened=await TardQuestWorldPackage.open(blob);
        const mode=opened.worldData.entityDefinitions.blind.startingKnowledge.mode;opened.assetStore.close();return mode;
    }),"snapshot");
    const exercise = async host => {
        const result = await host.evaluate(()=>{
            menu.closeAll();MapEntityRealtimeMovementHandler.stop();
            const session=TardQuestWorldRuntime,map=session.map,bridge=session.scriptBridge;
            const blind=map.entities.find(e=>e.placementId==="blind"), sighted=map.entities.find(e=>e.placementId==="sighted");
            const get=(e,x,y)=>e.knowledge.cells[y*map.width+x];
            const before={blind:get(blind,5,2),sighted:get(sighted,5,6)}, tick=session.gameplayClock.tick;
            const results=[];for(let n=0;n<8;n++)results.push(...map.moveEntities());
            const state=bridge.exportGameplayState(), snapshot=JSON.stringify(blind.knowledge.snapshot());
            blind.knowledge.observe({source:"contact",x:12,y:2,blocked:true});bridge.restoreGameplayState(state);
            return {before, blindContacts:results.filter(r=>r.actorId==="blind"&&r.obstruction==="terrain"&&r.knowledgeChanged).length,
                sightedContacts:results.filter(r=>r.actorId==="sighted"&&r.obstruction==="terrain").length,
                blindOldWall:get(blind,9,2), sightedOpen:get(sighted,9,6), restored:JSON.stringify(blind.knowledge.snapshot())===snapshot,
                clockDelta:session.gameplayClock.tick-tick};
        });
        assert.deepEqual(result,{before:{blind:1,sighted:2},blindContacts:1,sightedContacts:0,blindOldWall:2,sightedOpen:1,restored:true,clockDelta:0});
    };
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(()=>{try{return document.getElementById("testPreviewFrame").contentWindow.eval('Boolean(window.TardQuestWorldRuntime?.map?.entities.some(e=>e.placementId==="blind"))');}catch{return false;}});
    const preview={evaluate:callback=>page.locator("#testPreviewFrame").evaluate((element,source)=>element.contentWindow.eval(`(${source})()`),callback.toString())};
    await exercise(preview);
    await page.waitForFunction(()=>document.querySelector(
        '#knowledgeDebugInfo [data-diagnostic="revision"] dd')?.textContent !== "—" &&
        !document.getElementById("knowledgeDebugInfo").hidden);
    assert.equal(await page.locator("#knowledgeDebugEntity option").count(),2);
    assert.ok(await page.locator("#knowledgeDebugCanvas").evaluate(canvas=>canvas.width)>0);
    assert.equal(await preview.evaluate(()=>document.getElementById("entityKnowledgeDebug")),null);
    await page.locator("#knowledgeDebugEntity").selectOption("sighted");
    await page.waitForFunction(()=>Editor.testPreview.knowledgeSnapshot?.selectedId === "sighted");
    await page.locator('label[for="tabMap"]').click();
    await page.waitForFunction(()=>document.getElementById("testPreviewFrame").contentWindow.location.href === "about:blank");
    assert.equal(await page.evaluate(()=>Editor.testPreview.isRunning),false);
    await page.goto(`${origin}/game.html?world=examples/movement-knowledge.tqworld`);
    await page.waitForFunction(()=>typeof TardQuestStandaloneRuntime?.start==="function");await page.locator("#startGameBtn").click();
    await page.waitForFunction(()=>TardQuestWorldRuntime?.map?.entities.some(e=>e.placementId==="blind"));
    await exercise(page);
    assert.equal(await page.locator("#entityKnowledgeDebug").count(),0);
    assert.equal(await page.evaluate(()=>typeof EditorPreviewBridge.knowledgeDebug),"undefined");
    assert.deepEqual(errors,[]);
});
