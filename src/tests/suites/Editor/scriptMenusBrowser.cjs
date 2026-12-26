"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const {getEditorBrowser,launchEditorBrowser}=require("../../helpers/editorBrowser.cjs");
const browserType=getEditorBrowser();

test("script menus in the actual editor preview", {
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
    const browser = await launchEditorBrowser(browserType,context);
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
        const region = World.createRegion("Menus");
        const map = World.createMap(region.id, "Menus", 9, 9);
        World.setEntityDefinition({ id: "guard", name: "Guard", scripts: {
            events: { touch: { source: `menu text "Visits {{ visits }}"
                option "Talk" description "Speak to the guard"
                    increment visits print "Hello {{ visits }}"
                option "More" description "Open another page"
                    menu "More" portrait false text "Details"
                        option "Done" close menu
                    end print "Back"
                option "Leave" close menu
                end print "Finished"` } },
        } });
        map.addEntityPlacement("guard", 2, 4, { id: "guard_1" });
        map.setEntrance(4, 4, 0);
        Editor.currentMapId = map.id;
        Editor.currentRegionId = region.id;
        Editor.selectDefinition("guard");
    });
    await page.locator('label[for="tabDefinitions"]').click();
    assert.equal(await page.locator("#definitionScriptDiagnostics").textContent(),
        "Scripts compile successfully. Changes apply on the Test tab.");
    const navigation = page.waitForEvent("framenavigated", frame =>
        frame.url().includes("editorPreview=1"));
    await page.locator('label[for="tabTest"]').click();
    const frame = await navigation;
    await frame.waitForFunction(() =>
        window.TardQuestEditorPreviewRuntime && World.maps.length > 0);
    await frame.evaluate(() => {
        const guard = MAP.entities.find(entity => entity.placementId === "guard_1");
        menu.closeAll();
        guard.onTouch(MAP, playerEntity);
    });
    await frame.waitForFunction(() => menu.isOpen());
    assert.equal(await frame.evaluate(() => menu.getFullTitle()), "Guard");
    assert.equal(await frame.locator("#menu .selectionDescription").textContent(),
        "Speak to the guard");
    await frame.locator('#menu [data-option-id="0"]').click();
    await frame.waitForFunction(() =>
        document.querySelector("#menu .landing").textContent === "Visits 1");
    await frame.locator('#menu [data-option-id="1"]').click();
    await frame.waitForFunction(() => menu.getFullTitle() === "Guard > More");
    await frame.evaluate(() => GameControl.handleScriptInteraction("cancel"));
    await frame.waitForFunction(() => menu.getFullTitle() === "Guard");
    await frame.locator('#menu [data-option-id="2"]').click();
    await frame.waitForFunction(() => !menu.isOpen());
    assert.ok(await frame.evaluate(() =>
        document.querySelector("#battleLog").textContent.includes("Finished")));
    await frame.evaluate(() => {
        const placement = MAP.getEntityPlacement("guard_1");
        placement.scripts = { events: { touch: { source:
            'menu option "Wait" wait 10000 milliseconds print "unexpected" end'
        } } };
        const guard = MAP.entities.find(entity => entity.placementId === "guard_1");
        guard.scriptProgram=World.getScriptProgram(placement).program;
        window.menuInvocation = guard.onTouch(MAP, playerEntity);
    });
    await frame.waitForFunction(() => menu.isOpen());
    await frame.locator('#menu [data-option-id="0"]').click();
    await frame.evaluate(async () => {
        menu.closeAll();
        await window.menuInvocation.completion;
    });
    assert.equal(await frame.evaluate(() => window.menuInvocation.cancelled), true);
    assert.deepEqual(await frame.evaluate(() => window.menuInvocation.output), []);
    await frame.evaluate(() => {
        MAP.getEntityPlacement("guard_1").scripts = { events: { touch: {
            source: 'menu option "Leave" close menu end'
        } } };
        const guard = MAP.entities.find(entity => entity.placementId === "guard_1");
        guard.scriptProgram=World.getScriptProgram(guard.scriptOwner).program;
        window.leaveInvocation=guard.onTouch(MAP, playerEntity);
        window.parent.retiredMenuCheck={menu,bridge:scriptEventBridge,invocation:window.leaveInvocation};
    });
    await frame.waitForFunction(() => menu.isOpen());
    await page.locator('label[for="tabWorld"]').click();
    await page.waitForFunction(()=>!Editor.testPreview.isActive&&document.getElementById("testPreviewFrame").getAttribute("src")==="about:blank");
    assert.deepEqual(await page.evaluate(()=>({open:window.retiredMenuCheck.menu.isOpen(),locked:window.retiredMenuCheck.bridge.menus.inputLocked,
        cancelled:window.retiredMenuCheck.invocation.cancelled})),{open:false,locked:false,cancelled:true});
    await page.evaluate(()=>delete window.retiredMenuCheck);
    assert.deepEqual(errors, []);
});
