"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const BattlePresentationController = require(
    "../../../scripts/game/BattlePresentationController.js"
);
const BattleHpPresentationGate = require(
    "../../../scripts/game/BattleHpPresentationGate.js"
);
const vm = require("node:vm");
const rendererContext = vm.createContext({
    console, performance, structuredClone,
});
vm.runInContext(fs.readFileSync(path.join(
    __dirname, "../../../scripts/SceneRenderer.js"
), "utf8"), rendererContext);
const SceneRenderer = vm.runInContext("SceneRenderer", rendererContext);

function createVideo() {
    return {
        hidden: true,
        currentTime: 0,
        paused: false,
        play() {
            return Promise.resolve();
        },
        pause() {
            this.paused = true;
        },
        removeAttribute(name) {
            if (name === "src") {
                this.src = "";
            }
        },
    };
}

function createHarness(options = {}) {
    const events = [];
    const video = createVideo();
    const sprite = {};
    const renderer = {
        playBattleSpriteReaction(...args) {
            events.push(["reaction", ...args]);
            if (options.rendererPlayed === true) {
                sprite.effectId = args[2];
                sprite.effectStartedAtMs = args[3];
            }
            return options.rendererPlayed === true;
        },
        getBattleSprite() { return sprite; },
        playBattleSpriteEffect(...args) {
            events.push(["effect", ...args]);
            return options.rendererPlayed === true;
        },
    };
    const presentation = {
        overlayId: "slash",
        impactEvent: "attackPeak",
        hitEffectId: "damage-reaction",
        missEffectId: "miss-effect",
        hitAnimation: "hurt",
        eventEffects: [{ event: "flash", effectId: "crt-flash" }],
    };
    const world = {
        getViewportOverlayDefinition() {
            return {
                src: "data:video/webm;base64,dGVzdA==",
                cues: [
                    { event: "flash", startMs: 25 },
                    { event: "attackPeak", startMs: 80 },
                ],
            };
        },
        getSpriteEffectDefinition(id) {
            return { id, durationMs: 168 };
        },
        resolveBasicAttackPresentation(argument) {
            events.push(["resolve", argument]);
            return presentation;
        },
    };
    let finishTimeout = null;
    const controller = new BattlePresentationController({
        worldProvider: () => options.world ?? world,
        renderer,
        video,
        scheduleTask(callback) {
            finishTimeout = callback;
            return 1;
        },
        cancelTask() {
            finishTimeout = null;
        },
    });
    return { events, controller, video, presentation, world,
        get finishTimeout() { return finishTimeout; } };
}

function makeMember(initialHp = 9) {
    const notifications = [];
    const member = {
        stats: { core: { hp: initialHp } },
        statEventHandlers: { core: {
            hp: value => notifications.push(value),
        } },
        getEffectiveCoreStat() {
            return this.stats.core.hp;
        },
        isDead() {
            return this.stats.core.hp === 0;
        },
    };
    return { member, notifications };
}

test("a frame cue releases impact only once and runs extra effects", async () => {
    const { controller, video, events, presentation } = createHarness();
    const completion = controller.play({ presentation, target: { id: 17 },
        hitResult: "hit", onImpact: detail => events.push(["impact", detail]),
        onFinish: () => events.push(["finished"]) });
    assert.equal(video.hidden, false);
    video.currentTime = 0.026;
    video.ontimeupdate();
    assert.equal(events[0][0], "effect");
    assert.equal(events[0][2], "crt-flash");
    assert.equal(events.some(event => event[0] === "impact"), false);
    video.currentTime = 0.085;
    video.ontimeupdate();
    video.ontimeupdate();
    assert.equal(events.filter(event => event[0] === "impact").length, 1);
    assert.equal(events.filter(event => event[0] === "reaction").length, 1);
    video.onended();
    await completion;
    assert.equal(events.at(-1)[0], "finished");
    assert.equal(events.filter(event => event[0] === "impact").length, 1);
    assert.equal(video.hidden, true);
});

test("a missed attack runs its miss effect, not a hurt animation", async () => {
    const { controller, video, events, presentation } = createHarness();
    const completion = controller.play({ presentation, target: { id: 1 },
        hitResult: "miss" });
    video.currentTime = 0.1;
    video.ontimeupdate();
    video.onended();
    await completion;
    assert.deepEqual(events.map(entry => entry[0]), ["effect"]);
    assert.equal(events[0][2], "miss-effect");
});

