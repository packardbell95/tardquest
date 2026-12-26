"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const TardQuestWorldPackage = require(
    "../../../scripts/TardQuestWorldPackage.js"
);
const TardQuestZipArchive = require(
    "../../../scripts/TardQuestZipArchive.js"
);
const TardQuestAssetStore = require(
    "../../../scripts/TardQuestAssetStore.js"
);
const projectRoot = path.resolve(__dirname, "../../..");

function exampleWorld() {
    return {
        formatVersion: 0,
        name: "Erok's Big World",
        soundEffectDefinitions: {
            door: {
                id: "door",
                name: "Door",
                src: "data:audio/wav;base64,UklGRg==",
            },
        },
        imageDefinitions: {
            near: { id: "near", name: "Near frame",
                src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFklEQVR4nGP8z8DwnwEPYMInOXwUAAASWwIOH0pJXQAAAABJRU5ErkJggg==",
                width: 8, height: 8 },
            far: { id: "far", name: "Far frame",
                src: "data:image/webp;base64,UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoEAAQAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=",
                width: 4, height: 4 },
        },
        spriteDefinitions: {
            guard: { id: "guard", type: "billboard", directional: false,
                worldWidth: 1, worldHeight: 1, depthOffset: 0,
                defaultAnimation: "idle",
                animations: { idle: { frameDurationMs: 100, loop: true } },
                lods: [
                    { frames: { idle: [{ imageId: "near" }] } },
                    { frames: { idle: [{ imageId: "far" }] } },
                ],
            },
        },
    };
}

test("World packages contain a JSON manifest and binary assets", async () => {
    const original = exampleWorld();
    const blob = await TardQuestWorldPackage.create(original, {
        zip: { date: new Date(0) },
    });
    const archive = await TardQuestZipArchive.open(blob);
    assert.deepEqual(archive.paths(), [
        "world.json",
        "assets/images/near.png",
        "assets/images/far.webp",
        "assets/sound-effects/door.wav",
    ]);
    const manifest = JSON.parse(await archive.text("world.json"));
    assert.equal(
        manifest.soundEffectDefinitions.door.src,
        "assets/sound-effects/door.wav"
    );
    assert.equal(
        manifest.imageDefinitions.far.src,
        "assets/images/far.webp"
    );
    assert.match(original.soundEffectDefinitions.door.src, /^data:/);
    const sound = await archive.blob(
        "assets/sound-effects/door.wav"
    );
    assert.deepEqual(
        [...new Uint8Array(await sound.arrayBuffer())],
        [82, 73, 70, 70]
    );
});

test("preview bundles transfer referenced Blobs into a preview-owned store", () => {
    const revoked = [];
    const editorStore = new TardQuestAssetStore({
        createObjectUrl: () => "blob:editor-door",
        revokeObjectUrl: url => revoked.push(url),
    });
    const blob = new Blob(["sound"], { type: "audio/wav" });
    const source = editorStore.register("editor-assets/1_door.wav", blob);
    const world = exampleWorld();
    world.soundEffectDefinitions.door.src = source;
    const bundle = TardQuestWorldPackage.createPreviewBundle(world, editorStore);
    assert.equal(bundle.assets.length, 1);
    assert.equal(bundle.assets[0].blob, blob);
    assert.equal(bundle.worldData.soundEffectDefinitions.door.src,
        "blob:editor-door");

    const previewRevoked = [];
    const resolved = TardQuestWorldPackage.resolvePreviewBundle(
        bundle.worldData, bundle.assets, { assetStore: {
            createObjectUrl: () => "blob:preview-door",
            revokeObjectUrl: url => previewRevoked.push(url),
        } }
    );
    assert.equal(resolved.worldData.soundEffectDefinitions.door.src,
        "blob:preview-door");
    assert.equal(resolved.assetStore.entries().length, 1);
    resolved.assetStore.close();
    assert.deepEqual(previewRevoked, ["blob:preview-door"]);
    assert.deepEqual(revoked, []);
    editorStore.close();
    assert.deepEqual(revoked, ["blob:editor-door"]);
});

