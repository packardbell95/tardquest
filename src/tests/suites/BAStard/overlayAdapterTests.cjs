"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Adapter = require("../../../scripts/engine/Scripting/BAStardOverlayAdapter.js");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");

function harness() {
    const errors = [];
    const rejections = [];
    const transitions = [];
    const animations = [];
    const scheduled = [];
    const children = [];
    const video = { hidden: true, src: null, pauses: 0, loads: 0,
        pause() { ++this.pauses; },
        load() { ++this.loads; },
        removeAttribute() { this.src = null; },
        play() { return new Promise((resolve, reject) => rejections.push(reject)); },
    };
    const definitions = { first: { src: "video:first" },
        second: { src: "video:second" } };
    const sprites = { torch: { id: "torch", name: "Torch",
        defaultAnimation: "idle",
        lods: [{ frames: { idle: [{ imageId: "torch-image" }] } }],
        viewportPresentation: {
            anchor: "bottomRight", x: 4, y: 6, width: 32, height: 48,
            zIndex: 7, pixelated: true,
        } } };
    const images = { "torch-image": { src: "image:torch", width: 32, height: 48 } };
    const world = {
        getViewportOverlayDefinition: id => definitions[id],
        getSpriteDefinition: id => sprites[id],
        getImageDefinition: id => images[id],
    };
    const host = {
        appendChild(element) { children.push(element); },
        animate(keyframes, options) {
            const animation = { keyframes, options, cancelled: false,
                cancel() { this.cancelled = true; } };
            animations.push(animation);
            return animation;
        },
    };
    const renderer = { effects: { drunkenness: 0 },
        transitionEffect: (...args) => transitions.push(args) };
    const createImage = () => ({ style: {}, dataset: {}, classes: [],
        classList: { add(name) { this.owner.classes.push(name); }, owner: null },
        remove() {
            const index = children.indexOf(this);
            if (index !== -1) children.splice(index, 1);
        } });
    const imageFactory = () => {
        const image = createImage();
        image.classList.owner = image;
        return image;
    };
    const adapter = new Adapter(error => errors.push(error), video, {
        host, renderer, createImage: imageFactory,
        scheduleTask(callback, delayMs) {
            const task = { callback, delayMs, cancelled: false };
            scheduled.push(task);
            return task;
        },
        cancelTask(task) { task.cancelled = true; },
    });
    adapter.apply(world, { id: "one" });
    adapter.setActive(true);
    return { adapter, video, world, definitions, sprites, errors, rejections,
        host, children, transitions, animations, scheduled, images };
}

test("overlays play once, replace scripts only, and clear on completion", () => {
    const game = harness();
    assert.equal(game.adapter.play("first"), true);
    assert.equal(game.video.src, "video:first");
    assert.equal(game.video.hidden, false);
    assert.equal(game.video.muted, false);
    assert.equal(game.video.loop, false);
    const oldEnd = game.video.onended;
    game.adapter.play("second");
    oldEnd();
    assert.equal(game.video.src, "video:second");
    game.video.onended();
    assert.equal(game.video.hidden, true);
    assert.equal(game.video.src, null);
});

test("map changes, Reset, and inactivity cancel without automatic resumption", () => {
    const game = harness();
    game.adapter.play("first");
    game.adapter.apply(game.world, { id: "one" }, true);
    assert.equal(game.video.hidden, false);
    game.adapter.apply(game.world, { id: "two" }, true);
    assert.equal(game.video.hidden, true);
    game.adapter.play("first");
    game.adapter.apply(game.world, { id: "two" }, false);
    assert.equal(game.video.hidden, true);
    game.adapter.play("first");
    game.adapter.setActive(false);
    assert.equal(game.adapter.play("second"), false);
    game.adapter.setActive(true);
    assert.equal(game.video.hidden, true);
});

test("removed or replaced asset sources cancel an existing overlay", () => {
    const game = harness();
    game.adapter.play("first");
    game.definitions.first.src = "changed";
    game.adapter.apply(game.world, { id: "one" }, true);
    assert.equal(game.video.hidden, true);
    game.adapter.play("first");
    delete game.definitions.first;
    game.adapter.apply(game.world, { id: "one" }, true);
    assert.equal(game.video.hidden, true);
});

