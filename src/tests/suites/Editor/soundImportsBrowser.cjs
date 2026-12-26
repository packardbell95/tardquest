"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { getEditorBrowser, launchEditorBrowser } = require("../../helpers/editorBrowser.cjs");
const browserType = getEditorBrowser();

test("sound imports in the actual editor page", {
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
    await page.waitForFunction(() => Editor.world?.maps.length > 0);
    await page.locator('label[for="tabImages"]').click();
    await page.locator(
        '#assetNavigation [data-editor-tab="tabSounds"]'
    ).click();
    await page.evaluate(() => {
        window.showOpenFilePicker = undefined;
        window.showDirectoryPicker = undefined;
    });
    const wave = Buffer.alloc(44 + 1600);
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
    wave.writeUInt32LE(1600, 40);
    const payload = name => ({ name, mimeType: "audio/wav", buffer: wave });
    const upload = async (button, files) => {
        const pending = page.waitForEvent("filechooser");
        await button.click();
        await (await pending).setFiles(files);
        await page.waitForFunction(() => ! Editor.soundEditing.busy);
    };
    await context.test("section order and audio file import with editable identity",
        async () => {
            assert.deepEqual(await page.locator("header nav .tab")
                .evaluateAll(labels => labels.map(label => label.htmlFor)),
                ["tabWorld", "tabImages", "tabDefinitions",
                    "tabMap", "tabTest", "tabSettings"]);
            await upload(page.locator("#loadSoundFiles"), [
                payload("Door Open.wav"), payload("Door Open.ogg"),
            ]);
            assert.equal(await page.locator("#soundList option").count(), 2);
            assert.equal(await page.evaluate(() =>
                World.getSoundEffectDefinition("door-open").name), "Door Open");
            await page.waitForFunction(() =>
                document.querySelector("#soundEditor audio").readyState > 0);
            assert.equal(await page.evaluate(() =>
                World.getSoundEffectDefinition("door-open").durationSeconds), 0.1);
            assert.equal(await page.locator(
                '[data-spatial-property="diegetic"]'
            ).count(), 0);
            for (const property of ["distanceLoss",
                "minimumAudibleAmplitude", "wallTransmission"]) {
                assert.equal(await page.locator(
                    `[data-spatial-property="${property}"]`
                ).count(), 0);
            }
            assert.equal(await page.locator(
                '[data-sound-property="recognitionThreshold"]'
            ).count(), 0);
            const wideLayout = await page.evaluate(() => {
                const ids = ["soundIdentity_id", "soundIdentity_name",
                    "soundIdentity_tags", "soundSpatial_loudness",
                    "soundSpatial_propagationMode",
                    "soundSpatial_reverbInfluence"];
                return ids.map(id => {
                    const control = document.getElementById(id);
                    const label = document.querySelector(`label[for="${id}"]`);
                    const labelBox = label.getBoundingClientRect();
                    const controlBox = control.getBoundingClientRect();
                    return { labelX: labelBox.x, labelRight: labelBox.right,
                        controlX: controlBox.x, labelY: labelBox.y,
                        controlY: controlBox.y };
                });
            });
            assert.ok(wideLayout.every(row => row.labelRight < row.controlX));
            assert.equal(new Set(wideLayout.slice(0, 3)
                .map(row => row.labelX)).size, 1);
            assert.equal(new Set(wideLayout.slice(0, 3)
                .map(row => row.controlX)).size, 1);
            await page.setViewportSize({ width: 760, height: 1100 });
            const narrowLayout = await page.evaluate(() => {
                const label = document.querySelector(
                    'label[for="soundSpatial_loudness"]'
                ).getBoundingClientRect();
                const control = document.getElementById(
                    "soundSpatial_loudness"
                ).getBoundingClientRect();
                return { labelBottom: label.bottom, controlTop: control.top,
                    labelX: label.x, controlX: control.x };
            });
            assert.ok(narrowLayout.controlTop >= narrowLayout.labelBottom);
            assert.equal(narrowLayout.labelX, narrowLayout.controlX);
            await page.setViewportSize({ width: 1440, height: 1100 });
            await page.locator('[data-spatial-property="loudness"]')
                .fill("0.6");
            await page.locator('[data-spatial-property="loudness"]')
                .press("Tab");
            await page.locator('[data-spatial-property="propagationMode"]')
                .selectOption("direct");
            await page.locator('[data-sound-property="tags"]')
                .fill("door, impact, door");
            await page.locator('[data-sound-property="tags"]').press("Tab");
            assert.deepEqual(await page.evaluate(() => {
                const selectedId = Editor.soundEditing.selectedIds.soundEffect;
                const definition = World.getSoundEffectDefinition(selectedId);
                const spatial = definition.spatial;
                return { propagationMode: spatial.propagationMode,
                    loudness: spatial.loudness,
                    tags: definition.tags,
                    spatialKeys: Object.keys(spatial).sort() };
            }), { propagationMode: "direct",
                loudness: 0.6, tags: ["door", "impact"],
                spatialKeys: ["loudness", "propagationMode",
                    "reverbInfluence"] });
            const idInput = page.locator("#soundEditor input").first();
            await idInput.fill("door-close");
            await idInput.press("Tab");
            assert.equal(await page.evaluate(() => Boolean(
                World.getSoundEffectDefinition("door-close"))), true);
        });
    await context.test("Test owns imported audio and reports playback failures",
        async () => {
            const editorSource = await page.evaluate(() => {
                localStorage.setItem("sfxEnabled", "false");
                const region = World.regions[0] ?? World.createRegion("Audio");
                const map = World.createMap(region.id, "Audio Test", 5, 5);
                map.setEntrance(1, 1, 0);
                World.setEntityDefinition({
                    id: "sound-tester", name: "Sound Tester", mapCharacter: "S",
                });
                map.addEntityPlacement("sound-tester", 2, 1, {
                    id: "sound_tester",
                    scripts: { common: { source: "" }, events: {
                        act: { source:
                            'play sound "door-close" ' +
                            'emit sound "door-close" from cell 1, 1' },
                        hear: { source: "increment heard" },
                    } },
                });
                Editor.currentRegionId = region.id;
                Editor.selectMap(map.id);
                return World.getSoundEffectDefinition("door-close").src;
            });
            const navigation = page.waitForEvent("framenavigated", frame =>
                frame.url().includes("editorPreview=1"));
            await page.locator('label[for="tabTest"]').click();
            const frame = await navigation;
            await frame.waitForFunction(() =>
                window.TardQuestEditorPreviewRuntime &&
                MAP?.entities.some(entity => entity.placementId === "sound_tester"));
            const playback = await frame.evaluate(async () => {
                const attempts = [];
                Audio.prototype.play = function() {
                    attempts.push(this.src);
                    return Promise.resolve();
                };
                const spatial = [];
                scriptEventBridge.audio.spatial.play = (definition, result) => {
                    spatial.push({ src: definition.src,
                        gain: result.perceivedAmplitude,
                        source: [result.sourceX, result.sourceY] });
                    return Promise.resolve(true);
                };
                const entity = MAP.entities.find(candidate =>
                    candidate.placementId === "sound_tester");
                entity.hearingRange = 8;
                entity.hearingSensitivity = 1;
                const player = MAP.entities.find(candidate =>
                    ! candidate.placementId);
                player.hearingRange = 8;
                player.hearingSensitivity = 1;
                menu.closeAll();
                scriptEventBridge.dispatch(MAP.getEntityPlacement("sound_tester"),
                    entity, "act", MAP, playerEntity);
                await Promise.resolve();
                scriptEventBridge.emitSoundAt("door-close", 1, 1, entity);
                await Promise.resolve();
                const nearGain = spatial.at(-1).gain;
                scriptEventBridge.emitSoundAt("door-close", 4, 4, entity);
                await Promise.resolve();
                const farGain = spatial.at(-1).gain;
                const heardBeforeBatch = scriptEventBridge.inspectEntity(
                    MAP.id, "sound_tester"
                ).variables.heard;
                for (let index = 0; index < 7; index++) {
                    scriptEventBridge.emitSoundAt(
                        "door-close", 1, 1, entity
                    );
                }
                await Promise.resolve();
                const heardAfterBatch = scriptEventBridge.inspectEntity(
                    MAP.id, "sound_tester"
                ).variables.heard;
                return {
                    runtimeSource: World.getSoundEffectDefinition("door-close").src,
                    attempts, spatial, nearGain, farGain,
                    heardBeforeBatch, heardAfterBatch,
                    stats: scriptEventBridge.audio.getSpatialPlaybackStats(),
                };
            });
            assert.match(playback.runtimeSource, /^blob:/);
            assert.notEqual(playback.runtimeSource, editorSource);
            assert.deepEqual(playback.attempts, [playback.runtimeSource]);
            assert.deepEqual(playback.spatial.map(entry => entry.src), [
                playback.runtimeSource, playback.runtimeSource,
                playback.runtimeSource, playback.runtimeSource,
            ]);
            assert.ok(playback.nearGain > playback.farGain,
                "player-facing gain should fade with listener distance");
            assert.equal(playback.heardAfterBatch - playback.heardBeforeBatch, 7,
                "coalescing must not suppress logical Hear events");
            assert.equal(playback.stats.spatialDuplicateVoicesSuppressed, 6);

            await frame.evaluate(() => {
                Audio.prototype.play = function() {
                    return Promise.reject(new DOMException(
                        "Playback rejected", "NotAllowedError"
                    ));
                };
                const entity = MAP.entities.find(candidate => candidate.placementId === "sound_tester");
                scriptEventBridge.dispatch(MAP.getEntityPlacement("sound_tester"),
                    entity, "act", MAP, playerEntity);
            });
            await page.waitForFunction(() => document.getElementById(
                "scriptPreviewOutput").textContent.includes("AUDIO_PLAYBACK"));
            assert.match(await page.locator("#scriptPreviewOutput").textContent(),
                /sound_tester.*act \[AUDIO_PLAYBACK\]/);

            await page.locator('label[for="tabImages"]').click();
            await page.locator(
                '#assetNavigation [data-editor-tab="tabSounds"]'
            ).click();
        });
    await context.test("music is separate and supports folder import and errors",
        async () => {
            await page.locator('input[name="sound-type"][value="music"]')
                .check({ force: true });
            assert.equal(await page.locator("#soundList option").count(), 0);
            const os = require("node:os");
            const directory = await fs.mkdtemp(path.join(os.tmpdir(), "sounds-"));
            context.after(() => fs.rm(directory, { recursive: true, force: true }));
            await fs.mkdir(path.join(directory, "nested"));
            await fs.writeFile(path.join(directory, "song.wav"), wave);
            await fs.writeFile(path.join(directory, "nested", "song.wav"), wave);
            await fs.writeFile(path.join(directory, "broken.wav"), "bad");
            await fs.writeFile(path.join(directory, "notes.txt"), "ignore");
            await upload(page.locator("#scanSoundDirectory"), directory);
            assert.equal(await page.locator("#soundList option").count(), 2);
            assert.match(await page.locator("#soundStatus").textContent(),
                /broken.wav/);
            assert.equal(await page.evaluate(() =>
                World.getSoundEffectDefinitions().length), 2);
            assert.match(await page.evaluate(() =>
                World.getMusicDefinition("song").src), /^blob:/);
        });
    await context.test("replacement, reload, serialization and deletion",
        async () => {
            await upload(page.getByRole("button", { name: "Replace File..." }),
                payload("replacement.wav"));
            await upload(page.getByRole("button", { name: "Reload from Disk" }),
                payload("replacement.wav"));
            assert.equal(await page.evaluate(() =>
                World.getMusicDefinition("song-2").sourceName), "replacement.wav");
            assert.equal(await page.evaluate(() => {
                const saved = World.toData();
                World.clear();
                if (! World.fromData(saved)) {
                    return false;
                }
                return World.getMusicDefinitions().length === 2 &&
                    World.getSoundEffectDefinitions().length === 2;
            }), true);
            page.once("dialog", dialog => dialog.accept());
            await page.locator("#deleteSound").click();
            assert.equal(await page.locator("#soundList option").count(), 1);
        });
    await context.test("native pickers and reimport retain identity",
        async () => {
            await page.evaluate(encoded => {
                const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
                const file = new File([bytes], "native.wav", { type: "audio/wav" });
                const handle = { name: file.name, kind: "file",
                    getFile: async () => file };
                window.showOpenFilePicker = async () => [handle];
                window.showDirectoryPicker = async () => ({ name: "Songs",
                    async *entries() {
                        yield [file.name, handle];
                    },
                });
            }, wave.toString("base64"));
            await page.locator("#loadSoundFiles").click();
            await page.waitForFunction(() => Boolean(World.getMusicDefinition("native")));
            await page.getByRole("button", { name: "Reload from Disk" }).click();
            await page.waitForFunction(() => ! Editor.soundEditing.busy);
            await page.locator("#scanSoundDirectory").click();
            await page.waitForFunction(() => Boolean(World.getMusicDefinition("native-2")));
            await page.locator("#scanSoundDirectory").click();
            await page.waitForFunction(() => ! Editor.soundEditing.busy);
            assert.equal(await page.evaluate(() =>
                World.getMusicDefinitions().length), 3);
        });
    await page.screenshot({ path: "/tmp/sound-imports.png", fullPage: true });
    assert.deepEqual(errors, []);
});
