"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const AcousticEnvironmentService = require(
    "../../../scripts/engine/Audio/AcousticEnvironmentService.js"
);
const PartyMemberBuilder = require(
    "../../../scripts/engine/Entities/Party/PartyMemberBuilder.js"
);

function grid(ceilingHeight = 1) {
    const width = 81;
    const height = 81;
    const walls = new Set();
    return {
        id: `grid_${ceilingHeight}`,
        width, height, ceilingHeight, revision: 0, walls,
        inBounds: (x, y) => x >= 0 && y >= 0 && x < width && y < height,
        getCell(x, y) { return { isWall: walls.has(`${x},${y}`) }; },
        setWall(x, y, wall = true) {
            const key = `${x},${y}`;
            if (wall) walls.add(key); else walls.delete(key);
            this.revision++;
        },
    };
}

function enclose(map, center, halfSize, wall = true) {
    for (let offset = -halfSize; offset <= halfSize; offset++) {
        map.setWall(center.x + offset, center.y - halfSize, wall);
        map.setWall(center.x + offset, center.y + halfSize, wall);
        map.setWall(center.x - halfSize, center.y + offset, wall);
        map.setWall(center.x + halfSize, center.y + offset, wall);
    }
}

test("open, small-room, and large-chamber acoustics are ordered", () => {
    const listener = { x: 20, y: 20 };
    const openMap = grid();
    const smallRoom = grid();
    const largeChamber = grid(8);
    enclose(smallRoom, listener, 2);
    enclose(largeChamber, listener, 8);

    const open = AcousticEnvironmentService.analyze(openMap, listener);
    const small = AcousticEnvironmentService.analyze(smallRoom, listener);
    const large = AcousticEnvironmentService.analyze(largeChamber, listener);
    const openProfile = AcousticEnvironmentService.profileFromMetrics(open);
    const smallProfile = AcousticEnvironmentService.profileFromMetrics(small);
    const largeProfile = AcousticEnvironmentService.profileFromMetrics(large);

    assert.ok(open.enclosure < 0.05);
    assert.equal(openProfile.wetGain, 0);
    assert.equal(openProfile.totalDelays, 0);
    assert.ok(small.enclosure > open.enclosure);
    assert.ok(smallProfile.wetGain > openProfile.wetGain);
    assert.ok(small.roomScale < large.roomScale);
    assert.ok(smallProfile.delayTimeSeconds < largeProfile.delayTimeSeconds);
    assert.ok(smallProfile.decay < largeProfile.decay);
});

test("corridor geometry exposes directional anisotropy", () => {
    const listener = { x: 20, y: 20 };
    const map = grid();
    for (let x = 0; x < map.width; x++) {
        map.setWall(x, 18);
        map.setWall(x, 22);
    }
    const metrics = AcousticEnvironmentService.analyze(map, listener);
    const north = metrics.directionalDistances[0];
    const east = metrics.directionalDistances[2];
    assert.ok(east > north);
    assert.ok(metrics.directionalVariance > 0.2);
    assert.ok(metrics.enclosure > 0.2 && metrics.enclosure < 0.9);
});

test("ceiling height increases room scale and response length", () => {
    const listener = { x: 20, y: 20 };
    const low = grid(1);
    const high = grid(8);
    enclose(low, listener, 6);
    enclose(high, listener, 6);
    const lowMetrics = AcousticEnvironmentService.analyze(low, listener);
    const highMetrics = AcousticEnvironmentService.analyze(high, listener);
    const lowProfile = AcousticEnvironmentService.profileFromMetrics(lowMetrics);
    const highProfile = AcousticEnvironmentService.profileFromMetrics(highMetrics);
    assert.ok(highMetrics.roomScale > lowMetrics.roomScale);
    assert.ok(highProfile.delayTimeSeconds > lowProfile.delayTimeSeconds);
    assert.ok(highProfile.decay > lowProfile.decay);
});

