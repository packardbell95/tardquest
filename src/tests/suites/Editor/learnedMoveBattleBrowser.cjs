"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let firefox;
try { ({ firefox } = require("playwright")); } catch {}

test("Firefox: authored learned Moves execute through player UI and AI in Test and packaged World", {
    timeout: 180000,
    skip: ! firefox && "Install Playwright and Firefox to run this acceptance check.",
}, async t => {
    const root = path.resolve(__dirname, "../../..");
    let packaged;
    const server = http.createServer(async (request, response) => {
        const url = new URL(request.url, "http://localhost");
        if (url.pathname === "/phase-c.tqworld") { response.end(packaged); return; }
        const filename = path.resolve(root, `.${url.pathname}`);
        if (! filename.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
        try {
            const data = await fs.readFile(filename);
            response.setHeader("Content-Type", ({ ".js": "text/javascript", ".html": "text/html",
                ".css": "text/css", ".webm": "video/webm" })[path.extname(filename)] ?? "application/octet-stream");
            response.end(data);
        } catch { response.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const browser = await firefox.launch({ headless: true, firefoxUserPrefs: {
        "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0,
    } });
    t.after(() => browser.close());
    t.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.informationArchitecture?.initialized);
    const video = (await fs.readFile(path.join(root, "assets/viewport-overlays/heal.webm"))).toString("base64");
    await page.evaluate(video => {
        window.alert = () => {}; window.confirm = () => true;
        World.clear(); World.name = "Learned Move execution";
        const region = World.createRegion("Arena");
        const map = World.createMap(region.id, "Arena", 5, 5); map.setEntrance(2, 2, 0);
        World.setViewportOverlayDefinition({ id: "move-flash", name: "Move flash",
            src: `data:video/webm;base64,${video}`, cues: [{ event: "impact", startMs: 50 }] });
        const define = (id, policy, use) => World.setMoveDefinition({ id, name: id, powerPoints: 5,
            speedModifier: -2, targetPolicy: policy, scripts: { events: { use: { source: use } } } });
        define("blast", "singleEnemy", "return true");
        define("mend", "singleAlly", "return battle healing event target 10");
        define("self", "self", "return battle healing event target 10");
        define("empty", "self", ""); define("exhausted", "self", "return true");
        for (const scripted of [false, true]) {
            const item = { id: scripted ? "scriptTonic" : "healTonic", name: "Tonic",
                ...(scripted ? { usePolicy: { contexts: ["battle"], effectMode: "scripted" } }
                    : { effect: { type: "heal", amount: 5 } }),
                scripts: { events: { use: { source: "return true" }, afterUse: { source:
                    'play viewport overlay "move-flash" dialog "Item presentation"' } } } };
            item.usePolicy = ItemUseCoordinator.normalizePolicy(item);
            if (! World.setItemDefinition(item)) throw new Error("Invalid timing item fixture");
        }
        World.setPartyMemberDefinition({ id: "hero", name: "Hero", baseStats: { maxHp: 100, speed: 30 },
            traits: { isPlayerCharacter: true, canUse: true, canAttack: true },
            learnedMoves: ["blast", "mend", "self", "empty", "exhausted"].map(moveId =>
                ({ moveId, ...(moveId === "exhausted" ? { currentPowerPoints: 0 } : {}) })) });
        World.playerPartyMemberDefinitionId = "hero";
        World.setPartyMemberDefinition({ id: "foe", name: "Foe", baseStats: { maxHp: 100, speed: 5 },
            learnedMoves: [{ moveId: "blast" }], scripts: { events: { battlePlan: { source:
                'set chosenMember to battle member at "opponents" 0 return use move "blast" on chosenMember' } } } });
        World.setEntityDefinition({ id: "foes", name: "Foes" });
        map.addEntityPlacement("foes", 2, 1, { id: "foes", party: [
            { id: "first", definitionId: "foe" }, { id: "second", definitionId: "foe" }] });
        Editor.currentMapId = map.id; Editor.currentRegionId = region.id;
        Editor.updateMapSelectionControls();
    }, video);
    await page.locator('label[for="tabDefinitions"]').click();
    await page.locator('[data-definition-group-button="abilities"]').click();
    await page.locator('label.editor-choice').filter({ has: page.locator('input[value="move"]') }).click();
    await page.locator("#definitionList").selectOption("blast");
    const fillSource = async (name, source) => {
        const input = page.locator(`#definitionSource_${name}`);
        await input.evaluate(element => {
            for (let node = element.parentElement; node; node = node.parentElement) {
                if (node.tagName === "DETAILS") node.open = true;
            }
        });
        await selectScriptSection(page, input);
        await input.fill(source);
    };
    for (const name of ["common", "canUse", "use", "afterUse"]) assert.equal(await page.locator(`#definitionSource_${name}`).count(), 1);
    await fillSource("common", 'function power return 12 end');
    await fillSource("canUse", 'return true');
    await fillSource("use", 'set amount to power return battle direct damage event target amount');
    await fillSource("afterUse", 'play viewport overlay "move-flash" print "Move result: {{ event actualHpLost }} HP, {{ event powerPointsSpent }} PP"');
    assert.equal(await page.evaluate(() => World.getScriptProgram(World.getMoveDefinition("blast")).diagnostics.length), 0);
    // Exercise exact diagnostic navigation, then repair before packaging.
    await fillSource("canUse", 'return battle direct damage event target 1');
    assert.equal(await page.evaluate(() => World.getScriptProgram(World.getMoveDefinition("blast")).program === null), true);
    await fillSource("canUse", 'return true');
    packaged = Buffer.from(await page.evaluate(async () => {
        let blob;
        const download = Editor.downloadWorldFile;
        Editor.downloadWorldFile = value => { blob = value; };
        await Editor.saveWorldFile(true); Editor.downloadWorldFile = download;
        return [...new Uint8Array(await blob.arrayBuffer())];
    }));

    const exercise = async (host, enabled) => {
        await host.evaluate(enabled => {
            const session = TardQuestWorldRuntime;
            const actor = session.player.leader;
            const ally = PartyMemberDefinitionRepository.create(session.world.getPartyMemberDefinition("hero"), session.world);
            ally.name = "Companion"; session.player.addPartyMember(ally);
            ally.stats.core.speed = 20;
            const enemy = session.map.entities.find(entity => entity.placementId === "foes");
            enemy.party[0].stats.core.hp = 6;
            enemy.party[0].scriptOwner.scripts.events.actionResolved = { source:
                'if event actionType is "learned move" then if not reactionSeen then set reactionSeen to true dialog "Move response before video" end end if event actionType is "use item" then dialog "Item response" end' };
            BattleSystem.animationsEnabled = enabled;
            window.phaseCStarts = []; window.phaseCEnds = []; window.phaseCSequence = [];
            const start = BattleSystem.onMoveStart, end = BattleSystem.onMoveEnd;
            BattleSystem.onMoveStart = move => { phaseCStarts.push(move.actor.id); start.call(BattleSystem, move); };
            BattleSystem.onMoveEnd = move => { phaseCEnds.push(move.actor.id); end.call(BattleSystem, move); };
            const moveScript = BattleSystem.onMoveScript, response = BattleSystem.onBattleResponse;
            BattleSystem.onMoveScript = (...args) => { phaseCSequence.push(args[1]); return moveScript(...args); };
            BattleSystem.onBattleResponse = (...args) => { phaseCSequence.push(args[0]); return response(...args); };
            window.phaseCExpected = [actor.id, ally.id, enemy.party[1].id];
            menu.closeAll();
            BattleSystem.startEncounter(session.player, enemy);
        }, enabled);
        await host.waitForFunction(() => BattleSystem.isActive && GameControl.enabled && ! menu.isOpen());
        for (let index = 0; index < 2; index++) {
            await host.locator('#battleInput [name="moves"]').click();
            assert.equal(await host.locator('#menu [data-option-id="blast"] progress-bar').count(), 1);
            assert.equal(await host.locator('#menu [data-option-id="empty"]').getAttribute("aria-disabled"), "true");
            assert.equal(await host.locator('#menu [data-option-id="exhausted"]').getAttribute("aria-disabled"), "true");
            assert.deepEqual(await host.evaluate(() => TardQuestWorldRuntime.player.party.map(member => member.getMovePowerPoints("blast"))), [5, 5]);
            await host.locator('#menu [data-option-id="blast"]').click();
            // The existing party picker resolves the live member callback.
            await host.locator('#enemyParty .party-members > *').first().click();
        }
        const dialog = host.locator("#menu:not(.hidden)");
        await dialog.getByText("Move response before video", { exact: true }).waitFor();
        assert.deepEqual(await host.evaluate(() => ({
            pp: TardQuestWorldRuntime.player.party.map(member => member.getMovePowerPoints("blast")),
            hp: BattleSystem.enemyEntity.party[0].stats.core.hp,
            events: phaseCSequence, ends: phaseCEnds.length,
        })), { pp: [4, 5], hp: 0, events: ["use", "actionResolved"], ends: 0 });
        await dialog.getByText("Continue", { exact: true }).click();
        await host.waitForFunction(() => phaseCEnds.length === 3 && ! BattleSystem.activeAction);
        assert.deepEqual(await host.evaluate(() => phaseCSequence.slice(0, 4)),
            ["use", "actionResolved", "memberDeath", "afterUse"]);
        const result = await host.evaluate(() => {
            const session = TardQuestWorldRuntime;
            return { pp: session.player.party.map(member => member.getMovePowerPoints("blast")),
                hp: session.player.party.map(member => member.stats.core.hp),
                enemy: BattleSystem.enemyEntity.party.map(member => ({ hp: member.stats.core.hp, pp: member.getMovePowerPoints("blast") })),
                starts: phaseCStarts, ends: phaseCEnds, expected: phaseCExpected,
                log: document.getElementById("battleLog")?.textContent ?? "" };
        });
        assert.deepEqual(result.pp, [4, 4]); assert.deepEqual(result.hp, [88, 100]);
        assert.deepEqual(result.enemy, [{ hp: 0, pp: 5 }, { hp: 88, pp: 4 }]);
        assert.deepEqual(result.starts, result.expected); assert.deepEqual(result.ends, result.expected);
        for (const id of ["healTonic", "scriptTonic"]) {
            await host.evaluate(id => {
                const session = TardQuestWorldRuntime, bridge = session.scriptBridge;
                session.player.inventory.addItem(id, 1);
                window.phaseCItemEvents = [];
                const dispatch = bridge.dispatchItem.bind(bridge);
                window.phaseCRestoreItemDispatch = () => { bridge.dispatchItem = dispatch; };
                bridge.dispatchItem = (...args) => {
                    phaseCItemEvents.push(args[1]); return dispatch(...args);
                };
                const response = BattleSystem.onBattleResponse, end = BattleSystem.onUseItemEnd;
                window.phaseCRestoreItemCallbacks = () => {
                    BattleSystem.onBattleResponse = response; BattleSystem.onUseItemEnd = end;
                };
                BattleSystem.onBattleResponse = (...args) => { phaseCItemEvents.push(args[0]); return response(...args); };
                BattleSystem.onUseItemEnd = (...args) => { phaseCItemEvents.push("completion"); return end(...args); };
                window.phaseCItemResult = BattleSystem.performUseItem(session.player.leader, id, session.player.leader);
            }, id);
            await dialog.getByText("Item response", { exact: true }).waitFor();
            const committed = await host.evaluate(id => ({
                stock: TardQuestWorldRuntime.player.inventory.contents.items[id] ?? 0,
                events: phaseCItemEvents,
                hp: TardQuestWorldRuntime.player.leader.stats.core.hp,
            }), id);
            assert.equal(committed.stock, 0);
            assert.equal(committed.hp, 93);
            assert.deepEqual(committed.events, id === "scriptTonic" ? ["use", "actionResolved"] : ["actionResolved"]);
            await dialog.getByText("Continue", { exact: true }).click();
            await dialog.getByText("Item presentation", { exact: true }).waitFor();
            assert.equal(await host.evaluate(() => phaseCItemEvents.includes("completion")), false);
            await dialog.getByText("Continue", { exact: true }).click();
            assert.equal(await host.evaluate(async () => {
                const result = await phaseCItemResult;
                phaseCRestoreItemDispatch(); phaseCRestoreItemCallbacks();
                return result;
            }), true);
            assert.deepEqual(await host.evaluate(() => phaseCItemEvents),
                [...(id === "scriptTonic" ? ["use"] : []), "actionResolved", "afterUse", "completion"]);
        }
        await host.evaluate(async () => {
            await BattleSystem.endEncounter("scripted");
            const session = TardQuestWorldRuntime;
            const save = await session.createSave({ name: "Phase C PP" });
            session.player.leader.spendMovePowerPoints("blast", 1);
            await session.loadSave(save.saveId);
        });
        assert.deepEqual(await host.evaluate(() => TardQuestWorldRuntime.player.party.map(member => member.getMovePowerPoints("blast"))), [4, 4]);
        return { pp: result.pp, hp: result.hp, enemy: result.enemy };
    };
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(() => Editor.testPreview.isReady && Editor.testPreview.activeRequestId === null &&
        document.getElementById("testPreviewFrame").contentWindow.TardQuestWorldRuntime?.map?.entities.some(entity => entity.placementId === "foes"));
    const frame = await (await page.locator("#testPreviewFrame").elementHandle()).contentFrame();
    let animated;
    await t.test("editor Test: player Move menu, retarget, AI, authored video, save/restore", async () => { animated = await exercise(frame, true); });
    await t.test("Test tab exit cancels a Move response without resuming presentation", async () => {
        await frame.evaluate(() => {
            const session = TardQuestWorldRuntime;
            const enemy = session.map.entities.find(entity => entity.placementId === "foes");
            for (const member of enemy.party) member.scriptOwner.scripts.events.actionResolved = {
                source: 'dialog "Interrupted response"' };
            window.phaseCCancelledPresentation = 0;
            const dispatch = BattleSystem.onMoveScript;
            BattleSystem.onMoveScript = (...args) => {
                if (args[1] === "afterUse") phaseCCancelledPresentation++;
                return dispatch(...args);
            };
            menu.closeAll(); BattleSystem.startEncounter(session.player, enemy);
        });
        await frame.waitForFunction(() => BattleSystem.isActive && GameControl.enabled && ! menu.isOpen());
        await frame.evaluate(() => {
            const actor = TardQuestWorldRuntime.player.leader;
            window.phaseCCancelledTarget = BattleSystem.enemyEntity.party.find(member => ! member.isDead());
            if (! BattleSystem.useMove(actor, "blast", phaseCCancelledTarget))
                throw new Error("Cancellation fixture could not queue its player Move");
            window.phaseCCancelledRound = BattleSystem.commit();
        });
        await frame.locator("#menu:not(.hidden)").getByText("Interrupted response", { exact: true }).waitFor();
        const committed = await frame.evaluate(() => ({
            pp: TardQuestWorldRuntime.player.leader.getMovePowerPoints("blast"),
            hp: phaseCCancelledTarget.stats.core.hp,
            starts: phaseCStarts.length,
        }));
        assert.equal(committed.pp, 3);
        assert.equal(committed.hp, 76);
        await frame.evaluate(() => {
            window.parent.retiredMoveResult = () => {
                return { active: BattleSystem.isActive, presentation: phaseCCancelledPresentation,
                    pp: TardQuestWorldRuntime.player.leader.getMovePowerPoints("blast"),
                    hp: phaseCCancelledTarget.stats.core.hp, starts: phaseCStarts.length };
            };
        });
        await page.locator('label[for="tabDefinitions"]').click();
        await page.waitForFunction(() => document.getElementById("testPreviewFrame").contentWindow.location.href === "about:blank");
        assert.deepEqual(await page.evaluate(() => retiredMoveResult()),
            { active: false, presentation: 0, ...committed });
    });
    await page.goto(`${origin}/game.html?world=phase-c.tqworld`);
    await page.waitForFunction(() => typeof TardQuestStandaloneRuntime?.start === "function");
    await page.locator("#startGameBtn").click();
    await page.waitForFunction(() => TardQuestWorldRuntime?.map?.entities.some(entity => entity.placementId === "foes"));
    await t.test("standalone: exported scripts and animation skipping preserve gameplay", async () => {
        assert.deepEqual(await exercise(page, false), animated);
    });
    assert.deepEqual(errors, []);
});
