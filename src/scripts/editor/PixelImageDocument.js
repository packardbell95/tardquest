"use strict";

/** Pixel-accurate editing model; no browser or World dependencies. */
class PixelImageDocument {
    static validateSize(width, height) {
        const area = width * height;
        if (!Number.isInteger(width) || !Number.isInteger(height) ||
            width < 1 || height < 1 || width > 4096 || height > 4096 ||
            area > 4194304) {
            throw new RangeError(
                "Image editing supports up to 4096px per axis and 4M pixels."
            );
        }
    }

    constructor(width, height, layers = null,
        clipboardStore = { content: null }) {
        PixelImageDocument.validateSize(width, height);
        this.width = width;
        this.height = height;
        this.nextLayerNumber = 1;
        this.layers = layers ?? [this.createLayer("New layer")];
        this.activeLayerId = this.layers.at(-1).id;
        this.selection = null;
        this.selectionAnchor = null;
        this.clipboardStore = clipboardStore;
        this.strokeAnchor = null;
        this.floating = null;
        this.history = [];
        this.future = [];
        this.historyBytes = 0;
        this.maxHistoryBytes = 48 * 1024 * 1024;
    }

    createLayer(name, pixels) {
        const number = this.nextLayerNumber ?? 0;
        this.nextLayerNumber = number + 1;
        return {
            id: `layer-${number}-${Math.random().toString(36).slice(2, 8)}`,
            name,
            visible: true,
            locked: false,
            opacity: 1,
            pixels: pixels ?? new Uint8ClampedArray(
                this.width * this.height * 4),
        };
    }

    get activeLayer() {
        return this.layers.find(layer => layer.id === this.activeLayerId);
    }

    get clipboard() {
        return this.clipboardStore.content;
    }

    set clipboard(content) {
        this.clipboardStore.content = content;
    }

    capture() {
        return {
            width: this.width,
            height: this.height,
            layers: this.layers.map(layer => ({
                ...layer, pixels: layer.pixels.slice(),
            })),
            activeLayerId: this.activeLayerId,
            selection: this.selection?.slice() ?? null,
            selectionAnchor: this.selectionAnchor ?
                { ...this.selectionAnchor } : null,
            strokeAnchor: this.strokeAnchor ?
                { ...this.strokeAnchor } : null,
            floating: this.cloneFloating(),
        };
    }

    restore(snapshot) {
        this.width = snapshot.width ?? this.width;
        this.height = snapshot.height ?? this.height;
        this.layers = snapshot.layers.map(layer => ({
            ...layer, pixels: layer.pixels.slice(),
        }));
        this.activeLayerId = snapshot.activeLayerId;
        this.selection = snapshot.selection?.slice() ?? null;
        this.selectionAnchor = snapshot.selectionAnchor ?
            { ...snapshot.selectionAnchor } : null;
        this.strokeAnchor = snapshot.strokeAnchor ?
            { ...snapshot.strokeAnchor } : null;
        this.floating = this.cloneFloating(snapshot.floating);
    }

    snapshotBytes(snapshot) {
        return snapshot.layers.reduce((sum, layer) =>
            sum + layer.pixels.byteLength, 0) +
            (snapshot.selection?.byteLength ?? 0) +
            (snapshot.floating?.sourcePixels.byteLength ?? 0) +
            (snapshot.floating?.pixels.byteLength ?? 0);
    }

    beginChange() {
        return this.capture();
    }

    finishChange(before) {
        if (!before) {
            return;
        }
        this.history.push(before);
        this.historyBytes += this.snapshotBytes(before);
        this.future = [];
        while (this.history.length > 1 &&
            this.historyBytes > this.maxHistoryBytes) {
            this.historyBytes -= this.snapshotBytes(this.history.shift());
        }
    }

    change(operation) {
        const before = this.beginChange();
        operation();
        this.finishChange(before);
    }

