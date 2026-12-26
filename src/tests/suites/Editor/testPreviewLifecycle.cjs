"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { element: domElement } = require("../../helpers/editorDom.cjs");
const root = path.resolve(__dirname, "../../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function harness(preselected = false) {
    const control = extra => domElement("div", { addEventListener(type, callback) {
        this[type] = callback;
    }, getClientRects: () => [{}],
        focus() { this.focused = true; }, ...extra });
    const sent = [], output = [], commands = [];
    let retired = 0, authored = { name: "Unsaved", maps: [{ id: "map" }] };
    const proxy = { postMessage: message => (message.type === "apply-world"
        ? sent : commands).push(message),
        focus() { this.focusCount = (this.focusCount ?? 0) + 1; },
        TardQuestEditorPreviewRuntime: { retire() { retired++; } } };
    const elements = {
        tabTest: control({ checked: preselected }),
        tabMap: control({ checked: !preselected }),
        testPreviewStatus: control({}),
        testPreviewFrame: control({ src: "about:blank", hidden: true,
            contentWindow: proxy, getAttribute(name) { return this[name]; } }),
        clearScriptPreviewOutput: control({}),
        testPreviewPane: control({ clientWidth: 800, clientHeight: 700 }),
        testPreviewStage: control({}),
        entityKnowledgeDebug: control({ open: true }),
        knowledgeDebugSelection: control({}),
        knowledgeDebugEntity: control({}),
        knowledgeDebugStatus: control({}),
        knowledgeDebugCanvas: control({}),
        knowledgeMapAndLegend: control({}),
        knowledgeDebugLegend: control({}),
        knowledgeDebugInfo: control({}),
        editorStatusPosition: control({}),
        editorStatusContext: control({}),
        editorStatusDimensions: control({}),
    };
    elements.knowledgeDebugLegend.append(domElement("ul"));
    const context = vm.createContext({ console, URL, structuredClone,
        window: { location: { href: "file:///editor.html", origin: "null" },
            addEventListener() {} },
        document: { getElementById: id => elements[id] ?? null,
            createElement: () => control({}),
            createTextNode: text => domElement("span", { textContent: text }),
            querySelectorAll: () => [elements.tabMap, elements.tabTest] },
        ResizeObserver: class {
            observe(element) { this.element = element; }
            disconnect() { this.element = null; }
        },
        TardQuestWorldPackage: { createPreviewBundle: worldData => ({
            worldData: structuredClone(worldData), assets: [],
        }) },
    });
    vm.runInContext(read("scripts/EditorPreviewProtocol.js") +
        read("scripts/editor/Editor.js") +
        read("scripts/editor/EditorTestPanel.js") +
        "\nthis.editor = Editor; this.protocol = EditorPreviewProtocol;", context);
    const editor = context.editor;
    editor.world = { maps: [{ id: "map" }], getMap: () => null };
    editor.currentMapId = "map";
    editor.getAuthoredWorldData = () => authored;
    editor.clearScriptPreviewOutput = () => output.splice(0);
    editor.appendScriptPreviewOutput = message => output.push(message);
    editor.initializeTestPreviewControls();
    const select = isTest => {
        elements.tabTest.checked = isTest; elements.tabMap.checked = !isTest;
        (isTest ? elements.tabTest : elements.tabMap).change();
    };
    const receive = (type, sessionId = editor.testPreview.sessionId, requestId = null, payload = {}) => {
        editor.handleTestPreviewMessage({ source: proxy, origin: "null",
            data: context.protocol.createMessage(type, payload, requestId, sessionId) });
    };
    return { editor, elements, sent, commands, output, select, receive, context,
        setAuthored(value) { authored = value; }, get retired() { return retired; } };
}

