"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const {
    getEditorBrowser,
    launchEditorBrowser,
} = require("../../helpers/editorBrowser.cjs");

const browserType = getEditorBrowser();

test("grouped entity drag preserves focus and commits one undoable move", {
    skip: ! browserType && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (request, response) => {
        const pathname = new URL(request.url, "http://localhost").pathname;
        const filename = path.resolve(root, `.${pathname}`);
        if (! filename.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            const content = await fs.readFile(filename);
            const contentType = {
                ".js": "text/javascript",
                ".css": "text/css",
                ".html": "text/html",
                ".woff": "font/woff",
            }[path.extname(filename)] ?? "application/octet-stream";
            response.setHeader("Content-Type", contentType);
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

    const page = await browser.newPage({
        viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(
        `http://127.0.0.1:${server.address().port}/editor.html`
    );
    await page.waitForFunction(() =>
        Editor.informationArchitecture.initialized
    );
    await page.locator('label[for="tabMap"]').click();
    await page.getByRole("tab", { name: "Edit" }).click();
    await page.evaluate(() => {
        const gameMap = Editor.createNewMap(
            Editor.currentRegionId, "Entity group movement", 12, 10
        );
        Editor.selectMap(gameMap.id);
        World.setEntityDefinition({
            id: "drag_group_crate",
            name: "Group crate",
            scripts: {},
        });
        for (const [id, x, y] of [
            ["drag_group_a", 3, 3],
            ["drag_group_b", 4, 3],
            ["drag_group_other", 8, 7],
        ]) {
            gameMap.addEntityPlacement("drag_group_crate", x, y, {
                id,
                scripts: {},
            });
        }
        Editor.setMapEditingLayer("entities");
        Editor.setMapEditingTool("select");
        // A grouped entity move must not depend on a valid terrain reset.
        Editor.getFloorResetTextureId = () => "nonexistent_floor";
        Editor.clearMapRegionSelection();
        Editor.clearMapEditHistory();
        Editor.renderMap();
    });

    const cellCenter = async (x, y) => {
        const bounds = await page.locator(
            `#map .cell[data-x="${x}"][data-y="${y}"]`
        ).boundingBox();
        assert.ok(bounds);
        return {
            x: bounds.x + bounds.width / 2,
            y: bounds.y + bounds.height / 2,
        };
    };
    const placements = () => page.evaluate(() =>
        Editor.getMapPlacementData().map(({ id, x, y }) => ({ id, x, y }))
    );

    // Select separate entity cells through the same modified clicks as users.
    await page.keyboard.down("Control");
    for (const [x, y] of [[3, 3], [4, 3]]) {
        await page.locator(
            `#map .cell[data-x="${x}"][data-y="${y}"] ` +
                ".entity-placement-preview"
        ).click();
    }
    await page.keyboard.up("Control");
    assert.equal(await page.evaluate(() =>
        Editor.mapSelectionContentsScope
    ), "current");
    assert.equal(await page.evaluate(() =>
        Editor.mapRegionSelection.count
    ), 2);

    const start = await cellCenter(3, 3);
    const end = await cellCenter(5, 4);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 8 });

    const duringDrag = await page.evaluate(() => ({
        kind: Editor.mapSelectionGesture?.kind,
        focusedCell: [Editor.mapSelection.x, Editor.mapSelection.y],
        focusedEntityId: Editor.mapSelection.entityPlacementId,
        previewValid: Editor.mapTransformPreview?.valid,
        ghostCount: document.querySelectorAll(
            ".selection-transform-ghost"
        ).length,
    }));
    assert.deepEqual(duringDrag, {
        kind: "move",
        focusedCell: [4, 3],
        focusedEntityId: "drag_group_b",
        previewValid: true,
        ghostCount: 2,
    });
    await page.mouse.up();

    assert.deepEqual(await placements(), [
        { id: "drag_group_other", x: 8, y: 7 },
        { id: "drag_group_a", x: 5, y: 4 },
        { id: "drag_group_b", x: 6, y: 4 },
    ]);
    assert.deepEqual(await page.evaluate(() => ({
        count: Editor.mapRegionSelection.count,
        selected: Editor.getMapRegionSelectionCoordinates(),
        history: Editor.mapEditHistory.undo.length,
        activePreview: Boolean(Editor.mapTransformPreview),
    })), {
        count: 2,
        selected: [{ x: 5, y: 4 }, { x: 6, y: 4 }],
        history: 1,
        activePreview: false,
    });

    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    assert.deepEqual((await placements()).slice(0, 2), [
        { id: "drag_group_a", x: 3, y: 3 },
        { id: "drag_group_b", x: 4, y: 3 },
    ]);
    assert.equal(await page.evaluate(() => Editor.redoMapEdit()), true);
    assert.deepEqual((await placements()).slice(-2), [
        { id: "drag_group_a", x: 5, y: 4 },
        { id: "drag_group_b", x: 6, y: 4 },
    ]);
    // Firefox may release pointer capture before delivering pointerup to the
    // map. The window-level release handler must still commit the drag.
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    await page.evaluate(() => {
        const $map = document.getElementById("map");
        $map.addEventListener("pointerdown", event => {
            window.groupDragPointerId = event.pointerId;
        }, { once: true });
    });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 8 });
    assert.equal(await page.evaluate(() =>
        Editor.mapTransformPreview?.valid), true);
    await page.evaluate(() => {
        const $map = document.getElementById("map");
        $map.releasePointerCapture(window.groupDragPointerId);
    });
    await page.mouse.up();
    assert.deepEqual((await placements()).slice(-2), [
        { id: "drag_group_a", x: 5, y: 4 },
        { id: "drag_group_b", x: 6, y: 4 },
    ]);

    // The preview overlay or map shell may be the topmost hit-test target.
    // Map coordinates must not rely on document.elementFromPoint at release.
    assert.equal(await page.evaluate(() => Editor.undoMapEdit()), true);
    await page.evaluate(() => {
        window.originalElementFromPoint =
            document.elementFromPoint.bind(document);
        document.elementFromPoint = () => document.getElementById("map");
    });
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 8 });
    await page.mouse.up();
    await page.evaluate(() => {
        document.elementFromPoint = window.originalElementFromPoint;
        delete window.originalElementFromPoint;
    });
    assert.deepEqual((await placements()).slice(-2), [
        { id: "drag_group_a", x: 5, y: 4 },
        { id: "drag_group_b", x: 6, y: 4 },
    ]);
    assert.equal(await page.evaluate(() =>
        Editor.mapEditHistory.undo.length), 1);
    assert.deepEqual(errors, []);
});
