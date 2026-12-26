"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../../..");
const editor = fs.readFileSync(path.join(root, "editor.html"), "utf8");
const game = fs.readFileSync(path.join(root, "game.html"), "utf8");

test("The Images workspace exposes unassigned-by-default discovery", () => {
    for (const identifier of [
        'value="image"',
        'data-texture-type-panel="image"',
        'id="imagePoolSearch"',
        'id="imagePoolFilter"',
        'value="unassigned"',
        'value="assigned"',
        'value="all"',
        'id="imagePoolList"',
        'id="imagePoolEditor"',
        'id="loadPoolImages"',
        'id="scanPoolImages"',
        'id="deletePoolImage"',
    ]) {
        assert.ok(editor.includes(identifier), identifier);
    }
    assert.match(editor, /scripts\/editor\/ImagePoolRepository\.js/);
});

test("The editor, game and preview load the shared Image schema", () => {
    for (const file of [editor, game,
        fs.readFileSync(path.join(root, "sprite-preview.html"), "utf8")]) {
        const schema = file.indexOf('src="scripts/ImageAssetSchema.js"');
        const pkg = file.indexOf('src="scripts/TardQuestWorldPackage.js');
        assert.ok(schema >= 0 && pkg > schema);
    }
});

test("shared Image pickers offer explicit assignment for one result", () => {
    const picker = fs.readFileSync(path.join(root,
        "scripts/editor/ImagePoolRepository.js"), "utf8");
    assert.match(picker, /Use Selected Image/);
    assert.match(picker, /commitOnChange/);
    assert.match(picker, /ImageAssetSchema\.filter/);
});
