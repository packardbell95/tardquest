"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const VideoFrameTimings = require("../../../scripts/VideoFrameTimings.js");

const repositorySource = fs.readFileSync(path.resolve(__dirname,
    "../../../scripts/editor/ViewportOverlayRepository.js"), "utf8");

function repository() {
    const definitions = new Map();
    const Editor = {
        world: {
            getViewportOverlayDefinitions: () => [...definitions.values()],
            getViewportOverlayDefinition: id => definitions.get(id) ?? null,
            setViewportOverlayDefinition(definition) {
                definitions.set(definition.id, definition);
                return true;
            },
        },
        registerWorldAsset: () => "blob:example",
    };
    vm.runInNewContext(repositorySource, { Editor, VideoFrameTimings, Blob });
    return { Editor, definitions };
}

function file(name, bytes) {
    return {
        name: name.split("/").at(-1),
        webkitRelativePath: name,
        size: bytes.length,
        async arrayBuffer() {
            return Uint8Array.from(bytes).buffer;
        },
    };
}

const videoBytes = fs.readFileSync(path.resolve(__dirname,
    "../../../assets/viewport-overlays/heal.webm"));

test("WebM-only import extracts video frames without sidecar events", async () => {
    const { Editor, definitions } = repository();
    const result = await Editor.importViewportOverlayFiles([
        file("cutscenes/heal.webm", videoBytes),
        file("cutscenes/heal.vtt", Buffer.from("WEBVTT")),
        file("cutscenes/heal.txt", Buffer.from("WEBVTT")),
        file("cutscenes/heal.mp4", Buffer.from("invalid")),
    ]);
    assert.equal(result.imported, 1);
    assert.equal(result.failures.length, 0);
    const overlay = definitions.get("heal");
    assert.ok(overlay);
    assert.equal(overlay.cues.length, 0);
    assert.equal(overlay.frameTimesMs.length, 76);
    assert.equal(overlay.sourcePath, "cutscenes/heal.webm");
});

test("Unsupported WebM structures do not import with manual timing", async () => {
    const { Editor, definitions } = repository();
    const result = await Editor.importViewportOverlayFiles([
        file("broken.webm", Buffer.from("not webm")),
        file("good.webm", videoBytes),
    ]);
    assert.equal(result.imported, 1);
    assert.equal(result.failures.length, 1);
    assert.match(result.failures[0], /WebM frame timestamps/i);
    assert.equal(definitions.size, 1);
    await assert.rejects(() => Editor.importViewportOverlay(
        file("other.mp4", Buffer.from("invalid"))), /WebM/i);
});

test("Reimport preserves only events on actual video frames", async () => {
    const { Editor, definitions } = repository();
    await Editor.importViewportOverlay(file("heal.webm", videoBytes));
    const original = definitions.get("heal");
    original.cues = [{ event: "flash", startMs: 320 },
        { event: "obsolete", startMs: 323 }];
    await Editor.importViewportOverlay(file("heal.webm", videoBytes));
    assert.equal(definitions.get("heal").cues.length, 1);
    assert.deepEqual(JSON.parse(JSON.stringify(definitions.get("heal").cues)),
        [{ event: "flash", startMs: 320 }]);
});
