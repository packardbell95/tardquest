"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");
const test=require("node:test"),assert=require("node:assert/strict");
const http=require("node:http"),fs=require("node:fs/promises"),path=require("node:path");
let firefox;try{({firefox}=require("playwright"));}catch{}
test("Firefox: Sigil ownership, visit state, full saves, combat settlement and standalone parity",{timeout:120000,skip:!firefox},async t=>{
    const root=path.resolve(__dirname,"../../..");
    const server=http.createServer(async(req,res)=>{
        const file=path.resolve(root,`.${new URL(req.url,"http://localhost").pathname}`);
        if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
        try{res.setHeader("Content-Type",{".js":"text/javascript",".html":"text/html",".css":"text/css"}[path.extname(file)]??"application/octet-stream");res.end(await fs.readFile(file));}catch{res.writeHead(404).end();}
    });
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    t.after(()=>{server.closeAllConnections();return new Promise(resolve=>server.close(resolve));});
    const browser=await firefox.launch({headless:true,firefoxUserPrefs:{"media.autoplay.default":0,"media.autoplay.blocking_policy":0}});
    t.after(()=>browser.close());t.diagnostic(`Firefox ${browser.version()}`);
    const page=await browser.newPage({viewport:{width:1440,height:1100}});page.setDefaultTimeout(20000);
    const errors=[];page.on("pageerror",error=>errors.push(error.message));
    const origin=`http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);await page.waitForFunction(()=>typeof Editor!=="undefined"&&Editor.world?.maps.length);
    await page.evaluate(async()=>{
        const opened=await TardQuestWorldPackage.open(await(await fetch("examples/spawned-entity-lifecycle.tqworld")).blob());
        if(!World.fromData(opened.worldData))throw new Error("Invalid Sigil laboratory");opened.assetStore.close();
        Editor.currentMapId=World.maps[0].id;Editor.currentRegionId=World.maps[0].regionId;Editor.updateMapSelectionControls();
        Editor.definitionEditing.type="entity";Editor.selectDefinition("vampire");
    });
    await page.locator('label[for="tabDefinitions"]').click();
    assert.equal(await page.locator("#entitySpawnLifetime").inputValue(),"visit");
    await page.locator("#entitySpawnLifetime").selectOption("session");assert.equal(await page.evaluate(()=>World.getEntityDefinition("vampire").spawnLifetime),"session");
    await page.locator("#entitySpawnLifetime").selectOption("visit");
    await page.evaluate(()=>Editor.selectDefinition("sigil"));assert.equal(await page.locator("#definitionSource_childEnded").count(),1);
    assert.equal(await page.evaluate(async()=>{
        const opened=await TardQuestWorldPackage.open(await TardQuestWorldPackage.create(World.toData()));
        const value=opened.worldData.entityDefinitions.vampire.spawnLifetime;opened.assetStore.close();return value;
    }),"visit");
    await page.locator('label[for="tabMap"]').click();
    await page.evaluate(()=>{Editor.mapSelection.entityPlacementId="sigil_west";Editor.updateMapEntityInspector();});
    await selectScriptSection(page, "#entitySource_childEnded");
    await page.locator("#entitySource_childEnded").fill("set overrideSeen to true");
    assert.equal(await page.evaluate(()=>Editor.getCurrentMap().getEntityPlacement("sigil_west").scripts.events.childEnded.source),"set overrideSeen to true");
    await selectScriptSection(page, "#entitySource_childEnded");
    await page.locator("#entitySource_childEnded").fill("");
    const exercise=async host=>{
        const result=await host.evaluate(async()=>{
            menu.closeAll();MapEntityRealtimeMovementHandler.stop();battleTransitionAnimationsEnabled=false;
            const session=TardQuestWorldRuntime,bridge=session.scriptBridge;
            const entity=id=>session.map.entities.find(e=>e.placementId===id);
            const fire=(id,name)=>{const e=entity(id);return bridge.dispatch(e.scriptOwner,e,name,session.map,session.player);};
            const visit=id=>bridge.inspectVisit(id).variables;
            const child=id=>session.map.entities.find(e=>e.runtimeEntityId&&bridge.entitySpawnerId(e)===id);
            const tick=session.gameplayClock.tick,visitId=bridge.currentVisit.id;
            const allowances=[child("sigil_west").resolveMovementAllowance(session.map)];
            fire("sigil_west","touch");for(let n=0;n<3;n++)fire("sigil_west","act");allowances.push(child("sigil_west").resolveMovementAllowance(session.map));
            fire("sigil_west","touch");const save=session.captureGameState();
            for(let n=0;n<3;n++)fire("sigil_west","act");allowances.push(child("sigil_west").resolveMovementAllowance(session.map));
            await session.restoreGameState(save);menu.closeAll();
            const restored={sameVisit:bridge.currentVisit.id===visitId,count:visit("sigil_west").defeats,countdown:visit("sigil_west").countdown,east:visit("sigil_east").defeats};
            fire("sigil_east","touch");const restoredChildResolved=visit("sigil_east").defeats===1;
            await session.teleport({mapName:"Quiet room",x:4,y:5,direction:0});
            const cleanExit=bridge.exportGameplayState().runtimeEntities.length===0;
            await session.teleport({mapName:"Two Sigils",x:7,y:10,direction:0});
            const fresh={newVisit:bridge.currentVisit.id!==visitId,west:visit("sigil_west").defeats,east:visit("sigil_east").defeats,steps:child("sigil_west").resolveMovementAllowance(session.map)};
            // Exercise the real game wiring: battle settlement invokes
            // game.html's onEntityDefeat callback and then normal completion.
            const opponent=child("sigil_west");BattleSystem.startEncounter(session.player,opponent);opponent.damageParty(1000);
            BattleSystem.settleBattleEntity(opponent);await BattleSystem.endEncounter("player won");
            const combat={west:visit("sigil_west").defeats,east:visit("sigil_east").defeats,dead:!opponent.isAlive};
            return{allowances,restored,restoredChildResolved,cleanExit,fresh,combat,clockDelta:session.gameplayClock.tick-tick};
        });
        assert.deepEqual(result,{allowances:[1,2,3],restored:{sameVisit:true,count:2,countdown:2,east:0},restoredChildResolved:true,cleanExit:true,
            fresh:{newVisit:true,west:0,east:0,steps:1},combat:{west:1,east:0,dead:true},clockDelta:0});
    };
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(()=>{try{return document.getElementById("testPreviewFrame").contentWindow.eval('Boolean(window.TardQuestWorldRuntime?.map?.entities.some(e=>e.placementId==="sigil_west"))');}catch{return false;}});
    const preview={evaluate:callback=>page.locator("#testPreviewFrame").evaluate((element,source)=>element.contentWindow.eval(`(${source})()`),callback.toString())};
    await t.test("editor Test uses visit-owned counters and actual combat defeat",()=>exercise(preview));
    await page.goto(`${origin}/game.html?world=examples/spawned-entity-lifecycle.tqworld`);
    await page.waitForFunction(()=>typeof TardQuestStandaloneRuntime?.start==="function");await page.locator("#startGameBtn").click();
    await page.waitForFunction(()=>TardQuestWorldRuntime?.map?.entities.some(e=>e.placementId==="sigil_west"));
    await t.test("packaged standalone World preserves the same lifecycle",()=>exercise(page));assert.deepEqual(errors,[]);
});
