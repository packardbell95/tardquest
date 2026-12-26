"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs/promises"), path = require("node:path");
let firefox; try { ({ firefox } = require("playwright")); } catch {}

test("Firefox: movement allowances in editor Test and exported standalone World", {
    timeout: 120000, skip: !firefox && "Install Playwright Firefox.",
}, async t => {
    const root = path.resolve(__dirname, "../../..");
    let packaged;
    const server = http.createServer(async (req, res) => {
        const pathname = new URL(req.url, "http://localhost").pathname;
        if (pathname === "/movement.tqworld") { res.end(packaged); return; }
        const filename = path.resolve(root, `.${pathname}`);
        if (!filename.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
        try {
            res.setHeader("Content-Type", { ".js": "text/javascript", ".html": "text/html", ".css": "text/css" }[path.extname(filename)] ?? "application/octet-stream");
            res.end(await fs.readFile(filename));
        } catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const browser = await firefox.launch({ headless: true, firefoxUserPrefs: {
        "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0,
    } });
    t.after(() => browser.close());
    t.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.world?.maps.length);
    await page.evaluate(() => {
        World.clear(); World.name = "Movement acceptance";
        const region = World.createRegion("Movement");
        const map = World.createMap(region.id, "Hall", 17, 11);
        map.setEntrance(2, 8, 1);
        World.setPartyMemberDefinition({ id: "hero", name: "Hero", baseStats: { maxHp: 100 }, traits: { isPlayerCharacter: true } });
        World.playerPartyMemberDefinitionId = "hero";
        World.setEntityDefinition({ id: "walker", name: "Walker", movementAllowance: 1, scripts: { events: {
            movePlan: { source: 'return cell at 14 2' },
            movementAllowance: { source: 'if alerted then return 3 end return 1' },
            afterMove: { source: 'set alerted to true increment steps by 1' },
            act: { source: 'increment acts by 1' },
            movementBlocked: { source: 'set obstruction to event obstruction' },
        } } });
        map.addEntityPlacement("walker", 2, 2, { id: "walker", direction: 1 });
        World.setEntityDefinition({ id: "ball", name: "Ball", movementAllowance: 0,
            realtimeMovement: { intervalMs: 500 }, scripts: { events: { movePlan: { source: 'return cell at 14 5' }, afterMove: { source: 'increment steps by 1' } } } });
        map.addEntityPlacement("ball", 2, 5, { id: "ball", direction: 1 });
        Editor.currentMapId = map.id; Editor.currentRegionId = region.id;
        Editor.updateMapSelectionControls();
        Editor.definitionEditing.type = "entity"; Editor.selectDefinition("walker");
    });
    await t.test("definition and placement allowances serialize and expose movement events", async () => {
        await page.locator('label[for="tabDefinitions"]').click();
        await page.locator("#entityMovementAllowance").fill("2");
        await page.locator("#entityMovementAllowance").dispatchEvent("change");
        for (const event of ["movementAllowance", "movementBlocked", "destinationReached", "pathUnavailable"]) {
            assert.equal(await page.locator(`#definitionSource_${event}`).count(), 1);
        }
        await page.locator('label[for="tabMap"]').click();
        await page.evaluate(() => {
            Editor.setMapEditingTool("select");
            Editor.mapSelection.entityPlacementId = "walker";
            Editor.mapSelection.x = 2; Editor.mapSelection.y = 2;
            Editor.updateMapEntityInspector();
        });
        await page.locator("#mapEntityMovementAllowance").fill("3");
        await page.locator("#mapEntityMovementAllowance").dispatchEvent("change");
        assert.deepEqual(await page.evaluate(() => ({
            definition: World.getEntityDefinition("walker").movementAllowance,
            placement: Editor.getCurrentMap().getEntityPlacement("walker").properties.movementAllowance,
        })), { definition: 2, placement: 3 });
        packaged = Buffer.from(await page.evaluate(async () => {
            let blob; const download = Editor.downloadWorldFile;
            try {
                Editor.downloadWorldFile = value => { blob = value; };
                await Editor.saveWorldFile(true);
            } finally { Editor.downloadWorldFile = download; }
            return [...new Uint8Array(await blob.arrayBuffer())];
        }));
    });
    assert.ok(packaged, "The authored World must export before runtime acceptance.");
    const exercise = async host => {
        const result = await host.evaluate(() => {
            menu.closeAll();
            MapEntityRealtimeMovementHandler.stop();
            const session = TardQuestWorldRuntime, map = session.map, bridge = session.scriptBridge;
            const walker = map.entities.find(e => e.placementId === "walker");
            const ball = map.entities.find(e => e.placementId === "ball");
            const tick = session.gameplayClock.tick;
            map.updateEntities(); const first = walker.x;
            map.updateEntities(); const second = walker.x;
            const acts = bridge.inspectEntity(map.id, "walker").variables.acts;
            walker.onAfterMove = () => map.setCell(8, 2, "wall");
            const blocked = map.moveEntities().find(r => r.kind === "blocked");
            const obstruction = bridge.inspectEntity(map.id, "walker").variables.obstruction;
            // Input gating does not pause either realtime or script-origin movement.
            window._inputBlocked = true;
            ball.resolveMovementAllowance = () => 2;
            let now = 0;
            MapEntityRealtimeMovementHandler.now = () => now;
            MapEntityRealtimeMovementHandler.start(map);
            now = 500;
            const canMove = MapEntityRealtimeMovementHandler.canMove();
            MapEntityRealtimeMovementHandler._tick();
            const ballX = ball.x;
            const playerX = session.player.x;
            map.moveScriptedEntity(session.player, { x: playerX + 2, y: session.player.y });
            const scriptedPlayerX = session.player.x;
            map.simulationPaused = true;
            MapEntityRealtimeMovementHandler._tick();
            const pausedX = ball.x;
            map.simulationPaused = false;
            GameControl.awaitingPlayerText = true;
            MapEntityRealtimeMovementHandler._tick();
            const textPausedX = ball.x;
            GameControl.awaitingPlayerText = false;
            MapEntityRealtimeMovementHandler.stop();
            window._inputBlocked = false;
            walker.onBeforeMove = () => { session.player.inCombat = true; };
            walker.teleportTo(2, 2, 1);
            const cancelled = map.updateEntities()[0].kind;
            session.player.inCombat = false;
            return { first, second, acts, blockedX: blocked.attempted.x, obstruction,
                canMove, ballX, pausedX, textPausedX, playerMoved: scriptedPlayerX - playerX,
                clockDelta: session.gameplayClock.tick - tick, cancelled,
                finalActs: bridge.inspectEntity(map.id, "walker").variables.acts };
        });
        assert.deepEqual(result, { first: 3, second: 6, acts: 2, blockedX: 8, obstruction: "terrain",
            canMove: true, ballX: 4, pausedX: 4, textPausedX: 4, playerMoved: 1, clockDelta: 0, cancelled: "cancelled", finalActs: 2 });
    };
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(() => {
        try { return document.getElementById("testPreviewFrame")?.contentWindow.eval(
            'Boolean(window.TardQuestWorldRuntime?.map?.entities.some(e => e.placementId === "walker"))');
        } catch { return false; }
    });
    await page.locator("#testPreviewFrame").scrollIntoViewIfNeeded();
    const preview = { evaluate: callback => page.locator("#testPreviewFrame").evaluate(
        (element, source) => element.contentWindow.eval(`(${source})()`), callback.toString()) };
    await t.test("editor Test: frozen allowances, blocked second step, locked input and cancellation", () => exercise(preview));
    await page.goto(`${origin}/game.html?world=movement.tqworld`);
    await page.waitForFunction(() => typeof TardQuestStandaloneRuntime?.start === "function");
    await page.locator("#startGameBtn").click();
    await page.waitForFunction(() => TardQuestWorldRuntime?.map?.entities.some(e => e.placementId === "walker"));
    await t.test("standalone: exported World uses the same scheduler", () => exercise(page));
    assert.deepEqual(errors, []);
});
