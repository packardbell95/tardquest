"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const fixture = require("../../helpers/movementFixture.cjs");
const ZipArchive = require("../../../scripts/TardQuestZipArchive.js");
const WorldPackage = require("../../../scripts/TardQuestWorldPackage.js");
const VideoFrameTimings = require("../../../scripts/VideoFrameTimings.js");
const ViewportOverlayCues = require(
    "../../../scripts/ViewportOverlayCues.js"
);
const migrator = require(
    "../../../tools/migrate-legacy-battle-overlays.cjs"
);

const root = path.resolve(__dirname, "../../..");
const assetDirectory = path.join(root, "assets/viewport-overlays");
const demoPath = path.join(
    root, "examples/battle-presentation-migration-lab.tqworld"
);

async function openLab() {
    const archive = await ZipArchive.open(
        new Blob([fs.readFileSync(demoPath)])
    );
    const world = JSON.parse(await archive.text("world.json"));
    return { archive, world };
}

test("migration lab contains all original WebM files, not external URLs",
    async () => {
        const { archive, world } = await openLab();
        const filenames = fs.readdirSync(assetDirectory).filter(name =>
            name.endsWith(".webm")
        ).sort();
        const identifiers = filenames.map(filename =>
            filename.slice(0, -".webm".length)
        );
        assert.equal(filenames.length, 24);
        assert.deepEqual(
            Object.keys(world.viewportOverlayDefinitions).sort(),
            identifiers
        );
        for (const identifier of identifiers) {
            const definition = world.viewportOverlayDefinitions[identifier];
            assert.equal(definition.id, identifier);
            assert.equal(definition.mimeType, "video/webm");
            assert.equal(definition.sourceName, `${identifier}.webm`);
            assert.equal(definition.src,
                `assets/viewport-overlays/${identifier}.webm`);
            assert.ok(archive.has(definition.src));
            const original = fs.readFileSync(path.join(
                assetDirectory, definition.sourceName
            ));
            const embedded = Buffer.from(
                await (await archive.blob(definition.src)).arrayBuffer()
            );
            assert.deepEqual(embedded, original);
            assert.equal(definition.byteSize, original.length);
            assert.deepEqual(
                definition.frameTimesMs,
                VideoFrameTimings.webm(original)
            );
        }
    }
);

test("legacy cues migrate to playable frame timestamps", async () => {
    const { world } = await openLab();
    let migratedCueCount = 0;
    for (const definition of Object.values(
        world.viewportOverlayDefinitions
    )) {
        const timingPath = path.join(
            assetDirectory, `${definition.id}.txt`
        );
        const original = fs.existsSync(timingPath)
            ? ViewportOverlayCues.parse(fs.readFileSync(timingPath, "utf8"))
            : [];
        assert.equal(definition.cues.length, original.length);
        original.forEach((cue, index) => {
            const migrated = definition.cues[index];
            assert.equal(migrated.event, cue.event);
            assert.equal(migrated.startMs,
                VideoFrameTimings.preceding(
                    definition.frameTimesMs, cue.startMs
                ));
            assert.equal(Object.hasOwn(migrated, "endMs"), false);
            ++migratedCueCount;
        });
    }
    assert.ok(migratedCueCount > 20);
    assert.deepEqual(
        world.viewportOverlayDefinitions.ballzooka.cues,
        [{ event: "bouldingBallSpawned", startMs: 603 }]
    );
    assert.deepEqual(
        world.viewportOverlayDefinitions.slash.cues,
        [{ event: "attackPeak", startMs: 83 }]
    );
});

test("the lab World validates and preserves the original combat quests",
    async () => {
        const { world } = await openLab();
        const game = fixture();
        assert.equal(game.world.fromData(world), true);
        assert.equal(game.world.getViewportOverlayDefinitions().length, 24);
        assert.deepEqual(
            Array.from(game.world.getQuestDefinitions(), quest => quest.id),
            ["eat-the-bagel", "farm-moles", "village-moles"]
        );
        assert.equal(game.world.getMap("map-1").entityPlacements.length, 11);
        assert.equal(game.world.compileScripts().diagnostics.length, 0);
        assert.equal(game.world.getViewportOverlayDefinition("slash")
            .cues[0].event, "attackPeak");

        const packaged = await WorldPackage.open(
            new Blob([fs.readFileSync(demoPath)])
        );
        try {
            assert.equal(Object.keys(
                packaged.worldData.viewportOverlayDefinitions
            ).length, 24);
            assert.equal(packaged.worldData.name,
                "Battle Presentation Migration Lab");
        } finally {
            packaged.assetStore.dispose?.();
        }
    }
);

test("World save/open round trip retains embedded WebM data", async () => {
    const source = new Blob([fs.readFileSync(demoPath)]);
    const opened = await WorldPackage.open(source);
    try {
        const exported = await WorldPackage.create(opened.worldData, {
            assetStore: opened.assetStore,
        });
        const reloaded = await WorldPackage.open(exported);
        try {
            assert.equal(Object.keys(
                reloaded.worldData.viewportOverlayDefinitions
            ).length, 24);
            const slash = reloaded.worldData
                .viewportOverlayDefinitions.slash;
            assert.deepEqual(slash.cues, [
                { event: "attackPeak", startMs: 83 },
            ]);
            assert.ok(reloaded.assetStore.resolve(slash.src));
        } finally {
            reloaded.assetStore.dispose?.();
        }
    } finally {
        opened.assetStore.dispose?.();
    }
});

test("migration builder recreates the same archive without deleting assets",
    async () => {
        const folder = fs.mkdtempSync(path.join(os.tmpdir(), "tq-battle-"));
        try {
            const rebuiltPath = path.join(folder, "lab.tqworld");
            const result = await migrator.build(rebuiltPath);
            assert.equal(result.inventory.length, 24);
            assert.deepEqual(fs.readFileSync(rebuiltPath),
                fs.readFileSync(demoPath));
            assert.ok(fs.existsSync(path.join(
                assetDirectory, "slash.webm"
            )));
        } finally {
            fs.rmSync(folder, { recursive: true, force: true });
        }
    }
);

test("original weapon and cue mappings are preserved as references", () => {
    const mapping = JSON.parse(fs.readFileSync(path.join(
        root, "examples/legacy-battle-presentation-references.json"
    ), "utf8"));
    assert.equal(Object.keys(
        mapping.legacyEquippedWeaponOverlays
    ).length, 10);
    assert.equal(mapping.legacyEquippedWeaponOverlays.fingerNail,
        "fingernail");
    assert.equal(mapping.legacyEquippedWeaponOverlays
        .cathodeRayTubeMonitor, "crt");
    assert.equal(mapping.legacyAttackFallbacks.friendlyParty, "slash");
    assert.equal(mapping.legacyAttackFallbacks.enemyParty, "pov-punched");
    assert.equal(mapping.legacyCueReactions.attackPeak,
        "damageReaction");
});

test("original sprite effect presets are preserved for later import", () => {
    const presets = JSON.parse(fs.readFileSync(path.join(
        root, "examples/legacy-battle-sprite-effects.json"
    ), "utf8"));
    assert.deepEqual(Object.keys(presets), [
        "damageReaction", "crtFlash", "poke", "danceClubHits",
    ]);
    assert.equal(presets.damageReaction.durationMs, 168);
    assert.equal(presets.damageReaction.keyframes.length, 6);
    assert.equal(presets.crtFlash.interpolation, "step");
    assert.equal(presets.poke.keyframes.length, 8);
    assert.equal(presets.danceClubHits.keyframes.length, 12);
});
