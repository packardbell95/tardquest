"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("world/map lifecycle editors and shared functions", {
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
    assert.equal(await page.locator("#entitySource_mapLoad").count(), 1);
    assert.equal(await page.locator("#entitySource_mapUnload").count(), 1);
    await page.evaluate(() => {
        World.clear();
        const region = World.createRegion("Lifecycle");
        const first = World.createMap(region.id, "First", 9, 9);
        const second = World.createMap(region.id, "Second", 9, 9);
        World.setEntityDefinition({ id: "keeper", name: "Keeper" });
        first.addEntityPlacement("keeper", 2, 2, { id: "keeper_1" });
        Editor.currentMapId = first.id;
        Editor.currentRegionId = region.id;
        Editor.definitionEditing.type = "entity";
        Editor.selectDefinition("keeper");
        Editor.updateMapSelectionControls();
        window.lifecycleMaps = [first.id, second.id];
    });
    await page.locator('label[for="tabDefinitions"]').click();
    assert.equal(await page.locator("#definitionSource_mapLoad").count(), 1);
    assert.equal(await page.locator("#definitionSource_mapUnload").count(), 1);
    assert.match(await page.locator(".entity-script-help").filter({
        hasText: /^Map Load and Map Unload/,
    }).textContent(),
        /Map Load.*Map Unload.*synchronously/);
    await page.locator('label[for="tabWorld"]').click();
    await page.locator("[data-world-tab=scripts]").click();
    await selectScriptSection(page, "#worldSource_common");
    await page.locator("#worldSource_common").fill(
        'function report print "{{ event name }} {{ map name }} {{ visits }}" end');
    await selectScriptSection(page, "#worldSource_mapLoad");
    await page.locator("#worldSource_mapLoad").fill(
        'increment visits by 1 print "world" call report');
    await selectScriptSection(page, "#worldSource_mapUnload");
    await page.locator("#worldSource_mapUnload").fill(
        'print "world leaving" call report');
    await page.evaluate(() => {
        for (const map of World.maps) {
            World.setObjectScripts(map, { events: {
                mapLoad: { source: 'temporary transient increment transient by 1 ' +
                    'increment visits by 1 print "map" call report ' +
                    'print "temporary {{ transient }}"' },
                mapUnload: { source: 'print "map leaving" call report' },
            } });
        }
        Editor.facetScriptOwners.map = null;
        Editor.updateFacetScriptEditors();
    });
    await page.locator('label[for="tabMap"]').click();
    await page.getByRole("tab", { name: "Scripts" }).click();
    assert.equal(await page.locator("#mapSource_mapLoad").inputValue(),
        'temporary transient increment transient by 1 ' +
        'increment visits by 1 print "map" call report ' +
        'print "temporary {{ transient }}"');
    const navigation = page.waitForEvent("framenavigated", frame =>
        frame.url().includes("editorPreview=1"));
    await page.locator('label[for="tabTest"]').click();
    const frame = await navigation;
    await frame.waitForFunction(() =>
        window.TardQuestEditorPreviewRuntime && World.maps.length > 0);
    const output = await frame.evaluate(async () => {
        const printed = [];
        const log = updateBattleLog;
        updateBattleLog = message => { printed.push(message); };
        const maps = World.maps.map(map => map.id);
        const apply = (id, preserveState) =>
            window.TardQuestEditorPreviewRuntime.applyWorld({
                worldData: World.toData(), startMapId: id, preserveState,
            });
        await apply(maps[0], true);
        const unchanged = printed.length;
        await apply(maps[1], true);
        await apply(maps[0], true);
        await apply(maps[0], false);
        updateBattleLog = log;
        return { unchanged, printed };
    });
    assert.equal(output.unchanged, 0);
    assert.deepEqual(output.printed, [
        "map leaving", "mapUnload First 1",
        "world leaving", "mapUnload First 1",
        "world", "mapLoad Second 2", "map", "mapLoad Second 1",
        "temporary 1",
        "map leaving", "mapUnload Second 1",
        "world leaving", "mapUnload Second 2",
        "world", "mapLoad First 3", "map", "mapLoad First 2",
        "temporary 1",
        "map leaving", "mapUnload First 2",
        "world leaving", "mapUnload First 3",
        "world", "mapLoad First 1", "map", "mapLoad First 1",
        "temporary 1",
    ]);
    await page.locator('label[for="tabWorld"]').click();
    await selectScriptSection(page, "#worldSource_common");
    await page.locator("#worldSource_common").fill("function broken return + end");
    await page.locator('label[for="tabMap"]').click();
    const mapCommon = page.locator(".bastard-code-editor").filter({
        has: page.locator("#mapSource_common"),
    });
    await mapCommon.locator(".bce-diagnostic").click();
    const external = mapCommon.locator("details textarea");
    assert.equal(await external.inputValue(), "function broken return + end");
    assert.equal(await external.evaluate(input => input.readOnly), true);
    assert.equal(await page.locator("#mapSource_common").inputValue(), "");
    assert.deepEqual(errors, []);
});
