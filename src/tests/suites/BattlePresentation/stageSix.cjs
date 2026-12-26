"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Schema = require("../../../scripts/BattlePresentationSchema.js");
const Timeline = require(
    "../../../scripts/editor/SpriteEffectTimeline.js"
);

const root = path.resolve(__dirname, "../../..");

function definition() {
    return {
        id: "bounce", name: "Bounce", durationMs: 200,
        interpolation: "linear",
        keyframes: [
            { offset: 0, translateX: 0 },
            { offset: 0.5, translateX: 20 },
            { offset: 1, translateX: 0 },
        ],
    };
}

class FakeElement {
    constructor(type) {
        this.type = type;
        this.children = [];
        this.listeners = new Map();
        this.attributes = {};
        this.style = {};
        this.classes = new Set();
        this.classList = {
            toggle: (name, enabled) => {
                if (enabled) {
                    this.classes.add(name);
                } else {
                    this.classes.delete(name);
                }
            },
        };
    }

    append(...elements) {
        this.children.push(...elements);
    }

    appendChild(element) {
        this.children.push(element);
    }

    setAttribute(name, value) {
        this.attributes[name] = value;
    }

    addEventListener(name, callback) {
        this.listeners.set(name, callback);
    }

    fire(name, event = {}) {
        this.listeners.get(name)?.({
            target: this, button: 0, isPrimary: true,
            pointerId: 1, clientX: 50,
            preventDefault() {}, stopPropagation() {},
            ...event,
        });
    }

    getBoundingClientRect() {
        return { left: 0, width: 100 };
    }

    setPointerCapture(pointerId) {
        this.capturedPointerId = pointerId;
    }
}

function fixture() {
    const previousDocument = global.document;
    global.document = {
        createElement(type) {
            return new FakeElement(type);
        },
    };
    const effect = definition();
    const previews = [];
    const commits = [];
    const inserts = [];
    const selections = [];
    const host = new FakeElement("div");
    const preview = {
        definition: effect,
        progress: 0,
        renderer: {
            sampleBattleSpriteEffect() {
                return { translateX: 10 };
            },
        },
        seek(progress) {
            this.progress = progress;
            previews.push(progress);
        },
    };
    const timeline = new Timeline({
        definition: effect, preview, host, selectedIndex: 1,
        onSelect: index => selections.push(index),
        onCommit: (...args) => commits.push(args),
        onAdd: value => inserts.push(value),
    });
    return {
        timeline, effect, host, preview, previews, commits, inserts,
        selections,
        restore() {
            if (previousDocument === undefined) {
                delete global.document;
            } else {
                global.document = previousDocument;
            }
        },
    };
}

test("timeline offset constraints keep endpoints fixed and frames ordered", () => {
    const frames = definition().keyframes;
    assert.equal(Timeline.clampOffset(frames, 0, 0.2), 0);
    assert.equal(Timeline.clampOffset(frames, 2, 0.8), 1);
    assert.equal(Timeline.clampOffset(frames, 1, -1), 0.001);
    assert.equal(Timeline.clampOffset(frames, 1, 2), 0.999);
    assert.equal(Timeline.clampOffset(frames, 1, 0.3674), 0.367);
    assert.equal(Timeline.clampOffset(frames, 1, NaN), 0.5);
    assert.deepEqual(Schema.normalizeEffect({
        ...definition(), keyframes: [
            frames[0], { ...frames[1], offset: 0.001 }, frames[2],
        ],
    }).keyframes[1].offset, 0.001);
});

test("timeline adds at playhead with existing pose and strict ordering", () => {
    const effect = definition();
    const item = Timeline.insertedFrame(effect, 0.25, () => ({
        translateX: 10, opacity: 1,
    }));
    assert.deepEqual(item, {
        index: 1, frame: { offset: 0.25, translateX: 10 },
    });
    const frames = effect.keyframes.slice();
    frames.splice(item.index, 0, item.frame);
    assert.equal(Schema.normalizeEffect({
        ...effect, keyframes: frames,
    }).keyframes.length, 4);
    const onMarker = Timeline.insertedFrame(effect, 0.5, () => ({
        translateX: 5,
    }));
    assert.equal(onMarker.index, 1);
    assert.equal(onMarker.frame.offset, 0.25);
    const atEndpoint = Timeline.insertionAt(effect.keyframes, 1);
    assert.equal(atEndpoint.offset, 0.25);
    assert.equal(effect.keyframes.length, 3);
});

test("step interpolation inserts the previous authored pose", () => {
    const effect = definition();
    effect.interpolation = "step";
    effect.keyframes[0].tintAmount = 0.8;
    const item = Timeline.insertedFrame(effect, 0.25, () => {
        throw new Error("Step insertion must not request a sampled pose");
    });
    assert.deepEqual(item.frame, {
        offset: 0.25, translateX: 0, tintAmount: 0.8,
    });
});

