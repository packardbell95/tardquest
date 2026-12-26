"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let chromium, firefox;
try { ({ chromium, firefox } = require("playwright")); } catch {}

test("Map Entity appearance, Minimap and starting inventory use compact aligned controls", {
    timeout: 120000, skip: ! firefox && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (request, response) => {
        const filename = path.resolve(root, `.${new URL(request.url, "http://localhost").pathname}`);
        if (! filename.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
        try {
            response.setHeader("Content-Type", { ".js": "text/javascript", ".html": "text/html", ".css": "text/css" }[path.extname(filename)] ?? "application/octet-stream");
            response.end(await fs.readFile(filename));
        } catch { response.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const isFirefox = process.env.BASTARD_BROWSER !== "chromium";
    const browser = await (isFirefox ? firefox : chromium).launch({ headless: true,
        ...(! isFirefox ? { executablePath: process.env.BASTARD_BROWSER_EXECUTABLE || undefined, args: ["--no-sandbox"] } : {}) });
    context.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.informationArchitecture.initialized);
    await page.locator("#worldFileInput").setInputFiles(path.join(root, "examples/sprite-sheets-and-lods.tqworld"));
    await page.waitForFunction(() => World.getSpriteDefinitions().length === 3);
    await page.evaluate(() => {
        const longName = "An unusually long inventory name with several words and an-unbroken-name-that-must-also-wrap-without-moving-quantity-fields";
        if (! World.setItemDefinition(Editor.createInventoryDefinitionDefaults("inspectoritem", longName))) throw new Error("Invalid item fixture");
        for (const [category, setter] of [["weapon", "setWeaponDefinition"], ["armor", "setArmorDefinition"], ["ring", "setRingDefinition"]]) {
            if (! World[setter](Editor.createEquipmentDefinitionDefaults(`inspector${category}`, `${category}: ${longName}`))) throw new Error(`Invalid ${category} fixture`);
        }
        World.setEntityDefinition({ id: "inspector-entity", name: "Inspector entity", spriteIds: ["roamingEnemy", "merchant"],
            inventory: { bitcoins: 0, items: {}, weapons: {}, armor: {}, rings: {} } });
        Editor.navigateResource("entity", "inspector-entity");
    });
    const minimap = page.locator(".entity-minimap-fields");
    const inventory = page.locator(".entity-starting-inventory");
    assert.equal(await page.locator(".entity-sprite-actions button").count(), 2);
    assert.equal(await page.locator('#definitionEditor select[multiple]').getAttribute("multiple"), "");
    assert.equal(await minimap.locator('input[type="color"]').count(), 2);
    assert.equal(await minimap.locator(".editor-color-swatch").count(), 0);
    assert.equal(await inventory.locator(".editor-form-row").count(), 1);
    assert.equal(await inventory.locator("h4").count(), 4);
    assert.equal(await inventory.locator(".map-entity-inventory-add").count(), 4);
    assert.equal(await inventory.locator('input[type="number"]').evaluateAll(inputs => inputs.every(input => input.labels.length === 1)), true);

    for (const [width, height] of [[1440, 1000], [1024, 768], [390, 800]]) {
        await page.setViewportSize({ width, height });
        await inventory.scrollIntoViewIfNeeded();
        const layout = await inventory.evaluate(fieldset => {
            const inputs = [...fieldset.querySelectorAll('input[type="number"]')];
            return { overflow: fieldset.scrollWidth > fieldset.clientWidth,
                fields: inputs.map(input => {
                    const rect = input.getBoundingClientRect();
                    const label = input.closest(".editor-form-row").querySelector(".editor-form-label").getBoundingClientRect();
                    return { x: rect.x, y: rect.y, width: rect.width, labelX: label.x, labelBottom: label.bottom };
                }) };
        });
        assert.equal(layout.overflow, false);
        assert.ok(layout.fields.every(field => Math.abs(field.x - layout.fields[0].x) < 1 && field.width <= 120));
        if (width < 832) assert.ok(layout.fields.every(field => Math.abs(field.x - field.labelX) < 1 && field.y >= field.labelBottom));
        await minimap.scrollIntoViewIfNeeded();
        assert.equal(await minimap.evaluate(fieldset => {
            const row = fieldset.querySelector('select').closest(".editor-form-row");
            const select = row.querySelector("select");
            const character = fieldset.querySelector('.editor-form-row > input[type="text"]');
            return fieldset.scrollWidth <= fieldset.clientWidth && select.getBoundingClientRect().width <= 290 &&
                character.getBoundingClientRect().width <= 70 && [...fieldset.querySelectorAll('input[type="number"]')].every(input => input.getBoundingClientRect().width <= 120);
        }), true);
        assert.equal(await page.locator(".entity-sprite-actions").evaluate(actions => actions.scrollWidth <= actions.clientWidth &&
            [...actions.querySelectorAll("button")].every(button => button.getBoundingClientRect().width < actions.closest("fieldset").clientWidth)), true);
        await page.screenshot({ path: `/tmp/entity-inspector-${width}.png` });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    await minimap.getByLabel("Visible", { exact: true }).uncheck();
    await minimap.getByLabel(/^Visibility/).selectOption("always");
    await minimap.getByLabel("Character", { exact: true }).fill("🦊");
    await minimap.getByLabel("Character", { exact: true }).press("Tab");
    await minimap.getByLabel("Scale", { exact: true }).fill("0.75");
    await minimap.getByLabel("Scale", { exact: true }).press("Tab");
    await minimap.getByLabel("Layer", { exact: true }).fill("31");
    await minimap.getByLabel("Layer", { exact: true }).press("Tab");
    await minimap.getByLabel("Color color value", { exact: true }).fill("#123456");
    await minimap.getByLabel("Color color value", { exact: true }).press("Tab");
    assert.equal(await minimap.getByLabel("Color color picker", { exact: true }).inputValue(), "#123456");
    await minimap.getByLabel("Color color value", { exact: true }).fill("rebeccapurple");
    await minimap.getByLabel("Color color value", { exact: true }).press("Tab");
    assert.equal(await page.evaluate(() => World.getEntityDefinition("inspector-entity").minimap.marker.foreground), "rebeccapurple");
    await minimap.getByLabel("Color color picker", { exact: true }).evaluate(picker => {
        picker.value = "#abcdef";
        picker.dispatchEvent(new Event("input", { bubbles: true }));
        picker.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await minimap.getByLabel("Background color value", { exact: true }).fill("rgba(10, 20, 30, 0.5)");
    await minimap.getByLabel("Background color value", { exact: true }).press("Tab");
    assert.equal(await page.evaluate(() => World.getEntityDefinition("inspector-entity").minimap.marker.background), "rgba(10, 20, 30, 0.5)");
    await minimap.getByRole("button", { name: "Clear Background", exact: true }).click();
    assert.equal(await minimap.getByLabel("Background color value", { exact: true }).inputValue(), "");
    assert.deepEqual(await page.evaluate(() => {
        const definition = World.getEntityDefinition("inspector-entity");
        return { character: definition.mapCharacter, ...definition.minimap };
    }), { character: "🦊", visible: false, visibility: "always", layer: 31,
        marker: { scale: 0.75, foreground: "#abcdef", background: null } });
    for (const [category, id] of [
        ["items", "inspectoritem"],
        ["weapons", "inspectorweapon"],
        ["armor", "inspectorarmor"],
        ["rings", "inspectorring"],
    ]) {
        const section = inventory.locator(
            `[data-inventory-category="${category}"]`);
        const add = section.locator(".map-entity-inventory-add");
        await add.locator("select").selectOption(id);
        await add.locator('input[type="number"]').fill("2");
        await add.getByRole("button", { name: "Add" }).click();
        const quantity = inventory.locator(
            `[data-starting-inventory-category="${category}"]` +
            `[data-starting-inventory-id="${id}"]`);
        assert.equal(await quantity.getAttribute("min"), "1");
        assert.equal(await section.locator(".map-entity-inventory-add")
            .count(), 0);
        await quantity.fill("3");
        await quantity.press("Tab");
        assert.equal(await page.evaluate(({ category, id }) =>
            World.getEntityDefinition("inspector-entity")
                .inventory[category][id], { category, id }), 3);
        await quantity.fill("0");
        await quantity.dispatchEvent("change");
        assert.equal(await page.evaluate(({ category, id }) =>
            World.getEntityDefinition("inspector-entity")
                .inventory[category][id], { category, id }), 3);
        await section.getByRole("button", { name: /Remove/ }).click();
        assert.equal(await page.evaluate(({ category, id }) =>
            Object.hasOwn(World.getEntityDefinition("inspector-entity")
                .inventory[category], id), { category, id }), false);
        assert.equal(await section.locator(".map-entity-inventory-add")
            .count(), 1);
    }
    const itemAdd = inventory.locator(
        '[data-inventory-category="items"] .map-entity-inventory-add');
    const itemQuantity = itemAdd.locator('input[type="number"]');
    for (const invalid of ["-1", "1.5", "9007199254740992"]) {
        await itemQuantity.fill(invalid);
        await itemAdd.getByRole("button", { name: "Add" }).click();
        assert.equal(await page.evaluate(() =>
            World.getEntityDefinition("inspector-entity")
                .inventory.items["inspectoritem"]), undefined);
    }
    await itemQuantity.fill("3");
    await itemAdd.getByRole("button", { name: "Add" }).click();
    assert.equal(await page.evaluate(() =>
        World.getEntityDefinition("inspector-entity")
            .inventory.items["inspectoritem"]), 3);
    await inventory.getByLabel("Bitcoins", { exact: true }).fill("17");
    await inventory.getByLabel("Bitcoins", { exact: true }).press("Tab");
    assert.equal(await page.evaluate(() => World.getEntityDefinition("inspector-entity").inventory.bitcoins), 17);
    await inventory.getByLabel("Bitcoins", { exact: true }).fill("0");
    await inventory.getByLabel("Bitcoins", { exact: true }).press("Tab");
    const roundtrip = await page.evaluate(async () => {
        const opened = await TardQuestWorldPackage.open(await TardQuestWorldPackage.create(Editor.getAuthoredWorldData()));
        const entity = opened.worldData.entityDefinitions["inspector-entity"];
        const current = World.getEntityDefinition("inspector-entity");
        const equal = JSON.stringify(entity.inventory) === JSON.stringify(current.inventory) && JSON.stringify(entity.minimap) === JSON.stringify(current.minimap);
        opened.assetStore.close(); return equal;
    });
    assert.equal(roundtrip, true);
    await page.locator('#definitionEditor select[multiple]').selectOption([]);
    assert.equal(await page.locator(".entity-sprite-actions").count(), 0);
    await page.locator('#definitionEditor select[multiple]').selectOption(["roamingEnemy", "merchant"]);
    await page.getByRole("button", { name: "Edit Sprite: Merchant", exact: true }).click();
    assert.equal(await page.evaluate(() => Editor.getActiveDefinitionType()), "sprite");
    assert.equal(await page.evaluate(() => Editor.getSelectedDefinitionId()), "merchant");
    await page.evaluate(() => {
        Editor.renderWorldMinimapControls(); Editor.renderMapMinimapControls();
    });
    for (const id of ["worldMinimapControls", "mapMinimapOverrideControls"]) {
        assert.equal(await page.locator(`#${id} .editor-color-swatch`).count(), 0);
        assert.equal(await page.locator(`#${id} .minimap-color-control`).evaluateAll(controls =>
            controls.length > 0 && controls.every(control => control.querySelectorAll('input[type="color"]').length === 1)), true);
    }
    assert.deepEqual(errors, []);
});
