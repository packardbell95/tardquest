"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const compositionSource = fs.readFileSync(path.join(root,
    "scripts/editor/SpriteCompositionEditor.js"), "utf8");
const stylesheet = fs.readFileSync(path.join(root,
    "assets/editor/interface.css"), "utf8");
const context = { Editor: {} };
vm.runInNewContext(compositionSource, context);
const editor = context.Editor;

function createSprite() {
    const makeFrame = prefix => ({
        directions: Array.from({ length: 8 }, (_, index) => ({
            imageId: `${prefix}-${index}`,
        })),
    });
    return {
        id: "highlight-test",
        directional: true,
        lods: [
            { frames: { idle: [makeFrame("near-0"),
                makeFrame("near-1")] } },
            { frames: { idle: [makeFrame("far-0")] } },
        ],
    };
}

function createTile(imageId) {
    const classes = new Set();
    const attributes = new Map();
    return {
        dataset: { imageId },
        disabled: false,
        classList: {
            toggle: (name, isActive) => {
                if (isActive) {
                    classes.add(name);
                } else {
                    classes.delete(name);
                }
            },
            contains: name => classes.has(name),
        },
        setAttribute: (name, value) => attributes.set(name, value),
        removeAttribute: name => attributes.delete(name),
        getAttribute: name => attributes.get(name),
    };
}

function setup() {
    const state = {
        id: "highlight-test",
        sprite: createSprite(),
        inspector: { querySelectorAll: () => [] },
        libraryTargetLabel: { textContent: "" },
        libraryTiles: [
            createTile("near-0-6"),
            createTile("near-1-6"),
            createTile("far-0-2"),
            createTile("shared"),
        ],
    };
    state.refreshSpriteImageLibrary = () => {
        editor.updateSpriteImageLibraryHighlight(state);
    };
    editor.spriteDirectionalActiveTarget = null;
    return state;
}

function currentTiles(state) {
    return state.libraryTiles.filter(tile =>
        tile.classList.contains("is-current-assignment"));
}

test("library highlight follows exact LOD, frame, and direction", () => {
    const state = setup();
    editor.spriteDirectionalActiveTarget = {
        spriteId: state.id,
        lodIndex: 0,
        animationName: "idle",
        frameIndex: 0,
        directionIndex: 6,
    };
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(currentTiles(state).length, 1);
    assert.equal(currentTiles(state)[0].dataset.imageId, "near-0-6");
    assert.equal(currentTiles(state)[0].getAttribute("aria-current"),
        "true");
    editor.spriteDirectionalActiveTarget.frameIndex = 1;
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(currentTiles(state).length, 1);
    assert.equal(currentTiles(state)[0].dataset.imageId, "near-1-6");
    assert.equal(state.libraryTiles[0].getAttribute("aria-current"),
        undefined);
    editor.spriteDirectionalActiveTarget = {
        spriteId: state.id,
        lodIndex: 1,
        animationName: "idle",
        frameIndex: 0,
        directionIndex: 2,
    };
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(currentTiles(state).length, 1);
    assert.equal(currentTiles(state)[0].dataset.imageId, "far-0-2");
});

test("empty, collapsed, and other Sprite targets have no highlight", () => {
    const state = setup();
    editor.spriteDirectionalActiveTarget = {
        spriteId: state.id,
        lodIndex: 0,
        animationName: "idle",
        frameIndex: 0,
        directionIndex: 6,
    };
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(currentTiles(state).length, 1);
    editor.spriteDirectionalActiveTarget = null;
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(currentTiles(state).length, 0);
    assert.ok(state.libraryTiles.every(tile => tile.disabled));
    editor.spriteDirectionalActiveTarget = {
        spriteId: "another-sprite",
        lodIndex: 0,
        animationName: "idle",
        frameIndex: 0,
        directionIndex: 6,
    };
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(currentTiles(state).length, 0);
    state.sprite.lods[0].frames.idle[0].directions[6].imageId = "";
    editor.spriteDirectionalActiveTarget.spriteId = state.id;
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(currentTiles(state).length, 0);
});

test("highlight reflects assignment changes, including reused Images", () => {
    const state = setup();
    state.sprite.lods[0].frames.idle[0].directions[6].imageId = "shared";
    state.sprite.lods[0].frames.idle[1].directions[6].imageId = "shared";
    editor.spriteDirectionalActiveTarget = {
        spriteId: state.id,
        lodIndex: 0,
        animationName: "idle",
        frameIndex: 1,
        directionIndex: 6,
    };
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(currentTiles(state)[0].dataset.imageId, "shared");
    state.sprite.lods[0].frames.idle[1].directions[6].imageId =
        "near-1-6";
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(currentTiles(state).length, 1);
    assert.equal(currentTiles(state)[0].dataset.imageId, "near-1-6");
});

test("library markup and stylesheet highlight without a label", () => {
    assert.match(compositionSource,
        /tile\.dataset\.imageId = image\.id/);
    assert.match(compositionSource,
        /this\.getSpriteImageCandidates\(\s*filter\.value,\s*search\.value,\s*selectedImageId\)/);
    assert.match(compositionSource,
        /state\.refreshSpriteImageLibrary = update/);
    assert.match(stylesheet,
        /\.sprite-image-library-item\.is-current-assignment\s*\{/);
    assert.doesNotMatch(compositionSource,
        /current\.textContent = "Current"/);
});
