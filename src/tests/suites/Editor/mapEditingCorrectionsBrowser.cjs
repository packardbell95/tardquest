"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let firefox;
try { ({ firefox } = require("playwright")); } catch {}

test("Firefox: Map forms, Waypoints layer, Shape tooltips, and hex lighting", {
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
        const region = World.createRegion("Phase B");
        const map = World.createMap(region.id, "Map controls", 9, 9);
        map.setEntrance(1, 1, 0);
        map.setCell(3, 3, "wall", {
            wallTextureIds: { north: "a-long-texture-id-for-wrapping-checks" },
        });
        map.setWaypoint({ id: "post", name: "Guard post", x: 4, y: 4 });
        map.setRoute({ id: "patrol", name: "Guard patrol", waypointIds: ["post", "post"] });
        Editor.selectMap(map.id);
        Editor.openEditorDestination("tabMap");
        Editor.selectMapSidebarTab("edit");
    });

    await context.test("Waypoints is a native styled layer without an invented shortcut", async () => {
        const radio = page.locator('input[name="map-edit-layer"][value="waypoints"]');
        assert.equal(await radio.count(), 1);
        assert.equal(await radio.getAttribute("type"), "radio");
        assert.equal(await radio.getAttribute("aria-label"), "Waypoints");
        assert.equal(await radio.getAttribute("aria-keyshortcuts"), null);
        const label = radio.locator("xpath=..");
        assert.equal(await label.getAttribute("class"), "editor-choice");
        assert.equal(await label.locator('.entity.tool.icon[aria-hidden="true"]').count(), 1);
        assert.equal(await label.getAttribute("data-tooltipgroupid"), "mapEditingLayers");
        assert.doesNotMatch(await label.getAttribute("data-tooltiphtml"), /undefined|<kbd>/);
        const before = await page.evaluate(() => Editor.getWorldSignature());
        await page.evaluate(() => Editor.setMapEditingTool("brush"));
        await label.click();
        assert.equal(await radio.isChecked(), true);
        assert.deepEqual(await page.evaluate(() => ({
            layer: Editor.mapEditing.layer, tool: Editor.mapEditing.tool,
            select: document.querySelector('input[name="map-edit-tool"][value="select"]').checked,
        })), { layer: "waypoints", tool: "select", select: true });
        await page.locator("#map").focus();
        await page.keyboard.press("Shift+q");
        assert.equal(await page.evaluate(() => Editor.getWorldSignature()), before);
    });

    await context.test("property columns and grouped route controls fit desktop and laptop", async () => {
        await page.locator("#spatialRoute").selectOption("patrol");
        for (const size of [{ width: 1440, height: 1000 }, { width: 1024, height: 768 }]) {
            await page.setViewportSize(size);
            await page.evaluate(() => Editor.selectMapSidebarTab("properties"));
            const appearance = await page.locator("#mapBackgroundControls").evaluate(panel => {
                const rect = id => document.getElementById(id).getBoundingClientRect();
                const fields = ["mapBackground", "mapCeilingHeight", "mapRenderPixelSize", "mapMusic"].map(rect);
                return {
                    overflow: panel.scrollWidth > panel.clientWidth,
                    columns: fields.map(box => box.x),
                    selects: [fields[0].width, fields[3].width],
                    numbers: [fields[1].width, fields[2].width],
                    labels: [...panel.querySelectorAll("input, select")].every(field => field.labels.length === 1),
                };
            });
            assert.equal(appearance.overflow, false);
            assert.ok(appearance.columns.every(x => Math.abs(x - appearance.columns[0]) < 1));
            assert.equal(appearance.selects[0], appearance.selects[1]);
            assert.ok(appearance.numbers.every(width => width < 130));
            assert.equal(appearance.labels, true);
            assert.equal(await page.locator("#setMapEntrance").evaluate(button =>
                button.getBoundingClientRect().width < button.parentElement.clientWidth), true);
            for (const id of ["mapBackgroundControls", "mapEntranceControls"]) {
                await page.locator(`#${id}`).screenshot({ path: `/tmp/phase-b-${id}-${size.width}.png` });
            }
            await page.evaluate(() => {
                Editor.selectMapSidebarTab("edit");
                Editor.selectMapCell(3, 3);
            });
            for (const id of ["mapCellInspector", "spatialResources"]) {
                await page.evaluate(id => {
                    Editor.setMapEditingLayer(id === "spatialResources" ? "waypoints" : "terrain");
                    Editor.setMapEditingTool("select");
                }, id);
                const panel = page.locator(`#${id}`);
                assert.equal(await panel.evaluate(element => element.scrollWidth <= element.clientWidth), true, id);
                await panel.screenshot({ path: `/tmp/phase-b-${id}-${size.width}.png` });
            }
            assert.equal(await page.locator("#spatialResources > .spatial-resource-group").count(), 2);
            assert.equal(await page.locator("#routeStops li").count(), 2);
            assert.equal(await page.locator("#routeStops li").first().getByRole("button", { name: /^Move stop 1 up:/ }).isDisabled(), true);
            assert.equal(await page.locator("#routeStops li").last().getByRole("button", { name: /^Move stop 2 down:/ }).isDisabled(), true);
            assert.equal(await page.locator("#waypointX").evaluate(field => field.labels.length), 1);
        }
        await page.evaluate(() => document.getElementById("editorLayout")
            .style.setProperty("--right-pane-width", "18rem"));
        for (const id of ["mapCellInspector", "spatialResources"]) {
            assert.equal(await page.locator(`#${id}`).evaluate(panel =>
                panel.scrollWidth <= panel.clientWidth), true, `Narrow ${id}`);
        }
        assert.equal(await page.locator("#waypointX").locator("xpath=..").evaluate(row =>
            getComputedStyle(row).gridTemplateColumns.split(" ").length), 1);
        await page.locator("#spatialResources").screenshot({ path: "/tmp/phase-b-spatial-narrow.png" });
        await page.evaluate(() => document.getElementById("editorLayout")
            .style.removeProperty("--right-pane-width"));
    });

    await context.test("multiple entrances retain adding, facing, placement, and removal", async () => {
        await page.evaluate(() => {
            Editor.setMapEditingLayer("terrain");
            Editor.selectMapSidebarTab("properties");
        });
        await page.locator("#mapEntranceNewLabel").fill("side_door");
        await page.locator("#addMapEntrance").click();
        assert.equal(await page.locator("#mapEntranceSelection").inputValue(), "side_door");
        await page.locator("#mapEntranceDirection").selectOption("2");
        await page.locator("#setMapEntrance").click();
        await page.locator('#map .cell[data-x="2"][data-y="2"]').click();
        assert.deepEqual(await page.evaluate(() => {
            const map = Editor.getCurrentMap();
            return [map.getEntrance().x, map.getEntrance("side_door").x,
                map.getEntrance("side_door").y, map.getEntrance("side_door").direction];
        }), [1, 2, 2, 2]);
        await page.locator("#removeMapEntrance").click();
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().getEntrance("side_door")), null);
    });

    await context.test("Lighting uses hex and keeps normalized values and swatches", async () => {
        await page.evaluate(() => {
            Editor.selectMapSidebarTab("edit");
            const map = Editor.getCurrentMap();
            for (const [x, color] of [[1, { r: 0, g: 0, b: 0 }],
                [2, { r: 1, g: 1, b: 1 }], [3, { r: 0.5, g: 0.75, b: 1 }],
                [4, { r: 0.25, g: 0.5, b: 0.75 }]]) {
                const cell = map.getCell(x, 5);
                cell.ambientLight = color;
                cell.fogColor = { ...color };
                cell.fogDensity = 0.5;
            }
            Editor.markWorldSaved();
        });
        const before = await page.evaluate(() => Editor.getWorldSignature());
        for (const [x, hex, intensity, rgb] of [[1, "#000000", 0, "0, 0, 0"],
            [2, "#ffffff", 100, "255, 255, 255"], [3, "#80bfff", 100, "128, 191, 255"],
            [4, "#4080bf", 75, "64, 128, 191"]]) {
            await page.evaluate(x => Editor.selectMapCell(x, 5), x);
            assert.equal(await page.locator("#mapCellAmbientLight").evaluate(field => field.value), `${hex} (${intensity}%)`);
            assert.equal(await page.locator("#mapCellFog").evaluate(field => field.value), `${hex} (50%)`);
            assert.equal(await page.locator("#mapCellAmbientLightSwatch").evaluate(element =>
                getComputedStyle(element).backgroundColor), `rgb(${rgb})`);
            assert.equal(await page.locator("#mapCellFogSwatch > span").evaluate(element =>
                getComputedStyle(element).backgroundColor), `rgba(${rgb}, 0.5)`);
        }
        assert.equal(await page.evaluate(() => Editor.getWorldSignature()), before);
        assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), false);
    });

    await context.test("Shape clicks clear both group members and their ARIA references", async () => {
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.evaluate(() => {
            Editor.setMapEditingLayer("terrain");
            Editor.setMapEditingTool("brush");
            document.activeElement?.blur();
        });
        const circle = page.locator('input[name="map-brush-shape"][value="circle"]');
        const square = page.locator('input[name="map-brush-shape"][value="square"]');
        const circleLabel = circle.locator("xpath=..");
        const squareLabel = square.locator("xpath=..");
        const circleId = await circleLabel.getAttribute("data-tooltipid");
        const squareId = await squareLabel.getAttribute("data-tooltipid");
        const circleTip = page.locator(`#${circleId}`);
        const squareTip = page.locator(`#${squareId}`);
        await page.evaluate(() => {
            const peer = document.createElement("button");
            peer.id = "phaseBTooltipPeer";
            peer.textContent = "Other tooltip group";
            peer.dataset.tooltiphtml = "Independent tooltip";
            peer.dataset.tooltipgroupid = "phaseBTooltipPeer";
            document.body.append(peer);
            Tooltip.initialize(peer);
            peer.classList.add("ui-active");
        });
        const peerId = await page.locator("#phaseBTooltipPeer").getAttribute("data-tooltipid");
        await circleLabel.hover();
        await page.waitForTimeout(800);
        assert.equal(await circleTip.isVisible(), true);
        assert.equal(await circleLabel.getAttribute("aria-describedby"), circleId);
        await squareLabel.click();
        await page.mouse.move(0, 0);
        await page.waitForTimeout(800);
        assert.equal(await square.evaluate(field => field === document.activeElement), true);
        for (const label of [circleLabel, squareLabel]) {
            assert.equal(await label.getAttribute("aria-describedby"), null);
        }
        assert.equal(await circleTip.count(), 0);
        assert.equal(await squareTip.count(), 0);
        assert.equal(await page.locator(`#${peerId}`).isVisible(), true);
        await page.evaluate(() => document.getElementById("phaseBTooltipPeer").classList.remove("ui-active"));
        await circleLabel.hover();
        await page.waitForTimeout(800);
        assert.equal(await circleTip.isVisible(), true);
        await circleLabel.click();
        await page.mouse.move(0, 0);
        await page.waitForTimeout(800);
        assert.equal(await circleTip.count(), 0);
        assert.equal(await circleLabel.getAttribute("aria-describedby"), null);

        // Leave focus, then deliberately focus again: focus tooltips still work.
        await page.locator("#mapBrushRadius").focus();
        await circle.focus();
        await page.waitForTimeout(800);
        assert.equal(await circleTip.isVisible(), true);
        await page.keyboard.press("Space");
        await page.waitForTimeout(800);
        assert.equal(await circle.isChecked(), true);
        assert.equal(await circleTip.count(), 0);
        assert.equal(await circleLabel.getAttribute("aria-describedby"), null);
        await page.keyboard.press("ArrowRight");
        await page.waitForTimeout(800);
        // Native radio arrow navigation also generates a click interaction.
        assert.equal(await squareTip.count(), 0);
        await page.keyboard.press("Space");
        await page.waitForTimeout(800);
        assert.equal(await square.isChecked(), true);
        assert.equal(await squareTip.count(), 0);
        assert.equal(await squareLabel.getAttribute("aria-describedby"), null);
        await page.locator("#mapBrushRadius").focus();
        await square.focus();
        await page.waitForTimeout(800);
        assert.equal(await squareTip.isVisible(), true);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(250);
        assert.equal(await squareTip.count(), 0);
        assert.equal(await squareLabel.getAttribute("aria-describedby"), null);
    });
    assert.deepEqual(errors, []);
});