test("preview bundles reject unresolved editor Blob URLs", () => {
    const world = exampleWorld();
    world.soundEffectDefinitions.door.src = "blob:orphaned";
    assert.throws(() => TardQuestWorldPackage.createPreviewBundle(world, null),
        /could not resolve soundEffectDefinitions 'door'/);
});

test("World packages preserve map render resolution and party voices", async () => {
    const original = {
        formatVersion: 0,
        name: "Presentation settings",
        maps: [{ id: "fine", renderPixelSize: 1 },
            { id: "coarse", renderPixelSize: 20 }],
        partyMemberDefinitions: {
            narrator: {
                id: "narrator",
                voice: { pitch: 4, speed: 5, mouth: 6, throat: 7 },
            },
        },
    };
    const blob = await TardQuestWorldPackage.create(original);
    const opened = await TardQuestWorldPackage.open(blob);
    assert.deepEqual(opened.worldData.maps, original.maps);
    assert.deepEqual(opened.worldData.partyMemberDefinitions,
        original.partyMemberDefinitions);
    opened.assetStore.close();
});

test("opening a package resolves assets and releases all URLs", async () => {
    const blob = await TardQuestWorldPackage.create(exampleWorld());
    const revoked = [];
    let nextUrl = 0;
    const opened = await TardQuestWorldPackage.open(blob, {
        assetStore: {
            createObjectUrl: () => `blob:test-${++nextUrl}`,
            revokeObjectUrl: url => revoked.push(url),
        },
    });
    assert.equal(
        opened.worldData.soundEffectDefinitions.door.src,
        "blob:test-3"
    );
    assert.equal(
        opened.assetStore.resolve("blob:test-3").type,
        "audio/wav"
    );
    const previewBundle = TardQuestWorldPackage.createPreviewBundle(
        opened.worldData, opened.assetStore
    );
    const preview = TardQuestWorldPackage.resolvePreviewBundle(
        previewBundle.worldData, previewBundle.assets, { assetStore: {
            createObjectUrl: () => `blob:preview-${++nextUrl}`,
            revokeObjectUrl: url => revoked.push(url),
        } }
    );
    assert.match(preview.worldData.soundEffectDefinitions.door.src,
        /^blob:preview-/);
    assert.notEqual(preview.worldData.soundEffectDefinitions.door.src,
        opened.worldData.soundEffectDefinitions.door.src);
    preview.assetStore.close();
    opened.assetStore.close();
    assert.equal(revoked.includes("blob:test-3"), true);
    assert.equal(revoked.some(url => url.startsWith("blob:preview-")), true);
});

test("World package names use the .tqworld extension", () => {
    assert.equal(
        TardQuestWorldPackage.suggestFilename("Érok's Big World!"),
        "erok_s_big_world.tqworld"
    );
    assert.equal(
        TardQuestWorldPackage.suggestFilename("---"),
        "world.tqworld"
    );
});

test("missing package assets are rejected", async () => {
    const archive = await TardQuestZipArchive.create([{
        path: "world.json",
        data: JSON.stringify({
            name: "Broken",
            musicDefinitions: {
                theme: {
                    id: "theme",
                    src: "assets/music/missing.ogg",
                },
            },
        }),
    }]);
    await assert.rejects(
        TardQuestWorldPackage.open(archive),
        /missing asset 'assets\/music\/missing\.ogg'/
    );
});

