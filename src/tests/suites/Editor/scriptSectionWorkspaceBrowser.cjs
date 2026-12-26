"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let firefox;
try { ({ firefox } = require("playwright")); } catch {}

test("Firefox: per-owner BAStard script section workspaces", {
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
    const worldHost = page.locator("#worldScriptEditors");
    const mapHost = page.locator("#mapScriptEditors");
    const section = host => host.getByRole("combobox", { name: "Script section", exact: true });
    const source = host => host.locator(".bastard-script-workspace > .bce-viewport > textarea");
    const openWorld = () => page.evaluate(() => {
        Editor.openEditorDestination("tabWorld");
        Editor.selectWorldTab("scripts");
    });
    await openWorld();

    await context.test("one editor switches distinct sources and keeps cursor, scroll, and settings", async () => {
        assert.equal(await worldHost.getByRole("heading", { name: "BAStard scripts", exact: true }).count(), 0);
        assert.equal(await page.locator("#worldScripts").getByRole("heading", { name: "Scripts", exact: true }).count(), 1);
        assert.match(await worldHost.locator(".entity-script-editor > p").first().innerText(), /Save Plan.*pure/);
        assert.equal(await worldHost.locator(".entity-script-editor > p").first().evaluate(p => getComputedStyle(p).marginTop), "0px");
        await worldHost.screenshot({ path: "/tmp/tardquest-world-scripts-cleanup.png" });
        assert.equal(await worldHost.locator(".bastard-code-editor").count(), 1);
        assert.equal(await worldHost.locator(".bce-toolbar").count(), 1);
        assert.deepEqual(await section(worldHost).locator("option").evaluateAll(options =>
            options.map(option => option.value)), ["common", "mapLoad", "mapUnload", "savePlan"]);
        assert.equal(await section(worldHost).locator("optgroup").count(), 1);
        assert.equal(await section(worldHost).locator("optgroup").getAttribute("label"),
            "Events");
        assert.equal(await section(worldHost).locator("optgroup option").count(), 3);
        assert.equal(await section(worldHost).locator('option[value="common"]')
            .evaluate(option => option.textContent), "  Common functions");
        await page.evaluate(() => {
            window.worldEditorInput = document.getElementById("worldSource_common");
            window.worldEditorRoot = window.worldEditorInput.closest(".bastard-code-editor");
        });
        await source(worldHost).fill("function shared return 1 end");
        assert.equal(await section(worldHost).locator('option[value="common"]')
            .evaluate(option => option.textContent), "• Common functions");
        await section(worldHost).selectOption("mapLoad");
        const longSource = Array.from({ length: 80 }, (_, i) => `# line ${i}`).join("\n");
        await source(worldHost).fill(longSource);
        await source(worldHost).evaluate(input => {
            input.setSelectionRange(17, 25);
            input.scrollTop = 160;
        });
        const cursor = await source(worldHost).evaluate(input => [input.selectionStart, input.selectionEnd, input.scrollTop]);
        await section(worldHost).selectOption("mapUnload");
        await source(worldHost).fill("set unload_count to 1");
        await page.locator('label[for="tabSettings"]').click();
        await page.locator("#editorBAStardTheme").selectOption("light");
        await page.locator("#editorBAStardAutocomplete").uncheck();
        assert.equal(await page.locator("#editorBAStardThemePreview")
            .getAttribute("data-theme"), "light");
        await openWorld();
        await section(worldHost).selectOption("mapLoad");
        assert.equal(await source(worldHost).inputValue(), longSource);
        assert.deepEqual(await source(worldHost).evaluate(input => [input.selectionStart, input.selectionEnd, input.scrollTop]), cursor);
        assert.equal(await source(worldHost).evaluate(input => input === window.worldEditorInput &&
            input.closest(".bastard-code-editor") === window.worldEditorRoot), true);
        assert.equal(await worldHost.locator(".bastard-code-editor").getAttribute("data-theme"), "light");
        assert.equal(await page.locator("#editorBAStardAutocomplete")
            .isChecked(), false);
        assert.equal(await page.evaluate(() =>
            [...BAStardCodeEditor.activeEditors].every(editor =>
                editor.root.dataset.theme === "light")), true);
        assert.equal(await page.evaluate(() => localStorage.getItem(
            "tardquest.editor.bastard.theme")), "light");
        assert.equal(await page.evaluate(() => localStorage.getItem(
            "tardquest.editor.bastard.autocomplete")), "false");
        await section(worldHost).selectOption("common");
        assert.equal(await source(worldHost).inputValue(), "function shared return 1 end");
        assert.equal(await page.locator("#worldSource_mapUnload").inputValue(), "set unload_count to 1");
        const before = await page.evaluate(() => {
            Editor.markWorldSaved();
            window.sectionWriteCount = 0;
            window.originalSectionWriter = World.setObjectScripts;
            World.setObjectScripts = function(...args) {
                window.sectionWriteCount++;
                return window.originalSectionWriter.apply(this, args);
            };
            return Editor.getWorldSignature();
        });
        for (const name of ["mapLoad", "mapUnload", "savePlan", "common"]) {
            await section(worldHost).selectOption(name);
        }
        assert.deepEqual(await page.evaluate(expected => [window.sectionWriteCount,
            Editor.getWorldSignature() === expected, Editor.hasUnsavedWorldChanges()], before), [0, true, false]);
        await page.evaluate(() => { World.setObjectScripts = window.originalSectionWriter; });
        // A section switch reads the latest owner, not the original source copy.
        await page.evaluate(() => {
            const scripts = ObjectScripts.fromData(World.scripts);
            scripts.events.mapUnload = { source: "set external_edit to true" };
            World.setObjectScripts(World, scripts);
        });
        await section(worldHost).selectOption("mapUnload");
        assert.equal(await source(worldHost).inputValue(), "set external_edit to true");
    });

    await context.test("inactive problems select the correct event and exact range", async () => {
        await section(worldHost).selectOption("mapLoad");
        await source(worldHost).fill("set amount = 1");
        await section(worldHost).selectOption("common");
        assert.match(await section(worldHost).locator('option[value="mapLoad"]').innerText(), /1 problem\)/);
        assert.match(await worldHost.locator(".bce-section-status").innerText(), /all sections \(1\).*Current section: 0 errors/);
        await worldHost.getByRole("button", { name: /^Go to Map Load:/ }).click();
        assert.equal(await section(worldHost).inputValue(), "mapLoad");
        assert.equal(await source(worldHost).evaluate(input => input.value.slice(input.selectionStart, input.selectionEnd)), "=");
        await source(worldHost).fill("set amount to 1");
        assert.match(await worldHost.locator(".bce-section-status").innerText(), /all sections \(0\)/);
        const data = await page.evaluate(() => World.toData());
        assert.equal(data.scripts.common.source, "function shared return 1 end");
        assert.equal(data.scripts.events.mapLoad.source, "set amount to 1");
        assert.equal(data.scripts.events.mapUnload.source, "set external_edit to true");
    });

    await context.test("Save Plan purity errors route to Save Plan from every Problems entry point", async () => {
        await openWorld();
        await section(worldHost).selectOption("savePlan");
        try {
            await source(worldHost).fill("set a to 234");
            const expected = "Save Plan must not change state or perform actions.";
            assert.match(await section(worldHost).locator('option[value="savePlan"]').innerText(), /1 problem\)/);
            assert.equal(await section(worldHost).locator('option[value="common"]').evaluate(option => option.textContent), "• Common functions");
            assert.match(await worldHost.locator(".bce-diagnostics").innerText(), new RegExp(expected));
            await worldHost.locator(".bce-diagnostic").click();
            assert.equal(await source(worldHost).evaluate(input =>
                input.value.slice(input.selectionStart, input.selectionEnd)), "set");
            await section(worldHost).selectOption("common");
            await worldHost.getByRole("button", { name: /^Go to Save Plan:/ }).click();
            assert.equal(await section(worldHost).inputValue(), "savePlan");
            assert.equal(await source(worldHost).evaluate(input =>
                document.activeElement === input && input.id === "worldSource_savePlan"), true);
            await page.evaluate(() => {
                Editor.selectWorldTab("overview");
                Editor.updateInformationArchitecture(true);
            });
            await page.locator("#worldProblemsList .problem-button").filter({ hasText: expected }).first().click();
            assert.equal(await section(worldHost).inputValue(), "savePlan");
            assert.equal(await source(worldHost).evaluate(input =>
                input.value.slice(input.selectionStart, input.selectionEnd)), "set");
        } finally {
            await openWorld();
            await section(worldHost).selectOption("savePlan");
            await source(worldHost).fill("return true");
        }
    });

    await context.test("all sections report their errors together, including the current section", async () => {
        await openWorld();
        await page.evaluate(() => { window.beforeMultipleErrors = structuredClone(World.scripts); });
        try {
            for (const [name, text] of [["mapLoad", "set load = 1"],
                ["mapUnload", "set unload = 2"], ["savePlan", "set a to 234"]]) {
                await section(worldHost).selectOption(name);
                await source(worldHost).fill(text);
            }
            for (const name of ["mapLoad", "mapUnload", "savePlan"]) {
                assert.match(await section(worldHost).locator(`option[value="${name}"]`).innerText(), /1 problem\)/);
            }
            assert.match(await worldHost.locator(".bce-section-status").innerText(), /all sections \(3\).*Current section: 1 errors/);
            assert.match(await worldHost.locator(".bce-diagnostics").innerText(), /Save Plan must not change state/);
            await worldHost.getByRole("button", { name: /^Go to Map Unload:/ }).click();
            assert.equal(await section(worldHost).inputValue(), "mapUnload");
            assert.equal(await source(worldHost).evaluate(input =>
                input.value.slice(input.selectionStart, input.selectionEnd)), "=");
            await worldHost.getByRole("button", { name: /^Go to Map Load:/ }).click();
            assert.equal(await section(worldHost).inputValue(), "mapLoad");
            await source(worldHost).fill("set load to 1");
            assert.match(await worldHost.locator(".bce-section-status").innerText(), /all sections \(2\).*Current section: 0 errors/);
            assert.equal(await section(worldHost).locator('option[value="mapLoad"]').evaluate(option => option.textContent), "• Map Load");

            await section(worldHost).selectOption("common");
            await source(worldHost).fill("function shared return + end");
            assert.match(await worldHost.locator(".bce-section-status").innerText(), /all sections \(3\)/);
            for (const name of ["common", "mapUnload", "savePlan"]) {
                assert.match(await section(worldHost).locator(`option[value="${name}"]`).innerText(), /1 problem\)/);
            }
            await worldHost.getByRole("button", { name: /^Go to Save Plan:/ }).click();
            assert.equal(await source(worldHost).evaluate(input =>
                input.value.slice(input.selectionStart, input.selectionEnd)), "set");
            await source(worldHost).fill("return true");
            assert.match(await worldHost.locator(".bce-section-status").innerText(), /all sections \(2\).*Current section: 0 errors/);
            await worldHost.getByRole("button", { name: /^Go to Map Unload:/ }).click();
            await source(worldHost).fill("set unload to 2");
            assert.match(await worldHost.locator(".bce-section-status").innerText(), /all sections \(1\).*Current section: 0 errors/);
            await worldHost.getByRole("button", { name: /^Go to Common functions:/ }).click();
            assert.equal(await section(worldHost).inputValue(), "common");
        } finally {
            await page.evaluate(() => {
                World.setObjectScripts(World, window.beforeMultipleErrors);
                const input = document.querySelector("#worldScriptEditors .bce-input");
                BAStardScriptSectionWorkspace.bindings.get(input).refresh();
                Editor.facetScriptDiagnostics.world();
            });
        }
    });

    await context.test("Map owners remain independent and retired editor listeners cannot write", async () => {
        await page.evaluate(() => {
            const map = Editor.getCurrentMap();
            window.firstWorkspaceMap = map.id;
            window.secondWorkspaceMap = World.createMap(map.regionId, "Second script owner", 9, 9).id;
            Editor.openEditorDestination("tabMap");
            Editor.selectMapSidebarTab("scripts");
        });
        assert.equal(await mapHost.locator(".bastard-code-editor").count(), 1);
        assert.equal(await mapHost.getByRole("heading", { name: "BAStard scripts", exact: true }).count(), 1);
        assert.equal(await page.locator(".map-scripts-heading, #mapScriptsOwner").count(), 0);
        assert.doesNotMatch(await page.locator('[data-map-sidebar-panel="scripts"]').innerText(), /BAStard map scripts|Editing scripts for/);
        assert.equal(await mapHost.locator("h3").first().evaluate(h => getComputedStyle(h).marginTop), "0px");
        assert.match(await mapHost.locator(".entity-script-editor > p").first().innerText(), /enters or leaves a map/);
        await mapHost.screenshot({ path: "/tmp/tardquest-map-scripts-cleanup.png" });
        assert.equal(await section(mapHost).inputValue(), "common");
        assert.equal(await source(mapHost).inputValue(), "");
        await section(mapHost).selectOption("mapLoad");
        await source(mapHost).fill("set map_only to 2");
        await source(mapHost).evaluate(input => { window.retiredMapInput = input; });
        await page.evaluate(() => Editor.selectMap(window.secondWorkspaceMap));
        assert.equal(await section(mapHost).inputValue(), "common");
        assert.equal(await source(mapHost).inputValue(), "");
        await page.evaluate(() => {
            window.retiredMapInput.value = "set leaked to true";
            window.retiredMapInput.dispatchEvent(new Event("input"));
        });
        assert.equal(await page.evaluate(() => World.getMap(window.firstWorkspaceMap).scripts.events.mapLoad.source), "set map_only to 2");
        assert.equal(await page.evaluate(() => World.getMap(window.secondWorkspaceMap).scripts.common.source), "");
        await page.evaluate(() => Editor.selectMap(window.firstWorkspaceMap));
        await section(mapHost).selectOption("mapLoad");
        assert.equal(await source(mapHost).inputValue(), "set map_only to 2");
    });

    await context.test("every definition owner has one direct workspace and separate event storage", async () => {
        const host = page.locator("#definitionEditor");
        for (const type of ["entity", "partyMember", "item", "weapon", "armor", "ring", "move", "statusEffect"]) {
            await page.evaluate(type => {
                Editor.openEditorDestination("tabDefinitions");
                Editor.selectDefinitionType(type);
                const definition = Editor.createNewDefinition(type);
                window.workspaceDefinitionIds ??= {};
                window.workspaceDefinitionIds[type] = definition.id;
            }, type);
            assert.equal(await host.locator(".bastard-code-editor").count(), 1, type);
            assert.equal(await source(host).isVisible(), true, type);
            assert.equal(await source(host).evaluate(input => input.closest("details") === null), true, type);
            assert.equal(await section(host).inputValue(), "common");
            await source(host).fill(`function ${type}_value return 1 end`);
            const event = await section(host).locator("option").nth(1).getAttribute("value");
            await section(host).selectOption(event);
            await source(host).fill(`# ${type} event`);
            await section(host).selectOption("common");
            assert.equal(await source(host).inputValue(), `function ${type}_value return 1 end`);
            await section(host).selectOption(event);
            assert.equal(await source(host).inputValue(), `# ${type} event`);
            assert.equal(await section(host).locator("optgroup").getAttribute(
                "label"), "Events");
            assert.equal(await section(host).locator(`option[value="${event}"]`)
                .evaluate(option => option.textContent.startsWith("• ")),
            true);
            assert.equal(await source(host).evaluate(input => BAStardCodeEditor.instances.get(input)
                .options.getEditorContext().ownerType), type);
        }
    });

    await context.test("placed entities reset owner state and retain inactive sources", async () => {
        await page.evaluate(() => {
            const map = Editor.getCurrentMap();
            map.addEntityPlacement(window.workspaceDefinitionIds.entity, 2, 2, { id: "workspace_a" });
            map.addEntityPlacement(window.workspaceDefinitionIds.entity, 3, 2, { id: "workspace_b" });
            Editor.openEditorDestination("tabMap");
            Editor.selectMapSidebarTab("edit");
            Editor.setMapEditingLayer("entities");
            Editor.setMapEditingTool("select");
            Editor.selectMapCell(2, 2);
        });
        const host = page.locator('#mapEntityInspector > .entity-script-editor');
        assert.equal(await host.locator(".bastard-code-editor").count(), 1);
        await section(host).selectOption("act");
        await source(host).fill("set placement_only to true");
        await section(host).selectOption("mapLoad");
        await source(host).fill("# placement load");
        await page.evaluate(() => Editor.selectMapCell(3, 2));
        assert.equal(await section(host).inputValue(), "common");
        assert.equal(await source(host).inputValue(), "");
        await page.evaluate(() => Editor.selectMapCell(2, 2));
        await section(host).selectOption("act");
        assert.equal(await source(host).inputValue(), "set placement_only to true");
        await section(host).selectOption("mapLoad");
        assert.equal(await source(host).inputValue(), "# placement load");
    });

    await context.test("toolbar and source fit desktop and laptop widths", async () => {
        for (const size of [{ width: 1440, height: 1000 }, { width: 1024, height: 768 }]) {
            await page.setViewportSize(size);
            await page.evaluate(() => Editor.selectMapSidebarTab("scripts"));
            assert.equal(await mapHost.locator(".bastard-script-workspace").evaluate(root =>
                root.scrollWidth <= root.clientWidth), true);
            assert.ok((await section(mapHost).boundingBox()).width >= 190);
            await mapHost.screenshot({ path: `/tmp/phase-d-map-scripts-${size.width}.png` });
        }
        await page.evaluate(() => document.getElementById("editorLayout")
            .style.setProperty("--right-pane-width", "18rem"));
        assert.equal(await mapHost.locator(".bastard-script-workspace").evaluate(root =>
            root.scrollWidth <= root.clientWidth), true);
        assert.ok((await section(mapHost).boundingBox()).width >= 150);
        await page.evaluate(() => document.getElementById("editorLayout")
            .style.removeProperty("--right-pane-width"));
        await openWorld();
        await worldHost.screenshot({ path: "/tmp/phase-d-world-scripts.png" });
    });
    assert.deepEqual(errors, []);
});
