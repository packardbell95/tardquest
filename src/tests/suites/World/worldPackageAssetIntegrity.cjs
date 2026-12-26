"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Package = require("../../../scripts/TardQuestWorldPackage.js");
const Zip = require("../../../scripts/TardQuestZipArchive.js");
const fixturePath = path.resolve(__dirname, "../../../examples",
    "battle-presentation-stage-2-lab.tqworld");

async function openFixture() {
    return Package.open(new Blob([fs.readFileSync(fixturePath)]));
}

test("sample World binary assets survive ZIP read, write, and preview",
    async () => {
        const opened = await openFixture();
        try {
            const bundle = Package.createPreviewBundle(
                opened.worldData, opened.assetStore
            );
            const preview = Package.resolvePreviewBundle(
                bundle.worldData, bundle.assets
            );
            try {
                assert.equal(preview.assetStore.entries().length,
                    opened.assetStore.entries().length);
                const source = preview.worldData.imageDefinitions[
                    preview.worldData.textureDefinitions.white.imageId
                ].src;
                const bytes = new Uint8Array(await preview.assetStore
                    .resolve(source).slice(0, 8).arrayBuffer());
                assert.deepEqual([...bytes],
                    [137, 80, 78, 71, 13, 10, 26, 10]);
            } finally {
                preview.assetStore.close();
            }
            const exported = await Package.create(opened.worldData, {
                assetStore: opened.assetStore,
            });
            const second = await Package.open(exported);
            try {
                const image = second.assetStore.resolve(
                    second.worldData.imageDefinitions[
                        second.worldData.textureDefinitions.white.imageId
                    ].src
                );
                const video = second.assetStore.resolve(
                    second.worldData.viewportOverlayDefinitions.slash.src
                );
                assert.equal((await image.slice(0, 8).arrayBuffer())
                    .byteLength, 8);
                assert.deepEqual([...new Uint8Array(
                    await video.slice(0, 4).arrayBuffer()
                )], [26, 69, 223, 163]);
            } finally {
                second.assetStore.close();
            }
        } finally {
            opened.assetStore.close();
        }
    });

test("World loading identifies damaged embedded surface textures", async () => {
    const archive = await Zip.open(new Blob([fs.readFileSync(fixturePath)]));
    const entries = await Promise.all(archive.paths().map(async entryPath => ({
        path: entryPath,
        data: entryPath === "assets/images/white.png"
            ? new Blob(["PK\\x03\\x04not a real PNG"])
            : await archive.blob(entryPath),
    })));
    const damaged = await Zip.create(entries);
    await assert.rejects(Package.open(damaged),
        /assets\/images\/white\.png.*not a valid PNG/);
});

test("World saving rejects corrupted assets before creating a download",
    async () => {
        const opened = await openFixture();
        try {
            const corruptedSource = opened.worldData
                .viewportOverlayDefinitions.slash.src;
            const assetStore = {
                resolve(source) {
                    if (source === corruptedSource) {
                        return new Blob(["not a WebM"]);
                    }
                    return opened.assetStore.resolve(source);
                },
            };
            await assert.rejects(Package.create(opened.worldData, {
                assetStore,
            }), /viewport-overlays\/slash\.webm.*not a valid WebM/);
        } finally {
            opened.assetStore.close();
        }
    });
