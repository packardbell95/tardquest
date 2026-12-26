"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), http = require("node:http"), fs = require("node:fs/promises"), path = require("node:path");
const {getEditorBrowser, launchEditorBrowser} = require("../../helpers/editorBrowser.cjs"), browserType = getEditorBrowser();

test("BOOSTA: Enter, real midpoint playback, patrol freeze, exact exit, cancellation and fresh Test runs", {timeout: 180000, skip: !browserType}, async t => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (req, res) => {
        const file = path.resolve(root, `.${new URL(req.url, "http://localhost").pathname}`);
        if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
        try {res.setHeader("Content-Type", {".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".webm": "video/webm"}[path.extname(file)] ?? "application/octet-stream"); res.end(await fs.readFile(file));}
        catch {res.writeHead(404).end();}
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => {server.closeAllConnections(); return new Promise(resolve => server.close(resolve));});
    const browser = await launchEditorBrowser(browserType, t); t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width: 1440, height: 1100}}); page.setDefaultTimeout(20000);
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.informationArchitecture?.initialized);
    assert.equal(await page.evaluate(async () => Editor.loadWorldFile(new File([
        await (await fetch("examples/boosta-cutscene-laboratory.tqworld")).blob(),
    ], "boosta-cutscene-laboratory.tqworld"))), true);
    const preview = {
        evaluate: callback => page.locator("#testPreviewFrame").evaluate((iframe, source) => iframe.contentWindow.eval(`(${source})()`), callback.toString()),
        wait: callback => page.waitForFunction(source => {try {return document.getElementById("testPreviewFrame").contentWindow.eval(`(${source})()`);} catch {return false;}}, callback.toString()),
        press: async key => {await page.evaluate(() => Editor.focusTestPreview()); await page.keyboard.press(key);},
    };
    const initialize = async host => {
        await host.wait(() => window.TardQuestWorldRuntime?.world?.id === "world_boosta_cutscene_laboratory" && TardQuestWorldRuntime.player?.party.length && !TardQuestWorldRuntime.scriptBridge.sequences.active);
        return host.evaluate(() => {
            menu.closeAll(); const g = TardQuestWorldRuntime, bridge = g.scriptBridge;
            g.player.party[0].stats.core.hp = 73;
            const guards = () => g.map.entities.filter(e => e.type.startsWith("patrol_"));
            window.boostaTest = {cues: [], samples: [], poses: () => guards().map(e => ({x: e.x, y: e.y, direction: e.direction,
                index: bridge.inspectEntity(g.map.id, e.placementId).variables.stopIndex})), hero: g.player.party[0]};
            const original = bridge.overlays.onScriptEvent;
            bridge.overlays.onScriptEvent = (detail, request) => {
                original(detail, request);
                const video = document.getElementById("scriptViewportOverlay");
                boostaTest.cues.push({event: detail.event, time: video.currentTime, duration: video.duration, hidden: video.hidden,
                    ended: video.ended, maxHp: boostaTest.hero.stats.core.maxHp, hp: boostaTest.hero.stats.core.hp,
                    departure: bridge.sequences.inspect().some(s => s.tasks.some(task => task.kind === "tracking"))});
            };
            boostaTest.timer = setInterval(() => {
                if (!bridge.sequences.active) return;
                boostaTest.visitor ??= g.map.entities.find(e => e.type === "boosta_visitor");
                boostaTest.clock ??= g.gameplayClock.tick;
                boostaTest.samples.push({poses: boostaTest.poses(), locked: bridge.sequences.inputLocked,
                    tracking: !!g.player.scriptedFacingOwner, video: !document.getElementById("scriptViewportOverlay").hidden});
            }, 25);
            return {poses: boostaTest.poses(), active: bridge.sequences.active, heroCount: g.player.party.length};
        });
    };
    const exercise = async host => {
        const initial = await initialize(host); assert.equal(initial.active, false); assert.equal(initial.heroCount, 1);
        await host.wait(() => boostaTest.poses().every((p, i) => p.x !== [2, 13][i] || p.y !== [5, 12][i]));
        await host.wait(() => GameControl.enabled && !window._inputBlocked);
        await host.press("w");
        await host.wait(() => TardQuestWorldRuntime.scriptBridge.sequences.inputLocked);
        const locked = await host.evaluate(() => {
            const g = TardQuestWorldRuntime, before = {x: g.player.x, y: g.player.y, direction: g.player.direction};
            PlayerInput.up(); PlayerInput.left(); PlayerInput.inventory();
            document.querySelector("#mouseControl")?.dispatchEvent(new MouseEvent("click", {bubbles: true}));
            return {before, after: {x: g.player.x, y: g.player.y, direction: g.player.direction},
                poses: boostaTest.poses(), restriction: g.getSaveRestriction(), inventoryOpen: menu.isOpenInBreadcrumbs("inventory")};
        });
        assert.equal(locked.before.y, 11); assert.deepEqual(locked.after, locked.before); assert.equal(locked.inventoryOpen, false); assert.match(locked.restriction, /sequence/);
        await host.wait(() => boostaTest.cues.length > 0);
        const cue = await host.evaluate(() => boostaTest.cues[0]);
        assert.equal(cue.event, "boosta"); assert.equal(cue.duration, 3); assert.ok(cue.time >= 1.5 && cue.time < 2.1, JSON.stringify(cue));
        assert.equal(cue.hidden, false); assert.equal(cue.ended, false); assert.equal(cue.departure, false);
        assert.equal(cue.maxHp, 200); assert.equal(cue.hp, 73);
        await host.wait(() => TardQuestWorldRuntime.scriptBridge.inspectEntity(TardQuestWorldRuntime.map.id, "director")?.variables.sceneDone && !TardQuestWorldRuntime.scriptBridge.sequences.active);
        const ended = await host.evaluate(() => {
            const g = TardQuestWorldRuntime, vars = g.scriptBridge.inspectEntity(g.map.id, "director").variables;
            clearInterval(boostaTest.timer);
            return {vars, cues: boostaTest.cues, samples: boostaTest.samples,
                visitor: {x: boostaTest.visitor.x, y: boostaTest.visitor.y, active: boostaTest.visitor.isActive},
                facing: g.player.direction, tickDelta: g.gameplayClock.tick - boostaTest.clock,
                enabled: GameControl.enabled, videoHidden: document.getElementById("scriptViewportOverlay").hidden,
                allowances: g.map.entities.filter(e => e.type.startsWith("patrol_")).map(e => e.resolveMovementAllowance(g.map)),
                tracking: !!g.player.scriptedFacingOwner};
        });
        assert.equal(ended.vars.approachOutcome, "arrived"); assert.equal(ended.vars.overlayOutcome, "completed");
        assert.equal(ended.vars.departureOutcome, "arrived"); assert.equal(ended.vars.escaped, true);
        assert.equal(ended.cues.length, 1); assert.deepEqual(ended.visitor, {x: 17, y: 3, active: false});
        assert.equal(ended.tickDelta, 0); assert.equal(ended.enabled, true); assert.equal(ended.videoHidden, true); assert.equal(ended.tracking, false);
        assert.deepEqual(ended.allowances, [1, 1]); assert.notEqual(ended.facing, locked.before.direction);
        assert.ok(ended.samples.some(s => s.video)); assert.ok(ended.samples.some(s => s.tracking));
        for (const sample of ended.samples) {assert.deepEqual(sample.poses, locked.poses); assert.equal(sample.locked, true); if (sample.video) assert.equal(sample.tracking, false);}
        await host.wait(() => boostaTest.poses().some((p, i) => p.x !== boostaTest.samples[0].poses[i].x || p.y !== boostaTest.samples[0].poses[i].y));
        const before = await host.evaluate(() => ({x: TardQuestWorldRuntime.player.x, y: TardQuestWorldRuntime.player.y}));
        await host.press("s");
        await host.wait(() => TardQuestWorldRuntime.player.x !== 9 || TardQuestWorldRuntime.player.y !== 11);
        assert.notDeepEqual(await host.evaluate(() => ({x: TardQuestWorldRuntime.player.x, y: TardQuestWorldRuntime.player.y})), before);
        await host.wait(() => !TardQuestWorldRuntime.player.movementDisabled);
        await host.evaluate(() => TardQuestWorldRuntime.player.teleportTo(9, 12, 0));
        await host.press("w"); await host.wait(() => TardQuestWorldRuntime.player.y === 11);
        assert.equal(await host.evaluate(() => TardQuestWorldRuntime.scriptBridge.sequences.active), false);
    };
    await page.locator('label[for="tabTest"]').click();
    await t.test("editor Test plays the entire scene and awards one midpoint boost", async () => {
        await exercise(preview);
        assert.equal(await page.evaluate(() => Editor.scriptPreviewEntries.filter(e => e.message === "BOOSTA!").length), 1);
    });
    const restart = async () => {await page.evaluate(() => Editor.startTestPreview()); await page.waitForFunction(() => Editor.testPreview.isReady);};
    await t.test("active-map cancellation removes the visitor and restores patrols and input", async () => {
        await restart(); await initialize(preview); await preview.press("w");
        await preview.wait(() => !document.getElementById("scriptViewportOverlay").hidden);
        assert.deepEqual(await preview.evaluate(async () => {
            const g = TardQuestWorldRuntime; g.scriptBridge.sequences.cancelAll(); await new Promise(resolve => setTimeout(resolve, 100));
            clearInterval(boostaTest.timer);
            return {active: g.scriptBridge.sequences.active, enabled: GameControl.enabled,
                visitor: g.map.entities.some(e => e.type === "boosta_visitor" && e.isActive),
                videoHidden: document.getElementById("scriptViewportOverlay").hidden,
                allowances: g.map.entities.filter(e => e.type.startsWith("patrol_")).map(e => e.resolveMovementAllowance(g.map))};
        }), {active: false, enabled: true, visitor: false, videoHidden: true, allowances: [1, 1]});
        await preview.wait(() => boostaTest.poses().some((p, i) => p.x !== boostaTest.samples[0].poses[i].x || p.y !== boostaTest.samples[0].poses[i].y));
    });
    for (const mode of ["restart", "leave"]) await t.test(`${mode} during video retires callbacks, locks and temporary overrides`, async () => {
        await restart(); await initialize(preview); await preview.press("w");
        await preview.wait(() => !document.getElementById("scriptViewportOverlay").hidden);
        await preview.evaluate(() => {window.parent.retiredBoosta = {g: TardQuestWorldRuntime, video: document.getElementById("scriptViewportOverlay"), controls: GameControl};});
        if (mode === "restart") await restart(); else await page.locator('label[for="tabMap"]').click();
        assert.deepEqual(await page.evaluate(() => ({active: retiredBoosta.g.scriptBridge.sequences.active,
            locks: retiredBoosta.controls.inputLocks.inspect().length, hidden: retiredBoosta.video.hidden,
            visitor: retiredBoosta.g.map.entities.some(e => e.type === "boosta_visitor" && e.isActive),
            suppressed: retiredBoosta.g.map.entities.filter(e => e.type.startsWith("patrol_")).some(e => e.resolveMovementAllowance(retiredBoosta.g.map) === 0)})),
        {active: false, locks: 0, hidden: true, visitor: false, suppressed: false});
        if (mode === "restart") assert.equal(await preview.evaluate(() => TardQuestWorldRuntime.player.party[0].stats.core.maxHp), 100);
    });
    await t.test("standalone playback uses the same authored world and controls", async () => {
        const standalone = await browser.newPage({viewport: {width: 1280, height: 900}}); t.after(() => standalone.close());
        standalone.on("pageerror", error => errors.push(error.message));
        await standalone.goto(`${origin}/game.html?world=examples/boosta-cutscene-laboratory.tqworld`);
        await standalone.waitForFunction(() => typeof TardQuestStandaloneRuntime?.start === "function");
        await standalone.locator("#startGameBtn").click();
        const host = {evaluate: callback => standalone.evaluate(callback), wait: callback => standalone.waitForFunction(callback), press: key => standalone.keyboard.press(key)};
        await exercise(host);
    });
    assert.deepEqual(errors, []);
});
