"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), http = require("node:http");
const fs = require("node:fs/promises"), path = require("node:path");
let firefox; try {({firefox} = require("playwright"));} catch {}

test("Firefox: neutral timing authoring, instance overrides, independent pacing, save and standalone parity", {timeout: 120000, skip: !firefox}, async t => {
    const root = path.resolve(__dirname, "../../.."); let packaged;
    const server = http.createServer(async (req, res) => {
        const pathname = new URL(req.url, "http://localhost").pathname;
        if (pathname === "/realtime.tqworld") return res.end(packaged);
        const file = path.resolve(root, `.${pathname}`);
        if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
        try {
            res.setHeader("Content-Type", {".js": "text/javascript", ".html": "text/html", ".css": "text/css"}[path.extname(file)] ?? "application/octet-stream");
            res.end(await fs.readFile(file));
        } catch {res.writeHead(404).end();}
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => {server.closeAllConnections(); return new Promise(resolve => server.close(resolve));});
    const browser = await firefox.launch({headless: true, firefoxUserPrefs: {"media.autoplay.default": 0, "media.autoplay.blocking_policy": 0}});
    t.after(() => browser.close()); t.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({viewport: {width: 1440, height: 1100}}); page.setDefaultTimeout(20000);
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`); await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.world?.maps.length);
    await page.evaluate(() => {
        World.clear(); const region = World.createRegion("Timing"), map = World.createMap(region.id, "Courier hall", 19, 11);
        map.setEntrance(2, 8, 1);
        World.setPartyMemberDefinition({id: "hero", name: "Observer", baseStats: {maxHp: 100}, traits: {isPlayerCharacter: true}});
        World.playerPartyMemberDefinitionId = "hero";
        World.setPartyMemberDefinition({
            id: "foe", name: "Hostile courier", baseStats: { maxHp: 100 },
        });
        World.setEntityDefinition({id: "courier", name: "Courier", movementAllowance: 1, scripts: {events: {
            movePlan: {source: 'return cell at 17 y'}, afterMove: {source: 'increment steps by 1'},
        }}});
        for (const [id, y] of [["fast", 2], ["override", 4]]) {
            map.addEntityPlacement("courier", 2, y, {
                id, direction: 1,
                party: id === "fast" ? [{ id: "foe", definitionId: "foe" }]
                    : [],
            });
        }
        World.setEntityDefinition({id: "slow", name: "Slow runner", realtimeMovement: {intervalMs: 750}, scripts: {events: {
            movePlan: {source: 'return cell at 17 6'}, afterMove: {source: 'increment steps by 1'},
        }}});
        map.addEntityPlacement("slow", 2, 6, {id: "slow", direction: 1});
        World.setEntityDefinition({id: "stationary", name: "Missing plan", realtimeMovement: {intervalMs: 100}});
        map.addEntityPlacement("stationary", 1, 8, {id: "stationary", direction: 1});
        Editor.currentMapId = map.id; Editor.currentRegionId = region.id; Editor.updateMapSelectionControls();
        Editor.definitionEditing.type = "entity"; Editor.selectDefinition("courier");
    });
    await page.locator('label[for="tabDefinitions"]').click();
    assert.equal(await page.locator("#entityMovementTiming").inputValue(), "turn");
    assert.equal(await page.locator("#entityMovementInterval").count(), 0);
    await page.locator("#entityMovementTiming").selectOption("realtime");
    assert.equal(await page.locator("#entityMovementInterval").inputValue(), "500");
    await page.locator("#entityMovementInterval").fill("250"); await page.locator("#entityMovementInterval").dispatchEvent("change");
    await page.evaluate(() => Editor.selectDefinition("stationary"));
    assert.match(await page.locator("#definitionScriptDiagnostics").textContent(), /no Move Plan script/);
    await page.locator('label[for="tabMap"]').click();
    await page.evaluate(() => {Editor.mapSelection.entityPlacementId = "override"; Editor.mapSelection.x = 2; Editor.mapSelection.y = 4; Editor.updateMapEntityInspector();});
    await page.locator("#mapEntityMovement").evaluate(element => {
        element.open = true;
    });
    await page.locator("#mapEntityMovementTiming").selectOption("realtime");
    await page.locator("#mapEntityMovementInterval").fill("100");
    await page.locator("#mapEntityMovementInterval").dispatchEvent("change");
    assert.deepEqual(await page.evaluate(() => ({definition: World.getEntityDefinition("courier").realtimeMovement,
        override: Editor.getCurrentMap().getEntityPlacement("override").properties.realtimeMovement})), {definition: {intervalMs: 250}, override: {intervalMs: 100}});
    await page.locator("#mapEntityMovementTiming").selectOption("inherit");
    assert.equal(await page.evaluate(() => Editor.getCurrentMap()
        .getEntityPlacement("override").properties.realtimeMovement),
        undefined);
    assert.match(await page.locator("#mapEntityMovementInterval")
        .getAttribute("placeholder"), /Definition.*250/);
    await page.locator("#mapEntityMovementTiming").selectOption("turn");
    assert.equal(await page.evaluate(() => Editor.getCurrentMap()
        .getEntityPlacement("override").properties.movementTiming), "turn");
    await page.locator("#mapEntityMovementTiming").selectOption("realtime");
    await page.locator("#mapEntityMovementInterval").fill("100");
    await page.locator("#mapEntityMovementInterval").dispatchEvent("change");
    packaged = Buffer.from(await page.evaluate(async () => {
        let blob; const original = Editor.downloadWorldFile;
        try {Editor.downloadWorldFile = value => {blob = value;}; await Editor.saveWorldFile(true);} finally {Editor.downloadWorldFile = original;}
        return [...new Uint8Array(await blob.arrayBuffer())];
    }));
    async function exercise(host) {
        const result = await host.evaluate(async () => {
            menu.closeAll(); const session = TardQuestWorldRuntime, map = session.map, h = MapEntityRealtimeMovementHandler;
            h.stop();
            // Loading and scrolling the preview may already have allowed real
            // intervals to run. Measure only this manually driven interval and
            // leave enough route for every actor to complete its expected steps.
            const ids = ["fast", "override", "slow"];
            const baseline = Object.fromEntries(ids.map(id => [id, session.scriptBridge.inspectEntity(map.id, id).variables.steps ?? 0]));
            for (const entity of map.entities) if (ids.includes(entity.placementId)) entity.x = 2;
            let now = 0; h.now = () => now; h.start(map);
            const release = GameControl.acquireInputLock("timing acceptance");
            const fast = map.entities.find(e => e.placementId === "fast"), slow = map.entities.find(e => e.placementId === "slow");
            const stationary = map.entities.find(e => e.placementId === "stationary"); const tick = session.gameplayClock.tick;
            for (now = 25; now <= 750; now += 25) h._tick();
            now = 750;
            const steps = Object.fromEntries(ids.map(id => [id, session.scriptBridge.inspectEntity(map.id, id).variables.steps - baseline[id]]));
            const slowPose = SceneRenderer.entityPoseOverrides.get(slow.id);
            now = 800; h._tick(); const independentPose = SceneRenderer.entityPoseOverrides.get(slow.id) === slowPose;
            const inputLockContinued = !GameControl.enabled && h.canMove(); release();
            Modal.open("Timing pause", "Wait", []); now = 2000; h._tick(); const paused = fast.x;
            Modal.close(); now = 2025; h._tick(); const resumed = fast.x; now = 2275; h._tick();
            const freshResume = fast.x === resumed + 1 && paused === resumed;
            h.stop(); const save = session.captureGameState(); await session.restoreGameState(save); menu.closeAll(); h.stop();
            const restored = session.map.entities.find(e => e.placementId === "override");
            h.start(session.map); const deadline = h._entries.get(restored).nextDueMs;
            const loadedInterval = restored.realtimeIntervalMs; h.stop();
            return {steps, independentPose, inputLockContinued, freshResume, stationary: stationary.x,
                clock: session.gameplayClock.tick - tick, loadedInterval, freshDeadline: deadline === now + 100,
                deadlinesSaved: JSON.stringify(save).includes("nextDueMs")};
        });
        assert.deepEqual(result, {steps: {fast: 3, override: 7, slow: 1}, independentPose: true, inputLockContinued: true,
            freshResume: true, stationary: 1, clock: 0, loadedInterval: 100, freshDeadline: true, deadlinesSaved: false});
    }
    async function exerciseBattle(host) {
        const result = await host.evaluate(async () => {
            menu.closeAll();
            const session = TardQuestWorldRuntime;
            const gameMap = session.map;
            const handler = MapEntityRealtimeMovementHandler;
            handler.stop();
            const enemy = gameMap.entities.find(entity =>
                entity.placementId === "fast");
            const bystander = gameMap.entities.find(entity =>
                entity.placementId === "override");
            enemy.x = 2;
            bystander.x = 2;
            let nowMs = 0;
            handler.now = () => nowMs;
            handler.start(gameMap);
            battleTransitionAnimationsEnabled = false;
            BattleSystem.animationsEnabled = false;
            BattleSystem.startEncounter(session.player, enemy);
            const started = BattleSystem.isActive &&
                ! handler.canMove() && ! gameMap.canRunMovement();

            for (nowMs = 25; nowMs <= 1000; nowMs += 25) {
                handler._tick();
            }
            const duringBattle = [enemy.x, bystander.x];
            await BattleSystem.endEncounter("scripted");
            menu.closeAll();
            const ended = ! BattleSystem.isActive && handler.canMove();
            nowMs = 1025;
            handler._tick();
            const immediateResume = [enemy.x, bystander.x];
            nowMs = 1125;
            handler._tick();
            const bystanderResume = bystander.x;
            nowMs = 1275;
            handler._tick();
            const enemyResume = enemy.x;
            handler.stop();
            return {
                started, duringBattle, ended, immediateResume,
                bystanderResume, enemyResume,
            };
        });
        assert.deepEqual(result, {
            started: true, duringBattle: [2, 2], ended: true,
            immediateResume: [2, 2], bystanderResume: 3, enemyResume: 3,
        });
    }
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(() => {try {return document.getElementById("testPreviewFrame").contentWindow.eval('Boolean(window.TardQuestWorldRuntime?.map?.entities.some(e => e.placementId === "fast"))');} catch {return false;}});
    await page.locator("#testPreviewFrame").scrollIntoViewIfNeeded();
    const preview = {evaluate: callback => page.locator("#testPreviewFrame").evaluate(async (element, source) => await element.contentWindow.eval(`(${source})()`), callback.toString())};
    await t.test("editor Test schedules the authored intervals", () => exercise(preview));
    await t.test("realtime combatants and bystanders pause in Test battles",
        () => exerciseBattle(preview));
    await page.goto(`${origin}/game.html?world=realtime.tqworld`);
    await page.waitForFunction(() => typeof TardQuestStandaloneRuntime?.start === "function"); await page.locator("#startGameBtn").click();
    await page.waitForFunction(() => TardQuestWorldRuntime?.map?.entities.some(e => e.placementId === "fast"));
    await t.test("exported standalone World schedules and restores the same intervals", () => exercise(page));
    await t.test("standalone battles also pause realtime map entities",
        () => exerciseBattle(page));
    assert.deepEqual(errors, []);
});
