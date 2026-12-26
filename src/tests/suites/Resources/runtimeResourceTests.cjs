"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const Accounting = require(
    "../../../scripts/engine/Resources/ResourceAccounting.js"
);
const RuntimeResourceManager = require(
    "../../../scripts/engine/Resources/RuntimeResourceManager.js"
);
const AudioBufferCache = require(
    "../../../scripts/engine/Audio/AudioBufferCache.js"
);
const WorldResourceAnalyzer = require(
    "../../../scripts/editor/WorldResourceAnalyzer.js"
);

test("resource accounting uses decoded runtime representations and binary MiB",
    () => {
        assert.equal(Accounting.estimateImageBytes(100, 50), 20_000);
        assert.equal(Accounting.estimateCanvasBytes(100, 50, 2), 40_000);
        assert.equal(Accounting.estimateImageDataBytes({
            data: { byteLength: 1234 },
        }), 1234);
        assert.equal(Accounting.estimateAudioBufferBytes({
            length: 48_000, numberOfChannels: 2,
        }), 384_000);
        assert.equal(Accounting.bytesToMiB(1024 * 1024), 1);
        assert.equal(Accounting.miBToBytes(1.5), 1.5 * 1024 * 1024);
    });

test("runtime manager reports active and warm resources by category", () => {
    const resources = new RuntimeResourceManager({ maximumCachedBytes: 1000 });
    resources.register("surface:stone", {}, {
        category: "surfaces", bytes: 400, active: true,
    });
    resources.register("sfx:step", {}, {
        category: "soundEffects", bytes: 200,
    });
    const snapshot = resources.getUsageSnapshot();
    assert.equal(snapshot.activeBytes, 400);
    assert.equal(snapshot.cachedBytes, 600);
    assert.equal(snapshot.categories.surfaces, 400);
    assert.equal(snapshot.categories.soundEffects, 200);
    assert.deepEqual(snapshot.resources.map(resource => resource.id),
        ["surface:stone", "sfx:step"]);
    assert.equal(snapshot.resources[1].warm, true);
});

test("LRU eviction removes old warm resources and protects active resources",
    () => {
        const disposed = [];
        const resources = new RuntimeResourceManager({ maximumCachedBytes: 100 });
        const add = (id, active = false) => resources.register(id, { id }, {
            category: "sprites", bytes: 60, active,
            dispose: resource => disposed.push(resource.id),
        });
        add("old");
        add("recent");
        assert.equal(resources.has("old"), false);
        assert.equal(resources.has("recent"), true);
        assert.deepEqual(disposed, ["old"]);

        add("active", true);
        assert.equal(resources.has("active"), true);
        assert.equal(resources.has("recent"), false);
        assert.equal(resources.getUsageSnapshot().cachedBytes, 60);

        resources.maximumCachedBytes = 0;
        assert.equal(resources.has("active"), true,
            "active resources may exceed an advisory cache budget");
        resources.release("active");
        assert.equal(resources.has("active"), false);
    });

test("AudioBufferCache decodes lazily, reuses buffers, and redecodes after eviction",
    async context => {
        const originalFetch = global.fetch;
        let fetches = 0;
        global.fetch = async () => ({
            ok: true,
            async arrayBuffer() { ++fetches; return new ArrayBuffer(8); },
        });
        context.after(() => { global.fetch = originalFetch; });
        let decodes = 0;
        const cache = new AudioBufferCache({
            async decodeAudioData() {
                ++decodes;
                return { length: 10, numberOfChannels: 2 };
            },
        }, { maximumCachedBytes: 100 });

        const first = await cache.get("first.ogg");
        assert.equal(await cache.get("first.ogg"), first);
        assert.equal(fetches, 1);
        assert.equal(decodes, 1);
        assert.equal(cache.getUsageSnapshot().cachedBytes, 80);

        await cache.get("second.ogg");
        assert.equal(cache.has("first.ogg"), false);
        assert.equal(cache.has("second.ogg"), true);
        await cache.get("first.ogg");
        assert.equal(fetches, 3);
        assert.equal(decodes, 3);
        cache.clear();
        assert.equal(cache.getUsageSnapshot().cachedBytes, 0);
    });

test("map analysis counts active decoded dependencies, not package bytes", () => {
    const cell = textureId => ({ floorTextureId: textureId,
        ceilingTextureId: null, wallTextureIds: {} });
    const maps = [
        { id: "small", name: "Small", backgroundId: "vista", musicId: "album",
            toData: () => ({ cells: [[cell("stone")]], entityPlacements: [{
                definitionId: "guard", properties: {}, party: [],
            }] }) },
        { id: "large", name: "Large", backgroundId: null, musicId: null,
            toData: () => ({ cells: [[cell("stone"), cell("metal")]],
                entityPlacements: [] }) },
    ];
    const textures = {
        stone: { id: "stone", name: "Stone", byteSize: 900_000_000 },
        metal: { id: "metal", name: "Metal", byteSize: 1 },
    };
    const world = { maps,
        getTextureDefinition: id => textures[id] ?? null,
        getEntityDefinition: id => id === "guard"
            ? { spriteId: "guardSprite" } : null,
        getSpriteDefinition: id => id === "guardSprite"
            ? { id, lods: [{ frames: {
                idle: [{ imageId: "shared" }],
            } }], animations: { idle: {} } } : null,
        getImageDefinition: id => ({ id, width: 10, height: 10 }),
        getBackgroundDefinition: id => id === "vista"
            ? { id, width: 100, height: 150, frameCount: 3,
                byteSize: 800_000_000 } : null,
        getPlayerEntityDefinition: () => null,
        getPlayerPartyMemberDefinition: () => null,
    };
    const result = new WorldResourceAnalyzer(world).analyzeWorld("small");
    assert.equal(result.selected.totalBytes, 1_697_968);
    assert.equal(result.selected.music, "media-element playback");
    assert.equal(result.largest.mapId, "small");
    assert.equal(result.largest.totalBytes, 1_697_968);
    assert.equal(result.selected.resources.some(resource =>
        resource.bytes === 900_000_000 || resource.bytes === 800_000_000), false,
    "stored package byte sizes must not be treated as decoded memory");
});

test("sprite resource estimates count shared Images and ephemeral atlases",
    () => {
        const map = { id: "gallery", name: "Gallery", toData: () => ({
            cells: [], entityPlacements: [{ definitionId: "actor",
                properties: {}, party: [] }],
        }) };
        const definitions = {
            animated: { id: "animated", lods: [
                { frames: { idle: [
                    { imageId: "shared" }, { imageId: "shared" },
                ] } },
                { frames: { idle: [
                    { imageId: "far" }, { imageId: "far" },
                ] } },
            ] },
            still: { id: "still", lods: [{ frames: {
                idle: [{ imageId: "shared" }],
            } }] },
        };
        const world = {
            maps: [map], getEntityDefinition: () => ({
                spriteIds: ["animated", "still"],
            }),
            getSpriteDefinition: id => definitions[id],
            getImageDefinition: id => ({ id,
                width: id === "shared" ? 64 : 16,
                height: id === "shared" ? 128 : 16,
            }),
        };
        const result = new WorldResourceAnalyzer(world).analyzeMap(map);
        assert.equal(result.resources.length, 5,
            "two shared sources plus three independent LOD atlases");
        const expectedImages = (64 * 128 + 16 * 16) * 4;
        const expectedAtlases =
            (64 * 128 * 2 + 16 * 16 * 2 + 64 * 128) * 4 * 2;
        assert.equal(result.categories.sprites,
            expectedImages + expectedAtlases);
    });
