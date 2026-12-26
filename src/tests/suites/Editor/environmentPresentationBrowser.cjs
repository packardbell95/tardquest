"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("map environment presentation features work together in editor preview", {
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
    const browser = await launchEditorBrowser(browserType, context);
    context.after(async () => {
        await browser.close();
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);
    assert.match(await page.locator("#particleDirectionDial")
        .getAttribute("title"), /0° north.*90° east/);
    assert.equal(await page.locator("#particleHorizontalDirection")
        .getAttribute("type"), "number");

    await page.evaluate(() => {
        World.setPartyMemberDefinition(Editor.createDefinitionDefaults(
            "voiceTester", "Voice Tester"
        ));
        Editor.definitionEditing.selectedIds.partyMember = "voiceTester";
        window.voicePreviewCalls = [];
        SpeechSynthesizer.preview = (...args) =>
            window.voicePreviewCalls.push(["preview", ...args]);
        SpeechSynthesizer.stop = () => window.voicePreviewCalls.push(["stop"]);
    });
    await page.locator('label[for="tabDefinitions"]').click();
    await page.locator("label.editor-choice").filter({
        has: page.locator(
            'input[name="definition-type"][value="partyMember"]'
        ),
    }).click();
    for (const [id, value] of Object.entries({
        partyMemberVoicePitch: "101",
        partyMemberVoiceSpeed: "91",
        partyMemberVoiceMouth: "81",
        partyMemberVoiceThroat: "71",
    })) {
        await page.locator(`#${id}`).fill(value);
        await page.locator(`#${id}`).dispatchEvent("change");
    }
    await page.locator("#partyMemberVoicePreviewText").fill("Preview me");
    await page.locator("#partyMemberVoicePreviewText").dispatchEvent("input");
    await page.locator("#previewPartyMemberVoice").click();
    await page.locator("#stopPartyMemberVoicePreview").click();
    assert.deepEqual(await page.evaluate(() => ({
        voice: structuredClone(
            World.getPartyMemberDefinition("voiceTester").voice
        ),
        calls: structuredClone(window.voicePreviewCalls),
        persistedPreviewText: JSON.stringify(World.toData())
            .includes("Preview me"),
    })), {
        voice: { pitch: 101, speed: 91, mouth: 81, throat: 71 },
        calls: [
            ["preview", "Preview me",
                { pitch: 101, speed: 91, mouth: 81, throat: 71 }],
            ["stop"],
        ],
        persistedPreviewText: false,
    });

    await page.evaluate(() => {
        World.clear();
        const canvas = document.createElement("canvas");
        canvas.width = 8;
        canvas.height = 24;
        const drawing = canvas.getContext("2d");
        drawing.fillStyle = "#224466";
        drawing.fillRect(0, 0, 8, 8);
        drawing.fillStyle = "#6688aa";
        drawing.fillRect(0, 8, 8, 8);
        drawing.fillStyle = "#aaccee";
        drawing.fillRect(0, 16, 8, 8);
        const backgroundSource = canvas.toDataURL();
        World.setBackgroundDefinition({
            id: "storm", name: "Storm", src: canvas.toDataURL(),
            width: 8, height: 24, frameCount: 3, frameDelayMs: 80,
        });
        World.setBackgroundDefinition({
            id: "still", name: "Still", src: backgroundSource,
            width: 8, height: 8, frameCount: 1, frameDelayMs: 50,
        });
        const region = World.createRegion("Weather");
        const shortMap = World.createMap(region.id, "Short Room", 11, 11);
        const tallMap = World.createMap(region.id, "Tall Room", 11, 11);
        shortMap.renderPixelSize = 1;
        tallMap.renderPixelSize = 20;
        shortMap.setEntrance(5, 5, 0);
        tallMap.setEntrance(5, 5, 0);
        shortMap.backgroundId = "still";
        tallMap.ceilingHeight = 4;
        tallMap.backgroundId = "storm";
        Editor.selectMap(tallMap.id);
        Editor.updateMapBackgroundControl();
    });

    await page.locator('label[for="tabMap"]').click();
    await page.getByRole("tab", { name: "Properties" }).click();
    await page.locator("#mapCeilingHeight").fill("4");
    await page.locator("#mapCeilingHeight").dispatchEvent("change");
    await page.locator("#mapRenderPixelSize").fill("20");
    await page.locator("#mapRenderPixelSize").dispatchEvent("change");
    await page.locator("#mapBackground").selectOption("storm");
    await page.getByRole("tab", { name: "Edit" }).click();
    await page.locator(
        'input[name="map-edit-layer"][value="particles"]'
    ).check({ force: true });
    await page.locator(
        'input[name="map-edit-layer"][value="particles"]'
    ).dispatchEvent("change");
    const particleDefaults = await page.evaluate(() => ({
        state: structuredClone(Editor.mapEditing.particles),
        sizeMaximum: Number(document.getElementById("particleSize").max),
        untouchedDensity: Editor.getCurrentMap()
            .getCell(5, 4).atmosphericParticles.density,
    }));
    assert.deepEqual(particleDefaults, {
        state: {
            density: 0.1,
            color: "#3584e4",
            opacity: 0.5,
            size: 8,
            verticalSpeed: 4,
            horizontalDirection: 45,
            horizontalSpeed: 3,
            swayAmplitude: 0,
            swayFrequency: 0,
        },
        sizeMaximum: 16,
        untouchedDensity: 0,
    });
    await page.locator("#mapBrushStrength").fill("1");
    await page.locator("#mapBrushStrength").dispatchEvent("input");
    const particleValues = {
        particleDensity: "0.75",
        particleOpacity: "0.8",
        particleSize: "4",
        particleVerticalSpeed: "-2",
        particleHorizontalDirection: "45",
        particleHorizontalSpeed: "2",
        particleSwayAmplitude: "0.2",
        particleSwayFrequency: "3",
    };
    await page.locator("#particleColor").fill("#6699ff");
    await page.locator("#particleColor").dispatchEvent("change");
    for (const [id, value] of Object.entries(particleValues)) {
        await page.locator(`#${id}`).fill(value);
        await page.locator(`#${id}`).dispatchEvent("input");
        await page.locator(`#${id}`).dispatchEvent("change");
    }

    const authored = await page.evaluate(() => {
        Editor.applyMapBrush(5, 4);
        const tallMap = Editor.getCurrentMap();
        const painted = structuredClone(
            tallMap.getCell(5, 4).atmosphericParticles
        );
        Editor.mapEditing.particles.density = 0.1;
        Editor.sampleAtmosphericParticles(5, 4);
        const sampled = structuredClone(Editor.mapEditing.particles);
        Editor.applyMapEraser(5, 4);
        const erased = structuredClone(
            tallMap.getCell(5, 4).atmosphericParticles
        );
        Editor.applyMapBrush(5, 4);
        const result = {
            painted, sampled, erased,
            active: tallMap.hasActiveAtmosphericParticles(),
            count: tallMap.activeAtmosphericParticleCellCount,
            ceilingHeight: tallMap.ceilingHeight,
            renderPixelSize: tallMap.renderPixelSize,
            backgroundId: tallMap.backgroundId,
            serialized: tallMap.toData().cells[4][5].atmosphericParticles,
            hasLegacySchema: Object.hasOwn(
                tallMap.toData().cells[4][5], "precipitation"
            ),
        };
        return result;
    });
    assert.equal(authored.painted.density, 0.75);
    assert.deepEqual(authored.painted.color, { r: 0.4, g: 0.6, b: 1 });
    assert.equal(authored.painted.opacity, 0.8);
    assert.equal(authored.painted.size, 4);
    assert.equal(authored.painted.verticalSpeed, -2);
    assert.ok(Math.abs(authored.painted.horizontalVelocity.x - Math.SQRT2) <
        1e-9);
    assert.ok(Math.abs(authored.painted.horizontalVelocity.y + Math.SQRT2) <
        1e-9);
    assert.equal(authored.painted.sway.amplitude, 0.2);
    assert.equal(authored.painted.sway.frequency, 3);
    assert.equal(authored.sampled.horizontalDirection, 45);
    assert.ok(Math.abs(authored.sampled.horizontalSpeed - 2) < 1e-9);
    assert.equal(authored.erased.density, 0);
    assert.equal(authored.erased.size, 4);
    assert.equal(authored.active, true);
    assert.equal(authored.count, 1);
    assert.equal(authored.ceilingHeight, 4);
    assert.equal(authored.renderPixelSize, 20);
    assert.equal(authored.backgroundId, "storm");
    assert.deepEqual(authored.serialized, authored.painted);
    assert.equal(authored.hasLegacySchema, false);

    const particleGeometry = async () => page.locator(
        ".particle-preview-marker"
    ).evaluate(marker => {
        const markerBox = marker.getBoundingClientRect();
        const cellBox = marker.closest(".cell").getBoundingClientRect();
        return {
            centeredX: Math.abs((markerBox.left + markerBox.right) / 2 -
                (cellBox.left + cellBox.right) / 2) < 0.51,
            centeredY: Math.abs((markerBox.top + markerBox.bottom) / 2 -
                (cellBox.top + cellBox.bottom) / 2) < 0.51,
            bounded: markerBox.left >= cellBox.left - 0.01 &&
                markerBox.right <= cellBox.right + 0.01 &&
                markerBox.top >= cellBox.top - 0.01 &&
                markerBox.bottom <= cellBox.bottom + 0.01,
            cellWidth: cellBox.width,
        };
    });
    const wideParticle = await particleGeometry();
    await page.setViewportSize({ width: 720, height: 650 });
    await page.waitForTimeout(50);
    const narrowParticle = await particleGeometry();
    await page.setViewportSize({ width: 1440, height: 1100 });
    await page.waitForTimeout(50);
    const restoredParticle = await particleGeometry();
    for (const geometry of [wideParticle, narrowParticle, restoredParticle]) {
        assert.equal(geometry.centeredX, true);
        assert.equal(geometry.centeredY, true);
        assert.equal(geometry.bounded, true);
    }
    assert.notEqual(wideParticle.cellWidth, narrowParticle.cellWidth);
    assert.equal(wideParticle.cellWidth, restoredParticle.cellWidth);
    await page.evaluate(() => Editor.selectMap(
        World.maps.find(map => map.name === "Short Room").id
    ));

    const navigation = page.waitForEvent("framenavigated", frame =>
        frame.url().includes("editorPreview=1"));
    await page.locator('label[for="tabTest"]').click();
    const frame = await navigation;
    await frame.waitForFunction(() => window.TardQuestEditorPreviewRuntime &&
        MAP?.name === "Short Room" &&
        SceneRenderer.backgroundDefinition?.id === "still" &&
        Portrait.images.inventory && Portrait.images.settings);

    const initialMap = await frame.evaluate(async () => {
        const before = SceneRenderer.getBackgroundFrameIndex();
        await new Promise(resolve => setTimeout(resolve, 120));
        return {
            mapHeight: MAP.ceilingHeight,
            rendererHeight: SceneRenderer.ceilingHeight,
            renderPixelSize: MAP.renderPixelSize,
            rendererPixelSize: SceneRenderer.stripWidth,
            animated: SceneRenderer.hasAnimatedBackground(),
            frameBefore: before,
            frameAfter: SceneRenderer.getBackgroundFrameIndex(),
        };
    });
    assert.deepEqual(initialMap, {
        mapHeight: 1,
        rendererHeight: 1,
        renderPixelSize: 1,
        rendererPixelSize: 1,
        animated: false,
        frameBefore: 0,
        frameAfter: 0,
    });

    const staticBackgroundRefresh = await frame.evaluate(async () => {
        const sourceCanvas = document.createElement("canvas");
        sourceCanvas.width = 8;
        sourceCanvas.height = 8;
        const sourceContext = sourceCanvas.getContext("2d");
        sourceContext.fillStyle = "#f01020";
        sourceContext.fillRect(0, 0, 8, 8);
        const image = new Image();
        const loaded = new Promise((resolve, reject) => {
            image.addEventListener("load", resolve, { once: true });
            image.addEventListener("error", reject, { once: true });
        });
        SceneRenderer.clearBackgroundImage();
        SceneRenderer.setBackgroundImage(image, {
            id: "delayed-static-test",
            frameCount: 1,
            frameDelayMs: 100,
        });
        render();
        const readPixel = () => [...SceneRenderer.sceneContext.getImageData(
            Math.floor(SceneRenderer.displayWidth / 2), 0, 1, 1
        ).data];
        const before = readPixel();
        const playerBefore = { x: playerEntity.x, y: playerEntity.y,
            direction: playerEntity.direction };
        image.src = sourceCanvas.toDataURL();
        await loaded;
        await new Promise(resolve => requestAnimationFrame(() =>
            requestAnimationFrame(resolve)));
        return {
            before,
            after: readPixel(),
            playerBefore,
            playerAfter: { x: playerEntity.x, y: playerEntity.y,
                direction: playerEntity.direction },
            animationFrameId: SceneRenderer.animationFrameId,
        };
    });
    assert.notDeepEqual(staticBackgroundRefresh.after,
        staticBackgroundRefresh.before);
    assert.ok(staticBackgroundRefresh.after[0] > 200);
    assert.ok(staticBackgroundRefresh.after[1] < 50);
    assert.deepEqual(staticBackgroundRefresh.playerAfter,
        staticBackgroundRefresh.playerBefore);
    assert.equal(staticBackgroundRefresh.animationFrameId, null);

    await frame.evaluate(() => TardQuestWorldRuntime.teleport({
            mapName: "Tall Room", x: 5, y: 5, facing: "north",
        }));
    await frame.waitForFunction(() => MAP?.name === "Tall Room" &&
        SceneRenderer.ceilingHeight === 4 &&
        SceneRenderer.hasAnimatedBackground());
    const tallMap = await frame.evaluate(() => {
        const state = SceneRenderer.getAtmosphericParticleFrameState(
            MAP, { x: 5.5, y: 5.5, angle: 0 }, 5
        );
        const previousSightDistance = SceneRenderer.currentSightDistance;
        const previousSightSensitivity = SceneRenderer.currentSightSensitivity;
        for (const x of [6, 8, 10]) {
            MAP.updateCell(x, 5, {
                ambientLight: { r: 0, g: 0, b: 0 },
            });
        }
        SceneRenderer.createEnvironmentMap(MAP);
        SceneRenderer.dynamicLightsByCell = new Array(MAP.width * MAP.height);
        SceneRenderer.currentSightDistance = 6;
        SceneRenderer.currentSightSensitivity = 1;
        const visibilitySamples = [6, 8, 10].map(x =>
            SceneRenderer.getAtmosphericParticleCellVisibility(
                x, 5, { x: 5.5, y: 5.5 }, 0
            ));
        MAP.updateCell(10, 5, {
            ambientLight: { r: 0.8, g: 0.2, b: 0.1 },
        });
        SceneRenderer.createEnvironmentMap(MAP);
        SceneRenderer.currentSightDistance = 3;
        const staticLightReveal =
            SceneRenderer.getAtmosphericParticleCellVisibility(
                10, 5, { x: 5.5, y: 5.5 }, 0
            );
        SceneRenderer.currentSightDistance = previousSightDistance;
        SceneRenderer.currentSightSensitivity = previousSightSensitivity;
        return {
            mapHeight: MAP.ceilingHeight,
            rendererHeight: SceneRenderer.ceilingHeight,
            renderPixelSize: MAP.renderPixelSize,
            rendererPixelSize: SceneRenderer.stripWidth,
            particles: structuredClone(
                MAP.getCell(5, 4).atmosphericParticles
            ),
            particlesVisible: state.visible,
            particlesAnimated: state.animated,
            particleSizes: [0.5, 2, 8].map(depth =>
                SceneRenderer.getAtmosphericParticleRasterSize(8, depth)),
            visibilitySamples,
            staticLightReveal,
            animatedBackground: SceneRenderer.hasAnimatedBackground(),
            frameCount: SceneRenderer.backgroundDefinition.frameCount,
            frameDelayMs: SceneRenderer.backgroundDefinition.frameDelayMs,
            startedAtMs: SceneRenderer.backgroundStartedAtMs,
            firstFrame: SceneRenderer.getBackgroundFrameIndex(),
        };
    });
    assert.deepEqual({
        mapHeight: tallMap.mapHeight,
        rendererHeight: tallMap.rendererHeight,
        renderPixelSize: tallMap.renderPixelSize,
        rendererPixelSize: tallMap.rendererPixelSize,
        particles: tallMap.particles,
        particlesVisible: tallMap.particlesVisible,
        particlesAnimated: tallMap.particlesAnimated,
        particleSizes: tallMap.particleSizes,
        animatedBackground: tallMap.animatedBackground,
        frameCount: tallMap.frameCount,
        frameDelayMs: tallMap.frameDelayMs,
    }, {
        mapHeight: 4,
        rendererHeight: 4,
        renderPixelSize: 20,
        rendererPixelSize: 20,
        particles: authored.painted,
        particlesVisible: true,
        particlesAnimated: true,
        particleSizes: [8, 4, 1],
        animatedBackground: true,
        frameCount: 3,
        frameDelayMs: 80,
    });
    assert.ok(tallMap.visibilitySamples[0] > tallMap.visibilitySamples[1]);
    assert.ok(tallMap.visibilitySamples[1] > tallMap.visibilitySamples[2]);
    assert.ok(tallMap.visibilitySamples[2] > 0);
    assert.ok(tallMap.staticLightReveal > 0);
    await frame.waitForFunction(firstFrame =>
        SceneRenderer.getBackgroundFrameIndex() !== firstFrame,
    tallMap.firstFrame);
    const backgroundLoop = await frame.evaluate(({ startedAtMs, delayMs }) => ({
        last: SceneRenderer.getBackgroundFrameIndex(
            startedAtMs + delayMs * 2
        ),
        looped: SceneRenderer.getBackgroundFrameIndex(
            startedAtMs + delayMs * 3
        ),
    }), {
        startedAtMs: tallMap.startedAtMs,
        delayMs: tallMap.frameDelayMs,
    });
    assert.deepEqual(backgroundLoop, { last: 2, looped: 0 });

    const returnedMap = await frame.evaluate(async () => {
        await TardQuestWorldRuntime.teleport({
            mapName: "Short Room", x: 5, y: 5, facing: "north",
        });
        return {
            mapHeight: MAP.ceilingHeight,
            rendererHeight: SceneRenderer.ceilingHeight,
            renderPixelSize: MAP.renderPixelSize,
            rendererPixelSize: SceneRenderer.stripWidth,
            backgroundId: SceneRenderer.backgroundDefinition?.id,
            animated: SceneRenderer.hasAnimatedBackground(),
        };
    });
    assert.deepEqual(returnedMap, {
        mapHeight: 1,
        rendererHeight: 1,
        renderPixelSize: 1,
        rendererPixelSize: 1,
        backgroundId: "still",
        animated: false,
    });

    await frame.evaluate(() => {
        window.portraitAnimationStarts = [];
        const startAnimation = Portrait.startAnimation.bind(Portrait);
        Portrait.startAnimation = (name, options) => {
            window.portraitAnimationStarts.push(name);
            return startAnimation(name, options);
        };
        menu.closeAll();
        playerEntity.leader.traits.canUse = true;
        SystemMenus.openInventory();
    });
    const inventoryStart = await frame.evaluate(() => ({
        requested: Portrait.requestedAnimationName,
        startedAtMs: Portrait.frameStartedAtMs,
        frame: Portrait.frame,
        starts: [...window.portraitAnimationStarts],
    }));
    assert.equal(inventoryStart.requested, "inventory");
    assert.deepEqual(inventoryStart.starts, ["inventory"]);
    await frame.getByRole("button", { name: "Items", exact: true }).click();
    const itemsState = await frame.evaluate(() => ({
        title: menu.getFullTitle(),
        requested: Portrait.requestedAnimationName,
        startedAtMs: Portrait.frameStartedAtMs,
        frame: Portrait.frame,
        starts: [...window.portraitAnimationStarts],
    }));
    assert.equal(itemsState.title, "INVENTORY > ITEMS");
    assert.equal(itemsState.requested, "inventory");
    assert.deepEqual(itemsState.starts, ["inventory"]);
    assert.ok(itemsState.frame >= inventoryStart.frame);

    await frame.getByRole("button", { name: "[Back]", exact: true }).click();
    await frame.getByRole("button", { name: "Equipment", exact: true }).click();
    const equipmentState = await frame.evaluate(() => ({
        title: menu.getFullTitle(),
        requested: Portrait.requestedAnimationName,
        startedAtMs: Portrait.frameStartedAtMs,
        starts: [...window.portraitAnimationStarts],
    }));
    assert.equal(equipmentState.title, "INVENTORY > EQUIPMENT");
    assert.equal(equipmentState.requested, "inventory");
    assert.deepEqual(equipmentState.starts, ["inventory"]);

    const replacement = await frame.evaluate(() => {
        menu.closeAll();
        SystemMenus.openSettings();
        return {
            requested: Portrait.requestedAnimationName,
            startedAtMs: Portrait.frameStartedAtMs,
            starts: [...window.portraitAnimationStarts],
        };
    });
    assert.equal(replacement.requested, "settings");
    assert.deepEqual(replacement.starts, ["inventory", "settings"]);
    const reopened = await frame.evaluate(() => {
        menu.closeAll();
        playerEntity.leader.traits.canUse = true;
        SystemMenus.openInventory();
        return {
            requested: Portrait.requestedAnimationName,
            startedAtMs: Portrait.frameStartedAtMs,
            starts: [...window.portraitAnimationStarts],
        };
    });
    assert.equal(reopened.requested, "inventory");
    assert.deepEqual(reopened.starts, ["inventory", "settings", "inventory"]);
    await frame.evaluate(() => menu.closeAll());

    assert.deepEqual(await frame.evaluate(() => [
        World.maps.find(map => map.name === "Short Room").ceilingHeight,
        World.maps.find(map => map.name === "Tall Room").ceilingHeight,
        MAP.ceilingHeight,
        World.maps.find(map => map.name === "Short Room").renderPixelSize,
        World.maps.find(map => map.name === "Tall Room").renderPixelSize,
        MAP.renderPixelSize,
    ]), [1, 4, 1, 1, 20, 1]);
    assert.deepEqual(errors, []);
});
