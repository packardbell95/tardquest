"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(__dirname, "../../..");
const stylesheet = fs.readFileSync(
    path.join(projectRoot, "styles.css"), "utf8"
);
const gameHtml = fs.readFileSync(
    path.join(projectRoot, "game.html"), "utf8"
);

function stylesFor(selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const expression = new RegExp(`${escaped}\\s*\\{([^}]+)\\}`);
    const match = stylesheet.match(expression);
    assert.ok(match, `Missing CSS for ${selector}`);
    return match[1];
}

test("battle and BAStard overlays both cover the scene below its header",
    () => {
        for (const selector of [
            "#battlePresentationVideo", "#scriptViewportOverlay",
        ]) {
            const styles = stylesFor(selector);
            assert.match(styles, /position:\s*absolute;/);
            assert.match(styles, /top:\s*13px;/);
            assert.match(styles, /left:\s*0;/);
            assert.match(styles, /width:\s*100%;/);
            assert.match(styles, /height:\s*calc\(100% - 13px\);/);
            assert.match(styles, /object-fit:\s*cover;/);
            assert.match(styles, /pointer-events:\s*none;/);
            assert.doesNotMatch(styles, /object-fit:\s*contain;/);
        }
        const viewportBlocks = [...stylesheet.matchAll(
            /#viewport\s*\{([^}]+)\}/g
        )];
        assert.ok(viewportBlocks.some(([, block]) =>
            /overflow:\s*hidden;/.test(block)
        ));
    });

test("the game updates its stylesheet URL to avoid stale overlay CSS",
    () => {
        assert.match(gameHtml, /styles\.css\?v=viewport-overlay-cover-1/);
    });

test("cover fills the target width despite taller source aspect ratios",
    () => {
        const sourceWidth = 368;
        const sourceHeight = 348;
        const targetWidth = 368;
        const targetHeight = 335;
        const containedWidth = sourceWidth * Math.min(
            targetWidth / sourceWidth,
            targetHeight / sourceHeight
        );
        const coveredWidth = sourceWidth * Math.max(
            targetWidth / sourceWidth,
            targetHeight / sourceHeight
        );
        assert.ok(containedWidth < targetWidth);
        assert.ok(coveredWidth >= targetWidth);
    });
