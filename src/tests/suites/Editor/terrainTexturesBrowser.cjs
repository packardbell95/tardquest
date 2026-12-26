"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();
const starterIds = ["dirt-1", "dirt-2", "dirt-3", "moss-1", "moss-2", "moss-3",
    "stone-1", "stone-2", "stone-3", "white"];

test("starter textures and Terrain editing are World-owned", {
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
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture.initialized);

    await context.test("new Worlds contain ordinary packaged starter assets",
        async () => {
            const result = await page.evaluate(async () => {
                const ids = World.getTextureDefinitions().map(({ id }) => id)
                    .sort();
                const definitions = Object.fromEntries(ids.map(id => {
                    const definition = World.getTextureDefinition(id);
                    return [id, { width: definition.width,
                        height: definition.height, src: definition.src,
                        labels: definition.labels }];
                }));
                const map = World.maps[0];
                const floor = map.getCell(1, 1);
                const wall = map.getCell(0, 0);
                const renderedFloor = document.querySelector(
                    '.cell[data-x="1"][data-y="1"] .surface-floor');
                const renderedCoveredFloor = document.querySelector(
                    '.cell[data-x="0"][data-y="0"] .surface-floor');
                const packageBlob = await TardQuestWorldPackage.create(
                    World.toData(),
                    { assetStore: Editor.worldFileEditing.assetStore }
                );
                const archive = await TardQuestZipArchive.open(packageBlob);
                const data = JSON.parse(await archive.text("world.json"));
                const reopened = await TardQuestWorldPackage.open(packageBlob);
                const pixelsMatch = async (blob, id) => {
                    const image = await createImageBitmap(blob);
                    const canvas = document.createElement("canvas");
                    canvas.width = canvas.height = 32;
                    const context = canvas.getContext("2d");
                    context.drawImage(image, 0, 0);
                    image.close();
                    const pixels = context.getImageData(0, 0, 32, 32).data;
                    return StarterTextureGenerator.createPixels(id).every(
                        (value, index) => pixels[index] === value);
                };
                const packaged = {};
                for (const id of ids) {
                    const source = data.textureDefinitions[id].src;
                    const blob = await archive.blob(source);
                    packaged[id] = { source, size: blob.size,
                        pixelsMatch: await pixelsMatch(blob, id),
                        reloadedPixelsMatch: await pixelsMatch(await fetch(
                            reopened.worldData.textureDefinitions[id].src)
                            .then(response => response.blob()), id),
                        signature: [...new Uint8Array(
                            await blob.slice(0, 8).arrayBuffer())] };
                }
                reopened.assetStore.close();
                return { ids, definitions, packaged,
                    renderedFloorTextureId:
                        renderedFloor?.dataset.textureId ?? null,
                    renderedCoveredFloorTextureId:
                        renderedCoveredFloor?.dataset.textureId ?? null,
                    renderedCoveredFloorMarked: renderedCoveredFloor?.classList
                        .contains("surface-under-wall") ?? false,
                    floor: { isWall: floor.isWall,
                        floorTextureId: floor.floorTextureId,
                        ceilingTextureId: floor.ceilingTextureId },
                    wall: { isWall: wall.isWall,
                        floorTextureId: wall.floorTextureId,
                        wallTextureIds: { ...wall.wallTextureIds },
                        ceilingTextureId: wall.ceilingTextureId } };
            });
            assert.deepEqual(result.ids, starterIds);
            for (const id of result.ids) {
                assert.equal(result.definitions[id].width, 32);
                assert.equal(result.definitions[id].height, 32);
                assert.match(result.definitions[id].src, /^blob:/);
                assert.deepEqual(result.definitions[id].labels, ["Starter"]);
                assert.match(result.packaged[id].source,
                    new RegExp(`^assets/surfaces/${id}\\.png$`));
                assert.ok(result.packaged[id].size > 0);
                assert.equal(result.packaged[id].pixelsMatch, true, id);
                assert.equal(result.packaged[id].reloadedPixelsMatch, true, id);
                assert.deepEqual(result.packaged[id].signature,
                    [137, 80, 78, 71, 13, 10, 26, 10]);
            }
            assert.deepEqual(result.floor, { isWall: false,
                floorTextureId: "dirt-1", ceilingTextureId: null });
            assert.equal(result.wall.isWall, true);
            assert.equal(result.wall.floorTextureId, "dirt-1");
            assert.deepEqual(Object.values(result.wall.wallTextureIds),
                ["stone-1", "stone-1", "stone-1", "stone-1"]);
            assert.equal(result.wall.ceilingTextureId, null);
            assert.equal(result.renderedFloorTextureId, "dirt-1");
            assert.equal(result.renderedCoveredFloorTextureId, "dirt-1");
            assert.equal(result.renderedCoveredFloorMarked, true);
        });

    await context.test("adding starters installs only missing IDs and keeps custom collisions", async () => {
        const result = await page.evaluate(async () => {
            const variants = Object.keys(StarterTextureGenerator.definitions)
                .filter(id => id.endsWith("-2") || id.endsWith("-3"));
            const originalDirt = structuredClone(World.getTextureDefinition("dirt-1"));
            const customized = { ...originalDirt, name: "My Dirt",
                src: World.getTextureDefinition("white").src, labels: ["Custom"] };
            World.setTextureDefinition(customized);
            for (const id of variants) World.removeTextureDefinition(id);
            const originals = World.getTextureDefinitions().map(def => structuredClone(def));
            const assetCount = Editor.worldFileEditing.assetStore.entries().length;
            const added = Editor.addStarterTextures();
            const countAfter = Editor.worldFileEditing.assetStore.entries().length;
            const untouched = originals.every(def => JSON.stringify(
                World.getTextureDefinition(def.id)) === JSON.stringify(def));
            const repeated = Editor.addStarterTextures();
            const collision = structuredClone(World.getTextureDefinition("dirt-1"));
            const repeatCount = Editor.worldFileEditing.assetStore.entries().length;
            World.setTextureDefinition(originalDirt);
            return { added, repeated, untouched, collision, customized,
                newAssets: countAfter - assetCount, duplicateAssets: repeatCount - countAfter,
                count: World.getTextureDefinitions().length };
        });
        assert.deepEqual([...result.added.added].sort(), starterIds.filter(id => /-[23]$/.test(id)));
        assert.equal(result.newAssets, 6);
        assert.equal(result.count, 10);
        assert.equal(result.untouched, true);
        assert.deepEqual(result.collision, result.customized);
        assert.deepEqual(result.repeated, { added: [], remapped: 0, unresolved: [] });
        assert.equal(result.duplicateAssets, 0);
    });

    await context.test("new maps render seeded surfaces before selection returns",
        async () => {
            const result = await page.evaluate(() => {
                const originalMapId = Editor.currentMapId;
                const textureCount = World.getTextureDefinitions().length;
                const gameMap = Editor.createNewMap(Editor.currentRegionId,
                    "Immediate surfaces", 7, 7);
                Editor.selectMap(gameMap.id);
                const textureId = document.querySelector(
                    '.cell[data-x="1"][data-y="1"] .surface-floor')
                    ?.dataset.textureId ?? null;
                const floorTextureId = gameMap.getCell(1, 1).floorTextureId;
                const textureCountAfter = World.getTextureDefinitions().length;
                Editor.selectMap(originalMapId);
                return { textureId, floorTextureId, textureCount,
                    textureCountAfter };
            });
            assert.equal(result.textureId, "dirt-1");
            assert.equal(result.floorTextureId, "dirt-1");
            assert.equal(result.textureCountAfter, result.textureCount);
        });

    await context.test("randomization controls are compact, independent, and per target", async () => {
        const initial = await page.evaluate(() => {
            Editor.openEditorDestination("tabMap");
            Editor.selectMapSidebarTab("edit");
            Editor.setMapEditingLayer("terrain");
            Editor.setMapEditingTool("brush");
            Editor.mapEditing.terrain.target = "floor";
            Editor.updateSurfaceEditingControls();
            return { flags: structuredClone(Editor.mapEditing.terrain.randomization),
                transforms: structuredClone(Editor.mapEditing.terrain.transforms),
                signature: Editor.getWorldSignature() };
        });
        assert.deepEqual(initial.flags, {
            floor: { rotation: false, flips: false },
            ceiling: { rotation: false, flips: false },
            wall: { rotation: false, flips: false },
        });
        const toggle = id => page.locator(`label:has(#${id})`).click();
        const target = value => page.locator(
            `label:has(input[name="surface-target"][value="${value}"])`).click();
        const controls = () => page.evaluate(() => ({
            rotation: document.getElementById("surfaceRotation").value,
            label: document.getElementById("surfaceRotationLabel").textContent,
            horizontal: document.getElementById("surfaceFlipHorizontal").checked,
            vertical: document.getElementById("surfaceFlipVertical").checked,
            randomRotation: document.getElementById("surfaceRandomizeRotation").checked,
            randomFlips: document.getElementById("surfaceRandomizeFlips").checked,
            disabled: ["surfaceRotation", "surfaceFlipHorizontal", "surfaceFlipVertical"]
                .map(id => document.getElementById(id).disabled),
        }));
        await page.locator('[data-surface-rotation="east"]').click();
        await toggle("surfaceFlipHorizontal");
        await page.locator('[data-surface-rotation="random"]').click();
        assert.deepEqual((await controls()).disabled, [true, false, false]);
        await toggle("surfaceRandomizeFlips");
        assert.deepEqual((await controls()).disabled, [true, true, true]);
        await target("wall");
        assert.deepEqual(await controls(), { rotation: "0", label: "Rotation",
            horizontal: false, vertical: false, randomRotation: false,
            randomFlips: false, disabled: [false, false, false] });
        await page.locator('[data-surface-rotation="south"]').click();
        await toggle("surfaceRandomizeFlips");
        assert.deepEqual((await controls()).disabled, [false, true, true]);
        await target("ceiling");
        assert.equal((await controls()).label, "Rotation");
        assert.deepEqual((await controls()).disabled, [false, false, false]);
        await target("floor");
        assert.deepEqual(await controls(), { rotation: "east", label: "Rotation",
            horizontal: true, vertical: false, randomRotation: true,
            randomFlips: true, disabled: [true, true, true] });
        await page.evaluate(() => {
            Editor.setMapEditingTool("bucket");
            Editor.setMapEditingLayer("lighting");
            Editor.setMapEditingLayer("terrain");
        });
        assert.deepEqual((await controls()).disabled, [true, true, true]);
        await page.locator('[data-surface-rotation="random"]').click();
        assert.deepEqual((await controls()).disabled, [false, true, true]);
        await toggle("surfaceRandomizeFlips");
        assert.deepEqual((await controls()).disabled, [false, false, false]);
        assert.equal((await controls()).rotation, "north");
        assert.equal((await controls()).horizontal, true);

        for (const width of [1280, 700]) {
            await page.setViewportSize({ width, height: 900 });
            const bounds = await page.locator(
                ".surface-rotation-choices"
            ).evaluate(group => {
                const area = group.getBoundingClientRect();
                return [...group.querySelectorAll("button")].map(button => {
                    const rect = button.getBoundingClientRect();
                    return { width: rect.width, left: rect.left,
                        right: rect.right, groupRight: area.right };
                });
            });
            assert.equal(bounds.length, 4);
            for (const box of bounds) {
                assert.ok(box.width > 0 && box.left >= 0);
                assert.ok(box.right <= box.groupRight + 1);
            }
        }
        await page.setViewportSize({ width: 1280, height: 900 });
        assert.equal(await page.evaluate(() => Editor.getWorldSignature()), initial.signature);
        await page.evaluate(initial => {
            Editor.mapEditing.terrain.transforms = initial.transforms;
            Editor.mapEditing.terrain.randomization = initial.flags;
            Editor.updateSurfaceEditingControls();
            Editor.setTerrainBrushFromControls();
        }, initial);
    });

    await context.test("Terrain Brush and Eraser apply unified surface semantics",
        async () => {
            const result = await page.evaluate(() => {
                const map = World.maps[0];
                const coordinate = { x: 5, y: 5 };
                map.updateCell(coordinate.x, coordinate.y, {
                    ambientLight: { r: 0.2, g: 0.3, b: 0.4 },
                    fogDensity: 0.6,
                    floorTextureId: "moss-1",
                    floorTextureTransform: { direction: "south",
                        flipHorizontal: true, flipVertical: false },
                    ceilingTextureId: "white",
                    ceilingTextureTransform: { direction: "west",
                        flipHorizontal: false, flipVertical: true },
                });
                Editor.mapEditing.terrain.textureIds.wall = "stone-1";
                Editor.mapEditing.terrain.textureIds.floor = "dirt-1";
                Editor.mapEditing.terrain.target = "wall";
                Editor.setMapEditingLayer("terrain");
                Editor.setMapEditingTool("brush");
                Editor.setTerrainBrushFromControls();
                const addedWall = Editor.applyTerrainBrush(coordinate.x,
                    coordinate.y, Editor.mapEditing.brushes.primary);
                const createdWallTextures = { ...map.getCell(
                    coordinate.x, coordinate.y).wallTextureIds };
                const createdWallTransforms = structuredClone(map.getCell(
                    coordinate.x, coordinate.y).wallTextureTransforms);
                const createdWallHiddenSurfaces = {
                    floorTextureId: map.getCell(
                        coordinate.x, coordinate.y).floorTextureId,
                    floorTextureTransform: { ...map.getCell(
                        coordinate.x, coordinate.y).floorTextureTransform },
                    ceilingTextureId: map.getCell(
                        coordinate.x, coordinate.y).ceilingTextureId,
                    ceilingTextureTransform: { ...map.getCell(
                        coordinate.x, coordinate.y).ceilingTextureTransform },
                };

                Editor.mapEditing.terrain.wallFace = "north";
                Editor.mapEditing.terrain.textureIds.wall = "moss-1";
                Editor.mapEditing.terrain.transforms.wall = {
                    rotation: 90, flipHorizontal: true, flipVertical: false,
                };
                Editor.setTerrainBrushFromControls();
                const repaintedWall = Editor.applyTerrainBrush(coordinate.x,
                    coordinate.y, Editor.mapEditing.brushes.primary);
                const repaintedWallTextures = { ...map.getCell(
                    coordinate.x, coordinate.y).wallTextureIds };

                Editor.mapEditing.terrain.target = "floor";
                Editor.mapEditing.terrain.textureIds.floor = "moss-1";
                Editor.mapEditing.terrain.transforms.floor = {
                    direction: "east", flipHorizontal: false,
                    flipVertical: true,
                };
                Editor.setTerrainBrushFromControls();
                const convertedToFloor = Editor.applyTerrainBrush(
                    coordinate.x, coordinate.y,
                    Editor.mapEditing.brushes.primary);
                const wallAfterFloorPaint = map.getCell(
                    coordinate.x, coordinate.y).isWall;

                Editor.mapEditing.terrain.target = "ceiling";
                Editor.mapEditing.terrain.textureIds.ceiling = "white";
                Editor.setTerrainBrushFromControls();
                const addedCeiling = Editor.applyTerrainBrush(
                    coordinate.x, coordinate.y,
                    Editor.mapEditing.brushes.primary);
                Editor.mapEditing.terrain.textureIds.ceiling = "moss-1";
                Editor.mapEditing.terrain.transforms.ceiling.direction =
                    "south";
                Editor.setTerrainBrushFromControls();
                const repaintedCeiling = Editor.applyTerrainBrush(
                    coordinate.x, coordinate.y,
                    Editor.mapEditing.brushes.primary);
                const floorBeforeErase = map.getCell(coordinate.x,
                    coordinate.y).toData();

                Editor.setMapEditingTool("eraser");
                const erasedCeiling = Editor.eraseTerrain(coordinate.x,
                    coordinate.y);
                Editor.mapEditing.terrain.target = "floor";
                Editor.mapEditing.terrain.textureIds.wall = "stone-1";
                const erasedFloor = Editor.eraseTerrain(coordinate.x,
                    coordinate.y);
                const wallAfterFloorErase = map.getCell(
                    coordinate.x, coordinate.y).isWall;
                const erasedFloorWallTextures = { ...map.getCell(
                    coordinate.x, coordinate.y).wallTextureIds };
                Editor.mapEditing.terrain.target = "wall";
                Editor.mapEditing.terrain.textureIds.floor = "dirt-1";
                const erasedWall = Editor.eraseTerrain(coordinate.x,
                    coordinate.y);
                const finalFloor = map.getCell(coordinate.x,
                    coordinate.y).toData();

                Editor.setMapEditingTool("brush");
                Editor.mapEditing.terrain.target = "floor";
                Editor.mapEditing.terrain.textureIds.floor = "dirt-1";
                Editor.mapEditing.terrain.transforms.floor = {
                    direction: "north", flipHorizontal: false,
                    flipVertical: false,
                };
                Editor.setTerrainBrushFromControls();
                Editor.markWorldSaved();
                const noOp = Editor.applyTerrainBrush(coordinate.x,
                    coordinate.y, Editor.mapEditing.brushes.primary);
                const dirtyAfterNoOp = Editor.hasUnsavedWorldChanges();
                Editor.setMapEditingTool("eraser");
                Editor.markWorldSaved();
                const noOpFloorReset = Editor.eraseTerrain(
                    coordinate.x, coordinate.y);
                const dirtyAfterNoOpFloorReset =
                    Editor.hasUnsavedWorldChanges();
                Editor.setMapEditingTool("brush");
                const beforeMissingTexture = map.getCell(coordinate.x,
                    coordinate.y).toData();
                const missingTexture = Editor.applyTerrainBrush(
                    coordinate.x, coordinate.y, {
                        layer: "terrain",
                        value: {
                            target: "floor",
                            textureId: "missing-texture",
                            transform: { direction: "north",
                                flipHorizontal: false, flipVertical: false },
                        },
                    });
                const unchangedAfterMissingTexture = JSON.stringify(
                    beforeMissingTexture) === JSON.stringify(map.getCell(
                        coordinate.x, coordinate.y).toData());
                const entrance = map.getEntrance();
                Editor.mapEditing.terrain.target = "wall";
                Editor.setTerrainBrushFromControls();
                const blockedEntrance = Editor.applyTerrainBrush(
                    entrance.x, entrance.y, Editor.mapEditing.brushes.primary);
                Editor.mapEditing.terrain.target = "floor";
                Editor.mapEditing.terrain.textureIds.floor = "moss-1";
                Editor.mapEditing.terrain.transforms.floor.direction = "west";
                Editor.setTerrainBrushFromControls();
                const paintedPerimeterFloor = Editor.applyTerrainBrush(0, 0,
                    Editor.mapEditing.brushes.primary);

                return { addedWall, repaintedWall, convertedToFloor,
                    addedCeiling, repaintedCeiling, erasedCeiling,
                    erasedFloor, erasedWall, noOp, blockedEntrance,
                    paintedPerimeterFloor, dirtyAfterNoOp, missingTexture,
                    noOpFloorReset, dirtyAfterNoOpFloorReset,
                    unchangedAfterMissingTexture, createdWallTextures,
                    createdWallTransforms, createdWallHiddenSurfaces,
                    repaintedWallTextures, floorBeforeErase,
                    erasedFloorWallTextures, finalFloor,
                    wallAfterFloorPaint, wallAfterFloorErase };
            });
            assert.equal(result.addedWall, true);
            assert.equal(result.repaintedWall, true);
            assert.equal(result.convertedToFloor, true);
            assert.equal(result.addedCeiling, true);
            assert.equal(result.repaintedCeiling, true);
            assert.equal(result.erasedCeiling, true);
            assert.equal(result.erasedFloor, true);
            assert.equal(result.erasedWall, true);
            assert.equal(result.noOp, false);
            assert.equal(result.dirtyAfterNoOp, false);
            assert.equal(result.noOpFloorReset, false);
            assert.equal(result.dirtyAfterNoOpFloorReset, false);
            assert.equal(result.missingTexture, false);
            assert.equal(result.unchangedAfterMissingTexture, true);
            assert.equal(result.blockedEntrance, false);
            assert.equal(result.paintedPerimeterFloor, true);
            assert.equal(result.wallAfterFloorPaint, true);
            assert.equal(result.wallAfterFloorErase, true);
            assert.deepEqual(Object.values(result.createdWallTextures),
                ["stone-1", "stone-1", "stone-1", "stone-1"]);
            assert.deepEqual(Object.values(result.createdWallTransforms), [
                { rotation: 0, flipHorizontal: false, flipVertical: false },
                { rotation: 0, flipHorizontal: false, flipVertical: false },
                { rotation: 0, flipHorizontal: false, flipVertical: false },
                { rotation: 0, flipHorizontal: false, flipVertical: false },
            ]);
            assert.deepEqual(result.createdWallHiddenSurfaces, {
                floorTextureId: "moss-1",
                floorTextureTransform: { direction: "south",
                    flipHorizontal: true, flipVertical: false },
                ceilingTextureId: "white",
                ceilingTextureTransform: { direction: "west",
                    flipHorizontal: false, flipVertical: true },
            });
            assert.deepEqual(result.repaintedWallTextures, {
                north: "moss-1", east: "stone-1", south: "stone-1", west: "stone-1",
            });
            assert.equal(result.floorBeforeErase.floorTextureId, "moss-1");
            assert.deepEqual(result.floorBeforeErase.floorTextureTransform, {
                direction: "east", flipHorizontal: false, flipVertical: true,
            });
            assert.equal(result.floorBeforeErase.ceilingTextureId, "moss-1");
            assert.equal(result.floorBeforeErase.isWall, true);
            assert.equal(result.floorBeforeErase.ceilingTextureTransform.direction,
                "south");
            assert.deepEqual(result.erasedFloorWallTextures, {
                north: "moss-1", east: "stone-1", south: "stone-1", west: "stone-1",
            });
            assert.equal(result.finalFloor.isWall, false);
            assert.equal(result.finalFloor.floorTextureId, "dirt-1");
            assert.deepEqual(result.finalFloor.ambientLight,
                { r: 0.2, g: 0.3, b: 0.4 });
            assert.equal(result.finalFloor.fogDensity, 0.6);
        });

    await context.test("Floor reset aborts atomically when Dirt is missing",
        async () => {
            const result = await page.evaluate(() => {
                const map = World.maps[0];
                Editor.selectMap(map.id);
                Editor.mapEditing.brushSettings = {
                    shape: "square", radius: 1, strength: 1, hardness: 1,
                };
                const footprint = Editor.getMapBrushFootprint(10, 5);
                for (const { x, y } of footprint) {
                    map.updateCell(x, y, {
                        floorTextureId: "moss-1",
                        floorTextureTransform: { direction: "east",
                            flipHorizontal: true, flipVertical: true },
                    });
                }
                const center = map.getCell(10, 5);
                map.setCell(10, 5, "wall", Editor.getTerrainCellOptions(center));

                const dirt = structuredClone(
                    World.getTextureDefinition("dirt-1"));
                World.removeTextureDefinition("dirt-1");
                const originalAnnounce = Editor.announceMapEditingStatus;
                const warnings = [];
                Editor.announceMapEditingStatus = message => {
                    warnings.push(message);
                };
                let changed;
                try {
                    Editor.mapEditing.layer = "terrain";
                    Editor.mapEditing.tool = "eraser";
                    Editor.mapEditing.terrain.target = "floor";
                    changed = Editor.applyMapTool(10, 5);
                } finally {
                    Editor.announceMapEditingStatus = originalAnnounce;
                    World.setTextureDefinition(dirt);
                }
                return {
                    changed,
                    warnings,
                    unchanged: footprint.every(({ x, y }) => {
                        const cell = map.getCell(x, y);
                        return cell.floorTextureId === "moss-1" &&
                            cell.floorTextureTransform.direction === "east" &&
                            cell.floorTextureTransform.flipHorizontal &&
                            cell.floorTextureTransform.flipVertical;
                    }),
                    centerIsWall: map.getCell(10, 5).isWall,
                };
            });
            assert.equal(result.changed, false);
            assert.equal(result.unchanged, true);
            assert.equal(result.centerIsWall, true);
            assert.equal(result.warnings.length, 1);
            assert.match(result.warnings[0], /default floor texture "dirt-1".*missing/i);
        });

    await context.test("Terrain Eyedropper samples only present compatible surfaces",
        async () => {
            const result = await page.evaluate(() => {
                const map = World.maps[0];
                const floorCoordinate = { x: 4, y: 4 };
                const wallCoordinate = { x: 5, y: 4 };
                map.updateCell(floorCoordinate.x, floorCoordinate.y, {
                    floorTextureId: "moss-1",
                    floorTextureTransform: { direction: "west",
                        flipHorizontal: true, flipVertical: false },
                    ceilingTextureId: "white",
                    ceilingTextureTransform: { direction: "south",
                        flipHorizontal: false, flipVertical: true },
                });
                map.setCell(wallCoordinate.x, wallCoordinate.y, "wall", {
                    floorTextureId: "moss-1",
                    floorTextureTransform: { direction: "east",
                        flipHorizontal: true, flipVertical: false },
                    ceilingTextureId: "white",
                    ceilingTextureTransform: { direction: "west",
                        flipHorizontal: false, flipVertical: true },
                    wallTextureIds: { north: "moss-1", east: "stone-1",
                        south: "stone-1", west: "stone-1" },
                    wallTextureTransforms: {
                        north: { rotation: 90, flipHorizontal: true,
                            flipVertical: false },
                        east: { rotation: 0, flipHorizontal: false,
                            flipVertical: false },
                        south: { rotation: 0, flipHorizontal: false,
                            flipVertical: false },
                        west: { rotation: 0, flipHorizontal: false,
                            flipVertical: false },
                    },
                });

                Editor.mapEditing.terrain.target = "floor";
                Editor.renderMap();
                const coveredFloorPreview = document.querySelector(
                    `.cell[data-x="${wallCoordinate.x}"]` +
                    `[data-y="${wallCoordinate.y}"] .surface-floor`);
                Editor.mapEditing.terrain.target = "ceiling";
                Editor.renderMap();
                const coveredCeilingPreview = document.querySelector(
                    `.cell[data-x="${wallCoordinate.x}"]` +
                    `[data-y="${wallCoordinate.y}"] .surface-ceiling`);
                const preview = {
                    floorTextureId: coveredFloorPreview?.dataset.textureId,
                    floorMarked: coveredFloorPreview?.classList.contains(
                        "surface-under-wall"),
                    ceilingTextureId:
                        coveredCeilingPreview?.dataset.textureId,
                    ceilingMarked: coveredCeilingPreview?.classList.contains(
                        "surface-under-wall"),
                };

                Editor.mapEditing.terrain.target = "floor";
                const sampledFloor = Editor.sampleSurface(
                    floorCoordinate.x, floorCoordinate.y);
                const floor = {
                    id: Editor.mapEditing.terrain.textureIds.floor,
                    transform: { ...Editor.mapEditing.terrain.transforms.floor },
                };
                Editor.mapEditing.terrain.target = "ceiling";
                const sampledCeiling = Editor.sampleSurface(
                    floorCoordinate.x, floorCoordinate.y);
                const ceiling = {
                    id: Editor.mapEditing.terrain.textureIds.ceiling,
                    transform: {
                        ...Editor.mapEditing.terrain.transforms.ceiling,
                    },
                };
                Editor.mapEditing.terrain.target = "wall";
                Editor.mapEditing.terrain.wallFace = "all";
                Editor.mapEditing.terrain.textureIds.wall = "white";
                const sampledMixedWall = Editor.sampleSurface(
                    wallCoordinate.x, wallCoordinate.y);
                const mixedWallId = Editor.mapEditing.terrain.textureIds.wall;
                const mixedStatus = document.getElementById(
                    "mapInteractionMode").textContent;
                Editor.mapEditing.terrain.wallFace = "north";
                const sampledNorthWall = Editor.sampleSurface(
                    wallCoordinate.x, wallCoordinate.y);
                const northWall = {
                    id: Editor.mapEditing.terrain.textureIds.wall,
                    transform: { ...Editor.mapEditing.terrain.transforms.wall },
                };
                Editor.mapEditing.terrain.target = "floor";
                const sampledCoveredFloor = Editor.sampleSurface(
                    wallCoordinate.x, wallCoordinate.y);
                const coveredFloor = {
                    id: Editor.mapEditing.terrain.textureIds.floor,
                    transform: { ...Editor.mapEditing.terrain.transforms.floor },
                };
                Editor.mapEditing.terrain.target = "ceiling";
                const sampledCoveredCeiling = Editor.sampleSurface(
                    wallCoordinate.x, wallCoordinate.y);
                const coveredCeiling = {
                    id: Editor.mapEditing.terrain.textureIds.ceiling,
                    transform: {
                        ...Editor.mapEditing.terrain.transforms.ceiling,
                    },
                };
                Editor.mapEditing.terrain.target = "ceiling";
                Editor.mapEditing.terrain.textureIds.ceiling = "moss-1";
                map.updateCell(floorCoordinate.x, floorCoordinate.y, {
                    ceilingTextureId: null,
                });
                const sampledAbsentCeiling = Editor.sampleSurface(
                    floorCoordinate.x, floorCoordinate.y);
                return { sampledFloor, floor, sampledCeiling, ceiling,
                    sampledMixedWall, mixedWallId, mixedStatus,
                    sampledNorthWall, northWall, sampledCoveredFloor,
                    coveredFloor, sampledCoveredCeiling, coveredCeiling,
                    sampledAbsentCeiling, preview,
                    absentCeilingId:
                        Editor.mapEditing.terrain.textureIds.ceiling };
            });
            assert.equal(result.sampledFloor, true);
            assert.deepEqual(result.floor, { id: "moss-1", transform: {
                direction: "west", flipHorizontal: true,
                flipVertical: false,
            } });
            assert.equal(result.sampledCeiling, true);
            assert.deepEqual(result.ceiling, { id: "white", transform: {
                direction: "south", flipHorizontal: false,
                flipVertical: true,
            } });
            assert.equal(result.sampledMixedWall, false);
            assert.equal(result.mixedWallId, "white");
            assert.match(result.mixedStatus,
                /Choose an individual wall face to sample/);
            assert.equal(result.sampledNorthWall, true);
            assert.deepEqual(result.northWall, { id: "moss-1", transform: {
                rotation: 90, flipHorizontal: true, flipVertical: false,
            } });
            assert.equal(result.sampledCoveredFloor, true);
            assert.deepEqual(result.coveredFloor, { id: "moss-1", transform: {
                direction: "east", flipHorizontal: true,
                flipVertical: false,
            } });
            assert.equal(result.sampledCoveredCeiling, true);
            assert.deepEqual(result.coveredCeiling, { id: "white", transform: {
                direction: "west", flipHorizontal: false,
                flipVertical: true,
            } });
            assert.deepEqual(result.preview, {
                floorTextureId: "moss-1", floorMarked: true,
                ceilingTextureId: "white", ceilingMarked: true,
            });
            assert.equal(result.sampledAbsentCeiling, false);
            assert.equal(result.absentCeilingId, "moss-1");
        });

    await context.test("Texture preview is square and image actions use real buttons",
        async () => {
            await page.setViewportSize({ width: 1280, height: 900 });
            await page.evaluate(() => {
                document.getElementById("tabImages").checked = true;
                document.querySelector(
                    'input[name="texture-type"][value="surface"]'
                ).click();
                Editor.selectTexture("dirt-1");
            });
            const inspectPreview = () => page.evaluate(() => {
                const stage = document.querySelector(
                    ".texture-preview-stage--surface");
                const image = stage.querySelector("img");
                const stageRect = stage.getBoundingClientRect();
                const imageRect = image.getBoundingClientRect();
                const style = getComputedStyle(image);
                const group = document.querySelector(
                    '#textureEditor [role="group"][aria-label="Image"]');
                return {
                    stage: { width: stageRect.width, height: stageRect.height },
                    image: { width: imageRect.width, height: imageRect.height },
                    imageRendering: style.imageRendering,
                    objectFit: style.objectFit,
                    groupTag: group.tagName,
                    buttonCount: group.querySelectorAll("button").length,
                    metadata: document.getElementById("textureEditor")
                        .textContent,
                };
            });
            const wide = await inspectPreview();
            assert.ok(wide.stage.width > 32);
            assert.ok(Math.abs(wide.stage.width - wide.stage.height) < 1);
            assert.ok(Math.abs(wide.image.width - wide.stage.width) < 1);
            assert.ok(Math.abs(wide.image.height - wide.stage.height) < 1);
            assert.equal(wide.imageRendering, "pixelated");
            assert.equal(wide.objectFit, "fill");
            assert.equal(wide.groupTag, "DIV");
            assert.equal(wide.buttonCount, 2);
            assert.match(wide.metadata, /32 × 32 px/);

            await page.setViewportSize({ width: 700, height: 900 });
            const narrow = await inspectPreview();
            assert.ok(narrow.stage.width > 32);
            assert.ok(Math.abs(narrow.stage.width - narrow.stage.height) < 1);

            await page.evaluate(() => {
                const source = World.getTextureDefinition("dirt-1").src;
                World.setTextureDefinition({ id: "wide-texture",
                    name: "Wide Texture", src: source, width: 64,
                    height: 32, byteSize: 128 });
                Editor.selectTexture("wide-texture");
            });
            assert.match(await page.locator(".texture-dimension-note")
                .textContent(), /Square images are recommended/);
            const nonSquare = await inspectPreview();
            assert.ok(Math.abs(nonSquare.image.width - nonSquare.image.height) < 1);

            await page.evaluate(() => {
                Editor.__originalRefreshTexture = Editor.refreshTexture;
                Editor.__originalChooseTextureReplacement =
                    Editor.chooseTextureReplacement;
                Editor.__textureActionCounts = { reload: 0, replace: 0 };
                Editor.refreshTexture = () => {
                    Editor.__textureActionCounts.reload++;
                };
                Editor.chooseTextureReplacement = () => {
                    Editor.__textureActionCounts.replace++;
                };
            });
            const actionGroup = page.locator(
                '#textureEditor [role="group"][aria-label="Image"]');
            const buttons = actionGroup.locator("button");
            await buttons.nth(0).focus();
            await page.keyboard.press("Enter");
            await buttons.nth(1).focus();
            await page.keyboard.press("Space");
            const groupBox = await actionGroup.boundingBox();
            const actionsBox = await actionGroup.locator(
                ".texture-source-actions").boundingBox();
            assert.ok(groupBox.width > actionsBox.width);
            await page.mouse.click(groupBox.x + groupBox.width - 2,
                groupBox.y + groupBox.height / 2);
            assert.deepEqual(await page.evaluate(() =>
                Editor.__textureActionCounts), { reload: 1, replace: 1 });

            const backgroundShape = await page.evaluate(() => {
                const texture = World.getTextureDefinition("dirt-1");
                World.setBackgroundDefinition({ id: "preview-background",
                    name: "Preview Background", src: texture.src,
                    width: 128, height: 32, frameCount: 1,
                    frameDelayMs: 100, byteSize: 128 });
                document.querySelector(
                    'input[name="texture-type"][value="background"]'
                ).click();
                Editor.selectBackground("preview-background");
                const stage = document.querySelector(
                    ".background-preview .texture-preview-stage");
                const rect = stage.getBoundingClientRect();
                return { isSurface: stage.classList.contains(
                    "texture-preview-stage--surface"), width: rect.width,
                    height: rect.height,
                    actionTag: document.querySelector(
                        '#backgroundEditor [role="group"]')?.tagName };
            });
            assert.equal(backgroundShape.isSurface, false);
            assert.notEqual(Math.round(backgroundShape.width),
                Math.round(backgroundShape.height));
            assert.equal(backgroundShape.actionTag, "DIV");
            await page.evaluate(() => {
                Editor.refreshTexture = Editor.__originalRefreshTexture;
                Editor.chooseTextureReplacement =
                    Editor.__originalChooseTextureReplacement;
                delete Editor.__originalRefreshTexture;
                delete Editor.__originalChooseTextureReplacement;
                delete Editor.__textureActionCounts;
                World.removeTextureDefinition("wide-texture");
                World.removeBackgroundDefinition("preview-background");
                document.querySelector(
                    'input[name="texture-type"][value="surface"]'
                ).click();
                Editor.selectTexture("dirt-1");
            });
        });

    await context.test("renderer accepts former built-in IDs and clears state",
        async () => {
            await page.addScriptTag({ url: "/scripts/SceneRenderer.js" });
            const result = await page.evaluate(async () => {
                const source = World.getTextureDefinition("white").src;
                await SceneRenderer.loadTextureDefinitions([
                    { id: "default", src: source },
                    { id: "floor", src: source },
                ]);
                const loaded = Object.keys(SceneRenderer.surfaceTextures).sort();
                const authored = [
                    ...SceneRenderer.authoredSurfaceTextureIds,
                ].sort();
                SceneRenderer.drawTexturedRect(null, 0, 0, 1, 1,
                    0, 0, 1, 1);
                SceneRenderer.drawTextureSampleToStrip(null);
                await SceneRenderer.loadTextureDefinitions([]);
                return { loaded, authored,
                    remaining: Object.keys(SceneRenderer.surfaceTextures) };
            });
            assert.deepEqual(result.loaded, ["default", "floor"]);
            assert.deepEqual(result.authored, ["default", "floor"]);
            assert.deepEqual(result.remaining, []);
        });

    await context.test("mixed surfaces preserve transforms, selections, gesture snapshots, and wall faces", async () => {
        const result = await page.evaluate(() => {
            const map = Editor.createNewMap(Editor.currentRegionId, "Mixed surfaces", 9, 9);
            Editor.selectMap(map.id);
            Editor.setMapEditingLayer("terrain");
            const selection = [];
            for (let y = 2; y <= 4; y++) for (let x = 2; x <= 4; x++) selection.push({ x, y });
            Editor.applyCoordinatesToMapRegionSelection(selection);
            Editor.mapEditing.brushSettings.shape = "square";
            Editor.mapEditing.brushSettings.radius = 2;
            Editor.mapEditing.terrain.target = "ceiling";
            Editor.mapEditing.terrain.transforms.ceiling = {
                direction: "west", flipHorizontal: true, flipVertical: false,
            };
            Editor.setTerrainTexturePalette("ceiling", ["moss-1", "white", "stone-1"]);
            Editor.setTerrainBrushFromControls();
            Editor.setMapEditingTool("brush");
            const context = Editor.createMapOperationContext();
            Editor.beginMapEditGesture(context);
            // An in-flight operation owns its original palette and transform.
            Editor.setTerrainTexturePalette("ceiling", ["dirt-1"]);
            Editor.mapEditing.terrain.transforms.ceiling.direction = "east";
            Editor.setTerrainBrushFromControls();
            Editor.applyMapOperation(3, 3, context);
            const first = JSON.stringify(map.toData().cells);
            Editor.applyMapOperation(4, 4, context);
            const stable = first === JSON.stringify(map.toData().cells);
            Editor.commitMapEditGesture();
            const ceilingHistory = Editor.mapEditHistory.undo.length;
            const ceilings = selection.map(({ x, y }) => ({
                id: map.getCell(x, y).ceilingTextureId,
                transform: map.getCell(x, y).ceilingTextureTransform,
            }));
            const outside = map.getCell(1, 3).ceilingTextureId;
            Editor.undoMapEdit();
            const undone = selection.every(({ x, y }) => map.getCell(x, y).ceilingTextureId === null);
            Editor.redoMapEdit();
            const redone = first === JSON.stringify(map.toData().cells);
            const horizontalBuckets = [];
            for (const target of ["floor", "ceiling"]) {
                Editor.mapEditing.terrain.target = target;
                Editor.mapEditing.terrain.transforms[target] = {
                    direction: "east", flipHorizontal: true, flipVertical: true,
                };
                Editor.setTerrainTexturePalette(target, ["moss-1", "white"]);
                Editor.setTerrainBrushFromControls();
                Editor.setMapEditingTool("bucket");
                const changed = Editor.applyMapTool(3, 3);
                const values = selection.map(({ x, y }) => ({
                    id: map.getCell(x, y)[`${target}TextureId`],
                    transform: map.getCell(x, y)[`${target}TextureTransform`],
                }));
                horizontalBuckets.push({ target, changed, values,
                    noOp: Editor.applyMapTool(3, 3) });
            }
            const row = [2, 3, 4, 5, 6].map(x => ({ x, y: 6 }));
            Editor.applyCoordinatesToMapRegionSelection(row);
            Editor.mapEditing.terrain.target = "wall";
            Editor.mapEditing.terrain.wallFace = "all";
            Editor.mapEditing.terrain.transforms.wall = {
                rotation: 90, flipHorizontal: false, flipVertical: true,
            };
            Editor.setTerrainTexturePalette("wall", ["moss-1", "white", "stone-1"]);
            Editor.setTerrainBrushFromControls();
            Editor.setMapEditingTool("bucket");
            Editor.clearMapEditHistory();
            const wallsCreated = Editor.applyMapTool(2, 6);
            const allFaces = row.map(({ x, y }) => map.getCell(x, y).toData());
            Editor.mapEditing.terrain.wallFace = "north";
            Editor.mapEditing.terrain.transforms.wall.rotation = 180;
            Editor.setTerrainTexturePalette("wall", ["dirt-1", "white"]);
            Editor.setTerrainBrushFromControls();
            const facePainted = Editor.applyMapTool(2, 6);
            const faceCells = row.map(({ x, y }) => map.getCell(x, y).toData());
            const history = Editor.mapEditHistory.undo.length;
            const noOp = Editor.applyMapTool(2, 6);
            const unchangedHistory = Editor.mapEditHistory.undo.length;
            Editor.clearMapRegionSelection();
            map.setEntrance(1, 1, 0);
            const wallContext = Editor.createMapOperationContext({ tool: "brush" });
            Editor.applyTerrainOperationAtCenters([{ x: 1, y: 1 }], wallContext);
            const entranceProtected = ! map.getCell(1, 1).isWall;
            Editor.applyCoordinatesToMapRegionSelection([{ x: 0, y: 0 }]);
            const perimeterBefore = JSON.stringify(map.getCell(0, 0).toData());
            Editor.applyMapOperation(0, 0, Editor.createMapOperationContext({ invert: true }));
            const perimeterProtected = perimeterBefore === JSON.stringify(map.getCell(0, 0).toData());
            Editor.clearMapRegionSelection();
            window.mixedSurfaceMapId = map.id;
            return { stable, ceilingHistory, ceilings, outside, undone, redone,
                horizontalBuckets,
                wallsCreated, allFaces, facePainted, faceCells, history,
                noOp, unchangedHistory, entranceProtected, perimeterProtected };
        });
        for (const key of ["stable", "undone", "redone", "wallsCreated", "facePainted",
            "entranceProtected", "perimeterProtected"]) assert.equal(result[key], true, key);
        assert.equal(result.ceilingHistory, 1);
        assert.equal(result.outside, null);
        assert.deepEqual([...new Set(result.ceilings.map(cell => cell.id))].sort(), ["moss-1", "stone-1", "white"]);
        for (const cell of result.ceilings) assert.deepEqual(cell.transform,
            { direction: "west", flipHorizontal: true, flipVertical: false });
        for (const bucket of result.horizontalBuckets) {
            assert.equal(bucket.changed, true, bucket.target);
            assert.equal(bucket.noOp, false, bucket.target);
            assert.deepEqual([...new Set(bucket.values.map(cell => cell.id))].sort(), ["moss-1", "white"]);
            for (const cell of bucket.values) assert.deepEqual(cell.transform,
                { direction: "east", flipHorizontal: true, flipVertical: true });
        }
        for (const cell of result.allFaces) {
            assert.equal(cell.isWall, true);
            assert.equal(new Set(Object.values(cell.wallTextureIds)).size, 1);
            for (const transform of Object.values(cell.wallTextureTransforms)) {
                assert.deepEqual(transform, { rotation: 90, flipHorizontal: false, flipVertical: true });
            }
        }
        result.faceCells.forEach((cell, index) => {
            assert.ok(["dirt-1", "white"].includes(cell.wallTextureIds.north));
            assert.equal(cell.wallTextureTransforms.north.rotation, 180);
            for (const face of ["east", "south", "west"]) {
                assert.equal(cell.wallTextureIds[face], result.allFaces[index].wallTextureIds[face]);
                assert.deepEqual(cell.wallTextureTransforms[face], result.allFaces[index].wallTextureTransforms[face]);
            }
        });
        assert.equal(result.history, 2);
        assert.equal(result.noOp, false);
        assert.equal(result.unchangedHistory, 2);
    });

    await context.test("randomized horizontal surfaces agree across Brush and Bucket with stable history", async () => {
        const results = await page.evaluate(() => {
            const map = Editor.createNewMap(Editor.currentRegionId, "Random surfaces", 12, 12);
            Editor.selectMap(map.id);
            Editor.setMapEditingLayer("terrain");
            const points = [];
            for (let y = 1; y <= 10; y++) for (let x = 1; x <= 10; x++) points.push({ x, y });
            Editor.applyCoordinatesToMapRegionSelection(points);
            Editor.mapEditing.brushSettings.shape = "square";
            Editor.mapEditing.brushSettings.radius = 1;
            const results = [];
            const data = () => JSON.stringify(map.toData().cells);
            for (const target of ["floor", "ceiling"]) {
                Editor.mapEditing.terrain.target = target;
                Editor.mapEditing.terrain.transforms[target] = {
                    direction: "west", flipHorizontal: true, flipVertical: false,
                };
                for (const palette of [["dirt-1"], ["dirt-1", "dirt-2"], ["dirt-1", "dirt-2", "dirt-3"]]) {
                    for (const flags of [{ rotation: true, flips: true },
                        { rotation: true, flips: false }, { rotation: false, flips: true }]) {
                        Editor.mapEditing.terrain.randomization[target] = { ...flags };
                        Editor.setTerrainTexturePalette(target, palette);
                        Editor.setTerrainBrushFromControls();
                        Editor.setMapEditingTool("brush");
                        Editor.clearMapEditHistory();
                        const before = data();
                        const outside = map.getCell(0, 3).toData();
                        const context = Editor.createMapOperationContext();
                        Editor.beginMapEditGesture(context);
                        // A captured operation must not read later UI preferences.
                        Editor.mapEditing.terrain.randomization[target] = { rotation: false, flips: false };
                        Editor.setTerrainBrushFromControls();
                        const brushChanged = Editor.applyTerrainOperationAtCenters(points, context);
                        const first = data();
                        const revisit = Editor.applyMapOperation(5, 5, context);
                        const revisitsStable = data() === first;
                        Editor.commitMapEditGesture();
                        const brushHistory = Editor.mapEditHistory.undo.length;
                        Editor.beginMapEditGesture(context);
                        const repeat = Editor.applyTerrainOperationAtCenters([...points].reverse(), context);
                        Editor.commitMapEditGesture();
                        const repeatHistory = Editor.mapEditHistory.undo.length;
                        Editor.undoMapEdit();
                        const brushUndone = data() === before;
                        Editor.redoMapEdit();
                        const brushRedone = data() === first;
                        const surfaces = points.map(({ x, y }) => {
                            const cell = map.getCell(x, y);
                            return { x, y, id: cell[`${target}TextureId`],
                                transform: cell[`${target}TextureTransform`] };
                        });
                        Editor.undoMapEdit();
                        Editor.clearMapEditHistory();
                        Editor.mapEditing.terrain.randomization[target] = { ...flags };
                        Editor.setTerrainBrushFromControls();
                        Editor.setMapEditingTool("bucket");
                        const bucketChanged = Editor.applyMapTool(1, 1);
                        const toolsAgree = data() === first;
                        const bucketRepeat = Editor.applyMapTool(1, 1);
                        const bucketHistory = Editor.mapEditHistory.undo.length;
                        Editor.undoMapEdit();
                        const bucketUndone = data() === before;
                        Editor.redoMapEdit();
                        results.push({ target, palette, flags, surfaces, brushChanged,
                            revisit, revisitsStable, brushHistory, repeat, repeatHistory,
                            brushUndone, brushRedone, bucketChanged, toolsAgree,
                            bucketRepeat, bucketHistory, bucketUndone,
                            bucketRedone: data() === first,
                            outsideIntact: JSON.stringify(map.getCell(0, 3).toData()) === JSON.stringify(outside),
                            manual: { ...Editor.mapEditing.terrain.transforms[target] } });
                    }
                }
                Editor.mapEditing.terrain.randomization[target] = { rotation: false, flips: false };
            }
            Editor.clearMapRegionSelection();
            Editor.mapEditing.brushSettings.radius = 0;
            window.randomSurfaceMapId = map.id;
            return results;
        });
        assert.equal(results.length, 18);
        for (const result of results) {
            const label = `${result.target} ${result.palette.length} ${JSON.stringify(result.flags)}`;
            for (const key of ["brushChanged", "revisitsStable", "brushUndone", "brushRedone",
                "bucketChanged", "toolsAgree", "bucketUndone", "bucketRedone", "outsideIntact"]) {
                assert.equal(result[key], true, `${label}: ${key}`);
            }
            for (const key of ["revisit", "repeat", "bucketRepeat"]) assert.equal(result[key], false, key);
            for (const key of ["brushHistory", "repeatHistory", "bucketHistory"]) assert.equal(result[key], 1, key);
            assert.deepEqual(result.manual, { direction: "west", flipHorizontal: true, flipVertical: false });
            assert.deepEqual([...new Set(result.surfaces.map(surface => surface.id))].sort(), result.palette);
            const rotations = new Set(result.surfaces.map(surface => surface.transform.direction));
            const flips = new Set(result.surfaces.map(surface =>
                `${surface.transform.flipHorizontal},${surface.transform.flipVertical}`));
            assert.equal(rotations.size, result.flags.rotation ? 4 : 1, label);
            assert.equal(flips.size, result.flags.flips ? 4 : 1, label);
            for (const surface of result.surfaces) {
                assert.equal(Object.hasOwn(surface.transform, "rotation"), false);
                if (! result.flags.rotation) assert.equal(surface.transform.direction, "west");
                if (! result.flags.flips) assert.deepEqual([
                    surface.transform.flipHorizontal, surface.transform.flipVertical], [true, false]);
                if (result.palette.length === 2) assert.equal(surface.id,
                    result.palette[(surface.x + surface.y) % 2]);
                if (result.palette.length > 1) for (const neighbor of result.surfaces.filter(other =>
                    other.x === surface.x + 1 && other.y === surface.y ||
                    other.y === surface.y + 1 && other.x === surface.x)) {
                    assert.notEqual(surface.id, neighbor.id, label);
                }
            }
        }
    });

    await context.test("random wall faces stay independent during creation and face-specific painting", async () => {
        const result = await page.evaluate(() => {
            const map = World.getMap(window.randomSurfaceMapId);
            Editor.selectMap(map.id);
            map.setEntrance(1, 1, 0);
            Editor.mapEditing.terrain.target = "wall";
            Editor.mapEditing.terrain.wallFace = "all";
            Editor.mapEditing.terrain.transforms.wall = {
                rotation: 270, flipHorizontal: true, flipVertical: false,
            };
            Editor.mapEditing.terrain.randomization.wall = { rotation: true, flips: true };
            Editor.setTerrainTexturePalette("wall", ["stone-1", "stone-2"]);
            Editor.setTerrainBrushFromControls();
            const points = [];
            for (let y = 2; y <= 7; y++) for (let x = 2; x <= 7; x++) points.push({ x, y });
            Editor.applyCoordinatesToMapRegionSelection(points);
            const data = () => JSON.stringify(map.toData().cells);
            const stroke = () => {
                Editor.setMapEditingTool("brush");
                const context = Editor.createMapOperationContext();
                Editor.beginMapEditGesture(context);
                const changed = Editor.applyTerrainOperationAtCenters(points, context);
                Editor.commitMapEditGesture();
                return changed;
            };
            Editor.clearMapEditHistory();
            const before = data();
            const created = stroke();
            const createdState = data();
            const walls = points.map(({ x, y }) => map.getCell(x, y).toData());
            const previousCells = JSON.parse(before);
            const coveredSurfacesIntact = points.every(({ x, y }) => {
                const cell = map.getCell(x, y);
                return ["floorTextureId", "floorTextureTransform", "ceilingTextureId",
                    "ceilingTextureTransform"].every(key => JSON.stringify(cell[key]) ===
                    JSON.stringify(previousCells[y][x][key]));
            });
            const createdHistory = Editor.mapEditHistory.undo.length;
            Editor.undoMapEdit();
            const creationUndone = data() === before;
            Editor.setMapEditingTool("bucket");
            Editor.applyMapTool(2, 2);
            const creationToolsAgree = data() === createdState;
            const faces = [];
            for (const face of Editor.wallFaces) {
                Editor.mapEditing.terrain.wallFace = face;
                Editor.setTerrainTexturePalette("wall", ["moss-1", "moss-2"]);
                Editor.setTerrainBrushFromControls();
                Editor.clearMapEditHistory();
                const original = data();
                const beforeCells = points.map(({ x, y }) => map.getCell(x, y).toData());
                const painted = stroke();
                const paintedState = data();
                const values = points.map(({ x, y }) => map.getCell(x, y).toData());
                const otherFacesIntact = values.every((cell, index) => Editor.wallFaces
                    .filter(other => other !== face).every(other =>
                        cell.wallTextureIds[other] === beforeCells[index].wallTextureIds[other] &&
                        JSON.stringify(cell.wallTextureTransforms[other]) ===
                        JSON.stringify(beforeCells[index].wallTextureTransforms[other])));
                Editor.undoMapEdit();
                const undone = data() === original;
                Editor.setMapEditingTool("bucket");
                const bucket = Editor.applyMapTool(2, 2);
                faces.push({ face, painted, undone, bucket, otherFacesIntact,
                    toolsAgree: data() === paintedState, history: Editor.mapEditHistory.undo.length,
                    repeat: Editor.applyMapTool(2, 2),
                    transforms: values.map(cell => cell.wallTextureTransforms[face]) });
            }
            // Transform-only repaint of existing walls, followed by a no-op.
            Editor.mapEditing.terrain.wallFace = "all";
            Editor.mapEditing.terrain.randomization.wall = { rotation: true, flips: false };
            Editor.setTerrainBrushFromControls();
            Editor.clearMapEditHistory();
            const beforeTransformOnly = data();
            const transformOnly = Editor.applyMapTool(2, 2);
            const afterTransformOnly = data();
            const previousIds = JSON.parse(beforeTransformOnly);
            const idsIntact = points.every(({ x, y }) => JSON.stringify(map.getCell(x, y).wallTextureIds) ===
                JSON.stringify(previousIds[y][x].wallTextureIds));
            Editor.undoMapEdit();
            const transformOnlyUndone = data() === beforeTransformOnly;
            Editor.redoMapEdit();
            const transformOnlyRedone = data() === afterTransformOnly;
            const transformOnlyRepeat = Editor.applyMapTool(2, 2);

            // Creating with one face selected keeps the other faces manual.
            const newPoints = [6, 7, 8, 9].map(x => ({ x, y: 9 }));
            Editor.applyCoordinatesToMapRegionSelection(newPoints);
            Editor.mapEditing.terrain.wallFace = "north";
            Editor.mapEditing.terrain.randomization.wall = { rotation: true, flips: true };
            Editor.setTerrainTexturePalette("wall", ["stone-3"]);
            Editor.setTerrainBrushFromControls();
            Editor.applyMapTool(6, 9);
            const specificCreation = newPoints.map(({ x, y }) => map.getCell(x, y).toData());
            Editor.clearMapRegionSelection();
            map.setEntrance(1, 1, 0);
            Editor.setMapEditingTool("brush");
            Editor.applyMapTool(1, 1);
            const entranceProtected = ! map.getCell(1, 1).isWall;
            Editor.mapEditing.terrain.randomization.wall = { rotation: false, flips: false };
            Editor.setTerrainBrushFromControls();
            window.mixedSurfaceMapId = map.id;
            return { created, walls, coveredSurfacesIntact, createdHistory, creationUndone, creationToolsAgree,
                faces, transformOnly, idsIntact, transformOnlyUndone, transformOnlyRedone,
                transformOnlyRepeat, specificCreation, entranceProtected };
        });
        for (const key of ["created", "coveredSurfacesIntact", "creationUndone", "creationToolsAgree", "transformOnly",
            "idsIntact", "transformOnlyUndone", "transformOnlyRedone", "entranceProtected"]) {
            assert.equal(result[key], true, key);
        }
        assert.equal(result.createdHistory, 1);
        assert.equal(result.transformOnlyRepeat, false);
        assert.ok(result.walls.filter(cell => new Set(Object.values(cell.wallTextureTransforms)
            .map(value => JSON.stringify(value))).size > 1).length > 25);
        for (const cell of result.walls) {
            assert.equal(new Set(Object.values(cell.wallTextureIds)).size, 1);
            assert.equal(cell.isWall, true);
            for (const transform of Object.values(cell.wallTextureTransforms)) {
                assert.ok([0, 90, 180, 270].includes(transform.rotation));
                assert.equal(Object.hasOwn(transform, "direction"), false);
            }
        }
        for (const face of result.faces) {
            for (const key of ["painted", "undone", "bucket", "otherFacesIntact", "toolsAgree"]) {
                assert.equal(face[key], true, `${face.face}: ${key}`);
            }
            assert.equal(face.history, 1);
            assert.equal(face.repeat, false);
            assert.ok(new Set(face.transforms.map(transform => JSON.stringify(transform))).size >= 4);
        }
        for (const cell of result.specificCreation) for (const face of ["east", "south", "west"]) {
            assert.deepEqual(cell.wallTextureTransforms[face], {
                rotation: 270, flipHorizontal: true, flipVertical: false,
            });
        }
    });

    await context.test("an imported asymmetric texture displays varied, cached orientations", async () => {
        const result = await page.evaluate(async () => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 32;
            const context = canvas.getContext("2d");
            context.fillStyle = "#263346";
            context.fillRect(0, 0, 32, 32);
            context.fillStyle = "#f4cb46";
            context.fillRect(12, 8, 6, 21);
            context.beginPath();
            context.moveTo(4, 12); context.lineTo(15, 1); context.lineTo(26, 12);
            context.fill();
            context.fillStyle = "#e34f50";
            context.fillRect(1, 25, 5, 6);
            const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
            const [texture] = await Editor.importTextureRecords([{
                file: new File([blob], "direction-arrow.png", { type: "image/png" }),
            }]);
            const map = Editor.getCurrentMap();
            const points = [];
            for (let y = 8; y <= 10; y++) for (let x = 1; x <= 10; x++) points.push({ x, y });
            Editor.applyCoordinatesToMapRegionSelection(points);
            Editor.mapEditing.terrain.target = "floor";
            Editor.mapEditing.terrain.randomization.floor = { rotation: true, flips: true };
            Editor.setTerrainTexturePalette("floor", [texture.id]);
            Editor.setTerrainBrushFromControls();
            Editor.setMapEditingTool("bucket");
            const changed = Editor.applyMapTool(1, 8);
            await SceneRenderer.loadTextureDefinitions([texture]);
            const source = SceneRenderer.surfaceTextures[texture.id];
            const variants = new Set();
            let cached = true;
            for (const { x, y } of points) {
                const transform = map.getCell(x, y).floorTextureTransform;
                const first = SceneRenderer.getTransformedSurfaceTexture(source, transform);
                variants.add([...first.data].join(","));
                cached &&= first === SceneRenderer.getTransformedSurfaceTexture(source, transform);
            }
            Editor.clearMapRegionSelection();
            Editor.mapEditing.terrain.randomization.floor = { rotation: false, flips: false };
            Editor.setTerrainBrushFromControls();
            return { changed, variants: variants.size, cached,
                neutralUnchanged: SceneRenderer.getTransformedSurfaceTexture(source, {
                    direction: "north", flipHorizontal: false, flipVertical: false,
                }) === source };
        });
        assert.ok(result.variants >= 4 && result.variants <= 8);
        assert.equal(result.changed, true);
        assert.equal(result.cached, true);
        assert.equal(result.neutralUnchanged, true);
    });

    await context.test("painted IDs and transforms survive package reload and gameplay preview", async () => {
        const result = await page.evaluate(async () => {
            const map = World.getMap(window.mixedSurfaceMapId);
            const expected = map.toData().cells;
            World.setPartyMemberDefinition({ id: "mixed-preview-hero", name: "Painter",
                baseStats: { maxHp: 100 }, traits: { isPlayerCharacter: true } });
            World.playerPartyMemberDefinitionId = "mixed-preview-hero";
            const blob = await TardQuestWorldPackage.create(Editor.getAuthoredWorldData(),
                { assetStore: Editor.worldFileEditing.assetStore });
            const archive = await TardQuestZipArchive.open(blob);
            const data = await archive.text("world.json");
            const loaded = await Editor.loadWorldFile(new File([blob], "mixed-surfaces.tqworld",
                { type: "application/zip" }));
            Editor.selectMap(window.mixedSurfaceMapId);
            window.expectedMixedCells = expected;
            return { loaded, identical: JSON.stringify(Editor.getCurrentMap().toData().cells) === JSON.stringify(expected),
                starterIds: World.getTextureDefinitions().map(({ id }) => id).filter(id =>
                    Object.hasOwn(StarterTextureGenerator.definitions, id)).sort(),
                paletteMetadata: /selectedTextureIds|terrainBoundary|textureMix|randomizeRotation|randomizeFlips|randomization/.test(data) };
        });
        assert.deepEqual(result, { loaded: true, identical: true, starterIds, paletteMetadata: false });
        await page.evaluate(() => Editor.openEditorDestination("tabTest"));
        await page.waitForFunction(() => Editor.testPreview.isReady);
        assert.equal(await page.locator("#testPreviewFrame").evaluate(frame => {
            const map = frame.contentWindow.TardQuestWorldRuntime.map;
            return window.expectedMixedCells.every((row, y) => row.every((cell, x) => {
                const actual = map.getCell(x, y);
                return actual.floorTextureId === cell.floorTextureId &&
                    actual.ceilingTextureId === cell.ceilingTextureId &&
                    JSON.stringify(actual.wallTextureIds) === JSON.stringify(cell.wallTextureIds) &&
                    JSON.stringify(actual.floorTextureTransform) === JSON.stringify(cell.floorTextureTransform) &&
                    JSON.stringify(actual.ceilingTextureTransform) === JSON.stringify(cell.ceilingTextureTransform) &&
                    JSON.stringify(actual.wallTextureTransforms) === JSON.stringify(cell.wallTextureTransforms);
            }));
        }), true);
        const preview = await (await page.locator("#testPreviewFrame").elementHandle()).contentFrame();
        const redraws = await preview.evaluate(() => {
            const map = window.TardQuestWorldRuntime.map;
            const before = JSON.stringify(map.toData().cells);
            const frames = [];
            for (let count = 0; count < 3; ++count) {
                SceneRenderer.render(map);
                frames.push(SceneRenderer.$canvas.toDataURL());
            }
            return { stableCells: before === JSON.stringify(map.toData().cells),
                stablePixels: frames.every(frame => frame === frames[0]) };
        });
        assert.deepEqual(redraws, { stableCells: true, stablePixels: true });
        await page.evaluate(() => Editor.openEditorDestination("tabMap"));
    });

    await context.test("a deleted texture in a captured palette aborts painting atomically", async () => {
        const result = await page.evaluate(() => {
            Editor.setMapEditingLayer("terrain");
            Editor.mapEditing.terrain.target = "floor";
            World.setTextureDefinition({ id: "deleted-mix-texture", name: "Temporary texture" });
            Editor.setTerrainTexturePalette("floor", ["white", "deleted-mix-texture"]);
            Editor.setTerrainBrushFromControls();
            Editor.setMapEditingTool("brush");
            const context = Editor.createMapOperationContext();
            World.removeTextureDefinition("deleted-mix-texture");
            Editor.clearMapEditHistory();
            const before = JSON.stringify(Editor.getCurrentMap().toData());
            Editor.beginMapEditGesture(context);
            const changed = Editor.applyMapOperation(3, 3, context);
            Editor.commitMapEditGesture();
            Editor.textureRepositoryChanged();
            return { changed, identical: before === JSON.stringify(Editor.getCurrentMap().toData()),
                history: Editor.mapEditHistory.undo.length,
                palette: [...Editor.getTerrainTexturePalette()] };
        });
        assert.deepEqual(result, { changed: false, identical: true, history: 0, palette: ["white"] });
    });

    await context.test("legacy upgrade is explicit, cancelable, and complete",
        async () => {
            const opened = await page.evaluate(async () => {
                World.clear();
                const region = World.createRegion("Legacy Region");
                const map = World.createMap(region.id, "Legacy Map", 5, 5);
                map.updateCell(2, 2, { floorTextureId: "floor",
                    ceilingTextureId: "ceiling" });
                map.setCell(1, 1, "wall", { floorTextureId: "dirt",
                    wallTextureIds: { north: "default", east: "stone",
                        south: "moss", west: "missing-custom" } });
                const blob = await TardQuestWorldPackage.create(World.toData());
                return Editor.loadWorldFile(new File([blob], "legacy.tqworld",
                    { type: "application/zip" }));
            });
            assert.equal(opened, true);
            assert.deepEqual(await page.evaluate(() => ({
                definitions: World.getTextureDefinitions().length,
                legacy: Editor.detectLegacyTextureReferences(),
                dirty: Editor.hasUnsavedWorldChanges(),
            })), {
                definitions: 0,
                legacy: { counts: { default: 1, floor: 1, dirt: 1, stone: 1,
                    moss: 1, ceiling: 1 }, total: 6 },
                dirty: false,
            });

            await page.evaluate(() => {
                window.confirm = () => false;
                document.getElementById("addStarterTextures").click();
            });
            assert.deepEqual(await page.evaluate(() => ({
                definitions: World.getTextureDefinitions().length,
                floor: World.maps[0].getCell(2, 2).floorTextureId,
                dirty: Editor.hasUnsavedWorldChanges(),
            })), { definitions: 0, floor: "floor", dirty: false });

            await page.evaluate(() => {
                window.confirm = () => true;
                document.getElementById("addStarterTextures").click();
            });
            const upgraded = await page.evaluate(() => {
                const map = World.maps[0];
                return {
                    ids: World.getTextureDefinitions().map(({ id }) => id).sort(),
                    floor: map.getCell(2, 2).floorTextureId,
                    ceiling: map.getCell(2, 2).ceilingTextureId,
                    walls: { ...map.getCell(1, 1).wallTextureIds },
                    unresolved: Editor.getUnresolvedTextureReferences(),
                    dirty: Editor.hasUnsavedWorldChanges(),
                    status: document.getElementById("textureStatus").textContent,
                };
            });
            assert.deepEqual(upgraded.ids,
                starterIds);
            assert.equal(upgraded.floor, "dirt-1");
            assert.equal(upgraded.ceiling, "white");
            assert.deepEqual(upgraded.walls, { north: "white", east: "stone-1",
                south: "moss-1", west: "missing-custom" });
            assert.deepEqual(upgraded.unresolved, ["missing-custom"]);
            assert.equal(upgraded.dirty, true);
            assert.match(upgraded.status, /Upgraded 6 references/);
            assert.match(upgraded.status, /Unresolved: missing-custom/);
        });

    assert.deepEqual(errors, []);
});
