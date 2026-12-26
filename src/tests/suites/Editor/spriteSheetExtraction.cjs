"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../../..");
const SpriteSheetExtraction = require(path.join(root,
    "scripts/SpriteSheetExtraction.js"));

const read = name => fs.readFileSync(path.join(root, name), "utf8");

test("sheet extraction creates independent row-major image frames", () => {
    const result = SpriteSheetExtraction.layout({
        width: 64, height: 32, frameWidth: 16, frameHeight: 16,
    });
    assert.equal(result.columns, 4);
    assert.equal(result.rows, 2);
    assert.deepEqual(result.frames[0], {
        row: 0, column: 0, x: 0, y: 0, width: 16, height: 16,
    });
    assert.deepEqual(result.frames.at(-1), {
        row: 1, column: 3, x: 48, y: 16, width: 16, height: 16,
    });
});

test("sheet extraction handles margins, gaps and cropped cells", () => {
    const result = SpriteSheetExtraction.layout({
        width: 38, height: 21, frameWidth: 10, frameHeight: 8,
        marginX: 2, marginY: 2, spacingX: 2, spacingY: 1,
    });
    assert.equal(result.frames.length, 6);
    assert.deepEqual([result.frames[0].x, result.frames[0].y], [2, 2]);
    assert.deepEqual([result.frames.at(-1).x,
        result.frames.at(-1).y], [26, 11]);
});

test("sheet extraction rejects invalid geometry and excessive frames", () => {
    for (const options of [
        { width: 32, height: 32, frameWidth: 0, frameHeight: 16 },
        { width: 32, height: 32, frameWidth: 16.5, frameHeight: 16 },
        { width: 32, height: 32, frameWidth: 16, frameHeight: 16,
            marginX: -1 },
        { width: 128, height: 128, frameWidth: 1, frameHeight: 1 },
        { width: 8, height: 8, frameWidth: 16, frameHeight: 16 },
    ]) {
        assert.throws(() => SpriteSheetExtraction.layout(options),
            RangeError);
    }
});

test("Images authoring exposes reusable preview and sheet extraction", () => {
    const editor = read("editor.html");
    const repository = read("scripts/editor/ImagePoolRepository.js");
    const importer = read("scripts/editor/ImagePoolSheetImport.js");
    const css = read("assets/editor/interface.css");
    for (const marker of [
        'id="extractPoolSheet"', 'id="imagePoolSheetDialog"',
        'id="imagePoolSheetImport"',
        'scripts/SpriteSheetExtraction.js',
    ]) {
        assert.ok(editor.includes(marker), marker);
    }
    assert.match(repository, /image-pool-thumbnail/);
    assert.match(repository, /imagePoolAssignmentLabel/);
    assert.match(repository, /setImagePoolZoom/);
    assert.match(repository, /image-pool-preview-footer/);
    assert.match(importer, /SpriteSheetExtraction\.crop/);
    assert.doesNotMatch(importer, /getSpriteSheetUsages/);
    assert.match(css, /image-rendering:\s*pixelated/);
    assert.match(css, /\.image-pool-preview-pane\s*\{\s*position:\s*sticky/);
});
