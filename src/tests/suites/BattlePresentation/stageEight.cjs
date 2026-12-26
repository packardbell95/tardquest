"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const BattlePreview = require(
    "../../../scripts/editor/BattlePresentationPreview.js"
);
const SpritePreview = require(
    "../../../scripts/editor/SpriteEffectPreview.js"
);

const root = path.resolve(__dirname, "../../..");
const rendererContext = vm.createContext({
    console, performance, structuredClone,
});
vm.runInContext(fs.readFileSync(path.join(
    root, "scripts/SceneRenderer.js"
), "utf8"), rendererContext);
const renderer = vm.runInContext("SceneRenderer", rendererContext);

const sprite = {
    id: "mole", type: "billboard", defaultAnimation: "idle",
    lods: [{ frames: {
        idle: [
            { imageId: "idle-1" }, { imageId: "idle-2" },
        ],
        hurt: [
            { imageId: "hurt-1" }, { imageId: "hurt-2" },
            { imageId: "hurt-3" },
        ],
    } }],
    animations: {
        idle: { frameDurationMs: 100, loop: true },
        hurt: { frameDurationMs: 75, loop: false },
    },
};
const images = Object.fromEntries(
    ["idle-1", "idle-2", "hurt-1", "hurt-2", "hurt-3"].map(
        id => [id, { id, src: `${id}.png`, width: 32, height: 20 }]
    )
);
const world = {
    getSpriteDefinition(id) {
        return id === "mole" ? sprite : null;
    },
    getImageDefinition(id) {
        return images[id] ?? null;
    },
};
const presentation = { hitAnimation: "hurt" };
const impactMs = 200;

function frameAt(timeMs, hit = true, name = "hurt") {
    return BattlePreview.spriteAnimationAt(
        sprite, name, hit, timeMs, impactMs, renderer
    );
}

test("idle animation loops until impact and misses stay idle", () => {
    assert.deepEqual({ ...frameAt(0) }, {
        animationId: "idle", frame: 0, frameCount: 2, row: 0,
    });
    assert.equal(frameAt(199).row, 1);
    assert.equal(frameAt(200, false).row, 0);
    assert.equal(frameAt(275, false).row, 0);
    assert.equal(frameAt(325, false).row, 1);
});

test("hit animation begins at impact and honors nonlooping final frame", () => {
    assert.equal(frameAt(199).row, 1);
    assert.equal(frameAt(200).row, 2);
    assert.equal(frameAt(274).row, 2);
    assert.equal(frameAt(275).row, 3);
    assert.equal(frameAt(350).row, 4);
    assert.equal(frameAt(2000).row, 4);
    assert.equal(frameAt(275).animationId, "hurt");
    assert.equal(BattlePreview.hitAnimationEndMs(
        presentation, sprite, "hit", impactMs, renderer
    ), 425);
    assert.equal(BattlePreview.hitAnimationEndMs(
        presentation, sprite, "miss", impactMs, renderer
    ), 0);
});

test("missing animations have no hold and looping reactions hold for one cycle", () => {
    assert.equal(frameAt(300, true, "missing").animationId, "idle");
    assert.equal(BattlePreview.hitAnimationEndMs(
        { hitAnimation: "missing" }, sprite, "hit", 200, renderer
    ), 0);
    const looping = {
        ...sprite,
        animations: {
            ...sprite.animations,
            hurt: { ...sprite.animations.hurt, loop: true },
        },
    };
    assert.equal(BattlePreview.hitAnimationEndMs(
        presentation, looping, "hit", 200, renderer
    ), 425);
    assert.equal(BattlePreview.spriteAnimationAt(
        null, "hurt", true, 300, 200, renderer
    ), null);
});

test("preview switches independently stored frame Images when scrubbing", () => {
    const preview = Object.create(BattlePreview.prototype);
    preview.world = world;
    preview.definition = presentation;
    preview.spriteId = "mole";
    preview.renderer = renderer;
    preview.hitResult = "hit";
    preview.events = [{ timeMs: impactMs, impact: true }];
    preview.spritePreview = Object.create(SpritePreview.prototype);
    preview.spritePreview.source = null;
    const base = { x: 0, y: 0, width: 32, height: 20 };
    for (const image of Object.values(images)) {
        SpritePreview.rememberSpriteImage(world, image.src, {
            id: image.id,
        });
    }
    preview.timeMs = 275;
    assert.deepEqual(preview.frameRectangleAt("mole", base), base);
    assert.equal(preview.spritePreview.source.id, "hurt-2");
    preview.timeMs = 350;
    preview.frameRectangleAt("mole", base);
    assert.equal(preview.spritePreview.source.id, "hurt-3");
    preview.hitResult = "miss";
    preview.frameRectangleAt("mole", base);
    assert.equal(preview.spritePreview.source.id, "idle-2");
    assert.equal(preview.frameRectangleAt("other", base), base);
});

test("Sprite Effect renderer accepts optional animation frame selection", () => {
    const source = fs.readFileSync(path.join(
        root, "scripts/editor/SpriteEffectPreview.js"
    ), "utf8");
    assert.match(source, /this\.frameResolver\?\.\(/);
    assert.match(source, /this\.loadedSpriteId = spriteId/);
    assert.match(source, /this\.onSpriteReady\?\.\(\)/);
    assert.match(source, /prepareBattleSpriteFrame\(\s*this\.source, sourceRectangle/s);
    assert.equal(typeof SpritePreview.prototype.paint, "function");
});

test("editor preview explains frame animation limits and loads updated script", () => {
    const editor = fs.readFileSync(path.join(
        root, "scripts/editor/EditorBattlePresentations.js"
    ), "utf8");
    const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
    assert.match(editor, /target Sprite animations/);
    assert.match(editor, /floating damage numbers/);
    assert.match(html, /BattlePresentationPreview\.js\?v=battle-feedback-preview-1/);
    assert.match(html, /SpriteEffectPreview\.js\?v=battle-animation-preview-1/);
});
