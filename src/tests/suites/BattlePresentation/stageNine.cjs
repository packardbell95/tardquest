"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Preview = require(
    "../../../scripts/editor/BattlePresentationPreview.js"
);

const root = path.resolve(__dirname, "../../..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");
const feedback = (timeMs, hit = "hit", hp = 50, damage = 12) =>
    Preview.feedbackAt(timeMs, 200, hit, hp, damage);

test("sample HP and log do not change before the authored impact", () => {
    assert.deepEqual({ ...feedback(199) }, {
        maxHp: 50, visibleHp: 50, lostHp: 0,
        outcome: "pending", rumbling: false,
    });
    assert.equal(feedback(200).visibleHp, 38);
    assert.equal(feedback(200).outcome, "hit");
    assert.equal(feedback(999).rumbling, true);
    assert.equal(feedback(1000).rumbling, false);
    assert.equal(feedback(199).visibleHp, 50);
});

test("misses and zero-damage attacks preserve HP", () => {
    const miss = feedback(200, "miss");
    const blocked = feedback(200, "blocked", 50, 0);
    assert.equal(miss.outcome, "miss");
    assert.equal(blocked.outcome, "blocked");
    assert.equal(miss.visibleHp, 50);
    assert.equal(blocked.visibleHp, 50);
    assert.equal(miss.rumbling, false);
    assert.equal(blocked.rumbling, false);
});

test("lethal damage is capped to actual HP lost", () => {
    const lethal = feedback(300, "hit", 8, 9999);
    assert.equal(lethal.visibleHp, 0);
    assert.equal(lethal.lostHp, 8);
    assert.equal(lethal.outcome, "defeated");
    const recovered = feedback(100, "hit", 8, 9999);
    assert.equal(recovered.visibleHp, 8);
});

test("zero sample damage retains the selected Hit reaction", () => {
    const preview = Object.create(Preview.prototype);
    preview.definition = { hitEffectId: "hit-effect", missEffectId: "miss-effect", blockedEffectId: "blocked-effect" };
    preview.hitResult = "hit";
    preview.damagePoints = 0;
    assert.equal(preview.outcomeMedia().effectId, "hit-effect");
    assert.equal(feedback(200, "hit", 50, 0).outcome, "hit");
    preview.hitResult = "blocked";
    assert.equal(preview.outcomeMedia().effectId, "blocked-effect");
});

test("sample values update in-place without authoring World data", () => {
    const preview = Object.create(Preview.prototype);
    preview.timeMs = 210;
    const calls = [];
    preview.refreshTimeline = () => calls.push("timeline");
    preview.renderAt = timeMs => calls.push(timeMs);
    preview.setSampleValues(40, 9);
    assert.equal(preview.startingHp, 40);
    assert.equal(preview.damagePoints, 9);
    assert.deepEqual(calls, ["timeline", 210]);
});

test("simulated battle UI uses textContent for authored sprite names", () => {
    const values = {};
    let rumbling = null;
    const preview = Object.create(Preview.prototype);
    preview.feedbackHpMeter = {};
    preview.feedbackHpText = { textContent: "" };
    preview.feedbackLog = { textContent: "" };
    preview.feedbackHost = {
        dataset: {},
        classList: { toggle(name, enabled) {
            assert.equal(name, "is-rumbling");
            rumbling = enabled;
        } },
    };
    preview.world = {
        getSpriteDefinition: () => ({ name: "<Mole>" }),
    };
    preview.spriteId = "mole";
    preview.events = [{ impact: true, timeMs: 200 }];
    preview.hitResult = "hit";
    preview.startingHp = 50;
    preview.damagePoints = 12;
    preview.timeMs = 199;
    preview.playing = true;
    preview.paintFeedback();
    assert.equal(preview.feedbackHpMeter.value, 50);
    assert.equal(preview.feedbackLog.textContent,
        "Awaiting impact — HP and log remain unchanged.");
    assert.equal(rumbling, false);
    preview.timeMs = 200;
    preview.paintFeedback();
    assert.equal(preview.feedbackHpMeter.value, 38);
    assert.equal(preview.feedbackHpMeter.max, 50);
    assert.equal(preview.feedbackHpText.textContent, "38 / 50 HP");
    assert.equal(preview.feedbackLog.textContent,
        "<Mole> takes 12 HP damage!");
    assert.equal(preview.feedbackHost.dataset.outcome, "hit");
    assert.equal(rumbling, true);
    preview.playing = false;
    preview.paintFeedback();
    assert.equal(rumbling, false);
});

test("Stage 9 exposes opt-in simulated UI and unchanged World schema", () => {
    const script = read("scripts/editor/EditorBattlePresentations.js");
    const css = read("assets/editor/interface.css");
    const html = read("editor.html");
    assert.match(script, /Starting HP \(sample\)/);
    assert.match(script, /Damage \(sample\)/);
    assert.match(script, /new EditorBattlePresentationPreview\(\{/);
    assert.match(script, /feedbackHost: \$feedback/);
    assert.match(script, /state\.damagePoints = damage/);
    assert.match(css, /\.battle-presentation-preview-feedback/);
    assert.match(css, /\.is-rumbling/);
    assert.match(html, /BattlePresentationPreview\.js\?v=battle-feedback-preview-1/);
});
