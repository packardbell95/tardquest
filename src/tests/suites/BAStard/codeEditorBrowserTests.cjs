"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { registry: naturalGrammarRegistry } = require("../../fixtures/naturalSyntaxGrammar.cjs");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("BAStard editors in the actual editor page", {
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
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture?.initialized);
    await page.evaluate(() => {
        World.setEntityDefinition({ id: "guard", name: "Guard" });
        Editor.definitionEditing.type = "entity";
        document.getElementById("tabDefinitions").checked = true;
        Editor.selectDefinition("guard");
    });
    const touch = page.locator("#definitionSource_touch");
    await selectScriptSection(page, touch);
    const touchRoot = page.locator(".bastard-code-editor")
        .filter({ has: touch });
    const initialEditorCount = await page.locator(".bastard-code-editor")
        .count();

    await context.test("multiple instances retain independent source and line numbers",
        async () => {
            await selectScriptSection(page, touch);
            assert.ok(initialEditorCount > 1);
            await touch.fill('# note\nset count to 2\nprint "{{ count }}"');
            assert.equal(await touchRoot.locator(".bce-numbers").textContent(),
                "1\n2\n3");
            assert.equal(await touchRoot.locator(".bce-comment").textContent(),
                "# note");
            assert.equal(await touchRoot.locator(".bce-number").textContent(), "2");
            assert.equal(await page.locator("#definitionSource_enter").inputValue(),
                "");
            assert.equal(await page.evaluate(() =>
                World.getEntityDefinition("guard").scripts.events.touch.source),
            await touch.inputValue());
        });

    await context.test("completion supports navigation, acceptance, Escape, and undo",
        async () => {
            await selectScriptSection(page, touch);
            await touch.fill("");
            await touch.pressSequentially("e");
            const popup = touchRoot.locator(".bce-completions");
            assert.equal(await popup.isVisible(), true);
            await touch.press("ArrowDown");
            await touch.press("Enter");
            assert.equal(await touch.inputValue(), "end");
            await touch.fill("");
            await touch.pressSequentially("pr");
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), "print");
            await touch.press("Control+z");
            assert.equal(await touch.inputValue(), "pr");
            await touch.press("Escape");
            assert.equal(await popup.isVisible(), false);
            await touch.press("Tab");
            assert.equal(await touch.evaluate(input =>
                document.activeElement === input), false);
            await touch.fill('print "pr');
            assert.equal(await popup.isVisible(), false);
            await touch.fill("# pr");
            assert.equal(await popup.isVisible(), false);
        });

    await context.test("helper completion replaces the complete partial phrase",
        async () => {
            await selectScriptSection(page, touch);
            await touch.fill("return ");
            await touch.pressSequentially("actor ex");
            const popup = touchRoot.locator(".bce-completions");
            assert.equal(await popup.isVisible(), true);
            assert.match(await popup.textContent(), /exists/);
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), "return actor exists");
            await touch.fill("return ");
            await touch.pressSequentially("cell a");
            await touch.press("Enter");
            assert.equal(await touch.inputValue(), "return cell at");
        });

    await context.test("declarative grammar completes required words and unused modifiers",
        async () => {
            await selectScriptSection(page, touch);
            await touch.evaluate((input, descriptors) => {
                const editor = BAStardCodeEditor.instances.get(input);
                editor.options.helperRegistry = new BAStard.HelperRegistry(descriptors.map(entry =>
                    ({ ...entry, invoke: () => true })));
            }, naturalGrammarRegistry().descriptors);
            try {
                const popup = touchRoot.locator(".bce-completions");
                await touch.fill('trigger "rebound" ');
                await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
                assert.equal(await popup.isVisible(), true);
                assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(), ["on"]);
                await touch.press("Tab");
                assert.equal(await touch.inputValue(), 'trigger "rebound" on');
                await touch.fill('trigger "rebound" on en');
                await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
                assert.ok((await popup.locator(".bce-completion-primary").allTextContents())
                    .includes("entities"));
                await touch.press("Tab");
                assert.equal(await touch.inputValue(), 'trigger "rebound" on entities');
                await touch.fill('return closest visible direct ');
                await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
                assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(),
                    ["absolute", "entity"]);
                await touch.fill('set cell particle density at 1 2 ');
                await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
                assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(), ["to"]);
                await touch.press("Tab");
                assert.equal(await touch.inputValue(), 'set cell particle density at 1 2 to');
            } finally {
                await touch.evaluate(input => {
                    delete BAStardCodeEditor.instances.get(input).options.helperRegistry;
                });
                await touch.fill("");
            }
        });

    await context.test("production trigger completes clauses and contextual writes have exact diagnostics",
        async () => {
            await selectScriptSection(page, touch);
            await page.evaluate(() => {
                World.getEntityDefinition("guard").scripts.events.rebound = { source: "increment rebounds" };
            });
            await touch.fill('trigger "reb');
            await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
            const eventPopup = touchRoot.locator(".bce-completions");
            assert.deepEqual(await eventPopup.locator(".bce-completion-primary").allTextContents(), ["rebound"]);
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), 'trigger "rebound"');
            await touch.fill('trigger "rebound" ');
            await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
            const popup = touchRoot.locator(".bce-completions");
            assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(), ["on"]);
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), 'trigger "rebound" on');
            await touch.fill('trigger "rebound" on actor');
            assert.equal(await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics.length), 0);
            await touch.fill('set actor to @player');
            const diagnostic = await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics[0]);
            assert.equal(diagnostic.code, "CONTEXTUAL_REFERENCE_READ_ONLY");
            assert.equal(diagnostic.source.start, 4);
            assert.equal(diagnostic.source.end, 9);
            await touch.fill("");
        });

    await context.test("scope declarations and overlay results complete with canonical syntax",
        async () => {
            await selectScriptSection(page, touch);
            const popup = touchRoot.locator(".bce-completions");
            for (const [source, expected] of [
                ['sco', ["scope"]],
                ['scope visitor ', ["to"]],
                ['scope visitor to map ', ["visit"]],
                ['play viewport overlay "clip" into result and ', ["wait"]],
                ['return actor ex', ["exists"]],
            ]) {
                await touch.fill(source);
                await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
                assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(), expected, source);
            }
            for (const source of ['set value to sco', 'set value to 1\nsco', 'if true then\nsco']) {
                await touch.fill(source);
                await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
                assert.ok(!(await popup.locator(".bce-completion-primary").allTextContents()).includes("scope"), source);
            }
            await touch.fill('scope visitor to map visit\nset visitor to @player\nreturn visitor exists');
            assert.equal(await page.evaluate(() => World.getScriptProgram(World.getEntityDefinition("guard")).diagnostics.length), 0);
            await touch.fill('set count to 1\nscope count to world');
            const diagnostic = await page.evaluate(() => World.getScriptProgram(World.getEntityDefinition("guard")).diagnostics[0]);
            assert.equal(diagnostic.code, "SCOPE_LATE");
            assert.equal(diagnostic.source.start, 15);
            await touch.fill("");
        });

    await context.test("production tag and ranked lookups compile and complete unused modifiers",
        async () => {
            await selectScriptSection(page, touch);
            const popup = touchRoot.locator(".bce-completions");
            for (const source of ['return closest visible direct ', 'return closest direct visible ']) {
                await touch.fill(source);
                await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
                assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(), ["absolute", "entity"]);
            }
            await touch.fill('return farthest vi');
            await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
            assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(), ["visible"]);
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), 'return farthest visible');
            await touch.fill('if actor is tagged ');
            await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
            assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(), ["with"]);
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), 'if actor is tagged with');
            await touch.fill('return closest visible absolute direct entity tagged with "enemy"');
            assert.equal(await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics.length), 0);
            await touch.fill('return actor is tagged with "enemy" and 1 is 1');
            assert.equal(await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics.length), 0);
            await touch.fill('return closest visible visible entity tagged with "enemy"');
            const diagnostic = await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics[0]);
            assert.equal(diagnostic.code, "HELPER_MODIFIER_DUPLICATE");
            assert.equal(diagnostic.source.start, 23);
            assert.equal(diagnostic.source.end, 30);
            await touch.fill("");
        });

    await context.test("script ID assignment and lookup use registry grammar and required prepositions",
        async () => {
            await selectScriptSection(page, touch);
            await touch.fill('set script id of actor ');
            await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
            const popup = touchRoot.locator(".bce-completions");
            assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(), ["to"]);
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), 'set script id of actor to');
            await touch.fill('set script id of actor to "merchant" into named return script id of actor');
            assert.equal(await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics.length), 0);
            await touch.fill('set script id of actor "merchant"');
            const diagnostic = await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics[0]);
            assert.equal(diagnostic.code, "HELPER_KEYWORD");
            assert.match(diagnostic.message, /Expected 'to'/);
            await touch.fill("");
        });

    await context.test("spatial, movement and spawn grammar completes branches, units and required facing",
        async () => {
            await selectScriptSection(page, touch);
            const popup = touchRoot.locator(".bce-completions");
            for (const [source, expected] of [
                ['spawn entity "guard" at ', ["cell", "waypoint"]],
                ['spawn entity "guard" at cell 2 3 facing ', ["north", "east", "south", "west", "direction"]],
                ['start moving entity toward ', ["waypoint", "location", "cell"]],
                ['start moving entity toward cell 2 3 every 80 ', ["milliseconds"]],
                ['wait for event "done" ', ["within"]],
                ['set cell particle density at 2 3 ', ["to"]],
            ]) {
                await touch.fill(source);
                await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
                assert.deepEqual(await popup.locator(".bce-completion-primary").allTextContents(), expected, source);
            }
            await touch.fill('spawn entity "guard" at cell 2 3 facing so');
            await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), 'spawn entity "guard" at cell 2 3 facing south');
            await touch.fill('spawn entity "guard" at cell 2 3 facing northeast');
            const diagnostic = await page.evaluate(() => World.getScriptProgram(World.getEntityDefinition("guard")).diagnostics[0]);
            assert.equal(diagnostic.code, "HELPER_KEYWORD");
            assert.match(diagnostic.message, /north/);
            await touch.fill('face toward cell 2 3 set cell particle density at 2 3 to 0.5 spawn entity "guard" at cell 4 3 facing east with script id "visitor" into spawned start moving spawned toward cell 5 3 every 80 milliseconds within 2000 milliseconds into walking wait for task walking into outcome');
            assert.equal(await page.evaluate(() => World.getScriptProgram(World.getEntityDefinition("guard")).diagnostics.length), 0);
            await touch.fill("trigger ");
            await touch.evaluate(input => BAStardCodeEditor.instances.get(input).suggest());
            assert.ok(!(await popup.locator(".bce-completion-primary").allTextContents()).includes("trigger entity event"));
            await touch.fill("");
        });

    await context.test("media commands compile, highlight and complete in the editor",
        async () => {
            await selectScriptSection(page, touch);
            await touch.fill('play sound "door_open" at volume 1');
            assert.equal(await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics.length), 0);
            assert.deepEqual(await touchRoot.locator(".bce-keyword")
                .allTextContents(), ["play", "sound", "at", "volume"]);
            await touch.fill("");
            await touch.pressSequentially("play so");
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), "play sound");
            await touch.fill('play sound "door_open" ');
            await touch.pressSequentially("at v");
            await touch.press("Tab");
            assert.equal(await touch.inputValue(),
                'play sound "door_open" at volume');
        });

    await context.test("World sound resources complete with quote-aware ranges",
        async () => {
            await selectScriptSection(page, touch);
            await page.evaluate(() => {
                const src = "data:audio/wav;base64,UklGRg==";
                World.setSoundEffectDefinition({
                    id: "splat", name: "Wet Splat", src,
                });
                World.setSoundEffectDefinition({
                    id: "door_open", name: "Opening Door", src,
                });
            });
            const popup = touchRoot.locator(".bce-completions");
            await touch.fill("emit repeating sound ");
            await page.evaluate(() => Editor.markWorldSaved());
            await touch.evaluate(input =>
                BAStardCodeEditor.instances.get(input).suggest()
            );
            assert.equal(await popup.isVisible(), true);
            assert.match(await popup.textContent(), /splat/);
            assert.match(await popup.textContent(), /Sound Effect/);
            assert.equal(await page.evaluate(() =>
                Editor.hasUnsavedWorldChanges()), false);
            await popup.getByRole("option").filter({ hasText: "splat" }).click();
            assert.equal(await touch.inputValue(),
                'emit repeating sound "splat"');
            assert.equal(await page.evaluate(() =>
                Editor.hasUnsavedWorldChanges()), true);
            assert.equal(await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics.length), 0);
            await touch.press("Control+z");
            assert.equal(await touch.inputValue(), "emit repeating sound ");

            await touch.fill('emit repeating sound "spl');
            await touch.press("Tab");
            assert.equal(await touch.inputValue(),
                'emit repeating sound "splat"');

            await touch.fill('emit repeating sound "spl" from @ghost');
            await touch.evaluate(input => {
                input.setSelectionRange(25, 25);
                BAStardCodeEditor.instances.get(input).suggest();
            });
            await touch.press("Enter");
            assert.equal(await touch.inputValue(),
                'emit repeating sound "splat" from @ghost');
        });

    await context.test("resource suggestions query the live World each time",
        async () => {
            await selectScriptSection(page, touch);
            const popup = touchRoot.locator(".bce-completions");
            await touch.fill("play sound ");
            assert.match(await popup.textContent(), /door_open/);
            await page.evaluate(() => {
                World.removeSoundEffectDefinition("door_open");
                World.setSoundEffectDefinition({
                    id: "bell", name: "Bell", src:
                        "data:audio/wav;base64,UklGRg==",
                });
            });
            await touch.evaluate(input =>
                BAStardCodeEditor.instances.get(input).suggest()
            );
            assert.doesNotMatch(await popup.textContent(), /door_open/);
            assert.match(await popup.textContent(), /bell/);

            const enter = page.locator("#definitionSource_enter");
            const enterRoot = page.locator(".bastard-code-editor")
                .filter({ has: enter });
            await selectScriptSection(page, enter);
            await enter.fill('play sound "spl');
            assert.equal(await enterRoot.locator(".bce-completions").isVisible(),
                true);
            assert.equal(await touch.isVisible(), false);
            await enter.press("Tab");
            assert.equal(await enter.inputValue(), 'play sound "splat"');
            assert.equal(await touch.inputValue(), "play sound ");
        });

    await context.test("contextual map, entrance, and entity references are scoped",
        async () => {
            await selectScriptSection(page, touch);
            const data = await page.evaluate(() => {
                const firstMap = Editor.getCurrentMap();
                const region = World.createRegion("North");
                const castle = World.createMap(region.id, "Castle", 7, 7);
                World.createMap(region.id, "Keep", 7, 7);
                castle.setNamedEntrance("gate", 2, 2, 0);
                const firstPlacement = firstMap
                    .addEntityPlacement("guard", 3, 3);
                const castlePlacement = castle.addEntityPlacement("guard", 4, 4);
                return {
                    firstMapId: firstMap.id,
                    castleId: castle.id,
                    firstPlacementId: firstPlacement.id,
                    castlePlacementId: castlePlacement.id,
                };
            });
            const popup = touchRoot.locator(".bce-completions");
            await touch.fill('teleport to region "North" map ');
            assert.match(await popup.textContent(), /Castle/);
            assert.match(await popup.textContent(), /Keep/);
            await popup.getByRole("option").filter({ hasText: "Castle" })
                .click();
            assert.equal(await touch.inputValue(),
                'teleport to region "North" map "Castle"');

            await touch.fill(
                'teleport to region "North" map "Castle" at entrance '
            );
            assert.match(await popup.textContent(), /gate/);
            await touch.press("Tab");
            assert.equal(await touch.inputValue(),
                'teleport to region "North" map "Castle" at entrance "gate"');

            await touch.fill("teleport to region regionName map ");
            assert.equal(await popup.isVisible(), false);
            await touch.fill("set sprite ");
            assert.equal(await popup.isVisible(), false);
            await touch.fill("teleport to map ");
            assert.equal(await popup.isVisible(), false);

            const scoped = await page.evaluate(ids => {
                Editor.selectMap(ids.firstMapId);
                const oldMapEditor = BAStardCodeEditor.instances.get(
                    document.getElementById("mapSource_common")
                );
                Editor.selectMap(ids.castleId);
                const mapContextAfterSelectionChanged =
                    oldMapEditor.options.getEditorContext();
                Editor.mapSelection.entityPlacementId = ids.castlePlacementId;
                const castle = World.getMap(ids.castleId);
                Editor.updateEntityScripts(
                    castle.getEntityPlacement(ids.castlePlacementId)
                );
                const instanceContext = Editor.instanceScriptWorkspace.editor
                    .options.getEditorContext();
                const definitionContext = BAStardCodeEditor.instances.get(
                    document.getElementById("definitionSource_touch")
                ).options.getEditorContext();
                const worldContext = BAStardCodeEditor.instances.get(
                    document.getElementById("worldSource_common")
                ).options.getEditorContext();
                const complete = (kind, editorContext, details = {}) =>
                    Editor.getBAStardResourceCompletions({
                        kind, editorContext, details,
                    }).map(entry => entry.id);
                return {
                    contexts: {
                        map: mapContextAfterSelectionChanged,
                        instance: instanceContext,
                        definition: definitionContext,
                        world: worldContext,
                    },
                    mapEntities: complete("entityReference",
                        mapContextAfterSelectionChanged),
                    instanceEntities: complete("entityReference",
                        instanceContext),
                    definitionEntities: complete("entityReference",
                        definitionContext),
                    worldEntities: complete("entityReference", worldContext),
                    worldImplicitMaps: complete("map", worldContext,
                        { implicitRegion: true }),
                    instanceImplicitMaps: complete("map", instanceContext,
                        { implicitRegion: true }),
                    worldImplicitEntrances: complete("entrance", worldContext,
                        { regionName: null, mapName: "Castle" }),
                    instanceImplicitEntrances: complete("entrance",
                        instanceContext,
                        { regionName: null, mapName: "Castle" }),
                    worldExplicitMaps: complete("map", worldContext,
                        { regionName: "North" }),
                    worldExplicitEntrances: complete("entrance", worldContext,
                        { regionName: "North", mapName: "Castle" }),
                };
            }, data);
            assert.equal(scoped.contexts.map.mapId, data.firstMapId);
            assert.equal(scoped.contexts.instance.mapId, data.castleId);
            assert.equal(scoped.contexts.definition.mapId, null);
            assert.equal(scoped.contexts.world.mapId, null);
            assert.deepEqual(scoped.mapEntities, [data.firstPlacementId]);
            assert.deepEqual(scoped.instanceEntities, [data.castlePlacementId]);
            assert.deepEqual(scoped.definitionEntities, []);
            assert.deepEqual(scoped.worldEntities, []);
            assert.deepEqual(scoped.worldImplicitMaps, []);
            assert.deepEqual(scoped.instanceImplicitMaps.sort(),
                ["Castle", "Keep"]);
            assert.deepEqual(scoped.worldImplicitEntrances, []);
            assert.deepEqual(scoped.instanceImplicitEntrances, ["gate"]);
            assert.deepEqual(scoped.worldExplicitMaps.sort(),
                ["Castle", "Keep"]);
            assert.deepEqual(scoped.worldExplicitEntrances, ["gate"]);
        });

    await context.test("natural inventory patterns compile and complete",
        async () => {
            await selectScriptSection(page, touch);
            await touch.fill(
                'set count to quantity of "small" items in inventory of @player'
            );
            assert.equal(await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics.length), 0);
            const keywords = await touchRoot.locator(".bce-keyword")
                .allTextContents();
            assert.deepEqual(keywords, [
                "set", "to", "quantity", "of", "items", "in",
                "inventory", "of",
            ]);
            await touch.fill("set count to ");
            await touch.pressSequentially("quantity o");
            await touch.press("Tab");
            assert.equal(await touch.inputValue(),
                "set count to quantity of");
        });

    await context.test("commerce patterns compile, highlight, and complete",
        async () => {
            await selectScriptSection(page, touch);
            await touch.fill(
                'sell 1 "small" item to @player for 8 bitcoins'
            );
            assert.equal(await page.evaluate(() => World.getScriptProgram(
                World.getEntityDefinition("guard")).diagnostics.length), 0);
            const keywords = await touchRoot.locator(".bce-keyword")
                .allTextContents();
            assert.deepEqual(keywords, [
                "sell", "item", "to", "for", "bitcoins",
            ]);
            await touch.fill("");
            await touch.pressSequentially("se");
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), "sell");
            await touch.fill("");
            await touch.pressSequentially("trade w");
            await touch.press("Tab");
            assert.equal(await touch.inputValue(), "trade with");
        });

    await context.test("global syntax preferences apply to every editor",
        async () => {
            await selectScriptSection(page, touch);
            await page.locator('label[for="tabSettings"]').click();
            await page.locator("#editorBAStardTheme").selectOption("monokai");
            await page.locator("#editorBAStardFont").selectOption("smilebasic");
            await page.locator("#editorBAStardFontSize")
                .selectOption("20");
            await page.locator("#editorBAStardAutocomplete").uncheck();
            assert.equal(await page.locator("#editorBAStardThemePreview")
                .getAttribute("data-theme"), "monokai");
            assert.equal(await page.locator("#editorBAStardThemePreview")
                .getAttribute("data-font"), "smilebasic");
            assert.equal(await page.locator("#editorBAStardThemePreview")
                .evaluate(element => getComputedStyle(element).fontSize),
                "20px");
            await page.locator('label[for="tabDefinitions"]').click();
            await selectScriptSection(page, touch);
            assert.equal(await touchRoot.getAttribute("data-theme"),
                "monokai");
            assert.equal(await touchRoot.getAttribute("data-font"),
                "smilebasic");
            assert.match(await touchRoot.locator(".bce-code")
                .evaluate(element => getComputedStyle(element).fontFamily),
                /SmileBASIC/);
            const typography = await touch.evaluate(input => {
                const root = input.closest(".bastard-code-editor");
                const nodes = [input, root.querySelector(".bce-code"),
                    root.querySelector(".bce-numbers")];
                return nodes.map(node => {
                    const style = getComputedStyle(node);
                    return [style.fontSize, style.lineHeight];
                });
            });
            assert.deepEqual(typography,
                Array.from({ length: 3 }, () => typography[0]));
            assert.equal(typography[0][0], "20px");
            assert.equal(await touchRoot.evaluate(element =>
                getComputedStyle(element).backgroundColor), "rgb(39, 40, 34)");
            await selectScriptSection(page, "#definitionSource_enter");
            assert.equal(await page.locator("#definitionSource_enter")
                .evaluate(input => input.closest(".bastard-code-editor")
                    .dataset.theme), "monokai");
            assert.equal(await page.locator("#definitionSource_enter")
                .evaluate(input => input.closest(".bastard-code-editor")
                    .dataset.font), "smilebasic");
            assert.equal(await page.locator(
                "#worldScriptEditors .bastard-code-editor")
                .getAttribute("data-theme"), "monokai");
            assert.equal(await page.locator(
                "#worldScriptEditors .bastard-code-editor")
                .getAttribute("data-font"), "smilebasic");
            await selectScriptSection(page, touch);
            await touch.fill("pr");
            assert.equal(await touchRoot.locator(".bce-completions")
                .isVisible(), false);
            await page.locator('label[for="tabSettings"]').click();
            await page.locator("#editorBAStardTheme")
                .selectOption("hot-dog-stand");
            assert.equal(await page.locator("#editorBAStardThemePreview")
                .evaluate(element => getComputedStyle(element)
                    .backgroundColor), "rgb(255, 0, 0)");
            await page.locator("#editorBAStardTheme").selectOption("dark");
            await page.locator("#editorBAStardFont").selectOption("dejavu");
            await page.locator("#editorBAStardFontSize")
                .selectOption("14");
            await page.locator("#editorBAStardAutocomplete").check();
            await page.locator('label[for="tabDefinitions"]').click();
            await selectScriptSection(page, touch);
            await touch.fill("");
        });

    await context.test("diagnostic clicks select the exact compiler range and scroll",
        async () => {
            await selectScriptSection(page, touch);
            const lines = Array.from({ length: 65 }, () => 'print "okay"');
            lines[40] = "set count = 1";
            await touch.fill(lines.join("\n"));
            await touchRoot.locator(".bce-diagnostic").click();
            const selection = await touch.evaluate(input => ({
                text: input.value.slice(input.selectionStart, input.selectionEnd),
                scrollTop: input.scrollTop,
                active: document.activeElement === input,
                font: getComputedStyle(input).fontFamily,
                highlightFont: getComputedStyle(input.closest(
                    ".bastard-code-editor").querySelector(".bce-code")).fontFamily,
            }));
            assert.equal(selection.text, "=");
            assert.ok(selection.scrollTop > 0);
            assert.equal(selection.active, true);
            assert.equal(selection.font, selection.highlightFont);
            assert.match(selection.font, /DejaVuSansMono/);
            assert.equal(await touchRoot.locator(".bce-error").textContent(), "=");
        });

    await context.test("source is rendered as text and editor rebuilding cleans up",
        async () => {
            await selectScriptSection(page, touch);
            await touch.fill('print "<img src=x onerror=alert(1)>"');
            assert.equal(await touchRoot.locator("img").count(), 0);
            await page.evaluate(() => {
                Editor.selectDefinition("guard");
                Editor.selectDefinition("guard");
            });
            assert.equal(await page.locator("#definitionEditor .bastard-code-editor").count(), 1);
            await selectScriptSection(page, touch);
            assert.equal(await touch.inputValue(),
                'print "<img src=x onerror=alert(1)>"');
        });

    await context.test("inherited diagnostics open the original source read-only",
        async () => {
            await selectScriptSection(page, touch);
            await touch.fill("set count = 1");
            await page.evaluate(() => {
                const map = Editor.getCurrentMap();
                const placement = map.addEntityPlacement("guard", 2, 2);
                Editor.openEditorDestination("tabMap");
                Editor.selectMapSidebarTab("edit");
                Editor.setMapEditingLayer("entities");
                Editor.setMapEditingTool("select");
                Editor.selectMapCell(2, 2);
                Editor.mapSelection.entityPlacementId = placement.id;
                Editor.updateEntityScripts(placement);
            });
            await selectScriptSection(page, "#entitySource_touch");
            const instanceRoot = page.locator(".bastard-code-editor")
                .filter({ has: page.locator("#entitySource_touch") });
            await instanceRoot.locator(".bce-diagnostic").click();
            assert.equal(await page.locator("#entitySource_touch").inputValue(), "");
            const external = instanceRoot.locator("details textarea");
            assert.equal(await external.inputValue(), "set count = 1");
            assert.equal(await external.evaluate(input => input.readOnly), true);
            assert.equal(await external.evaluate(input => input.value.slice(
                input.selectionStart, input.selectionEnd)), "=");
        });

    if (process.env.BASTARD_EDITOR_SCREENSHOT) {
        await page.evaluate(() => {
            document.getElementById("tabDefinitions").checked = true;
        });
        await page.screenshot({ path: process.env.BASTARD_EDITOR_SCREENSHOT,
            fullPage: true });
    }
    assert.deepEqual(errors, []);
});
