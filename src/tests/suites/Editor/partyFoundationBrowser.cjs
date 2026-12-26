"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let firefox;
try { ({ firefox } = require("playwright")); } catch { /* Optional browser tooling. */ }

test("Firefox: explicit properties and saved randomness in editor Test and standalone", {
    skip: ! firefox && "Install Playwright and Firefox to run this check.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    let worldPackage;
    const server = http.createServer(async (request, response) => {
        const pathname = new URL(request.url, "http://localhost").pathname;
        if (pathname === "/foundation.tqworld" && worldPackage) {
            response.setHeader("Content-Type", "application/zip");
            response.end(worldPackage);
            return;
        }
        const filename = path.resolve(root, `.${pathname}`);
        if (! filename.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            const content = await fs.readFile(filename);
            response.setHeader("Content-Type", ({
                ".html": "text/html", ".js": "text/javascript",
                ".css": "text/css", ".woff": "font/woff",
            })[path.extname(filename)] ?? "application/octet-stream");
            response.end(content);
        } catch { response.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => {
        server.closeAllConnections();
        return new Promise(resolve => server.close(resolve));
    });
    const browser = await firefox.launch({ headless: true, firefoxUserPrefs: {
        "media.autoplay.default": 0,
        "media.autoplay.blocking_policy": 0,
    } });
    context.after(() => browser.close());
    context.diagnostic(`Firefox ${browser.version()}; authored Foundation World generated from current workspace.`);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    page.setDefaultTimeout(15000);
    const errors = [];
    const consoleErrors = [];
    const warnings = new Set();
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
        if (message.type() === "error") consoleErrors.push(message.text());
        if (message.type() === "warning") warnings.add(message.text());
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture?.initialized);
    const bytes = await page.evaluate(async () => {
        World.clear();
        const region = World.createRegion("Foundation");
        const first = World.createMap(region.id, "First", 5, 5);
        const second = World.createMap(region.id, "Second", 5, 5);
        first.setEntrance(2, 2, 0);
        second.setEntrance(2, 2, 0);
        World.setPartyMemberDefinition({ id: "hero", name: "Hero",
            baseStats: { maxHp: 10, luck: 4 },
            traits: { isPlayerCharacter: true, canUse: true } });
        World.playerPartyMemberDefinitionId = "hero";
        World.setPartyMemberDefinition({ id: "twin", name: "Twin",
            baseStats: { maxHp: 10, luck: 1, strength: 3 } });
        World.setRingDefinition({ id: "fortune", name: "Fortune",
            coreStatModifiers: { luck: 3 } });
        World.setItemDefinition({ id: "heal", name: "Foundation heal",
            effect: { type: "heal", amount: 5 },
            usePolicy: { contexts: ["exploration", "battle"],
                actor: { role: "partyMember", living: true, canUseItems: true },
                target: { kind: "member", allegiance: "sameParty", allowSelf: true,
                    living: true, wounded: true, required: true },
                consumption: "onSuccess", effectMode: "builtIn" },
            scripts: { events: {
                canUse: { source: 'return member hp event target is less than member max hp event target' },
                afterUse: { source: 'increment @player variable itemUses print "item {{ event name }}"' },
            } },
        });
        World.setEntityDefinition({ id: "keeper", name: "Keeper", scripts: {
            events: {
                touch: { source: `
                    set hero to @player party member 0
                    if hero is not @player party leader then return -1 end
                    set second to @player party member 1
                    set index to 2
                    set third to @player party member index
                    if @player party member 3 is not false then return -2 end
                    adjust second base core stat luck by 2
                    adjust third base core stat strength by 5
                    adjust hero base core stat maxHp by 5
                    heal party member hero 5 into recovered
                    increment @player variable reputation by 2
                    print "{{ hero base core stat maxHp }}:{{ recovered }}:{{ @player variable reputation }}"
                    print "luck {{ hero base core stat luck }}:{{ hero effective core stat luck }}"
                    return hero effective core stat maxHp
                ` },
                explode: { source: `
                    set lastActorWasPlayer to actor is @player
                    if lastActorWasPlayer then
                        set hero to @player party leader
                        set penalty to hero base core stat luck - 1
                        if penalty is greater than 10 then set penalty to 10 end
                        if penalty is greater than 0 then adjust hero base core stat luck by -penalty end
                    end
                    roll into decision return decision` },
                enter: { source: "trigger \"explode\" on entity" },
            },
        } });
        first.addEntityPlacement("keeper", 2, 1, { id: "keeper_1" });
        first.addPartyMemberAssignment("keeper_1", "twin");
        World.setEntityDefinition({ id: "sleeper", name: "Sleeper", scripts: {
            events: { touch: { source: `set patient to @player party member 2
                wait 150 milliseconds adjust patient base core stat strength by 100` } },
        } });
        first.addEntityPlacement("sleeper", 1, 1, { id: "sleeper_1" });
        World.setEntityDefinition({ id: "gambler", name: "Gambler", scripts: {
            events: { touch: { source: `
                set hero to actor party member 0
                roll between 1 and 6 into reward
                if reward is 1 then adjust hero base core stat maxHp by 5 end
                if reward is 2 then adjust hero base core stat maxHp by 10 end
                if reward is 3 then adjust hero base core stat defense by 1 end
                if reward is 4 then adjust hero base core stat defense by 2 end
                if reward is 5 then adjust hero base core stat persuasion by 1 end
                if reward is 6 then adjust hero base core stat persuasion by 2 end
                return reward` } },
        } });
        second.addEntityPlacement("gambler", 2, 1, { id: "gambler_1" });
        Editor.currentMapId = first.id;
        Editor.currentRegionId = region.id;
        Editor.definitionEditing.type = "entity";
        Editor.selectDefinition("keeper");
        Editor.updateMapSelectionControls();
        const blob = await TardQuestWorldPackage.create(World.toData());
        return [...new Uint8Array(await blob.arrayBuffer())];
    });
    worldPackage = Buffer.from(bytes);
    const digest = require("node:crypto").createHash("sha256").update(worldPackage).digest("hex");
    context.diagnostic(`Foundation .tqworld SHA-256: ${digest}`);

    await context.test("editor completion preserves property casing and reports qualifiers", async () => {
        await page.locator('label[for="tabDefinitions"]').click();
        const input = page.locator("#definitionSource_touch");
        await selectScriptSection(page, input);
        const original = await input.inputValue();
        const editor = page.locator(".bastard-code-editor").filter({ has: input });
        await input.evaluate(el => { const section = el.closest("details"); if (section) section.open = true; });
        await input.fill("return hero ");
        await input.pressSequentially("effective core stat max");
        assert.match(await editor.locator(".bce-completions").textContent(), /maxHp/);
        await input.press("Tab");
        assert.equal(await input.inputValue(), "return hero effective core stat maxHp");
        for (const [prefix, suffix] of [
            ["return @player ", "variable"], ["return @player party ", "leader"],
            ["return @player party ", "member"], ["return hero ", "base core stat"],
            ["return hero ", "effective core stat"],
        ]) {
            await input.fill(prefix);
            await input.pressSequentially(suffix.slice(0, 2));
            assert.match(await editor.locator(".bce-completions").textContent(), new RegExp(suffix));
        }
        await input.fill("return @player party member 0");
        assert.equal(await editor.locator(".bce-diagnostic").count(), 0);
        for (const [source, message] of [
            ["return @player effective core stat luck", /party leader or party member/],
            ["return @player party member -1", /zero-based/],
            ["return @player reputation", /variable/],
        ]) {
            await input.fill(source);
            const diagnostic = editor.locator(".bce-diagnostic").first();
            assert.match(await diagnostic.textContent(), message);
            const location = await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("keeper")).diagnostics[0].source);
            assert.equal(location.line, 1);
            assert.ok(location.column > 0);
            await diagnostic.click();
            assert.equal(await input.evaluate(element => document.activeElement === element), true);
            assert.ok(await input.evaluate(element => element.selectionEnd > element.selectionStart));
        }
        await input.fill(original);
        assert.equal(await page.evaluate(() => World.getScriptProgram(
            World.getEntityDefinition("keeper")).diagnostics.length), 0);
    });

    const exercise = async host => host.evaluate(async () => {
        const session = TardQuestWorldRuntime;
        const player = session.player;
        // Two independently created slots deliberately share one authored definition.
        for (let index = 0; index < 2; ++index) {
            const member = PartyMemberDefinitionRepository.create(session.world.getPartyMemberDefinition("twin"));
            member.name = `Twin ${index + 1}`;
            player.addPartyMember(member);
        }
        player.leader.equipped.ring.left = "fortune";
        const keeper = () => session.map.entities.find(entity => entity.placementId === "keeper_1");
        const used = keeper().onTouch(session.map, player);
        await new Promise(resolve => requestAnimationFrame(resolve));
        const afterUse = {
            result: used?.value,
            maxHp: player.leader.stats.core.maxHp,
            hp: player.leader.stats.core.hp,
            log: document.getElementById("battleLog").textContent,
            hud: { hp: document.getElementById("statHp").getAttribute("value"),
                maxHp: document.getElementById("statHp").getAttribute("max") },
            slots: player.party.map(member => ({ name: member.name,
                luck: member.stats.core.luck, strength: member.stats.core.strength,
                hp: member.stats.core.hp })),
        };
        // Repeat an invocation to prove persistent custom state.
        keeper().onTouch(session.map, player);
        const reputation = session.captureGameState().bridge.scripts.runtime.scopes
            .find(scope => scope.variables.reputation !== undefined).variables.reputation;
        keeper().onExplode(session.map, keeper());
        const npcLuck = player.leader.stats.core.luck;
        keeper().onEnter(session.map, player);
        const chainedActorWasPlayer = session.captureGameState().bridge.scripts.runtime.scopes
            .find(scope => scope.variables.lastActorWasPlayer !== undefined).variables.lastActorWasPlayer;
        const chainUsedSender = !chainedActorWasPlayer && player.leader.stats.core.luck === npcLuck;
        keeper().onExplode(session.map, player);
        const playerLuck = player.leader.stats.core.luck;
        const attribution = session.captureGameState().bridge.scripts.runtime.scopes
            .find(scope => scope.variables.lastActorWasPlayer !== undefined).variables.lastActorWasPlayer;
        player.party[1].stats.core.hp = 4;
        player.inventory.addItem("heal", 1);
        const itemReason = ItemUseCoordinator.validate(ITEMS.heal, player.leader,
            player.party[1], { context: "exploration" }, "heal").reason;
        const fullItemAllowed = scriptEventBridge.evaluateItemCanUse("heal", player.leader, player.party[2]);
        const itemUsed = await player.leader.useItem("heal", player.party[1], "exploration");
        const itemHp = player.party[1].stats.core.hp;
        const savedRecord = await session.createSave({ name: "Foundation RNG" });
        const saved = savedRecord.state;
        const expected = Array.from({ length: 5 }, () => keeper().onExplode(session.map, player).value);
        await session.loadSave(savedRecord.saveId);
        const actual = Array.from({ length: 5 }, () => keeper().onExplode(session.map, player).value);
        const restoredHp = session.player.leader.stats.core.hp;
        const beforeInvalid = session.captureGameState();
        const corrupt = structuredClone(saved);
        corrupt.bridge.scripts.runtime.randomState = -1;
        corrupt.player.party[0].stats.core.maxHp = 999;
        let invalidError;
        try { await session.restoreGameState(corrupt); } catch (error) { invalidError = error.message; }
        const unchanged = JSON.stringify(beforeInvalid) === JSON.stringify(session.captureGameState());
        const expectedNext = keeper().onExplode(session.map, player).value;
        await session.restoreGameState(beforeInvalid);
        try { await session.restoreGameState(corrupt); } catch { /* Expected. */ }
        const actualNext = keeper().onExplode(session.map, player).value;
        const randomBeforeMap = session.captureGameState().bridge.scripts.runtime.randomState;
        const nextMap = session.world.maps.find(map => map.id !== session.map.id);
        const pending = session.map.entities.find(entity => entity.placementId === "sleeper_1")
            .onTouch(session.map, player);
        await session.applyWorld({ worldData: session.world.toData(),
            startMapId: nextMap.id, preserveState: true });
        await pending.completion;
        const randomAfterMap = session.captureGameState().bridge.scripts.runtime.randomState;
        const transitionedMaxHp = session.player.leader.stats.core.maxHp;
        const gambler = session.map.entities.find(entity => entity.placementId === "gambler_1");
        const rewards = new Set();
        let gamblerValid = true;
        let gamblerError;
        for (let attempt = 0; attempt < 200 && rewards.size < 6; ++attempt) {
            const before = { ...session.player.leader.stats.core };
            const reward = gambler.onTouch(session.map, session.player)?.value;
            const [stat, delta] = [[], ["maxHp", 5], ["maxHp", 10], ["defense", 1],
                ["defense", 2], ["persuasion", 1], ["persuasion", 2]][reward] ?? [];
            if (! stat || session.player.leader.stats.core[stat] !== before[stat] + delta) {
                gamblerValid = false;
                gamblerError = { reward, stat, delta, before,
                    after: { ...session.player.leader.stats.core },
                    log: document.getElementById("battleLog").textContent };
                break;
            }
            rewards.add(reward);
        }
        return { afterUse, expected, actual, restoredHp, randomBeforeMap, randomAfterMap,
            reputation, npcLuck, playerLuck, attribution, chainUsedSender, itemUsed, itemHp, itemReason, fullItemAllowed,
            gamblerValid, gamblerError, rewards: [...rewards].sort(),
            itemLog: document.getElementById("battleLog").textContent,
            invalidError, unchanged, expectedNext, actualNext,
            afterCancellation: session.player.party[2].stats.core.strength,
            transitionedMaxHp };
    });
    const verify = result => {
        assert.equal(result.afterUse.result, 15);
        assert.equal(result.afterUse.maxHp, 15);
        assert.equal(result.afterUse.hp, 15);
        assert.match(result.afterUse.log, /15:5:2/);
        assert.match(result.afterUse.log, /luck 4:7/);
        assert.deepEqual(result.afterUse.hud, { hp: "15", maxHp: "15" });
        assert.deepEqual(result.afterUse.slots.slice(1), [
            { name: "Twin 1", luck: 3, strength: 3, hp: 10 },
            { name: "Twin 2", luck: 1, strength: 8, hp: 10 },
        ]);
        assert.equal(result.reputation, 4);
        assert.equal(result.npcLuck, 4);
        assert.equal(result.playerLuck, 1);
        assert.equal(result.attribution, true);
        assert.equal(result.chainUsedSender, true);
        assert.equal(result.itemUsed, true, JSON.stringify({ reason: result.itemReason, log: result.itemLog }));
        assert.equal(result.itemHp, 9);
        assert.equal(result.fullItemAllowed, false);
        assert.equal(result.gamblerValid, true, JSON.stringify(result.gamblerError));
        assert.deepEqual(result.rewards, [1, 2, 3, 4, 5, 6]);
        assert.deepEqual(result.actual, result.expected);
        assert.equal(result.restoredHp, 20);
        assert.match(result.invalidError, /random state/);
        assert.equal(result.unchanged, true);
        assert.equal(result.actualNext, result.expectedNext);
        assert.equal(result.afterCancellation, 13);
        assert.equal(result.randomAfterMap, result.randomBeforeMap);
        assert.equal(result.transitionedMaxHp, 20);
    };

    await context.test("editor Test executes and restores committed state", async () => {
        await page.locator('label[for="tabTest"]').click();
        await page.waitForFunction(() => Editor.testPreview.isReady &&
            Editor.testPreview.activeRequestId === null && Editor.testPreview.statusMessage.startsWith("Previewing"));
        await page.waitForFunction(() => document.getElementById("testPreviewFrame")
            .contentWindow.TardQuestWorldRuntime?.map?.entities
            .some(entity => entity.placementId === "keeper_1"));
        // Firefox may retain an about:blank automation Frame after preview applies.
        verify(await exercise({ evaluate: callback => page.locator("#testPreviewFrame").evaluate(
            (element, source) => element.contentWindow.eval(`(${source})()`), callback.toString()) }));
    });
    await context.test("standalone executes the same packaged World", async () => {
        await page.goto(`${origin}/game.html?world=foundation.tqworld`);
        await page.waitForFunction(() => typeof window.TardQuestStandaloneRuntime?.start === "function");
        await page.locator("#startGameBtn").click();
        await page.waitForFunction(() => window.TardQuestWorldRuntime?.map?.entities
            .some(entity => entity.placementId === "keeper_1"));
        verify(await exercise(page));
    });
    context.diagnostic(`Console warnings: ${JSON.stringify([...warnings])}`);
    assert.deepEqual(errors.filter(message => ! message.includes("user didn't interact")), []);
    assert.deepEqual(consoleErrors, []);
});
