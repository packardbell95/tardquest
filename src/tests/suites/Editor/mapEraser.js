"use strict";

function Editor_mapEraser() {
    const withEditorMap = (gameMap, callback) => {
        const originalGetCurrentMap = Editor.getCurrentMap;
        const originalMapEditing = structuredClone(Editor.mapEditing);
        const originalMapSelection = structuredClone(Editor.mapSelection);
        const originalFinishMapClearOperation =
            Editor.finishMapClearOperation;
        const originalRefreshMapCellInspector =
            Editor.refreshMapCellInspector;
        const originalUpdateMapCellInspector = Editor.updateMapCellInspector;
        const originalUpdateMapEntityInspector =
            Editor.updateMapEntityInspector;

        Editor.getCurrentMap = () => gameMap;
        Editor.finishMapClearOperation = () => {};
        Editor.refreshMapCellInspector = () => {};
        Editor.updateMapCellInspector = () => {};
        Editor.updateMapEntityInspector = () => {};
        Editor.mapSelection = {
            x: null,
            y: null,
            entityPlacementId: null,
        };

        try {
            callback();
        } finally {
            Editor.getCurrentMap = originalGetCurrentMap;
            Editor.finishMapClearOperation = originalFinishMapClearOperation;
            Editor.refreshMapCellInspector = originalRefreshMapCellInspector;
            Editor.updateMapCellInspector = originalUpdateMapCellInspector;
            Editor.updateMapEntityInspector =
                originalUpdateMapEntityInspector;
            Editor.mapEditing = originalMapEditing;
            Editor.mapSelection = originalMapSelection;
        }
    };

    test("Terrain Wall Eraser preserves hidden floor and ceiling", () => {
        const gameMap = new GameMap(9, 9);
        gameMap.setCell(4, 4, "wall", {
            floorTextureId: "terrain-test",
            floorTextureTransform: { direction: "east",
                flipHorizontal: true, flipVertical: false },
            ceilingTextureId: "terrain-test",
            ceilingTextureTransform: { direction: "south",
                flipHorizontal: false, flipVertical: true },
        });
        World.setTextureDefinition({ id: "terrain-test", name: "Terrain Test",
            src: "data:image/png;base64,dGVzdA==", width: 1, height: 1 });

        try {
            withEditorMap(gameMap, () => {
                Editor.mapEditing.tool = "eraser";
                Editor.mapEditing.layer = "terrain";
                Editor.mapEditing.terrain.target = "wall";
                Editor.mapEditing.terrain.textureIds.floor = "terrain-test";
                Editor.mapEditing.brushSettings.radius = 0;
                Editor.applyMapTool(4, 4);

                const cell = gameMap.getCell(4, 4);
                Assert.isFalse(cell.isWall);
                Assert.equals("terrain-test", cell.floorTextureId);
                Assert.deepEquals({ direction: "east", flipHorizontal: true,
                    flipVertical: false }, cell.floorTextureTransform);
                Assert.equals("terrain-test", cell.ceilingTextureId);
                Assert.deepEquals({ direction: "south",
                    flipHorizontal: false, flipVertical: true },
                cell.ceilingTextureTransform);
            });
        } finally {
            World.removeTextureDefinition("terrain-test");
        }
    });

    test("Terrain Floor Eraser resets appearance without changing surfaces", () => {
        const gameMap = new GameMap(9, 9);
        gameMap.setCell(3, 3, "wall", {
            floorTextureId: "terrain-test",
            floorTextureTransform: { direction: "west",
                flipHorizontal: true, flipVertical: true },
            ceilingTextureId: "terrain-test",
            fogDensity: 0.4,
        });
        World.setTextureDefinition({ id: "terrain-test", name: "Terrain Test",
            src: "data:image/png;base64,dGVzdA==", width: 1, height: 1 });
        const addedDirt = ! World.getTextureDefinition("dirt-1");
        if (addedDirt) {
            World.setTextureDefinition({ id: "dirt-1", name: "Dirt 1",
                src: "data:image/png;base64,ZGlydA==", width: 1, height: 1 });
        }

        try {
            withEditorMap(gameMap, () => {
                Editor.mapEditing.tool = "eraser";
                Editor.mapEditing.layer = "terrain";
                Editor.mapEditing.terrain.target = "floor";
                Editor.mapEditing.brushSettings.radius = 0;
                Editor.applyMapTool(3, 3);

                const cell = gameMap.getCell(3, 3);
                Assert.isTrue(cell.isWall);
                Assert.equals("dirt-1", cell.floorTextureId);
                Assert.deepEquals({ direction: "north",
                    flipHorizontal: false, flipVertical: false },
                cell.floorTextureTransform);
                Assert.equals("terrain-test", cell.ceilingTextureId);
                Assert.approximately(0.4, cell.fogDensity);
            });
        } finally {
            World.removeTextureDefinition("terrain-test");
            if (addedDirt) World.removeTextureDefinition("dirt-1");
        }
    });

    test("Circular footprints have a smooth rasterized outline", () => {
        const gameMap = new GameMap(11, 11);

        withEditorMap(gameMap, () => {
            Editor.mapEditing.brushSettings = {
                shape: "circle",
                radius: 3,
                strength: 1,
                hardness: 1,
            };

            const footprint = Editor.getMapBrushFootprint(5, 5);
            const rowWidths = [];
            for (let y = 2; y <= 8; y++) {
                rowWidths.push(footprint.filter(coordinate =>
                    coordinate.y === y
                ).length);
            }

            Assert.deepEquals([3, 5, 7, 7, 7, 5, 3], rowWidths);
        });
    });

    test("Terrain radius uses exact square and circle footprints", () => {
        const gameMap = new GameMap(11, 11);

        withEditorMap(gameMap, () => {
            Editor.mapEditing.brushSettings = {
                shape: "square", radius: 2, strength: 1, hardness: 1,
            };
            Assert.count(25, Editor.getMapBrushFootprint(5, 5));
            Editor.mapEditing.brushSettings.shape = "circle";
            Assert.count(21, Editor.getMapBrushFootprint(5, 5));
        });
    });

    test("Terrain tools batch radius mutations and UI refreshes", () => {
        const gameMap = new GameMap(11, 11);
        gameMap.setEntrance(1, 1, 0);
        for (const definition of [
            { id: "terrain-a", name: "Terrain A" },
            { id: "terrain-b", name: "Terrain B" },
        ]) {
            World.setTextureDefinition({ ...definition,
                src: "data:image/png;base64,dGVzdA==", width: 1, height: 1 });
        }

        try {
            withEditorMap(gameMap, () => {
                const methodNames = ["renderMapCell",
                    "updateMapCellInspector", "updateMapEntranceControls",
                    "queueTestPreviewWorldUpdate",
                    "scheduleInformationArchitectureUpdate"];
                const originals = Object.fromEntries(methodNames.map(name =>
                    [name, Editor[name]]));
                const counts = Object.fromEntries(methodNames.map(name =>
                    [name, 0]));
                for (const name of methodNames) {
                    Editor[name] = () => { counts[name]++; };
                }

                try {
                    Editor.mapEditing.layer = "terrain";
                    Editor.mapEditing.tool = "brush";
                    Editor.mapEditing.brushSettings = {
                        shape: "square", radius: 2,
                        strength: 1, hardness: 1,
                    };
                    Editor.mapEditing.terrain.target = "wall";
                    Editor.mapEditing.terrain.wallFace = "all";
                    Editor.mapEditing.terrain.textureIds.wall = "terrain-a";
                    Editor.mapEditing.terrain.transforms.wall = {
                        rotation: 0, flipHorizontal: false,
                        flipVertical: false,
                    };
                    Editor.mapSelection = { x: 5, y: 5,
                        entityPlacementId: null };
                    Editor.setTerrainBrushFromControls();

                    Assert.isTrue(Editor.applyMapTool(5, 5));
                    const footprint = Editor.getMapBrushFootprint(5, 5);
                    Assert.count(25, footprint);
                    Assert.isTrue(footprint.every(({ x, y }) =>
                        gameMap.getCell(x, y).isWall));
                    Assert.equals(25, counts.renderMapCell);
                    Assert.equals(1, counts.updateMapCellInspector);
                    Assert.equals(1, counts.updateMapEntranceControls);
                    Assert.equals(1, counts.queueTestPreviewWorldUpdate);
                    Assert.equals(1,
                        counts.scheduleInformationArchitectureUpdate);

                    for (const name of methodNames) counts[name] = 0;
                    Editor.mapEditing.terrain.wallFace = "north";
                    Editor.mapEditing.terrain.textureIds.wall = "terrain-b";
                    Editor.mapEditing.terrain.transforms.wall.rotation = 90;
                    Editor.setTerrainBrushFromControls();
                    Assert.isTrue(Editor.applyMapTool(5, 5));
                    Assert.isTrue(footprint.every(({ x, y }) => {
                        const cell = gameMap.getCell(x, y);
                        return cell.wallTextureIds.north === "terrain-b" &&
                            cell.wallTextureIds.east === "terrain-a" &&
                            cell.wallTextureTransforms.north.rotation === 90;
                    }));
                    Assert.equals(25, counts.renderMapCell);
                    Assert.equals(1, counts.updateMapCellInspector);
                    Assert.equals(1, counts.updateMapEntranceControls);

                    for (const name of methodNames) counts[name] = 0;
                    Assert.isFalse(Editor.applyMapTool(5, 5));
                    Assert.isTrue(methodNames.every(name =>
                        counts[name] === 0));

                    for (const name of methodNames) counts[name] = 0;
                    Editor.mapEditing.tool = "eraser";
                    Editor.mapEditing.terrain.target = "wall";
                    Editor.mapEditing.terrain.textureIds.floor = "terrain-a";
                    Assert.isTrue(Editor.applyMapTool(5, 5));
                    Assert.isTrue(footprint.every(({ x, y }) =>
                        ! gameMap.getCell(x, y).isWall));
                    Assert.equals(25, counts.renderMapCell);
                    Assert.equals(1, counts.updateMapCellInspector);
                    Assert.equals(1, counts.updateMapEntranceControls);
                    Assert.equals(1, counts.queueTestPreviewWorldUpdate);

                    for (const name of methodNames) counts[name] = 0;
                    Editor.mapEditing.tool = "brush";
                    Editor.mapEditing.terrain.textureIds.wall = "missing";
                    Editor.setTerrainBrushFromControls();
                    Assert.isFalse(Editor.applyMapTool(5, 5));
                    Assert.isTrue(footprint.every(({ x, y }) =>
                        ! gameMap.getCell(x, y).isWall));
                    Assert.isTrue(methodNames.every(name =>
                        counts[name] === 0));

                    for (const name of methodNames) counts[name] = 0;
                    Editor.mapEditing.tool = "brush";
                    Editor.mapEditing.brushSettings.radius = 0;
                    Editor.mapEditing.terrain.target = "wall";
                    Editor.mapEditing.terrain.wallFace = "all";
                    Editor.mapEditing.terrain.textureIds.wall = "terrain-a";
                    Editor.mapEditing.terrain.transforms.wall.rotation = 0;
                    Editor.setTerrainBrushFromControls();
                    const context = Editor.createMapOperationContext();
                    Assert.isTrue(Editor.applyMapToolStroke(
                        { x: 2, y: 8 }, { x: 8, y: 8 }, context));
                    Assert.isTrue([3, 4, 5, 6, 7, 8].every(x =>
                        gameMap.getCell(x, 8).isWall));
                    Assert.equals(6, counts.renderMapCell);
                    Assert.equals(0, counts.updateMapCellInspector);
                    Assert.equals(1, counts.updateMapEntranceControls);
                    Assert.equals(1, counts.queueTestPreviewWorldUpdate);
                } finally {
                    for (const [name, method] of Object.entries(originals)) {
                        Editor[name] = method;
                    }
                }
            });
        } finally {
            World.removeTextureDefinition("terrain-a");
            World.removeTextureDefinition("terrain-b");
        }
    });

    test("Large Terrain brushes coalesce operation-level refreshes", () => {
        const gameMap = new GameMap(25, 25);
        gameMap.setEntrance(1, 1, 0);
        World.setTextureDefinition({ id: "terrain-large",
            name: "Terrain Large", src: "data:image/png;base64,dGVzdA==",
            width: 1, height: 1 });

        try {
            withEditorMap(gameMap, () => {
                const originals = {
                    renderMapCell: Editor.renderMapCell,
                    updateMapCellInspector: Editor.updateMapCellInspector,
                    updateMapEntranceControls: Editor.updateMapEntranceControls,
                    queueTestPreviewWorldUpdate:
                        Editor.queueTestPreviewWorldUpdate,
                };
                const counts = { rendered: 0, inspector: 0,
                    entrances: 0, preview: 0 };
                Editor.renderMapCell = () => { counts.rendered++; };
                Editor.updateMapCellInspector = () => { counts.inspector++; };
                Editor.updateMapEntranceControls = () => {
                    counts.entrances++;
                };
                Editor.queueTestPreviewWorldUpdate = () => {
                    counts.preview++;
                };
                try {
                    Editor.mapEditing.layer = "terrain";
                    Editor.mapEditing.tool = "brush";
                    Editor.mapEditing.brushSettings = {
                        shape: "square", radius: 10,
                        strength: 1, hardness: 1,
                    };
                    Editor.mapEditing.terrain.target = "wall";
                    Editor.mapEditing.terrain.wallFace = "all";
                    Editor.mapEditing.terrain.textureIds.wall =
                        "terrain-large";
                    Editor.mapSelection = { x: 12, y: 12,
                        entityPlacementId: null };
                    Editor.setTerrainBrushFromControls();
                    Assert.isTrue(Editor.applyMapTool(12, 12));
                    Assert.equals(441, counts.rendered);
                    Assert.equals(1, counts.inspector);
                    Assert.equals(1, counts.entrances);
                    Assert.equals(1, counts.preview);
                } finally {
                    Object.assign(Editor, originals);
                }
            });
        } finally {
            World.removeTextureDefinition("terrain-large");
        }
    });

    test("Terrain texture preflight is atomic and gesture-deduplicated", () => {
        const gameMap = new GameMap(25, 25);
        gameMap.setEntrance(1, 1, 0);
        World.setTextureDefinition({ id: "terrain-valid",
            name: "Terrain Valid", src: "data:image/png;base64,dGVzdA==",
            width: 1, height: 1 });
        const existingDirt = World.getTextureDefinition("dirt-1");
        if (existingDirt) World.removeTextureDefinition("dirt-1");

        try {
            withEditorMap(gameMap, () => {
                const originals = {
                    announceMapEditingStatus:
                        Editor.announceMapEditingStatus,
                    renderMapCell: Editor.renderMapCell,
                    updateMapEntranceControls:
                        Editor.updateMapEntranceControls,
                    queueTestPreviewWorldUpdate:
                        Editor.queueTestPreviewWorldUpdate,
                    scheduleInformationArchitectureUpdate:
                        Editor.scheduleInformationArchitectureUpdate,
                };
                const counts = { warnings: 0, rendered: 0,
                    entrances: 0, preview: 0, information: 0 };
                Editor.announceMapEditingStatus = () => {
                    counts.warnings++;
                };
                Editor.renderMapCell = () => { counts.rendered++; };
                Editor.updateMapEntranceControls = () => {
                    counts.entrances++;
                };
                Editor.queueTestPreviewWorldUpdate = () => {
                    counts.preview++;
                };
                Editor.scheduleInformationArchitectureUpdate = () => {
                    counts.information++;
                };

                try {
                    Editor.mapEditing.layer = "terrain";
                    Editor.mapEditing.tool = "brush";
                    Editor.mapEditing.brushSettings = {
                        shape: "square", radius: 10,
                        strength: 1, hardness: 1,
                    };
                    const brush = {
                        layer: "terrain",
                        value: {
                            target: "wall",
                            textureId: "missing-wall",
                            wallFace: "all",
                            transform: { rotation: 0,
                                flipHorizontal: false,
                                flipVertical: false },
                        },
                    };
                    const statusMessages = new Set();
                    const context = { operation: "paint", layer: "terrain",
                        brush, statusMessages };
                    Assert.isFalse(Editor.applyTerrainOperationAtCenters(
                        [{ x: 12, y: 12 }], context));
                    Assert.isFalse(Editor.applyTerrainOperationAtCenters(
                        [{ x: 13, y: 12 }], context));
                    Assert.equals(1, counts.warnings);
                    Assert.isTrue(Editor.getMapBrushFootprint(12, 12)
                        .every(({ x, y }) =>
                            ! gameMap.getCell(x, y).isWall));
                    Assert.equals(0, counts.rendered);
                    Assert.equals(0, counts.entrances);
                    Assert.equals(0, counts.preview);
                    Assert.equals(0, counts.information);

                    Editor.mapEditing.brushSettings.radius = 2;
                    for (const { x, y } of
                        Editor.getMapBrushFootprint(12, 12)) {
                        gameMap.setCell(x, y, "wall", {
                            wallTextureIds: Object.fromEntries(
                                Editor.wallFaces.map(face =>
                                    [face, "terrain-valid"])),
                        });
                    }
                    Editor.mapEditing.tool = "eraser";
                    Editor.mapEditing.terrain.target = "wall";
                    Editor.mapEditing.terrain.textureIds.floor =
                        "missing-floor";
                    Assert.isTrue(Editor.applyMapTool(12, 12));
                    Assert.equals(1, counts.warnings);
                    Assert.isTrue(Editor.getMapBrushFootprint(12, 12)
                        .every(({ x, y }) =>
                            ! gameMap.getCell(x, y).isWall));

                    for (const { x, y } of
                        Editor.getMapBrushFootprint(12, 12)) {
                        gameMap.setCell(x, y, "floor", {
                            floorTextureId: "terrain-valid",
                            ceilingTextureId: "terrain-valid",
                        });
                    }
                    Editor.mapEditing.terrain.target = "floor";
                    Editor.mapEditing.terrain.textureIds.wall =
                        "missing-wall";
                    Assert.isFalse(Editor.applyMapTool(12, 12));
                    Assert.equals(2, counts.warnings);
                    Assert.isTrue(Editor.getMapBrushFootprint(12, 12)
                        .every(({ x, y }) =>
                            ! gameMap.getCell(x, y).isWall));

                    Editor.mapEditing.terrain.target = "ceiling";
                    Editor.mapEditing.terrain.textureIds.ceiling =
                        "missing-ceiling";
                    Assert.isTrue(Editor.applyMapTool(12, 12));
                    Assert.equals(2, counts.warnings);
                    Assert.isTrue(Editor.getMapBrushFootprint(12, 12)
                        .every(({ x, y }) =>
                            gameMap.getCell(x, y).ceilingTextureId === null));

                    const directBrush = { ...brush,
                        value: { ...brush.value, target: "floor" } };
                    Assert.isFalse(Editor.applyTerrainBrush(
                        12, 12, directBrush));
                    Assert.equals(3, counts.warnings);
                } finally {
                    Object.assign(Editor, originals);
                }
            });
        } finally {
            World.removeTextureDefinition("terrain-valid");
            if (existingDirt) World.setTextureDefinition(existingDirt);
        }
    });

    test("Terrain radius changes legal cells beside protected perimeter", () => {
        const gameMap = new GameMap(7, 7);
        World.setTextureDefinition({ id: "terrain-edge",
            name: "Terrain Edge", src: "data:image/png;base64,dGVzdA==",
            width: 1, height: 1 });
        for (let y = 0; y <= 2; y++) {
            for (let x = 0; x <= 2; x++) {
                gameMap.setCell(x, y, "wall", {
                    floorTextureId: "buried-old",
                    wallTextureIds: { north: "terrain-edge",
                        east: "terrain-edge", south: "terrain-edge",
                        west: "terrain-edge" },
                });
            }
        }
        gameMap.updateCell(2, 2, { fogDensity: 0.45 });

        try {
            withEditorMap(gameMap, () => {
                Editor.mapEditing.layer = "terrain";
                Editor.mapEditing.tool = "brush";
                Editor.mapEditing.brushSettings = {
                    shape: "square", radius: 1,
                    strength: 1, hardness: 1,
                };
                Editor.mapEditing.terrain.target = "floor";
                Editor.mapEditing.terrain.textureIds.floor = "terrain-edge";
                Editor.setTerrainBrushFromControls();
                Assert.isTrue(Editor.applyMapTool(1, 1));
                Assert.isTrue([[0, 0], [1, 0], [2, 0], [0, 1], [1, 1],
                    [2, 1], [0, 2], [1, 2], [2, 2]]
                    .every(([x, y]) => gameMap.getCell(x, y).isWall));
                Assert.isTrue([[0, 0], [1, 0], [2, 0], [0, 1], [1, 1],
                    [2, 1], [0, 2], [1, 2], [2, 2]]
                    .every(([x, y]) =>
                        gameMap.getCell(x, y).floorTextureId ===
                            "terrain-edge"));
                Assert.approximately(0.45,
                    gameMap.getCell(2, 2).fogDensity);
            });
        } finally {
            World.removeTextureDefinition("terrain-edge");
        }
    });

    test("Lighting Eraser removes light with brush falloff", () => {
        const gameMap = new GameMap(9, 9);
        const ambientLight = { r: 0.2, g: 0.4, b: 0.6 };
        gameMap.updateCell(4, 4, { ambientLight });
        gameMap.updateCell(6, 4, { ambientLight });
        gameMap.updateCell(7, 4, { ambientLight });

        withEditorMap(gameMap, () => {
            Editor.mapEditing.tool = "eraser";
            Editor.mapEditing.layer = "lighting";
            Editor.mapEditing.brushSettings = {
                shape: "circle",
                radius: 2,
                strength: 0.5,
                hardness: 0.5,
            };
            Editor.applyMapTool(4, 4);

            const center = gameMap.getCell(4, 4).ambientLight;
            Assert.approximately(0.1, center.r);
            Assert.approximately(0.2, center.g);
            Assert.approximately(0.3, center.b);

            const edge = gameMap.getCell(6, 4).ambientLight;
            Assert.approximately(0.16, edge.r);
            Assert.approximately(0.32, edge.g);
            Assert.approximately(0.48, edge.b);

            Assert.deepEquals(
                ambientLight,
                gameMap.getCell(7, 4).ambientLight
            );
        });
    });

    test("Fog Eraser reduces density with brush falloff", () => {
        const gameMap = new GameMap(9, 9);
        const fog = {
            fogColor: { r: 0.25, g: 0.5, b: 0.75 },
            fogDensity: 1,
        };
        gameMap.updateCell(4, 4, fog);
        gameMap.updateCell(6, 4, fog);
        gameMap.updateCell(7, 4, fog);

        withEditorMap(gameMap, () => {
            Editor.mapEditing.tool = "eraser";
            Editor.mapEditing.layer = "fog";
            Editor.mapEditing.brushSettings = {
                shape: "circle",
                radius: 2,
                strength: 0.5,
                hardness: 0.5,
            };
            Editor.applyMapTool(4, 4);

            Assert.approximately(0.5, gameMap.getCell(4, 4).fogDensity);
            Assert.approximately(0.8, gameMap.getCell(6, 4).fogDensity);
            Assert.approximately(1, gameMap.getCell(7, 4).fogDensity);
            Assert.deepEquals(
                fog.fogColor,
                gameMap.getCell(4, 4).fogColor
            );
        });
    });

    test("Entity Eraser removes every placement from its cell", () => {
        const gameMap = new GameMap(9, 9);
        gameMap.addEntityPlacement("first", 4, 4);
        gameMap.addEntityPlacement("second", 4, 4);
        gameMap.addEntityPlacement("neighbor", 5, 4);

        withEditorMap(gameMap, () => {
            Editor.mapEditing.tool = "eraser";
            Editor.mapEditing.layer = "entities";
            Editor.applyMapTool(4, 4);

            Assert.count(0, gameMap.getEntityPlacementsAt(4, 4));
            Assert.count(1, gameMap.getEntityPlacementsAt(5, 4));
        });
    });

    test("Terrain Eraser removes ceilings without changing floors", () => {
        const gameMap = new GameMap(9, 9);
        gameMap.updateCell(4, 4, {
            floorTextureId: "floor",
            ceilingTextureId: "ceiling",
        });
        gameMap.updateCell(5, 4, {
            floorTextureId: "floor-neighbor",
            ceilingTextureId: "ceiling-neighbor",
        });

        withEditorMap(gameMap, () => {
            Editor.mapEditing.layer = "terrain";
            Editor.mapEditing.tool = "eraser";
            Editor.mapEditing.terrain.target = "ceiling";
            Editor.mapEditing.brushSettings = {
                shape: "square", radius: 1, strength: 0.1, hardness: 0,
            };
            Editor.applyMapTool(4, 4);

            Assert.equals("floor", gameMap.getCell(4, 4).floorTextureId);
            Assert.equals("floor-neighbor",
                gameMap.getCell(5, 4).floorTextureId);
            Assert.equals(null, gameMap.getCell(4, 4).ceilingTextureId);
            Assert.equals(null, gameMap.getCell(5, 4).ceilingTextureId);
            Assert.equals("eraser", Editor.mapEditing.tool);
        });
    });

    test("Delete clears full Circle and Square footprints", () => {
        const gameMap = new GameMap(11, 11);

        withEditorMap(gameMap, () => {
            Editor.mapEditing.tool = "brush";
            Editor.mapEditing.layer = "lighting";
            Editor.mapSelection = {
                x: 5, y: 5, entityPlacementId: null,
            };
            Editor.mapEditing.brushSettings = {
                shape: "circle", radius: 2, strength: 0.05, hardness: 0,
            };
            for (const coordinate of Editor.getMapBrushFootprint(5, 5)) {
                gameMap.updateCell(coordinate.x, coordinate.y, {
                    ambientLight: { r: 1, g: 1, b: 1 },
                });
            }
            gameMap.updateCell(3, 3, {
                ambientLight: { r: 1, g: 1, b: 1 },
            });
            Editor.deleteSelectedMapContent();
            Assert.equals(0, gameMap.getCell(5, 5).ambientLight.r);
            Assert.equals(0, gameMap.getCell(3, 5).ambientLight.r);
            Assert.equals(1, gameMap.getCell(3, 3).ambientLight.r);

            Editor.mapEditing.brushSettings.shape = "square";
            Editor.deleteSelectedMapContent();
            Assert.equals(0, gameMap.getCell(3, 3).ambientLight.r);
        });
    });

    test("Delete preserves precise and bulk entity removal modes", () => {
        const gameMap = new GameMap(9, 9);
        const first = gameMap.addEntityPlacement("first", 4, 4);
        const second = gameMap.addEntityPlacement("second", 4, 4);
        gameMap.addEntityPlacement("neighbor", 5, 4);

        withEditorMap(gameMap, () => {
            Editor.mapEditing.layer = "entities";
            Editor.mapEditing.tool = "select";
            Editor.mapEditing.brushSettings.radius = 2;
            Editor.mapSelection = {
                x: 4, y: 4, entityPlacementId: first.id,
            };
            Editor.deleteSelectedMapContent();
            Assert.deepEquals(
                [second.id],
                gameMap.getEntityPlacementsAt(4, 4).map(item => item.id)
            );
            Assert.count(1, gameMap.getEntityPlacementsAt(5, 4));

            Editor.mapEditing.tool = "eraser";
            Editor.deleteSelectedMapContent();
            Assert.count(0, gameMap.getEntityPlacementsAt(4, 4));
            Assert.count(0, gameMap.getEntityPlacementsAt(5, 4));
        });
    });

    test("Brush controls follow the active tool and layer", () => {
        const controlDefinitions = [
            { attribute: "data-map-brush-controls", name: "radius" },
            {
                attribute: "data-map-lighting-fog-brush-controls",
                name: "strength",
            },
            {
                attribute: "data-map-lighting-fog-brush-controls",
                name: "hardness",
            },
        ];
        const $controls = controlDefinitions.map(definition => {
            const $control = document.createElement("label");
            $control.setAttribute("data-map-brush-controls", "");
            if (definition.attribute !== "data-map-brush-controls") {
                $control.setAttribute(definition.attribute, "");
            }
            $control.dataset.controlName = definition.name;
            $control.appendChild(document.createElement("input"));
            document.body.appendChild($control);
            return $control;
        });

        withEditorMap(new GameMap(9, 9), () => {
            Editor.mapEditing.tool = "brush";
            Editor.mapEditing.layer = "terrain";
            Editor.updateMapBrushControls();
            Assert.isFalse($controls[0].hidden);
            Assert.isTrue($controls[1].hidden);
            Assert.isTrue($controls[2].hidden);

            Editor.mapEditing.layer = "lighting";
            Editor.updateMapBrushControls();
            Assert.isFalse($controls[1].hidden);
            Assert.isFalse($controls[2].hidden);

            Editor.mapEditing.tool = "select";
            Editor.updateMapBrushControls();
            Assert.isTrue($controls.every($control => $control.hidden));
        });

        $controls.forEach($control => $control.remove());
    });

    test("Lighting and fog controls are only available to the Brush", () => {
        const createdControls = [];
        const getLayerControls = layer => {
            const existing = document.querySelector(
                `[data-map-layer-controls="${layer}"]`
            );
            if (existing) return existing;
            const $controls = document.createElement("div");
            $controls.dataset.mapLayerControls = layer;
            $controls.dataset.mapBrushOnlyLayerControls = "";
            document.body.appendChild($controls);
            createdControls.push($controls);
            return $controls;
        };
        const $lightingControls = getLayerControls("lighting");
        const $fogControls = getLayerControls("fog");

        withEditorMap(new GameMap(9, 9), () => {
            Editor.mapEditing.layer = "lighting";
            Editor.setMapEditingTool("brush");
            Assert.isFalse($lightingControls.hidden);

            Editor.setMapEditingTool("eraser");
            Assert.isTrue($lightingControls.hidden);

            Editor.mapEditing.layer = "fog";
            Editor.updateMapEditingLayerControls();
            Assert.isTrue($lightingControls.hidden);
            Assert.isTrue($fogControls.hidden);

            Editor.setMapEditingTool("brush");
            Assert.isFalse($fogControls.hidden);

            Editor.setMapEditingTool("eyedropper");
            Assert.isTrue($fogControls.hidden);
        });

        createdControls.forEach($control => $control.remove());
    });
}
