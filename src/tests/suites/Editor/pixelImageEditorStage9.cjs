"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const PixelImageDocument = require(
    "../../../scripts/editor/PixelImageDocument.js");
const ImageAssetSchema = require("../../../scripts/ImageAssetSchema.js");
const TardQuestWorldPackage = require(
    "../../../scripts/TardQuestWorldPackage.js");
const TardQuestAssetStore = require(
    "../../../scripts/TardQuestAssetStore.js");
const root = path.resolve(__dirname, "../../..");

const color = [200, 80, 30, 255];
const readPixel = (model, x, y, layer = model.activeLayer) =>
    Array.from(layer.pixels.slice(model.pixelIndex(x, y),
        model.pixelIndex(x, y) + 4));

test("pencil shift-line stays continuous and undo restores original pixels",
    () => {
        const model = new PixelImageDocument(8, 8);
        const before = model.beginChange();
        model.line(0, 0, 5, 5, color);
        model.finishChange(before);
        for (let i = 0; i <= 5; i++) {
            assert.deepEqual(readPixel(model, i, i), color);
        }
        assert.equal(model.undo(), true);
        assert.deepEqual(readPixel(model, 3, 3), [0, 0, 0, 0]);
        assert.equal(model.redo(), true);
        assert.deepEqual(readPixel(model, 3, 3), color);
    });

test("Ctrl adds a rectangular selection without removing prior pixels", () => {
    const model = new PixelImageDocument(8, 8);
    model.selectRectangle(0, 0, 1, 1);
    model.selectRectangle(6, 6, 7, 7, "add");
    assert.equal(model.selection.reduce((sum, value) => sum + value), 8);
    model.point(4, 4, color);
    assert.deepEqual(readPixel(model, 4, 4), [0, 0, 0, 0]);
    model.point(6, 6, color);
    assert.deepEqual(readPixel(model, 6, 6), color);
});

test("Shift extends selection across all intermediate pixels", () => {
    const model = new PixelImageDocument(8, 8);
    model.selectRectangle(2, 2, 3, 3);
    model.selectExtended(6, 6);
    assert.equal(model.selection.reduce((sum, value) => sum + value), 25);
    assert.equal(model.selection[4 * model.width + 4], 1);
});

test("drawing, fill, erase and moved selections affect only the active layer",
    () => {
        const model = new PixelImageDocument(8, 8);
        model.rectangle(1, 1, 5, 5, color);
        model.fill(2, 2, [0, 255, 0, 255]);
        assert.deepEqual(readPixel(model, 2, 2), [0, 255, 0, 255]);
        const original = model.activeLayer;
        const top = model.addLayer("Hat");
        model.point(1, 1, [255, 0, 0, 255]);
        assert.deepEqual(readPixel(model, 1, 1, original), color);
        assert.deepEqual(readPixel(model, 1, 1, top), [255, 0, 0, 255]);
        model.selectRectangle(1, 1, 1, 1);
        model.movePixels(2, 1);
        assert.deepEqual(readPixel(model, 1, 1, top), [0, 0, 0, 0]);
        assert.deepEqual(readPixel(model, 3, 2, top), [255, 0, 0, 255]);
        model.point(3, 2, color, 1, true);
        assert.deepEqual(readPixel(model, 3, 2, top), [0, 0, 0, 0]);
    });

test("layer opacity, visibility and ordering change the composite", () => {
    const model = new PixelImageDocument(2, 2);
    model.point(0, 0, [255, 0, 0, 255]);
    const layer = model.addLayer("blue");
    model.point(0, 0, [0, 0, 255, 255]);
    layer.opacity = 0.5;
    let result = model.compositeLayers();
    assert.equal(result[0], 128);
    assert.equal(result[2], 128);
    layer.visible = false;
    result = model.compositeLayers();
    assert.equal(result[0], 255);
    assert.equal(result[2], 0);
});

test("clipboard copy, cut and paste preserve selected pixel boundaries",
    () => {
        const model = new PixelImageDocument(8, 8);
        model.point(1, 1, color);
        model.point(2, 2, color);
        model.selectRectangle(1, 1, 1, 1);
        model.cut();
        assert.deepEqual(readPixel(model, 1, 1), [0, 0, 0, 0]);
        assert.deepEqual(readPixel(model, 2, 2), color);
        model.paste();
        assert.equal(model.layers.length, 2);
        assert.deepEqual(readPixel(model, 1, 1), color);
    });

test("shared clipboard retains detached active-layer pixels and alpha",
    () => {
        const clipboard = { content: null };
        const source = new PixelImageDocument(8, 8, null, clipboard);
        const destination = new PixelImageDocument(8, 8, null, clipboard);
        const independent = new PixelImageDocument(8, 8);
        const translucent = [22, 100, 211, 128];
        source.point(2, 2, color);
        source.addLayer("Details");
        source.point(1, 1, translucent);
        source.point(3, 3, color);
        source.point(2, 1, color);
        source.selectRectangle(1, 1, 1, 1);
        source.selectRectangle(3, 3, 3, 3, "add");
        const copied = source.copy();
        source.activeLayer.pixels.fill(0);

        assert.equal(independent.paste(), false);
        assert.equal(independent.layers.length, 1);
        assert.equal(independent.history.length, 0);
        destination.point(2, 1, color);
        const before = destination.activeLayer.pixels.slice();
        assert.equal(destination.paste(), true);
        assert.equal(destination.activeLayer.name, "Pasted pixels");
        assert.deepEqual(readPixel(destination, 1, 1), translucent);
        assert.deepEqual(readPixel(destination, 3, 3), color);
        assert.deepEqual(readPixel(destination, 2, 1), [0, 0, 0, 0]);
        assert.deepEqual(readPixel(destination, 2, 2), [0, 0, 0, 0]);
        assert.deepEqual(destination.layers[0].pixels, before);
        assert.equal(destination.undo(), true);
        assert.equal(destination.layers.length, 1);
        assert.strictEqual(destination.clipboard, copied);
        assert.equal(destination.redo(), true);
        assert.deepEqual(readPixel(destination, 1, 1), translucent);
        assert.equal(destination.paste(), true);
        assert.deepEqual(readPixel(destination, 3, 3), color);
    });

