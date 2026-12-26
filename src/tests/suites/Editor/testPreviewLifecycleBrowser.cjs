"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs/promises"), path = require("node:path");
let firefox; try { ({ firefox } = require("playwright")); } catch {}

test("Firefox: fresh Test sessions isolate gameplay, authoring and delayed messages", {
    timeout: 120000, skip: !firefox,
}, async t => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (req, res) => {
        const file = path.resolve(root, `.${new URL(req.url, "http://localhost").pathname}`);
        if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
        try {
            res.setHeader("Content-Type", { ".js": "text/javascript", ".html": "text/html", ".css": "text/css" }[path.extname(file)] ?? "application/octet-stream");
            res.end(await fs.readFile(file));
        } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const browser = await firefox.launch({ headless: true }); t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.informationArchitecture.initialized);
    await page.evaluate(() => {
        World.clear();
        const region = World.createRegion("Lifecycle"), map = World.createMap(region.id, "Unsaved hall", 15, 11);
        map.setEntrance(2, 8, 1);
        World.setPartyMemberDefinition({ id: "hero", name: "Tester", baseStats: { maxHp: 100 }, traits: { isPlayerCharacter: true } });
        World.playerPartyMemberDefinitionId = "hero";
        World.setStatusEffectDefinition({ id: "temporary", duration: { timeUnits: 3 } });
        World.setEntityDefinition({ id: "child", name: "Temporary child" });
        World.setEntityDefinition({ id: "ball", name: "Boulding Ball", movementAllowance: 1,
            realtimeMovement: { intervalMs: 60000 }, startingKnowledge: { mode: "snapshot", unknown: "attempt" },
            scripts: { events: {
                movePlan: { source: 'set nextX to x set nextY to y if direction is 0 then decrement nextY by 1 end if direction is 1 then increment nextX by 1 end if direction is 2 then increment nextY by 1 end if direction is 3 then decrement nextX by 1 end return cell at nextX nextY' },
                touch: { source: "increment children by 1 spawn entity \"child\" at cell 10 6 facing north into child print \"temporary output\"" },
                afterMove: { source: 'increment steps by 1' },
            } } });
        map.addEntityPlacement("ball", 6, 4, { id: "ball", direction: 1 });
        Editor.currentMapId = map.id; Editor.currentRegionId = region.id;
        Editor.updateMapSelectionControls();
        window.authoredBeforeTest = JSON.stringify(Editor.getAuthoredWorldData());
    });
    const preview = callback => page.locator("#testPreviewFrame").evaluate(
        (element, source) => element.contentWindow.eval(`(${source})()`), callback.toString());
    const enter = async () => {
        await page.locator('label[for="tabTest"]').click();
        await page.waitForFunction(() => Editor.testPreview.isReady);
        await preview(() => { menu.closeAll(); MapEntityRealtimeMovementHandler.stop(); });
    };
    const leave = async () => {
        await page.evaluate(() => Editor.openEditorDestination("tabMap"));
        await page.waitForFunction(() => document.getElementById("testPreviewFrame").contentWindow.location.href === "about:blank");
        assert.equal(await page.evaluate(() => Editor.testPreview.isRunning), false);
    };
    const state = () => preview(() => {
        const s = TardQuestWorldRuntime, ball = s.map.entities.find(e => e.placementId === "ball");
        return { position: [s.player.x, s.player.y, s.player.direction], hp: s.player.leader.stats.core.hp,
            statuses: s.player.leader.statusEffects, inventory: s.player.inventory.contents,
            clock: s.gameplayClock.snapshot(), terrain: s.map.getCell(12, 9).type,
            explored: s.map.getCell(12, 9).isExplored, knowledge: ball.knowledge.snapshot(),
            ball: [ball.x, ball.y, ball.direction], variables: s.scriptBridge.inspectEntity(s.map.id, "ball").variables,
            children: s.map.entities.filter(e => e.runtimeEntityId).length,
            locks: GameControl.inputLocks.inspect().length,
            tasks: s.scriptBridge.sequences.inspect().length,
            budget: ball._movementTurnDebug?.remaining ?? 0 };
    });
    await enter();
    assert.equal(await page.locator("#resetTestPreview").count(), 0);
    const baseline = await state();
    assert.deepEqual(baseline.position, [2, 8, 1]);
    assert.equal(baseline.clock.tick, 0);
    assert.deepEqual(baseline.ball, [6, 4, 1]);
    await preview(() => {
        const s = TardQuestWorldRuntime, ball = s.map.entities.find(e => e.placementId === "ball");
        s.map.moveRealtimeEntities([ball]);
    });
    assert.deepEqual((await state()).ball, [7, 4, 1], "authored East determines first move");
    await preview(() => {
        const s = TardQuestWorldRuntime, ball = s.map.entities.find(e => e.placementId === "ball");
        s.player.x = 4; s.player.y = 7; s.player.direction = 3;
        s.player.leader.damage(17); s.statusEffects.apply(s.player.leader, "temporary");
        s.player.inventory.contents.bitcoins = 987;
        s.map.setCell(12, 9, "wall"); s.map.getCell(12, 9).isExplored = true;
        ball.knowledge.observe({ source: "contact", x: 12, y: 9, blocked: true });
        ball.onTouch(s.map, s.player); ball.direction = 2;
        s.gameplayClock.advance("wait");
        window.parent.retiredLifecycle = { session: s, handler: MapEntityRealtimeMovementHandler };
    });
    const changed = await state();
    assert.equal(changed.children, 1); assert.equal(changed.hp, 83);
    assert.equal(changed.clock.tick, 1); assert.equal(changed.statuses.length, 1);
    const session = await page.evaluate(() => Editor.testPreview.sessionId);
    await page.locator('label[for="tabTest"]').click();
    await page.locator("#clearScriptPreviewOutput").click();
    await page.evaluate(() => Editor.synchronizeEditorMusic());
    assert.equal(await page.evaluate(() => Editor.testPreview.sessionId), session);
    assert.deepEqual(await state(), changed, "active tab clicks, Clear and music updates keep gameplay");
    assert.equal(await page.locator("#scriptPreviewOutput").textContent(), "");
    assert.equal(await page.evaluate(() => JSON.stringify(Editor.getAuthoredWorldData()) === authoredBeforeTest), true);
    await leave(); await enter();
    assert.deepEqual(await state(), baseline, "every gameplay mutation resets on entry");
    assert.equal(await page.evaluate(() => retiredLifecycle.session.gameplayClock.tick), 1, "exit creates no logical tick");
    assert.equal(await page.evaluate(() => retiredLifecycle.handler._timerId), null);
    await leave();
    await page.evaluate(() => { Editor.getCurrentMap().getEntityPlacement("ball").direction = 2; });
    await enter();
    assert.deepEqual((await state()).ball, [6, 4, 2]);
    await preview(() => { const s = TardQuestWorldRuntime; s.map.moveRealtimeEntities([s.map.entities.find(e => e.placementId === "ball")]); });
    assert.deepEqual((await state()).ball, [6, 5, 2], "new authored facing determines first move");
    await leave();

    // Hold the first document response until after a second entry has started.
    let unblock, firstRequested;
    const blocked = new Promise(resolve => { unblock = resolve; });
    const requested = new Promise(resolve => { firstRequested = resolve; });
    let first = true;
    await page.route("**/game.html?*", async route => {
        if (first) { first = false; firstRequested(); await blocked; }
        await route.continue().catch(() => {});
    });
    await page.locator('label[for="tabTest"]').click(); await requested;
    const old = await page.evaluate(() => Editor.testPreview.sessionId);
    await page.evaluate(() => { Editor.openEditorDestination("tabMap"); Editor.openEditorDestination("tabTest"); });
    const current = await page.evaluate(() => Editor.testPreview.sessionId);
    assert.notEqual(current, old);
    await page.evaluate(old => {
        const frame = document.getElementById("testPreviewFrame");
        for (const type of ["ready", "world-applied", "error", "script-output",
        "preview-state", "knowledge-snapshot"]) {
            Editor.handleTestPreviewMessage({ source: frame.contentWindow, origin: location.origin,
                data: EditorPreviewProtocol.createMessage(type, { message: "STALE", mapName: "STALE" }, null, old) });
        }
    }, old);
    unblock();
    await page.waitForFunction(() => Editor.testPreview.isReady);
    assert.equal(await page.evaluate(() => Editor.testPreview.sessionId), current);
    assert.doesNotMatch(await page.locator("#testPreviewStatus").textContent(), /STALE/);
    assert.doesNotMatch(await page.locator("#scriptPreviewOutput").textContent(), /STALE/);
    await page.unroute("**/game.html?*"); await leave();

    await page.evaluate(() => {
        window.originalAuthoredData = Editor.getAuthoredWorldData;
        Editor.getAuthoredWorldData = () => ({ ...originalAuthoredData.call(Editor), maps: [] });
    });
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(() => Editor.testPreview.statusMessage.startsWith("Preview failed:"));
    assert.match(await page.locator("#knowledgeDebugStatus").textContent(), /Preview failed:/);
    assert.equal((await page.locator("#editorStatusPosition").textContent()).trim(), "");
    assert.equal(await page.locator("#testPreviewFrame").isHidden(), true);
    assert.equal(await page.evaluate(() => Editor.testPreview.isRunning), false);
    await leave();
    await page.evaluate(() => { Editor.getAuthoredWorldData = originalAuthoredData; });
    await enter(); assert.deepEqual((await state()).ball, [6, 4, 2]);
    await leave();
    await page.evaluate(() => {
        Editor.getAuthoredWorldData = () => ({ ...originalAuthoredData.call(Editor),
            musicDefinitions: { missing: { id: "missing", name: "Missing", src: "blob:unresolved-preview-asset" } } });
    });
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(() => Editor.testPreview.statusMessage.includes("could not resolve"));
    assert.equal(await page.locator("#testPreviewFrame").getAttribute("src"), "about:blank");
    await leave();
    await page.evaluate(() => { Editor.getAuthoredWorldData = originalAuthoredData; });
    assert.equal(await page.evaluate(async () => Editor.loadWorldFile(new File([
        await (await fetch("examples/scripted-sequences.tqworld")).blob(),
    ], "scripted-sequences.tqworld"))), true);
    assert.equal(await page.evaluate(() => Editor.testPreview.isRunning), false);
    assert.equal(await page.locator("#testPreviewFrame").getAttribute("src"), "about:blank");
    await enter();
    assert.equal(await preview(() => TardQuestWorldRuntime.map.entities.some(e => e.placementId === "director")), true);
    const beforeLoad = await page.evaluate(() => Editor.testPreview.sessionId);
    assert.equal(await page.evaluate(async () => Editor.loadWorldFile(new File([
        await (await fetch("examples/scripted-sequences.tqworld")).blob(),
    ], "scripted-sequences.tqworld"))), true);
    await page.waitForFunction(() => Editor.testPreview.isReady);
    assert.notEqual(await page.evaluate(() => Editor.testPreview.sessionId), beforeLoad,
        "loading a World in Test replaces the active session");
    await leave();
    assert.deepEqual(errors, []);
});
