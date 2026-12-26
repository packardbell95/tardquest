"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const {
    getEditorBrowser,
    launchEditorBrowser,
} = require("../../helpers/editorBrowser.cjs");

const browserType = getEditorBrowser();

test("new Worlds contain an editable player and skip startup allocation", {
    timeout: 120000,
    skip: !browserType && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (request, response) => {
        const pathname = new URL(request.url, "http://localhost").pathname;
        const filename = path.resolve(root, `.${pathname}`);
        if (!filename.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            const content = await fs.readFile(filename);
            const contentTypes = {
                ".js": "text/javascript",
                ".css": "text/css",
                ".html": "text/html",
                ".woff": "font/woff",
            };
            response.setHeader("Content-Type",
                contentTypes[path.extname(filename)] ??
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
    const page = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
    });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() =>
        Editor.informationArchitecture?.initialized);

    const initial = await page.evaluate(() => ({
        id: World.playerPartyMemberDefinitionId,
        definition: structuredClone(World.getPlayerPartyMemberDefinition()),
        partyMembers: World.getPartyMemberDefinitions().length,
    }));
    assert.equal(initial.id, "player");
    assert.equal(initial.partyMembers, 1);
    assert.equal(initial.definition.name, "Player");
    assert.equal(initial.definition.baseStats.maxHp, 10);

    await page.evaluate(() => {
        const player = World.getPlayerPartyMemberDefinition();
        player.baseStats.maxHp = 73;
        player.baseStats.strength = 5;
        World.setPartyMemberDefinition(player);
    });
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(() => Editor.testPreview.isReady);
    const active = await page.evaluate(() => {
        const preview = document.getElementById("testPreviewFrame")
            .contentWindow;
        return {
            maxHp: preview.TardQuestWorldRuntime.player.leader
                .stats.core.maxHp,
            strength: preview.TardQuestWorldRuntime.player.leader
                .stats.core.strength,
            activeMenu: preview.eval("menu.getActiveMenu()?.id ?? null"),
        };
    });
    assert.deepEqual(active, {
        maxHp: 73,
        strength: 5,
        activeMenu: null,
    });

    await page.evaluate(() => Editor.openEditorDestination("tabMap"));
    await page.waitForFunction(() =>
        document.getElementById("testPreviewFrame")
            .contentWindow.location.href === "about:blank");
    const afterRemoval = await page.evaluate(() => {
        const deleted = World.removePartyMemberDefinition("player");
        const saved = World.toData();
        const loaded = World.fromData(saved);
        return {
            deleted,
            loaded,
            playerId: World.playerPartyMemberDefinitionId,
            partyMembers: World.getPartyMemberDefinitions().length,
        };
    });
    assert.deepEqual(afterRemoval, {
        deleted: true,
        loaded: true,
        playerId: null,
        partyMembers: 0,
    });

    // A World without an authored player remains legal and is not repaired.
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(() => Editor.testPreview.isReady);
    assert.equal(await page.evaluate(() =>
        World.getPlayerPartyMemberDefinition()), null);
    assert.deepEqual(errors, []);
});
