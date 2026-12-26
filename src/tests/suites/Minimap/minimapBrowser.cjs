"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {getEditorBrowser,launchEditorBrowser}=require("../../helpers/editorBrowser.cjs");
const browserType=getEditorBrowser();

test("canvas rendering, void tooltips, and stationary hover invalidation", {
    skip: ! browserType && "Install Playwright to run browser checks.",
}, async context => {
    const browser = await launchEditorBrowser(browserType,context);
    context.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setContent('<div id="minimap"></div>');
    const font = fs.readFileSync(path.resolve(
        __dirname, "../../../fonts/DejaVuSansMono.woff"
    )).toString("base64");
    await page.addStyleTag({ content: `
        @font-face {
            font-family: "DejaVuSansMono";
            src: url("data:font/woff;base64,${font}") format("woff");
        }
        #minimap { position: relative; width: 220px; }
        .minimap-canvas { display: block; max-width: 100%; height: auto; }
        .minimap-tooltip { position: fixed; }
        .minimap-tooltip-content { display: flex; }
        .minimap-tooltip-icon { width: 42px; height: 42px; }
    ` });
    await page.addScriptTag({
        path: path.resolve(__dirname, "../../../scripts/Minimap.js"),
    });

    const initial = await page.evaluate(async () => {
        await document.fonts.load('15px "DejaVuSansMono"');
        const cells = Array.from({ length: 5 }, (_, y) =>
            Array.from({ length: 5 }, (_, x) => ({
                x,
                y,
                isWall: x === 2,
                isExplored: true,
                currentlyVisible: true,
                displayName: x === 2 ? "Wall" : "Floor",
                mapCharacter: x === 2 ? "#" : ".",
            }))
        );
        const player = {
            id: "player",
            type: "player",
            x: 0,
            y: 0,
            getDisplayCharacter: () => "◥",
            getDisplayName: () =>
                'You <span class="player lets-go">ヽ(°٢° )ノ</span>',
        };
        const entities = [player];
        let revision = 0;
        const gameMap = {
            width: 5,
            height: 5,
            minimap: {
                viewport: {
                    widthCells: 6,
                    heightCells: 4,
                    lockToMapBounds: false,
                },
                appearance: { void: { fill: "#123456" } },
                tooltip: {
                    void: {
                        enabled: true,
                        title: "Beyond",
                        description: "Outside the map.",
                    },
                },
            },
            entities,
            inBounds: (x, y) => x >= 0 && y >= 0 && x < 5 && y < 5,
            getCell: (x, y) => cells[y][x],
            getEntitiesAt: (x, y) => entities.filter(
                entity => entity.x === x && entity.y === y
            ),
            getEntrance: () => null,
            getNamedEntrances: () => ({}),
            getMinimapCellRevision: () => revision,
        };
        const renderer = new MinimapRenderer(
            document.getElementById("minimap"),
            gameMap,
            {
                getWorldConfiguration: () => ({}),
                getPlayer: () => player,
                getEntityDefinition: id => id === "ball"
                    ? { minimap: { visible: true, layer: 30,
                        marker: { character: "●",
                            foreground: "#8b5a28" } } }
                    : null,
            }
        );
        globalThis.minimapTest = {
            renderer,
            gameMap,
            player,
            entities,
            incrementRevision: () => revision++,
        };
        const renderingContext = renderer.canvas.getContext("2d");
        const pixel = Array.from(renderingContext
            .getImageData(1, 1, 1, 1).data);
        const pixels = renderingContext.getImageData(
            0, 0, renderer.canvas.width, renderer.canvas.height
        ).data;
        const hasColor = target => {
            for (let index = 0; index < pixels.length; index += 4) {
                if (target.every((value, offset) =>
                    Math.abs(pixels[index + offset] - value) <= 48)) {
                    return true;
                }
            }
            return false;
        };
        return {
            camera: renderer.camera,
            pixel,
            fontLoaded: document.fonts.check('15px "DejaVuSansMono"'),
            hasFloorColor: hasColor([153, 153, 153]),
            hasWallColor: hasColor([233, 255, 0]),
            hasPlayerColor: hasColor([42, 255, 0]),
        };
    });

    assert.deepEqual(initial.camera, { x: -3, y: -2 });
    assert.deepEqual(initial.pixel, [18, 52, 86, 255]);
    assert.equal(initial.fontLoaded, true);
    assert.equal(initial.hasFloorColor, true);
    assert.equal(initial.hasWallColor, true);
    assert.equal(initial.hasPlayerColor, true);

    const canvas = page.locator("canvas");
    const box = await canvas.boundingBox();
    await page.mouse.move(
        box.x + box.width * 0.5 / 6,
        box.y + box.height * 0.5 / 4
    );
    assert.equal(await page.locator(".minimap-tooltip strong").textContent(),
        "Beyond");

    await page.mouse.move(
        box.x + box.width * 3.5 / 6,
        box.y + box.height * 2.5 / 4
    );
    assert.deepEqual(await page.evaluate(() => minimapTest.renderer.hoverTarget),
        { kind: "cell", x: 0, y: 0 });
    assert.equal(await page.locator(".minimap-tooltip-icon").textContent(), "◥");
    assert.equal(await page.locator(".minimap-tooltip-icon").evaluate(element =>
        getComputedStyle(element).color), "rgb(42, 255, 0)");
    assert.equal(await page.locator(".minimap-tooltip-icon").evaluate(element =>
        getComputedStyle(element).backgroundColor), "rgb(0, 0, 0)");
    await page.waitForFunction(() => {
        const context = minimapTest.renderer.canvas.getContext("2d");
        const pixels = context.getImageData(21, 30, 8, 15).data;
        let white = false;
        let black = false;
        for (let index = 0; index < pixels.length; index += 4) {
            const [red, green, blue, alpha] = pixels.slice(index, index + 4);
            white ||= alpha === 255 && red > 245 && green > 245 && blue > 245;
            black ||= alpha === 255 && red < 10 && green < 10 && blue < 10;
        }
        return white && black;
    });
    assert.equal(await page.locator(".minimap-tooltip strong span").textContent(),
        "ヽ(°٢° )ノ");
    assert.doesNotMatch(
        await page.locator(".minimap-tooltip strong").textContent(),
        /<span/
    );

    await page.evaluate(() => {
        const ball = {
            id: "ball_1",
            definitionId: "ball",
            type: "ball",
            name: "Boulding Ball",
            x: 0,
            y: 0,
            getDisplayCharacter: () => "●",
        };
        minimapTest.ball = ball;
        minimapTest.entities.push(ball);
        minimapTest.renderer.refreshHoveredCell(0, 0);
    });
    assert.equal(await page.locator(".minimap-tooltip-icon").textContent(), "◥");
    assert.equal(await page.locator(".minimap-tooltip li").first().textContent(),
        "You ヽ(°٢° )ノ");

    await page.evaluate(() => {
        minimapTest.player.x = 1;
        minimapTest.renderer.refreshHoveredCell(0, 0);
    });
    assert.equal(await page.locator(".minimap-tooltip-icon").textContent(), "●");
    assert.equal(await page.locator(".minimap-tooltip strong").textContent(),
        "Boulding Ball");

    await page.evaluate(() => {
        minimapTest.player.x = 0;
        minimapTest.renderer.refreshHoveredCell(0, 0);
    });

    await page.evaluate(() => {
        minimapTest.player.x = 1;
        minimapTest.incrementRevision();
        minimapTest.renderer.invalidateCell(0, 0);
        minimapTest.renderer.invalidateCell(1, 0);
    });
    await page.waitForFunction(() =>
        minimapTest.renderer.hoverTarget?.x === 1
    );
    assert.deepEqual(await page.evaluate(() => minimapTest.renderer.hoverTarget),
        { kind: "cell", x: 1, y: 0 });

    await page.evaluate(() => {
        minimapTest.ball.x = 1;
        minimapTest.incrementRevision();
        minimapTest.renderer.invalidateCell(1, 0);
    });
    await page.waitForFunction(() => Array.from(
        document.querySelectorAll(".minimap-tooltip li")
    ).some(item => item.textContent === "Boulding Ball"));

    const centeredVoid = await page.evaluate(() => {
        const { renderer, gameMap } = minimapTest;
        gameMap.minimap.viewport = {
            widthCells: 11,
            heightCells: 9,
            lockToMapBounds: true,
        };
        gameMap.minimap.appearance.void = {
            background: "#e4ab00",
        };
        renderer.render(true);
        const renderingContext = renderer.canvas.getContext("2d");
        const pixels = renderingContext.getImageData(
            0, 1, renderer.canvas.width, 1
        ).data;
        const expectedColor = [228, 171, 0, 255];
        let uniformBackground = true;
        for (let index = 0; index < pixels.length; index += 4) {
            const pixel = Array.from(pixels.slice(index, index + 4));
            if (! pixel.every((value, channel) =>
                value === expectedColor[channel])) {
                uniformBackground = false;
                break;
            }
        }
        return { camera: renderer.camera, uniformBackground };
    });
    assert.deepEqual(centeredVoid, {
        camera: { x: -3, y: -2 },
        uniformBackground: true,
    });
    assert.deepEqual(errors, []);
});
