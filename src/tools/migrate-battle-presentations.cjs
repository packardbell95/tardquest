"use strict";

// We retain the Stage 1 lab and filesystem videos as migration references.
const fs = require("node:fs");
const path = require("node:path");
const ZipArchive = require("../scripts/TardQuestZipArchive.js");

const root = path.resolve(__dirname, "..");
const sourcePath = path.join(root,
    "examples/battle-presentation-migration-lab.tqworld");
const defaultDestination = path.join(root,
    "examples/battle-presentation-stage-2-lab.tqworld");
const effectIds = {
    damageReaction: "damage-reaction",
    crtFlash: "crt-flash",
    poke: "poke",
    danceClubHits: "dance-club-hits",
};
const effectNames = {
    damageReaction: "Damage Reaction",
    crtFlash: "CRT Flash",
    poke: "Poke",
    danceClubHits: "Dance Club Hits",
};
const impactEvents = [
    "attackPeak", "poke", "punched", "chomped", "explode", "flashed",
    "groundImpact", "bouldingBallSpawned", "curtainClose",
];
const damagingOverlays = new Set([
    "slash", "fingernail", "pointy-stick", "wiffle-ball-bat",
    "nunchucks", "atlatl-spear", "bludgeoning-mace", "dance-club",
    "crt", "magic-pencil", "golden-wang", "pov-punched", "rat-chomp",
    "dog-bite", "ballzooka", "lode-gun",
]);

async function build(destinationPath = defaultDestination) {
    const archive = await ZipArchive.open(new Blob([
        fs.readFileSync(sourcePath),
    ]));
    const world = JSON.parse(await archive.text("world.json"));
    const originalEffects = JSON.parse(fs.readFileSync(path.join(root,
        "examples/legacy-battle-sprite-effects.json"), "utf8"));
    const legacyReferences = JSON.parse(fs.readFileSync(path.join(root,
        "examples/legacy-battle-presentation-references.json"), "utf8"));

    world.id = "battle_presentation_stage_2_lab";
    world.name = "Battle Presentation Stage 2 Lab";
    world.description = "Editable battle presentation definitions, four " +
        "legacy sprite effects, 24 embedded WebM videos, and quests.";
    world.spriteEffectDefinitions = {};
    for (const [oldId, original] of Object.entries(originalEffects)) {
        const id = effectIds[oldId];
        world.spriteEffectDefinitions[id] = {
            id,
            name: effectNames[oldId],
            ...original,
        };
    }

    world.battlePresentationDefinitions = {};
    for (const [overlayId, overlay] of Object.entries(
        world.viewportOverlayDefinitions)) {
        const cues = new Set((overlay.cues ?? []).map(cue => cue.event));
        const impactEvent = impactEvents.find(event => cues.has(event)) ??
            null;
        const hasHit = damagingOverlays.has(overlayId);
        const eventEffects = [];
        if (overlayId === "crt") {
            eventEffects.push({ event: "crtFlash", effectId: "crt-flash" });
        }
        if (overlayId === "dance-club") {
            eventEffects.push({
                event: "danceClubHits", effectId: "dance-club-hits",
            });
        }
        const id = `presentation-${overlayId}`;
        world.battlePresentationDefinitions[id] = {
            id,
            name: overlay.name,
            overlayId,
            impactEvent,
            hitEffectId: !hasHit ? null : overlayId === "fingernail"
                ? "poke" : "damage-reaction",
            missEffectId: null,
            hitAnimation: hasHit ? "hurt" : null,
            eventEffects,
        };
    }

    world.battlePresentationDefaults = {
        basicAttackId: "presentation-slash",
        persuasionId: "presentation-persuasion",
        escapeId: "presentation-smokescreen",
        battleStartId: "presentation-battle-start-curtain-drop",
        battleEndId: "presentation-battle-end-curtain-drop",
        levelUpId: "presentation-level-up-curtain-drop",
    };
    const members = world.partyMemberDefinitions;
    members.player.basicAttackPresentationId = "presentation-slash";
    members.bagler.basicAttackPresentationId =
        "presentation-pointy-stick";
    members["mole-member"].basicAttackPresentationId =
        "presentation-rat-chomp";

    // These reusable weapon examples replace the old implicit video map.
    world.weaponDefinitions["training-stick"] = {
        id: "training-stick",
        name: "Training Stick",
        description: "Example weapon with an authored attack presentation.",
        damage: { base: 1, randomMultiplier: 0 },
        attackPresentationId: "presentation-pointy-stick",
    };
    for (const [weaponId, overlayId] of Object.entries(
        legacyReferences.legacyEquippedWeaponOverlays)) {
        const name = weaponId.replace(/([a-z])([A-Z])/g, "$1 $2");
        world.weaponDefinitions[weaponId] = {
            id: weaponId,
            name: name.charAt(0).toUpperCase() + name.slice(1),
            description: "Migrated weapon presentation mapping for testing.",
            damage: { base: 0, randomMultiplier: 0 },
            attackPresentationId: `presentation-${overlayId}`,
        };
    }

    const entries = [{
        path: "world.json",
        data: `${JSON.stringify(world, null, 4)}\n`,
        compress: true,
    }];
    for (const entryPath of archive.paths()) {
        if (entryPath === "world.json") {
            continue;
        }
        entries.push({
            path: entryPath,
            data: await archive.blob(entryPath),
            compress: false,
        });
    }
    const output = await ZipArchive.create(entries, {
        date: new Date("2026-11-12T00:00:00Z"),
    });
    await fs.promises.writeFile(destinationPath,
        Buffer.from(await output.arrayBuffer()));
    return { destinationPath, effects: 4,
        presentations: Object.keys(world.battlePresentationDefinitions).length,
        weapons: Object.keys(world.weaponDefinitions).length };
}

if (require.main === module) {
    build(process.argv[2] && path.resolve(process.argv[2]))
        .then(result => console.log(result))
        .catch(error => {
            console.error(error);
            process.exitCode = 1;
        });
}

module.exports = { build };