test("tracker caches geometry, smooths movement, and follows wall mutation", () => {
    let now = 0;
    const listener = { x: 20, y: 20 };
    const map = grid();
    enclose(map, listener, 2);
    const tracker = AcousticEnvironmentService.createTracker({
        clock: () => now,
        transitionDurationMs: 100,
        immediateTransitionAmount: 0.4,
    });
    const enclosed = tracker.getProfile(map, listener);
    tracker.getProfile(map, listener);
    assert.equal(tracker.analysisCount, 1);

    enclose(map, listener, 2, false);
    const opening = tracker.getProfile(map, listener);
    assert.equal(tracker.analysisCount, 2);
    assert.ok(opening.wetGain < enclosed.wetGain);
    assert.ok(opening.wetGain > 0);
    now = 100;
    const open = tracker.getProfile(map, listener);
    assert.equal(open.wetGain, 0);
    assert.equal(tracker.analysisCount, 2);

    enclose(map, listener, 2, true);
    const closing = tracker.getProfile(map, listener);
    assert.ok(closing.wetGain > open.wetGain);
    assert.equal(tracker.analysisCount, 3);
    listener.x++;
    tracker.getProfile(map, listener);
    assert.equal(tracker.analysisCount, 4);
    const debug = tracker.inspect(map, listener);
    assert.equal(debug.analysisCount, 4);
    assert.ok(debug.metrics && debug.rawProfile && debug.profile);
});

test("moving from open geometry into a room uses a short profile transition",
    () => {
        let now = 0;
        const map = grid();
        const listener = { x: 20, y: 20 };
        enclose(map, { x: 60, y: 20 }, 2);
        const tracker = AcousticEnvironmentService.createTracker({
            clock: () => now,
            transitionDurationMs: 100,
            immediateTransitionAmount: 0.4,
        });
        const open = tracker.getProfile(map, listener);
        listener.x = 60;
        const entering = tracker.getProfile(map, listener);
        const target = tracker.inspect(map, listener).rawProfile;
        assert.equal(open.wetGain, 0);
        assert.ok(entering.wetGain > open.wetGain);
        assert.ok(entering.wetGain < target.wetGain);
        now = 100;
        assert.deepEqual(tracker.getProfile(map, listener), target);
    });

test("source profile cache returns final targets independent of player tracking",
    () => {
        let now = 0;
        const map = grid();
        const player = { x: 20, y: 20 };
        const speaker = { x: 60, y: 20 };
        enclose(map, speaker, 2);
        const playerTracker = AcousticEnvironmentService.createTracker({
            clock: () => now,
            transitionDurationMs: 100,
            immediateTransitionAmount: 0.4,
        });
        const sourceProfiles = AcousticEnvironmentService.createProfileCache();

        assert.equal(playerTracker.getProfile(map, player).wetGain, 0);
        const speakerProfile = sourceProfiles.getProfile(map, speaker);
        const target = AcousticEnvironmentService.profileFromMetrics(
            AcousticEnvironmentService.analyze(map, speaker)
        );
        assert.deepEqual(speakerProfile, target);
        assert.ok(speakerProfile.wetGain > 0);
        assert.equal(sourceProfiles.analysisCount, 1);

        now = 50;
        player.direction = 1;
        assert.equal(sourceProfiles.getProfile(map, speaker), speakerProfile);
        assert.equal(sourceProfiles.analysisCount, 1,
            "listener-only changes do not reanalyze source geometry");
    });

test("source profile cache follows source cells and geometry revisions", () => {
    const map = grid();
    const speaker = { x: 20, y: 20 };
    const cache = AcousticEnvironmentService.createProfileCache();
    const open = cache.getProfile(map, speaker);
    assert.equal(open.wetGain, 0);
    assert.equal(cache.analysisCount, 1);

    speaker.x = 60;
    enclose(map, speaker, 2);
    const enclosed = cache.getProfile(map, speaker);
    assert.ok(enclosed.wetGain > open.wetGain);
    assert.equal(cache.analysisCount, 2);
    assert.equal(cache.getProfile(map, speaker), enclosed);
    assert.equal(cache.analysisCount, 2);

    map.setWall(60, 18, false);
    const opened = cache.getProfile(map, speaker);
    assert.equal(cache.analysisCount, 3);
    assert.ok(opened.wetGain < enclosed.wetGain);
});

