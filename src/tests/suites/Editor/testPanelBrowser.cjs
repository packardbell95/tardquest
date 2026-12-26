"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require(
    "../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("Test panes fit the game and inspect live NPCs without iframe UI", {
    timeout: 120000,
    skip: ! browserType && "Install Playwright to run browser checks.",
}, async t => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (request, response) => {
        const file = path.resolve(root,
            `.${new URL(request.url, "http://localhost").pathname}`);
        if (! file.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            response.setHeader("Content-Type", {
                ".js": "text/javascript", ".html": "text/html",
                ".css": "text/css",
            }[path.extname(file)] ?? "application/octet-stream");
            response.end(await fs.readFile(file));
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => {
        server.closeAllConnections();
        return new Promise(resolve => server.close(resolve));
    });
    const browser = await launchEditorBrowser(browserType, t);
    t.after(() => browser.close());
    const page = await browser.newPage({
        viewport: { width: 1440, height: 1100 },
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture.initialized);
    await page.evaluate(() => {
        const first = Editor.getCurrentMap();
        first.name = "Crossroads";
        World.minimap.viewport = {
            widthCells: 31, heightCells: 15, lockToMapBounds: true,
        };
        first.setEntrance(2, 3, 1);
        for (const x of [2, 3, 4, 5, 6]) first.setCell(x, 3, "floor");
        const second = Editor.createNewMap(first.regionId, "Next room", 10, 10);
        second.setEntrance(2, 2, 0);
        World.setPartyMemberDefinition({ id: "debug-hero", name: "Tester",
            baseStats: { maxHp: 100 }, traits: { isPlayerCharacter: true } });
        World.playerPartyMemberDefinitionId = "debug-hero";
        World.playerCapabilities.canOpenInventory = true;
        window.authoredDebugMapId = first.id;
        window.authoredDebugData = JSON.stringify(Editor.getAuthoredWorldData());
        Editor.updateEditorStatus({ x: 19, y: 8 });
    });
    const frame = page.frameLocator("#testPreviewFrame");
    const preview = callback => page.locator("#testPreviewFrame").evaluate(
        (element, source) => element.contentWindow.eval(`(${source})()`),
        callback.toString());
    const position = () => page.locator("#editorStatusPosition").textContent();
    await page.locator('label[for="tabTest"]').click();
    await page.waitForFunction(() => Editor.testPreview.isReady);
    await preview(() => {
        menu.closeAll();
        MapEntityRealtimeMovementHandler.stop();
    });

    await t.test("ready preview accepts keyboard input immediately without a click", async () => {
        assert.equal(await page.evaluate(() => document.activeElement.id),
            "testPreviewFrame");
        const direction = await preview(() => TardQuestWorldRuntime.player.direction);
        await page.keyboard.press("ArrowRight");
        await page.waitForFunction(before => document.getElementById(
            "testPreviewFrame").contentWindow.TardQuestWorldRuntime.player
            .direction !== before, direction);
        await page.waitForFunction(() => !document.getElementById(
            "testPreviewFrame").contentWindow.TardQuestWorldRuntime.player
            .movementDisabled);
        await page.keyboard.press("ArrowLeft");
        await page.waitForFunction(before => document.getElementById(
            "testPreviewFrame").contentWindow.TardQuestWorldRuntime.player
            .direction === before, direction);
        await page.waitForFunction(() => !document.getElementById(
            "testPreviewFrame").contentWindow.TardQuestWorldRuntime.player
            .movementDisabled);
    });

    await t.test("real game HUD never overlaps Player with a tall minimap",
        async () => {
            const layout = await preview(() => {
                const getRect = selector => document.querySelector(selector)
                    .getBoundingClientRect();
                const canvas = getRect(".minimap-canvas");
                const topLeft = getRect("#topLeft");
                const minimap = getRect("#minimap");
                const stats = getRect("#stats");
                return {
                    bottom: canvas.bottom,
                    panelBottom: minimap.bottom,
                    hudBottom: topLeft.bottom,
                    statsTop: stats.top,
                    width: canvas.width,
                    height: canvas.height,
                };
            });
            assert.ok(layout.bottom <= layout.panelBottom + 0.5);
            assert.ok(layout.panelBottom <= layout.hudBottom + 0.5);
            assert.ok(layout.bottom < layout.statsTop);
            assert.ok(Math.abs(layout.width / layout.height -
                31 * 7.2 / (15 * 15)) < 0.01);
        }
    );

    await t.test("empty NPC state and header-free adjacent panes", async () => {
        await page.waitForFunction(() => document.getElementById(
            "knowledgeDebugStatus").textContent.includes("No active NPCs"));
        assert.equal(await page.locator("#entityKnowledgeDebug").evaluate(
            panel => panel.open), true);
        assert.equal(await page.locator("#knowledgeDebugEntity").isVisible(), false);
        assert.equal(await page.locator("#knowledgeDebugCanvas").isVisible(), false);
        assert.equal(await page.locator("#knowledgeMapAndLegend").isVisible(), false);
        assert.equal(await page.locator("#testPreviewStatus").isVisible(), false);
        assert.equal(await page.locator(".test-preview-toolbar").count(), 0);
        assert.equal(await page.locator("#scriptPreviewOutput").textContent(), "");
        assert.equal(await page.evaluate(() => Editor.scriptPreviewOutputOrder),
            "newest-first");
        assert.deepEqual(await page.locator("#editorBAStardOutputOrder option")
            .allTextContents(), ["Newest First", "Newest Last"]);
        assert.deepEqual(await page.locator("#editorBAStardTimeFormat option")
            .evaluateAll(options => options.map(option => option.value)),
        ["12-hour", "24-hour"]);
        assert.equal(await page.locator("#editorBAStardTimeFormat").inputValue(),
            await page.evaluate(() => new Intl.DateTimeFormat(undefined,
                { hour: "numeric" }).resolvedOptions().hour12
                ? "12-hour" : "24-hour"));
        assert.equal(await frame.locator("#entityKnowledgeDebug").count(), 0);
        const panes = await page.evaluate(() => {
            const rect = selector => {
                const box = document.querySelector(selector).getBoundingClientRect();
                return { left: box.left, right: box.right, top: box.top,
                    bottom: box.bottom, height: box.height };
            };
            return { left: rect(".test-preview-pane"),
                right: rect(".test-debug-sidebar"),
                belief: rect("#entityKnowledgeDebug"),
                log: rect(".script-preview-log"),
                output: rect("#scriptPreviewOutput") };
        });
        assert.ok(Math.abs(panes.left.top - panes.right.top) < 1);
        assert.ok(Math.abs(panes.left.bottom - panes.right.bottom) < 1);
        assert.ok(panes.left.right <= panes.right.left + 1);
        assert.ok(panes.belief.bottom <= panes.log.top + 1);
        assert.ok(panes.output.height > 200);
        await page.waitForFunction(() => document.getElementById(
            "editorStatusPosition").textContent === "(2, 3)");
    });

    await t.test("complete game fits at full and reduced scale; inputs work", async () => {
        for (const size of [{ width: 1440, height: 1100 },
            { width: 1000, height: 720 }, { width: 800, height: 600 }]) {
            await page.setViewportSize(size);
            await page.waitForFunction(() => {
                const pane = document.getElementById("testPreviewPane")
                    .getBoundingClientRect();
                const game = document.getElementById("testPreviewFrame")
                    .getBoundingClientRect();
                return game.width > 0 && game.left >= pane.left - 1 &&
                    game.right <= pane.right + 1 &&
                    game.top >= pane.top - 1 && game.bottom <= pane.bottom + 1;
            });
            const fit = await page.locator("#testPreviewFrame").evaluate(iframe => {
                const game = iframe.contentDocument.getElementById("interface");
                const rect = iframe.getBoundingClientRect();
                return { width: iframe.clientWidth, height: iframe.clientHeight,
                    gameWidth: game.offsetWidth, gameHeight: game.offsetHeight,
                    scaleX: rect.width / iframe.clientWidth,
                    scaleY: rect.height / iframe.clientHeight };
            });
            assert.ok(fit.width >= fit.gameWidth);
            assert.ok(fit.height >= fit.gameHeight);
            assert.ok(Math.abs(fit.scaleX - fit.scaleY) < 0.001);
            assert.ok(fit.scaleX <= 1.001);
            assert.equal(fit.scaleX < 1, size.width < 1440);
            assert.equal(await page.evaluate(() => document.documentElement
                .scrollWidth <= window.innerWidth), true);
        }
        // Mouse hit testing and game dialogs pass through the transformed frame.
        await frame.locator('#inventory [name="main"] button.items').click();
        assert.equal(await frame.locator('#inventory [name="items"]')
            .isVisible(), true);
        await frame.locator("#inventorySidebarCloseButton").click();
        // This button is in the game's lowest row, including at reduced scale.
        await frame.locator("#gameSettingsButton").click();
        assert.equal(await preview(() => SystemMenus.isSettingsOpen()), true);
        await frame.locator("#gameSettingsButton").click();
        assert.equal(await preview(() => SystemMenus.isSettingsOpen()), false);
        await preview(() => {
            menu.closeAll();
            GameControl.CursorUi.close();
            GameControl.enableControls();
        });
        const rectangle = await page.locator("#testPreviewFrame").boundingBox();
        // At this size the game fits by width, leaving a dark gap above it.
        await page.locator("#testPreviewPane").click({ position: { x: 2, y: 2 } });
        await page.waitForFunction(() => ! document.getElementById(
            "testPreviewFrame").contentWindow.TardQuestWorldRuntime.player
            .movementDisabled);
        const before = await preview(() => ({ x: TardQuestWorldRuntime.player.x,
            y: TardQuestWorldRuntime.player.y }));
        await page.keyboard.press("ArrowUp");
        await page.waitForFunction(before => {
            const player = document.getElementById("testPreviewFrame")
                .contentWindow.TardQuestWorldRuntime.player;
            return player.x !== before.x || player.y !== before.y;
        }, before);
        const moved = await preview(() => `(${TardQuestWorldRuntime.player.x}, ` +
            `${TardQuestWorldRuntime.player.y})`);
        await page.waitForFunction(expected => document.getElementById(
            "editorStatusPosition").textContent === expected, moved);
        assert.deepEqual(await page.locator("#testPreviewFrame").boundingBox(),
            rectangle, "focusing does not perturb the fitted frame");
        await page.waitForFunction(() => ! document.getElementById(
            "testPreviewFrame").contentWindow.TardQuestWorldRuntime.player
            .movementDisabled);
        await preview(() => {
            window.releaseFocusTestLock = GameControl.acquireInputLock(
                "focus-test", { movement: true, actions: true });
        });
        await page.locator("#testPreviewPane").focus();
        assert.equal(await preview(() => GameControl.inputLocks.inspect()
            .some(lock => lock.owner === "focus-test")), true);
        await preview(() => releaseFocusTestLock());
        await page.screenshot({ path: "/tmp/tardquest-test-panel-scaled.png" });
        await page.setViewportSize({ width: 1440, height: 1100 });
    });

    await t.test("live NPC selection, absent belief, disappearance and return", async () => {
        await preview(() => {
            const map = TardQuestWorldRuntime.map;
            window.debugGuard = MapEntityBuilder("debug-guard");
            debugGuard.runtimeEntityId = "debug-guard";
            debugGuard.name = "Debug Guard";
            map.addEntity(debugGuard, 5, 5);
            debugGuard.knowledge = new EntityKnowledgeMap(map, debugGuard,
                { mode: "snapshot", unknown: "attempt" });
            window.debugOther = MapEntityBuilder("debug-other");
            debugOther.runtimeEntityId = "debug-other";
            debugOther.name = "Other NPC";
            map.addEntity(debugOther, 7, 5);
        });
        await page.waitForFunction(() => document.getElementById(
            "knowledgeDebugEntity").options.length === 2);
        assert.equal(await page.locator("#knowledgeDebugCanvas").isVisible(), true);
        assert.equal(await page.locator("#knowledgeDebugLegend").isVisible(), true);
        assert.deepEqual(await page.locator("#knowledgeDebugLegend li").evaluateAll(rows => rows.map(row => [row.textContent, row.querySelector("span").style.backgroundColor])), [
            ["Unknown", "rgb(104, 113, 122)"], ["Floor", "rgb(229, 233, 235)"],
            ["Wall", "rgb(8, 12, 16)"], ["Hazard", "rgb(255, 225, 92)"],
            ["Route", "rgb(38, 200, 222)"], ["Goal", "rgb(64, 221, 101)"],
            ["NPC position", "rgb(255, 82, 99)"], ["Blocked attempt", "rgb(255, 150, 60)"],
        ]);
        const desktopLegend = await page.locator("#knowledgeMapAndLegend").evaluate(row => {
            const canvas = row.querySelector("canvas").getBoundingClientRect(), legend = row.querySelector("section").getBoundingClientRect();
            const bounds = row.getBoundingClientRect(), entries = [...row.querySelectorAll("li")].map(li => ({ text: li.textContent, rect: li.getBoundingClientRect() }));
            return { beside: legend.left >= canvas.right && Math.abs(legend.top - canvas.top) < 1,
                close: legend.left - canvas.right >= 8 && legend.left - canvas.right <= 12.1,
                centered: Math.abs((canvas.left + legend.right) / 2 - (bounds.left + bounds.right) / 2) < 1,
                columns: [entries.slice(0, 4), entries.slice(4)].map(column => column.every((entry, index) =>
                    Math.abs(entry.rect.left - column[0].rect.left) < 1 && (!index || entry.rect.top > column[index - 1].rect.top))),
                rowsAlign: entries.slice(0, 4).every((entry, index) => Math.abs(entry.rect.top - entries[index + 4].rect.top) < 1 && entry.rect.right < entries[index + 4].rect.left),
                fits: row.scrollWidth <= row.clientWidth,
                aspect: Math.abs(canvas.width / canvas.height - row.querySelector("canvas").width / row.querySelector("canvas").height) < 0.01,
                squares: [...row.querySelectorAll(".knowledge-legend-swatch")].every(swatch => {
                    const rect = swatch.getBoundingClientRect(); return Math.abs(rect.width - rect.height) < 0.1 && rect.width > 0;
                }) };
        });
        assert.deepEqual(desktopLegend, { beside: true, close: true, centered: true, columns: [true, true], rowsAlign: true, fits: true, aspect: true, squares: true });
        const sidebarFits = () => page.locator(".knowledge-debug-content").evaluate(content =>
            content.scrollWidth <= content.clientWidth && content.closest("aside").scrollWidth <= content.closest("aside").clientWidth);
        assert.equal(await sidebarFits(), true);
        const diagnostic = key => page.locator(
            `#knowledgeDebugInfo [data-diagnostic="${key}"] dd`);
        assert.equal(await diagnostic("revision").textContent(), "0");
        assert.equal(await diagnostic("unknownCells").textContent(), "0");
        assert.equal(await diagnostic("unknownPolicy").textContent(), "attempt");
        assert.equal(await page.locator("#knowledgeDebugInfo [data-diagnostic]").count(), 12);
        assert.equal(await diagnostic("remainingSteps").textContent(), "0");
        assert.equal(await diagnostic("lastAllowance").textContent(), "None");
        assert.equal(await page.locator("#knowledgeDebugInfo h3").last()
            .textContent(), "Runtime (global)");
        // Small beliefs leave spare width: the pair must remain together in its center.
        await page.evaluate(() => Editor.drawTestKnowledgeMap(document.getElementById("knowledgeDebugCanvas"), {
            width: 8, height: 6, cells: Array(48).fill(1), hazards: [], route: [], goal: null, blocked: null, position: { x: 2, y: 2 },
        }));
        assert.equal(await page.locator("#knowledgeMapAndLegend").evaluate(row => {
            const bounds = row.getBoundingClientRect(), canvas = row.querySelector("canvas").getBoundingClientRect(), legend = row.querySelector("section").getBoundingClientRect();
            return bounds.width - (legend.right - canvas.left) > 100 &&
                Math.abs((canvas.left + legend.right) / 2 - (bounds.left + bounds.right) / 2) < 1 &&
                legend.left - canvas.right <= 12.1;
        }), true);
        await page.locator("#knowledgeMapAndLegend").screenshot({ path: `/tmp/tardquest-centered-legend-${browserType.name()}.png` });
        await page.evaluate(() => Editor.drawTestKnowledgeMap(document.getElementById("knowledgeDebugCanvas"), Editor.testPreview.knowledgeSnapshot.belief));
        await page.setViewportSize({ width: 1000, height: 900 });
        const columns = await page.locator(".knowledge-diagnostics-grid").evaluate(
            grid => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
        assert.equal(columns, 4, "short values share four label/value columns");
        // A short sidebar scrolls its details instead of clipping them.
        await page.setViewportSize({ width: 800, height: 600 });
        assert.equal(await page.locator("#knowledgeMapAndLegend").evaluate(row => {
            const map = row.querySelector("canvas").getBoundingClientRect(), legend = row.querySelector("section").getBoundingClientRect();
            const entries = [...row.querySelectorAll("li")].map(li => li.getBoundingClientRect());
            return legend.top >= map.bottom && row.scrollWidth <= row.clientWidth && entries[4].left > entries[0].right;
        }), true);
        // Exceptionally narrow sidebars retain the same reading order in one column.
        await page.locator(".test-preview-layout").evaluate(layout => layout.style.gridTemplateColumns = "minmax(0, 1fr) 13rem");
        assert.equal(await page.locator("#knowledgeMapAndLegend").evaluate(row => {
            const entries = [...row.querySelectorAll("li")].map(li => li.getBoundingClientRect());
            return row.scrollWidth <= row.clientWidth && entries.every((entry, index) => Math.abs(entry.left - entries[0].left) < 1 && (!index || entry.top > entries[index - 1].top));
        }), true);
        assert.equal(await sidebarFits(), true);
        await page.locator(".test-preview-layout").evaluate(layout => layout.style.removeProperty("grid-template-columns"));
        await page.locator("#knowledgeDebugInfo").scrollIntoViewIfNeeded();
        const scroll = await page.locator(".knowledge-debug-content").evaluate(
            content => ({ height: content.clientHeight,
                scrollHeight: content.scrollHeight, top: content.scrollTop,
                panelHeight: content.closest("details").clientHeight }));
        assert.ok(scroll.height < scroll.panelHeight);
        assert.ok(scroll.scrollHeight > scroll.height);
        assert.ok(scroll.top > 0);
        await page.setViewportSize({ width: 1440, height: 1100 });
        await page.locator("#knowledgeDebugEntity").selectOption("debug-other");
        await page.waitForFunction(() => document.getElementById(
            "knowledgeDebugStatus").textContent.includes("No belief data"));
        assert.equal(await page.locator("#knowledgeDebugCanvas").isVisible(), false);
        assert.equal(await page.locator("#knowledgeMapAndLegend").isVisible(), false);
        assert.equal(await page.locator("#knowledgeDebugLegend").isVisible(), false);
        assert.equal(await page.locator("#knowledgeDebugInfo").isVisible(), false);
        assert.equal(await page.locator("#knowledgeDebugInfo dl").count(), 0);
        await preview(() => { debugOther.isActive = false; });
        await page.waitForFunction(() => Editor.testPreview.knowledgeSnapshot
            ?.selectedId === "debug-guard");
        await preview(() => { debugGuard.isAlive = false; });
        await page.waitForFunction(() => document.getElementById(
            "knowledgeDebugStatus").textContent.includes("No active NPCs"));
        assert.equal(await page.locator("#knowledgeDebugSelection").isVisible(), false);
        await preview(() => { debugGuard.isAlive = true; });
        await page.waitForFunction(() => Editor.testPreview.knowledgeSnapshot
            ?.selectedId === "debug-guard");
        await page.screenshot({ path: "/tmp/tardquest-test-panel-desktop.png" });
    });

    await t.test("collapse frees log space without pausing player tracking", async () => {
        const before = await page.locator("#scriptPreviewOutput").boundingBox();
        await page.locator("#entityKnowledgeDebug > summary").click();
        await page.waitForFunction(() => document.getElementById("testPreviewFrame")
            .contentWindow.eval("EditorPreviewBridge.knowledgeDebug.active") === false);
        const after = await page.locator("#scriptPreviewOutput").boundingBox();
        assert.ok(after.height > before.height + 100);
        await preview(() => {
            TardQuestWorldRuntime.player.x = 4;
            TardQuestWorldRuntime.player.y = 6;
        });
        await page.waitForFunction(() => document.getElementById(
            "editorStatusPosition").textContent === "(4, 6)");
        await preview(async () => {
            const result = await TardQuestWorldRuntime.teleport({
                mapName: "Next room", x: 3, y: 4 });
            if (! result.success) throw new Error(result.message);
        });
        await page.waitForFunction(() => document.getElementById(
            "editorStatusPosition").textContent === "(3, 4)");
        assert.equal(await page.evaluate(() => Editor.currentMapId ===
            authoredDebugMapId), true);
        assert.match(await page.locator("#editorStatusContext").textContent(),
            /Next room$/);
        assert.equal(await page.locator("#editorStatusContext").isEnabled(),
            true);
        assert.equal(await page.locator("#editorStatusDimensions").textContent(),
            "10 × 10");
        await preview(() => { TardQuestWorldRuntime.player.x = Infinity; });
        await page.waitForFunction(() => ! document.getElementById(
            "editorStatusPosition").textContent.trim());
        await page.locator("#entityKnowledgeDebug > summary").click();
        await page.waitForFunction(() => document.getElementById(
            "knowledgeDebugStatus").textContent.includes("No active NPCs"));
    });

    await t.test("structured output safely aligns metadata, messages and severity dots", async () => {
        await page.evaluate(() => {
            Editor.clearScriptPreviewOutput();
            Editor.setScriptPreviewOutputOrder("newest-last");
            Editor.setScriptPreviewTimeFormat("24-hour");
            for (const level of ["debug", "info", "warn", "error", "log", "other"]) {
                Editor.appendScriptPreviewOutput({ level,
                    owner: `${Editor.currentMapId}/` + (level === "debug"
                        ? "labSign_1" : "long_owner_path/".repeat(12)),
                    event: "touch", code: "SCRIPT_LOG",
                    message: '<script>alert("literal");</script>\n  <b>hello</b>' });
            }
        });
        const output = page.locator("#scriptPreviewOutput");
        assert.equal(await output.evaluate(node => node.tagName), "DIV");
        assert.equal(await output.locator("script, b").count(), 0);
        const levels = ["debug", "info", "warn", "error", "log", "log"];
        const entries = output.locator(".script-output-entry");
        assert.equal(await entries.count(), levels.length);
        for (let index = 0; index < levels.length; index++) {
            const marker = entries.nth(index).locator(".script-output-level");
            const level = levels[index];
            const label = level === "warn" ? "Warning"
                : level[0].toUpperCase() + level.slice(1);
            assert.equal(await marker.getAttribute("aria-label"), label);
            assert.equal(await marker.getAttribute("title"), label);
            assert.equal(await marker.textContent(), "");
            const circle = await marker.evaluate(node => {
                const style = getComputedStyle(node), box = node.getBoundingClientRect();
                return { width: box.width, height: box.height, color: style.color,
                    border: style.borderTopColor, background: style.backgroundColor };
            });
            assert.ok(Math.abs(circle.width - circle.height) < 0.1);
            assert.equal(circle.border, circle.color);
            assert.equal(circle.background, level === "log"
                ? "rgba(0, 0, 0, 0)" : circle.color);
        }
        const entry = entries.first();
        assert.equal(await entry.locator(".script-output-owner").textContent(),
            "Crossroads: @labSign_1");
        assert.equal(await entry.locator(".script-output-owner").getAttribute("title"),
            "Logged by @labSign_1 in the map Crossroads");
        assert.equal(await entry.locator(".script-output-event").getAttribute("title"),
            "An actor touched @labSign_1");
        assert.equal(await entry.locator(".script-output-code").getAttribute("title"),
            "Log message code");
        assert.equal(await entry.locator(".script-output-context > :first-child")
            .getAttribute("class"), "script-output-code");
        assert.doesNotMatch(await entry.locator(".script-output-context").textContent(),
            /:\s*$|\[debug\]/);
        assert.equal(await entry.locator(".script-output-message").textContent(),
            '<script>alert("literal");</script>\n  <b>hello</b>');
        for (const viewport of [{ width: 800, height: 600 },
            { width: 1440, height: 1100 }]) {
            await page.setViewportSize(viewport);
            const layout = await entries.nth(1).evaluate(node => {
                const metadata = node.querySelector(".script-output-context")
                    .getBoundingClientRect();
                const message = node.querySelector(".script-output-message")
                    .getBoundingClientRect();
                const output = node.closest("#scriptPreviewOutput");
                const time = node.querySelector(".script-output-time")
                    .getBoundingClientRect();
                const style = getComputedStyle(node);
                return { metadataLeft: metadata.left, metadataBottom: metadata.bottom,
                    messageLeft: message.left, messageTop: message.top,
                    metadataRight: metadata.right, timeLeft: time.left,
                    bottomMargin: style.marginBottom, bottomPadding: style.paddingBottom,
                    overflows: output.scrollWidth > output.clientWidth };
            });
            assert.ok(Math.abs(layout.metadataLeft - layout.messageLeft) < 1);
            assert.ok(layout.messageTop >= layout.metadataBottom - 1);
            assert.ok(layout.timeLeft >= layout.metadataRight);
            assert.equal(layout.bottomMargin, "0px");
            assert.equal(layout.bottomPadding, "0px");
            assert.equal(layout.overflows, false);
        }
        const header = await page.evaluate(() => {
            const summary = getComputedStyle(document.querySelector(
                "#entityKnowledgeDebug > summary"));
            const header = getComputedStyle(document.querySelector(
                ".script-preview-log-header"));
            const button = document.getElementById("clearScriptPreviewOutput")
                .getBoundingClientRect();
            return { summaryColor: summary.backgroundColor,
                headerColor: header.backgroundColor,
                summaryPadding: summary.padding, headerPadding: header.padding,
                buttonWidth: button.width };
        });
        assert.equal(header.headerColor, header.summaryColor);
        assert.equal(header.headerPadding, header.summaryPadding);
        assert.ok(header.buttonWidth < 100);
        await page.screenshot({ path: "/tmp/tardquest-test-polish-output.png" });
    });

    await t.test("timestamps switch clocks without changing entries or the preview", async () => {
        const first = page.locator(".script-output-time").first();
        assert.match(await first.textContent(), /^\d{2}:\d{2}:\d{2}$/);
        const exactTime = await first.getAttribute("datetime");
        assert.ok((await first.getAttribute("title")).includes(
            String(new Date(exactTime).getFullYear())));
        const chronology = await page.evaluate(() => JSON.stringify(Editor.scriptPreviewEntries));
        const sessionId = await page.evaluate(() => Editor.testPreview.sessionId);
        await page.evaluate(() => {
            const select = document.getElementById("editorBAStardTimeFormat");
            select.value = "12-hour";
            select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        assert.equal(await first.getAttribute("datetime"), exactTime);
        assert.equal(await first.textContent(), await page.evaluate(timestamp =>
            new Date(timestamp).toLocaleTimeString(undefined, { hour: "numeric",
                minute: "2-digit", second: "2-digit", hourCycle: "h12" }), exactTime));
        assert.equal(await page.evaluate(() => JSON.stringify(Editor.scriptPreviewEntries)),
            chronology);
        assert.equal(await page.evaluate(() => Editor.testPreview.sessionId), sessionId);
    });

    await t.test("both log orders preserve history and the reader's visible entry", async () => {
        const output = page.locator("#scriptPreviewOutput");
        await page.evaluate(() => {
            Editor.clearScriptPreviewOutput();
            Editor.setScriptPreviewOutputOrder("newest-last");
            for (let index = 0; index < 100; index++) {
                Editor.appendScriptPreviewOutput({ message: `Line ${index}\n  second line` });
            }
        });
        const atBottom = () => output.evaluate(node => node.scrollHeight -
            node.clientHeight - node.scrollTop < 2);
        assert.equal(await atBottom(), true);
        const capture = async () => output.evaluate(node => {
            node.scrollTop = node.scrollHeight / 2;
            const top = node.getBoundingClientRect().top;
            const entry = [...node.children].find(child =>
                child.getBoundingClientRect().bottom > top + 1);
            window.readingOutputEntry = entry;
            return { id: entry.dataset.entryId, top: entry.getBoundingClientRect().top };
        });
        const stable = async anchor => {
            const result = await output.evaluate((node, id) => {
                const entry = node.querySelector(`[data-entry-id="${id}"]`);
                return { same: entry === window.readingOutputEntry,
                    top: entry.getBoundingClientRect().top };
            }, anchor.id);
            assert.equal(result.same, true, "incoming output inserts incrementally");
            assert.ok(Math.abs(result.top - anchor.top) < 1);
        };
        const append = () => page.evaluate(() => {
            for (let index = 0; index < 3; index++) {
                Editor.appendScriptPreviewOutput({ message: `Added ${index}\n` +
                    "a long message that wraps ".repeat(index * 3 + 1) });
            }
        });
        const firstAnchor = await capture();
        await append();
        await stable(firstAnchor);
        assert.equal(await output.locator(".script-output-entry").count(), 100);
        assert.equal(await page.evaluate(() => Editor.scriptPreviewEntries.length), 100);
        const chronology = await page.evaluate(() => JSON.stringify(Editor.scriptPreviewEntries));
        const sessionId = await page.evaluate(() => Editor.testPreview.sessionId);
        await page.evaluate(() => {
            const select = document.getElementById("editorBAStardOutputOrder");
            select.value = "newest-first";
            select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        assert.equal(await page.evaluate(() => JSON.stringify(Editor.scriptPreviewEntries)),
            chronology);
        assert.equal(await page.evaluate(() => Editor.testPreview.sessionId), sessionId);
        assert.equal(await output.evaluate(node => node.scrollTop), 0);
        assert.equal(await output.locator(".script-output-entry").first()
            .getAttribute("data-entry-id"), String(await page.evaluate(() =>
                Editor.scriptPreviewEntries.at(-1).id)));
        await append();
        assert.equal(await output.evaluate(node => node.scrollTop), 0);
        const secondAnchor = await capture();
        await append();
        await stable(secondAnchor);
        assert.equal(await page.evaluate(() => Editor.scriptPreviewEntries.length), 100);
        assert.equal(await output.locator(".script-output-entry").count(), 100);
        await page.locator("#clearScriptPreviewOutput").click();
        assert.equal(await output.textContent(), "");
        assert.equal(await output.locator(".script-output-entry").count(), 0);
        assert.equal(await page.evaluate(() => Editor.scriptPreviewOutputOrder),
            "newest-first");
    });

    await t.test("exit retires observers and restores Maps footer behavior", async () => {
        await preview(() => { window.parent.retiredDebugBridge = EditorPreviewBridge; });
        // Map identity must remain available without player coordinates.
        await preview(() => { TardQuestWorldRuntime.player.x = Infinity; });
        await page.waitForFunction(() => Editor.testPreview.playerPosition ===
            null && ! document.getElementById("editorStatusContext").disabled);
        await page.locator("#testPreviewFrame").focus();
        assert.equal(await page.locator("#editorStatusContext").evaluate(el => {
            const rect = el.getBoundingClientRect();
            return document.elementFromPoint(
                rect.x + rect.width / 2, rect.y + rect.height / 2) === el;
        }), true);
        await page.locator("#editorStatusContext").click();
        await page.waitForFunction(() => document.getElementById(
            "testPreviewFrame").getAttribute("src") === "about:blank");
        assert.equal(await page.evaluate(() => Editor.getCurrentMap().name),
            "Next room");
        assert.equal(await page.locator("#editorStatusContext").isEnabled(),
            false);
        assert.match(await page.locator("#editorStatusContext").textContent(),
            /Next room$/);
        await page.waitForFunction(() => retiredDebugBridge.retired === true);
        assert.equal(await page.evaluate(() => retiredDebugBridge.stateTimer), null);
        assert.equal(await page.evaluate(() => Editor.testPreview.resizeObserver), null);
        await page.evaluate(() => Editor.updateEditorStatus({ x: 5, y: 9 }));
        assert.equal(await position(), "(5, 9)");
        assert.equal(await page.evaluate(() => JSON.stringify(
            Editor.getAuthoredWorldData()) === authoredDebugData), true);
    });
    await t.test("compact output setting persists across reloads and fresh Test entries", async () => {
        await page.locator('label[for="tabSettings"]').click();
        const select = page.locator("#editorBAStardOutputOrder");
        const clock = page.locator("#editorBAStardTimeFormat");
        await select.selectOption("newest-first");
        await clock.selectOption("12-hour");
        await select.focus();
        assert.equal(await page.evaluate(() => document.activeElement.id),
            "editorBAStardOutputOrder");
        const width = await select.boundingBox();
        assert.ok(width.width < 200);
        assert.ok((await page.locator('label[for="editorBAStardOutputOrder"]')
            .boundingBox()).width < 200);
        await page.reload();
        await page.waitForFunction(() => Editor.informationArchitecture.initialized);
        assert.equal(await select.inputValue(), "newest-first");
        assert.equal(await clock.inputValue(), "12-hour");
        await page.locator('label[for="tabTest"]').click();
        await page.waitForFunction(() => Editor.testPreview.isReady);
        await page.waitForFunction(() => document.getElementById(
            "knowledgeDebugStatus").textContent.includes("No active NPCs"));
        assert.equal(await page.locator("#scriptPreviewOutput").textContent(), "");
        assert.equal(await page.locator("#knowledgeDebugInfo").isVisible(), false);
        await page.evaluate(() => localStorage.setItem(
            "tardquest.editor.bastard.outputOrder", "invalid"));
        await page.reload();
        await page.waitForFunction(() => Editor.informationArchitecture.initialized);
        assert.equal(await select.inputValue(), "newest-first");
    });
    assert.deepEqual(errors, []);
});