    undo() {
        if (!this.history.length) {
            return false;
        }
        const previous = this.history.pop();
        this.historyBytes -= this.snapshotBytes(previous);
        this.future.push(this.capture());
        this.restore(previous);
        return true;
    }

    redo() {
        if (!this.future.length) {
            return false;
        }
        const next = this.future.pop();
        const previous = this.capture();
        this.history.push(previous);
        this.historyBytes += this.snapshotBytes(previous);
        this.restore(next);
        return true;
    }

    /** Resize the canvas from its top-left, retaining overlapping pixels. */
    resizeCanvas(width, height) {
        PixelImageDocument.validateSize(width, height);
        if (width === this.width && height === this.height) {
            return false;
        }
        const oldWidth = this.width;
        const oldHeight = this.height;
        const copyWidth = Math.min(oldWidth, width);
        const copyHeight = Math.min(oldHeight, height);
        for (const layer of this.layers) {
            const pixels = new Uint8ClampedArray(width * height * 4);
            for (let y = 0; y < copyHeight; y++) {
                const row = layer.pixels.subarray(y * oldWidth * 4,
                    (y * oldWidth + copyWidth) * 4);
                pixels.set(row, y * width * 4);
            }
            layer.pixels = pixels;
        }
        if (this.selection) {
            const selection = new Uint8Array(width * height);
            for (let y = 0; y < copyHeight; y++) {
                selection.set(this.selection.subarray(y * oldWidth,
                    y * oldWidth + copyWidth), y * width);
            }
            this.selection = selection;
        }
        this.width = width;
        this.height = height;
        this.floating = null;
        this.strokeAnchor = null;
        if (this.selectionAnchor) {
            this.selectionAnchor.x = Math.min(width - 1,
                this.selectionAnchor.x);
            this.selectionAnchor.y = Math.min(height - 1,
                this.selectionAnchor.y);
        }
        return true;
    }

    /** Create a compact preview from one layer without compositing others. */
    layerThumbnail(layer, maximumSize = 48) {
        const scale = Math.min(1, maximumSize / Math.max(
            this.width, this.height));
        const width = Math.max(1, Math.round(this.width * scale));
        const height = Math.max(1, Math.round(this.height * scale));
        const pixels = new Uint8ClampedArray(width * height * 4);
        for (let y = 0; y < height; y++) {
            const sourceY = Math.min(this.height - 1,
                Math.floor((y + 0.5) * this.height / height));
            for (let x = 0; x < width; x++) {
                const sourceX = Math.min(this.width - 1,
                    Math.floor((x + 0.5) * this.width / width));
                const source = (sourceY * this.width + sourceX) * 4;
                const destination = (y * width + x) * 4;
                pixels.set(layer.pixels.subarray(source, source + 4),
                    destination);
            }
        }
        return { width, height, pixels };
    }

    addLayer(name = "New layer") {
        if (this.layers.length >= 64) {
            throw new RangeError("The maximum is 64 Image layers.");
        }
        const layer = this.createLayer(name);
        this.layers.push(layer);
        this.activeLayerId = layer.id;
        return layer;
    }

    duplicateLayer() {
        if (this.layers.length >= 64) {
            throw new RangeError("The maximum is 64 Image layers.");
        }
        const active = this.activeLayer;
        const layer = this.createLayer(`${active.name} copy`,
            active.pixels.slice());
        this.layers.splice(this.layers.indexOf(active) + 1, 0, layer);
        this.activeLayerId = layer.id;
        return layer;
    }

    removeLayer() {
        if (this.layers.length < 2) {
            return false;
        }
        const index = this.layers.findIndex(layer =>
            layer.id === this.activeLayerId);
        this.layers.splice(index, 1);
        this.activeLayerId = this.layers[Math.max(0, index - 1)].id;
        return true;
    }

    reorderLayer(sourceId, targetId) {
        const from = this.layers.findIndex(layer => layer.id === sourceId);
        const to = this.layers.findIndex(layer => layer.id === targetId);
        if (from < 0 || to < 0 || from === to) {
            return false;
        }
        const [layer] = this.layers.splice(from, 1);
        this.layers.splice(to, 0, layer);
        return true;
    }

