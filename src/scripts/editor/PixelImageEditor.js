"use strict";

/** Layered editor using the World Image's flattened PNG as runtime output. */
Object.assign(Editor, {
    pixelImageSession: null,
    // Keep copied pixels available after an Image editing session closes.
    pixelImageClipboard: { content: null },

    async createBlankPoolImage() {
        // Keep new artwork in an unsaved session until Save Image is clicked.
        await this.openPixelImageEditor(null);
    },

    pixelCanvasBlob(canvas) {
        return new Promise((resolve, reject) => {
            canvas.toBlob(blob => {
                if (blob) {
                    resolve(blob);
                } else {
                    reject(new Error("Could not encode PNG artwork."));
                }
            }, "image/png");
        });
    },

    async pixelImagePixels(src, width, height) {
        const image = new Image();
        await new Promise((resolve, reject) => {
            image.onload = resolve;
            image.onerror = () => reject(new Error(
                "Could not decode the source Image or layer PNG."));
            image.src = src;
        });
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d", {
            willReadFrequently: true,
        });
        context.clearRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, height);
        return context.getImageData(0, 0, width, height).data;
    },

    async loadPixelImageDocument(image) {
        const documentModel = new PixelImageDocument(
            image.width, image.height, null, this.pixelImageClipboard);
        if (image.editLayers?.length) {
            documentModel.layers = [];
            for (const entry of image.editLayers) {
                const pixels = await this.pixelImagePixels(
                    entry.src, image.width, image.height);
                const layer = documentModel.createLayer(entry.name, pixels);
                layer.visible = entry.visible;
                layer.locked = entry.locked;
                layer.opacity = entry.opacity;
                documentModel.layers.push(layer);
            }
        } else {
            documentModel.layers[0].pixels =
                await this.pixelImagePixels(image.src, image.width,
                    image.height);
        }
        documentModel.activeLayerId = documentModel.layers.at(-1).id;
        return documentModel;
    },

    async openPixelImageEditor(imageId) {
        if (this.pixelImageSession) {
            return;
        }
        const creating = imageId === null;
        const image = creating ? null :
            this.world.getImageDefinition(imageId);
        if (!creating && !image) {
            return;
        }
        if (image && ["image/gif", "image/apng"].includes(image.mimeType)) {
            this.setImagePoolStatus("Animated Images are not supported " +
                "by the pixel editor yet. The source was not changed.");
            return;
        }
        const dialog = document.getElementById("imagePixelEditorDialog");
        const status = document.getElementById("pixelEditorStatus");
        // A prior Save must not leave the next editing session disabled.
        document.getElementById("pixelEditorSave").disabled = false;
        try {
            status.textContent = "Loading artwork…";
            dialog.showModal();
            const model = creating ? new PixelImageDocument(
                32, 32, null, this.pixelImageClipboard) :
                await this.loadPixelImageDocument(image);
            const canvas = document.getElementById("pixelEditorCanvas");
            canvas.width = model.width;
            canvas.height = model.height;
            const overlay = document.getElementById("pixelEditorOverlay");
            overlay.width = model.width;
            overlay.height = model.height;
            const session = {
                imageId, model, dialog, canvas, overlay,
                isNew: creating,
                tool: "select", color: "#292929",
                backgroundColor: "#ffffff", foregroundAlpha: 255,
                backgroundAlpha: 255,
                brushSize: 1, hardness: 0.7, force: 1,
                eraserShape: "square", shiftDown: false,
                lassoPoints: [], floatingBefore: null,
                zoom: Math.min(16, Math.max(1,
                    Math.floor(520 / Math.max(model.width, model.height)))),
                lastPoint: null, gesture: null, dirty: false,
                saving: false, spaceDown: false, hoverPoint: null,
            };
            this.pixelImageSession = session;
            const title = dialog.querySelector(".pixel-editor-title");
            title.hidden = creating;
            title.textContent = creating ? "New Image" :
                `Edit Image: ${image.name}`;
            if (creating) {
                dialog.setAttribute("aria-label", "New Image");
                dialog.removeAttribute("aria-labelledby");
            } else {
                dialog.removeAttribute("aria-label");
                dialog.setAttribute("aria-labelledby", "pixelEditorTitle");
            }
            const nameLabel = document.getElementById(
                "pixelEditorImageNameLabel");
            const nameInput = document.getElementById(
                "pixelEditorImageName");
            nameLabel.hidden = !creating;
            nameInput.value = creating ? "Untitled Image" : image.name;
            document.getElementById("pixelEditorCanvasDimensions").hidden =
                !creating;
            this.bindPixelEditor(session);
            this.refreshPixelEditor(session);
            status.textContent = "";
        } catch (error) {
            dialog.close();
            this.pixelImageSession = null;
            this.setImagePoolStatus(`Image editor: ${error.message}`);
        }
    },

    bindPixelEditor(session) {
        const dialog = session.dialog;
        const byId = id => document.getElementById(id);
        const actions = session.actions = new AbortController();
        const options = { signal: actions.signal };
        const listen = (element, event, handler, overrides = {}) =>
            element?.addEventListener?.(event, handler,
                { ...options, ...overrides });
        listen(byId("pixelEditorCancel"), "click", () =>
            this.closePixelImageEditor());
        listen(byId("pixelEditorSave"), "click", () =>
            this.savePixelImageEditor());
        listen(dialog, "cancel", event => {
            event.preventDefault();
            this.closePixelImageEditor();
        });
        listen(dialog, "close", () => {
            if (this.pixelImageSession === session) {
                this.closePixelImageEditor(true);
            }
        });
        for (const button of dialog.querySelectorAll("[data-pixel-tool]")) {
            listen(button, "click", () => {
                this.commitPixelEditorFloating(session);
                session.lassoPoints = [];
                session.tool = button.dataset.pixelTool;
                this.refreshPixelEditor(session);
            });
        }
        listen(byId("pixelEditorColor"), "input", event => {
            session.color = event.target.value;
            this.updatePixelEditorSwatches(session);
        });
        listen(byId("pixelEditorBackgroundColor"), "input", event => {
            session.backgroundColor = event.target.value;
            this.updatePixelEditorSwatches(session);
        });
        for (const [inputId, property] of [
            ["pixelEditorForegroundAlpha", "foregroundAlpha"],
            ["pixelEditorBackgroundAlpha", "backgroundAlpha"],
        ]) {
            listen(byId(inputId), "input", event => {
                session[property] = Math.max(0, Math.min(255,
                    Number(event.target.value)));
                this.updatePixelEditorSwatches(session);
            });
        }
        listen(byId("pixelEditorSwapColors"), "click", () =>
            this.swapPixelEditorColors(session));
        const opacityMenu = dialog.querySelector?.(
            ".pixel-editor-alpha-menu");
        listen(document, "pointerdown", event => {
            if (opacityMenu?.open && !opacityMenu.contains(event.target)) {
                opacityMenu.open = false;
            }
        });
        listen(byId("pixelEditorHardness"), "input", event => {
            session.hardness = Number(event.target.value) / 100;
            this.updatePixelEditorBrushCursor(session);
        });
        listen(byId("pixelEditorForce"), "input", event => {
            session.force = Number(event.target.value) / 100;
            this.updatePixelEditorBrushCursor(session);
        });
        listen(byId("pixelEditorEraserShape"), "change", event => {
            session.eraserShape = event.target.value;
            this.updatePixelEditorBrushCursor(session);
        });
        for (const button of dialog.querySelectorAll(
            "[data-pixel-transform]")) {
            listen(button, "click", () =>
                this.pixelEditorTransformSelection(session,
                    button.dataset.pixelTransform));
        }
        listen(byId("pixelEditorBrushSize"), "change", event => {
            session.brushSize = Math.max(1, Math.min(32,
                Number(event.target.value) || 1));
            event.target.value = String(session.brushSize);
            this.updatePixelEditorBrushCursor(session);
        });
        listen(byId("pixelEditorGrid"), "change", () =>
            this.renderPixelImageEditor(session));
        listen(byId("pixelEditorFilled"), "change", () =>
            this.updatePixelEditorBrushCursor(session));
        const resizeDraft = () => {
            if (!session.isNew) {
                return;
            }
            const widthInput = byId("pixelEditorWidth");
            const heightInput = byId("pixelEditorHeight");
            const width = Number(widthInput.value);
            const height = Number(heightInput.value);
            // Keep incomplete input editable; apply each valid size immediately.
            if (!widthInput.value || !heightInput.value ||
                !widthInput.validity.valid ||
                !heightInput.validity.valid) {
                return;
            }
            try {
                PixelImageDocument.validateSize(width, height);
                if (width === session.model.width &&
                    height === session.model.height) {
                    return;
                }
                session.model.change(() =>
                    session.model.resizeCanvas(width, height));
                session.dirty = true;
                this.refreshPixelEditor(session);
                byId("pixelEditorStatus").textContent =
                    `Canvas resized to ${width} × ${height} pixels. ` +
                    "Undo restores the previous size.";
            } catch (error) {
                byId("pixelEditorStatus").textContent = error.message;
            }
        };
        for (const id of ["pixelEditorWidth", "pixelEditorHeight"]) {
            listen(byId(id), "input", resizeDraft);
            listen(byId(id), "change", resizeDraft);
        }
        listen(byId("pixelEditorZoomIn"), "click", () =>
            this.zoomPixelImageEditor(session, 2));
        listen(byId("pixelEditorZoomOut"), "click", () =>
            this.zoomPixelImageEditor(session, 0.5));
        listen(byId("pixelEditorZoomFit"), "click", () => {
            session.zoom = Math.max(0.125, Math.min(16, Math.floor(
                520 / Math.max(session.model.width, session.model.height))));
            this.renderPixelImageEditor(session);
        });
        for (const [id, operation] of [
            ["pixelEditorUndo", () => session.model.undo()],
            ["pixelEditorRedo", () => session.model.redo()],
            ["pixelEditorAddLayer", () => session.model.addLayer()],
            ["pixelEditorDuplicateLayer", () =>
                session.model.duplicateLayer()],
            ["pixelEditorDeleteLayer", () => session.model.removeLayer()],
            ["pixelEditorLayerUp", () => session.model.moveLayer(1)],
            ["pixelEditorLayerDown", () => session.model.moveLayer(-1)],
            ["pixelEditorMergeDown", () => session.model.mergeDown()],
            ["pixelEditorFlatten", () => session.model.flatten()],
        ]) {
            listen(byId(id), "click", () => {
                if (id === "pixelEditorUndo" || id === "pixelEditorRedo") {
                    this.commitPixelEditorFloating(session);
                    if (operation()) {
                        session.dirty = true;
                    }
                } else {
                    this.commitPixelEditorFloating(session);
                    const before = session.model.beginChange();
                    try {
                        const result = operation();
                        if (result !== false) {
                            session.model.finishChange(before);
                            session.dirty = true;
                        }
                    } catch (error) {
                        document.getElementById("pixelEditorStatus")
                            .textContent = error.message;
                    }
                }
                this.refreshPixelEditor(session);
            });
        }
        const viewport = session.canvas.closest?.(
            ".pixel-editor-viewport") ?? session.canvas;
        listen(viewport, "pointerenter", event =>
            this.pixelEditorHover(session, event));
        listen(viewport, "pointerleave", () => {
            if (!session.gesture) {
                session.hoverPoint = null;
                this.updatePixelEditorBrushCursor(session);
                this.updatePixelEditorCoordinates(session);
            }
        });
        listen(viewport, "pointerdown", event => {
            if (event.target?.closest?.("[data-selection-handle]")) {
                return;
            }
            this.pixelEditorPointerDown(session, event);
        });
        listen(viewport, "pointermove", event =>
            this.pixelEditorPointerMove(session, event));
        listen(viewport, "pointerup", event =>
            this.pixelEditorPointerUp(session, event));
        listen(viewport, "pointercancel", event =>
            this.pixelEditorPointerUp(session, event));
        listen(viewport, "dblclick", event => {
            if (session.tool === "lasso") {
                event.preventDefault();
                this.finishPixelEditorLasso(session);
            }
        });
        const handles = byId("pixelEditorSelectionBounds");
        listen(handles, "pointerdown", event => {
            const handle = event.target.closest?.(
                "[data-selection-handle]");
            if (handle) {
                event.stopPropagation();
                this.pixelEditorPointerDown(session, event,
                    handle.dataset.selectionHandle);
            }
        });
        listen(viewport, "contextmenu", event =>
            event.preventDefault());
        listen(dialog, "keydown", event =>
            this.pixelEditorKeyDown(session, event));
        listen(dialog, "keyup", event => {
            if (event.code === "Space") {
                session.spaceDown = false;
                this.updatePixelEditorBrushCursor(session);
            }
            if (event.key === "Shift" || event.key === "Control") {
                session.shiftDown = event.shiftKey;
                session.ctrlDown = event.ctrlKey;
                if (session.gesture &&
                    ["rectangle", "ellipse"].includes(
                        session.gesture.tool)) {
                    this.pixelEditorPaintMove(session,
                        session.gesture.current, event);
                } else {
                    this.renderPixelImageEditor(session);
                }
            }
        });
        listen(dialog, "wheel", event => {
            if (!event.ctrlKey && !event.metaKey ||
                !session.canvas.parentElement.contains(event.target)) {
                return;
            }
            event.preventDefault();
            this.zoomPixelImageEditor(session, event.deltaY < 0 ? 2 : 0.5);
        }, { ...options, passive: false });
        // Browser visibility changes must not leave the pan key latched.
        listen(window, "blur", () => {
            session.spaceDown = false;
            session.shiftDown = false;
            session.ctrlDown = false;
            session.hoverPoint = null;
            this.updatePixelEditorBrushCursor(session);
        });
    },

    pixelEditorRGBA(color, alpha = 255) {
        const value = color.replace("#", "");
        return [0, 2, 4].map(offset =>
            Number.parseInt(value.slice(offset, offset + 2), 16))
            .concat(alpha);
    },

    swapPixelEditorColors(session) {
        [session.color, session.backgroundColor] = [
            session.backgroundColor, session.color,
        ];
        [session.foregroundAlpha, session.backgroundAlpha] = [
            session.backgroundAlpha, session.foregroundAlpha,
        ];
        this.refreshPixelEditor(session);
    },

    pixelEditorPaintColor(session, button = 0) {
        const secondary = button === 2;
        return this.pixelEditorRGBA(
            secondary ? session.backgroundColor : session.color,
            secondary ? session.backgroundAlpha ?? 255 :
                session.foregroundAlpha ?? 255);
    },

    /** Snap an endpoint to a horizontal, vertical or 45-degree ray. */
    pixelEditorSnap45(anchor, target) {
        const dx = target.x - anchor.x;
        const dy = target.y - anchor.y;
        if (!dx && !dy) {
            return { ...target };
        }
        const angle = Math.atan2(dy, dx);
        const snapped = Math.round(angle / (Math.PI / 4)) * Math.PI / 4;
        const radius = dx * Math.cos(snapped) +
            dy * Math.sin(snapped);
        return {
            x: anchor.x + Math.round(radius * Math.cos(snapped)),
            y: anchor.y + Math.round(radius * Math.sin(snapped)),
        };
    },

    /** Keep Shift-dragged rectangles and ellipses square in every quadrant. */
    pixelEditorSquareEndpoint(anchor, target) {
        const dx = target.x - anchor.x;
        const dy = target.y - anchor.y;
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        return {
            x: anchor.x + (Math.sign(dx) || 1) * distance,
            y: anchor.y + (Math.sign(dy) || 1) * distance,
        };
    },

    commitPixelEditorFloating(session) {
        if (!session.model.floating) {
            return false;
        }
        session.model.commitFloating();
        if (session.floatingBefore) {
            const previous = session.floatingBefore;
            const current = session.model.capture();
            const previousLayer = previous.layers.find(layer =>
                layer.id === previous.activeLayerId);
            const nextLayer = current.layers.find(layer =>
                layer.id === current.activeLayerId);
            const changed = previousLayer && nextLayer &&
                previousLayer.pixels.some((value, i) =>
                    value !== nextLayer.pixels[i]);
            if (changed) {
                session.model.finishChange(previous);
                session.dirty = true;
            }
            session.floatingBefore = null;
        }
        return true;
    },

    beginPixelEditorFloating(session) {
        if (!session.model.floating) {
            session.floatingBefore = session.model.beginChange();
        }
        return session.model.beginFloating();
    },

    pixelEditorPosition(session, event) {
        const bounds = session.canvas.getBoundingClientRect();
        const width = bounds.width || session.model.width * session.zoom;
        const height = bounds.height || session.model.height * session.zoom;
        return {
            x: Math.floor((event.clientX - bounds.left) /
                width * session.model.width),
            y: Math.floor((event.clientY - bounds.top) /
                height * session.model.height),
        };
    },

    pixelEditorHover(session, event) {
        const bounds = session.canvas.getBoundingClientRect();
        const right = bounds.right ?? bounds.left + bounds.width;
        const bottom = bounds.bottom ?? bounds.top + bounds.height;
        const insideCanvas = event.clientX >= bounds.left &&
            event.clientX < right && event.clientY >= bounds.top &&
            event.clientY < bottom;
        const viewport = session.canvas.closest?.(
            ".pixel-editor-viewport") ?? session.canvas;
        const editingBounds = viewport.getBoundingClientRect();
        const withinEditor = event.clientX >= editingBounds.left &&
            event.clientX < (editingBounds.right ??
                editingBounds.left + editingBounds.width) &&
            event.clientY >= editingBounds.top &&
            event.clientY < (editingBounds.bottom ??
                editingBounds.top + editingBounds.height);
        session.hoverPoint = withinEditor || session.gesture ?
            this.pixelEditorPosition(session, event) : null;
        session.hoverInsideCanvas = insideCanvas;
        this.updatePixelEditorBrushCursor(session);
        this.updatePixelEditorCoordinates(session);
        const showLinePreview = session.shiftDown &&
            session.model.strokeAnchor &&
            ["brush", "eraser"].includes(session.tool);
        if (showLinePreview && !session.gesture) {
            this.renderPixelImageEditor(session);
        }
    },

    updatePixelEditorCoordinates(session) {
        const output = session.dialog?.querySelector?.(
            "#pixelEditorCoordinates") ??
            (typeof document !== "undefined" ?
                document.getElementById("pixelEditorCoordinates") : null);
        if (!output) {
            return;
        }
        const point = session.hoverPoint;
        const location = point && session.hoverInsideCanvas ?
            `(${point.x}, ${point.y})` : "";
        const selection = session.model.selection;
        const bounds = selection ? session.model.selectedBounds() : null;
        const size = bounds && bounds.width > 0 && bounds.height > 0 ?
            `${bounds.width}×${bounds.height}` : "";
        output.textContent = [location, size].filter(Boolean).join(" · ");
    },

    updatePixelEditorSwatches(session) {
        const dialog = session.dialog;
        if (!dialog?.querySelector) {
            return;
        }
        const sample = session.colorPreview;
        const secondary = session.gesture?.button === 2;
        for (const [kind, color, alpha] of [
            ["foreground", secondary ? session.color :
                sample?.color ?? session.color,
                !secondary && sample ? sample.alpha :
                    session.foregroundAlpha ?? 255],
            ["background", secondary ?
                sample?.color ?? session.backgroundColor :
                session.backgroundColor,
                secondary && sample ? sample.alpha :
                    session.backgroundAlpha ?? 255],
        ]) {
            const swatch = dialog.querySelector(
                `.pixel-editor-swatch-${kind}`);
            if (!swatch) {
                continue;
            }
            const rgb = this.pixelEditorRGBA(color, alpha);
            const tint = `rgba(${rgb.slice(0, 3).join(",")},` +
                `${rgb[3] / 255})`;
            swatch.style.backgroundColor = "";
            swatch.style.backgroundImage =
                `linear-gradient(${tint}, ${tint}), ` +
                "conic-gradient(#b7bbc0 25%, white 0 50%, " +
                "#b7bbc0 0 75%, white 0)";
            const foreground = kind === "foreground";
            const currentAlpha = sample &&
                (foreground !== secondary) ? sample.alpha :
                foreground ? session.foregroundAlpha :
                    session.backgroundAlpha;
            const input = dialog.querySelector(foreground ?
                "#pixelEditorForegroundAlpha" :
                "#pixelEditorBackgroundAlpha");
            const output = dialog.querySelector(foreground ?
                "#pixelEditorForegroundAlphaValue" :
                "#pixelEditorBackgroundAlphaValue");
            if (input) {
                input.value = String(currentAlpha ?? 255);
            }
            if (output) {
                output.textContent = String(currentAlpha ?? 255);
            }
        }
    },

    updatePixelEditorBrushCursor(session) {
        const cursor = session.dialog?.querySelector?.(
            "#pixelEditorBrushCursor") ??
            (typeof document !== "undefined" ?
                document.getElementById("pixelEditorBrushCursor") : null);
        if (!cursor) {
            return;
        }
        const brushTools = ["brush", "eraser", "rectangle", "ellipse"];
        const active = brushTools.includes(session.tool) &&
            !session.spaceDown && Boolean(session.hoverPoint);
        cursor.hidden = !active;
        const viewport = session.canvas?.closest?.(
            ".pixel-editor-viewport");
        if (viewport?.dataset) {
            viewport.dataset.brushHover = String(active);
        }
        if (session.canvas?.dataset) {
            const point = session.hoverPoint;
            const selected = session.model.selection && point &&
                session.model.inside(point.x, point.y) &&
                session.model.selection[
                    point.y * session.model.width + point.x];
            session.canvas.dataset.cursor = active ? "brush" :
                session.tool === "select" && selected ? "move" : "default";
        }
        if (!active) {
            return;
        }
        const filled = ["rectangle", "ellipse"].includes(session.tool) &&
            (typeof document !== "undefined") &&
            document.getElementById("pixelEditorFilled")?.checked;
        const size = filled ? 1 : session.brushSize;
        const zoom = session.zoom;
        const left = (session.hoverPoint.x - Math.floor(size / 2)) * zoom;
        const top = (session.hoverPoint.y - Math.floor(size / 2)) * zoom;
        cursor.style.left = `${left}px`;
        cursor.style.top = `${top}px`;
        cursor.style.width = `${size * zoom}px`;
        cursor.style.height = `${size * zoom}px`;
        if (cursor.dataset) {
            cursor.dataset.shape = session.tool === "brush" ||
                session.tool === "eraser" &&
                session.eraserShape === "circle" ? "circle" : "square";
        }
    },

    pixelEditorPointerDown(session, event, selectionHandle = null) {
        if (![0, 1, 2].includes(event.button)) {
            return;
        }
        event.preventDefault();
        session.canvas.focus();
        const pointerTarget = session.canvas.closest?.(
            ".pixel-editor-viewport") ?? session.canvas;
        pointerTarget.setPointerCapture?.(event.pointerId);
        const point = this.pixelEditorPosition(session, event);
        this.pixelEditorHover(session, event);
        const tool = event.button === 1 || session.spaceDown ?
            "hand" : session.tool;
        const model = session.model;
        if (tool === "hand") {
            const viewport = session.canvas.closest(
                ".pixel-editor-viewport");
            session.gesture = {
                tool, x: event.clientX, y: event.clientY,
                scrollX: viewport.scrollLeft, scrollY: viewport.scrollTop,
            };
            return;
        }
        if (selectionHandle && model.selection) {
            if (!this.beginPixelEditorFloating(session)) {
                return;
            }
            session.gesture = {
                tool: "scale", handle: selectionHandle, point,
                original: model.cloneFloating(),
            };
            return;
        }
        if (tool === "select") {
            const additive = event.ctrlKey || event.metaKey;
            const selected = model.inside(point.x, point.y) &&
                model.selection?.[point.y * model.width + point.x];
            if (selected && !additive && !event.shiftKey) {
                if (model.activeLayer.locked) {
                    document.getElementById("pixelEditorStatus")
                        .textContent = "Unlock this layer to move pixels.";
                    return;
                }
                session.gesture = {
                    tool: "move", point, current: point,
                    original: model.cloneFloating(),
                    shiftLock: false, moved: false,
                };
                return;
            }
            this.commitPixelEditorFloating(session);
            const extending = event.shiftKey && !!model.selectionAnchor;
            session.gesture = {
                tool, point, additive, extending,
                originalSelection: model.selection?.slice() ?? null,
                anchor: model.selectionAnchor ?
                    { ...model.selectionAnchor } : null,
                moved: false,
            };
            return;
        }
        if (tool === "lasso") {
            this.commitPixelEditorFloating(session);
            const points = session.lassoPoints ?? [];
            session.gesture = {
                tool, point, points: [...points, point],
                additive: event.ctrlKey || event.metaKey,
                dragged: false,
            };
            return;
        }
        if (tool === "eyedropper" || event.altKey) {
            session.gesture = {
                tool: "eyedropper", button: event.button,
                original: session.color,
            };
            this.samplePixelEditorColor(session, point, false);
            return;
        }
        if (model.activeLayer.locked) {
            document.getElementById("pixelEditorStatus").textContent =
                "Unlock this layer before editing its pixels.";
            return;
        }
        this.commitPixelEditorFloating(session);
        const anchor = model.strokeAnchor;
        const fromAnchor = event.shiftKey && anchor?.tool === tool &&
            ["brush", "eraser"].includes(tool);
        const start = fromAnchor ?
            { x: anchor.x, y: anchor.y } : point;
        session.gesture = {
            tool, point: start, current: start, fromAnchor,
            before: model.beginChange(),
            color: this.pixelEditorPaintColor(session, event.button),
            initialSelection: model.selection?.slice() ?? null,
        };
        if (tool === "fill") {
            model.fill(point.x, point.y, session.gesture.color);
            this.pixelEditorPointerUp(session, event);
            return;
        }
        this.pixelEditorPaintMove(session, point, event);
    },

    samplePixelEditorColor(session, point, commit = false) {
        const model = session.model;
        if (!model.inside(point.x, point.y)) {
            return;
        }
        const pixels = model.compositeLayers();
        const offset = model.pixelIndex(point.x, point.y);
        const sample = {
            color: "#" + [...pixels.slice(offset, offset + 3)]
                .map(value => value.toString(16).padStart(2, "0"))
                .join(""),
            alpha: pixels[offset + 3],
        };
        session.colorPreview = sample;
        const secondary = session.gesture?.button === 2;
        const colorInput = document.getElementById(secondary ?
            "pixelEditorBackgroundColor" : "pixelEditorColor");
        const alphaInput = document.getElementById(secondary ?
            "pixelEditorBackgroundAlpha" : "pixelEditorForegroundAlpha");
        if (colorInput) {
            colorInput.value = sample.color;
        }
        if (alphaInput) {
            alphaInput.value = String(sample.alpha);
        }
        if (commit) {
            if (secondary) {
                session.backgroundColor = sample.color;
                session.backgroundAlpha = sample.alpha;
            } else {
                session.color = sample.color;
                session.foregroundAlpha = sample.alpha;
            }
            session.colorPreview = null;
        }
        this.updatePixelEditorSwatches(session);
    },

    pixelEditorSelectionMove(session, point) {
        const model = session.model;
        const gesture = session.gesture;
        model.selection = gesture.originalSelection?.slice() ?? null;
        model.selectionAnchor = gesture.anchor ?
            { ...gesture.anchor } : null;
        if (gesture.extending) {
            model.selectExtended(point.x, point.y, gesture.additive);
        } else {
            model.selectRectangle(gesture.point.x, gesture.point.y,
                point.x, point.y, gesture.additive ? "add" : "replace");
        }
        this.renderPixelImageEditor(session);
    },

    pixelEditorPaintMove(session, point, event = {}) {
        const gesture = session.gesture;
        if (!gesture) {
            return;
        }
        const model = session.model;
        const color = gesture.color ?? this.pixelEditorPaintColor(session);
        const erase = gesture.tool === "eraser";
        if (["brush", "eraser"].includes(gesture.tool)) {
            let target = point;
            if (gesture.fromAnchor && event.ctrlKey) {
                target = this.pixelEditorSnap45(gesture.point, point);
            }
            const firstDab = !gesture.hasPainted;
            const moving = target.x !== gesture.current.x ||
                target.y !== gesture.current.y;
            if (firstDab || moving) {
                model.brushLine(gesture.current.x, gesture.current.y,
                    target.x, target.y, color, session.brushSize,
                    session.hardness, session.force, erase,
                    erase ? session.eraserShape : "circle");
                gesture.hasPainted = true;
            }
            gesture.current = target;
        } else if (["rectangle", "ellipse"].includes(gesture.tool)) {
            model.restore(gesture.before);
            const target = event.shiftKey ?
                this.pixelEditorSquareEndpoint(gesture.point, point) :
                point;
            const filled = document.getElementById(
                "pixelEditorFilled").checked;
            if (gesture.tool === "rectangle") {
                model.rectangle(gesture.point.x, gesture.point.y,
                    target.x, target.y, color, filled,
                    session.brushSize);
            } else {
                model.ellipse(gesture.point.x, gesture.point.y,
                    target.x, target.y, color, filled,
                    session.brushSize);
            }
            gesture.current = point;
        }
        this.renderPixelImageEditor(session);
    },

    pixelEditorTransformMove(session, point, event) {
        const gesture = session.gesture;
        const model = session.model;
        if (!model.floating && !this.beginPixelEditorFloating(session)) {
            return;
        }
        if (!gesture.original) {
            gesture.original = model.cloneFloating();
        }
        model.floating = model.cloneFloating(gesture.original);
        const source = gesture.original;
        let dx = point.x - gesture.point.x;
        let dy = point.y - gesture.point.y;
        if (gesture.tool === "move") {
            if (event.shiftKey) {
                if (Math.abs(dx) >= Math.abs(dy)) {
                    dy = 0;
                } else {
                    dx = 0;
                }
            }
            gesture.moved = dx !== 0 || dy !== 0;
            model.positionFloating(source.x + dx, source.y + dy);
        } else {
            let left = source.x;
            let top = source.y;
            let right = source.x + source.width;
            let bottom = source.y + source.height;
            if (gesture.handle.includes("w")) left += dx;
            if (gesture.handle.includes("e")) right += dx;
            if (gesture.handle.includes("n")) top += dy;
            if (gesture.handle.includes("s")) bottom += dy;
            let width = Math.max(1, right - left);
            let height = Math.max(1, bottom - top);
            if (event.shiftKey && gesture.handle.length === 2) {
                const ratio = source.width / source.height;
                if (Math.abs(dx / source.width) >=
                    Math.abs(dy / source.height)) {
                    height = Math.max(1, Math.round(width / ratio));
                } else {
                    width = Math.max(1, Math.round(height * ratio));
                }
                if (gesture.handle.includes("w")) {
                    left = right - width;
                }
                if (gesture.handle.includes("n")) {
                    top = bottom - height;
                }
            }
            model.scaleFloating(left, top, width, height);
        }
        this.renderPixelImageEditor(session);
    },

    pixelEditorPointerMove(session, event) {
        this.pixelEditorHover(session, event);
        const gesture = session.gesture;
        if (!gesture) {
            return;
        }
        event.preventDefault();
        if (gesture.tool === "hand") {
            const parent = session.canvas.closest(".pixel-editor-viewport");
            parent.scrollLeft = gesture.scrollX - event.clientX + gesture.x;
            parent.scrollTop = gesture.scrollY - event.clientY + gesture.y;
            return;
        }
        const point = this.pixelEditorPosition(session, event);
        if (gesture.tool === "select") {
            if (point.x !== gesture.point.x ||
                point.y !== gesture.point.y) {
                gesture.moved = true;
                this.pixelEditorSelectionMove(session, point);
            }
        } else if (["move", "scale"].includes(gesture.tool)) {
            this.pixelEditorTransformMove(session, point, event);
        } else if (gesture.tool === "eyedropper") {
            this.samplePixelEditorColor(session, point);
        } else if (gesture.tool === "lasso") {
            if (point.x !== gesture.point.x ||
                point.y !== gesture.point.y) {
                gesture.dragged = true;
                const last = gesture.points.at(-1);
                if (last.x !== point.x || last.y !== point.y) {
                    gesture.points.push(point);
                }
            }
            this.renderPixelImageEditor(session);
        } else {
            this.pixelEditorPaintMove(session, point, event);
        }
    },

    finishPixelEditorLasso(session) {
        const points = session.lassoPoints ?? [];
        if (!points.length) {
            return;
        }
        session.model.selectPolygon(points, session.lassoAdditive ?
            "add" : "replace");
        session.lassoPoints = [];
        this.refreshPixelEditor(session);
    },

    pixelEditorPointerUp(session, event) {
        const gesture = session.gesture;
        if (!gesture) {
            return;
        }
        const viewport = session.canvas.closest?.(
            ".pixel-editor-viewport") ?? session.canvas;
        if (viewport.hasPointerCapture?.(event.pointerId)) {
            viewport.releasePointerCapture(event.pointerId);
        }
        if (gesture.tool === "select" && !gesture.moved) {
            if (gesture.additive || gesture.extending) {
                this.pixelEditorSelectionMove(session, gesture.point);
            } else {
                this.commitPixelEditorFloating(session);
                session.model.clearSelection();
            }
        } else if (gesture.tool === "move" && !gesture.moved) {
            this.commitPixelEditorFloating(session);
            session.model.clearSelection();
        }
        if (gesture.tool === "eyedropper") {
            this.samplePixelEditorColor(session,
                this.pixelEditorPosition(session, event), true);
        } else if (gesture.tool === "lasso") {
            session.lassoPoints = gesture.points;
            session.lassoAdditive = gesture.additive;
            if (gesture.dragged) {
                this.finishPixelEditorLasso(session);
            }
        } else if (gesture.before) {
            if (["brush", "eraser", "rectangle", "ellipse"].includes(
                gesture.tool)) {
                this.pixelEditorPaintMove(session,
                    this.pixelEditorPosition(session, event), event);
            }
            if (["brush", "eraser"].includes(gesture.tool)) {
                const point = gesture.current;
                session.model.strokeAnchor = {
                    x: point.x, y: point.y, tool: gesture.tool,
                };
            }
            session.model.finishChange(gesture.before);
            session.dirty = true;
        }
        session.gesture = null;
        this.pixelEditorHover(session, event);
        this.refreshPixelEditor(session);
    },

    zoomPixelImageEditor(session, multiplier) {
        session.zoom = Math.min(32, Math.max(0.125,
            session.zoom * multiplier));
        this.renderPixelImageEditor(session);
    },

    renderPixelImageEditor(session) {
        const model = session.model;
        const canvas = session.canvas;
        if (canvas.width !== model.width ||
            canvas.height !== model.height) {
            canvas.width = model.width;
            canvas.height = model.height;
        }
        const context = canvas.getContext("2d");
        const composed = model.compositeLayers();
        context.putImageData(new ImageData(composed,
            model.width, model.height), 0, 0);
        canvas.style.width = `${model.width * session.zoom}px`;
        canvas.style.height = `${model.height * session.zoom}px`;
        const stage = canvas.closest(".pixel-editor-stage");
        stage.style.width = canvas.style.width;
        stage.style.height = canvas.style.height;
        const overlay = session.overlay;
        if (overlay.width !== model.width ||
            overlay.height !== model.height) {
            overlay.width = model.width;
            overlay.height = model.height;
        }
        overlay.style.width = canvas.style.width;
        overlay.style.height = canvas.style.height;
        const overlayContext = overlay.getContext("2d");
        overlayContext.clearRect(0, 0, model.width, model.height);
        if (model.selection) {
            overlayContext.fillStyle = "rgba(68, 145, 240, 0.35)";
            const selection = model.selection;
            for (let index = 0; index < selection.length; index++) {
                if (!selection[index]) {
                    continue;
                }
                const x = index % model.width;
                const y = Math.floor(index / model.width);
                const edge = x === 0 || y === 0 ||
                    x === model.width - 1 || y === model.height - 1 ||
                    !selection[index - 1] || !selection[index + 1] ||
                    !selection[index - model.width] ||
                    !selection[index + model.width];
                if (edge) {
                    overlayContext.fillRect(x, y, 1, 1);
                }
            }
        }
        if (session.shiftDown && session.hoverPoint &&
            ["brush", "eraser"].includes(session.tool)) {
            const anchorPoint = model.strokeAnchor;
            if (anchorPoint?.tool === session.tool) {
                overlayContext.save();
                overlayContext.strokeStyle = "rgba(30, 120, 244, 0.85)";
                overlayContext.lineWidth = Math.max(1, session.brushSize);
                overlayContext.lineCap = "round";
                overlayContext.setLineDash([2, 2]);
                overlayContext.beginPath();
                overlayContext.moveTo(anchorPoint.x + 0.5,
                    anchorPoint.y + 0.5);
                const preview = session.ctrlDown ?
                    this.pixelEditorSnap45(anchorPoint,
                        session.hoverPoint) : session.hoverPoint;
                overlayContext.lineTo(preview.x + 0.5,
                    preview.y + 0.5);
                overlayContext.stroke();
                overlayContext.restore();
            }
        }
        const activeLasso = session.gesture?.tool === "lasso" ?
            session.gesture.points : session.lassoPoints;
        if (activeLasso?.length) {
            overlayContext.save();
            overlayContext.strokeStyle = "rgba(36, 121, 223, 0.72)";
            overlayContext.lineWidth = 1;
            overlayContext.setLineDash([]);
            overlayContext.beginPath();
            activeLasso.forEach((point, index) => {
                if (index === 0) {
                    overlayContext.moveTo(point.x + 0.5, point.y + 0.5);
                } else {
                    overlayContext.lineTo(point.x + 0.5, point.y + 0.5);
                }
            });
            if (session.hoverPoint) {
                overlayContext.lineTo(session.hoverPoint.x + 0.5,
                    session.hoverPoint.y + 0.5);
            }
            overlayContext.stroke();
            overlayContext.restore();
        }
        this.updatePixelEditorSelectionHandles(session);
        this.updatePixelEditorCoordinates(session);
        const grid = document.getElementById("pixelEditorPixelGrid");
        grid.hidden = !document.getElementById("pixelEditorGrid").checked ||
            session.zoom < 6;
        grid.style.width = canvas.style.width;
        grid.style.height = canvas.style.height;
        grid.style.backgroundSize = `${session.zoom}px ${session.zoom}px`;
        document.getElementById("pixelEditorZoomValue").textContent =
            `${Math.round(session.zoom * 100)}%`;
        this.updatePixelEditorBrushCursor(session);
    },

    updatePixelEditorSelectionHandles(session) {
        const holder = document.getElementById(
            "pixelEditorSelectionBounds");
        if (!holder) {
            return;
        }
        const bounds = session.model.selection &&
            session.tool === "select" ?
            session.model.selectedBounds() : null;
        holder.hidden = !bounds;
        if (!bounds) {
            return;
        }
        const zoom = session.zoom;
        holder.style.left = `${bounds.x * zoom}px`;
        holder.style.top = `${bounds.y * zoom}px`;
        holder.style.width = `${bounds.width * zoom}px`;
        holder.style.height = `${bounds.height * zoom}px`;
        const positions = [
            ["nw", 0, 0], ["n", 50, 0], ["ne", 100, 0],
            ["w", 0, 50], ["e", 100, 50],
            ["sw", 0, 100], ["s", 50, 100], ["se", 100, 100],
        ];
        if (!holder.childElementCount) {
            for (const [handle, x, y] of positions) {
                const item = document.createElement("button");
                item.type = "button";
                item.className = "pixel-editor-selection-handle";
                item.dataset.selectionHandle = handle;
                item.setAttribute("aria-label",
                    `Scale selection ${handle}`);
                item.title = "Drag to resize; Shift keeps proportions";
                item.style.left = `${x}%`;
                item.style.top = `${y}%`;
                holder.append(item);
            }
        }
    },

    pixelEditorTransformSelection(session, operation) {
        if (!session.model.selection ||
            !this.beginPixelEditorFloating(session)) {
            return;
        }
        const model = session.model;
        if (operation === "rotate-left") {
            model.rotateFloating(false);
        } else if (operation === "rotate-right") {
            model.rotateFloating(true);
        } else if (operation === "flip-horizontal") {
            model.flipFloating(true);
        } else if (operation === "flip-vertical") {
            model.flipFloating(false);
        }
        this.refreshPixelEditor(session);
    },

    refreshPixelEditor(session) {
        if (this.pixelImageSession !== session) {
            return;
        }
        for (const button of session.dialog.querySelectorAll(
            "[data-pixel-tool]")) {
            button.setAttribute("aria-pressed",
                String(button.dataset.pixelTool === session.tool));
        }
        document.getElementById("pixelEditorColor").value = session.color;
        document.getElementById("pixelEditorBackgroundColor").value =
            session.backgroundColor;
        this.updatePixelEditorSwatches(session);
        this.updatePixelEditorCoordinates(session);
        document.getElementById("pixelEditorBrushSize").value =
            String(session.brushSize);
        document.getElementById("pixelEditorWidth").value =
            String(session.model.width);
        document.getElementById("pixelEditorHeight").value =
            String(session.model.height);
        document.getElementById("pixelEditorFilledControl").hidden =
            !["rectangle", "ellipse"].includes(session.tool);
        document.getElementById("pixelEditorHardnessControl").hidden =
            !["brush", "eraser"].includes(session.tool);
        document.getElementById("pixelEditorForceControl").hidden =
            !["brush", "eraser"].includes(session.tool);
        document.getElementById("pixelEditorBrushSettings").hidden =
            !["brush", "eraser"].includes(session.tool);
        document.getElementById("pixelEditorEraserShapeControl").hidden =
            session.tool !== "eraser";
        document.getElementById("pixelEditorTransformActions").hidden =
            !session.model.selection;
        const hints = {
            select: "Drag to select; Ctrl adds, Shift extends. Drag inside " +
                "to move; Shift locks an axis. Arrows nudge, Delete clears. " +
                "Drag the selection handles to resize; Shift keeps ratio.",
            lasso: "Drag to draw a freehand region, or click polygon " +
                "points then press Enter or double-click to close.",
            brush: "Brush: size, hardness, force and color opacity. " +
                "Shift+click connects strokes; Ctrl+Shift locks to 45°.",
            eraser: "Eraser: square or circle with hardness and force. " +
                "Shift+click erases lines; Ctrl+Shift locks to 45°.",
            fill: "Click a contiguous region to fill it on this layer.",
            eyedropper: "Drag to preview colors; release to sample. " +
                "Right-click samples the background color.",

            rectangle: "Drag a rectangle; Filled shapes fills its interior.",
            ellipse: "Drag an ellipse; Filled shapes fills its interior.",
        };
        document.getElementById("pixelEditorHardness").value =
            String(Math.round(session.hardness * 100));
        document.getElementById("pixelEditorForce").value =
            String(Math.round(session.force * 100));
        document.getElementById("pixelEditorEraserShape").value =
            session.eraserShape;
        document.getElementById("pixelEditorToolHint").textContent =
            hints[session.tool] ?? "";
        document.getElementById("pixelEditorUndo").disabled =
            !session.model.history.length;
        document.getElementById("pixelEditorRedo").disabled =
            !session.model.future.length;
        this.renderPixelEditorLayers(session);
        this.renderPixelImageEditor(session);
    },

    renderPixelEditorLayers(session) {
        const list = document.getElementById("pixelEditorLayers");
        const previousScrollTop = list.scrollTop;
        list.replaceChildren();
        const model = session.model;
        for (const layer of [...model.layers].reverse()) {
            const row = document.createElement("div");
            row.className = "pixel-editor-layer";
            row.dataset.active = String(layer.id === model.activeLayerId);
            const thumbnailHolder = document.createElement("span");
            thumbnailHolder.className = "pixel-editor-layer-thumbnail-holder";
            const thumbnail = document.createElement("canvas");
            thumbnail.className = "pixel-editor-layer-thumbnail";
            thumbnail.setAttribute("role", "img");
            thumbnail.setAttribute("aria-label",
                `Thumbnail of ${layer.name}`);
            const preview = model.layerThumbnail(layer);
            thumbnail.width = preview.width;
            thumbnail.height = preview.height;
            const scale = 48 / Math.max(preview.width, preview.height);
            thumbnail.style.width = `${preview.width * scale}px`;
            thumbnail.style.height = `${preview.height * scale}px`;
            thumbnail.getContext("2d").putImageData(new ImageData(
                preview.pixels, preview.width, preview.height), 0, 0);
            thumbnailHolder.append(thumbnail);
            const select = document.createElement("span");
            select.className = "pixel-editor-layer-select";
            select.textContent = layer.name;
            select.title = `Double-click to rename ${layer.name}`;
            row.tabIndex = 0;
            row.dataset.layerId = layer.id;
            row.draggable = false;
            row.setAttribute("role", "button");
            const dragHandle = document.createElement("span");
            dragHandle.className = "pixel-editor-layer-drag-handle";
            dragHandle.draggable = true;
            dragHandle.tabIndex = 0;
            dragHandle.textContent = "⠿";
            dragHandle.title = "Drag to reorder layer";
            dragHandle.setAttribute("aria-label", "Drag layer to reorder");
            row.setAttribute("aria-label", `Select layer ${layer.name}`);
            row.onclick = event => {
                const onControl = event.target.closest(
                    "button, input, .pixel-editor-layer-drag-handle");
                if (onControl || model.activeLayerId === layer.id) {
                    return;
                }
                this.commitPixelEditorFloating(session);
                model.activeLayerId = layer.id;
                // Keep the row mounted between clicks so a second click
                // can reach the layer name's double-click handler.
                for (const other of list.querySelectorAll(
                    ".pixel-editor-layer")) {
                    other.dataset.active = String(
                        other.dataset.layerId === layer.id);
                }
                this.renderPixelImageEditor(session);
            };
            row.onkeydown = event => {
                if (event.target === row && (event.key === "Enter" ||
                    event.key === " ")) {
                    event.preventDefault();
                    row.click();
                }
            };
            dragHandle.ondragstart = event => {
                event.stopPropagation();
                this.commitPixelEditorFloating(session);
                event.dataTransfer.setData(
                    "application/x-tardquest-pixel-layer", layer.id);
                event.dataTransfer.effectAllowed = "move";
            };
            row.ondragover = event => {
                if (![...(event.dataTransfer?.types ?? [])].includes(
                    "application/x-tardquest-pixel-layer")) {
                    return;
                }
                event.preventDefault();
                row.dataset.dropTarget = "true";
            };
            row.ondragleave = () => {
                delete row.dataset.dropTarget;
            };
            row.ondrop = event => {
                const sourceId = event.dataTransfer.getData(
                    "application/x-tardquest-pixel-layer");
                delete row.dataset.dropTarget;
                if (!sourceId) {
                    return;
                }
                event.preventDefault();
                model.change(() => model.reorderLayer(sourceId, layer.id));
                session.dirty = true;
                this.refreshPixelEditor(session);
            };
            const toggle = (label, title, property) => {
                const button = document.createElement("button");
                button.type = "button";
                button.textContent = label;
                button.title = title;
                button.setAttribute("aria-pressed", String(layer[property]));
                button.onclick = event => {
                    event.stopPropagation();
                    this.commitPixelEditorFloating(session);
                    model.change(() => {
                        layer[property] = !layer[property];
                    });
                    session.dirty = true;
                    this.refreshPixelEditor(session);
                };
                return button;
            };
            const eye = toggle("◉", "Toggle visibility", "visible");
            const lock = toggle("🔒", "Toggle lock", "locked");
            const opacity = document.createElement("input");
            opacity.type = "range";
            opacity.min = "0";
            opacity.max = "100";
            opacity.step = "1";
            opacity.value = Math.round(layer.opacity * 100);
            opacity.disabled = layer.locked;
            opacity.title = layer.locked ?
                "Unlock this layer to change its opacity" :
                `Opacity of ${layer.name}`;
            opacity.setAttribute("aria-label", `${layer.name} opacity`);
            opacity.onpointerdown = event => event.stopPropagation();
            opacity.ondragstart = event => event.preventDefault();
            opacity.onchange = () => {
                this.commitPixelEditorFloating(session);
                model.change(() => {
                    layer.opacity = Number(opacity.value) / 100;
                });
                session.dirty = true;
                this.refreshPixelEditor(session);
            };
            select.ondblclick = event => {
                event.preventDefault();
                event.stopPropagation();
                const input = document.createElement("input");
                input.type = "text";
                input.className = "pixel-editor-layer-name-input";
                input.value = layer.name;
                input.maxLength = 128;
                input.setAttribute("aria-label", "Rename layer");
                let finished = false;
                const finish = saveName => {
                    if (finished) {
                        return;
                    }
                    finished = true;
                    const nextName = input.value.trim();
                    if (saveName && nextName && nextName !== layer.name) {
                        this.commitPixelEditorFloating(session);
                        model.change(() => { layer.name = nextName; });
                        session.dirty = true;
                        this.refreshPixelEditor(session);
                    } else {
                        input.replaceWith(select);
                    }
                };
                input.onkeydown = keyEvent => {
                    if (keyEvent.key === "Enter" ||
                        keyEvent.key === "Escape") {
                        keyEvent.stopPropagation();
                        keyEvent.preventDefault();
                        finish(keyEvent.key === "Enter");
                    }
                };
                input.onblur = () => finish(true);
                select.replaceWith(input);
                input.focus();
                input.select();
            };
            const toggles = document.createElement("div");
            toggles.className = "pixel-editor-layer-toggles";
            toggles.append(eye, lock);
            row.append(dragHandle, toggles, thumbnailHolder, select,
                opacity);
            list.append(row);
        }
        list.scrollTop = previousScrollTop;
    },

    pixelEditorKeyDown(session, event) {
        const target = event.target;
        const textInput = target.matches?.("input, textarea, select") &&
            target.type !== "button";
        const modifier = event.ctrlKey || event.metaKey;
        const key = event.key.toLowerCase();
        if (modifier && key === "s") {
            event.preventDefault();
            this.savePixelImageEditor();
            return;
        }
        if (key === "shift" || key === "control") {
            session.shiftDown = event.shiftKey;
            session.ctrlDown = event.ctrlKey;
            const gesture = session.gesture;
            if (gesture && ["rectangle", "ellipse"].includes(
                gesture.tool) && gesture.current) {
                this.pixelEditorPaintMove(session, gesture.current, event);
            } else {
                this.renderPixelImageEditor(session);
            }
        }
        if (event.code === "Space" && !textInput) {
            event.preventDefault();
            session.spaceDown = true;
            this.updatePixelEditorBrushCursor(session);
            return;
        }
        if (textInput) {
            return;
        }
        const model = session.model;
        if (!modifier && key === "x") {
            event.preventDefault();
            this.swapPixelEditorColors(session);
            return;
        }
        if (!modifier && session.tool === "lasso" &&
            key === "enter") {
            event.preventDefault();
            this.finishPixelEditorLasso(session);
            return;
        }
        if (session.tool === "select" && model.selection &&
            !modifier && ["arrowup", "arrowdown", "arrowleft",
                "arrowright"].includes(key)) {
            event.preventDefault();
            if (this.beginPixelEditorFloating(session)) {
                const dx = key === "arrowright" ? 1 :
                    key === "arrowleft" ? -1 : 0;
                const dy = key === "arrowdown" ? 1 :
                    key === "arrowup" ? -1 : 0;
                const floating = model.floating;
                model.positionFloating(floating.x + dx, floating.y + dy);
                this.renderPixelImageEditor(session);
            }
            return;
        }
        if (!modifier && ["delete", "backspace"].includes(key) &&
            model.selection) {
            event.preventDefault();
            this.commitPixelEditorFloating(session);
            model.change(() => model.deleteSelection());
            session.dirty = true;
            this.refreshPixelEditor(session);
            return;
        }
        if (modifier && ["s", "z", "y", "c", "x", "v", "a", "d"]
            .includes(key)) {
            event.preventDefault();
            if (key === "s") {
                this.savePixelImageEditor();
            } else if (key === "z" && event.shiftKey || key === "y") {
                this.commitPixelEditorFloating(session);
                if (model.redo()) session.dirty = true;
            } else if (key === "z") {
                this.commitPixelEditorFloating(session);
                if (model.undo()) session.dirty = true;
            } else if (key === "a") {
                this.commitPixelEditorFloating(session);
                model.selectAll();
            } else if (key === "d") {
                this.commitPixelEditorFloating(session);
                model.clearSelection();
            } else if (key === "c") {
                this.commitPixelEditorFloating(session);
                model.copy();
            } else if (key === "x") {
                this.commitPixelEditorFloating(session);
                if (model.cut()) session.dirty = true;
            } else if (key === "v") {
                this.commitPixelEditorFloating(session);
                if (model.paste()) session.dirty = true;
            }
            this.refreshPixelEditor(session);
            return;
        }
        const shortcuts = {
            b: "brush", p: "brush", e: "eraser", g: "fill",
            i: "eyedropper", m: "select", v: "select", q: "lasso",
            r: "rectangle", o: "ellipse",
        };
        if (!modifier && Object.hasOwn(shortcuts, key)) {
            event.preventDefault();
            this.commitPixelEditorFloating(session);
            session.lassoPoints = [];
            session.tool = shortcuts[key];
            this.refreshPixelEditor(session);
        } else if (key === "escape") {
            event.preventDefault();
            event.stopPropagation();
            session.lassoPoints = [];
            this.commitPixelEditorFloating(session);
            model.clearSelection();
            this.renderPixelImageEditor(session);
        } else if (key === "[" || key === "]") {
            session.brushSize = Math.max(1, Math.min(32,
                session.brushSize + (key === "[" ? -1 : 1)));
            this.refreshPixelEditor(session);
        } else if (key === "+" || key === "=") {
            this.zoomPixelImageEditor(session, 2);
        } else if (key === "-") {
            this.zoomPixelImageEditor(session, 0.5);
        }
    },

    closePixelImageEditor(force = false) {
        const session = this.pixelImageSession;
        if (!session || session.saving) {
            return;
        }
        this.commitPixelEditorFloating(session);
        if (!force && session.dirty && !window.confirm(
            "Discard unsaved changes to this Image?")) {
            return;
        }
        session.actions.abort();
        this.pixelImageSession = null;
        document.getElementById("pixelEditorSave").disabled = false;
        if (session.dialog.open) {
            session.dialog.close();
        }
    },

    async duplicatePoolImage(imageId) {
        const original = this.world.getImageDefinition(imageId);
        if (!original) {
            return;
        }
        const name = window.prompt("Duplicate Image name",
            `${original.name} copy`)?.trim();
        if (!name) {
            return;
        }
        const registered = [];
        try {
            const id = this.createPoolImageId(name);
            const duplicateSource = async (source, filename) => {
                const stored = this.worldFileEditing?.assetStore?.resolve(
                    source);
                const blob = stored ?? await fetch(source).then(response => {
                    if (!response.ok) {
                        throw new Error("Could not read the Image source.");
                    }
                    return response.blob();
                });
                const url = this.registerWorldAsset(blob, filename);
                registered.push(url);
                return url;
            };
            const src = await duplicateSource(original.src, `${id}.png`);
            const editLayers = original.editLayers ? [] : undefined;
            for (const [index, layer] of (
                original.editLayers ?? []).entries()) {
                editLayers.push({
                    ...layer,
                    src: await duplicateSource(layer.src,
                        `${id}-layer-${index + 1}.png`),
                });
            }
            const definition = {
                ...original, id, name, src,
                ...(editLayers ? { editLayers } : {}),
            };
            delete definition.sourcePath;
            if (!this.world.setImageDefinition(definition)) {
                throw new Error(this.world.lastImageError);
            }
            this.imagePoolEditing.filter = "all";
            document.getElementById("imagePoolFilter").value = "all";
            this.imagePoolEditing.selectedId = id;
            this.updateImagePoolList();
            this.setImagePoolStatus(`Duplicated ${original.name}. ` +
                "Edits to this copy will not alter the original.");
        } catch (error) {
            for (const source of registered) {
                this.releasePoolImageSource(source);
            }
            this.setImagePoolStatus(`Duplicate failed: ${error.message}`);
        }
    },

    async savePixelImageEditor() {
        const session = this.pixelImageSession;
        if (!session || session.saving || session.gesture) {
            return;
        }
        this.commitPixelEditorFloating(session);
        const original = session.isNew ? null :
            this.world.getImageDefinition(session.imageId);
        if (!session.isNew && !original) {
            return;
        }
        const name = session.isNew ?
            document.getElementById("pixelEditorImageName").value.trim() :
            original.name;
        if (!name) {
            document.getElementById("pixelEditorStatus").textContent =
                "Enter an Image name before saving.";
            return;
        }
        const imageId = session.isNew ? this.createPoolImageId(name) :
            original.id;
        session.saving = true;
        const save = document.getElementById("pixelEditorSave");
        const status = document.getElementById("pixelEditorStatus");
        save.disabled = true;
        status.textContent = "Saving layers and composited PNG…";
        const newlyRegistered = [];
        try {
            const model = session.model;
            const encode = async (pixels, name) => {
                const canvas = document.createElement("canvas");
                canvas.width = model.width;
                canvas.height = model.height;
                canvas.getContext("2d").putImageData(new ImageData(
                    pixels, model.width, model.height), 0, 0);
                const blob = await this.pixelCanvasBlob(canvas);
                const src = this.registerWorldAsset(blob, name);
                newlyRegistered.push(src);
                return { src, blob };
            };
            const editLayers = [];
            for (const [index, layer] of model.layers.entries()) {
                const result = await encode(layer.pixels,
                    `${imageId}-layer-${index + 1}.png`);
                editLayers.push({
                    name: layer.name,
                    visible: layer.visible,
                    locked: layer.locked,
                    opacity: layer.opacity,
                    src: result.src,
                    mimeType: "image/png",
                    sourceName: `${imageId}-layer-${index + 1}.png`,
                });
            }
            const flattened = await encode(model.compositeLayers(),
                `${imageId}.png`);
            const next = {
                ...(original ?? {}),
                id: imageId, name,
                width: model.width, height: model.height,
                src: flattened.src,
                sourceName: `${imageId}.png`,
                mimeType: "image/png", byteSize: flattened.blob.size,
                editLayers,
            };
            delete next.sourcePath;
            if (!this.world.setImageDefinition(next)) {
                throw new Error(this.world.lastImageError);
            }
            for (const src of [original?.src,
                ...(original?.editLayers ?? []).map(layer => layer.src)]) {
                if (src && !newlyRegistered.includes(src)) {
                    this.releasePoolImageSource(src);
                }
            }
            session.dirty = false;
            session.saving = false;
            this.closePixelImageEditor(true);
            if (session.isNew) {
                this.imagePoolEditing.filter = "all";
                document.getElementById("imagePoolFilter").value = "all";
                // A previous Image search should not hide the new asset.
                const search = document.getElementById("imagePoolSearch");
                if (search) {
                    search.value = "";
                }
                this.imagePoolEditing.selectedId = imageId;
            }
            this.updateImagePoolList();
            if (session.isNew) {
                const list = document.getElementById("imagePoolList");
                const entry = [...(list?.querySelectorAll(
                    "[data-image-id]") ?? [])].find(button =>
                    button.dataset.imageId === imageId);
                entry?.scrollIntoView?.({ block: "nearest" });
            }
            this.setImagePoolStatus(`Saved ${name} with ` +
                `${editLayers.length} editable layer(s).`);
        } catch (error) {
            for (const src of newlyRegistered) {
                this.releasePoolImageSource(src);
            }
            status.textContent = `Save failed: ${error.message}`;
            session.saving = false;
            save.disabled = false;
        }
    },
});