test("cut replaces the shared clipboard without including it in undo",
    () => {
        const clipboard = { content: null };
        const source = new PixelImageDocument(4, 4, null, clipboard);
        const destination = new PixelImageDocument(4, 4, null, clipboard);
        source.point(0, 0, [10, 20, 30, 255]);
        source.selectRectangle(0, 0, 0, 0);
        const original = source.copy();
        source.clearSelection();
        source.point(2, 2, color);
        source.selectRectangle(2, 2, 2, 2);
        source.activeLayer.locked = true;
        assert.equal(source.cut(), false);
        assert.strictEqual(destination.clipboard, original);
        source.activeLayer.locked = false;
        assert.equal(source.cut(), true);
        assert.deepEqual(readPixel(source, 2, 2), [0, 0, 0, 0]);
        assert.notStrictEqual(destination.clipboard, original);
        assert.equal(source.undo(), true);
        assert.deepEqual(readPixel(source, 2, 2), color);
        assert.equal(destination.paste(), true);
        assert.deepEqual(readPixel(destination, 2, 2), color);
        assert.deepEqual(readPixel(destination, 0, 0), [0, 0, 0, 0]);
    });

test("paste shifts off-canvas source positions and crops oversized regions",
    () => {
        const clipboard = { content: null };
        const source = new PixelImageDocument(8, 8, null, clipboard);
        const destination = new PixelImageDocument(3, 3, null, clipboard);
        source.point(5, 4, color);
        source.point(6, 5, [12, 34, 56, 255]);
        source.selectRectangle(5, 4, 6, 5);
        source.copy();
        assert.equal(destination.paste(), true);
        assert.deepEqual(readPixel(destination, 1, 1), color);
        assert.deepEqual(readPixel(destination, 2, 2),
            [12, 34, 56, 255]);
        source.clearSelection();
        source.point(2, 2, color);
        source.point(3, 3, [50, 60, 70, 255]);
        source.point(5, 5, color);
        source.selectRectangle(2, 2, 5, 5);
        source.copy();
        assert.equal(destination.paste(), true);
        assert.deepEqual(readPixel(destination, 0, 0), color);
        assert.deepEqual(readPixel(destination, 1, 1), [50, 60, 70, 255]);
        assert.deepEqual(readPixel(destination, 2, 2), [0, 0, 0, 0]);
        assert.deepEqual([destination.width, destination.height], [3, 3]);
    });

test("layered Image metadata is schema-validated", () => {
    const definition = {
        id: "wizard", name: "Wizard", src: "blob:composed",
        width: 8, height: 8,
        editLayers: [{
            name: "Hat", src: "blob:layer", visible: true,
            locked: false, opacity: 1, mimeType: "image/png",
        }],
    };
    assert.equal(ImageAssetSchema.normalize(definition).editLayers.length, 1);
    assert.throws(() => ImageAssetSchema.normalize({
        ...definition, editLayers: [{ ...definition.editLayers[0],
            opacity: 4 }],
    }), /editable layers/i);
});

test("World ZIPs preserve layer PNGs independently of composited PNG",
    async () => {
        const png = Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/fWQAAAAASUVORK5CYII=",
            "base64");
        const store = new TardQuestAssetStore();
        const src = store.register("editor-assets/image.png",
            new Blob([png], { type: "image/png" }));
        const layerSrc = store.register("editor-assets/layer.png",
            new Blob([png], { type: "image/png" }));
        const data = {
            imageDefinitions: {
                wizard: {
                    id: "wizard", name: "Wizard", src,
                    width: 1, height: 1, mimeType: "image/png",
                    editLayers: [{
                        name: "Hat", src: layerSrc, visible: true,
                        locked: false, opacity: 0.5,
                        mimeType: "image/png",
                    }],
                },
            },
            spriteDefinitions: {},
        };
        try {
            const blob = await TardQuestWorldPackage.create(data, {
                assetStore: store,
            });
            const reopened = await TardQuestWorldPackage.open(blob);
            try {
                const image = reopened.worldData.imageDefinitions.wizard;
                assert.equal(image.editLayers.length, 1);
                assert.equal(image.editLayers[0].opacity, 0.5);
                assert.ok(reopened.assetStore.resolve(image.src));
                assert.ok(reopened.assetStore.resolve(image.editLayers[0].src));
                assert.notEqual(image.src, image.editLayers[0].src);
            } finally {
                reopened.assetStore.close();
            }
        } finally {
            store.close();
        }
    });

test("Images workspace and editor load Stage 9 tools", () => {
    const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
    for (const id of ["newPoolImage", "imagePixelEditorDialog",
        "pixelEditorCanvas", "pixelEditorLayers", "pixelEditorSave",
        "pixelEditorFilled", "pixelEditorZoomFit"]) {
        assert.ok(html.includes(`id="${id}"`));
    }
    assert.match(html, /PixelImageDocument\.js/);
    assert.match(html, /PixelImageEditor\.js/);
    const sprite = fs.readFileSync(path.join(root,
        "scripts/editor/SpriteCompositionEditor.js"), "utf8");
    assert.doesNotMatch(sprite, /current\.textContent = "Current"/);
});

function createPointerHarness() {
    const vm = require("node:vm");
    const script = fs.readFileSync(path.join(root,
        "scripts/editor/PixelImageEditor.js"), "utf8");
    const scope = { Editor: {}, PixelImageDocument };
    vm.runInNewContext(script, scope);
    const editor = scope.Editor;
    editor.renderPixelImageEditor = () => {};
    editor.refreshPixelEditor = () => {};
    const model = new PixelImageDocument(8, 8);
    const canvas = {
        focus() {}, setPointerCapture() {},
        hasPointerCapture() { return false; },
        getBoundingClientRect() {
            return { left: 0, top: 0, width: 8, height: 8 };
        },
    };
    const session = {
        model, canvas, tool: "brush", brushSize: 1,
        color: "#f00a2b", backgroundColor: "#1030f0",
        foregroundAlpha: 255, backgroundAlpha: 255,
        hardness: 0.7, force: 1, eraserShape: "square",
        gesture: null,
    };
    const pointer = (x, y, options = {}) => ({
        button: 0, pointerId: 1, clientX: x + 0.5,
        clientY: y + 0.5, preventDefault() {}, ...options,
    });
    return { editor, session, model, pointer };
}

test("Shift-click Brush draws between the previous point and current click",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        editor.pixelEditorPointerDown(session, pointer(1, 1));
        editor.pixelEditorPointerUp(session, pointer(1, 1));
        editor.pixelEditorPointerDown(session, pointer(5, 1, {
            shiftKey: true,
        }));
        editor.pixelEditorPointerUp(session, pointer(5, 1));
        for (let x = 1; x <= 5; x++) {
            assert.equal(readPixel(model, x, 1)[3], 255);
        }
    });

