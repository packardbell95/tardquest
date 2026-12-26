"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");
const test = require("node:test"), assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs/promises"), path = require("node:path");
let firefox; try { ({ firefox } = require("playwright")); } catch {}
test("Firefox: authored statuses, shared clock and finite reactions in Test and standalone", { timeout: 180000, skip: !firefox && "Install Playwright Firefox." }, async t => {
    const root = path.resolve(__dirname, "../../.."); let packaged;
    const server = http.createServer(async (req, res) => {
        const pathname = new URL(req.url, "http://localhost").pathname;
        if (pathname === "/statuses.tqworld") { res.end(packaged); return; }
        const filename = path.resolve(root, `.${pathname}`);
        if (!filename.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
        const contentTypes = {
            ".js": "text/javascript",
            ".html": "text/html",
            ".css": "text/css",
            ".webm": "video/webm",
            ".txt": "text/vtt",
            ".woff": "font/woff",
        };

        try {
            res.setHeader(
                "Content-Type",
                contentTypes[path.extname(filename)] ?? "application/octet-stream"
            );
            res.end(await fs.readFile(filename));
        } catch {
            res.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const browser = await firefox.launch({ headless: true, firefoxUserPrefs: { "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0 } }); t.after(() => browser.close());
    t.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } }); page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", error => {
        errors.push(error.message);
        console.error("Browser error:", error.stack);
    });
    page.on("crash", () => {
        console.error("STATUS: Firefox page crashed");
    });
    page.on("framenavigated", navigatedFrame => {
        console.error(
            `STATUS: navigation ${navigatedFrame.url()}`
        );
    });
    const withinMs = async (promise, label, timeoutMs = 12000) => {
        let timeoutId;
        try {
            return await Promise.race([
                promise,
                new Promise((resolve, reject) => {
                    timeoutId = setTimeout(() => {
                        reject(new Error(`${label} did not respond in ${timeoutMs}ms`));
                    }, timeoutMs);
                }),
            ]);
        } finally {
            clearTimeout(timeoutId);
        }
    };
    const origin = `http://127.0.0.1:${server.address().port}`;
    let phase = "editor setup", phaseStarted = Date.now(), activeHost = null;
    const trace = message => { phase = message; phaseStarted = Date.now(); if (process.env.BASTARD_STATUS_TRACE) console.log(`Status acceptance: ${message}`); };
    page.on("console", message => {
        const messageText = message.text();
        console.log(`[Firefox ${message.type()}] ${messageText}`);
    });
    const watchdog = setInterval(() => {
        if (Date.now() - phaseStarted <= 15000) return;
        console.error(`Status acceptance waiting: ${phase}`);
        // Avoid queuing additional evaluations while one is blocked.
    }, 15000);
    watchdog.unref(); t.after(() => clearInterval(watchdog));
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.informationArchitecture?.initialized);
    await page.evaluate(() => {
        window.alert = () => {}; window.confirm = () => true;
        World.clear(); World.name = "Status acceptance";
        const region = World.createRegion("Status region"); const map = World.createMap(region.id, "Arena", 9, 9); map.setEntrance(4, 4, 0);
        const other = World.createMap(region.id, "Remote", 9, 9); other.setEntrance(4, 4, 0);
        World.setMoveDefinition({ id: "venom", name: "Venom", powerPoints: 5, targetPolicy: "singleEnemy", scripts: { events: { use: { source: 'apply member status event target "poison" return true' } } } });
        World.setPartyMemberDefinition({ id: "hero", name: "Hero", baseStats: { maxHp: 100, strength: 20, speed: 30 }, traits: { sightRange: 8, sightSensitivity: 1, isPlayerCharacter: true, canUse: true }, learnedMoves: [{ moveId: "venom" }] });
        for (const [id, name, statusId, targetPolicy] of [["might", "Strength Boost", "add", "self"], ["doublePower", "Double Power", "double", "self"], ["veil", "Blindness", "blind", "singleEnemy"], ["retaliate", "Retaliation", "reflect", "self"]]) {
            World.setMoveDefinition({ id, name, powerPoints: 10, targetPolicy, scripts: { events: { use: { source: `apply member status event target "${statusId}" return true` } } } });
        }
        World.setPartyMemberDefinition({ ...World.getPartyMemberDefinition("hero"), learnedMoves: ["venom", "might", "doublePower", "veil", "retaliate"].map(moveId => ({ moveId })) });
        World.playerPartyMemberDefinitionId = "hero";
        World.setPartyMemberDefinition({ id: "foe", name: "Foe", baseStats: { maxHp: 100, strength: 20, speed: 10 }, traits: { sightRange: 8 }, scripts: { events: { battlePlan: { source: "return false" } } } });
        World.setEntityDefinition({ id: "enemy", name: "Enemy", scripts: { events: { touch: { source: "start battle" } } } }); map.addEntityPlacement("enemy", 6, 4, { id: "enemy", party: [{ id: "foe", definitionId: "foe" }] });
        for (const definition of [
            { id: "poison", duration: { timeUnits: 4 }, scripts: { events: { timeTick: { source: 'queue status damage event owner 4' } } } },
            { id: "add", name: "Strength Boost", maxStacks: 3, reapply: "stackRefresh", duration: { timeUnits: 3 }, modifiers: [{ kind: "core", stat: "strength", operation: "add", value: 10 }] },
            { id: "double", modifiers: [{ kind: "core", stat: "strength", operation: "multiply", value: 2 }] },
            { id: "reflect", effects: [{ event: "afterDamage", type: "retaliate", ratio: 0.5 }] },
            { id: "blind", modifiers: [{ kind: "trait", stat: "sightRange", operation: "multiply", value: 0 }, { kind: "trait", stat: "sightSensitivity", operation: "multiply", value: 0 }] },
        ]) if (!World.setStatusEffectDefinition(definition)) throw new Error("Invalid status fixture");
        Editor.currentMapId = map.id; Editor.currentRegionId = region.id; Editor.updateMapSelectionControls();
    });
    await t.test("definition CRUD, ordinary forms, script diagnostics, cap settings, package round-trip", async () => {
        await page.locator('label[for="tabDefinitions"]').click();
        await page.locator('[data-definition-group-button=abilities]').click();
        await page.locator('[data-definition-group=abilities] label').filter({ has: page.locator('input[value="statusEffect"]') }).click();
        await page.evaluate(() => Editor.createNewDefinition());
        await page.locator("#statusMaxStacks").fill("3"); await page.locator("#statusMaxStacks").dispatchEvent("change");
        assert.equal(await page.evaluate(() => Editor.getSelectedDefinition().maxStacks), 3);
        await page.getByRole("button", { name: "Add Modifier", exact: true }).click();
        await page.getByLabel("Modifier 1 kind", { exact: true }).selectOption("trait");
        await page.getByLabel("Modifier 1 stat", { exact: true }).selectOption("canRun");
        await page.getByLabel("Modifier 1 value", { exact: true }).uncheck();
        assert.deepEqual(await page.evaluate(() => {
            const { kind, stat, operation, value } = Editor.getSelectedDefinition().modifiers[0];
            return { kind, stat, operation, value };
        }), { kind: "trait", stat: "canRun", operation: "override", value: false });
        await page.locator("#statusTargetPolicy").selectOption("self");
        assert.equal(await page.evaluate(() => Editor.getSelectedDefinition().actionRules.targetPolicy), "self");
        await selectScriptSection(page, "#definitionSource_timeTick");
        await selectScriptSection(page, "#definitionSource_timeTick");
        await page.locator("#definitionSource_timeTick").fill('dialog "Not mechanics"');
        assert.equal(await page.evaluate(() => World.getScriptProgram(Editor.getSelectedDefinition()).program === null), true);
        await selectScriptSection(page, "#definitionSource_timeTick");
        await selectScriptSection(page, "#definitionSource_timeTick");
        await page.locator("#definitionSource_timeTick").fill('queue status damage event owner 1');
        assert.equal(await page.evaluate(() => World.getScriptProgram(Editor.getSelectedDefinition()).diagnostics.length), 0);
        assert.equal(await page.evaluate(() => {
            const copied = Editor.duplicateCurrentDefinition();
            return copied.maxStacks === 3 && World.renameStatusEffectDefinition(copied.id, "renamed") && World.removeStatusEffectDefinition("renamed");
        }), true);
        await page.locator('label[for="tabWorld"]').click(); await page.locator('[data-world-tab="configuration"]').click();
        await page.locator("#worldStatusCaps summary").click();
        await page.locator("#statusCap_strength_multiplierMax").fill("5"); await page.locator("#statusCap_strength_multiplierMax").dispatchEvent("change");
        assert.equal(await page.evaluate(() => World.statusRules.coreStatCaps.strength.multiplierMax), 5);
        packaged = Buffer.from(await page.evaluate(async () => {
            let blob; const download = Editor.downloadWorldFile; Editor.downloadWorldFile = value => { blob = value; };
            await Editor.saveWorldFile(true); Editor.downloadWorldFile = download;
            return [...new Uint8Array(await blob.arrayBuffer())];
        }));
        assert.equal(await page.evaluate(async bytes => {
            const opened = await TardQuestWorldPackage.open(new Blob([new Uint8Array(bytes)]));
            const result = opened.worldData.statusEffectDefinitions.poison.scripts.events.timeTick.source;
            opened.assetStore.close(); return result;
        }, [...packaged]), 'queue status damage event owner 4');
    });
    const exercise = async host => {
        activeHost = host;
        trace("starting encounter");
        console.error("STATUS: resolving runtime references");
        await host.evaluate(() => {
            window.statusSession = TardQuestWorldRuntime;
            window.statusHero = statusSession.player.leader;
            window.statusEnemy = statusSession.map.entities.find(
                entity => entity.placementId === "enemy"
            );
            window.statusFoe = statusEnemy.party[0];
            window.statusService = statusSession.statusEffects;
        });
        console.error("STATUS: runtime references ready");

        console.error("STATUS: installing move helper");
        await host.evaluate(() => {
            window.queueStatusMove = (actor, id, target) => {
                const commit = BattleSystem.commit;
                let completion;
                BattleSystem.commit = function(...args) {
                    completion = commit.apply(this, args);
                    return completion;
                };
                try {
                    if (!BattleSystem.useMove(actor, id, target)) {
                        throw new Error("Status Move unavailable");
                    }
                } finally {
                    BattleSystem.commit = commit;
                }
                if (!completion) {
                    throw new Error("The UI did not commit the status Move");
                }
                return completion;
            };
        });
        console.error("STATUS: move helper ready");

        console.error("STATUS: configuring animations and menus");
        await host.evaluate(() => {
            menu.closeAll();
            BattleSystem.animationsEnabled = false;
        });
        console.error("STATUS: animations and menus configured");

        console.error("STATUS: starting encounter");
        await host.evaluate(() => {
            BattleSystem.startEncounter(statusSession.player, statusEnemy);
        });
        console.error("STATUS: encounter setup returned");
        await host.waitForFunction(
            () => {
                return BattleSystem.isActive &&
                    GameControl.enabled &&
                    !menu.isOpen();
            },
            null,
            {
                polling: 100,
                timeout: 15000,
            }
        );
        trace("committing Venom round");
        await host.evaluate(() => queueStatusMove(statusHero, "venom", statusFoe));
        assert.deepEqual(await host.evaluate(() => ({ tick: statusSession.gameplayClock.tick, hp: statusFoe.stats.core.hp, pp: statusHero.getMovePowerPoints("venom"), remaining: statusFoe.statusEffects[0].remainingTimeUnits })), { tick: 1, hp: 100, pp: 4, remaining: 4 });
        trace("fleeing");
        await host.evaluate(async () => { await BattleSystem.endEncounter("player ran"); menu.closeAll(); });
        trace("moving and Waiting");
        await host.evaluate(async () => { await move("forward"); await wait(); });
        trace("exploration move/Wait finished");
        assert.deepEqual(await host.evaluate(() => ({ tick: statusSession.gameplayClock.tick, hp: statusFoe.stats.core.hp })), { tick: 3, hp: 92 });
        const mechanics = await host.evaluate(() => {
            const s = statusService, hero = statusHero, foe = statusFoe;
            s.apply(hero, "add"); s.apply(hero, "double"); s.apply(foe, "double"); s.apply(foe, "add");
            const ordered = [hero.getEffectiveCoreStat("strength"), foe.getEffectiveCoreStat("strength")];
            s.remove(hero, "add"); const removed = hero.getEffectiveCoreStat("strength");
            s.apply(hero, "reflect"); s.apply(foe, "reflect");
            s.resolve({ actor: hero, target: foe, amount: 20 });
            const reflected = [hero.stats.core.hp, foe.stats.core.hp];
            updateSeenTiles(); const cell = statusSession.map.getCell(7, 4); cell.isExplored = true;
            s.apply(hero, "blind"); s.apply(foe, "blind");
            const vision = [hero.getEffectiveTrait("sightRange"), foe.getEffectiveTrait("sightRange"), statusSession.map.isCurrentlyVisible(7, 4), cell.isExplored];
            return { ordered, removed, reflected, vision, tick: s.clock.tick };
        });
        assert.deepEqual(mechanics, { ordered: [60, 50], removed: 40, reflected: [90, 67], vision: [0, 0, false, true], tick: 3 });
        trace("modifiers/reactions/visibility finished; creating save");
        const persistence = await host.evaluate(async () => {
            const save = await statusSession.createSave({ name: "Status clock" });
            console.info("STATUS_STEP:save created; validating snapshot");
            const data = statusSession.captureGameState(), before = JSON.stringify(data);
            const bad = structuredClone(data); bad.bridge.gameplayClock.tick = -1;
            let rejected = false; try { await statusSession.restoreGameState(bad); } catch { rejected = true; }
            const atomic = JSON.stringify(statusSession.captureGameState()) === before;
            await statusSession.applyWorld({ worldData: statusSession.world.toData(), startMapId: statusSession.world.maps[1].id, preserveState: true });
            console.info("STATUS_STEP:remote map loaded");
            playerEntity.advanceGameplayTime("wait");
            await statusSession.applyWorld({ worldData: statusSession.world.toData(), startMapId: statusSession.world.maps[0].id, preserveState: true });
            console.info("STATUS_STEP:original map reloaded; restoring save");
            const offMapHp = statusSession.map.entities.find(e => e.placementId === "enemy").party[0].stats.core.hp;
            await statusSession.loadSave(save.saveId);
            window.statusHero = statusSession.player.leader; window.statusEnemy = statusSession.map.entities.find(e => e.placementId === "enemy"); window.statusFoe = statusEnemy.party[0];
            return { rejected, atomic, offMapHp, tick: statusSession.gameplayClock.tick, hp: statusFoe.stats.core.hp, remaining: statusFoe.statusEffects.find(s => s.statusId === "poison").remainingTimeUnits };
        });
        trace("off-map progress and restore finished");
        assert.deepEqual(persistence, { rejected: true, atomic: true, offMapHp: 63, tick: 3, hp: 67, remaining: 2 });
        return { mechanics, persistence };
    };
    await page.locator('label[for="tabTest"]').click();
    try {
        await page.waitForFunction(() => Editor.testPreview.isReady && Editor.testPreview.activeRequestId === null && document.getElementById("testPreviewFrame").contentWindow.TardQuestWorldRuntime?.map?.entities.some(e => e.placementId === "enemy"));
    } catch (error) {
        t.diagnostic(JSON.stringify(await page.evaluate(() => ({ preview: Editor.testPreview,
            frameUrl: document.getElementById("testPreviewFrame").src,
            ready: document.getElementById("testPreviewFrame").contentDocument?.readyState }))));
        throw error;
    }
    // Firefox suspends animation frames for offscreen iframes. The cap form
    // scrolls far down the editor; real movement awaits a paint in this frame.
    await page.locator("#testPreviewFrame").scrollIntoViewIfNeeded();
    // The preview may navigate after Firefox attaches an about:blank Frame.
    // Resolve its current same-origin window through the editor every time.
    const previewHost = {
        evaluate: callback => page.locator("#testPreviewFrame").evaluate(
            (element, source) => element.contentWindow.eval(
                `(${source})()`
            ),
            callback.toString()
        ),
        waitForFunction: (callback, _argument, options) =>
            page.waitForFunction(
                source => document.getElementById("testPreviewFrame")
                    .contentWindow.eval(`(${source})()`),
                callback.toString(),
                options
            ),
    };
    let expected;
    console.error("STATUS: probing editor page");
    const parentProbe = await withinMs(page.evaluate(() => {
        const preview = document.getElementById("testPreviewFrame");
        return {
            readyState: document.readyState,
            previewUrl: preview?.src,
            previewReadyState: preview?.contentDocument?.readyState,
            previewConnected: preview?.isConnected,
            previewVisible: Boolean(preview?.getClientRects().length),
            previewRunning: Editor.testPreview.isRunning,
            previewReady: Editor.testPreview.isReady,
            pendingRequest: Editor.testPreview.activeRequestId,
        };
    }), "editor-page probe");
    console.error("STATUS: editor probe", JSON.stringify(parentProbe));
    console.error("STATUS: probing preview iframe");
    const frameProbe = await withinMs(previewHost.evaluate(() => ({
        readyState: document.readyState,
        href: location.href,
        sessionReady: Boolean(window.TardQuestWorldRuntime?.player?.leader),
        mapReady: Boolean(window.TardQuestWorldRuntime?.map),
    })), "preview-iframe probe");
    console.error("STATUS: preview probe", JSON.stringify(frameProbe));
    await t.test(
        "Test: poison through flee, moves, Wait, off-map updates, " +
            "modifiers, retaliation, Blindness and saves",
        async () => {
            expected = await exercise(previewHost);
        }
    );
    await t.test("Test exit cancels battle responses and discards their runtime", async () => {
        await previewHost.evaluate(() => {
            statusFoe.scriptOwner.scripts.events.actionResolved = { source: 'dialog "Status response"' };
            menu.closeAll(); BattleSystem.startEncounter(statusSession.player, statusEnemy);
        });
        await previewHost.waitForFunction(
            () => BattleSystem.isActive && GameControl.enabled && !menu.isOpen(),
            null,
            { polling: 100 }
        );
        await previewHost.evaluate(() => {
            window.statusRound = queueStatusMove(
                statusHero, "venom", statusFoe
            );
        });
        await page.waitForFunction(() => {
            const preview = document.getElementById("testPreviewFrame");
            const menu = preview.contentDocument?.querySelector(
                "#menu:not(.hidden)"
            );
            return menu?.textContent?.includes("Status response");
        });
        await previewHost.evaluate(() => {
            window.parent.retiredStatus = {
                session: statusSession,
                hero: statusHero, foe: statusFoe, battle: BattleSystem,
            };
        });
        await page.locator('label[for="tabDefinitions"]').click();
        await page.waitForFunction(() => document.getElementById("testPreviewFrame").contentWindow.location.href === "about:blank");
        assert.deepEqual(await page.evaluate(() => ({
                active: retiredStatus.battle.isActive,
                tick: retiredStatus.session.gameplayClock.tick,
                pp: retiredStatus.hero.getMovePowerPoints("venom"),
                count: retiredStatus.foe.statusEffects.filter(status => status.statusId === "poison").length,
                running: Editor.testPreview.isRunning,
        })), { active: false, tick: 3, pp: 3, count: 1, running: false });
        assert.equal(await page.evaluate(() => World.getPartyMemberDefinition("hero").statusEffects === undefined), true);
    });
    await page.goto(`${origin}/game.html?world=statuses.tqworld`); await page.waitForFunction(() => typeof TardQuestStandaloneRuntime?.start === "function");
    await page.locator("#startGameBtn").click(); await page.waitForFunction(() => TardQuestWorldRuntime?.map?.entities.some(e => e.placementId === "enemy"));
    await t.test("standalone: exported authored mechanics and persistence match editor Test", async () => assert.deepEqual(await exercise(page), expected));
    await t.test("optional example package starts combat through Touch with authored Retaliation", async () => {
        await page.goto(`${origin}/game.html?world=examples/phase-d-status-effects.tqworld`);
        await page.waitForFunction(() => typeof TardQuestStandaloneRuntime?.start === "function");
        await page.locator("#startGameBtn").click();
        await page.waitForFunction(() => TardQuestWorldRuntime?.world?.name === "Persistent Status Effects");
        await page.evaluate(async () => { menu.closeAll(); BattleSystem.animationsEnabled = false; await move("strafeRight"); await move("strafeRight"); });
        await page.waitForFunction(() => BattleSystem.isActive);
        assert.deepEqual(await page.evaluate(() => ({
            tick: TardQuestWorldRuntime.gameplayClock.tick,
            retaliation: BattleSystem.enemyEntity.leader.statusEffects.some(s => s.statusId === "reflect"),
            blindnessTarget: TardQuestWorldRuntime.world.getMoveDefinition("veil").targetPolicy,
        })), { tick: 1, retaliation: true, blindnessTarget: "self" });
        await page.evaluate(async () => { await BattleSystem.endEncounter("scripted"); });
    });
    assert.deepEqual(errors, []);
});
