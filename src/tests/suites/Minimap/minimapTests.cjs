"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {
    MinimapConfiguration,
    MinimapTooltipRegistry,
    MinimapRenderer,
} = require("../../../scripts/Minimap.js");

test("default viewport preserves the original 30 by 11 character layout", () => {
    const defaults = MinimapConfiguration.createDefaults();
    assert.deepEqual(defaults.viewport, {
        widthCells: 30,
        heightCells: 11,
        lockToMapBounds: true,
    });
    assert.equal(defaults.viewport.widthCells * MinimapRenderer.cellWidth, 216);
    assert.equal(defaults.viewport.heightCells * MinimapRenderer.cellHeight, 165);
});

test("camera positioning clamps independently on each axis", () => {
    assert.deepEqual(MinimapConfiguration.cameraOrigin(
        120, 80, 60, 40,
        { widthCells: 25, heightCells: 21, lockToMapBounds: true }
    ), { x: 48, y: 30 });
    assert.deepEqual(MinimapConfiguration.cameraOrigin(
        120, 80, 1, 78,
        { widthCells: 25, heightCells: 21, lockToMapBounds: true }
    ), { x: 0, y: 59 });
});

test("unlocked cameras keep the player at the floor anchor", () => {
    assert.deepEqual(MinimapConfiguration.cameraOrigin(
        20, 20, 0, 0,
        { widthCells: 6, heightCells: 4, lockToMapBounds: false }
    ), { x: -3, y: -2 });
});

test("small maps are centered independently on locked viewport axes", () => {
    const effective = MinimapConfiguration.effective({}, {
        viewport: { widthCells: 31, heightCells: 17 },
    });
    assert.equal(effective.viewport.widthCells, 31);
    assert.equal(effective.viewport.heightCells, 17);
    assert.deepEqual(MinimapConfiguration.cameraOrigin(
        5, 5, 2, 2, effective.viewport
    ), { x: -13, y: -6 });
    assert.deepEqual(MinimapConfiguration.cameraOrigin(
        5, 40, 2, 20, effective.viewport
    ), { x: -13, y: 12 });
    assert.deepEqual(MinimapConfiguration.cameraOrigin(
        80, 5, 40, 2, effective.viewport
    ), { x: 25, y: -6 });
    assert.deepEqual(MinimapConfiguration.cameraOrigin(
        5, 5, 2, 2,
        { ...effective.viewport, lockToMapBounds: false }
    ), { x: -13, y: -6 });
});

test("map configuration remains sparse while effective values inherit", () => {
    const overrides = MinimapConfiguration.normalize({
        viewport: { lockToMapBounds: false },
        tooltip: { void: { enabled: true, title: "Beyond" } },
    }, { sparse: true });
    assert.deepEqual(overrides, {
        viewport: { lockToMapBounds: false },
        tooltip: { void: { enabled: true, title: "Beyond" } },
    });

    const effective = MinimapConfiguration.effective({
        viewport: { widthCells: 15 },
        appearance: { void: { fill: "#123456" } },
    }, overrides);
    assert.equal(effective.viewport.widthCells, 15);
    assert.equal(effective.viewport.heightCells, 11);
    assert.equal(effective.viewport.lockToMapBounds, false);
    assert.equal(effective.appearance.void.background, "#123456");
    assert.equal(effective.tooltip.void.title, "Beyond");
});

test("presentation policy hides explored cells without mutating semantics", () => {
    const renderer = Object.create(MinimapRenderer.prototype);
    assert.equal(renderer.getPresentationState(
        MinimapConfiguration.states.EXPLORED,
        { visibility: { showPreviouslyExplored: false } }
    ), MinimapConfiguration.states.UNEXPLORED);
    assert.equal(renderer.getPresentationState(
        MinimapConfiguration.states.VISIBLE,
        { visibility: { showPreviouslyExplored: false } }
    ), MinimapConfiguration.states.VISIBLE);
});

