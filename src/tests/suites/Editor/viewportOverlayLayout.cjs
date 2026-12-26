"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const repository = fs.readFileSync(path.join(root,
    "scripts/editor/ViewportOverlayRepository.js"), "utf8");
const styles = fs.readFileSync(path.join(root,
    "assets/editor/interface.css"), "utf8");

test("Viewport Overlay editor restores the sidebar and split workspace", () => {
    assert.match(repository,
        /class="textures-workspace overlay-workspace"/);
    assert.match(repository, /<aside class="textures-list form overlay-collection">/);
    assert.match(repository, /class="textures-editor form overlay-detail"/);
    assert.match(repository, /class="overlay-detail-columns"/);
    assert.match(repository, /<fieldset id="overlayIdentity"/);
    assert.match(repository, /<fieldset id="overlayTimingEditor"/);
    assert.match(repository, /<fieldset id="overlayPreviewFieldset"/);
    assert.match(styles, /\.overlay-detail-columns \{\s*display: grid;/);
    for (const control of ["overlayOpenFile", "overlayOpenFolder",
        "overlaySearch", "overlayCount", "viewportOverlayList",
        "overlayDelete", "overlayFrameIndex", "overlayAddCue"]) {
        assert.ok(repository.includes(`id="${control}"`), control);
    }
});

test("Viewport Overlay editor preserves WebM frame events", () => {
    assert.doesNotMatch(repository, /id="overlayScriptEditors"/);
    assert.doesNotMatch(repository, /\.vtt|\.mp4|\.ogv/);
    assert.doesNotMatch(repository, /endMs/);
    assert.match(repository, /aria-label", "Remove Event"/);
    assert.match(repository, /window\.confirm\(message\)/);
    assert.match(repository, /frameTimesMs\[Number\(frameIndex.value\)\]/);
});
