"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("equipment event editors and live preview", {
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
    const browser = await launchEditorBrowser(browserType, context);
    context.after(async () => {
        await browser.close();
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);
    await page.evaluate(() => {
        World.clear();
        const region = World.createRegion("Equipment");
        const map = World.createMap(region.id, "Equipment", 9, 9);
        World.setEntityDefinition({ id: "guard", name: "Guard" });
        Editor.definitionEditing.type = "partyMember";
        World.setPartyMemberDefinition(Editor.createDefinitionDefaults(
            "member", "Guard member"));
        const placement = map.addEntityPlacement("guard", 2, 4,
            { id: "guard_1" });
        map.addPartyMemberAssignment(placement.id, "member");
        for (const type of ["weapon", "armor", "ring"]) {
            const title = type[0].toUpperCase() + type.slice(1);
            World[`set${title}Definition`](Editor.createEquipmentDefinitionDefaults(
                "gear", "Gear"));
            Editor.definitionEditing.selectedIds[type] = "gear";
        }
        map.setEntrance(4, 4, 0);
        Editor.currentMapId = map.id;
        Editor.currentRegionId = region.id;
    });
    await page.locator('label[for="tabDefinitions"]').click();
    await page.locator('[data-definition-group-button="inventory"]').click();
    for (const type of ["weapon", "armor", "ring"]) {
        await page.locator("label.editor-choice").filter({
            has: page.locator(`input[name="definition-type"][value="${type}"]`),
        }).click();
        await selectScriptSection(page, "#definitionSource_common");
        await page.locator("#definitionSource_common").fill(
            'function report print "{{ event equipmentType }} ' +
            '{{ event name }} {{ event hand }} {{ member name event actor }} ' +
            '{{ count }}" end');
        await selectScriptSection(page, "#definitionSource_equip");
        await page.locator("#definitionSource_equip").fill(
            `increment count by 1 call report ` +
            `if event actor has a "gear" ${type} equipped then ` +
            `print "${type} equipped" end`);
        await selectScriptSection(page, "#definitionSource_remove");
        await page.locator("#definitionSource_remove").fill("call report");
        assert.equal(await page.evaluate(type => World.getScriptProgram(
            World.getInventoryDefinition(`${type}Definitions`, "gear"))
            .diagnostics.length, type), 0);
    }
    const navigation = page.waitForEvent("framenavigated", frame =>
        frame.url().includes("editorPreview=1"));
    await page.locator('label[for="tabTest"]').click();
    const frame = await navigation;
    await frame.waitForFunction(() =>
        window.TardQuestEditorPreviewRuntime && World.maps.length > 0,
        null, { timeout: 10000 });
    const result = await frame.evaluate(async () => {
        const printed = [];
        const originalLog = updateBattleLog;
        updateBattleLog = message => { printed.push(message); };
        const entity = MAP.entities.find(item => item.placementId === "guard_1");
        const member = entity.party[0];
        entity.inventory.addWeapon("gear");
        entity.inventory.addArmor("gear");
        entity.inventory.addRing("gear", 2);
        const success = [member.equipWeapon("gear"),
            member.equipArmor("gear"), member.equipRing("left", "gear"),
            member.equipRing("right", "gear"), member.unequipWeapon(),
            member.unequipArmor(), member.unequipRing("left"),
            member.unequipRing("right")];
        member.unequipWeapon();
        member.unequipRing("left");
        const payload = { worldData: World.toData(), startMapId: MAP.id,
            preserveState: true };
        await window.TardQuestEditorPreviewRuntime.applyWorld(payload);
        const reapplied = MAP.entities.find(item => item.placementId === "guard_1");
        reapplied.inventory.addWeapon("gear");
        reapplied.party[0].equipWeapon("gear");
        updateBattleLog = originalLog;
        return { success, printed };
    });
    assert.deepEqual(result.success, Array(8).fill(true));
    assert.deepEqual(result.printed, [
        "weapon equip false Guard member 1",
        "weapon equipped",
        "armor equip false Guard member 1",
        "armor equipped",
        "ring equip left Guard member 1",
        "ring equipped",
        "ring equip right Guard member 2",
        "ring equipped",
        "weapon remove false Guard member 1",
        "armor remove false Guard member 1",
        "ring remove left Guard member 2",
        "ring remove right Guard member 2",
        "weapon equip false Guard member 2",
        "weapon equipped",
    ]);
    assert.deepEqual(errors, []);
});