test("Test entry snapshots unsaved authoring, applies once fresh, exit clears runtime bookkeeping", () => {
    const h = harness();
    h.select(true);
    const id = h.editor.testPreview.sessionId;
    assert.equal(new URL(h.elements.testPreviewFrame.src).searchParams.get("previewSessionId"), id);
    h.setAuthored({ name: "Changed after entry" });
    h.receive("ready");
    assert.equal(h.editor.testPreview.isReady, false);
    assert.equal(h.sent.length, 1);
    assert.equal(h.sent[0].payload.preserveState, false);
    assert.equal(h.sent[0].payload.startMapId, "map");
    assert.equal(h.sent[0].payload.worldData.name, "Unsaved");
    h.receive("world-applied", id, h.sent[0].requestId, { mapName: "Hall" });
    assert.equal(h.editor.testPreview.isReady, true);
    const url = h.elements.testPreviewFrame.src;
    h.select(true); h.editor.queueTestPreviewWorldUpdate(); h.receive("ready");
    assert.equal(h.sent.length, 1);
    assert.equal(h.elements.testPreviewFrame.src, url);
    h.output.push("example"); h.elements.clearScriptPreviewOutput.click();
    assert.equal(h.output.length, 0);
    h.select(false);
    for (const key of ["isActive", "isRunning", "isReady", "documentReady", "updateQueued"]) {
        assert.equal(h.editor.testPreview[key], false, key);
    }
    for (const key of ["sessionId", "pendingMode", "activeRequestId", "entryPayload"]) {
        assert.equal(h.editor.testPreview[key], null, key);
    }
    assert.equal(h.elements.testPreviewFrame.src, "about:blank");
    assert.equal(h.elements.testPreviewFrame.hidden, true);
    assert.equal(h.editor.startTestPreview(), false);
});

test("rapid re-entry rejects every retired message even with the same WindowProxy", () => {
    const h = harness(true);
    const first = h.editor.testPreview.sessionId;
    h.select(true);
    assert.equal(h.editor.testPreview.sessionId, first, "preselected Test starts only once");
    h.receive("ready");
    const oldRequest = h.sent[0].requestId;
    h.select(false); h.select(true);
    const second = h.editor.testPreview.sessionId;
    assert.notEqual(first, second);
    for (const type of ["ready", "world-applied", "error", "script-output",
        "preview-state", "knowledge-snapshot"]) {
        h.receive(type, first, oldRequest, { message: "stale", mapName: "Old" });
    }
    h.receive("ready", null);
    assert.equal(h.editor.testPreview.statusMessage, "Loading preview…");
    assert.equal(h.output.length, 0);
    assert.equal(h.sent.length, 1);
    assert.equal(h.editor.testPreview.playerPosition, null);
    assert.equal(h.editor.testPreview.knowledgeSnapshot, null);
    h.receive("ready");
    h.receive("world-applied", second, oldRequest, { mapName: "Wrong request" });
    assert.equal(h.editor.testPreview.isReady, false);
    h.receive("world-applied", second, h.sent[1].requestId, { mapName: "New" });
    assert.match(h.editor.testPreview.statusMessage, /Previewing New/);
});

test("bundle and apply failures unload the game and require a new entry after repair", () => {
    const h = harness();
    h.editor.getAuthoredWorldData = () => { throw new Error("Fix the Sprite image"); };
    h.select(true);
    assert.match(h.editor.testPreview.statusMessage, /Preview failed: Fix the Sprite image/);
    assert.match(h.elements.knowledgeDebugStatus.textContent,
        /Preview failed: Fix the Sprite image/);
    assert.equal(h.elements.editorStatusPosition.textContent.trim(), "");
    assert.equal(h.editor.testPreview.isRunning, false);
    assert.equal(h.elements.testPreviewFrame.src, "about:blank");
    h.editor.getAuthoredWorldData = () => ({ name: "Repaired" });
    h.select(true);
    assert.equal(h.editor.testPreview.sessionId, null);
    h.select(false); h.select(true); h.receive("ready");
    h.receive("error", h.editor.testPreview.sessionId, h.sent[0].requestId,
        { message: "Texture could not be loaded" });
    assert.match(h.editor.testPreview.statusMessage, /Texture could not be loaded/);
    assert.equal(h.elements.testPreviewFrame.src, "about:blank");
    h.select(false); h.select(true); h.receive("ready");
    assert.equal(h.sent[1].payload.preserveState, false);
});