test("absent cue falls back at media end", async () => {
    const { controller, video, presentation } = createHarness();
    const events = [];
    const completion = controller.play({ presentation, target: { id: 1 },
        hitResult: "hit", onImpact: data => events.push(data) });
    video.onended();
    await completion;
    assert.equal(events.length, 1);
    assert.equal(events[0].fallback, true);
});

test("disabled animations complete and reveal impact immediately", async () => {
    const { controller, events, presentation } = createHarness();
    const changes = [];
    await controller.play({ presentation, target: { id: 1 }, hitResult: "hit",
        enabled: false, onImpact: () => changes.push("impact"),
        onFinish: () => changes.push("finished") });
    assert.deepEqual(changes, ["impact", "finished"]);
    assert.equal(events.some(event => event[0] === "reaction"), false);
});

test("media error and timeout each use the same impact fallback", async () => {
    for (const failBy of ["error", "timeout"]) {
        const fixture = createHarness();
        const changes = [];
        const promise = fixture.controller.play({
            presentation: fixture.presentation,
            target: { id: 1 }, hitResult: "hit",
            onImpact: () => changes.push("impact"),
            onFinish: () => changes.push("finished"),
        });
        if (failBy === "error") {
            fixture.video.onerror();
        } else {
            fixture.finishTimeout();
        }
        await promise;
        assert.deepEqual(changes, ["impact", "finished"]);
    }
});

test("cancelling a pending presentation does not reveal or finish", async () => {
    const { controller, video, presentation } = createHarness();
    const changes = [];
    const promise = controller.play({ presentation, target: { id: 1 },
        hitResult: "hit", onImpact: () => changes.push("impact"),
        onFinish: () => changes.push("finished") });
    controller.cancel();
    await promise;
    assert.deepEqual(changes, []);
    assert.equal(video.hidden, true);
});

test("stale battle response does not expose the resolved result", async () => {
    const { controller, video, presentation } = createHarness();
    const changes = [];
    let active = true;
    const promise = controller.play({ presentation, target: { id: 1 },
        hitResult: "hit", current: () => active,
        onImpact: () => changes.push("impact") });
    active = false;
    video.onended();
    await promise;
    assert.deepEqual(changes, []);
});

test("the party member's identity and player weapon enter resolution", () => {
    const { controller, events } = createHarness();
    controller.resolve({ type: "mole", equipped: { weapon: "club" } }, {
        isPlayerCharacter: false,
    });
    assert.deepEqual(events[0], ["resolve", {
        partyMemberDefinitionId: "mole", weaponId: "club",
        moveId: null, isPlayerCharacter: false,
    }]);
});

test("HP changes remain committed but hidden until impact", () => {
    const { member, notifications } = makeMember(14);
    const gate = new BattleHpPresentationGate();
    gate.begin([member]);
    member.stats.core.hp = 0;
    member.statEventHandlers.core.hp(0);
    assert.deepEqual(notifications, []);
    assert.equal(gate.getVisibleHp(member), 14);
    assert.equal(gate.isVisiblyDead(member), false);
    gate.release(member);
    assert.deepEqual(notifications, [0]);
    assert.equal(gate.getVisibleHp(member), 0);
    assert.equal(gate.isVisiblyDead(member), true);
});

test("HP gate cancel releases all members once", () => {
    const first = makeMember(10);
    const second = makeMember(20);
    const gate = new BattleHpPresentationGate();
    gate.begin([first.member, second.member]);
    first.member.stats.core.hp = 5;
    second.member.stats.core.hp = 15;
    gate.releaseAll();
    gate.releaseAll();
    assert.deepEqual(first.notifications, [5]);
    assert.deepEqual(second.notifications, [15]);
});

