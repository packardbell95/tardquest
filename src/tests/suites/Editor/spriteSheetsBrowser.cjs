"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { pathToFileURL } = require("node:url");
let chromium, firefox;
try { ({ chromium, firefox } = require("playwright")); } catch {}

test("Sprite Sheets, composition and isolated production-renderer preview", { timeout: 240000, skip: ! firefox && "Install Playwright to run browser checks." }, async context => {
    const root = path.resolve(__dirname, "../../..");
    let packagedWorldBytes;
    const server = http.createServer(async (request, response) => {
        if (request.url === "/sprite-world.tqworld") { response.end(packagedWorldBytes); return; }
        const filename = path.resolve(root, `.${new URL(request.url, "http://localhost").pathname}`);
        if (! filename.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
        try {
            response.setHeader("Content-Type", { ".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".png": "image/png" }[path.extname(filename)] ?? "application/octet-stream");
            response.end(await fs.readFile(filename));
        } catch { response.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const isFirefox = process.env.BASTARD_BROWSER !== "chromium";
    const browser = await (isFirefox ? firefox : chromium).launch({ headless: true,
        ...(isFirefox ? { firefoxUserPrefs: { "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0 } } :
            { executablePath: process.env.BASTARD_BROWSER_EXECUTABLE || undefined, args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"] }) });
    context.after(() => browser.close());
    await context.test("responsive split keeps both collections usable and preserves gallery and preview state", async () => {
        const split = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        try {
            await split.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
            await split.waitForFunction(() => typeof Editor !== "undefined" && Editor.informationArchitecture.initialized);
            await split.locator("#worldFileInput").setInputFiles(path.join(root, "examples/sprite-sheets-and-lods.tqworld"));
            await split.waitForFunction(() => World.getSpriteDefinitions().length === 3);
            await split.evaluate(() => {
                const sprite = World.getSpriteDefinition("roamingEnemy");
                const sheet = World.getSpriteSheetDefinition("roamingEnemy-1");
                for (let index = 0; index < 55; index++) {
                    World.setSpriteDefinition({ ...structuredClone(sprite), id: `split-${index}`, name: `Split Sprite ${index}` });
                    World.setSpriteSheetDefinition({ ...structuredClone(sheet), id: `split-sheet-${index}`, name: `Copy ${index}`, sourcePath: `copies/copy-${index}.png` });
                }
                Editor.openSpriteDefinition("roamingEnemy");
            });
            await split.waitForFunction(() => document.querySelector(".sprite-renderer-preview")?.dataset.state === "ready");
            assert.equal(await split.locator(".sprite-sidebar-collection #definitionSearch").count(), 1);
            assert.equal(await split.locator(".sprite-sidebar-collection #definitionLifecycleControls").count(), 1);
            assert.equal(await split.getByRole("region", { name: "Choose Sprite Sheet", exact: true }).count(), 1);
            await split.evaluate(() => {
                window.splitSnapshot = { data: JSON.stringify(World.toData()), frame: document.querySelector(".sprite-preview-frame"),
                    preview: document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview,
                    picker: document.querySelector(".sprite-sheet-picker") };
            });
            for (const [width, height] of [[1440, 1000], [1024, 768], [800, 600]]) {
                await split.setViewportSize({ width, height });
                await split.waitForTimeout(100);
                const bounds = await split.evaluate(() => {
                    const sidebar = document.querySelector(".sprite-authoring > .definitions-list");
                    const top = document.getElementById("spriteCollectionBrowser");
                    const bottom = document.querySelector(".sprite-sheet-picker-results");
                    const rect = element => { const { top, bottom, height } = element.getBoundingClientRect(); return { top, bottom, height }; };
                    return { stacked: document.querySelector(".sprite-authoring").classList.contains("sprite-sidebar-stacked"),
                        sidebar: rect(sidebar), top: rect(top), bottom: rect(bottom), height: innerHeight,
                        topOverflow: top.scrollHeight > top.clientHeight, bottomOverflow: bottom.scrollHeight > bottom.clientHeight };
                });
                await split.screenshot({ path: `/tmp/sprite-sidebar-${width}x${height}.png` });
                if (width >= 1024) assert.equal(bounds.stacked, false, JSON.stringify(bounds));
                if (! bounds.stacked) {
                    assert.ok(bounds.sidebar.bottom <= bounds.height, JSON.stringify(bounds));
                    assert.ok(bounds.top.height >= 40 && bounds.bottom.height >= 40, JSON.stringify(bounds));
                    assert.ok(bounds.top.bottom < bounds.bottom.top, JSON.stringify(bounds));
                    assert.equal(bounds.topOverflow && bounds.bottomOverflow, true);
                    assert.deepEqual(await split.evaluate(() => {
                        const top = document.getElementById("spriteCollectionBrowser");
                        const bottom = document.querySelector(".sprite-sheet-picker-results");
                        top.scrollTop = 100; bottom.scrollTop = 160;
                        const first = [top.scrollTop, bottom.scrollTop];
                        top.scrollTop += 70;
                        const second = [top.scrollTop, bottom.scrollTop];
                        bottom.scrollTop += 80;
                        return [first, second, [top.scrollTop, bottom.scrollTop]];
                    }), [[100, 160], [170, 160], [170, 240]]);
                    await split.locator(".images-section .editor-full-pane").evaluate(pane => { pane.scrollTop = 300; });
                    const sticky = await split.locator(".sprite-sheet-picker-results").boundingBox();
                    assert.ok(sticky.y >= 0 && sticky.y + sticky.height <= height);
                    await split.locator(".images-section .editor-full-pane").evaluate(pane => { pane.scrollTop = 0; });
                }
                await split.locator(".sprite-sheet-picker-row").last().scrollIntoViewIfNeeded();
                assert.equal(await split.locator(".sprite-sheet-picker-row").last().evaluate(element => {
                    const rect = element.getBoundingClientRect(); return rect.top >= 0 && rect.bottom <= innerHeight;
                }), true);
                await split.locator(".images-section .editor-full-pane").evaluate(pane => { pane.scrollTop = 0; });
            }
            assert.equal(await split.evaluate(() => document.querySelector(".sprite-preview-frame") === splitSnapshot.frame &&
                document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview === splitSnapshot.preview &&
                JSON.stringify(World.toData()) === splitSnapshot.data), true);
            await split.setViewportSize({ width: 1440, height: 1000 });
            await split.waitForTimeout(100);
            await split.locator("#definitionSearch").fill("Split");
            await split.getByLabel("Find a Sprite Sheet", { exact: true }).fill("copy");
            await split.evaluate(() => {
                document.getElementById("spriteCollectionBrowser").scrollTop = 180;
                document.querySelector(".sprite-sheet-picker-results").scrollTop = 210;
            });
            await split.waitForTimeout(50);
            await split.evaluate(() => Editor.selectDefinition("split-1"));
            assert.equal(await split.evaluate(() => document.querySelector(".sprite-sheet-picker") === splitSnapshot.picker), true);
            assert.equal(await split.getByLabel("Find a Sprite Sheet", { exact: true }).inputValue(), "copy");
            assert.equal(await split.locator("#definitionSearch").inputValue(), "Split");
            assert.equal(await split.locator("#spriteCollectionBrowser").evaluate(element => element.scrollTop), 180);
            assert.equal(await split.locator(".sprite-sheet-picker-results").evaluate(element => element.scrollTop), 210);
            const opener = split.getByRole("button", { name: "Choose / Replace sheet", exact: true }).first();
            await opener.click();
            await split.getByRole("button", { name: "Cancel sheet choice", exact: true }).focus();
            await split.keyboard.press("Enter");
            assert.equal(await opener.evaluate(element => element === document.activeElement), true);
            await opener.click();
            await split.evaluate(() => Editor.selectDefinition("split-2"));
            assert.equal(await split.locator(".sprite-sheet-picker-results button").first().isDisabled(), true);
            await split.getByRole("button", { name: "Choose / Replace sheet", exact: true }).first().click();
            await split.locator(".sprite-sheet-picker-results button").first().focus();
            await split.keyboard.press("Enter");
            assert.equal(await split.evaluate(() => World.getSpriteDefinition("split-2").lods[0].sheetId), "split-sheet-0");
            await split.evaluate(() => {
                const handle = document.querySelector(".sprite-sheet-picker-row [draggable]");
                const transfer = new DataTransfer();
                handle.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: transfer }));
                document.querySelector('.sprite-lod-slot[data-lod-index="1"]').dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: transfer }));
            });
            assert.equal(await split.evaluate(() => World.getSpriteDefinition("split-2").lods[1].sheetId), "split-sheet-0");
            await split.evaluate(() => {
                document.getElementById("spriteCollectionBrowser").scrollTop = 180;
                document.querySelector(".sprite-sheet-picker-results").scrollTop = 210;
            });
            await split.waitForTimeout(50);
            await split.evaluate(() => Editor.navigateResource("spriteSheet", "roamingEnemy-1"));
            assert.equal(await split.locator(".sprite-sidebar-sheet-region").isVisible(), false);
            assert.equal(await split.locator(".sprite-sidebar-collection").evaluate(element => getComputedStyle(element).display), "contents");
            await split.locator('label[for="tabDefinitions"]').click();
            assert.equal(await split.locator("#definitionLifecycleControls #newDefinition").count(), 1);
            await split.evaluate(() => Editor.openSpriteDefinition("split-2"));
            await split.waitForTimeout(100);
            assert.equal(await split.locator("#definitionSearch").inputValue(), "Split");
            assert.equal(await split.getByLabel("Find a Sprite Sheet", { exact: true }).inputValue(), "copy");
            assert.equal(await split.locator("#spriteCollectionBrowser").evaluate(element => element.scrollTop), 180);
            assert.equal(await split.locator(".sprite-sheet-picker-results").evaluate(element => element.scrollTop), 210);
            assert.equal(await split.locator(".sprite-sheet-picker").count(), 1);
            for (const [width, height, enlarged] of [[700, 768, false], [390, 700, false], [1024, 400, true]]) {
                await split.setViewportSize({ width, height });
                await split.evaluate(enlarged => { document.body.style.fontSize = enlarged ? "24px" : ""; }, enlarged);
                await split.waitForTimeout(100);
                assert.equal(await split.locator(".sprite-authoring > .definitions-list").evaluate(element => getComputedStyle(element).position), "static");
                assert.equal(await split.locator("#spriteCollectionBrowser").evaluate(element => getComputedStyle(element).overflowY), "visible");
                await split.locator(".sprite-sheet-picker-row").last().scrollIntoViewIfNeeded();
                assert.equal(await split.locator(".sprite-sheet-picker-row").last().evaluate(element => {
                    const rect = element.getBoundingClientRect(); return rect.top >= 0 && rect.bottom <= innerHeight;
                }), true);
                assert.equal(await split.locator(".sprite-authoring > .definitions-list").evaluate(element => element.scrollWidth <= element.clientWidth), true);
            }
            await split.setViewportSize({ width: 1440, height: 1000 });
            await split.evaluate(() => { document.body.style.fontSize = ""; Editor.openSpriteDefinition(null); });
            assert.match(await split.locator(".sprite-sidebar-sheet-region").innerText(), /Select or create a Sprite/);
            assert.equal(await split.locator(".sprite-sheet-picker-results").isVisible(), false);
        } finally { await split.close(); }
    });
    await context.test("dimension shortcuts use live integers and preserve Sprite drafts, grids and playback", async () => {
        const scaling = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
        const failures = [];
        scaling.on("pageerror", error => failures.push(error.message));
        try {
            await scaling.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
            await scaling.waitForFunction(() => typeof Editor !== "undefined" && Editor.informationArchitecture.initialized);
            await scaling.locator("#worldFileInput").setInputFiles(path.join(root, "examples/sprite-sheets-and-lods.tqworld"));
            await scaling.waitForFunction(() => World.getSpriteDefinitions().length === 3);
            await scaling.evaluate(() => Editor.openSpriteDefinition("roamingEnemy"));
            await scaling.waitForFunction(() => document.querySelector(".sprite-renderer-preview")?.dataset.state === "ready");
            await scaling.getByRole("button", { name: "Show frame grid for Near", exact: true }).click();
            await scaling.evaluate(() => {
                const frame = document.querySelector(".sprite-preview-frame");
                window.scalingSnapshot = { frame, preview: frame.contentWindow.SpritePreview,
                    elapsed: frame.contentWindow.SpritePreview.elapsedMs, canvas: document.querySelector(".sprite-frame-grid"),
                    sheets: Editor.getSelectedDefinition().lods.map(lod => lod.sheetId),
                    animation: document.querySelector('[aria-label="Preview animation"]').value };
            });
            const width = scaling.getByLabel("Frame width for LOD 1", { exact: true });
            const height = scaling.getByLabel("Frame height for LOD 1", { exact: true });
            const half = dimension => scaling.getByRole("button", { name: `Halve frame ${dimension} for Near`, exact: true });
            const double = dimension => scaling.getByRole("button", { name: `Double frame ${dimension} for Near`, exact: true });
            assert.equal(await width.inputValue(), "40");
            assert.equal(await height.inputValue(), "40");
            for (const [dimension, input, other] of [["width", width, height], ["height", height, width]]) {
                for (const expected of [20, 10]) {
                    await half(dimension).click();
                    assert.equal(await input.inputValue(), String(expected));
                    assert.equal(await other.inputValue(), "40");
                }
                for (const expected of [20, 40]) {
                    await double(dimension).click();
                    assert.equal(await input.inputValue(), String(expected));
                    assert.equal(await other.inputValue(), "40");
                }
            }
            await half("width").focus();
            await scaling.keyboard.press("Enter");
            assert.equal(await width.inputValue(), "20");
            assert.match(await scaling.locator(".sprite-frame-settings > small").first().innerText(), /16 columns × 2 rows/);
            assert.equal(await half("width").evaluate(button => button === document.activeElement), true);
            assert.equal(await scaling.evaluate(() => World.getSpriteDefinition("roamingEnemy").lods[0].frameWidth), 40);
            assert.equal(await scaling.evaluate(() => Editor.spriteDrafts.get("roamingEnemy").lods[0].frameWidth), 20);
            assert.equal(await scaling.getByRole("button", { name: "Apply Changes", exact: true }).isDisabled(), true);
            assert.match(await scaling.locator(".sprite-slot-validation").first().innerText(), /column/);
            await scaling.getByRole("button", { name: "Discard uncommitted changes", exact: true }).click();
            assert.equal(await width.inputValue(), "40");
            await width.fill("12");
            await double("width").click();
            assert.equal(await width.inputValue(), "24", "the shortcut reads the latest manual edit");
            await width.fill("5");
            assert.equal(await half("width").isDisabled(), true);
            assert.match(await half("width").getAttribute("title"), /Cannot halve 5 pixels exactly/);
            assert.equal(await double("width").isEnabled(), true);
            await double("width").click();
            assert.equal(await width.inputValue(), "10");
            for (const invalid of ["", "0", "-2", "1.5", "9007199254740992"]) {
                await width.fill(invalid);
                assert.equal(await half("width").isDisabled(), true, invalid);
                assert.equal(await double("width").isDisabled(), true, invalid);
            }
            await width.fill("4503599627370496");
            assert.equal(await half("width").isEnabled(), true);
            assert.equal(await double("width").isDisabled(), true);
            await width.evaluate(input => { input.value = "not-a-number"; input.dispatchEvent(new Event("input", { bubbles: true })); });
            assert.equal(await half("width").isDisabled(), true);
            assert.equal(await double("width").isDisabled(), true);
            const beforeDisabledClick = await scaling.evaluate(() => JSON.stringify(Editor.getSelectedDefinition()));
            await double("width").dispatchEvent("click");
            assert.equal(await scaling.evaluate(() => JSON.stringify(Editor.getSelectedDefinition())), beforeDisabledClick);
            await width.fill("40"); await width.press("Tab");
            assert.equal(await scaling.evaluate(() => Editor.spriteDrafts.size), 0, await scaling.evaluate(() => JSON.stringify({
                draft: Editor.spriteDrafts.get("roamingEnemy"), errors: World.getSpriteDefinitionErrors(Editor.getSelectedDefinition())
            })));
            assert.equal(await scaling.evaluate(() => {
                const frame = document.querySelector(".sprite-preview-frame");
                return frame === scalingSnapshot.frame && frame.contentWindow.SpritePreview === scalingSnapshot.preview &&
                    frame.contentWindow.SpritePreview.elapsedMs >= scalingSnapshot.elapsed &&
                    document.querySelector(".sprite-frame-grid") === scalingSnapshot.canvas &&
                    document.querySelector('[aria-label="Preview animation"]').value === scalingSnapshot.animation &&
                    JSON.stringify(Editor.getSelectedDefinition().lods.map(lod => lod.sheetId)) === JSON.stringify(scalingSnapshot.sheets);
            }), true);
            assert.equal(await scaling.getByRole("button", { name: "Hide frame grid for Near", exact: true }).getAttribute("aria-expanded"), "true");
            const roundtrip = await scaling.evaluate(async () => {
                const opened = await TardQuestWorldPackage.open(await TardQuestWorldPackage.create(Editor.getAuthoredWorldData()));
                const lod = opened.worldData.spriteDefinitions.roamingEnemy.lods[0];
                opened.assetStore.close(); return lod;
            });
            assert.deepEqual(roundtrip, { sheetId: "roamingEnemy-1", frameWidth: 40, frameHeight: 40 });
            for (const [viewportWidth, viewportHeight] of [[1440, 1000], [1024, 768], [390, 800]]) {
                await scaling.setViewportSize({ width: viewportWidth, height: viewportHeight });
                await width.scrollIntoViewIfNeeded();
                assert.equal(await width.evaluate(input => {
                    const group = input.closest(".sprite-dimension-control");
                    const buttons = group.querySelectorAll("button");
                    return group.scrollWidth <= group.clientWidth &&
                        buttons[0].getBoundingClientRect().right <= buttons[1].getBoundingClientRect().left &&
                        buttons[1].getBoundingClientRect().right <= input.getBoundingClientRect().left &&
                        input.labels.length === 1 && ! group.closest("label");
                }), true);
                await scaling.screenshot({ path: `/tmp/sprite-scaling-${viewportWidth}.png` });
            }
            assert.deepEqual(failures, []);
        } finally { await scaling.close(); }
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on("pageerror", error => { errors.push(error.message); console.error("Page error:", error.message); });
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.world?.maps.length > 0, null, { timeout: 15000 });
    await page.evaluate(() => {
        window.showDirectoryPicker = undefined; window.showOpenFilePicker = undefined; window.showSaveFilePicker = undefined;
        document.getElementById("tabImages").checked = true;
    });
    await page.locator('input[name="texture-type"][value="spriteSheet"]').check({ force: true });
    const images = await page.evaluate(() => [40, 20, 10].map((size, index) => {
        const canvas = document.createElement("canvas"); canvas.width = size * 8; canvas.height = size * 2;
        const ctx = canvas.getContext("2d");
        for (let column = 0; column < 8; column++) for (let row = 0; row < 2; row++) {
            ctx.fillStyle = `rgb(${220 - index * 50},${column * 28},${40 + row * 140})`;
            ctx.fillRect(column * size, row * size, size, size);
        }
        return canvas.toDataURL().split(",")[1];
    }));
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), "sprite-sheets-"));
    context.after(() => fs.rm(directory, { recursive: true, force: true }));
    await fs.mkdir(path.join(directory, "roaming-enemy"));
    for (const [index, name] of ["near", "mid", "far"].entries()) await fs.writeFile(path.join(directory, "roaming-enemy", `${name}.png`), Buffer.from(images[index], "base64"));
    await fs.writeFile(path.join(directory, "merchant.png"), Buffer.from(images[0], "base64"));
    await fs.writeFile(path.join(directory, "broken.png"), "bad png");
    const chooser = page.waitForEvent("filechooser");
    await page.locator("#scanImageDefinitionDirectory").click();
    await (await chooser).setFiles(directory);
    await page.waitForFunction(() => ! Editor.imageDefinitionEditing.busy);
    assert.equal(await page.evaluate(() => World.getSpriteSheetDefinitions().length), 4);
    assert.equal(await page.evaluate(() => World.getSpriteDefinitions().length), 0);
    assert.match(await page.locator("#imageDefinitionStatus").textContent(), /broken.png/);
    assert.match(await page.locator(".sprite-sheet-tree").textContent(), /roaming-enemy/);
    await page.evaluate(() => {
        for (const proposal of Editor.proposeSpritesFromSheets(World.getSpriteSheetDefinitions())) Editor.createSpriteFromSheets(proposal.sheetIds, proposal.name);
        Editor.updateDefinitionList();
    });
    assert.equal(await page.evaluate(() => World.getSpriteDefinitions().length), 2);
    await page.evaluate(() => Editor.openSpriteDefinition(World.getSpriteDefinitions().find(sprite => sprite.name === "Roaming Enemy").id));
    await page.getByLabel("Directional — 8 views", { exact: true }).check();
    assert.match(await page.locator(".sprite-slot-validation").first().textContent(), /expected 8/);
    assert.equal(await page.locator('input[name="definition-type"][value="sprite"]').count(), 0);
    assert.equal(await page.locator(".sprite-sheet-library").count(), 0);
    assert.equal(await page.locator(".sprite-sheet-picker").count(), 1);
    assert.equal(await page.locator("#tabImages").isChecked(), true);
    await page.evaluate(() => {
        window.originalSpriteFrame = document.querySelector(".sprite-preview-frame");
        window.originalPreviewDocument = window.originalSpriteFrame.contentWindow.document;
    });
    assert.equal(await page.evaluate(() => {
        SpriteDefinitionSchema.assertWorld(Editor.getAuthoredWorldData());
        return World.getSpriteDefinition(Editor.getSelectedDefinitionId()).directional;
    }), false, "invalid working changes must leave a valid committed Sprite for save/Test");
    for (const [index, size] of [40, 20, 10].entries()) {
        await page.locator(".sprite-grid-toggle").nth(index).click();
        await page.getByLabel(`Frame width for LOD ${index + 1}`, { exact: true }).fill(String(size));
        await page.getByLabel(`Frame width for LOD ${index + 1}`, { exact: true }).press("Tab");
        await page.getByLabel(`Frame height for LOD ${index + 1}`, { exact: true }).fill(String(size));
        await page.getByLabel(`Frame height for LOD ${index + 1}`, { exact: true }).press("Tab");
    }
    await page.getByLabel("Frame Count", { exact: true }).fill("2");
    await page.getByLabel("Frame Count", { exact: true }).press("Tab");
    assert.match(await page.locator(".sprite-validation").textContent(), /^All assigned/);
    assert.equal(await page.evaluate(() => document.querySelector(".sprite-preview-frame") === window.originalSpriteFrame), true);
    assert.equal(await page.evaluate(() => window.originalSpriteFrame.contentWindow.document === window.originalPreviewDocument), true);
    await page.locator(".sprite-preview-frame").scrollIntoViewIfNeeded();
    const diagnostics = () => page.evaluate(() => document.querySelector(".sprite-preview-frame")?.contentWindow?.SpritePreview?.diagnostics);
    const waitPreview = () => page.waitForFunction(() => document.querySelector(".sprite-preview-frame")?.contentWindow?.SpritePreview?.diagnostics?.rectangle, null, { timeout: 15000 });
    try { await waitPreview(); } catch (error) {
        console.error(await page.locator(".sprite-renderer-preview").textContent());
        console.error(await page.evaluate(() => ({ ready: Boolean(document.querySelector(".sprite-preview-frame")?.contentWindow?.SpritePreview), settings: Editor.spritePreviewSettings })));
        throw error;
    }
    assert.equal(await page.locator(".sprite-renderer-preview").getAttribute("data-booted"), "true");
    assert.equal((await page.request.get(new URL("sprite-preview.html", page.url()).href)).status(), 200);
    await page.locator("#definitionWorkspace").screenshot({ path: "/tmp/tardquest-sprite-composer.png" });
    const initial = await diagnostics();
    assert.equal(initial.lodIndex, 0);
    await page.evaluate(() => {
        window.persistentSpriteFrame = document.querySelector(".sprite-preview-frame");
        window.previewBeforeEdit = window.persistentSpriteFrame.contentWindow.SpritePreview;
        window.previewTimeBeforeEdit = window.previewBeforeEdit.elapsedMs;
        window.pixelDataBeforeEdit = window.persistentSpriteFrame.contentWindow.eval("SceneRenderer.spriteImageDataById[SpritePreview.sprite.id][0]");
    });
    const timing = page.getByLabel("Frame Duration (ms)", { exact: true });
    await timing.fill("150");
    await timing.dispatchEvent("change");
    assert.equal(await timing.evaluate(input => input === document.activeElement), true);
    await page.waitForFunction(() => document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview.sprite?.animations.idle.frameDurationMs === 150);
    assert.equal(await page.evaluate(() => document.querySelector(".sprite-preview-frame") === window.persistentSpriteFrame &&
        window.persistentSpriteFrame.contentWindow.SpritePreview === window.previewBeforeEdit &&
        window.previewBeforeEdit.elapsedMs >= window.previewTimeBeforeEdit &&
        window.persistentSpriteFrame.contentWindow.eval("SceneRenderer.spriteImageDataById[SpritePreview.sprite.id][0]") === window.pixelDataBeforeEdit), true);
    assert.equal(await page.locator("#tabImages").isChecked(), true);
    const mapIds = await page.evaluate(() => {
        const maps = ["Clear Sprite chamber", "Occluded Sprite chamber"].map(name => World.createMap(World.regions[0].id, name, 9, 5));
        for (const map of maps) for (let y = 1; y < 4; y++) for (let x = 1; x < 8; x++) {
            const cell = map.getCell(x, y);
            cell.ambientLight = { r: 0.25, g: 0.25, b: 0.25 }; cell.fogDensity = 0.2;
        }
        maps[1].getCell(3, 2).isWall = true;
        const sky = document.createElement("canvas"); sky.width = 32; sky.height = 16;
        const context = sky.getContext("2d");
        context.fillStyle = "#223344"; context.fillRect(0, 0, 32, 8);
        context.fillStyle = "#667788"; context.fillRect(0, 8, 32, 8);
        World.setBackgroundDefinition({ id: "sprite-sky", name: "Sprite sky", src: sky.toDataURL(),
            width: 32, height: 16, frameCount: 2, frameDelayMs: 100 });
        for (const map of maps) map.backgroundId = "sprite-sky";
        return maps.map(map => map.id);
    });
    // Rebuild controls with the newly authored environment options.
    await page.evaluate(() => Editor.updateDefinitionEditor());
    await waitPreview();
    const originalWorld = await page.evaluate(() => JSON.stringify(World.toData()));
    const paintedBounds = () => page.evaluate(() => {
        const canvas = document.querySelector(".sprite-preview-frame").contentWindow.document.getElementById("scene");
        const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
        let left = canvas.width, right = -1;
        for (let y = 0; y < canvas.height; y++) for (let x = 0; x < canvas.width; x++) {
            const index = (x + y * canvas.width) * 4;
            if (pixels[index] > pixels[index + 1] + 30 && pixels[index] > pixels[index + 2] + 30) { left = Math.min(left, x); right = Math.max(right, x); }
        }
        return Math.max(0, right - left + 1);
    });
    const nearPaintedWidth = await paintedBounds();
    assert.ok(nearPaintedWidth > 100, "the production renderer paints the target");
    await page.getByLabel("Distance in cells", { exact: true }).fill("3");
    await page.getByLabel("Distance in cells", { exact: true }).press("Tab");
    await page.waitForFunction(() => document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview.diagnostics?.distance === 3);
    const far = await diagnostics();
    assert.equal(far.lodIndex, 2);
    assert.ok(far.rectangle.w < initial.rectangle.w / 2);
    assert.ok(await paintedBounds() < nearPaintedWidth / 2, "far pixels occupy less screen width");
    for (let direction = 0; direction < 8; direction++) {
        await page.getByLabel("Relative facing", { exact: true }).selectOption(String(direction));
        await page.waitForFunction(column => document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview.diagnostics?.column === column, direction);
    }
    await page.locator(".sprite-viewer-settings").evaluate(el => { el.open = true; });
    await page.getByLabel("Sight sensitivity", { exact: true }).fill("0.5");
    await page.getByLabel("Sight sensitivity", { exact: true }).press("Tab");
    await page.getByLabel("Distance in cells", { exact: true }).fill("1");
    await page.getByLabel("Distance in cells", { exact: true }).press("Tab");
    await page.waitForFunction(() => { const data = document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview.diagnostics; return data?.distance === 1 && data.lodIndex === 1; });
    await page.waitForFunction(() => document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview.diagnostics?.row === 1);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.waitForFunction(() => {
        const preview = document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview;
        return preview.frameId === null && preview.playing === false && preview.desiredPlaying === false;
    });
    await context.test("relative-facing arrows wrap, preserve playback and remain preview-only", async () => {
        const select = page.getByLabel("Relative facing", { exact: true });
        const facingRow = page.locator(".sprite-preview-facing-row");
        const left = page.getByRole("button", { name: "Rotate relative facing left", exact: true });
        const right = page.getByRole("button", { name: "Rotate relative facing right", exact: true });
        await page.evaluate(() => {
            Editor.markWorldSaved();
            const frame = document.querySelector(".sprite-preview-frame");
            const preview = frame.contentWindow.SpritePreview;
            window.rotationSnapshot = { frame, document: frame.contentDocument, preview, map: preview.map,
                target: preview.target, elapsedMs: preview.elapsedMs, row: preview.diagnostics.row,
                animation: Editor.spritePreviewSettings.animation, world: JSON.stringify(World.toData()) };
        });
        const expectFacing = async expected => {
            assert.equal(await select.inputValue(), String(expected));
            assert.equal(await page.evaluate(() => Editor.spritePreviewSettings.facing), expected);
            await page.waitForFunction(value => {
                const preview = document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview;
                return preview.settings.facing === value && preview.diagnostics?.column === value;
            }, expected);
            assert.equal(await page.evaluate(() => {
                const saved = window.rotationSnapshot;
                const frame = document.querySelector(".sprite-preview-frame");
                const preview = frame.contentWindow.SpritePreview;
                return frame === saved.frame && frame.contentDocument === saved.document && preview === saved.preview &&
                    preview.map === saved.map && preview.target === saved.target && preview.elapsedMs === saved.elapsedMs &&
                    preview.diagnostics.row === saved.row && ! preview.playing && ! preview.desiredPlaying &&
                    Editor.spritePreviewSettings.animation === saved.animation && ! Editor.spritePreviewSettings.playing;
            }), true, "Rotation retains the scene, paused animation row, clock and selection");
            assert.equal(await page.getByRole("button", { name: "Play", exact: true }).isVisible(), true);
        };
        await select.selectOption("0"); await expectFacing(0);
        await left.click(); await expectFacing(7);
        await right.click(); await expectFacing(0);
        await select.selectOption("7"); await expectFacing(7);
        await right.click(); await expectFacing(0);
        await left.click(); await expectFacing(7);
        await select.selectOption("0"); await expectFacing(0);
        for (let step = 1; step <= 8; step++) { await right.click(); await expectFacing(step % 8); }
        for (let step = 1; step <= 8; step++) { await left.click(); await expectFacing((8 - step) % 8); }
        await select.selectOption("3"); await expectFacing(3);
        await right.click(); await expectFacing(4);
        await left.click(); await expectFacing(3);
        await select.focus(); await page.keyboard.press("Tab");
        assert.equal(await left.evaluate(button => button === document.activeElement), true);
        await page.keyboard.press("Enter"); await expectFacing(2);
        assert.equal(await left.evaluate(button => button.matches(":focus-visible") && getComputedStyle(button).outlineStyle !== "none"), true);
        await page.keyboard.press("Tab");
        assert.equal(await right.evaluate(button => button === document.activeElement), true);
        await page.keyboard.press("Space"); await expectFacing(3);
        assert.equal(await page.evaluate(() => JSON.stringify(World.toData()) === window.rotationSnapshot.world && ! Editor.hasUnsavedWorldChanges() && ! Editor.spriteDrafts.size), true);
        for (const width of [1440, 1024, 390]) {
            await page.setViewportSize({ width, height: 1100 });
            if (width <= 1100) await page.getByRole("button", { name: "Preview", exact: true }).click();
            assert.equal(await facingRow.isVisible(), true);
            const boxes = await Promise.all([select, left, right].map(control => control.boundingBox()));
            assert.ok(boxes.every(Boolean));
            assert.ok(boxes[0].x + boxes[0].width <= boxes[1].x && boxes[1].x + boxes[1].width <= boxes[2].x);
            assert.ok(Math.abs(boxes[0].y + boxes[0].height / 2 - boxes[1].y - boxes[1].height / 2) <= 1);
            assert.ok(Math.abs(boxes[1].y + boxes[1].height / 2 - boxes[2].y - boxes[2].height / 2) <= 1);
            assert.equal(await facingRow.evaluate(element => element.scrollWidth <= element.clientWidth), true);
            assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
            await facingRow.screenshot({ path: `/tmp/sprite-preview-facing-${isFirefox ? "firefox" : "chromium"}-${width}.png` });
        }
        await page.setViewportSize({ width: 1440, height: 1100 });
        const assertUnavailable = async () => {
            assert.equal(await select.isDisabled(), true);
            assert.equal(await facingRow.locator("button").count(), 2);
            for (const button of await facingRow.locator("button").all()) {
                assert.equal(await button.isHidden(), true);
                assert.equal(await button.isDisabled(), true);
                await button.evaluate(element => element.click());
            }
            assert.equal(await page.evaluate(() => Editor.spritePreviewSettings.facing), 3);
        };
        const directional = page.getByLabel("Directional — 8 views", { exact: true });
        await directional.uncheck(); await assertUnavailable();
        await directional.check();
        assert.equal(await select.isEnabled(), true);
        assert.equal(await left.isVisible() && await right.isVisible(), true);
        await page.getByLabel("Sprite Type", { exact: true }).selectOption("surface"); await assertUnavailable();
        await page.getByRole("button", { name: "Discard uncommitted changes", exact: true }).click();
        assert.equal(await select.isEnabled(), true);
        assert.equal(await left.isVisible() && await right.isVisible(), true);
        await expectFacing(3);
        assert.equal(await page.evaluate(() => JSON.stringify(World.toData()) === window.rotationSnapshot.world && ! Editor.hasUnsavedWorldChanges()), true);
        await page.locator(".sprite-preview-frame").scrollIntoViewIfNeeded();
        await page.getByRole("button", { name: "Play", exact: true }).click();
        await page.waitForFunction(() => {
            const preview = window.rotationSnapshot.preview;
            return preview.playing && preview.elapsedMs > window.rotationSnapshot.elapsedMs;
        });
        const playingTime = await page.evaluate(() => window.rotationSnapshot.preview.elapsedMs);
        await right.click();
        await page.waitForFunction(time => {
            const preview = document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview;
            return preview.diagnostics?.column === 4 && preview.playing && preview.desiredPlaying && preview.elapsedMs >= time;
        }, playingTime);
        assert.equal(await page.getByRole("button", { name: "Pause", exact: true }).isVisible(), true);
        assert.equal(await page.evaluate(() => {
            const saved = window.rotationSnapshot;
            return document.querySelector(".sprite-preview-frame") === saved.frame && saved.frame.contentDocument === saved.document &&
                saved.frame.contentWindow.SpritePreview === saved.preview && saved.preview.map === saved.map && saved.preview.target === saved.target &&
                Editor.spritePreviewSettings.playing && Editor.spritePreviewSettings.animation === saved.animation &&
                JSON.stringify(World.toData()) === saved.world && ! Editor.hasUnsavedWorldChanges();
        }), true, "Playing rotation keeps the same scene and advancing animation clock");
        await page.getByRole("button", { name: "Pause", exact: true }).click();
        await page.waitForFunction(() => ! window.rotationSnapshot.preview.playing && ! window.rotationSnapshot.preview.desiredPlaying);
    });
    await page.getByRole("button", { name: "Reset animation", exact: true }).click();
    await page.waitForFunction(() => {
        const preview = document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview;
        return preview.diagnostics?.row === 0 && preview.elapsedMs === 0;
    });
    await page.getByLabel("Sight range", { exact: true }).fill("0");
    await page.getByLabel("Sight range", { exact: true }).press("Tab");
    await page.waitForFunction(() => document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview.diagnostics?.visibility === "Not visible");
    await page.getByLabel("Sight range", { exact: true }).fill("2");
    await page.getByLabel("Sight range", { exact: true }).press("Tab");
    await page.getByLabel("Distance in cells", { exact: true }).fill("3");
    await page.getByLabel("Distance in cells", { exact: true }).press("Tab");
    await page.getByLabel("Environment", { exact: true }).selectOption(mapIds[0]);
    await page.getByLabel("Camera cell Y", { exact: true }).fill("2");
    await page.getByLabel("Camera cell Y", { exact: true }).press("Tab");
    await page.waitForFunction(() => { const preview = document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview; return preview.diagnostics?.fog < 0.9 && preview.viewer?.y === 2; });
    assert.equal((await diagnostics()).occluded, false);
    assert.equal(await page.evaluate(() => document.querySelector(".sprite-preview-frame").contentWindow.eval(
        'SceneRenderer.backgroundDefinition.id === "sprite-sky" && SceneRenderer.backgroundFrameImageData.length === 2 && SceneRenderer.animationFrameId === null && SpritePreview.frameId === null'
    )), true, "background loading must not start an independent renderer clock while paused");
    await page.getByLabel("Environment", { exact: true }).selectOption(mapIds[1]);
    await page.waitForFunction(() => document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview.diagnostics?.occluded === true);
    assert.equal((await diagnostics()).visibility, "Not visible");
    await page.getByRole("button", { name: "Reset to clear chamber", exact: true }).click();
    await page.waitForFunction(() => document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview.map?.id === "sprite-chamber");
    assert.equal(await page.evaluate(() => JSON.stringify(World.toData())), originalWorld);
    // Reuse, replace and reload one resource without changing references or
    // leaving the retired renderer's animation work running.
    const shared = await page.evaluate(async () => {
        const sprite = Editor.getSelectedDefinition();
        const sheet = World.getSpriteSheetDefinition(sprite.lods[0].sheetId);
        const reused = Editor.createSpriteFromSheets([sheet.id], "Reused Image");
        window.retiredSpritePreview = document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview;
        const oldSource = sheet.src;
        const file = new File([await (await fetch(sheet.src)).blob()], sheet.sourceName, { type: "image/png" });
        await Editor.importImageDefinitionRecords("spriteSheet", [{ file, relativePath: sheet.sourcePath }], sheet.id);
        const replacement = World.getSpriteSheetDefinition(sheet.id);
        return { id: sheet.id, reusedId: reused.id, sourceChanged: replacement.src !== oldSource,
            oldReleased: ! Editor.worldFileEditing.assetStore.entries().some(asset => asset.url === oldSource),
            samePreview: document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview === window.retiredSpritePreview,
            users: World.getSpriteSheetUsages(sheet.id).length,
            deleteBlocked: ! World.removeSpriteSheetDefinition(sheet.id) };
    });
    assert.equal(shared.sourceChanged, true);
    assert.equal(shared.oldReleased, true);
    assert.equal(shared.samePreview, true);
    assert.equal(shared.users, 2);
    assert.equal(shared.deleteBlocked, true);
    await waitPreview();
    const spriteId = await page.evaluate(() => Editor.getSelectedDefinition().id);
    const surfaceId = await page.evaluate(() => {
        const sheet = World.getSpriteSheetDefinitions().find(sheet => sheet.name === "merchant");
        const surface = { ...Editor.createSpriteDefaults(), id: "surface-preview", name: "Surface preview", type: "surface", plane: "floor",
            lods: [{ sheetId: sheet.id, frameWidth: sheet.width, frameHeight: sheet.height }] };
        if (! World.setSpriteDefinition(surface)) throw new Error(World.lastSpriteError);
        Editor.openSpriteDefinition(surface.id);
        return surface.id;
    });
    for (const plane of ["floor", "ceiling", "wall"]) {
        await page.getByLabel("Surface Plane", { exact: true }).selectOption(plane);
        await page.waitForFunction(plane => {
            const preview = document.querySelector(".sprite-preview-frame")?.contentWindow?.SpritePreview;
            return preview?.ready && preview.sprite?.plane === plane;
        }, plane);
    }
    await page.evaluate(id => Editor.openSpriteDefinition(id), spriteId);
    await waitPreview();
    const roundtrip = await page.evaluate(async () => {
        const sprite = Editor.getSelectedDefinition();
        const map = World.maps.find(map => map.name === "Clear Sprite chamber");
        map.setEntrance(1, 2, 1);
        World.startingLocation = { mapId: map.id, entranceId: null };
        World.setEntityDefinition({ id: "sprite-test", name: "Sprite Test", spriteIds: [sprite.id] });
        map.addEntityPlacement("sprite-test", 4, 2, { id: "sprite-target" });
        const packageBlob = await TardQuestWorldPackage.create(Editor.getAuthoredWorldData(), { assetStore: Editor.worldFileEditing.assetStore });
        const archive = await TardQuestZipArchive.open(packageBlob);
        const manifest = JSON.parse(await archive.text("world.json"));
        const count = archive.paths().filter(path => path.startsWith("assets/sprite-sheets/")).length;
        const opened = await TardQuestWorldPackage.open(packageBlob);
        const second = await TardQuestWorldPackage.create(opened.worldData, { assetStore: opened.assetStore });
        const reopened = await TardQuestWorldPackage.open(second);
        const correct = reopened.worldData.spriteDefinitions[sprite.id].lods.every(lod => reopened.worldData.spriteSheetDefinitions[lod.sheetId].src.startsWith("blob:"));
        opened.assetStore.close(); reopened.assetStore.close();
        window.spriteTestPackage = packageBlob;
        return { count, correct, embedded: Object.hasOwn(manifest.spriteDefinitions[sprite.id], "src") };
    });
    assert.deepEqual(roundtrip, { count: 4, correct: true, embedded: false });
    // Replace, keyboard reorder and native drop update references without changing sheets.
    await page.evaluate(() => {
        Editor.saveDefinitionChange(Editor.getSelectedDefinition(), sprite => { [sprite.lods[0], sprite.lods[1]] = [sprite.lods[1], sprite.lods[0]]; });
    });
    await page.locator('.sprite-lod-slot[data-lod-index="1"]').getByRole("button", { name: "Move Up variant 2", exact: true }).click();
    await page.evaluate(() => {
        const slots = document.querySelectorAll(".sprite-lod-slot");
        const dataTransfer = new DataTransfer(); dataTransfer.setData("application/x-tardquest-slot", "0");
        slots[1].dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer }));
    });
    assert.equal(await page.evaluate(() => World.getSpriteSheetDefinitions().length), 4);
    await page.locator(".sprite-renderer-preview").screenshot({ path: "/tmp/tardquest-sprite-preview.png" });
    packagedWorldBytes = Buffer.from(await page.evaluate(async () => [...new Uint8Array(await window.spriteTestPackage.arrayBuffer())]));
    assert.equal(await page.locator("#tabImages").isChecked(), true);
    assert.equal(await page.locator("#tabDefinitions").isChecked(), false);
    await page.locator('label[for="tabDefinitions"]').click();
    await page.locator('label[for="tabImages"]').click();
    await waitPreview();
    assert.equal(await page.evaluate(() => Editor.getActiveDefinitionType()), "sprite");
    assert.equal(await page.evaluate(() => document.getElementById("definitionWorkspace").parentElement.id), "visualDefinitionWorkspaceHost");
    assert.equal(await page.locator(".sprite-preview-frame").count(), 1);
    const standalone = await browser.newPage();
    standalone.on("pageerror", error => errors.push(error.message));
    await standalone.goto(`http://127.0.0.1:${server.address().port}/game.html?world=sprite-world.tqworld`);
    await standalone.waitForFunction(() => window.TardQuestStandaloneRuntime?.start);
    await standalone.locator("#startGameBtn").click();
    await standalone.waitForFunction(() => window.TardQuestWorldRuntime?.map?.entities.some(entity => entity.placementId === "sprite-target") && SceneRenderer.sprites.some(sprite => sprite.entity.placementId === "sprite-target"));
    assert.equal(await standalone.evaluate(() => Object.keys(SceneRenderer.spriteSheetDefinitions).length), 4);
    assert.equal(await standalone.evaluate(({ spriteId, shared }) => {
        const lodIndex = World.getSpriteDefinition(spriteId).lods.findIndex(lod => lod.sheetId === shared.id);
        return SceneRenderer.spriteCanvasById[spriteId][lodIndex] === SceneRenderer.spriteCanvasById[shared.reusedId][0];
    }, { spriteId, shared }), true, "shared decoded sheet data supports different per-Sprite frame layouts");
    await standalone.close();
    const saveState = await page.evaluate(async () => {
        const create = TardQuestWorldPackage.create;
        const download = Editor.downloadWorldFile;
        const name = World.name;
        TardQuestWorldPackage.create = async (...args) => {
            const blob = await create.apply(TardQuestWorldPackage, args);
            World.name = "Edited during sprite export";
            return blob;
        };
        Editor.downloadWorldFile = () => {};
        try {
            const saved = await Editor.saveWorldFile();
            return { saved, dirty: Editor.hasUnsavedWorldChanges() };
        } finally {
            TardQuestWorldPackage.create = create;
            Editor.downloadWorldFile = download;
            World.name = name;
        }
    });
    assert.deepEqual(saveState, { saved: true, dirty: true });
    // Test uses a different renderer context and retains the same sheet library.
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(() => Editor.testPreview.isReady && Editor.testPreview.activeRequestId === null && document.getElementById("testPreviewFrame").contentWindow.TardQuestWorldRuntime?.map);
    assert.equal(await page.evaluate(() => document.getElementById("testPreviewFrame").contentWindow.eval("Object.keys(SceneRenderer.spriteSheetDefinitions).length")), 4);
    await page.waitForFunction(() => document.querySelector(".sprite-preview-frame").contentWindow.SpritePreview.frameId === null);
    await page.evaluate(() => { Editor.clearDefinitionPreviews(); window.retiredSpritePreview = null; });
    assert.equal(await page.locator(".sprite-preview-frame").count(), 0);
    assert.deepEqual(errors, []);
    await context.test("Sprite identity, frame disclosures, directional corrections and animation edits remain stable", async () => {
        const authoring = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
        const authoringErrors = [];
        authoring.on("pageerror", error => authoringErrors.push(error.message));
        try {
            await authoring.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
            await authoring.waitForFunction(() => typeof Editor !== "undefined" && Editor.world?.maps.length);
            await authoring.evaluate(() => {
                for (const [index, size] of [40, 20, 10].entries()) {
                    const canvas = document.createElement("canvas"); canvas.width = size * 8; canvas.height = size * 2;
                    canvas.getContext("2d").fillRect(0, 0, canvas.width, canvas.height);
                    World.setSpriteSheetDefinition({ id: `refinement-sheet-${index}`, name: `Sheet ${index + 1}`,
                        src: canvas.toDataURL(), width: canvas.width, height: canvas.height });
                }
                const sprite = Editor.createSpriteFromSheets([0, 1, 2].map(index => `refinement-sheet-${index}`), "Refinement sprite");
                Editor.createSpriteFromSheets(["refinement-sheet-0"], "Existing sprite");
                World.setEntityDefinition({ id: "refinement-entity", name: "Refinement entity", spriteIds: [sprite.id] });
                Editor.openSpriteDefinition(sprite.id);
                window.refinementFrame = document.querySelector(".sprite-preview-frame");
            });
            assert.equal(await authoring.getByLabel("Sprite ID", { exact: true }).isVisible(), true);
            assert.deepEqual((await authoring.locator(".sprite-composition-inspector > fieldset > legend").allTextContents()).slice(0, 3),
                ["Identity", "Rendering", "Distance variants · closest to farthest (LOD)"]);
            const name = authoring.locator(".definition-identity").getByLabel("Name", { exact: true });
            await name.fill("Renamed refinement"); await name.press("Tab");
            const spriteIdInput = authoring.getByLabel("Sprite ID", { exact: true });
            await spriteIdInput.fill("existing-sprite"); await spriteIdInput.press("Tab");
            assert.match(await authoring.locator(".sprite-identity-error").textContent(), /unique/);
            assert.equal(await name.inputValue(), "Renamed refinement");
            assert.equal(await spriteIdInput.inputValue(), "existing-sprite");
            await spriteIdInput.fill("refined-sprite"); await spriteIdInput.press("Tab");
            assert.equal(await authoring.evaluate(() => Editor.getSelectedDefinitionId()), "refined-sprite");
            assert.deepEqual(await authoring.evaluate(() => World.getEntityDefinition("refinement-entity").spriteIds), ["refined-sprite"]);
            assert.equal(await authoring.getByLabel("Frame width for LOD 1", { exact: true }).isVisible(), false);
            await authoring.locator(".sprite-grid-toggle").first().click();
            await authoring.getByLabel("Grid zoom for variant 1", { exact: true }).fill("2");
            await authoring.getByLabel("Frame row to inspect for variant 1", { exact: true }).fill("1");
            await authoring.getByLabel("Frame row to inspect for variant 1", { exact: true }).press("Tab");
            const setWidth = async (index, width) => {
                const input = authoring.getByLabel(`Frame width for LOD ${index + 1}`, { exact: true });
                await input.fill(String(width)); await input.press("Tab");
            };
            await setWidth(0, 80);
            assert.equal(await authoring.getByRole("button", { name: "Convert to directional?", exact: true }).count(), 0, "four columns are not a directional correction");
            await setWidth(0, 40);
            assert.equal(await authoring.getByRole("button", { name: "Convert to directional?", exact: true }).count(), 0, "incompatible remaining LODs suppress the correction");
            for (const [index, size] of [40, 20, 10].entries()) {
                if (index) await authoring.locator(".sprite-grid-toggle").nth(index).click();
                await setWidth(index, size);
                const height = authoring.getByLabel(`Frame height for LOD ${index + 1}`, { exact: true });
                await height.fill(String(size)); await height.press("Tab");
            }
            await authoring.locator(".sprite-grid-toggle").first().click();
            assert.equal(await authoring.getByLabel("Frame width for LOD 1", { exact: true }).isVisible(), false);
            assert.match(await authoring.locator(".sprite-slot-validation").first().textContent(), /expected 1 column/);
            assert.equal(await authoring.getByRole("button", { name: "Convert to directional?", exact: true }).count(), 3);
            await authoring.getByRole("button", { name: "Convert to directional?", exact: true }).first().click();
            assert.equal(await authoring.getByLabel("Directional — 8 views", { exact: true }).isChecked(), true);
            assert.equal(await authoring.evaluate(() => World.getSpriteSheetDefinitions().some(sheet => Object.hasOwn(sheet, "directional"))), false);
            await authoring.locator(".sprite-grid-toggle").first().click();
            await authoring.getByLabel("World width (cells)", { exact: true }).fill("1.5");
            await authoring.getByLabel("World width (cells)", { exact: true }).press("Tab");
            await authoring.getByLabel("Move Down variant 1", { exact: true }).click();
            assert.equal(await authoring.locator(".sprite-grid-toggle").nth(1).getAttribute("aria-expanded"), "true");
            assert.equal(await authoring.getByLabel("Grid zoom for variant 2", { exact: true }).inputValue(), "2");
            assert.equal(await authoring.getByLabel("Frame row to inspect for variant 2", { exact: true }).inputValue(), "1");
            // Distinct controls survive even when two slots refer to the same sheet.
            await authoring.getByLabel("Grid zoom for variant 1", { exact: true }).fill("1.5");
            await authoring.getByLabel("Grid zoom for variant 3", { exact: true }).fill("3");
            await authoring.getByLabel("Choose Sheet for LOD 3", { exact: true }).selectOption("refinement-sheet-1");
            assert.equal(await authoring.getByLabel("Grid zoom for variant 3", { exact: true }).inputValue(), "3");
            assert.equal(await authoring.getByLabel("Frame height for LOD 3", { exact: true }).inputValue(), "20", "replacement preserves the established two-row layout");
            assert.deepEqual(await authoring.evaluate(() => World.getSpriteDefinitionErrors(Editor.getSelectedDefinition())), []);
            await authoring.getByLabel("Move Up variant 3", { exact: true }).click();
            await authoring.getByLabel("Move Up variant 2", { exact: true }).click();
            assert.equal(await authoring.getByLabel("Grid zoom for variant 1", { exact: true }).inputValue(), "3");
            assert.equal(await authoring.getByLabel("Grid zoom for variant 2", { exact: true }).inputValue(), "1.5");
            assert.equal(await authoring.getByLabel("Grid zoom for variant 3", { exact: true }).inputValue(), "2");
            for (let count = 0; count < 2; count++) await authoring.getByRole("button", { name: "Add Animation", exact: true }).click();
            assert.equal(await authoring.getByLabel("Rename animation animation_2", { exact: true }).evaluate(input => input === document.activeElement), true);
            await authoring.evaluate(() => Editor.saveDefinitionChange(Editor.getSelectedDefinition(), next => { next.animations.animation_2.nextAnimation = "idle"; }));
            await authoring.getByLabel("Preview animation", { exact: true }).selectOption("idle");
            const rename = authoring.getByLabel("Rename animation idle", { exact: true });
            await rename.fill("standing"); await rename.press("Tab");
            assert.deepEqual(await authoring.evaluate(() => {
                const sprite = Editor.getSelectedDefinition();
                return { ids: Object.keys(sprite.animations), defaultId: sprite.defaultAnimation, next: sprite.animations.animation_2.nextAnimation };
            }), { ids: ["standing", "animation_1", "animation_2"], defaultId: "standing", next: "standing" });
            assert.deepEqual(await authoring.locator(".definition-animation-card h3").allTextContents(), ["standing · Default", "animation_1", "animation_2"]);
            assert.equal(await authoring.getByLabel("Preview animation", { exact: true }).inputValue(), "standing");
            for (const invalid of ["animation_1", "", "123"]) {
                const input = authoring.getByLabel("Rename animation standing", { exact: true });
                await input.fill(invalid); await input.press("Tab");
                assert.match(await authoring.locator(".sprite-animation-error").first().textContent(), /unique animation ID/);
                assert.equal(await input.inputValue(), invalid);
            }
            const restored = authoring.getByLabel("Rename animation standing", { exact: true });
            await restored.fill("standing"); await restored.press("Tab");
            assert.equal(await authoring.evaluate(() => document.querySelector(".sprite-preview-frame") === window.refinementFrame), true);
            assert.equal(await authoring.getByLabel("Grid zoom for variant 3", { exact: true }).inputValue(), "2");
            const roundtrip = await authoring.evaluate(async () => {
                const blob = await TardQuestWorldPackage.create(Editor.getAuthoredWorldData());
                const opened = await TardQuestWorldPackage.open(blob);
                const sprite = opened.worldData.spriteDefinitions["refined-sprite"];
                const result = { ids: Object.keys(sprite.animations), next: sprite.animations.animation_2.nextAnimation,
                    directional: sprite.directional, sheets: sprite.lods.map(lod => lod.sheetId) };
                opened.assetStore.close(); return result;
            });
            assert.deepEqual(roundtrip, { ids: ["standing", "animation_1", "animation_2"], next: "standing", directional: true,
                sheets: ["refinement-sheet-1", "refinement-sheet-1", "refinement-sheet-0"] });
            assert.deepEqual(authoringErrors, []);
        } finally { await authoring.close(); }
    });
    await context.test("detected layouts remain editable through creation, assignment, export and gameplay", async () => {
        const authoring = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
        const failures = [];
        authoring.on("pageerror", error => failures.push(error.message));
        try {
            await authoring.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
            await authoring.waitForFunction(() => typeof Editor !== "undefined" && Editor.world?.maps.length);
            await authoring.evaluate(() => {
                for (const [index, size] of [40, 20, 10].entries()) {
                    const canvas = document.createElement("canvas"); canvas.width = size * 8; canvas.height = size * 16;
                    const ctx = canvas.getContext("2d");
                    for (let row = 0; row < 16; row++) for (let column = 0; column < 8; column++) {
                        ctx.fillStyle = `rgb(${row * 15},${column * 30},160)`;
                        ctx.fillRect(column * size, row * size, size, size);
                    }
                    const name = ["near", "mid", "far"][index];
                    World.setSpriteSheetDefinition({ id: name, name, src: canvas.toDataURL(), width: canvas.width, height: canvas.height });
                }
                Editor.navigateResource("spriteSheet", "near");
            });
            for (const name of ["far", "near", "mid"]) await authoring.getByLabel(`Select sheet ${name}`, { exact: true }).check();
            await authoring.getByRole("button", { name: "Create Distance Variant Sprite…", exact: true }).click();
            const dialog = authoring.locator("dialog[open]");
            await dialog.getByLabel("Directional — 8 views", { exact: true }).check();
            await dialog.getByLabel("Sprite name", { exact: true }).fill("Detected actor");
            assert.match(await dialog.locator(".sprite-layout-summary").textContent(), /16 animation rows available across all distance variants/);
            for (const [index, name] of ["near", "mid", "far"].entries()) {
                const size = [40, 20, 10][index];
                assert.equal(await dialog.getByLabel(`Frame width for ${name}`, { exact: true }).inputValue(), String(size));
                assert.equal(await dialog.getByLabel(`Frame height for ${name}`, { exact: true }).inputValue(), String(size));
            }
            const rowCount = dialog.getByLabel("Animation rows across distance variants", { exact: true });
            await rowCount.fill("8");
            assert.equal(await dialog.getByLabel("Frame height for near", { exact: true }).inputValue(), "80");
            assert.equal(await dialog.getByLabel("Frame height for mid", { exact: true }).inputValue(), "40");
            await rowCount.fill("16");
            await dialog.locator("details").first().locator("summary").click();
            const nearHeight = dialog.getByLabel("Frame height for near", { exact: true });
            await nearHeight.fill("80");
            assert.match(await dialog.locator(".sprite-layout-summary").textContent(), /needs review/);
            await dialog.getByRole("button", { name: "Create Sprite", exact: true }).click();
            assert.equal(await authoring.evaluate(() => World.getSpriteDefinitions().length), 0);
            assert.equal(await dialog.count(), 1);
            await dialog.getByLabel("Directional — 8 views", { exact: true }).uncheck();
            await dialog.getByLabel("Directional — 8 views", { exact: true }).check();
            assert.equal(await nearHeight.inputValue(), "80", "Direction toggles retain authored height overrides");
            await nearHeight.fill("40");
            await dialog.getByLabel("Use all available rows for the default animation", { exact: true }).check();
            await dialog.getByLabel("Initial frame duration (ms)", { exact: true }).fill("125");
            await dialog.locator("li").last().getByRole("button", { name: /^Move Up:/ }).click();
            assert.deepEqual(await dialog.locator(".sprite-creation-source").allTextContents().then(texts => texts.map(text => text.split(" · ")[1])), ["near", "far", "mid"]);
            for (const width of [390, 1440]) {
                await authoring.setViewportSize({ width, height: 1000 });
                assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth), true);
                await dialog.screenshot({ path: `/tmp/sprite-detected-creation-${width}.png` });
            }
            await dialog.getByRole("button", { name: "Create Sprite", exact: true }).click();
            const expectedLods = [{ sheetId: "near", frameWidth: 40, frameHeight: 40 }, { sheetId: "far", frameWidth: 10, frameHeight: 10 }, { sheetId: "mid", frameWidth: 20, frameHeight: 20 }];
            assert.deepEqual(await authoring.evaluate(() => World.getSpriteDefinition("detected-actor").lods), expectedLods);
            assert.equal(await authoring.evaluate(() => World.getSpriteDefinition("detected-actor").animations.idle.frameCount), 16);
            await authoring.waitForFunction(() => document.querySelector(".sprite-renderer-preview")?.dataset.state === "ready");
            await authoring.evaluate(() => { window.detectedPreview = document.querySelector(".sprite-preview-frame"); });
            await authoring.locator(".sprite-grid-toggle").first().click();
            await authoring.getByLabel("Grid zoom for variant 1", { exact: true }).fill("2");
            await authoring.getByLabel("Frame row to inspect for variant 1", { exact: true }).fill("12");
            await authoring.getByLabel("Frame row to inspect for variant 1", { exact: true }).press("Tab");
            await authoring.getByLabel("Choose Sheet for LOD 1", { exact: true }).selectOption("mid");
            assert.equal(await authoring.getByLabel("Frame width for LOD 1", { exact: true }).inputValue(), "20");
            assert.equal(await authoring.getByLabel("Frame height for LOD 1", { exact: true }).inputValue(), "20");
            assert.equal(await authoring.getByLabel("Grid zoom for variant 1", { exact: true }).inputValue(), "2");
            assert.equal(await authoring.getByLabel("Frame row to inspect for variant 1", { exact: true }).inputValue(), "12");
            await authoring.getByLabel("Choose Sheet for LOD 1", { exact: true }).selectOption("near");
            await authoring.getByRole("button", { name: "Add distance variant", exact: true }).click();
            await authoring.locator(".sprite-sheet-picker-results").getByRole("button", { name: "Add variant: mid", exact: true }).click();
            assert.deepEqual(await authoring.evaluate(() => World.getSpriteDefinition("detected-actor").lods[3]), { sheetId: "mid", frameWidth: 20, frameHeight: 20 });
            // Native sheet drop uses the same inference path as the picker and select.
            await authoring.evaluate(() => {
                const transfer = new DataTransfer(); transfer.setData("application/x-tardquest-sheets", JSON.stringify(["far"]));
                document.querySelector('.sprite-lod-slot[data-lod-index="3"]').dispatchEvent(new DragEvent("drop", { bubbles: true, dataTransfer: transfer }));
            });
            assert.deepEqual(await authoring.evaluate(() => World.getSpriteDefinition("detected-actor").lods[3]), { sheetId: "far", frameWidth: 10, frameHeight: 10 });
            await authoring.getByLabel("Frame height for LOD 1", { exact: true }).fill("80");
            await authoring.getByLabel("Frame height for LOD 1", { exact: true }).press("Tab");
            assert.equal(await authoring.evaluate(() => Editor.spriteDrafts.size), 1);
            authoring.once("dialog", prompt => prompt.dismiss());
            await authoring.locator(".sprite-frame-settings").first().getByRole("button", { name: "Auto-detect frame layout", exact: true }).click();
            assert.equal(await authoring.getByLabel("Frame height for LOD 1", { exact: true }).inputValue(), "80");
            authoring.once("dialog", prompt => prompt.accept());
            await authoring.locator(".sprite-frame-settings").first().getByRole("button", { name: "Auto-detect frame layout", exact: true }).click();
            assert.equal(await authoring.getByLabel("Frame height for LOD 1", { exact: true }).inputValue(), "40");
            assert.equal(await authoring.evaluate(() => Editor.spriteDrafts.size), 0);
            assert.equal(await authoring.evaluate(() => document.querySelector(".sprite-preview-frame") === window.detectedPreview), true);
            const roundtrip = await authoring.evaluate(async () => {
                const sprite = World.getSpriteDefinition("detected-actor");
                World.setEntityDefinition({ id: "detected-target", name: "Detected", spriteIds: [sprite.id] });
                World.maps[0].addEntityPlacement("detected-target", 4, 2, { id: "detected-placement" });
                window.detectedPackage = await TardQuestWorldPackage.create(Editor.getAuthoredWorldData());
                const opened = await TardQuestWorldPackage.open(window.detectedPackage);
                const authored = JSON.stringify(sprite);
                const matches = JSON.stringify(opened.worldData.spriteDefinitions[sprite.id]) === authored;
                opened.assetStore.close();
                return { matches, authored: JSON.parse(authored) };
            });
            assert.equal(roundtrip.matches, true);
            packagedWorldBytes = Buffer.from(await authoring.evaluate(async () => [...new Uint8Array(await window.detectedPackage.arrayBuffer())]));
            await authoring.evaluate(() => Editor.markWorldSaved());
            await authoring.locator("#worldFileInput").setInputFiles({ name: "detected.tqworld", mimeType: "application/octet-stream", buffer: packagedWorldBytes });
            await authoring.waitForFunction(() => World.getSpriteSheetDefinition("near")?.src.startsWith("blob:"));
            assert.deepEqual(await authoring.evaluate(() => World.getSpriteDefinition("detected-actor")), roundtrip.authored);
            await authoring.locator('label[for="tabTest"]').click();
            await authoring.waitForFunction(() => Editor.testPreview.isReady && Editor.testPreview.activeRequestId === null && document.getElementById("testPreviewFrame").contentWindow.TardQuestWorldRuntime?.map);
            assert.deepEqual(await authoring.evaluate(() => document.getElementById("testPreviewFrame").contentWindow.eval("World.getSpriteDefinition('detected-actor')")), roundtrip.authored);
            const gameplay = await browser.newPage();
            try {
                gameplay.on("pageerror", error => failures.push(error.message));
                await gameplay.goto(`http://127.0.0.1:${server.address().port}/game.html?world=sprite-world.tqworld`);
                await gameplay.waitForFunction(() => window.TardQuestStandaloneRuntime?.start);
                await gameplay.locator("#startGameBtn").click();
                await gameplay.waitForFunction(() => window.TardQuestWorldRuntime?.map?.entities.some(entity => entity.placementId === "detected-placement"));
                assert.deepEqual(await gameplay.evaluate(() => World.getSpriteDefinition("detected-actor")), roundtrip.authored);
            } finally { await gameplay.close(); }
            assert.deepEqual(failures, []);
        } finally { await authoring.close(); }
    });
    await context.test("missing preview page produces an explicit boot diagnostic", async () => {
        const broken = await browser.newPage();
        await broken.route("**/sprite-preview.html?*", route => route.fulfill({ status: 404, contentType: "text/html", body: "Missing preview" }));
        await broken.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
        await broken.waitForFunction(() => typeof Editor !== "undefined" && Editor.world.maps.length);
        await broken.evaluate(() => { Editor.openSpriteDefinition(null); Editor.createNewDefinition("sprite"); });
        await broken.waitForFunction(() => document.querySelector('.sprite-preview-error[data-error-type="boot"]')?.textContent);
        assert.match(await broken.locator(".sprite-preview-error").textContent(), /preview page|initialize|sprite-preview.html/i);
        await broken.close();
    });
    await context.test("local-file authoring renders through opaque-origin messages", async () => {
        const local = await browser.newPage();
        const localErrors = [];
        local.on("pageerror", error => localErrors.push(error.message));
        await local.goto(pathToFileURL(path.join(root, "editor.html")).href);
        await local.waitForFunction(() => typeof Editor !== "undefined" && Editor.world.maps.length);
        await local.evaluate(async base64 => {
            const file = new File([Uint8Array.from(atob(base64), character => character.charCodeAt(0))], "local.png", { type: "image/png" });
            const sheet = await Editor.importImageDefinitionRecord("spriteSheet", { file, relativePath: "local.png" });
            const sprite = Editor.createSpriteFromSheets([sheet.id], "Local Sprite");
            Editor.openSpriteDefinition(sprite.id);
        }, images[0]);
        await local.waitForFunction(() => ['ready', 'error'].includes(document.querySelector(".sprite-renderer-preview")?.dataset.state));
        assert.equal(await local.locator(".sprite-renderer-preview").getAttribute("data-state"), "ready",
            await local.locator(".sprite-preview-error").textContent());
        await local.getByLabel("Distance in cells", { exact: true }).fill("2");
        await local.getByLabel("Distance in cells", { exact: true }).press("Tab");
        await local.waitForFunction(() => JSON.parse(document.querySelector(".sprite-renderer-preview").dataset.diagnostics || "null")?.distance === 2);
        await local.evaluate(() => {
            const frame = document.querySelector(".sprite-preview-frame");
            const token = new URL(frame.src).searchParams.get("previewToken");
            window.postMessage({ type: "sprite-preview-boot-error", token, message: "forged diagnostic" }, "*");
        });
        await local.waitForTimeout(50);
        assert.equal(await local.locator(".sprite-preview-error").isVisible(), false);
        assert.deepEqual(localErrors, []);
        assert.equal(await local.locator("#tabImages").isChecked(), true);
        await local.close();
    });
});