test("iframe bridge stamps every message and rejects other sessions; retirement suppresses pending replies", async () => {
    const sent = [], applies = [], presentations = [];
    let resolveApply, retireCount = 0;
    const parent = { postMessage: message => sent.push(message) };
    const window = { parent, location: { origin: "null", search: "?editorPreview=1&previewSessionId=current" },
        addEventListener() {}, removeEventListener() {}, TardQuestEditorPreviewRuntime: {
            applyWorld(payload) { applies.push(payload); return new Promise(resolve => { resolveApply = resolve; }); },
            setPresentationActive: (...args) => presentations.push(args),
            retire() { retireCount++; },
        } };
    const context = vm.createContext({ window, URLSearchParams, console,
        clearInterval() {} });
    vm.runInContext(read("scripts/EditorPreviewProtocol.js") + read("scripts/game/EditorPreviewBridge.js") +
        "\nthis.bridge = EditorPreviewBridge; this.protocol = EditorPreviewProtocol;", context);
    const { bridge, protocol } = context;
    assert.equal(sent[0].sessionId, "current");
    const event = (type, sessionId) => ({ source: parent, origin: "null",
        data: protocol.createMessage(type, { active: true }, 1, sessionId) });
    await bridge.handleMessage(event("apply-world", "old"));
    await bridge.handleMessage(event("music-active", "old"));
    assert.equal(applies.length + presentations.length, 0);
    await bridge.handleMessage(event("music-active", "current"));
    assert.equal(presentations.length, 1);
    const pending = bridge.handleMessage(event("apply-world", "current"));
    bridge.sendMessage("script-output", { message: "current output" });
    assert.equal(sent[1].sessionId, "current");
    bridge.retire(); bridge.retire();
    resolveApply({ success: true }); await pending;
    assert.equal(retireCount, 1);
    assert.equal(sent.length, 2);
});

test("debug and player messages validate payloads, source, origin and session", () => {
    const h = harness(true);
    const state = h.editor.testPreview;
    const snapshot = { npcs: [{ id: "guard", name: "Guard" }],
        selectedId: "guard", belief: null, details: "Remaining steps: 0" };
    const player = { player: { x: 4, y: 7, mapId: "runtime-map" },
        viewport: { width: 696, height: 646 } };
    h.receive("preview-state", state.sessionId, null, player);
    assert.equal(state.playerPosition, null, "no state before world apply");
    h.receive("ready");
    h.receive("world-applied", state.sessionId, h.sent[0].requestId);
    assert.equal(h.elements.testPreviewStatus.hidden, true);
    assert.equal(h.commands.at(-1).type, "knowledge-active");
    h.receive("knowledge-snapshot", state.sessionId, null, snapshot);
    assert.equal(h.elements.knowledgeDebugSelection.hidden, false);
    assert.equal(h.elements.knowledgeDebugCanvas.hidden, true);
    assert.match(h.elements.knowledgeDebugStatus.textContent, /No belief data/);
    h.receive("preview-state", state.sessionId, null, player);
    assert.equal(h.elements.editorStatusPosition.textContent, "(4, 7)");
    assert.equal(h.editor.currentMapId, "map", "runtime map is display only");
    for (const override of [
        { source: {} }, { origin: "https://other.test" },
        { data: h.context.protocol.createMessage("preview-state",
            { ...player, player: { x: 99, y: 99, mapId: "old" } },
            null, "retired") },
    ]) {
        // Use a concrete origin here; file-origin previews intentionally allow
        // opaque origins but still require the correct frame and session.
        h.context.window.location.origin = "https://editor.test";
        h.editor.handleTestPreviewMessage({
            source: h.elements.testPreviewFrame.contentWindow,
            origin: "https://editor.test",
            data: h.context.protocol.createMessage("preview-state", {
                ...player, player: { x: 99, y: 99, mapId: "wrong" },
            }, null, state.sessionId), ...override,
        });
        assert.equal(h.elements.editorStatusPosition.textContent, "(4, 7)");
    }
    h.context.window.location.origin = "null";
    h.receive("knowledge-snapshot", state.sessionId, null,
        { ...snapshot, npcs: "invalid" });
    h.receive("preview-state", state.sessionId, null,
        { ...player, viewport: { width: -1, height: 100 } });
    assert.equal(state.knowledgeSnapshot, snapshot);
    assert.equal(h.elements.editorStatusPosition.textContent, "(4, 7)");
    h.elements.entityKnowledgeDebug.open = false;
    h.elements.entityKnowledgeDebug.toggle();
    assert.equal(h.commands.at(-1).payload.active, false);
    h.receive("preview-state", state.sessionId, null,
        { ...player, player: { x: 6, y: 8, mapId: "runtime-map" } });
    assert.equal(h.elements.editorStatusPosition.textContent, "(6, 8)");
    h.receive("preview-state", state.sessionId, null,
        { ...player, player: null });
    assert.equal(h.elements.editorStatusPosition.textContent.trim(), "");
    const observer = state.resizeObserver;
    h.select(false);
    assert.equal(observer.element, null);
    assert.equal(state.resizeObserver, null);
    assert.equal(state.knowledgeSnapshot, null);
    assert.equal(state.playerPosition, null);
    h.editor.updateEditorStatus({ x: 2, y: 3 });
    h.receive("preview-state", "retired", null, player);
    assert.equal(h.elements.editorStatusPosition.textContent, "(2, 3)");
});

