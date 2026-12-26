"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs/promises"), path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();
test("map waypoint tools, automatic edits, references, history and package round-trip", { timeout: 120000, skip: !browserType }, async t => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (req, res) => {
        const file = path.resolve(root, `.${new URL(req.url, "http://localhost").pathname}`);
        if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
        try { res.setHeader("Content-Type", { ".js": "text/javascript", ".html": "text/html", ".css": "text/css" }[path.extname(file)] ?? "application/octet-stream"); res.end(await fs.readFile(file)); }
        catch { res.writeHead(404).end(); }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const browser = await launchEditorBrowser(browserType, t); t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } }); page.setDefaultTimeout(10000);
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && document.getElementById("spatialResources"));
    await page.evaluate(() => {
        World.clear(); const region = World.createRegion("Region"), map = World.createMap(region.id, "Map", 9, 9);
        map.setEntrance(1, 1, 0);
        World.setEntityDefinition({ id: "guard", name: "Guard", scripts: { events: { movePlan: { source: 'return waypoint "waypoint_1"' } } } });
        map.addEntityPlacement("guard", 2, 2, { id: "guard", properties: { name: "Keep me" } });
        const other = World.createMap(region.id, "Other", 9, 9);
        other.setWaypoint({ id: "waypoint_1", name: "Other point", x: 1, y: 1 });
        other.setRoute({ id: "other", name: "Other route", waypointIds: ["waypoint_1"] });
        window.otherMapId = other.id;
        Editor.selectMap(map.id); Editor.clearMapEditHistory();
        window.authoredMapId = map.id;
        Editor.openEditorDestination("tabMap"); Editor.selectMapSidebarTab("edit");
    });
    const cell = (x, y) => page.locator(`#map .cell[data-x="${x}"][data-y="${y}"]`);
    const tool = value => page.evaluate(value => Editor.setMapEditingTool(value), value);
    const layer = value => page.evaluate(value => Editor.setMapEditingLayer(value), value);
    const points = () => page.evaluate(() => Editor.getCurrentMap().waypoints);
    const edit = async (id, value) => { await page.locator(`#${id}`).fill(value); await page.locator(`#${id}`).press("Enter"); };
    const drag = async (x, y, tx, ty) => {
        await cell(x, y).scrollIntoViewIfNeeded();
        const a = await cell(x, y).boundingBox(), b = await cell(tx, ty).boundingBox();
        await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 }); await page.mouse.up();
    };

    await t.test("route geometry aligns on the first map-switch render and follows resizing", async geometryTest => {
        const switched = await page.evaluate(() => {
            const originalMap = Editor.currentMapId;
            Editor.setMapEditingLayer("terrain");
            const a = World.createMap(Editor.currentRegionId, "Geometry square", 9, 9);
            const b = World.createMap(Editor.currentRegionId, "Geometry wide", 18, 7);
            for (const [map, coordinates] of [[a, [[2, 2], [6, 5], [3, 7]]], [b, [[2, 1], [14, 5], [8, 2]]]]) {
                coordinates.forEach(([x, y], index) => map.setWaypoint({ id: `point_${index}`, name: `Point ${index}`, x, y }));
                map.setRoute({ id: "geometry", name: "Geometry", waypointIds: ["point_0", "point_1", "point_2"] });
            }
            window.geometryMaps = { a: a.id, b: b.id, originalMap };
            window.measureRouteGeometry = () => {
                const map = Editor.getCurrentMap(), svg = document.querySelector("#map .spatial-route-lines");
                const points = map.getRoute("geometry").waypointIds.map(id => map.getWaypoint(id));
                const lines = [...svg.querySelectorAll("line")];
                const distances = lines.flatMap((line, index) => [0, 1].map(end => {
                    const actual = new DOMPoint(end ? line.x2.baseVal.value : line.x1.baseVal.value,
                        end ? line.y2.baseVal.value : line.y1.baseVal.value).matrixTransform(line.getScreenCTM());
                    const point = points[index + end], cell = Editor.getMapCellElement(map, point.x, point.y).getBoundingClientRect();
                    return Math.hypot(actual.x - cell.left - cell.width / 2, actual.y - cell.top - cell.height / 2);
                }));
                return { lineCount: lines.length, maximumError: Math.max(0, ...distances),
                    cellSize: getComputedStyle(document.getElementById("map")).getPropertyValue("--map-cell-size") };
            };
            Editor.selectMap(a.id); Editor.setMapEditingLayer("waypoints");
            const resize = Editor.resizeMap, measurements = [];
            Editor.resizeMap = function(...args) {
                const before = window.measureRouteGeometry();
                const result = resize.apply(this, args);
                measurements.push({ before, after: window.measureRouteGeometry() });
                return result;
            };
            try {
                // Inspect synchronously: no manual render or animation-frame delay.
                Editor.selectMap(b.id); Editor.selectMap(a.id);
            } finally { Editor.resizeMap = resize; }
            return measurements;
        });
        geometryTest.after(async () => {
            await page.evaluate(() => {
                Editor.setMapEditingLayer("terrain"); Editor.selectMap(window.geometryMaps.originalMap);
                document.getElementById("editorLayout").style.removeProperty("--right-pane-width");
            });
            await page.setViewportSize({ width: 1440, height: 1100 });
        });
        assert.equal(switched.length, 2);
        for (const measurement of switched) {
            assert.notEqual(measurement.before.cellSize, measurement.after.cellSize);
            assert.equal(measurement.after.lineCount, 2);
            assert.ok(measurement.after.maximumError < 1, JSON.stringify(measurement));
        }
        await page.setViewportSize({ width: 1100, height: 760 });
        await page.waitForFunction(old => window.measureRouteGeometry().cellSize !== old, switched.at(-1).after.cellSize);
        assert.ok((await page.evaluate(() => window.measureRouteGeometry())).maximumError < 1);
        await page.evaluate(() => document.getElementById("editorLayout").style.setProperty("--right-pane-width", "18rem"));
        await page.waitForFunction(() => {
            const map = document.getElementById("map"), pane = document.querySelector(".map-section .left.pane");
            return parseFloat(getComputedStyle(map).getPropertyValue("--map-cell-size")) ===
                Math.floor(Math.min(pane.clientWidth / Editor.mapWidth, pane.clientHeight / Editor.mapHeight));
        });
        assert.ok((await page.evaluate(() => window.measureRouteGeometry())).maximumError < 1);
        await page.locator("#map").screenshot({ path: `/tmp/tardquest-normalized-route-${browserType.name()}.png` });
        await page.evaluate(() => {
            const map = Editor.getCurrentMap();
            map.setRoute({ id: "missing", name: "Missing stop", waypointIds: ["point_0", "missing", "point_2"] });
            map.setRoute({ id: "empty", name: "Empty", waypointIds: [] }); Editor.renderMap();
        });
        for (const id of ["missing", "empty"]) {
            await page.locator("#spatialRoute").selectOption(id);
            assert.equal(await page.locator("#map .spatial-route-lines line").count(), 0);
        }
    });

    await t.test("route defaults are created only on deliberate entry, with concise accessible fields", async () => {
        await page.evaluate(() => { Editor.setMapEditingLayer("terrain"); Editor.markWorldSaved(); });
        const before = await page.evaluate(() => ({ signature: Editor.getWorldSignature(), history: Editor.mapEditHistory.undo.length }));
        await page.evaluate(() => { Editor.renderMap(); Editor.renderMap(); });
        assert.deepEqual(await page.evaluate(() => ({ signature: Editor.getWorldSignature(), history: Editor.mapEditHistory.undo.length })), before);
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().routes.length), 0);
        await layer("waypoints");
        assert.deepEqual(await page.evaluate(() => Editor.getCurrentMap().routes), [{ id: "route_1", name: "Route 1", waypointIds: [] }]);
        assert.equal(await page.locator("#spatialRoute").inputValue(), "route_1");
        assert.equal(await page.locator('#spatialRoute option[value=""]').count(), 0);
        assert.equal(await page.getByRole("button", { name: "Save route", exact: true }).count(), 0);
        assert.equal(await page.getByRole("combobox", { name: "Select route", exact: true }).count(), 1);
        assert.equal(await page.getByRole("combobox", { name: "Select waypoint", exact: true }).count(), 1);
        for (const [id, label] of [["waypointId", "ID"], ["waypointName", "Name"], ["waypointX", "X"], ["waypointY", "Y"], ["routeId", "ID"], ["routeName", "Name"]])
            assert.equal(await page.locator(`#${id}`).evaluate(field => field.labels[0].textContent.trim()), label);
        assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), true);
        assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length), before.history + 1);
        await page.evaluate(() => { Editor.renderMap(); Editor.setMapEditingLayer("waypoints"); });
        assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length), before.history + 1);
        await page.evaluate(() => { Editor.undoMapEdit(); Editor.renderMap(); });
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().routes.length), 0);
        await page.evaluate(() => Editor.redoMapEdit());
        assert.equal(await page.locator("#spatialRoute").inputValue(), "route_1");
        await layer("terrain");
    });

    await t.test("tool policy and context panels retain the selection", async () => {
        await page.evaluate(() => { Editor.setMapEditingTool("select"); Editor.selectMapCell(2, 2); Editor.selectAllMapRegion(); });
        const selection = await page.evaluate(() => [...Editor.mapRegionSelection.mask]);
        for (const name of ["brush", "eraser", "bucket", "wand", "eyedropper", "select"]) {
            await tool(name);
            assert.equal(await page.locator("#mapSelectionDetails").isVisible(), name === "select");
            assert.deepEqual(await page.evaluate(() => [...Editor.mapRegionSelection.mask]), selection);
        }
        await layer("entities");
        for (const name of ["bucket", "wand"]) {
            const radio = page.locator(`input[name="map-edit-tool"][value="${name}"]`);
            assert.equal(await radio.locator("xpath=..").isVisible(), false);
            assert.equal(await radio.isDisabled(), true);
            await tool(name); assert.equal(await page.evaluate(() => Editor.mapEditing.tool), "select");
        }
        await layer("terrain"); await tool("bucket"); await layer("waypoints");
        assert.equal(await page.evaluate(() => Editor.mapEditing.tool), "select");
        assert.equal(await page.locator("#mapSelectionDetails").isVisible(), false);
        for (const name of ["select", "brush", "eraser", "bucket", "wand", "eyedropper"]) {
            const supported = ["select", "brush", "eraser"].includes(name);
            const radio = page.locator(`input[name="map-edit-tool"][value="${name}"]`);
            assert.equal(await radio.locator("xpath=..").isVisible(), supported);
            await tool(name);
            assert.equal(await page.locator("#spatialResources").isVisible(), true);
            if (!supported) assert.equal(await radio.isChecked(), false);
        }
        await page.locator("#map").focus();
        for (const key of ["g", "w", "i"]) await page.keyboard.press(key);
        assert.equal(await page.evaluate(() => ["select", "brush", "eraser"].includes(Editor.mapEditing.tool)), true);
        await page.evaluate(() => Editor.clearMapRegionSelection()); await tool("select");
    });

    await t.test("Select never creates; Brush creates once per click; Select moves once", async () => {
        await cell(3, 3).click(); assert.equal((await points()).length, 0);
        await tool("brush"); await drag(3, 3, 5, 3);
        assert.equal((await points()).length, 1);
        assert.equal((await points())[0].x, 3);
        await cell(3, 3).click(); assert.equal((await points()).length, 1);
        assert.equal(await page.getByRole("button", { name: "Save waypoint", exact: true }).count(), 0);
        await page.locator("#waypointName").fill("Guard post"); await page.locator("#waypointName").blur();
        assert.equal((await points())[0].name, "Guard post");
        await page.locator("#waypointName").focus();
        await page.locator("#waypointName").evaluate(field => {
            field.dispatchEvent(new CompositionEvent("compositionstart"));
            field.value = "Composing";
            field.dispatchEvent(new Event("change", { bubbles: true }));
        });
        assert.equal((await points())[0].name, "Guard post");
        await page.locator("#waypointName").evaluate(field => field.dispatchEvent(new CompositionEvent("compositionend")));
        await page.locator("#waypointName").press("Enter");
        assert.equal((await points())[0].name, "Composing");
        assert.equal(await page.locator("#waypointName").evaluate(field => field === document.activeElement && field.selectionStart === field.value.length), true);
        await edit("waypointX", "4"); assert.equal((await points())[0].x, 4);
        await tool("select");
        const history = await page.evaluate(() => Editor.mapEditHistory.undo.length);
        await cell(4, 3).click();
        assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length), history);
        await drag(4, 3, 5, 3);
        assert.equal((await points())[0].x, 5);
        assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length), history + 1);
        await page.evaluate(() => Editor.undoMapEdit()); assert.equal((await points())[0].x, 4);
        await page.evaluate(() => Editor.redoMapEdit()); assert.equal((await points())[0].x, 5);
    });

    await t.test("route append is explicit, preserves repeats and never creates", async () => {
        // The default route accepts stops before any route-field edit.
        await page.locator("#appendRouteStops").click(); await cell(5, 3).click();
        assert.deepEqual(await page.evaluate(() => Editor.getCurrentMap().getRoute("route_1").waypointIds), ["waypoint_1"]);
        await page.locator("#appendRouteStops").click();
        page.once("dialog", dialog => {
            assert.match(dialog.message(), /Remove stop 1:.*from route/);
            return dialog.dismiss();
        });
        await page.locator("#routeStops li").first()
            .getByRole("button", { name: /^Remove stop 1:/ }).click();
        assert.deepEqual(await page.evaluate(() =>
            Editor.getCurrentMap().getRoute("route_1").waypointIds),
            ["waypoint_1"]);
        page.once("dialog", dialog => dialog.accept());
        await page.locator("#routeStops li").first()
            .getByRole("button", { name: /^Remove stop 1:/ }).click();
        await edit("routeId", "patrol"); await edit("routeName", "Guard patrol");
        await page.locator("#appendRouteStops").click();
        await cell(6, 3).click(); assert.equal((await points()).length, 1);
        await cell(5, 3).click(); await cell(5, 3).click();
        assert.equal(await page.locator("#routeStops li").count(), 2);
        await tool("brush"); assert.equal(await page.locator("#appendRouteStops").textContent(), "Add stops by clicking waypoints");
        await cell(6, 3).click(); assert.equal((await points()).length, 2);
        await page.locator("#appendRouteStops").click(); await cell(6, 3).click();
        await page.locator("#appendRouteStops").click();
        assert.deepEqual(await page.evaluate(() => Editor.getCurrentMap().getRoute("patrol").waypointIds), ["waypoint_1", "waypoint_1", "waypoint_2"]);
        await page.locator("#routeStops li").nth(2).getByRole("button", { name: /^Move stop 3 up:/ }).click();
        assert.deepEqual(await page.evaluate(() => Editor.getCurrentMap().getRoute("patrol").waypointIds), ["waypoint_1", "waypoint_2", "waypoint_1"]);
    });

    await t.test("waypoint previews stay one square and markers paint above same-cell entities", async () => {
        const settings = await page.evaluate(() => structuredClone(Editor.mapEditing.brushSettings));
        await layer("terrain");
        await page.evaluate(() => {
            Editor.mapEditing.brushSettings.radius = 3; Editor.mapEditing.brushSettings.shape = "circle";
            Editor.synchronizeMapEditingControls();
        });
        await tool("brush"); await cell(4, 4).hover();
        const count = await page.locator("#map .brush-preview").count(); assert.ok(count > 1);
        await layer("waypoints");
        for (const name of ["brush", "eraser"]) {
            await tool(name); await cell(7, 5).hover();
            assert.equal(await page.locator("#map .brush-preview").count(), 1);
            assert.equal(await cell(7, 5).evaluate(cell => cell.classList.contains("brush-preview")), true);
            if (name === "eraser") assert.equal(await cell(7, 5).evaluate(cell => cell.classList.contains("brush-preview-erase")), true);
            await page.locator("#map").focus(); await page.keyboard.press("ArrowRight");
            assert.equal(await page.locator("#map .brush-preview").count(), 1);
        }
        await layer("terrain"); await tool("brush"); await cell(4, 4).hover();
        assert.equal(await page.locator("#map .brush-preview").count(), count);
        assert.deepEqual(await page.evaluate(() => [Editor.mapEditing.brushSettings.shape, Editor.mapEditing.brushSettings.radius]), ["circle", 3]);
        await page.evaluate(settings => { Object.assign(Editor.mapEditing.brushSettings, settings); Editor.synchronizeMapEditingControls(); }, settings);
        await layer("waypoints"); await tool("select");
        await page.evaluate(() => {
            Editor.getCurrentMap().addEntityPlacement("guard", 5, 3, { id: "overlap" });
            Editor.renderMap(); Editor.renderMapCell(5, 3); Editor.renderMapCell(5, 3);
        });
        assert.equal(await cell(5, 3).locator(".spatial-marker").count(), 1);
        assert.match(await cell(5, 3).locator(".spatial-marker").textContent(), /◆1,3/);
        assert.equal(await cell(5, 3).evaluate(cell => {
            const marker = cell.querySelector(".spatial-marker"), entity = cell.querySelector(".entity-placement-preview");
            return Number(getComputedStyle(marker).zIndex) > Number(getComputedStyle(entity).zIndex) &&
                getComputedStyle(marker).pointerEvents === "none";
        }), true);
        await cell(5, 3).screenshot({ path: `/tmp/tardquest-waypoint-over-entity-${browserType.name()}.png` });
        await cell(5, 3).click(); assert.equal(await page.locator("#spatialWaypoint").inputValue(), "waypoint_1");
        await layer("entities"); assert.equal(await page.locator("#map .spatial-marker").count(), 0);
        await layer("waypoints");
        assert.equal(await page.locator("#map .spatial-marker").count(), 2);
    });

    await t.test("long Entities party and variant selectors fit normal and narrow panes", async () => {
        const ids = await page.evaluate(() => {
            const id = "party_" + "long_".repeat(18), variant = "variant_" + "long_".repeat(15);
            World.setPartyConfigurationDefinition({ id, name: "Long party name ".repeat(20), variants: [{ id: variant, name: "Long variant name ".repeat(20), members: [] }] });
            Editor.mapEditing.entities.selectedDefinitionId = "guard";
            Editor.updateEntityBrushPartyControls();
            return { id, variant };
        });
        await layer("entities"); await tool("brush");
        await page.locator("#entityBrushPartyConfiguration").selectOption(ids.id);
        await page.locator("#entityBrushPartyVariant").selectOption(ids.variant);
        for (const width of ["26rem", "18rem"]) {
            await page.evaluate(width => document.getElementById("editorLayout").style.setProperty("--right-pane-width", width), width);
            for (const selector of ['.map-section .right.pane', '.entity-controls', '#entityDefinitionPalette'])
                assert.equal(await page.locator(selector).evaluate(panel => panel.scrollWidth <= panel.clientWidth), true, selector);
            for (const [id, value] of [["entityBrushPartyConfiguration", ids.id], ["entityBrushPartyVariant", ids.variant]]) {
                assert.equal(await page.locator(`#${id}`).inputValue(), value);
                assert.equal(await page.locator(`#${id}`).evaluate(field => field.getBoundingClientRect().right <= field.closest("fieldset").getBoundingClientRect().right), true);
                assert.ok((await page.locator(`#${id}`).getAttribute("title")).length > 100);
            }
        }
        await page.locator("#entityBrushPartyConfiguration").selectOption("__inherit__");
        assert.equal(await page.locator("#entityBrushPartyVariant").isDisabled(), true);
        await page.evaluate(() => {
            for (const configuration of World.getPartyConfigurationDefinitions()) World.removePartyConfigurationDefinition(configuration.id);
            Editor.updateEntityBrushPartyControls();
        });
        assert.equal(await page.locator("#entityBrushPartyConfiguration").inputValue(), "__inherit__");
        assert.equal(await page.locator("#entityBrushPartyConfiguration option").count(), 2);
        await page.evaluate(() => document.getElementById("editorLayout").style.removeProperty("--right-pane-width"));
        await layer("waypoints");
    });

    await t.test("atomic rename repairs only current-map structured references and supports history", async () => {
        await page.evaluate(() => {
            const map = Editor.getCurrentMap();
            map.setRoute({ id: "second", name: "Second route", waypointIds: ["waypoint_1", "waypoint_1"] });
            map.updateEntityPlacement("guard", { properties: { ...map.getEntityPlacement("guard").properties,
                homeWaypointId: "waypoint_1", patrolRouteId: "patrol" } });
            Editor.renderMap(); Editor.markWorldSaved();
        });
        await page.locator("#spatialWaypoint").selectOption("waypoint_1");
        const before = await page.evaluate(() => Editor.mapEditHistory.undo.length);
        await edit("waypointId", "guard_post");
        assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length), before + 1);
        assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), true);
        assert.deepEqual(await page.evaluate(() => {
            const map = Editor.getCurrentMap(); return [map.getWaypoint("waypoint_1"),
                map.getRoute("patrol").waypointIds, map.getRoute("second").waypointIds,
                map.getEntityPlacement("guard").properties];
        }), [null, ["guard_post", "waypoint_2", "guard_post"], ["guard_post", "guard_post"],
            { name: "Keep me", homeWaypointId: "guard_post", patrolRouteId: "patrol" }]);
        assert.equal(await page.locator("#spatialProblems").isVisible(), false);
        assert.equal(await page.evaluate(() => World.getEntityDefinition("guard").scripts.events.movePlan.source), 'return waypoint "waypoint_1"');
        assert.deepEqual(await page.evaluate(() => World.getMap(window.otherMapId).getRoute("other").waypointIds), ["waypoint_1"]);
        await page.evaluate(() => Editor.undoMapEdit());
        assert.equal(await page.locator("#waypointId").inputValue(), "waypoint_1");
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().getEntityPlacement("guard").properties.homeWaypointId), "waypoint_1");
        await page.evaluate(() => Editor.redoMapEdit()); assert.equal(await page.locator("#waypointId").inputValue(), "guard_post");
        await layer("terrain"); assert.equal(await page.locator("#spatialResources").isVisible(), false);
        await layer("waypoints"); assert.equal(await page.locator("#spatialWaypoint").inputValue(), "guard_post");
        await page.evaluate(() => { Editor.selectMap(window.otherMapId); Editor.selectMap(window.authoredMapId); });
        assert.equal(await page.locator("#spatialWaypoint").inputValue(), "guard_post");
    });

    await t.test("invalid drafts and failed transactions leave all data intact", async () => {
        const original = await page.evaluate(() => JSON.stringify(Editor.getCurrentMap().toData()));
        for (const value of ["", "bad id", "waypoint_2"]) {
            await edit("waypointId", value);
            assert.equal(await page.locator("#waypointId").getAttribute("aria-invalid"), "true");
            assert.equal(await page.locator("#waypointId").inputValue(), value);
            assert.equal(await page.evaluate(() => JSON.stringify(Editor.getCurrentMap().toData())), original);
        }
        await edit("waypointId", "guard_post");
        for (const value of ["", "-1", "1.5", "9"]) {
            await edit("waypointX", value);
            assert.equal(await page.locator("#waypointX").getAttribute("aria-invalid"), "true");
            assert.equal(await page.evaluate(() => JSON.stringify(Editor.getCurrentMap().toData())), original);
        }
        await edit("waypointX", "5");
        assert.equal(await page.evaluate(() => {
            const map = Editor.getCurrentMap(), before = JSON.stringify(map.toData());
            const accepted = map.replaceSpatialResources({ waypoints: [{ id: "new", name: "New", x: 1, y: 1 }],
                routes: map.routes, bindings: [{ id: "missing-entity", homeWaypointId: "new" }] });
            return !accepted && JSON.stringify(map.toData()) === before;
        }), true);
        await page.evaluate(() => { window.replaceSpatial = Editor.getCurrentMap().replaceSpatialResources;
            Editor.getCurrentMap().replaceSpatialResources = () => false; });
        await edit("waypointId", "failed_rename");
        assert.equal(await page.evaluate(() => JSON.stringify(Editor.getCurrentMap().toData())), original);
        await page.evaluate(() => { Editor.getCurrentMap().replaceSpatialResources = window.replaceSpatial; });
        await edit("waypointId", "guard_post");
    });

    await t.test("route rows stay on one line, including at 18rem with long labels", async () => {
        await edit("routeId", "renamed_patrol");
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().getEntityPlacement("guard").properties.patrolRouteId), "renamed_patrol");
        await page.evaluate(() => Editor.undoMapEdit());
        assert.equal(await page.locator("#routeId").inputValue(), "patrol");
        await page.evaluate(() => Editor.redoMapEdit());
        assert.equal(await page.locator("#routeId").inputValue(), "renamed_patrol");
        await page.evaluate(() => Editor.undoMapEdit());
        await edit("waypointName", "A very long waypoint name that must be truncated in its route row");
        await edit("waypointId", "guard_post_with_a_very_long_identifier_for_layout_testing");
        for (const width of ["26rem", "18rem"]) {
            await page.evaluate(width => document.getElementById("editorLayout").style.setProperty("--right-pane-width", width), width);
            const layout = await page.locator("#routeStops").evaluate(list => ({
                fits: list.scrollWidth <= list.clientWidth,
                rows: [...list.querySelectorAll(".route-stop-row")].map(row => {
                    const rects = [...row.querySelectorAll(":scope > span, :scope > code, button")].map(node => node.getBoundingClientRect());
                    return Math.max(...rects.map(rect => rect.top)) < Math.min(...rects.map(rect => rect.bottom));
                }),
            }));
            assert.equal(layout.fits, true); assert.equal(layout.rows.every(Boolean), true);
        }
        await page.locator("#routeStops").screenshot({ path: `/tmp/tardquest-route-stops-${browserType.name()}-18rem.png` });
        await page.evaluate(() => document.getElementById("editorLayout").style.removeProperty("--right-pane-width"));
        await edit("waypointId", "guard_post");
        assert.equal(await page.evaluate(async () => {
            const blob = await TardQuestWorldPackage.create(World.toData());
            const opened = await TardQuestWorldPackage.open(blob);
            const map = GameMap.fromData(opened.worldData.maps.find(map => map.id === window.authoredMapId));
            opened.assetStore.close();
            return map.getWaypoint("guard_post").x === 5 && map.getRoute("patrol").waypointIds[0] === "guard_post" &&
                map.getEntityPlacement("guard").properties.homeWaypointId === "guard_post";
        }), true);
    });

    await t.test("Eraser safeguards and compact diagnostics, navigation, Escape and history", async () => {
        await tool("eraser"); await cell(8, 8).click(); assert.equal((await points()).length, 2);
        page.once("dialog", dialog => dialog.accept()); await cell(5, 3).click();
        assert.equal((await points()).length, 1);
        assert.equal(await page.locator("#spatialProblems").textContent(), "View 5 broken waypoint references");
        await page.locator("#spatialProblems").click();
        assert.equal(await page.locator("#spatialProblemDialog").isVisible(), true);
        assert.equal(await page.locator("#spatialProblemList li").count(), 5);
        assert.match(await page.locator("#spatialProblemList").textContent(), /homeWaypointId: missing waypoint guard_post/);
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("#spatialProblemDialog").isVisible(), false);
        assert.equal(await page.locator("#spatialProblems").evaluate(node => node === document.activeElement), true);
        await page.evaluate(() => Editor.undoMapEdit()); assert.equal(await page.locator("#spatialProblems").isVisible(), false);
        await page.evaluate(() => Editor.redoMapEdit()); assert.equal((await points()).length, 1);
        await page.locator("#spatialProblems").click();
        await page.locator("#spatialProblemList button").first().click();
        assert.equal(await page.locator("#spatialRoute").inputValue(), "patrol");
        await page.evaluate(() => {
            const map = Editor.getCurrentMap();
            for (const route of map.routes) map.removeRoute(route.id);
            map.updateEntityPlacement("guard", { properties: { name: "Keep me", homeWaypointId: "absent" } });
            Editor.renderMap();
        });
        assert.equal(await page.locator("#spatialProblems").textContent(), "View 1 broken waypoint reference");
        await page.evaluate(() => { Editor.getCurrentMap().setRoute({ id: "broken", name: "Broken", waypointIds: ["absent"] }); Editor.renderMap(); });
        assert.equal(await page.locator("#spatialProblems").textContent(), "View 2 broken waypoint references");
        await page.evaluate(() => { Editor.getCurrentMap().removeRoute("broken"); Editor.renderMap(); });
        await page.evaluate(() => { const map = Editor.getCurrentMap();
            map.updateEntityPlacement("guard", { properties: { homeWaypointId: "absent", patrolRouteId: "absent-route" } }); Editor.renderMap(); });
        assert.equal(await page.locator("#spatialProblems").textContent(), "View 2 broken spatial references");
        await page.locator("#spatialProblems").click();
        await page.getByRole("button", { name: /patrolRouteId: missing route absent-route/ }).click();
        assert.equal(await page.evaluate(() => Editor.mapEditing.layer), "entities");
        assert.equal(await page.locator("#patrolRouteId").inputValue(), "absent-route");
        await page.evaluate(() => {
            Editor.getCurrentMap().updateEntityPlacement("guard", { properties: { patrolRouteId: "absent-route" } });
            Editor.setMapEditingLayer("waypoints"); Editor.renderMap();
        });
        assert.equal(await page.locator("#spatialProblems").textContent(), "View 1 broken route reference");
    });
    await t.test("route lifecycle auto-saves, repairs bindings and replaces the last route atomically", async () => {
        await page.evaluate(() => {
            Editor.setMapEditingLayer("terrain");
            const map = World.createMap(Editor.currentRegionId, "Route lifecycle", 9, 9);
            map.setEntrance(1, 1, 0);
            map.setWaypoint({ id: "stop", name: "Stop", x: 4, y: 4 });
            map.addEntityPlacement("guard", 2, 2, { id: "lifecycle_guard", properties: { patrolRouteId: "route_1", name: "Keep" } });
            window.lifecycleMapId = map.id;
            Editor.selectMap(map.id); Editor.clearMapEditHistory(); Editor.markWorldSaved();
            Editor.selectMapSidebarTab("manage"); Editor.setMapEditingLayer("waypoints"); Editor.renderMap();
        });
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().routes.length), 0);
        assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), false);
        await page.evaluate(() => Editor.selectMapSidebarTab("edit"));
        assert.equal(await page.locator("#spatialRoute").inputValue(), "route_2");
        await page.locator("#appendRouteStops").click(); await cell(4, 4).click();
        assert.deepEqual(await page.evaluate(() => Editor.getCurrentMap().getRoute("route_2").waypointIds), ["stop"]);
        await page.getByRole("button", { name: "New route", exact: true }).click();
        assert.equal(await page.locator("#spatialRoute").inputValue(), "route_3");
        assert.equal(await page.locator("#routeName").inputValue(), "Route 3");
        assert.equal(await page.locator("#appendRouteStops").textContent(), "Add stops by clicking waypoints");
        await page.evaluate(() => Editor.undoMapEdit());
        assert.equal(await page.locator("#spatialRoute").inputValue(), "route_2");
        await page.evaluate(() => Editor.redoMapEdit());
        assert.equal(await page.locator("#spatialRoute").inputValue(), "route_3");
        const fullState = await page.evaluate(() => ({ data: JSON.stringify(Editor.getCurrentMap().toData()), history: Editor.mapEditHistory.undo.length }));
        await page.evaluate(() => { window.spatialLimit = GameMap.maximumSpatialResources; GameMap.maximumSpatialResources = 2; });
        try {
            await page.getByRole("button", { name: "New route", exact: true }).click();
            assert.match(await page.locator("#routeFeedback").textContent(), /Could not create a route/);
            assert.deepEqual(await page.evaluate(() => ({ data: JSON.stringify(Editor.getCurrentMap().toData()), history: Editor.mapEditHistory.undo.length })), fullState);
            assert.equal(await page.locator("#spatialRoute").inputValue(), "route_3");
        } finally { await page.evaluate(() => { GameMap.maximumSpatialResources = window.spatialLimit; }); }
        await page.locator("#appendRouteStops").click();
        await page.locator("#spatialRoute").selectOption("route_2");
        assert.equal(await page.locator("#appendRouteStops").textContent(), "Add stops by clicking waypoints");
        await cell(4, 4).click();
        assert.deepEqual(await page.evaluate(() => Editor.getCurrentMap().routes.map(route => route.waypointIds)), [["stop"], []]);
        const before = await page.evaluate(() => ({ data: JSON.stringify(Editor.getCurrentMap().toData()), history: Editor.mapEditHistory.undo.length }));
        for (const id of ["", "invalid id", "route_3"]) {
            await edit("routeId", id);
            assert.equal(await page.locator("#routeId").getAttribute("aria-invalid"), "true");
            assert.equal(await page.locator("#routeId").inputValue(), id);
            assert.deepEqual(await page.evaluate(() => ({ data: JSON.stringify(Editor.getCurrentMap().toData()), history: Editor.mapEditHistory.undo.length })), before);
        }
        await edit("routeId", "route_2");
        assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length), before.history);
        await page.locator("#routeName").fill("  A route with spaces  "); await page.locator("#routeName").blur();
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().getRoute("route_2").name), "  A route with spaces  ");
        await page.locator("#routeName").focus();
        await page.locator("#routeName").evaluate(field => {
            field.dispatchEvent(new CompositionEvent("compositionstart")); field.value = "Composed route";
            field.dispatchEvent(new Event("change", { bubbles: true }));
        });
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().getRoute("route_2").name), "  A route with spaces  ");
        await page.locator("#routeName").evaluate(field => field.dispatchEvent(new CompositionEvent("compositionend")));
        await page.locator("#routeName").press("Enter");
        assert.equal(await page.locator("#routeName").evaluate(field => field === document.activeElement && field.selectionStart === field.value.length), true);
        await page.evaluate(() => {
            const map = Editor.getCurrentMap();
            map.updateEntityPlacement("lifecycle_guard", { properties: { name: "Keep", patrolRouteId: "route_2" } });
            const other = World.getMap(window.otherMapId);
            other.setRoute({ id: "route_2", name: "Other route", waypointIds: [] });
            other.addEntityPlacement("guard", 2, 2, { id: "other_guard", properties: { patrolRouteId: "route_2" } });
            window.routeScripts = JSON.stringify(World.toData().entityDefinitions);
            Editor.renderMap();
        });
        const renameHistory = await page.evaluate(() => Editor.mapEditHistory.undo.length);
        await edit("routeId", "patrol_saved");
        assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length), renameHistory + 1);
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().getEntityPlacement("lifecycle_guard").properties.patrolRouteId), "patrol_saved");
        assert.equal(await page.evaluate(() => World.getMap(window.otherMapId).getEntityPlacement("other_guard").properties.patrolRouteId), "route_2");
        assert.equal(await page.evaluate(() => JSON.stringify(World.toData().entityDefinitions) === window.routeScripts), true);
        await page.evaluate(() => Editor.undoMapEdit());
        assert.equal(await page.locator("#routeId").inputValue(), "route_2");
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().getEntityPlacement("lifecycle_guard").properties.patrolRouteId), "route_2");
        await page.evaluate(() => Editor.redoMapEdit());
        await page.locator("#spatialRoute").selectOption("route_3");
        page.once("dialog", dialog => dialog.dismiss());
        const cancelHistory = await page.evaluate(() => Editor.mapEditHistory.undo.length);
        await page.getByRole("button", { name: "Delete route", exact: true }).click();
        assert.equal(await page.locator("#spatialRoute").inputValue(), "route_3");
        assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length), cancelHistory);
        page.once("dialog", dialog => dialog.accept());
        await page.getByRole("button", { name: "Delete route", exact: true }).click();
        assert.equal(await page.locator("#spatialRoute").inputValue(), "patrol_saved");
        await page.evaluate(() => { Editor.selectMap(window.otherMapId); Editor.selectMap(window.lifecycleMapId); });
        assert.equal(await page.locator("#spatialRoute").inputValue(), "patrol_saved");
        assert.equal(await page.locator("#routeName").inputValue(), "Composed route");
        assert.equal(await page.evaluate(async () => {
            const opened = await TardQuestWorldPackage.open(await TardQuestWorldPackage.create(World.toData()));
            const map = GameMap.fromData(opened.worldData.maps.find(map => map.id === window.lifecycleMapId));
            opened.assetStore.close(); return map.getRoute("patrol_saved").name === "Composed route" &&
                map.getEntityPlacement("lifecycle_guard").properties.patrolRouteId === "patrol_saved";
        }), true);
        await page.locator("#appendRouteStops").click();
        page.once("dialog", dialog => dialog.dismiss());
        await page.getByRole("button", { name: "Delete route", exact: true }).click();
        assert.equal(await page.locator("#spatialRoute").inputValue(), "patrol_saved");
        const lastHistory = await page.evaluate(() => Editor.mapEditHistory.undo.length);
        page.once("dialog", dialog => dialog.accept());
        await page.getByRole("button", { name: "Delete route", exact: true }).click();
        const replacement = await page.locator("#spatialRoute").inputValue();
        assert.equal(replacement, "route_1"); // no longer a stale binding; deleted IDs are still excluded
        assert.equal(await page.evaluate(() => Editor.mapEditHistory.undo.length), lastHistory + 1);
        assert.deepEqual(await page.evaluate(() => Editor.getCurrentMap().routes.map(route => route.waypointIds)), [[]]);
        assert.equal(await page.locator("#appendRouteStops").textContent(), "Add stops by clicking waypoints");
        assert.equal(await page.locator("#spatialProblems").textContent(), "View 1 broken route reference");
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().getEntityPlacement("lifecycle_guard").properties.patrolRouteId), "patrol_saved");
        await page.evaluate(() => Editor.undoMapEdit());
        assert.equal(await page.locator("#spatialRoute").inputValue(), "patrol_saved");
        assert.deepEqual(await page.evaluate(() => Editor.getCurrentMap().routes.map(route => route.waypointIds)), [["stop"]]);
        await page.evaluate(() => Editor.redoMapEdit());
        assert.equal(await page.locator("#spatialRoute").inputValue(), replacement);
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().routes.length), 1);
    });
    await t.test("repeated stops have compact markers, real hover titles and synchronized row highlights", async () => {
        assert.deepEqual(await page.evaluate(() => [[], [3], [3, 9], [3, 9, 15], [100, 900, 1000]]
            .map(Editor.formatWaypointRouteMarker)), ["◆", "◆3", "◆3,9", "◆3…15", "◆100…"]);
        const order = Array.from({ length: 30 }, (_, index) => index % 2 ? "b" : "a");
        for (const index of [2, 8, 14]) order[index] = "repeat";
        order[29] = "missing"; // Existing unresolved stops must not break labels.
        await page.evaluate(order => {
            Editor.setMapEditingLayer("terrain");
            const map = World.createMap(Editor.currentRegionId, "Repeated stops", 9, 9);
            map.setEntrance(1, 1, 0);
            for (const [id, name, x, y] of [["a", "West", 2, 2], ["b", "East", 6, 6], ["repeat", "North Passage", 4, 4], ["unused", "Unused", 7, 4]])
                map.setWaypoint({ id, name, x, y });
            map.setRoute({ id: "long", name: "Thirty stops", waypointIds: order });
            map.setRoute({ id: "short", name: "Short route", waypointIds: ["repeat", "b"] });
            map.addEntityPlacement("guard", 4, 4, { id: "repeated_overlay" });
            window.repeatedMapId = map.id; Editor.selectMap(map.id);
            Editor.getMapCellElement(map, 4, 4).title = "Authored cell hint";
            Editor.setMapEditingLayer("waypoints"); Editor.setMapEditingTool("select");
        }, order);
        const positions = () => page.locator("#routeStops > li").evaluateAll(rows => rows.flatMap((row, index) => row.classList.contains("selected-waypoint-stop") ? [index + 1] : []));
        let hasAuthoredHint = true;
        const check = async expected => {
            assert.deepEqual(await positions(), expected);
            const title = await cell(4, 4).getAttribute("title");
            if (hasAuthoredHint) assert.match(title, /Authored cell hint/);
            assert.ok(title.includes(`Route stop${expected.length === 1 ? "" : "s"}: ${expected.join(", ")}`), title);
            assert.ok((await cell(4, 4).locator(".spatial-marker").getAttribute("aria-label")).includes(expected.join(", ")));
        };
        await page.locator("#spatialWaypoint").selectOption("repeat");
        await check([3, 9, 15]);
        assert.equal(await cell(4, 4).locator(".spatial-marker").textContent(), "◆3…15");
        await cell(4, 4).hover();
        assert.equal(await cell(4, 4).evaluate(cell => {
            const bounds = cell.getBoundingClientRect();
            const hovered = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
            return hovered.closest("[title]") === cell && cell.title.includes("Route stops: 3, 9, 15");
        }), true);
        assert.match(await page.locator("#routeStops li").nth(2).getAttribute("aria-description"), /selected waypoint repeat/);
        await page.locator("#spatialWaypoint").selectOption("unused");
        assert.deepEqual(await positions(), []);
        assert.equal(await cell(7, 4).locator(".spatial-marker").textContent(), "◆");
        assert.match(await cell(7, 4).getAttribute("title"), /Not in selected route/);
        await cell(4, 4).click(); await check([3, 9, 15]);
        await page.locator("#spatialRoute").selectOption("short"); await check([1]);
        await page.locator("#spatialWaypoint").selectOption("b"); assert.deepEqual(await positions(), [2]);
        await page.locator("#spatialRoute").selectOption("long");
        await page.locator("#spatialWaypoint").selectOption("repeat");
        await page.locator("#appendRouteStops").click(); await cell(4, 4).click(); await page.locator("#appendRouteStops").click();
        await check([3, 9, 15, 31]);
        await page.locator("#routeStops li").nth(2).getByRole("button", { name: /^Move stop 3 down:/ }).click();
        await check([4, 9, 15, 31]);
        page.once("dialog", dialog => dialog.accept());
        await page.locator("#routeStops li").nth(8)
            .getByRole("button", { name: /^Remove stop 9:/ }).click();
        await check([4, 14, 30]);
        await page.evaluate(() => Editor.undoMapEdit()); await check([4, 9, 15, 31]);
        await page.evaluate(() => Editor.undoMapEdit()); await check([3, 9, 15, 31]);
        await page.evaluate(() => Editor.undoMapEdit()); await check([3, 9, 15]);
        assert.deepEqual(await page.evaluate(() => Editor.getCurrentMap().getRoute("long").waypointIds), order);
        await page.evaluate(() => Editor.redoMapEdit()); await check([3, 9, 15, 31]);
        await edit("waypointId", "repeat_renamed"); await check([3, 9, 15, 31]);
        assert.match(await cell(4, 4).getAttribute("title"), /repeat_renamed/);
        await page.evaluate(() => Editor.undoMapEdit()); await check([3, 9, 15, 31]);
        await layer("terrain"); assert.equal(await cell(4, 4).getAttribute("title"), "Authored cell hint");
        await layer("waypoints");
        await page.evaluate(() => { Editor.selectMap(window.otherMapId); });
        assert.doesNotMatch(await cell(4, 4).getAttribute("title") ?? "", /North Passage|Route stops/);
        hasAuthoredHint = false; // Switching maps rebuilds cells, including unrelated DOM-only titles.
        await page.evaluate(() => Editor.selectMap(window.repeatedMapId)); await check([3, 9, 15, 31]);
        // Titles belong to cells, survive individual redraws, and preserve other hints.
        await page.evaluate(() => { Editor.renderMapCell(4, 4); Editor.renderMap(); Editor.renderMap(); });
        assert.equal(await cell(4, 4).locator(".spatial-marker").count(), 1); await check([3, 9, 15, 31]);
        for (const width of ["26rem", "18rem"]) {
            await page.evaluate(width => document.getElementById("editorLayout").style.setProperty("--right-pane-width", width), width);
            assert.equal(await page.locator("#routeStops").evaluate(list => list.scrollWidth <= list.clientWidth &&
                [...list.querySelectorAll(".route-stop-row")].every(row => {
                    const boxes = [...row.querySelectorAll(":scope > span, :scope > code, button")].map(node => node.getBoundingClientRect());
                    return Math.max(...boxes.map(box => box.top)) < Math.min(...boxes.map(box => box.bottom));
                })), true);
        }
        await page.locator("#routeStops li").nth(2).screenshot({ path: `/tmp/tardquest-selected-route-stop-${browserType.name()}.png` });
        await page.evaluate(() => document.getElementById("editorLayout").style.removeProperty("--right-pane-width"));
        page.once("dialog", dialog => dialog.accept());
        await page.getByRole("button", { name: "Delete waypoint", exact: true }).click();
        assert.deepEqual(await positions(), []);
        assert.equal(await cell(4, 4).getAttribute("title"), null);
        await page.evaluate(() => Editor.undoMapEdit()); await check([3, 9, 15, 31]);
        await layer("terrain");
        assert.equal(await cell(4, 4).getAttribute("title"), null);
        assert.equal(await page.locator("#map .spatial-marker").count(), 0);
        await layer("waypoints"); await check([3, 9, 15, 31]);
    });
    await t.test("the packaged patrol world runs in Test with inspectable independent NPCs", async () => {
        await page.evaluate(async () => {
            Editor.markWorldSaved();
            const blob = await (await fetch("examples/route-patrol-laboratory.tqworld")).blob();
            if (!await Editor.loadWorldFile(new File([blob], "route-patrol-laboratory.tqworld"))) throw new Error("Patrol world did not load.");
            Editor.openEditorDestination("tabMap"); Editor.selectMapSidebarTab("edit");
            Editor.setMapEditingLayer("waypoints");
        });
        await page.locator("#spatialRoute").selectOption("repeated_patrol");
        await page.locator("#spatialWaypoint").selectOption("north_passage");
        assert.deepEqual(await page.locator("#routeStops > li").evaluateAll(rows => rows.flatMap((row, index) => row.classList.contains("selected-waypoint-stop") ? [index + 1] : [])), [3, 9, 15]);
        assert.equal(await page.evaluate(() => Editor.getWorldScriptProblems().length), 0);
        await page.locator('label[for="tabTest"]').click();
        await page.waitForFunction(() => Editor.testPreview.isReady);
        const preview = callback => page.locator("#testPreviewFrame").evaluate(
            (iframe, source) => iframe.contentWindow.eval(`(${source})()`), callback.toString());
        await preview(() => { menu.closeAll(); });
        // First prove the authored realtime scheduler moves both NPCs on its own.
        await page.waitForFunction(() => {
            const game = document.getElementById("testPreviewFrame").contentWindow.TardQuestWorldRuntime;
            return ["amber_guard", "blue_guard"].every(id => game.scriptBridge.inspectEntity(game.map.id, id).variables.arrivals > 0);
        }, null, { timeout: 20000 });
        const result = await preview(async () => {
            MapEntityRealtimeMovementHandler.stop();
            const game = TardQuestWorldRuntime, bridge = game.scriptBridge;
            const vars = id => bridge.inspectEntity(game.map.id, id).variables;
            const scope = id => Object.fromEntries(Object.entries(vars(id)).sort(([a], [b]) => a.localeCompare(b)));
            for (let step = 0; step < 100 && !(vars("amber_guard").passageVisits >= 2 && vars("amber_guard").reachedIndex >= 9); step++) game.map.moveRealtimeEntities();
            const before = ["amber_guard", "blue_guard"].map(scope);
            const saved = game.captureGameState();
            for (let step = 0; step < 5; step++) game.map.moveRealtimeEntities();
            await game.restoreGameState(saved); menu.closeAll(); MapEntityRealtimeMovementHandler.stop();
            const after = ["amber_guard", "blue_guard"].map(scope);
            SceneRenderer.syncSprites({});
            return { repeated: before[0].passageVisits >= 2, continued: before[0].reachedIndex >= 9,
                independent: before[0].arrivals !== before[1].arrivals,
                restored: JSON.stringify(before) === JSON.stringify(after),
                sprites: ["amber_guard", "blue_guard"].every(id => SceneRenderer.sprites.some(sprite => sprite.spriteId === id)) };
        });
        assert.deepEqual(result, { repeated: true, continued: true, independent: true, restored: true, sprites: true });
        await page.waitForFunction(() => document.querySelectorAll("#knowledgeDebugEntity option").length === 2);
        const npcOptions = await page.locator("#knowledgeDebugEntity option").evaluateAll(options => options.map(option => ({ value: option.value, name: option.textContent })));
        assert.ok(npcOptions.some(option => option.name.includes("Amber")));
        await page.locator("#knowledgeDebugEntity").selectOption(npcOptions.find(option => option.name.includes("Blue")).value);
        await page.waitForFunction(() => !document.getElementById("knowledgeDebugCanvas").hidden);
        assert.equal(await page.locator("#knowledgeDebugCanvas").isVisible(), true);
        await page.waitForFunction(() => document.getElementById("scriptPreviewOutput").textContent.includes("reached stop"));
        assert.equal(await page.evaluate(() => Editor.scriptPreviewEntries.filter(entry => entry.level === "error").length), 0);
        assert.doesNotMatch(await page.locator("#scriptPreviewOutput").textContent(), /WAYPOINT_REFERENCE|ROUTE_REFERENCE|SCRIPT_ERROR/);
        await page.locator(".test-preview-layout").screenshot({ path: `/tmp/tardquest-route-patrol-test-${browserType.name()}.png` });
        await page.locator('label[for="tabMap"]').click();
    });
    await t.test("blocked patrol in Test complains once, preserves its stop, and resumes after clearing", async () => {
        await page.evaluate(() => {
            Editor.selectMap(World.maps.find(map => map.name === "Blocked Patrol Laboratory").id);
        });
        await page.locator('label[for="tabTest"]').click();
        await page.waitForFunction(() => Editor.testPreview.isReady);
        const preview = callback => page.locator("#testPreviewFrame").evaluate(
            (iframe, source) => iframe.contentWindow.eval(`(${source})()`), callback.toString());
        const result = await preview(async () => {
            menu.closeAll(); MapEntityRealtimeMovementHandler.stop();
            const game = TardQuestWorldRuntime;
            const state = () => game.scriptBridge.inspectEntity(game.map.id, "blocked_guard").variables;
            const guard = () => game.map.entities.find(entity => entity.placementId === "blocked_guard");
            const step = count => { for (let n = 0; n < count; n++) game.map.moveRealtimeEntities(); };
            step(12);
            const playerBlocked = [guard().x, guard().y, state().stopIndex, state().arrivals];
            const saved = game.captureGameState();
            game.player.teleportTo(6, 6, 0); step(2);
            await game.restoreGameState(saved); menu.closeAll(); MapEntityRealtimeMovementHandler.stop(); step(5);
            const restored = [guard().x, guard().y, state().stopIndex, state().arrivals];
            game.player.teleportTo(6, 6, 0); step(1);
            const reachedPlayerStop = [guard().x, guard().y, state().stopIndex, state().arrivals];
            step(15);
            const porterBlocked = [state().stopIndex, state().arrivals];
            const porter = game.map.entities.find(entity => entity.placementId === "patrol_blocker");
            const adjacentPorter = Math.abs(guard().x - porter.x) + Math.abs(guard().y - porter.y) === 1;
            porter.teleportTo(10, 3, 0); step(1);
            const reachedPorterStop = [guard().x, guard().y, state().stopIndex, state().arrivals];
            return { name: game.map.name, playerBlocked, restored, reachedPlayerStop, porterBlocked, adjacentPorter, reachedPorterStop };
        });
        assert.deepEqual(result, { name: "Blocked Patrol Laboratory", playerBlocked: [5, 5, 0, 0], restored: [5, 5, 0, 0],
            reachedPlayerStop: [6, 5, 1, 1], porterBlocked: [1, 1], adjacentPorter: true, reachedPorterStop: [9, 3, 2, 2] });
        await page.waitForFunction(() => Editor.scriptPreviewEntries.some(entry => entry.message === "What's this?"));
        const messages = await page.evaluate(() => Editor.scriptPreviewEntries.filter(entry => entry.code === "PRINT").map(entry => entry.message));
        assert.deepEqual(messages, ["Move out of the way!", "What's this?"]);
        assert.equal(await page.evaluate(() => Editor.scriptPreviewEntries.filter(entry => entry.level === "error").length), 0);
        await page.waitForFunction(() => document.querySelectorAll("#knowledgeDebugEntity option").length === 2);
        const guardOption = await page.locator("#knowledgeDebugEntity option").evaluateAll(options => options.find(option => option.textContent.includes("Inspecting guard")).value);
        await page.locator("#knowledgeDebugEntity").selectOption(guardOption);
        await page.waitForFunction(() => !document.getElementById("knowledgeDebugCanvas").hidden);
        assert.equal(await page.locator("#knowledgeDebugLegend li").count(), 8);
        assert.equal(await page.locator("#knowledgeDebugInfo [data-diagnostic]").count(), 12);
        await page.locator(".test-preview-layout").screenshot({ path: `/tmp/tardquest-blocked-patrol-${browserType.name()}.png` });
        await page.locator('label[for="tabMap"]').click();
    });
    assert.deepEqual(errors, []);
});
