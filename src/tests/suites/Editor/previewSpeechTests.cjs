"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");

function editorMusicHarness(savedSpeech = null) {
    const values = new Map();
    if (savedSpeech !== null) {
        values.set("tardquest.editor.speechSynthesisEnabled", savedSpeech);
    }
    const listeners = new Map();
    const control = (id, checked = false) => ({ id, checked, value: "",
        addEventListener(name, callback) {
            listeners.set(`${id}:${name}`, callback);
        } });
    const elements = {
        playEditorMapMusic: control("playEditorMapMusic", true),
        editorSpeechSynthesisEnabled:
            control("editorSpeechSynthesisEnabled", true),
        mapMusic: control("mapMusic"),
        tabTest: control("tabTest"),
    };
    const messages = [];
    const context = vm.createContext({
        console,
        localStorage: {
            getItem: key => values.get(key) ?? null,
            setItem: (key, value) => values.set(key, String(value)),
        },
        document: {
            getElementById: id => elements[id] ?? null,
            querySelector: () => null,
            querySelectorAll: selector => selector.includes("editor-tab")
                ? [elements.tabTest] : [],
            addEventListener() {},
        },
        EditorPreviewProtocol: {
            messageTypes: { musicActive: "music-active" },
            createMessage: (type, payload) => ({ type, payload }),
            getTargetOrigin: () => "*",
        },
        MapMusicPlayer: class {
            update() {}
            retry() {}
        },
        Option: class {},
        Editor: {
            world: {
                getMusicDefinition: () => null,
                getMusicDefinitions: () => [],
            },
            testPreview: { isRunning: true, documentReady: true, sessionId: "speech-session" },
            getCurrentMap: () => null,
            getTestPreviewElements: () => ({ $frame: { contentWindow: {
                postMessage: message => messages.push(message),
            } } }),
        },
    });
    vm.runInContext(fs.readFileSync(path.join(root,
        "scripts/editor/EditorMusic.js"), "utf8"), context);
    context.Editor.initializeEditorMusic();
    return { context, elements, listeners, messages, values };
}

test("editor speech preference defaults on, persists, and joins presentation state",
    () => {
    const harness = editorMusicHarness();
    assert.equal(harness.elements.editorSpeechSynthesisEnabled.checked, true);
    harness.elements.tabTest.checked = true;
    harness.context.Editor.synchronizeEditorMusic();
    assert.deepEqual(JSON.parse(JSON.stringify(harness.messages.at(-1))), {
        type: "music-active",
        payload: { active: true, speechEnabled: true },
    });

    harness.elements.editorSpeechSynthesisEnabled.checked = false;
    harness.listeners.get("editorSpeechSynthesisEnabled:change")();
    assert.equal(harness.values.get(
        "tardquest.editor.speechSynthesisEnabled"), "false");
    assert.deepEqual(JSON.parse(JSON.stringify(harness.messages.at(-1))), {
        type: "music-active",
        payload: { active: true, speechEnabled: false },
    });
    assert.equal(editorMusicHarness("false")
        .elements.editorSpeechSynthesisEnabled.checked, false);
});

function speechStateHarness(editorPreviewMode) {
    const source = fs.readFileSync(path.join(root, "game.html"), "utf8");
    const start = source.indexOf(
        "        function syncSpeechSynthesisState("
    );
    const end = source.indexOf("\n\n        let MAP", start);
    const synthesizer = {
        enabled: true,
        stops: 0,
        stop() { this.stops++; },
    };
    const context = vm.createContext({
        editorPreviewMode,
        editorPreviewSpeechSynthesisEnabled: true,
        standaloneSpeechSynthesisEnabled: true,
        SpeechSynthesizer: synthesizer,
    });
    vm.runInContext(source.slice(start, end), context);
    return { context, synthesizer };
}

test("preview speech follows Test activation and stops only on disable transitions",
    () => {
    const { context, synthesizer } = speechStateHarness(true);
    context.syncSpeechSynthesisState(false);
    assert.equal(synthesizer.enabled, false);
    assert.equal(synthesizer.stops, 1);
    context.syncSpeechSynthesisState(false);
    assert.equal(synthesizer.stops, 1);
    context.syncSpeechSynthesisState(true);
    assert.equal(synthesizer.enabled, true);
    context.editorPreviewSpeechSynthesisEnabled = false;
    context.syncSpeechSynthesisState(true);
    assert.equal(synthesizer.enabled, false);
    assert.equal(synthesizer.stops, 2);
});

test("standalone speech ignores editor preview preference", () => {
    const { context, synthesizer } = speechStateHarness(false);
    context.editorPreviewSpeechSynthesisEnabled = false;
    context.syncSpeechSynthesisState(false);
    assert.equal(synthesizer.enabled, true);
    context.standaloneSpeechSynthesisEnabled = false;
    context.syncSpeechSynthesisState(true);
    assert.equal(synthesizer.enabled, false);
    assert.equal(synthesizer.stops, 1);
});

test("preview bridge forwards speech preference with presentation activation",
    async () => {
    const calls = [];
    const parent = { postMessage() {} };
    const window = {
        parent,
        location: { origin: "https://editor.test", search: "?editorPreview=1&previewSessionId=speech-session" },
        addEventListener() {},
        TardQuestEditorPreviewRuntime: {
            applyWorld() {},
            setPresentationActive: (...args) => calls.push(args),
        },
    };
    const protocol = {
        messageTypes: { ready: "ready", musicActive: "music-active",
            applyWorld: "apply-world", worldApplied: "world-applied",
            error: "error" },
        isExpectedOrigin: origin => origin === window.location.origin,
        isMessage: (message, type = null) => Boolean(message) &&
            (type === null || message.type === type),
        createMessage: (type, payload, requestId) =>
            ({ type, payload, requestId }),
        getTargetOrigin: () => window.location.origin,
    };
    const context = vm.createContext({ window, URLSearchParams,
        EditorPreviewProtocol: protocol, console });
    vm.runInContext(fs.readFileSync(path.join(root,
        "scripts/game/EditorPreviewBridge.js"), "utf8"), context);
    context.activationEvent = {
        source: parent,
        origin: window.location.origin,
        data: { type: "music-active", sessionId: "speech-session",
            payload: { active: true, speechEnabled: false } },
    };
    await vm.runInContext(
        "EditorPreviewBridge.handleMessage(activationEvent)", context);
    assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
        [true, { speechEnabled: false }],
    ]);
});
