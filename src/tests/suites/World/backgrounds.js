"use strict";

function World_backgrounds() {
    const background = {
        id: "test-panorama",
        name: "Test Panorama",
        imageId: "test-panorama-image",
        frameCount: 2,
        frameDelayMs: 125,
    };

    test("Stores background definitions independently", () => {
        Assert.isTrue(World.setImageDefinition({
            id: "test-panorama-image", name: "Panorama artwork",
            src: "data:image/png;base64,dGVzdA==",
            width: 400, height: 100,
        }));
        Assert.isTrue(World.setBackgroundDefinition(background));

        background.name = "Changed outside World";
        Assert.equals(
            "Test Panorama",
            World.getBackgroundDefinition("test-panorama").name
        );
    });

    test("Includes background definitions in serialized world data", () => {
        const worldData = World.toData();
        Assert.equals(
            "test-panorama-image",
            worldData.backgroundDefinitions["test-panorama"].imageId
        );
        Assert.equals(
            2,
            worldData.backgroundDefinitions["test-panorama"].frameCount
        );
    });

    test("Restores background definitions from world data", () => {
        const worldData = World.toData();
        Assert.isTrue(World.fromData(worldData));
        Assert.equals(
            "data:image/png;base64,dGVzdA==",
            World.getBackgroundDefinition("test-panorama").src
        );
    });

    test("Supports World data without background definitions", () => {
        const worldData = World.toData();
        delete worldData.backgroundDefinitions;

        Assert.isTrue(World.fromData(worldData));
        Assert.deepEquals([], World.getBackgroundDefinitions());
        Assert.isTrue(World.setBackgroundDefinition(background));
    });

    test("Maps default to the built-in background", () => {
        const gameMap = new GameMap(5, 5);
        Assert.equals(GameMap.defaultBackgroundId, gameMap.backgroundId);
    });

    test("Serializes each map's selected background", () => {
        const gameMap = new GameMap(5, 5, {
            backgroundId: "test-panorama",
        });
        const restoredMap = GameMap.fromData(gameMap.toData());

        Assert.equals("test-panorama", restoredMap.backgroundId);
    });

    test("Rejects background IDs containing whitespace", () => {
        Assert.isFalse(World.setBackgroundDefinition({
            ...background,
            id: "test panorama",
        }));
        Assert.isNull(World.getBackgroundDefinition("test panorama"));
    });

    test("Rejects invalid background animation metadata", () => {
        Assert.isFalse(World.setBackgroundDefinition({
            ...background,
            id: "bad-frame-count",
            frameCount: 3,
        }));
        Assert.isFalse(World.setBackgroundDefinition({
            ...background,
            id: "bad-frame-delay",
            frameDelayMs: 0,
        }));
    });

    test("Does not rename a background to an existing ID", () => {
        Assert.isTrue(World.setBackgroundDefinition({
            ...background,
            id: "existing-background",
        }));
        Assert.isFalse(World.renameBackgroundDefinition(
            "test-panorama",
            "existing-background"
        ));
        Assert.notNull(World.getBackgroundDefinition("test-panorama"));
        World.removeBackgroundDefinition("existing-background");
    });

    test("Renames background definitions and their map references", () => {
        const previousMaps = World.maps;
        const gameMap = new GameMap(5, 5, {
            backgroundId: "test-panorama",
        });
        World.maps = [gameMap];

        try {
            Assert.isTrue(World.renameBackgroundDefinition(
                "test-panorama",
                "renamed-panorama"
            ));
            Assert.isNull(World.getBackgroundDefinition("test-panorama"));
            Assert.equals(
                "renamed-panorama",
                World.getBackgroundDefinition("renamed-panorama").id
            );
            Assert.equals("renamed-panorama", gameMap.backgroundId);
        } finally {
            World.maps = previousMaps;
        }
    });

    World.removeBackgroundDefinition("renamed-panorama");
}