test("world sprite effects need no renderer-bundled presets", () => {
    const previous = SceneRenderer.worldBattleSpriteEffects;
    try {
        SceneRenderer.loadBattleSpriteEffects({
            "red-impact": { durationMs: 100, interpolation: "smooth",
                keyframes: [ { offset: 0, skewX: 3 },
                    { offset: 1, skewX: 0 } ] },
        });
        SceneRenderer.battleSprites = [{ memberId: 2, spriteId: "mole",
            effectId: null, effectStartedAtMs: null }];
        SceneRenderer.spriteDefinitions = { mole: { animations: {} } };
        SceneRenderer.startPresentationLoop = () => {};
        assert.equal(SceneRenderer.playBattleSpriteReaction(
            2, "missing-hurt", "red-impact"), true);
        assert.equal(SceneRenderer.battleSprites[0].effectId, "red-impact");
        assert.equal(SceneRenderer.playBattleSpriteEffect(
            2, "damageReaction"), false);
    } finally {
        SceneRenderer.worldBattleSpriteEffects = previous;
        SceneRenderer.battleSprites = [];
    }
});

test("the game wires a dedicated overlay and impact-synchronized UI", () => {
    const root = path.join(__dirname, "../../..");
    const html = fs.readFileSync(path.join(root, "game.html"), "utf8");
    assert.match(html, /id="battlePresentationVideo"/);
    assert.match(html, /battlePresentationController\.play\(/);
    assert.match(html, /battleHpGate\.begin\(/);
    assert.match(html, /battleHpGate\.release\(target\)/);
    assert.match(html, /isPlayerCharacter: actor === playerEntity\.leader/);
    assert.match(html, /SceneRenderer\.loadBattleSpriteEffects\(/);
    assert.doesNotMatch(html, /playLegacyBattleAttack\(/);
    assert.match(html, /playWorldBattlePresentation\("battleStartId"/);
    assert.match(html, /"levelUpId" : "battleEndId"/);
    assert.match(html, /playWorldBattlePresentation\("escapeId"/);
    assert.match(html, /"persuasionId", \{/);
    assert.match(html, /BattleQueueSidebar\.hpPresentationGate = battleHpGate/);
});

function createGameAttackFixture() {
    const root = path.join(__dirname, "../../..");
    const html = fs.readFileSync(path.join(root, "game.html"), "utf8");
    const start = html.indexOf("        BattleSystem.onAttackEnd = function(");
    const end = html.indexOf("        BattleSystem.onPersuadeEnd =", start);
    assert.ok(start > 0 && end > start);

    const { member: target, notifications } = makeMember(10);
    target.id = 2;
    target.name = "Mole";
    const classes = new Set();
    target.$stats = { classList: {
        add(name) { classes.add(name); },
        remove(name) { classes.delete(name); },
    } };
    const playerEntity = { id: "player", party: [], leader: null,
        highlightPartyMember() {} };
    const enemyEntity = { id: "enemy", party: [target] };
    const actor = { id: 1, name: "Player", parent: playerEntity,
        equipped: { weapon: "training-stick" } };
    playerEntity.party.push(actor);
    playerEntity.leader = actor;
    target.parent = enemyEntity;
    const ui = [];
    const logs = [];
    const timers = [];
    const game = {
        BattleSystem: { responseVersion: 1, isActive: true,
            animationsEnabled: true },
        playerEntity,
        battleHpGate: new BattleHpPresentationGate(),
        battlePresentationController: {
            resolve: () => ({ id: "configured" }),
            play(options) {
                game.playback = options;
                return Promise.resolve();
            },
        },
        GameControl: {
            showEnemyPartySection() {}, showPlayerPartySection() {},
        },
        BattleQueueSidebar: {
            refreshPortrait(member) { ui.push(["portrait", member.id]); },
        },
        SceneRenderer: {
            resetBattleSpriteAnimation() { ui.push("reset"); },
            clearBattleSpriteEffect() {}, hideBattleSprite() {},
            highlightEntities() {},
            playBattleSpriteReaction() { ui.push("reaction"); },
            playBattleSpriteEffect() {},
        },
        ViewportAnimation: {
            playBattle(filename, callbacks) {
                game.legacy = { filename, callbacks };
                return Promise.resolve();
            },
        },
        Portrait: { hide() {} },
        document: { getElementById() { return { classList: {
            add() {}, remove() {},
        } }; } },
        render() {},
        setTimeout(callback) { timers.push(callback); },
        updateBattleLog(message) { logs.push(message); },
        randomEntry(entries) { return entries[0]; },
    };
    vm.runInNewContext(html.slice(start, end), game);
    return Object.assign(game, { actor, target, notifications, classes,
        logs, ui, timers, playerEntity, enemyEntity });
}

test("the real attack callback defers health, rumble and log to impact", () => {
    const game = createGameAttackFixture();
    game.battleHpGate.begin([game.target]);
    game.target.stats.core.hp = 5;
    game.target.statEventHandlers.core.hp(5);
    game.BattleSystem.onAttackEnd(game.actor, game.target, 5, false, { hitResult: "hit", actualHpLost: 5 });
    assert.deepEqual(game.notifications, []);
    assert.equal(game.classes.has("damage-rumble"), false);
    assert.deepEqual(game.logs, []);
    assert.equal(game.playback.presentation.id, "configured");
    game.playback.onImpact();
    assert.deepEqual(game.notifications, [5]);
    assert.equal(game.classes.has("damage-rumble"), true);
    assert.equal(game.logs.length, 1);
    game.playback.onFinish();
    assert.equal(game.classes.has("damage-rumble"), false);
});

test("the real callback reports a miss at cue without damage rumble", () => {
    const game = createGameAttackFixture();
    game.battleHpGate.begin([game.target]);
    game.BattleSystem.onAttackEnd(game.actor, game.target, 0, false, { hitResult: "miss", actualHpLost: 0 });
    assert.deepEqual(game.logs, []);
    game.playback.onImpact();
    assert.equal(game.classes.has("damage-rumble"), false);
    assert.match(game.logs[0], /misses/);
});

test("absorbed attacks display their committed zero HP loss", () => {
    const game = createGameAttackFixture();
    game.BattleSystem.onAttackEnd(
        game.actor, game.target, 6, false,
        { hitResult: "blocked", actualHpLost: 0 }
    );
    game.playback.onImpact();
    assert.equal(game.playback.hitResult, "blocked");
    assert.equal(game.classes.has("damage-rumble"), false);
    assert.match(game.logs[0], /can't even scratch/);
});

test("no authored attack presentation still exposes damage and cleans up",
    async () => {
        const game = createGameAttackFixture();
        game.battlePresentationController.resolve = () => null;
        game.battleHpGate.begin([game.target]);
        game.target.stats.core.hp = 5;
        game.target.statEventHandlers.core.hp(5);
        game.BattleSystem.onAttackEnd(game.actor, game.target, 5, false, { hitResult: "hit", actualHpLost: 5 });
        assert.equal(game.playback.presentation, null);
        assert.deepEqual(game.notifications, []);
        game.playback.onImpact();
        assert.deepEqual(game.notifications, [5]);
        assert.equal(game.logs.length, 1);
        game.playback.onFinish();
        assert.ok(game.ui.includes("reset"));
    });

test("a reaction finishing after its video is not cleared early", async () => {
    const fixture = createHarness({ rendererPlayed: true });
    const changes = [];
    const promise = fixture.controller.play({
        presentation: fixture.presentation,
        target: { id: 1 }, hitResult: "hit",
        onImpact: () => changes.push("impact"),
        onFinish: () => changes.push("finished"),
    });
    fixture.video.onended();
    assert.deepEqual(changes, ["impact"]);
    assert.equal(typeof fixture.finishTimeout, "function");
    fixture.finishTimeout();
    await promise;
    assert.deepEqual(changes, ["impact", "finished"]);
});

test("cancelling during a sprite reaction skips delayed cleanup", async () => {
    const fixture = createHarness({ rendererPlayed: true });
    const changes = [];
    const promise = fixture.controller.play({
        presentation: fixture.presentation,
        target: { id: 1 }, hitResult: "hit",
        onImpact: () => changes.push("impact"),
        onFinish: () => changes.push("finished"),
    });
    fixture.video.onended();
    fixture.controller.cancel();
    await promise;
    assert.deepEqual(changes, ["impact"]);
});


test("World defaults resolve without relying on legacy filenames", () => {
    const { controller } = createHarness({ world: {
        battlePresentationDefaults: {
            battleStartId: "intro",
            levelUpId: null,
        },
        getBattlePresentationDefinition(id) {
            return { id, name: "Entrance" };
        },
    } });
    assert.equal(controller.resolveDefault("battleStartId").id, "intro");
    assert.equal(controller.resolveDefault("levelUpId"), null);
    assert.equal(controller.resolveDefault("battleEndId"), null);
});

test("generic transition cues are dispatched in chronological order",
    async () => {
        const { controller, video, presentation } = createHarness();
        const received = [];
        const completion = controller.play({
            presentation, enabled: true, hitResult: "miss",
            onCue: detail => received.push(detail.event),
        });
        video.currentTime = 0.1;
        video.ontimeupdate();
        video.onended();
        await completion;
        assert.deepEqual(received, ["flash", "attackPeak"]);
    });

test("no video, no default, and disabled playback settle immediately",
    async () => {
        const { controller, video } = createHarness();
        const calls = [];
        await controller.play({ presentation: null,
            onImpact: () => calls.push("impact"),
            onFinish: () => calls.push("finished") });
        assert.deepEqual(calls, ["impact", "finished"]);
        assert.equal(video.hidden, true);
    });

test("an asynchronous transition finalizer blocks completion", async () => {
    const { controller, video, presentation } = createHarness();
    const calls = [];
    let finishTransition;
    const pending = new Promise(resolve => {
        finishTransition = resolve;
    });
    const completion = controller.play({ presentation, hitResult: "miss",
        onFinish: () => {
            calls.push("finalizing");
            return pending;
        },
    }).then(() => calls.push("finished"));
    video.onended();
    await Promise.resolve();
    assert.deepEqual(calls, ["finalizing"]);
    finishTransition();
    await completion;
    assert.deepEqual(calls, ["finalizing", "finished"]);
});

test("cancellation during a cue does not schedule another frame", async () => {
    const { controller, video, presentation } = createHarness();
    let nextFrameCallback;
    let scheduled = 0;
    video.requestVideoFrameCallback = callback => {
        nextFrameCallback = callback;
        return ++scheduled;
    };
    video.cancelVideoFrameCallback = () => {};
    const completion = controller.play({ presentation,
        onCue: () => controller.cancel() });
    nextFrameCallback(1, { mediaTime: 0.05 });
    await completion;
    assert.equal(scheduled, 1);
    assert.equal(video.hidden, true);
});

test("a battle can finish an unauthored attack without media", async () => {
    const game = createGameAttackFixture();
    game.battlePresentationController = new BattlePresentationController({
        worldProvider: () => null,
        renderer: game.SceneRenderer,
        video: createVideo(),
    });
    game.battleHpGate.begin([game.target]);
    game.target.stats.core.hp = 7;
    game.target.statEventHandlers.core.hp(7);
    await game.BattleSystem.onAttackEnd(
        game.actor, game.target, 3, false,
        { hitResult: "hit", actualHpLost: 3 }
    );
    assert.deepEqual(game.notifications, [7]);
    assert.equal(game.logs.length, 1);
    assert.equal(game.classes.has("damage-rumble"), false);
    assert.ok(game.ui.includes("reset"));
});

test("battle entry cues and missing-cue fallback initialize the party once",
    () => {
        const html = fs.readFileSync(path.join(
            __dirname, "../../../game.html"
        ), "utf8");
        const begin = html.indexOf("        BattleSystem.onEncounter = function(");
        const end = html.indexOf(
            "        BattleSystem.onCommandPhaseStart", begin
        );
        const events = [];
        const battle = { responseVersion: 4, isActive: true };
        const player = { leader: { name: "Player" } };
        const enemy = { leader: { name: "Rat" },
            onEncounter: () => events.push("encounter") };
        const context = {
            BattleSystem: battle, playerEntity: player,
            battleTransitionAnimationsEnabled: true,
            GameControl: {
                disablePartyButtons() {},
                disableInventorySidebarEquipmentButtons() {},
                initializeEnemyPartySection() {},
            },
            InventorySidebar: { refresh() {} },
            BattleQueueSidebar: { open: () => events.push("queue") },
            SceneRenderer: {
                fadeCeilingDarkness() {}, fadeWallDarkness() {},
                fadeEntityDarkness() {},
                setBattleParty: () => events.push("sprites"),
                disableMapSprites() {},
            },
            music: { stop() {} },
            updateBattleLog() {},
            render: () => events.push("render"),
            playWorldBattlePresentation(field, options) {
                assert.equal(field, "battleStartId");
                context.playback = options;
            },
        };
        vm.runInNewContext(html.slice(begin, end), context);
        battle.onEncounter(player, enemy, null);
        context.playback.onCue({ event: "curtainClosing" });
        context.playback.onCue({ event: "curtainClose" });
        context.playback.onFinish();
        assert.deepEqual(events, [
            "queue", "encounter", "sprites", "render", "render",
        ]);
        // A video that omitted both cues still reaches a valid battle scene.
        events.length = 0;
        battle.onEncounter(player, enemy, null);
        context.playback.onFinish();
        assert.deepEqual(events, [
            "queue", "encounter", "sprites", "render", "render",
        ]);
    });

test("actual move-start and encounter-end wiring preserve committed audio tails", async () => {
    const Adapter = require("../../../scripts/engine/Scripting/BAStardAudioAdapter.js");
    const { Audio, sounds } = require("../../helpers/controllableAudio.cjs")();
    const originalAudio = global.Audio;
    global.Audio = Audio;
    try {
        const world = {
            getSoundEffectDefinition: id => ({ src: id + ".wav" }),
            getMusicDefinition: () => null,
        };
        const adapter = new Adapter(() => {}, { update() {} });
        adapter.apply(world, { id: "arena" });
        adapter.setActive(true);
        const controller = new BattlePresentationController({
            worldProvider: () => world,
            playSound: (...args) => adapter.playPresentationSound(...args),
            stopPresentationSounds: () => adapter.stopPresentationSounds(),
        });
        const game = createGameAttackFixture();
        game.battlePresentationController = controller;
        game.BattleSystem.playerEntity = game.playerEntity;
        game.BattleSystem.enemyEntity = game.enemyEntity;
        game.SceneRenderer.highlightEntities = () => {};
        game.Portrait.showPartyMember = () => {};
        game.BattleQueueSidebar.highlight = () => {};
        game.scriptEventBridge = { overlays: { stop() {} } };
        const html = fs.readFileSync(path.join(__dirname, "../../../game.html"), "utf8");
        for (const [start, end] of [
            ["BattleSystem.onMoveStart = function", "BattleSystem.onPendingOrderChanged"],
            ["BattleSystem.onCancelAction = ", "BattleSystem.random = "],
        ]) {
            vm.runInNewContext(html.slice(html.indexOf(start), html.indexOf(end)), game);
        }
        const move = { actor: game.actor, target: game.target };
        let action = 0;
        for (const outcome of ["hit", "miss", "miss"]) {
            action++;
            const token = action;
            game.BattleSystem.onMoveStart(move);
            await controller.play({
                presentation: { hitSoundId: "hit", missSoundId: "miss" },
                hitResult: outcome,
                enabled: false,
                current: () => token === action,
            });
        }
        assert.deepEqual(sounds.map(sound => sound.src), ["hit.wav", "miss.wav", "miss.wav"]);
        game.BattleSystem.onCancelAction({ encounterEnded: true });
        action++;
        for (const sound of sounds) sound.complete();
        await Promise.resolve();
        assert.ok(sounds.every(sound => !sound.paused && sound.pauseCount === 0));

        adapter.playSound("script", 1, { origin: {} });
        const scripted = sounds.at(-1);
        scripted.complete();
        sounds[0].emit("ended");
        sounds[1].emit("error");
        assert.equal(sounds[2].src, "miss.wav");
        game.BattleSystem.onCancelAction();
        assert.equal(sounds[2].src, "");
        assert.equal(scripted.src, "script.wav");
        assert.equal(scripted.paused, false);
        const endCounts = sounds.slice(0, 3).map(sound => sound.pauseCount);
        adapter.stopPresentationSounds();
        assert.deepEqual(sounds.slice(0, 3).map(sound => sound.pauseCount), endCounts);
    } finally {
        global.Audio = originalAudio;
    }
});

test("unfinished or stale presentations retire their own sound, preserving completed tails", async () => {
    const Adapter = require("../../../scripts/engine/Scripting/BAStardAudioAdapter.js");
    const { Audio, sounds } = require("../../helpers/controllableAudio.cjs")();
    const originalAudio = global.Audio;
    global.Audio = Audio;
    try {
        const video = createVideo();
        const world = {
            getMusicDefinition: () => null,
            getSoundEffectDefinition: id => ({ src: id }),
            getViewportOverlayDefinition: () => ({ src: "clip", cues: [
                { event: "impact", startMs: 200 },
            ] }),
        };
        const adapter = new Adapter(() => {}, { update() {} });
        adapter.apply(world, { id: "arena" });
        adapter.setActive(true);
        const controller = new BattlePresentationController({
            worldProvider: () => world, video,
            playSound: (...args) => adapter.playPresentationSound(...args),
            stopPresentationSounds: () => adapter.stopPresentationSounds(),
        });
        const presentation = { overlayId: "clip", impactEvent: "impact", hitSoundId: "hit" };
        await controller.play({ presentation, hitResult: "hit", enabled: false });
        let cancels = 0, impacts = 0;
        const beforeImpact = controller.play({ presentation, hitResult: "hit",
            onCancel: () => cancels++, onImpact: () => impacts++ });
        const obsoleteEnd = video.onended;
        const duringImpact = controller.play({ presentation, hitResult: "hit",
            onCancel: () => cancels++, onImpact: () => impacts++ });
        obsoleteEnd();
        await beforeImpact;
        assert.equal(impacts, 0);
        video.currentTime = 0.2;
        video.ontimeupdate();
        video.ontimeupdate();
        assert.equal(impacts, 1);
        controller.interruptActivePresentation();
        await duringImpact;
        assert.equal(cancels, 2);
        assert.equal(sounds[0].src, "hit");
        assert.equal(sounds[1].src, "");
        sounds[1].complete();
        await Promise.resolve();
        assert.equal(sounds[1].paused, true);

        let current = true;
        const stale = controller.play({ presentation, hitResult: "hit",
            current: () => current, onFinish: () => assert.fail("stale settlement") });
        video.ontimeupdate();
        current = false;
        video.onended();
        await stale;
        assert.equal(sounds[2].src, "");
        sounds[2].reject(new Error("aborted"));
        await Promise.resolve();
        assert.equal(sounds[0].src, "hit");
        controller.cancel();
        assert.equal(sounds[0].src, "");
    } finally {
        global.Audio = originalAudio;
    }
});

function timedReactionHarness() {
    let now = 0;
    let nextId = 0;
    const tasks = new Map();
    const video = createVideo();
    const { value: renderer, context } = (() => {
        const context = vm.createContext({ console, structuredClone,
            performance: { now: () => now } });
        vm.runInContext(fs.readFileSync(path.join(__dirname,
            "../../../scripts/SceneRenderer.js"), "utf8"), context);
        return { context, value: vm.runInContext("SceneRenderer", context) };
    })();
    vm.runInContext(fs.readFileSync(path.join(__dirname,
        "../../../scripts/game/BattlePresentationController.js"), "utf8"), Object.assign(context, {
        BattlePresentationSchema: require("../../../scripts/BattlePresentationSchema.js"),
    }));
    const Controller = vm.runInContext("BattlePresentationController", context);
    const sprite = { memberId: 1, spriteId: "mole", spriteAnimationId: "idle" };
    renderer.battleSprites = [sprite];
    renderer.spriteDefinitions = { mole: {
        defaultAnimation: "idle", animations: {
            idle: { frameDurationMs: 100 }, hurt: { frameDurationMs: 100, loop: false },
            dodge: { frameDurationMs: 100, loop: true }, guard: { frameDurationMs: 120, loop: false },
            invalid: { frameDurationMs: Infinity },
        },
        lods: [{ frames: { hurt: [1, 2, 3, 4], dodge: [1, 2], guard: [1] } }],
    } };
    renderer.worldBattleSpriteEffects = { short: { durationMs: 150 },
        long: { durationMs: 500 }, invalid: { durationMs: Infinity } };
    renderer.startPresentationLoop = () => {};
    const world = {
        getViewportOverlayDefinition: () => ({ src: "clip", cues: [
            { event: "impact", startMs: 200 }, { event: "extra", startMs: 300 },
        ] }),
    };
    const controller = new Controller({
        worldProvider: () => world, renderer, video,
        scheduleTask(callback, delay) {
            tasks.set(++nextId, { callback, deadline: now + delay });
            return nextId;
        },
        cancelTask(id) { tasks.delete(id); },
    });
    const settled = [];
    const play = (presentation, hitResult = "hit", options = {}) => controller.play({
        presentation, hitResult, target: { id: 1 },
        onFinish() {
            settled.push(now);
            renderer.resetBattleSpriteAnimation(1);
            renderer.clearBattleSpriteEffect(1);
        },
        ...options,
    });
    const advance = time => {
        for (const [id, task] of [...tasks]) {
            if (task.deadline <= time && tasks.has(id)) {
                now = task.deadline;
                tasks.delete(id);
                task.callback();
            }
        }
        now = time;
    };
    return { controller, renderer, sprite, video, tasks, settled, play, advance };
}

test("animation-only reactions retain the full authored cycle for all outcomes", async () => {
    for (const [outcome, animation, duration] of [
        ["hit", "hurt", 400], ["miss", "dodge", 200], ["blocked", "guard", 120],
    ]) {
        const g = timedReactionHarness();
        const completion = g.play({ [outcome + "Animation"]: animation }, outcome);
        assert.equal(g.sprite.spriteAnimationId, animation);
        g.advance(duration - 1);
        assert.deepEqual(g.settled, []);
        assert.equal(g.sprite.spriteAnimationId, animation);
        g.advance(duration);
        await completion;
        assert.deepEqual(g.settled, [duration]);
        assert.equal(g.sprite.spriteAnimationId, "idle");
    }
});

test("overlay, reaction and extra cue effects settle at their longest absolute deadline", async () => {
    for (const [overlayEnd, effectId, extra, expected] of [
        [350, "short", false, 600], [700, "short", false, 700],
        [350, "long", false, 700], [350, "short", true, 800],
    ]) {
        const g = timedReactionHarness();
        const completion = g.play({ overlayId: "clip", impactEvent: "impact",
            hitAnimation: "hurt", hitEffectId: effectId,
            eventEffects: extra ? [{ event: "extra", effectId: "long" }] : [] });
        g.advance(240);
        g.video.currentTime = 0.24;
        g.video.ontimeupdate();
        assert.equal(g.sprite.spriteAnimationStartedAtMs, 200);
        g.advance(310);
        g.video.currentTime = 0.31;
        g.video.ontimeupdate();
        g.advance(overlayEnd);
        g.video.onended();
        if (expected > overlayEnd) {
            g.advance(expected - 1);
            assert.deepEqual(g.settled, []);
            g.advance(expected);
        }
        await completion;
        assert.deepEqual(g.settled, [expected]);
    }
});

test("only valid applied reactions hold; cancellation retires an older deadline", async () => {
    for (const [animation, effect, duration] of [
        ["hurt", "missing", 400], ["missing", "short", 150],
        ["missing", "missing", 0], ["invalid", "invalid", 0],
    ]) {
        const g = timedReactionHarness();
        const completion = g.play({ hitAnimation: animation, hitEffectId: effect });
        if (duration) {
            g.advance(duration - 1);
            assert.deepEqual(g.settled, []);
        }
        g.advance(duration);
        await completion;
        assert.deepEqual(g.settled, [duration]);
    }
    const g = timedReactionHarness();
    await g.play({ hitAnimation: "hurt" }, "hit", { enabled: false });
    g.renderer.battleSprites = [];
    await g.play({ hitAnimation: "hurt", hitEffectId: "long" });
    assert.deepEqual(g.settled, [0, 0]);
    g.renderer.battleSprites = [g.sprite];
    let cancelled = 0;
    const first = g.play({ hitAnimation: "hurt" }, "hit", {
        onCancel: () => { cancelled++; g.renderer.resetBattleSpriteAnimation(1); },
    });
    const oldTimer = [...g.tasks.values()][0].callback;
    g.advance(100);
    const next = g.play({ hitAnimation: "guard" });
    oldTimer();
    await first;
    assert.equal(cancelled, 1);
    assert.equal(g.sprite.spriteAnimationId, "guard");
    g.advance(220);
    await next;
    assert.deepEqual(g.settled, [0, 0, 220]);
});