test("Ctrl-drag selection adds regions without replacing existing ones",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        session.tool = "select";
        editor.pixelEditorPointerDown(session, pointer(1, 1));
        editor.pixelEditorPointerMove(session, pointer(2, 2));
        editor.pixelEditorPointerUp(session, pointer(2, 2));
        editor.pixelEditorPointerDown(session, pointer(5, 5, {
            ctrlKey: true,
        }));
        editor.pixelEditorPointerMove(session, pointer(6, 6));
        editor.pixelEditorPointerUp(session, pointer(6, 6));
        assert.equal(model.selection.reduce((a, b) => a + b), 8);
        assert.equal(model.selection[1 * model.width + 1], 1);
        assert.equal(model.selection[6 * model.width + 6], 1);
    });

test("Flatten preserves the image's composite and remains undoable", () => {
    const model = new PixelImageDocument(4, 4);
    model.point(0, 0, [255, 0, 0, 255]);
    model.addLayer("Top");
    model.point(1, 1, [0, 0, 255, 255]);
    const beforePixels = model.compositeLayers().slice();
    model.change(() => model.flatten());
    assert.equal(model.layers.length, 1);
    assert.deepEqual(model.compositeLayers(), beforePixels);
    model.undo();
    assert.equal(model.layers.length, 2);
});

test("canvas resize preserves overlapping pixels for every layer and undo",
    () => {
        const model = new PixelImageDocument(4, 3);
        model.point(3, 2, [255, 0, 0, 255]);
        const base = model.activeLayer;
        const details = model.addLayer("Details");
        model.point(1, 1, [0, 255, 0, 255]);
        model.selectRectangle(1, 1, 2, 2);
        model.change(() => model.resizeCanvas(5, 4));
        assert.equal(model.width, 5);
        assert.equal(model.height, 4);
        assert.deepEqual(readPixel(model, 3, 2, base),
            [255, 0, 0, 255]);
        assert.deepEqual(readPixel(model, 1, 1, details),
            [0, 255, 0, 255]);
        assert.equal(model.selection[2 * 5 + 2], 1);
        assert.deepEqual(readPixel(model, 4, 3, details), [0, 0, 0, 0]);
        assert.equal(model.undo(), true);
        assert.equal(model.width, 4);
        assert.equal(model.height, 3);
        assert.deepEqual(readPixel(model, 3, 2,
            model.layers[0]), [255, 0, 0, 255]);
        assert.equal(model.redo(), true);
        assert.equal(model.width, 5);
        model.change(() => model.resizeCanvas(2, 2));
        assert.equal(model.width, 2);
        assert.deepEqual(readPixel(model, 1, 1,
            model.layers[1]), [0, 255, 0, 255]);
        assert.equal(model.undo(), true);
        assert.equal(model.width, 5);
    });

test("invalid canvas dimensions fail without touching pixel buffers",
    () => {
        const model = new PixelImageDocument(4, 4);
        const original = model.activeLayer.pixels;
        assert.throws(() => model.resizeCanvas(4096, 4096), /4M pixels/);
        assert.throws(() => model.resizeCanvas(4.5, 2), /4096px/);
        assert.equal(model.width, 4);
        assert.strictEqual(model.activeLayer.pixels, original);
    });

test("layer thumbnails display only their own pixels at correct aspect",
    () => {
        const model = new PixelImageDocument(2, 1);
        model.point(0, 0, [90, 20, 10, 255]);
        const base = model.activeLayer;
        const upper = model.addLayer("Upper");
        model.point(1, 0, [10, 20, 90, 255]);
        const lowerThumb = model.layerThumbnail(base);
        const upperThumb = model.layerThumbnail(upper);
        assert.deepEqual([lowerThumb.width, lowerThumb.height], [2, 1]);
        assert.deepEqual([...lowerThumb.pixels], [90, 20, 10, 255,
            0, 0, 0, 0]);
        assert.deepEqual([...upperThumb.pixels], [0, 0, 0, 0,
            10, 20, 90, 255]);
        const wide = new PixelImageDocument(200, 100);
        const reduced = wide.layerThumbnail(wide.activeLayer);
        assert.deepEqual([reduced.width, reduced.height], [48, 24]);
    });

