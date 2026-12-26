"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Preview = require("../../../scripts/editor/BattlePresentationPreview.js");

const root = path.resolve(__dirname, "../../..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");

const world = {
    getSpriteEffectDefinition(id) {
        return {
            shake: { id: "shake", name: "Shake", durationMs: 180 },
            flash: { id: "flash", name: "Flash", durationMs: 90 },
        }[id] ?? null;
    },
};
const definition = {
    id: "test", impactEvent: "impact", hitEffectId: "shake",
    missEffectId: "flash", eventEffects: [
        { event: "impact", effectId: "flash" },
        { event: "preflash", effectId: "flash" },
    ],
};
const overlay = {
    src: "data:video/webm;base64,AAAA",
    frameTimesMs: [0, 100, 200, 300, 400],
    cues: [
        { event: "preflash", startMs: 100 },
        { event: "impact", startMs: 200 },
    ],
};

test("combined preview reproduces impact and additional cue order", () => {
    const events = Preview.events(definition, overlay, "hit", 500);
    assert.deepEqual(events.map(e => [e.timeMs, e.effectId]), [
        [100, "flash"], [200, "shake"], [200, "flash"],
    ]);
    assert.equal(Preview.reactionAt(events, world, 50).effect, null);
    assert.equal(Preview.reactionAt(events, world, 105).effect.name,
        "Flash");
    // The extra cue effect wins when its timestamp equals the impact.
    assert.equal(Preview.reactionAt(events, world, 200).effect.name,
        "Flash");
    // An expired extra effect does not resume the previous shake.
    assert.equal(Preview.reactionAt(events, world, 299).effect, null);
});

test("an event with no effect does not interrupt an active reaction", () => {
    const events = [
        { timeMs: 0, effectId: "shake", impact: false },
        { timeMs: 40, effectId: null, impact: true },
    ];
    const active = Preview.reactionAt(events, world, 60);
    assert.equal(active.effect.name, "Shake");
    assert.equal(active.progress, 60 / 180);
    assert.equal(Preview.reactionAt(events, world, 200).effect, null);
});

test("miss omits extra cue reactions and uses the miss effect", () => {
    const events = Preview.events(definition, overlay, "miss", 500);
    assert.deepEqual(events.map(e => [e.timeMs, e.effectId]), [
        [200, "flash"],
    ]);
    assert.equal(Preview.reactionAt(events, world, 205).effect.name,
        "Flash");
});

test("missing impact cue falls back to video end", () => {
    const missing = { ...definition, impactEvent: "not-present" };
    const events = Preview.events(missing, overlay, "hit", 600);
    assert.equal(events.find(e => e.impact).timeMs, 600);
    assert.equal(Preview.reactionAt(events, world, 599).effect, null);
    assert.equal(Preview.reactionAt(events, world, 600).effect.name,
        "Shake");
});

test("no video, or no authored impact event, triggers at time zero", () => {
    assert.equal(Preview.events(definition, null, "hit", 0)[0].timeMs, 0);
    const immediate = { ...definition, impactEvent: null };
    assert.equal(Preview.events(immediate, overlay, "hit", 400)
        .find(e => e.impact).timeMs, 0);
    assert.equal(Preview.mediaDurationMs(null), 0);
    assert.equal(Preview.mediaDurationMs(overlay, 700), 700);
});

