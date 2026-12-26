"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.resolve(__dirname,
    "../../../scripts/editor/EditorWorldFiles.js"), "utf8");

test("Save As uses a neutral confirmation for renamed downloads", async () => {
    const downloads = [];
    const editor = {
        world: { name: "Mole Quest" },
        getAuthoredWorldData: () => ({ name: "Mole Quest" }),
        markWorldSaved() {},
    };
    const context = vm.createContext({
        Editor: editor,
        document: { getElementById: () => null },
        window: {},
        SpriteDefinitionSchema: { assertWorld() {} },
        TardQuestWorldPackage: {
            create: async () => new Blob(["world"]),
            suggestFilename: () => "mole-quest.tqworld",
        },
        Blob,
    });
    vm.runInContext(source, context);
    editor.downloadWorldFile = (blob, filename) => {
        downloads.push({ blob, filename });
    };
    editor.worldFileEditing.filename = "previous-name.tqworld";

    assert.equal(await editor.saveWorldFile(true), true);
    assert.equal(editor.worldFileEditing.status, "World saved.");
    assert.equal(downloads[0].filename, "mole-quest.tqworld");
    assert.equal(editor.worldFileEditing.filename, null);

    let wasWritten = false;
    context.window.showSaveFilePicker = async () => ({
        name: "chosen-new-name.tqworld",
        createWritable: async () => ({
            async write() { wasWritten = true; },
            async close() {},
        }),
    });
    assert.equal(await editor.saveWorldFile(true), true);
    assert.equal(wasWritten, true);
    assert.equal(editor.worldFileEditing.filename,
        "chosen-new-name.tqworld");
    assert.equal(editor.worldFileEditing.status, "World saved.");
});