test("pointer hit testing distinguishes cells, void, and canvas exterior", () => {
    const renderer = Object.create(MinimapRenderer.prototype);
    renderer.canvas = {
        getBoundingClientRect: () => ({
            left: 10, top: 20, width: 60, height: 40,
        }),
    };
    renderer.camera = { x: -3, y: -2 };
    renderer.gameMap = {
        inBounds: (x, y) => x >= 0 && y >= 0 && x < 5 && y < 5,
    };
    Object.defineProperty(renderer, "configuration", {
        value: { viewport: { widthCells: 6, heightCells: 4 } },
    });

    assert.deepEqual(renderer.pointerToTarget({ clientX: 15, clientY: 25 }),
        { kind: "void" });
    assert.deepEqual(renderer.pointerToTarget({ clientX: 45, clientY: 45 }),
        { kind: "cell", x: 0, y: 0 });
    assert.deepEqual(renderer.pointerToTarget({ clientX: 5, clientY: 25 }),
        { kind: "outsideCanvas" });
});

test("tooltip providers compose structured fragments in registration order",
    () => {
        const registry = new MinimapTooltipRegistry()
            .register("terrain", () => ({
                title: "Floor", coordinate: { x: 2, y: 3 },
            }))
            .register("entity", () => ({
                entries: [{ type: "entity", id: "rat", label: "Rat" }],
            }));
        assert.deepEqual(registry.compose({}), {
            title: "Floor",
            entries: [{ type: "entity", id: "rat", label: "Rat" }],
            coordinate: { x: 2, y: 3 },
            icon: null,
        });
    });

test("camera changes can retarget a stationary pointer", () => {
    const renderer = Object.create(MinimapRenderer.prototype);
    renderer.hoverTarget = { kind: "cell", x: 1, y: 1 };
    renderer.pointerToTarget = () => ({ kind: "cell", x: 2, y: 1 });
    let refreshes = 0;
    renderer.refreshTooltip = () => refreshes++;

    assert.equal(renderer.updateHoverTarget({ clientX: 20, clientY: 20 }), true);
    assert.deepEqual(renderer.hoverTarget, { kind: "cell", x: 2, y: 1 });
    assert.equal(refreshes, 1);
});

test("the void background is filled once without per-cell stripes", () => {
    const renderer = Object.create(MinimapRenderer.prototype);
    const calls = [];
    const savedStates = [];
    const context = {
        globalAlpha: 1,
        fillStyle: "#000000",
        setTransform() {},
        clearRect() {},
        save() {
            savedStates.push({
                globalAlpha: this.globalAlpha,
                fillStyle: this.fillStyle,
            });
        },
        restore() {
            Object.assign(this, savedStates.pop());
        },
        fillRect(...args) {
            calls.push({
                type: "rectangle",
                color: this.fillStyle,
                opacity: this.globalAlpha,
                args,
            });
        },
        fillText() {},
    };
    const config = MinimapConfiguration.effective({}, {
        viewport: { widthCells: 3, heightCells: 3 },
        appearance: {
            void: {
                character: "*",
                foreground: "#ffffff",
                background: "#dfaa00",
                opacity: 0.5,
            },
        },
    });
    renderer.gameMap = {
        width: 1,
        height: 1,
        entities: [],
        inBounds: (x, y) => x === 0 && y === 0,
        getCell: () => ({
            currentlyVisible: true,
            isWall: false,
            mapCharacter: ".",
        }),
    };
    renderer.getPlayer = () => null;
    renderer.canvas = { getContext: () => context };
    renderer.resizeCanvas = () => ({ width: 21.6, height: 45, ratio: 1 });
    renderer.camera = { x: 0, y: 0 };
    renderer.lastPointerPosition = null;
    renderer.dirty = true;
    Object.defineProperty(renderer, "configuration", { value: config });

    renderer.render();
    assert.deepEqual(renderer.camera, { x: -1, y: -1 });
    assert.deepEqual(calls, [
        { type: "rectangle", color: "#000000", opacity: 1,
            args: [0, 0, 21.6, 45] },
        { type: "rectangle", color: "#dfaa00", opacity: 0.5,
            args: [0, 0, 21.6, 45] },
        { type: "rectangle", color: "#000000", opacity: 1,
            args: [7.2, 15, 7.2, 15] },
    ]);

    config.appearance.void.background = null;
    calls.length = 0;
    renderer.render(true);
    assert.equal(calls.length, 2);
    assert.deepEqual(calls[0], {
        type: "rectangle", color: "#000000", opacity: 1,
        args: [0, 0, 21.6, 45],
    });
});

