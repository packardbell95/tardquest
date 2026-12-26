"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const EditorSpriteEffectPreview = require(
    "../../../scripts/editor/SpriteEffectPreview.js"
);

const root = path.resolve(__dirname, "../../..");

function fakeCanvas() {
    const calls = [];
    const context = {
        calls,
        clearRect() {},
        fillRect() {},
        save() {},
        restore() {},
        translate() {},
        transform() {},
        rotate() {},
        scale() {},
        drawImage(...args) { calls.push(["drawImage", ...args]); },
    };
    return { width: 368, height: 228, getContext: () => context,
        calls };
}

function frameFixture() {
    const sprite = {
        id: "mole", type: "billboard", defaultAnimation: "idle",
        animations: { idle: { frameDurationMs: 100, loop: true } },
        lods: [{ frames: { idle: [{ imageId: "mole-idle" }] } }],
    };
    const image = {
        id: "mole-idle", src: "blob:example", width: 16, height: 20,
    };
    return {
        getSpriteDefinition(id) { return id === "mole" ? sprite : null; },
        getImageDefinition(id) { return id === "mole-idle" ? image : null; },
    };
}

test("World Sprite preview selects an authored idle frame", () => {
    assert.deepEqual(EditorSpriteEffectPreview.resolveSpriteFrame(
        frameFixture(), "mole"
    ), {
        src: "blob:example",
        rectangle: { x: 0, y: 0, width: 16, height: 20 },
    });
    assert.equal(EditorSpriteEffectPreview.resolveSpriteFrame(
        frameFixture(), "nonexistent"
    ), null);
    const world = frameFixture();
    world.getImageDefinition = () => null;
    assert.equal(EditorSpriteEffectPreview.resolveSpriteFrame(
        world, "mole"
    ), null);
});

test("preview uses the renderer sampler and cleans up animation frames",
    async () => {
        const previous = {
            document: global.document,
            requestAnimationFrame: global.requestAnimationFrame,
            cancelAnimationFrame: global.cancelAnimationFrame,
        };
        const frames = new Map();
        let nextId = 0;
        const samples = [];
        const paintCalls = [];
        global.document = { createElement(type) {
            assert.equal(type, "canvas");
            return fakeCanvas();
        } };
        global.requestAnimationFrame = callback => {
            const id = ++nextId;
            frames.set(id, callback);
            return id;
        };
        global.cancelAnimationFrame = id => frames.delete(id);
        try {
            const canvas = fakeCanvas();
            const definition = { durationMs: 200 };
            const slider = { value: "0" };
            const timeLabel = { textContent: "" };
            const playButton = { textContent: "" };
            const status = { textContent: "" };
            const preview = new EditorSpriteEffectPreview({
                definition, world: frameFixture(), canvas,
                slider, timeLabel, playButton, status,
                renderer: {
                    sampleBattleSpriteEffect(def, progress) {
                        assert.equal(def, definition);
                        samples.push(progress);
                        return {
                            translateX: 0, translateY: 0, skewX: 0,
                            skewY: 0, rotation: 0, scaleX: 1,
                            scaleY: 1, opacity: 1, brightness: 1,
                            contrast: 1, hueRotation: 0, invert: 0,
                        };
                    },
                    prepareBattleSpriteFrame(source, rectangle) {
                        paintCalls.push(rectangle);
                        return source;
                    },
                },
            });
            preview.seek(0.5);
            assert.equal(slider.value, "500");
            assert.equal(timeLabel.textContent, "100 / 200 ms");
            assert.equal(samples.at(-1), 0.5);
            assert.ok(paintCalls.length >= 2);
            preview.play();
            assert.equal(playButton.textContent, "Pause");
            assert.equal(frames.size, 1);
            preview.dispose();
            assert.equal(playButton.textContent, "Play");
            assert.equal(frames.size, 0);
            preview.seek(0.8);
            assert.equal(slider.value, "500");
        } finally {
            for (const [key, value] of Object.entries(previous)) {
                if (value === undefined) {
                    delete global[key];
                } else {
                    global[key] = value;
                }
            }
        }
    });

