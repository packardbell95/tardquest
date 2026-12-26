"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("World problems navigate to their exact script owners", {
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
    context.after(() => {
        server.closeAllConnections();
        return new Promise(resolve => server.close(resolve));
    });
    const browser = await launchEditorBrowser(browserType, context);
    context.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture.initialized);

    await page.evaluate(() => {
        const bad = "set duplicate to 1\nset broken to (";
        World.clear();
        const region = World.createRegion("Problem routes");
        const mapA = World.createMap(region.id, "Map A", 8, 8);
        const mapB = World.createMap(region.id, "Map B", 8, 8);
        mapA.setEntrance(1, 1, 0);
        mapB.setEntrance(1, 1, 0);
        mapB.setNamedEntrance("northDoor", 4, 5, 2);
        World.setObjectScripts(World, { events: { mapLoad: { source: bad } } });
        World.setObjectScripts(mapB, { events: { mapLoad: { source: bad } } });
        World.setEntityDefinition({ id: "guard", name: "Guard", scripts: {
            events: { act: { source: bad } },
        } });
        World.setPartyMemberDefinition({
            ...Editor.createDefinitionDefaults("leader", "Leader"),
            scripts: { events: { battlePlan: { source: bad } } },
        });
        World.setItemDefinition({ id: "tonic", name: "Tonic", scripts: {
            events: { use: { source: bad } },
        } });
        const target = mapB.addEntityPlacement("guard", 3, 3, {
            id: "guard_1", scripts: { events: { act: { source: bad } } },
        });
        mapB.addEntityPlacement("guard", 3, 3, { id: "guard_2" });
        mapB.addPartyMemberAssignment(target.id, "leader", {
            id: "leader_1", scripts: {
                events: { battlePlan: { source: bad } },
            },
        });
        World.setViewportOverlayDefinition({
            id: "warning", name: "Warning",
            src: "data:video/webm;base64,AAAA",
            cues: [{ event: "flash", startMs: 0 }],
            scripts: { events: { flash: { source: bad } } },
        });
        Editor.selectMap(mapA.id);
        Editor.updateWorldControls();
        Editor.refreshViewportOverlayControls?.();
        Editor.updateInformationArchitecture(true);
        Editor.markWorldSaved();
        window.problemRouteIds = { mapA: mapA.id, mapB: mapB.id };
    });

    const clickProblem = async pathText => {
        await page.locator('label[for="tabWorld"]').click();
        await page.locator("[data-world-tab=overview]").click();
        const button = page.locator("#worldProblemsList .problem-button")
            .filter({ hasText: pathText }).first();
        assert.equal(await button.count(), 1, `missing problem ${pathText}`);
        await button.click();
    };
    const focusedRange = id => page.locator(`#${id}`).evaluate(input => ({
        active: document.activeElement === input,
        start: input.selectionStart,
        end: input.selectionEnd,
    }));

    await context.test("starting entrance survives World serialization", async () => {
        await page.evaluate(() => {
            World.startingLocation = null;
            Editor.updateInformationArchitecture(true);
        });
        assert.equal(await page.evaluate(() => World.toData()
            .startingLocation), null);
        await page.evaluate(() => {
            World.startingLocation = {
                mapId: window.problemRouteIds.mapB, entranceId: null,
            };
            Editor.updateInformationArchitecture(true);
        });
        assert.equal(await page.evaluate(() => World.toData()
            .startingLocation.entranceId), null);
        await page.evaluate(() => {
            World.startingLocation.entranceId = "northDoor";
            const data = World.toData();
            World.fromData(data);
            Editor.selectMap(window.problemRouteIds.mapA);
            Editor.facetScriptOwners.world = null;
            Editor.updateFacetScriptEditors();
            Editor.updateWorldControls();
            Editor.updateInformationArchitecture(true);
            Editor.markWorldSaved();
        });
        assert.equal(await page.evaluate(() => World.toData()
            .startingLocation.entranceId), "northDoor");
        assert.equal(await page.evaluate(() =>
            ! Editor.hasUnsavedWorldChanges()), true);
    });

    await context.test("World and map diagnostics select their own spans",
        async () => {
            await clickProblem("world · world:mapLoad");
            assert.equal(await page.locator("#worldScripts").isVisible(), true);
            assert.deepEqual(await focusedRange("worldSource_mapLoad"), {
                active: true, start: 33, end: 34,
            });
            await clickProblem(`map:${await page.evaluate(() =>
                window.problemRouteIds.mapB)} ·`);
            assert.equal(await page.evaluate(() => Editor.currentMapId ===
                window.problemRouteIds.mapB), true);
            assert.equal(await page.getByRole("tab", { name: "Scripts" })
                .getAttribute("aria-selected"), "true");
            assert.deepEqual(await focusedRange("mapSource_mapLoad"), {
                active: true, start: 33, end: 34,
            });
        });

    await context.test("stacked placement and assignment routes are exact",
        async () => {
            const mapId = await page.evaluate(() => window.problemRouteIds.mapB);
            await clickProblem(`map:${mapId}/entity:guard_1 ·`);
            assert.deepEqual(await page.evaluate(() => ({
                tab: Editor.mapSidebarTab,
                layer: Editor.mapEditing.layer,
                placement: Editor.mapSelection.entityPlacementId,
            })), { tab: "edit", layer: "entities", placement: "guard_1" });
            assert.deepEqual(await focusedRange("entitySource_act"), {
                active: true, start: 33, end: 34,
            });
            await clickProblem(
                `map:${mapId}/entity:guard_1/member:leader_1 ·`
            );
            assert.equal(await page.locator(
                '[data-party-scripts="leader_1"]'
            ).isVisible(), true);
            assert.deepEqual(await focusedRange(
                "partySource_leader_1_battlePlan"
            ), { active: true, start: 33, end: 34 });
        });

    await context.test("definition and overlay routes reveal exact editors",
        async () => {
            await clickProblem("entityDefinition:guard ·");
            assert.equal(await page.evaluate(() =>
                Editor.getActiveDefinitionType()), "entity");
            assert.deepEqual(await focusedRange("definitionSource_act"), {
                active: true, start: 33, end: 34,
            });
            await clickProblem("partyMemberDefinition:leader ·");
            assert.equal(await page.evaluate(() =>
                Editor.getActiveDefinitionType()), "partyMember");
            assert.deepEqual(await focusedRange("definitionSource_battlePlan"), {
                active: true, start: 33, end: 34,
            });
            await clickProblem("itemDefinition:tonic ·");
            assert.equal(await page.evaluate(() =>
                Editor.getActiveDefinitionType()), "item");
            assert.deepEqual(await focusedRange("definitionSource_use"), {
                active: true, start: 33, end: 34,
            });
            await clickProblem("viewportOverlay:warning ·");
            assert.equal(await page.evaluate(() => Editor.textureSectionType),
                "viewportOverlay");
            assert.equal(await page.locator("#viewportOverlayList").inputValue(),
                "warning");
            assert.match(await page.locator(
                "#worldProblemNavigationStatus").innerText(),
            /source is no longer available/);
            assert.equal(await page.evaluate(() =>
                ! Editor.hasUnsavedWorldChanges()), true);
        });

    await context.test("duplicate messages use their source spans", async () => {
        assert.deepEqual(await page.evaluate(() => {
            const input = document.createElement("textarea");
            input.value = "first error\nsecond error";
            document.body.appendChild(input);
            const editor = BAStardCodeEditor.attach(input);
            const diagnostics = [0, 12].map(start => ({
                code: "DUPLICATE", message: "The same diagnostic",
                source: { name: "duplicate", start, end: start + 6 },
            }));
            editor.setDiagnostics(diagnostics);
            const revealed = editor.revealDiagnostic(diagnostics[1]);
            const result = { revealed, start: input.selectionStart,
                end: input.selectionEnd };
            editor.destroy();
            input.remove();
            return result;
        }), { revealed: true, start: 12, end: 18 });
    });

    await context.test("stale and unsupported owners fail without misrouting",
        async () => {
            await page.evaluate(() => {
                const region = World.regions[0];
                World.setObjectScripts(region, {
                    events: { mapLoad: { source: "set broken to (" } },
                });
                Editor.updateInformationArchitecture(true);
            });
            await clickProblem("region:");
            assert.match(await page.locator(
                "#worldProblemNavigationStatus").innerText(),
            /No editor is currently available/);

            const staleResult = await page.evaluate(() => {
                const problem = Editor.getWorldScriptProblems().find(entry =>
                    entry.path === "viewportOverlay:warning");
                World.removeViewportOverlayDefinition("warning");
                return Editor.navigateToEditorProblem(problem);
            });
            assert.equal(staleResult, false);
            assert.match(await page.locator(
                "#worldProblemNavigationStatus").innerText(), /no longer exists/);
            assert.equal(await page.evaluate(() =>
                document.getElementById("worldOverview").hidden), false);
        });

    assert.equal(await page.evaluate(() =>
        ! Editor.hasUnsavedWorldChanges()), false);
    assert.deepEqual(errors, []);
});
