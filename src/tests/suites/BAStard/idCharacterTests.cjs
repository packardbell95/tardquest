"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const CodeEditor = require("../../../scripts/editor/BAStardCodeEditor.js");
const createMovementFixture = require("../../helpers/movementFixture.cjs");

function significantTokens(source) {
    return BAStard.tokenize(source)
        .filter(token => token.kind !== "eof")
        .map(({ kind, value }) => [kind, value]);
}

test("hyphenated entity references remain single lexer tokens", () => {
    assert.deepEqual(significantTokens("return @goblin-king_02"), [
        ["word", "return"], ["reference", "goblin-king_02"],
    ]);
    assert.deepEqual(significantTokens("return @goblin-1"), [
        ["word", "return"], ["reference", "goblin-1"],
    ]);
    assert.deepEqual(significantTokens("return @goblin - 1"), [
        ["word", "return"], ["reference", "goblin"],
        ["operator", "-"], ["number", 1],
    ]);
    assert.deepEqual(significantTokens("return goblin-1"), [
        ["word", "return"], ["word", "goblin"],
        ["operator", "-"], ["number", 1],
    ]);
    assert.throws(() => BAStard.tokenize("return @9goblin"), {
        code: "REFERENCE_NAME",
    });
});

test("BAStard editor highlights and counts hyphenated references", () => {
    const source = "return @goblin-king_02 is @goblin_1";
    const references = CodeEditor.tokens(source)
        .filter(token => token.kind === "reference")
        .map(token => source.slice(token.start, token.end));
    assert.deepEqual(references, ["@goblin-king_02", "@goblin_1"]);
    assert.deepEqual(CodeEditor.simpleArguments(
        "@goblin-king_02 @goblin_1"
    ), ["@goblin-king_02", "@goblin_1"]);
});

test("hyphenated runtime names resolve and survive save restoration", () => {
    const first = new BAStard.Runtime();
    const owner = first.createScope("owner", {
        mapId: "level-1", entityId: "goblin",
    });
    const dashed = first.createScope("dashed", {
        mapId: "level-1", entityId: "goblin-1",
    });
    const underscored = first.createScope("underscored", {
        mapId: "level-1", entityId: "goblin_king",
    });
    const evaluate = (runtime, activeOwner, source) => runtime.run(
        BAStard.compile(source), "main", {
            owner: activeOwner, mapId: "level-1",
        }
    ).value;

    assert.equal(evaluate(first, owner, "return @goblin-1"), dashed);
    assert.equal(evaluate(first, owner, "return @goblin_king"), underscored);
    assert.equal(evaluate(first, owner,
        'return "{{ @goblin-1 is @goblin-1 }}"'), "true");
    assert.equal(first.setEntityScriptId(dashed, "orc-02"), true);
    assert.equal(evaluate(first, owner, "return @orc-02"), dashed);
    assert.equal(evaluate(first, owner, "return @goblin-1"), false);

    const savedState = JSON.parse(JSON.stringify(first.exportState()));
    const restored = new BAStard.Runtime();
    const restoredOwner = restored.createScope("owner", {
        mapId: "level-1", entityId: "goblin",
    });
    restored.createScope("dashed", { mapId: "level-1" });
    restored.createScope("underscored", { mapId: "level-1" });
    assert.deepEqual(restored.importState(savedState), {
        restoredScopes: 3, missingScopes: 0,
    });
    assert.equal(evaluate(restored, restoredOwner, "return @orc-02"),
        restored.getScopeReference("dashed"));
    assert.equal(evaluate(restored, restoredOwner, "return @goblin_king"),
        restored.getScopeReference("underscored"));
    assert.equal(restored.isEntityScriptIdAvailable("level-1", "orc-02"),
        false);
    assert.equal(restored.isEntityScriptIdAvailable("level-1", "goblin-2"),
        true);
    for (const invalid of ["-goblin", "7goblin", "bad id", "@goblin"]) {
        assert.equal(restored.isEntityScriptIdAvailable(
            "level-1", invalid
        ), false);
    }
});

test("authored placement hyphenated IDs become script aliases", () => {
    const game = createMovementFixture();
    assert.equal(game.world.setEntityDefinition({
        id: "goblin-king", name: "Goblin King",
    }), true);
    assert.ok(game.map.addEntityPlacement("goblin-king", 4, 4, {
        id: "goblin_king",
    }));
    assert.equal(game.map.renameEntityPlacement(
        "goblin_king", "goblin-king_02"
    ), true);
    assert.equal(game.map.getEntityPlacement("goblin-king_02")?.id,
        "goblin-king_02");
    assert.equal(game.map.renameEntityPlacement("goblin-king_02", "1bad"),
        false);
    assert.equal(game.map.addEntityPlacement("goblin-king", 4, 4, {
        id: "@invalid",
    }), null);
    game.bridge.apply(game.world, game.map, game.player, true);
    const named = game.map.entities.find(entity =>
        entity.placementId === "goblin-king_02");
    assert.ok(named);
    const actor = game.map.entities.find(entity =>
        entity.placementId === "walker");
    const originalProgram = actor.scriptProgram;
    actor.scriptProgram = game.BAStard.compile({
        handlers: {
            check: "return @goblin-king_02 is not false",
        },
    });
    try {
        const result = game.bridge.dispatch(actor.scriptOwner,
            actor, "check", game.map, game.player);
        assert.equal(result.value, true);
    } finally {
        actor.scriptProgram = originalProgram;
    }
    assert.equal(game.bridge.inspectEntity(game.map.id,
        "goblin-king_02").entityId, "goblin-king_02");
    const save = game.bridge.exportGameplayState();
    game.bridge.restoreGameplayState(save);
    assert.equal(game.bridge.inspectEntity(game.map.id,
        "goblin-king_02").entityId, "goblin-king_02");
});