test("a discarded Sprite Image load cannot replace a newer preview", () => {
    const previousDocument = global.document;
    const previousImage = global.Image;
    const createdImages = [];
    global.document = { createElement: () => fakeCanvas() };
    global.Image = class {
        constructor() {
            createdImages.push(this);
        }
    };
    try {
        const status = { textContent: "" };
        const canvas = fakeCanvas();
        const preview = new EditorSpriteEffectPreview({
            definition: { durationMs: 100 }, world: frameFixture(),
            canvas, slider: { value: "0" },
            timeLabel: { textContent: "" },
            playButton: { textContent: "" }, status,
            renderer: {
                sampleBattleSpriteEffect() {
                    return {
                        translateX: 0, translateY: 0,
                        rotation: 0, skewX: 0, skewY: 0,
                        scaleX: 1, scaleY: 1, brightness: 1,
                        contrast: 1, hueRotation: 0, invert: 0, opacity: 1,
                    };
                },
                prepareBattleSpriteFrame(source) {
                    return source;
                },
            },
        });
        preview.loadSprite("mole");
        assert.equal(createdImages.length, 1);
        const oldImage = createdImages[0];
        preview.loadSprite("");
        oldImage.onload();
        assert.match(status.textContent, /Sample sprite/);
        preview.dispose();
        preview.loadSprite("mole");
        createdImages.at(-1).onload();
        assert.equal(preview.disposed, true);
    } finally {
        if (previousDocument === undefined) {
            delete global.document;
        } else {
            global.document = previousDocument;
        }
        if (previousImage === undefined) {
            delete global.Image;
        } else {
            global.Image = previousImage;
        }
    }
});

test("previously loaded World Sprite survives inspector rebuilds", () => {
    const previousDocument = global.document;
    const previousImage = global.Image;
    const createdImages = [];
    global.document = { createElement: () => fakeCanvas() };
    global.Image = class {
        constructor() {
            createdImages.push(this);
        }
    };
    const world = frameFixture();
    const options = {
        definition: { durationMs: 100 }, world,
        slider: { value: "0" }, timeLabel: { textContent: "" },
        playButton: { textContent: "" }, status: { textContent: "" },
        renderer: {
            sampleBattleSpriteEffect() {
                return {
                    translateX: 0, translateY: 0, rotation: 0,
                    skewX: 0, skewY: 0, scaleX: 1, scaleY: 1,
                    brightness: 1, contrast: 1, hueRotation: 0,
                    invert: 0, opacity: 1,
                };
            },
            prepareBattleSpriteFrame(source) {
                return source;
            },
        },
    };
    try {
        const first = new EditorSpriteEffectPreview({
            ...options, canvas: fakeCanvas(),
        });
        first.loadSprite("mole");
        assert.equal(createdImages.length, 1);
        createdImages[0].onload();
        assert.equal(first.source, createdImages[0]);
        first.dispose();

        const rebuilt = new EditorSpriteEffectPreview({
            ...options, canvas: fakeCanvas(),
        });
        rebuilt.loadSprite("mole");
        assert.equal(createdImages.length, 1,
            "the inspector must not load the same Image again");
        assert.equal(rebuilt.source, createdImages[0]);
        assert.match(rebuilt.status.textContent, /Using the selected/);
        rebuilt.dispose();

        const otherWorld = new EditorSpriteEffectPreview({
            ...options, world: frameFixture(), canvas: fakeCanvas(),
        });
        otherWorld.loadSprite("mole");
        assert.equal(createdImages.length, 2,
            "different Worlds must not share an image cache");
        otherWorld.dispose();
    } finally {
        if (previousDocument === undefined) {
            delete global.document;
        } else {
            global.document = previousDocument;
        }
        if (previousImage === undefined) {
            delete global.Image;
        } else {
            global.Image = previousImage;
        }
    }
});

test("preview interpolates with the exact runtime sampler", () => {
    const rendererContext = vm.createContext({ console, performance });
    const source = fs.readFileSync(path.join(root,
        "scripts/SceneRenderer.js"), "utf8");
    vm.runInContext(source, rendererContext);
    const renderer = vm.runInContext("SceneRenderer", rendererContext);
    const definition = {
        durationMs: 250, interpolation: "smooth",
        keyframes: [
            { offset: 0, translateX: 0, rotation: 0 },
            { offset: 0.5, translateX: 30, rotation: 10 },
            { offset: 1, translateX: 0, rotation: 0 },
        ],
    };
    assert.equal(renderer.sampleBattleSpriteEffect(
        definition, 0.5
    ).translateX, 30);
    assert.equal(renderer.sampleBattleSpriteEffect(
        definition, 1
    ).translateX, 0);
    assert.equal(renderer.sampleBattleSpriteEffect(
        definition, 0.25
    ).translateX, 15);
});

test("Sprite Effect editor integrates a playable preview without new World data",
    () => {
        const script = fs.readFileSync(path.join(root,
            "scripts/editor/EditorBattlePresentations.js"), "utf8");
        const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
        const css = fs.readFileSync(path.join(root,
            "assets/editor/interface.css"), "utf8");
        assert.match(script, /appendSpriteEffectPreview\(\$layout, definition\)/);
        assert.match(script, /definitionPreviewCleanups\.push/);
        assert.match(script, /new EditorSpriteEffectPreview\(/);
        assert.match(html, /scripts\/editor\/SpriteEffectPreview\.js/);
        assert.match(html, /scripts\/SceneRenderer\.js/);
        assert.match(css, /\.combat-effect-preview-canvas/);
    });
