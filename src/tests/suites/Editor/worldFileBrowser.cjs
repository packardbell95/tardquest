"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const {getEditorBrowser,launchEditorBrowser}=require("../../helpers/editorBrowser.cjs");
const browserType=getEditorBrowser();

test("the editor opens and saves self-contained World files", {
    skip: ! browserType && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (request, response) => {
        const url = new URL(request.url, "http://localhost");
        const filename = path.resolve(root, `.${url.pathname}`);
        if (! filename.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            const content = await fs.readFile(filename);
            const types = {
                ".js": "text/javascript",
                ".css": "text/css",
                ".html": "text/html",
                ".woff": "font/woff",
            };
            response.setHeader(
                "Content-Type",
                types[path.extname(filename)] ??
                    "application/octet-stream"
            );
            response.end(content);
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => new Promise(resolve => server.close(resolve)));
    const browser = await launchEditorBrowser(browserType,context);
    context.after(() => browser.close());
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);

    await page.evaluate(async () => {
        const original = World.toData();
        World.clear();
        World.name = "Loaded Adventure";
        World.description = "Packaged description";
        World.authors = [{ name: "Package Author", roles: ["code"],
            contactMethods: [{ type: "site", value: "example.test",
                extension: "preserved" }], notes: "Hello",
            unknown: { preserved: true } }];
        World.tags = new Set(["packaged"]);
        World.changelog = [{ version: "1", note: "preserved" }];
        const region = World.createRegion("Loaded Region");
        const gameMap = World.createMap(region.id, "Loaded Map", 7, 5);
        gameMap.setEntrance(4, 2, 1);
        World.soundEffectDefinitions.door = {
            id: "door",
            name: "Door",
            src: "data:audio/wav;base64,UklGRg==",
        };
        const source = await TardQuestWorldPackage.create(World.toData());
        World.fromData(original);

        let savedPackage = null;
        let pickerCount = 0;
        const writable = {
            async write(blob) {
                savedPackage = blob;
            },
            async close() {},
        };
        const handle = {
            name: "loaded-adventure.tqworld",
            async getFile() {
                return new File(
                    [source],
                    "loaded-adventure.tqworld",
                    { type: "application/zip" }
                );
            },
            async createWritable() {
                return writable;
            },
        };
        window.showOpenFilePicker = async () => [handle];
        window.showSaveFilePicker = async () => {
            ++pickerCount;
            return handle;
        };
        window.readWorldFileTestState = () => ({
            savedPackage,
            pickerCount,
        });
    });

    await page.locator("[data-world-tab=scripts]").click();
    await page.evaluate(() => document.getElementById("openWorldFile").click());
    await page.waitForFunction(() => World.name === "Loaded Adventure");
    assert.equal(await page.locator("[data-world-tab=overview]")
        .getAttribute("aria-current"), "page");
    assert.equal(await page.locator("#worldName").inputValue(),
        "Loaded Adventure");
    assert.equal(await page.locator("#worldDescription").inputValue(),
        "Packaged description");
    assert.equal(await page.locator("[data-author-name]").inputValue(),
        "Package Author");
    assert.equal(await page.locator("#mapSelect").inputValue(),
        await page.evaluate(() => World.maps[0].id));
    assert.deepEqual(await page.evaluate(() => ({
        dimensions: [Editor.mapWidth, Editor.mapHeight],
        entrance: World.maps[0].getEntrance(),
        soundIsTemporary: World.soundEffectDefinitions.door.src
            .startsWith("blob:"),
    })), {
        dimensions: [7, 5],
        entrance: { x: 4, y: 2, direction: 1 },
        soundIsTemporary: true,
    });

    await page.locator("#worldName").fill("Edited Adventure");
    await page.locator("#worldName").dispatchEvent("change");
    await page.locator("#saveWorldFile").click();
    await page.waitForFunction(() =>
        window.readWorldFileTestState().savedPackage !== null
    );
    const saved = await page.evaluate(async () => {
        const state = window.readWorldFileTestState();
        const archive = await TardQuestZipArchive.open(state.savedPackage);
        const data = JSON.parse(await archive.text("world.json"));
        const sound = await archive.blob(
            data.soundEffectDefinitions.door.src
        );
        return {
            data,
            soundBytes: [...new Uint8Array(await sound.arrayBuffer())],
            pickerCount: state.pickerCount,
        };
    });
    assert.equal(saved.data.name, "Edited Adventure");
    assert.equal(saved.data.description, "Packaged description");
    assert.deepEqual(saved.data.authors, [{
        name: "Package Author", roles: ["code"],
        contactMethods: [{ type: "site", value: "example.test",
            extension: "preserved" }],
        notes: "Hello", unknown: { preserved: true },
    }]);
    assert.deepEqual(saved.data.tags, ["packaged"]);
    assert.deepEqual(saved.data.changelog,
        [{ version: "1", note: "preserved" }]);
    assert.equal(
        saved.data.soundEffectDefinitions.door.src,
        "assets/sound-effects/door.wav"
    );
    assert.deepEqual(saved.soundBytes, [82, 73, 70, 70]);
    assert.equal(saved.pickerCount, 0);

    const beforeInvalid = await page.evaluate(() => World.toData());
    await page.evaluate(async () => {
        await Editor.loadWorldFile(new File(
            ["broken"],
            "broken.tqworld",
            { type: "application/zip" }
        ));
    });
    assert.deepEqual(await page.evaluate(() => World.toData()), beforeInvalid);
    assert.match(
        await page.locator("#worldFileStatus").textContent(),
        /ZIP package is truncated/
    );
    await page.evaluate(async () => {
        const packageBlob = await TardQuestWorldPackage.create(World.toData());
        await Editor.loadWorldFile(new File(
            [packageBlob],
            "world.json",
            { type: "application/json" }
        ));
    });
    assert.match(
        await page.locator("#worldFileStatus").textContent(),
        /\.tqworld World package/
    );
    await page.evaluate(async () => {
        const unsupported = World.toData();
        unsupported.formatVersion = 1;
        const packageBlob = await TardQuestWorldPackage.create(unsupported);
        await Editor.loadWorldFile(new File(
            [packageBlob],
            "future.tqworld",
            { type: "application/zip" }
        ));
    });
    assert.match(
        await page.locator("#worldFileStatus").textContent(),
        /Unsupported World format version: 1.*development format version: 0/
    );
    assert.deepEqual(errors, []);
});