test("late rejections cannot stop replacements; active failures report origin", async () => {
    const game = harness();
    game.adapter.play("first");
    game.adapter.play("second", { origin: { owner: "guard", event: "touch" },
        source: { name: "guard:touch", line: 2 } });
    game.rejections[0](new Error("Stale rejection"));
    await Promise.resolve();
    assert.equal(game.video.hidden, false);
    assert.equal(game.errors.length, 0);
    game.rejections[1](new Error("Playback rejected"));
    await Promise.resolve();
    assert.equal(game.video.hidden, true);
    assert.equal(game.errors[0].owner, "guard");
    assert.equal(game.errors[0].source.line, 2);
    assert.equal(game.errors[0].code, "OVERLAY_PLAYBACK");
    assert.equal(game.adapter.play("unknown"), false);
    assert.equal(game.errors[1].code, "OVERLAY_REQUEST");
});

test("bare overlay commands dispatch through registry and reject planning events", async () => {
    const game = harness();
    const program = BAStard.compile({ handlers: {
        touch: 'play viewport overlay "first" stop viewport overlay',
    } });
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("actor");
    const result = runtime.run(program, "touch", { owner,
        helperContext: { overlays: game.adapter } });
    assert.equal(result.suspended, true);
    assert.equal(game.video.hidden, false);
    game.video.onended();
    await result.completion;
    assert.equal(game.video.hidden, true);
    for (const name of ["movePlan", "battlePlan"]) {
        assert.throws(() => BAStard.compile({
            functions: 'function present play viewport overlay "first" end',
            handlers: { [name]: "call present return false" },
        }), error => error.code === "HELPER_CONTEXT");
    }
});

test("persistent viewport sprites survive maps, serialize, restore, and validate assets",
    () => {
    const game = harness();
    assert.equal(game.adapter.showSprite("missing"), false);
    assert.equal(game.adapter.showSprite("torch"), true);
    assert.equal(game.children.length, 1);
    assert.equal(game.children[0].src, "image:torch");
    assert.equal(game.children[0].style.right, "4px");
    assert.equal(game.children[0].style.bottom, "6px");
    assert.deepEqual(game.adapter.exportPresentationState(), {
        sprites: ["torch"],
    });

    game.adapter.apply(game.world, { id: "two" }, true);
    assert.equal(game.children.length, 1);
    game.images["torch-image"].src = "image:replacement";
    game.adapter.apply(game.world, { id: "two" }, true);
    assert.equal(game.children.length, 0);
    game.adapter.restorePresentationState({ sprites: ["torch"] });
    assert.equal(game.children[0].src, "image:replacement");
    assert.equal(game.adapter.hideSprite("torch"), true);
    assert.equal(game.adapter.hideSprite("torch"), false);
});

test("transient viewport sprites are excluded from saves and lifecycle-cleaned",
    () => {
    const game = harness();
    assert.equal(game.adapter.showTransientSprite("torch"), true);
    assert.equal(game.children.length, 1);
    assert.deepEqual(game.adapter.exportPresentationState(), { sprites: [] });
    game.adapter.apply(game.world, { id: "one" }, true);
    assert.equal(game.children.length, 1);
    game.adapter.apply(game.world, { id: "two" }, true);
    assert.equal(game.children.length, 0);
    game.adapter.showTransientSprite("torch");
    game.adapter.clearTransient();
    assert.equal(game.children.length, 0);
});

test("flashed viewport sprites expire, retrigger, and lifecycle-clean timers", () => {
    const game = harness();
    assert.equal(game.adapter.flashSprite("missing", 100), false);
    assert.equal(game.adapter.flashSprite("torch", -1), false);
    assert.equal(game.adapter.flashSprite("torch", 400), true);
    assert.equal(game.children.length, 1);
    const first = game.scheduled[0];
    assert.equal(first.delayMs, 400);

    assert.equal(game.adapter.flashSprite("torch", 250), true);
    assert.equal(first.cancelled, true);
    assert.equal(game.children.length, 1);
    first.callback();
    assert.equal(game.children.length, 1);
    game.scheduled[1].callback();
    assert.equal(game.children.length, 0);

    game.adapter.flashSprite("torch", 100);
    const pending = game.scheduled[2];
    game.adapter.clearTransient();
    assert.equal(pending.cancelled, true);
    assert.equal(game.children.length, 0);
});