test("timeline respects the maximum keyframe count", () => {
    const keyframes = Array.from({ length: 256 }, (_, i) => ({
        offset: i / 255,
    }));
    assert.equal(Timeline.insertionAt(keyframes, 0.5), null);
});

test("timeline dragging previews the pose without committing until release",
    () => {
        const context = fixture();
        try {
            const { timeline, preview, commits, effect } = context;
            const marker = timeline.markers[1];
            marker.fire("pointerdown");
            assert.equal(marker.capturedPointerId, 1);
            assert.equal(preview.progress, 0.5);
            marker.fire("pointermove", { clientX: 75 });
            assert.equal(commits.length, 0);
            assert.equal(preview.progress, 0.75);
            assert.equal(preview.definition.keyframes[1].offset, 0.75);
            assert.equal(effect.keyframes[1].offset, 0.5);
            marker.fire("pointerup", { clientX: 75 });
            assert.deepEqual(commits, [[1, 0.75]]);
        } finally {
            context.timeline.dispose();
            context.restore();
        }
    });

test("cancelled drag restores the unmodified World definition", () => {
    const context = fixture();
    try {
        const { timeline, preview, commits, effect } = context;
        const marker = timeline.markers[1];
        marker.fire("pointerdown");
        marker.fire("pointermove", { clientX: 81 });
        marker.fire("pointercancel");
        assert.equal(preview.definition, effect);
        assert.equal(preview.progress, 0.5);
        assert.equal(marker.style.left, "50%");
        assert.deepEqual(commits, []);
        timeline.dispose();
        marker.fire("pointerdown");
        assert.deepEqual(commits, []);
    } finally {
        context.restore();
    }
});

test("dragging cannot reorder frames and Escape cancels edits", () => {
    const context = fixture();
    try {
        const { timeline, preview, effect, commits } = context;
        const marker = timeline.markers[1];
        marker.fire("pointerdown");
        marker.fire("pointermove", { clientX: 100 });
        assert.equal(preview.progress, 0.999);
        assert.equal(effect.keyframes[1].offset, 0.5);
        marker.fire("keydown", { key: "Escape" });
        assert.equal(preview.definition, effect);
        assert.equal(preview.progress, 0.5);
        assert.equal(commits.length, 0);
        marker.fire("pointerup");
        assert.equal(commits.length, 0);
    } finally {
        context.timeline.dispose();
        context.restore();
    }
});

test("timeline marker selection, scrub and keyboard adjustment work", () => {
    const context = fixture();
    try {
        const { timeline, preview, commits, selections } = context;
        timeline.markers[2].fire("click");
        assert.equal(preview.progress, 1);
        assert.equal(timeline.markers[2].attributes["aria-pressed"], "true");
        timeline.track.fire("pointerdown", { clientX: 26 });
        assert.equal(preview.progress, 0.26);
        assert.equal(Timeline.progressFromEvent(timeline.track, {
            clientX: 1000,
        }), 1);
        timeline.markers[1].fire("keydown", {
            key: "ArrowRight", shiftKey: true,
        });
        assert.deepEqual(commits, [[1, 0.51, true]]);
        assert.equal(selections.at(-1), 1);
        timeline.markers[0].fire("keydown", { key: "ArrowRight" });
        assert.equal(commits.length, 1);
    } finally {
        context.timeline.dispose();
        context.restore();
    }
});

test("adding from the timeline uses the current playhead", () => {
    const context = fixture();
    const previousSchema = global.BattlePresentationSchema;
    global.BattlePresentationSchema = Schema;
    try {
        const { timeline, preview, inserts } = context;
        preview.progress = 0.75;
        timeline.host.children.at(-1).children[0].fire("click");
        assert.deepEqual(inserts, [{
            index: 2, frame: { offset: 0.75, translateX: 10 },
        }]);
        timeline.setPlayhead(0.75);
        assert.equal(timeline.playhead.style.left, "75%");
        timeline.dispose();
        timeline.setPlayhead(0.1);
        assert.equal(timeline.playhead.style.left, "75%");
    } finally {
        if (previousSchema === undefined) {
            delete global.BattlePresentationSchema;
        } else {
            global.BattlePresentationSchema = previousSchema;
        }
        context.restore();
    }
});

test("editor connects timeline to validated saves without World changes", () => {
    const script = fs.readFileSync(path.join(root,
        "scripts/editor/EditorBattlePresentations.js"), "utf8");
    const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
    const css = fs.readFileSync(path.join(root,
        "assets/editor/interface.css"), "utf8");
    assert.match(script, /new EditorSpriteEffectTimeline\(/);
    assert.match(script, /next\.keyframes\[index\]\.offset = offset/);
    assert.match(script, /next\.keyframes\.splice\(insertion\.index/);
    assert.match(script, /timeline\.dispose\(\)/);
    assert.match(script, /preview\.onProgress = progress =>/);
    assert.match(script, /spriteEffectTimelineFocusIndex/);
    assert.match(html, /scripts\/editor\/SpriteEffectTimeline\.js/);
    assert.match(css, /\.combat-effect-timeline-marker\.is-selected/);
});
