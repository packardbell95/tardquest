"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("map region tools fill, select, and undo wall surfaces", {
    skip: ! browserType && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (request, response) => {
        const filename = path.resolve(root,
            `.${new URL(request.url, "http://localhost").pathname}`);
        if (! filename.startsWith(root + path.sep)) {
            response.writeHead(403).end(); return;
        }
        try {
            const content = await fs.readFile(filename);
            response.setHeader("Content-Type", {
                ".js": "text/javascript", ".css": "text/css",
                ".html": "text/html", ".woff": "font/woff",
            }[path.extname(filename)] ?? "application/octet-stream");
            response.end(content);
        } catch { response.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const browser = await launchEditorBrowser(browserType, context);
    context.after(async () => {
        await browser.close();
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture.initialized);
    await page.locator('label[for="tabMap"]').click();
    await page.getByRole("tab", { name: "Edit" }).click();
    await page.locator("#map").focus();
    await page.keyboard.press("g");
    assert.equal(await page.locator(
        'input[name="map-edit-tool"][value="bucket"]'
    ).isChecked(), true);
    await page.keyboard.press("w");
    assert.equal(await page.locator(
        'input[name="map-edit-tool"][value="wand"]'
    ).isChecked(), true);
    await page.keyboard.press("Control+a");
    assert.ok(await page.evaluate(() => Editor.mapRegionSelection.count > 0));
    await page.keyboard.press("Control+d");
    assert.equal(await page.evaluate(() => Editor.mapRegionSelection.count), 0);

    const result = await page.evaluate(() => {
        const gameMap = Editor.createNewMap(
            Editor.currentRegionId, "Region tools", 7, 7
        );
        Editor.selectMap(gameMap.id);
        const makeWall = (x, y, floorTextureId) => {
            const original = gameMap.getCell(x, y).toData();
            gameMap.setCell(x, y, "wall", {
                ...original,
                isWall: true,
                floorTextureId,
                wallTextureIds: {
                    north: "stone-1", east: "stone-1",
                    south: "stone-1", west: "stone-1",
                },
            });
        };
        makeWall(2, 2, "dirt-1");
        makeWall(3, 2, "white");
        makeWall(3, 3, "stone-1");
        makeWall(5, 5, "dirt-1");
        Editor.mapEditing.layer = "terrain";
        Editor.mapEditing.terrain.target = "floor";
        Editor.mapEditing.terrain.textureIds.floor = "moss-1";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("bucket");
        const before = [gameMap.getCell(2, 2).floorTextureId,
            gameMap.getCell(3, 2).floorTextureId,
            gameMap.getCell(3, 3).floorTextureId];
        const changed = Editor.applyMapTool(2, 2);
        const filled = [gameMap.getCell(2, 2).floorTextureId,
            gameMap.getCell(3, 2).floorTextureId,
            gameMap.getCell(3, 3).floorTextureId];
        const disconnected = gameMap.getCell(5, 5).floorTextureId;
        Editor.setMapEditingTool("wand");
        Editor.applyMapTool(2, 2);
        const selected = Editor.mapRegionSelection.count;
        const selectionBeforeUndo = Editor.mapRegionSelection.mask.slice();
        const undone = Editor.undoMapEdit();
        const restored = [gameMap.getCell(2, 2).floorTextureId,
            gameMap.getCell(3, 2).floorTextureId,
            gameMap.getCell(3, 3).floorTextureId];
        const selectionPreserved = selectionBeforeUndo.every(
            (value, index) => Editor.mapRegionSelection.mask[index] === value
        );
        const redone = Editor.redoMapEdit();
        Editor.setMapEditingTool("bucket");
        const noOp = Editor.applyMapTool(2, 2);
        return { before, changed, filled, disconnected, selected,
            undone, restored, selectionPreserved, redone, noOp,
            redoneValues: [gameMap.getCell(2, 2).floorTextureId,
                gameMap.getCell(3, 2).floorTextureId,
                gameMap.getCell(3, 3).floorTextureId],
            history: Editor.mapEditHistory.undo.length,
            overlay: document.querySelectorAll(".cell.region-selected").length,
        };
    });
    assert.deepEqual(result.before, ["dirt-1", "white", "stone-1"]);
    assert.equal(result.changed, true);
    assert.deepEqual(result.filled, ["moss-1", "moss-1", "moss-1"]);
    assert.equal(result.disconnected, "dirt-1");
    assert.equal(result.selected, 3);
    assert.equal(result.overlay, 3);
    assert.equal(result.undone, true);
    assert.deepEqual(result.restored, result.before);
    assert.equal(result.selectionPreserved, true);
    assert.equal(result.redone, true);
    assert.equal(result.noOp, false);
    assert.deepEqual(result.redoneValues, ["moss-1", "moss-1", "moss-1"]);
    assert.equal(result.history, 1);
    assert.deepEqual(errors, []);

    await page.evaluate(() => {
        Editor.setMapEditingLayer("fog");
        Editor.setMapEditingTool("wand");
    });
    assert.deepEqual(await page.locator("#mapRegionMatchBy option")
        .allTextContents(), ["Density", "Color", "Density + color",
        "Exact properties"]);
    assert.equal(await page.locator("#mapRegionMatchBy").inputValue(), "both");
    assert.equal(await page.locator("#mapRegionTolerance").inputValue(), "0.1");
    assert.equal(await page.locator("#mapRegionToleranceValue").textContent(),
        "10%");
    assert.equal(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        for (const [x, density] of [[1, 0.5], [2, 0.55], [3, 0.8]]) {
            gameMap.updateCell(x, 1, { fogDensity: density,
                fogColor: { r: 0.25, g: 0.25, b: 0.25 } });
        }
        Editor.mapEditing.regionSettings.mode = "contiguous";
        Editor.applyMapTool(1, 1);
        return Editor.mapRegionSelection.count;
    }), 2);

    const selectionFillSetup = await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        const coordinates = [
            { x: 1, y: 1 }, { x: 1, y: 2 },
            { x: 4, y: 4 }, { x: 5, y: 4 },
        ];
        const textures = ["moss-1", "stone-1", "white", "stone-1"];
        coordinates.forEach(({ x, y }, index) => gameMap.updateCell(x, y, {
            floorTextureId: textures[index],
        }));
        gameMap.updateCell(3, 3, { floorTextureId: "white" });
        Editor.setMapEditingLayer("terrain");
        Editor.mapEditing.terrain.target = "floor";
        Editor.mapEditing.terrain.textureIds.floor = "moss-1";
        Editor.mapEditing.regionSettings.mode = "contiguous";
        Editor.mapEditing.regionSettings.connectivity = 8;
        Editor.mapEditing.regionSettings.matchBy.terrain = "texture";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("bucket");
        Editor.clearMapEditHistory();
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection(coordinates);
        Editor.selectMapCell(1, 1);
        Editor.renderMap();
        Editor.markWorldSaved();
        return {
            coordinates,
            before: coordinates.map(({ x, y }) =>
                gameMap.getCell(x, y).floorTextureId),
        };
    });
    for (const id of ["mapRegionMode", "mapRegionMatchBy",
        "mapRegionConnectivity", "mapRegionStopAtWalls"]) {
        assert.equal(await page.locator(`#${id}`).isDisabled(), true);
    }
    assert.match(await page.locator("#mapRegionHelp").textContent(),
        /Fill Selection: all 4 selected cells will be affected/);
    await page.locator('#map .cell[data-x="1"][data-y="1"]').click();
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        const coordinates = [
            { x: 1, y: 1 }, { x: 1, y: 2 },
            { x: 4, y: 4 }, { x: 5, y: 4 },
        ];
        return {
            selected: coordinates.map(({ x, y }) =>
                gameMap.getCell(x, y).floorTextureId),
            unselected: gameMap.getCell(3, 3).floorTextureId,
            selection: Editor.mapRegionSelection.count,
            history: Editor.mapEditHistory.undo.length,
            changedSnapshots: Editor.mapEditHistory.undo[0].before.length,
        };
    }), {
        selected: ["moss-1", "moss-1", "moss-1", "moss-1"],
        unselected: "white", selection: 4, history: 1,
        changedSnapshots: 3,
    });
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    assert.deepEqual(await page.evaluate(coordinates => coordinates.map(
        ({ x, y }) => Editor.getCurrentMap().getCell(x, y).floorTextureId
    ), selectionFillSetup.coordinates), selectionFillSetup.before);
    assert.equal(await page.evaluate(() => Editor.redoMapEdit()), true);
    assert.equal(await page.evaluate(() => Editor.mapRegionSelection.count), 4);

    await page.evaluate(() => Editor.markWorldSaved());
    await page.locator('#map .cell[data-x="1"][data-y="1"]').click();
    assert.deepEqual(await page.evaluate(() => ({
        history: Editor.mapEditHistory.undo.length,
        dirty: Editor.hasUnsavedWorldChanges(),
        selection: Editor.mapRegionSelection.count,
    })), { history: 1, dirty: false, selection: 4 });

    await page.evaluate(() => {
        Editor.clearMapEditHistory();
        Editor.markWorldSaved();
    });
    await page.locator('#map .cell[data-x="3"][data-y="3"]').click();
    assert.deepEqual(await page.evaluate(() => ({
        history: Editor.mapEditHistory.undo.length,
        dirty: Editor.hasUnsavedWorldChanges(),
        selection: Editor.mapRegionSelection.count,
        outside: Editor.getCurrentMap().getCell(3, 3).floorTextureId,
        status: document.getElementById("mapInteractionMode").textContent,
    })), {
        history: 0, dirty: false, selection: 4, outside: "white",
        status: "Start the Paint Bucket inside the active selection.",
    });

    await page.locator('#map .cell[data-x="4"][data-y="4"]')
        .click({ button: "right" });
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        return {
            selected: [[1, 1], [1, 2], [4, 4], [5, 4]]
                .map(([x, y]) => gameMap.getCell(x, y).floorTextureId),
            history: Editor.mapEditHistory.undo.length,
            selection: Editor.mapRegionSelection.count,
        };
    }), { selected: ["dirt-1", "dirt-1", "dirt-1", "dirt-1"],
        history: 1, selection: 4 });

    await page.evaluate(() => Editor.clearMapRegionSelection());
    assert.equal(await page.locator("#mapRegionMode").isEnabled(), true);
    assert.doesNotMatch(await page.locator("#mapRegionHelp").textContent(),
        /Fill Selection/);
    assert.deepEqual(await page.evaluate(() => ({
        count: Editor.mapRegionSelection.count,
        mode: Editor.mapEditing.regionSettings.mode,
        connectivity: Editor.mapEditing.regionSettings.connectivity,
        matchBy: Editor.mapEditing.regionSettings.matchBy.terrain,
    })), { count: 0, mode: "contiguous", connectivity: 8,
        matchBy: "texture" });
    await page.evaluate(coordinates => {
        Editor.applyCoordinatesToMapRegionSelection(coordinates);
        Editor.setMapEditingTool("wand");
    }, selectionFillSetup.coordinates);
    for (const id of ["mapRegionMode", "mapRegionMatchBy",
        "mapRegionConnectivity"]) {
        assert.equal(await page.locator(`#${id}`).isEnabled(), true);
    }
    assert.doesNotMatch(await page.locator("#mapRegionHelp").textContent(),
        /Fill Selection/);
    assert.deepEqual(await page.evaluate(() => ({
        mode: Editor.mapEditing.regionSettings.mode,
        connectivity: Editor.mapEditing.regionSettings.connectivity,
        matchBy: Editor.mapEditing.regionSettings.matchBy.terrain,
    })), { mode: "contiguous", connectivity: 8, matchBy: "texture" });

    await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        gameMap.updateCell(1, 5, { fogDensity: 0.1,
            fogColor: { r: 0.1, g: 0.2, b: 0.3 } });
        gameMap.updateCell(5, 1, { fogDensity: 0.8,
            fogColor: { r: 0.9, g: 0.8, b: 0.7 } });
        gameMap.updateCell(3, 5, { fogDensity: 0.4,
            fogColor: { r: 0.4, g: 0.4, b: 0.4 } });
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 1, y: 5 }, { x: 5, y: 1 },
        ]);
        Editor.setMapEditingLayer("fog");
        Editor.mapEditing.fog.density = 0.6;
        Editor.mapEditing.fog.color = "#336699";
        Editor.setFogBrushFromControls();
        Editor.setMapEditingTool("bucket");
        Editor.clearMapEditHistory();
        Editor.applyMapTool(1, 5);
    });
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        const values = [[1, 5], [5, 1]].map(([x, y]) => {
            const cell = gameMap.getCell(x, y);
            return { density: cell.fogDensity,
                color: structuredClone(cell.fogColor) };
        });
        return {
            values,
            outside: gameMap.getCell(3, 5).fogDensity,
            history: Editor.mapEditHistory.undo.length,
        };
    }), {
        values: [
            { density: 0.6, color: { r: 0.2, g: 0.4, b: 0.6 } },
            { density: 0.6, color: { r: 0.2, g: 0.4, b: 0.6 } },
        ],
        outside: 0.4, history: 1,
    });

    await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        const wall = gameMap.getCell(2, 4).toData();
        gameMap.setCell(2, 4, "wall", {
            ...wall, isWall: true, ceilingTextureId: null,
            floorTextureId: "moss-1",
        });
        gameMap.setCell(4, 2, "floor", {
            ...gameMap.getCell(4, 2).toData(), isWall: false,
            ceilingTextureId: null, floorTextureId: "stone-1",
        });
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 2, y: 4 }, { x: 4, y: 2 },
        ]);
        Editor.setMapEditingLayer("terrain");
        Editor.mapEditing.terrain.target = "ceiling";
        Editor.mapEditing.terrain.textureIds.ceiling = "white";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("bucket");
        Editor.clearMapEditHistory();
        Editor.applyMapTool(2, 4);
    });
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        return {
            ceilings: [gameMap.getCell(2, 4).ceilingTextureId,
                gameMap.getCell(4, 2).ceilingTextureId],
            walls: [gameMap.getCell(2, 4).isWall,
                gameMap.getCell(4, 2).isWall],
            floors: [gameMap.getCell(2, 4).floorTextureId,
                gameMap.getCell(4, 2).floorTextureId],
            history: Editor.mapEditHistory.undo.length,
        };
    }), { ceilings: ["white", "white"], walls: [true, false],
        floors: ["moss-1", "stone-1"], history: 1 });
    await page.locator('#map .cell[data-x="4"][data-y="2"]')
        .click({ button: "right" });
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        return [gameMap.getCell(2, 4).ceilingTextureId,
            gameMap.getCell(4, 2).ceilingTextureId];
    }), [null, null]);

    await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        for (const [x, y] of [[0, 3], [2, 3]]) {
            const data = gameMap.getCell(x, y).toData();
            gameMap.setCell(x, y, "wall", {
                ...data, isWall: true, floorTextureId: "moss-1",
                ceilingTextureId: "white",
            });
        }
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 0, y: 3 }, { x: 2, y: 3 },
        ]);
        Editor.mapEditing.terrain.target = "wall";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("bucket");
        Editor.clearMapEditHistory();
        Editor.renderMap();
    });
    await page.locator('#map .cell[data-x="2"][data-y="3"]')
        .click({ button: "right" });
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        return {
            walls: [gameMap.getCell(0, 3).isWall,
                gameMap.getCell(2, 3).isWall],
            floors: [gameMap.getCell(0, 3).floorTextureId,
                gameMap.getCell(2, 3).floorTextureId],
            ceilings: [gameMap.getCell(0, 3).ceilingTextureId,
                gameMap.getCell(2, 3).ceilingTextureId],
            history: Editor.mapEditHistory.undo.length,
            changed: Editor.mapEditHistory.undo[0].before.length,
        };
    }), { walls: [true, false], floors: ["moss-1", "moss-1"],
        ceilings: ["white", "white"], history: 1, changed: 1 });

    await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        for (const [x, y] of [[1, 1], [2, 1], [1, 2], [2, 2]]) {
            gameMap.updateCell(x, y, { floorTextureId: "dirt-1" });
        }
        Editor.setMapEditingLayer("terrain");
        Editor.mapEditing.terrain.target = "floor";
        Editor.mapEditing.terrain.textureIds.floor = "moss-1";
        Editor.mapEditing.brushSettings.radius = 1;
        Editor.mapEditing.brushSettings.shape = "square";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("brush");
        Editor.clearMapEditHistory();
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 1, y: 1 }, { x: 2, y: 1 },
        ]);
        Editor.renderMap();
    });
    await page.locator('#map .cell[data-x="1"][data-y="1"]').click();
    const clipped = await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        return {
            selected: [gameMap.getCell(1, 1).floorTextureId,
                gameMap.getCell(2, 1).floorTextureId],
            excluded: [gameMap.getCell(1, 2).floorTextureId,
                gameMap.getCell(2, 2).floorTextureId],
            history: Editor.mapEditHistory.undo.length,
            previewCount: document.querySelectorAll(
                ".cell.brush-preview").length,
        };
    });
    assert.deepEqual(clipped.selected, ["moss-1", "moss-1"]);
    assert.deepEqual(clipped.excluded, ["dirt-1", "dirt-1"]);
    assert.equal(clipped.history, 1);
    assert.equal(clipped.previewCount, 2);
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    assert.deepEqual(await page.evaluate(() => [
        Editor.getCurrentMap().getCell(1, 1).floorTextureId,
        Editor.getCurrentMap().getCell(2, 1).floorTextureId,
    ]), ["dirt-1", "dirt-1"]);

    await page.evaluate(() => Editor.setMapEditingTool("select"));
    await page.locator('#map .cell[data-x="4"][data-y="4"]').click();
    assert.equal(await page.evaluate(() => Editor.mapRegionSelection.count), 0);
    assert.equal(await page.locator("#mapRegionSelectionCount").isHidden(),
        true);
    assert.equal(await page.locator("#clearMapRegionSelection").isHidden(),
        true);
    const dragStart = await page.locator(
        '#map .cell[data-x="1"][data-y="1"]'
    ).boundingBox();
    const dragEnd = await page.locator(
        '#map .cell[data-x="2"][data-y="2"]'
    ).boundingBox();
    await page.mouse.move(dragStart.x + dragStart.width / 2,
        dragStart.y + dragStart.height / 2);
    await page.mouse.down();
    await page.mouse.move(dragEnd.x + dragEnd.width / 2,
        dragEnd.y + dragEnd.height / 2);
    assert.equal(await page.locator(".cell.selection-preview").count(), 4);
    assert.equal(await page.evaluate(() => Editor.mapRegionSelection.count), 0);
    await page.mouse.up();
    assert.equal(await page.locator(".cell.selection-preview").count(), 0);
    assert.equal(await page.evaluate(() => Editor.mapRegionSelection.count), 4);
    await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        Editor.clearMapRegionSelection();
        Editor.clearMapEditHistory();
        Editor.mapEditing.brushSettings.radius = 0;
        Editor.mapEditing.terrain.target = "floor";
        Editor.mapEditing.terrain.textureIds.floor = "moss-1";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("brush");
        for (let x = 1; x <= 4; x++) {
            gameMap.updateCell(x, 3, { floorTextureId: "dirt-1" });
        }
        Editor.renderMap();
    });
    const strokeStart = await page.locator(
        '#map .cell[data-x="1"][data-y="3"]'
    ).boundingBox();
    const strokeEnd = await page.locator(
        '#map .cell[data-x="4"][data-y="3"]'
    ).boundingBox();
    await page.mouse.move(strokeStart.x + strokeStart.width / 2,
        strokeStart.y + strokeStart.height / 2);
    await page.mouse.down();
    await page.mouse.move(strokeEnd.x + strokeEnd.width / 2,
        strokeEnd.y + strokeEnd.height / 2);
    await page.mouse.up();
    assert.deepEqual(await page.evaluate(() => ({
        values: [1, 2, 3, 4].map(x =>
            Editor.getCurrentMap().getCell(x, 3).floorTextureId),
        history: Editor.mapEditHistory.undo.length,
    })), { values: ["moss-1", "moss-1", "moss-1", "moss-1"], history: 1 });
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    assert.deepEqual(await page.evaluate(() => [1, 2, 3, 4].map(x =>
        Editor.getCurrentMap().getCell(x, 3).floorTextureId)),
    ["dirt-1", "dirt-1", "dirt-1", "dirt-1"]);

    const regionDeleteBefore = await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        const wallData = gameMap.getCell(1, 1).toData();
        gameMap.setCell(1, 1, "wall", {
            ...wallData,
            isWall: true,
            floorTextureId: "moss-1",
            floorTextureTransform: {
                direction: "east", flipHorizontal: true,
                flipVertical: false,
            },
            ceilingTextureId: "white",
        });
        gameMap.updateCell(3, 1, {
            floorTextureId: "stone-1",
            floorTextureTransform: {
                direction: "south", flipHorizontal: false,
                flipVertical: true,
            },
            ceilingTextureId: "white",
        });
        gameMap.updateCell(2, 1, { floorTextureId: "white" });
        Editor.clearHeldMapActions();
        Editor.clearMapEditHistory();
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 1, y: 1 }, { x: 3, y: 1 },
        ]);
        Editor.setMapEditingLayer("terrain");
        Editor.mapEditing.terrain.target = "floor";
        Editor.mapEditing.brushSettings.radius = 0;
        Editor.mapEditing.brushSettings.shape = "square";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("brush");
        Editor.selectMapCell(5, 5);
        Editor.renderMap();
        Editor.markWorldSaved();
        return [gameMap.getCell(1, 1).toData(),
            gameMap.getCell(3, 1).toData()];
    });
    await page.locator("#map").focus();
    await page.keyboard.down("Delete");
    assert.deepEqual(await page.evaluate(() => ({
        clearPreview: document.querySelectorAll(
            ".cell.brush-preview-clear").length,
        outline: document.querySelectorAll(".cell.region-selected").length,
        history: Editor.mapEditHistory.undo.length,
        latch: Editor.heldMapActions.regionDelete,
    })), { clearPreview: 0, outline: 2, history: 1, latch: true });
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowUp");
    assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length),
        1);
    await page.keyboard.up("Delete");
    const regionDeleted = await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        const selected = [gameMap.getCell(1, 1), gameMap.getCell(3, 1)];
        return {
            floors: selected.map(cell => cell.floorTextureId),
            transforms: selected.map(cell =>
                structuredClone(cell.floorTextureTransform)),
            walls: selected.map(cell => cell.isWall),
            ceilings: selected.map(cell => cell.ceilingTextureId),
            between: gameMap.getCell(2, 1).floorTextureId,
            selection: Editor.mapRegionSelection.count,
            history: Editor.mapEditHistory.undo.length,
            held: structuredClone(Editor.heldMapActions),
        };
    });
    assert.deepEqual(regionDeleted, {
        floors: ["dirt-1", "dirt-1"],
        transforms: [
            { direction: "north", flipHorizontal: false,
                flipVertical: false },
            { direction: "north", flipHorizontal: false,
                flipVertical: false },
        ],
        walls: [true, false], ceilings: ["white", "white"],
        between: "white", selection: 2, history: 1,
        held: { space: false, delete: false, regionDelete: false },
    });
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        return [gameMap.getCell(1, 1).toData(),
            gameMap.getCell(3, 1).toData()];
    }), regionDeleteBefore);
    assert.equal(await page.evaluate(() => Editor.mapRegionSelection.count), 2);
    assert.equal(await page.evaluate(() => Editor.redoMapEdit()), true);
    assert.equal(await page.evaluate(() => Editor.mapRegionSelection.count), 2);

    await page.evaluate(() => {
        Editor.selectMapCell(1, 1);
        Editor.refreshMapBrushPreview();
        Editor.markWorldSaved();
    });
    await page.keyboard.down("Delete");
    assert.equal(await page.locator(".cell.brush-preview").count(), 0);
    await page.keyboard.up("Delete");
    assert.equal(await page.locator(".cell.brush-preview").count(), 1);
    assert.deepEqual(await page.evaluate(() => ({
        history: Editor.mapEditHistory.undo.length,
        selection: Editor.mapRegionSelection.count,
        dirty: Editor.hasUnsavedWorldChanges(),
    })), { history: 1, selection: 2, dirty: false });

    for (const layer of ["lighting", "fog", "particles"]) {
        await page.evaluate(activeLayer => {
            const gameMap = Editor.getCurrentMap();
            const selected = [{ x: 1, y: 2 }, { x: 3, y: 2 }];
            const properties = {
                ambientLight: { r: 0.2, g: 0.4, b: 0.6 },
                fogDensity: 0.7,
                fogColor: { r: 0.3, g: 0.2, b: 0.1 },
                atmosphericParticles: {
                    ...gameMap.getCell(1, 2).atmosphericParticles,
                    density: 0.8,
                },
            };
            for (const coordinate of [...selected, { x: 2, y: 2 }]) {
                gameMap.updateCell(coordinate.x, coordinate.y, properties);
            }
            Editor.clearHeldMapActions();
            Editor.clearMapEditHistory();
            Editor.clearMapRegionSelection();
            Editor.applyCoordinatesToMapRegionSelection(selected);
            Editor.setMapEditingLayer(activeLayer);
            Editor.setMapEditingTool("brush");
            Editor.selectMapCell(5, 5);
            Editor.renderMap();
        }, layer);
        await page.locator("#map").focus();
        await page.keyboard.press("Delete");
        const values = await page.evaluate(activeLayer => {
            const gameMap = Editor.getCurrentMap();
            const read = (x, y) => {
                const cell = gameMap.getCell(x, y);
                if (activeLayer === "lighting") return cell.ambientLight;
                if (activeLayer === "fog") return cell.fogDensity;
                return cell.atmosphericParticles.density;
            };
            return {
                selected: [read(1, 2), read(3, 2)],
                between: read(2, 2),
                history: Editor.mapEditHistory.undo.length,
                selection: Editor.mapRegionSelection.count,
            };
        }, layer);
        assert.deepEqual(values.selected, layer === "lighting"
            ? [{ r: 0, g: 0, b: 0 }, { r: 0, g: 0, b: 0 }]
            : [0, 0]);
        assert.deepEqual(values.between, layer === "lighting"
            ? { r: 0.2, g: 0.4, b: 0.6 } : layer === "fog" ? 0.7 : 0.8);
        assert.equal(values.history, 1);
        assert.equal(values.selection, 2);
    }

    await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        const wall = gameMap.getCell(1, 3).toData();
        gameMap.setCell(1, 3, "wall", {
            ...wall, isWall: true, floorTextureId: "moss-1",
            ceilingTextureId: "white",
        });
        gameMap.setCell(3, 3, "floor", {
            ...gameMap.getCell(3, 3).toData(), isWall: false,
            floorTextureId: "stone-1", ceilingTextureId: "white",
        });
        Editor.clearMapEditHistory();
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 1, y: 3 }, { x: 3, y: 3 },
        ]);
        Editor.setMapEditingLayer("terrain");
        Editor.mapEditing.terrain.target = "ceiling";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("brush");
        Editor.selectMapCell(5, 5);
        Editor.renderMap();
    });
    await page.locator("#map").focus();
    await page.keyboard.press("Delete");
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        return {
            ceilings: [gameMap.getCell(1, 3).ceilingTextureId,
                gameMap.getCell(3, 3).ceilingTextureId],
            walls: [gameMap.getCell(1, 3).isWall,
                gameMap.getCell(3, 3).isWall],
            floors: [gameMap.getCell(1, 3).floorTextureId,
                gameMap.getCell(3, 3).floorTextureId],
            history: Editor.mapEditHistory.undo.length,
        };
    }), { ceilings: [null, null], walls: [true, false],
        floors: ["moss-1", "stone-1"], history: 1 });

    await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        gameMap.setEntrance(3, 4, 0);
        for (const [x, y] of [[1, 4], [0, 4], [3, 4]]) {
            const data = gameMap.getCell(x, y).toData();
            gameMap.setCell(x, y, "wall", {
                ...data, isWall: true, floorTextureId: "moss-1",
                floorTextureTransform: {
                    direction: "west", flipHorizontal: true,
                    flipVertical: false,
                },
                ceilingTextureId: "white",
                ceilingTextureTransform: {
                    direction: "east", flipHorizontal: false,
                    flipVertical: true,
                },
            });
        }
        Editor.clearMapEditHistory();
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 1, y: 4 }, { x: 0, y: 4 }, { x: 3, y: 4 },
        ]);
        Editor.mapEditing.terrain.target = "wall";
        Editor.setTerrainBrushFromControls();
        Editor.selectMapCell(5, 5);
        Editor.renderMap();
    });
    await page.locator("#map").focus();
    await page.keyboard.press("Delete");
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        const cells = [[1, 4], [0, 4], [3, 4]].map(([x, y]) =>
            gameMap.getCell(x, y));
        return {
            walls: cells.map(cell => cell.isWall),
            floors: cells.map(cell => cell.floorTextureId),
            ceilings: cells.map(cell => cell.ceilingTextureId),
            floorDirections: cells.map(cell =>
                cell.floorTextureTransform.direction),
            ceilingDirections: cells.map(cell =>
                cell.ceilingTextureTransform.direction),
            history: Editor.mapEditHistory.undo.length,
            selection: Editor.mapRegionSelection.count,
        };
    }), {
        walls: [false, true, false], floors: ["moss-1", "moss-1", "moss-1"],
        ceilings: ["white", "white", "white"],
        floorDirections: ["west", "west", "west"],
        ceilingDirections: ["east", "east", "east"],
        history: 1, selection: 3,
    });

    await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        window.regionDeleteDirt = structuredClone(
            World.getTextureDefinition("dirt-1"));
        World.removeTextureDefinition("dirt-1");
        gameMap.updateCell(2, 5, {
            floorTextureId: "moss-1",
            floorTextureTransform: {
                direction: "east", flipHorizontal: true,
                flipVertical: true,
            },
        });
        Editor.clearMapEditHistory();
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([{ x: 2, y: 5 }]);
        Editor.mapEditing.terrain.target = "floor";
        Editor.setMapEditingTool("brush");
        Editor.selectMapCell(5, 5);
        Editor.markWorldSaved();
        window.regionDeleteWarnings = [];
        window.regionDeleteAnnounce = Editor.announceMapEditingStatus;
        Editor.announceMapEditingStatus = message =>
            window.regionDeleteWarnings.push(message);
        Editor.renderMap();
    });
    await page.locator("#map").focus();
    await page.keyboard.press("Delete");
    const missingDirt = await page.evaluate(() => {
        const cell = Editor.getCurrentMap().getCell(2, 5);
        const result = {
            floor: cell.floorTextureId,
            transform: structuredClone(cell.floorTextureTransform),
            history: Editor.mapEditHistory.undo.length,
            dirty: Editor.hasUnsavedWorldChanges(),
            warnings: [...window.regionDeleteWarnings],
        };
        Editor.announceMapEditingStatus = window.regionDeleteAnnounce;
        World.setTextureDefinition(window.regionDeleteDirt);
        delete window.regionDeleteAnnounce;
        delete window.regionDeleteDirt;
        delete window.regionDeleteWarnings;
        return result;
    });
    assert.deepEqual(missingDirt, {
        floor: "moss-1",
        transform: { direction: "east", flipHorizontal: true,
            flipVertical: true },
        history: 0, dirty: false,
        warnings: ["The default floor texture \"dirt-1\" is missing. Add or " +
            "import it before resetting floors."],
    });

    await page.evaluate(() => {
        const gameMap = Editor.createNewMap(
            Editor.currentRegionId, "Large region delete", 12, 8
        );
        Editor.selectMap(gameMap.id);
        const coordinates = [];
        for (let index = 0; index < 50; index++) {
            const x = index % gameMap.width;
            const y = Math.floor(index / gameMap.width);
            gameMap.updateCell(x, y, { floorTextureId: "moss-1" });
            coordinates.push({ x, y });
        }
        gameMap.updateCell(2, 6, { floorTextureId: "stone-1" });
        Editor.setMapEditingLayer("terrain");
        Editor.mapEditing.terrain.target = "floor";
        Editor.mapEditing.brushSettings.radius = 0;
        Editor.mapEditing.brushSettings.shape = "circle";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("brush");
        Editor.clearMapEditHistory();
        Editor.applyCoordinatesToMapRegionSelection(coordinates);
        Editor.selectMapCell(11, 7);
        Editor.renderMap();
    });
    await page.locator("#map").focus();
    await page.keyboard.press("Delete");
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        let dirt = 0;
        for (let index = 0; index < 50; index++) {
            if (gameMap.getCell(index % gameMap.width,
                Math.floor(index / gameMap.width)).floorTextureId === "dirt-1") {
                dirt++;
            }
        }
        return {
            dirt,
            unselected: gameMap.getCell(2, 6).floorTextureId,
            history: Editor.mapEditHistory.undo.length,
            selection: Editor.mapRegionSelection.count,
        };
    }), { dirt: 50, unselected: "stone-1", history: 1, selection: 50 });
    assert.deepEqual(await page.evaluate(() => {
        const gameMap = Editor.getCurrentMap();
        Editor.mapEditing.terrain.textureIds.floor = "moss-1";
        Editor.mapEditing.regionSettings.mode = "global";
        Editor.setTerrainBrushFromControls();
        Editor.setMapEditingTool("bucket");
        Editor.clearMapEditHistory();
        const changed = Editor.applyMapTool(0, 0);
        let moss = 0;
        for (let index = 0; index < 50; index++) {
            if (gameMap.getCell(index % gameMap.width,
                Math.floor(index / gameMap.width)).floorTextureId === "moss-1") {
                moss++;
            }
        }
        return {
            changed,
            moss,
            unselected: gameMap.getCell(2, 6).floorTextureId,
            history: Editor.mapEditHistory.undo.length,
            snapshots: Editor.mapEditHistory.undo[0].before.length,
            selection: Editor.mapRegionSelection.count,
            help: document.getElementById("mapRegionHelp").textContent,
        };
    }), {
        changed: true, moss: 50, unselected: "stone-1", history: 1,
        snapshots: 50, selection: 50,
        help: "Fill Selection: all 50 selected cells will be affected. " +
            "Right-click to erase or reset the selection.",
    });

    await context.test("Boundary and Stop at walls have compact controls and hit areas", async () => {
        await page.evaluate(() => {
            Editor.clearMapRegionSelection();
            Editor.setMapEditingLayer("terrain");
            Editor.mapEditing.terrain.target = "floor";
            Editor.setMapEditingTool("bucket");
            Editor.mapEditing.regionSettings.terrainBoundary = "matching";
            Editor.mapEditing.regionSettings.stopAtWalls = true;
            Editor.selectMapCell(2, 6);
            Editor.updateMapRegionControls();
        });
        const boundary = page.locator("#terrainBucketBoundary");
        const stopLabel = page.locator("label.map-region-stop-at-walls");
        const stop = page.locator("#mapRegionStopAtWalls");
        for (const { viewport, pane } of [
            { viewport: { width: 1440, height: 1000 }, pane: "36rem" },
            { viewport: { width: 1280, height: 900 }, pane: "28rem" },
            { viewport: { width: 1024, height: 768 }, pane: "18rem" },
        ]) {
            await page.setViewportSize(viewport);
            await page.evaluate(pane => document.getElementById("editorLayout")
                .style.setProperty("--right-pane-width", pane), pane);
            await boundary.selectOption("selected-textures");
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.regionSettings.terrainBoundary), "selected-textures");
            assert.equal(await page.locator("#mapRegionMode").isDisabled(), true);
            assert.equal(await page.locator("#mapRegionMatchBy").isDisabled(), true);
            await stopLabel.scrollIntoViewIfNeeded();
            const sizes = await page.evaluate(() => {
                const boundary = document.getElementById("terrainBucketBoundary");
                const boundaryLabel = boundary.closest("label");
                const stopLabel = document.getElementById("mapRegionStopAtWalls").closest("label");
                const region = document.querySelector("[data-map-region-controls]");
                const sidebar = region.closest(".map-sidebar-panel");
                const bounds = node => {
                    const { x, y, width, height, right, bottom } = node.getBoundingClientRect();
                    return { x, y, width, height, right, bottom };
                };
                const context = document.createElement("canvas").getContext("2d");
                context.font = getComputedStyle(boundary).font;
                return { boundary: bounds(boundary), label: bounds(boundaryLabel),
                    stop: bounds(stopLabel), region: bounds(region),
                    sidebar: bounds(sidebar), sidebarClientWidth: sidebar.clientWidth,
                    textWidth: context.measureText("Until Selected Textures").width,
                    overflows: region.scrollWidth > region.clientWidth };
            });
            for (const rect of [sizes.boundary, sizes.label, sizes.stop]) {
                assert.ok(rect.x >= sizes.region.x - 1, JSON.stringify(sizes));
                assert.ok(rect.right <= sizes.region.right + 1, JSON.stringify(sizes));
                assert.ok(rect.right <= sizes.sidebar.x + sizes.sidebarClientWidth,
                    "controls must fit the visible sidebar, including at narrow widths");
            }
            assert.ok(Math.abs(sizes.boundary.x - sizes.region.x) <= 1);
            assert.ok(Math.abs(sizes.stop.x - sizes.region.x) <= 1);
            assert.ok(Math.abs(sizes.label.width - sizes.boundary.width) <= 1);
            assert.ok(sizes.boundary.width >= sizes.textWidth + 25,
                `longest option has arrow/padding space: ${JSON.stringify(sizes)}`);
            assert.ok(sizes.boundary.width <= 18 * 16 + 1);
            assert.ok(sizes.stop.width < 180, "toggle keeps its content width");
            assert.ok(sizes.stop.width < sizes.region.width * 0.8);
            assert.equal(sizes.overflows, false);
            if (pane === "36rem") assert.ok(sizes.boundary.width < sizes.region.width * 0.8);
            const wasChecked = await stop.isChecked();
            await page.mouse.click(sizes.region.right - 5, sizes.stop.y + sizes.stop.height / 2);
            assert.equal(await stop.isChecked(), wasChecked, "blank panel space must not toggle");
            await stopLabel.click();
            assert.equal(await stop.isChecked(), ! wasChecked);
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.regionSettings.stopAtWalls), ! wasChecked);
            await stop.focus();
            await page.keyboard.press("Space");
            assert.equal(await stop.isChecked(), wasChecked, "native keyboard toggling remains available");
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.regionSettings.stopAtWalls), wasChecked);
            await boundary.selectOption("matching");
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.regionSettings.terrainBoundary), "matching");
            assert.equal(await page.locator("#mapRegionMode").isDisabled(), false);
            await page.screenshot({ path: `/tmp/texture-boundary-controls-${viewport.width}.png` });
        }
        await page.evaluate(() => {
            Editor.applyCoordinatesToMapRegionSelection([{ x: 2, y: 6 }]);
        });
        assert.equal(await boundary.isDisabled(), true);
        assert.equal(await stop.isDisabled(), true);
        await page.evaluate(() => {
            Editor.clearMapRegionSelection();
            Editor.setMapEditingTool("wand");
        });
        assert.equal(await boundary.isVisible(), false);
        await page.evaluate(() => document.getElementById("editorLayout")
            .style.removeProperty("--right-pane-width"));
        await page.setViewportSize({ width: 1280, height: 900 });
    });

    await context.test("mixed ground, closed carpet outline, fill, and selection replacement", async () => {
        const result = await page.evaluate(() => {
            const map = Editor.createNewMap(Editor.currentRegionId, "Mixed throne room", 11, 11);
            Editor.selectMap(map.id);
            World.setTextureDefinition({ ...World.getTextureDefinition("dirt-1"),
                id: "ground-mix", name: "Third ground" });
            Editor.clearMapRegionSelection();
            Editor.setMapEditingLayer("terrain");
            Editor.mapEditing.terrain.target = "floor";
            Editor.mapEditing.brushSettings.radius = 0;
            Editor.mapEditing.regionSettings.mode = "contiguous";
            Editor.mapEditing.regionSettings.matchBy.terrain = "texture";
            Editor.mapEditing.regionSettings.terrainBoundary = "matching";
            Editor.setTerrainTexturePalette("floor", ["dirt-1", "stone-1", "ground-mix"]);
            Editor.setTerrainBrushFromControls();
            Editor.setMapEditingTool("bucket");
            const groundFilled = Editor.applyMapTool(2, 2);
            const ground = JSON.stringify(map.toData());
            Editor.clearMapEditHistory();
            Editor.setTerrainTexturePalette("floor", ["moss-1", "white"]);
            Editor.setTerrainBrushFromControls();
            Editor.setMapEditingTool("brush");
            const context = Editor.createMapOperationContext();
            Editor.beginMapEditGesture(context);
            Editor.applyMapOperation(3, 3, context);
            for (const [start, end] of [
                [[3, 3], [7, 3]], [[7, 3], [7, 7]],
                [[7, 7], [3, 7]], [[3, 7], [3, 3]],
            ]) Editor.applyMapToolStroke({ x: start[0], y: start[1] },
                { x: end[0], y: end[1] }, context);
            const outline = JSON.stringify(map.toData());
            const overlap = Editor.applyTerrainOperationAtCenters(
                [{ x: 3, y: 3 }, { x: 7, y: 3 }], context);
            const stable = JSON.stringify(map.toData()) === outline;
            Editor.commitMapEditGesture();
            const outlineHistory = Editor.mapEditHistory.undo.length;
            Editor.setMapEditingTool("bucket");
            Editor.mapEditing.regionSettings.mode = "global";
            Editor.mapEditing.regionSettings.terrainBoundary = "selected-textures";
            Editor.updateMapRegionControls();
            const controls = {
                mode: document.getElementById("mapRegionMode").value,
                modeDisabled: document.getElementById("mapRegionMode").disabled,
                matchDisabled: document.getElementById("mapRegionMatchBy").disabled,
                connectivityDisabled: document.getElementById("mapRegionConnectivity").disabled,
            };
            const filled = Editor.applyMapTool(4, 4);
            const transaction = Editor.mapEditHistory.undo.at(-1);
            const fillHistory = Editor.mapEditHistory.undo.length;
            const noOp = Editor.applyMapTool(4, 4);
            const noOpHistory = Editor.mapEditHistory.undo.length;
            const boundaryStatus = Editor.mapEditingStatus.message;
            const inside = [];
            let outsideIntact = true;
            for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
                if (x > 3 && x < 7 && y > 3 && y < 7) {
                    inside.push(map.getCell(x, y).floorTextureId);
                }
            }
            const fillCoordinates = new Set(transaction.before.map(({ x, y }) => `${x},${y}`));
            outsideIntact = transaction.before.every(({ x, y }) =>
                x > 3 && x < 7 && y > 3 && y < 7);
            const filledState = JSON.stringify(map.toData());
            Editor.undoMapEdit();
            const fillUndone = JSON.stringify(map.toData()) === outline;
            Editor.undoMapEdit();
            const outlineUndone = JSON.stringify(map.toData()) === ground;
            Editor.redoMapEdit(); Editor.redoMapEdit();
            const redone = JSON.stringify(map.toData()) === filledState;
            const selected = [...fillCoordinates].map(key => {
                const [x, y] = key.split(",").map(Number); return { x, y };
            });
            Editor.applyCoordinatesToMapRegionSelection(selected);
            Editor.setTerrainTexturePalette("floor", ["dirt-1", "stone-1", "ground-mix"]);
            Editor.setTerrainBrushFromControls();
            const replaced = Editor.applyMapTool(4, 4);
            const replacement = Editor.mapEditHistory.undo.at(-1);
            Editor.setMapEditingTool("wand");
            const wandNormal = Editor.findMapRegion(3, 3).count;
            return { groundFilled, overlap, stable, outlineHistory,
                controls, filled, changed: transaction.before.length, fillHistory,
                noOp, noOpHistory, boundaryStatus, inside, outsideIntact,
                fillUndone, outlineUndone, redone, replaced,
                replacementCount: replacement.before.length,
                selection: Editor.mapRegionSelection.count, wandNormal,
                boundaryHidden: document.querySelector("[data-terrain-bucket-boundary]").hidden };
        });
        assert.equal(result.groundFilled, true);
        assert.equal(result.overlap, false);
        assert.equal(result.stable, true);
        assert.equal(result.outlineHistory, 1);
        assert.deepEqual(result.controls, { mode: "contiguous", modeDisabled: true,
            matchDisabled: true, connectivityDisabled: false });
        assert.equal(result.filled, true);
        assert.equal(result.changed, 9);
        assert.equal(result.fillHistory, 2);
        assert.equal(result.noOp, false);
        assert.equal(result.noOpHistory, 2);
        assert.match(result.boundaryStatus, /already has a selected texture/);
        assert.deepEqual([...new Set(result.inside)].sort(), ["moss-1", "white"]);
        for (const key of ["outsideIntact", "fillUndone", "outlineUndone", "redone", "replaced", "boundaryHidden"]) {
            assert.equal(result[key], true, key);
        }
        assert.equal(result.replacementCount, 9);
        assert.equal(result.selection, 9);
        assert.ok(result.wandNormal > 0);
    });

    await context.test("temporary Bucket erase uses the same destination boundary", async () => {
        const result = await page.evaluate(() => {
            Editor.clearMapRegionSelection();
            const map = Editor.createNewMap(Editor.currentRegionId, "Boundary erase", 7, 7);
            Editor.selectMap(map.id);
            for (let y = 1; y < 6; y++) for (let x = 1; x < 6; x++) {
                map.updateCell(x, y, { floorTextureId: x === 1 || x === 5 || y === 1 || y === 5
                    ? (x + y) % 2 ? "moss-1" : "white" : "stone-1" });
            }
            Editor.mapEditing.terrain.target = "floor";
            Editor.setTerrainTexturePalette("floor", ["moss-1", "white"]);
            Editor.setTerrainBrushFromControls();
            Editor.setMapEditingTool("bucket");
            Editor.mapEditing.regionSettings.terrainBoundary = "selected-textures";
            Editor.clearMapEditHistory();
            const changed = Editor.applyMapOperation(3, 3,
                Editor.createMapOperationContext({ invert: true }));
            return { changed, count: Editor.mapEditHistory.undo[0].before.length,
                inside: map.getCell(3, 3).floorTextureId,
                boundary: map.getCell(1, 2).floorTextureId,
                protected: map.getCell(0, 0).isWall };
        });
        assert.deepEqual(result, { changed: true, count: 9, inside: "dirt-1",
            boundary: "moss-1", protected: true });
    });
    await context.test("randomized transforms preserve both boundary modes, wall stops, and selections", async () => {
        const result = await page.evaluate(() => {
            const map = Editor.createNewMap(Editor.currentRegionId, "Random transform boundaries", 11, 11);
            Editor.selectMap(map.id);
            map.setEntrance(2, 2, 0);
            for (let y = 1; y <= 9; y++) for (let x = 1; x <= 9; x++) {
                const border = x === 1 || x === 9 || y === 1 || y === 9;
                const textureId = border ? (x + y) % 2 ? "moss-1" : "white"
                    : x < 6 ? "dirt-1" : "stone-1";
                const properties = {
                    floorTextureId: textureId, ceilingTextureId: textureId,
                    floorTextureTransform: { direction: ["north", "east", "south", "west"][(x + y) % 4],
                        flipHorizontal: x % 2 === 0, flipVertical: y % 2 === 0 },
                };
                if (x === 5 && y >= 3 && y <= 7) map.setCell(x, y, "wall", properties);
                else map.updateCell(x, y, properties);
            }
            const baseline = map.toData().cells;
            const restore = () => baseline.forEach((row, y) => row.forEach((cell, x) =>
                map.setCell(x, y, cell.type, cell)));
            Editor.setMapEditingLayer("terrain");
            Editor.setMapEditingTool("bucket");
            Editor.mapEditing.regionSettings.mode = "contiguous";
            Editor.mapEditing.regionSettings.matchBy.terrain = "texture";
            const checks = [];
            const unchangedOutside = coordinates => {
                const keys = new Set(coordinates.map(({ x, y }) => `${x},${y}`));
                return baseline.every((row, y) => row.every((cell, x) => keys.has(`${x},${y}`) ||
                    JSON.stringify(map.getCell(x, y).toData()) === JSON.stringify(cell)));
            };
            for (const target of ["floor", "ceiling"]) {
                Editor.mapEditing.terrain.target = target;
                for (const boundary of ["matching", "selected-textures"]) {
                    for (const stopAtWalls of [true, false]) for (const connectivity of [4, 8]) {
                        restore();
                        Editor.clearMapRegionSelection();
                        Editor.clearMapEditHistory();
                        Object.assign(Editor.mapEditing.regionSettings,
                            { terrainBoundary: boundary, stopAtWalls, connectivity });
                        Editor.setTerrainTexturePalette(target, boundary === "matching"
                            ? ["dirt-1"] : ["white", "moss-1"]);
                        Editor.mapEditing.terrain.randomization[target] = { rotation: false, flips: false };
                        Editor.setTerrainBrushFromControls();
                        const ordinary = Editor.findMapRegion(2, 2, Editor.createMapOperationContext());
                        Editor.mapEditing.terrain.randomization[target] = { rotation: true, flips: true };
                        Editor.setTerrainBrushFromControls();
                        const randomized = Editor.findMapRegion(2, 2, Editor.createMapOperationContext());
                        const changed = Editor.applyMapTool(2, 2);
                        const after = JSON.stringify(map.toData().cells);
                        const afterRegion = Editor.findMapRegion(2, 2, Editor.createMapOperationContext());
                        const repeat = Editor.applyMapTool(2, 2);
                        const history = Editor.mapEditHistory.undo.length;
                        const outsideIntact = unchangedOutside(ordinary.coordinates);
                        Editor.undoMapEdit();
                        const undone = JSON.stringify(map.toData().cells) === JSON.stringify(baseline);
                        Editor.redoMapEdit();
                        checks.push({ target, boundary, stopAtWalls, connectivity, changed,
                            sameRegion: JSON.stringify(ordinary.coordinates) === JSON.stringify(randomized.coordinates),
                            outsideIntact, undone, redone: JSON.stringify(map.toData().cells) === after,
                            history, repeat, count: ordinary.count, afterCount: afterRegion.count,
                            includesWalls: ordinary.coordinates.some(({ x, y }) => baseline[y][x].isWall) });
                    }
                }
                Editor.mapEditing.terrain.randomization[target] = { rotation: false, flips: false };
            }
            restore();
            const selection = [{ x: 1, y: 1 }, { x: 3, y: 3 }, { x: 5, y: 5 }, { x: 8, y: 8 }];
            Editor.applyCoordinatesToMapRegionSelection(selection);
            Editor.mapEditing.terrain.target = "floor";
            Editor.mapEditing.terrain.randomization.floor = { rotation: true, flips: true };
            Editor.setTerrainTexturePalette("floor", ["moss-3"]);
            Editor.setTerrainBrushFromControls();
            const selectionChanged = Editor.applyMapTool(1, 1);
            const selectionOnly = unchangedOutside(selection);
            const selectionPainted = selection.every(({ x, y }) => map.getCell(x, y).floorTextureId === "moss-3");
            Editor.mapEditing.terrain.randomization.floor = { rotation: false, flips: false };
            Editor.setTerrainBrushFromControls();
            return { checks, selectionChanged, selectionOnly, selectionPainted };
        });
        assert.equal(result.checks.length, 16);
        for (const check of result.checks) {
            const label = `${check.target} ${check.boundary} walls=${check.stopAtWalls} neighbors=${check.connectivity}`;
            for (const key of ["changed", "sameRegion", "outsideIntact", "undone", "redone"]) {
                assert.equal(check[key], true, `${label}: ${key}`);
            }
            assert.equal(check.history, 1, label);
            assert.equal(check.repeat, false, label);
            assert.ok(check.count > 0, label);
            assert.equal(check.afterCount, check.boundary === "matching" ? check.count : 0, label);
            assert.equal(check.includesWalls, ! check.stopAtWalls, label);
        }
        for (const key of ["selectionChanged", "selectionOnly", "selectionPainted"]) assert.equal(result[key], true, key);
    });
    assert.deepEqual(errors, []);
});