test("scene effects and viewport shakes clear on reset or deactivation", () => {
    const game = harness();
    assert.equal(game.adapter.transitionEffect("unknown", 1, 100), false);
    assert.equal(game.adapter.transitionEffect("drunkenness", 0.5, 100), true);
    assert.equal(game.adapter.shake(250, 12), true);
    assert.deepEqual(game.transitions, [["drunkenness", 0.5, 100]]);
    assert.equal(game.animations.length, 1);

    game.adapter.clearTransient();
    assert.equal(game.animations[0].cancelled, true);
    assert.deepEqual(game.transitions.at(-1), ["drunkenness", 0, 0]);
    game.adapter.setActive(false);
    assert.equal(game.adapter.transitionEffect("drunkenness", 1, 0), false);
    assert.equal(game.adapter.shake(100, 1), false);
});

test("effect pulses fall automatically and lifecycle cleanup cancels timers", () => {
    const game = harness();
    assert.equal(game.adapter.pulseEffect(
        "drunkenness", 1, 4800, 20000, 4000), true);
    assert.deepEqual(game.transitions, [["drunkenness", 1, 4800]]);
    assert.equal(game.scheduled[0].delayMs, 24800);
    game.scheduled[0].callback();
    assert.deepEqual(game.transitions.at(-1), ["drunkenness", 0, 4000]);

    assert.equal(game.adapter.pulseEffect(
        "drunkenness", 0.5, 10, 20, 30), true);
    const pending = game.scheduled[1];
    game.adapter.clearTransient();
    assert.equal(pending.cancelled, true);
    assert.deepEqual(game.transitions.at(-1), ["drunkenness", 0, 0]);
    pending.callback();
    assert.deepEqual(game.transitions.at(-1), ["drunkenness", 0, 0]);
});

test("presentation commands dispatch through the scripting registry", () => {
    const calls = [];
    const overlays = {
        showSprite: id => { calls.push(["show", id]); return true; },
        hideSprite: id => { calls.push(["hide", id]); return true; },
        flashSprite: (...args) => { calls.push(["flash", ...args]); return true; },
        transitionEffect: (...args) => {
            calls.push(["effect", ...args]); return true;
        },
        pulseEffect: (...args) => {
            calls.push(["pulse", ...args]); return true;
        },
        shake: (...args) => { calls.push(["shake", ...args]); return true; },
    };
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("actor");
    const program = BAStard.compile(
        'show viewport sprite "torch" ' +
        'flash viewport sprite "torch" 400 milliseconds ' +
        'transition scene effect "drunkenness" 1 500 milliseconds ' +
        'pulse scene effect "drunkenness" 0.5 100 milliseconds 200 milliseconds 300 milliseconds ' +
        'shake viewport 250 milliseconds 8 hide viewport sprite "torch"'
    );
    assert.equal(runtime.run(program, "main", {
        owner, helperContext: { overlays },
    }).logs.length, 0);
    assert.deepEqual(calls, [
        ["show", "torch"], ["flash", "torch", 400],
        ["effect", "drunkenness", 1, 500],
        ["pulse", "drunkenness", 0.5, 100, 200, 300],
        ["shake", 250, 8], ["hide", "torch"],
    ]);
});

test("battle playback timeout releases a stalled action and clears its timer", async () => {
    const g = harness();
    const completion = g.adapter.playRequest("first", { playbackTimeoutMs: 30000 });
    const timeout = g.scheduled.at(-1);
    assert.equal(timeout.delayMs, 30000);
    timeout.callback();
    assert.equal(await completion, "failed");
    assert.equal(g.video.hidden, true);
    assert.equal(timeout.cancelled, true);
});

test("early battle cue releases completion while replacement cancels old media cleanup", async () => {
    const g = harness();
    g.definitions.first.cues = [{ event: "advance", startMs: 50 }];
    const completion = g.adapter.playUntilCue("first", "advance", { playbackTimeoutMs: 30000 });
    const oldTimeout = g.scheduled.at(-1);
    g.video.currentTime = 0.05; g.video.ontimeupdate();
    assert.equal(await completion, "cue");
    assert.equal(g.video.hidden, false);
    assert.equal(g.adapter.inputLocked, false);
    g.adapter.play("second");
    assert.equal(oldTimeout.cancelled, true);
    oldTimeout.callback();
    assert.equal(g.video.src, "video:second");
    assert.equal(g.video.hidden, false);
});
