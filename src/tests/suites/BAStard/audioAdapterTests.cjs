"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function harness() {
    const messages = [];
    const sounds = [];
    class FakeAudio {
        paused = true;
        currentTime = 0;
        events = {};
        rejectPlay = false;
        constructor(source) {
            this.src = source;
            sounds.push(this);
        }
        play() {
            if (this.rejectPlay) {
                return Promise.reject(new Error("Playback rejected"));
            }
            this.paused = false;
            return Promise.resolve();
        }
        pause() { this.paused = true; }
        load() {}
        removeAttribute() { this.src = ""; }
        addEventListener(name, callback) {
            (this.events[name] ??= []).push(callback);
        }
        emit(name) {
            this.events[name]?.forEach(callback => callback());
        }
    }
    const context = vm.createContext({ Audio: FakeAudio, console });
    const root = path.resolve(__dirname, "../../..");
    for (const file of ["scripts/MapMusicPlayer.js",
        "scripts/engine/Scripting/BAStardAudioAdapter.js"]) {
        vm.runInContext(fs.readFileSync(path.join(root, file), "utf8"), context);
    }
    const Adapter = vm.runInContext("BAStardAudioAdapter", context);
    const adapter = new Adapter(entry => messages.push(entry));
    const world = {
        getMusicDefinition: id => ["base", "boss"].includes(id)
            ? { src: `${id}.wav` } : null,
        getSoundEffectDefinition: id => id === "door"
            ? { src: "door.wav" } : null,
    };
    adapter.apply(world, { id: "map", musicId: "base" });
    adapter.setActive(true);
    const origin = { origin: { owner: "map/guard", event: "touch" },
        source: { start: 2, end: 12 } };
    return { adapter, world, messages, sounds, origin };
}
const settle = () => new Promise(resolve => setImmediate(resolve));

test("pause/resume retain the selected override and its position", async () => {
    const { adapter, origin } = harness();
    adapter.playMusic("boss", origin);
    await settle();
    const audio = adapter.musicPlayer.audio;
    audio.currentTime = 12;
    adapter.pauseMusic();
    assert.equal(audio.paused, true);
    adapter.resumeMusic(origin);
    await settle();
    assert.equal(adapter.musicPlayer.audio, audio);
    assert.equal(audio.currentTime, 12);
    assert.equal(audio.paused, false);
    adapter.playMusic("boss", origin);
    assert.equal(audio.currentTime, 12);
    adapter.stopMusic();
    assert.equal(audio.currentTime, 0);
    assert.equal(audio.paused, true);
    adapter.resumeMusic(origin);
    await settle();
    assert.equal(audio.paused, false);
    assert.equal(adapter.musicPlayer.trackId, "boss");
});

test("Test activation never resumes music explicitly paused by a script", async () => {
    const { adapter, origin } = harness();
    await settle();
    adapter.pauseMusic();
    adapter.setActive(false);
    adapter.setActive(true);
    await settle();
    assert.equal(adapter.musicPlayer.audio.paused, true);
    adapter.resumeMusic(origin);
    await settle();
    assert.equal(adapter.musicPlayer.audio.paused, false);
});

test("map changes clear overrides while preserving an unchanged playing track", async () => {
    const { adapter, world, origin } = harness();
    adapter.playMusic("boss", origin);
    await settle();
    const audio = adapter.musicPlayer.audio;
    audio.currentTime = 10;
    adapter.apply(world, { id: "next", musicId: "boss" });
    assert.equal(adapter.musicPlayer.audio, audio);
    assert.equal(audio.currentTime, 10);
    adapter.apply(world, { id: "third", musicId: "base" });
    assert.equal(adapter.musicPlayer.trackId, "base");
    adapter.apply(world, { id: "third", musicId: "base" }, false);
    assert.notEqual(adapter.musicPlayer.audio, audio);
});

test("default-track resume follows later edits to the map assignment", () => {
    const { adapter, world, origin } = harness();
    adapter.pauseMusic();
    adapter.resumeMusic(origin);
    adapter.apply(world, { id: "map", musicId: "boss" });
    assert.equal(adapter.musicPlayer.trackId, "boss");
});

