"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const {getEditorBrowser,launchEditorBrowser}=require("../../helpers/editorBrowser.cjs");
const browserType=getEditorBrowser();

test("selected map content moves and uses the internal clipboard", {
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
    const browser = await launchEditorBrowser(browserType,context);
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

    const mapIds = await page.evaluate(() => {
        const source = Editor.createNewMap(
            Editor.currentRegionId, "Selection source", 10, 8);
        const destination = Editor.createNewMap(
            Editor.currentRegionId, "Selection destination", 10, 8);
        Editor.selectMap(source.id);
        const map = Editor.getCurrentMap();
        map.updateCell(2, 2, { floorTextureId: "moss-1",
            fogDensity: 0.2 });
        map.updateCell(4, 2, { floorTextureId: "stone-1",
            fogDensity: 0.4 });
        map.updateCell(3, 2, { floorTextureId: "white" });
        map.updateCell(3, 3, { floorTextureId: "white",
            fogDensity: 0.7 });
        map.updateCell(5, 3, { floorTextureId: "white",
            fogDensity: 0.8 });
        map.updateCell(4, 3, { floorTextureId: "white" });
        World.setEntityDefinition({ id: "unrelated_selection_entity",
            name: "Unrelated entity", scripts: {} });
        map.addEntityPlacement("unrelated_selection_entity", 8, 6, {
            id: "unrelated_selection_placement", scripts: {},
            properties: { note: "before" },
        });
        Editor.setMapEditingLayer("terrain");
        Editor.setMapEditingTool("select");
        Editor.mapSelectionContentsScope = "current";
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 2, y: 2 }, { x: 4, y: 2 },
        ]);
        Editor.selectMapCell(2, 2);
        Editor.clearMapEditHistory();
        Editor.renderMap();
        Editor.markWorldSaved();
        return { source: source.id, destination: destination.id };
    });
    assert.equal(await page.locator("#copyMapSelection").isEnabled(), true);
    assert.equal(await page.locator("#pasteMapSelection").isDisabled(), true);

    await page.evaluate(() => {
        const prepare = Editor.prepareMapSelectionTransform;
        const placements = Editor.getMapPlacementData;
        Editor.selectionPreviewWork = {
            prepareCalls: 0, placementSnapshots: 0, prepare, placements,
        };
        Editor.prepareMapSelectionTransform = function (...args) {
            Editor.selectionPreviewWork.prepareCalls++;
            return prepare.apply(this, args);
        };
        Editor.getMapPlacementData = function (...args) {
            Editor.selectionPreviewWork.placementSnapshots++;
            return placements.apply(this, args);
        };
    });

    const start = await page.locator(
        '#map .cell[data-x="2"][data-y="2"]').boundingBox();
    const end = await page.locator(
        '#map .cell[data-x="3"][data-y="3"]').boundingBox();
    await page.mouse.move(start.x + start.width / 2,
        start.y + start.height / 2);
    await page.mouse.down();
    await page.mouse.move(end.x + end.width / 2,
        end.y + end.height / 2);
    assert.equal(await page.locator(
        ".cell.selection-transform-preview").count(), 2);
    assert.deepEqual(await page.locator(
        ".selection-transform-ghost").evaluateAll(elements => elements.map(
        element => element.dataset.textureId).sort()), ["moss-1", "stone-1"]);
    assert.equal(await page.locator(
        ".cell.selection-transform-source").count(), 2);
    assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()),
        false);
    await page.mouse.up();
    assert.deepEqual(await page.evaluate(() => {
        const work = Editor.selectionPreviewWork;
        Editor.prepareMapSelectionTransform = work.prepare;
        Editor.getMapPlacementData = work.placements;
        delete Editor.selectionPreviewWork;
        return { prepareCalls: work.prepareCalls,
            placementSnapshots: work.placementSnapshots };
    }), { prepareCalls: 1, placementSnapshots: 0 });
    assert.deepEqual(await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        const selected = Editor.getMapRegionSelectionCoordinates()
            .map(({ x, y }) => `${x},${y}`).sort();
        return {
            source: [map.getCell(2, 2).floorTextureId,
                map.getCell(4, 2).floorTextureId],
            destination: [map.getCell(3, 3).floorTextureId,
                map.getCell(5, 3).floorTextureId],
            gap: map.getCell(4, 3).floorTextureId,
            destinationFog: [map.getCell(3, 3).fogDensity,
                map.getCell(5, 3).fogDensity],
            selected,
            history: Editor.mapEditHistory.undo.length,
        };
    }), {
        source: ["dirt-1", "dirt-1"], destination: ["moss-1", "stone-1"],
        gap: "white", destinationFog: [0.7, 0.8],
        selected: ["3,3", "5,3"], history: 1,
    });
    const cellOnlyHistory = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        map.updateEntityPlacement("unrelated_selection_placement", {
            properties: { note: "edited later" },
        });
        const transactionMap = Editor.mapEditHistory.undo.at(-1).maps[0];
        let replacements = 0;
        const replace = map.replaceEntityPlacements;
        map.replaceEntityPlacements = function (...args) {
            replacements++;
            return replace.apply(this, args);
        };
        const undone = Editor.undoMapEdit();
        const redone = Editor.redoMapEdit();
        map.replaceEntityPlacements = replace;
        return { undone, redone, replacements,
            hasPlacementPayload:
                Object.hasOwn(transactionMap, "placementsBefore") ||
                Object.hasOwn(transactionMap, "placementsAfter"),
            entityId: map.getEntityPlacement(
                "unrelated_selection_placement")?.id,
            entityNote: map.getEntityPlacement(
                "unrelated_selection_placement")?.properties.note,
        };
    });
    assert.deepEqual(cellOnlyHistory, { undone: true, redone: true,
        replacements: 0, hasPlacementPayload: false,
        entityId: "unrelated_selection_placement",
        entityNote: "edited later" });
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    assert.deepEqual(await page.evaluate(() => ({
        values: [[2, 2], [4, 2], [3, 3], [5, 3]].map(([x, y]) =>
            Editor.getCurrentMap().getCell(x, y).floorTextureId),
        selected: Editor.getMapRegionSelectionCoordinates()
            .map(({ x, y }) => `${x},${y}`).sort(),
    })), { values: ["moss-1", "stone-1", "white", "white"],
        selected: ["2,2", "4,2"] });
    assert.equal(await page.evaluate(() => Editor.redoMapEdit()), true);

    const overlap = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        Editor.mapSelectionContentsScope = "all";
        const snapshot = Editor.createMapSelectionContentSnapshot();
        const prepared = Editor.prepareMapSelectionTransform(
            snapshot, map, 5, 3, "move");
        const moved = Editor.applyPreparedMapSelectionTransform(prepared,
            "Move selection", Editor.getShiftedMapSelectionState(
                snapshot, map, 5, 3));
        return {
            moved,
            values: [3, 5, 7].map(x => map.getCell(x, 3).floorTextureId),
            selected: Editor.getMapRegionSelectionCoordinates()
                .map(({ x, y }) => `${x},${y}`).sort(),
            history: Editor.mapEditHistory.undo.length,
            hasPlacementPayload: Object.hasOwn(
                Editor.mapEditHistory.undo.at(-1).maps[0],
                "placementsBefore"),
        };
    });
    assert.deepEqual(overlap, { moved: true,
        values: ["dirt-1", "moss-1", "stone-1"],
        selected: ["5,3", "7,3"], history: 2,
        hasPlacementPayload: false });
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    await page.evaluate(() => { Editor.mapSelectionContentsScope = "current"; });
    const rejected = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        const snapshot = Editor.createMapSelectionContentSnapshot();
        const before = JSON.stringify(map.toData());
        const prepared = Editor.prepareMapSelectionTransform(
            snapshot, map, 9, 7, "move");
        return { valid: prepared.valid, reason: prepared.reason,
            unchanged: before === JSON.stringify(map.toData()),
            history: Editor.mapEditHistory.undo.length };
    });
    assert.equal(rejected.valid, false);
    assert.match(rejected.reason, /outside/i);
    assert.equal(rejected.unchanged, true);
    assert.equal(rejected.history, 1);

    const cancelStart = await page.locator(
        '#map .cell[data-x="3"][data-y="3"]').boundingBox();
    const cancelEnd = await page.locator(
        '#map .cell[data-x="4"][data-y="4"]').boundingBox();
    await page.mouse.move(cancelStart.x + cancelStart.width / 2,
        cancelStart.y + cancelStart.height / 2);
    await page.mouse.down();
    await page.mouse.move(cancelEnd.x + cancelEnd.width / 2,
        cancelEnd.y + cancelEnd.height / 2);
    assert.equal(await page.locator(
        ".cell.selection-transform-preview").count(), 2);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.mouse.up();
    assert.deepEqual(await page.evaluate(() => ({
        values: [Editor.getCurrentMap().getCell(3, 3).floorTextureId,
            Editor.getCurrentMap().getCell(5, 3).floorTextureId],
        previews: document.querySelectorAll(
            ".cell.selection-transform-preview").length,
        history: Editor.mapEditHistory.undo.length,
    })), { values: ["moss-1", "stone-1"], previews: 0, history: 1 });

    await page.locator("#map").focus();
    await page.keyboard.press("Control+c");
    assert.equal(await page.locator("#pasteMapSelection").isEnabled(), true);
    assert.deepEqual(await page.evaluate(() => ({
        dirty: Editor.hasUnsavedWorldChanges(),
        clipboard: Editor.mapSelectionClipboard.cells.length,
        history: Editor.mapEditHistory.undo.length,
    })), { dirty: true, clipboard: 2, history: 1 });

    await page.evaluate(id => {
        Editor.selectMap(id);
        Editor.selectMapCell(1, 1);
    }, mapIds.destination);
    await page.locator("#map").focus();
    await page.keyboard.press("Control+v");
    assert.equal(await page.locator(
        ".cell.selection-transform-preview").count(), 0);
    assert.equal(await page.locator(".selection-transform-ghost").count(), 0);
    assert.deepEqual(await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        return {
            values: [map.getCell(1, 1).floorTextureId,
                map.getCell(3, 1).floorTextureId],
            gap: map.getCell(2, 1).floorTextureId,
            selection: Editor.getMapRegionSelectionCoordinates()
                .map(({ x, y }) => `${x},${y}`).sort(),
            clipboard: Editor.mapSelectionClipboard.cells.length,
            history: Editor.mapEditHistory.undo.length,
            preview: Editor.mapTransformPreview,
        };
    }), { values: ["moss-1", "stone-1"], gap: "dirt-1",
        selection: ["1,1", "3,1"], clipboard: 2, history: 2,
        preview: null });
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    assert.deepEqual(await page.evaluate(() => [
        Editor.getCurrentMap().getCell(1, 1).floorTextureId,
        Editor.getCurrentMap().getCell(3, 1).floorTextureId,
    ]), ["dirt-1", "dirt-1"]);
    assert.equal(await page.evaluate(() => Editor.redoMapEdit()), true);
    assert.deepEqual(await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        const revision = map.revision;
        const history = Editor.mapEditHistory.undo.length;
        const pasted = Editor.pasteMapSelection();
        return { pasted, revisionUnchanged: revision === map.revision,
            historyUnchanged: history === Editor.mapEditHistory.undo.length,
            selection: Editor.getMapRegionSelectionCoordinates()
                .map(({ x, y }) => `${x},${y}`).sort() };
    }), { pasted: false, revisionUnchanged: true, historyUnchanged: true,
        selection: ["1,1", "3,1"] });

    await page.evaluate(() => {
        Editor.clearMapRegionSelection();
        Editor.selectMapCell(2, 2);
    });
    await page.locator("#map").click({ button: "right", position: {
        x: 12, y: 12,
    } });
    await page.locator("#pasteMapSelection").click();
    assert.deepEqual(await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        const result = {
            values: [map.getCell(2, 2).floorTextureId,
                map.getCell(4, 2).floorTextureId],
            gap: map.getCell(3, 2).floorTextureId,
            selected: Editor.getMapRegionSelectionCoordinates()
                .map(({ x, y }) => `${x},${y}`).sort(),
            history: Editor.mapEditHistory.undo.length,
            clipboard: Editor.mapSelectionClipboard.cells.length,
            active: Boolean(Editor.mapTransformPreview),
            status: Editor.mapEditingStatus.message,
            ghosts: document.querySelectorAll(
                ".selection-transform-ghost").length,
        };
        Editor.undoMapEdit();
        return result;
    }), { values: ["moss-1", "stone-1"], gap: "dirt-1",
        selected: ["2,2", "4,2"], history: 3, clipboard: 2,
        active: false,
        status: "Pasted 2 cells. Current Layer Only: Terrain.",
        ghosts: 0 });

    const selectionAnchorPaste = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 2, y: 3 }, { x: 5, y: 4 },
        ]);
        Editor.selectMapCell(5, 4);
        const pasted = Editor.pasteMapSelection();
        const result = { pasted,
            values: [map.getCell(2, 3).floorTextureId,
                map.getCell(4, 3).floorTextureId],
            gap: map.getCell(3, 3).floorTextureId,
            selected: Editor.getMapRegionSelectionCoordinates()
                .map(({ x, y }) => `${x},${y}`).sort(),
            history: Editor.mapEditHistory.undo.length,
        };
        Editor.undoMapEdit();
        return result;
    });
    assert.deepEqual(selectionAnchorPaste, { pasted: true,
        values: ["moss-1", "stone-1"], gap: "dirt-1",
        selected: ["2,3", "4,3"], history: 3 });

    assert.deepEqual(await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        Editor.clearMapRegionSelection();
        Editor.mapSelection.x = -1;
        Editor.mapSelection.y = -1;
        const before = JSON.stringify(map.toData());
        const history = Editor.mapEditHistory.undo.length;
        const pasted = Editor.pasteMapSelection();
        const result = { pasted,
            unchanged: before === JSON.stringify(map.toData()),
            historyUnchanged: history === Editor.mapEditHistory.undo.length };
        Editor.selectMapCell(1, 1);
        return result;
    }), { pasted: false, unchanged: true, historyUnchanged: true });

    const effectPreviews = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        map.updateCell(1, 1, {
            ambientLight: { r: 0.2, g: 0.4, b: 0.6 },
            atmosphericParticles: { density: 0.7, color: {
                r: 1, g: 0.5, b: 0.25 }, opacity: 0.8, size: 3 },
        });
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([
            { x: 1, y: 1 }, { x: 3, y: 1 },
        ]);
        Editor.selectMapCell(1, 1);
        const inspect = (layer, datasetName) => {
            Editor.setMapEditingLayer(layer);
            Editor.mapSelectionContentsScope = "current";
            const before = JSON.stringify(map.toData());
            Editor.beginMapSelectionMove({ x: 1, y: 1 });
            Editor.updateMapTransformPreview({ x: 1, y: 3 });
            const values = [...document.querySelectorAll(
                ".selection-transform-ghost")].map(
                element => element.dataset[datasetName]);
            const unchanged = before === JSON.stringify(map.toData());
            Editor.cancelMapSelectionTransform({ announce: false });
            return { values, unchanged };
        };
        return {
            lighting: inspect("lighting", "ambientLight"),
            particles: inspect("particles", "particleDensity"),
            fog: inspect("fog", "fogDensity"),
        };
    });
    assert.deepEqual(effectPreviews.lighting.values, [
        '{"r":0.2,"g":0.4,"b":0.6}', '{"r":1,"g":1,"b":1}',
    ]);
    assert.deepEqual(effectPreviews.particles.values, ["0.7", "0"]);
    assert.deepEqual(effectPreviews.fog.values, ["0", "0"]);
    assert.equal(effectPreviews.lighting.unchanged, true);
    assert.equal(effectPreviews.particles.unchanged, true);
    assert.equal(effectPreviews.fog.unchanged, true);

    const fogOnly = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        map.updateCell(1, 1, { fogDensity: 0.3 });
        map.updateCell(3, 1, { fogDensity: 0.6 });
        map.updateCell(1, 3, { floorTextureId: "white", fogDensity: 0.8 });
        map.updateCell(3, 3, { floorTextureId: "white", fogDensity: 0.9 });
        Editor.setMapEditingLayer("fog");
        Editor.mapSelectionContentsScope = "current";
        const snapshot = Editor.createMapSelectionContentSnapshot();
        const prepared = Editor.prepareMapSelectionTransform(
            snapshot, map, 1, 3, "move");
        const moved = Editor.applyPreparedMapSelectionTransform(prepared,
            "Move fog", Editor.getShiftedMapSelectionState(
                snapshot, map, 1, 3));
        return { moved,
            fog: [[1, 1], [3, 1], [1, 3], [3, 3]].map(([x, y]) =>
                map.getCell(x, y).fogDensity),
            terrain: [[1, 1], [3, 1], [1, 3], [3, 3]].map(([x, y]) =>
                map.getCell(x, y).floorTextureId),
            history: Editor.mapEditHistory.undo.length };
    });
    assert.deepEqual(fogOnly, { moved: true, fog: [0, 0, 0.3, 0.6],
        terrain: ["moss-1", "stone-1", "white", "white"], history: 3 });
    const effectHistoryIsolation = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        let replacements = 0;
        const replace = map.replaceEntityPlacements;
        map.replaceEntityPlacements = function (...args) {
            replacements++;
            return replace.apply(this, args);
        };
        const results = [{
            layer: "fog",
            payload: Object.hasOwn(
                Editor.mapEditHistory.undo.at(-1).maps[0],
                "placementsBefore"),
            undo: Editor.undoMapEdit(),
        }];
        for (const layer of ["lighting", "particles"]) {
            Editor.setMapEditingLayer(layer);
            Editor.mapSelectionContentsScope = "current";
            const snapshot = Editor.createMapSelectionContentSnapshot();
            const prepared = Editor.prepareMapSelectionTransform(
                snapshot, map, 1, 3, "move");
            const applied = Editor.applyPreparedMapSelectionTransform(
                prepared, `Move ${layer}`,
                Editor.getShiftedMapSelectionState(
                    snapshot, map, 1, 3));
            const transaction = Editor.mapEditHistory.undo.at(-1);
            const payload = Object.hasOwn(transaction.maps[0],
                "placementsBefore");
            const undo = Editor.undoMapEdit();
            const redo = Editor.redoMapEdit();
            const finalUndo = Editor.undoMapEdit();
            results.push({ layer, applied, payload, undo, redo, finalUndo });
        }
        map.replaceEntityPlacements = replace;
        return { replacements, results };
    });
    assert.equal(effectHistoryIsolation.replacements, 0);
    assert.deepEqual(effectHistoryIsolation.results, [
        { layer: "fog", payload: false, undo: true },
        { layer: "lighting", applied: true, payload: false,
            undo: true, redo: true, finalUndo: true },
        { layer: "particles", applied: true, payload: false,
            undo: true, redo: true, finalUndo: true },
    ]);

    const lightingHistory = await page.evaluate(() => {
        const map = Editor.createNewMap(
            Editor.currentRegionId, "Lighting history", 9, 8);
        Editor.selectMap(map.id);
        Editor.setMapEditingLayer("lighting");
        Editor.setMapEditingTool("select");
        Editor.mapSelectionContentsScope = "current";
        const light = (r, g = 0, b = 0) => ({ r, g, b });
        const read = coordinates => coordinates.map(([x, y]) =>
            structuredClone(map.getCell(x, y).ambientLight));
        const select = coordinates => {
            Editor.clearMapRegionSelection();
            Editor.applyCoordinatesToMapRegionSelection(
                coordinates.map(([x, y]) => ({ x, y })));
            Editor.selectMapCell(coordinates[0][0], coordinates[0][1]);
        };

        map.updateCell(1, 1, { ambientLight: light(0.9, 0.1, 0.1) });
        select([[1, 1]]);
        Editor.copyMapRegionSelection();
        Editor.clearMapEditHistory();
        const disjointApplied = [[2, 2], [4, 2], [6, 2]].map(([x, y]) => {
            select([[x, y]]);
            return Editor.pasteMapSelection();
        });
        const disjointTransaction = Editor.mapEditHistory.undo.at(-1);
        const disjointCoordinates = disjointTransaction.maps[0].after.map(
            entry => `${entry.x},${entry.y}`);
        const disjointProperties = disjointTransaction.maps[0].cellProperties;
        const disjointUndo = Editor.undoMapEdit();
        const disjointAfterUndo = read([[2, 2], [4, 2], [6, 2]]);
        const disjointRedo = Editor.redoMapEdit();

        Editor.clearMapEditHistory();
        map.updateCell(1, 4, { ambientLight: light(0.8, 0.1, 0.1) });
        map.updateCell(2, 4, { ambientLight: light(0.1, 0.8, 0.1) });
        select([[1, 4], [2, 4]]);
        Editor.copyMapRegionSelection();
        const overlapA = Editor.pasteMapSelection({ x: 3, y: 4 });
        map.updateCell(1, 4, { ambientLight: light(0.1, 0.1, 0.8) });
        map.updateCell(2, 4, { ambientLight: light(0.8, 0.8, 0.1) });
        select([[1, 4], [2, 4]]);
        Editor.copyMapRegionSelection();
        const overlapB = Editor.pasteMapSelection({ x: 4, y: 4 });
        const overlapUndoB = Editor.undoMapEdit();
        const overlapAfterUndoB = read([[3, 4], [4, 4], [5, 4]]);
        const overlapUndoA = Editor.undoMapEdit();
        const overlapAfterUndoA = read([[3, 4], [4, 4], [5, 4]]);
        const overlapRedoA = Editor.redoMapEdit();
        const overlapRedoB = Editor.redoMapEdit();
        const overlapAfterRedo = read([[3, 4], [4, 4], [5, 4]]);

        Editor.clearMapEditHistory();
        map.updateCell(2, 6, {
            ambientLight: light(0.2, 0.2, 0.2), fogDensity: 0.1,
        });
        select([[1, 1]]);
        Editor.copyMapRegionSelection();
        const fogPaste = Editor.pasteMapSelection({ x: 2, y: 6 });
        map.updateCell(2, 6, { fogDensity: 0.75,
            fogColor: { r: 0.2, g: 0.3, b: 0.4 } });
        const fogUndo = Editor.undoMapEdit();
        const fogAfterUndo = map.getCell(2, 6).toData();
        const fogRedo = Editor.redoMapEdit();
        const fogAfterRedo = map.getCell(2, 6).toData();

        Editor.clearMapEditHistory();
        map.updateCell(3, 6, { ambientLight: light(0.3, 0.3, 0.3) });
        const conflictPaste = Editor.pasteMapSelection({ x: 3, y: 6 });
        map.updateCell(3, 6, { ambientLight: light(0.4, 0.5, 0.6) });
        const conflictUndo = Editor.undoMapEdit();
        const conflictValue = structuredClone(
            map.getCell(3, 6).ambientLight);
        const conflictHistory = Editor.mapEditHistory.undo.length;

        return { disjointApplied, disjointCoordinates, disjointProperties,
            disjointUndo, disjointAfterUndo, disjointRedo,
            overlapA, overlapB, overlapUndoB, overlapAfterUndoB,
            overlapUndoA, overlapAfterUndoA, overlapRedoA, overlapRedoB,
            overlapAfterRedo, fogPaste, fogUndo, fogRedo,
            fogUndoLight: fogAfterUndo.ambientLight,
            fogUndoDensity: fogAfterUndo.fogDensity,
            fogUndoColor: fogAfterUndo.fogColor,
            fogRedoLight: fogAfterRedo.ambientLight,
            fogRedoDensity: fogAfterRedo.fogDensity,
            conflictPaste, conflictUndo, conflictValue, conflictHistory };
    });
    assert.deepEqual(lightingHistory.disjointApplied, [true, true, true]);
    assert.deepEqual(lightingHistory.disjointCoordinates, ["6,2"]);
    assert.deepEqual(lightingHistory.disjointProperties, ["ambientLight"]);
    assert.equal(lightingHistory.disjointUndo, true);
    assert.deepEqual(lightingHistory.disjointAfterUndo, [
        { r: 0.9, g: 0.1, b: 0.1 },
        { r: 0.9, g: 0.1, b: 0.1 },
        { r: 1, g: 1, b: 1 },
    ]);
    assert.equal(lightingHistory.disjointRedo, true);
    assert.equal(lightingHistory.overlapA, true);
    assert.equal(lightingHistory.overlapB, true);
    assert.equal(lightingHistory.overlapUndoB, true);
    assert.deepEqual(lightingHistory.overlapAfterUndoB, [
        { r: 0.8, g: 0.1, b: 0.1 },
        { r: 0.1, g: 0.8, b: 0.1 },
        { r: 1, g: 1, b: 1 },
    ]);
    assert.equal(lightingHistory.overlapUndoA, true);
    assert.deepEqual(lightingHistory.overlapAfterUndoA, [
        { r: 1, g: 1, b: 1 }, { r: 1, g: 1, b: 1 },
        { r: 1, g: 1, b: 1 },
    ]);
    assert.equal(lightingHistory.overlapRedoA, true);
    assert.equal(lightingHistory.overlapRedoB, true);
    assert.deepEqual(lightingHistory.overlapAfterRedo, [
        { r: 0.8, g: 0.1, b: 0.1 },
        { r: 0.1, g: 0.1, b: 0.8 },
        { r: 0.8, g: 0.8, b: 0.1 },
    ]);
    assert.equal(lightingHistory.fogPaste, true);
    assert.equal(lightingHistory.fogUndo, true);
    assert.equal(lightingHistory.fogRedo, true);
    assert.deepEqual(lightingHistory.fogUndoLight,
        { r: 0.2, g: 0.2, b: 0.2 });
    assert.equal(lightingHistory.fogUndoDensity, 0.75);
    assert.deepEqual(lightingHistory.fogUndoColor,
        { r: 0.2, g: 0.3, b: 0.4 });
    assert.deepEqual(lightingHistory.fogRedoLight,
        { r: 0.9, g: 0.1, b: 0.1 });
    assert.equal(lightingHistory.fogRedoDensity, 0.75);
    assert.equal(lightingHistory.conflictPaste, true);
    assert.equal(lightingHistory.conflictUndo, false);
    assert.deepEqual(lightingHistory.conflictValue,
        { r: 0.4, g: 0.5, b: 0.6 });
    assert.equal(lightingHistory.conflictHistory, 1);

    const entityResult = await page.evaluate(id => {
        Editor.selectMap(id);
        World.setEntityDefinition({ id: "selection_crate",
            name: "Selection crate", scripts: {} });
        World.setPartyMemberDefinition({ id: "selection_ally",
            name: "Selection ally", scripts: {} });
        const map = Editor.getCurrentMap();
        map.updateCell(6, 5, { floorTextureId: "moss-1",
            fogDensity: 0.5 });
        const placement = map.addEntityPlacement(
            "selection_crate", 6, 5, {
                id: "selection_original", direction: 2,
                variables: { value: 7 }, properties: { locked: true },
                scripts: {}, party: [{ id: "selection_member",
                    definitionId: "selection_ally", overrides: { hp: 4 },
                    scripts: {} }],
            });
        Editor.mapSelectionContentsScope = "all";
        Editor.setMapEditingLayer("terrain");
        Editor.setMapEditingTool("select");
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([{ x: 6, y: 5 }]);
        Editor.selectMapCell(6, 5);
        Editor.clearMapEditHistory();
        const snapshot = Editor.createMapSelectionContentSnapshot();
        Editor.beginMapSelectionMove({ x: 6, y: 5 });
        Editor.updateMapTransformPreview({ x: 7, y: 5 });
        const $ghost = document.querySelector(
            '.cell[data-x="7"][data-y="5"] .selection-transform-ghost');
        const preview = {
            entityCount: $ghost?.dataset.entityCount,
            textureId: $ghost?.dataset.textureId,
            hasMarker: Boolean($ghost?.querySelector(
                ".entity-placement-ghost")),
        };
        Editor.cancelMapSelectionTransform({ announce: false });
        const prepared = Editor.prepareMapSelectionTransform(
            snapshot, map, 7, 5, "move");
        const moved = Editor.applyPreparedMapSelectionTransform(prepared,
            "Move selection", Editor.getShiftedMapSelectionState(
                snapshot, map, 7, 5));
        const movedPlacement = map.getEntityPlacement(placement.id);
        return { moved, preview, id: movedPlacement.id, x: movedPlacement.x,
            memberId: movedPlacement.party[0].id,
            variables: structuredClone(movedPlacement.variables),
            sourceFloor: map.getCell(6, 5).floorTextureId,
            destinationFloor: map.getCell(7, 5).floorTextureId };
    }, mapIds.source);
    assert.deepEqual(entityResult, { moved: true,
        preview: { entityCount: "1", textureId: "moss-1", hasMarker: true },
        id: "selection_original",
        x: 7, memberId: "selection_member", variables: { value: 7 },
        sourceFloor: "dirt-1", destinationFloor: "moss-1" });
    assert.deepEqual(await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        const replace = map.replaceEntityPlacements;
        let calls = 0;
        map.replaceEntityPlacements = function (...args) {
            calls++;
            const result = replace.apply(this, args);
            return calls === 1 ? false : result;
        };
        const undone = Editor.undoMapEdit();
        map.replaceEntityPlacements = replace;
        return { undone, calls,
            x: map.getEntityPlacement("selection_original").x,
            history: Editor.mapEditHistory.undo.length };
    }), { undone: false, calls: 2, x: 7, history: 1 });
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    assert.deepEqual(await page.evaluate(() => {
        const placement = Editor.getCurrentMap().getEntityPlacement(
            "selection_original");
        return { x: placement.x, memberId: placement.party[0].id };
    }), { x: 6, memberId: "selection_member" });
    assert.equal(await page.evaluate(() => Editor.redoMapEdit()), true);

    const copiedEntity = await page.evaluate(() => {
        Editor.copyMapRegionSelection();
        const pasted = Editor.pasteMapSelection({ x: 5, y: 6 });
        const placements = Editor.getCurrentMap().getEntityPlacementsAt(5, 6);
        return { pasted, count: placements.length,
            id: placements[0]?.id, memberId: placements[0]?.party[0]?.id,
            originalExists: Boolean(Editor.getCurrentMap()
                .getEntityPlacement("selection_original")) };
    });
    assert.equal(copiedEntity.pasted, true);
    assert.equal(copiedEntity.count, 1);
    assert.notEqual(copiedEntity.id, "selection_original");
    assert.notEqual(copiedEntity.memberId, "selection_member");
    assert.equal(copiedEntity.originalExists, true);

    const cutEntity = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        const copied = map.getEntityPlacementsAt(5, 6)[0];
        const placementId = copied.id;
        const assignmentId = copied.party[0].id;
        const cut = Editor.cutMapRegionSelection();
        const removed = ! map.getEntityPlacement(placementId);
        const historyAfterCut = Editor.mapEditHistory.undo.length;
        const undone = Editor.undoMapEdit();
        const restored = map.getEntityPlacement(placementId);
        const redone = Editor.redoMapEdit();
        return { cut, removed, historyAfterCut, undone, redone,
            restoredId: restored?.id,
            restoredAssignmentId: restored?.party[0]?.id,
            removedAgain: ! map.getEntityPlacement(placementId),
            clipboardPlacementId: Editor.mapSelectionClipboard.placements[0].id,
            placementId, assignmentId };
    });
    assert.equal(cutEntity.cut, true);
    assert.equal(cutEntity.removed, true);
    assert.equal(cutEntity.historyAfterCut, 3);
    assert.equal(cutEntity.undone, true);
    assert.equal(cutEntity.redone, true);
    assert.equal(cutEntity.restoredId, cutEntity.placementId);
    assert.equal(cutEntity.restoredAssignmentId, cutEntity.assignmentId);
    assert.equal(cutEntity.removedAgain, true);
    assert.equal(cutEntity.clipboardPlacementId, cutEntity.placementId);

    const crossMapEntity = await page.evaluate(({ source, destination }) => {
        const sourceMap = World.getMap(source);
        const sourceBefore = JSON.stringify(sourceMap.toData());
        const copiedId = Editor.mapSelectionClipboard.placements[0].id;
        const copiedMemberId =
            Editor.mapSelectionClipboard.placements[0].party[0].id;
        Editor.selectMap(destination);
        const committed = Editor.pasteMapSelection({ x: 6, y: 6 });
        const destinationMap = Editor.getCurrentMap();
        const placement = destinationMap.getEntityPlacementsAt(6, 6).at(-1);
        const pastedId = placement?.id;
        const pastedMemberId = placement?.party[0]?.id;
        const undone = Editor.undoMapEdit();
        const removedByUndo = ! destinationMap.getEntityPlacement(pastedId);
        const redone = Editor.redoMapEdit();
        const restored = destinationMap.getEntityPlacement(pastedId);
        const sourceUnchanged = sourceBefore === JSON.stringify(
            sourceMap.toData());
        Editor.selectMap(source);
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([{ x: 7, y: 5 }]);
        Editor.selectMapCell(7, 5);
        return { committed, undone, removedByUndo, redone, sourceUnchanged,
            pastedId, pastedMemberId, copiedId, copiedMemberId,
            restoredId: restored?.id,
            restoredMemberId: restored?.party[0]?.id };
    }, mapIds);
    assert.equal(crossMapEntity.committed, true);
    assert.equal(crossMapEntity.undone, true);
    assert.equal(crossMapEntity.removedByUndo, true);
    assert.equal(crossMapEntity.redone, true);
    assert.equal(crossMapEntity.sourceUnchanged, true);
    assert.notEqual(crossMapEntity.pastedId, crossMapEntity.copiedId);
    assert.notEqual(crossMapEntity.pastedMemberId,
        crossMapEntity.copiedMemberId);
    assert.equal(crossMapEntity.restoredId, crossMapEntity.pastedId);
    assert.equal(crossMapEntity.restoredMemberId,
        crossMapEntity.pastedMemberId);

    const atomicFailure = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        Editor.mapSelectionContentsScope = "all";
        const snapshot = Editor.createMapSelectionContentSnapshot();
        const prepared = Editor.prepareMapSelectionTransform(
            snapshot, map, 6, 5, "move");
        const before = JSON.stringify(map.toData());
        const history = Editor.mapEditHistory.undo.length;
        const replace = map.replaceEntityPlacements;
        let calls = 0;
        map.replaceEntityPlacements = function (...args) {
            calls++;
            const result = replace.apply(this, args);
            return calls === 1 ? false : result;
        };
        const applied = Editor.applyPreparedMapSelectionTransform(
            prepared, "Rejected mixed move",
            Editor.getShiftedMapSelectionState(snapshot, map, 6, 5));
        map.replaceEntityPlacements = replace;
        return { applied, calls,
            unchanged: before === JSON.stringify(map.toData()),
            historyUnchanged: history === Editor.mapEditHistory.undo.length,
        };
    });
    assert.deepEqual(atomicFailure, { applied: false, calls: 2,
        unchanged: true, historyUnchanged: true });

    assert.equal(await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        const first = map.addEntityPlacement("selection_crate", 1, 1, {
            id: "lifecycle_probe", scripts: {}, party: [{
                id: "lifecycle_member", definitionId: "selection_ally",
                scripts: {},
            }],
        });
        const removed = map.removeEntityPlacement(first.id);
        const replacement = map.addEntityPlacement(
            "selection_crate", 1, 1, {
                id: "lifecycle_probe", scripts: {}, party: [{
                    id: "lifecycle_member", definitionId: "selection_ally",
                    scripts: {},
                }],
            });
        map.removeEntityPlacement(replacement.id);
        return removed && replacement.id === "lifecycle_probe" &&
            replacement.party[0].id === "lifecycle_member";
    }), true);

    const focusSafety = await page.evaluate(() => {
        const input = document.getElementById("entitySource_act");
        document.getElementById("mapEntityInspector").hidden = false;
        input.value = "selected text";
        input.focus();
        input.select();
        return {
            focused: document.activeElement === input,
            clipboard: JSON.stringify(Editor.mapSelectionClipboard),
            history: Editor.mapEditHistory.undo.length,
        };
    });
    assert.equal(focusSafety.focused, true);
    await page.keyboard.press("Control+x");
    assert.deepEqual(await page.evaluate(() => ({
        focused: document.activeElement ===
            document.getElementById("entitySource_act"),
        clipboard: JSON.stringify(Editor.mapSelectionClipboard),
        history: Editor.mapEditHistory.undo.length,
    })), focusSafety);

    const blocked = await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        map.setEntrance(3, 4, 0);
        const cell = map.getCell(7, 5).toData();
        map.setCell(7, 5, "wall", { ...cell, isWall: true,
            wallTextureIds: { north: "stone-1", east: "stone-1",
                south: "stone-1", west: "stone-1" } });
        Editor.clearMapRegionSelection();
        Editor.applyCoordinatesToMapRegionSelection([{ x: 7, y: 5 }]);
        Editor.mapSelectionContentsScope = "current";
        Editor.setMapEditingLayer("terrain");
        const snapshot = Editor.createMapSelectionContentSnapshot();
        const before = map.getCell(3, 4).toData();
        const prepared = Editor.prepareMapSelectionTransform(
            snapshot, map, 3, 4, "paste");
        Editor.mapSelectionClipboard = structuredClone(snapshot);
        const history = Editor.mapEditHistory.undo.length;
        const committed = Editor.pasteMapSelection({ x: 3, y: 4 });
        const invalidCells = document.querySelectorAll(
            ".selection-transform-preview-invalid").length;
        const historyUnchanged = history === Editor.mapEditHistory.undo.length;
        return { valid: prepared.valid, reason: prepared.reason,
            invalidCells, committed, historyUnchanged,
            unchanged: JSON.stringify(before) ===
                JSON.stringify(map.getCell(3, 4).toData()) };
    });
    assert.equal(blocked.valid, false);
    assert.match(blocked.reason, /entrance/i);
    assert.equal(blocked.invalidCells, 0);
    assert.equal(blocked.committed, false);
    assert.equal(blocked.historyUnchanged, true);
    assert.equal(blocked.unchanged, true);

    const largePreview = await page.evaluate(() => {
        const map = Editor.createNewMap(Editor.currentRegionId,
            "Large selection preview", 200, 200);
        Editor.selectMap(map.id);
        for (let index = 0; index < 100; index++) {
            map.addEntityPlacement("selection_crate",
                100 + index % 10, 100 + Math.floor(index / 10), {
                    id: `large_unrelated_${index}`, scripts: {},
                });
        }
        Editor.setMapEditingLayer("terrain");
        Editor.setMapEditingTool("select");
        Editor.mapSelectionContentsScope = "current";
        const coordinates = [];
        for (let y = 20; y < 52; y++) {
            for (let x = 20; x < 52; x++) coordinates.push({ x, y });
        }
        Editor.applyCoordinatesToMapRegionSelection(coordinates);
        Editor.selectMapCell(20, 20);
        Editor.clearMapEditHistory();
        const prepare = Editor.prepareMapSelectionTransform;
        const placements = Editor.getMapPlacementData;
        let prepareCalls = 0;
        let placementSnapshots = 0;
        Editor.prepareMapSelectionTransform = function (...args) {
            prepareCalls++;
            return prepare.apply(this, args);
        };
        Editor.getMapPlacementData = function (...args) {
            placementSnapshots++;
            return placements.apply(this, args);
        };
        const revision = map.revision;
        Editor.beginMapSelectionMove({ x: 20, y: 20 });
        for (let index = 0; index < 100; index++) {
            Editor.updateMapTransformPreview({
                x: 21 + index % 2,
                y: 21 + Math.floor(index / 2) % 2,
            });
        }
        const ghostCount = document.querySelectorAll(
            ".selection-transform-ghost").length;
        Editor.cancelMapSelectionTransform({ announce: false });
        Editor.prepareMapSelectionTransform = prepare;
        Editor.getMapPlacementData = placements;
        return { prepareCalls, placementSnapshots, ghostCount,
            revisionUnchanged: revision === map.revision,
            history: Editor.mapEditHistory.undo.length,
            remainingGhosts: document.querySelectorAll(
                ".selection-transform-ghost").length };
    });
    assert.deepEqual(largePreview, { prepareCalls: 0,
        placementSnapshots: 0, ghostCount: 1024,
        revisionUnchanged: true, history: 0, remainingGhosts: 0 });

    assert.deepEqual(errors, []);
});