test("belief payload validation bounds canvas data and preserves no-NPC states", () => {
    const h = harness();
    const protocol = h.context.protocol;
    const snapshot = { npcs: [{ id: "guard", name: "Guard" }],
        selectedId: "guard", details: "Revision 1", belief: {
            width: 2, height: 1, cells: [0, 1], hazards: [], route: [],
            goal: null, blocked: null, position: { x: 0, y: 0 },
        } };
    assert.equal(protocol.isKnowledgeSnapshot(snapshot), true);
    for (const change of [
        { width: Infinity }, { width: 1048577 }, { cells: [0, 9] },
        { cells: [0] }, { route: [{ x: 99, y: 0 }] },
        { goal: { x: 0, y: NaN } },
    ]) {
        assert.equal(protocol.isKnowledgeSnapshot({ ...snapshot,
            belief: { ...snapshot.belief, ...change } }), false);
    }
    assert.equal(protocol.isKnowledgeSnapshot({ ...snapshot,
        selectedId: "player" }), false);
    assert.equal(protocol.isKnowledgeSnapshot({ npcs: [], selectedId: null,
        belief: null, details: "" }), true);
});

test("bridge separates player heartbeat, belief activity and music; retires all resources", async () => {
    const messages = [], listeners = new Map(), timers = new Map();
    let nextTimer = 1, pathCalls = 0;
    const knowledge = { width: 3, height: 2, cells: [0, 1, 2, 1, 1, 1],
        hazards: new Map([["2,1", {}]]), revision: 1, unknown: "attempt",
        lastBlocked: { x: 2, y: 0, obstruction: "terrain" } };
    const guard = { placementId: "guard", name: "Guard", x: 1, y: 1,
        isActive: true, isAlive: true, knowledge,
        hasTarget: () => true, target: { x: 2, y: 1 } };
    const other = { ...guard, placementId: "other", name: "Other" };
    const player = { ...guard, placementId: "player", x: 0, y: 0 };
    const parent = { postMessage: message => messages.push(message) };
    const window = { parent,
        location: { origin: "https://editor.test",
            search: "?editorPreview=1&previewSessionId=current" },
        addEventListener: (type, callback) => listeners.set(type, callback),
        removeEventListener: type => listeners.delete(type),
        TardQuestEditorPreviewRuntime: {
            applyWorld: async () => ({ success: true }),
            setMusicActive() {}, retire() {},
        },
        TardQuestWorldRuntime: { player,
            map: { id: "map", entities: [guard, other, player],
                findBelievedPath() {
                    pathCalls++;
                    return [[1, 1], [2, 1]];
                } },
            scriptBridge: { entitySpawnerId: () => "director" },
        },
    };
    const context = vm.createContext({ window, URLSearchParams, console,
        document: { getElementById: () => ({ offsetWidth: 696,
            offsetHeight: 646, scrollWidth: 696, scrollHeight: 646,
            offsetLeft: 0, offsetTop: 0 }) },
        GameControl: { inputLocks: { inspect: () => [] } },
        setInterval: callback => { const id = nextTimer++;
            timers.set(id, callback); return id; },
        clearInterval: id => timers.delete(id),
    });
    vm.runInContext(read("scripts/EditorPreviewProtocol.js") +
        read("scripts/game/EditorPreviewBridge.js") +
        "\nthis.bridge = EditorPreviewBridge; this.protocol = EditorPreviewProtocol;",
        context);
    const { bridge, protocol } = context;
    const send = (type, payload) => bridge.handleMessage({ source: parent,
        origin: window.location.origin, data: protocol.createMessage(type,
            payload, 1, "current") });
    await send("apply-world", {});
    assert.equal(timers.size, 1);
    await send("knowledge-active", { active: true });
    let snapshot = messages.at(-1).payload;
    assert.equal(protocol.isKnowledgeSnapshot(snapshot), true);
    assert.equal(snapshot.npcs.length, 2, "the player is excluded");
    assert.equal(snapshot.selectedId, "guard");
    assert.equal(snapshot.diagnostics.unknownCells, 1);
    assert.equal(snapshot.diagnostics.unknownPolicy, "attempt");
    assert.equal(snapshot.diagnostics.revision, 1);
    assert.equal(snapshot.diagnostics.route.steps, 1);
    assert.equal(snapshot.diagnostics.remainingSteps, 0);
    assert.equal(snapshot.diagnostics.lastAllowance, null);
    const count = messages.length;
    bridge.refreshPreviewState();
    assert.equal(messages.length, count, "identical snapshots are not sent");
    // A map transition bypasses timer cadence even if coordinates match.
    window.TardQuestWorldRuntime.map.id = "next-map";
    listeners.get("tq-preview-map-ready")();
    const transition = messages.filter(message =>
        message.type === "preview-state").at(-1);
    assert.equal(transition.payload.mapId, "next-map");
    assert.equal(transition.payload.player.x, 0);
    assert.equal(transition.payload.player.y, 0);
    // Periodically republish state in case the initial message was missed.
    bridge.lastStateSentAtMs = Date.now() - 2000;
    bridge.refreshPreviewState();
    assert.equal(messages.filter(message =>
        message.type === "preview-state").at(-1).payload.mapId, "next-map");
    await send("knowledge-select", { entityId: "other" });
    assert.equal(messages.at(-1).payload.selectedId, "other");
    await send("music-active", { active: false });
    assert.equal(bridge.knowledgeDebug.active, true);
    await send("knowledge-active", { active: false });
    const calls = pathCalls;
    player.x = 2;
    bridge.refreshPreviewState();
    assert.equal(pathCalls, calls, "collapsed belief maps do not plan routes");
    assert.equal(messages.at(-1).type, "preview-state");
    assert.equal(messages.at(-1).payload.player.x, 2);
    player.x = NaN;
    bridge.refreshPreviewState();
    assert.equal(messages.at(-1).payload.player, null);
    assert.equal(messages.at(-1).payload.mapId,
        context.window.TardQuestWorldRuntime.map.id);
    await send("knowledge-active", { active: true });
    other.isActive = false;
    bridge.refreshPreviewState();
    assert.equal(messages.at(-1).payload.selectedId, "guard");
    guard.knowledge = null;
    bridge.refreshPreviewState();
    assert.equal(messages.at(-1).payload.belief, null);
    assert.equal(messages.at(-1).payload.diagnostics.unknownCells, null);
    guard.isAlive = false;
    bridge.refreshPreviewState();
    snapshot = messages.at(-1).payload;
    assert.equal(snapshot.npcs.length, 0);
    assert.equal(snapshot.selectedId, null);
    const finalCount = messages.length;
    bridge.retire();
    bridge.refreshPreviewState(true);
    assert.equal(messages.length, finalCount);
    assert.equal(timers.size, 0);
    assert.equal(listeners.size, 0);
});

