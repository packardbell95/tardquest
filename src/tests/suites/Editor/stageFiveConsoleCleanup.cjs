"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");

function source(filePath) {
    return fs.readFileSync(path.join(root, filePath), "utf8");
}

test("Sprites workspace does not render obsolete workflow guidance", () => {
    const html = source("editor.html");
    const workspace = source("scripts/editor/EditorAssetWorkspace.js");
    const backgrounds = source("scripts/editor/BackgroundRepository.js");
    const stylesheet = source("assets/editor/interface.css");

    for (const content of [html, workspace, backgrounds, stylesheet]) {
        assert.doesNotMatch(content, /asset-workflow-help/);
    }
    assert.match(html, /id="visualDefinitionWorkspaceHost"/);
});

test("definition IDs use a browser-compatible HTML pattern", () => {
    const editor = source("scripts/editor/Editor.js");
    const match = editor.match(
        /\$id\.setAttribute\("pattern", ("(?:\\.|[^"\\])*")\)/
    );

    assert.ok(match, "definition ID inputs should specify a pattern");
    const pattern = JSON.parse(match[1]);
    assert.equal(pattern, "[A-Za-z0-9_\\-]+");

    // The HTML pattern attribute is compiled using Unicode sets (v).
    let expression;
    try {
        expression = new RegExp(`^(?:${pattern})$`, "v");
    } catch (error) {
        if (error instanceof SyntaxError && /Invalid flags/.test(error.message)) {
            return;
        }
        throw error;
    }

    for (const value of ["idle", "npc-hurt_2", "NPC_123"]) {
        assert.equal(expression.test(value), true);
    }
    for (const value of ["", "invalid id", "bad.name", "name!"]) {
        assert.equal(expression.test(value), false);
    }
});

test("optional CGA font cannot request a missing editor asset", () => {
    const stylesheet = source("assets/editor/interface.css");
    assert.match(stylesheet, /src:\s*local\('Web437_IBM_CGAthin'\)/);
    assert.doesNotMatch(stylesheet,
        /url\(['"]?Web437_IBM_CGAthin\.woff/);
    assert.match(stylesheet,
        /font-family:\s*"Web437_IBM_CGAthin", monospace/);
});
