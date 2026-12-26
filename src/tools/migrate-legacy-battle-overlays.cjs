"use strict";

/**
 * Validate and deterministically rebuild the Stage 1 migration laboratory.
 * The original package supplies the non-overlay World definitions, while the
 * checked-in WebMs and sidecars remain the authoritative legacy source.
 */
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const ZipArchive = require("../scripts/TardQuestZipArchive.js");
const VideoFrameTimings = require("../scripts/VideoFrameTimings.js");
const OverlayCues = require("../scripts/ViewportOverlayCues.js");

const projectRoot = path.resolve(__dirname, "..");
const sourcePath = path.join(
    projectRoot, "examples/battle-presentation-migration-lab.tqworld"
);
const overlayDirectory = path.join(projectRoot, "assets/viewport-overlays");

async function build(outputPath = sourcePath) {
    const source = fs.readFileSync(sourcePath);
    const archive = await ZipArchive.open(new Blob([source]));
    const world = JSON.parse(await archive.text("world.json"));
    const inventory = fs.readdirSync(overlayDirectory)
        .filter(filename => filename.endsWith(".webm"))
        .sort();

    for (const filename of inventory) {
        const id = filename.slice(0, -5);
        const definition = world.viewportOverlayDefinitions?.[id];
        if (!definition) {
            throw new Error(`Migration is missing overlay '${id}'.`);
        }
        const original = fs.readFileSync(path.join(
            overlayDirectory, filename
        ));
        const frameTimesMs = VideoFrameTimings.webm(original);
        assert.deepEqual(definition.frameTimesMs, frameTimesMs);
        const cuePath = path.join(overlayDirectory, `${id}.txt`);
        const cues = fs.existsSync(cuePath)
            ? OverlayCues.parse(fs.readFileSync(cuePath, "utf8")) : [];
        const migrated = cues.map(cue => ({
            event: cue.event,
            startMs: VideoFrameTimings.preceding(
                frameTimesMs, cue.startMs
            ),
        }));
        assert.deepEqual(definition.cues, migrated);
        const packaged = await archive.blob(definition.src);
        assert.deepEqual(
            Buffer.from(await packaged.arrayBuffer()), original
        );
    }

    const entries = [];
    for (const entryPath of archive.paths()) {
        entries.push({
            path: entryPath,
            data: await archive.blob(entryPath),
            compress: entryPath === "world.json",
        });
    }
    const result = await ZipArchive.create(entries, {
        date: new Date(2026, 10, 12, 0, 0, 0),
    });
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, Buffer.from(await result.arrayBuffer()));
    return { inventory, outputPath };
}

if (require.main === module) {
    build(process.argv[2] ?? sourcePath).then(result => {
        console.log(`Verified ${result.inventory.length} legacy overlays.`);
        console.log(`Wrote ${result.outputPath}`);
    }).catch(error => {
        console.error(error);
        process.exitCode = 1;
    });
}

module.exports = { build };
