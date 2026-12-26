"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const BattleSystem = require(
    "../../../scripts/engine/Battle/BattleSystem.js"
);

const projectRoot = path.resolve(__dirname, "../../..");

function loadScript(relativePath, name, globals = {}) {
    const context = vm.createContext({ ...globals });
    const source = fs.readFileSync(
        path.join(projectRoot, relativePath), "utf8"
    );
    vm.runInContext(`${source}\nthis.${name} = ${name};`, context);
    return { context, value: context[name] };
}

test("browser-native presentation timers keep their Window receiver",
    async () => {
        const scheduled = new Map();
        const cancelled = [];
        let nextId = 1;
        const globals = {
            console,
            BattlePresentationSchema: require("../../../scripts/BattlePresentationSchema.js"),
            performance,
            setTimeout(callback, delayMs) {
                assert.equal(this, browserGlobal);
                const id = nextId++;
                scheduled.set(id, { callback, delayMs });
                return id;
            },
            clearTimeout(id) {
                assert.equal(this, browserGlobal);
                cancelled.push(id);
                scheduled.delete(id);
            },
        };
        const loaded = loadScript(
            "scripts/game/BattlePresentationController.js",
            "BattlePresentationController", globals
        );
        const browserGlobal = vm.runInContext("globalThis", loaded.context);
        const video = {
            currentTime: 0,
            play() { return Promise.resolve(); },
            pause() {},
            removeAttribute() {},
        };
        const world = {
            getViewportOverlayDefinition() {
                return { src: "clip.webm", cues: [
                    { event: "impact", startMs: 50 },
                ] };
            },
            getSpriteEffectDefinition() {
                return { durationMs: 200 };
            },
        };
        const controller = new loaded.value({
            worldProvider: () => world,
            video,
            renderer: { playBattleSpriteEffect: () => true },
        });
        const playback = controller.play({
            presentation: {
                overlayId: "attack", impactEvent: "impact",
                hitEffectId: "damage",
            },
            target: { id: 1 },
            hitResult: "hit",
        });
        assert.equal(scheduled.size, 1);
        video.currentTime = 0.1;
        video.ontimeupdate();
        video.onended();
        assert.equal(scheduled.size, 1);
        controller.cancel();
        await playback;
        assert.equal(scheduled.size, 0);
        assert.equal(cancelled.length, 2);
    });

test("encounter callbacks see the reset player selection", () => {
    const playerMember = { id: "hero", isDead: () => false };
    const enemyMember = { id: "mole", isDead: () => false };
    const player = { party: [playerMember] };
    const enemy = { party: [enemyMember] };
    let indexAtEncounter = null;
    BattleSystem.isActive = false;
    BattleSystem._endingResponse = false;
    BattleSystem.playerPartyMemberIndex = 5;
    BattleSystem.onEncounter = () => {
        indexAtEncounter = BattleSystem.playerPartyMemberIndex;
    };
    BattleSystem.onCommandPhaseStart = () => {};
    BattleSystem.generateTiebreakerScale = () => {};
    BattleSystem.setBattleRestrictions = () => {};
    BattleSystem.startEncounter(player, enemy, "player");
    assert.equal(indexAtEncounter, 0);
    assert.equal(BattleSystem.getActivePlayerPartyMember(), playerMember);
    BattleSystem.invalidateResponses();
});

test("battle sidebar safely opens without a selected command actor", () => {
    const queue = { replaceChildren() {} };
    const section = { classList: { add() {} } };
    const member = { id: "hero", isDead: () => false };
    const battle = {
        isActive: true,
        roundCommitted: false,
        playerEntity: { party: [member] },
        enemyEntity: { party: [] },
        getActivePlayerPartyMember: () => null,
    };
    const loaded = loadScript(
        "scripts/game/BattleQueueSidebar.js", "BattleQueueSidebar", {
            BattleSystem: battle,
            InventorySidebar: { open() {} },
            document: { getElementById(id) {
                return id === "battleQueueSection" ? section : queue;
            } },
        }
    );
    const sidebar = loaded.value;
    const highlighted = [];
    sidebar.generatePartyMemberElement = () => ({});
    sidebar.refresh = () => {};
    sidebar.highlight = id => highlighted.push(id);
    assert.doesNotThrow(() => sidebar.open());
    assert.deepEqual(highlighted, []);
    battle.getActivePlayerPartyMember = () => member;
    sidebar.open();
    assert.deepEqual(highlighted, ["hero"]);
    battle.roundCommitted = true;
    sidebar.open();
    assert.deepEqual(highlighted, ["hero"]);
});

test("a World party member without a portrait hides the portrait UI", () => {
    const errors = [];
    const loaded = loadScript("scripts/Portrait.js", "Portrait", {
        console: { error: (...args) => errors.push(args) },
    });
    const portrait = loaded.value;
    let hides = 0;
    portrait.hide = () => { hides++; };
    assert.equal(portrait.showPartyMember({
        name: "Mole", portrait: { name: "" },
    }), false);
    assert.equal(portrait.showPartyMember({ name: "Mole" }), false);
    assert.equal(hides, 2);
    assert.deepEqual(errors, []);
});