    moveLayer(delta) {
        const index = this.layers.findIndex(layer =>
            layer.id === this.activeLayerId);
        const destination = index + delta;
        if (destination < 0 || destination >= this.layers.length) {
            return false;
        }
        const [layer] = this.layers.splice(index, 1);
        this.layers.splice(destination, 0, layer);
        return true;
    }

    flatten() {
        const pixels = this.compositeLayers();
        const name = this.layers.at(-1)?.name ?? "New layer";
        const layer = this.createLayer(name, pixels);
        this.layers = [layer];
        this.activeLayerId = layer.id;
        this.clearSelection();
        return layer;
    }

    mergeDown() {
        const index = this.layers.findIndex(layer =>
            layer.id === this.activeLayerId);
        if (index <= 0) {
            return false;
        }
        const upper = this.layers[index];
        const lower = this.layers[index - 1];
        const data = new Uint8ClampedArray(this.width * this.height * 4);
        this.compositeLayers([lower, upper], data);
        lower.pixels = data;
        lower.visible = true;
        lower.opacity = 1;
        this.layers.splice(index, 1);
        this.activeLayerId = lower.id;
        return true;
    }

    compositeLayers(layers = this.layers, output = null) {
        if (this.floating && layers === this.layers) {
            layers = layers.map(layer => layer.id ===
                this.floating.layerId ? {
                    ...layer, pixels: this.floatingLayerPixels(),
                } : layer);
        }
        const result = output ?? new Uint8ClampedArray(
            this.width * this.height * 4);
        result.fill(0);
        for (const layer of layers) {
            if (!layer.visible) {
                continue;
            }
            const opacity = Math.max(0, Math.min(1, layer.opacity));
            const pixels = layer.pixels;
            for (let index = 0; index < pixels.length; index += 4) {
                const top = pixels[index + 3] / 255 * opacity;
                const bottom = result[index + 3] / 255;
                const alpha = top + bottom * (1 - top);
                if (!alpha) {
                    continue;
                }
                for (let channel = 0; channel < 3; channel++) {
                    result[index + channel] = (
                        pixels[index + channel] * top +
                        result[index + channel] * bottom * (1 - top)
                    ) / alpha;
                }
                result[index + 3] = alpha * 255;
            }
        }
        return result;
    }

    inside(x, y) {
        return x >= 0 && y >= 0 && x < this.width && y < this.height;
    }

    pixelIndex(x, y) {
        return (y * this.width + x) * 4;
    }

    canPaint(x, y) {
        return this.inside(x, y) && !this.activeLayer?.locked &&
            (!this.selection || this.selection[y * this.width + x]);
    }

    /** Apply an RGBA dab over the active layer using source-over blending. */
    blendPixel(x, y, rgba, coverage = 1, erase = false) {
        if (!this.canPaint(x, y)) {
            return;
        }
        const opacity = Math.max(0, Math.min(1, coverage)) *
            (erase ? 1 : rgba[3] / 255);
        if (opacity <= 0) {
            return;
        }
        const offset = this.pixelIndex(x, y);
        const pixels = this.activeLayer.pixels;
        if (erase) {
            pixels[offset + 3] *= 1 - opacity;
            if (pixels[offset + 3] === 0) {
                pixels.fill(0, offset, offset + 4);
            }
            return;
        }
        const oldAlpha = pixels[offset + 3] / 255;
        const nextAlpha = opacity + oldAlpha * (1 - opacity);
        for (let channel = 0; channel < 3; channel++) {
            pixels[offset + channel] = (
                rgba[channel] * opacity +
                pixels[offset + channel] * oldAlpha * (1 - opacity)
            ) / nextAlpha;
        }
        pixels[offset + 3] = nextAlpha * 255;
    }