test("render replaces terrain glyphs only with eligible topmost entities",
    () => {
        const renderer = Object.create(MinimapRenderer.prototype);
        const config = MinimapConfiguration.effective({}, {
            viewport: { widthCells: 6, heightCells: 1 },
            appearance: {
                floor: { background: "#123456", stroke: "#ffffff" },
                wall: { background: "#654321", stroke: "#ffffff" },
            },
        });
        const makeEntity = (type, character, x, extra = {}) => ({
            type, x, y: 0, getDisplayCharacter: () => character, ...extra,
        });
        const player = makeEntity("player", "►", 0);
        const tangible = makeEntity("tangible", "T", 1, { onTouch() {} });
        const ghost = makeEntity("ghost", "G", 1);
        const entities = [
            player,
            makeEntity("other", "O", 0),
            tangible,
            ghost,
            makeEntity("hidden", "H", 2),
            makeEntity("inactive", "I", 2, { isActive: false }),
            makeEntity("current", "C", 3),
            makeEntity("always", "A", 4),
            makeEntity("explored", "E", 5),
        ];
        renderer.gameMap = {
            width: 6,
            height: 1,
            entities,
            inBounds: (x, y) => x >= 0 && x < 6 && y === 0,
            getCell: x => ({
                currentlyVisible: x < 3,
                isExplored: x < 3 || x === 5,
                isWall: x === 1,
                mapCharacter: x === 1 ? "#" : ".",
            }),
        };
        renderer.getPlayer = () => player;
        renderer.getEntityDefinition = id => ({
            minimap: {
                hidden: { visible: false },
                ghost: { layer: 500 },
                always: { visibility: "always" },
                explored: { visibility: "explored" },
            }[id] ?? {},
        });
        renderer.camera = { x: 0, y: 0 };
        renderer.lastPointerPosition = null;
        Object.defineProperty(renderer, "configuration", { value: config });

        const cellWidth = MinimapRenderer.cellWidth;
        const cellHeight = MinimapRenderer.cellHeight;
        const fills = [];
        const strokes = [];
        const backgrounds = [];
        const savedStates = [];
        const context = {
            fillStyle: "#000000",
            globalAlpha: 1,
            setTransform() {},
            clearRect() {
                fills.length = 0;
                strokes.length = 0;
                backgrounds.length = 0;
            },
            save() {
                savedStates.push({
                    fillStyle: this.fillStyle, globalAlpha: this.globalAlpha,
                });
            },
            restore() {
                Object.assign(this, savedStates.pop());
            },
            fillText(character, x) {
                fills.push([Math.floor(x / cellWidth), character]);
            },
            strokeText(character, x) {
                strokes.push([Math.floor(x / cellWidth), character]);
            },
            fillRect(x, y, width, height) {
                if (width === cellWidth && height === cellHeight) {
                    backgrounds.push([Math.round(x / cellWidth),
                        this.fillStyle, this.globalAlpha]);
                }
            },
        };
        renderer.canvas = { getContext: () => context };
        renderer.resizeCanvas = () => ({
            width: 6 * cellWidth, height: cellHeight, ratio: 1,
        });
        const glyphsAt = x => fills
            .filter(([cellX]) => cellX === x)
            .map(([, character]) => character);

        renderer.render(true);
        assert.deepEqual(Array.from({ length: 6 }, (_, x) => glyphsAt(x)), [
            ["►"], ["T"], ["."], ["?"], ["A"], ["E"],
        ]);
        assert.deepEqual(strokes, [[2, "."]]);
        assert.ok(backgrounds.some(([x, color, alpha]) =>
            x === 0 && color === "#123456" && alpha === 1));
        assert.ok(backgrounds.some(([x, color, alpha]) =>
            x === 1 && color === "#654321" && alpha === 1));
        assert.ok(backgrounds.some(([x, color, alpha]) =>
            x === 5 && color === "#123456" && alpha === 0.45));

        // Hover must retain the drawn entity even on an unexplored cell.
        renderer.hoverTarget = { kind: "cell", x: 4, y: 0 };
        renderer.render(true);
        assert.deepEqual(glyphsAt(4), ["A", "A"]);
        assert.ok(backgrounds.some(([x, color]) =>
            x === 4 && color === "#ffffff"));

        // When the entities depart, their former terrain glyphs return.
        renderer.hoverTarget = null;
        entities.splice(entities.indexOf(tangible), 1);
        ghost.isVisibleOnMinimap = false;
        player.x = 2;
        entities.splice(entities.findIndex(entity => entity.type === "other"), 1);
        renderer.render(true);
        assert.deepEqual(glyphsAt(0), ["."]);
        assert.deepEqual(glyphsAt(1), ["#"]);
        assert.deepEqual(glyphsAt(2), ["►"]);
        assert.deepEqual(strokes, [[0, "."], [1, "#"]]);
    });

