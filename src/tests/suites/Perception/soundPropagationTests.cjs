"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Hearing = require("../../../scripts/engine/Perception/HearingPerceptionService.js");
const Sound = require("../../../scripts/engine/Perception/SoundPropagationService.js");
const Spatial = require("../../../scripts/engine/Audio/SpatialAudioRenderer.js");

function map(width, height, walls = []) {
    const blocked = new Set(walls.map(([x, y]) => `${x},${y}`));
    return { id: "map", width, height,
        inBounds: (x, y) => Number.isInteger(x) && Number.isInteger(y) &&
            x >= 0 && y >= 0 && x < width && y < height,
        getCell: (x, y) => ({ isWall: blocked.has(`${x},${y}`) }),
        setWall(x, y, wall) {
            if (wall) blocked.add(`${x},${y}`);
            else blocked.delete(`${x},${y}`);
        } };
}
const listener = (x, y, direction = 0, range = 50, sensitivity = 1) =>
    ({ x, y, direction, hearingRange: range, hearingSensitivity: sensitivity });

test("sound spatial settings normalize to the three author-facing controls", () => {
    const normalized = Sound.normalizeSpatial({ diegetic: false,
        baseAmplitude: 0.7, distanceLoss: 0.4, turnFactor: 0.5,
        wallTransmission: 0.2, minimumAudibleAmplitude: 0.1,
        propagationMode: "direct", reverbInfluence: 0.25 });
    assert.deepEqual(normalized, { loudness: 0.7,
        propagationMode: "direct", reverbInfluence: 0.25 });
    assert.deepEqual(Sound.normalizeSpatial(), Sound.spatialDefaults);
    assert.throws(() => Sound.normalizeSpatial({ imaginaryLoss: 0.5 }),
        /Invalid spatial sound configuration/);
});

test("listener range has a smooth response and reaches exact zero", () => {
    const samples = [0, 2.5, 5, 7.5, 10].map(effectiveDistance =>
        Hearing.getHearingResponse({ signalAmplitude: 1, effectiveDistance,
            hearingRange: 10, hearingSensitivity: 1 }));
    assert.deepEqual(samples.map(sample => sample.rangeGain),
        [1, 0.84375, 0.5, 0.15625, 0]);
    assert.ok(samples.every((sample, index) => index === 0 ||
        sample.perceivedAmplitude <= samples[index - 1].perceivedAmplitude));
    assert.equal(Hearing.getHearingResponse({ signalAmplitude: 1,
        effectiveDistance: 11, hearingRange: 10,
        hearingSensitivity: 20 }).perceivedAmplitude, 0);
});

test("hearing sensitivity changes the shared perceived amplitude", () => {
    const gameMap = map(5, 1);
    const emission = Sound.createEmission(gameMap, "whisper", 0, 0, {
        spatial: { loudness: 0.2, propagationMode: "direct" },
    });
    const ordinary = Sound.perceive(gameMap, emission,
        listener(2, 0, 0, 5, 1));
    const sensitive = Sound.perceive(gameMap, emission,
        listener(2, 0, 0, 5, 2));
    assert.equal(sensitive.perceivedAmplitude,
        ordinary.perceivedAmplitude * 2);
    assert.equal(ordinary.amplitude, sensitive.amplitude,
        "sensitivity must not rewrite the physical signal");
});

test("environment propagation follows open paths and attenuates turns", () => {
    const gameMap = map(7, 5, [[2, 0], [2, 1], [2, 2], [2, 3]]);
    const emission = Sound.createEmission(gameMap, "bell", 1, 1, {
        hearing: { defaultTurnFactor: 0.8 },
        spatial: { loudness: 1, propagationMode: "environment" },
    });
    const farListener = listener(5, 1, 3, 20, 1);
    const wave = Sound.propagate(gameMap, emission,
        { listeners: [farListener] });
    const near = wave.get("1,2");
    const far = wave.get("5,1");
    assert.ok(far.pathDistance > 4);
    assert.ok(far.turns > 0);
    assert.ok(near.amplitude > far.amplitude);
    const heard = Sound.perceive(gameMap, emission, farListener, wave);
    assert.equal(heard.audible, true);
    assert.equal(heard.pathDistance, far.pathDistance);
    assert.equal(heard.turns, far.turns);
    assert.notEqual(heard.relativeBearing,
        Sound.relativeBearing(1, 1, farListener),
        "arrival bearing follows the routed path rather than the blocked ray");
});

test("environment propagation uses current openings", () => {
    const gameMap = map(6, 3, [[2, 0], [2, 1], [2, 2]]);
    const emission = () => Sound.createEmission(gameMap, "bell", 0, 1, {
        spatial: { propagationMode: "environment" },
    });
    const target = listener(4, 1, 0, 10, 1);
    assert.equal(Sound.propagate(gameMap, emission(),
        { listeners: [target] }).has("4,1"), false);
    gameMap.setWall(2, 1, false);
    assert.equal(Sound.propagate(gameMap, emission(),
        { listeners: [target] }).has("4,1"), true);
});

