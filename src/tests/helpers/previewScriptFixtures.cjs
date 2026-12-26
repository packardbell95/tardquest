"use strict";

// These tests deliberately replace runtime source without reloading the World.
// Runtime entities retain an immutable compiled program, so update that fixture
// program explicitly rather than relying on dispatch to recompile it.
async function installPreviewScriptFixture(frame) {
    await frame.evaluate(() => {
        window.createFixturePreviewBundle = async () => {
            const worldData = World.toData();
            const sources = new Map();
            TardQuestWorldPackage.visitSources(worldData, (source, trail, owner) => {
                if (source.src.startsWith("blob:") && ! sources.has(source.src)) {
                    sources.set(source.src, `${owner.folder}/fixture-${sources.size}`);
                }
            });
            const assets = [];
            for (const [source, path] of sources) {
                const response = await fetch(source);
                if (! response.ok) throw new Error("Could not read preview fixture asset");
                assets.push({ source, path, blob: await response.blob() });
            }
            return { worldData, assets };
        };
        window.setFixtureEventSource = (placementId, eventName, source) => {
            const placement = MAP.getEntityPlacement(placementId);
            const entity = MAP.entities.find(entity => entity.placementId === placementId);
            if (! placement || ! entity) throw new Error("Missing script fixture entity");
            const scripts = ObjectScripts.fromData(placement.scripts);
            scripts.events[eventName] = { source };
            if (! World.setObjectScripts(placement, scripts)) {
                throw new Error("Could not save script fixture source");
            }
            const { program, diagnostics } = World.getScriptProgram(placement);
            if (! program) throw new Error(diagnostics.map(entry => entry.message).join("\n"));
            entity.scriptProgram = program;
        };
    });
}

module.exports = { installPreviewScriptFixture };
