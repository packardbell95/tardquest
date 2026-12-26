"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("image imports in the actual editor page", {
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
        window.showOpenFilePicker = undefined;
        window.showDirectoryPicker = undefined;
        Editor.openEditorDestination("tabImages");
    });
    const chooseType = async type => {
        await page.locator(`input[name="texture-type"][value="${type}"]`)
            .check({ force: true });
    };
    const png = await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 220;
        canvas.height = 336;
        const drawing = canvas.getContext("2d");
        drawing.fillStyle = "#008800";
        drawing.fillRect(0, 0, 220, 168);
        drawing.fillStyle = "#880000";
        drawing.fillRect(0, 168, 220, 168);
        return canvas.toDataURL().split(",")[1];
    });
    const payload = name => ({ name, mimeType: "image/png",
        buffer: Buffer.from(png, "base64") });
    const upload = async (button, files) => {
        const chooserPromise = page.waitForEvent("filechooser");
        await button.click();
        const chooser = await chooserPromise;
        await chooser.setFiles(files);
        await page.waitForFunction(() =>
            ! Editor.imageDefinitionEditing.busy);
    };

    await context.test("portraits reuse pool images and preserve playback",
        async () => {
            await chooseType("image");
            await page.locator("#imagePoolFiles").setInputFiles(
                payload("Test Face.png")
            );
            await page.waitForFunction(() =>
                World.getImageDefinitions().some(image =>
                    image.sourceName === "Test Face.png")
            );
            const firstId = await page.evaluate(() => {
                const image = World.getImageDefinitions().find(value =>
                    value.sourceName === "Test Face.png");
                World.setPortraitDefinition({
                    id: "test-face",
                    name: "Test Face",
                    imageId: image.id,
                    frameCount: 2,
                    frameDelayMs: [75, 350],
                    playbackMode: "once",
                    fit: "contain",
                });
                return image.id;
            });
            await page.locator("#imagePoolFiles").setInputFiles(
                payload("New Face.png")
            );
            await page.waitForFunction(() =>
                World.getImageDefinitions().some(image =>
                    image.sourceName === "New Face.png")
            );
            const result = await page.evaluate(() => {
                const image = World.getImageDefinitions().find(value =>
                    value.sourceName === "New Face.png");
                const current = World.getPortraitDefinition("test-face");
                World.setPortraitDefinition({
                    ...current, imageId: image.id,
                });
                const portrait = World.toData().portraitDefinitions["test-face"];
                return {
                    imageId: portrait.imageId,
                    delays: portrait.frameDelayMs,
                    playbackMode: portrait.playbackMode,
                    sourceIsDuplicated: Object.hasOwn(portrait, "src"),
                };
            });
            assert.notEqual(result.imageId, firstId);
            assert.deepEqual(result.delays, [75, 350]);
            assert.equal(result.playbackMode, "once");
            assert.equal(result.sourceIsDuplicated, false);
        });

    assert.deepEqual(errors, []);
});
