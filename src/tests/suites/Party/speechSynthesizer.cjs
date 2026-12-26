"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const plain = value => JSON.parse(JSON.stringify(value));

function fixture(behavior = {}) {
    const requests = [];
    const syntheses = [];
    const errors = [];
    const context = vm.createContext({
        console: { ...console, error: (...args) => errors.push(args) },
        structuredClone, Float32Array,
        SamJs: class {
            constructor(options) {
                if (behavior.constructorError) throw behavior.constructorError;
                this.options = options;
            }
            speak(message) {
                if (behavior.speakError) throw behavior.speakError;
                requests.push({ message, options: this.options });
            }
            buf32(message) {
                if (behavior.bufError) throw behavior.bufError;
                syntheses.push({ message, options: this.options });
                return new Float32Array([0, 0.25, -0.25]);
            }
        },
    });
    vm.runInContext(fs.readFileSync(path.resolve(__dirname,
        "../../../scripts/SpeechSynthesizer.js"), "utf8"), context);
    return {
        requests, syntheses, errors,
        speech: vm.runInContext("SpeechSynthesizer", context),
    };
}

test("disabled gameplay speech completes immediately without synthesis", () => {
    const { speech, requests } = fixture();
    speech.enabled = false;
    let completed = 0;
    speech.speak("Hello", {}, () => completed++);
    speech.speak("", {}, () => completed++);
    assert.equal(completed, 2);
    assert.deepEqual(requests, []);
});

test("editor preview bypasses gameplay preference and is deterministic", () => {
    const { speech, requests } = fixture();
    speech.enabled = false;
    speech.preview("Gauge 2", {
        pitch: 4, speed: 5, mouth: 6, throat: 7,
    });
    assert.equal(requests.length, 1);
    assert.equal(requests[0].message.toLowerCase(), "gayge two");
    assert.equal(requests[0].options.singmode, false);
    assert.deepEqual(plain(requests[0].options.reverb), {
        wetGain: 0,
        dryGain: 1,
        delayTimeSeconds: 0,
        decay: 0,
        totalDelays: 0,
        lowpassFilterCutoffHz: 22050,
    });
    assert.deepEqual(Object.fromEntries(
        ["pitch", "speed", "mouth", "throat"].map(name =>
            [name, requests[0].options[name]])
    ), { pitch: 4, speed: 5, mouth: 6, throat: 7 });
});

test("gameplay speech passes a bounded caller-supplied acoustic profile", () => {
    const { speech, requests } = fixture();
    const voice = { pitch: 4, speed: 5, mouth: 6, throat: 7 };
    speech.speak("Room", voice, null, { acousticProfile: {
        wetGain: 0.3,
        dryGain: 0.9,
        delayTimeSeconds: 0.06,
        decay: 0.5,
        totalDelays: 4,
        lowpassFilterCutoffHz: 14000,
    } });
    assert.deepEqual(plain(requests[0].options.reverb), {
        wetGain: 0.25,
        dryGain: 0.9,
        delayTimeSeconds: 0.045,
        decay: 0.5,
        totalDelays: 4,
        lowpassFilterCutoffHz: 14000,
    });
    assert.deepEqual(Object.fromEntries(
        ["pitch", "speed", "mouth", "throat"].map(name =>
            [name, requests[0].options[name]])
    ), voice);
});

test("stopping speech completes active and queued dialogue requests", () => {
    const { speech, requests } = fixture();
    speech.setMode("queue");
    const completed = [];
    speech.speak("First", {}, () => completed.push("first"));
    speech.speak("Second", {}, () => completed.push("second"));
    assert.equal(speech.isSpeaking, true);
    assert.equal(requests.length, 1);
    assert.equal(speech.queue.length, 1);
    speech.stop();
    assert.deepEqual(completed, ["first", "second"]);
    assert.equal(speech.isSpeaking, false);
    assert.equal(speech.queue.length, 0);
    requests[0].options.onEnded();
    assert.deepEqual(completed, ["first", "second"],
        "a stale audio callback must not complete twice");
});

test("stop rejects speech started by active and queued cancellation callbacks",
    () => {
    const { speech } = fixture();
    speech.setMode("queue");
    const playback = [];
    const completed = [];
    const source = { x: 1, y: 1 };
    speech.setSpatialPlayback((samples, options) => {
        playback.push(options);
        return { stop() {} };
    });
    speech.speak("A", {}, () => {
        completed.push("A");
        speech.speak("from A", {}, () => completed.push("from A"), {
            force: true, spatialSource: source,
        });
    }, { spatialSource: source });
    speech.speak("B", {}, () => {
        completed.push("B");
        speech.speak("from B", {}, () => completed.push("from B"), {
            spatialSource: source,
        });
    }, { spatialSource: source });
    speech.speak("C", {}, () => completed.push("C"), {
        spatialSource: source,
    });

    speech.stop();
    assert.deepEqual(completed, ["A", "B", "C"]);
    assert.equal(playback.length, 1);
    assert.equal(speech.isSpeaking, false);
    assert.equal(speech.queue.length, 0);
});