const diagnosticsFixture = changes => ({
    revision: 0, unknownCells: 0, unknownPolicy: "avoid",
    goal: { x: 0, y: 0 }, route: { available: true, steps: 0 },
    lastBlocked: { x: 0, y: 1, obstruction: "wall; <b>literal</b>" },
    remainingSteps: 0, lastAllowance: 0, spawner: "director; <script>",
    movementOwner: null,
    sequences: [{ owner: "global; sequence", locked: true,
        tasks: [{ kind: "move; <b>", outcome: "running" }] }],
    inputLocks: [{ owner: "global; lock", movement: true, actions: false }],
    ...changes,
});

test("NPC diagnostic fields validate and render without parsing legacy prose", () => {
    const h = harness(true);
    assert.equal(h.elements.knowledgeDebugLegend.querySelector("ul").children.length, 8);
    assert.equal(h.elements.knowledgeMapAndLegend.hidden, true);
    const diagnostic = diagnosticsFixture();
    assert.equal(h.context.protocol.isKnowledgeDiagnostics(diagnostic), true);
    h.receive("ready");
    h.receive("world-applied", h.editor.testPreview.sessionId,
        h.sent[0].requestId);
    const snapshot = { npcs: [{ id: "guard", name: "Guard" }],
        selectedId: "guard", belief: { width: 1, height: 2, cells: [1, 1],
            hazards: [], route: [], goal: null, blocked: null,
            position: { x: 0, y: 0 } }, diagnostics: diagnostic,
        details: "Revision 999; spawner: do not parse this string" };
    h.editor.drawTestKnowledgeMap = () => {};
    h.receive("knowledge-snapshot", h.editor.testPreview.sessionId, null,
        snapshot);
    const info = h.elements.knowledgeDebugInfo;
    const value = key => [...info.children[1].children,
        ...info.children[3].children].find(row => row.dataset.diagnostic === key)
        .children[1];
    assert.equal(info.hidden, false);
    assert.equal(h.elements.knowledgeMapAndLegend.hidden, false);
    assert.equal(value("revision").textContent, "0");
    assert.equal(value("unknownCells").textContent, "0");
    assert.equal(value("goal").textContent, "(0, 0)");
    assert.equal(value("route").textContent, "0 steps");
    assert.equal(value("lastAllowance").textContent, "0");
    assert.equal(value("spawner").textContent, "director; <script>");
    assert.equal(value("spawner").children.length, 0);
    assert.equal(value("movementOwner").textContent, "None");
    assert.match(value("sequences").textContent, /global; sequence.*move; <b>/);
    assert.equal(info.children[2].textContent, "Runtime (global)");
    assert.doesNotMatch(info.textContent, /999|do not parse/);
    h.receive("knowledge-snapshot", h.editor.testPreview.sessionId, null, {
        ...snapshot, diagnostics: diagnosticsFixture({ revision: null,
            unknownCells: null, unknownPolicy: null, sequences: [], inputLocks: [] }),
    });
    assert.equal(value("revision").textContent, "—");
    assert.equal(value("unknownCells").textContent, "—");
    assert.equal(value("sequences").textContent, "None");
    h.receive("knowledge-snapshot", h.editor.testPreview.sessionId, null,
        { ...snapshot, belief: null });
    assert.equal(info.hidden, true, "no belief data means no diagnostic table");
    assert.equal(h.elements.knowledgeMapAndLegend.hidden, true);
    assert.equal(info.children.length, 0);
    h.elements.knowledgeDebugEntity.value = "guard";
    h.elements.knowledgeDebugEntity.change();
    assert.equal(info.hidden, true, "selection clears old fields immediately");
    assert.equal(info.children.length, 0);
    for (const invalid of [
        { revision: -1 }, { unknownCells: NaN }, { lastAllowance: "none" },
        { goal: { x: Infinity, y: 0 } }, { route: { available: true, steps: null } },
        { unknownPolicy: "invalid" }, { sequences: {} },
        { sequences: Array(33).fill(diagnostic.sequences[0]) },
        { inputLocks: [{ owner: "lock", movement: "true", actions: false }] },
        { spawner: "x".repeat(4097) },
    ]) {
        assert.equal(h.context.protocol.isKnowledgeSnapshot({ ...snapshot,
            diagnostics: { ...diagnostic, ...invalid } }), false);
    }
    h.receive("knowledge-snapshot", h.editor.testPreview.sessionId, null,
        { npcs: [], selectedId: null, belief: null, diagnostics: null });
    assert.equal(info.hidden, true);
    assert.match(h.elements.knowledgeDebugStatus.textContent, /No active NPCs/);
});

