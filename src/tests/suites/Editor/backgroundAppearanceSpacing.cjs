"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

test("appearance control groups match identity section spacing", () => {
    const style = read("assets/editor/interface.css");
    const source = read("scripts/editor/BackgroundRepository.js");

    assert.match(source,
        /\$appearance\.classList\.add\("background-appearance"\)/);
    assert.match(style,
        /\.background-appearance > \.editor-control-group \+\s*\.editor-control-group\s*\{\s*margin-top: 0\.5rem;/);
});

test("appearance inputs align with the color-stop inputs", () => {
    const style = read("assets/editor/interface.css");
    const source = read("scripts/editor/BackgroundRepository.js");

    assert.match(style,
        /:last-child:not\(\.background-gradient-stops\)\s*\{\s*margin-left: calc\(18\.4px \+ 0\.35rem\)/);
    assert.match(source,
        /\$type\.classList\.add\("background-type-select"\)/);
    assert.match(style,
        /\.background-appearance select\.background-type-select\s*\{\s*width: calc\(100% - 24px\)/);
});
