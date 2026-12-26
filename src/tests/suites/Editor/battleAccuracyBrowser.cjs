"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let firefox;
try { ({ firefox } = require("playwright")); } catch {}

const impactDurationSeconds = 12;

function longImpactWave() {
    const sampleRate = 8000;
    const samples = sampleRate * impactDurationSeconds;
    const wave = Buffer.alloc(44 + samples * 2);
    wave.write("RIFF", 0);
    wave.writeUInt32LE(wave.length - 8, 4);
    wave.write("WAVEfmt ", 8);
    wave.writeUInt32LE(16, 16);
    wave.writeUInt16LE(1, 20);
    wave.writeUInt16LE(1, 22);
    wave.writeUInt32LE(sampleRate, 24);
    wave.writeUInt32LE(sampleRate * 2, 28);
    wave.writeUInt16LE(2, 32);
    wave.writeUInt16LE(16, 34);
    wave.write("data", 36);
    wave.writeUInt32LE(samples * 2, 40);
    for (let i = 0; i < samples; i++) {
        wave.writeInt16LE(Math.round(1200 * Math.sin(i * 2 * Math.PI * 220 / sampleRate)), 44 + 2 * i);
    }
    return "data:audio/wav;base64," + wave.toString("base64");
}

// Observe genuine media elements created by the production one-shot service.
function observeImpactMedia() {
    window.impactMedia = [];
    const play = BAStardAudioAdapter.playWorldOneShot;
    BAStardAudioAdapter.playWorldOneShot = (...args) => {
        const NativeAudio = window.Audio;
        window.Audio = new Proxy(NativeAudio, {
            construct(target, constructorArgs) {
                const audio = Reflect.construct(target, constructorArgs);
                const record = { id: args[1], audio, events: [] };
                for (const name of ["playing", "pause", "ended", "emptied", "error"]) {
                    audio.addEventListener(name, () => record.events.push(name));
                }
                impactMedia.push(record);
                return audio;
            },
        });
        try { return play(...args); }
        finally { window.Audio = NativeAudio; }
    };
}

