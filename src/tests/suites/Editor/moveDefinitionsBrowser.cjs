"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
let firefox;
try { ({ firefox } = require("playwright")); } catch { /* Optional browser tooling. */ }

test("Firefox: authored Moves and independent Power Points in editor, Test, and standalone", {
    skip: ! firefox && "Install Playwright and Firefox to run this acceptance check.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    let packagedWorld;
    const server = http.createServer(async (request, response) => {
        const pathname = new URL(request.url, "http://localhost").pathname;
        if (pathname === "/moves.tqworld" && packagedWorld) {
            response.setHeader("Content-Type", "application/zip"); response.end(packagedWorld); return;
        }
        const filename = path.resolve(root, `.${pathname}`);
        if (! filename.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
        try {
            const contents = await fs.readFile(filename);
            response.setHeader("Content-Type", ({ ".html": "text/html", ".js": "text/javascript",
                ".css": "text/css", ".woff": "font/woff" })[path.extname(filename)] ?? "application/octet-stream");
            response.end(contents);
        } catch { response.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const browser = await firefox.launch({ headless: true, firefoxUserPrefs: {
        "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0,
    } });
    context.after(() => browser.close());
    context.diagnostic(`Firefox ${browser.version()}; current workspace authored Moves fixture.`);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    page.setDefaultTimeout(15000);
    const errors = [];
    const warnings = new Set();
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
        if (message.type() === "error") errors.push(message.text());
        if (message.type() === "warning") warnings.add(message.text());
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.informationArchitecture?.initialized);
    await page.evaluate(() => {
        window.phaseBAlerts = [];
        window.alert = message => phaseBAlerts.push(message);
        window.confirm = () => true;
        World.clear(); World.name = "Moves acceptance";
        const region = World.createRegion("Moves");
        for (const name of ["First", "Second"]) World.createMap(region.id, name, 5, 5).setEntrance(2, 2, 0);
        World.setPartyMemberDefinition({ id: "hero", name: "Hero", baseStats: { maxHp: 10 },
            traits: { isPlayerCharacter: true, canUse: true }, learnedMoves: [] });
        World.playerPartyMemberDefinitionId = "hero";
        World.setPartyConfigurationDefinition({ id: "casters", name: "Casters", variants: [{
            id: "default", name: "Default", members: ["inherited", "replacement", "empty"].map(slotId => ({
                slotId, definitionId: "hero", overrides: { name: slotId },
            })) }] });
        World.setEntityDefinition({ id: "caster", name: "Caster", partyConfigurationId: "casters",
            scripts: { events: {
                touch: { source: `set hero to @player party leader
                    spend member move power points hero "arc bolt" 2 into spent
                    adjust member move maximum power points hero "arc bolt" 1
                    forget member move hero "heal"
                    learn member move hero "heal"
                    set npc to entity party member 0
                    spend member move power points npc "arc bolt" 1
                    return member move power points hero "arc bolt"` },
                enter: { source: `spawn entity "caster" at cell 3 3 facing north into spawned
                    set clone to spawned party member 0
                    spend member move power points clone "arc bolt" 3
                    return member move power points clone "arc bolt"` },
                explode: { source: "roll into value return value" },
            } } });
        World.maps[0].addEntityPlacement("caster", 2, 1, { id: "caster_1" });
        Editor.currentMapId = World.maps[0].id; Editor.currentRegionId = region.id;
        Editor.updateMapSelectionControls();
    });
    await page.locator('label[for="tabDefinitions"]').click();
    const choose = async type => {
        const group = await page.evaluate(type => Editor.getDefinitionGroupForType(type), type);
        await page.locator(`[data-definition-group-button="${group}"]`).click();
        await page.locator("label.editor-choice").filter({ has: page.locator(`input[name="definition-type"][value="${type}"]`) }).click();
    };
    const identity = page.locator("#definitionEditor").getByLabel("ID", { exact: true });
    const change = async (locator, value) => { await locator.fill(String(value)); await locator.press("Tab"); };

    await context.test("Move CRUD, ordinary IDs, fields, and navigation order", async () => {
        assert.deepEqual(await page.locator('[data-definition-group="entities"] input').evaluateAll(
            inputs => inputs.map(input => input.value)), ["entity", "partyMember", "partyConfiguration"]);
        await choose("move"); await page.locator("#newDefinition").click();
        await change(identity, "spark burst");
        await change(page.locator('#definitionEditor input[data-definition-primary-field]'), "Spark");
        await change(page.locator("#movePowerPoints"), 8);
        await change(page.locator("#moveSpeedModifier"), -2);
        await change(page.locator("#moveDescription"), "A finite learned move.");
        await page.locator("#moveTargetPolicy").selectOption("singleEnemy");
        await page.locator("#duplicateDefinition").click();
        assert.equal(await page.evaluate(() => World.getMoveDefinitions().length), 2);
        await page.locator("#deleteDefinition").click();
        assert.equal(await page.evaluate(() => World.getMoveDefinitions().length), 1);
        await page.locator("#newDefinition").click();
        await change(identity, "heal");
        await change(page.locator('#definitionEditor input[data-definition-primary-field]'), "Heal");
        await change(page.locator("#movePowerPoints"), 5);
        await page.locator("#moveTargetPolicy").selectOption("singleAlly");
        await choose("partyMember"); await choose("move");
        await page.locator("#definitionList").selectOption("spark burst");
        assert.equal(await page.locator("#movePowerPoints").inputValue(), "8");
        assert.equal(await page.locator("#moveSpeedModifier").inputValue(), "-2");
        assert.equal(await page.locator("#moveDescription").inputValue(), "A finite learned move.");
    });

    await context.test("ordered learned moves, PP overrides, rename references, and deletion protection", async () => {
        await choose("partyMember"); await page.locator("#definitionList").selectOption("hero");
        const list = page.locator("#definitionEditor .learned-moves-editor");
        await list.locator(".learned-move-picker").selectOption("spark burst");
        await list.getByRole("button", { name: "Add Move", exact: true }).click();
        await list.locator(".learned-move-picker").selectOption("heal");
        await list.getByRole("button", { name: "Add Move", exact: true }).click();
        await list.getByRole("button", { name: "Up learned move heal", exact: true }).click();
        await change(list.getByLabel("Maximum Power Points for spark burst", { exact: true }), 12);
        await change(list.getByLabel("Starting Power Points for spark burst", { exact: true }), 5);
        // Identity edits must not discard move edits made by another section.
        await change(page.locator('#definitionEditor input[data-definition-primary-field]'), "Hero Mage");
        assert.deepEqual(await page.evaluate(() => World.getPartyMemberDefinition("hero").learnedMoves), [
            { moveId: "heal" }, { moveId: "spark burst", maxPowerPoints: 12, currentPowerPoints: 5 }]);
        await choose("move"); await page.locator("#definitionList").selectOption("spark burst");
        assert.match(await page.locator(".move-usage").textContent(), /Hero Mage/);
        await page.locator("#deleteDefinition").click();
        assert.match(await page.evaluate(() => phaseBAlerts.at(-1)), /Cannot delete/);
        await change(identity, "arc bolt");
        assert.equal(await page.evaluate(() => World.getPartyMemberDefinition("hero").learnedMoves[1].moveId), "arc bolt");
    });

    await context.test("configuration inheritance, explicit replacements, and move resource completion", async () => {
        await choose("partyConfiguration"); await page.locator("#definitionList").selectOption("casters");
        for (const slot of ["replacement", "empty"]) {
            const card = page.locator(`.party-member-card[data-slot-id="${slot}"]`);
            if (await card.locator(".party-member-disclosure").getAttribute("aria-expanded") !== "true") {
                await card.locator(".party-member-disclosure").click();
            }
            const group = card.locator("details.party-member-override-group").filter({ has: page.locator(".learned-moves-editor") });
            await group.evaluate(element => { element.open = true; });
            await card.locator(".learned-moves-mode").selectOption("replace");
            await card.getByRole("button", { name: "Remove learned move arc bolt", exact: true }).click();
            if (slot === "empty") await card.getByRole("button", { name: "Remove learned move heal", exact: true }).click();
            else {
                await change(card.getByLabel("Maximum Power Points for heal", { exact: true }), 6);
                await change(card.getByLabel("Starting Power Points for heal", { exact: true }), 2);
            }
        }
        assert.deepEqual(await page.evaluate(() => World.getPartyConfigurationDefinition("casters").variants[0]
            .members.map(member => member.overrides.learnedMoves ?? "inherit")), [
            "inherit", [{ moveId: "heal", maxPowerPoints: 6, currentPowerPoints: 2 }], []]);
        await choose("entity");
        await page.locator('#entityDefinitionList [data-definition-id="caster"]')
            .click();
        const input = page.locator("#definitionSource_touch");
        await input.evaluate(el => { const section = el.closest("details"); if (section) section.open = true; });
        await selectScriptSection(page, input);
        const original = await input.inputValue();
        const editor = page.locator(".bastard-code-editor").filter({ has: input });
        await input.fill('set hero to @player party leader\nspend member move power points hero ');
        await input.pressSequentially('"a');
        assert.match(await editor.locator(".bce-completions").textContent(), /arc bolt/);
        await input.fill('learn member move hero "arc bolt"');
        await input.fill(original);
        assert.equal(await page.evaluate(() => World.getScriptProgram(World.getEntityDefinition("caster"))
            .diagnostics.length), 0);
    });

    await context.test("editor package export and import preserve authored data", async () => {
        const exported = await page.evaluate(async () => {
            const original = World.toData();
            let blob;
            const download = Editor.downloadWorldFile;
            Editor.downloadWorldFile = value => { blob = value; };
            const saved = await Editor.saveWorldFile(true);
            Editor.downloadWorldFile = download;
            const bytes = [...new Uint8Array(await blob.arrayBuffer())];
            World.clear();
            const loaded = await Editor.loadWorldFile(new File([blob], "moves.tqworld", { type: "application/zip" }));
            return { saved, loaded, same: JSON.stringify(original) === JSON.stringify(World.toData()), bytes };
        });
        assert.equal(exported.saved, true); assert.equal(exported.loaded, true); assert.equal(exported.same, true);
        packagedWorld = Buffer.from(exported.bytes);
        await fs.writeFile(path.join(os.tmpdir(), "tardquest-phase-b-moves.tqworld"), packagedWorld);
        context.diagnostic(`Moves .tqworld SHA-256: ${require("node:crypto").createHash("sha256")
            .update(packagedWorld).digest("hex")}`);
    });

    const exercise = async host => host.evaluate(async () => {
        const session = TardQuestWorldRuntime;
        const player = session.player;
        const companion = PartyMemberDefinitionRepository.create(session.world.getPartyMemberDefinition("hero"), session.world);
        companion.name = "Companion"; player.addPartyMember(companion);
        const caster = () => session.map.entities.find(entity => entity.placementId === "caster_1");
        const moves = member => member.getLearnedMoves();
        const initial = { player: moves(player.leader), companion: moves(companion),
            npc: caster().party.map(moves) };
        const value = caster().onTouch(session.map, player).value;
        const clonedValue = caster().onEnter(session.map, player).value;
        const record = await session.createSave({ name: "Move checkpoint" });
        const expectedPlayer = player.party.map(moves);
        const expectedNpc = caster().party.map(moves);
        const expectedRandom = caster().onExplode(session.map, player).value;
        caster().onTouch(session.map, player);
        await session.loadSave(record.saveId);
        const restored = { player: player.party.map(moves), npc: caster().party.map(moves),
            spawned: session.map.entities.find(entity => entity.runtimeEntityId)?.party.map(moves),
            random: caster().onExplode(session.map, player).value };
        const before = JSON.stringify(session.captureGameState());
        const corrupt = structuredClone(record.state);
        corrupt.player.party[1].learnedMoves[0].maxPowerPoints = -1;
        corrupt.player.party[0].stats.core.luck = 999;
        let invalidMessage;
        try { await session.restoreGameState(corrupt); } catch (error) { invalidMessage = error.message; }
        const unchanged = before === JSON.stringify(session.captureGameState());
        const firstMap = session.map.id;
        const otherMap = session.world.maps.find(map => map.id !== firstMap).id;
        await session.applyWorld({ worldData: session.world.toData(), startMapId: otherMap, preserveState: true });
        await session.applyWorld({ worldData: session.world.toData(), startMapId: firstMap, preserveState: true });
        return { initial, value, clonedValue, expectedPlayer, expectedNpc, expectedRandom, restored,
            invalidMessage, unchanged, afterTransition: { player: player.party.map(moves), npc: caster().party.map(moves) },
            authored: session.world.getPartyMemberDefinition("hero").learnedMoves,
            noCastButton: ! [...document.querySelectorAll("button")].some(button => /^(Cast|Use Move)$/.test(button.textContent)) };
    });
    const verify = result => {
        const starting = [{ moveId: "heal", currentPowerPoints: 5, maxPowerPoints: 5 },
            { moveId: "arc bolt", currentPowerPoints: 5, maxPowerPoints: 12 }];
        assert.deepEqual(result.initial.player, starting);
        assert.deepEqual(result.initial.companion, starting);
        assert.deepEqual(result.initial.npc, [starting,
            [{ moveId: "heal", currentPowerPoints: 2, maxPowerPoints: 6 }], []]);
        assert.equal(result.value, 3); assert.equal(result.clonedValue, 2);
        assert.deepEqual(result.expectedPlayer[1], starting);
        assert.deepEqual(result.expectedPlayer[0], [
            { moveId: "arc bolt", currentPowerPoints: 3, maxPowerPoints: 13 },
            { moveId: "heal", currentPowerPoints: 5, maxPowerPoints: 5 }]);
        assert.deepEqual(result.restored.player, result.expectedPlayer);
        assert.deepEqual(result.restored.npc, result.expectedNpc);
        assert.equal(result.restored.spawned[0][1].currentPowerPoints, 2);
        assert.equal(result.restored.random, result.expectedRandom);
        assert.match(result.invalidMessage, /Power Points/); assert.equal(result.unchanged, true);
        assert.deepEqual(result.afterTransition, { player: result.expectedPlayer, npc: result.expectedNpc });
        assert.deepEqual(result.authored, [{ moveId: "heal" },
            { moveId: "arc bolt", maxPowerPoints: 12, currentPowerPoints: 5 }]);
        assert.equal(result.noCastButton, true);
    };
    await context.test("editor Test runs independent member moves and restores both save paths", async () => {
        await page.locator('label[for="tabTest"]').click();
        await page.waitForFunction(() => Editor.testPreview.isReady &&
            Editor.testPreview.activeRequestId === null && Editor.testPreview.statusMessage.startsWith("Previewing"));
        await page.waitForFunction(() => document.getElementById("testPreviewFrame")
            .contentWindow.TardQuestWorldRuntime?.map?.entities
            .some(entity => entity.placementId === "caster_1"));
        // Resolve the same-origin preview window after the editor's ready/apply
        // handshake, including when Firefox retains the initial about:blank Frame.
        verify(await exercise({ evaluate: callback => page.locator("#testPreviewFrame").evaluate(
            (element, source) => element.contentWindow.eval(`(${source})()`), callback.toString()) }));
    });
    await context.test("standalone runs the exported World and preserves the same PP state", async () => {
        await page.goto(`${origin}/game.html?world=moves.tqworld`);
        await page.waitForFunction(() => typeof window.TardQuestStandaloneRuntime?.start === "function");
        await page.locator("#startGameBtn").click();
        await page.waitForFunction(() => window.TardQuestWorldRuntime?.map?.entities
            .some(entity => entity.placementId === "caster_1"));
        verify(await exercise(page));
    });
    context.diagnostic(`Firefox warnings: ${JSON.stringify([...warnings])}`);
    assert.deepEqual(errors, []);
});
