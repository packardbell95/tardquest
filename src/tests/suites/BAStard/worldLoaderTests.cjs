"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const TardQuestWorldLoader = require(
    "../../../scripts/TardQuestWorldLoader.js"
);
const TardQuestWorldPackage = require(
    "../../../scripts/TardQuestWorldPackage.js"
);

function worldData() {
    return {
        formatVersion: 0,
        name: "Example World",
        maps: [{ id: "start" }, { id: "depths" }],
        soundEffectDefinitions: {
            door: {
                id: "door",
                src: "data:audio/wav;base64,UklGRg==",
            },
        },
    };
}

test("startup ignores embedded globals and uses the World package URL", () => {
    const request = TardQuestWorldLoader.requestFromEnvironment({
        TARDQUEST_WORLD_DATA: worldData(),
        TARDQUEST_DEFAULT_WORLD_DATA: worldData(),
        location: {
            href: "https://example.test/game.html?world=other.tqworld",
            search: "?world=other.tqworld&map=depths",
        },
    });
    assert.equal(request.kind, "url");
    assert.equal(request.url, "https://example.test/other.tqworld");
    assert.equal(request.startMapId, "depths");
});

test("URL requests resolve against the game page", () => {
    const request = TardQuestWorldLoader.requestFromEnvironment({
        location: {
            href: "https://example.test/game/game.html" +
                "?world=../world.tqworld",
            search: "?world=../world.tqworld&map=start",
        },
    });
    assert.deepEqual(request, {
        kind: "url",
        url: "https://example.test/world.tqworld",
        startMapId: "start",
    });
    assert.equal(TardQuestWorldLoader.requestFromEnvironment({
        location: { href: "https://example.test/game.html", search: "" },
    }), null);
    assert.throws(() => TardQuestWorldLoader.requestFromEnvironment({
        location: {
            href: "https://example.test/game.html?world=world.json",
            search: "?world=world.json",
        },
    }), /must end in \.tqworld/);
});

test("there is no embedded or bundled default World", () => {
    const embedded = worldData();
    assert.equal(TardQuestWorldLoader.requestFromEnvironment({
        TARDQUEST_WORLD_DATA: embedded,
        TARDQUEST_DEFAULT_WORLD_DATA: embedded,
        location: {
            href: "https://example.test/game.html",
            search: "",
        },
    }), null);
});

test("remote World packages resolve their packed assets", async () => {
    const blob = await TardQuestWorldPackage.create(worldData());
    let requestOptions;
    let nextUrl = 0;
    const worldPackage = {
        open: packageBlob => TardQuestWorldPackage.open(packageBlob, {
            assetStore: {
                createObjectUrl: () => `blob:world-${++nextUrl}`,
                revokeObjectUrl() {},
            },
        }),
    };
    const loader = new TardQuestWorldLoader({
        worldPackage,
        fetch: async (url, options) => {
            requestOptions = { url, options };
            return { ok: true, blob: async () => blob };
        },
    });
    let applied;
    const result = await loader.load({
        async applyWorld(options) {
            applied = options;
            return { success: true, mapId: "start" };
        },
    }, {
        kind: "url",
        url: "https://example.test/worlds/demo.tqworld",
        startMapId: "start",
    });

    assert.deepEqual(requestOptions, {
        url: "https://example.test/worlds/demo.tqworld",
        options: { credentials: "same-origin" },
    });
    assert.equal(
        applied.worldData.soundEffectDefinitions.door.src,
        "blob:world-1"
    );
    assert.equal(applied.dispatchLifecycle, true);
    assert.equal(result.source, "url");
    loader.close();
});

test("non-package requests are rejected", async () => {
    const loader = new TardQuestWorldLoader({ fetch: null });
    await assert.rejects(
        loader.load({ applyWorld: async () => ({ success: true }) }, {
            kind: "embedded",
            worldData: worldData(),
            startMapId: null,
        }),
        /package request is required/
    );
});

test("invalid responses and map requests fail before application", async () => {
    let applyCount = 0;
    const session = {
        async applyWorld() {
            ++applyCount;
            return { success: true };
        },
    };
    const missing = new TardQuestWorldLoader({
        fetch: async () => ({ ok: false, status: 404 }),
    });
    await assert.rejects(
        missing.load(session, {
            kind: "url",
            url: "missing.tqworld",
        }),
        /downloaded \(404\)/
    );

    const malformed = new TardQuestWorldLoader({
        fetch: async () => ({
            ok: true,
            blob: async () => new Blob(["not a zip"]),
        }),
    });
    await assert.rejects(
        malformed.load(session, {
            kind: "url",
            url: "world.tqworld",
        }),
        /ZIP package is truncated/
    );

    const packageBlob = await TardQuestWorldPackage.create(worldData());
    const packaged = new TardQuestWorldLoader({
        fetch: async () => ({ ok: true, blob: async () => packageBlob }),
    });
    await assert.rejects(
        packaged.load(session, {
            kind: "url",
            url: "https://example.test/world.tqworld",
            startMapId: "missing",
        }),
        /no map named 'missing'/
    );
    assert.equal(applyCount, 0);
});
