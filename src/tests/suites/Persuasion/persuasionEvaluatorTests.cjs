"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const PersuasionEvaluator = require(
    "../../../scripts/engine/Persuasion/PersuasionEvaluator.js"
);

const utterances = [
    {
        id: "grufta",
        displayText: "GRUFTA",
        qualities: { reassurance: 0.8, aggression: -0.2 },
    },
    {
        id: "moi",
        displayText: "MOI",
        qualities: { reassurance: 0.4, curiosity: 0.7 },
    },
    {
        id: "klik",
        displayText: "KLIK",
        qualities: { reassurance: 0.2, aggression: 0.6 },
    },
];

test("persuasion phrases require exactly three unique utterances", () => {
    assert.throws(
        () => PersuasionEvaluator.createPhrase(utterances.slice(0, 2)),
        /exactly 3/
    );
    assert.throws(
        () => PersuasionEvaluator.createPhrase([
            utterances[0], utterances[0], utterances[2],
        ]),
        /cannot repeat/
    );
    assert.deepEqual(
        PersuasionEvaluator.createPhrase(utterances).map(entry => entry.id),
        ["grufta", "moi", "klik"]
    );
});

test("quality composition is order independent and has diminishing returns",
    () => {
        const forwards = PersuasionEvaluator.combineQualities(utterances);
        const backwards = PersuasionEvaluator.combineQualities(
            [...utterances].reverse()
        );
        assert.deepEqual(forwards, backwards);
        assert.equal(forwards.reassurance, 0.8 + 0.4 * 0.5 + 0.2 * 0.25);
        assert.equal(forwards.curiosity, 0.7);
    });

test("evaluation compares every expressed quality with target disposition",
    () => {
        const result = PersuasionEvaluator.evaluate(utterances, {
            persuasion: {
                disposition: {
                    reassurance: 0.75,
                    aggression: -0.5,
                    curiosity: 0.25,
                },
            },
        });
        const expected =
            result.combinedQualities.reassurance * 0.75 +
            result.combinedQualities.aggression * -0.5 +
            result.combinedQualities.curiosity * 0.25;
        assert.equal(result.score, expected);
        assert.deepEqual(result.utteranceIds, ["grufta", "moi", "klik"]);
    });

test("callers may disable or tune diminishing returns", () => {
    const result = PersuasionEvaluator.combineQualities(utterances, {
        diminishingReturns: [1, 1, 1],
    });
    assert.ok(Math.abs(result.reassurance - 1.4) < 1e-12);
});

test("diverse perfect matches are not penalized versus quality stacking",
    () => {
        const stacked = PersuasionEvaluator.evaluate([
            { id: "a", qualities: { reassurance: 1 } },
            { id: "b", qualities: { reassurance: 1 } },
            { id: "c", qualities: { reassurance: 1 } },
        ], { persuasion: { disposition: { reassurance: 1 } } });
        const diverse = PersuasionEvaluator.evaluate([
            { id: "a", qualities: { reassurance: 1 } },
            { id: "b", qualities: { camaraderie: 1 } },
            { id: "c", qualities: { confidence: 1 } },
        ], { persuasion: { disposition: {
            reassurance: 1,
            camaraderie: 1,
            confidence: 1,
        } } });

        assert.equal(stacked.effectiveness, 1);
        assert.equal(diverse.effectiveness, 1);
        assert.ok(diverse.effectiveness >= stacked.effectiveness);
    });

test("repeated contributions retain diminishing marginal gains", () => {
    const contribution = count => PersuasionEvaluator.combineQualities([
        { id: "a", qualities: count >= 1 ? { reassurance: 1 } : {} },
        { id: "b", qualities: count >= 2 ? { reassurance: 1 } : {} },
        { id: "c", qualities: count >= 3 ? { reassurance: 1 } : {} },
    ]).reassurance;
    const firstGain = contribution(1);
    const secondGain = contribution(2) - contribution(1);
    const thirdGain = contribution(3) - contribution(2);

    assert.ok(firstGain > secondGain);
    assert.ok(secondGain > thirdGain);
});

test("final effectiveness preserves diminishing same-quality gains", () => {
    const effectiveness = count => PersuasionEvaluator.evaluate([
        { id: "a", qualities: count >= 1 ? { reassurance: 1 } : {} },
        { id: "b", qualities: count >= 2 ? { reassurance: 1 } : {} },
        { id: "c", qualities: count >= 3 ? { reassurance: 1 } : {} },
    ], { persuasion: { disposition: { reassurance: 1 } } }).effectiveness;
    const one = effectiveness(1);
    const two = effectiveness(2);
    const three = effectiveness(3);

    assert.ok(one < two);
    assert.ok(two < three);
    assert.ok(two - one > three - two);
});

test("strong opposed qualities reduce bounded effectiveness", () => {
    const result = PersuasionEvaluator.evaluate([
        { id: "a", qualities: { reassurance: 1 } },
        { id: "b", qualities: { aggression: 1 } },
        { id: "c", qualities: { curiosity: 1 } },
    ], { persuasion: { disposition: {
        reassurance: 1,
        aggression: -1,
        curiosity: -1,
    } } });

    assert.ok(result.effectiveness < 0);
    assert.ok(result.effectiveness >= -1);
});

test("recruitment IDs resolve current display text with missing-ID fallback",
    () => {
        const definitions = new Map(utterances.map(utterance =>
            [utterance.id, utterance]));
        assert.equal(PersuasionEvaluator.resolvePhraseDisplayText(
            ["grufta", "missing", "klik"],
            id => definitions.get(id)
        ), "GRUFTA missing KLIK");
    });
