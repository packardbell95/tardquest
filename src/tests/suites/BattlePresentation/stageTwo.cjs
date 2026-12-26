"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const fixture = require("../../helpers/movementFixture.cjs");
const ZipArchive = require("../../../scripts/TardQuestZipArchive.js");
const WorldPackage = require("../../../scripts/TardQuestWorldPackage.js");
const Schema = require("../../../scripts/BattlePresentationSchema.js");

const root = path.resolve(__dirname, "../../..");
const labPath = path.join(root,
    "examples/battle-presentation-stage-2-lab.tqworld");

async function loadLab() {
    const archive = await ZipArchive.open(
        new Blob([fs.readFileSync(labPath)]));
    const data = JSON.parse(await archive.text("world.json"));
    const { world } = fixture();
    assert.equal(world.fromData(data), true, world.lastLoadError);
    return { archive, data, world };
}

test("sprite effects validate keyframe channels and ordering", () => {
    const good = {
        id: "shake", name: "Shake", durationMs: 168,
        interpolation: "smooth",
        keyframes: [
            { offset: 0, translateX: -4, tintAmount: 1 },
            { offset: 0.5, translateX: 4, tintAmount: 0.5 },
            { offset: 1, translateX: 0, tintAmount: 0 },
        ],
    };
    assert.deepEqual(Schema.normalizeEffect(good), good);
    assert.throws(() => Schema.normalizeEffect({
        ...good, keyframes: [good.keyframes[1], good.keyframes[0]],
    }), /offset/);
    assert.throws(() => Schema.normalizeEffect({
        ...good, keyframes: [
            { offset: 0, unsupportedEffect: 1 },
            { offset: 1, translateX: 0 },
        ],
    }), /Invalid keyframe property/);
    assert.throws(() => Schema.normalizeEffect({
        ...good, keyframes: [
            { offset: 0, translateX: Infinity },
            { offset: 1 },
        ],
    }), /Invalid keyframe property/);
});

test("Stage 2 lab retains all WebM files and imports four renderer effects",
    async () => {
        const { archive, world, data } = await loadLab();
        assert.equal(world.getSpriteEffectDefinitions().length, 4);
        assert.equal(world.getBattlePresentationDefinitions().length, 24);
        assert.equal(world.getViewportOverlayDefinitions().length, 24);
        assert.equal(world.getQuestDefinitions().length, 3);
        assert.equal(world.getSpriteEffectDefinition("damage-reaction")
            .keyframes.length, 6);
        assert.equal(world.getSpriteEffectDefinition("dance-club-hits")
            .keyframes.length, 12);
        assert.deepEqual(world.getBattlePresentationDefinition(
            "presentation-crt").eventEffects,
            [{ event: "crtFlash", effectId: "crt-flash" }]);
        assert.deepEqual(world.getBattlePresentationDefinition(
            "presentation-dance-club").eventEffects,
            [{ event: "danceClubHits", effectId: "dance-club-hits" }]);
        for (const [id, overlay] of Object.entries(
            data.viewportOverlayDefinitions)) {
            assert.ok(archive.has(overlay.src), `Missing WebM ${id}`);
            const original = fs.readFileSync(path.join(root,
                "assets/viewport-overlays", `${id}.webm`));
            const embedded = Buffer.from(await (await archive.blob(
                overlay.src)).arrayBuffer());
            assert.deepEqual(embedded, original, `Changed WebM ${id}`);
        }
    });