test("new Image dimensions and name are edited inside the light modal",
    () => {
        const html = fs.readFileSync(path.join(root, "editor.html"),
            "utf8");
        const css = fs.readFileSync(path.join(root,
            "assets/editor/interface.css"), "utf8");
        const code = fs.readFileSync(path.join(root,
            "scripts/editor/PixelImageEditor.js"), "utf8");
        for (const id of ["pixelEditorWidth", "pixelEditorHeight",
            "pixelEditorImageName", "pixelEditorCanvasDimensions",
            "pixelEditorBrushCursor", "pixelEditorToolHint"]) {
            assert.ok(html.includes(`id="${id}"`));
        }
        assert.match(css, /\.pixel-image-editor-dialog\s*\{[^}]*#fff;/);
        assert.match(css, /\.pixel-editor-layer-thumbnail-holder\s*\{/);
        assert.doesNotMatch(html, /id="pixelEditorApplySize"/);
        assert.doesNotMatch(html, /id="pixelEditorCanvasSize"/);
        assert.doesNotMatch(html, /data-pixel-tool="move"/);
        assert.doesNotMatch(html, /data-pixel-tool="hand"/);
        assert.match(html, /Paint Bucket/);
        assert.match(html, /class="icon tool brush"/);
        assert.match(css, /\.pixel-editor-stage\s*\{[^}]*overflow: hidden;/);
        assert.doesNotMatch(css, /\.pixel-editor-stage\s*\{[^}]*min-width:\s*100%/);
        assert.ok(html.indexOf('data-pixel-tool="select"') <
            html.indexOf('data-pixel-tool="brush"'));
        assert.doesNotMatch(html, /data-pixel-tool="pencil"/);
        assert.doesNotMatch(html, /data-pixel-tool="line"/);
        assert.match(code, /new PixelImageDocument\(\s*32, 32,/);
        assert.doesNotMatch(code, /Size in pixels \(width x height\)/);
        assert.match(code, /session\.isNew \? null/);
    });

test("new Image remains a draft until Save and retains edited dimensions",
    async () => {
        const vm = require("node:vm");
        const script = fs.readFileSync(path.join(root,
            "scripts/editor/PixelImageEditor.js"), "utf8");
        const elements = {
            imagePixelEditorDialog: {
                open: false,
                showModal() { this.open = true; },
                close() { this.open = false; },
                querySelector() { return elements.pixelEditorTitle; },
                setAttribute() {},
                removeAttribute() {},
            },
            pixelEditorTitle: { textContent: "" },
            pixelEditorImageNameLabel: { hidden: true },
            pixelEditorImageName: { value: "" },
            pixelEditorCanvasDimensions: { hidden: true },
            pixelEditorCanvas: { width: 0, height: 0 },
            pixelEditorOverlay: { width: 0, height: 0 },
            pixelEditorStatus: { textContent: "" },
            pixelEditorSave: { disabled: false },
            imagePoolFilter: { value: "unassigned" },
            imagePoolSearch: { value: "old search" },
        };
        const storedImages = new Map();
        const document = {
            getElementById(id) { return elements[id]; },
            createElement(type) {
                assert.equal(type, "canvas");
                return {
                    width: 0,
                    height: 0,
                    getContext() {
                        return { putImageData() {} };
                    },
                };
            },
        };
        class ImageDataMock {
            constructor(pixels, width, height) {
                this.data = pixels;
                this.width = width;
                this.height = height;
            }
        }
        const scope = {
            Editor: {}, PixelImageDocument, ImageData: ImageDataMock,
            document, Blob,
        };
        vm.runInNewContext(script, scope);
        const editor = scope.Editor;
        editor.world = {
            getImageDefinition(id) { return storedImages.get(id); },
            getImageDefinitions() { return [...storedImages.values()]; },
            setImageDefinition(image) {
                storedImages.set(image.id, image);
                return true;
            },
        };
        editor.imagePoolEditing = { filter: "unassigned" };
        let nextImageId = 0;
        editor.createPoolImageId = () =>
            ++nextImageId === 1 ? "new-drawing" : "second-drawing";
        editor.pixelCanvasBlob = async () => new Blob(["png"]);
        let resourceCounter = 0;
        editor.registerWorldAsset = () => `blob:resource-${++resourceCounter}`;
        let visibleImages = [];
        editor.updateImagePoolList = () => {
            visibleImages = ImageAssetSchema.filter(
                editor.world.getImageDefinitions(), {}, {
                    filter: editor.imagePoolEditing.filter,
                    query: elements.imagePoolSearch.value,
                });
        };
        editor.setImagePoolStatus = () => {};
        editor.bindPixelEditor = session => {
            session.actions = { abort() {} };
        };
        editor.refreshPixelEditor = () => {};

        await editor.createBlankPoolImage();
        assert.equal(storedImages.size, 0);
        assert.equal(elements.pixelEditorSave.disabled, false);
        assert.equal(elements.pixelEditorImageName.value, "Untitled Image");
        assert.equal(editor.pixelImageSession.model.layers[0].name,
            "New layer");
        assert.equal(editor.pixelImageSession.model.width, 32);
        assert.equal(elements.pixelEditorCanvasDimensions.hidden, false);
        assert.equal(elements.pixelEditorImageNameLabel.hidden, false);
        const session = editor.pixelImageSession;
        session.model.change(() => session.model.resizeCanvas(64, 48));
        session.model.point(2, 3, color);
        session.model.selectRectangle(2, 3, 2, 3);
        session.model.copy();
        elements.pixelEditorImageName.value = "Monster";
        await editor.savePixelImageEditor();
        assert.equal(storedImages.size, 1);
        const image = storedImages.get("new-drawing");
        assert.equal(image.name, "Monster");
        assert.deepEqual([image.width, image.height], [64, 48]);
        assert.equal(image.editLayers.length, 1);
        assert.equal(editor.imagePoolEditing.selectedId, "new-drawing");
        assert.equal(editor.imagePoolEditing.filter, "all");
        assert.equal(elements.imagePoolSearch.value, "");
        assert.equal(visibleImages.length, 1);
        assert.equal(visibleImages[0].id, "new-drawing");
        assert.equal(elements.pixelEditorSave.disabled, false);
        assert.equal(editor.pixelImageSession, null);

        // Reusing the same modal must allow a second new Image to save.
        elements.imagePoolSearch.value = "old search";
        await editor.createBlankPoolImage();
        assert.equal(elements.pixelEditorSave.disabled, false);
        const secondModel = editor.pixelImageSession.model;
        assert.equal(secondModel.paste(), true);
        assert.deepEqual(readPixel(secondModel, 2, 3), color);
        elements.pixelEditorImageName.value = "Second Image";
        await editor.savePixelImageEditor();
        assert.equal(storedImages.size, 2);
        assert.equal(storedImages.get("second-drawing").name,
            "Second Image");
        assert.equal(elements.imagePoolSearch.value, "");
        assert.equal(editor.imagePoolEditing.selectedId, "second-drawing");
        assert.equal(visibleImages.length, 2);
        assert.equal(elements.pixelEditorSave.disabled, false);
    });

test("keyboard clipboard survives opening different Images and new drafts",
    async () => {
        const vm = require("node:vm");
        const script = fs.readFileSync(path.join(root,
            "scripts/editor/PixelImageEditor.js"), "utf8");
        const elements = new Map();
        const getElementById = id => {
            if (!elements.has(id)) {
                elements.set(id, {});
            }
            return elements.get(id);
        };
        const dialog = getElementById("imagePixelEditorDialog");
        Object.assign(dialog, {
            open: false,
            showModal() { this.open = true; },
            close() { this.open = false; },
            querySelector() { return getElementById("pixelEditorTitle"); },
            setAttribute() {},
            removeAttribute() {},
        });
        const images = new Map([
            ["source", {
                id: "source", name: "Source", src: "source-png",
                width: 8, height: 8, mimeType: "image/png",
            }],
            ["destination", {
                id: "destination", name: "Destination",
                src: "destination-png", width: 4, height: 4,
                mimeType: "image/png",
                editLayers: [{
                    name: "Existing layer", src: "destination-layer",
                    visible: true, locked: true, opacity: 1,
                }],
            }],
        ]);
        const sourcePixels = new Uint8ClampedArray(8 * 8 * 4);
        sourcePixels.set(color, (5 * 8 + 5) * 4);
        sourcePixels.set([10, 20, 30, 128], (5 * 8 + 6) * 4);
        const destinationPixels = new Uint8ClampedArray(4 * 4 * 4);
        destinationPixels.set([1, 2, 3, 255], 0);
        let discardConfirmations = 0;
        const scope = {
            Editor: {}, PixelImageDocument,
            document: { getElementById },
            window: {
                confirm() {
                    discardConfirmations++;
                    return true;
                },
            },
        };
        vm.runInNewContext(script, scope);
        const editor = scope.Editor;
        editor.world = { getImageDefinition: id => images.get(id) };
        editor.pixelImagePixels = async src =>
            (src === "source-png" ? sourcePixels : destinationPixels).slice();
        editor.bindPixelEditor = session => {
            session.actions = { abort() {} };
        };
        editor.refreshPixelEditor = () => {};
        const shortcut = (key, useMeta = false, textInput = false) => {
            let prevented = false;
            editor.pixelEditorKeyDown(editor.pixelImageSession, {
                key, ctrlKey: !useMeta, metaKey: useMeta,
                target: { matches: () => textInput, type: "text" },
                preventDefault() { prevented = true; },
            });
            return prevented;
        };

        await editor.openPixelImageEditor("source");
        const source = editor.pixelImageSession.model;
        source.selectRectangle(5, 5, 6, 5);
        assert.equal(shortcut("c"), true);
        assert.equal(editor.pixelImageSession.dirty, false);
        editor.closePixelImageEditor();
        assert.equal(discardConfirmations, 0);
        assert.equal(editor.pixelImageSession, null);

        await editor.openPixelImageEditor("destination");
        const destination = editor.pixelImageSession.model;
        assert.notStrictEqual(destination, source);
        assert.equal(shortcut("c", false, true), false);
        assert.equal(shortcut("v", true), true);
        assert.equal(editor.pixelImageSession.dirty, true);
        assert.equal(destination.layers.length, 2);
        assert.equal(destination.layers[0].locked, true);
        assert.deepEqual(destination.layers[0].pixels, destinationPixels);
        assert.deepEqual(readPixel(destination, 2, 3), color);
        assert.deepEqual(readPixel(destination, 3, 3), [10, 20, 30, 128]);
        assert.equal(shortcut("z"), true);
        assert.equal(destination.layers.length, 1);
        assert.equal(shortcut("v"), true);
        assert.deepEqual(readPixel(destination, 2, 3), color);
        editor.closePixelImageEditor();
        assert.equal(discardConfirmations, 1);

        await editor.createBlankPoolImage();
        const draft = editor.pixelImageSession.model;
        assert.equal(shortcut("v"), true);
        assert.deepEqual(readPixel(draft, 5, 5), color);
        assert.deepEqual(readPixel(draft, 6, 5), [10, 20, 30, 128]);
        assert.deepEqual(source.activeLayer.pixels, sourcePixels);
        assert.deepEqual(readPixel(draft, 2, 3), [0, 0, 0, 0]);
        editor.closePixelImageEditor(true);
    });

test("Select moves existing pixels on drag, without changing other pixels",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        session.tool = "select";
        model.point(1, 1, [255, 0, 0, 255]);
        model.point(4, 4, [0, 0, 255, 255]);
        model.selectRectangle(1, 1, 2, 2);
        editor.pixelEditorPointerDown(session, pointer(1, 1));
        editor.pixelEditorPointerMove(session, pointer(3, 2));
        editor.pixelEditorPointerUp(session, pointer(3, 2));
        const preview = model.compositeLayers();
        const readPreview = (x, y) => Array.from(preview.slice(
            model.pixelIndex(x, y), model.pixelIndex(x, y) + 4));
        assert.deepEqual(readPreview(1, 1), [0, 0, 0, 0]);
        assert.deepEqual(readPreview(3, 2), [255, 0, 0, 255]);
        assert.deepEqual(readPreview(4, 4), [0, 0, 255, 255]);
        assert.equal(model.selection[2 * model.width + 3], 1);
        assert.equal(model.history.length, 0);
        editor.commitPixelEditorFloating(session);
        assert.equal(model.history.length, 1);
        assert.equal(model.undo(), true);
        assert.deepEqual(readPixel(model, 1, 1), [255, 0, 0, 255]);
    });

test("clicking inside a selection deselects without an undo step",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        session.tool = "select";
        model.selectRectangle(1, 1, 2, 2);
        editor.pixelEditorPointerDown(session, pointer(1, 1));
        editor.pixelEditorPointerUp(session, pointer(1, 1));
        assert.equal(model.history.length, 0);
        assert.equal(model.selection, null);
    });

test("Ctrl selection extends instead of moving an existing region",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        session.tool = "select";
        model.selectRectangle(1, 1, 2, 2);
        editor.pixelEditorPointerDown(session, pointer(1, 1, {
            ctrlKey: true,
        }));
        editor.pixelEditorPointerMove(session, pointer(4, 4));
        editor.pixelEditorPointerUp(session, pointer(4, 4));
        assert.equal(model.selection[1 * model.width + 1], 1);
        assert.equal(model.selection[4 * model.width + 4], 1);
        assert.equal(model.history.length, 0);
    });