test("reverb profiles stay conservative and bounded", () => {
    const profile = AcousticEnvironmentService.profileFromMetrics({
        enclosure: 1,
        roomScale: 1,
        reflectionDensity: 1,
    });
    assert.ok(profile.wetGain <= 0.25);
    assert.ok(profile.dryGain >= 0.9);
    assert.ok(profile.delayTimeSeconds >= 0.006);
    assert.ok(profile.delayTimeSeconds <= 0.045);
    assert.ok(profile.decay <= 0.5);
    assert.ok(profile.totalDelays <= 4);
    assert.ok(profile.lowpassFilterCutoffHz >= 10000);
});

test("party speech receives different environments without changing voice", () => {
    const previous = Object.fromEntries([
        "Portrait", "SpeechSynthesizer", "document", "updateBattleLog",
    ].map(name => [name, global[name]]));
    const previousProvider = PartyMemberBuilder.acousticProfileProvider;
    try {
        const listener = { x: 20, y: 20 };
        const open = grid();
        const room = grid();
        enclose(room, listener, 2);
        let activeMap = open;
        const tracker = AcousticEnvironmentService.createTracker({
            transitionDurationMs: 0,
        });
        PartyMemberBuilder.setAcousticProfileProvider(() =>
            tracker.getProfile(activeMap, listener)
        );
        const requests = [];
        global.Portrait = { showPartyMember() {}, hide() {} };
        global.document = { createElement: () => {
            const element = { textContent: "" };
            Object.defineProperty(element, "innerHTML", { set(value) {
                element.textContent = value.replace(/<[^>]*>/g, "");
            } });
            return element;
        } };
        global.updateBattleLog = () => {};
        global.SpeechSynthesizer = {
            enabled: true,
            speak: (text, voice, callback, behavior) => {
                requests.push({ text, voice: { ...voice }, behavior });
                callback();
            },
        };
        const member = PartyMemberBuilder("Echo");
        member.voice = { pitch: 11, speed: 22, mouth: 33, throat: 44 };
        member.say("Open", false);
        activeMap = room;
        member.say("Room", false);
        assert.deepEqual(requests[0].voice, requests[1].voice);
        assert.equal(requests[0].behavior.acousticProfile.wetGain, 0);
        assert.ok(requests[1].behavior.acousticProfile.wetGain > 0);
    } finally {
        PartyMemberBuilder.setAcousticProfileProvider(previousProvider);
        for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete global[name];
            else global[name] = value;
        }
    }
});

test("spatial party speech does not precompute the player acoustic profile", () => {
    const previous = Object.fromEntries([
        "Portrait", "SpeechSynthesizer", "document", "updateBattleLog",
    ].map(name => [name, global[name]]));
    const previousProvider = PartyMemberBuilder.acousticProfileProvider;
    try {
        let providerCalls = 0;
        PartyMemberBuilder.setAcousticProfileProvider(() => {
            providerCalls++;
            return { wetGain: 0.2 };
        });
        const requests = [];
        global.Portrait = { showPartyMember() {}, hide() {} };
        global.document = { createElement: () => {
            const element = { textContent: "" };
            Object.defineProperty(element, "innerHTML", { set(value) {
                element.textContent = value.replace(/<[^>]*>/g, "");
            } });
            return element;
        } };
        global.updateBattleLog = () => {};
        global.SpeechSynthesizer = {
            enabled: true,
            spatialPlayback() {},
            speak: (text, voice, callback, behavior) => requests.push(behavior),
        };
        const member = PartyMemberBuilder("Echo");
        member.voice = { pitch: 1 };
        member.parent = { x: 3, y: 4 };
        member.say("Room", false);
        assert.equal(providerCalls, 0);
        assert.equal(requests[0].acousticProfile, undefined);
        assert.equal(requests[0].spatialSource, member.parent);
    } finally {
        PartyMemberBuilder.setAcousticProfileProvider(previousProvider);
        for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete global[name];
            else global[name] = value;
        }
    }
});