test("sound requests use asset IDs, volume and origin diagnostics", async () => {
    const { adapter, origin, sounds, messages } = harness();
    assert.equal(adapter.playSound("missing", 1, origin), false);
    assert.equal(messages[0].code, "ASSET_MISSING");
    assert.equal(adapter.playSound("door", 0.5, origin), true);
    const audio = sounds.at(-1);
    assert.equal(audio.src, "door.wav");
    assert.equal(audio.volume, 0.5);
    await settle();
    adapter.setActive(false);
    assert.equal(audio.paused, true);
    assert.equal(adapter.playSound("door", 1, origin), false);
});

test("the sound-effects setting mutes effects without stopping music",
    async () => {
        const { adapter, origin } = harness();
        await settle();
        const music = adapter.musicPlayer.audio;
        adapter.setSoundEnabled(false);
        assert.equal(adapter.playSound("door", 1, origin), false);
        assert.equal(adapter.playSpatialSound({ src: "door.wav" }, {
            perceivedAmplitude: 1, relativeDirection: "front",
            turns: 0, pathDistance: 1,
        }), false);
        assert.equal(music.paused, false);
        adapter.setSoundEnabled(true);
        assert.equal(adapter.playSound("door", 1, origin), true);
    });

test("sound performances restore prior music state on completion and cancellation",
    async () => {
    const { adapter, origin, sounds, world } = harness();
    await settle();
    const music = adapter.musicPlayer.audio;
    const completed = adapter.playSoundPerformance("door", 0.75, true, origin);
    const firstPerformance = sounds.at(-1);
    assert.equal(adapter.isPerformanceActive("door"), true);
    assert.equal(music.paused, true);
    firstPerformance.emit("ended");
    assert.equal(await completed, "completed");
    await settle();
    assert.equal(adapter.isPerformanceActive("door"), false);
    assert.equal(music.paused, false);

    const cancelled = adapter.playSoundPerformance("door", 1, true, origin);
    assert.equal(music.paused, true);
    cancelled.cancel();
    assert.equal(await cancelled, "cancelled");
    await settle();
    assert.equal(music.paused, false);

    adapter.pauseMusic();
    const remainsPaused = adapter.playSoundPerformance(
        "door", 1, true, origin
    );
    sounds.at(-1).emit("ended");
    assert.equal(await remainsPaused, "completed");
    assert.equal(music.paused, true);

    adapter.resumeMusic(origin);
    const mapCancelled = adapter.playSoundPerformance("door", 1, true, origin);
    adapter.apply(world, { id: "next", musicId: "base" });
    assert.equal(await mapCancelled, "cancelled");
    assert.equal(adapter.isPerformanceActive("door"), false);
});

test("spatial playback failures retain emit sound origin context", async () => {
    const { adapter, origin, messages } = harness();
    adapter.spatial = {
        setActive() {},
        play: () => Promise.reject(new Error("Spatial playback rejected")),
    };
    assert.equal(adapter.playSpatialSound({ src: "door.wav" }, {
        perceivedAmplitude: 1, relativeDirection: "front",
        turns: 0, pathDistance: 1,
    }, origin), true);
    await settle();
    assert.deepEqual(JSON.parse(JSON.stringify(messages.at(-1))), {
        owner: "map/guard", event: "touch",
        source: { start: 2, end: 12 }, helper: "emit sound",
        requestId: "audio_1", level: "warn",
        message: "Spatial playback rejected", code: "SPATIAL_AUDIO_PLAYBACK",
    });
});

test("simultaneous same-ID spatial sounds render only the strongest voice",
    async () => {
        const { adapter } = harness();
        const rendered = [];
        adapter.spatial = { setActive() {},
            play: (definition, result) => rendered.push({ definition, result }) };
        const sound = { id: "door", src: "door.wav" };
        const faint = { perceivedAmplitude: 0.2, sourceX: 8, sourceY: 8 };
        const strong = { perceivedAmplitude: 0.8, sourceX: 1, sourceY: 1 };
        for (let index = 0; index < 7; index++) {
            adapter.playSpatialSound(sound, index === 4 ? strong : faint);
        }
        assert.equal(rendered.length, 0, "the batch flushes in a microtask");
        await Promise.resolve();
        assert.equal(rendered.length, 1);
        assert.equal(rendered[0].result, strong);
        assert.deepEqual(JSON.parse(JSON.stringify(
            adapter.getSpatialPlaybackStats()
        )), {
            spatialEmissionsReceived: 7,
            spatialVoicesRendered: 1,
            spatialDuplicateVoicesSuppressed: 6,
            pendingSpatialVoices: 0,
        });
    });

