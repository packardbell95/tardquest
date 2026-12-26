"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("editor information architecture supports core authoring navigation", {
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
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() =>
        Editor.informationArchitecture.initialized &&
        document.getElementById("worldOverviewName").textContent.length
    );

    await context.test("major areas and World overview are clear", async () => {
        assert.equal(await page.evaluate(() =>
            Editor.hasUnsavedWorldChanges()
        ), false);
        assert.equal(await page.locator("#worldSaveState").count(), 0);
        assert.deepEqual(await page.locator(
            "#editorStatusSaveState"
        ).allTextContents(), ["No changes"]);
        assert.equal(await page.locator("#editorStatusSaveState")
            .getAttribute("data-dirty"), null);
        assert.equal(await page.evaluate(() => {
            const event = new Event("beforeunload", { cancelable: true });
            window.dispatchEvent(event);
            return event.defaultPrevented;
        }), false);
        assert.deepEqual(await page.evaluate(() => {
            let confirmations = 0;
            const confirm = window.confirm;
            window.confirm = () => { confirmations += 1; return false; };
            const allowed = Editor.confirmDiscardUnsavedWorld();
            window.confirm = confirm;
            return { allowed, confirmations };
        }), { allowed: true, confirmations: 0 });
        assert.deepEqual(await page.locator("header nav .tab").evaluateAll(
            labels => labels.map(label => label.textContent.trim()
                .replace(/^\S+\s+/, ""))
        ), ["World", "Assets", "Definitions", "Maps", "Test", "Settings"]);
        assert.deepEqual(await page.locator(
            ".world-workspace-tabs [data-world-tab]"
        ).evaluateAll(tabs => tabs.map(tab => tab.textContent.trim())),
        ["Overview", "Configuration", "Scripts"]);
        assert.equal(await page.locator(
            '.world-workspace-tabs [aria-current="page"]'
        ).getAttribute("data-world-tab"), "overview");
        assert.equal(await page.locator(
            ".section-subnav [aria-selected]"
        ).count(), 0);
        assert.equal(await page.locator(
            ".world-workspace-panel:not([hidden])"
        ).count(), 1);
        assert.equal(await page.locator("#worldOverviewName")
            .innerText(), await page.evaluate(() => World.name));
        assert.equal(await page.locator("#worldName").isVisible(), false);
        assert.equal(await page.locator("#newWorldFile").isVisible(), true);
        assert.equal(await page.locator("#worldProblems").isVisible(), true);
        assert.match(await page.locator("#worldResourcesTab").innerText(),
            /MiB/);
    });

    await context.test("footer save actions match World file controls",
        async () => {
            const $footer = page.locator("#editorStatus");
            const $status = page.locator("#editorStatusSaveState");
            const $actions = page.locator(".editor-status-save-actions");
            const $save = page.locator("#editorStatusSaveWorld");
            const $saveAs = page.locator("#editorStatusSaveWorldAs");

            await page.mouse.move(1, 1);
            assert.equal(await $status.isVisible(), true);
            assert.equal(await $actions.isVisible(), false);
            await $footer.hover();
            assert.equal(await $status.isVisible(), false);
            assert.equal(await $actions.isVisible(), true);

            await page.evaluate(() => {
                window.footerSaveCalls = [];
                window.originalFooterSave = Editor.saveWorldFile;
                Editor.saveWorldFile = async (saveAs = false) => {
                    window.footerSaveCalls.push(Boolean(saveAs));
                    return true;
                };
            });
            try {
                await $save.click();
                await $saveAs.click();
                await page.locator("#saveWorldFile").click();
                await page.locator("#saveWorldFileAs").click();
                assert.deepEqual(await page.evaluate(() =>
                    window.footerSaveCalls
                ), [false, true, false, true]);

                await page.evaluate(() => Editor.setWorldFileBusy(true));
                assert.equal(await $save.isDisabled(), true);
                assert.equal(await $saveAs.isDisabled(), true);
                assert.equal(await page.locator("#saveWorldFile")
                    .isDisabled(), true);
            } finally {
                await page.evaluate(() => {
                    Editor.saveWorldFile = window.originalFooterSave;
                    delete window.originalFooterSave;
                    delete window.footerSaveCalls;
                    Editor.setWorldFileBusy(false);
                });
            }

            await page.mouse.move(1, 1);
            await page.locator("#editorStatusSave").focus();
            assert.equal(await $actions.isVisible(), true);
            await page.evaluate(() => document.activeElement.blur());
            assert.equal(await $status.isVisible(), true);
            assert.equal(await $actions.isVisible(), false);
        });

    await context.test("World tabs and structured metadata remain editor-safe",
        async () => {
            const signature = await page.evaluate(() =>
                JSON.stringify(World.toData()));
            const tabs = page.locator(".world-workspace-tabs [data-world-tab]");
            await tabs.getByText("Scripts", { exact: true }).click();
            const source = page.locator("#worldSource_common");
            await source.focus();
            await source.evaluate(input => {
                input.setSelectionRange(0, 0);
                window.worldEditorReference =
                    BAStardCodeEditor.instances.get(input);
            });
            await tabs.getByText("Configuration", { exact: true }).click();
            await tabs.getByText("Overview", { exact: true }).click();
            assert.equal(await page.evaluate(expected =>
                JSON.stringify(World.toData()) === expected, signature), true);
            assert.equal(await source.evaluate(input =>
                BAStardCodeEditor.instances.get(input) ===
                    window.worldEditorReference &&
                input.selectionStart === 0 && input.selectionEnd === 0
            ), true);
            assert.equal(await page.locator(
                "#worldRuntimeResourceControls > *").count(), 0);
            await page.locator("#worldResourcesTab").click();
            await page.waitForFunction(() =>
                document.getElementById("worldRuntimeResourceControls")
                    .childElementCount > 0);
            assert.equal(await page.evaluate(expected =>
                JSON.stringify(World.toData()) === expected, signature), true);
            await page.locator("#worldResourcesTab").click();
            await tabs.getByText("Overview", { exact: true })
                .press("ArrowRight");
            assert.equal(await tabs.getByText("Configuration", { exact: true })
                .getAttribute("aria-current"), "page");
            assert.equal(await tabs.getByText("Overview", { exact: true })
                .getAttribute("aria-current"), null);
            assert.equal(await page.locator("#worldConfiguration").isVisible(), true);
            assert.equal(await page.locator("#worldOverview").isVisible(), false);
            await tabs.getByText("Configuration", { exact: true }).click();

            await page.evaluate(() => {
                World.authors = [{
                    name: "Original",
                    roles: ["art"],
                    contactMethods: [{ type: "email", value: "old@example.test",
                        verified: true }],
                    notes: "Before",
                    extension: { retained: true },
                }];
                World.tags = new Set(["existing"]);
                World.changelog = [{ version: "1", unknown: "kept" }];
                Editor.updateWorldControls();
            });
            await page.locator("#worldName").fill("Follow-up World");
            await page.locator("#worldName").press("Tab");
            await page.locator("#worldDescription").fill("Line one\nLine two");
            await page.locator("[data-author-name]").fill("Updated Author");
            await page.locator("[data-author-roles]").fill("art, code");
            await page.locator("[data-author-roles]").press("Tab");
            await page.locator("[data-author-notes]").fill("After");
            await page.locator("[data-contact-value]").fill("new@example.test");
            assert.deepEqual(await page.evaluate(() => {
                const data = World.toData();
                World.fromData(data);
                Editor.updateWorldControls();
                return {
                    name: World.name,
                    description: World.description,
                    author: World.authors[0],
                    tags: [...World.tags],
                    changelog: World.changelog,
                };
            }), {
                name: "Follow-up World",
                description: "Line one\nLine two",
                author: {
                    name: "Updated Author",
                    roles: ["art", "code"],
                    contactMethods: [{ type: "email", value: "new@example.test",
                        verified: true }],
                    notes: "After",
                    extension: { retained: true },
                },
                tags: ["existing"],
                changelog: [{ version: "1", unknown: "kept" }],
            });
            await tabs.getByText("Overview", { exact: true }).click();
            assert.equal(await page.locator("#worldOverviewName").innerText(),
                "Follow-up World");
            assert.match(await page.locator(
                "#worldOverviewDescription").innerText(), /Line one/);
            assert.match(await page.locator(
                "#worldOverviewAuthors").innerText(), /Updated Author/);
            await page.evaluate(() => Editor.markWorldSaved());
        });

    await context.test("Assets groups images and audio", async () => {
        await page.locator('label[for="tabImages"]').click();
        assert.equal(await page.locator(".images-section").isVisible(), true);
        await page.locator(
            '#assetNavigation [data-editor-tab="tabSounds"]'
        ).click();
        assert.equal(await page.locator(".sounds-section").isVisible(), true);
        await page.locator(
            '#assetNavigation [data-editor-tab="tabImages"]'
        ).click();
        assert.equal(await page.locator(".images-section").isVisible(), true);
        assert.equal(await page.evaluate(() =>
            Editor.hasUnsavedWorldChanges()
        ), false);
    });

    await context.test("World problems card reflects live diagnostics",
        async () => {
            await page.locator('label[for="tabWorld"]').click();
            const card = page.locator(".summary-card", {
                has: page.locator("small", { hasText: "World problems" }),
            });
            assert.equal(await card.locator(".clickable").innerText(), "0");
            assert.equal(await card.evaluate(element =>
                element.classList.contains("has-problems")
            ), false);

            const compileCount = await page.evaluate(() => {
                World.scripts.events.mapLoad = { source: "set broken to (" };
                Editor.facetScriptDiagnostics.world?.();
                const compileScripts = World.compileScripts;
                let count = 0;
                World.compileScripts = function(...args) {
                    ++count;
                    return compileScripts.apply(this, args);
                };
                Editor.updateInformationArchitecture(true);
                World.compileScripts = compileScripts;
                return count;
            });
            assert.equal(compileCount, 1);
            assert.notEqual(await card.locator(".clickable").innerText(), "0");
            assert.equal(await card.evaluate(element =>
                element.classList.contains("has-problems")
            ), true);
            assert.equal(await card.evaluate(element =>
                getComputedStyle(element).backgroundColor
            ), "rgb(160, 0, 0)");
            assert.equal(await card.locator("small").evaluate(element =>
                getComputedStyle(element).color
            ), "rgb(255, 255, 255)");
            assert.equal(await card.locator(".clickable").evaluate(element =>
                getComputedStyle(element).color
            ), "rgb(255, 255, 255)");
            const problems = page.locator("#worldProblems");
            assert.equal(await problems.evaluate(details => details.open), true);
            await problems.evaluate(details => { details.open = false; });
            await page.waitForTimeout(0);
            await page.evaluate(() => Editor.updateInformationArchitecture(true));
            assert.equal(await problems.evaluate(details => details.open), false);
            await card.locator(".clickable").click();
            assert.equal(await problems.evaluate(details => details.open), true);
            await page.locator("#worldProblemsList .problem-button").first()
                .click();
            assert.equal(await page.locator("#worldScripts").isVisible(), true);
            assert.equal(await page.locator("#worldSource_mapLoad").isVisible(), true);
            await page.waitForFunction(() =>
                document.activeElement?.id === "worldSource_mapLoad");
            await page.locator("[data-world-tab=overview]").click();

            await page.evaluate(() => {
                delete World.scripts.events.mapLoad;
                Editor.updateInformationArchitecture(true);
            });
            assert.equal(await card.locator(".clickable").innerText(), "0");
            assert.equal(await card.evaluate(element =>
                element.classList.contains("has-problems")
            ), false);
            assert.equal(await page.evaluate(() =>
                Editor.hasUnsavedWorldChanges()
            ), false);
        });

    await context.test("Maps sidebar workspaces preserve editor-only state",
        async () => {
            const signature = await page.evaluate(() =>
                JSON.stringify(World.toData())
            );
            await page.locator('label[for="tabMap"]').click();
            const tabs = page.getByRole("tab");
            assert.deepEqual(await tabs.allTextContents(),
                ["Edit", "Manage", "Properties", "Scripts"]);
            assert.equal(await page.getByRole("tab", { name: "Edit" })
                .getAttribute("aria-selected"), "true");
            assert.deepEqual(await page.locator(
                ".map-edit-chunk-heading"
            ).allTextContents(), [
                "Layer", "Tool", "Brush", "Region", "Terrain",
                "Lighting", "Fog", "Particles", "Entities",
            ]);
            assert.equal(await page.locator("#mapContextBreadcrumb").innerText(),
                "Region 1");
            assert.equal(await page.locator("#mapQuickSwitch").inputValue(),
                await page.evaluate(() => Editor.currentMapId));

            for (const name of ["Manage", "Properties", "Scripts", "Edit"]) {
                await page.getByRole("tab", { name }).click();
                assert.equal(await page.locator(
                    `[data-map-sidebar-panel="${name.toLowerCase()}"]`
                ).isVisible(), true);
            }
            await page.getByRole("tab", { name: "Properties" }).click();
            assert.deepEqual(await page.locator(
                "#mapCurrentWidth, #mapCurrentHeight"
            ).allTextContents(), ["30", "11"]);
            await page.locator("#setMapEntrance").click();
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.entrance.isSelecting
            ), true);
            assert.match(await page.locator("#mapInteractionMode").innerText(),
                /Entrance placement active/);
            await page.keyboard.press("Escape");
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.entrance.isSelecting
            ), false);
            assert.equal(await page.locator("#mapInteractionMode").innerText(),
                "");
            await page.locator("#setMapEntrance").click();
            await page.locator("#setMapEntrance").click();
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.entrance.isSelecting
            ), false);
            assert.equal(await page.locator("#mapInteractionMode").innerText(),
                "");
            const entrance = await page.evaluate(() =>
                Editor.getCurrentMap().getEntrance());
            await page.locator("#setMapEntrance").click();
            await page.locator(
                `#map .cell[data-x="${entrance.x}"]` +
                `[data-y="${entrance.y}"]`
            ).click();
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.entrance.isSelecting
            ), false);
            assert.equal(await page.locator("#mapInteractionMode").innerText(),
                "");
            await page.locator("#setMapEntrance").click();
            await page.locator('label[for="tabWorld"]').click();
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.entrance.isSelecting
            ), false);
            assert.equal(await page.locator("#mapInteractionMode").innerText(),
                "");
            await page.locator('label[for="tabMap"]').click();
            await page.getByRole("tab", { name: "Properties" }).click();
            await page.locator("#setMapEntrance").click();
            await page.getByRole("tab", { name: "Edit" }).click();
            assert.equal(await page.evaluate(() =>
                Editor.mapEditing.entrance.isSelecting
            ), false);
            assert.equal(await page.locator("#mapInteractionMode").innerText(),
                "");
            await page.getByRole("tab", { name: "Edit" }).press("ArrowRight");
            assert.equal(await page.getByRole("tab", { name: "Manage" })
                .getAttribute("aria-selected"), "true");
            await page.locator('label[for="tabWorld"]').click();
            await page.locator('label[for="tabMap"]').click();
            assert.equal(await page.getByRole("tab", { name: "Manage" })
                .getAttribute("aria-selected"), "true");
            assert.equal(await page.evaluate(expected =>
                JSON.stringify(World.toData()) === expected &&
                ! Editor.hasUnsavedWorldChanges(), signature
            ), true);
            await page.getByRole("tab", { name: "Edit" }).click();
        });

    await context.test("Definitions group leaves and create inline",
        async () => {
        await page.locator('label[for="tabDefinitions"]').click();
        assert.deepEqual(await page.locator(
            ".definition-subnav [data-definition-group-button]"
        ).evaluateAll(buttons => buttons.map(button =>
            button.textContent.trim()
        )), ["Entities & Parties", "Abilities & Effects", "Inventory", "Vocabulary"]);
        assert.equal(await page.locator("#definitionGroupHeading").innerText(),
            "Map Entities");
        assert.equal(await page.locator("#definitionSectionBreadcrumb").textContent(),
            "Definitions > Entities & Parties");

        await page.locator(
            'input[name="definition-type"][value="partyMember"]'
        ).check({ force: true });
        await page.locator(
            '[data-definition-group-button="inventory"]'
        ).click();
        assert.equal(await page.locator("#definitionGroupHeading").innerText(),
            "Items");
        assert.equal(await page.locator("#definitionSectionBreadcrumb").textContent(),
            "Definitions > Inventory");
        await page.locator(
            'input[name="definition-type"][value="armor"]'
        ).check({ force: true });
        await page.locator(
            '[data-definition-group-button="entities"]'
        ).click();
        assert.equal(await page.locator(
            'input[name="definition-type"][value="partyMember"]'
        ).isChecked(), true);
        await page.locator(
            '[data-definition-group-button="inventory"]'
        ).click();
        assert.equal(await page.locator(
            'input[name="definition-type"][value="armor"]'
        ).isChecked(), true);

        await page.locator(
            '[data-definition-group-button="entities"]'
        ).click();
        await page.locator(
            'input[name="definition-type"][value="entity"]'
        ).check({ force: true });
        await page.locator("#newDefinition").click();
        const entityId = await page.locator("#definitionList").inputValue();
        assert.equal(await page.locator(
            "#definitionEditor [data-definition-primary-field]"
        ).evaluate(element => element === document.activeElement), true);
        await page.locator("#duplicateDefinition").click();
        assert.notEqual(await page.locator("#definitionList").inputValue(),
            entityId);

        await page.locator(
            '[data-definition-group-button="vocabulary"]'
        ).click();
        await page.locator(
            'input[name="definition-type"][value="vocabularyQuality"]'
        ).check({ force: true });
        await page.locator("#newDefinition").click();
        assert.deepEqual(await page.locator(
            ".definition-identity label"
        ).allTextContents(), ["Name"]);
        const qualityId = await page.locator("#definitionList").inputValue();
        await page.evaluate(id => {
            World.setUtteranceDefinition({ id: "quality_test_utterance",
                displayText: "TEST", qualities: { [id]: 0.6 } });
            World.setPartyMemberDefinition({
                id: "quality_test_member",
                name: "Test Member",
                persuasion: { disposition: { [id]: -0.4 } },
            });
        }, qualityId);
        const $qualityName = page.locator(
            ".definition-identity [data-definition-primary-field]"
        );
        await $qualityName.fill("Comfort");
        await $qualityName.press("Tab");
        assert.deepEqual(await page.evaluate(() => ({
            utterance: World.getUtteranceDefinition("quality_test_utterance")
                .qualities.Comfort,
            member: World.getPartyMemberDefinition("quality_test_member")
                .persuasion.disposition.Comfort,
        })), { utterance: 0.6, member: -0.4 });

        await page.locator(
            'input[name="definition-type"][value="utterance"]'
        ).check({ force: true });
        await page.locator("#newDefinition").click();
        assert.equal(await page.locator(
            ".definition-identity input"
        ).count(), 2);
        const utteranceId = await page.locator(".definition-identity")
            .getByLabel("ID", { exact: true }).inputValue();
        const $displayText = page.locator(
            "#definitionEditor [data-definition-primary-field]"
        );
        await $displayText.fill("Changed display text");
        await $displayText.press("Tab");
        assert.equal(await page.locator(".definition-identity")
            .getByLabel("ID", { exact: true }).inputValue(), utteranceId);
        assert.equal(await page.locator("#definitionDialog").count(), 0);
        });

    await context.test("World appearance uses compact independent fields and one color swatch", async appearanceTest => {
        const original = await page.evaluate(() => ({ world: structuredClone(World.minimap), map: structuredClone(Editor.getCurrentMap().minimap) }));
        appearanceTest.after(async () => {
            await page.evaluate(original => {
                World.minimap = MinimapConfiguration.normalize(original.world);
                Editor.getCurrentMap().minimap = MinimapConfiguration.normalize(original.map, { sparse: true });
                Editor.renderWorldMinimapControls(); Editor.renderMapMinimapControls();
                document.getElementById("worldMinimapControls").style.removeProperty("width");
            }, original);
            await page.setViewportSize({ width: 1440, height: 1000 });
        });
        await page.locator('label[for="tabWorld"]').click();
        await page.locator("[data-world-tab=configuration]").click();
        await page.locator("#worldMinimapControls").evaluate(host => host.closest("details").open = true);
        const host = page.locator("#worldMinimapControls");
        assert.equal(await host.locator(".editor-color-swatch").count(), 0);
        assert.equal(await host.locator(".editor-form-row").count(), await page.evaluate(() => Editor.minimapControlFields.length));
        assert.equal(await host.locator(".minimap-color-control").evaluateAll(controls => controls.every(control =>
            control.querySelectorAll('input[type="color"]').length === 1 && control.querySelectorAll('input[type="text"]').length === 1)), true);
        assert.deepEqual(await host.locator(".world-minimap-terrain thead th").allTextContents(), ["", "Character", "Color", "Background"]);
        assert.deepEqual(await host.locator(".world-minimap-terrain tbody th").allTextContents(), ["Wall", "Floor"]);
        for (const size of [{ width: 1440, height: 1000 }, { width: 1024, height: 768 }]) {
            await page.setViewportSize(size);
            const alignment = await host.evaluate(host => {
                const wall = host.querySelector("#worldMinimapAppearanceWallCharacter").getBoundingClientRect();
                const floor = host.querySelector("#worldMinimapAppearanceFloorCharacter").getBoundingClientRect();
                const colors = ["Wall", "Floor"].map(kind => host.querySelector(`#worldMinimapAppearance${kind}Foreground`).getBoundingClientRect());
                return { compact: wall.width < 90 && [...host.querySelectorAll('.minimap-color-control input[type="text"]')].every(input => input.getBoundingClientRect().width < 160),
                    aligned: Math.abs(wall.x - floor.x) < 1 && Math.abs(colors[0].x - colors[1].x) < 1,
                    labels: [...host.querySelectorAll(".world-minimap-terrain input[type=color], .world-minimap-terrain input[data-minimap-field-type=character]")].every(input => input.labels.length === 1),
                    fits: host.scrollWidth <= host.clientWidth };
            });
            assert.deepEqual(alignment, { compact: true, aligned: true, labels: true, fits: true });
        }
        for (const [id, value] of [["worldMinimapAppearanceWallCharacter", "▓"], ["worldMinimapAppearanceFloorCharacter", "🟢"]]) {
            await page.locator(`#${id}`).fill(value); await page.locator(`#${id}`).press("Tab");
        }
        for (const [kind, property, value] of [["Wall", "Foreground", "#123456"], ["Wall", "Background", "rgba(10, 20, 30, 0.5)"],
            ["Floor", "Foreground", "rebeccapurple"], ["Floor", "Background", "#abcdef"]]) {
            const color = page.locator(`#worldMinimapAppearance${kind}${property}`).locator("..");
            await color.locator('input[type="text"]').fill(value);
            await color.locator('input[type="text"]').press("Tab");
            assert.equal(await color.locator('input[type="text"]').inputValue(), value);
        }
        assert.deepEqual(await page.evaluate(() => [World.minimap.appearance.wall, World.minimap.appearance.floor]
            .map(({ character, foreground, background }) => ({ character, foreground, background }))), [
            { character: "▓", foreground: "#123456", background: "rgba(10, 20, 30, 0.5)" },
            { character: "🟢", foreground: "rebeccapurple", background: "#abcdef" },
        ]);
        await page.locator("#worldMinimapAppearanceFloorForeground").evaluate(picker => {
            picker.value = "#778899"; picker.dispatchEvent(new Event("input", { bubbles: true }));
            picker.dispatchEvent(new Event("change", { bubbles: true }));
        });
        assert.equal(await host.getByLabel("Floor color color value").inputValue(), "#778899");
        assert.equal(await page.evaluate(() => World.minimap.appearance.floor.foreground), "#778899");
        await host.getByRole("button", { name: "Clear Floor background", exact: true }).click();
        assert.equal(await page.evaluate(() => World.minimap.appearance.floor.background), null);
        await page.locator("#worldMinimapAppearancePlayerScale").fill("0.75");
        await page.locator("#worldMinimapAppearancePlayerScale").press("Tab");
        assert.equal(await page.evaluate(() => World.minimap.appearance.player.scale), 0.75);
        assert.equal(await page.evaluate(async () => {
            const opened = await TardQuestWorldPackage.open(await TardQuestWorldPackage.create(Editor.getAuthoredWorldData()));
            const appearance = opened.worldData.minimap.appearance; opened.assetStore.close();
            return appearance.wall.background === "rgba(10, 20, 30, 0.5)" && appearance.floor.background === null && appearance.floor.character === "🟢";
        }), true);
        await host.locator(".world-minimap-terrain").screenshot({ path: `/tmp/tardquest-world-appearance-${browserType.name()}-laptop.png` });
        for (const width of ["34rem", "20rem"]) {
            await host.evaluate((host, width) => host.style.width = width, width);
            assert.equal(await host.evaluate(host => host.scrollWidth <= host.clientWidth &&
                host.querySelector(".world-minimap-terrain").scrollWidth <= host.querySelector(".world-minimap-terrain").clientWidth), true);
            assert.equal(await host.locator('label[for="worldMinimapAppearanceWallCharacter"]').isVisible(), true);
        }
        const character = page.locator("#worldMinimapAppearanceWallCharacter");
        await host.locator('label[for="worldMinimapAppearanceWallCharacter"]').click();
        assert.equal(await character.evaluate(input => document.activeElement === input), true);
        const valueRow = character.locator("..");
        await valueRow.scrollIntoViewIfNeeded();
        const whitespace = await valueRow.boundingBox();
        const signature = await page.evaluate(() => Editor.getWorldSignature());
        await page.mouse.click(whitespace.x + whitespace.width - 2, whitespace.y + whitespace.height / 2);
        assert.equal(await character.evaluate(input => document.activeElement === input), false);
        assert.equal(await page.evaluate(() => Editor.getWorldSignature()), signature);
        await host.locator(".world-minimap-terrain").screenshot({ path: `/tmp/tardquest-world-appearance-${browserType.name()}-narrow.png` });
    });

    await context.test("editor cleanup controls preserve authored state",
        async () => {
            await page.locator('label[for="tabTest"]').click();
            await page.evaluate(() => Editor.appendScriptPreviewOutput("Test"));
            await page.locator("#clearScriptPreviewOutput").click();
            assert.equal(await page.locator("#scriptPreviewOutput").innerText(),
                "");

            await page.locator('label[for="tabWorld"]').click();
            await page.locator("[data-world-tab=configuration]").click();
            const $color = page.locator(
                '#worldMinimapControls [data-minimap-color-control]'
            ).first();
            assert.equal(await $color.locator('input[type="color"]').count(), 1);
            const $text = $color.locator('input[type="text"]');
            await $text.fill("#123456");
            await $text.press("Tab");
            assert.equal(await $color.locator('input[type="color"]')
                .inputValue(), "#123456");
            assert.equal(await page.evaluate(() =>
                World.minimap.appearance.void.background
            ), "#123456");

            await $color.getByRole("button", { name: /Clear/ }).click();
            assert.equal(await page.evaluate(() =>
                World.minimap.appearance.void.background
            ), null);

            await page.locator('label[for="tabMap"]').click();
            await page.getByRole("tab", { name: "Properties" }).click();
            await page.locator("#mapMinimapDisclosure").evaluate(details => {
                details.open = true;
            });
            const $mapColor = page.locator(
                '#mapMinimapOverrideControls [data-minimap-color-control]'
            ).first();
            const $overrideRow = $mapColor.locator(
                "xpath=ancestor::div[contains(@class, " +
                "'minimap-override-control')]"
            );
            const $override = $overrideRow.locator('input[type="checkbox"]');
            assert.equal(await $mapColor.locator('input[type="text"]')
                .isDisabled(), true);
            await $override.check({ force: true });
            assert.equal(await page.locator("#mapMinimapOverrideCount")
                .innerText(), "1 customized");
            assert.equal(await page.locator("#mapMinimapDisclosure")
                .evaluate(details => details.open), true);
            const $mapText = $mapColor.locator('input[type="text"]');
            await $mapText.fill("#654321");
            await $mapText.press("Tab");
            assert.equal(await page.evaluate(() =>
                Editor.getCurrentMap().minimap.appearance.void.background
            ), "#654321");
            await $mapText.fill("rgba(20, 40, 60, 0.5)"); await $mapText.press("Tab");
            assert.equal(await page.evaluate(() => Editor.getCurrentMap().minimap.appearance.void.background), "rgba(20, 40, 60, 0.5)");
            await $mapColor.getByRole("button", { name: /Clear/ }).click();
            assert.equal(await page.evaluate(() => Editor.getCurrentMap().minimap.appearance.void.background), null);
            assert.equal(await page.evaluate(() => World.minimap.appearance.void.background), null);
            await $override.uncheck({ force: true });
            assert.equal(await page.evaluate(() =>
                Editor.getCurrentMap().minimap?.appearance?.void?.background
            ), undefined);
            assert.equal(await page.locator("#mapMinimapOverrideCount")
                .innerText(), "0 customized");

            const worldMinimap = await page.evaluate(() =>
                JSON.stringify(World.minimap)
            );
            await page.evaluate(() => {
                Editor.getCurrentMap().minimap =
                    MinimapConfiguration.normalize({ viewport: {
                        widthCells: 7, heightCells: 8,
                    } }, { sparse: true });
                Editor.renderMapMinimapControls();
            });
            assert.equal(await page.locator("#mapMinimapOverrideCount")
                .innerText(), "2 customized");
            page.once("dialog", dialog => dialog.accept());
            await page.locator("#resetMapMinimapOverrides").click();
            assert.deepEqual(await page.evaluate(expected => ({
                count: Editor.countMapMinimapOverrides(),
                worldUnchanged: JSON.stringify(World.minimap) === expected,
            }), worldMinimap), { count: 0, worldUnchanged: true });
            for (const width of ["26rem", "18rem"]) {
                await page.evaluate(width => document.getElementById("editorLayout").style.setProperty("--right-pane-width", width), width);
                assert.equal(await page.locator("#mapMinimapOverrideControls").evaluate(host =>
                    host.scrollWidth <= host.clientWidth && host.closest(".right.pane").scrollWidth <= host.closest(".right.pane").clientWidth), true);
            }
            await page.locator("#mapMinimapOverrideControls").screenshot({ path: `/tmp/tardquest-map-minimap-${browserType.name()}-narrow.png` });
            await page.evaluate(() => document.getElementById("editorLayout").style.removeProperty("--right-pane-width"));

            await page.evaluate(() => {
                Editor.mapSelection = { x: 1, y: 1 };
                const cell = Editor.getCurrentMap().getCell(1, 1);
                cell.ambientLight = { r: 0.25, g: 0.5, b: 0.75 };
                cell.fogColor = { r: 1, g: 0, b: 0 };
                cell.fogDensity = 0.5;
                Editor.updateMapCellInspector();
            });
            await page.getByRole("tab", { name: "Edit" }).click();
            assert.equal(await page.locator("#mapCellAmbientLightSwatch")
                .evaluate(element => getComputedStyle(element).backgroundColor),
            "rgb(64, 128, 191)");
            assert.equal(await page.locator("#mapCellFogSwatch > span")
                .evaluate(element => getComputedStyle(element).backgroundColor),
            "rgba(255, 0, 0, 0.5)");
        });

    await context.test("map browser filters without changing World data",
        async () => {
            await page.locator('label[for="tabMap"]').click();
            await page.getByRole("tab", { name: "Manage" }).click();
            assert.equal(await page.locator("#mapContextBreadcrumb").innerText(),
                "Region 1");
            const before = await page.evaluate(() => World.maps.length);
            await page.locator("#mapBrowserSearch").fill("no such map");
            assert.equal(await page.locator("#mapBrowserEmpty").isVisible(), true);
            assert.equal(await page.evaluate(() => World.maps.length), before);
            await page.locator("#mapBrowserSearch").fill("");
            assert.equal(await page.locator("#mapBrowserList").isVisible(), true);
        });

    await context.test("World workspace remains usable at a narrow viewport",
        async () => {
            await page.setViewportSize({ width: 700, height: 900 });
            await page.locator('label[for="tabWorld"]').click();
            await page.locator("[data-world-tab=configuration]").click();
            const sizes = await page.evaluate(() => ({
                tabHeights: [...document.querySelectorAll("[data-world-tab]")]
                    .map(tab => tab.getBoundingClientRect().height),
                activePanels: [...document.querySelectorAll(
                    ".world-workspace-panel"
                )].filter(panel => ! panel.hidden).length,
                configurationWidth: document.getElementById(
                    "worldConfiguration").getBoundingClientRect().width,
                workspaceWidth: document.querySelector(
                    ".world-workspace").getBoundingClientRect().width,
            }));
            assert.ok(sizes.tabHeights.every(height => height >= 40));
            assert.equal(sizes.activePanels, 1);
            assert.ok(sizes.configurationWidth <= sizes.workspaceWidth);
            await page.setViewportSize({ width: 1440, height: 1000 });
        });

    await context.test("saved state follows authored data, not navigation",
        async () => {
            await page.evaluate(() => {
                Editor.worldFileEditing.filename = "ia-test.tqworld";
                Editor.markWorldSaved();
            });
            assert.equal(await page.locator("#editorStatusSaveState").innerText(),
                "Saved");
            const originalName = await page.locator("#worldName").inputValue();
            await page.locator('label[for="tabWorld"]').click();
            await page.locator("[data-world-tab=overview]").click();
            assert.equal(await page.locator("#editorStatusSaveState").innerText(),
                "Saved");
            await page.locator("#worldName").fill(`${originalName} edited`);
            await page.locator("#worldName").press("Tab");
            await page.waitForFunction(() => Editor.hasUnsavedWorldChanges());
            assert.equal(await page.locator("#editorStatusSaveState").innerText(),
                "Unsaved changes");
            assert.equal(await page.evaluate(() => {
                const event = new Event("beforeunload", { cancelable: true });
                window.dispatchEvent(event);
                return event.defaultPrevented;
            }), true);
            assert.deepEqual(await page.evaluate(() => {
                let confirmations = 0;
                const confirm = window.confirm;
                window.confirm = () => { confirmations += 1; return false; };
                const allowed = Editor.confirmDiscardUnsavedWorld();
                window.confirm = confirm;
                return { allowed, confirmations };
            }), { allowed: false, confirmations: 1 });

            await page.locator("#worldName").fill(originalName);
            await page.locator("#worldName").press("Tab");
            await page.waitForFunction(() =>
                ! Editor.hasUnsavedWorldChanges()
            );
            assert.equal(await page.locator("#editorStatusSaveState").innerText(),
                "Saved");

            await page.locator("#worldName").fill(`${originalName} edited`);
            await page.locator("#worldName").press("Tab");
            await page.waitForFunction(() => Editor.hasUnsavedWorldChanges());

            await page.evaluate(() => {
                const toData = World.toData;
                World.toData = () => { throw new Error("test failure"); };
                const dirty = Editor.hasUnsavedWorldChanges();
                World.toData = toData;
                return dirty;
            });
            assert.equal(await page.locator("#editorStatusSaveState").innerText(),
                "Unsaved changes");
        });

    if (process.env.TARDQUEST_WORLD_SCREENSHOT) {
        await page.locator('label[for="tabWorld"]').click();
        await page.locator("[data-world-tab=overview]").click();
        await page.locator(".world-workspace").evaluate(workspace => {
            workspace.scrollTop = 0;
        });
        await page.screenshot({
            path: process.env.TARDQUEST_WORLD_SCREENSHOT,
            fullPage: true,
        });
    }

    assert.deepEqual(errors, []);
});
