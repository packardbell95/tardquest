"use strict";

/** Export Image-based Sprite frames without modifying World definitions. */
class SpriteImageExport {
    static safeName(value) {
        return String(value ?? "sprite").replace(/[^A-Za-z0-9_-]+/g, "-")
            .replace(/^-+|-+$/g, "").slice(0, 80) || "sprite";
    }

    static plan(sprite, images, options = {}) {
        if (!sprite || !Array.isArray(sprite.lods) ||
            !sprite.lods.length) {
            throw new TypeError("Select a Sprite to export.");
        }
        const lodIndex = Number(options.lodIndex ?? 0);
        const directionIndex = Number(options.directionIndex ?? 0);
        const directional = sprite.directional === true;
        const validLod = Number.isInteger(lodIndex) && lodIndex >= 0 &&
            lodIndex < sprite.lods.length;
        const validDirection = Number.isInteger(directionIndex) &&
            directionIndex >= 0 && directionIndex <
            (directional ? 8 : 1);
        if (!validLod || !validDirection) {
            throw new RangeError("Select an existing LOD and direction.");
        }
        const names = options.animationName === "*" ||
            options.animationName === undefined ?
            Object.keys(sprite.animations ?? {}) : [options.animationName];
        if (!names.length || names.some(name =>
            !Object.hasOwn(sprite.animations ?? {}, name))) {
            throw new RangeError("Select an existing animation.");
        }
        const frames = [];
        const animations = [];
        for (const name of names) {
            const animation = sprite.animations[name];
            const sources = sprite.lods[lodIndex].frames?.[name];
            if (!Array.isArray(sources) || !sources.length) {
                throw new RangeError(`Animation ${name} has no frames.`);
            }
            animations.push({
                name, frameDurationMs: animation.frameDurationMs,
                loop: animation.loop, firstFrame: frames.length,
                frameCount: sources.length,
            });
            sources.forEach((source, index) => {
                const view = directional ?
                    source?.directions?.[directionIndex] : source;
                const imageId = view?.imageId;
                const image = images?.[imageId];
                if (!image || !Number.isInteger(image.width) ||
                    !Number.isInteger(image.height) ||
                    image.width < 1 || image.height < 1 || !image.src) {
                    throw new Error(`${name} frame ${index + 1} ` +
                        "references a missing or invalid Image.");
                }
                frames.push({
                    animation: name, index, imageId,
                    src: image.src, width: image.width,
                    height: image.height,
                });
            });
        }
        return {
            spriteId: sprite.id, spriteName: sprite.name ?? sprite.id,
            lodIndex, directionIndex, directional, animations, frames,
        };
    }

    static layout(plan, options = {}) {
        const count = plan.frames?.length ?? 0;
        if (!count) {
            throw new RangeError("No frames to export.");
        }
        const columns = Number(options.columns ??
            Math.ceil(Math.sqrt(count)));
        const padding = Number(options.padding ?? 0);
        if (!Number.isInteger(columns) || columns < 1 ||
            columns > 512 || !Number.isInteger(padding) ||
            padding < 0 || padding > 64) {
            throw new RangeError("Columns or padding are out of range.");
        }
        const cellWidth = Math.max(...plan.frames.map(f => f.width));
        const cellHeight = Math.max(...plan.frames.map(f => f.height));
        const usedColumns = Math.min(columns, count);
        const rows = Math.ceil(count / usedColumns);
        const width = usedColumns * cellWidth +
            Math.max(0, usedColumns - 1) * padding;
        const height = rows * cellHeight +
            Math.max(0, rows - 1) * padding;
        // Keep exports within broadly supported Canvas sizes and memory budgets.
        if (width > 16384 || height > 16384 ||
            width * height > 67108864) {
            throw new RangeError("The Sprite Sheet is too large to export.");
        }
        const frames = plan.frames.map((frame, index) => ({
            animation: frame.animation, frameIndex: frame.index,
            imageId: frame.imageId,
            x: index % usedColumns * (cellWidth + padding),
            y: Math.floor(index / usedColumns) * (cellHeight + padding),
            width: frame.width, height: frame.height,
        }));
        return {
            width, height, columns: usedColumns, rows,
            cellWidth, cellHeight, padding, frames,
        };
    }

