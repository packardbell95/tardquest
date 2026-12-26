"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let browserType;
try {
    const playwright = require("playwright");
    browserType = process.env.BASTARD_BROWSER === "firefox"
        ? playwright.firefox : playwright.chromium;
} catch {
    // Browser checks remain optional in the dependency-free Node suite.
}

test("expanded map generation remains preview-first and editor-safe", {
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
    const browser = await browserType.launch({
        executablePath: process.env.BASTARD_BROWSER_EXECUTABLE || undefined,
        headless: true,
        args: process.env.BASTARD_BROWSER === "firefox" ? [] :
            ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    context.after(async () => {
        await browser.close();
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.mapGeneratorPreview &&
        Editor.informationArchitecture.initialized);
    assert.deepEqual(errors, [],
        "Editor startup must not throw before map controls are wired.");
    await page.locator('label[for="tabMap"]').click();
    await page.getByRole("tab", { name: "Manage" }).click();
    await page.locator("#newMap").click();
    assert.equal(await page.locator("#mapGeneratorDialog").evaluate(
        dialog => dialog.open && dialog.matches(":modal")), true);
    assert.equal(await page.locator("#generateMapPreview").count(), 0);
    assert.equal(await page.locator("#openMapGeneratorDialog").count(), 0);
    assert.equal(await page.locator("#newMapDialog").count(), 0);
    assert.equal(await page.locator("#mapGeneratorAlgorithm").inputValue(),
        "empty");
    assert.equal(await page.locator("#mapGeneratorSeedControl")
        .isVisible(), true);
    assert.match(await page.locator("#mapGeneratorSeed").inputValue(),
        /^[0-9a-f]{16}$/i);
    assert.match(await page.locator("#mapGeneratorFloorSummary")
        .textContent(), /Dirt 1.*Dirt 2.*Dirt 3/);
    assert.match(await page.locator("#mapGeneratorWallSummary")
        .textContent(), /Stone 1.*Stone 2.*Stone 3/);
    assert.match(await page.locator("#mapGeneratorCeilingSummary")
        .textContent(), /None/);
    await context.test("thumbnail picker follows familiar selection gestures",
        async () => {
        await page.locator("#mapGeneratorFloorChoose").click();
        const tile = id => page.locator(
            `#mapGeneratorTexturePickerInventory ` +
            `.surface-texture-tile[data-texture-id="${id}"]`);
        await tile("dirt-1").click();
        assert.deepEqual(await page.evaluate(() =>
            Editor.mapGeneratorTexturePalettes.floor), ["dirt-1"]);
        await tile("dirt-2").click({ modifiers: ["Control"] });
        assert.deepEqual(await page.evaluate(() =>
            Editor.mapGeneratorTexturePalettes.floor),
            ["dirt-1", "dirt-2"]);
        await tile("dirt-3").click({ modifiers: ["Shift"] });
        assert.deepEqual(await page.evaluate(() =>
            Editor.mapGeneratorTexturePalettes.floor),
            ["dirt-2", "dirt-3"]);
        await tile("dirt-1").click();
        await page.locator("#mapGeneratorTexturePickerDone").click();
        assert.equal(await page.locator(
            "#mapGeneratorFloorSummary .map-generator-selected-texture")
            .count(), 1);
        await page.evaluate(() => Editor.resetMapGeneratorTexturePalettes());
    });

    const panelLayout = await page.locator(".map-generator-dialog-body")
        .evaluate(element => ({
            minimumHeight: getComputedStyle(element).minHeight,
            controlsBackground: getComputedStyle(element.querySelector(
                ".map-generator-controls")).backgroundColor,
        }));
    assert.equal(panelLayout.minimumHeight, "440px");
    assert.equal(panelLayout.controlsBackground, "rgba(0, 0, 0, 0)");
    assert.equal(await page.locator("#mapGeneratorDialog .map-generator-dialog-body")
        .locator("#mapGeneratorPreview").count(), 1);
    assert.equal(await page.locator("#mapGeneratorDialog .map-generator-dialog-body")
        .locator("#mapGeneratorAlgorithm").count(), 1);

    await context.test("Empty preview has just perimeter walls", async () => {
        const empty = await page.evaluate(() => {
            const preview = Editor.mapGeneratorPreview;
            return { algorithm: preview.algorithm,
                entrance: preview.entrance,
                interior: preview.cells.slice(1, -1).every(row =>
                    row.slice(1, -1).every(wall => ! wall)),
                border: preview.cells[0].every(Boolean) &&
                    preview.cells.at(-1).every(Boolean) &&
                    preview.cells.every(row => row[0] && row.at(-1)),
            };
        });
        assert.equal(empty.algorithm, "empty");
        assert.equal(empty.interior, true);
        assert.equal(empty.border, true);
        assert.equal(empty.entrance.direction, 0);
    });

    await context.test("catalog and conditional settings are complete",
        async () => {
        assert.deepEqual(await page.locator("#mapGeneratorAlgorithm option")
            .allTextContents(), ["Empty", "Agent-based Dungeon", "Labyrinth",
                "Blocks", "Rooms and Corridors", "Caverns",
                "Open Areas", "Ruins"]);
        await page.locator("#mapGeneratorAlgorithm").selectOption("open-areas");
        await page.waitForFunction(() =>
            Editor.mapGeneratorPreview?.algorithm === "open-areas");
        assert.deepEqual(await page.locator("#mapGeneratorStyle option")
            .allTextContents(), ["Open Field", "Woodland Clearing", "Town Square",
                "Courtyard", "Grand Hall", "Arena"]);
        assert.equal(await page.locator("#mapGeneratorStyleControl")
            .isVisible(), true);
        assert.equal(await page.locator("#mapGeneratorFloorPercent")
            .isVisible(), false);

        await page.locator("#mapGeneratorStyle").selectOption("town-square");
        await page.waitForFunction(() =>
            Editor.mapGeneratorPreview?.style === "town-square");
        assert.deepEqual(await page.locator("#mapGeneratorTownVariant option")
            .allTextContents(), ["Central Plaza", "Crossroads", "Marketplace"]);
        assert.equal(await page.locator("#mapGeneratorTownVariantControl")
            .isVisible(), true);
        assert.equal(await page.locator("#mapGeneratorBuildingDensity")
            .isVisible(), true);

        await page.locator("#mapGeneratorAlgorithm")
            .selectOption("agent-dungeon");
        await page.waitForFunction(() =>
            Editor.mapGeneratorPreview?.algorithm === "agent-dungeon");
        assert.equal(await page.locator("#mapGeneratorStyleControl")
            .isVisible(), false);
        assert.equal(await page.locator("#mapGeneratorFloorPercent")
            .isVisible(), true);
    });

    await context.test("corrected settings regenerate and apply exact geometry",
        async () => {
        await page.locator("#mapGeneratorAlgorithm").selectOption("labyrinth");
        await page.locator("#mapGeneratorCorridorWidth").fill("3");
        await page.waitForFunction(() =>
            Editor.mapGeneratorPreview?.algorithm === "labyrinth" &&
            Editor.mapGeneratorPreview?.corridorWidth === 3);
        assert.equal(await page.evaluate(() =>
            Editor.mapGeneratorPreview.cells.slice(1, -1).some(row =>
                row.slice(1, -1).some(Boolean))), true);

        await page.locator("#mapGeneratorAlgorithm").selectOption("blocks");
        await page.locator("#mapGeneratorBlockDensity").fill("40");
        await page.waitForFunction(() =>
            Editor.mapGeneratorPreview?.algorithm === "blocks" &&
            Editor.mapGeneratorPreview?.blockDensity === 40);
        assert.ok(await page.evaluate(() =>
            Editor.mapGeneratorPreview.blockCount) > 1);

        await page.locator("#mapGeneratorAlgorithm").selectOption("open-areas");
        await page.locator("#mapGeneratorStyle").selectOption("arena");
        await page.locator("#mapGeneratorArenaShape").selectOption("rounded");
        await page.waitForFunction(() =>
            Editor.mapGeneratorPreview?.style === "arena" &&
            Editor.mapGeneratorPreview?.arenaShape === "rounded");
        const matches = await page.evaluate(() => {
            document.getElementById("mapGeneratorName").value =
                "Corrected Generator Preview";
            const preview = structuredClone(Editor.mapGeneratorPreview);
            const created = Editor.applyGeneratedMapPreview();
            return Boolean(created) && preview.cells.every((row, y) =>
                row.every((wall, x) => created.getCell(x, y).isWall === wall));
        });
        assert.equal(matches, true);
    });

    await context.test("stale geometry cannot create a map", async () => {
        const result = await page.evaluate(() => {
            const before = World.maps.length;
            document.getElementById("mapGeneratorSeed").value = "stale-seed";
            const created = Editor.applyGeneratedMapPreview();
            return { before, after: World.maps.length, created,
                status: document.getElementById("mapGeneratorStatus").textContent };
        });
        assert.equal(result.created, null);
        assert.equal(result.after, result.before);
        assert.match(result.status, /current preview/);
    });

    await context.test("Create New Map preserves the existing authored map",
        async () => {
        const result = await page.evaluate(() => {
            const original = JSON.stringify(World.maps[0].toData());
            const before = World.maps.length;
            document.getElementById("mapGeneratorName").value =
                "Browser Generated";
            Editor.generateMapPreview();
            const preview = structuredClone(Editor.mapGeneratorPreview);
            const created = Editor.applyGeneratedMapPreview();
            return { before, after: World.maps.length,
                originalUnchanged: JSON.stringify(World.maps[0].toData()) === original,
                created: created && { name: created.name, width: created.width,
                    height: created.height, entrance: created.getEntrance(),
                    texturesAreEditorDefaults: created.cells.every(row =>
                        row.every(cell =>
                            ["dirt-1", "dirt-2", "dirt-3"].includes(
                                cell.floorTextureId) &&
                            cell.ceilingTextureId === null &&
                            (! cell.isWall || Object.values(
                                cell.wallTextureIds).every(id =>
                                    ["stone-1", "stone-2", "stone-3"]
                                        .includes(id)))))
                },
                preview: { width: preview.width, height: preview.height,
                    entrance: preview.entrance } };
        });
        assert.equal(result.after, result.before + 1);
        assert.equal(result.originalUnchanged, true);
        assert.equal(result.created.name, "Browser Generated");
        assert.equal(result.created.width, result.preview.width);
        assert.equal(result.created.height, result.preview.height);
        assert.deepEqual(result.created.entrance, result.preview.entrance);
        assert.equal(result.created.texturesAreEditorDefaults, true);
    });

    await context.test("Cancel discards the dialog without adding a map",
        async () => {
        const count = await page.evaluate(() => World.maps.length);
        await page.locator("#mapGeneratorName").fill("Cancelled Map");
        await page.locator("#cancelMapGenerator").click();
        assert.equal(await page.locator("#mapGeneratorDialog").evaluate(
            dialog => dialog.open), false);
        assert.equal(await page.evaluate(() => World.maps.length), count);
        await page.locator("#newMap").click();
        assert.equal(await page.locator("#mapGeneratorDialog").evaluate(
            dialog => dialog.open), true);
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("#mapGeneratorDialog").evaluate(
            dialog => dialog.open), false);
        await page.locator("#newMap").click();
    });

    await context.test("Create Map uses the preview and closes the dialog",
        async () => {
        await page.locator("#mapGeneratorName").fill("Modal Generated Map");
        await page.waitForFunction(() => Editor.mapGeneratorPreview &&
            Editor.mapGeneratorPreviewSignature ===
                Editor.getMapGeneratorSignature());
        const before = await page.evaluate(() => World.maps.length);
        await page.locator("#applyGeneratedMap").click();
        assert.equal(await page.locator("#mapGeneratorDialog").evaluate(
            dialog => dialog.open), false);
        assert.equal(await page.evaluate(() => World.maps.length), before + 1);
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().name),
            "Modal Generated Map");
    });

    assert.deepEqual(errors, []);
});