test("outline sizes of shape tools match brush thickness", () => {
    const thin = new PixelImageDocument(12, 12);
    const thick = new PixelImageDocument(12, 12);
    thin.rectangle(3, 3, 7, 7, color, false, 1);
    thick.rectangle(3, 3, 7, 7, color, false, 3);
    assert.equal(readPixel(thin, 2, 3)[3], 0);
    assert.equal(readPixel(thick, 2, 3)[3], 255);
    assert.equal(readPixel(thick, 5, 5)[3], 0);
    const ellipse = new PixelImageDocument(12, 12);
    ellipse.ellipse(3, 3, 7, 7, color, false, 3);
    assert.equal(readPixel(ellipse, 2, 5)[3], 255);
});

test("hover outline uses the same grid footprint as the brush", () => {
    const { editor, session, pointer } = createPointerHarness();
    const cursor = { hidden: true, style: {} };
    session.dialog = { querySelector() { return cursor; } };
    session.canvas.dataset = {};
    session.zoom = 10;
    session.brushSize = 4;
    editor.pixelEditorHover(session, pointer(5, 5));
    assert.equal(cursor.hidden, false);
    assert.equal(cursor.style.left, "30px");
    assert.equal(cursor.style.top, "30px");
    assert.equal(cursor.style.width, "40px");
    assert.equal(cursor.style.height, "40px");
    session.tool = "select";
    editor.updatePixelEditorBrushCursor(session);
    assert.equal(cursor.hidden, true);
});

