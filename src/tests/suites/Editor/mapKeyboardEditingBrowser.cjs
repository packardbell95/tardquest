"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("map keyboard editing and grouped tooltips work together", {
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
    const browser = await launchEditorBrowser(browserType, context);
    context.after(async () => {
        await browser.close();
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() =>
        Editor.informationArchitecture.initialized &&
        document.getElementById("mapSidebarTabs")
    );
    await page.locator('label[for="tabMap"]').click();
    await page.getByRole("tab", { name: "Edit" }).click();

    await context.test("visible naming and shortcut metadata are accurate",
        async () => {
            const textureInput = page.locator(
                'input[name="map-edit-layer"][value="terrain"]'
            );
            assert.match(await textureInput.locator("xpath=..").innerText(),
                /Terrain/);
            assert.equal(await textureInput.getAttribute("aria-keyshortcuts"),
                "Shift+T");
            assert.equal(await page.locator(
                '[data-map-layer-controls="terrain"] legend'
            ).innerText(), "Terrain");
            assert.match(await page.locator(
                'input[name="texture-type"][value="surface"] + span'
            ).innerText(), /Textures/);
            assert.equal(await page.locator("#map").getAttribute("tabindex"),
                "0");
            assert.equal(await page.locator("#mapKeyboardShortcutHelp")
                .count(), 0);
            assert.equal(await page.locator("#mapKeyboardInstructions")
                .count(), 0);
            assert.equal(await page.locator("#map")
                .getAttribute("aria-describedby"), null);
            assert.equal(await page.locator(
                'input[name="map-edit-tool"][value="paint"]').count(), 0);
            assert.deepEqual((await page.locator(
                'input[name="surface-target"] + span').allTextContents())
                .map(text => text.trim()), ["Floor", "Wall", "Ceiling"]);
            assert.equal(await page.locator("[data-wall-face-controls]")
                .isVisible(), false);
            await page.evaluate(() => {
                Editor.mapEditing.terrain.target = "wall";
                Editor.setMapEditingTool("brush");
                Editor.updateSurfaceEditingControls();
            });
            assert.equal(await page.locator("[data-wall-face-controls]")
                .isVisible(), true);
            await page.evaluate(() => Editor.setMapEditingTool("eraser"));
            assert.equal(await page.locator("[data-wall-face-controls]")
                .isVisible(), false);
            await page.evaluate(() => Editor.setMapEditingTool("select"));
            assert.equal(await page.locator("[data-wall-face-controls]")
                .isVisible(), false);
        });

    await context.test("navigation and non-mutating shortcuts preserve state",
        async () => {
            await page.evaluate(() => {
                Editor.selectMapCell(5, 5);
                Editor.markWorldSaved();
            });
            await page.evaluate(() => document.activeElement?.blur());
            await page.keyboard.press("ArrowRight");
            await page.keyboard.press("ArrowDown");
            await page.keyboard.press("s");
            await page.keyboard.press("p");
            await page.keyboard.press("Shift+t");
            await page.keyboard.press("]");
            assert.deepEqual(await page.evaluate(() => ({
                selection: structuredClone(Editor.mapSelection),
                tool: Editor.mapEditing.tool,
                layer: Editor.mapEditing.layer,
                radius: Editor.mapEditing.brushSettings.radius,
                radiusControl: document.getElementById("mapBrushRadius").value,
                dirty: Editor.hasUnsavedWorldChanges(),
            })), {
                selection: { x: 6, y: 6, entityPlacementId: null },
                tool: "select", layer: "terrain", radius: 1,
                radiusControl: "1", dirty: false,
            });
        });

    await context.test("Terrain radius from UI matches preview and mutations",
        async () => {
            await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                map.setEntrance(2, 2, 0);
                for (const centerX of [10, 20]) {
                    for (let y = 3; y <= 7; y++) {
                        for (let x = centerX - 2; x <= centerX + 2; x++) {
                            map.setCell(x, y, "floor", {
                                floorTextureId: "dirt-1",
                            });
                        }
                    }
                }
                Editor.renderMap();
            });
            await page.locator(
                'input[name="map-edit-layer"][value="terrain"] + span').click();
            await page.locator(
                'input[name="map-edit-tool"][value="brush"] + span').click();
            await page.locator(
                'input[name="surface-target"][value="wall"] + span').click();
            await page.locator(
                'input[name="wall-face"][value="all"] + span').click();
            await page.locator(
                'input[name="map-brush-shape"][value="square"] + span').click();
            await page.locator("#surfaceTextureId").selectOption("stone-1");
            await page.locator("#mapBrushRadius").fill("2");
            assert.deepEqual(await page.evaluate(() => ({
                radius: Editor.mapEditing.brushSettings.radius,
                control: document.getElementById("mapBrushRadius").value,
                output: document.getElementById("mapBrushRadiusValue").value,
                context: Editor.createMapOperationContext(),
            })), {
                radius: 2,
                control: "2",
                output: "2",
                context: {
                    operation: "paint", layer: "terrain",
                    fullStrength: false,
                    brush: {
                        layer: "terrain",
                        value: {
                            target: "wall", textureId: "stone-1",
                            selectedTextureIds: ["stone-1"],
                            randomizeFlips: false,
                            randomizeRotation: false,
                            transform: { rotation: 0,
                                flipHorizontal: false,
                                flipVertical: false },
                            floorTextureId: "dirt-1", wallFace: "all",
                        },
                    },
                    terrain: { target: "wall", wallFace: "all",
                        selectedTextureIds: ["stone-1"], boundary: "matching" },
                },
            });

            const squareCenter = page.locator(
                '#map .cell[data-x="10"][data-y="5"]');
            await squareCenter.hover();
            assert.equal(await page.locator("#map .cell.brush-preview").count(),
                25);
            const squarePreview = await page.locator(
                "#map .cell.brush-preview").evaluateAll(cells => cells.map(
                cell => `${cell.dataset.x},${cell.dataset.y}`).sort());
            const squareFootprint = await page.evaluate(() =>
                Editor.getMapBrushFootprint(10, 5).map(coordinate =>
                    `${coordinate.x},${coordinate.y}`).sort());
            assert.deepEqual(squarePreview, squareFootprint);
            await page.evaluate(() => {
                const names = ["updateMapCellInspector",
                    "updateMapEntranceControls", "updateMapEntityInspector"];
                window.terrainPointerRefreshProbe = {
                    originals: Object.fromEntries(names.map(name =>
                        [name, Editor[name]])),
                    counts: Object.fromEntries(names.map(name => [name, 0])),
                };
                for (const name of names) {
                    Editor[name] = function (...args) {
                        window.terrainPointerRefreshProbe.counts[name]++;
                        return window.terrainPointerRefreshProbe
                            .originals[name].apply(Editor, args);
                    };
                }
            });
            await squareCenter.click();
            const pointerRefreshCounts = await page.evaluate(() => {
                const probe = window.terrainPointerRefreshProbe;
                Object.assign(Editor, probe.originals);
                delete window.terrainPointerRefreshProbe;
                return probe.counts;
            });
            assert.deepEqual(pointerRefreshCounts, {
                updateMapCellInspector: 1,
                updateMapEntranceControls: 1,
                updateMapEntityInspector: 0,
            });
            assert.equal(await page.evaluate(() =>
                Editor.getMapBrushFootprint(10, 5).filter(({ x, y }) =>
                    Editor.getCurrentMap().getCell(x, y).isWall).length), 25);
            assert.equal(await page.locator("#map .cell.brush-preview").count(),
                25);

            await page.locator("#surfaceTextureId").selectOption("moss-1");
            await page.locator('[data-surface-rotation="east"]').click();
            await squareCenter.click();
            assert.equal(await page.evaluate(() =>
                Editor.getMapBrushFootprint(10, 5).filter(({ x, y }) => {
                    const cell = Editor.getCurrentMap().getCell(x, y);
                    return Editor.wallFaces.every(face =>
                        cell.wallTextureIds[face] === "moss-1" &&
                        cell.wallTextureTransforms[face].rotation === 90);
                }).length), 25);

            await page.locator(
                'input[name="surface-target"][value="floor"] + span').click();
            await page.locator("#surfaceTextureId").selectOption("dirt-1");
            await squareCenter.click();
            assert.equal(await page.evaluate(() =>
                Editor.getMapBrushFootprint(10, 5).filter(({ x, y }) => {
                    const cell = Editor.getCurrentMap().getCell(x, y);
                    return cell.isWall && cell.floorTextureId === "dirt-1";
                }).length), 25);

            await page.locator(
                'input[name="surface-target"][value="ceiling"] + span').click();
            await page.locator("#surfaceTextureId").selectOption("white");
            await squareCenter.click();
            assert.equal(await page.evaluate(() =>
                Editor.getMapBrushFootprint(10, 5).filter(({ x, y }) =>
                    Editor.getCurrentMap().getCell(x, y).ceilingTextureId ===
                        "white").length), 25);
            await page.locator(
                'input[name="map-edit-tool"][value="eraser"] + span').click();
            await squareCenter.click();
            assert.equal(await page.evaluate(() =>
                Editor.getMapBrushFootprint(10, 5).filter(({ x, y }) =>
                    Editor.getCurrentMap().getCell(x, y).ceilingTextureId ===
                        null).length), 25);

            await page.locator(
                'input[name="surface-target"][value="wall"] + span').click();
            await page.locator(
                'input[name="map-edit-tool"][value="brush"] + span').click();
            await page.locator(
                'input[name="map-brush-shape"][value="circle"] + span').click();
            await page.locator("#surfaceTextureId").selectOption("stone-1");
            const circleCenter = page.locator(
                '#map .cell[data-x="20"][data-y="5"]');
            await circleCenter.hover();
            assert.equal(await page.locator("#map .cell.brush-preview").count(),
                21);
            await circleCenter.click();
            assert.equal(await page.evaluate(() =>
                Editor.getMapBrushFootprint(20, 5).filter(({ x, y }) =>
                    Editor.getCurrentMap().getCell(x, y).isWall).length), 21);
            await circleCenter.click({ button: "right" });
            assert.deepEqual(await page.evaluate(() => ({
                floors: Editor.getMapBrushFootprint(20, 5)
                    .filter(({ x, y }) =>
                        ! Editor.getCurrentMap().getCell(x, y).isWall).length,
                tool: Editor.mapEditing.tool,
            })), { floors: 21, tool: "brush" });
            await page.locator(
                'input[name="map-edit-tool"][value="eraser"] + span').click();
            assert.deepEqual(await page.evaluate(() => ({
                radius: Editor.mapEditing.brushSettings.radius,
                shape: Editor.mapEditing.brushSettings.shape,
                control: document.getElementById("mapBrushRadius").value,
            })), { radius: 2, shape: "circle", control: "2" });
            await circleCenter.click({ button: "right" });
            assert.deepEqual(await page.evaluate(() => ({
                walls: Editor.getMapBrushFootprint(20, 5)
                    .filter(({ x, y }) =>
                        Editor.getCurrentMap().getCell(x, y).isWall).length,
                tool: Editor.mapEditing.tool,
            })), { walls: 21, tool: "eraser" });
            await circleCenter.click();
            assert.equal(await page.evaluate(() =>
                Editor.getMapBrushFootprint(20, 5).filter(({ x, y }) =>
                    ! Editor.getCurrentMap().getCell(x, y).isWall).length), 21);

            await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                for (let y = 3; y <= 7; y++) {
                    for (let x = 12; x <= 18; x++) {
                        map.setCell(x, y, "floor", {
                            floorTextureId: "dirt-1",
                        });
                    }
                }
                Editor.renderMap();
            });
            await page.locator(
                'input[name="map-edit-tool"][value="brush"] + span').click();
            await page.locator(
                'input[name="map-brush-shape"][value="square"] + span').click();
            await page.locator("#surfaceTextureId").selectOption("stone-1");
            const dragStart = await page.locator(
                '#map .cell[data-x="14"][data-y="5"]').boundingBox();
            const dragEnd = await page.locator(
                '#map .cell[data-x="16"][data-y="5"]').boundingBox();
            await page.mouse.move(dragStart.x + dragStart.width / 2,
                dragStart.y + dragStart.height / 2);
            await page.mouse.down();
            await page.mouse.move(dragEnd.x + dragEnd.width / 2,
                dragEnd.y + dragEnd.height / 2, { steps: 2 });
            await page.mouse.up();
            assert.equal(await page.evaluate(() => {
                const expected = new Map();
                for (const centerX of [14, 15, 16]) {
                    for (const coordinate of
                        Editor.getMapBrushFootprint(centerX, 5)) {
                        expected.set(`${coordinate.x},${coordinate.y}`,
                            coordinate);
                    }
                }
                return [...expected.values()].filter(({ x, y }) =>
                    Editor.getCurrentMap().getCell(x, y).isWall).length;
            }), 35);

            await page.evaluate(() => {
                Editor.markWorldSaved();
                const names = ["updateMapCellInspector",
                    "updateMapEntranceControls", "updateMapEntityInspector"];
                window.terrainNoOpProbe = {
                    originals: Object.fromEntries(names.map(name =>
                        [name, Editor[name]])),
                    counts: Object.fromEntries(names.map(name => [name, 0])),
                };
                for (const name of names) {
                    Editor[name] = function (...args) {
                        window.terrainNoOpProbe.counts[name]++;
                        return window.terrainNoOpProbe.originals[name]
                            .apply(Editor, args);
                    };
                }
            });
            await page.mouse.move(dragStart.x + dragStart.width / 2,
                dragStart.y + dragStart.height / 2);
            await page.mouse.down();
            await page.mouse.move(dragEnd.x + dragEnd.width / 2,
                dragEnd.y + dragEnd.height / 2, { steps: 2 });
            await page.mouse.up();
            const noOpDrag = await page.evaluate(() => {
                const probe = window.terrainNoOpProbe;
                Object.assign(Editor, probe.originals);
                delete window.terrainNoOpProbe;
                return {
                    counts: probe.counts,
                    selection: [Editor.mapSelection.x,
                        Editor.mapSelection.y],
                    dirty: Editor.hasUnsavedWorldChanges(),
                };
            });
            assert.deepEqual(noOpDrag.selection, [16, 5]);
            assert.equal(noOpDrag.dirty, false);
            assert.equal(noOpDrag.counts.updateMapCellInspector,
                noOpDrag.counts.updateMapEntranceControls);
            assert.ok(noOpDrag.counts.updateMapCellInspector >= 2);
            assert.ok(noOpDrag.counts.updateMapCellInspector <= 3);
            assert.equal(noOpDrag.counts.updateMapEntityInspector, 0);

            await page.evaluate(() => {
                Editor.mapEditing.brushSettings.radius = 2;
                Editor.mapEditing.brushSettings.shape = "square";
                Editor.mapEditing.tool = "brush";
                Editor.mapEditing.layer = "terrain";
                Editor.mapEditing.terrain.target = "wall";
                Editor.setPrimaryMapBrush({
                    layer: "terrain",
                    value: {
                        target: "wall", textureId: "missing-texture",
                        wallFace: "all",
                        transform: { rotation: 0,
                            flipHorizontal: false, flipVertical: false },
                    },
                });
                Editor.markWorldSaved();
                const originals = {
                    announceMapEditingStatus:
                        Editor.announceMapEditingStatus,
                    queueTestPreviewWorldUpdate:
                        Editor.queueTestPreviewWorldUpdate,
                };
                window.invalidTerrainGestureProbe = {
                    originals,
                    warnings: 0,
                    previews: 0,
                };
                Editor.announceMapEditingStatus = function (...args) {
                    window.invalidTerrainGestureProbe.warnings++;
                    return originals.announceMapEditingStatus
                        .apply(Editor, args);
                };
                Editor.queueTestPreviewWorldUpdate = () => {
                    window.invalidTerrainGestureProbe.previews++;
                };
            });
            const invalidStart = await page.locator(
                '#map .cell[data-x="20"][data-y="5"]').boundingBox();
            const invalidEnd = await page.locator(
                '#map .cell[data-x="22"][data-y="5"]').boundingBox();
            await page.mouse.move(invalidStart.x + invalidStart.width / 2,
                invalidStart.y + invalidStart.height / 2);
            await page.mouse.down();
            await page.mouse.move(invalidEnd.x + invalidEnd.width / 2,
                invalidEnd.y + invalidEnd.height / 2, { steps: 2 });
            const activeInvalidGesture = await page.evaluate(() => ({
                position: document.getElementById("editorStatusPosition")
                    .textContent,
                dimensions: document.getElementById("editorStatusDimensions")
                    .value,
                message: document.getElementById("mapInteractionMode")
                    .textContent,
                warnings: window.invalidTerrainGestureProbe.warnings,
                previewCells: document.querySelectorAll(
                    "#map .cell.brush-preview").length,
            }));
            assert.deepEqual(activeInvalidGesture, {
                position: "(22, 5)",
                dimensions: "30 × 11",
                message: "Choose or import a valid wall texture first.",
                warnings: 1,
                previewCells: 25,
            });
            await page.mouse.move(1, 1);
            assert.deepEqual(await page.evaluate(() => ({
                position: document.getElementById("editorStatusPosition")
                    .textContent,
                message: document.getElementById("mapInteractionMode")
                    .textContent,
                warnings: window.invalidTerrainGestureProbe.warnings,
            })), {
                position: "\u00a0",
                message: "Choose or import a valid wall texture first.",
                warnings: 1,
            });
            await page.mouse.up();
            const invalidGesture = await page.evaluate(() => {
                const probe = window.invalidTerrainGestureProbe;
                Object.assign(Editor, probe.originals);
                delete window.invalidTerrainGestureProbe;
                return {
                    warnings: probe.warnings,
                    previews: probe.previews,
                    selection: [Editor.mapSelection.x,
                        Editor.mapSelection.y],
                    dirty: Editor.hasUnsavedWorldChanges(),
                    message: document.getElementById("mapInteractionMode")
                        .textContent,
                };
            });
            assert.deepEqual(invalidGesture, {
                warnings: 1,
                previews: 0,
                selection: [22, 5],
                dirty: false,
                message: "Choose or import a valid wall texture first.",
            });
            await page.evaluate(() => {
                Editor.mapEditing.terrain.textureIds.wall = "stone-1";
                Editor.setTerrainBrushFromControls();
            });
            await page.locator(
                '#map .cell[data-x="22"][data-y="5"]').click();
            assert.equal(await page.evaluate(() =>
                Editor.getCurrentMap().getCell(22, 5).isWall), true);

            await page.locator("#mapBrushRadius").fill("0");
            await page.locator(
                'input[name="map-brush-shape"][value="circle"] + span').click();
            await page.locator(
                'input[name="map-edit-tool"][value="brush"] + span').click();
            await page.locator(
                'input[name="surface-target"][value="wall"] + span').click();
        });

    await context.test("map status timers deduplicate and preserve newer text",
        async () => {
            const result = await page.evaluate(() => {
                const originalSetTimeout = window.setTimeout;
                const originalClearTimeout = window.clearTimeout;
                if (Editor.mapEditingStatus.clearTimer !== null) {
                    originalClearTimeout(Editor.mapEditingStatus.clearTimer);
                }
                const callbacks = new Map();
                const cleared = [];
                let nextTimer = 100;
                window.setTimeout = callback => {
                    const timer = ++nextTimer;
                    callbacks.set(timer, callback);
                    return timer;
                };
                window.clearTimeout = timer => cleared.push(timer);
                Editor.mapEditingStatus = {
                    message: null,
                    clearTimer: null,
                };
                const mode = document.getElementById("mapInteractionMode");
                try {
                    Editor.mapEditing.entrance.isSelecting = false;
                    Editor.updateMapEntranceControls();
                    Editor.markWorldSaved();
                    const first = Editor.announceMapEditingStatus("First");
                    const duplicate =
                        Editor.announceMapEditingStatus("First");
                    Editor.mapEditing.entrance.isSelecting = true;
                    Editor.updateMapEntranceControls();
                    const warningWhileSelecting = mode.textContent;
                    Editor.mapEditing.entrance.isSelecting = false;
                    Editor.updateMapEntranceControls();
                    const warningAfterCancel = mode.textContent;
                    const second = Editor.announceMapEditingStatus("Second");
                    callbacks.get(101)();
                    const afterObsoleteTimer = mode.textContent;
                    callbacks.get(102)();
                    const afterCurrentTimer = mode.textContent;

                    Editor.mapEditing.entrance.isSelecting = true;
                    Editor.updateMapEntranceControls();
                    const entranceBeforeWarning = mode.textContent;
                    const third = Editor.announceMapEditingStatus("Third");
                    const warningOverEntrance = mode.textContent;
                    callbacks.get(103)();
                    const entranceAfterWarning = mode.textContent;

                    const fourth = Editor.announceMapEditingStatus("Fourth");
                    Editor.mapEditing.entrance.isSelecting = false;
                    Editor.updateMapEntranceControls();
                    const warningAfterSecondCancel = mode.textContent;
                    callbacks.get(104)();
                    return {
                        first,
                        duplicate,
                        second,
                        third,
                        fourth,
                        scheduled: callbacks.size,
                        cleared,
                        warningWhileSelecting,
                        warningAfterCancel,
                        afterObsoleteTimer,
                        afterCurrentTimer,
                        entranceBeforeWarning,
                        warningOverEntrance,
                        entranceAfterWarning,
                        warningAfterSecondCancel,
                        afterCancelledWarning: mode.textContent,
                        dirty: Editor.hasUnsavedWorldChanges(),
                    };
                } finally {
                    window.setTimeout = originalSetTimeout;
                    window.clearTimeout = originalClearTimeout;
                    Editor.mapEditingStatus = {
                        message: null,
                        clearTimer: null,
                    };
                    Editor.mapEditing.entrance.isSelecting = false;
                    Editor.updateMapInteractionModeStatus();
                }
            });
            assert.deepEqual(result, {
                first: true,
                duplicate: false,
                second: true,
                third: true,
                fourth: true,
                scheduled: 4,
                cleared: [101],
                warningWhileSelecting: "First",
                warningAfterCancel: "First",
                afterObsoleteTimer: "Second",
                afterCurrentTimer: "",
                entranceBeforeWarning: "Entrance placement active. " +
                    "Select a floor cell or press Escape.",
                warningOverEntrance: "Third",
                entranceAfterWarning:"Entrance placement active. " +
                    "Select a floor cell or press Escape.",
                warningAfterSecondCancel: "Fourth",
                afterCancelledWarning: "",
                dirty: false,
            });
        });

    await context.test("mouse painting and dragging follow active selection",
        async () => {
            await page.evaluate(() => {
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("brush");
                Editor.mapEditing.brushSettings.radius = 0;
                Editor.mapEditing.brushSettings.strength = 1;
                Editor.mapEditing.terrain.target = "wall";
                Editor.setTerrainBrushFromControls();
                Editor.selectMapCell(4, 4);
            });
            const target = page.locator('#map .cell[data-x="12"][data-y="5"]');
            await target.click();
            assert.deepEqual(await page.evaluate(() => ({
                selected: [Editor.mapSelection.x, Editor.mapSelection.y],
                painted: Editor.getCurrentMap().getCell(12, 5).isWall,
            })), { selected: [12, 5], painted: true });

            const start = await page.locator(
                '#map .cell[data-x="13"][data-y="4"]'
            ).boundingBox();
            const end = await page.locator(
                '#map .cell[data-x="15"][data-y="4"]'
            ).boundingBox();
            await page.mouse.move(start.x + start.width / 2,
                start.y + start.height / 2);
            await page.mouse.down();
            await page.mouse.move(end.x + end.width / 2,
                end.y + end.height / 2, { steps: 2 });
            await page.mouse.up();
            assert.deepEqual(await page.evaluate(() => ({
                selected: [Editor.mapSelection.x, Editor.mapSelection.y],
                painted: [13, 14, 15].map(x =>
                    Editor.getCurrentMap().getCell(x, 4).isWall),
            })), { selected: [15, 4], painted: [true, true, true] });
        });

    await context.test("right-click temporarily inverts Brush and Eraser",
        async () => {
            await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("brush");
                Editor.mapEditing.brushSettings.radius = 0;
                Editor.mapEditing.terrain.target = "wall";
                Editor.setTerrainBrushFromControls();
                map.setCell(17, 7, "floor");
                map.setCell(18, 7, "wall");
                Editor.renderMap();
            });
            const first = page.locator(
                '#map .cell[data-x="17"][data-y="7"]'
            );
            const second = page.locator(
                '#map .cell[data-x="18"][data-y="7"]'
            );
            await first.click();
            await first.click({ button: "right" });
            await page.evaluate(() => Editor.setMapEditingTool("eraser"));
            await second.click();
            await second.click({ button: "right" });
            assert.deepEqual(await page.evaluate(() => ({
                first: Editor.getCurrentMap().getCell(17, 7).isWall,
                second: Editor.getCurrentMap().getCell(18, 7).isWall,
                tool: Editor.mapEditing.tool,
                layer: Editor.mapEditing.layer,
                primaryLayer: Editor.mapEditing.brushes.primary.layer,
            })), {
                first: false,
                second: true,
                tool: "eraser",
                layer: "terrain",
                primaryLayer: "terrain",
            });

            await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                for (const x of [20, 21, 22]) map.setCell(x, 9, "wall");
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("brush");
                Editor.mapEditing.brushSettings.radius = 0;
                Editor.renderMap();
            });
            const dragStart = await page.locator(
                '#map .cell[data-x="20"][data-y="9"]'
            ).boundingBox();
            const dragEnd = await page.locator(
                '#map .cell[data-x="22"][data-y="9"]'
            ).boundingBox();
            await page.mouse.move(
                dragStart.x + dragStart.width / 2,
                dragStart.y + dragStart.height / 2
            );
            await page.mouse.down({ button: "right" });
            await page.mouse.move(
                dragEnd.x + dragEnd.width / 2,
                dragEnd.y + dragEnd.height / 2,
                { steps: 2 }
            );
            await page.mouse.up({ button: "right" });
            assert.deepEqual(await page.evaluate(() =>
                [20, 21, 22].map(x =>
                    Editor.getCurrentMap().getCell(x, 9).isWall)
            ), [false, false, false]);

            await page.evaluate(() => {
                Editor.mapEditing.layer = "entities";
                Editor.mapEditing.entities.selectedDefinitionId = null;
                Editor.mapEditing.brushes.primary = {
                    layer: "terrain", value: {
                        target: "wall",
                        textureId: "stone-1", floorTextureId: "dirt-1",
                        transform: { rotation: 0, flipHorizontal: false,
                            flipVertical: false }, wallFace: "all",
                    },
                };
                Editor.setMapEditingTool("eraser");
                Editor.getCurrentMap().setCell(19, 8, "floor");
                Editor.renderMap();
            });
            await page.locator(
                '#map .cell[data-x="19"][data-y="8"]'
            ).click({ button: "right" });
            assert.deepEqual(await page.evaluate(() => ({
                wall: Editor.getCurrentMap().getCell(19, 8).isWall,
                placements: Editor.getCurrentMap()
                    .getEntityPlacementsAt(19, 8).length,
                layer: Editor.mapEditing.layer,
            })), { wall: false, placements: 0, layer: "entities" });
        });

    await context.test("Terrain Eraser removes ceilings without changing floors",
        async () => {
            await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                for (const x of [10, 11]) {
                    map.setCell(x, 8, "floor");
                    map.updateCell(x, 8, {
                        floorTextureId: "floor-stone",
                        ceilingTextureId: "ceiling-stone",
                    });
                }
                Editor.setMapEditingLayer("terrain");
                Editor.mapEditing.terrain.target = "ceiling";
                Editor.setTerrainBrushFromControls();
                Editor.setMapEditingTool("brush");
                Editor.mapEditing.brushSettings.radius = 1;
                Editor.mapEditing.brushSettings.shape = "square";
                Editor.renderMap();
                document.activeElement?.blur();
            });
            await page.keyboard.press("e");
            await page.locator(
                '#map .cell[data-x="10"][data-y="8"]'
            ).click();
            assert.deepEqual(await page.evaluate(() => ({
                floors: [10, 11].map(x =>
                    Editor.getCurrentMap().getCell(x, 8).floorTextureId),
                ceilings: [10, 11].map(x =>
                    Editor.getCurrentMap().getCell(x, 8).ceilingTextureId),
                tool: Editor.mapEditing.tool,
            })), {
                floors: ["floor-stone", "floor-stone"],
                ceilings: [null, null],
                tool: "eraser",
            });
        });

    await context.test("X synchronizes brush shape, preview, and tooltips",
        async () => {
            await page.evaluate(() => {
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("brush");
                Editor.mapEditing.brushSettings.radius = 2;
                Editor.setMapBrushShape("circle");
                Editor.selectMapCell(12, 6);
                Editor.updateMapBrushPreview(12, 6);
                Editor.markWorldSaved();
                document.activeElement?.blur();
            });
            const circleCount = await page.locator(
                "#map .cell.brush-preview"
            ).count();
            await page.keyboard.press("x");
            const squareState = await page.evaluate(() => ({
                shape: Editor.mapEditing.brushSettings.shape,
                checked: document.querySelector(
                    'input[name="map-brush-shape"]:checked'
                )?.value,
                dirty: Editor.hasUnsavedWorldChanges(),
            }));
            const squareCount = await page.locator(
                "#map .cell.brush-preview"
            ).count();
            assert.deepEqual(squareState, {
                shape: "square", checked: "square", dirty: false,
            });
            assert.ok(squareCount > circleCount);
            await page.evaluate(() => document.dispatchEvent(
                new KeyboardEvent("keydown", {
                    key: "x", repeat: true, bubbles: true,
                })
            ));
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.brushSettings.shape), "square");
            await page.keyboard.press("x");
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.brushSettings.shape), "circle");
            await page.evaluate(() => Editor.setMapEditingTool("select"));
            await page.keyboard.press("x");
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.brushSettings.shape), "circle");
            await page.evaluate(() => Editor.setMapEditingTool("brush"));
            await page.locator("#mapBrushRadius").focus();
            await page.keyboard.press("x");
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.brushSettings.shape), "circle");
            await page.getByRole("tab", { name: "Manage" }).click();
            await page.evaluate(() => document.activeElement?.blur());
            await page.keyboard.press("x");
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.brushSettings.shape), "circle");
            await page.getByRole("tab", { name: "Edit" }).click();
            for (const shape of ["circle", "square"]) {
                const input = page.locator(
                    `input[name="map-brush-shape"][value="${shape}"]`
                );
                assert.equal(await input.getAttribute("aria-keyshortcuts"),
                    "X");
                assert.match(await input.locator("xpath=..").getAttribute(
                    "data-tooltiphtml"
                ), /<kbd>X<\/kbd>/);
            }
        });

    await context.test("entity pointer painting preserves the created placement",
        async () => {
            await page.evaluate(() => {
                Editor.setMapEditingLayer("entities");
                Editor.setMapEditingTool("brush");
                Editor.setPrimaryMapBrush({
                    layer: "entities",
                    value: { placement: { definitionId: "keyboard_entity" } },
                });
            });
            await page.locator(
                '#map .cell[data-x="16"][data-y="5"]'
            ).click();
            const result = await page.evaluate(() => {
                const placements = Editor.getCurrentMap()
                    .getEntityPlacementsAt(16, 5);
                return {
                    count: placements.length,
                    selectedCell: [Editor.mapSelection.x,
                        Editor.mapSelection.y],
                    selectedPlacement: Editor.mapSelection.entityPlacementId,
                    createdPlacement: placements[0]?.id,
                };
            });
            assert.equal(result.count, 1);
            assert.deepEqual(result.selectedCell, [16, 5]);
            assert.equal(result.selectedPlacement, result.createdPlacement);
        });

    await context.test("held Space and Delete apply only on navigation steps",
        async () => {
            await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("brush");
                Editor.mapEditing.brushSettings.radius = 0;
                Editor.mapEditing.terrain.target = "wall";
                Editor.setTerrainBrushFromControls();
                for (let x = 5; x <= 9; x++) map.setCell(x, 3, "floor");
                Editor.selectMapCell(5, 3);
                document.activeElement?.blur();
            });
            await page.keyboard.down("Space");
            await page.keyboard.press("ArrowRight");
            await page.keyboard.press("ArrowRight");
            await page.keyboard.press("ArrowRight");
            await page.keyboard.up("Space");
            assert.deepEqual(await page.evaluate(() => ({
                walls: [5, 6, 7, 8, 9].map(x =>
                    Editor.getCurrentMap().getCell(x, 3).isWall),
                selected: [Editor.mapSelection.x, Editor.mapSelection.y],
            })), {
                walls: [true, true, true, true, false],
                selected: [8, 3],
            });
            await page.keyboard.press("ArrowRight");
            assert.equal(await page.evaluate(() =>
                Editor.getCurrentMap().getCell(9, 3).isWall), false);

            await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                for (let y = 3; y <= 5; y++) map.setCell(8, y, "wall");
                Editor.selectMapCell(8, 3);
            });
            await page.keyboard.down("Delete");
            await page.keyboard.press("ArrowDown");
            await page.keyboard.press("ArrowDown");
            await page.keyboard.up("Delete");
            assert.deepEqual(await page.evaluate(() => ({
                floors: [3, 4, 5].map(y =>
                    ! Editor.getCurrentMap().getCell(8, y).isWall),
                selected: [Editor.mapSelection.x, Editor.mapSelection.y],
                held: structuredClone(Editor.heldMapActions),
            })), {
                floors: [true, true, true], selected: [8, 5],
                held: { space: false, delete: false, regionDelete: false },
            });
        });

    await context.test("held actions stop at edges and on context loss",
        async () => {
            await page.evaluate(() => {
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("brush");
                Editor.mapEditing.brushSettings.radius = 0;
                Editor.mapEditing.terrain.target = "wall";
                Editor.setTerrainBrushFromControls();
                Editor.selectMapCell(1, 1);
                document.activeElement?.blur();
            });
            await page.keyboard.down("Space");
            await page.evaluate(() => window.dispatchEvent(new Event("blur")));
            await page.keyboard.press("ArrowRight");
            await page.keyboard.up("Space");
            assert.deepEqual(await page.evaluate(() => ({
                neighbor: Editor.getCurrentMap().getCell(2, 1).isWall,
                held: structuredClone(Editor.heldMapActions),
            })), { neighbor: false, held: {
                space: false, delete: false, regionDelete: false,
            } });

            await page.evaluate(() => {
                Editor.selectMapCell(Editor.getCurrentMap().width - 1, 1);
                Editor.getCurrentMap().setCell(
                    Editor.getCurrentMap().width - 1, 1, "wall"
                );
            });
            await page.keyboard.down("Delete");
            await page.keyboard.press("ArrowRight");
            await page.keyboard.up("Delete");
            assert.equal(await page.evaluate(() =>
                Editor.getCurrentMap().getCell(
                    Editor.getCurrentMap().width - 1, 1
                ).isWall
            ), true);
        });

    await context.test("Space applies once and Delete clears brush footprint",
        async () => {
            await page.evaluate(() => {
                Editor.setMapEditingLayer("terrain");
                Editor.mapEditing.terrain.target = "wall";
                Editor.setTerrainBrushFromControls();
                Editor.selectMapCell(6, 6);
                Editor.mapEditing.brushSettings.radius = 2;
                Editor.synchronizeMapEditingControls();
                Editor.markWorldSaved();
            });
            await page.locator("#map").focus();
            await page.keyboard.press("b");
            await page.keyboard.press("Space");
            assert.equal(await page.evaluate(() =>
                Editor.getCurrentMap().getCell(6, 6).isWall
            ), true);
            await page.keyboard.press("Delete");
            assert.deepEqual(await page.evaluate(() => ({
                center: Editor.getCurrentMap().getCell(6, 6).isWall,
                neighbor: Editor.getCurrentMap().getCell(7, 6).isWall,
            })), { center: false, neighbor: false });
        });

    await context.test("Delete applies the selected Terrain structural eraser",
        async () => {
            const result = await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                map.setCell(6, 6, "wall", {
                    floorTextureId: "stone-1",
                    wallTextureIds: {
                        north: "stone-1", east: "stone-1",
                        south: "stone-1", west: "stone-1",
                    },
                    fogDensity: 0.4,
                });
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("brush");
                Editor.mapEditing.brushSettings.radius = 0;
                Editor.mapEditing.terrain.target = "wall";
                Editor.mapEditing.terrain.textureIds.floor = "stone-1";
                Editor.selectMapCell(6, 6);
                Editor.deleteSelectedMapContent();
                const cell = map.getCell(6, 6);
                return {
                    wall: cell.isWall,
                    floor: cell.floorTextureId,
                    fogDensity: cell.fogDensity,
                };
            });
            assert.deepEqual(result, {
                wall: false,
                floor: "stone-1",
                fogDensity: 0.4,
            });
        });

    await context.test("a focused single cell moves only on its second drag",
        async () => {
            await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                map.updateCell(4, 8, { floorTextureId: "moss-1" });
                map.updateCell(5, 8, { floorTextureId: "dirt-1" });
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("select");
                Editor.mapSelectionContentsScope = "current";
                Editor.clearMapRegionSelection();
                Editor.clearMapEditHistory();
                Editor.selectMapCell(3, 8);
                Editor.renderMap();
            });
            const source = page.locator(
                '#map .cell[data-x="4"][data-y="8"]');
            const destination = page.locator(
                '#map .cell[data-x="5"][data-y="8"]');
            await source.click();
            assert.equal(await page.evaluate(() =>
                Editor.mapRegionSelection.count), 0);
            const startBox = await source.boundingBox();
            const endBox = await destination.boundingBox();
            await page.mouse.move(startBox.x + startBox.width / 2,
                startBox.y + startBox.height / 2);
            await page.mouse.down();
            await page.mouse.move(endBox.x + endBox.width / 2,
                endBox.y + endBox.height / 2);
            await page.mouse.up();
            assert.deepEqual(await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                return {
                    source: map.getCell(4, 8).floorTextureId,
                    destination: map.getCell(5, 8).floorTextureId,
                    history: Editor.mapEditHistory.undo.length,
                    region: Editor.mapRegionSelection.count,
                    focus: [Editor.mapSelection.x, Editor.mapSelection.y],
                };
            }), { source: "dirt-1", destination: "moss-1", history: 1,
                region: 1, focus: [5, 8] });
            assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
            assert.deepEqual(await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                return [map.getCell(4, 8).floorTextureId,
                    map.getCell(5, 8).floorTextureId];
            }), ["moss-1", "dirt-1"]);
        });

    await context.test("Delete removes one explicitly selected stacked entity without a region",
        async () => {
            const result = await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                for (const id of ["keyboard_entity", "first", "second",
                    "other"]) {
                    World.setEntityDefinition({ id, name: id, scripts: {} });
                }
                const first = map.addEntityPlacement("first", 6, 6);
                const second = map.addEntityPlacement("second", 6, 6);
                const other = map.addEntityPlacement("other", 7, 6);
                Editor.setMapEditingLayer("entities");
                Editor.setMapEditingTool("select");
                Editor.mapEditing.brushSettings.radius = 3;
                Editor.clearMapRegionSelection();
                Editor.mapSelection = {
                    x: 6, y: 6, entityPlacementId: first.id,
                };
                const deleted = Editor.deleteSelectedMapContent();
                const result = {
                    deleted,
                    remaining: map.getEntityPlacementsAt(6, 6)
                        .map(placement => placement.id),
                    selected: Editor.mapSelection.entityPlacementId,
                    second: second.id,
                    other: map.getEntityPlacementsAt(7, 6)
                        .map(placement => placement.id),
                    otherId: other.id,
                };
                Editor.clearMapRegionSelection();
                return result;
            });
            assert.equal(result.deleted, true);
            assert.deepEqual(result.remaining, [result.second]);
            assert.equal(result.selected, result.second);
            assert.deepEqual(result.other, [result.otherId]);
        });

    await context.test("Delete removes every entity in the exact selected region",
        async () => {
            const before = await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                for (const placement of [...map.entityPlacements]) {
                    map.removeEntityPlacement(placement.id);
                }
                for (const id of ["region_a", "region_b", "region_hole",
                    "region_outside"]) {
                    World.setEntityDefinition({ id, name: id, scripts: {} });
                }
                const first = map.addEntityPlacement("region_a", 6, 6, {
                    id: "region_first",
                });
                const stacked = map.addEntityPlacement("region_b", 6, 6, {
                    id: "region_stacked",
                });
                const disconnected = map.addEntityPlacement(
                    "region_a", 8, 6, { id: "region_disconnected" });
                map.addEntityPlacement("region_hole", 7, 6, {
                    id: "region_hole_placement",
                });
                map.addEntityPlacement("region_outside", 9, 6, {
                    id: "region_outside_placement",
                });
                Editor.setMapEditingLayer("entities");
                Editor.setMapEditingTool("select");
                Editor.clearMapEditHistory();
                Editor.clearMapRegionSelection();
                Editor.applyCoordinatesToMapRegionSelection([
                    { x: 6, y: 6 }, { x: 8, y: 6 },
                ]);
                Editor.mapSelection = {
                    x: 6, y: 6, entityPlacementId: first.id,
                };
                return {
                    ids: [first.id, stacked.id, disconnected.id],
                    serialized: map.toData().entityPlacements,
                };
            });
            assert.equal(await page.evaluate(() =>
                Editor.deleteSelectedMapContent()), true);
            assert.deepEqual(await page.evaluate(() => ({
                remaining: Editor.getCurrentMap().entityPlacements.map(
                    placement => placement.id),
                history: Editor.mapEditHistory.undo.length,
                kind: Editor.mapEditHistory.undo[0].kind,
                selectionCount: Editor.mapRegionSelection.count,
                selectedPlacement: Editor.mapSelection.entityPlacementId,
            })), {
                remaining: ["region_hole_placement", "region_outside_placement"],
                history: 1,
                kind: "entity-region-delete",
                selectionCount: 2,
                selectedPlacement: null,
            });
            assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
            assert.deepEqual(await page.evaluate(() =>
                Editor.getCurrentMap().toData().entityPlacements),
            before.serialized);
            assert.equal(await page.evaluate(() => Editor.redoMapEdit()), true);
            assert.deepEqual(await page.evaluate(() =>
                Editor.getCurrentMap().entityPlacements.map(
                    placement => placement.id)),
            ["region_hole_placement", "region_outside_placement"]);
            assert.equal(await page.evaluate(() => {
                Editor.clearMapEditHistory();
                Editor.clearMapRegionSelection();
                Editor.applyCoordinatesToMapRegionSelection([
                    { x: 1, y: 1 },
                ]);
                const changed = Editor.deleteSelectedMapContent();
                return changed === false &&
                    Editor.mapEditHistory.undo.length === 0;
            }), true);
        });

    await context.test("entity clicks, stacked selection, drag, and removal use one placement",
        async () => {
            const ids = await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                const first = map.addEntityPlacement("first", 10, 6, {
                    properties: { note: "keep" },
                    partyConfigurationId: null,
                });
                const second = map.addEntityPlacement("second", 10, 6);
                Editor.setMapEditingLayer("entities");
                Editor.setMapEditingTool("select");
                Editor.clearMapRegionSelection();
                Editor.clearMapEditHistory();
                Editor.renderMap();
                return { first: first.id, second: second.id };
            });
            const preview = page.locator(
                '#map .cell[data-x="10"][data-y="6"] ' +
                ".entity-placement-preview");
            await page.locator("#map").focus();
            await page.keyboard.press("Shift+F10");
            assert.equal(await page.locator("#mapSelectionContextMenu")
                .isVisible(), true);
            await page.keyboard.press("Escape");
            assert.equal(await page.locator("#mapSelectionContextMenu")
                .isHidden(), true);
            assert.equal(await preview.getAttribute("data-placement-id"),
                ids.second);
            const initialStart = await preview.boundingBox();
            const rectangleEnd = await page.locator(
                '#map .cell[data-x="12"][data-y="7"]').boundingBox();
            await page.mouse.move(initialStart.x + initialStart.width / 2,
                initialStart.y + initialStart.height / 2);
            await page.mouse.down();
            await page.mouse.move(rectangleEnd.x + rectangleEnd.width / 2,
                rectangleEnd.y + rectangleEnd.height / 2);
            await page.mouse.up();
            assert.deepEqual(await page.evaluate(id => {
                const placement = Editor.getCurrentMap()
                    .getEntityPlacement(id);
                return {
                    position: [placement.x, placement.y],
                    regionCount: Editor.mapRegionSelection.count,
                    history: Editor.mapEditHistory.undo.length,
                };
            }, ids.second), {
                position: [10, 6], regionCount: 6, history: 0,
            });
            await page.evaluate(() => Editor.clearMapRegionSelection());
            await preview.click();
            assert.equal(await page.evaluate(() =>
                Editor.mapSelection.entityPlacementId), ids.second);
            assert.equal(await preview.evaluate(element =>
                element.classList.contains("selected-placement")), true);
            assert.equal(await page.locator(
                '#map .cell[data-x="12"][data-y="7"]')
                .evaluate(element => element.classList.contains(
                    "focused-cell") || element.classList.contains("selected")),
            false);

            await page.locator("#mapEntityPlacement").selectOption(ids.first);
            assert.equal(await preview.getAttribute("data-placement-id"),
                ids.first);
            const start = await preview.boundingBox();
            const destination = await page.locator(
                '#map .cell[data-x="11"][data-y="6"]').boundingBox();
            await page.mouse.move(start.x + start.width / 2,
                start.y + start.height / 2);
            await page.mouse.down();
            await page.mouse.move(destination.x + destination.width / 2,
                destination.y + destination.height / 2);
            await page.mouse.up();
            assert.deepEqual(await page.evaluate(id => {
                const placement = Editor.getCurrentMap()
                    .getEntityPlacement(id);
                return { x: placement.x, y: placement.y,
                    note: placement.properties.note,
                    partyConfigurationId: placement.partyConfigurationId,
                    history: Editor.mapEditHistory.undo.length };
            }, ids.first), { x: 11, y: 6, note: "keep",
                partyConfigurationId: null, history: 1 });
            assert.deepEqual(await page.evaluate(id => {
                const source = document.querySelector(
                    '#map .cell[data-x="10"][data-y="6"]');
                const destination = document.querySelector(
                    '#map .cell[data-x="11"][data-y="6"]');
                return {
                    sourceFocused: source.classList.contains("focused-cell") ||
                        source.classList.contains("selected"),
                    destinationFocused: destination.classList.contains(
                        "focused-cell"),
                    selectedPlacement: destination.querySelector(
                        `.entity-placement-preview[data-placement-id="${id}"]`
                    )?.classList.contains("selected-placement") ?? false,
                };
            }, ids.first), {
                sourceFocused: false,
                destinationFocused: false,
                selectedPlacement: true,
            });
            assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
            assert.deepEqual(await page.evaluate(id => {
                const placement = Editor.getCurrentMap()
                    .getEntityPlacement(id);
                return { x: placement.x, y: placement.y };
            }, ids.first), { x: 10, y: 6 });
            assert.equal(await page.evaluate(() => Editor.redoMapEdit()), true);
            assert.deepEqual(await page.evaluate(id => {
                const placement = Editor.getCurrentMap()
                    .getEntityPlacement(id);
                const source = document.querySelector(
                    '#map .cell[data-x="10"][data-y="6"]');
                return { x: placement.x, y: placement.y,
                    sourceFocused: source.classList.contains("focused-cell") ||
                        source.classList.contains("selected") };
            }, ids.first), { x: 11, y: 6, sourceFocused: false });

            const moved = page.locator(
                '#map .cell[data-x="11"][data-y="6"] ' +
                ".entity-placement-preview");
            const movedBox = await moved.boundingBox();
            const mapBox = await page.locator("#map").boundingBox();
            await page.mouse.move(movedBox.x + movedBox.width / 2,
                movedBox.y + movedBox.height / 2);
            await page.mouse.down();
            await page.mouse.move(mapBox.x - 5, mapBox.y - 5);
            await page.mouse.up();
            assert.deepEqual(await page.evaluate(id => {
                const placement = Editor.getCurrentMap()
                    .getEntityPlacement(id);
                return { x: placement.x, history:
                    Editor.mapEditHistory.undo.length };
            }, ids.first), { x: 11, history: 1 });

            await page.locator("#mapEntityName").focus();
            await page.keyboard.press("Backspace");
            assert.ok(await page.evaluate(id => Boolean(
                Editor.getCurrentMap().getEntityPlacement(id)), ids.first));
            await page.locator("#map").focus();
            await page.keyboard.press("Backspace");
            assert.equal(await page.evaluate(id => Boolean(
                Editor.getCurrentMap().getEntityPlacement(id)), ids.first),
            false);
            const keyboardUndo = await page.evaluate(() => ({
                undone: Editor.undoMapEdit(),
                labels: Editor.mapEditHistory.undo.map(item => item.label),
                redo: Editor.mapEditHistory.redo.map(item => item.label),
                status: document.getElementById("mapInteractionMode")
                    .textContent,
            }));
            assert.equal(keyboardUndo.undone, true,
                JSON.stringify(keyboardUndo));
            assert.ok(await page.evaluate(id => Boolean(
                Editor.getCurrentMap().getEntityPlacement(id)), ids.first));
            await page.locator("#removeMapEntity").click();
            assert.equal(await page.evaluate(id => Boolean(
                Editor.getCurrentMap().getEntityPlacement(id)), ids.first),
            false);
            assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
            assert.ok(await page.evaluate(id => Boolean(
                Editor.getCurrentMap().getEntityPlacement(id)), ids.first));
        });

    await context.test("Delete resets environmental brush footprints",
        async () => {
            const result = await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                const target = { x: 8, y: 6 };
                const neighbor = { x: 9, y: 6 };
                const environment = {
                    ambientLight: { r: 0.2, g: 0.4, b: 0.6 },
                    fogDensity: 0.75,
                    atmosphericParticles: { density: 0.8 },
                };
                map.updateCell(target.x, target.y, environment);
                map.updateCell(neighbor.x, neighbor.y, environment);
                Editor.selectMapCell(target.x, target.y);
                Editor.mapEditing.brushSettings.radius = 3;
                for (const layer of ["lighting", "fog", "particles"]) {
                    Editor.setMapEditingLayer(layer);
                    Editor.deleteSelectedMapContent();
                }
                const targetCell = map.getCell(target.x, target.y);
                const neighborCell = map.getCell(neighbor.x, neighbor.y);
                Editor.markWorldSaved();
                const noOp = Editor.deleteSelectedMapContent();
                return {
                    target: {
                        light: structuredClone(targetCell.ambientLight),
                        fog: targetCell.fogDensity,
                        particles: targetCell.atmosphericParticles.density,
                    },
                    neighbor: {
                        light: structuredClone(neighborCell.ambientLight),
                        fog: neighborCell.fogDensity,
                        particles: neighborCell.atmosphericParticles.density,
                    },
                    noOp,
                    dirtyAfterNoOp: Editor.hasUnsavedWorldChanges(),
                };
            });
            assert.deepEqual(result, {
                target: {
                    light: { r: 0, g: 0, b: 0 },
                    fog: 0, particles: 0,
                },
                neighbor: {
                    light: { r: 0, g: 0, b: 0 },
                    fog: 0, particles: 0,
                },
                noOp: false,
                dirtyAfterNoOp: false,
            });
        });

    await context.test("Select plus Space matches an ordinary Select click",
        async () => {
            await page.evaluate(() => {
                Editor.clearHeldMapActions();
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("select");
                Editor.clearMapEditHistory();
                Editor.applyCoordinatesToMapRegionSelection([
                    { x: 9, y: 6 }, { x: 12, y: 6 },
                ]);
                Editor.selectMapCell(10, 6);
            });
            await page.locator("#map").focus();
            await page.keyboard.press("ArrowRight");
            assert.deepEqual(await page.evaluate(() => ({
                cursor: [Editor.mapSelection.x, Editor.mapSelection.y],
                selected: Editor.mapRegionSelection.count,
            })), { cursor: [11, 6], selected: 2 });
            await page.keyboard.press("Space");
            assert.deepEqual(await page.evaluate(() => ({
                cursor: [Editor.mapSelection.x, Editor.mapSelection.y],
                selected: Editor.mapRegionSelection.count,
                history: Editor.mapEditHistory.undo.length,
                held: structuredClone(Editor.heldMapActions),
            })), {
                cursor: [11, 6], selected: 0, history: 0,
                held: { space: false, delete: false, regionDelete: false },
            });
        });

    await context.test("keyboard cursor scrolls into the map viewport",
        async () => {
            await page.evaluate(() => {
                const map = document.getElementById("map");
                map.style.setProperty("--map-cell-size", "80px");
                Editor.selectMapCell(20, 5);
            });
            await page.locator("#map").focus();
            await page.keyboard.press("ArrowRight");
            const visibility = await page.evaluate(() => {
                const pane = document.querySelector(".map-section .left.pane");
                const cell = document.querySelector(
                    '#map .cell[data-x="21"][data-y="5"]'
                );
                const paneRect = pane.getBoundingClientRect();
                const cellRect = cell.getBoundingClientRect();
                return {
                    scrolled: pane.scrollLeft > 0,
                    visible: cellRect.left >= paneRect.left &&
                        cellRect.right <= paneRect.right,
                };
            });
            assert.deepEqual(visibility, { scrolled: true, visible: true });
            await page.evaluate(() => Editor.resizeMap());
        });

    await context.test("workspace tabs wrap within the sidebar above scrolling panels",
        async () => {
            const originalViewport = page.viewportSize();
            try {
                for (const { width, height, paneWidth, wrapped } of [
                    { width: 1440, height: 1000, wrapped: false },
                    { width: 1024, height: 768 },
                    { width: 1440, height: 1000, paneWidth: "18rem", wrapped: true },
                    { width: 1024, height: 768, paneWidth: "240px", wrapped: true },
                    { width: 800, height: 768, paneWidth: "240px", wrapped: true },
                ]) {
                    await page.setViewportSize({ width, height });
                    await page.evaluate(paneWidth => {
                        const layout = document.getElementById("editorLayout");
                        if (paneWidth) {
                            layout.style.setProperty("--right-pane-width", paneWidth);
                        } else {
                            layout.style.removeProperty("--right-pane-width");
                        }
                    }, paneWidth);
                    for (const name of ["Edit", "Manage", "Properties", "Scripts"]) {
                        await page.getByRole("tab", { name, exact: true }).click();
                        const layout = await page.evaluate(() => {
                            const strip = document.getElementById("mapSidebarTabs");
                            const stripRect = strip.getBoundingClientRect();
                            const pane = strip.closest(".pane");
                            const paneRect = pane.getBoundingClientRect();
                            const tabs = [...document.querySelectorAll(
                                "[data-map-sidebar-tab]"
                            )].map(tab => ({
                                name: tab.textContent.trim(),
                                top: Math.round(tab.getBoundingClientRect().top),
                                height: tab.getBoundingClientRect().height,
                                visible: tab.getBoundingClientRect().left >=
                                    stripRect.left - 1 &&
                                    tab.getBoundingClientRect().right <=
                                    stripRect.right + 1 &&
                                    tab.scrollWidth <= tab.clientWidth + 1,
                                selected: tab.getAttribute("aria-selected"),
                                tabIndex: tab.tabIndex,
                            }));
                            const panels = [...document.querySelectorAll(
                                "[data-map-sidebar-panel]"
                            )].map(panel => ({
                                name: panel.dataset.mapSidebarPanel,
                                hidden: panel.hidden,
                                top: panel.getBoundingClientRect().top,
                                height: panel.getBoundingClientRect().height,
                            }));
                            const panel = pane.querySelector(
                                "[data-map-sidebar-panel]:not([hidden])");
                            panel.scrollTop = panel.scrollHeight;
                            const scrolled = panel.scrollTop > 0;
                            const scrollable = panel.scrollHeight > panel.clientHeight + 1;
                            const stripAfterScroll = strip.getBoundingClientRect();
                            panel.scrollTop = 0;
                            return {
                                tabs, panels,
                                stripBottom: stripRect.bottom,
                                insidePane: stripRect.left >= paneRect.left - 1 &&
                                    stripRect.right <= paneRect.right + 1,
                                noStripScrolling: strip.scrollWidth <= strip.clientWidth + 1 &&
                                    strip.scrollHeight <= strip.clientHeight + 1,
                                noPageScrolling: document.documentElement.scrollWidth <=
                                    document.documentElement.clientWidth + 1,
                                scrollable, scrolled,
                                tabsStayVisible: stripAfterScroll.top === stripRect.top &&
                                    stripAfterScroll.bottom <= paneRect.bottom + 1,
                            };
                        });
                        assert.equal(layout.tabs.every(tab =>
                            tab.height >= 40 && tab.visible), true);
                        assert.equal(layout.tabs.find(tab => tab.name === name)
                            .selected, "true");
                        assert.deepEqual(layout.tabs.filter(tab => tab.tabIndex === 0)
                            .map(tab => tab.name), [name]);
                        assert.equal(layout.panels.filter(panel => panel.height > 0)
                            .length, 1);
                        assert.equal(layout.panels.filter(panel => ! panel.hidden)
                            .length, 1);
                        const panel = layout.panels.find(panel => ! panel.hidden);
                        assert.ok(panel.top >= layout.stripBottom - 1,
                            `${width}px viewport / ${paneWidth ?? "default"} pane: panel overlaps tabs`);
                        assert.ok(panel.height > 100);
                        assert.equal(layout.insidePane, true);
                        assert.equal(layout.noStripScrolling, true);
                        assert.equal(layout.noPageScrolling, true);
                        assert.equal(layout.tabsStayVisible, true);
                        if (layout.scrollable) assert.equal(layout.scrolled, true);
                        if (wrapped !== undefined) {
                            assert.equal(new Set(layout.tabs.map(tab => tab.top)).size > 1,
                                wrapped);
                        }
                    }
                }

                // The last layout wraps: arrows still follow DOM order across rows.
                await page.getByRole("tab", { name: "Edit", exact: true }).click();
                await page.keyboard.press("Tab");
                assert.equal(await page.locator("#mapSidebarTabs").evaluate(strip =>
                    strip.contains(document.activeElement)), false);
                await page.keyboard.press("Shift+Tab");
                for (const [key, name] of [
                    ["ArrowRight", "Manage"], ["ArrowRight", "Properties"],
                    ["ArrowRight", "Scripts"], ["ArrowRight", "Edit"],
                    ["ArrowLeft", "Scripts"], ["Home", "Edit"],
                    ["End", "Scripts"], ["ArrowLeft", "Properties"],
                    ["ArrowLeft", "Manage"],
                ]) {
                    await page.keyboard.press(key);
                    const tab = page.getByRole("tab", { name, exact: true });
                    assert.equal(await tab.getAttribute("aria-selected"), "true");
                    assert.equal(await tab.evaluate(button =>
                        button === document.activeElement &&
                        button.matches(":focus-visible") &&
                        getComputedStyle(button).outlineStyle !== "none"), true);
                    const panelId = await tab.getAttribute("aria-controls");
                    assert.equal(await page.locator(`#${panelId}`).isVisible(), true);
                }

                await page.getByRole("tab", { name: "Edit", exact: true }).click();
                await page.evaluate(() => {
                    Editor.mapEditing.entrance.isSelecting = true;
                    Editor.heldMapActions.space = true;
                });
                await page.getByRole("tab", { name: "Manage", exact: true }).click();
                assert.equal(await page.evaluate(() =>
                    Editor.mapEditing.entrance.isSelecting ||
                    Object.values(Editor.heldMapActions).some(Boolean)), false);
            } finally {
                await page.getByRole("tab", { name: "Edit", exact: true }).click();
                await page.evaluate(() => document.getElementById("editorLayout")
                    .style.removeProperty("--right-pane-width"));
                await page.setViewportSize(originalViewport);
            }
        });

    await context.test("Change Map options remain stable between refreshes",
        async () => {
            const model = await page.evaluate(() => {
                const current = Editor.getCurrentMap();
                const second = World.createMap(
                    current.regionId, "Keyboard Switch Target", 11, 11
                );
                Editor.selectMap(current.id);
                Editor.updateInformationArchitecture(true);
                const select = document.getElementById("mapQuickSwitch");
                window.mapQuickSwitchFirstOption = select.options[0];
                window.mapQuickSwitchMutationCount = 0;
                window.mapQuickSwitchObserver = new MutationObserver(records => {
                    window.mapQuickSwitchMutationCount += records.length;
                });
                window.mapQuickSwitchObserver.observe(select, {
                    childList: true, subtree: true,
                });
                for (let index = 0; index < 5; index++) {
                    Editor.updateInformationArchitecture();
                }
                return { current: current.id, second: second.id };
            });
            await page.waitForTimeout(150);
            assert.deepEqual(await page.evaluate(() => ({
                sameOption: document.getElementById("mapQuickSwitch")
                    .options[0] === window.mapQuickSwitchFirstOption,
                mutations: window.mapQuickSwitchMutationCount,
            })), { sameOption: true, mutations: 0 });

            const switcher = page.locator("#mapQuickSwitch");
            await switcher.focus();
            await page.keyboard.press("ArrowDown");
            await page.waitForTimeout(100);
            assert.equal(await page.evaluate(() => Editor.currentMapId),
                model.second);
            assert.notEqual(await page.evaluate(() => Editor.mapEditing.tool),
                "eyedropper");

            const replaced = await page.evaluate(id => {
                const before = document.getElementById("mapQuickSwitch")
                    .options[0];
                World.getMap(id).name = "Renamed Keyboard Map";
                Editor.updateInformationArchitecture(true);
                return document.getElementById("mapQuickSwitch").options[0] !==
                    before;
            }, model.current);
            assert.equal(replaced, true);
            await page.evaluate(() => window.mapQuickSwitchObserver.disconnect());
        });

    await context.test("top-level navigation labels keep stable widths",
        async () => {
            const labels = page.locator("header nav .tab");
            const baseline = await labels.evaluateAll(elements =>
                elements.map(element => element.getBoundingClientRect().width)
            );
            for (const id of [
                "tabWorld", "tabImages", "tabDefinitions", "tabMap",
                "tabTest", "tabSettings",
            ]) {
                await page.locator(`label[for="${id}"]`).click();
                assert.deepEqual(await labels.evaluateAll(elements =>
                    elements.map(element => element.getBoundingClientRect().width)
                ), baseline);
            }
            await page.locator('label[for="tabMap"]').click();
            await page.getByRole("tab", { name: "Edit", exact: true }).click();
        });

    await context.test("tooltips work by focus, group independently, and dismiss",
        async () => {
            const brush = page.locator(
                'input[name="map-edit-tool"][value="brush"]'
            );
            await brush.focus();
            await page.waitForTimeout(750);
            const tooltip = page.getByRole("tooltip");
            assert.equal(await tooltip.count(), 1);
            assert.match(await tooltip.innerText(), /Brush.*B/s);
            assert.equal(await brush.locator("xpath=..").getAttribute(
                "data-tooltipgroupid"), "mapEditingTools");
            assert.equal(await page.locator(
                'input[name="map-edit-layer"][value="terrain"]'
            ).locator("xpath=..").getAttribute("data-tooltipgroupid"),
            "mapEditingLayers");
            await page.keyboard.press("Escape");
            await page.waitForTimeout(250);
            assert.equal(await tooltip.count(), 0);
        });

    await context.test("shared tooltip mouse and active-state behavior remains",
        async () => {
            await page.evaluate(() => {
                const button = document.createElement("button");
                button.id = "sharedTooltipProbe";
                button.textContent = "Probe";
                button.dataset.tooltiphtml = "Shared tooltip";
                button.dataset.tooltipgroupid = "sharedTooltipProbeGroup";
                document.body.append(button);
                Tooltip.groupSettings.sharedTooltipProbeGroup = {
                    delayMs: 0, hideAfterInteraction: true,
                };
                Tooltip.initialize(button);
            });
            const probe = page.locator("#sharedTooltipProbe");
            await probe.hover();
            await page.waitForTimeout(250);
            assert.match(await page.getByRole("tooltip").innerText(),
                /Shared tooltip/);
            await probe.click();
            await page.waitForTimeout(250);
            assert.equal(await page.getByRole("tooltip").count(), 0);
            await page.evaluate(() => {
                const probe = document.getElementById("sharedTooltipProbe");
                probe.classList.add("ui-active");
            });
            await page.waitForTimeout(250);
            assert.equal(await page.getByRole("tooltip").count(), 1);
            await page.evaluate(() => {
                const probe = document.getElementById("sharedTooltipProbe");
                probe.classList.remove("ui-active");
                probe.blur();
            });
            await page.mouse.move(0, 0);
            await page.waitForTimeout(250);
            assert.equal(await page.getByRole("tooltip").count(), 0);
        });

    await context.test("controls retain keys and neutral workspaces accept mnemonics",
        async () => {
            await page.evaluate(() => Editor.setMapEditingTool("select"));
            await page.locator("#mapQuickSwitch").focus();
            await page.keyboard.press("b");
            assert.equal(await page.evaluate(() => Editor.mapEditing.tool),
                "select");
            await page.getByRole("tab", { name: "Manage" }).click();
            await page.evaluate(() => document.activeElement?.blur());
            await page.keyboard.press("b");
            assert.deepEqual(await page.evaluate(() => ({
                tool: Editor.mapEditing.tool,
                workspace: Editor.mapSidebarTab,
            })), { tool: "brush", workspace: "edit" });
        });

    await context.test("held mixed Brush keeps its palette and one history action", async () => {
        await page.evaluate(() => {
            const map = Editor.createNewMap(Editor.currentRegionId, "Keyboard mixture", 7, 7);
            for (const x of [2, 3, 4]) map.updateCell(x, 2, { floorTextureId: "dirt-1" });
            Editor.selectMap(map.id);
            Editor.clearMapRegionSelection();
            Editor.setMapEditingLayer("terrain");
            Editor.mapEditing.terrain.target = "floor";
            Editor.mapEditing.brushSettings.radius = 0;
            Editor.setTerrainTexturePalette("floor", ["moss-1", "white", "stone-1"]);
            Editor.setTerrainBrushFromControls();
            Editor.setMapEditingTool("brush");
            Editor.selectMapCell(2, 2);
            Editor.clearMapEditHistory();
        });
        await page.locator("#map").focus();
        await page.keyboard.down("Space");
        await page.keyboard.press("ArrowRight");
        await page.evaluate(() => {
            Editor.setTerrainTexturePalette("floor", ["dirt-1"]);
            Editor.setTerrainBrushFromControls();
        });
        await page.keyboard.press("ArrowRight");
        await page.keyboard.press("ArrowLeft");
        await page.keyboard.up("Space");
        const result = await page.evaluate(() => {
            const map = Editor.getCurrentMap();
            const values = [2, 3, 4].map(x => map.getCell(x, 2).floorTextureId);
            const history = Editor.mapEditHistory.undo.length;
            const count = Editor.mapEditHistory.undo[0].before.length;
            Editor.undoMapEdit();
            const restored = [2, 3, 4].map(x => map.getCell(x, 2).floorTextureId);
            Editor.redoMapEdit();
            return { values, history, count, restored,
                redone: [2, 3, 4].map(x => map.getCell(x, 2).floorTextureId) };
        });
        assert.equal(result.history, 1);
        assert.equal(result.count, 3);
        assert.equal(result.values.every(id => ["moss-1", "white", "stone-1"].includes(id)), true);
        assert.notEqual(result.values[0], result.values[1]);
        assert.notEqual(result.values[1], result.values[2]);
        assert.deepEqual(result.restored, ["dirt-1", "dirt-1", "dirt-1"]);
        assert.deepEqual(result.redone, result.values);
    });

    assert.deepEqual(errors, []);
});
