"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const SpriteImageExport = require("../../../scripts/SpriteImageExport.js");
const TardQuestZipArchive = require(
    "../../../scripts/TardQuestZipArchive.js");

const sprite = {
    id: "mole", name: "The Mole", directional: false,
    animations: {
        idle: { frameDurationMs: 120, loop: true },
        hurt: { frameDurationMs: 90, loop: false },
    },
    lods: [
        { frames: {
            idle: [{ imageId: "idle-a" }, { imageId: "idle-b" }],
            hurt: [{ imageId: "hurt" }],
        } },
        { frames: {
            idle: [{ imageId: "small" }, { imageId: "small" }],
            hurt: [{ imageId: "small" }],
        } },
    ],
};

const images = {
    "idle-a": { src: "blob:idle-a", width: 8, height: 8 },
    "idle-b": { src: "blob:idle-b", width: 12, height: 10 },
    hurt: { src: "blob:hurt", width: 6, height: 11 },
    small: { src: "blob:small", width: 4, height: 4 },
};

function fakeRenderer() {
    const calls = [];
    const contexts = [];
    return {
        calls,
        contexts,
        createCanvas(width, height) {
            const canvas = { width, height };
            const context = {
                imageSmoothingEnabled: true,
                drawImage(image, x, y) {
                    calls.push([image.id, x, y]);
                },
            };
            contexts.push(context);
            return { canvas, context };
        },
        async loadImage(frame) {
            return {
                id: frame.imageId, width: frame.width,
                height: frame.height,
            };
        },
        async encode(canvas) {
            return new Blob([`${canvas.width}x${canvas.height}`], {
                type: "image/png",
            });
        },
        async createZip(entries) {
            return TardQuestZipArchive.create(entries);
        },
    };
}

test("exports all animations in authored order with original frame IDs", () => {
    const before = structuredClone(sprite);
    const plan = SpriteImageExport.plan(sprite, images, {
        animationName: "*", lodIndex: 0,
    });
    assert.deepEqual(plan.frames.map(frame => frame.imageId), [
        "idle-a", "idle-b", "hurt",
    ]);
    assert.equal(plan.animations[0].frameDurationMs, 120);
    assert.equal(plan.animations[1].loop, false);
    assert.equal(plan.animations[1].firstFrame, 2);
    assert.deepEqual(sprite, before);
});

test("exports selected animation and distance variant", () => {
    const plan = SpriteImageExport.plan(sprite, images, {
        animationName: "idle", lodIndex: 1,
    });
    assert.deepEqual(plan.frames.map(frame => frame.imageId), [
        "small", "small",
    ]);
    assert.equal(plan.animations.length, 1);
});

test("chooses the requested directional view", () => {
    const directional = structuredClone(sprite);
    directional.directional = true;
    for (const lod of directional.lods) {
        for (const [animation, frames] of Object.entries(lod.frames)) {
            lod.frames[animation] = frames.map(frame => ({
                directions: Array.from({ length: 8 }, (_, index) => ({
                    imageId: index === 7 ? "hurt" : frame.imageId,
                })),
            }));
        }
    }
    const plan = SpriteImageExport.plan(directional, images, {
        animationName: "hurt", directionIndex: 7,
    });
    assert.equal(plan.frames[0].imageId, "hurt");
    assert.equal(plan.directionIndex, 7);
    assert.throws(() => SpriteImageExport.plan(directional, images, {
        directionIndex: 8,
    }), /LOD and direction/);
});

test("rejects missing frames and invalid layout without mutating data", () => {
    assert.throws(() => SpriteImageExport.plan(sprite, {}, {}),
        /missing or invalid Image/);
    const plan = SpriteImageExport.plan(sprite, images);
    assert.throws(() => SpriteImageExport.layout(plan, {
        columns: 0,
    }), /out of range/);
    assert.throws(() => SpriteImageExport.layout(plan, {
        padding: -1,
    }), /out of range/);
});

