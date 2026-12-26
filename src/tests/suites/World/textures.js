"use strict";

function World_textures() {
    const texture = {
        id: "test-brick",
        name: "Test Brick",
        imageId: "test-brick-image",
        labels: ["dungeon", "brick"],
    };

    test("Bare map cells do not invent texture asset references", () => {
        const floor = new MapCell("floor");
        const wall = new MapCell("wall");
        Assert.isNull(floor.floorTextureId);
        Assert.isNull(floor.ceilingTextureId);
        Assert.deepEquals({ north: null, east: null, south: null, west: null },
            wall.wallTextureIds);

        const restored = MapCell.fromData({
            ...floor.toData(), floorTextureId: "authored-floor",
            ceilingTextureId: "authored-ceiling",
        }, 0, 0);
        Assert.equals("authored-floor", restored.floorTextureId);
        Assert.equals("authored-ceiling", restored.ceilingTextureId);
    });

    test("Stores texture definitions independently", () => {
        Assert.isTrue(World.setImageDefinition({
            id: "test-brick-image", name: "Brick artwork",
            src: "data:image/png;base64,dGVzdA==",
            width: 32, height: 32,
        }));
        Assert.isTrue(World.setTextureDefinition(texture));

        texture.name = "Changed outside World";
        Assert.equals(
            "Test Brick",
            World.getTextureDefinition("test-brick").name
        );
    });

    test("Includes texture definitions in serialized world data", () => {
        const worldData = World.toData();
        Assert.deepEquals(
            ["dungeon", "brick"],
            worldData.textureDefinitions["test-brick"].labels
        );
    });

    test("Restores texture definitions from world data", () => {
        const worldData = World.toData();
        Assert.isTrue(World.fromData(worldData));
        Assert.equals(
            "data:image/png;base64,dGVzdA==",
            World.getTextureDefinition("test-brick").src
        );
    });

    test("Rejects texture IDs containing whitespace", () => {
        Assert.isFalse(World.setTextureDefinition({
            ...texture,
            id: "test brick",
        }));
        Assert.isNull(World.getTextureDefinition("test brick"));
    });

    test("Does not rename a texture to an existing ID", () => {
        Assert.isTrue(World.setTextureDefinition({
            ...texture,
            id: "existing-texture",
        }));
        Assert.isFalse(
            World.renameTextureDefinition("test-brick", "existing-texture")
        );
        Assert.notNull(World.getTextureDefinition("test-brick"));
        World.removeTextureDefinition("existing-texture");
    });

    test("Renames texture definitions and their map references", () => {
        const previousMaps = World.maps;
        const cell = {
            floorTextureId: "test-brick",
            ceilingTextureId: "test-brick",
            wallTextureIds: {
                north: "test-brick",
                east: "other-texture",
            },
        };
        World.maps = [{ cells: [[cell]] }];

        try {
            Assert.isTrue(
                World.renameTextureDefinition("test-brick", "renamed-brick")
            );
            Assert.isNull(World.getTextureDefinition("test-brick"));
            Assert.equals(
                "renamed-brick",
                World.getTextureDefinition("renamed-brick").id
            );
            Assert.equals("renamed-brick", cell.floorTextureId);
            Assert.equals("renamed-brick", cell.ceilingTextureId);
            Assert.equals("renamed-brick", cell.wallTextureIds.north);
            Assert.equals("other-texture", cell.wallTextureIds.east);
        } finally {
            World.maps = previousMaps;
        }
    });

    World.removeTextureDefinition("renamed-brick");
}
