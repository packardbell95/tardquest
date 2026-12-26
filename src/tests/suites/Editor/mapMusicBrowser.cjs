"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let browserType;
try {
    const playwright = require("playwright");
    browserType = playwright[process.env.BASTARD_BROWSER || "chromium"];
} catch {
    // We keep browser tooling optional for the game's dependency-free tests.
}

test("map music in the actual editor page", {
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
    context.after(() => new Promise(resolve => server.close(resolve)));
    const browser = await browserType.launch({
        firefoxUserPrefs: {"media.autoplay.default": 0, "media.autoplay.blocking_policy": 0},
        executablePath: process.env.BASTARD_BROWSER_EXECUTABLE || undefined,
        headless: true,
        args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    context.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);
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
        World.setMusicDefinition({ id: "one", name: "First", src });
        World.setMusicDefinition({ id: "two", name: "Second", src });
        const first = Editor.getCurrentMap();
        const second = World.createMap(first.regionId, "Second", 5, 5);
        first.musicId = "one";
        second.musicId = "one";
        window.testMaps = [first.id, second.id];
        Editor.updateMapMusicControls();
    }, `data:audio/wav;base64,${wave.toString("base64")}`);
    await page.locator('label[for="tabSettings"]').click();
    await context.test("settings default and map track options", async () => {
        assert.equal(await page.locator("#playEditorMapMusic").isChecked(), true);
        assert.equal(await page.locator(
            "#editorSpeechSynthesisEnabled").isChecked(), true);
        assert.equal(await page.evaluate(() => localStorage.getItem(
            Editor.editorPreferenceKeys.speechSynthesisEnabled
        )), null);
        assert.deepEqual(await page.locator("#mapMusic option").allTextContents(),
            ["No music", "First", "Second"]);
        await page.waitForFunction(() => ! Editor.editorMapMusic.audio.paused);
        assert.equal(await page.evaluate(() => Editor.editorMapMusic.audio.loop), true);
    });
    await context.test("same track map switches keep audio and playback position",
        async () => {
            await page.evaluate(() => {
                window.originalAudio = Editor.editorMapMusic.audio;
                originalAudio.currentTime = 3;
                Editor.currentMapId = testMaps[1];
                Editor.updateMapSelectionControls();
            });
            assert.equal(await page.evaluate(() =>
                originalAudio === Editor.editorMapMusic.audio), true);
            assert.ok(await page.evaluate(() => originalAudio.currentTime) >= 3);
        });
    await context.test("toggle, changed track and no music affect playback",
        async () => {
            await page.locator("#playEditorMapMusic").uncheck();
            assert.equal(await page.evaluate(() => originalAudio.paused), true);
            await page.locator("#playEditorMapMusic").check();
            await page.waitForFunction(() => ! originalAudio.paused);
            await page.locator('label[for="tabMap"]').click();
            await page.getByRole("tab", { name: "Properties" }).click();
            await page.locator("#mapMusic").selectOption("two");
            assert.equal(await page.evaluate(() => originalAudio.paused), true);
            await page.waitForFunction(() => ! Editor.editorMapMusic.audio.paused);
            await page.locator("#mapMusic").selectOption("");
            assert.equal(await page.evaluate(() => Editor.editorMapMusic.audio), null);
            await page.locator("#mapMusic").selectOption("one");
        });
    await context.test("music previews pause and resume the map track", async () => {
        await page.locator('label[for="tabImages"]').click();
        await page.locator(
            '#assetNavigation [data-editor-tab="tabSounds"]'
        ).click();
        await page.locator('input[name="sound-type"][value="music"]')
            .check({ force: true });
        await page.locator("#soundList").selectOption("two");
        await page.evaluate(async () => {
            window.mapAudioBeforePreview = Editor.editorMapMusic.audio;
            mapAudioBeforePreview.currentTime = 3;
            await document.querySelector("#soundEditor audio").play();
        });
        await page.waitForFunction(() => Editor.editorMapMusic.audio.paused);
        await page.evaluate(() => document.querySelector("#soundEditor audio").pause());
        await page.waitForFunction(() => ! Editor.editorMapMusic.audio.paused);
        assert.equal(await page.evaluate(() =>
            Editor.editorMapMusic.audio === mapAudioBeforePreview), true);
        assert.ok(await page.evaluate(() => mapAudioBeforePreview.currentTime) >= 3);
        await page.evaluate(async () => {
            const audio = document.querySelector("#soundEditor audio");
            audio.currentTime = audio.duration - 0.1;
            await audio.play();
        });
        await page.waitForFunction(() =>
            document.querySelector("#soundEditor audio").ended);
        await page.waitForFunction(() => ! Editor.editorMapMusic.audio.paused);
        await page.evaluate(async () => {
            await document.querySelector("#soundEditor audio").play();
            const toggle = document.getElementById("playEditorMapMusic");
            toggle.checked = false;
            toggle.dispatchEvent(new Event("change"));
            document.querySelector("#soundEditor audio").pause();
        });
        assert.equal(await page.evaluate(() => Editor.editorMapMusic.audio.paused), true);
        await page.evaluate(() => {
            const toggle = document.getElementById("playEditorMapMusic");
            toggle.checked = true;
            toggle.dispatchEvent(new Event("change"));
        });
        await page.waitForFunction(() => ! Editor.editorMapMusic.audio.paused);
        await page.evaluate(() => document.querySelector("#soundEditor audio").play());
        await page.waitForFunction(() => Editor.editorMapMusic.audio.paused);
        await page.locator("#soundList").selectOption("one");
        await page.waitForFunction(() => ! Editor.editorMapMusic.audio.paused);
        await page.evaluate(() => document.querySelector("#soundEditor audio").play());
        await page.locator('label[for="tabMap"]').click();
        await page.waitForFunction(() => ! Editor.editorMapMusic.audio.paused);
    });
    await context.test("map music survives serialization", async () => {
        assert.equal(await page.evaluate(() => {
            const serialized = Editor.getCurrentMap().toData();
            return GameMap.fromData(serialized).musicId;
        }), "one");
    });
    await context.test("Test suspends editor music and resumes on exit", async () => {
        await page.locator('label[for="tabTest"]').click();
        assert.equal(await page.evaluate(() => Editor.editorMapMusic.audio.paused), true);
        await page.locator('label[for="tabSettings"]').click();
        await page.waitForFunction(() => ! Editor.editorMapMusic.audio.paused);
    });
    await context.test("game preview uses its map track only while Test is active",
        async () => {
            assert.equal(await page.evaluate(() => Editor.testPreview.isRunning), false);
            await page.locator('label[for="tabTest"]').click();
            await page.waitForFunction(() => Editor.testPreview.isReady);
            const frame = {
                evaluate: callback => page.locator("#testPreviewFrame").evaluate(
                    (element, source) => element.contentWindow.eval(`(${source})()`), callback.toString()),
                waitForFunction: callback => page.waitForFunction(source => {
                    try { return document.getElementById("testPreviewFrame").contentWindow.eval(`(${source})()`); }
                    catch { return false; }
                }, callback.toString()),
            };
            await frame.waitForFunction(() => previewMapMusic.trackId === "one");
            await frame.waitForFunction(() => SpeechSynthesizer.enabled);
            await frame.evaluate(() => {
                window.previewSpeechStopCount = 0;
                const stop = SpeechSynthesizer.stop.bind(SpeechSynthesizer);
                SpeechSynthesizer.stop = () => {
                    previewSpeechStopCount++;
                    stop();
                };
            });
            await page.evaluate(() => {
                const toggle = document.getElementById(
                    "editorSpeechSynthesisEnabled"
                );
                toggle.checked = false;
                toggle.dispatchEvent(new Event("change"));
            });
            await frame.waitForFunction(() => ! SpeechSynthesizer.enabled);
            assert.equal(await frame.evaluate(() => previewSpeechStopCount), 1);
            assert.equal(await page.evaluate(() => localStorage.getItem(
                Editor.editorPreferenceKeys.speechSynthesisEnabled
            )), "false");
            await page.evaluate(() => {
                const toggle = document.getElementById(
                    "editorSpeechSynthesisEnabled"
                );
                toggle.checked = true;
                toggle.dispatchEvent(new Event("change"));
            });
            await frame.waitForFunction(() => SpeechSynthesizer.enabled);
            await page.locator("#testPreviewFrame").click({ position: { x: 10, y: 10 } });
            await frame.waitForFunction(() => ! previewMapMusic.audio.paused);
            assert.equal(await frame.evaluate(() => previewMapMusic.audio.loop), true);
            await frame.evaluate(() => {
                window.testExitSpeech = { playback: [], completed: [] };
                SpeechSynthesizer.setMode("queue");
                SpeechSynthesizer.setSpatialPlayback((samples, options) => {
                    testExitSpeech.playback.push(options);
                    return { stop: () => options.onEnded() };
                });
                const source = {};
                SpeechSynthesizer.speak("A", {}, () => {
                    testExitSpeech.completed.push("A");
                    SpeechSynthesizer.speak("stale", {}, () =>
                        testExitSpeech.completed.push("stale"), {
                        spatialSource: source,
                    });
                }, { spatialSource: source });
                SpeechSynthesizer.speak("B", {}, () =>
                    testExitSpeech.completed.push("B"), {
                    spatialSource: source,
                });
            });
            await frame.evaluate(() => { window.parent.retiredAudio = {
                music: previewMapMusic.audio, speech: SpeechSynthesizer,
                testSpeech: testExitSpeech,
                stops: () => previewSpeechStopCount,
                runtime: TardQuestEditorPreviewRuntime,
                presentationActive: () => previewMusicActive,
            }; });
            await page.locator('label[for="tabSettings"]').click();
            await page.waitForFunction(() => document.getElementById("testPreviewFrame").contentWindow.location.href === "about:blank");
            await page.evaluate(() => retiredAudio.runtime.setPresentationActive(true));
            assert.equal(await page.evaluate(() => retiredAudio.presentationActive()), false,
                "delayed presentation updates cannot revive a retired session");
            assert.deepEqual(await page.evaluate(() => ({
                paused: retiredAudio.music.paused,
                enabled: retiredAudio.speech.enabled,
                stops: retiredAudio.stops(),
                completed: retiredAudio.testSpeech.completed,
                playbackCount: retiredAudio.testSpeech.playback.length,
                speaking: retiredAudio.speech.isSpeaking,
                queued: retiredAudio.speech.queue.length,
            })), {
                paused: true, enabled: false, stops: 2,
                completed: ["A", "B"], playbackCount: 1,
                speaking: false, queued: 0,
            });
            await page.waitForFunction(() => ! Editor.editorMapMusic.audio.paused);
            await page.locator('label[for="tabTest"]').click();
            await page.waitForFunction(() => Editor.testPreview.isReady);
            await frame.waitForFunction(() => SpeechSynthesizer.enabled);
        });
    await page.screenshot({ path: "/tmp/map-music-settings.png" });
    assert.deepEqual(errors, []);
});
