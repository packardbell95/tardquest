"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const schema = require("../../../scripts/SpriteDefinitionSchema.js");

function renderer() {
    const context = vm.createContext({ console, performance });
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,
        "../../../scripts/SceneRenderer.js"), "utf8"), context);
    return vm.runInContext("SceneRenderer", context);
}

function makeSprite(directional = false) {
    const view = { imageId: "idle" };
    const frame = directional ? {
        directions: Array.from({ length: 8 }, () => ({ ...view })),
    } : view;
    return {
        id: "actor", type: "billboard", directional,
        worldWidth: 1, worldHeight: 1, depthOffset: 0,
        defaultAnimation: "idle",
        animations: {
            idle: { frameDurationMs: 100, loop: true },
            hurt: { frameDurationMs: 75, loop: false },
        },
        lods: [{ frames: {
            idle: [structuredClone(frame), structuredClone(frame)],
            hurt: [{ imageId: "hurt" }],
        } }],
    };
}

test("LOD bands preserve fractional sight sensitivity and far clamping", () => {
    const scene = renderer();
    for (const count of [1, 2, 3, 4]) {
        const definition = {
            lods: Array.from({ length: count }, () => ({})),
        };
        for (const sensitivity of [0.25, 0.5, 1, 2]) {
            scene.currentSightSensitivity = sensitivity;
            for (let distance = 0; distance <= 12; distance++) {
                const expected = Math.min(count - 1,
                    Math.max(0, Math.ceil(distance / sensitivity) - 1));
                assert.equal(scene.getSpriteLodIndex(
                    { x: distance, y: 0 }, definition, { x: 0, y: 0 }),
                expected);
            }
        }
    }
    assert.equal(scene.getSightSensitivity({
        getEffectiveTrait: () => 0,
    }), 1);
});

test("Image LOD resolution does not change projected world footprint", () => {
    const scene = renderer();
    const definition = makeSprite();
    scene.spriteLodMetrics = { actor: [
        { width: 40, height: 40 }, { width: 10, height: 10 },
    ] };
    definition.lods.push(structuredClone(definition.lods[0]));
    const lods = scene.getSpriteLodDefinitions(definition);
    assert.equal(lods[0].frameWidth, 40);
    assert.equal(lods[1].frameWidth, 10);
    scene.fovRadians = Math.PI / 2;
    scene.viewDist = 184;
    scene.displayWidth = 368;
    scene.displayHeight = 348;
    const camera = { x: 0.5, y: 0.5, angle: 0 };
    const sprite = {
        x: 3.5, y: 0.5, width: 1, height: 1,
        verticalOffset: 0, lodDefinition: lods[0],
    };
    const near = scene.spriteScreenPosition(sprite, camera);
    const far = scene.spriteScreenPosition({
        ...sprite, lodDefinition: lods[1],
    }, camera);
    assert.deepEqual(near, far);
});

test("Animation frame rows derive from Image references", () => {
    const scene = renderer();
    const sprite = makeSprite();
    assert.equal(scene.getSpriteAnimationFrameCount(sprite, "idle"), 2);
    assert.equal(scene.getSpriteAnimationFrameCount(sprite, "hurt"), 1);
    assert.equal(scene.getSpriteFrameRowCount(sprite), 3);
    assert.equal(scene.getSpriteAnimationRow({
        animationId: "hurt", animationFrame: 0,
    }, sprite), 2);
});

test("Sprite references validate across LODs and directional views", () => {
    const sprite = makeSprite();
    const images = { idle: {}, hurt: {} };
    assert.deepEqual(schema.spriteErrors(sprite, images), []);
    sprite.lods.push(structuredClone(sprite.lods[0]));
    sprite.lods[1].frames.idle.pop();
    assert.match(schema.spriteErrors(sprite, images).join(" "),
        /match LOD 1/);
    sprite.lods[1].frames.idle.push({ imageId: "missing" });
    assert.match(schema.spriteErrors(sprite, images).join(" "),
        /requires an existing Image/);
    sprite.lods.pop();
    sprite.directional = true;
    assert.match(schema.spriteErrors(sprite, images).join(" "),
        /requires 8 view/);
    for (const name of Object.keys(sprite.lods[0].frames)) {
        sprite.lods[0].frames[name] = sprite.lods[0].frames[name].map(
            frame => ({ directions: Array.from({ length: 8 },
                () => ({ imageId: frame.imageId })) }));
    }
    assert.deepEqual(schema.spriteErrors(sprite, images), []);
});

test("externally clocked previews cannot start a second animation loop", () => {
    const scene = renderer();
    scene.presentationManagedExternally = true;
    assert.equal(scene.startPresentationLoop(), false);
    assert.equal(scene.animationFrameId, null);
});