test("presentation resolution honors move, player weapon, combatant, World",
    async () => {
        const { world } = await loadLab();
        assert.equal(world.resolveBasicAttackPresentation({
            partyMemberDefinitionId: "player",
            isPlayerCharacter: true,
        }).id, "presentation-slash");
        assert.equal(world.resolveBasicAttackPresentation({
            partyMemberDefinitionId: "mole-member",
        }).id, "presentation-rat-chomp");
        assert.equal(world.resolveBasicAttackPresentation({
            partyMemberDefinitionId: "bagler",
        }).id, "presentation-pointy-stick");
        assert.equal(world.resolveBasicAttackPresentation({
            partyMemberDefinitionId: "player",
            isPlayerCharacter: true,
            weaponId: "training-stick",
        }).id, "presentation-pointy-stick");
        assert.equal(world.resolveBasicAttackPresentation({
            partyMemberDefinitionId: "mole-member",
            isPlayerCharacter: false,
            weaponId: "training-stick",
        }).id, "presentation-rat-chomp");
        assert.equal(world.setMoveDefinition({
            id: "magic", name: "Magic", powerPoints: 1,
            battlePresentationId: "presentation-crt",
        }), true);
        assert.equal(world.resolveBasicAttackPresentation({
            partyMemberDefinitionId: "player",
            isPlayerCharacter: true,
            weaponId: "training-stick",
            moveId: "magic",
        }).id, "presentation-crt");
        assert.equal(world.resolveBasicAttackPresentation({
            partyMemberDefinitionId: "unknown-member",
        }).id, "presentation-slash");
    });

test("renaming referenced definitions updates all references", async () => {
    const { world } = await loadLab();
    assert.equal(world.renameSpriteEffectDefinition("damage-reaction",
        "damage-wobble"), true);
    assert.equal(world.getBattlePresentationDefinition(
        "presentation-slash").hitEffectId, "damage-wobble");
    assert.equal(world.renameSpriteEffectDefinition("crt-flash",
        "television-flash"), true);
    assert.equal(world.getBattlePresentationDefinition(
        "presentation-crt").eventEffects[0].effectId,
        "television-flash");

    assert.equal(world.renameBattlePresentationDefinition(
        "presentation-slash", "default-slash"), true);
    assert.equal(world.battlePresentationDefaults.basicAttackId,
        "default-slash");
    assert.equal(world.getPartyMemberDefinition("player")
        .basicAttackPresentationId, "default-slash");
    assert.equal(world.renameBattlePresentationDefinition(
        "presentation-pointy-stick", "training-attack"), true);
    assert.equal(world.getWeaponDefinition("training-stick")
        .attackPresentationId, "training-attack");
    assert.equal(world.getPartyMemberDefinition("bagler")
        .basicAttackPresentationId, "training-attack");

    assert.equal(world.renameViewportOverlayDefinition("crt",
        "television"), true);
    assert.equal(world.getBattlePresentationDefinition(
        "presentation-crt").overlayId, "television");
    assert.equal(world.getViewportOverlayDefinition("crt"), null);
    assert.equal(world.fromData(world.toData()), true,
        world.lastLoadError);
});

test("referenced definitions and required overlay cues cannot be deleted",
    async () => {
        const { world } = await loadLab();
        assert.equal(world.removeSpriteEffectDefinition("damage-reaction"),
            false);
        assert.equal(world.removeBattlePresentationDefinition(
            "presentation-slash"), false);
        assert.equal(world.removeViewportOverlayDefinition("slash"), false);
        const overlay = world.getViewportOverlayDefinition("slash");
        assert.equal(world.setViewportOverlayDefinition({
            ...overlay, cues: [],
        }), false);
        assert.equal(world.getViewportOverlayDefinition("slash")
            .cues[0].event, "attackPeak");
        assert.equal(world.removeBattlePresentationDefinition(
            "presentation-boosta"), true);
        assert.equal(world.removeSpriteEffectDefinition("nonexistent"), false);
    });

