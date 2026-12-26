"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("Assets workspace navigation and ordinary property row labels", {
    timeout: 120000,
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
            response.setHeader("Content-Type", {
                ".js": "text/javascript", ".css": "text/css",
                ".html": "text/html", ".png": "image/png",
            }[path.extname(filename)] ?? "application/octet-stream");
            response.end(await fs.readFile(filename));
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
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture.initialized);

    const nav = page.locator("#assetNavigation");
    const visuals = nav.getByRole("button", { name: "Visuals", exact: true });
    const audio = nav.getByRole("button", { name: "Audio", exact: true });
    const signature = await page.evaluate(() => Editor.getWorldSignature());
    assert.equal(await nav.isVisible(), false);
    assert.equal(await nav.count(), 1);
    assert.equal(await page.locator("header #assetNavigation").count(), 0);
    assert.equal(await page.locator("#editorWorkspace #assetNavigation").count(), 1);
    const headerHeight = (await page.locator("header").boundingBox()).height;
    await page.locator('header label[for="tabImages"]').click();
    assert.equal(await nav.isVisible(), true);
    assert.equal(await visuals.getAttribute("aria-current"), "page");
    assert.equal(await nav.locator('[data-asset-category="visual"]')
        .isVisible(), true);
    assert.equal(await page.locator("#visualSectionBreadcrumb")
        .textContent(), "Assets > Visuals");
    assert.equal(await page.locator('input[name="texture-type"]').count(), 6);
    assert.equal(await page.locator('input[name="sound-type"]').count(), 2);
    assert.equal(await page.locator('.images-section .asset-subnav, .sounds-section .asset-subnav').count(), 0);
    assert.deepEqual(await nav.locator('[data-asset-category="visual"] label').allTextContents()
        .then(labels => labels.map(label => label.trim())),
    ["Textures", "Backgrounds", "Sprite Sheets", "Sprites", "Portraits", "Viewport Overlays"]);

    for (const type of ["surface", "background", "spriteSheet", "sprite", "portrait", "viewportOverlay"]) {
        await nav.locator(`label:has(input[value="${type}"])`).click();
        assert.equal(await page.evaluate(() => Editor.textureSectionType), type);
        assert.equal(await nav.locator(`input[value="${type}"]`).isChecked(), true);
        const label = await nav.locator(
            `input[value="${type}"] + span`
        ).textContent();
        assert.equal(await page.locator("#visualSectionHeading")
            .textContent(), label);
        const panel = ["spriteSheet", "sprite", "portrait"].includes(type) ? "visual" : type;
        assert.equal(await page.locator(`[data-texture-type-panel="${panel}"]`).isVisible(), true);
        assert.equal(await nav.locator('[data-asset-category="audio"]').isVisible(), false);
        assert.equal(await page.locator(".asset-workflow-help").count(), 0);
        if (panel === "visual") {
            assert.equal(await page.evaluate(() => Editor.getActiveDefinitionType()), type);
        }
    }
    await audio.click();
    assert.equal(await nav.isVisible(), true);
    assert.equal(await audio.getAttribute("aria-current"), "page");
    assert.equal(await nav.locator('[data-asset-category="audio"]')
        .isVisible(), true);
    assert.equal(await page.locator("#audioSectionBreadcrumb")
        .textContent(), "Assets > Audio");
    assert.equal(await visuals.getAttribute("aria-current"), null);
    assert.equal(await nav.locator('[data-asset-category="visual"]').isVisible(), false);
    for (const type of ["soundEffect", "music"]) {
        await nav.locator(`label:has(input[value="${type}"])`).click();
        assert.equal(await page.evaluate(() => Editor.soundEditing.type), type);
        assert.equal(await page.locator("#audioSectionHeading")
            .textContent(), type === "music" ? "Music" : "Sound Effects");
    }
    await visuals.click();
    assert.equal(await nav.locator('input[value="viewportOverlay"]').isChecked(), true);
    await audio.click();
    assert.equal(await nav.locator('input[value="music"]').isChecked(), true);
    // Native radio arrow navigation retains checked state and the active collection.
    await nav.locator('input[value="music"]').focus();
    await page.keyboard.press("ArrowLeft");
    assert.equal(await page.evaluate(() => Editor.soundEditing.type), "soundEffect");
    for (const tab of ["tabWorld", "tabDefinitions", "tabMap", "tabTest", "tabSettings"]) {
        await page.locator(`header label[for="${tab}"]`).click();
        assert.equal(await nav.isVisible(), false);
        assert.equal(await page.locator(".assets-workspace").evaluate(element =>
            element.getClientRects().length), 0);
        assert.ok(Math.abs((await page.locator("header").boundingBox()).height - headerHeight) <= 1);
    }
    await page.locator('header label[for="tabImages"]').click();
    assert.equal(await nav.locator('input[value="viewportOverlay"]').isChecked(), true);
    assert.equal(await page.evaluate(() => Editor.getWorldSignature()), signature);
    assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), false);

    // The shared bar fits the inner border, keeps the header stable, and
    // leaves the active pane as the scroll container at each breakpoint.
    for (const size of [{ width: 1440, height: 1000 },
        { width: 1024, height: 768 }, { width: 700, height: 600 }]) {
        await page.setViewportSize(size);
        await page.locator('header label[for="tabWorld"]').click();
        const header = await page.locator("header").boundingBox();
        const workspace = await page.locator("#editorWorkspace").boundingBox();
        await page.locator('header label[for="tabImages"]').click();
        for (const category of ["visual", "audio"]) {
            await (category === "visual" ? visuals : audio).click();
            await verifyWorkspaceGeometry(category, header, workspace);
            for (const label of await nav.locator(`[data-asset-category="${category}"] label`).all()) {
                await label.click();
                await verifyWorkspaceGeometry(category, header, workspace);
            }
        }
        await nav.screenshot({ path: `/tmp/assets-workspace-audio-${size.width}.png` });
        await visuals.click();
        await nav.locator('label:has(input[value="surface"])').click();
        await verifyWorkspaceGeometry("visual", header, workspace);
        await page.locator("#editorWorkspace").screenshot({
            path: `/tmp/assets-workspace-visual-${size.width}.png`,
        });
        if (size.width === 700) {
            const pane = page.locator(".images-section .editor-full-pane");
            const barBefore = await nav.boundingBox();
            await pane.evaluate(element => { element.scrollTop = element.scrollHeight; });
            assert.ok(await pane.evaluate(element => element.scrollTop > 0), "Asset content scrolls internally");
            assert.deepEqual(await nav.boundingBox(), barBefore, "Navigation stays above the scrolling pane");
            await verifyWorkspaceGeometry("visual", header, workspace);
            await pane.evaluate(element => { element.scrollTop = 0; });
        }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });

    async function verifyWorkspaceGeometry(category, header, workspace) {
        const boxes = await page.evaluate(category => {
            const bar = document.getElementById("assetNavigation");
            const frame = document.getElementById("editorWorkspace");
            const rect = element => {
                const { left, right, top, bottom, height } = element.getBoundingClientRect();
                return { left, right, top, bottom, height };
            };
            const border = getComputedStyle(frame);
            const frameRect = rect(frame);
            return {
                bar: rect(bar), header: rect(document.querySelector("header")), frame: frameRect,
                inner: { left: frameRect.left + parseFloat(border.borderLeftWidth),
                    right: frameRect.right - parseFloat(border.borderRightWidth),
                    top: frameRect.top + parseFloat(border.borderTopWidth),
                    bottom: frameRect.bottom - parseFloat(border.borderBottomWidth) },
                pane: rect(document.querySelector(category === "visual"
                    ? ".images-section .editor-full-pane" : ".sounds-section .editor-full-pane")),
                controls: [...bar.querySelectorAll("button, label")]
                    .filter(element => element.getClientRects().length).map(rect),
                documentWidth: document.documentElement.scrollWidth,
                documentHeight: document.documentElement.scrollHeight,
            };
        }, category);
        const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) <= 1, message);
        close(boxes.header.height, header.height, "Assets does not add a header row");
        close(boxes.frame.top, workspace.y, "Workspace top stays fixed");
        close(boxes.frame.height, workspace.height, "Workspace height stays fixed");
        close(boxes.bar.left, boxes.inner.left, "Navigation aligns with inner left border");
        close(boxes.bar.right, boxes.inner.right, "Navigation aligns with inner right border");
        close(boxes.bar.top, boxes.inner.top, "Navigation aligns with inner top border");
        assert.ok(boxes.bar.bottom < boxes.inner.bottom);
        close(boxes.pane.top, boxes.bar.bottom, "Content begins below navigation");
        close(boxes.pane.bottom, boxes.inner.bottom, "Content fills remaining workspace height");
        assert.ok(boxes.pane.height > 0);
        for (const control of boxes.controls) {
            assert.ok(control.left >= boxes.bar.left - 1 && control.right <= boxes.bar.right + 1
                && control.top >= boxes.bar.top - 1 && control.bottom <= boxes.bar.bottom + 1,
            "Navigation controls remain fully reachable");
        }
        assert.ok(boxes.documentWidth <= page.viewportSize().width, "No document horizontal overflow");
        assert.ok(boxes.documentHeight <= page.viewportSize().height, "No document vertical overflow");
        assert.equal(await nav.locator(`[data-asset-category="${category}"]`).isVisible(), true);
        assert.equal(await nav.locator(`[data-asset-category="${category === "visual" ? "audio" : "visual"}"]`).isVisible(), false);
    }

    await page.locator('header label[for="tabDefinitions"]').click();
    assert.equal(await page.locator("#definitionSectionBreadcrumb")
        .textContent(), "Definitions > Entities & Parties");
    assert.equal(await page.locator("#definitionGroupHeading")
        .textContent(), "Map Entities");
    await page.locator(
        '[data-definition-group-button="abilities"]'
    ).click();
    assert.equal(await page.locator("#definitionSectionBreadcrumb")
        .textContent(), "Definitions > Abilities & Effects");
    assert.equal(await page.locator("#definitionGroupHeading")
        .textContent(), "Moves");
    await page.locator(
        'input[name="definition-type"][value="statusEffect"] + span'
    ).click();
    assert.equal(await page.locator("#definitionGroupHeading")
        .textContent(), "Status Effects");
    await page.locator('header label[for="tabImages"]').click();

    // Both visual subsection and Audio category destinations survive the Sprite guard.
    await page.locator("#worldFileInput").setInputFiles(
        path.join(root, "examples/sprite-sheets-and-lods.tqworld"));
    await page.waitForFunction(() => World.getSpriteDefinitions().length === 3);
    const startDraft = () => page.evaluate(() => {
        Editor.openSpriteDefinition("roamingEnemy");
        return Editor.createNewDefinition("sprite").id;
    });
    await startDraft();
    await nav.locator('label:has(input[value="background"])').click();
    await page.getByRole("button", { name: "Stay", exact: true }).click();
    assert.equal(await nav.locator('input[value="sprite"]').isChecked(), true);
    await nav.locator('label:has(input[value="background"])').click();
    await page.getByRole("button", { name: "Discard and continue", exact: true }).click();
    assert.equal(await page.evaluate(() => Editor.textureSectionType), "background");
    assert.equal(await page.locator('[data-texture-type-panel="background"]').isVisible(), true);
    const draftId = await startDraft();
    await page.evaluate(() => Editor.assignSpriteSheets(
        Editor.getSelectedDefinition(), ["merchant"]));
    await audio.click();
    await page.getByRole("button", { name: "Apply and continue", exact: true }).click();
    assert.equal(await page.locator("#tabSounds").isChecked(), true);
    assert.equal(await page.evaluate(id => Boolean(World.getSpriteDefinition(id)), draftId), true);
    assert.equal(await audio.evaluate(button => button === document.activeElement), true);
    await visuals.click();
    assert.equal(await nav.locator('input[value="sprite"]').isChecked(), true);

    // Click at the far end of the row, outside both the label and the value.
    async function inertWhitespace(input) {
        const row = input.locator("xpath=..");
        await row.evaluate(element => element.scrollIntoView({ block: "center" }));
        await input.evaluate(field => field.blur());
        const checked = await input.isChecked().catch(() => null);
        const before = await page.evaluate(() => Editor.getWorldSignature());
        const point = await row.evaluate(element => {
            const box = element.getBoundingClientRect();
            // Prefer the right end; compact inspectors may only have a column gap.
            const y = box.y + box.height / 2;
            for (let x = box.right - 2; x > box.left; x -= 4) {
                if (document.elementFromPoint(x, y) === element) return { x, y };
            }
            return null;
        });
        assert.ok(point, `Expected empty row space for ${await input.getAttribute("id")}`);
        await page.mouse.click(point.x, point.y);
        assert.equal(await input.evaluate(field => field === document.activeElement), false);
        if (checked !== null) assert.equal(await input.isChecked(), checked);
        assert.equal(await page.evaluate(() => Editor.getWorldSignature()), before);
        const label = row.locator("label.editor-control-label");
        await label.click();
        if (checked !== null) {
            // Existing definition change handlers can rebuild the inspector.
            assert.equal(await input.isChecked(), ! checked);
        } else {
            assert.equal(await input.evaluate(field => field === document.activeElement), true);
        }
        assert.equal(await input.evaluate(field => field.labels.length), 1);
    }
    const editDefinition = type => page.evaluate(type => {
        Editor.openEditorDestination("tabDefinitions");
        Editor.selectDefinitionType(type);
        Editor.createNewDefinition(type);
    }, type);
    for (const type of ["item", "weapon", "armor", "ring", "partyMember"]) {
        await editDefinition(type);
        const fields = page.locator('#definitionEditor .editor-field-row > input[type="checkbox"]');
        for (let index = 0; index < await fields.count(); index++) {
            await inertWhitespace(fields.nth(index));
        }
        const number = page.locator('#definitionEditor .editor-field-row > input[type="number"]:enabled').first();
        if (await number.count()) await inertWhitespace(number);
    }

    await page.setViewportSize({ width: 1024, height: 768 });
    await inertWhitespace(page.locator("#partyMemberCanUseItems"));
    await page.locator("#partyMemberCanUseItems").focus();
    const canUseItems = await page.locator("#partyMemberCanUseItems").isChecked();
    await page.keyboard.press("Space");
    assert.equal(await page.locator("#partyMemberCanUseItems").isChecked(), ! canUseItems);
    assert.equal(await page.locator("#definitionEditor").evaluate(element =>
        element.scrollWidth <= element.clientWidth), true);

    await page.evaluate(() => {
        const region = World.createRegion("Form checks");
        const map = World.createMap(region.id, "Form checks", 9, 9);
        map.setEntrance(1, 1, 0);
        map.setWaypoint({ id: "form_point", name: "Form point", x: 1, y: 1 });
        Editor.selectMap(map.id);
        Editor.openEditorDestination("tabMap");
        Editor.selectMapSidebarTab("properties");
    });
    for (const size of [{ width: 1440, height: 1000 }, { width: 1024, height: 768 }]) {
        await page.setViewportSize(size);
        await verifyMapForms();
        await verifyAssetsLayout();
    }
    async function verifyMapForms() {
        await page.evaluate(() => {
            Editor.openEditorDestination("tabMap");
            Editor.selectMapSidebarTab("properties");
        });
        await inertWhitespace(page.locator("#mapCeilingHeight"));
        await inertWhitespace(page.locator("#mapEntranceSelection"));
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("#mapEntranceControls").evaluate(element =>
            element.scrollWidth <= element.clientWidth), true);
        assert.equal(await page.locator("#mapBackgroundControls").evaluate(element =>
            element.scrollWidth <= element.clientWidth), true);
        await page.locator("#mapBackgroundControls").screenshot({
            path: `/tmp/phase-a-appearance-${page.viewportSize().width}.png`,
        });
        await page.evaluate(() => {
            Editor.selectMapSidebarTab("edit");
            Editor.setMapEditingLayer("waypoints");
            Editor.setMapEditingTool("select");
            Editor.selectMapCell(1, 1);
        });
        await page.locator("#spatialWaypoint").selectOption("form_point");
        for (const id of ["waypointName", "routeName"]) {
            await inertWhitespace(page.locator(`#${id}`));
        }
        for (const id of ["mapCellInspector", "spatialResources"]) {
            await page.evaluate(id => {
                Editor.setMapEditingLayer(id === "spatialResources" ? "waypoints" : "terrain");
            }, id);
            assert.equal(await page.locator(`#${id}`).evaluate(element =>
                element.scrollWidth <= element.clientWidth), true, id);
        }
        assert.equal(await page.locator("#mapCellPosition").evaluate(field =>
            field.labels[0].textContent.trim()), "Position");
    }
    async function verifyAssetsLayout() {
        await page.locator('header label[for="tabImages"]').click();
        assert.equal(await nav.evaluate(element => element.scrollWidth <= element.clientWidth), true);
        await nav.screenshot({ path: `/tmp/phase-a-assets-${page.viewportSize().width}.png` });
    }
    assert.deepEqual(errors, []);
});
