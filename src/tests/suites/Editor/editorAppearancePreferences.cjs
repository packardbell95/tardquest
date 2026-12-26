"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname,
    "../../../scripts/editor/EditorEntityScripts.js"), "utf8");
const editorPage = fs.readFileSync(path.join(__dirname,
    "../../../editor.html"), "utf8");

function optionsFor(id) {
    const start = editorPage.indexOf(`<select id="${id}"`);
    assert.ok(start >= 0, `Expected a select named ${id}`);
    const end = editorPage.indexOf("</select>", start);
    const markup = editorPage.slice(start, end);
    return [...markup.matchAll(/<option value="([^"]+)"/g)]
        .map(entry => ({ value: entry[1] }));
}

function createHarness(initialPreferences = {}) {
    const values = new Map(Object.entries(initialPreferences));
    const elements = new Map();
    const listeners = new Map();
    for (const id of ["editorBAStardTheme", "editorBAStardFont",
        "editorBAStardFontSize", "editorBAStardAutocomplete",
        "editorBAStardThemePreview"]) {
        elements.set(id, {
            value: id === "editorBAStardFont" ? "dejavu" :
                id === "editorBAStardFontSize" ? "14" : "noctis",
            options: ["editorBAStardTheme", "editorBAStardFont",
                "editorBAStardFontSize"].includes(id) ? optionsFor(id) : [],
            checked: true,
            dataset: {},
            style: {
                setProperty(name, value) {
                    this[name] = value;
                },
            },
            addEventListener(eventName, callback) {
                listeners.set(`${id}:${eventName}`, callback);
            },
        });
    }
    const calls = [];
    const existingEditors = ["World", "Map", "Entity"].map(name => ({
        setTheme(theme) {
            calls.push([name, "theme", theme]);
        },
        setFont(font) {
            calls.push([name, "font", font]);
        },
        setFontSize(fontSize) {
            calls.push([name, "fontSize", fontSize]);
        },
        setAutocomplete(enabled) {
            calls.push([name, "autocomplete", enabled]);
        },
    }));
    const Editor = {};
    vm.runInNewContext(source, {
        Editor,
        document: {
            getElementById(id) {
                return elements.get(id) ?? null;
            },
        },
        localStorage: {
            getItem(key) {
                return values.get(key) ?? null;
            },
            setItem(key, value) {
                values.set(key, value);
            },
        },
        BAStardCodeEditor: {
            instances: new WeakMap(),
            activeEditors: new Set(existingEditors),
        },
    });
    return { Editor, elements, listeners, values, calls };
}

test("BAStard settings use safe defaults and update all existing editors", () => {
    const harness = createHarness();
    harness.Editor.initializeBAStardEditorPreferences();
    assert.equal(harness.Editor.codeEditorOptions.theme, "noctis");
    assert.equal(harness.Editor.codeEditorOptions.font, "dejavu");
    assert.equal(harness.Editor.codeEditorOptions.fontSize, 14);
    assert.equal(harness.Editor.codeEditorOptions.autocomplete, true);
    assert.equal(harness.calls.length, 12);

    harness.elements.get("editorBAStardTheme").value = "contrast";
    harness.listeners.get("editorBAStardTheme:change")();
    assert.equal(harness.Editor.codeEditorOptions.theme, "contrast");
    assert.equal(harness.elements.get("editorBAStardThemePreview")
        .dataset.theme, "contrast");
    assert.equal(harness.calls.filter(call => call[1] === "theme" &&
        call[2] === "contrast").length, 3);

    harness.elements.get("editorBAStardFont").value = "smilebasic";
    harness.listeners.get("editorBAStardFont:change")();
    assert.equal(harness.Editor.codeEditorOptions.font, "smilebasic");
    assert.equal(harness.elements.get("editorBAStardThemePreview")
        .dataset.font, "smilebasic");
    assert.equal(harness.calls.filter(call => call[1] === "font" &&
        call[2] === "smilebasic").length, 3);

    harness.elements.get("editorBAStardFontSize").value = "20";
    harness.listeners.get("editorBAStardFontSize:change")();
    assert.equal(harness.Editor.codeEditorOptions.fontSize, 20);
    assert.equal(harness.elements.get("editorBAStardThemePreview")
        .style["--bce-font-size"], "20px");
    assert.equal(harness.calls.filter(call => call[1] === "fontSize" &&
        call[2] === 20).length, 3);

    harness.elements.get("editorBAStardAutocomplete").checked = false;
    harness.listeners.get("editorBAStardAutocomplete:change")();
    assert.equal(harness.Editor.codeEditorOptions.autocomplete, false);
    assert.equal(harness.calls.filter(call => call[1] === "autocomplete" &&
        call[2] === false).length, 3);
    assert.equal(harness.values.get("tardquest.editor.bastard.theme"),
        "contrast");
    assert.equal(harness.values.get("tardquest.editor.bastard.font"),
        "smilebasic");
    assert.equal(harness.values.get("tardquest.editor.bastard.fontSize"),
        "20");
    assert.equal(harness.values.get("tardquest.editor.bastard.autocomplete"),
        "false");
    const newOptions = harness.Editor.getBAStardCodeEditorOptions();
    assert.equal(newOptions.theme, "contrast");
    assert.equal(newOptions.font, "smilebasic");
    assert.equal(newOptions.fontSize, 20);
    assert.equal(newOptions.autocomplete, false);
});

