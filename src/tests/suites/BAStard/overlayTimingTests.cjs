"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const frames = require("../../../scripts/VideoFrameTimings.js");
const Adapter = require("../../../scripts/engine/Scripting/BAStardOverlayAdapter.js");

test("WebM timestamps match ffprobe's known frame timings and round down", () => {
    const video = fs.readFileSync(path.resolve(__dirname,
        "../../../assets/viewport-overlays/heal.webm"));
    const timings = frames.webm(video.buffer.slice(video.byteOffset,
        video.byteOffset + video.byteLength));
    assert.deepEqual(timings, Array.from({ length: 76 },
        (_, index) => index * 10));
    assert.equal(frames.preceding(timings, 323), 320);
    assert.equal(frames.preceding(timings, 0), 0);
    assert.equal(frames.preceding([], 323), null);
    assert.throws(() => frames.webm(new ArrayBuffer(4)));
});

test("cue dispatch catches skipped windows once and supports engine naming", () => {
    const video = { currentTime: 0, pause() {}, load() {}, removeAttribute() {},
        play() { return Promise.resolve(); } };
    const emitted = [];
    const adapter = new Adapter(() => {}, video);
    adapter.apply({ getViewportOverlayDefinition: () => ({ src: "video:heal",
        cues: [{ event: "flashed", startMs: 250 },
            { event: "finished", startMs: 600 }] }) }, { id: "map" });
    adapter.onEvent = event => emitted.push(event);
    adapter.setActive(true);
    adapter.play("heal");
    video.currentTime = 0.5;
    video.ontimeupdate();
    video.ontimeupdate();
    video.currentTime = 0.1;
    video.ontimeupdate();
    video.currentTime = 0.7;
    video.ontimeupdate();
    assert.deepEqual(emitted.map(event => event.handler),
        ["onFlashed", "onFinished"]);
    assert.equal(emitted[0].cueLatenessMs, 250);
    assert.equal(emitted[0].overlayId, "heal");
    adapter.setSoundEnabled(false);
    assert.equal(video.muted, true);
    adapter.setSoundEnabled(true);
    assert.equal(video.muted, false);
});

test("engine cues dispatch chronologically and cancellation stops remaining cues", () => {
    const video = { currentTime: 1, pause() {}, load() {}, removeAttribute() {},
        play() { return Promise.resolve(); } };
    const adapter = new Adapter(() => {}, video);
    adapter.apply({ getViewportOverlayDefinition: () => ({ src: "video:heal",
        cues: [{ event: "first", startMs: 600 },
            { event: "second", startMs: 0 }] }) }, { id: "map" });
    const emitted = [];
    adapter.onEvent = event => { emitted.push(event.event); adapter.stop(); };
    adapter.setActive(true);
    adapter.play("heal");
    video.ontimeupdate();
    assert.deepEqual(emitted, ["second"]);
});


test("engine callbacks precede scripts and cannot mutate the scripted cue", () => {
    const video = { currentTime: 1, pause() {}, load() {}, removeAttribute() {},
        play() { return Promise.resolve(); } };
    const adapter = new Adapter(() => {}, video);
    adapter.apply({ getViewportOverlayDefinition: () => ({ src: "video:heal",
        cues: [{ event: "flashed", startMs: 10 }] }) }, { id: "map" });
    const emitted = [];
    const request = { requester: "actor" };
    adapter.onEvent = event => {
        emitted.push("engine");
        event.event = "changed";
        event.cue.startMs = 999;
    };
    adapter.onScriptEvent = (event, context) => {
        emitted.push(event.event);
        assert.equal(event.cue.startMs, 10);
        assert.equal(context, request);
    };
    adapter.setActive(true);
    adapter.play("heal", { overlayRequest: request });
    video.ontimeupdate();
    video.ontimeupdate();
    assert.deepEqual(emitted, ["engine", "flashed"]);
});

test("engine cancellation skips scripts and script cancellation skips later cues", () => {
    for (const stopInEngine of [true, false]) {
        const video = { currentTime: 1, pause() {}, load() {},
            removeAttribute() {}, play() { return Promise.resolve(); } };
        const adapter = new Adapter(() => {}, video);
        adapter.apply({ getViewportOverlayDefinition: () => ({ src: "video:heal",
            cues: [{ event: "first", startMs: 10 },
                { event: "second", startMs: 20 }] }) }, { id: "map" });
        const emitted = [];
        adapter.onEvent = () => {
            if (stopInEngine) {
                adapter.stop();
            }
        };
        adapter.onScriptEvent = event => {
            emitted.push(event.event);
            adapter.stop();
        };
        adapter.setActive(true);
        adapter.play("heal");
        const oldUpdate = video.ontimeupdate;
        oldUpdate();
        oldUpdate();
        assert.deepEqual(emitted, stopInEngine ? [] : ["first"]);
    }
});
