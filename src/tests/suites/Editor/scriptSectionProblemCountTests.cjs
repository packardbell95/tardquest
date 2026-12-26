"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const filename = path.resolve(__dirname,
    "../../../scripts/editor/BAStardScriptSectionWorkspace.js");
const source = fs.readFileSync(filename, "utf8");
const updateLabels = vm.runInNewContext(
    `${source}\nBAStardScriptSectionWorkspace.prototype.` +
        "updateSectionOptionLabels"
);

test("script section problem counts use the correct singular or plural", () => {
    for (const [count, expected] of [
        [0, "• Map Load"],
        [1, "• Map Load (1 problem)"],
        [2, "• Map Load (2 problems)"],
    ]) {
        const section = {
            label: "Map Load",
            diagnostics: Array.from({ length: count }, () => ({})),
        };
        const option = { textContent: "" };
        updateLabels.call({
            sections: new Map([["mapLoad", section]]),
            sectionOptions: new Map([["mapLoad", option]]),
            current: "mapLoad",
            input: { value: "set amount to 1" },
        });
        assert.equal(option.textContent, expected);
    }
});