test("new-image dimensions apply on input without an extra button",
    () => {
        const vm = require("node:vm");
        const source = fs.readFileSync(path.join(root,
            "scripts/editor/PixelImageEditor.js"), "utf8");
        const elements = new Map();
        for (const id of ["pixelEditorWidth", "pixelEditorHeight",
            "pixelEditorStatus"]) {
            elements.set(id, {
                value: "32", validity: { valid: true },
                listeners: {}, addEventListener(type, callback) {
                    this.listeners[type] = callback;
                },
            });
        }
        const scope = {
            Editor: {}, PixelImageDocument, AbortController,
            document: { getElementById(id) { return elements.get(id); } },
            window: { addEventListener() {} },
        };
        vm.runInNewContext(source, scope);
        const editor = scope.Editor;
        editor.refreshPixelEditor = () => {};
        const dialog = {
            addEventListener() {}, querySelectorAll() { return []; },
        };
        const session = {
            isNew: true, dialog, canvas: { addEventListener() {} },
            model: new PixelImageDocument(32, 32),
        };
        editor.bindPixelEditor(session);
        const width = elements.get("pixelEditorWidth");
        width.value = "48";
        width.listeners.input();
        assert.equal(session.model.width, 48);
        assert.equal(session.model.history.length, 1);
        const height = elements.get("pixelEditorHeight");
        height.value = "64";
        height.listeners.input();
        assert.equal(session.model.height, 64);
        width.value = "";
        width.listeners.input();
        assert.equal(session.model.width, 48);
        assert.equal(session.model.undo(), true);
        assert.deepEqual([session.model.width, session.model.height],
            [48, 32]);
        session.actions.abort();
    });


test("Undo restores the brush Shift-click anchor, including after redo",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        const click = (x, y, shiftKey = false) => {
            editor.pixelEditorPointerDown(session, pointer(x, y,
                { shiftKey }));
            editor.pixelEditorPointerUp(session, pointer(x, y,
                { shiftKey }));
        };
        click(1, 1);
        click(6, 1, true);
        assert.equal(JSON.stringify(model.strokeAnchor),
            JSON.stringify({ x: 6, y: 1, tool: "brush" }));
        assert.equal(model.undo(), true);
        assert.equal(JSON.stringify(model.strokeAnchor),
            JSON.stringify({ x: 1, y: 1, tool: "brush" }));
        click(3, 3, true);
        assert.equal(readPixel(model, 4, 1)[3], 0);
        assert.equal(readPixel(model, 2, 2)[3], 255);
    });

test("soft brush obeys force and hardness and hard circle has clean edges",
    () => {
        const model = new PixelImageDocument(17, 17);
        model.brush(8, 8, [200, 0, 0, 255], 9, 0, 0.5);
        assert.ok(readPixel(model, 8, 8)[3] > 0);
        assert.ok(readPixel(model, 8, 8)[3] < 255);
        assert.ok(readPixel(model, 11, 8)[3] <
            readPixel(model, 8, 8)[3]);
        const eraser = new PixelImageDocument(17, 17);
        eraser.rectangle(0, 0, 16, 16, color, true);
        eraser.brush(8, 8, [0, 0, 0, 255], 7, 1, 1, true, "circle");
        assert.equal(readPixel(eraser, 8, 8)[3], 0);
        assert.equal(readPixel(eraser, 8, 5)[3], 0);
        assert.equal(readPixel(eraser, 5, 5)[3], 255);
    });

test("lasso polygon creates an irregular mask and honors additive mode",
    () => {
        const model = new PixelImageDocument(12, 12);
        model.selectPolygon([
            { x: 1, y: 1 }, { x: 8, y: 1 },
            { x: 1, y: 8 },
        ]);
        assert.equal(model.selection[2 * 12 + 2], 1);
        assert.equal(model.selection[9 * 12 + 9], 0);
        model.selectPolygon([
            { x: 8, y: 8 }, { x: 11, y: 8 },
            { x: 8, y: 11 },
        ], "add");
        assert.equal(model.selection[2 * 12 + 2], 1);
        assert.equal(model.selection[9 * 12 + 9], 1);
    });

test("floating arrow nudges are reversible without erasing underneath",
    () => {
        const model = new PixelImageDocument(9, 9);
        model.point(3, 3, color);
        model.point(3, 5, [40, 80, 150, 255]);
        const untouched = model.activeLayer.pixels.slice();
        model.selectRectangle(3, 3, 3, 3);
        assert.equal(model.beginFloating(), true);
        const initial = { x: model.floating.x, y: model.floating.y };
        model.positionFloating(3, 4);
        model.positionFloating(3, 5);
        model.positionFloating(3, 4);
        model.positionFloating(initial.x, initial.y);
        model.commitFloating();
        assert.deepEqual(model.activeLayer.pixels, untouched);
    });

test("selection scaling, rotation and flipping preserve other pixels",
    () => {
        const model = new PixelImageDocument(12, 12);
        model.point(1, 1, [255, 0, 0, 255]);
        model.point(2, 1, [0, 0, 255, 255]);
        model.point(8, 8, [0, 255, 0, 255]);
        model.selectRectangle(1, 1, 2, 1);
        model.beginFloating();
        model.scaleFloating(3, 3, 4, 2);
        model.rotateFloating(true);
        model.flipFloating(true);
        model.commitFloating();
        assert.deepEqual(readPixel(model, 8, 8),
            [0, 255, 0, 255]);
        assert.equal(readPixel(model, 1, 1)[3], 0);
        assert.equal(model.selection.reduce((sum, value) => sum + value),
            8);
    });

test("Delete clears only selected pixels of the active layer", () => {
    const model = new PixelImageDocument(8, 8);
    model.point(1, 1, color);
    model.point(4, 4, color);
    const lower = model.activeLayer;
    const top = model.addLayer("Details");
    model.point(1, 1, color);
    model.point(4, 4, color);
    model.selectRectangle(1, 1, 1, 1);
    model.change(() => model.deleteSelection());
    assert.equal(readPixel(model, 1, 1, top)[3], 0);
    assert.equal(readPixel(model, 4, 4, top)[3], 255);
    assert.equal(readPixel(model, 1, 1, lower)[3], 255);
    model.undo();
    assert.equal(readPixel(model, 1, 1)[3], 255);
});

test("drag-reordering layers and flattening preserve expected names",
    () => {
        const model = new PixelImageDocument(3, 3);
        const first = model.layers[0];
        const second = model.addLayer("Face");
        const third = model.addLayer("Hat");
        assert.equal(model.reorderLayer(first.id, third.id), true);
        assert.deepEqual(model.layers.map(layer => layer.name),
            ["Face", "Hat", "New layer"]);
        model.flatten();
        assert.equal(model.layers[0].name, "New layer");
        const next = model.addLayer("Eyes");
        model.mergeDown();
        assert.equal(model.layers[0].name, "New layer");
        assert.equal(model.activeLayerId, model.layers[0].id);
    });

