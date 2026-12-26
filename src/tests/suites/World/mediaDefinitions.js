"use strict";

function World_mediaDefinitions() {
    const soundEffect = {
        id: "door-open",
        name: "Door Open",
        src: "data:audio/ogg;base64,dGVzdA==",
        sourceName: "door-open.ogg",
        mimeType: "audio/ogg",
        byteSize: 4,
    };
    const viewportOverlay = {
        id: "damage-flash",
        name: "Damage Flash",
        src: "data:video/webm;base64,dGVzdA==",
        sourceName: "damage-flash.webm",
        mimeType: "video/webm",
        byteSize: 4,
    };

    test("Stores and serializes media definitions independently", () => {
        Assert.isTrue(World.setSoundEffectDefinition(soundEffect));
        Assert.isTrue(World.setViewportOverlayDefinition(viewportOverlay));

        soundEffect.name = "Changed outside World";
        viewportOverlay.name = "Changed outside World";

        Assert.equals(
            "Door Open",
            World.getSoundEffectDefinition("door-open").name
        );
        Assert.equals(
            "Damage Flash",
            World.getViewportOverlayDefinition("damage-flash").name
        );

        const worldData = World.toData();
        Assert.equals(
            "audio/ogg",
            worldData.soundEffectDefinitions["door-open"].mimeType
        );
        Assert.equals(
            "video/webm",
            worldData.viewportOverlayDefinitions["damage-flash"].mimeType
        );
        Assert.equals("environment",
            worldData.soundEffectDefinitions["door-open"].spatial
                .propagationMode);
        Assert.isFalse(Object.hasOwn(
            worldData.soundEffectDefinitions["door-open"].spatial,
            "diegetic"
        ));
    });

    test("Restores media definitions from world data", () => {
        const worldData = World.toData();
        Assert.isTrue(World.fromData(worldData));
        Assert.equals(
            "data:audio/ogg;base64,dGVzdA==",
            World.getSoundEffectDefinition("door-open").src
        );
        Assert.equals(
            "data:video/webm;base64,dGVzdA==",
            World.getViewportOverlayDefinition("damage-flash").src
        );
    });

    test("Normalizes tags and removes legacy sound perception fields", () => {
        Assert.isTrue(World.setSoundEffectDefinition({
            ...soundEffect,
            tags: ["impact", "door", "impact"],
            recognition: { recognitionThreshold: 0.4 },
            spatial: { baseAmplitude: 0.6, distanceLoss: 0.2,
                minimumAudibleAmplitude: 0.1 },
        }));
        const stored = World.getSoundEffectDefinition("door-open");
        Assert.deepEquals(["impact", "door"], stored.tags);
        Assert.equals(0.6, stored.spatial.loudness);
        Assert.isFalse(Object.hasOwn(stored, "recognition"));
        Assert.isFalse(Object.hasOwn(stored.spatial, "distanceLoss"));
        Assert.isFalse(Object.hasOwn(stored.spatial,
            "minimumAudibleAmplitude"));
        Assert.isFalse(Object.hasOwn(stored.spatial, "diegetic"));
        Assert.isFalse(World.setSoundEffectDefinition({
            ...soundEffect,
            tags: [""],
        }));
    });

    test("Supports legacy world data without media definitions", () => {
        const worldData = World.toData();
        delete worldData.soundEffectDefinitions;
        delete worldData.viewportOverlayDefinitions;

        Assert.isTrue(World.fromData(worldData));
        Assert.deepEquals([], World.getSoundEffectDefinitions());
        Assert.deepEquals([], World.getViewportOverlayDefinitions());
    });

    test("Renames media definitions without overwriting IDs", () => {
        Assert.isTrue(World.setSoundEffectDefinition(soundEffect));
        Assert.isTrue(World.setSoundEffectDefinition({
            ...soundEffect,
            id: "existing-sound",
        }));
        Assert.isFalse(World.renameSoundEffectDefinition(
            "door-open",
            "existing-sound"
        ));
        Assert.isTrue(World.renameSoundEffectDefinition(
            "door-open",
            "door-opened"
        ));
        Assert.isNull(World.getSoundEffectDefinition("door-open"));
        Assert.notNull(World.getSoundEffectDefinition("door-opened"));

        World.removeSoundEffectDefinition("door-opened");
        World.removeSoundEffectDefinition("existing-sound");
    });
}