test("glyph drawing uses DejaVu Sans Mono and authored characters", () => {
    const renderer = Object.create(MinimapRenderer.prototype);
    const calls = [];
    const context = {
        save() {},
        restore() {},
        fillRect(...args) { calls.push(["fillRect", ...args]); },
        fillText(...args) { calls.push(["fillText", ...args]); },
        strokeText(...args) { calls.push(["strokeText", ...args]); },
    };
    renderer.drawGlyph(context, 2, 3, {
        character: "#",
        foreground: "#e9ff00",
        background: "#000000",
        scale: 1,
    });

    assert.match(context.font, /15px "DejaVuSansMono", monospace/);
    assert.equal(context.fillStyle, "#e9ff00");
    assert.deepEqual(calls, [
        ["fillRect", 14.4, 45, 7.2, 15],
        ["fillText", "#", 18, 52.5],
    ]);
});

test("tooltip precedence is player, entities, then terrain", () => {
    const player = {
        id: "player", type: "player", x: 1, y: 1,
        getDisplayName: () => 'You <span class="player">Hero</span>',
        getDisplayCharacter: () => "◥",
    };
    const lowEntity = {
        id: "low", type: "low", x: 1, y: 1,
        getDisplayName: () => "Low",
        getDisplayCharacter: () => "l",
    };
    const highEntity = {
        id: "high", type: "high", x: 1, y: 1,
        onTouch() {},
        getDisplayName: () => "High",
        getDisplayCharacter: () => "H",
    };
    const cell = {
        isWall: true, mapCharacter: "#", displayName: "Wall",
    };
    const renderer = Object.create(MinimapRenderer.prototype);
    renderer.gameMap = {
        entities: [lowEntity, player, highEntity],
        getCell: () => cell,
        getEntitiesAt: () => [lowEntity, player, highEntity],
    };
    renderer.getPlayer = () => player;
    renderer.getEntityDefinition = id => ({
        minimap: { layer: id === "high" ? 30 : 10 },
    });
    const context = {
        map: renderer.gameMap,
        target: { kind: "cell", x: 1, y: 1 },
        semanticState: MinimapConfiguration.states.VISIBLE,
        presentationState: MinimapConfiguration.states.VISIBLE,
        configuration: MinimapConfiguration.createDefaults(),
    };

    assert.equal(renderer.getPrimaryTooltipFragment(context).title,
        "Entities");
    assert.equal(renderer.getPrimaryTooltipFragment(context).icon.character,
        "◥");
    assert.deepEqual(renderer.getTooltipEntities(context),
        [player, highEntity, lowEntity]);

    player.x = 2;
    renderer.gameMap.getEntitiesAt = () => [lowEntity, highEntity];
    assert.equal(renderer.getPrimaryTooltipFragment(context).title, "Entities");
    assert.equal(renderer.getPrimaryTooltipFragment(context).icon.character,
        "H");

    renderer.gameMap.getEntitiesAt = () => [];
    assert.equal(renderer.getPrimaryTooltipFragment(context).title, "Wall");
    assert.equal(renderer.getPrimaryTooltipFragment(context).icon.character,
        "#");
});

