"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let firefox;
try { ({ firefox } = require("playwright")); } catch {}

test("Firefox: visual terrain texture picker", {
    timeout: 120000,
    skip: ! firefox && "Install Playwright to run browser checks.",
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
    const browser = await firefox.launch({ headless: true });
    context.after(() => browser.close());
    context.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture.initialized &&
        document.getElementById("spatialResources"));
    await page.evaluate(() => {
        const src = World.getTextureDefinition("dirt-1").src;
        for (const texture of [
            { id: "picker-moss", name: "Mossy stone", labels: [" Forest ", "Green", "Ruins"], src },
            { id: "picker-brick", name: "Brickwork", labels: ["Buildings", "Red"], src },
            { id: "picker-empty", name: "Color fallback", labels: [] },
            { id: "picker-broken", name: "Broken image", labels: ["Buildings"], src: "/missing-picker-image.png" },
        ]) World.setTextureDefinition(texture);
        const region = World.createRegion("Texture picker");
        const map = World.createMap(region.id, "Picker map", 9, 9);
        map.setEntrance(1, 1, 0);
        Editor.selectMap(map.id);
        Editor.openEditorDestination("tabMap");
        Editor.selectMapSidebarTab("edit");
        Editor.setMapEditingLayer("terrain");
        Editor.setMapEditingTool("brush");
        Editor.mapEditing.terrain.target = "floor";
        Editor.updateSurfaceEditingControls();
        Editor.setTerrainBrushFromControls();
        Editor.markWorldSaved();
    });
    const trigger = page.getByRole("button", { name: "Choose texture visually", exact: true });
    const dialog = page.getByRole("dialog", { name: /^Choose .+ Texture$/ });
    const search = dialog.getByRole("searchbox", { name: "Search textures", exact: true });
    const tile = id => dialog.locator(`.surface-texture-tile[data-texture-id="${id}"]`);
    const done = () => dialog.getByRole("button", { name: "Done", exact: true }).click();
    const signature = () => page.evaluate(() => Editor.getWorldSignature());
    const initial = await signature();
    const assertPalette = async ids => {
        const state = await page.evaluate(() => {
            const target = Editor.getTerrainEditingTarget();
            return {
                palette: [...Editor.getTerrainTexturePalette()],
                primary: Editor.mapEditing.terrain.textureIds[target],
                brush: Editor.mapEditing.brushes.primary.value.selectedTextureIds,
                brushPrimary: Editor.mapEditing.brushes.primary.value.textureId,
                dropdown: document.getElementById("surfaceTextureId").value,
                count: document.getElementById("surfaceTexturePreview").dataset.textureCount,
            };
        });
        assert.deepEqual(state, { palette: ids, primary: ids[0] ?? null,
            brush: ids, brushPrimary: ids[0] ?? null, dropdown: ids[0] ?? "",
            count: ids.length > 1 ? String(ids.length) : "" });
        const pressed = await dialog.locator('[aria-pressed="true"]')
            .evaluateAll(nodes => nodes.map(node => node.dataset.textureId).sort());
        assert.deepEqual(pressed, ids.length ? [...ids].sort() : [""]);
        if (ids.length > 1) assert.equal(await page.locator(
            "#surfaceTexturePickerSelection").innerText(), `${ids.length} textures selected`);
    };
    const visibleIds = () => dialog.locator(".surface-texture-tile:visible:enabled")
        .evaluateAll(nodes => nodes.map(node => node.dataset.textureId).filter(Boolean));

    await context.test("accessible trigger, shared grouping, and keyboard open/close", async () => {
        assert.equal(await trigger.getAttribute("type"), "button");
        assert.equal(await trigger.getAttribute("aria-haspopup"), "dialog");
        assert.equal(await trigger.getAttribute("aria-hidden"), null);
        assert.equal(await page.locator('#surfaceTextureId').evaluate(field => field.labels.length), 1);
        await trigger.focus();
        assert.notEqual(await trigger.evaluate(button => getComputedStyle(button).outlineStyle), "none");
        await page.keyboard.press("Enter");
        assert.equal(await dialog.isVisible(), true);
        assert.equal(await page.locator("#surfaceTexturePickerMix").count(), 0);
        assert.doesNotMatch(await dialog.innerText(), /Mix textures|select several|multi-select/i);
        const groups = await page.locator("#surfaceTextureId optgroup").evaluateAll(nodes => nodes.map(group => ({
            name: group.label, ids: [...group.children].map(option => option.value),
        })));
        assert.deepEqual(await dialog.locator("details").evaluateAll(nodes => nodes.map(group => ({
            name: group.querySelector("summary").textContent,
            ids: [...group.querySelectorAll(".surface-texture-tile")].map(tile => tile.dataset.textureId),
        }))), groups);
        assert.equal(await dialog.locator("details").evaluateAll(nodes => nodes.every(group => group.open)), true);
        assert.deepEqual((await dialog.locator(".surface-texture-tile").evaluateAll(nodes =>
            nodes.map(tile => tile.dataset.textureId))).sort(),
        (await page.locator("#surfaceTextureId option").evaluateAll(nodes => nodes.map(option => option.value))).sort());
        assert.equal(await tile("picker-moss").locator("img").getAttribute("loading"), "lazy");
        assert.equal(await tile("picker-moss").locator("img").getAttribute("src"),
            await page.evaluate(() => World.getTextureDefinition("picker-moss").src));
        assert.match(await tile("picker-moss").getAttribute("title"), /Forest.*Green.*Ruins/);
        assert.equal(await tile("picker-empty").locator("img").count(), 0);
        assert.match(await tile("picker-empty").innerText(), /No image/);
        await page.keyboard.press("Escape");
        assert.equal(await dialog.isVisible(), false);
        assert.equal(await trigger.evaluate(button => button === document.activeElement), true);
        await page.keyboard.press("Space");
        assert.equal(await dialog.isVisible(), true);
        await done();
        assert.equal(await signature(), initial);
        assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), false);
    });

    await context.test("search matches ID, name, and every label without recreating images", async () => {
        await trigger.click();
        await page.evaluate(() => {
            window.pickerImage = document.querySelector('.surface-texture-tile[data-texture-id="picker-moss"] img');
        });
        for (const query of ["PICKER-MOSS", "mossy", "gReEn", "ruins"]) {
            await search.fill(query);
            assert.equal(await tile("picker-moss").isVisible(), true);
            assert.equal(await tile("picker-brick").isVisible(), false);
            assert.deepEqual(await dialog.locator("details:visible summary").allTextContents(), ["Forest"]);
        }
        await search.fill("does-not-exist");
        assert.equal(await page.locator("#surfaceTexturePickerEmpty").isVisible(), true);
        assert.equal(await dialog.locator("details:visible").count(), 0);
        await dialog.getByRole("button", { name: "Clear Search", exact: true }).click();
        assert.equal(await search.inputValue(), "");
        assert.equal(await search.evaluate(input => input === document.activeElement), true);
        assert.equal(await page.evaluate(() => window.pickerImage === document.querySelector(
            '.surface-texture-tile[data-texture-id="picker-moss"] img')), true);
        await tile("picker-broken").scrollIntoViewIfNeeded();
        await page.waitForFunction(() => ! document.querySelector(
            '.surface-texture-tile[data-texture-id="picker-broken"] img'));
        assert.match(await tile("picker-broken").innerText(), /No image/);
        await dialog.locator("details summary").first().click();
        await done();
        await trigger.click();
        assert.equal(await dialog.locator("details").evaluateAll(nodes => nodes.every(group => group.open)), true);
        assert.equal(await page.locator("#surfaceTexturePickerInventory").evaluate(node => node.scrollTop), 0);
        await done();
        assert.equal(await signature(), initial);
    });

    await context.test("single click synchronizes painting controls; double-click selects and closes", async () => {
        await trigger.click();
        await tile("picker-moss").click();
        assert.equal(await dialog.isVisible(), true);
        assert.equal(await tile("picker-moss").getAttribute("aria-pressed"), "true");
        assert.deepEqual(await page.evaluate(() => ({
            texture: Editor.mapEditing.terrain.textureIds.floor,
            brush: Editor.mapEditing.brushes.primary.value.textureId,
            dropdown: document.getElementById("surfaceTextureId").value,
        })), { texture: "picker-moss", brush: "picker-moss", dropdown: "picker-moss" });
        assert.match(await trigger.getAttribute("title"), /Mossy stone/);
        assert.notEqual(await trigger.evaluate(button => button.style.backgroundImage), "none");
        await tile("picker-brick").dblclick();
        assert.equal(await dialog.isVisible(), false);
        assert.equal(await trigger.evaluate(button => button === document.activeElement), true);
        assert.equal(await page.locator("#surfaceTextureId").inputValue(), "picker-brick");
        assert.equal(await page.evaluate(() => Editor.surfaceTexturePicker), null);
        assert.equal(await page.locator("#surfaceTexturePickerInventory").evaluate(node => node.childElementCount), 0);
        // The dropdown remains an equivalent authoring control.
        await page.locator("#surfaceTextureId").selectOption("picker-moss");
        assert.equal(await page.evaluate(() => Editor.mapEditing.brushes.primary.value.textureId), "picker-moss");
        assert.equal(await signature(), initial);
    });

    await context.test("No texture and keyboard tiles preserve focus and isolate Map shortcuts", async () => {
        await page.evaluate(() => {
            Editor.applyCoordinatesToMapRegionSelection([{ x: 2, y: 2 }, { x: 3, y: 2 }]);
            Editor.selectMapCell(2, 2);
        });
        const selection = await page.evaluate(() => ({
            cursor: structuredClone(Editor.mapSelection),
            region: Editor.mapRegionSelection.count,
            shape: Editor.mapEditing.brushSettings.shape,
            radius: Editor.mapEditing.brushSettings.radius,
            tool: Editor.mapEditing.tool,
        }));
        await trigger.click();
        await search.fill("bex[]");
        await page.keyboard.press("Control+a");
        await page.keyboard.press("Delete");
        await search.fill("");
        await tile("").focus();
        await page.keyboard.press("Space");
        assert.equal(await dialog.isVisible(), true);
        assert.equal(await tile("").getAttribute("aria-pressed"), "true");
        assert.deepEqual(await page.evaluate(() => [Editor.mapEditing.terrain.textureIds.floor,
            Editor.mapEditing.brushes.primary.value.textureId, document.getElementById("surfaceTextureId").value]),
        [null, null, ""]);
        assert.equal(await trigger.evaluate(button => button.style.backgroundImage), "none");
        await tile("picker-moss").focus();
        await page.keyboard.press("Enter");
        assert.equal(await dialog.isVisible(), true);
        assert.equal(await page.locator("#surfaceTextureId").inputValue(), "picker-moss");
        await search.focus();
        await page.keyboard.press("Shift+Tab");
        assert.equal(await dialog.getByRole("button", { name: "Done", exact: true }).evaluate(button =>
            button === document.activeElement), true);
        await page.keyboard.press("Tab");
        assert.equal(await search.evaluate(input => input === document.activeElement), true);
        await search.fill("moss");
        await page.keyboard.press("Escape");
        assert.deepEqual(await page.evaluate(() => ({
            cursor: structuredClone(Editor.mapSelection),
            region: Editor.mapRegionSelection.count,
            shape: Editor.mapEditing.brushSettings.shape,
            radius: Editor.mapEditing.brushSettings.radius,
            tool: Editor.mapEditing.tool,
        })), selection);
        assert.equal(await signature(), initial);
        assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), false);
        assert.equal(await page.getByRole("tooltip").count(), 0);
    });

    await context.test("ceiling and wall selections use the captured target; context changes close", async () => {
        const floor = await page.evaluate(() => Editor.mapEditing.terrain.textureIds.floor);
        for (const target of ["ceiling", "wall"]) {
            await page.locator(`input[name="surface-target"][value="${target}"] + span`).click();
            await trigger.click();
            assert.match(await page.locator("#surfaceTexturePickerTarget").innerText(), new RegExp(target));
            await tile("picker-brick").click();
            assert.equal(await page.evaluate(target => Editor.mapEditing.terrain.textureIds[target], target), "picker-brick");
            assert.equal(await page.evaluate(() => Editor.mapEditing.brushes.primary.value.target), target);
            assert.equal(await page.evaluate(() => Editor.mapEditing.terrain.textureIds.floor), floor);
            await done();
        }
        await page.locator('input[name="wall-face"][value="north"] + span').click();
        await trigger.click();
        assert.match(await page.locator("#surfaceTexturePickerTarget").innerText(), /wall \(north\)/);
        await tile("picker-moss").click();
        assert.equal(await page.evaluate(() => Editor.mapEditing.brushes.primary.value.wallFace), "north");
        await page.evaluate(() => {
            Editor.mapEditing.terrain.wallFace = "south";
            Editor.updateSurfaceEditingControls();
        });
        assert.equal(await dialog.isVisible(), false);
        await trigger.click();
        await page.evaluate(() => {
            Editor.mapEditing.terrain.target = "floor";
            Editor.updateSurfaceEditingControls();
        });
        assert.equal(await dialog.isVisible(), false);
        // Even if a caller changes context without refreshing controls, a stale
        // tile must close instead of writing to either target.
        await trigger.click();
        const ids = await page.evaluate(() => structuredClone(Editor.mapEditing.terrain.textureIds));
        await page.evaluate(() => { Editor.mapEditing.terrain.target = "ceiling"; });
        await tile("picker-empty").click();
        assert.equal(await dialog.isVisible(), false);
        assert.deepEqual(await page.evaluate(() => structuredClone(Editor.mapEditing.terrain.textureIds)), ids);
        await page.evaluate(() => Editor.updateSurfaceEditingControls());
        await trigger.click();
        await page.evaluate(() => Editor.selectMap(World.maps.find(map => map.id !== Editor.currentMapId).id));
        assert.equal(await dialog.isVisible(), false);
        await trigger.click();
        await page.evaluate(() => Editor.setMapEditingLayer("fog"));
        assert.equal(await dialog.isVisible(), false);
        await page.evaluate(() => {
            Editor.setMapEditingLayer("terrain");
            Editor.setMapEditingTool("brush");
        });
    });

    await context.test("missing and deleted assets never silently replace the selected ID", async () => {
        await page.evaluate(() => {
            Editor.mapEditing.terrain.target = "floor";
            Editor.mapEditing.terrain.textureIds.floor = "missing-current-texture";
            Editor.updateSurfaceEditingControls();
            Editor.setTerrainBrushFromControls();
        });
        const before = await signature();
        await trigger.click();
        assert.equal(await tile("missing-current-texture").isDisabled(), true);
        assert.equal(await tile("missing-current-texture").getAttribute("aria-pressed"), "true");
        assert.match(await page.locator("#surfaceTexturePickerSelection").innerText(), /Missing texture/);
        await done();
        assert.equal(await page.locator("#surfaceTextureId").inputValue(), "missing-current-texture");
        assert.equal(await signature(), before);
        await trigger.click();
        await page.evaluate(() => {
            window.removedPickerTexture = World.getTextureDefinition("picker-empty");
            World.removeTextureDefinition("picker-empty");
        });
        await tile("picker-empty").click();
        assert.equal(await tile("picker-empty").count(), 0);
        assert.equal(await page.evaluate(() => Editor.mapEditing.terrain.textureIds.floor), "missing-current-texture");
        await page.evaluate(() => {
            World.setTextureDefinition(window.removedPickerTexture);
            Editor.textureRepositoryChanged();
        });
        assert.equal(await tile("picker-empty").count(), 1);
        await done();
    });

    await context.test("plain, Ctrl, and Meta clicks synchronize single and mixed selections", async () => {
        const before = await signature();
        await page.evaluate(() => {
            Editor.markWorldSaved();
            Editor.clearMapRegionSelection();
            Editor.mapEditing.terrain.target = "floor";
            Editor.updateSurfaceEditingControls();
        });
        await page.locator("#surfaceTextureId").selectOption("picker-moss");
        await trigger.click();
        await tile("picker-brick").click({ modifiers: ["Control"] });
        await tile("picker-empty").click({ modifiers: ["Meta"] });
        await assertPalette(["picker-moss", "picker-brick", "picker-empty"]);
        await search.fill("brick");
        assert.equal(await tile("picker-brick").getAttribute("aria-pressed"), "true");
        await search.fill("");
        await tile("picker-moss").click({ modifiers: ["Control"] });
        await assertPalette(["picker-brick", "picker-empty"]);
        await tile("picker-empty").click();
        await assertPalette(["picker-empty"]);
        await tile("picker-brick").click({ modifiers: ["Control"] });
        await tile("picker-empty").click({ modifiers: ["Meta"] });
        await assertPalette(["picker-brick"]);
        await tile("picker-brick").click({ modifiers: ["Control"] });
        await assertPalette([]);
        await tile("picker-moss").click();
        await tile("picker-brick").dblclick({ modifiers: ["Control"] });
        assert.equal(await dialog.isVisible(), true);
        await assertPalette(["picker-moss", "picker-brick"]);
        await tile("").click({ modifiers: ["Control", "Shift"] });
        await assertPalette([]);
        await tile("picker-moss").click({ modifiers: ["Meta"] });
        await tile("picker-brick").click({ modifiers: ["Control"] });
        await tile("picker-empty").dblclick();
        assert.equal(await dialog.isVisible(), false);
        assert.deepEqual(await page.evaluate(() => [...Editor.getTerrainTexturePalette()]), ["picker-empty"]);
        assert.equal(await trigger.evaluate(node => node === document.activeElement), true);
        assert.equal(await signature(), before);
        assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), false);
    });

    await context.test("Shift ranges follow visible group order and retain their anchor", async () => {
        const before = await signature();
        await trigger.click();
        const order = await visibleIds();
        const range = (first, last) => order.slice(
            Math.min(order.indexOf(first), order.indexOf(last)),
            Math.max(order.indexOf(first), order.indexOf(last)) + 1);
        // A newly opened dialog has no anchor, even if its palette is mixed.
        await tile("picker-brick").click({ modifiers: ["Shift"] });
        await assertPalette(["picker-brick"]);
        await tile("picker-moss").click({ modifiers: ["Shift"] });
        await assertPalette(range("picker-brick", "picker-moss"));
        await tile("stone-1").click({ modifiers: ["Shift"] });
        await assertPalette(range("picker-brick", "stone-1"));
        await tile("picker-empty").click();
        await tile("picker-brick").click({ modifiers: ["Control"] });
        await tile("picker-moss").click({ modifiers: ["Control", "Shift"] });
        await assertPalette(["picker-empty", ...range("picker-brick", "picker-moss")]);
        await tile("white").click({ modifiers: ["Meta", "Shift"] });
        await assertPalette(["picker-empty", ...range("picker-brick", "white")]);
        await tile("stone-1").click();
        await tile("picker-brick").click({ modifiers: ["Shift"] });
        await assertPalette(range("stone-1", "picker-brick"));
        assert.equal(await page.evaluate(() => Editor.surfaceTexturePicker.anchorTextureId), "stone-1");
        await done();
        assert.equal(await signature(), before);
    });

    await context.test("ranges skip filtered, collapsed, missing, and disabled tiles", async () => {
        const before = await signature();
        await trigger.click();
        await tile("picker-brick").click();
        await search.fill("Forest");
        await tile("picker-moss").click({ modifiers: ["Control", "Shift"] });
        await assertPalette(["picker-moss"]); // Hidden anchor starts over.
        await search.fill("");
        await tile("picker-brick").click();
        await search.fill("picker-");
        const filtered = await visibleIds();
        await tile("picker-empty").click({ modifiers: ["Shift"] });
        await assertPalette(filtered);
        await search.fill("");
        await tile("picker-brick").click();
        await dialog.locator("details").filter({ has: page.locator("summary", { hasText: /^Forest$/ }) })
            .locator("summary").click();
        await tile("picker-broken").evaluate(node => { node.disabled = true; });
        const expanded = await visibleIds();
        await tile("picker-empty").click({ modifiers: ["Shift"] });
        await assertPalette(expanded);
        assert.equal(await tile("picker-moss").getAttribute("aria-pressed"), "false");
        assert.equal(await tile("picker-broken").getAttribute("aria-pressed"), "false");
        await done();
        await page.evaluate(() => {
            Editor.mapEditing.terrain.textureIds.floor = "missing-range-texture";
            Editor.updateSurfaceEditingControls();
        });
        await trigger.click();
        assert.equal(await tile("missing-range-texture").isDisabled(), true);
        await tile("picker-brick").click();
        await tile("picker-empty").click({ modifiers: ["Shift"] });
        await assertPalette(await visibleIds());
        assert.equal(await tile("missing-range-texture").getAttribute("aria-pressed"), "false");
        await done();
        assert.equal(await signature(), before);
    });

    await context.test("ID anchors survive rebuilding and renaming; deleted anchors start over", async () => {
        const before = JSON.parse(await signature());
        await trigger.click();
        await tile("picker-brick").click();
        await page.evaluate(() => Editor.renderSurfaceTexturePicker());
        await tile("picker-empty").click({ modifiers: ["Shift"] });
        await assertPalette(await visibleIds());
        await page.evaluate(() => Editor.renameTexture("picker-brick", "picker-brick-renamed"));
        assert.equal(await page.evaluate(() => Editor.surfaceTexturePicker.anchorTextureId), "picker-brick-renamed");
        await tile("picker-moss").click({ modifiers: ["Shift"] });
        await assertPalette(["picker-brick-renamed", "picker-broken", "picker-moss"]);
        await page.evaluate(() => {
            Editor.renameTexture("picker-brick-renamed", "picker-brick");
            window.removedRangeTexture = World.getTextureDefinition("picker-brick");
            World.removeTextureDefinition("picker-brick");
            Editor.textureRepositoryChanged();
        });
        await tile("picker-moss").click({ modifiers: ["Meta", "Shift"] });
        await assertPalette(["picker-moss"]);
        await page.evaluate(() => {
            World.setTextureDefinition(window.removedRangeTexture);
            Editor.textureRepositoryChanged();
        });
        assert.equal(await page.evaluate(() => Editor.surfaceTexturePicker.anchorTextureId), "picker-moss");
        await done();
        assert.deepEqual(JSON.parse(await signature()), before);
    });

    await context.test("keyboard modifiers select once and preserve palettes per target", async () => {
        await trigger.click();
        await tile("picker-moss").focus();
        await page.keyboard.press("Space");
        await assertPalette(["picker-moss"]);
        await tile("picker-brick").focus();
        await page.keyboard.press("Control+Space");
        await assertPalette(["picker-moss", "picker-brick"]);
        await page.keyboard.press("Control+Space");
        assert.equal(await tile("picker-brick").getAttribute("aria-pressed"), "false");
        await tile("picker-empty").focus();
        await page.keyboard.press("Meta+Space");
        await assertPalette(["picker-moss", "picker-empty"]);
        await page.keyboard.press("Meta+Enter");
        await assertPalette(["picker-moss"]);
        await tile("picker-brick").focus();
        await page.keyboard.press("Enter");
        await tile("picker-moss").focus();
        await page.keyboard.press("Shift+Space");
        await assertPalette(["picker-brick", "picker-broken", "picker-moss"]);
        await tile("picker-empty").focus();
        await page.keyboard.press("Control+Shift+Enter");
        await assertPalette(await visibleIds());
        await tile("").focus();
        await page.keyboard.press("Control+Space");
        await assertPalette([]);
        await tile("picker-moss").click();
        await tile("picker-brick").click({ modifiers: ["Control"] });
        await tile("picker-empty").click({ modifiers: ["Control"] });
        await done();
        assert.equal(await trigger.getAttribute("data-texture-count"), "3");
        assert.match(await trigger.getAttribute("aria-description"), /3 textures selected/);
        const palette = await page.evaluate(() => [...Editor.getTerrainTexturePalette()]);
        const palettes = { floor: palette };
        for (const target of ["ceiling", "wall"]) {
            await page.locator(`input[name="surface-target"][value="${target}"] + span`).click();
            await trigger.click();
            await tile(target === "ceiling" ? "white" : "stone-1").click();
            await tile("picker-brick").click({ modifiers: ["Control"] });
            palettes[target] = await page.evaluate(() => [...Editor.getTerrainTexturePalette()]);
            await done();
        }
        await page.locator('input[name="surface-target"][value="floor"] + span').click();
        assert.deepEqual(await page.evaluate(() => [...Editor.getTerrainTexturePalette()]), palette);
        assert.deepEqual(await page.evaluate(() => structuredClone(Editor.mapEditing.terrain.selectedTextureIds)), palettes);
        await trigger.click();
        await tile("").click({ modifiers: ["Meta", "Shift"] });
        assert.equal(await page.locator("#surfaceTexturePickerSelection").innerText(), "No texture");
        assert.deepEqual(await page.evaluate(() => [...Editor.getTerrainTexturePalette()]), []);
        await tile("picker-moss").click();
        await tile("picker-brick").click({ modifiers: ["Control"] });
        await done();
        await page.locator("#surfaceTextureId").selectOption("picker-moss");
        assert.deepEqual(await page.evaluate(() => [...Editor.getTerrainTexturePalette()]), ["picker-moss"]);
        assert.equal(await trigger.getAttribute("data-texture-count"), "");
        assert.deepEqual(await page.evaluate(() => {
            Editor.setTerrainTexturePalette("floor", ["picker-moss", "picker-brick"]);
            Editor.setTerrainBrushFromControls();
            Editor.getCurrentMap().updateCell(2, 2, { floorTextureId: "dirt-1" });
            Editor.applyMapEyedropper(2, 2);
            return [...Editor.getTerrainTexturePalette()];
        }), ["dirt-1"]);
    });

    await context.test("rename, deletion, and world replacement revalidate every target palette", async () => {
        const result = await page.evaluate(() => {
            World.setTextureDefinition({ id: "mix-rename", name: "Rename palette texture" });
            for (const target of ["floor", "ceiling", "wall"]) {
                Editor.setTerrainTexturePalette(target, ["mix-rename", "picker-brick", "picker-moss"]);
            }
            const renamed = Editor.renameTexture("mix-rename", "mix-renamed");
            const palettes = structuredClone(Editor.mapEditing.terrain.selectedTextureIds);
            const originalConfirm = window.confirm;
            window.confirm = () => true;
            Editor.textureEditing.selectedId = "mix-renamed";
            const deleted = Editor.deleteSelectedTexture();
            window.confirm = originalConfirm;
            const after = structuredClone(Editor.mapEditing.terrain.selectedTextureIds);
            const state = World.toData();
            // Simulate palette validation after replacing a world lacking an ID.
            World.removeTextureDefinition("picker-brick");
            Editor.ensureTerrainTextureSelections();
            const pruned = structuredClone(Editor.mapEditing.terrain.selectedTextureIds);
            World.setTextureDefinition(state.textureDefinitions["picker-brick"]);
            Editor.textureRepositoryChanged();
            return { renamed, deleted, palettes, after, pruned };
        });
        assert.equal(result.renamed, true);
        assert.equal(result.deleted, true);
        for (const target of ["floor", "ceiling", "wall"]) {
            assert.deepEqual(result.palettes[target], ["mix-renamed", "picker-brick", "picker-moss"]);
            assert.deepEqual(result.after[target], ["picker-brick", "picker-moss"]);
            assert.deepEqual(result.pruned[target], ["picker-moss"]);
        }
    });

    await context.test("modal and swatch fit desktop and laptop viewports", async () => {
        for (const size of [{ width: 1440, height: 1000 }, { width: 1024, height: 768 }]) {
            await page.setViewportSize(size);
            await trigger.click();
            const bounds = await dialog.boundingBox();
            assert.ok(bounds.x >= 0 && bounds.y >= 0);
            assert.ok(bounds.x + bounds.width <= size.width && bounds.y + bounds.height <= size.height);
            assert.equal(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth), true);
            assert.equal(await dialog.locator(".surface-texture-picker-inventory").evaluate(node =>
                node.scrollWidth <= node.clientWidth), true);
            await page.screenshot({ path: `/tmp/phase-c-texture-picker-${size.width}.png` });
            await done();
            const row = page.locator(".surface-texture-selection");
            assert.equal(await row.evaluate(node => node.scrollWidth <= node.clientWidth), true);
            assert.equal(await trigger.evaluate(button => button === document.activeElement), true);
        }
        await page.evaluate(() => document.getElementById("editorLayout")
            .style.setProperty("--right-pane-width", "18rem"));
        assert.equal(await page.locator(".surface-texture-selection").evaluate(node =>
            node.scrollWidth <= node.clientWidth), true);
        assert.ok((await page.locator("#surfaceTextureId").boundingBox()).width >= 80);
        await trigger.click();
        assert.equal(await dialog.isVisible(), true);
        await done();
        await page.evaluate(() => document.getElementById("editorLayout")
            .style.removeProperty("--right-pane-width"));
    });
    assert.deepEqual(errors, []);
});