test("BAStard settings restore stored preferences and reject unknown themes", () => {
    const stored = {
        "tardquest.editor.bastard.theme": "monokai",
        "tardquest.editor.bastard.font": "smilebasic",
        "tardquest.editor.bastard.fontSize": "24",
        "tardquest.editor.bastard.autocomplete": "false",
    };
    const first = createHarness(stored);
    first.Editor.initializeBAStardEditorPreferences();
    assert.equal(first.elements.get("editorBAStardTheme").value, "monokai");
    assert.equal(first.elements.get("editorBAStardFont").value,
        "smilebasic");
    assert.equal(first.elements.get("editorBAStardFontSize").value, "24");
    assert.equal(first.elements.get("editorBAStardAutocomplete").checked, false);
    assert.equal(first.elements.get("editorBAStardThemePreview")
        .dataset.theme, "monokai");
    assert.equal(first.elements.get("editorBAStardThemePreview")
        .dataset.font, "smilebasic");
    assert.equal(first.elements.get("editorBAStardThemePreview")
        .style["--bce-font-size"], "24px");
    assert.equal(first.Editor.getBAStardCodeEditorOptions().theme, "monokai");
    assert.equal(first.Editor.getBAStardCodeEditorOptions().font,
        "smilebasic");
    assert.equal(first.Editor.getBAStardCodeEditorOptions().fontSize, 24);
    assert.equal(first.Editor.getBAStardCodeEditorOptions().autocomplete, false);

    const unknown = createHarness({
        "tardquest.editor.bastard.theme": "nonexistent",
        "tardquest.editor.bastard.font": "nonexistent",
        "tardquest.editor.bastard.fontSize": "500",
    });
    unknown.Editor.initializeBAStardEditorPreferences();
    assert.equal(unknown.Editor.codeEditorOptions.theme, "noctis");
    assert.equal(unknown.Editor.codeEditorOptions.font, "dejavu");
    assert.equal(unknown.Editor.codeEditorOptions.fontSize, 14);

    // Removed themes use the new default without rewriting stored values.
    const removed = createHarness({
        "tardquest.editor.bastard.theme": "dark",
    });
    removed.Editor.initializeBAStardEditorPreferences();
    assert.equal(removed.Editor.codeEditorOptions.theme, "noctis");
    assert.equal(removed.values.get("tardquest.editor.bastard.theme"),
        "dark");
});

test("font size selector stays beside the font and scales code typography", () => {
    const css = fs.readFileSync(path.join(__dirname,
        "../../../assets/editor/code-editor.css"), "utf8");
    const interfaceCss = fs.readFileSync(path.join(__dirname,
        "../../../assets/editor/interface.css"), "utf8");
    const sizes = optionsFor("editorBAStardFontSize")
        .map(option => Number(option.value));
    assert.deepEqual(sizes, [10, 12, 14, 16, 18, 20, 22, 24]);
    assert.ok(editorPage.indexOf('id="editorBAStardFontSize"') >
        editorPage.indexOf('id="editorBAStardFont"'));
    assert.match(editorPage, /aria-label="Font size"/);
    assert.match(css, /font: var\(--bce-font-size\)\/1\.57142857/);
    assert.match(interfaceCss, /select\.editor-font-size-select/);
});

test("all requested palettes have selectors and independent syntax colors", () => {
    const css = fs.readFileSync(path.join(__dirname,
        "../../../assets/editor/code-editor.css"), "utf8");
    const themes = ["monokai", "cobalt", "noctis", "doki",
        "deepdark-material", "matrix", "tiny-light", "amethyst",
        "hello-kitty", "turbo-cpp", "ansi", "hot-dog-stand",
        "solarized-light", "gruvbox-light", "eclipse-classic"];
    const options = optionsFor("editorBAStardTheme")
        .map(option => option.value);
    for (const theme of themes) {
        assert.ok(options.includes(theme), `${theme} missing from Settings`);
        assert.ok(css.includes(`data-theme="${theme}"`),
            `${theme} missing from stylesheet`);
    }
    assert.match(css, /fonts\/smilebasic\.woff/);
    assert.ok(! options.includes("dark"),
        "The redundant Dark option should not appear in Settings");
    assert.equal(options.filter(theme => theme === "noctis").length, 1);
    for (const theme of ["solarized-light", "gruvbox-light",
        "eclipse-classic"]) {
        const selector = `.bastard-code-editor[data-theme="${theme}"]`;
        const start = css.indexOf(selector);
        assert.ok(start >= 0, `${theme} has a matching stylesheet rule`);
        const rule = css.slice(start, css.indexOf("}", start));
        for (const property of ["background", "foreground", "muted",
            "keyword", "string", "number", "reference", "comment",
            "operator", "border", "error", "error-background",
            "selection"]) {
            assert.ok(rule.includes(`--bce-${property}:`),
                `${theme} is missing ${property}`);
        }
        assert.match(rule, /color-scheme: light;/);
    }
});