test("nested stop is harmless and stale callbacks cannot settle new speech",
    () => {
    const { speech } = fixture();
    const playback = [];
    const completed = [];
    const source = { x: 1, y: 1 };
    speech.setSpatialPlayback((samples, options) => {
        playback.push(options);
        return { stop() {} };
    });
    speech.speak("A", {}, () => {
        completed.push("A");
        speech.stop();
    }, { spatialSource: source });
    speech.stop();
    speech.speak("B", {}, () => completed.push("B"), {
        spatialSource: source,
    });
    playback[0].onEnded();
    playback[0].onError(new Error("late A failure"));
    assert.deepEqual(completed, ["A"]);
    assert.equal(speech.isSpeaking, true);
    playback[1].onEnded();
    assert.deepEqual(completed, ["A", "B"]);
    assert.equal(speech.isSpeaking, false);
});

test("interrupt replacement excludes callback speech from the old request",
    () => {
    const { speech } = fixture();
    speech.setMode("interrupt");
    const playback = [];
    const completed = [];
    const source = { x: 1, y: 1 };
    speech.setSpatialPlayback((samples, options) => {
        playback.push(options);
        return { stop() {} };
    });
    speech.speak("A", {}, () => {
        completed.push("A");
        speech.speak("C", {}, () => completed.push("C"), {
            spatialSource: source,
        });
    }, { spatialSource: source });
    speech.speak("B", {}, () => completed.push("B"), {
        spatialSource: source,
    });
    assert.equal(playback.length, 2);
    playback[0].onEnded();
    assert.deepEqual(completed, ["A"]);
    playback[1].onEnded();
    assert.deepEqual(completed, ["A", "B"]);
});

test("skipToLast guards discarded callbacks and starts only its survivor", () => {
    const { speech } = fixture();
    speech.setMode("queue");
    const playback = [];
    const completed = [];
    const source = { x: 1, y: 1 };
    speech.setSpatialPlayback((samples, options) => {
        playback.push(options);
        return { stop() {} };
    });
    speech.speak("A", {}, () => completed.push("A"), {
        spatialSource: source,
    });
    speech.speak("B", {}, () => {
        completed.push("B");
        speech.speak("D", {}, () => completed.push("D"), {
            spatialSource: source,
        });
    }, { spatialSource: source });
    speech.speak("C", {}, () => completed.push("C"), {
        spatialSource: source,
    });
    speech.skipToLast();
    assert.deepEqual(completed, ["A", "B"]);
    assert.equal(playback.length, 2);
    playback[1].onEnded();
    assert.deepEqual(completed, ["A", "B", "C"]);
});

test("gameplay spatial speech uses SAM samples while preview stays direct", () => {
    const { speech, requests, syntheses } = fixture();
    const spatial = [];
    let completed = 0;
    speech.setSpatialPlayback((samples, options) => {
        spatial.push({ samples: [...samples], options });
        return { stop() {} };
    });
    const sourceEntity = { x: 2, y: 3 };
    speech.speak("Hello", { pitch: 7 }, () => completed++, {
        spatialSource: sourceEntity,
        acousticProfile: { wetGain: 0.1 },
    });
    assert.equal(requests.length, 0);
    assert.equal(syntheses.length, 1);
    assert.deepEqual(spatial[0].samples, [0, 0.25, -0.25]);
    assert.equal(spatial[0].options.sourceEntity, sourceEntity);
    assert.equal(spatial[0].options.sampleRate, 22050);
    spatial[0].options.onEnded();
    assert.equal(completed, 1);

    speech.preview("Preview", { pitch: 8 });
    assert.equal(requests.length, 1,
        "voice preview continues through SAM's neutral direct player");
});

test("spatial failure settles once and advances every queued request", () => {
    const { speech } = fixture();
    speech.setMode("queue");
    const playback = [];
    const completed = [];
    const reported = [];
    speech.setSpatialPlayback((samples, options) => {
        playback.push(options);
        return { stop() {} };
    });
    const source = { x: 1, y: 1 };
    const request = (name, onError) => speech.speak(name, {},
        () => completed.push(name), { spatialSource: source, onError });
    request("A", error => reported.push(error.message));
    request("B");
    request("C");

    playback[0].onError(new Error("speaker failed"));
    assert.deepEqual(completed, ["A"]);
    assert.deepEqual(reported, ["speaker failed"]);
    assert.equal(playback.length, 2, "B starts after A fails");
    playback[0].onEnded();
    assert.deepEqual(completed, ["A"], "A's stale end is ignored");
    playback[1].onEnded();
    assert.equal(playback.length, 3, "C starts after B ends");
    playback[2].onEnded();
    assert.deepEqual(completed, ["A", "B", "C"]);
    assert.equal(speech.isSpeaking, false);
});

