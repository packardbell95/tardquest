"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require(
    "../../helpers/editorBrowser.cjs"
);
const browserType = getEditorBrowser();

test("Viewport Overlay editor imports WebM and authors frame events", {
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
                ".html": "text/html", ".woff": "font/woff",
                ".webm": "video/webm" };
            response.setHeader("Content-Type",
                types[path.extname(filename)] ?? "application/octet-stream");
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
    const page = await browser.newPage({
        viewport: { width: 1440, height: 1100 },
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);
    await page.locator('label[for="tabImages"]').click();
    await page.locator("label.editor-choice").filter({
        has: page.locator('input[name="texture-type"]' +
            '[value="viewportOverlay"]'),
    }).click();

    const videoPath = path.join(root,
        "assets/viewport-overlays/heal.webm");
    await page.locator("#overlayFileInput").setInputFiles(videoPath);
    await page.waitForFunction(() => World.getViewportOverlayDefinitions()
        .length === 1);
    assert.equal(await page.locator("#overlayCount").textContent(), "1 item");
    assert.equal(await page.locator("#overlayHeading").textContent(), "heal");
    assert.equal(await page.evaluate(() => World.getViewportOverlayDefinitions()
        [0].frameTimesMs.length), 76);
    assert.equal(await page.locator("#overlayScriptEditors").count(), 0);
    assert.equal(await page.locator("#overlayCues [data-overlay-cue]").count(),
        0);
    await page.locator("#overlayNextFrame").click();
    assert.equal(await page.locator("#overlayPlayhead").textContent(),
        "10.000 ms");
    await page.locator("#overlayFrameIndex").evaluate(input => {
        input.value = "32";
        input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.locator("#overlayAddCue").click();
    assert.equal(await page.locator('[data-cue-field="startMs"]')
        .textContent(), "320.000 ms");
    await page.locator('[data-cue-field="event"]').fill("flashed");
    await page.locator('[data-cue-field="event"]').press("Tab");
    assert.deepEqual(await page.evaluate(() => World.toData()
        .viewportOverlayDefinitions.heal.cues),
    [{ event: "flashed", startMs: 320 }]);
    await page.locator('[aria-label="Move event to previous frame"]').click();
    assert.equal(await page.locator('[data-cue-field="startMs"]')
        .textContent(), "310.000 ms");
    assert.equal(await page.locator("#viewportOverlayStatus")
        .textContent(), "");
    page.once("dialog", dialog => dialog.dismiss());
    await page.locator('[aria-label="Remove Event"]').click();
    assert.equal(await page.locator("#overlayCues [data-overlay-cue]").count(),
        1);
    let confirmationText = "";
    page.once("dialog", dialog => {
        confirmationText = dialog.message();
        return dialog.accept();
    });
    await page.locator('[aria-label="Remove Event"]').click();
    assert.match(confirmationText, /flashed.*310\.000 ms/);
    assert.equal(await page.locator("#overlayCues [data-overlay-cue]").count(),
        0);
    await page.locator("#overlaySearch").fill("missing");
    assert.match(await page.locator("#overlayCount").textContent(),
        /0 items matching filter/);
    assert.equal(errors.length, 0, errors.join("\n"));
});