test("direct propagation uses world wall transmission, never asset tuning", () => {
    const gameMap = map(5, 1, [[2, 0]]);
    const target = listener(4, 0, 3, 10, 1);
    const create = transmission => Sound.createEmission(gameMap, "boom", 0, 0,
        { hearing: { defaultWallTransmission: transmission }, spatial: {
            propagationMode: "direct", wallTransmission: 1 } });
    assert.equal(Sound.perceive(gameMap, create(0), target).audible, false);
    assert.equal(Sound.perceive(gameMap, create(0.5), target).amplitude, 0.5);
    assert.equal(Sound.perceive(gameMap, create(1), target).amplitude, 1);
});

test("listener bounds prevent irrelevant environment traversal", () => {
    const gameMap = map(100, 1);
    const emission = Sound.createEmission(gameMap, "alarm", 0, 0, {
        spatial: { propagationMode: "environment" },
    });
    assert.equal(Sound.propagate(gameMap, emission, { listeners: [] }).size, 1);
    const wave = Sound.propagate(gameMap, emission, {
        listeners: [listener(99, 0, 0, 4, 1)],
    });
    assert.equal(wave.has("4,0"), true);
    assert.equal(wave.has("5,0"), false);
});

test("hearing range is a hard maximum independent of loudness", () => {
    const gameMap = map(6, 1);
    const emission = Sound.createEmission(gameMap, "alarm", 0, 0, {
        spatial: { loudness: 1, propagationMode: "direct" },
    });
    assert.equal(Sound.perceive(gameMap, emission,
        listener(3, 0, 0, 3, 100)).audible, false);
    assert.equal(Sound.perceive(gameMap, emission,
        listener(3, 0, 0, 4, 1)).audible, true);
});

test("source loudness scales perception for the same listener and path", () => {
    const gameMap = map(6, 1);
    const target = listener(3, 0, 0, 6, 1);
    const perceive = loudness => Sound.perceive(gameMap,
        Sound.createEmission(gameMap, "tone", 0, 0, { spatial: {
            loudness, propagationMode: "direct" } }), target
    ).perceivedAmplitude;
    assert.equal(perceive(0.8), perceive(0.4) * 2);
});

test("audible results carry identity and tags without a recognition threshold", () => {
    const gameMap = map(4, 1);
    const emission = Sound.createEmission(gameMap, "guard-step", 0, 0, {
        tags: ["footstep", "movement", "footstep"],
        recognitionThreshold: 1,
        spatial: { loudness: 0.2, propagationMode: "direct" },
    });
    assert.deepEqual(emission.tags, ["footstep", "movement"]);
    assert.equal(Object.hasOwn(emission, "recognitionThreshold"), false);
    const heard = Sound.perceive(gameMap, emission,
        listener(1, 0, 0, 4, 1));
    assert.equal(heard.recognition, "recognized");
    assert.equal(heard.soundId, "guard-step");
    assert.deepEqual(heard.tags, ["footstep", "movement"]);
});

test("facing direction and spatial playback use the perceived result", () => {
    for (let facing = 0; facing < 4; facing++) {
        for (let arrival = 0; arrival < 4; arrival++) {
            assert.equal(Sound.relativeDirection(
                Sound.directions[arrival], facing
            ), ["front", "right", "back", "left"][(arrival-facing+4)%4]);
        }
    }
    const base = { perceivedAmplitude: 0.6, turns: 3, pathDistance: 12 };
    assert.equal(Spatial.parameters({ ...base,
        relativeDirection: "left" }).pan, -1);
    assert.equal(Spatial.parameters({ ...base,
        relativeDirection: "right" }).pan, 1);
    const back = Spatial.parameters({ ...base, relativeDirection: "back" });
    assert.equal(back.pan, 0);
    assert.ok(back.lowpassHz < 20000);
    assert.ok(back.wet > 0);
});

test("entity source coordinates are immutable emission snapshots", () => {
    const gameMap = map(4, 4);
    const source = { x: 1, y: 1 };
    const emission = Sound.createEmission(gameMap, "voice", source.x,
        source.y, { sourceEntity: source,
            spatial: { propagationMode: "direct" } });
    source.x = 3;
    source.y = 3;
    const heard = Sound.perceive(gameMap, emission, listener(1, 2));
    assert.deepEqual([heard.sourceX, heard.sourceY], [1, 1]);
    assert.equal(heard.sourceEntity, source);
});