test("hover highlighting inverts only the canvas glyph colors", () => {
    const player = {
        id: "player", type: "player", x: 1, y: 1,
        getDisplayCharacter: () => "◥",
    };
    const renderer = Object.create(MinimapRenderer.prototype);
    renderer.hoverTarget = { kind: "cell", x: 1, y: 1 };
    renderer.camera = { x: 0, y: 0 };
    renderer.gameMap = {
        entities: [player],
        inBounds: () => true,
        getCell: () => ({ isWall: false, mapCharacter: "." }),
        getEntitiesAt: () => [player],
    };
    renderer.getPlayer = () => player;
    renderer.getEntityDefinition = () => null;
    renderer.getSemanticState = () => MinimapConfiguration.states.VISIBLE;
    const glyphs = [];
    renderer.drawGlyph = (_context, x, y, appearance) =>
        glyphs.push({ x, y, ...appearance });
    const configuration = MinimapConfiguration.createDefaults();

    renderer.drawHoverHighlight({}, configuration);

    assert.deepEqual(glyphs, [{
        x: 1,
        y: 1,
        character: "◥",
        foreground: "#000000",
        background: "#ffffff",
        stroke: null,
        scale: 1,
        opacity: 1,
        layer: 1000,
    }]);
    assert.deepEqual(renderer.getPrimaryTooltipFragment({
        map: renderer.gameMap,
        target: renderer.hoverTarget,
        semanticState: MinimapConfiguration.states.VISIBLE,
        presentationState: MinimapConfiguration.states.VISIBLE,
        configuration,
    }).icon, {
        character: "◥",
        foreground: "#2aff00",
        background: null,
        stroke: null,
        scale: 1,
        opacity: 1,
        layer: 1000,
    });
});

test("entity glyphs use runtime display characters and authored colors", () => {
    const player = {
        type: "player", x: 1, y: 1,
        getDisplayCharacter: () => "◥",
    };
    const entity = {
        type: "pit", definitionId: "pit", x: 2, y: 1,
        getDisplayCharacter: () => "●",
    };
    const renderer = Object.create(MinimapRenderer.prototype);
    renderer.gameMap = {
        entities: [player, entity],
        inBounds: () => true,
    };
    renderer.camera = { x: 0, y: 0 };
    renderer.getPlayer = () => player;
    renderer.getEntityDefinition = id => id === "pit" ? {
        mapCharacter: "●",
        minimap: {
            marker: { character: "X", foreground: "#ff0000" },
        },
    } : null;
    renderer.getSemanticState = () => MinimapConfiguration.states.VISIBLE;
    const glyphs = [];
    renderer.drawGlyph = (_context, x, y, appearance) =>
        glyphs.push({ x, y, ...appearance });

    renderer.drawEntities({}, MinimapConfiguration.createDefaults());
    assert.deepEqual(glyphs.map(({ character, foreground }) =>
        ({ character, foreground })), [
        { character: "◥", foreground: "#2aff00" },
        { character: "●", foreground: "#ff0000" },
    ]);
});


