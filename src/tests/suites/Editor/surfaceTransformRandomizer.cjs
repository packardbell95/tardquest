"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { resolve } = require("../../../scripts/editor/SurfaceTransformRandomizer.js");
const directions = ["north", "east", "south", "west"];
const faces = directions;
const manual = target => Object.freeze({
    ...(target === "wall" ? { rotation: 270 } : { direction: "west" }),
    flipHorizontal: true, flipVertical: false,
});
const input = (target, options = {}) => ({ mapId: "sample-map", x: 3, y: 7,
    target, face: target === "wall" ? "north" : null, textureId: "dirt-2",
    transform: manual(target), ...options });

test("rotation and flips are independent opt-in settings for every surface", () => {
    for (const target of ["floor", "ceiling", "wall"]) {
        for (const face of target === "wall" ? faces : [null]) {
            const original = input(target, { face });
            assert.deepEqual(resolve(original), original.transform);
            assert.notEqual(resolve(original), original.transform);
            const both = resolve({ ...original,
                randomizeRotation: true, randomizeFlips: true });
            const rotation = resolve({ ...original, randomizeRotation: true });
            const flips = resolve({ ...original, randomizeFlips: true });
            const rotationKey = target === "wall" ? "rotation" : "direction";
            assert.equal(rotation[rotationKey], both[rotationKey]);
            assert.equal(flips[rotationKey], original.transform[rotationKey]);
            for (const key of ["flipHorizontal", "flipVertical"]) {
                assert.equal(rotation[key], original.transform[key]);
                assert.equal(flips[key], both[key]);
                assert.equal(typeof both[key], "boolean");
            }
            if (target === "wall") {
                assert.ok([0, 90, 180, 270].includes(both.rotation));
                assert.equal(Object.hasOwn(both, "direction"), false);
            } else {
                assert.ok(directions.includes(both.direction));
                assert.equal(Object.hasOwn(both, "rotation"), false);
            }
            // Frozen inputs survive randomization, and disabling restores them.
            assert.deepEqual(original.transform, manual(target));
            assert.deepEqual(resolve({ ...original, randomizeRotation: false,
                randomizeFlips: false }), original.transform);
        }
    }
});

test("orientations are repeatable, order independent, and broadly distributed", () => {
    for (const target of ["floor", "ceiling", "wall"]) {
        const points = Array.from({ length: 400 }, (_, index) =>
            input(target, { x: index % 20, y: Math.floor(index / 20),
                randomizeRotation: true, randomizeFlips: true }));
        const expected = points.map(point => resolve(point));
        assert.deepEqual(points.map(point => resolve(point)), expected);
        assert.deepEqual([...points].reverse().map(point => resolve(point)).reverse(), expected);
        const counts = new Map();
        expected.forEach(result => {
            const key = JSON.stringify(result);
            counts.set(key, (counts.get(key) ?? 0) + 1);
        });
        // All 16 flag combinations (eight visual orientations) should occur.
        assert.equal(counts.size, 16, target);
        for (const count of counts.values()) assert.ok(count > 8 && count < 45, `${target}: ${count}`);
    }
});

test("map, texture, surface, coordinates, and individual faces salt results", () => {
    const original = input("wall", { randomizeRotation: true, randomizeFlips: true });
    for (const change of [{ mapId: "other-map" }, { textureId: "stone" },
        { target: "floor" }, { face: "east" }, { x: 4 }, { y: 8 }]) {
        const same = Array.from({ length: 50 }, (_, index) => {
            const point = { ...original, x: original.x + index };
            return JSON.stringify(resolve(point)) ===
                JSON.stringify(resolve({ ...point, ...change }));
        }).filter(Boolean).length;
        assert.ok(same < 15, JSON.stringify(change));
    }
});
