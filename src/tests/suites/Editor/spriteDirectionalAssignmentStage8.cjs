"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const SpriteFrameEditing = require(
    "../../../scripts/SpriteFrameEditing.js");

const root = path.resolve(__dirname, "../../..");
const compositionPath = path.join(root,
    "scripts/editor/SpriteCompositionEditor.js");
const compositionSource = fs.readFileSync(compositionPath, "utf8");

function makeSprite() {
    const makeFrame = (lodIndex, frameIndex) => ({
        directions: Array.from({ length: 8 }, (_, directionIndex) => ({
            imageId: `lod-${lodIndex}-frame-${frameIndex}` +
                `-view-${directionIndex}`,
        })),
    });
    return {
        id: "example", directional: true, defaultAnimation: "idle",
        animations: {
            idle: { frameDurationMs: 100, loop: true },
            hurt: { frameDurationMs: 100, loop: false },
        },
        lods: Array.from({ length: 2 }, (_, lodIndex) => ({
            frames: {
                idle: Array.from({ length: 3 }, (_, frameIndex) =>
                    makeFrame(lodIndex, frameIndex)),
                hurt: [makeFrame(lodIndex, 3)],
            },
        })),
    };
}

function loadCompositionEditor(sprite) {
    const context = {
        Editor: {},
        SpriteFrameEditing,
        structuredClone,
    };
    vm.runInNewContext(compositionSource, context, {
        filename: compositionPath,
    });
    const editor = context.Editor;
    editor.spriteDrafts = new Map();
    editor.world = {
        getImageDefinition: imageId => imageId === "new-image" ?
            { id: imageId } : null,
        getSpriteDefinition: id => id === sprite.id ? sprite : null,
    };
    editor.saveDefinitionChange = (definition, update) => {
        const next = structuredClone(editor.spriteDrafts.get(
            definition.id) ?? sprite);
        update(next);
        editor.spriteDrafts.set(definition.id, next);
    };
    return editor;
}

test("replacement edits one direction in one frame of one LOD", () => {
    const sprite = makeSprite();
    const before = structuredClone(sprite);
    SpriteFrameEditing.replace(sprite, "idle", 1, 2, "new-image", 6);
    assert.equal(sprite.lods[1].frames.idle[2].directions[6].imageId,
        "new-image");
    before.lods[1].frames.idle[2].directions[6].imageId = "new-image";
    assert.deepEqual(sprite, before);
});

test("directional replacement cannot update all views implicitly", () => {
    const sprite = makeSprite();
    const before = structuredClone(sprite);
    for (const directionIndex of [null, -1, 8, 2.5]) {
        assert.throws(() => SpriteFrameEditing.replace(sprite,
            "idle", 0, 0, "new-image", directionIndex),
        /direction/i);
    }
    assert.deepEqual(sprite, before);
});

test("non-directional Sprite replacement still edits one frame", () => {
    const sprite = makeSprite();
    sprite.directional = false;
    for (const lod of sprite.lods) {
        for (const [animation, frames] of Object.entries(lod.frames)) {
            lod.frames[animation] = frames.map(frame => ({
                imageId: frame.directions[0].imageId,
            }));
        }
    }
    SpriteFrameEditing.replace(sprite, "idle", 0, 1, "new-image");
    assert.equal(sprite.lods[0].frames.idle[1].imageId, "new-image");
    assert.notEqual(sprite.lods[1].frames.idle[1].imageId, "new-image");
});

test("editor assignment helper preserves every unrelated Sprite view", () => {
    const sprite = makeSprite();
    const editor = loadCompositionEditor(sprite);
    const before = structuredClone(sprite);
    const target = {
        lodIndex: 1, animationName: "hurt",
        frameIndex: 0, directionIndex: 5,
    };
    assert.equal(editor.assignSpriteDirectionalImage(
        sprite.id, target, "new-image"), true);
    const updated = editor.spriteDrafts.get(sprite.id);
    before.lods[1].frames.hurt[0].directions[5].imageId = "new-image";
    assert.deepEqual(updated, before);
    assert.equal(editor.spriteDirectionalActiveTarget.directionIndex, 5);
    assert.equal(editor.spriteDirectionalActiveTarget.lodIndex, 1);
    assert.equal(editor.spriteDirectionalActiveTarget.animationName, "hurt");
    assert.equal(updated.lods[0].frames.idle.length, 3);
});

test("invalid directional assignments cannot change a frame", () => {
    const sprite = makeSprite();
    const editor = loadCompositionEditor(sprite);
    const before = structuredClone(sprite);
    assert.equal(editor.assignSpriteDirectionalImage(sprite.id, {
        lodIndex: 2, animationName: "idle", frameIndex: 0,
        directionIndex: 1,
    }, "new-image"), false);
    assert.equal(editor.assignSpriteDirectionalImage(sprite.id, {
        lodIndex: 0, animationName: "idle", frameIndex: 0,
        directionIndex: 8,
    }, "new-image"), false);
    assert.equal(editor.assignSpriteDirectionalImage(sprite.id, {
        lodIndex: 0, animationName: "idle", frameIndex: 0,
        directionIndex: 1,
    }, "not-in-pool"), false);
    assert.deepEqual(sprite, before);
    assert.equal(editor.spriteDrafts.size, 0);
});

test("directional UI isolates slot drops and library clicks", () => {
    assert.match(compositionSource, /event\.stopPropagation\(\)/);
    assert.match(compositionSource,
        /if \(lodIndex === 0 && !sprite\.directional\)/);
    assert.match(compositionSource,
        /this\.assignSpriteDirectionalImage\(\s*state\.id, target,/);
    assert.match(compositionSource, /SpriteFrameEditing\.replace\(next,/);
    const fixture = path.join(root,
        "tests/fixtures/sprite-directional-assignment-stage8.html");
    assert.ok(fs.existsSync(fixture), "interactive regression fixture missing");
});