test("spatial coalescing is per batch and exact sound ID", async () => {
    const { adapter } = harness();
    const rendered = [];
    adapter.spatial = { setActive() {},
        play: definition => rendered.push(definition.id) };
    const result = { perceivedAmplitude: 0.5 };
    adapter.playSpatialSound({ id: "first", src: "first.wav" }, result);
    adapter.playSpatialSound({ id: "second", src: "second.wav" }, result);
    await Promise.resolve();
    assert.deepEqual(rendered, ["first", "second"]);
    adapter.playSpatialSound({ id: "first", src: "first.wav" }, result);
    await Promise.resolve();
    assert.deepEqual(rendered, ["first", "second", "first"]);
});

test("an explicit music command during a performance is not overwritten", async () => {
    const { adapter, origin, sounds } = harness();
    await settle();
    const performance = adapter.playSoundPerformance("door", 1, true, origin);
    adapter.stopMusic();
    sounds.at(-1).emit("ended");
    assert.equal(await performance, "completed");
    assert.equal(adapter.musicPlayer.audio.paused, true);
    assert.equal(adapter.musicPlayer.audio.currentTime, 0);
});

test("asynchronous playback failure retains the initiating source and event", async () => {
    const { adapter, origin, sounds, messages } = harness();
    adapter.setActive(false);
    adapter.playMusic("boss", origin);
    sounds.at(-1).rejectPlay = true;
    adapter.setActive(true);
    await settle();
    assert.equal(messages.length, 1);
    assert.equal(messages[0].helper, "play music");
    assert.equal(messages[0].owner, "map/guard");
    assert.equal(messages[0].event, "touch");
    assert.equal(messages[0].source.start, 2);
    assert.match(messages[0].requestId, /^audio_\d+$/);
});

test("default command descriptors enforce volume and decision restrictions", () => {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("owner");
    const program = BAStard.compile('play sound "door" at volume 2');
    assert.throws(() => runtime.run(program, "main", { owner,
        helperContext: { audio: { playSound() { throw Error("Never invoked"); } } } }),
    error => error.code === "HELPER_ARGUMENT");
    assert.throws(() => BAStard.compile({ handlers: {
        movePlan: 'play music "boss"',
    } }), error => error.code === "HELPER_CONTEXT");
});

test("optional labeled volume defaults to one and preserves statement boundaries", () => {
    const received = [];
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("owner");
    const context = { owner, helperContext: { audio: {
        playSound: (id, volume) => {
            received.push([id, volume]);
            return true;
        },
        stopMusic: () => true,
    } } };
    const source = 'play sound "door" stop music ' +
        'play sound "quiet" at volume 0.25 ' +
        'call play sound "silent" at volume 0 into accepted ' +
        'set level to 0.5 play sound "variable" at volume level';
    runtime.run(BAStard.compile(source), "main", context);
    assert.deepEqual(received,
        [["door", 1], ["quiet", 0.25], ["silent", 0], ["variable", 0.5]]);
    assert.equal(runtime.get(owner, "accepted"), true);
    for (const malformed of [
        'play sound "door" at volume',
        'play sound "door" at',
        'play sound "door" at speed 1',
        'play sound "door" 0.5',
    ]) {
        assert.throws(() => BAStard.compile(malformed), BAStard.ScriptError);
    }
});

test("presentation-only cancellation retires tails without stopping other audio", async () => {
    const { adapter, world, sounds, origin } = harness();
    const music = adapter.musicPlayer.audio;
    adapter.playSound("door", 1, origin);
    const scripted = sounds.at(-1);
    adapter.playPresentationSound("door");
    const ended = sounds.at(-1);
    adapter.playPresentationSound("door");
    const active = sounds.at(-1);
    await settle();
    ended.emit("ended");
    adapter.stopPresentationSounds();
    assert.equal(ended.src, "");
    assert.equal(active.src, "");
    assert.equal(scripted.paused, false);
    assert.equal(music.paused, false);
    for (const retire of [
        () => adapter.apply(world, { id: "next" }),
        () => adapter.apply(world, { id: "next" }, false),
        () => adapter.setActive(false),
        () => adapter.setSoundEnabled(false),
    ]) {
        adapter.setActive(true);
        adapter.setSoundEnabled(true);
        adapter.playPresentationSound("door");
        const tail = sounds.at(-1);
        retire();
        assert.equal(tail.src, "");
        assert.equal(tail.paused, true);
    }
});
