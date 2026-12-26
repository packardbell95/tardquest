"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const PartyMemberVoice = require(
    "../../../scripts/engine/Entities/Party/PartyMemberVoice.js"
);
const PartyMemberDefinitionRepository = require(
    "../../../scripts/engine/Entities/Party/PartyMemberDefinitionRepository.js"
);
const PartyMemberBuilder = require(
    "../../../scripts/engine/Entities/Party/PartyMemberBuilder.js"
);

test("party-member voice defaults and supported boundaries normalize", () => {
    assert.deepEqual(PartyMemberVoice.normalize(), {
        pitch: 48, speed: 45, mouth: 163, throat: 160,
    });
    assert.deepEqual(PartyMemberVoice.normalize({
        pitch: 0, speed: 1, mouth: 0, throat: 255,
    }), { pitch: 0, speed: 1, mouth: 0, throat: 255 });
    assert.deepEqual(PartyMemberVoice.normalize({
        pitch: 255, speed: 255, mouth: 255, throat: 0,
    }), { pitch: 255, speed: 255, mouth: 255, throat: 0 });
});

test("party-member voice rejects malformed and unsupported values", () => {
    for (const voice of [
        { pitch: 1.5 }, { pitch: -1 }, { speed: 0 }, { mouth: 256 },
        { throat: Infinity }, { resonance: 10 }, null, [],
    ]) {
        assert.throws(() => PartyMemberVoice.normalize(voice));
        assert.equal(PartyMemberVoice.isValid(voice), false);
    }
});

test("runtime members receive exact authored or shared default voices", () => {
    const authoredVoice = { pitch: 1, speed: 2, mouth: 3, throat: 4 };
    const authored = PartyMemberDefinitionRepository.create({
        id: "authored", voice: authoredVoice,
    });
    const fallback = PartyMemberDefinitionRepository.create({ id: "default" });
    assert.deepEqual(authored.voice, authoredVoice);
    assert.deepEqual(fallback.voice, PartyMemberVoice.defaults);
});

test("party-member speech uses its voice, portrait, and name-only tint", () => {
    const previous = Object.fromEntries([
        "Portrait", "SpeechSynthesizer", "document", "updateBattleLog",
    ].map(name => [name, global[name]]));
    const calls = [];
    const previousAcousticProvider =
        PartyMemberBuilder.acousticProfileProvider;
    try {
        global.Portrait = {
            showPartyMember: member => calls.push(["show", member]),
            hide: () => calls.push(["hide"]),
        };
        global.SpeechSynthesizer = { speak: (...args) => calls.push(["speak", ...args]) };
        global.document = { createElement: () => {
            const element = { textContent: "" };
            Object.defineProperty(element, "innerHTML", { set(value) {
                element.textContent = value.replace(/<[^>]*>/g, "");
            } });
            return element;
        } };
        let logLine;
        global.updateBattleLog = value => { logLine = value; };

        const member = PartyMemberBuilder("Azure");
        member.portrait.tint = "#12abef";
        member.voice = { pitch: 7, speed: 8, mouth: 9, throat: 10 };
        const acousticProfile = {
            wetGain: 0.2, dryGain: 0.9, delayTimeSeconds: 0.04,
            decay: 0.3, totalDelays: 3, lowpassFilterCutoffHz: 16000,
        };
        PartyMemberBuilder.setAcousticProfileProvider(() => acousticProfile);
        let completed = false;
        member.say("Hello <em>there</em>", true, () => { completed = true; });

        assert.equal(calls[0][0], "show");
        assert.deepEqual(calls[1].slice(0, 3), [
            "speak", "Hello there", member.voice,
        ]);
        assert.match(logLine,
            /^<span><span class="name" style="color: #12abef">/);
        assert.match(logLine, /"Hello <em>there<\/em>"<\/span>$/);
        assert.equal(logLine.includes(
            'style="color: #12abef">"Hello'
        ), false);
        assert.deepEqual(calls[1][4], {
            acousticProfile,
            spatialSource: null,
            getAcousticProfile: undefined,
            onError: undefined,
        });
        calls[1][3]();
        assert.equal(completed, true);
        assert.deepEqual(calls.at(-1), ["hide"]);

        let acousticRequests = 0;
        PartyMemberBuilder.setAcousticProfileProvider(() => {
            acousticRequests++;
            return acousticProfile;
        });
        global.SpeechSynthesizer.enabled = false;
        global.SpeechSynthesizer.speak = (message, voice, callback) =>
            callback();
        member.say("Silent synthesis", true);
        assert.equal(acousticRequests, 0);
        assert.match(logLine, /Silent synthesis/);
    } finally {
        PartyMemberBuilder.setAcousticProfileProvider(
            previousAcousticProvider
        );
        for (const [name, value] of Object.entries(previous)) {
            if (value === undefined) delete global[name];
            else global[name] = value;
        }
    }
});
