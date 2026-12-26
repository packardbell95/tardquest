"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const script = fs.readFileSync(path.join(root,
    "scripts/editor/EditorBattlePresentations.js"), "utf8");
const css = fs.readFileSync(path.join(root,
    "assets/editor/interface.css"), "utf8");
const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
const schema = require("../../../scripts/BattlePresentationSchema.js");

test("Sprite Effect editing keeps preview next to the controls", () => {
    assert.match(script, /\$layout\.className = "combat-effect-editor-layout"/);
    assert.match(script,
        /\$details\.className = "combat-effect-editor-details"/);
    assert.match(script, /\$layout\.appendChild\(\$details\)/);
    assert.match(script, /appendSpriteEffectPreview\(\$layout, definition\)/);
    assert.match(script, /\$details\.appendChild\(\$frames\)/);
    assert.match(css, /\.combat-effect-editor-layout\s*\{[^}]*display: grid/s);
    assert.match(css,
        /\.combat-effect-editor-layout > \.combat-effect-preview\s*\{[^}]*position: sticky/s);
    assert.match(css, /top: 3\.5rem/);
});

test("Sprite Effect keyframes use native collapsible headings", () => {
    assert.match(script,
        /const \$details = document\.createElement\("details"\)/);
    assert.match(script,
        /const \$heading = document\.createElement\("summary"\)/);
    assert.match(script, /\$details\.open = disclosure\.open\.has\(index\)/);
    assert.match(script, /\$details\.addEventListener\("toggle"/);
    assert.match(script, /disclosure\.open\.add\(index\)/);
    assert.match(script, /disclosure\.open\.delete\(index\)/);
    assert.match(script, /disclosure\.open = new Set\(/);
    assert.match(script, /\$properties\.appendChild\(\$row\)/);
    assert.match(css,
        /\.combat-effect-keyframe details\[open\]/);
});

test("removal buttons use red backgrounds with white text", () => {
    const rule = css.match(/\.combat-effect-remove\s*\{([^}]*)\}/)?.[1];
    assert.ok(rule);
    assert.match(rule, /background:\s*#aa2637/);
    assert.match(rule, /color:\s*#fff/);
    assert.match(css, /\.combat-effect-remove:disabled\s*\{[^}]*color:\s*#fff/s);
});

test("Sprite Effect preview becomes non-sticky in a narrow inspector", () => {
    assert.match(css, /@container editor-properties \(max-width: 43rem\)/);
    assert.match(css,
        /\.combat-effect-editor-layout > \.combat-effect-preview\s*\{[^}]*grid-row: 1;[^}]*position: static/s);
    assert.match(css,
        /\.combat-effect-editor-details\s*\{\s*grid-row: 2;/);
    assert.match(html, /interface\.css\?v=[a-z0-9-]+/);
});

test("Sprite Effect numeric inputs match renderer-effective ranges", () => {
    const inputs = schema.effectPropertyInputs;
    for (const property of ["invert", "opacity", "tintAmount"]) {
        assert.deepEqual(inputs[property], {
            minimum: 0, maximum: 1, step: 0.1,
        });
    }
    for (const property of ["tintRed", "tintGreen", "tintBlue"]) {
        assert.deepEqual(inputs[property], {
            minimum: 0, maximum: 255, step: 1,
        });
    }
    assert.equal(inputs.brightness.minimum, 0);
    assert.equal(inputs.contrast.minimum, 0);
    for (const property of ["rotation", "skewX", "skewY",
        "translateX", "translateY", "hueRotation", "scaleX", "scaleY"]) {
        assert.equal(inputs[property], undefined);
    }
    assert.match(script, /\$value\.checkValidity\(\)/);
    assert.match(script, /\$value\.reportValidity\(\)/);

    // Previously authored Worlds remain loadable until an author updates
    // an out-of-range property in the editor.
    const oldEffect = {
        id: "legacy", name: "Legacy", durationMs: 100,
        interpolation: "linear",
        keyframes: [
            { offset: 0, invert: 9999 },
            { offset: 1, tintAmount: -1 },
        ],
    };
    assert.equal(schema.normalizeEffect(oldEffect).keyframes[0].invert,
        9999);
});

test("keyframe actions remain independent of the collapse heading", () => {
    assert.match(script, /\$actions\.append\(\$view, \$offset, \$remove\)/);
    assert.match(script, /\$details\.append\(\$heading, \$properties\)/);
    assert.match(script, /\$frame\.append\(\$details, \$actions\)/);
    assert.match(css, /\.combat-effect-frame-actions\s*\{/);
});