    point(x, y, rgba, size = 1, erase = false) {
        this.brush(x, y, rgba, size, 1, 1, erase, "square");
    }

    /** Paint adds opacity; only the eraser removes opacity. */
    brush(x, y, rgba, size = 1, hardness = 1, force = 1,
        erase = false, shape = "circle") {
        const radius = size / 2;
        const left = x - Math.floor(size / 2);
        const top = y - Math.floor(size / 2);
        const centerX = x - (size % 2 === 0 ? 0.5 : 0);
        const centerY = y - (size % 2 === 0 ? 0.5 : 0);
        for (let py = top; py < top + size; py++) {
            for (let px = left; px < left + size; px++) {
                if (!this.canPaint(px, py)) {
                    continue;
                }
                let coverage = 1;
                if (size > 1) {
                    const distanceX = Math.abs(px - centerX) / radius;
                    const distanceY = Math.abs(py - centerY) / radius;
                    const distance = shape === "square" ?
                        Math.max(distanceX, distanceY) :
                        Math.hypot(distanceX, distanceY);
                    if (distance > 1) {
                        continue;
                    }
                    if (hardness < 1) {
                        const inner = Math.max(0, hardness);
                        coverage = distance <= inner ? 1 :
                            (1 - distance) / (1 - inner);
                    }
                }
                this.blendPixel(px, py, rgba, coverage * force, erase);
            }
        }
    }

    brushLine(x0, y0, x1, y1, rgba, size = 1, hardness = 1,
        force = 1, erase = false, shape = "circle") {
        const dx = Math.abs(x1 - x0);
        const dy = Math.abs(y1 - y0);
        const stepX = x0 < x1 ? 1 : -1;
        const stepY = y0 < y1 ? 1 : -1;
        let error = dx - dy;
        while (true) {
            this.brush(x0, y0, rgba, size, hardness, force,
                erase, shape);
            if (x0 === x1 && y0 === y1) {
                break;
            }
            const twice = error * 2;
            if (twice > -dy) {
                error -= dy;
                x0 += stepX;
            }
            if (twice < dx) {
                error += dx;
                y0 += stepY;
            }
        }
    }

    line(x0, y0, x1, y1, rgba, size = 1, erase = false) {
        let dx = Math.abs(x1 - x0);
        let dy = Math.abs(y1 - y0);
        const stepX = x0 < x1 ? 1 : -1;
        const stepY = y0 < y1 ? 1 : -1;
        let error = dx - dy;
        while (true) {
            this.point(x0, y0, rgba, size, erase);
            if (x0 === x1 && y0 === y1) {
                break;
            }
            const twice = error * 2;
            if (twice > -dy) {
                error -= dy;
                x0 += stepX;
            }
            if (twice < dx) {
                error += dx;
                y0 += stepY;
            }
        }
    }

    rectangle(x0, y0, x1, y1, rgba, filled = false, size = 1) {
        const left = Math.min(x0, x1);
        const right = Math.max(x0, x1);
        const top = Math.min(y0, y1);
        const bottom = Math.max(y0, y1);
        for (let y = top; y <= bottom; y++) {
            for (let x = left; x <= right; x++) {
                if (filled || y === top || y === bottom ||
                    x === left || x === right) {
                    this.point(x, y, rgba, filled ? 1 : size);
                }
            }
        }
    }

    ellipse(x0, y0, x1, y1, rgba, filled = false, size = 1) {
        const left = Math.min(x0, x1);
        const right = Math.max(x0, x1);
        const top = Math.min(y0, y1);
        const bottom = Math.max(y0, y1);
        const centerX = (left + right) / 2;
        const centerY = (top + bottom) / 2;
        const radiusX = Math.max(0.5, (right - left + 1) / 2);
        const radiusY = Math.max(0.5, (bottom - top + 1) / 2);
        const inside = (x, y) =>
            ((x - centerX) / radiusX) ** 2 +
            ((y - centerY) / radiusY) ** 2 <= 1;
        for (let y = top; y <= bottom; y++) {
            for (let x = left; x <= right; x++) {
                if (inside(x, y) && (filled ||
                    !inside(x - 1, y) || !inside(x + 1, y) ||
                    !inside(x, y - 1) || !inside(x, y + 1))) {
                    this.point(x, y, rgba, filled ? 1 : size);
                }
            }
        }
    }