    static async loadFrames(plan, load = this.loadImage) {
        const images = new Map();
        for (const frame of plan.frames) {
            if (!images.has(frame.imageId)) {
                const image = await load(frame);
                if (!image || image.width !== frame.width ||
                    image.height !== frame.height) {
                    throw new Error(`Cannot decode Image ${frame.imageId} ` +
                        "at its declared dimensions.");
                }
                images.set(frame.imageId, image);
            }
        }
        return images;
    }

    static async loadImage(frame) {
        const image = new Image();
        image.src = frame.src;
        await image.decode();
        return image;
    }

    static canvas(width, height) {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) {
            throw new Error("The browser cannot create a 2D canvas.");
        }
        context.imageSmoothingEnabled = false;
        return { canvas, context };
    }

    static toPng(canvas) {
        return new Promise((resolve, reject) => {
            canvas.toBlob(blob => {
                if (blob) {
                    resolve(blob);
                } else {
                    reject(new Error("PNG export failed."));
                }
            }, "image/png");
        });
    }

    static manifest(plan, layout = null) {
        return {
            format: "tardquest-sprite-export-1",
            spriteId: plan.spriteId, spriteName: plan.spriteName,
            lodIndex: plan.lodIndex,
            directionIndex: plan.directionIndex,
            animations: plan.animations.map(animation => ({ ...animation })),
            ...(layout ? {
                sheet: {
                    width: layout.width, height: layout.height,
                    columns: layout.columns, rows: layout.rows,
                    cellWidth: layout.cellWidth,
                    cellHeight: layout.cellHeight, padding: layout.padding,
                    filename: "sprite.png",
                },
            } : {}),
            frames: plan.frames.map((frame, index) => ({
                animation: frame.animation,
                frameIndex: frame.index, imageId: frame.imageId,
                ...(layout ? {
                    x: layout.frames[index].x,
                    y: layout.frames[index].y,
                    width: frame.width, height: frame.height,
                } : {
                    filename: this.framePath(frame),
                    width: frame.width, height: frame.height,
                }),
            })),
        };
    }

    static framePath(frame) {
        const name = this.safeName(frame.animation);
        const index = String(frame.index + 1).padStart(4, "0");
        return `frames/${name}-${index}.png`;
    }

    static async build(plan, options = {}, dependencies = {}) {
        const mode = options.mode ?? "sheet";
        if (!["sheet", "sheet-zip", "frames-zip"].includes(mode)) {
            throw new RangeError("Unknown Sprite export format.");
        }
        const loaded = await this.loadFrames(plan, dependencies.loadImage ??
            (frame => this.loadImage(frame)));
        const createCanvas = dependencies.createCanvas ??
            ((width, height) => this.canvas(width, height));
        const encode = dependencies.encode ??
            (canvas => this.toPng(canvas));
        const createZip = dependencies.createZip ??
            (entries => TardQuestZipArchive.create(entries));
        const basename = this.safeName(plan.spriteId);
        if (mode === "frames-zip") {
            const entries = [];
            for (const frame of plan.frames) {
                const { canvas, context } = createCanvas(frame.width,
                    frame.height);
                context.imageSmoothingEnabled = false;
                context.drawImage(loaded.get(frame.imageId), 0, 0);
                entries.push({
                    path: this.framePath(frame), data: await encode(canvas),
                });
            }
            entries.push({
                path: "sprite.json",
                data: JSON.stringify(this.manifest(plan), null, 4),
            });
            return {
                blob: await createZip(entries),
                filename: `${basename}-frames.zip`,
            };
        }
        const layout = this.layout(plan, options);
        const { canvas, context } = createCanvas(layout.width,
            layout.height);
        context.imageSmoothingEnabled = false;
        plan.frames.forEach((frame, index) => {
            const rect = layout.frames[index];
            context.drawImage(loaded.get(frame.imageId), rect.x, rect.y);
        });
        const png = await encode(canvas);
        if (mode === "sheet") {
            return { blob: png, filename: `${basename}-sheet.png` };
        }
        const entries = [
            { path: "sprite.png", data: png },
            {
                path: "sprite.json",
                data: JSON.stringify(this.manifest(plan, layout), null, 4),
            },
        ];
        return {
            blob: await createZip(entries),
            filename: `${basename}-sheet.zip`,
        };
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = SpriteImageExport;
}
