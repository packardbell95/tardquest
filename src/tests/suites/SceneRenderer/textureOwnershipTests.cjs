"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const source = fs.readFileSync(path.resolve(__dirname,
    "../../../scripts/SceneRenderer.js"), "utf8");

test("SceneRenderer has no synthesized or reserved surface textures", () => {
    assert.doesNotMatch(source, /generateDefaultTexture/);
    assert.doesNotMatch(source, /generateNoiseTexture/);
    assert.doesNotMatch(source, /builtInSurfaceTextureIds/);
    assert.doesNotMatch(source, /surfaceTextures\.default/);
    assert.doesNotMatch(source, /Math\.random\(\)/);
});

test("SceneRenderer explicitly resets authored textures and guards samples", () => {
    assert.match(source,
        /loadTextureDefinitions[\s\S]*surfaceTextures = Object\.create\(null\)/);
    assert.match(source,
        /drawTextureSampleToStrip[\s\S]*if \(! imageData\)\s*\{\s*return;/);
    assert.match(source,
        /drawTexturedRect[\s\S]*if \(! imageData\?\.data \|\| ! this\.backBuffer\?\.data\)/);
});
