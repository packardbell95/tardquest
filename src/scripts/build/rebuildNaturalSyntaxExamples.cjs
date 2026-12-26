"use strict";

// Fixture builders own generated examples. Archive-only Worlds keep their
// editable script sources separately while using the archive for assets/data.
const fs = require("node:fs/promises");
const path = require("node:path");
const Package = require("../TardQuestWorldPackage.js");
const root = path.resolve(__dirname, "../..");
const archiveSources = require("../../tests/fixtures/archiveWorldScripts.json");
const generated = [
    ["createMovementKnowledgeWorld", "movement-knowledge.tqworld"],
    ["createSpawnedEntityWorld", "spawned-entity-lifecycle.tqworld"],
    ["createMovementCutsceneWorld", "movement-cutscene-laboratory.tqworld"],
    ["createScriptedSequenceWorld", "scripted-sequences.tqworld"],
    ["createEntityLookupWorld", "entity-lookups.tqworld"],
    ["createEntityIdentityWorld", "entity-identities.tqworld"],
    ["createBoostaCutsceneWorld", "boosta-cutscene-laboratory.tqworld"],
    ["createRoutePatrolWorld", "route-patrol-laboratory.tqworld"],
];

async function writeWorld(file, data, assetStore) {
    const blob = await Package.create(data, {
        assetStore, zip: { date: new Date(0) },
    });
    await fs.writeFile(path.join(root, file), Buffer.from(await blob.arrayBuffer()));
}

async function rebuild() {
    for (const [builder, file] of generated) {
        const source = require(path.join(root, "tests/fixtures", `${builder}.cjs`));
        const createWorld = source.createWorld ?? source;
        await writeWorld(`examples/${file}`, await createWorld());
        console.log(`Rebuilt examples/${file}`);
    }
    for (const { file, owners } of archiveSources) {
        const opened = await Package.open(new Blob([
            await fs.readFile(path.join(root, file)),
        ]));
        try {
            for (const { path: keys, scripts } of owners) {
                const owner = keys.reduce((value, key) => value?.[key], opened.worldData);
                if (! owner?.scripts) {
                    throw new Error(`${file}: missing script owner ${keys.join("/")}`);
                }
                owner.scripts = structuredClone(scripts);
            }
            await writeWorld(file, opened.worldData, opened.assetStore);
            console.log(`Rebuilt ${file} from ${owners.length} source owners`);
        } finally {
            opened.assetStore.close();
        }
    }
}

module.exports = { rebuild, generated, archiveSources };
if (require.main === module) {
    rebuild().catch(error => { console.error(error); process.exitCode = 1; });
}
