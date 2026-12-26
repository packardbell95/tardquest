"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let chromium;
try {
    const playwright = require("playwright");
    chromium = playwright[process.env.BASTARD_BROWSER || "chromium"];
} catch {
    // We keep browser tooling optional for the game's dependency-free tests.
}

test("scripted movement in the actual editor preview", {
    skip: ! chromium && "Install Playwright to run browser checks.",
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
    context.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    const browser = await chromium.launch({
        executablePath: process.env.BASTARD_BROWSER_EXECUTABLE || undefined,
        headless: true,
        args: ["--no-sandbox", "--disable-dev-shm-usage"],
        firefoxUserPrefs: { "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0 },
    });
    context.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);
    await page.evaluate(() => {
        World.clear();
        const region = World.createRegion("Test");
        const map = World.createMap(region.id, "Movement", 9, 9);
        World.setEntityDefinition({ id: "guard", name: "Guard",
            scripts: { common: { source: "" }, events: {
                movePlan: { source: 'return cell at 6 4' },
                beforeMove: { source: "increment turns by 1" },
                touch: { source: 'print "Guard"' },
            } } });
        map.addEntityPlacement("guard", 2, 4, { id: "first", direction: 1 });
        map.addEntityPlacement("guard", 2, 6, { id: "second", direction: 1 });
        map.setEntrance(4, 4, 0);
        Editor.currentMapId = map.id;
        Editor.currentRegionId = region.id;
        Editor.definitionEditing.type = "entity";
        Editor.selectDefinition("guard");
    });
    await page.locator('label[for="tabDefinitions"]').click();
    assert.equal(await page.locator("#definitionSource_movePlan").count(), 1);
    assert.equal(await page.locator("#definitionSource_act").count(), 1);
    assert.equal(await page.locator("#definitionSource_beforeMove").count(), 1);
    assert.equal(await page.locator("#definitionSource_afterMove").count(), 1);
    assert.match(await page.locator(".entity-script-help").first().textContent(),
        /planning.*Before Move.*After Move/i);
    for (const eventName of [
        "sightEnter", "sightChange", "sightLeave", "hear",
    ]) {
        assert.equal(await page.locator(
            `#definitionSource_${eventName}`
        ).count(), 1);
    }
    await selectScriptSection(page, "#definitionSource_sightEnter");
    await selectScriptSection(page, "#definitionSource_sightEnter");
    await page.locator("#definitionSource_sightEnter").fill(
        "print \"Spotted {{ entity name target }}\""
    );
    assert.equal(await page.evaluate(() => World.getEntityDefinition("guard")
        .scripts.events.sightEnter.source),
    "print \"Spotted {{ entity name target }}\"");
    assert.equal(await page.locator("#definitionSource_touch").inputValue(),
        'print "Guard"');
    await page.locator('label[for="tabMap"]').click();
    await page.evaluate(() => {
        Editor.setMapEditingTool("select");
        Editor.mapSelection.entityPlacementId = "first";
        Editor.mapSelection.x = 2;
        Editor.mapSelection.y = 4;
        Editor.updateMapEntityInspector();
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 32;
        canvas.getContext("2d").fillRect(0, 0, 32, 32);
        const src = canvas.toDataURL();
        World.setImageDefinition({
            id: "custom-image", name: "Custom Image", src,
            width: 32, height: 32, mimeType: "image/png",
        });
        for (const [id, type] of [["custom", "billboard"],
            ["shadow", "surface"]]) {
            World.setSpriteDefinition({
                ...Editor.createSpriteDefaults(), id, name: id,
                type, plane: "floor",
                lods: [{frames: {idle: [{imageId: "custom-image"}]}}],
            });
        }
        World.setEntityDefinition({ ...World.getEntityDefinition("guard"),
            spriteIds: ["custom", "shadow"] });
        Editor.updateMapEntityInspector();
    });
    await page.locator("#mapEntityName").fill("Custom Guard");
    await page.locator("#mapEntityName").press("Tab");
    for (const tag of ["friendly", "guard"]) {
        await page.locator("#mapEntityNewTag").fill(tag);
        await page.locator("#mapEntityAddTag").click();
    }
    await page.locator("#mapEntitySprite").selectOption(["custom", "shadow"]);
    await page.locator("#mapEntityId").fill("named_guard");
    await page.locator("#mapEntityId").press("Tab");
    assert.equal(await page.locator("#entitySource_beforeMove").count(), 1);
    assert.equal(await page.locator("#entitySource_afterMove").count(), 1);
    assert.equal(await page.locator("#entitySource_act").count(), 1);
    assert.equal(await page.evaluate(() => Editor.mapSelection.entityPlacementId),
        "named_guard");
    await page.evaluate(() => {
        const map = Editor.getCurrentMap();
        const added = map.addEntityPlacement("guard", 1, 1);
        if (! /^entity_\d+$/.test(added.id)) {
            throw new Error("Generated ID must use underscores");
        }
        map.removeEntityPlacement(added.id);
        const restored = GameMap.fromData(map.toData());
        if (restored.getEntityPlacement("named_guard").properties.name !==
            "Custom Guard") {
            throw new Error("Placement overrides did not serialize");
        }
    });
    await page.locator('label[for="tabTest"]').click();
    const frame = {
        evaluate: (callback, argument) => page.locator("#testPreviewFrame").evaluate(
            async (element, { source, argument }) => {
                try { return await element.contentWindow.eval(`(${source})`)(argument); }
                catch (error) { throw new Error(error.message); }
            },
            { source: callback.toString(), argument }),
        waitForFunction: (callback, argument, options) => page.waitForFunction(
            ({ source, argument }) => {
                try { return document.getElementById("testPreviewFrame").contentWindow.eval(`(${source})`)(argument); }
                catch { return false; }
            }, { source: callback.toString(), argument }, options),
    };
    await frame.waitForFunction(() => window.TardQuestEditorPreviewRuntime && World.maps.length > 0);
    assert.equal(await frame.evaluate(() => MAP.entities.find(
        entity => entity.placementId === "named_guard").name), "Custom Guard");
    assert.deepEqual(await frame.evaluate(() => MAP.entities.find(
        entity => entity.placementId === "named_guard").tags), ["friendly", "guard"]);
    assert.deepEqual(await frame.evaluate(() => MAP.entities.find(
        entity => entity.placementId === "named_guard").spriteIds), ["custom", "shadow"]);
    await frame.waitForFunction(() =>
        SceneRenderer.spriteCanvasById.custom?.[0]);
    assert.deepEqual(await frame.evaluate(() => {
        SceneRenderer.syncSprites({});
        const entity = MAP.entities.find(item =>
            item.placementId === "named_guard");
        return {
            billboard: SceneRenderer.sprites.some(sprite =>
                sprite.entity === entity && sprite.spriteId === "custom"),
            surface: [...SceneRenderer.surfaceSpritesByCell.values()]
                .flat().some(sprite => sprite.entity === entity &&
                    sprite.spriteId === "shadow"),
            loaded: !!SceneRenderer.spriteImageDataById.custom?.[0],
        };
    }), { billboard: true, surface: true, loaded: true });
    assert.deepEqual(await frame.evaluate(() => MAP.entities.find(
        entity => entity.placementId === "second").spriteIds),
        ["custom", "shadow"]);
    const first = await frame.evaluate(() => {
        menu.closeAll();
        MAP.moveEntities();
        const entities = MAP.entities.filter(entity => entity.placementId);
        return entities.map(entity => ({ id: entity.placementId, x: entity.x,
            y: entity.y, state: scriptEventBridge.inspectEntity(MAP.id,
                entity.placementId) }));
    });
    assert.ok(first.find(entity => entity.id === "named_guard").x > 2);
    const turnCounts = await frame.evaluate(() => MAP.entities
        .filter(entity => ["named_guard", "second"].includes(
            entity.placementId)).map(entity =>
            scriptEventBridge.inspectEntity(MAP.id, entity.placementId)));
    assert.deepEqual(turnCounts.map(state => state.variables.turns), [1, 1]);
    await frame.evaluate(() => MAP.moveEntities());
    assert.deepEqual(await frame.evaluate(() => MAP.entities
        .filter(entity => ["named_guard", "second"].includes(
            entity.placementId)).map(entity =>
            scriptEventBridge.inspectEntity(MAP.id, entity.placementId)
                .variables.turns)), [1, 2]);
    const repeats = await frame.evaluate(() => {
        const before = JSON.stringify(scriptEventBridge.inspectEntity(MAP.id, "named_guard"));
        EntityMovementPlanner.planMovement(MAP);
        EntityMovementPlanner.planMovement(MAP);
        return before === JSON.stringify(scriptEventBridge.inspectEntity(MAP.id, "named_guard"));
    });
    assert.equal(repeats, true);
    await page.locator('label[for="tabDefinitions"]').click();
    await selectScriptSection(page, "#definitionSource_movePlan");
    await selectScriptSection(page, "#definitionSource_movePlan");
    await page.locator("#definitionSource_movePlan").fill('return @player');
    await page.locator('label[for="tabTest"]').click();
    await frame.waitForFunction(() => World.getEntityDefinition("guard")
        .scripts.events.movePlan.source.includes("@player"));
    await frame.evaluate(() => { menu.closeAll(); MAP.moveEntities(); });
    await frame.evaluate(() => {
        const placement = MAP.entityPlacements.find(item => item.id === "named_guard");
        placement.scripts.events.movePlan = { source: "return false" };
        scriptEventBridge.apply(World, MAP, playerEntity, true);
        const before = MAP.entities.find(entity => entity.placementId === "named_guard");
        window.waitPosition = { x: before.x, y: before.y };
        MAP.moveEntities();
    });
    assert.equal(await frame.evaluate(() => {
        const entity = MAP.entities.find(item => item.placementId === "named_guard");
        return entity.x === waitPosition.x && entity.y === waitPosition.y &&
            ! entity.hasTarget();
    }), true);
    await frame.evaluate(() => {
        const placement = MAP.entityPlacements.find(item => item.id === "named_guard");
        placement.scripts.events.movePlan = { source: 'return "0, 0"' };
        scriptEventBridge.apply(World, MAP, playerEntity, true);
        MAP.moveEntities();
    });
    assert.equal(await frame.evaluate(() => {
        const entity = MAP.entities.find(item => item.placementId === "named_guard");
        return entity.target.x === 0 && entity.target.y === 0;
    }), true);
    await frame.evaluate(() => {
        const placement = MAP.entityPlacements.find(item => item.id === "named_guard");
        placement.scripts.events.movePlan = { source: 'return "continue"' };
        scriptEventBridge.apply(World, MAP, playerEntity, true);
        MAP.moveEntities();
    });
    assert.equal(await frame.evaluate(() => MAP.entities.find(
        item => item.placementId === "named_guard").target.x), 0);

    await context.test("sprite commands preserve layers and instance state", async () => {
        const source = 'remove sprite @named_guard "shadow" ' +
            'set sawPlayer to @player exists';
        await frame.evaluate(source => {
            const placement = MAP.getEntityPlacement("named_guard");
            placement.scripts.events.touch = { source };
            scriptEventBridge.apply(World, MAP, playerEntity, true);
            MAP.entities.find(entity => entity.placementId === "named_guard")
                .onTouch(MAP, playerEntity);
        }, source);
        assert.deepEqual(await frame.evaluate(() => MAP.entities.find(
            entity => entity.placementId === "named_guard").spriteIds), ["custom"]);
        assert.equal(await frame.evaluate(() => scriptEventBridge.inspectEntity(
            MAP.id, "named_guard").variables.sawPlayer), true);
        await frame.evaluate(async () => {
            await TardQuestEditorPreviewRuntime.applyWorld({ worldData: World.toData(),
                startMapId: MAP.id, preserveState: true });
        });
        assert.deepEqual(await frame.evaluate(() => MAP.entities.find(
            entity => entity.placementId === "named_guard").spriteIds), ["custom"]);
        await frame.evaluate(() => {
            MAP.getEntityPlacement("named_guard").scripts.events.touch = {
                source: 'add sprite @named_guard "shadow" ' +
                    'add sprite @named_guard "shadow"',
            };
            scriptEventBridge.apply(World, MAP, playerEntity, true);
            MAP.entities.find(entity => entity.placementId === "named_guard")
                .onTouch(MAP, playerEntity);
        });
        assert.deepEqual(await frame.evaluate(() => MAP.entities.find(
            entity => entity.placementId === "named_guard").spriteIds),
        ["custom", "shadow"]);
        await frame.evaluate(() => {
            MAP.getEntityPlacement("named_guard").scripts.events.touch = {
                source: 'set sprite @named_guard "shadow" ' +
                    'call add sprite false "custom" into accepted',
            };
            scriptEventBridge.apply(World, MAP, playerEntity, true);
            MAP.entities.find(entity => entity.placementId === "named_guard")
                .onTouch(MAP, playerEntity);
        });
        assert.deepEqual(await frame.evaluate(() => MAP.entities.find(
            entity => entity.placementId === "named_guard").spriteIds), ["shadow"]);
        assert.equal(await frame.evaluate(() => scriptEventBridge.inspectEntity(
            MAP.id, "named_guard").variables.accepted), false);
        assert.deepEqual(await frame.evaluate(() =>
            World.getEntityDefinition("guard").spriteIds), ["custom", "shadow"]);
        const playerSprites = await frame.evaluate(() => [...playerEntity.spriteIds]);
        await frame.evaluate(() => {
            MAP.getEntityPlacement("named_guard").scripts.events.touch = {
                source: "set actorReference to actor " +
                    'add sprite actorReference "shadow"',
            };
            scriptEventBridge.apply(World, MAP, playerEntity, true);
            MAP.entities.find(entity => entity.placementId === "named_guard")
                .onTouch(MAP, playerEntity);
        });
        assert.equal(await frame.evaluate(() =>
            playerEntity.spriteIds.includes("shadow")), true);
        await frame.evaluate(async () => {
            await TardQuestEditorPreviewRuntime.applyWorld({ worldData: World.toData(),
                startMapId: MAP.id, preserveState: true });
        });
        assert.equal(await frame.evaluate(() =>
            playerEntity.spriteIds.includes("shadow")), true);
        await frame.evaluate(async () => {
            await TardQuestEditorPreviewRuntime.applyWorld({ worldData: World.toData(),
                startMapId: MAP.id, preserveState: false });
        });
        assert.deepEqual(await frame.evaluate(() => MAP.entities.find(
            entity => entity.placementId === "named_guard").spriteIds),
        ["custom", "shadow"]);
        assert.deepEqual(await frame.evaluate(() => playerEntity.spriteIds),
            playerSprites);
    });

    await context.test("live script music transport and editor ownership", async () => {
        const wave = Buffer.alloc(44 + 160000);
        wave.write("RIFF", 0);
        wave.writeUInt32LE(wave.length - 8, 4);
        wave.write("WAVEfmt ", 8);
        wave.writeUInt32LE(16, 16);
        wave.writeUInt16LE(1, 20);
        wave.writeUInt16LE(1, 22);
        wave.writeUInt32LE(8000, 24);
        wave.writeUInt32LE(16000, 28);
        wave.writeUInt16LE(2, 32);
        wave.writeUInt16LE(16, 34);
        wave.write("data", 36);
        wave.writeUInt32LE(160000, 40);
        await page.evaluate(src => {
            World.setMusicDefinition({ id: "boss", name: "Boss", src });
            World.setSoundEffectDefinition({ id: "door", name: "Door", src });
        }, `data:audio/wav;base64,${wave.toString("base64")}`);
        await frame.evaluate(src => {
            World.setMusicDefinition({ id: "boss", name: "Boss", src });
            World.setSoundEffectDefinition({ id: "door", name: "Door", src });
            MAP.getEntityPlacement("named_guard").scripts.events.touch = {
                source: 'play music "boss" play sound "door" at volume 0.5',
            };
            scriptEventBridge.audio.setActive(true);
            scriptEventBridge.apply(World, MAP, playerEntity, true);
            MAP.entities.find(entity => entity.placementId === "named_guard")
                .onTouch(MAP, playerEntity);
        }, `data:audio/wav;base64,${wave.toString("base64")}`);
        await page.locator("#testPreviewFrame").click({ position: { x: 10, y: 10 } });
        await frame.waitForFunction(() => ! previewMapMusic.audio.paused);
        assert.equal(await frame.evaluate(() => previewMapMusic.trackId), "boss");
        await frame.evaluate(() => {
            previewMapMusic.audio.currentTime = 2;
            window.testMusicAudio = previewMapMusic.audio;
            MAP.getEntityPlacement("named_guard").scripts.events.touch = {
                source: "pause music",
            };
            scriptEventBridge.apply(World, MAP, playerEntity, true);
            MAP.entities.find(entity => entity.placementId === "named_guard")
                .onTouch(MAP, playerEntity);
        });
        assert.equal(await frame.evaluate(() => previewMapMusic.audio.paused), true);
        await frame.evaluate(() => { window.parent.retiredMusic = previewMapMusic.audio; });
        await page.locator('label[for="tabSettings"]').click();
        assert.equal(await page.evaluate(() => retiredMusic.paused), true);
        await page.locator('label[for="tabTest"]').click();
        await page.waitForFunction(() => Editor.testPreview.isReady);
        assert.equal(await frame.evaluate(() => previewMapMusic.trackId), null);
        assert.equal(await frame.evaluate(() => typeof window.testMusicAudio), "undefined");
        await frame.evaluate(() => {
            menu.closeAll();
            MAP.getEntityPlacement("named_guard").scripts.events.touch = {
                source: 'play music "boss"',
            };
            scriptEventBridge.apply(World, MAP, playerEntity, true);
            MAP.entities.find(entity => entity.placementId === "named_guard")
                .onTouch(MAP, playerEntity);
        });
        await page.locator("#testPreviewFrame").click({ position: { x: 10, y: 10 } });
        await frame.waitForFunction(() => ! previewMapMusic.audio.paused);
        assert.equal(await frame.evaluate(() => previewMapMusic.audio.currentTime < 2), true);
        await frame.evaluate(() => {
            MAP.getEntityPlacement("named_guard").scripts.events.touch = {
                source: "stop music",
            };
            scriptEventBridge.apply(World, MAP, playerEntity, true);
            MAP.entities.find(entity => entity.placementId === "named_guard")
                .onTouch(MAP, playerEntity);
        });
        assert.equal(await frame.evaluate(() => previewMapMusic.audio.currentTime), 0);
        assert.equal(await frame.evaluate(() => previewMapMusic.audio.paused), true);
    });
    assert.deepEqual(errors, []);
});
