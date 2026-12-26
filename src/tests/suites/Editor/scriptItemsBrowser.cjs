"use strict";
const { installPreviewScriptFixture } = require("../../helpers/previewScriptFixtures.cjs");
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("healing items in the actual editor and preview", {
    skip: ! browserType && "Install Playwright to run browser checks.",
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
    context.after(() => {
        server.closeAllConnections();
        return new Promise(resolve => server.close(resolve));
    });
    const browser = await launchEditorBrowser(browserType, context);
    context.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);
    await page.evaluate(() => {
        World.clear();
        const region = World.createRegion("Items");
        const map = World.createMap(region.id, "Items", 9, 9);
        World.setEntityDefinition({ id: "guard", name: "Guard" });
        const smallHeal = Editor.createInventoryDefinitionDefaults(
            "small", "Small heal");
        smallHeal.price = 8;
        World.setItemDefinition(smallHeal);
        Editor.definitionEditing.type = "partyMember";
        World.setPartyMemberDefinition(Editor.createDefinitionDefaults(
            "healer", "Healer"));
        World.setPartyMemberDefinition(Editor.createDefinitionDefaults("player", "Player"));
        World.playerPartyMemberDefinitionId = "player";
        const placement = map.addEntityPlacement("guard", 2, 4,
            { id: "guard_1" });
        map.addPartyMemberAssignment(placement.id, "healer");
        map.setEntrance(4, 4, 0);
        Editor.currentMapId = map.id;
        Editor.currentRegionId = region.id;
        Editor.definitionEditing.selectedIds.entity = "guard";
        Editor.definitionEditing.selectedIds.item = "small";
        Editor.definitionEditing.selectedIds.partyMember = "healer";
    });
    await page.locator('label[for="tabDefinitions"]').click();
    const chooseType = async type => {
        const group = await page.evaluate(type => Editor.getDefinitionGroupForType(type), type);
        await page.locator(`[data-definition-group-button="${group}"]`).click();
        await page.locator("label.editor-choice").filter({ has: page.locator(`input[name="definition-type"][value="${type}"]`) }).click();
    };
    await chooseType("item");
    await page.locator("#itemEffectType").selectOption("heal");
    await page.locator("#itemHealAmount").fill("5");
    await page.locator("#itemHealAmount").press("Tab");
    await page.locator("#itemUseBattle").check();
    await page.locator("#itemUseTarget").selectOption("member");
    await page.locator("#itemUseWoundedTarget").check();
    await page.locator("#itemUseRequiredTarget").check();
    assert.deepEqual(await page.evaluate(() => World.getItemDefinition(
        "small").effect), { type: "heal", amount: 5 });
    await selectScriptSection(page, "#definitionSource_afterUse");
    await page.locator("#definitionSource_afterUse").fill(
        'increment uses by 1 print "used {{ uses }}: {{ member name event actor }} {{ member hp event target }}"');
    assert.equal(await page.evaluate(() => World.getScriptProgram(
        World.getItemDefinition("small")).diagnostics.length), 0);
    await chooseType("entity");
    await page.locator('[data-starting-item="small"]').fill("2");
    await page.locator('[data-starting-item="small"]').press("Tab");
    await chooseType("partyMember");
    await page.locator("#partyMemberCanUseItems").check();
    await selectScriptSection(page, "#definitionSource_battlePlan");
    await page.locator("#definitionSource_battlePlan").fill(
        'set chosenMember to battle member with most missing hp "allies" ' +
        'return use "small" item on chosenMember');
    const navigation = page.waitForEvent("framenavigated", frame =>
        frame.url().includes("editorPreview=1"));
    await page.locator('label[for="tabTest"]').click();
    const frame = await navigation;
    await frame.waitForFunction(() =>
        window.TardQuestEditorPreviewRuntime && World.maps.length > 0,
        null, { timeout: 10000 });
    await installPreviewScriptFixture(frame);
    const result = await frame.evaluate(async () => {
        menu.closeAll();
        const printed = [];
        const originalLog = updateBattleLog;
        updateBattleLog = message => {
            printed.push(message);
            originalLog(message);
        };
        const entity = MAP.entities.find(item => item.placementId === "guard_1");
        const placement = MAP.getEntityPlacement("guard_1");
        window.setFixtureEventSource("guard_1", "touch", 'set initialStock to quantity of "small" items ' +
            'call give 1 "small" item into added ' +
            'call take 1 "small" item into removed ' +
            'call give 5 bitcoins to @player into paid ' +
            'call sell 1 "small" item to @player for 4 bitcoins into sold ' +
            'call buy 1 "small" item from @player for 3 bitcoins into bought ' +
            'set playerMoney to quantity of bitcoins in inventory of @player ' +
            'set merchantMoney to quantity of bitcoins');
        scriptEventBridge.dispatch(placement, entity, "touch", MAP,
            playerEntity);
        const inventoryVariables = scriptEventBridge.inspectEntity(
            MAP.id, "guard_1"
        ).variables;
        playerEntity.inventory.giveBitcoins(20);
        window.setFixtureEventSource("guard_1", "touch", 'call trade with @player selling at 125 percent ' +
            'and buying at 40 percent into tradeOutcome');
        const tradeInvocation = scriptEventBridge.dispatch(placement, entity,
            "touch", MAP, playerEntity);
        await new Promise(resolve => setTimeout(resolve, 0));
        menu.select(0);
        menu.select(0);
        const buyPrice = menu.getActiveMenu().getOptions(
            menu.getMenuData())[0].trailText;
        menu.select(0);
        document.getElementById("playerTextInput").value = "1";
        GameControl.handlePlayerTextInput();
        await new Promise(resolve => setTimeout(resolve, 250));
        menu.close();
        menu.close();
        menu.select(1);
        menu.select(0);
        const sellPrice = menu.getActiveMenu().getOptions(
            menu.getMenuData())[0].trailText;
        menu.select(0);
        document.getElementById("playerTextInput").value = "1";
        GameControl.handlePlayerTextInput();
        await new Promise(resolve => setTimeout(resolve, 250));
        menu.closeAll();
        await tradeInvocation.completion;
        const tradeVariables = scriptEventBridge.inspectEntity(
            MAP.id, "guard_1"
        ).variables;
        const tradeMenuState = {
            buyPrice,
            sellPrice,
            outcome: tradeVariables.tradeOutcome,
            merchantStock: entity.inventory.contents.items.small,
            playerStock: playerEntity.inventory.contents.items.small ?? 0,
            merchantMoney: entity.inventory.contents.bitcoins,
            playerMoney: playerEntity.inventory.contents.bitcoins,
        };
        const actor = entity.party[0];
        actor.stats.core.hp = 7;
        BattleSystem.isActive = true;
        BattleSystem.playerEntity = playerEntity;
        BattleSystem.enemyEntity = entity;
        BattleSystem.queuedMoves = [];
        const onQueueMove = BattleSystem.onQueueMove;
        BattleSystem.onQueueMove = null;
        BattleSystem.queueEnemyMoves();
        const move = BattleSystem.queuedMoves[0];
        let presented = 0;
        const onUseItemEnd = BattleSystem.onUseItemEnd;
        BattleSystem.onUseItemEnd = () => { ++presented; };
        const success = await BattleSystem.performUseItem(actor,
            move.itemId, move.target);
        const output = { type: move.type, success, presented,
            hp: actor.stats.core.hp, stock: entity.inventory.contents.items.small };
        output.inventoryHelpers = {
            initialStock: inventoryVariables.initialStock,
            added: inventoryVariables.added,
            removed: inventoryVariables.removed,
            paid: inventoryVariables.paid,
            sold: inventoryVariables.sold,
            bought: inventoryVariables.bought,
            playerMoney: inventoryVariables.playerMoney,
            merchantMoney: inventoryVariables.merchantMoney,
        };
        output.tradeMenu = tradeMenuState;
        output.usePrinted = printed.includes("used 1: Healer 10");
        const failed = await actor.useItem("small", actor, "battle");
        output.failedUse = failed;
        output.usePrintCount = printed.filter(message =>
            message.startsWith("used ")).length;
        BattleSystem.onQueueMove = onQueueMove;
        BattleSystem.onUseItemEnd = onUseItemEnd;
        BattleSystem.isActive = false;
        BattleSystem.queuedMoves = [];
        const payload = { worldData: World.toData(), startMapId: MAP.id,
            preserveState: true };
        await window.TardQuestEditorPreviewRuntime.applyWorld(payload);
        const reapplied = MAP.entities.find(item => item.placementId === "guard_1");
        output.preservedStock = reapplied.inventory.contents.items.small;
        reapplied.party[0].stats.core.hp = 7;
        await reapplied.party[0].useItem("small", reapplied.party[0], "battle");
        output.preservedUses = printed.includes("used 2: Healer 10");
        updateBattleLog = originalLog;
        payload.preserveState = false;
        await window.TardQuestEditorPreviewRuntime.applyWorld(payload);
        const reset = MAP.entities.find(item => item.placementId === "guard_1");
        output.resetStock = reset.inventory.contents.items.small;
        output.resetHp = reset.party[0].stats.core.hp;
        return output;
    });
    assert.deepEqual(result, { type: "use item", success: true,
        presented: 1, hp: 10, stock: 1, preservedStock: 1,
        resetStock: 2, resetHp: 10, usePrinted: true,
        failedUse: false, usePrintCount: 1, preservedUses: true,
        inventoryHelpers: {
            initialStock: 2,
            added: true,
            removed: true,
            paid: true,
            sold: true,
            bought: true,
            playerMoney: 4,
            merchantMoney: 1,
        },
        tradeMenu: {
            buyPrice: "10 BTC each",
            sellPrice: "3 BTC each",
            outcome: "completed",
            merchantStock: 2,
            playerStock: 0,
            merchantMoney: 8,
            playerMoney: 17,
        } });
    assert.deepEqual(errors, []);
});
