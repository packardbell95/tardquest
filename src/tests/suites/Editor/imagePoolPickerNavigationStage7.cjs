"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const source = filename => fs.readFileSync(path.join(root, filename),
    "utf8");

function fakeElement(tagName = "div") {
    return {
        tagName,
        children: [],
        dataset: {},
        value: "",
        classList: { add() {} },
        setAttribute() {},
        append(...children) {
            for (const child of children) {
                this.children.push(child);
            }
            if (tagName === "select" && this.children.length &&
                !this.value) {
                this.value = this.children[0].value;
            }
        },
        replaceChildren(...children) {
            this.children = children;
            this.value = children[0]?.value ?? "";
        },
    };
}

const images = [
    { id: "fresh", name: "Fresh", width: 16, height: 16 },
    { id: "idle", name: "Idle", width: 16, height: 16 },
    { id: "hurt", name: "Hurt", width: 16, height: 16 },
    { id: "wall", name: "Wall", width: 32, height: 32 },
    { id: "shared", name: "Shared", width: 16, height: 16 },
];
const usages = {
    idle: [{ type: "Sprite" }],
    hurt: [{ type: "Sprite" }],
    wall: [{ type: "Texture" }],
    shared: [{ type: "Sprite" }, { type: "Background" }],
};

function makeEditor(filename, dom = {}) {
    const document = {
        createElement: fakeElement,
        getElementById: id => dom[id] ?? null,
    };
    const Editor = {
        world: {
            getImageDefinitions: () => images,
            getImageUsages: id => usages[id] ?? [],
            getImageDefinition: id => images.find(image => image.id === id),
            spriteDefinitions: {
                npc: { frames: ["idle", "hurt", "shared"].map(
                    imageId => ({ imageId })) },
            },
            textureDefinitions: { stone: { imageId: "wall" } },
            backgroundDefinitions: { sky: { imageId: "shared" } },
        },
    };
    const Option = function(label, value) {
        return { textContent: label, value, disabled: false };
    };
    const ImageAssetSchema = require(
        "../../../scripts/ImageAssetSchema.js");
    vm.runInNewContext(source(filename), {
        Editor, document, Option, ImageAssetSchema,
    });
    return Editor;
}

const spriteModule = "scripts/editor/SpriteCompositionEditor.js";
const poolModule = "scripts/editor/ImagePoolRepository.js";

test("Sprite picker includes unassigned and Sprite-used Images", () => {
    const editor = makeEditor(spriteModule);
    const ids = filter => editor.getSpriteImageCandidates(filter)
        .map(image => image.id);
    assert.deepEqual(ids("sprite"), [
        "fresh", "idle", "hurt", "shared",
    ]);
    assert.deepEqual(ids("unassigned"), ["fresh"]);
    assert.deepEqual(ids("assigned"), [
        "idle", "hurt", "wall", "shared",
    ]);
    assert.deepEqual(ids("all"), [
        "fresh", "idle", "hurt", "wall", "shared",
    ]);
    assert.deepEqual(editor.getSpriteImageCandidates("sprite", "HURT")
        .map(image => image.id), ["hurt"]);
    assert.deepEqual(editor.getSpriteImageCandidates("unassigned", "",
        "idle").map(image => image.id), ["fresh", "idle"]);
});

test("Choose Image placeholder cannot clear or empty a Sprite picker", () => {
    const editor = makeEditor(spriteModule);
    const assigned = [];
    const picker = editor.spriteImagePicker("idle", id => {
        assigned.push(id);
    });
    const [filter, search, options] = picker.children;
    assert.equal(filter.value, "sprite");
    assert.deepEqual(options.children.map(item => item.value), [
        "", "fresh", "idle", "hurt", "shared",
    ]);
    assert.equal(options.children[0].disabled, true);
    assert.equal(options.value, "idle");
    options.value = "";
    options.onchange();
    assert.deepEqual(assigned, []);
    assert.equal(options.children.length, 5);
    options.value = "hurt";
    options.onchange();
    assert.deepEqual(assigned, ["hurt"]);
    filter.value = "all";
    filter.onchange();
    assert.ok(options.children.some(option => option.value === "wall"));
    search.value = "wall";
    search.oninput();
    assert.deepEqual(options.children.map(item => item.value), [
        "", "wall",
    ]);
});

test("Images filter labels count all entries by actual references", () => {
    const options = ["unassigned", "all", "assigned"].map(value => ({
        value, textContent: "",
    }));
    const dom = {
        imagePoolList: fakeElement(),
        imagePoolFilter: { options },
        imagePoolSearch: { value: "" },
    };
    const editor = makeEditor(poolModule, dom);
    editor.updateImagePoolEditor = () => {};
    editor.updateImagePoolList();
    assert.deepEqual(options.map(option => option.textContent), [
        "Unassigned (1)", "All Images (5)", "Assigned (4)",
    ]);
    assert.equal(dom.imagePoolList.children.length, 1);
    editor.imagePoolEditing.filter = "assigned";
    editor.updateImagePoolList();
    assert.equal(dom.imagePoolList.children.length, 4);
    assert.equal(options[2].textContent, "Assigned (4)");
});

test("Visuals opens on Images and loads updated picker scripts", () => {
    const html = source("editor.html");
    const background = source("scripts/editor/BackgroundRepository.js");
    assert.match(html, /name="texture-type" value="image"\s+checked/);
    assert.doesNotMatch(html, /value="surface"\s+checked/);
    assert.match(html, /id="visualSectionHeading">Images<\/h1>/);
    assert.match(background, /textureSectionType: "image"/);
    assert.match(background, /this\.updateImagePoolList\?\.\(\)/);
    for (const filename of ["BackgroundRepository.js",
        "ImagePoolRepository.js", "SpriteCompositionEditor.js"]) {
        assert.match(html, new RegExp(`${filename}\\?v=[A-Za-z0-9_-]+`));
    }
});
