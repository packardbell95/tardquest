"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const BattlePresentationController = require(
    "../../../scripts/game/BattlePresentationController.js"
);

const root = path.resolve(__dirname, "../../..");
const html = fs.readFileSync(path.join(root, "game.html"), "utf8");

function fixture(options = {}) {
    const callbacks = [];
    const video = {
        hidden: true,
        currentTime: 0,
        pause() {},
        play() {
            return Promise.resolve();
        },
        removeAttribute() {},
    };
    const overlay = {
        src: "blob:authored-overlay",
        cues: [{ event: "attackPeak", startMs: 83 }],
    };
    const world = {
        getViewportOverlayDefinition() {
            return options.overlay === undefined ? overlay : options.overlay;
        },
    };
    const controller = new BattlePresentationController({
        worldProvider: () => world,
        video,
        scheduleTask(callback) {
            callbacks.push(callback);
            return callbacks.length;
        },
        cancelTask() {},
    });
    return { controller, video, callbacks };
}

test("battle events use World-authored frames, not legacy VTT", async () => {
    const { controller, video } = fixture();
    const received = [];
    const completion = controller.play({
        presentation: {
            overlayId: "authored",
            impactEvent: "attackPeak",
        },
        onImpact: () => received.push("impact"),
        onFinish: () => received.push("end"),
    });
    video.currentTime = 0.084;
    video.ontimeupdate();
    video.ontimeupdate();
    video.onended();
    await completion;
    assert.deepEqual(received, ["impact", "end"]);
});

test("missing media settles with impact and one completion", async () => {
    const { controller } = fixture({ overlay: null });
    const received = [];
    await controller.play({
        presentation: { overlayId: "missing", impactEvent: "attackPeak" },
        onImpact: () => received.push("impact"),
        onFinish: () => received.push("end"),
    });
    assert.deepEqual(received, ["impact", "end"]);
});

test("cancellation cannot complete a replaced battle animation", async () => {
    const { controller, video } = fixture();
    const received = [];
    const previous = controller.play({
        presentation: { overlayId: "authored", impactEvent: "attackPeak" },
        onImpact: () => received.push("stale impact"),
        onFinish: () => received.push("stale end"),
        onCancel: () => received.push("cancelled"),
    });
    const previousCue = video.ontimeupdate;
    const previousEnd = video.onended;
    const next = controller.play({
        presentation: null,
        onFinish: () => received.push("next end"),
    });
    previousCue();
    previousEnd();
    await Promise.all([previous, next]);
    assert.deepEqual(received, ["cancelled", "next end"]);
});

test("the game no longer contains a hardcoded WebVTT player", () => {
    assert.doesNotMatch(html, /ViewportAnimation|id="viewportAnimation"/);
    assert.doesNotMatch(html, /\.webm"|\.txt"|createElement\("track"\)/);
    const manifest = fs.readFileSync(path.join(
        root, "scripts/preloader-v2.js"
    ), "utf8");
    assert.doesNotMatch(manifest, /"\.\/assets\/viewport-overlays\//);
});

function statAllocationFixture(defaultId) {
    const start = html.indexOf(
        "        function playStatAllocationPresentation() {"
    );
    const end = html.indexOf("        const scriptEventBridge =", start);
    assert.ok(start > 0 && end > start);
    const events = [];
    const classNames = new Set();
    const layer = {
        classList: {
            add(...names) {
                names.forEach(name => classNames.add(name));
            },
            remove(...names) {
                names.forEach(name => classNames.delete(name));
            },
        },
    };
    let releaseTransition;
    const pendingBattleTransition = new Promise(resolve => {
        releaseTransition = resolve;
    });
    const context = {
        Promise,
        pendingBattleTransition,
        eatRatAnimationEnabled: true,
        editorPreviewRetired: false,
        BattleSystem: { isActive: false },
        playerEntity: {
            refreshStats() {
                events.push("stats");
            },
        },
        battlePresentationController: {
            resolveDefault(name) {
                assert.equal(name, "statAllocationId");
                return defaultId ? { overlayId: defaultId } : null;
            },
            play(options) {
                context.playback = options;
                events.push("play");
                return Promise.resolve();
            },
        },
        worldSession: {
            world: {
                getViewportOverlayDefinition() {
                    return { src: "blob:stat-allocation" };
                },
            },
        },
        GameControl: {
            disableControls() {
                events.push("disable");
            },
            enableControls() {
                events.push("enable");
            },
        },
        document: {
            querySelectorAll() {
                return [layer];
            },
        },
        render() {
            events.push("render");
        },
        setTimeout(callback, delayMs) {
            assert.equal(delayMs, 600);
            context.fade = callback;
        },
    };
    vm.runInNewContext(html.slice(start, end) +
        "\nthis.startStats = playStatAllocationPresentation;", context);
    return { context, events, classNames, releaseTransition };
}

test("stat allocation doesn't interrupt an unfinished victory", async () => {
    const state = statAllocationFixture("rat-chomp");
    const pending = state.context.startStats();
    assert.deepEqual(state.events, []);
    state.releaseTransition();
    await pending;
    assert.deepEqual(state.events, ["disable", "play"]);
    assert.ok(state.classNames.has("dark"));
    state.context.playback.onImpact();
    state.context.playback.onImpact();
    assert.equal(state.events.filter(event => event === "stats").length, 1);
    const done = state.context.playback.onFinish();
    assert.ok(state.classNames.has("lightening"));
    assert.equal(state.events.includes("enable"), false);
    state.context.fade();
    await done;
    assert.ok(state.events.includes("enable"));
    assert.equal(state.classNames.has("lightening"), false);
});

test("missing stat presentation settles without disabling controls",
    async () => {
        const state = statAllocationFixture(null);
        const pending = state.context.startStats();
        state.releaseTransition();
        await pending;
        assert.deepEqual(state.events, ["stats", "render"]);
    });

test("cancelled stat video releases controls and restores health",
    async () => {
        const state = statAllocationFixture("rat-chomp");
        const pending = state.context.startStats();
        state.releaseTransition();
        await pending;
        state.context.playback.onCancel();
        assert.equal(state.classNames.size, 0);
        assert.deepEqual(state.events, [
            "disable", "play", "stats", "enable", "render",
        ]);
    });


test("retired previews discard deferred stat presentations", async () => {
    const state = statAllocationFixture("rat-chomp");
    const pending = state.context.startStats();
    state.context.editorPreviewRetired = true;
    state.releaseTransition();
    await pending;
    assert.deepEqual(state.events, []);
});


test("cancelling stat playback during a new battle leaves inputs locked",
    async () => {
        const state = statAllocationFixture("rat-chomp");
        const pending = state.context.startStats();
        state.releaseTransition();
        await pending;
        state.context.BattleSystem.isActive = true;
        state.context.playback.onCancel();
        assert.deepEqual(state.events, ["disable", "play", "stats"]);
    });
