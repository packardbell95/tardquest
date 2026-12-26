"use strict";

/** Sheet imports produce independent frames; sheet files are not World assets. */
class SpriteSheetExtraction {
    static layout(options) {
        const {
            width, height, frameWidth, frameHeight,
            marginX = 0, marginY = 0,
            spacingX = 0, spacingY = 0,
        } = options;
        const values = [width, height, frameWidth, frameHeight,
            marginX, marginY, spacingX, spacingY];
        const sizesValid = values.every(Number.isSafeInteger) &&
            [width, height, frameWidth, frameHeight].every(value =>
                value > 0) &&
            [marginX, marginY, spacingX, spacingY].every(value =>
                value >= 0);
        if (! sizesValid || frameWidth > width - 2 * marginX ||
            frameHeight > height - 2 * marginY) {
            throw new RangeError("Invalid sheet dimensions, frame size, " +
                "margins, or spacing.");
        }
        const columns = Math.floor((width - 2 * marginX + spacingX) /
            (frameWidth + spacingX));
        const rows = Math.floor((height - 2 * marginY + spacingY) /
            (frameHeight + spacingY));
        const count = columns * rows;
        if (! count || count > 512) {
            throw new RangeError("Select a frame size producing 1–512 " +
                "frames per import.");
        }
        const frames = [];
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) {
                frames.push({
                    row, column,
                    x: marginX + column * (frameWidth + spacingX),
                    y: marginY + row * (frameHeight + spacingY),
                    width: frameWidth,
                    height: frameHeight,
                });
            }
        }
        return { rows, columns, frames };
    }

    static async crop(image, frame) {
        const canvas = document.createElement("canvas");
        canvas.width = frame.width;
        canvas.height = frame.height;
        const context = canvas.getContext("2d", { alpha: true });
        if (! context) {
            throw new Error("Canvas rendering is unavailable.");
        }
        context.imageSmoothingEnabled = false;
        context.drawImage(image, frame.x, frame.y, frame.width,
            frame.height, 0, 0, frame.width, frame.height);
        return await new Promise((resolve, reject) => {
            canvas.toBlob(blob => {
                if (blob) {
                    resolve(blob);
                } else {
                    reject(new Error("Could not encode a frame as PNG."));
                }
            }, "image/png");
        });
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = SpriteSheetExtraction;
}