test("pane focus requires a ready visible Test frame and changes no session state", () => {
    const h = harness(true);
    const pane = h.elements.testPreviewPane;
    const frame = h.elements.testPreviewFrame;
    pane.click({ target: pane });
    assert.equal(frame.focused, undefined, "loading does not focus");
    h.receive("ready");
    h.receive("world-applied", h.editor.testPreview.sessionId,
        h.sent[0].requestId);
    const sessionId = h.editor.testPreview.sessionId;
    assert.equal(frame.focused, true, "the new preview focuses as soon as ready");
    assert.equal(frame.contentWindow.focusCount, 1);
    pane.click({ target: pane });
    assert.equal(frame.focused, true);
    assert.equal(frame.contentWindow.focusCount, 2);
    pane.focus({ target: pane });
    assert.equal(frame.contentWindow.focusCount, 3);
    pane.click({ target: {} });
    assert.equal(frame.contentWindow.focusCount, 3, "descendant controls keep focus");
    assert.equal(h.editor.testPreview.sessionId, sessionId);
    assert.equal(h.sent.length, 1);
    frame.hidden = true;
    pane.click({ target: pane });
    assert.equal(frame.contentWindow.focusCount, 3);
    h.select(false);
    pane.click({ target: pane });
    assert.equal(frame.contentWindow.focusCount, 3, "retired sessions cannot focus");
});

