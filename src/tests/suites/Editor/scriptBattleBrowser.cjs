"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const useFirefox = process.env.BASTARD_BROWSER === "firefox";
let browserEngine;
try {
    const playwright = require("playwright");
    browserEngine = useFirefox ? playwright.firefox : playwright.chromium;
} catch {
    // We keep browser tooling optional for the game's dependency-free tests.
}

test("party battle plans in the actual editor preview", {
    skip: ! browserEngine && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (request, response) => {
        const filename = path.resolve(root,
            `.${new URL(request.url, "http://localhost").pathname}`);
        if (! filename.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            const content = await fs.readFile(filename);
            const types = { ".js": "text/javascript", ".css": "text/css",
                ".html": "text/html", ".woff": "font/woff" };
            response.setHeader("Content-Type", types[path.extname(filename)] ??
                "application/octet-stream");
            response.end(content);
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const browser = await browserEngine.launch({
        executablePath: process.env.BASTARD_BROWSER_EXECUTABLE || undefined,
        headless: true,
        ...(useFirefox ? { firefoxUserPrefs: {
            "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0,
        } } : { args: ["--no-sandbox", "--disable-dev-shm-usage"] }),
    });
    context.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);
    await page.evaluate(() => {
        World.clear();
        const region = World.createRegion("Battle");
        const map = World.createMap(region.id, "Battle", 9, 9);
        World.setEntityDefinition({ id: "guard", name: "Guard", scripts: {
            events: { touch: { source: "start battle" } },
        } });
        World.setEntityDefinition({ id: "passive", name: "Passive" });
        World.setEntityDefinition({ id: "peaceful", name: "Peaceful", scripts: {
            events: { touch: { source: 'print "Hello"' } },
        } });
        Editor.definitionEditing.type = "partyMember";
        World.setPartyMemberDefinition({
            ...Editor.createDefinitionDefaults("fighter", "Fighter"),
            scripts: { events: { battlePlan: { source: "return false" } } } });
        const placement = map.addEntityPlacement("guard", 2, 4,
            { id: "guard_1" });
        map.addPartyMemberAssignment(placement.id, "fighter");
        const passive = map.addEntityPlacement("passive", 3, 4,
            { id: "passive_1" });
        map.addPartyMemberAssignment(passive.id, "fighter");
        const peaceful = map.addEntityPlacement("peaceful", 3, 5,
            { id: "peaceful_1" });
        map.addPartyMemberAssignment(peaceful.id, "fighter");
        map.setEntrance(4, 4, 0);
        Editor.currentMapId = map.id;
        Editor.currentRegionId = region.id;
        Editor.definitionEditing.type = "partyMember";
        Editor.selectDefinition("fighter");
    });
    await page.locator('label[for="tabDefinitions"]').click();
    await page.locator('label.editor-choice').filter({
        has: page.locator('input[value="partyMember"]'),
    }).click();
    for (const eventName of ["battlePlan", "actionResolved", "memberDeath", "battleEnd"]) {
        assert.equal(await page.locator(`#definitionSource_${eventName}`).count(), 1);
    }
    const source = 'set chosenMember to battle member with lowest hp "opponents" ' +
        'return attack chosenMember';
    await selectScriptSection(page, "#definitionSource_battlePlan");
    await page.locator("#definitionSource_battlePlan").fill(source);
    assert.equal(await page.evaluate(() => World.getPartyMemberDefinition(
        "fighter").scripts.events.battlePlan.source), source);
    const navigation = page.waitForEvent("framenavigated", frame =>
        frame.url().includes("editorPreview=1"));
    await page.locator('label[for="tabTest"]').click();
    const frame = await navigation;
    await frame.waitForFunction(() =>
        window.TardQuestEditorPreviewRuntime && World.maps.length > 0,
        null, { timeout: 10000 });
    const result = await frame.evaluate(async () => {
        const enemy = MAP.entities.find(entity =>
            entity.placementId === "guard_1");
        const player = MAP.entities.find(entity => entity.type === "player");
        const actor = enemy.party[0];
        BattleSystem.isActive = true;
        BattleSystem.playerEntity = player;
        BattleSystem.enemyEntity = enemy;
        BattleSystem.queuedMoves = [];
        // Queue checking avoids presenting the battle UI in this focused test.
        const previous = BattleSystem.onQueueMove;
        BattleSystem.onQueueMove = null;
        BattleSystem.queueEnemyMoves();
        const decision = BattleSystem.queuedMoves[0];
        const output = { count: enemy.party.length,
            type: decision.type, actor: decision.actor === actor,
            target: decision.target === player.party[0],
            parent: actor.parent === enemy };
        BattleSystem.isActive = false;
        BattleSystem.queuedMoves = [];
        const onEncounter = BattleSystem.onEncounter;
        BattleSystem.onEncounter = null;
        const passive = MAP.entities.find(entity =>
            entity.placementId === "passive_1");
        output.passive = typeof passive.onTouch !== "function" &&
            typeof passive.onEnter !== "function" && ! passive.isAutonomous;
        const peaceful = MAP.entities.find(entity =>
            entity.placementId === "peaceful_1");
        peaceful.onTouch(MAP, player);
        output.peaceful = ! BattleSystem.isActive;
        const invocation = enemy.onTouch(MAP, player);
        await invocation.completion;
        output.encounter = BattleSystem.isActive &&
            BattleSystem.enemyEntity === enemy &&
            BattleSystem.queuedMoves[0].type === "attack";
        BattleSystem.onEncounter = onEncounter;
        BattleSystem.onQueueMove = previous;
        BattleSystem.isActive = false;
        BattleSystem.queuedMoves = [];
        return output;
    });
    assert.deepEqual(result, { count: 1, type: "attack", actor: true,
        target: true, parent: true, passive: true, peaceful: true, encounter: true });
    await context.test("battle start rejects NPC touches and existing fights", async () => {
        const result = await frame.evaluate(async () => {
            const enemy = MAP.entities.find(entity => entity.placementId === "guard_1");
            const npc = MAP.entities.find(entity => entity.placementId === "passive_1");
            const previousStart = BattleSystem.startEncounter;
            let starts = 0;
            BattleSystem.startEncounter = () => { ++starts; };
            const npcInvocation = enemy.onTouch(MAP, npc);
            await npcInvocation.completion;
            const npcStarted = BattleSystem.isActive;
            BattleSystem.isActive = true;
            const busyInvocation = enemy.onTouch(MAP, playerEntity);
            await busyInvocation.completion;
            BattleSystem.isActive = false;
            const previousParty = enemy.party;
            enemy.party = [];
            const emptyInvocation = enemy.onTouch(MAP, playerEntity);
            await emptyInvocation.completion;
            enemy.party = previousParty;
            BattleSystem.startEncounter = previousStart;
            return { npcStarted, starts, npcResult: npcInvocation.cancelled ?? false,
                busyStarted: busyInvocation.cancelled ?? false };
        });
        assert.deepEqual(result, { npcStarted: false, starts: 0, npcResult: false,
            busyStarted: false });
    });
    await context.test("retiring Touch before its deferred start prevents a battle", async () => {
        const result = await frame.evaluate(async () => {
            const enemy = MAP.entities.find(entity => entity.placementId === "guard_1");
            const placement = MAP.getEntityPlacement("guard_1");
            const previousEncounter = BattleSystem.onEncounter;
            BattleSystem.onEncounter = null;
            const first = enemy.onTouch(MAP, playerEntity);
            const previousProgram = enemy.scriptProgram;
            placement.scripts.events.touch = { source: 'print "No battle"' };
            // A live incarnation retains its compiled source for lifecycle cleanup.
            // Replace that captured program explicitly to test interaction retirement.
            enemy.scriptProgram = World.getScriptProgram(placement).program;
            const second = enemy.onTouch(MAP, playerEntity);
            await first.completion;
            delete placement.scripts.events.touch;
            enemy.scriptProgram = previousProgram;
            BattleSystem.onEncounter = previousEncounter;
            return { cancelled: first.cancelled, active: BattleSystem.isActive,
                output: second.output };
        });
        assert.deepEqual(result, { cancelled: true, active: false,
            output: ["No battle"] });
    });
    await context.test("resolved actions wait for dialogue before battle presentation", async () => {
        await frame.evaluate(() => {
            const enemy = MAP.entities.find(entity => entity.placementId === "guard_1");
            const hero = playerEntity.party[0];
            const target = enemy.party[0];
            target.scriptDefaults.scripts.events.actionResolved = { source:
                'dialog "Battle reaction" set resolvedType to event actionType' };
            target.scriptDefaults.scripts.events.memberDeath = { source:
                'set fallen to event deceased set fallenName to member name fallen' };
            target.stats.core.hp = 1;
            window.savedAttackEnd = BattleSystem.onAttackEnd;
            BattleSystem.onAttackEnd = () => { window.responsePresentation = true; };
            BattleSystem.attackRestricted = () => false;
            BattleSystem.playerEntity = playerEntity;
            BattleSystem.enemyEntity = enemy;
            BattleSystem.responseRoster = { player: [...playerEntity.party], enemy: [...enemy.party] };
            BattleSystem._responseDeaths = new Set();
            BattleSystem.isActive = true;
            window.responsePresentation = false;
            window.responseAction = BattleSystem.performAttack(hero, target);
        });
        const dialog = frame.locator("#menu:not(.hidden)");
        await dialog.getByText("Battle reaction", { exact: true }).waitFor();
        assert.equal(await frame.evaluate(() => window.responsePresentation), false);
        assert.equal(await frame.evaluate(() => GameControl.isScriptInputLocked()), true);
        await dialog.getByText("Continue", { exact: true }).click();
        assert.equal(await frame.evaluate(async () => {
            await window.responseAction;
            BattleSystem.onAttackEnd = window.savedAttackEnd;
            BattleSystem.isActive = false;
            return window.responsePresentation && BattleSystem.responsePending === 0;
        }), true);
    });
    await context.test("run presentation honors the engine failure result", async () => {
        const result = await frame.evaluate(() => {
            const previousPlay = battlePresentationController.play;
            const previousNext = BattleSystem.nextMove;
            const previousEnd = BattleSystem.endEncounter;
            let advanced = 0;
            let ended = 0;
            battlePresentationController.play = options => {
                options.onFinish?.();
                return Promise.resolve();
            };
            BattleSystem.nextMove = () => { ++advanced; };
            BattleSystem.endEncounter = () => { ++ended; };
            try {
                BattleSystem.onRunEnd(playerEntity.party[0], false);
                return { advanced, ended };
            } finally {
                battlePresentationController.play = previousPlay;
                BattleSystem.nextMove = previousNext;
                BattleSystem.endEncounter = previousEnd;
            }
        });
        assert.deepEqual(result, { advanced: 0, ended: 0 });
    });
    await context.test("leaving Test cancels a suspended battle response", async () => {
        await page.evaluate(() => { window.retiredBattlePresentations = 0; });
        await frame.evaluate(() => {
            const enemy = MAP.entities.find(entity => entity.placementId === "guard_1");
            const target = enemy.party[0];
            target.stats.core.hp = 10;
            menu.closeAll();
            BattleSystem.isActive = true;
            BattleSystem._responseDeaths = new Set();
            const parentWindow = window.parent;
            BattleSystem.onAttackEnd = () => { parentWindow.retiredBattlePresentations++; };
            window.responseAction = BattleSystem.performAttack(playerEntity.party[0], target);
        });
        await frame.locator("#menu:not(.hidden)")
            .getByText("Battle reaction", { exact: true }).waitFor();
        assert.equal(await frame.evaluate(() => GameControl.isScriptInputLocked()), true);
        await page.locator('label[for="tabDefinitions"]').click();
        await page.waitForFunction(() => ! Editor.testPreview.isActive &&
            document.getElementById("testPreviewFrame").getAttribute("src") === "about:blank");
        const navigation = page.waitForEvent("framenavigated", candidate => candidate.url().includes("editorPreview=1"));
        await page.locator('label[for="tabTest"]').click();
        const fresh = await navigation;
        await fresh.waitForFunction(() => window.TardQuestEditorPreviewRuntime && World.maps.length > 0);
        assert.equal(await fresh.evaluate(() => scriptEventBridge.menus.inputLocked), false);
        assert.equal(await page.evaluate(() => window.retiredBattlePresentations), 0);
    });
    assert.deepEqual(errors, []);
});
