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

test("Assets and Definitions authoring workflow", { timeout: 120000, skip: ! firefox && "Install Playwright to run browser checks." }, async context => {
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
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on("pageerror", error => { errors.push(error.message); console.error("Page error:", error.message); });
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture.initialized);
    await page.locator("#worldFileInput").setInputFiles(path.join(root, "examples/sprite-sheets-and-lods.tqworld"));
    await page.waitForFunction(() => World.getSpriteDefinitions().length === 3);
    await page.evaluate(() => Editor.navigateResource("spriteSheet", "roamingEnemy-3"));
    assert.equal(await page.locator("#sheetCollectionBrowser").count(), 1);
    assert.equal(await page.locator(".sprite-sidebar-collection").evaluate(element => getComputedStyle(element).display), "contents");
    assert.equal(await page.locator(".sprite-sidebar-sheet-region").isVisible(), false);
    assert.equal(await page.locator("#imageDefinitionImports #newDefinition").count(), 1);
    assert.equal(await page.locator(".sprite-sheet-library").count(), 0);
    assert.equal(await page.getByRole("button", { name: "Create Distance Variant Sprite…", exact: true }).isDisabled(), true);
    await page.locator('#sheetCollectionBrowser input[type=checkbox]').nth(0).check();
    await page.locator("#definitionSearch").fill("merchant");
    assert.match(await page.locator(".sheet-selection-toolbar").innerText(), /1 selected.*1 hidden/);
    await page.locator('label[for="tabDefinitions"]').click();
    assert.equal(await page.locator("#definitionSearch").inputValue(), "");
    assert.equal(await page.locator("#definitionWorkspace").evaluate(element => element.classList.contains("sprite-authoring")), false);
    assert.equal(await page.locator("#definitionLifecycleControls #newDefinition").count(), 1);
    assert.equal(await page.locator(".sprite-sidebar-sheet-region").isVisible(), false);
    await page.locator("#newDefinition").click();
    assert.match(await page.locator("#definitionEditor h2").innerText(), /New Map Entity/);
    assert.equal(await page.locator("#definitionList option:checked").count(), 1);
    await page.locator('label[for="tabImages"]').click();
    assert.equal(await page.locator("#definitionSearch").inputValue(), "merchant");
    await page.locator("#definitionSearch").fill("");
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await page.locator('#sheetCollectionBrowser input[type=checkbox]').nth(0).check();
    await page.getByRole("button", { name: "Create One Sprite Per Sheet…", exact: true }).click();
    assert.equal(await page.locator("dialog[open]").count(), 1);
    await page.getByRole("button", { name: "Create Sprite", exact: true }).click();
    assert.equal(await page.evaluate(() => World.getSpriteDefinitions().length), 4);
    await page.evaluate(() => Editor.navigateResource("spriteSheet", "roamingEnemy-1"));
    assert.equal(await page.getByRole("button", { name: "Clear", exact: true }).isDisabled(), true);
    for (const suffix of ["far", "near", "mid"]) await page.getByLabel(`Select sheet assets/sprite-sheets/directionals/roaming-enemy/${suffix}.png`, { exact: true }).check();
    await page.getByRole("button", { name: "Create Distance Variant Sprite…", exact: true }).click();
    assert.deepEqual(await page.locator("dialog[open] .sprite-creation-source").allTextContents().then(rows => rows.map(row => row.match(/(near|mid|far)\.png/)[1])), ["near", "mid", "far"]);
    assert.equal(await page.locator("dialog[open] li img").count(), 3);
    for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.locator("dialog[open]").screenshot({ path: `/tmp/sprite-creation-${width}.png` });
        assert.equal(await page.locator("dialog[open]").evaluate(element => element.scrollWidth <= element.clientWidth), true);
    }
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.locator("dialog[open]").getByLabel("Directional — 8 views", { exact: true }).check();
    await page.locator("dialog[open]").getByLabel("Sprite name", { exact: true }).fill("Ordered Variants");
    await page.locator("dialog[open] li").last().getByRole("button", { name: /^Move Up:/ }).click();
    await page.getByRole("button", { name: "Create Sprite", exact: true }).click();
    assert.deepEqual(await page.evaluate(() => World.getSpriteDefinition("ordered-variants").lods.map(lod => lod.sheetId)), ["roamingEnemy-1", "roamingEnemy-3", "roamingEnemy-2"]);
    assert.equal(await page.evaluate(() => Editor.spriteSheetSelection.size), 0);
    assert.equal(await page.evaluate(() => World.getSpriteDefinition("ordered-variants").directional), true);
    assert.equal(await page.evaluate(() => World.getSpriteSheetDefinitions().some(sheet => Object.hasOwn(sheet, "directional"))), false);
    await page.evaluate(() => Editor.markWorldSaved());
    await page.locator("#newDefinition").click();
    assert.equal(await page.evaluate(() => World.getSpriteDefinitions().length), 5);
    assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), false);
    assert.equal(await page.locator('#definitionEditor [aria-label="Name"]').evaluate(el => el === document.activeElement), true);
    assert.equal(await page.locator("#duplicateDefinition").isDisabled(), true);
    await page.locator('label[for="tabDefinitions"]').click();
    assert.equal(await page.locator("dialog[open]").count(), 1);
    await page.getByRole("button", { name: "Stay", exact: true }).click();
    assert.equal(await page.locator("#tabImages").isChecked(), true);
    await page.getByRole("button", { name: "Cancel creation", exact: true }).click();
    assert.equal(await page.evaluate(() => Editor.spriteDrafts.size), 0);
    await page.locator("#newDefinition").click();
    await page.locator("#definitionEditor").getByLabel("Name", { exact: true }).fill("Local Sprite");
    await page.locator("#definitionEditor").getByLabel("Name", { exact: true }).press("Tab");
    await page.getByLabel("Choose Sheet for LOD 1", { exact: true }).selectOption("merchant");
    assert.equal(await page.evaluate(() => World.getSpriteDefinitions().length), 5);
    await page.getByRole("button", { name: "Create Sprite", exact: true }).focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => World.getSpriteDefinitions().length), 6);
    await page.getByLabel("Directional — 8 views", { exact: true }).check();
    assert.equal(await page.evaluate(() => World.getSpriteDefinition(Editor.getSelectedDefinitionId()).directional), false);
    assert.equal(await page.evaluate(() => { SpriteDefinitionSchema.assertWorld(Editor.getAuthoredWorldData()); return true; }), true);
    await page.getByRole("button", { name: "Discard uncommitted changes", exact: true }).click();
    await page.evaluate(() => Editor.openSpriteDefinition("roamingEnemy"));
    await page.getByRole("button", { name: "Choose / Replace sheet", exact: true }).first().click();
    assert.match(await page.locator(".sprite-sheet-picker h3").innerText(), /Replace variant 1 in Roaming Enemy/);
    await page.getByRole("button", { name: "Cancel sheet choice", exact: true }).focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.getByRole("button", { name: "Choose / Replace sheet", exact: true }).first().evaluate(el => el === document.activeElement), true);
    await page.getByRole("button", { name: "Choose / Replace sheet", exact: true }).first().click();
    await page.locator(".sprite-grid-toggle").nth(1).click();
    await page.getByLabel("Frame width for LOD 2", { exact: true }).fill("10");
    await page.getByLabel("Frame width for LOD 2", { exact: true }).press("Tab");
    assert.equal(await page.locator(".sprite-sheet-picker-results button").first().isDisabled(), true);
    assert.equal(await page.evaluate(() => World.getSpriteDefinition("roamingEnemy").lods[0].sheetId), "roamingEnemy-1");
    await page.getByRole("button", { name: "Discard uncommitted changes", exact: true }).click();
    await page.getByRole("button", { name: "Open sheet", exact: true }).first().click();
    assert.equal(await page.evaluate(() => Editor.getActiveDefinitionType()), "spriteSheet");
    const previousSpriteScroll = await page.evaluate(() => Editor.collectionState("sprite").resourceScrolls.get("roamingEnemy"));
    assert.equal(typeof previousSpriteScroll, "number");
    await page.getByRole("button", { name: "Used by Roaming Enemy", exact: true }).click();
    assert.equal(await page.locator(".images-section .editor-full-pane").evaluate(element => element.scrollTop), previousSpriteScroll);
    assert.equal(await page.evaluate(() => Editor.getSelectedDefinitionId()), "roamingEnemy");
    assert.equal(await page.locator("#resourceBack").count(), 0);

    // Every continuation uses the captured destination, even when discarding rebuilds the inspector.
    const beginDraft = () => page.evaluate(() => {
        Editor.openSpriteDefinition("roamingEnemy");
        Editor.createNewDefinition("sprite");
    });
    const discard = () => page.getByRole("button", { name: "Discard and continue", exact: true }).click();
    for (const tab of ["tabDefinitions", "tabMap", "tabWorld"]) {
        await beginDraft();
        await page.locator(`label[for="${tab}"]`).click();
        assert.equal(await page.locator("dialog[open]").count(), 1);
        assert.equal(await page.getByRole("button", { name: "Apply and continue", exact: true }).isDisabled(), true);
        await discard();
        assert.equal(await page.locator(`#${tab}`).isChecked(), true);
        assert.equal(await page.evaluate(() => Editor.spriteDrafts.size), 0);
        assert.equal(await page.locator("dialog[open]").count(), 0);
    }
    await beginDraft();
    await page.locator('label:has(input[name="texture-type"][value="spriteSheet"])').click();
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => Editor.spriteDrafts.size), 1);
    assert.equal(await page.evaluate(() => Editor.getActiveDefinitionType()), "sprite");
    await page.locator('label:has(input[name="texture-type"][value="spriteSheet"])').click();
    await discard();
    assert.equal(await page.evaluate(() => Editor.getActiveDefinitionType()), "spriteSheet");

    // Sprite authoring no longer displays a self-referential workflow link.
    assert.equal(await page.locator(".asset-workflow-help").count(), 0);

    await beginDraft();
    await page.locator('.sprite-collection-row[data-sprite-id="ordered-variants"]').click(); await discard();
    assert.equal(await page.evaluate(() => Editor.getSelectedDefinitionId()), "ordered-variants");

    await beginDraft();
    await page.evaluate(() => Editor.assignSpriteSheets(Editor.getSelectedDefinition(), ["merchant"]));
    const appliedId = await page.evaluate(() => Editor.getSelectedDefinitionId());
    await page.locator('label[for="tabDefinitions"]').click();
    await page.getByRole("button", { name: "Apply and continue", exact: true }).click();
    assert.equal(await page.locator("#tabDefinitions").isChecked(), true);
    assert.equal(await page.evaluate(id => Boolean(World.getSpriteDefinition(id)), appliedId), true);

    // Drafts can also be present when a resource route has revealed another workspace.
    for (const [selector, expected] of [
        ['[data-definition-group-button="inventory"]', "item"],
        ['label:has(input[name="definition-type"][value="partyMember"])', "partyMember"],
    ]) {
        await beginDraft();
        await page.evaluate(() => { Editor.openEditorDestination("tabDefinitions"); Editor.selectDefinitionGroup("entities"); });
        await page.locator(selector).click(); await discard();
        assert.equal(await page.evaluate(() => Editor.getActiveDefinitionType()), expected);
    }
    const consumerId = await page.evaluate(() => {
        Editor.openEditorDestination("tabDefinitions"); Editor.selectDefinitionType("entity");
        const entity = Editor.createNewDefinition("entity");
        Editor.saveDefinitionChange(entity, next => { next.name = "Sprite Navigation Consumer"; next.spriteId = "roamingEnemy"; });
        Editor.openSpriteDefinition("roamingEnemy");
        Editor.saveDefinitionChange(Editor.getSelectedDefinition(), next => { next.lods[0].frameWidth = 0; });
        return entity.id;
    });
    await page.getByRole("button", { name: "Sprite Navigation Consumer", exact: true }).click(); await discard();
    assert.equal(await page.evaluate(() => Editor.getActiveDefinitionType()), "entity");
    assert.equal(await page.evaluate(() => Editor.getSelectedDefinitionId()), consumerId);

    // Cancel and failures retain the selection, names, and modal; writes are atomic.
    await page.evaluate(() => Editor.navigateResource("spriteSheet", "roamingEnemy-1"));
    const imports = await page.locator("#imageDefinitionImports").boundingBox();
    const library = await page.locator("#sheetCollectionBrowser").boundingBox();
    assert.ok(imports.y < library.y);
    for (const suffix of ["far", "near"]) await page.getByLabel(`Select sheet assets/sprite-sheets/directionals/roaming-enemy/${suffix}.png`, { exact: true }).check();
    const createMany = page.getByRole("button", { name: "Create One Sprite Per Sheet…", exact: true });
    await createMany.click();
    assert.match(await page.locator("dialog li").first().textContent(), /far.png/);
    await page.keyboard.press("Escape");
    assert.equal(await page.evaluate(() => Editor.spriteSheetSelection.size), 2);
    assert.equal(await createMany.evaluate(element => element === document.activeElement), true);
    await createMany.click();
    const firstName = page.getByLabel("Sprite name 1", { exact: true });
    await firstName.fill("");
    await page.getByRole("button", { name: "Create 2 Sprites", exact: true }).click();
    assert.match(await page.locator('dialog output[role="alert"]').textContent(), /Enter a name/);
    assert.equal(await firstName.inputValue(), "");
    await firstName.fill("Atomic Far");
    const countBeforeFailure = await page.evaluate(() => {
        window.originalSpriteSetter = World.setSpriteDefinition;
        let writes = 0;
        World.setSpriteDefinition = function(sprite) { return ++writes === 2 ? false : window.originalSpriteSetter.call(this, sprite); };
        return World.getSpriteDefinitions().length;
    });
    await page.getByRole("button", { name: "Create 2 Sprites", exact: true }).click();
    await page.evaluate(() => { World.setSpriteDefinition = window.originalSpriteSetter; delete window.originalSpriteSetter; });
    assert.match(await page.locator('dialog output[role="alert"]').textContent(), /No Sprites were created/);
    assert.equal(await page.evaluate(() => World.getSpriteDefinitions().length), countBeforeFailure);
    assert.equal(await page.evaluate(() => Editor.spriteSheetSelection.size), 2);
    assert.equal(await firstName.inputValue(), "Atomic Far");
    await page.getByRole("button", { name: "Create 2 Sprites", exact: true }).click();
    assert.equal(await page.evaluate(() => World.getSpriteDefinitions().length), countBeforeFailure + 2);
    assert.equal(await page.evaluate(() => Editor.spriteSheetSelection.size), 0);
    assert.equal(await page.evaluate(() => World.getSpriteDefinition("atomic-far").lods.length), 1);
    assert.equal(await page.evaluate(() => World.getSpriteDefinition("atomic-far").lods[0].sheetId), "roamingEnemy-3");

    await page.evaluate(() => Editor.openSpriteDefinition("roamingEnemy"));
    await page.waitForFunction(() => document.querySelector(".sprite-renderer-preview")?.dataset.state === "ready");
    await page.locator(".images-section .editor-full-pane").evaluate(element => { element.scrollTop = 0; });
    await page.screenshot({ path: "/tmp/sprite-editor-collapsed.png" });
    await page.locator(".sprite-grid-toggle").first().click();
    await page.waitForFunction(() => document.querySelector(".sprite-frame-grid").width > 0);
    for (const [width, height] of [[1440,1000], [1024,768], [390,844]]) {
        await page.setViewportSize({ width, height });
        await page.screenshot({ path: `/tmp/assets-definitions-${process.env.BASTARD_BROWSER || "firefox"}-${width}.png` });
        assert.deepEqual(await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth })), { width, scrollWidth: width });
        assert.equal(await page.locator("#definitionEditor").getByLabel("Name", { exact: true }).isVisible(), true);
        await page.screenshot({ path: `/tmp/assets-definitions-${process.env.BASTARD_BROWSER || "firefox"}-${width}.png` });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.waitForFunction(() => document.querySelector(".sprite-renderer-preview")?.dataset.state === "ready");
    assert.deepEqual(errors, []);
});