test("overlapping entities render once with tangible and player priority", () => {
    const renderer = Object.create(MinimapRenderer.prototype);
    const player = {
        type: "player", id: "player", x: 100, y: 100,
        getDisplayCharacter: () => "@",
    };
    const tangible = {
        type: "boulder", id: "tangible", x: 1, y: 1,
        onTouch() {}, getDisplayCharacter: () => "T",
    };
    const intangible = {
        type: "ghost", id: "intangible", x: 1, y: 1,
        getDisplayCharacter: () => "G",
    };
    const hidden = {
        type: "hidden", id: "hidden", x: 1, y: 1,
        onTouch() {}, getDisplayCharacter: () => "H",
    };
    const entities = [intangible, hidden, tangible];
    renderer.gameMap = {
        entities, inBounds: () => true,
        getEntitiesAt: (x, y) => entities.filter(entity =>
            entity.x === x && entity.y === y),
        getCell: () => ({ isWall: false, displayName: "Floor" }),
    };
    renderer.camera = { x: 0, y: 0 };
    renderer.getPlayer = () => player;
    renderer.getEntityDefinition = id => ({
        minimap: id === "hidden" ? { visible: false, layer: 999 } :
            { layer: id === "ghost" ? 500 : 0 },
    });
    renderer.getSemanticState = () => MinimapConfiguration.states.VISIBLE;
    const appearances = [];
    renderer.drawGlyph = (_context, x, y, glyph) => {
        appearances.push({ x, y, character: glyph.character });
    };
    const configuration = MinimapConfiguration.createDefaults();
    renderer.drawEntities({}, configuration);
    assert.deepEqual(appearances, [{ x: 1, y: 1, character: "T" }]);

    const context = {
        map: renderer.gameMap,
        target: { kind: "cell", x: 1, y: 1 },
        semanticState: MinimapConfiguration.states.VISIBLE,
        presentationState: MinimapConfiguration.states.VISIBLE,
        configuration,
    };
    assert.deepEqual(renderer.getTooltipEntities(context),
        [tangible, intangible]);
    const multiple = renderer.createDefaultTooltipRegistry().compose(context);
    assert.equal(multiple.title, "Entities");
    assert.deepEqual(multiple.entries.map(entry => entry.label),
        ["boulder", "ghost"]);
    assert.equal(multiple.icon.character, "T");

    // The renderer and tooltip must both update as the player arrives.
    player.x = 1;
    player.y = 1;
    entities.push(player);
    appearances.length = 0;
    renderer.drawEntities({}, configuration);
    assert.deepEqual(appearances, [{ x: 1, y: 1, character: "@" }]);
    assert.equal(renderer.getTooltipEntities(context)[0], player);
    assert.equal(renderer.getPrimaryTooltipFragment(context).icon.character,
        "@");

    player.isVisibleOnMinimap = false;
    appearances.length = 0;
    renderer.drawEntities({}, configuration);
    assert.deepEqual(appearances, [{ x: 1, y: 1, character: "T" }]);
    assert.equal(renderer.getTooltipEntities(context)[0], tangible);

    // With just one eligible entity there must be no duplicate list entry.
    entities.splice(0, entities.length, tangible);
    player.x = 2;
    appearances.length = 0;
    renderer.drawEntities({}, configuration);
    assert.equal(appearances.some(glyph =>
        glyph.x === 1 && glyph.y === 1 && glyph.character === "T"), true);
    const single = renderer.createDefaultTooltipRegistry().compose(context);
    assert.equal(single.title, "boulder");
    assert.equal(single.entries.length, 0);
});

function createGameMap() {
    const context = vm.createContext({
        console,
        structuredClone,
        performance,
        crypto: require("node:crypto").webcrypto,
    });
    const root = path.resolve(__dirname, "../../..");
    for (const filename of [
        "scripts/Minimap.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/Map.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    return vm.runInContext("new GameMap(7, 7, { id: 'map' })", context);
}

test("entity movement and entrance edits share cell revision invalidation",
    () => {
        const gameMap = createGameMap();
        const entity = { type: "test", x: 2, y: 2 };
        gameMap.addEntity(entity, 2, 2);
        const entityStart = gameMap.getMinimapCellRevision(2, 2);
        entity.x = 3;
        gameMap.entityMoved(entity, 2, 2);
        assert.ok(gameMap.getMinimapCellRevision(2, 2) > entityStart);
        assert.ok(gameMap.getMinimapCellRevision(3, 2) > 0);

        assert.equal(gameMap.setNamedEntrance("door", 1, 1), true);
        const oldEntranceRevision = gameMap.getMinimapCellRevision(1, 1);
        assert.equal(gameMap.setNamedEntrance("door", 5, 5), true);
        assert.ok(gameMap.getMinimapCellRevision(1, 1) > oldEntranceRevision);
        assert.ok(gameMap.getMinimapCellRevision(5, 5) > 0);
    });