test("Stage 9B controls and wider toolbar are present", () => {
    const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
    for (const id of ["pixelEditorBackgroundColor", "pixelEditorSwapColors",
        "pixelEditorHardness", "pixelEditorForce", "pixelEditorEraserShape",
        "pixelEditorSelectionBounds", "pixelEditorTransformActions"]) {
        assert.ok(html.includes(`id="${id}"`));
    }
    for (const tool of ["lasso", "brush"]) {
        assert.ok(html.includes(`data-pixel-tool="${tool}"`));
    }
    const css = fs.readFileSync(path.join(root,
        "assets/editor/interface.css"), "utf8");
    assert.match(css, /grid-template-columns: 140px minmax\(0, 1fr\) 215px/);
});


test("right-click painting uses the background instead of foreground",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        const right = pointer(2, 3, { button: 2 });
        editor.pixelEditorPointerDown(session, right);
        editor.pixelEditorPointerUp(session, right);
        assert.deepEqual(readPixel(model, 2, 3), [16, 48, 240, 255]);
        assert.equal(model.strokeAnchor.x, 2);
    });

test("even-size circular eraser uses a symmetric hard-edged footprint",
    () => {
        const model = new PixelImageDocument(9, 9);
        model.rectangle(0, 0, 8, 8, color, true);
        model.brush(4, 4, [0, 0, 0, 255], 2, 1, 1, true, "circle");
        for (const [x, y] of [[3, 3], [4, 3], [3, 4], [4, 4]]) {
            assert.equal(readPixel(model, x, y)[3], 0);
        }
        assert.equal(readPixel(model, 2, 2)[3], 255);
    });

test("single Select click clears a selection without selecting one pixel",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        session.tool = "select";
        model.selectRectangle(2, 2, 5, 5);
        editor.pixelEditorPointerDown(session, pointer(0, 0));
        editor.pixelEditorPointerUp(session, pointer(0, 0));
        assert.equal(model.selection, null);
        assert.equal(model.history.length, 0);
    });

test("selection dragged from outside canvas clips to its visible corner",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        session.tool = "select";
        editor.pixelEditorPointerDown(session, pointer(-4, -3));
        editor.pixelEditorPointerMove(session, pointer(2, 3));
        editor.pixelEditorPointerUp(session, pointer(2, 3));
        assert.deepEqual(model.selectedBounds(), {
            x: 0, y: 0, width: 3, height: 4,
        });
    });

test("soft Brush beginning outside canvas paints only overlapping pixels",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        session.tool = "brush";
        session.brushSize = 6;
        session.hardness = 0;
        editor.pixelEditorPointerDown(session, pointer(-1, 3));
        editor.pixelEditorPointerUp(session, pointer(-1, 3));
        assert.ok(readPixel(model, 0, 3)[3] > 0);
        assert.equal(readPixel(model, 4, 3)[3], 0);
    });

test("lasso polygon can begin and close outside the canvas",
    () => {
        const { editor, session, model, pointer } = createPointerHarness();
        session.tool = "lasso";
        editor.pixelEditorPointerDown(session, pointer(-3, -3));
        editor.pixelEditorPointerMove(session, pointer(4, -3));
        editor.pixelEditorPointerMove(session, pointer(4, 4));
        editor.pixelEditorPointerMove(session, pointer(-3, 4));
        editor.pixelEditorPointerUp(session, pointer(-3, 4));
        assert.equal(model.selection[0], 1);
        assert.equal(model.selection[7 * model.width + 7], 0);
    });