    fill(x, y, rgba, erase = false) {
        if (!this.canPaint(x, y)) {
            return;
        }
        const pixels = this.activeLayer.pixels;
        const original = Array.from(pixels.slice(this.pixelIndex(x, y),
            this.pixelIndex(x, y) + 4));
        const replacement = erase ? [0, 0, 0, 0] : rgba;
        if (!erase && rgba[3] === 0 ||
            rgba[3] === 255 && original.every((value, i) =>
                value === replacement[i])) {
            return;
        }
        const visited = new Uint8Array(this.width * this.height);
        const stack = [y * this.width + x];
        while (stack.length) {
            const position = stack.pop();
            if (visited[position]) {
                continue;
            }
            visited[position] = 1;
            const px = position % this.width;
            const py = Math.floor(position / this.width);
            if (!this.canPaint(px, py)) {
                continue;
            }
            const offset = position * 4;
            if (!original.every((value, i) => pixels[offset + i] === value)) {
                continue;
            }
            this.blendPixel(px, py, rgba, 1, erase);
            if (px > 0) stack.push(position - 1);
            if (px < this.width - 1) stack.push(position + 1);
            if (py > 0) stack.push(position - this.width);
            if (py < this.height - 1) stack.push(position + this.width);
        }
    }

    selectRectangle(x0, y0, x1, y1, mode = "replace") {
        const left = Math.max(0, Math.min(x0, x1));
        const right = Math.min(this.width - 1, Math.max(x0, x1));
        const top = Math.max(0, Math.min(y0, y1));
        const bottom = Math.min(this.height - 1, Math.max(y0, y1));
        const result = mode === "add" && this.selection
            ? this.selection.slice()
            : new Uint8Array(this.width * this.height);
        for (let y = top; y <= bottom; y++) {
            for (let x = left; x <= right; x++) {
                result[y * this.width + x] = 1;
            }
        }
        this.selection = result;
        this.selectionAnchor = { x0: left, y0: top, x1: right, y1: bottom };
    }