test("Firefox: accuracy lab authoring, impact audio preview, Test and standalone", {
    timeout: 180000,
    skip: !firefox && "Install Playwright and Firefox.",
}, async t => {
    const root = path.resolve(__dirname, "../../..");
    let lifetimeLab;
    const resource = async url => {
        const pathname = new URL(url, "http://localhost").pathname;
        if (pathname === "/lifetime-lab.tqworld" && lifetimeLab) {
            return { status: 200, contentType: "application/zip", body: lifetimeLab };
        }
        const filename = path.resolve(root, "." + pathname);
        if (!filename.startsWith(root + path.sep)) return { status: 403 };
        try {
            const bytes = await fs.readFile(filename);
            const contentType = ({
                ".js": "text/javascript", ".html": "text/html", ".css": "text/css",
                ".tqworld": "application/zip", ".webm": "video/webm",
            })[path.extname(filename)] ?? "application/octet-stream";
            return { status: 200, contentType, body: bytes };
        } catch { return { status: 404 }; }
    };
    const server = http.createServer(async (request, response) => {
        const { status, contentType, body } = await resource(request.url);
        response.writeHead(status, contentType ? { "Content-Type": contentType } : {});
        response.end(body);
    });
    let origin;
    try {
        await new Promise((resolve, reject) => {
            server.once("error", reject);
            server.listen(0, "127.0.0.1", resolve);
        });
        origin = `http://127.0.0.1:${server.address().port}`;
        t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
    } catch (error) {
        if (!["EPERM", "EACCES"].includes(error.code)) throw error;
        t.diagnostic("Local HTTP binding unavailable; serving the local test resources via Playwright routing.");
    }
    const browser = await firefox.launch({ headless: true, firefoxUserPrefs: {
        "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0,
    } });
    t.after(() => browser.close());
    t.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    if (!origin) {
        origin = "http://localhost";
        await page.route(origin + "/**", async route =>
            route.fulfill(await resource(route.request().url())));
    }
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const lab = "examples/battle-accuracy-lab.tqworld";
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.informationArchitecture?.initialized);
    const loaded = await page.evaluate(async lab => {
        const blob = await (await fetch(lab)).blob();
        const opened = await Editor.loadWorldFile(new File([blob], "battle-accuracy-lab.tqworld"));
        return { opened, error: World.lastLoadError, diagnostics: World.compileScripts().diagnostics.map(d => d.message) };
    }, lab);
    assert.equal(loaded.opened, true, JSON.stringify(loaded));
    assert.deepEqual(loaded.diagnostics, []);
    await page.evaluate(() => {
        Editor.openEditorDestination("tabWorld");
        Editor.selectWorldTab("configuration");
    });
    const base = page.locator("#baseMissChancePercent");
    await base.fill("6.5");
    await base.blur();
    assert.equal(await page.evaluate(() => World.combatRules.baseMissChancePercent), 6.5);
    await base.fill("5"); await base.blur();

    await page.evaluate(() => {
        Editor.openEditorDestination("tabDefinitions");
        Editor.selectDefinitionType("move"); Editor.selectDefinition("fireball");
    });
    assert.equal(await page.locator("#moveAccuracyCheck").isChecked(), true);
    await page.locator("#moveAccuracyCheck").uncheck();
    assert.equal(await page.locator("#moveAccuracyModifier").isDisabled(), true);
    await page.locator("#moveAccuracyCheck").check();
    await page.evaluate(() => {
        Editor.selectDefinitionType("ring"); Editor.selectDefinition("focus-ring");
    });
    await page.locator("#accuracyModifier").fill("6.5");
    await page.locator("#accuracyModifier").blur();
    assert.equal(await page.evaluate(() => World.getRingDefinition("focus-ring").accuracyModifier), 6.5);
    await page.locator("#accuracyModifier").fill("5");
    await page.locator("#accuracyModifier").blur();
    await page.evaluate(() => {
        Editor.selectDefinitionType("statusEffect"); Editor.selectDefinition("blindness");
    });
    const statusValue = page.getByLabel("Modifier 1 value");
    await statusValue.fill("-25.5"); await statusValue.blur();
    assert.equal(await page.evaluate(() => World.getStatusEffectDefinition("blindness").modifiers[0].value), -25.5);
    await statusValue.fill("-30"); await statusValue.blur();

    const packageFacts = await page.evaluate(async () => {
        const id = "impact-blocked";
        const original = World.getBattlePresentationDefinition("player-attack");
        const rejected = World.removeSoundEffectDefinition(id) === false;
        const renamed = World.renameSoundEffectDefinition(id, "new-block") &&
            World.getBattlePresentationDefinition("player-attack").blockedSoundId === "new-block";
        World.renameSoundEffectDefinition("new-block", id);
        const invalid = World.setBattlePresentationDefinition({ ...original, hitSoundId: "absent" }) === false;
        const data = World.toData();
        const packageBlob = await TardQuestWorldPackage.create(data);
        const reopened = await TardQuestWorldPackage.open(packageBlob);
        const result = { rejected, renamed, invalid, rules: reopened.worldData.combatRules,
            sound: reopened.worldData.battlePresentationDefinitions["player-attack"].blockedSoundId };
        reopened.assetStore.close();
        return result;
    });
    assert.deepEqual(packageFacts, { rejected: true, renamed: true, invalid: true,
        rules: { baseMissChancePercent: 5, maximumNaturalMissChancePercent: 10, missChancePerLevelDifferencePercent: 1 },
        sound: "impact-blocked" });

    await page.evaluate(() => {
        window.outcomeSounds = [];
        const play = BAStardAudioAdapter.playWorldOneShot;
        BAStardAudioAdapter.playWorldOneShot = (...args) => {
            outcomeSounds.push(args[1]); return play(...args);
        };
        Editor.selectDefinitionType("battlePresentation");
        Editor.selectDefinition("player-attack");
    });
    const preview = page.locator(".battle-presentation-preview");
    const outcome = preview.locator("select").nth(1);
    await outcome.selectOption("blocked");
    const slider = preview.locator('input[type="range"]');
    await slider.fill("1000");
    assert.deepEqual(await page.evaluate(() => outcomeSounds), []);
    await preview.getByRole("button", { name: "Reset", exact: true }).click();
    await preview.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForFunction(() => outcomeSounds.length === 1);
    assert.deepEqual(await page.evaluate(() => outcomeSounds), ["impact-blocked"]);
    await preview.getByRole("button", { name: "Reset", exact: true }).click();
    await outcome.selectOption("miss");
    await preview.getByRole("button", { name: "Play", exact: true }).click();
    try {
        await page.waitForFunction(() => outcomeSounds.length >= 2);
    } catch (error) {
        t.diagnostic(JSON.stringify(await preview.evaluate(element => {
            const video = element.querySelector("video");
            return { sounds: outcomeSounds, time: element.querySelector(".combat-effect-preview-time").textContent,
                status: element.querySelector(".battle-presentation-preview-status").textContent,
                video: { currentTime: video.currentTime, paused: video.paused, ended: video.ended,
                    readyState: video.readyState, error: video.error?.message } };
        })));
        throw error;
    }
    assert.deepEqual(await page.evaluate(() => outcomeSounds), ["impact-blocked", "impact-miss"]);

    // Author a temporary variant in memory. The checked-in lab and its assets
    // remain intact; both runtime hosts receive the same test package.
    await page.evaluate(({ wave, durationSeconds }) => {
        Editor.clearDefinitionPreviews();
        for (const id of ["hit", "miss", "blocked"]) {
            const original = World.getSoundEffectDefinition("impact-" + id);
            if (!World.setSoundEffectDefinition({ ...original, src: wave, durationSeconds })) {
                throw new Error("Could not author long impact sound");
            }
        }
        const sprite = structuredClone(World.getSpriteDefinition("mole"));
        sprite.lods[0].frames.hurt = [
            { imageId: "mole-hurt" }, { imageId: "mole" }, { imageId: "mole-hurt" },
        ];
        sprite.animations.hurt.frameDurationMs = 140;
        if (!World.setSpriteDefinition(sprite)) throw new Error(World.lastSpriteError);
        const original = World.getBattlePresentationDefinition("player-attack");
        if (!World.setBattlePresentationDefinition({
            ...original, overlayId: null, impactEvent: null, hitEffectId: null,
            missEffectId: null, blockedEffectId: null, hitAnimation: "hurt",
            missAnimation: "hurt", blockedAnimation: "hurt",
        })) throw new Error(World.lastBattlePresentationError);
        Editor.selectDefinition("player-attack");
    }, { wave: longImpactWave(), durationSeconds: impactDurationSeconds });
    lifetimeLab = Buffer.from(await page.evaluate(async () =>
        Array.from(new Uint8Array(await (await TardQuestWorldPackage.create(World.toData())).arrayBuffer()))));
    await page.evaluate(observeImpactMedia);
    const waitForImpactPlayback = async index => {
        try {
            await page.waitForFunction(index => impactMedia[index]?.audio.currentTime > 0 &&
                impactMedia[index].events.includes("playing"), index);
        } catch (error) {
            t.diagnostic(JSON.stringify(await page.evaluate(() => ({
                status: document.querySelector(".battle-presentation-preview-status")?.textContent,
                media: impactMedia.map(({ id, events, audio }) => ({ id, events,
                    time: audio.currentTime, paused: audio.paused, duration: audio.duration,
                    attached: audio.hasAttribute("src"), error: audio.error?.message })),
            }))));
            throw error;
        }
    };
    await outcome.selectOption("hit");
    await preview.getByRole("button", { name: "Reset", exact: true }).click();
    await preview.getByRole("button", { name: "Play", exact: true }).click();
    await preview.getByRole("button", { name: "Play", exact: true }).waitFor();
    await waitForImpactPlayback(0);
    assert.deepEqual(await page.evaluate(() => ({
        alive: !impactMedia[0].audio.paused && impactMedia[0].audio.hasAttribute("src"),
        interrupted: impactMedia[0].events.some(event => ["pause", "ended"].includes(event)),
    })), { alive: true, interrupted: false });
    await preview.getByRole("button", { name: "Reset", exact: true }).click();
    assert.equal(await page.evaluate(() => impactMedia[0].audio.hasAttribute("src")), false);
    await preview.getByRole("button", { name: "Play", exact: true }).click();
    await preview.getByRole("button", { name: "Play", exact: true }).waitFor();
    await outcome.selectOption("blocked");
    assert.equal(await page.evaluate(() => impactMedia[1].audio.hasAttribute("src")), false);
    await preview.getByRole("button", { name: "Reset", exact: true }).click();
    // Use the actual header control during visual playback. Capture both
    // sides of the transition in one browser task, before any other work.
    const duringPlayback = await page.evaluate(() => {
        const playButton = [...document.querySelectorAll(".battle-presentation-preview button")]
            .find(button => button.textContent === "Play");
        playButton.click();
        const record = impactMedia.at(-1);
        const index = impactMedia.length;
        const before = { playing: playButton.textContent === "Pause", id: record.id,
            attached: record.audio.hasAttribute("src"), ended: record.events.includes("ended") };
        document.querySelector('label[for="tabMap"]').click();
        return { before, index, selected: document.getElementById("tabMap").checked,
            stopped: record.audio.paused && !record.audio.hasAttribute("src"),
            visualStopped: playButton.textContent === "Play", ended: record.events.includes("ended") };
    });
    assert.deepEqual(duringPlayback, { before: { playing: true, id: "impact-blocked",
        attached: true, ended: false }, index: 3, selected: true, stopped: true,
        visualStopped: true, ended: false });
    await page.locator('label[for="tabDefinitions"]').click();
    assert.equal(await outcome.inputValue(), "blocked");
    assert.equal(await page.evaluate(() => impactMedia.length), 3);
    await preview.getByRole("button", { name: "Reset", exact: true }).click();
    await preview.getByRole("button", { name: "Play", exact: true }).click();
    await preview.getByRole("button", { name: "Play", exact: true }).waitFor();
    await waitForImpactPlayback(3);

    const exercise = async host => {
        await host.evaluate(observeImpactMedia);
        for (const [id, hitResult, hitChance] of [
            ["lower", "hit", 100], ["blocked", "blocked", 100], ["miss", "miss", 0],
        ]) {
            const result = await host.evaluate(async id => {
                const session = TardQuestWorldRuntime;
                const actor = session.player.leader;
                const enemy = session.map.entities.find(entity => entity.placementId === id);
                const target = enemy.leader;
                // Exercise the genuine attack entry point with an authored opponent.
                BattleSystem.animationsEnabled = true;
                const soundIds = [];
                const adapter = session.scriptBridge.audio;
                const originalAudio = adapter.playPresentationSound;
                adapter.playPresentationSound = (soundId, current) => {
                    soundIds.push(soundId);
                    return originalAudio.call(adapter, soundId, current);
                };
                menu.closeAll();
                BattleSystem.startEncounter(session.player, enemy);
                // The normal action loop owns this token while it runs.
                BattleSystem.activeAction = {};
                const original = BattleSystem.onBattleResponse;
                let response;
                BattleSystem.onBattleResponse = (name, detail, battle) => {
                    if (name === "actionResolved") response = detail;
                    return original(name, detail, battle);
                };
                const before = target.stats.core.hp;
                const move = { actor, target };
                const startIndex = impactMedia.length;
                BattleSystem.onMoveStart(move);
                const startedAt = performance.now();
                await BattleSystem.performAttack(actor, target);
                const duration = performance.now() - startedAt;
                const facts = { hitResult: response?.hitResult, hitChance: response?.hitChance,
                    actualHpLost: response?.actualHpLost, delta: before - target.stats.core.hp,
                    duration, reset: SceneRenderer.getBattleSprite(target.id).spriteAnimationId };
                BattleSystem.onMoveEnd(move);
                BattleSystem.animationsEnabled = false;
                BattleSystem.onMoveStart(move);
                const fastStart = performance.now();
                await BattleSystem.performAttack(actor, target);
                facts.fastDuration = performance.now() - fastStart;
                BattleSystem.onMoveEnd(move);
                if (id === "miss") {
                    BattleSystem.onMoveStart(move);
                    const pp = actor.getMovePowerPoints("fireball");
                    const moved = await BattleSystem.performMove({
                        type: "learned move", moveId: "fireball", actor, target,
                    });
                    facts.move = { result: moved.hitResult, chance: moved.hitChance,
                        spent: pp - actor.getMovePowerPoints("fireball"), lost: moved.actualHpLost };
                    BattleSystem.onMoveEnd(move);
                }
                BattleSystem.onBattleResponse = original;
                adapter.playPresentationSound = originalAudio;
                facts.soundIds = soundIds;
                await BattleSystem.endEncounter("player ran");
                BattleSystem.activeAction = null;
                facts.startIndex = startIndex;
                return facts;
            }, id);
            assert.equal(result.hitResult, hitResult);
            assert.equal(result.hitChance, hitChance);
            assert.equal(result.actualHpLost, result.delta);
            assert.equal(result.actualHpLost > 0, hitResult === "hit");
            assert.ok(result.duration >= 410, JSON.stringify(result));
            assert.equal(result.reset, "idle");
            assert.ok(result.fastDuration < 410, JSON.stringify(result));
            assert.deepEqual(result.soundIds, Array(id === "miss" ? 3 : 2).fill(`impact-${hitResult}`));
            if (id === "miss") assert.deepEqual(result.move, { result: "miss", chance: 0, spent: 1, lost: 0 });
            const expectedIds = Array(id === "miss" ? 3 : 2).fill(`impact-${hitResult}`);
            assert.deepEqual(await host.evaluate(start => impactMedia.slice(start)
                .map(record => record.id), result.startIndex), expectedIds);
            await host.waitForFunction(({ start, count }) => {
                const records = impactMedia.slice(start);
                return records.length === count && records.every(record => record.events.includes("playing"));
            }, { start: result.startIndex, count: expectedIds.length });
            assert.deepEqual(await host.evaluate(start => impactMedia.slice(start).map(record => ({
                id: record.id, playing: record.events.includes("playing"),
                alive: !record.audio.paused && record.audio.hasAttribute("src"),
                interrupted: record.events.some(event => ["pause", "ended"].includes(event)),
            })), result.startIndex), expectedIds.map(id => ({ id, playing: true, alive: true, interrupted: false })));
        }
    };

    // The tail must be alive just before navigation and disposed synchronously
    // by the committed tab change, independent of Test's initialization time.
    const acrossTestEntry = await page.evaluate(() => {
        const record = impactMedia[3];
        const before = { count: impactMedia.length, id: record.id,
            alive: !record.audio.paused && record.audio.hasAttribute("src"),
            playing: record.events.includes("playing"),
            interrupted: record.events.some(event => ["pause", "ended"].includes(event)) };
        document.querySelector('label[for="tabTest"]').click();
        return { before, selected: document.getElementById("tabTest").checked,
            stopped: record.audio.paused && !record.audio.hasAttribute("src"),
            ended: record.events.includes("ended") };
    });
    assert.deepEqual(acrossTestEntry, { before: { count: 4, id: "impact-blocked",
        alive: true, playing: true, interrupted: false }, selected: true, stopped: true, ended: false });
    try {
        await page.waitForFunction(() => Editor.testPreview.isReady && Editor.testPreview.activeRequestId === null &&
            document.getElementById("testPreviewFrame").contentWindow.TardQuestWorldRuntime?.map?.entities.some(entity => entity.placementId === "lower"), null, { timeout: 60000 });
    } catch (error) {
        t.diagnostic(JSON.stringify(await page.evaluate(() => {
            const frame = document.getElementById("testPreviewFrame").contentWindow;
            return { status: Editor.testPreview.statusMessage, ready: Editor.testPreview.isReady,
                map: frame.TardQuestWorldRuntime?.map?.id,
                placements: frame.TardQuestWorldRuntime?.map?.entities.map(e => e.placementId),
                worldError: frame.TardQuestWorldRuntime?.world?.lastLoadError };
        })));
        t.diagnostic(JSON.stringify(errors));
        throw error;
    }
    const frame = await (await page.locator("#testPreviewFrame").elementHandle()).contentFrame();
    await exercise(frame);
    await frame.evaluate(() => TardQuestEditorPreviewRuntime.retire());
    assert.equal(await frame.evaluate(() => impactMedia.every(record =>
        record.audio.paused && !record.audio.hasAttribute("src"))), true);
    await page.goto(`${origin}/game.html?world=lifetime-lab.tqworld`);
    await page.waitForFunction(() => typeof TardQuestStandaloneRuntime?.start === "function");
    await page.locator("#startGameBtn").click();
    await page.waitForFunction(() => TardQuestWorldRuntime?.map?.entities.some(entity => entity.placementId === "lower"));
    await exercise(page);
    await page.evaluate(() => TardQuestWorldRuntime.scriptBridge.audio.setSoundEnabled(false));
    assert.equal(await page.evaluate(() => impactMedia.every(record =>
        record.audio.paused && !record.audio.hasAttribute("src"))), true);
    assert.deepEqual(errors, []);
});
