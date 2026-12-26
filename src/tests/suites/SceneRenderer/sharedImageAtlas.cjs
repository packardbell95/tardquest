"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function makeHarness() {
    const imageSizes = {
        "asset:idle": [4, 4],
        "asset:hurt": [2, 2],
        "asset:other": [3, 3],
    };
    const canvases = [];
    class FakeImage {
        set src(source) {
            const size = imageSizes[source];
            this.naturalWidth = size?.[0] ?? 0;
            this.naturalHeight = size?.[1] ?? 0;
            this.complete = Boolean(size);
            if (size) {
                this.onload?.();
            } else {
                this.onerror?.();
            }
        }
    }
    const document = {
        createElement(type) {
            assert.equal(type, "canvas");
            const canvas = { width: 0, height: 0, drawings: [] };
            canvas.getContext = () => ({
                imageSmoothingEnabled: true,
                drawImage(image, x, y) {
                    canvas.drawings.push({
                        width: image.naturalWidth ?? image.width,
                        height: image.naturalHeight ?? image.height,
                        x, y,
                    });
                },
                getImageData(x, y, width, height) {
                    return {
                        width, height,
                        data: new Uint8ClampedArray(width * height * 4),
                    };
                },
            });
            canvases.push(canvas);
            return canvas;
        },
    };
    const context = vm.createContext({
        console, performance, Image: FakeImage, document,
    });
    const source = fs.readFileSync(path.resolve(__dirname,
        "../../../scripts/SceneRenderer.js"), "utf8");
    vm.runInContext(source, context);
    const renderer = vm.runInContext("SceneRenderer", context);
    return { renderer, canvases };
}

function definition(directional = false) {
    const row = name => directional ? {
        directions: Array.from({ length: 8 }, () => ({ imageId: name })),
    } : { imageId: name };
    return {
        id: "actor", type: "billboard", directional,
        worldWidth: 1, worldHeight: 1, depthOffset: 0,
        defaultAnimation: "idle",
        animations: {
            idle: { frameDurationMs: 100, loop: true },
            hurt: { frameDurationMs: 75, loop: false },
        },
        lods: [{ frames: {
            idle: [row("idle"), row("other")],
            hurt: [row("hurt")],
        } }],
    };
}

const images = Object.fromEntries([
    ["idle", 4, 4], ["hurt", 2, 2], ["other", 3, 3],
].map(([id, width, height]) => [id, {
    id, src: `asset:${id}`, width, height,
}]));

test("shared Image frames build a temporary atlas with aligned frames",
    async () => {
        const { renderer, canvases } = makeHarness();
        const sprite = definition();
        await renderer.loadSpriteDefinitions({ actor: sprite }, images);
        const lod = renderer.getSpriteLodDefinitions(sprite)[0];
        assert.equal(lod.frameWidth, 4);
        assert.equal(lod.frameHeight, 4);
        assert.equal(renderer.spriteImageDataById.actor[0].width, 4);
        assert.equal(renderer.spriteImageDataById.actor[0].height, 12);
        const atlas = canvases.find(item => item.width === 4 &&
            item.height === 12);
        assert.ok(atlas);
        assert.deepEqual(atlas.drawings, [
            { width: 4, height: 4, x: 0, y: 0 },
            { width: 3, height: 3, x: 0, y: 5 },
            { width: 2, height: 2, x: 1, y: 10 },
        ]);
        assert.equal(renderer.getSpriteAnimationRow({
            animationId: "hurt", animationFrame: 0,
        }, sprite), 2);
    });

test("directional Image frames pack eight views per row", async () => {
    const { renderer, canvases } = makeHarness();
    const sprite = definition(true);
    await renderer.loadSpriteDefinitions({ actor: sprite }, images);
    const atlas = canvases.find(item => item.width === 32 &&
        item.height === 12);
    assert.ok(atlas);
    assert.equal(atlas.drawings.length, 24);
    assert.deepEqual(atlas.drawings.slice(-2), [
        { width: 2, height: 2, x: 25, y: 10 },
        { width: 2, height: 2, x: 29, y: 10 },
    ]);
});

test("missing Sprite frame image fails without hanging loading", async () => {
    const { renderer } = makeHarness();
    const sprite = definition();
    delete images.hurt;
    try {
        await assert.rejects(
            renderer.loadSpriteDefinitions({ actor: sprite }, images),
            /Missing Image hurt/);
    } finally {
        images.hurt = { id: "hurt", src: "asset:hurt", width: 2,
            height: 2 };
    }
});
