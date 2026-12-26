"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Package = require("../../../scripts/TardQuestWorldPackage.js");
const SpriteDefinitionSchema = require("../../../scripts/SpriteDefinitionSchema.js");
const root = path.resolve(__dirname, "../../..");

for (const filename of [
    "boosta-cutscene-laboratory.tqworld",
    "movement-cutscene-laboratory.tqworld",
    "route-patrol-laboratory.tqworld",
    "sprite-sheets-and-lods.tqworld",
]) {
    test(`converted ${filename} preserves Image frames in a ZIP round trip`,
        async () => {
            const source = path.join(root, "examples", filename);
            const opened = await Package.open(new Blob([
                fs.readFileSync(source),
            ]));
            try {
                const worldData = opened.worldData;
                assert.deepEqual(SpriteDefinitionSchema.worldErrors(
                    worldData), []);
                assert.equal(Object.hasOwn(
                    worldData, "spriteSheetDefinitions"), false);
                const ids = Object.values(worldData.spriteDefinitions)
                    .flatMap(sprite => sprite.lods.flatMap(lod =>
                        Object.values(lod.frames).flatMap(frames => frames
                            .flatMap(frame => (frame.directions ?? [frame])
                                .map(view => view.imageId)))));
                assert.ok(ids.length > 0);
                for (const imageId of ids) {
                    const image = worldData.imageDefinitions[imageId];
                    assert.ok(image, `Missing ${imageId}`);
                    assert.ok(opened.assetStore.resolve(image.src));
                }
                const blob = await Package.create(worldData, {
                    assetStore: opened.assetStore,
                });
                const reopened = await Package.open(blob);
                try {
                    assert.deepEqual(SpriteDefinitionSchema.worldErrors(
                        reopened.worldData), []);
                    assert.equal(Object.keys(
                        reopened.worldData.imageDefinitions).length,
                    Object.keys(worldData.imageDefinitions).length);
                } finally {
                    reopened.assetStore.close();
                }
            } finally {
                opened.assetStore.close();
            }
        });
}