test("live map identity is seeded on apply and survives missing coordinates",
    () => {
        const h = harness();
        h.select(true);
        h.receive("ready");
        const state = h.editor.testPreview;
        h.receive("world-applied", state.sessionId, h.sent[0].requestId, {
            mapId: "map", mapName: "Start",
        });
        assert.equal(state.activeMapId, "map");
        h.receive("preview-state", state.sessionId, null, {
            mapId: "castle", player: null, viewport: null,
        });
        assert.equal(state.activeMapId, "castle");
        assert.equal(state.playerPosition, null);
        h.receive("preview-state", state.sessionId, null, {
            mapId: null, player: null, viewport: null,
        });
        assert.equal(state.activeMapId, "castle");
        h.receive("preview-state", "retired", null, {
            mapId: "wrong", player: null, viewport: null,
        });
        assert.equal(state.activeMapId, "castle");
        h.select(false);
        assert.equal(state.activeMapId, null);
    }
);

test("live map footer click leaves Test before selecting the runtime map", () => {
    const h = harness();
    h.select(true);
    const calls = [];
    h.editor.getTestStatusMap = () => ({ id: "castle" });
    h.elements.tabMap.click = () => {
        calls.push("tabMap");
        h.select(false);
    };
    h.editor.selectMap = mapId => {
        assert.equal(h.editor.testPreview.isActive, false);
        calls.push(mapId);
    };
    h.elements.editorStatusContext.click();
    assert.deepEqual(calls, ["tabMap", "castle"]);
});

test("core Test bridge updates the actual map name and dimensions", () => {
    const h = harness();
    const start = { id: "map", regionId: "kingdom", name: "Bagel Square",
        width: 31, height: 11 };
    const field = { id: "field", regionId: "kingdom", name: "Mole Field",
        width: 31, height: 31 };
    const castle = { id: "castle", regionId: "kingdom",
        name: "Castle Interior", width: 21, height: 17 };
    const maps = [start, field, castle];
    h.editor.world = {
        maps, regions: [{ id: "kingdom", name: "Kingdom" }],
        getMap: id => maps.find(map => map.id === id) ?? null,
    };
    h.select(true);
    h.receive("ready");
    const state = h.editor.testPreview;
    h.receive("world-applied", state.sessionId, h.sent[0].requestId, {
        mapId: start.id, mapName: start.name,
    });
    assert.equal(h.elements.editorStatusContext.textContent,
        "Kingdom › Bagel Square");
    assert.equal(h.elements.editorStatusDimensions.value, "31 × 11");

    // Preserve coordinates across the transition to ensure that only
    // a change of map identity is sufficient to refresh the footer.
    for (const gameMap of [field, castle]) {
        h.receive("preview-state", state.sessionId, null, {
            mapId: gameMap.id,
            player: { x: 2, y: 3, mapId: gameMap.id },
            viewport: null,
        });
        assert.equal(h.elements.editorStatusContext.textContent,
            `Kingdom › ${gameMap.name}`);
        assert.equal(h.elements.editorStatusDimensions.value,
            `${gameMap.width} × ${gameMap.height}`);
        assert.equal(h.elements.editorStatusContext.disabled, false);
        assert.equal(h.editor.currentMapId, start.id);
    }

    h.elements.tabMap.click = () => h.select(false);
    h.editor.selectMap = id => {
        assert.equal(h.editor.testPreview.isActive, false);
        h.editor.currentMapId = id;
    };
    h.elements.editorStatusContext.click();
    assert.equal(h.editor.currentMapId, castle.id);
});
