"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("party assignment script overrides in the actual editor", {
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
        const region = World.createRegion("Overrides");
        const map = World.createMap(region.id, "Overrides", 9, 9);
        World.setEntityDefinition({ id: "guard", name: "Guard" });
        Editor.definitionEditing.type = "partyMember";
        World.setPartyMemberDefinition({
            ...Editor.createDefinitionDefaults("fighter", "Fighter"),
            scripts: { common: { source:
                'function choose return battle member with lowest hp "opponents" end' },
                events: { battlePlan: { source:
                    'set chosenMember to choose return attack chosenMember' } } } });
        const placement = map.addEntityPlacement("guard", 2, 4,
            { id: "guard_1" });
        map.addPartyMemberAssignment(placement.id, "fighter", { id: "member_a" });
        map.addPartyMemberAssignment(placement.id, "fighter", { id: "member_b" });
        map.setEntrance(4, 4, 0);
        Editor.currentMapId = map.id;
        Editor.currentRegionId = region.id;
    });
    await page.locator('label[for="tabMap"]').click();
    await page.evaluate(() => {
        Editor.mapSelection.entityPlacementId = "guard_1";
        Editor.mapSelection.x = 2;
        Editor.mapSelection.y = 4;
        Editor.updateMapEntityInspector();
    });
    const firstDetails = page.locator('[data-party-scripts="member_a"]');
    const secondDetails = page.locator('[data-party-scripts="member_b"]');
    const common = page.locator("#partySource_member_a_common");
    const first = page.locator("#partySource_member_a_battlePlan");
    const second = page.locator("#partySource_member_b_battlePlan");
    const firstRoot = page.locator(".bastard-code-editor").filter({ has: first });

    assert.deepEqual(await common.evaluate(input => {
        const editorContext = BAStardCodeEditor.instances.get(input)
            .options.getEditorContext();
        return {
            scope: editorContext.scope,
            ownerType: editorContext.ownerType,
            ownerId: editorContext.ownerId,
            placementId: editorContext.placementId,
            mapId: editorContext.mapId,
        };
    }), await page.evaluate(() => ({
        scope: "partyAssignment",
        ownerType: "partyMemberAssignment",
        ownerId: "member_a",
        placementId: "guard_1",
        mapId: World.maps[0].id,
    })));

    await context.test("Common and event overrides save independently", async () => {
        await selectScriptSection(page, common);
        await common.fill("function choose return false end");
        await selectScriptSection(page, first);
        await first.fill("# inherit the definition event");
        assert.equal(await second.inputValue(), "");
        assert.equal(await page.evaluate(() => {
            const placement = Editor.getScriptEditingPlacement();
            return World.getScriptProgram(placement.party[0]).diagnostics.length;
        }), 0);
        assert.equal(await page.evaluate(() => {
            const data = World.toData();
            World.fromData(data);
            return World.maps[0].entityPlacements[0].party[0]
                .scripts.common.source;
        }), "function choose return false end");
    });

    await context.test("local diagnostic clicks select the correct instance range", async () => {
        await selectScriptSection(page, first);
        await first.fill("set amount = 1");
        await firstRoot.locator(".bce-diagnostic").click();
        assert.equal(await first.evaluate(input => input.value.slice(
            input.selectionStart, input.selectionEnd)), "=");
        assert.equal(await second.inputValue(), "");
        await selectScriptSection(page, first);
        await first.fill("# inherit the definition event");
    });

    await context.test("inherited errors open definition source read-only", async () => {
        await page.evaluate(() => {
            World.getPartyMemberDefinition("fighter").scripts.events.battlePlan =
                { source: "set amount = 1" };
            Editor.refreshPartyMemberScriptDiagnostics("fighter");
        });
        await firstRoot.locator(".bce-diagnostic").click();
        const external = firstRoot.locator("details textarea");
        assert.equal(await external.inputValue(), "set amount = 1");
        assert.equal(await external.evaluate(input => input.readOnly), true);
        assert.equal(await first.inputValue(), "# inherit the definition event");
        await page.evaluate(() => {
            World.getPartyMemberDefinition("fighter").scripts.events.battlePlan =
                { source: "set chosenMember to choose return attack chosenMember" };
            Editor.refreshPartyMemberScriptDiagnostics("fighter");
        });
    });

    await context.test("reordering retires old editor listeners and preserves source", async () => {
        await first.evaluate(input => { window.retiredPartyInput = input; });
        await page.locator('[data-party-action="move-down"]' +
            '[data-party-assignment-id="member_a"]').click();
        assert.equal(await page.evaluate(() => Editor.getScriptEditingPlacement()
            .party[1].scripts.common.source), "function choose return false end");
        await page.evaluate(() => {
            window.retiredPartyInput.value = "return false";
            window.retiredPartyInput.dispatchEvent(new Event("input"));
        });
        assert.equal(await page.evaluate(() => Editor.getScriptEditingPlacement()
            .party[1].scripts.events.battlePlan.source),
            "# inherit the definition event");
        assert.equal(await page.evaluate(() => Editor.partyMemberScriptEditors.length), 2);
    });

    await context.test("preview members run their respective effective scripts", async () => {
        const navigation = page.waitForEvent("framenavigated", frame =>
            frame.url().includes("editorPreview=1"));
        await page.locator('label[for="tabTest"]').click();
        const frame = await navigation;
        await frame.waitForFunction(() =>
            window.TardQuestEditorPreviewRuntime && World.maps.length > 0,
            null, { timeout: 10000 });
        const moves = await frame.evaluate(() => {
            const enemy = MAP.entities.find(entity =>
                entity.placementId === "guard_1");
            Object.assign(BattleSystem, { isActive: true, playerEntity,
                enemyEntity: enemy, queuedMoves: [], onQueueMove: null });
            BattleSystem.queueEnemyMoves();
            const result = BattleSystem.queuedMoves.map(move => ({
                id: move.actor.assignmentId, type: move.type,
            }));
            BattleSystem.isActive = false;
            BattleSystem.queuedMoves = [];
            return result;
        });
        assert.deepEqual(moves, [ { id: "member_b", type: "attack" },
            { id: "member_a", type: "wait" } ]);
    });
    await context.test("removal and hidden inspectors dispose party editors", async () => {
        await page.locator('label[for="tabMap"]').click();
        await page.locator('[data-party-action="remove"]' +
            '[data-party-assignment-id="member_a"]').click();
        assert.deepEqual(await page.evaluate(() => Editor.getScriptEditingPlacement()
            .party.map(member => member.id)), ["member_b"]);
        assert.equal(await page.evaluate(() => Editor.partyMemberScriptEditors.length), 1);
        await page.evaluate(() => {
            Editor.mapSelection.entityPlacementId = null;
            Editor.updateMapEntityInspector();
        });
        assert.equal(await page.evaluate(() => Editor.partyMemberScriptEditors.length), 0);
    });
    assert.deepEqual(errors, []);
});