test("multiple definitions may share one packaged asset", async () => {
    const archive = await TardQuestZipArchive.create([
        {
            path: "world.json",
            data: JSON.stringify({
                name: "Shared",
                musicDefinitions: {
                    first: {
                        id: "first",
                        src: "assets/music/shared.ogg",
                    },
                    second: {
                        id: "second",
                        src: "assets/music/shared.ogg",
                    },
                },
            }),
        },
        {
            path: "assets/music/shared.ogg",
            data: "sound",
        },
    ]);
    let createdUrls = 0;
    const opened = await TardQuestWorldPackage.open(archive, {
        assetStore: {
            createObjectUrl: () => `blob:shared-${++createdUrls}`,
            revokeObjectUrl() {},
        },
    });
    assert.equal(createdUrls, 1);
    assert.equal(
        opened.worldData.musicDefinitions.first.src,
        opened.worldData.musicDefinitions.second.src
    );
    opened.assetStore.close();
});

test("unfinished sprites cannot be packaged", async () => {
    await assert.rejects(TardQuestWorldPackage.create({ spriteDefinitions: { unfinished: { id: "unfinished", src: "" } } }), /at least one animation/);
});

test("ZIP paths reject traversal and duplicate entries", async () => {
    await assert.rejects(
        TardQuestZipArchive.create([{
            path: "../world.json",
            data: "{}",
        }]),
        /Unsafe ZIP entry path/
    );
    await assert.rejects(
        TardQuestZipArchive.create([
            { path: "world.json", data: "{}" },
            { path: "world.json", data: "{}" },
        ]),
        /Duplicate ZIP entry/
    );
});

test("classic browser scripts resolve lexical class dependencies", async () => {
    const context = vm.createContext({
        Blob,
        CompressionStream,
        DecompressionStream,
        Response,
        TextDecoder,
        TextEncoder,
        URL,
        URLSearchParams,
        console,
        structuredClone,
    });
    for (const filename of [
        "scripts/TardQuestZipArchive.js",
        "scripts/TardQuestAssetStore.js",
        "scripts/SpriteDefinitionSchema.js",
        "scripts/ImageAssetSchema.js",
        "scripts/TardQuestWorldPackage.js",
        "scripts/TardQuestWorldLoader.js",
    ]) {
        vm.runInContext(
            fs.readFileSync(path.join(projectRoot, filename), "utf8"),
            context,
            { filename }
        );
    }
    assert.equal(
        vm.runInContext("globalThis.TardQuestZipArchive", context),
        undefined
    );
    const result = await vm.runInContext(`(async () => {
        const store = new TardQuestAssetStore({
            createObjectUrl: () => "blob:classic-asset",
            revokeObjectUrl() {},
        });
        const assetUrl = store.register(
            "assets/images/near.png",
            new Blob(["image"], { type: "image/png" })
        );
        const packageBlob = await TardQuestWorldPackage.create({
            name: "Classic",
            maps: [{ id: "start" }],
        });
        const loader = new TardQuestWorldLoader({
            fetch: async () => ({
                ok: true,
                blob: async () => packageBlob,
            }),
        });
        const loaded = await loader.load({
            applyWorld: async () => ({ success: true }),
        }, {
            kind: "url",
            url: "https://example.test/world.tqworld",
            startMapId: "start",
        });
        loader.close();
        store.close();
        return { assetUrl, source: loaded.source };
    })()`, context);
    assert.deepEqual(
        structuredClone(result),
        { assetUrl: "blob:classic-asset", source: "url" }
    );
});

test("invalid viewport drafts and nested sprite image sources cannot bypass package validation", async () => {
    const world = exampleWorld();
    world.spriteDefinitions.guard.viewportPresentation = { width: 0 };
    assert.throws(() => TardQuestWorldPackage.createPreviewBundle(world), /viewport presentation/);
    await assert.rejects(TardQuestWorldPackage.create(world), /viewport presentation/);
    delete world.spriteDefinitions.guard.viewportPresentation;
    world.spriteDefinitions.guard.animations.idle.src = "data:image/png;base64,AA==";
    await assert.rejects(TardQuestWorldPackage.create(world), /embedded image sources/);
});