test("sheet export packs mixed-size frames without smoothing", async () => {
    const plan = SpriteImageExport.plan(sprite, images);
    const renderer = fakeRenderer();
    const sheet = SpriteImageExport.layout(plan, {
        columns: 2, padding: 1,
    });
    assert.equal(sheet.width, 25);
    assert.equal(sheet.height, 23);
    assert.deepEqual(sheet.frames.map(frame => [frame.x, frame.y]), [
        [0, 0], [13, 0], [0, 12],
    ]);
    const result = await SpriteImageExport.build(plan, {
        mode: "sheet", columns: 2, padding: 1,
    }, renderer);
    assert.equal(result.filename, "mole-sheet.png");
    assert.equal(await result.blob.text(), "25x23");
    assert.deepEqual(renderer.calls, [
        ["idle-a", 0, 0], ["idle-b", 13, 0], ["hurt", 0, 12],
    ]);
    assert.ok(renderer.contexts.every(context =>
        context.imageSmoothingEnabled === false));
});

test("sheet ZIP contains PNG and corresponding frame rectangles", async () => {
    const plan = SpriteImageExport.plan(sprite, images);
    const result = await SpriteImageExport.build(plan, {
        mode: "sheet-zip", columns: 3, padding: 2,
    }, fakeRenderer());
    assert.equal(result.filename, "mole-sheet.zip");
    const archive = await TardQuestZipArchive.open(result.blob);
    assert.deepEqual(archive.paths(), ["sprite.png", "sprite.json"]);
    const data = JSON.parse(await archive.text("sprite.json"));
    assert.equal(data.animations[1].frameDurationMs, 90);
    assert.equal(data.frames[2].x, 28);
    assert.equal(data.frames[2].imageId, "hurt");
});

test("individual frames ZIP preserves image order and dimensions", async () => {
    const plan = SpriteImageExport.plan(sprite, images);
    const renderer = fakeRenderer();
    const result = await SpriteImageExport.build(plan, {
        mode: "frames-zip",
    }, renderer);
    assert.equal(result.filename, "mole-frames.zip");
    const archive = await TardQuestZipArchive.open(result.blob);
    assert.deepEqual(archive.paths(), [
        "frames/idle-0001.png", "frames/idle-0002.png",
        "frames/hurt-0001.png", "sprite.json",
    ]);
    const data = JSON.parse(await archive.text("sprite.json"));
    assert.deepEqual(data.frames.map(frame => frame.filename), [
        "frames/idle-0001.png", "frames/idle-0002.png",
        "frames/hurt-0001.png",
    ]);
    assert.deepEqual(renderer.calls, [
        ["idle-a", 0, 0], ["idle-b", 0, 0], ["hurt", 0, 0],
    ]);
});

test("repeated source frames are decoded only once per export", async () => {
    const plan = SpriteImageExport.plan(sprite, images, {
        animationName: "idle", lodIndex: 1,
    });
    let loads = 0;
    const renderer = fakeRenderer();
    renderer.loadImage = async frame => {
        ++loads;
        return {
            id: frame.imageId,
            width: frame.width, height: frame.height,
        };
    };
    await SpriteImageExport.build(plan, { mode: "frames-zip" }, renderer);
    assert.equal(loads, 1);
    assert.equal(renderer.calls.length, 2);
});

test("editor loads the export implementation before the Sprite workspace", () => {
    const fs = require("node:fs");
    const path = require("node:path");
    const editor = fs.readFileSync(path.resolve(
        __dirname, "../../../editor.html"), "utf8");
    assert.ok(editor.indexOf("scripts/SpriteImageExport.js") > 0);
    assert.ok(editor.indexOf("scripts/SpriteImageExport.js") <
        editor.indexOf("scripts/editor/SpriteCompositionEditor.js"));
    const composition = fs.readFileSync(path.resolve(__dirname,
        "../../../scripts/editor/SpriteCompositionEditor.js"), "utf8");
    assert.match(composition, /appendSpriteExport\(inspector, state, sprite\)/);
    assert.match(composition, /SpriteImageExport\.build/);
});
