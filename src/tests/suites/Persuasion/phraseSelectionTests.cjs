"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { PersuasionPhraseSelection } = require(
    "../../../scripts/game/PersuasionPhraseDialog.js"
);

const utterances = [
    { id: "grufta", displayText: "GRUFTA" },
    { id: "moi", displayText: "MOI" },
    { id: "klik", displayText: "KLIK" },
    { id: "skrak", displayText: "SKRAK" },
];

test("phrase selection requires three different utterances", () => {
    const selection = new PersuasionPhraseSelection(utterances);
    assert.equal(selection.select("grufta"), true);
    assert.equal(selection.select("grufta"), true);
    assert.equal(selection.select("moi"), true);
    assert.equal(selection.isComplete(), false);
    assert.equal(selection.select("klik"), true);
    assert.equal(selection.isComplete(), true);
    assert.deepEqual(
        selection.getPhrase().map(utterance => utterance.id),
        ["grufta", "moi", "klik"]
    );
});

test("phrase selection enforces its limit and supports changing a choice", () => {
    const selection = new PersuasionPhraseSelection(utterances);
    selection.select("grufta");
    selection.select("moi");
    selection.select("klik");
    assert.equal(selection.select("skrak"), false);
    assert.equal(selection.deselect("moi"), true);
    assert.equal(selection.select("skrak"), true);
    assert.deepEqual(selection.selectedIds, ["grufta", "klik", "skrak"]);
});

test("phrase selection rejects unknown and duplicate authored ids", () => {
    const selection = new PersuasionPhraseSelection(utterances);
    assert.equal(selection.select("missing"), false);
    assert.throws(
        () => new PersuasionPhraseSelection([utterances[0], utterances[0]]),
        /Duplicate utterance id/
    );
});
