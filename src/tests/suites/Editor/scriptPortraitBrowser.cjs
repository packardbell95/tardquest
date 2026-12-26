"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const {getEditorBrowser,launchEditorBrowser}=require("../../helpers/editorBrowser.cjs");
const browserType=getEditorBrowser();

test("temporary portrait playback in the editor preview", {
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
        const region = World.createRegion("Portraits");
        const map = World.createMap(region.id, "Portraits", 9, 9);
        World.setEntityDefinition({ id: "dog", name: "Erok", scripts: {
            events: { touch: { source: `menu portrait "erokIdle" text "A dog."
                option "Pet" description "Pet Erok."
                    play portrait "erokPet" ending in outcome
                    print "{{ outcome }}"
                option "Leave" close menu
                option "Missing"
                    play portrait "missing_portrait" ending in outcome
                    print "{{ outcome }}"
                end` } },
        } });
        map.addEntityPlacement("dog", 2, 4, { id: "dog_1" });
        map.setEntrance(4, 4, 0);
        Editor.currentMapId = map.id;
        Editor.currentRegionId = region.id;
    });
    const navigation = page.waitForEvent("framenavigated", frame =>
        frame.url().includes("editorPreview=1"));
    await page.locator('label[for="tabTest"]').click();
    const frame = await navigation;
    await frame.waitForFunction(() => window.TardQuestEditorPreviewRuntime &&
        Portrait.images.erokPet && Portrait.images.erokIdle && World.maps.length > 0,
        null, { timeout: 10000 });
    await frame.evaluate(() => {
        menu.closeAll();
        const dog = MAP.entities.find(entity => entity.placementId === "dog_1");
        window.portraitInvocation = dog.onTouch(MAP, playerEntity);
    });
    await frame.waitForFunction(() => Portrait.animationName === "erokIdle");
    assert.equal(await frame.evaluate(() => menu.getFullTitle()), "Erok");
    await frame.getByRole("button", { name: "Pet", exact: true }).click();
    await frame.waitForFunction(() => Portrait.animationName === "erokPet");
    const during = await frame.evaluate(() => {
        menu.render();
        menu.handleInput("down");
        menu.select(1);
        return { open: menu.isOpen(), output: window.portraitInvocation.output,
            header: Portrait.$header.textContent,
            busy: document.querySelector("#menu").getAttribute("aria-busy"),
            disabled: [...document.querySelectorAll("#menu .option")].every(
                option => option.getAttribute("aria-disabled") === "true" &&
                    option.tabIndex === -1
            ),
            opacity: getComputedStyle(document.querySelector("#menu .option")).opacity,
            statusVisible: !document.querySelector("#menu .busyMessage")
                .classList.contains("hidden"),
            selection: document.querySelector("#menu .selected").dataset.optionId,
        };
    });
    assert.equal(during.open, true);
    assert.deepEqual(during.output, []);
    assert.equal(during.header, "Erok");
    assert.equal(during.busy, "true");
    assert.equal(during.disabled, true);
    assert.equal(during.opacity, "0.5");
    assert.equal(during.statusVisible, true);
    assert.equal(during.selection, "0");
    await frame.waitForFunction(() =>
        scriptEventBridge.inspectEntity(MAP.id, "dog_1").variables.outcome === "completed");
    assert.equal(await frame.evaluate(() => Portrait.animationName), "erokIdle");
    assert.equal(await frame.locator("#menu").getAttribute("aria-busy"), "false");
    assert.equal(await frame.getByRole("button", { name: "Leave", exact: true })
        .getAttribute("aria-disabled"), "false");
    await frame.getByRole("button", { name: "Missing", exact: true }).click();
    await frame.waitForFunction(() =>
        scriptEventBridge.inspectEntity(MAP.id, "dog_1").variables.outcome === "failed");
    assert.equal(await frame.evaluate(() => Portrait.animationName), "erokIdle");
    await frame.getByRole("button", { name: "Pet", exact: true }).click();
    await frame.waitForFunction(() => Portrait.animationName === "erokPet");
    await frame.locator("#menu").press("Escape");
    await frame.evaluate(async () => { await window.portraitInvocation.completion; });
    assert.equal(await frame.evaluate(() => window.portraitInvocation.cancelled), true);
    assert.equal(await frame.evaluate(() => Portrait.running), false);
    assert.deepEqual(await frame.evaluate(() => window.portraitInvocation.output),
        ["completed", "failed"]);
    assert.equal(await frame.evaluate(() => menu.isOpen()), false);
    assert.equal(await frame.locator("#menu").getAttribute("aria-busy"), "false");
    assert.deepEqual(errors, []);
});
