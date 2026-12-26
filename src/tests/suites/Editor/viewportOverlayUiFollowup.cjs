"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "../../..");
const read = filename => fs.readFileSync(
    path.join(root, filename), "utf8"
);

test("overlay removal confirms before changing the saved event list", () => {
    const source = read("scripts/editor/ViewportOverlayRepository.js");
    const handler = source.match(
        /deleteButton\.addEventListener\("click", \(\) => \{([\s\S]*?)\n                \}\);/
    );
    assert.ok(handler, "Remove Event click handler exists");
    assert.match(handler[1], /window\.confirm\(message\)/);
    assert.match(handler[1], /currentCue\.event/);
    assert.match(handler[1], /formatTime\(currentCue\.startMs\)/);
    assert.ok(handler[1].indexOf("window.confirm") <
        handler[1].indexOf("nextCues.splice"));
    assert.match(handler[1], /selectedCueIndex = -1/);
});

test("routine event changes do not emit a persistent success message", () => {
    const source = read("scripts/editor/ViewportOverlayRepository.js");
    assert.doesNotMatch(source, /Events updated\./);
    assert.match(source, /status\.textContent = "";\n            return true;/);
    assert.match(source, /Use a valid event ID and frame timestamp/);
});

test("removal buttons have explicit red and disabled gray styling", () => {
    const styles = read("assets/editor/interface.css");
    const overlays = read("scripts/editor/ViewportOverlayRepository.js");
    const backgrounds = read("scripts/editor/BackgroundRepository.js");
    assert.match(overlays, /"overlay-remove-event editor-colored-glyph-button"/);
    assert.match(styles, /\.overlay-event-row \.overlay-remove-event \{[^}]*background: #b51c28/s);
    assert.match(styles, /\.background-gradient-stop > \.background-stop-remove:disabled \{[^}]*background: #c7c7c7;[^}]*color: #888;[^}]*border: 1px solid #777;/s);
    assert.match(backgrounds, /\$remove\.disabled = background\.stops\.length <= 2/);
});

test("background projection field fits within its indented control column", () => {
    const styles = read("assets/editor/interface.css");
    const backgrounds = read("scripts/editor/BackgroundRepository.js");
    assert.match(backgrounds,
        /\$projection\.classList\.add\("background-projection-select"\)/);
    assert.match(styles,
        /\.background-appearance select\.background-projection-select \{[^}]*width: calc\(100% - 18\.4px - 0\.35rem\)/s);
});