test("invalid presentation references are rejected atomically", async () => {
    const { world } = await loadLab();
    assert.equal(world.setBattlePresentationDefinition({
        id: "bad", name: "Invalid", overlayId: "missing",
    }), false);
    assert.equal(world.setBattlePresentationDefinition({
        id: "bad", name: "Invalid", overlayId: "slash",
        impactEvent: "unknownCue",
    }), false);
    assert.equal(world.setBattlePresentationDefinition({
        id: "bad", name: "Invalid", overlayId: "slash",
        eventEffects: [{ event: "attackPeak", effectId: "missing" }],
    }), false);
    assert.equal(world.setPartyMemberDefinition({
        id: "bad-party-member", name: "Bad",
        basicAttackPresentationId: "nonexistent",
    }), false);
    assert.equal(world.setWeaponDefinition({
        id: "bad-weapon", name: "Bad",
        attackPresentationId: "nonexistent",
    }), false);
    assert.equal(world.setMoveDefinition({
        id: "bad-move", name: "Bad", powerPoints: 1,
        battlePresentationId: "nonexistent",
    }), false);
    const data = world.toData();
    data.battlePresentationDefaults.basicAttackId = "bad";
    assert.equal(world.fromData(data), false);
    assert.match(world.lastLoadError, /missing Battle Presentation/);
    assert.equal(world.getBattlePresentationDefinitions().length, 24);
});

test("World package round trip retains authored effects, bindings, and assets",
    async () => {
        const opened = await WorldPackage.open(
            new Blob([fs.readFileSync(labPath)]));
        try {
            const exported = await WorldPackage.create(opened.worldData, {
                assetStore: opened.assetStore,
            });
            const reloaded = await WorldPackage.open(exported);
            try {
                assert.equal(Object.keys(reloaded.worldData
                    .spriteEffectDefinitions).length, 4);
                assert.equal(Object.keys(reloaded.worldData
                    .battlePresentationDefinitions).length, 24);
                assert.equal(reloaded.worldData.partyMemberDefinitions
                    ["mole-member"].basicAttackPresentationId,
                    "presentation-rat-chomp");
                assert.equal(reloaded.worldData.weaponDefinitions
                    ["training-stick"].attackPresentationId,
                    "presentation-pointy-stick");
                assert.equal(Object.keys(reloaded.worldData
                    .viewportOverlayDefinitions).length, 24);
            } finally {
                reloaded.assetStore.dispose?.();
            }
        } finally {
            opened.assetStore.dispose?.();
        }
    });

test("editor exposes authored effect, presentation, and attack selectors", () => {
    const html = fs.readFileSync(path.join(root, "editor.html"), "utf8");
    const code = fs.readFileSync(path.join(root,
        "scripts/editor/Editor.js"), "utf8");
    const extension = fs.readFileSync(path.join(root,
        "scripts/editor/EditorBattlePresentations.js"), "utf8");
    assert.match(html, /data-definition-group-button="presentations"/);
    assert.match(html, /value="spriteEffect"/);
    assert.match(html, /value="battlePresentation"/);
    assert.match(html, /id="worldBattlePresentationDefaults"/);
    assert.match(code, /basicAttackPresentationId/);
    assert.match(code, /attackPresentationId/);
    assert.match(code, /battlePresentationId/);
    assert.match(extension, /Additional Cue Effects/);
    assert.match(extension, /Keyframe/);

    const { context, world } = fixture();
    vm.runInContext(code, context);
    vm.runInContext(extension, context);
    const editor = vm.runInContext("Editor", context);
    editor.world = world;
    editor.updateDefinitionTypeControls = () => {};
    editor.updateDefinitionList = () => {};
    editor.updateDefinitionEditor = () => {};
    editor.focusPrimaryDefinitionField = () => {};
    assert.equal(editor.selectDefinitionType("spriteEffect"), true);
    assert.equal(editor.definitionEditing.group, "presentations");
    const effect = editor.createNewDefinition();
    assert.ok(effect);
    assert.equal(editor.selectDefinitionType("battlePresentation"), true);
    const presentation = editor.createNewDefinition();
    assert.ok(presentation);
    assert.equal(editor.duplicateCurrentDefinition()?.name,
        "New Battle Presentation Copy");
});