test("Image editor layout keeps palette compact and layer buttons fixed",
    () => {
        const html = fs.readFileSync(path.join(root, "editor.html"),
            "utf8");
        const css = fs.readFileSync(path.join(root,
            "assets/editor/interface.css"), "utf8");
        assert.match(html, /pixel-editor-color-stack/);
        assert.match(html, /pixelEditorCoordinates/);
        assert.match(html, /pixel-editor-layer-action-row/);
        const options = html.indexOf('class="pixel-editor-options"');
        const transform = html.indexOf('id="pixelEditorTransformActions"');
        const viewport = html.indexOf('class="pixel-editor-viewport"');
        assert.ok(options < transform && transform < viewport);
        assert.match(css, /pixel-editor-layers\s*\{[^}]*overflow-y:\s*auto/s);
        assert.match(css, /pixel-editor-stage\s*\{\s*overflow:\s*visible/s);
    });

test("RGBA brush paint mixes with the existing pixel instead of erasing", () => {
    const model = new PixelImageDocument(4, 4);
    model.point(1, 1, [255, 0, 0, 255]);
    model.brush(1, 1, [0, 0, 255, 128], 1, 1, 1);
    assert.deepEqual(readPixel(model, 1, 1), [127, 0, 128, 255]);
    model.brush(1, 1, [0, 255, 0, 0], 1, 1, 1);
    assert.deepEqual(readPixel(model, 1, 1), [127, 0, 128, 255]);
    model.point(2, 2, [10, 20, 30, 96]);
    assert.deepEqual(readPixel(model, 2, 2), [10, 20, 30, 96]);
});

test("semi-transparent Paint Bucket fills without destroying alpha", () => {
    const model = new PixelImageDocument(3, 3);
    model.rectangle(0, 0, 2, 2, [255, 0, 0, 255], true);
    model.fill(1, 1, [0, 0, 255, 128]);
    assert.deepEqual(readPixel(model, 1, 1), [127, 0, 128, 255]);
    assert.deepEqual(readPixel(model, 0, 0), [127, 0, 128, 255]);
});

test("Eraser force and hardness remove alpha without painting color", () => {
    const model = new PixelImageDocument(15, 15);
    model.rectangle(0, 0, 14, 14, [130, 70, 40, 255], true);
    model.brush(7, 7, [0, 0, 0, 0], 9, 0, 0.5, true,
        "square");
    const center = readPixel(model, 7, 7);
    assert.equal(center[3], 128);
    assert.deepEqual(center.slice(0, 3), [130, 70, 40]);
    assert.ok(readPixel(model, 4, 7)[3] > center[3]);
    assert.equal(readPixel(model, 2, 2)[3], 255);
});

test("45-degree line lock and square shape lock retain their anchor", () => {
    const { editor } = createPointerHarness();
    const anchor = { x: 3, y: 3 };
    const diagonal = editor.pixelEditorSnap45(anchor, { x: 10, y: 8 });
    assert.equal(diagonal.x - anchor.x, diagonal.y - anchor.y);
    assert.equal(JSON.stringify(editor.pixelEditorSnap45(anchor,
        { x: 12, y: 4 })), JSON.stringify({ x: 12, y: 3 }));
    assert.equal(JSON.stringify(editor.pixelEditorSquareEndpoint(anchor,
        { x: 8, y: 5 })), JSON.stringify({ x: 8, y: 8 }));
    assert.equal(JSON.stringify(editor.pixelEditorSquareEndpoint(anchor,
        { x: 1, y: 8 })), JSON.stringify({ x: -2, y: 8 }));
});

test("a single semi-transparent pointer click paints only one dab", () => {
    const { editor, session, model, pointer } = createPointerHarness();
    session.foregroundAlpha = 100;
    editor.pixelEditorPointerDown(session, pointer(2, 3));
    editor.pixelEditorPointerUp(session, pointer(2, 3));
    assert.equal(readPixel(model, 2, 3)[3], 100);
});

test("eyedropper previews RGBA while dragging and commits on release", () => {
    const vm = require("node:vm");
    const source = fs.readFileSync(path.join(root,
        "scripts/editor/PixelImageEditor.js"), "utf8");
    const elements = {
        pixelEditorColor: { value: "#000000" },
        pixelEditorForegroundAlpha: { value: "255" },
    };
    const scope = {
        Editor: {}, PixelImageDocument,
        document: {
            getElementById(id) {
                return elements[id] ?? null;
            },
        },
    };
    vm.runInNewContext(source, scope);
    const model = new PixelImageDocument(4, 4);
    model.point(1, 1, [10, 20, 30, 85]);
    const session = {
        model, gesture: { button: 0 },
        color: "#ffffff", foregroundAlpha: 255,
    };
    scope.Editor.samplePixelEditorColor(session, { x: 1, y: 1 });
    assert.equal(session.foregroundAlpha, 255);
    assert.equal(session.colorPreview.alpha, 85);
    scope.Editor.samplePixelEditorColor(session,
        { x: 1, y: 1 }, true);
    assert.equal(session.color, "#0a141e");
    assert.equal(session.foregroundAlpha, 85);
});

test("Lasso draws the active gesture path before pointer release", () => {
    const vm = require("node:vm");
    const source = fs.readFileSync(path.join(root,
        "scripts/editor/PixelImageEditor.js"), "utf8");
    const lines = [];
    const drawContext = {
        putImageData() {}, clearRect() {}, fillRect() {},
        save() {}, restore() {}, beginPath() {}, stroke() {},
        setLineDash() {},
        moveTo(x, y) { lines.push(["move", x, y]); },
        lineTo(x, y) { lines.push(["line", x, y]); },
    };
    const stage = { style: {} };
    const canvas = {
        width: 4, height: 4, style: {},
        getContext() { return drawContext; },
        closest() { return stage; },
    };
    const overlay = {
        width: 4, height: 4, style: {},
        getContext() { return drawContext; },
    };
    const grid = { hidden: false, style: {} };
    const zoom = { textContent: "" };
    const scope = {
        Editor: {}, PixelImageDocument,
        ImageData: class {
            constructor(pixels, width, height) {
                Object.assign(this, { pixels, width, height });
            }
        },
        document: {
            getElementById(id) {
                return {
                    pixelEditorPixelGrid: grid,
                    pixelEditorGrid: { checked: false },
                    pixelEditorZoomValue: zoom,
                }[id] ?? null;
            },
        },
    };
    vm.runInNewContext(source, scope);
    scope.Editor.updatePixelEditorSelectionHandles = () => {};
    scope.Editor.updatePixelEditorCoordinates = () => {};
    scope.Editor.updatePixelEditorBrushCursor = () => {};
    const session = {
        model: new PixelImageDocument(4, 4),
        canvas, overlay, zoom: 8, tool: "lasso",
        lassoPoints: [],
        gesture: {
            tool: "lasso", points: [
                { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 },
            ],
        },
    };
    scope.Editor.renderPixelImageEditor(session);
    assert.ok(lines.some(entry => entry[0] === "line" &&
        entry[1] === 1.5 && entry[2] === 2.5));
});

test("the Image Editor uses opacity channels without transparent toggles",
    () => {
        const html = fs.readFileSync(path.join(root, "editor.html"),
            "utf8");
        for (const id of ["pixelEditorForegroundAlpha",
            "pixelEditorBackgroundAlpha"]) {
            assert.ok(html.includes(`id="${id}"`));
        }
        assert.doesNotMatch(html, /id="pixelEditorTransparent"/);
        assert.doesNotMatch(html,
            /id="pixelEditorBackgroundTransparent"/);
        assert.doesNotMatch(html, /data-pixel-tool="pencil"/);
        assert.doesNotMatch(html, /data-pixel-tool="line"/);
    });

test("Ctrl+Shift-click Brush paints a snapped 45-degree stroke", () => {
    const { editor, session, model, pointer } = createPointerHarness();
    const origin = pointer(1, 1);
    const target = pointer(6, 4, { shiftKey: true, ctrlKey: true });
    editor.pixelEditorPointerDown(session, origin);
    editor.pixelEditorPointerUp(session, origin);
    editor.pixelEditorPointerDown(session, target);
    editor.pixelEditorPointerUp(session, target);
    assert.equal(readPixel(model, 5, 5)[3], 255);
    assert.equal(readPixel(model, 6, 4)[3], 0);
    assert.equal(model.strokeAnchor.x, 5);
    assert.equal(model.strokeAnchor.y, 5);
});

test("Shift rectangle preview becomes square and unlocks on release",
    () => {
        const vm = require("node:vm");
        const source = fs.readFileSync(path.join(root,
            "scripts/editor/PixelImageEditor.js"), "utf8");
        const scope = {
            Editor: {}, PixelImageDocument,
            document: {
                getElementById(id) {
                    if (id === "pixelEditorFilled") {
                        return { checked: true };
                    }
                    return null;
                },
            },
        };
        vm.runInNewContext(source, scope);
        scope.Editor.renderPixelImageEditor = () => {};
        const model = new PixelImageDocument(14, 14);
        const session = {
            model, brushSize: 1,
            gesture: {
                tool: "rectangle", point: { x: 1, y: 1 },
                color: [0, 120, 200, 255],
                before: model.beginChange(),
            },
        };
        scope.Editor.pixelEditorPaintMove(session,
            { x: 6, y: 3 }, { shiftKey: true });
        assert.equal(readPixel(model, 6, 6)[3], 255);
        scope.Editor.pixelEditorPaintMove(session,
            { x: 6, y: 3 }, { shiftKey: false });
        assert.equal(readPixel(model, 6, 6)[3], 0);
        assert.equal(readPixel(model, 6, 3)[3], 255);
    });