test("Sprite Effect property edits select their keyframe before rerender", () => {
    const script = read("scripts/editor/EditorBattlePresentations.js");
    assert.match(script, /const saveAndView = mutate => \{/);
    assert.match(script, /state\.progress = frame\.offset/);
    assert.match(script, /state\.selectedIndex = index/);
    assert.match(script, /disclosure\.open\.add\(index\)/);
    assert.match(script, /saveAndView\(frames => \{/);
    assert.match(script, /saveAndView\(frames => delete/);
});

test("combined preview is an editor-only, sticky, responsive pane", () => {
    const script = read("scripts/editor/EditorBattlePresentations.js");
    const css = read("assets/editor/interface.css");
    const html = read("editor.html");
    assert.match(script, /appendBattlePresentationPreview\(\$layout, definition\)/);
    assert.match(script, /new EditorBattlePresentationPreview\(\{/);
    assert.match(script, /definitionPreviewCleanups\.push/);
    assert.match(css, /\.battle-presentation-editor-layout\s*\{[^}]*display: grid/s);
    assert.match(css, /\.battle-presentation-editor-layout > \.battle-presentation-preview\s*\{[^}]*position: sticky/s);
    assert.match(css, /\.battle-presentation-preview-video\s*\{[^}]*pointer-events: none/s);
    assert.match(css, /object-fit: cover/);
    assert.match(html, /BattlePresentationPreview\.js\?v=battle-feedback-preview-1/);
});

function audioPreviewHarness({ withVideo = false, navigation = false } = {}) {
    const vm = require("node:vm");
    const { element } = require("../../helpers/editorDom.cjs");
    const { Audio, sounds } = require("../../helpers/controllableAudio.cjs")();
    let now = 0;
    let sfxEnabled = "true";
    let nextFrame = 0;
    const frames = new Map();
    const storageListeners = new Set();
    const makeVideo = () => ({
        readyState: 1, currentTime: 0, ended: false, duration: 0.3,
        muted: true, paused: true, events: {},
        addEventListener(name, callback) { this.events[name] = callback; },
        play() { this.paused = false; return Promise.resolve(); },
        pause() { this.paused = true; },
        removeAttribute() { this.src = ""; },
        load() {},
    });
    const video = makeVideo();
    const renderer = { getSpriteAnimationDurationMs: () => 0 };
    const label = () => ({ textContent: "", style: {} });
    const fixtureWorld = {
        getViewportOverlayDefinition: () => ({ src: "clip", cues: [
            { event: "impact", startMs: 200 },
        ] }),
        getSoundEffectDefinition: id => ({ src: id }),
        getSpriteDefinition: () => null,
        getSpriteDefinitions: () => [{ id: "mole", name: "Mole" }, { id: "bat", name: "Bat" }],
        getSpriteEffectDefinition: () => null,
        getSpriteDefinitionErrors: () => [],
    };
    const makeElement = tag => element(tag, {
        classList: { add() {}, toggle() {} },
        showModal() {}, close() {},
        ...(tag === "video" ? makeVideo() : {}),
    });
    const tabs = ["tabDefinitions", "tabMap", "tabTest", "tabImages"].map(id => ({
        id, name: "editor-tab", checked: id === "tabDefinitions", listeners: [],
        addEventListener(name, callback) { if (name === "change") this.listeners.push(callback); },
        dispatchEvent() {
            if (this.checked) for (const tab of tabs) if (tab !== this) tab.checked = false;
            for (const callback of this.listeners) callback({ currentTarget: this });
        },
    }));
    const document = {
        createElement: makeElement, body: makeElement("body"),
        getElementById: id => tabs.find(tab => tab.id === id) ?? null,
        querySelector: () => tabs.find(tab => tab.checked),
        querySelectorAll: selector => selector === 'input[name="editor-tab"]' ? tabs : [],
    };
    const ctx = vm.createContext({
        console, Audio, BattlePresentationSchema: require("../../../scripts/BattlePresentationSchema.js"),
        performance: { now: () => now },
        localStorage: { getItem: () => sfxEnabled },
        addEventListener(name, callback) { if (name === "storage") storageListeners.add(callback); },
        removeEventListener(name, callback) { storageListeners.delete(callback); },
        requestAnimationFrame(callback) { frames.set(++nextFrame, callback); return nextFrame; },
        cancelAnimationFrame(id) { frames.delete(id); },
        document, Event, SceneRenderer: renderer,
        Option: function(text, value) { return element("option", { textContent: text, value }); },
        EditorSpriteEffectPreview: class {
            static resolveSpriteFrame() { return {}; }
            constructor(options) { this.onSpriteReady = options.onSpriteReady; }
            loadSprite() { this.onSpriteReady(); }
            seek() {}
            dispose() { this.disposed = true; }
        },
    });
    vm.runInContext(read("scripts/engine/Scripting/BAStardAudioAdapter.js"), ctx);
    vm.runInContext(read("scripts/editor/BattlePresentationPreview.js"), ctx);
    const PreviewClass = vm.runInContext("EditorBattlePresentationPreview", ctx);
    const fixtureDefinition = { id: "test", overlayId: withVideo ? "video" : null,
        impactEvent: "impact", hitSoundId: "hit", missSoundId: "miss" };
    let preview, editor, inspector, assetPreview;
    if (navigation) {
        vm.runInContext(read("scripts/editor/Editor.js"), ctx);
        vm.runInContext(read("scripts/editor/EditorBattlePresentations.js"), ctx);
        vm.runInContext(read("scripts/editor/EditorInformationArchitecture.js"), ctx);
        vm.runInContext(read("scripts/editor/EditorAssetWorkspace.js"), ctx);
        vm.runInContext(read("scripts/editor/BackgroundRepository.js"), ctx);
        vm.runInContext(`
            const OriginalPreview = EditorBattlePresentationPreview;
            EditorBattlePresentationPreview = class extends OriginalPreview {
                constructor(options) { super(options); globalThis.lastPreview = this; }
            };
        `, ctx);
        editor = vm.runInContext("Editor", ctx);
        editor.world = fixtureWorld;
        editor.spriteDrafts = new Map();
        editor.spriteButton = (text, action) => element("button", { textContent: text, click: action });
        editor.definitionEditing.group = "presentations";
        editor.definitionEditing.selectedIds.battlePresentation = "test";
        editor.moveDefinitionWorkspace = () => {};
        editor.updateDefinitionList = () => {};
        editor.updateDefinitionTypeControls = () => {};
        editor.updateDefinitionEditor = () => {
            editor.clearDefinitionPreviews();
            if (editor.definitionEditing.type === "battlePresentation") {
                inspector = makeElement("div");
                editor.appendBattlePresentationPreview(inspector, fixtureDefinition);
                preview = ctx.lastPreview;
            } else {
                const replacement = { disposed: false };
                assetPreview = replacement;
                editor.definitionPreviewCleanups.push(() => { replacement.disposed = true; });
            }
        };
        editor.initializeMajorTabLifecycle();
        // Use the real Assets entry handler, with the destination inspector
        // represented by its registered preview cleanup.
        editor.getBackgroundElements = () => Object.fromEntries([
            "$load", "$scan", "$fileInput", "$directoryInput", "$refreshInput",
            "$search", "$list", "$delete", "$editor", "$status",
        ].map(name => [name, makeElement("div")]));
        for (const method of ["updateTextureTypePanels", "updateBackgroundList",
            "updateBackgroundEditor", "updateMapBackgroundControl"]) editor[method] = () => {};
        editor.textureSectionType = "sprite";
        editor.initializeBackgroundControls();
        editor.definitionEditing.type = "battlePresentation";
        editor.updateDefinitionEditor();
    } else preview = new PreviewClass({
        world: fixtureWorld, renderer, video,
        definition: fixtureDefinition,
        slider: label(), timeLabel: label(), playButton: label(),
        markers: { replaceChildren() {}, appendChild() {} },
        playhead: label(), impactMarker: label(), status: label(), spriteStatus: label(),
    });
    const advance = ms => {
        now = ms;
        for (const [id, callback] of [...frames]) {
            frames.delete(id);
            callback(now);
        }
    };
    return { get preview() { return preview; }, sounds, frames,
        get video() { return preview.video; }, get videoEvents() { return preview.video.events; },
        editor, tabs, get inspector() { return inspector; },
        get assetPreview() { return assetPreview; }, advance,
        disableSfx() {
            sfxEnabled = "false";
            for (const listener of storageListeners) listener({ key: "sfxEnabled", newValue: "false" });
        },
        enableSfx() { sfxEnabled = "true"; },
        storageListeners,
    };
}

test("combined preview visual completion leaves pending and playing impact audio alive", async () => {
    const g = audioPreviewHarness();
    g.preview.play();
    assert.equal(g.sounds.length, 1);
    g.preview.setSampleValues(20, 5);
    g.preview.spritePreview.onSpriteReady();
    g.advance(g.preview.durationMs);
    assert.equal(g.preview.playing, false);
    assert.equal(g.preview.playButton.textContent, "Play");
    assert.equal(g.frames.size, 0);
    assert.equal(g.video.paused, true);
    g.sounds[0].complete();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(g.sounds[0].paused, false);
    assert.equal(g.sounds[0].src, "hit");
    assert.equal(g.sounds[0].pauseCount, 0);
    g.preview.renderAt(g.preview.timeMs);
    assert.equal(g.sounds.length, 1);
    g.sounds[0].emit("ended");
    assert.equal(g.preview.stopSound, null);
    g.preview.dispose();
    assert.equal(g.storageListeners.size, 0);
});

test("explicit editor actions retire audio tails after natural completion", async () => {
    for (const interrupt of [
        p => p.pause(), p => p.seek(0), p => p.seek(120),
        p => p.setOutcome("miss"), p => p.loadSprite("other"), p => p.dispose(),
    ]) {
        const g = audioPreviewHarness();
        g.preview.play();
        g.advance(g.preview.durationMs);
        interrupt(g.preview);
        g.sounds[0].complete();
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(g.sounds[0].src, "");
        assert.equal(g.sounds[0].paused, true);
        assert.equal(g.preview.stopSound, null);
        assert.equal(g.sounds.length, 1);
        g.preview.dispose();
    }
});

test("replay rearms once and obsolete completion or error cannot disturb new playback", async () => {
    const g = audioPreviewHarness();
    g.preview.play();
    g.advance(g.preview.durationMs);
    g.preview.play();
    const currentStop = g.preview.stopSound;
    assert.equal(g.sounds[0].src, "");
    assert.equal(g.sounds.length, 2);
    g.sounds[0].emit("error");
    g.sounds[0].emit("ended");
    g.sounds[0].reject(new Error("aborted"));
    g.sounds[1].complete();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(g.preview.stopSound, currentStop);
    assert.equal(g.sounds[1].paused, false);
    assert.ok(!g.preview.status.textContent.includes("unavailable"));
    g.sounds[1].emit("error");
    assert.equal(g.preview.stopSound, null);
    assert.ok(g.preview.status.textContent.includes("Impact sound unavailable"));
    assert.equal(g.preview.playing, true);
    g.preview.dispose();
});

test("scrubbing stays silent; resuming after impact does not replay it", () => {
    const g = audioPreviewHarness({ withVideo: true });
    g.preview.seek(250);
    g.preview.play();
    assert.equal(g.sounds.length, 0);
    g.preview.seek(100);
    g.preview.play();
    g.video.currentTime = 0.2;
    g.advance(200);
    assert.equal(g.sounds.length, 1);
    g.preview.pause();
    g.preview.play();
    g.video.currentTime = 0.25;
    g.advance(250);
    assert.equal(g.sounds.length, 1);
    g.preview.seek(0);
    g.preview.play();
    g.video.currentTime = 0.22;
    g.advance(300);
    assert.equal(g.sounds.length, 2);
    g.preview.dispose();
});

test("SFX disable stops delayed audio while the visual clock continues", async () => {
    const g = audioPreviewHarness();
    g.preview.play();
    g.disableSfx();
    g.enableSfx();
    g.sounds[0].complete();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(g.sounds[0].src, "");
    assert.equal(g.sounds[0].paused, true);
    g.advance(g.preview.durationMs);
    assert.equal(g.preview.playing, false);
    assert.equal(g.sounds.length, 1);
    g.disableSfx();
    g.preview.play();
    g.advance(g.preview.startedAtMs + g.preview.durationMs);
    assert.equal(g.sounds.length, 1);
    g.preview.dispose();
});

test("video failure recalculates a silent timeline and triggers fallback only once", () => {
    const g = audioPreviewHarness({ withVideo: true });
    g.preview.play();
    assert.equal(g.sounds.length, 0);
    g.videoEvents.error();
    g.preview.setSampleValues(25, 7);
    g.preview.spritePreview.onSpriteReady();
    assert.equal(g.sounds.length, 0);
    g.advance(20);
    assert.equal(g.sounds.length, 1);
    g.advance(g.preview.durationMs);
    assert.equal(g.sounds.length, 1);
    assert.equal(g.preview.playing, false);
    g.preview.dispose();
});

test("committed Definitions exit retires active visual and pending audio work before destination entry", async () => {
    const g = audioPreviewHarness({ navigation: true, withVideo: true });
    const outgoing = g.preview;
    const [sprite, outcome] = g.inspector.querySelectorAll("select");
    sprite.value = "bat";
    sprite.listeners.change();
    outcome.value = "miss";
    outcome.listeners.change();
    const [hp, damage] = g.inspector.querySelectorAll("input");
    hp.value = "31";
    damage.value = "7";
    hp.listeners.input();
    outgoing.play();
    outgoing.video.currentTime = 0.2;
    g.advance(200);
    assert.equal(g.sounds.length, 1);
    assert.equal(g.frames.size, 1);
    assert.equal(g.storageListeners.size, 1);
    const obsoleteFrame = [...g.frames.values()][0];
    const obsoleteMetadata = outgoing.video.events.loadedmetadata;
    const sound = g.sounds[0];
    g.tabs.find(tab => tab.id === "tabMap").addEventListener("change", () => {
        assert.equal(outgoing.disposed, true);
        assert.equal(g.editor.definitionPreviewCleanups.length, 0);
        assert.equal(g.frames.size, 0);
        assert.equal(g.storageListeners.size, 0);
        assert.equal(outgoing.video.paused, true);
        assert.equal(outgoing.video.src, "");
        assert.equal(outgoing.spritePreview.disposed, true);
        assert.equal(sound.src, "");
    });
    g.editor.openEditorDestination("tabMap");
    assert.equal(g.editor.battlePresentationPreviewState.timeMs, 200);
    g.editor.openEditorDestination("tabDefinitions");
    const replacement = g.preview;
    assert.notEqual(replacement, outgoing);
    assert.equal(replacement.playing, false);
    assert.equal(replacement.timeMs, 200);
    assert.equal(g.editor.definitionEditing.selectedIds.battlePresentation, "test");
    assert.equal(replacement.spriteId, "bat");
    assert.equal(replacement.hitResult, "miss");
    assert.equal(replacement.startingHp, 31);
    assert.equal(replacement.damagePoints, 7);
    assert.equal(g.sounds.length, 1);
    assert.equal(g.storageListeners.size, 1);
    replacement.seek(0);
    replacement.play();
    replacement.video.currentTime = 0.2;
    g.advance(400);
    assert.equal(g.sounds.length, 2);
    g.sounds[1].complete();
    const status = replacement.status.textContent;
    sound.complete();
    sound.emit("error");
    sound.emit("ended");
    obsoleteFrame(500);
    obsoleteMetadata();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sound.paused, true);
    assert.equal(sound.src, "");
    assert.equal(g.sounds[1].paused, false);
    assert.equal(replacement.status.textContent, status);
    assert.equal(g.frames.size, 1);
    g.editor.clearDefinitionPreviews();
});

test("entering Test stops a sound tail after normal visual completion", async () => {
    const g = audioPreviewHarness({ navigation: true });
    g.preview.play();
    g.sounds[0].complete();
    await new Promise(resolve => setImmediate(resolve));
    g.advance(g.preview.durationMs);
    assert.equal(g.preview.playing, false);
    assert.equal(g.sounds[0].paused, false);
    assert.equal(g.sounds[0].src, "hit");
    g.tabs.find(tab => tab.id === "tabTest").addEventListener("change", () => {
        assert.equal(g.sounds[0].paused, true);
        assert.equal(g.sounds[0].src, "");
        assert.equal(g.preview.disposed, true);
    });
    g.editor.openEditorDestination("tabTest");
    assert.equal(g.editor.definitionPreviewCleanups.length, 0);
    assert.equal(g.storageListeners.size, 0);
});

test("cancelled, unchecked and same-tab navigation preserve playback; Assets owns its new preview", () => {
    const g = audioPreviewHarness({ navigation: true });
    const outgoing = g.preview;
    outgoing.play();
    g.editor.openEditorDestination("tabDefinitions");
    g.tabs.find(tab => tab.id === "tabMap").dispatchEvent(new Event("change"));
    g.editor.spriteDrafts.set("draft", {});
    g.editor.confirmSpriteNavigation({ kind: "tab", tab: "tabImages" });
    g.editor.spriteNavigationDialog.children.find(child => child.textContent === "Stay").click();
    assert.equal(g.preview, outgoing);
    assert.equal(outgoing.playing, true);
    assert.equal(outgoing.disposed, false);
    assert.equal(g.sounds[0].src, "hit");
    assert.equal(g.editor.spriteDrafts.size, 1);
    assert.equal(g.editor.definitionPreviewCleanups.length, 1);
    g.editor.spriteDrafts.clear();
    g.editor.openEditorDestination("tabImages");
    assert.equal(outgoing.disposed, true);
    assert.equal(g.sounds[0].src, "");
    assert.equal(g.assetPreview.disposed, false);
    assert.equal(g.editor.definitionPreviewCleanups.length, 1);
    g.editor.openEditorDestination("tabMap");
    assert.equal(g.assetPreview.disposed, false);
    assert.equal(g.editor.definitionPreviewCleanups.length, 1);
    g.editor.clearDefinitionPreviews();
    assert.equal(g.assetPreview.disposed, true);
});