    selectPolygon(points, mode = "replace") {
        if (!points.length) {
            return;
        }
        if (points.length < 3) {
            const point = points[0];
            this.selectRectangle(point.x, point.y, point.x, point.y, mode);
            return;
        }
        const selection = mode === "add" && this.selection ?
            this.selection.slice() : new Uint8Array(this.width * this.height);
        const minX = Math.max(0, Math.floor(Math.min(
            ...points.map(point => point.x))));
        const maxX = Math.min(this.width - 1, Math.ceil(Math.max(
            ...points.map(point => point.x))));
        const minY = Math.max(0, Math.floor(Math.min(
            ...points.map(point => point.y))));
        const maxY = Math.min(this.height - 1, Math.ceil(Math.max(
            ...points.map(point => point.y))));
        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                let inside = false;
                for (let i = 0, j = points.length - 1;
                    i < points.length; j = i++) {
                    const a = points[i];
                    const b = points[j];
                    const intersect = (a.y > y) !== (b.y > y) &&
                        x < (b.x - a.x) * (y - a.y) /
                        (b.y - a.y) + a.x;
                    if (intersect) {
                        inside = !inside;
                    }
                }
                if (inside) {
                    selection[y * this.width + x] = 1;
                }
            }
        }
        this.selection = selection;
        this.selectionAnchor = { x0: minX, y0: minY,
            x1: maxX, y1: maxY };
    }

    selectExtended(x, y, additive = false) {
        const anchor = this.selectionAnchor;
        if (!anchor) {
            this.selectRectangle(x, y, x, y, additive ? "add" : "replace");
            return;
        }
        const firstX = Math.min(anchor.x0, anchor.x1, x);
        const firstY = Math.min(anchor.y0, anchor.y1, y);
        const lastX = Math.max(anchor.x0, anchor.x1, x);
        const lastY = Math.max(anchor.y0, anchor.y1, y);
        this.selectRectangle(firstX, firstY, lastX, lastY,
            additive ? "add" : "replace");
        this.selectionAnchor = anchor;
    }

    selectAll() {
        this.selection = new Uint8Array(this.width * this.height).fill(1);
        this.selectionAnchor = {
            x0: 0, y0: 0, x1: this.width - 1, y1: this.height - 1,
        };
    }

    clearSelection() {
        this.commitFloating();
        this.selection = null;
        this.selectionAnchor = null;
    }

    selectedBounds() {
        if (!this.selection) {
            return { x: 0, y: 0, width: this.width, height: this.height };
        }
        let left = this.width;
        let top = this.height;
        let right = -1;
        let bottom = -1;
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                if (this.selection[y * this.width + x]) {
                    left = Math.min(left, x);
                    top = Math.min(top, y);
                    right = Math.max(right, x);
                    bottom = Math.max(bottom, y);
                }
            }
        }
        return right < left ? null : {
            x: left, y: top, width: right - left + 1,
            height: bottom - top + 1,
        };
    }

    copy() {
        const bounds = this.selectedBounds();
        if (!bounds) {
            return null;
        }
        const pixels = new Uint8ClampedArray(bounds.width * bounds.height * 4);
        for (let y = 0; y < bounds.height; y++) {
            for (let x = 0; x < bounds.width; x++) {
                const fromX = x + bounds.x;
                const fromY = y + bounds.y;
                if (this.selection && !this.selection[
                    fromY * this.width + fromX]) {
                    continue;
                }
                const from = this.pixelIndex(fromX, fromY);
                pixels.set(this.activeLayer.pixels.slice(from, from + 4),
                    (y * bounds.width + x) * 4);
            }
        }
        this.clipboard = { ...bounds, pixels };
        return this.clipboard;
    }

    cut() {
        if (this.activeLayer.locked) {
            return false;
        }
        const copied = this.copy();
        if (!copied) {
            return false;
        }
        this.change(() => {
            for (let y = copied.y; y < copied.y + copied.height; y++) {
                for (let x = copied.x; x < copied.x + copied.width; x++) {
                    if (this.canPaint(x, y)) {
                        this.activeLayer.pixels.fill(0,
                            this.pixelIndex(x, y), this.pixelIndex(x, y) + 4);
                    }
                }
            }
        });
        return true;
    }

    paste() {
        const source = this.clipboard;
        if (!source) {
            return false;
        }
        // Keep the original position when possible. Shift the copied region
        // into view before clipping it to a smaller destination canvas.
        const left = Math.max(0, Math.min(source.x,
            this.width - source.width));
        const top = Math.max(0, Math.min(source.y,
            this.height - source.height));
        const width = Math.min(source.width, this.width - left);
        const height = Math.min(source.height, this.height - top);
        this.change(() => {
            const layer = this.addLayer("Pasted pixels");
            for (let y = 0; y < height; y++) {
                const sourceOffset = y * source.width * 4;
                const destinationOffset = this.pixelIndex(left, top + y);
                layer.pixels.set(source.pixels.subarray(
                    sourceOffset, sourceOffset + width * 4),
                    destinationOffset);
            }
        });
        return true;
    }

    cloneFloating(value = this.floating) {
        if (!value) {
            return null;
        }
        return {
            ...value,
            sourcePixels: value.sourcePixels.slice(),
            sourceMask: value.sourceMask.slice(),
            pixels: value.pixels.slice(),
            mask: value.mask.slice(),
        };
    }

    beginFloating() {
        if (this.floating) {
            return true;
        }
        if (!this.selection || this.activeLayer.locked) {
            return false;
        }
        const bounds = this.selectedBounds();
        if (!bounds) {
            return false;
        }
        const pixels = new Uint8ClampedArray(
            bounds.width * bounds.height * 4);
        const mask = new Uint8Array(bounds.width * bounds.height);
        for (let y = 0; y < bounds.height; y++) {
            for (let x = 0; x < bounds.width; x++) {
                const source = (bounds.y + y) * this.width + bounds.x + x;
                const index = y * bounds.width + x;
                if (this.selection[source]) {
                    pixels.set(this.activeLayer.pixels.subarray(
                        source * 4, source * 4 + 4), index * 4);
                    mask[index] = 1;
                }
            }
        }
        this.floating = {
            layerId: this.activeLayerId,
            sourcePixels: this.activeLayer.pixels.slice(),
            sourceMask: this.selection.slice(),
            x: bounds.x, y: bounds.y,
            width: bounds.width, height: bounds.height,
            pixels, mask,
        };
        return true;
    }

    floatingLayerPixels() {
        const floating = this.floating;
        if (!floating) {
            return this.activeLayer.pixels;
        }
        const result = floating.sourcePixels.slice();
        for (let index = 0; index < floating.sourceMask.length; index++) {
            if (floating.sourceMask[index]) {
                result.fill(0, index * 4, index * 4 + 4);
            }
        }
        for (let y = 0; y < floating.height; y++) {
            for (let x = 0; x < floating.width; x++) {
                const index = y * floating.width + x;
                const px = floating.x + x;
                const py = floating.y + y;
                if (!floating.mask[index] || !this.inside(px, py)) {
                    continue;
                }
                const offset = this.pixelIndex(px, py);
                result.set(floating.pixels.subarray(index * 4,
                    index * 4 + 4), offset);
            }
        }
        return result;
    }

    updateFloatingSelection() {
        if (!this.floating) {
            return;
        }
        const floating = this.floating;
        const mask = new Uint8Array(this.width * this.height);
        for (let y = 0; y < floating.height; y++) {
            for (let x = 0; x < floating.width; x++) {
                if (floating.mask[y * floating.width + x] &&
                    this.inside(floating.x + x, floating.y + y)) {
                    mask[(floating.y + y) * this.width + floating.x + x] = 1;
                }
            }
        }
        this.selection = mask;
        this.selectionAnchor = {
            x0: floating.x, y0: floating.y,
            x1: floating.x + floating.width - 1,
            y1: floating.y + floating.height - 1,
        };
    }

    positionFloating(x, y) {
        if (!this.beginFloating()) {
            return false;
        }
        this.floating.x = Math.round(x);
        this.floating.y = Math.round(y);
        this.updateFloatingSelection();
        return true;
    }

    scaleFloating(x, y, width, height) {
        if (!this.beginFloating()) {
            return false;
        }
        const floating = this.floating;
        const newWidth = Math.max(1, Math.round(width));
        const newHeight = Math.max(1, Math.round(height));
        if (newWidth > 4096 || newHeight > 4096 ||
            newWidth * newHeight > 4194304) {
            return false;
        }
        const pixels = new Uint8ClampedArray(newWidth * newHeight * 4);
        const mask = new Uint8Array(newWidth * newHeight);
        for (let row = 0; row < newHeight; row++) {
            const oldY = Math.min(floating.height - 1,
                Math.floor(row * floating.height / newHeight));
            for (let column = 0; column < newWidth; column++) {
                const oldX = Math.min(floating.width - 1,
                    Math.floor(column * floating.width / newWidth));
                const from = oldY * floating.width + oldX;
                const to = row * newWidth + column;
                pixels.set(floating.pixels.subarray(from * 4,
                    from * 4 + 4), to * 4);
                mask[to] = floating.mask[from];
            }
        }
        Object.assign(floating, {
            x: Math.round(x), y: Math.round(y),
            width: newWidth, height: newHeight, pixels, mask,
        });
        this.updateFloatingSelection();
        return true;
    }

    flipFloating(horizontal = true) {
        if (!this.beginFloating()) {
            return false;
        }
        const floating = this.floating;
        const pixels = floating.pixels.slice();
        const mask = floating.mask.slice();
        for (let y = 0; y < floating.height; y++) {
            for (let x = 0; x < floating.width; x++) {
                const from = y * floating.width + x;
                const toX = horizontal ? floating.width - x - 1 : x;
                const toY = horizontal ? y : floating.height - y - 1;
                const to = toY * floating.width + toX;
                floating.pixels.set(pixels.subarray(from * 4,
                    from * 4 + 4), to * 4);
                floating.mask[to] = mask[from];
            }
        }
        this.updateFloatingSelection();
        return true;
    }

    rotateFloating(clockwise = true) {
        if (!this.beginFloating()) {
            return false;
        }
        const floating = this.floating;
        const width = floating.height;
        const height = floating.width;
        const pixels = new Uint8ClampedArray(width * height * 4);
        const mask = new Uint8Array(width * height);
        for (let y = 0; y < floating.height; y++) {
            for (let x = 0; x < floating.width; x++) {
                const from = y * floating.width + x;
                const toX = clockwise ? floating.height - y - 1 : y;
                const toY = clockwise ? x : floating.width - x - 1;
                const to = toY * width + toX;
                pixels.set(floating.pixels.subarray(from * 4,
                    from * 4 + 4), to * 4);
                mask[to] = floating.mask[from];
            }
        }
        Object.assign(floating, { width, height, pixels, mask });
        this.updateFloatingSelection();
        return true;
    }

    commitFloating() {
        if (!this.floating) {
            return false;
        }
        const layer = this.layers.find(entry =>
            entry.id === this.floating.layerId);
        if (layer) {
            layer.pixels = this.floatingLayerPixels();
        }
        this.floating = null;
        return true;
    }

    deleteSelection() {
        if (!this.selection || this.activeLayer.locked) {
            return false;
        }
        this.commitFloating();
        for (let index = 0; index < this.selection.length; index++) {
            if (this.selection[index]) {
                this.activeLayer.pixels.fill(0, index * 4,
                    index * 4 + 4);
            }
        }
        return true;
    }

    movePixels(dx, dy) {
        if (this.activeLayer.locked || (!dx && !dy)) {
            return;
        }
        const source = this.activeLayer.pixels.slice();
        const selection = this.selection;
        const result = this.activeLayer.pixels;
        const movedSelection = selection ?
            new Uint8Array(selection.length) : null;
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                const index = y * this.width + x;
                if (!selection || selection[index]) {
                    result.fill(0, index * 4, index * 4 + 4);
                }
            }
        }
        for (let y = 0; y < this.height; y++) {
            for (let x = 0; x < this.width; x++) {
                const index = y * this.width + x;
                if ((!selection || selection[index]) &&
                    this.inside(x + dx, y + dy)) {
                    const destination = (y + dy) * this.width + x + dx;
                    result.set(source.slice(index * 4, index * 4 + 4),
                        destination * 4);
                    if (movedSelection) {
                        movedSelection[destination] = 1;
                    }
                }
            }
        }
        if (movedSelection) {
            this.selection = movedSelection;
            if (this.selectionAnchor) {
                const anchor = this.selectionAnchor;
                this.selectionAnchor = {
                    x0: Math.max(0, Math.min(this.width - 1,
                        anchor.x0 + dx)),
                    x1: Math.max(0, Math.min(this.width - 1,
                        anchor.x1 + dx)),
                    y0: Math.max(0, Math.min(this.height - 1,
                        anchor.y0 + dy)),
                    y1: Math.max(0, Math.min(this.height - 1,
                        anchor.y1 + dy)),
                };
            }
        }
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = PixelImageDocument;
}
