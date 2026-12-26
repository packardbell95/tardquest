"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../../..");
const SpriteFrameEditing = require(
    "../../../scripts/SpriteFrameEditing.js");

function makeSprite(directional = false) {
    const frame = (id) => SpriteFrameEditing.frameFromImage(
        id, directional);
    return {
        directional,
        animations: { idle: { frameDurationMs: 100, loop: true } },
        lods: [
            { frames: { idle: [frame("near-a"), frame("near-b")] } },
            { frames: { idle: [frame("far-a"), frame("far-b")] } },
        ],
    };
}

function ids(sprite, index = 0) {
    return sprite.lods[index].frames.idle.map(frame =>
        sprite.directional ? frame.directions[0].imageId : frame.imageId);
}

test("frame moving keeps all distance variants in the same order", () => {
    const sprite = makeSprite();
    SpriteFrameEditing.move(sprite, "idle", 0, 1);
    assert.deepEqual(ids(sprite), ["near-b", "near-a"]);
    assert.deepEqual(ids(sprite, 1), ["far-b", "far-a"]);
});

test("duplication deep copies each LOD and preserves independent Images", () => {
    const sprite = makeSprite(true);
    sprite.lods[0].frames.idle[0].directions[5].imageId = "side";
    SpriteFrameEditing.duplicate(sprite, "idle", 0);
    assert.deepEqual(ids(sprite), ["near-a", "near-a", "near-b"]);
    assert.deepEqual(ids(sprite, 1), ["far-a", "far-a", "far-b"]);
    sprite.lods[0].frames.idle[1].directions[5].imageId = "other";
    assert.equal(sprite.lods[0].frames.idle[0].directions[5].imageId,
        "side");
});

test("palette insertion adds one image frame at every LOD", () => {
    const sprite = makeSprite(true);
    SpriteFrameEditing.insert(sprite, "idle", 1, "hurt-frame");
    assert.equal(sprite.lods[0].frames.idle[1].directions.length, 8);
    for (const lod of sprite.lods) {
        assert.deepEqual(lod.frames.idle[1].directions.map(view =>
            view.imageId), Array(8).fill("hurt-frame"));
    }
});

test("append, delete and replace keep frame invariants", () => {
    const sprite = makeSprite();
    SpriteFrameEditing.insert(sprite, "idle", 2);
    assert.deepEqual(ids(sprite), ["near-a", "near-b", "near-b"]);
    assert.deepEqual(ids(sprite, 1), ["far-a", "far-b", "far-b"]);
    SpriteFrameEditing.replace(sprite, "idle", 1, 0, "new-far");
    assert.deepEqual(ids(sprite, 1), ["new-far", "far-b", "far-b"]);
    SpriteFrameEditing.remove(sprite, "idle", 1);
    assert.deepEqual(ids(sprite), ["near-a", "near-b"]);
    assert.deepEqual(ids(sprite, 1), ["new-far", "far-b"]);
    SpriteFrameEditing.remove(sprite, "idle", 0);
    assert.throws(() => SpriteFrameEditing.remove(sprite, "idle", 0),
        /retain a frame/);
});

test("out-of-range operations reject without mutating frames", () => {
    const sprite = makeSprite();
    const before = structuredClone(sprite);
    assert.throws(() => SpriteFrameEditing.move(sprite, "idle", 0, 5));
    assert.throws(() => SpriteFrameEditing.duplicate(sprite, "idle", -1));
    assert.throws(() => SpriteFrameEditing.insert(sprite, "idle", 9));
    assert.throws(() => SpriteFrameEditing.replace(
        sprite, "idle", 6, 0, "test"));
    assert.deepEqual(sprite, before);
});

test("sprite editor groups animation controls and supports Image drag", () => {
    const editor = fs.readFileSync(path.join(root,
        "scripts/editor/SpriteCompositionEditor.js"), "utf8");
    const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
    const css = fs.readFileSync(path.join(root,
        "assets/editor/interface.css"), "utf8");
    assert.match(editor, /sprite-animation-row/);
    assert.match(editor, /Delete animation/);
    assert.match(editor, /window\.confirm/);
    assert.match(editor, /sprite-frame-actions/);
    assert.match(editor, /sprite-image-library-list/);
    assert.match(editor, /application\/x-tardquest-image/);
    assert.match(editor, /application\/x-tardquest-frame/);
    assert.match(css, /\.sprite-animation-row\s*\{/);
    assert.match(css, /\.sprite-frame-drop-hover\s*\{/);
    assert.match(html, /SpriteFrameEditing\.js\?v=shared-images-5/);
});