test("throwing error and completion handlers cannot strand the queue", () => {
    const { speech, errors } = fixture();
    speech.setMode("queue");
    const playback = [];
    let secondCompleted = 0;
    speech.setSpatialPlayback((samples, options) => {
        playback.push(options);
        return { stop() {} };
    });
    const source = { x: 1, y: 1 };
    speech.speak("A", {}, () => { throw new Error("completion failed"); }, {
        spatialSource: source,
        onError: () => { throw new Error("report failed"); },
    });
    speech.speak("B", {}, () => secondCompleted++, { spatialSource: source });
    playback[0].onError(new Error("playback failed"));
    assert.equal(playback.length, 2);
    playback[1].onEnded();
    assert.equal(secondCompleted, 1);
    assert.equal(errors.length, 2);
});

test("skipToLast discards intermediates but completes its survivor at end", () => {
    const { speech } = fixture();
    speech.setMode("queue");
    const playback = [];
    const completed = [];
    speech.setSpatialPlayback((samples, options) => {
        playback.push(options);
        return { stop() {} };
    });
    const source = { x: 1, y: 1 };
    for (const name of ["A", "B", "C"]) {
        speech.speak(name, {}, () => completed.push(name), {
            spatialSource: source,
        });
    }
    speech.skipToLast();
    assert.deepEqual(completed, ["A", "B"]);
    assert.equal(playback.length, 2);
    playback[0].onEnded();
    assert.deepEqual(completed, ["A", "B"], "stale A cannot complete C");
    playback[1].onEnded();
    playback[1].onError(new Error("late failure"));
    assert.deepEqual(completed, ["A", "B", "C"]);
    speech.stop();
    assert.deepEqual(completed, ["A", "B", "C"]);
});

test("a failing skipToLast survivor completes once and becomes idle", () => {
    const { speech } = fixture();
    speech.setMode("queue");
    const playback = [];
    const completed = [];
    speech.setSpatialPlayback((samples, options) => {
        playback.push(options);
        return { stop() {} };
    });
    const source = { x: 1, y: 1 };
    for (const name of ["A", "B", "C"]) {
        speech.speak(name, {}, () => completed.push(name), {
            spatialSource: source,
        });
    }
    speech.skipToLast();
    playback[1].onError(new Error("C failed"));
    playback[1].onEnded();
    speech.stop();
    assert.deepEqual(completed, ["A", "B", "C"]);
    assert.equal(speech.isSpeaking, false);
    assert.equal(speech.queue.length, 0);
});

test("SAM generation failure reports diagnostics and advances the queue", () => {
    const failure = new Error("SAM failed");
    const { speech } = fixture({ bufError: failure });
    speech.setMode("queue");
    speech.setSpatialPlayback(() => ({ stop() {} }));
    const completed = [];
    const reported = [];
    const source = { x: 1, y: 1 };
    speech.speak("A", {}, () => completed.push("A"), {
        spatialSource: source,
        onError: error => reported.push(error),
    });
    speech.speak("B", {}, () => completed.push("B"), {
        spatialSource: source,
        onError: error => reported.push(error),
    });
    assert.deepEqual(completed, ["A", "B"]);
    assert.deepEqual(reported, [failure, failure]);
    assert.equal(speech.isSpeaking, false);
});

test("direct SAM failure uses the same settlement and diagnostics path", () => {
    const failure = new Error("direct SAM failed");
    const { speech } = fixture({ speakError: failure });
    let completed = 0;
    let reported = null;
    speech.speak("A", {}, () => completed++, {
        onError: error => { reported = error; },
    });
    assert.equal(completed, 1);
    assert.equal(reported, failure);
    assert.equal(speech.isSpeaking, false);
});

test("interrupt ignores the old source while ignore preserves the active one",
    () => {
        const { speech } = fixture();
        const playback = [];
        const completed = [];
        const source = { x: 1, y: 1 };
        speech.setSpatialPlayback((samples, options) => {
            playback.push(options);
            return { stop() {} };
        });
        speech.setMode("interrupt");
        speech.speak("A", {}, () => completed.push("A"), {
            spatialSource: source,
        });
        speech.speak("B", {}, () => completed.push("B"), {
            spatialSource: source,
        });
        assert.deepEqual(completed, ["A"]);
        playback[0].onEnded();
        assert.deepEqual(completed, ["A"]);

        speech.setMode("ignore");
        speech.speak("ignored", {}, () => completed.push("ignored"), {
            spatialSource: source,
        });
        assert.deepEqual(completed, ["A", "ignored"]);
        assert.equal(playback.length, 2);
        playback[1].onEnded();
        assert.deepEqual(completed, ["A", "ignored", "B"]);
});
