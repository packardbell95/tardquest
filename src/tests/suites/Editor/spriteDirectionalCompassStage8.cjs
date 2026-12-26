"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const compositionSource = fs.readFileSync(path.join(root,
    "scripts/editor/SpriteCompositionEditor.js"), "utf8");
const rendererSource = fs.readFileSync(path.join(root,
    "scripts/SceneRenderer.js"), "utf8");
const context = { Editor: {}, EnvironmentPerception: {} };
vm.runInNewContext(compositionSource, context);
vm.runInNewContext(rendererSource +
    "\nglobalThis.testSceneRenderer = SceneRenderer;", context);
const editor = context.Editor;
const renderer = context.testSceneRenderer;

function makeSprite() {
    return {
        id: "direction-example",
        type: "billboard",
        directional: true,
        defaultAnimation: "idle",
        animations: {
            idle: { frameDurationMs: 100, loop: true },
            hurt: { frameDurationMs: 80, loop: false },
        },
        lods: [0, 1].map(lodIndex => ({
            frames: {
                idle: [0, 1].map(frameIndex => ({
                    directions: Array.from({ length: 8 },
                        (_, directionIndex) => ({
                            imageId: `${lodIndex}-${frameIndex}-` +
                                `${directionIndex}`,
                        })),
                })),
                hurt: [{
                    directions: Array.from({ length: 8 },
                        (_, directionIndex) => ({
                            imageId: `hurt-${lodIndex}-${directionIndex}`,
                        })),
                }],
            },
        })),
    };
}

test("compass slots use real SceneRenderer directional indexing", () => {
    const metadata = editor.getSpriteDirectionalMetadata();
    assert.equal(metadata.length, 8);
    assert.deepEqual(Array.from(metadata, item => item.key), [
        "northwest", "north", "northeast", "west", "east",
        "southwest", "south", "southeast",
    ]);
    assert.deepEqual(Array.from(metadata, item => item.viewIndex), [
        5, 4, 3, 6, 2, 7, 0, 1,
    ]);
    const definition = { type: "billboard", directional: true };
    // Our fixed camera sits south of the Sprite. Compass bearings use
    // North=0 degrees and increase clockwise.
    for (const direction of metadata) {
        const sprite = {
            x: 1.5, y: 1.5,
            facingAngle: Math.PI / 2 -
                direction.degrees * Math.PI / 180,
        };
        const camera = { x: 1.5, y: 2.5 };
        const actual = renderer.getSpriteDirectionIndex(
            sprite, definition, camera);
        assert.equal(actual, direction.viewIndex,
            `${direction.name} maps to renderer view ${actual}`);
    }
});

test("old Stage 8 reversal repairs every frame and LOD only when asked", () => {
    const sprite = makeSprite();
    const untouched = structuredClone(sprite);
    editor.reverseSpriteDirectionalAssignments(sprite);
    for (let lodIndex = 0; lodIndex < sprite.lods.length; lodIndex++) {
        for (const name of Object.keys(sprite.animations)) {
            const frames = sprite.lods[lodIndex].frames[name];
            const originals = untouched.lods[lodIndex].frames[name];
            for (let frameIndex = 0; frameIndex < frames.length;
                frameIndex++) {
                for (let index = 0; index < 8; index++) {
                    assert.equal(frames[frameIndex].directions[index].imageId,
                        originals[frameIndex].directions[
                            (8 - index) % 8].imageId);
                }
            }
        }
    }
    editor.reverseSpriteDirectionalAssignments(sprite);
    assert.deepEqual(sprite, untouched);
});

test("frame collapse state is independent across frames and variants", () => {
    assert.equal(editor.isSpriteFrameExpanded("id", 0, "idle", 1), true);
    editor.setSpriteFrameExpanded("id", 0, "idle", 1, false);
    assert.equal(editor.isSpriteFrameExpanded("id", 0, "idle", 1), false);
    assert.equal(editor.isSpriteFrameExpanded("id", 0, "idle", 0), true);
    assert.equal(editor.isSpriteFrameExpanded("id", 0, "hurt", 1), true);
    assert.equal(editor.isSpriteFrameExpanded("id", 1, "idle", 1), true);
    editor.setSpriteFrameExpanded("id", 0, "idle", 1, true);
    assert.equal(editor.isSpriteFrameExpanded("id", 0, "idle", 1), true);
});

test("default library target skips collapsed frames and LODs", () => {
    const sprite = makeSprite();
    editor.spriteLodOpenStates = new Map([[`${sprite.id}:0`, true],
        [`${sprite.id}:1`, true]]);
    editor.setSpriteFrameExpanded(sprite.id, 0, "idle", 0, false);
    const first = editor.findFirstExpandedSpriteDirectionalTarget(sprite);
    assert.equal(first.lodIndex, 0);
    assert.equal(first.animationName, "idle");
    assert.equal(first.frameIndex, 1);
    editor.spriteLodOpenStates.set(`${sprite.id}:0`, false);
    const next = editor.findFirstExpandedSpriteDirectionalTarget(sprite);
    assert.equal(next.lodIndex, 1);
    assert.equal(next.frameIndex, 0);
});

test("one active directional target controls the highlights", () => {
    const panels = [
        { lodIndex: "0", animationName: "idle", frameIndex: "0" },
        { lodIndex: "0", animationName: "idle", frameIndex: "1" },
        { lodIndex: "1", animationName: "hurt", frameIndex: "0" },
    ];
    function makePanel(properties) {
        const slots = editor.getSpriteDirectionalMetadata().map(item => ({
            dataset: { direction: item.key },
            setAttribute(name, value) {
                this[name] = value;
            },
        }));
        return {
            dataset: { ...properties },
            slots,
            querySelectorAll() {
                return slots;
            },
        };
    }
    const panelElements = panels.map(makePanel);
    const state = {
        id: "direction-example",
        sprite: makeSprite(),
        inspector: {
            querySelectorAll: () => panelElements,
        },
        libraryTargetLabel: { textContent: "" },
        libraryTiles: [{ disabled: false }],
    };
    editor.spriteDirectionalActiveTarget = {
        spriteId: state.id,
        lodIndex: 0, animationName: "idle",
        frameIndex: 1, directionIndex: 6,
    };
    editor.updateSpriteDirectionalTarget(state);
    const selected = panelElements.flatMap(panel => panel.slots.filter(
        slot => slot.dataset.selected === "true"));
    assert.equal(selected.length, 1);
    assert.equal(selected[0].dataset.direction, "west");
    assert.equal(panelElements[0].dataset.active, "false");
    assert.equal(panelElements[1].dataset.active, "true");
    assert.match(state.libraryTargetLabel.textContent,
        /Frame 2 \/ West/);
    editor.spriteDirectionalActiveTarget = null;
    editor.updateSpriteDirectionalTarget(state);
    assert.equal(panelElements.flatMap(panel => panel.slots.filter(
        slot => slot.dataset.selected === "true")).length, 0);
    assert.equal(state.libraryTiles[0].disabled, true);
    assert.match(state.libraryTargetLabel.textContent,
        /No direction is selected/);
});