test("spatial renderer retains, smooths, phase-resumes, and gracefully stops voices",
    async () => {
    const OriginalContext = globalThis.AudioContext;
    const OriginalCache = globalThis.AudioBufferCache;
    class Parameter {
        constructor(value = 0) { this.value = value; this.ramps = []; }
        cancelScheduledValues() {}
        setValueAtTime(value) { this.value = value; }
        linearRampToValueAtTime(value, time) {
            this.value = value;
            this.ramps.push([value, time]);
        }
    }
    class Node {
        constructor(kind = "node") { this.kind = kind; this.targets = []; }
        connect(target) { this.targets.push(target); return target; }
    }
    class Source extends Node {
        loop = false;
        startArgs = null;
        start(...args) { this.startArgs = args; }
        stop() { this.onended?.(); }
    }
    let createdContext = null;
    class Context {
        constructor() { createdContext = this; }
        currentTime = 4;
        destination = new Node();
        sources = [];
        gains = [];
        filters = [];
        panners = [];
        delays = [];
        createGain() {
            const node = new Node("gain"); node.gain = new Parameter();
            this.gains.push(node); return node;
        }
        createBiquadFilter() {
            const node = new Node("filter"); node.frequency = new Parameter();
            this.filters.push(node); return node;
        }
        createStereoPanner() {
            const node = new Node("panner"); node.pan = new Parameter();
            this.panners.push(node);
            return node;
        }
        createDelay() {
            const node = new Node("delay"); node.delayTime = new Parameter();
            this.delays.push(node);
            return node;
        }
        createBuffer(channels, length, sampleRate) {
            const data = new Float32Array(length);
            return { duration: length / sampleRate,
                copyToChannel: samples => data.set(samples),
                getChannelData: () => data };
        }
        createBufferSource() {
            const source = new Source(); this.sources.push(source); return source;
        }
        resume() { return Promise.resolve(); }
        close() { return Promise.resolve(); }
    }
    class Cache {
        get() { return Promise.resolve({ duration: 8 }); }
        clear() {}
    }
    globalThis.AudioContext = Context;
    globalThis.AudioBufferCache = Cache;
    try {
        const renderer = new Spatial();
        renderer.setActive(true);
        const result = { perceivedAmplitude: 0.5, relativeDirection: "left",
            relativeBearing: -0.75, turns: 0, pathDistance: 1 };
        assert.equal(await renderer.play({ src: "wind.wav", spatial: {} },
            result, { voiceId: "wind", repeating: true, offsetSeconds: 10 }),
        "wind");
        const source = renderer.getActiveVoices()[0];
        assert.deepEqual(source, { id: "wind", repeating: true,
            stopping: false });
        assert.deepEqual(createdContext.sources[0].startArgs, [0, 2]);
        assert.equal(renderer.updateVoice("wind", { ...result,
            relativeBearing: 0.5, perceivedAmplitude: 0.75 }), true);
        assert.deepEqual(createdContext.panners[0].pan.ramps.at(-1), [0.5, 4.15]);
        assert.equal(await renderer.playSamples(
            new Float32Array(22050), 22050, result, {
                voiceId: "speech",
                acousticProfile: { wetGain: 0.2, dryGain: 0.95,
                    delayTimeSeconds: 0.02, decay: 0.4, totalDelays: 3,
                    lowpassFilterCutoffHz: 12000 },
            }
        ), "speech");
        assert.equal(createdContext.sources[1].buffer.duration, 1);
        assert.equal(createdContext.delays.length, 5,
            "SFX uses one reflection and speech allocates four tunable taps");
        const speechSource = createdContext.sources[1];
        const speechGain = speechSource.targets[0];
        const speechFilter = speechGain.targets[0];
        const speechPanner = speechFilter.targets.find(
            target => target.kind === "panner"
        );
        const speechDelays = speechFilter.targets.filter(
            target => target.kind === "delay"
        );
        assert.equal(speechPanner.targets[0].kind, "gain",
            "the directional dry path passes through the stereo panner");
        assert.equal(speechDelays.length, 4,
            "diffuse reflections branch from the shared filtered input");
        assert.ok(speechDelays.every(delay =>
            delay.targets[0].targets[0] ===
                speechDelays[0].targets[0].targets[0]
        ), "all reflection taps converge on one wet gain");
        const speechWet = speechDelays[0].targets[0].targets[0];
        assert.notEqual(speechPanner.targets[0], speechWet);
        assert.equal(renderer.updateVoice("speech", { ...result,
            relativeBearing: 0.25, perceivedAmplitude: 0.2 }, {
            acousticProfile: { wetGain: 0.1, dryGain: 0.96,
                delayTimeSeconds: 0.01, decay: 0.2, totalDelays: 2,
                lowpassFilterCutoffHz: 16000 },
        }), true);
        assert.equal(speechGain.gain.ramps.at(-1)[0], 0.2,
            "the upstream range gain attenuates dry and wet paths");
        assert.equal(speechPanner.pan.ramps.at(-1)[0], 0.25);
        assert.equal(speechWet.gain.ramps.at(-1)[0], 0.1,
            "pan changes preserve the diffuse wet path");
        assert.equal(renderer.getActiveVoices().length, 2);
        assert.equal(renderer.stopVoice("wind", { graceful: true }), true);
        assert.equal(createdContext.sources[0].loop, false);
        assert.deepEqual(renderer.getActiveVoices()[0], {
            id: "wind", repeating: false, stopping: true,
        });
        await renderer.close();
        assert.equal(renderer.getActiveVoices().length, 0);
    } finally {
        if (OriginalContext === undefined) delete globalThis.AudioContext;
        else globalThis.AudioContext = OriginalContext;
        if (OriginalCache === undefined) delete globalThis.AudioBufferCache;
        else globalThis.AudioBufferCache = OriginalCache;
    }
});
