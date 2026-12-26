"use strict";

function World_definitionIds() {
    test("Renames entity and party member references in maps", () => {
        const previousMaps = World.maps;
        const gameMap = new GameMap(5, 5);
        const placement = gameMap.addEntityPlacement(
            "oldEntityId",
            1,
            1
        );
        const assignment = gameMap.addPartyMemberAssignment(
            placement.id,
            "oldPartyMemberId"
        );

        World.maps = [gameMap];
        World.setEntityDefinition({
            id: "oldEntityId",
            name: "Old Entity",
        });
        World.setPartyMemberDefinition({
            id: "oldPartyMemberId",
            name: "Old Party Member",
        });

        try {
            Assert.isTrue(World.renameEntityDefinition(
                "oldEntityId",
                "newEntityId"
            ));
            Assert.isTrue(World.renamePartyMemberDefinition(
                "oldPartyMemberId",
                "newPartyMemberId"
            ));

            Assert.isNull(World.getEntityDefinition("oldEntityId"));
            Assert.equals(
                "newEntityId",
                World.getEntityDefinition("newEntityId").id
            );
            Assert.equals("newEntityId", placement.definitionId);
            Assert.isNull(
                World.getPartyMemberDefinition("oldPartyMemberId")
            );
            Assert.equals(
                "newPartyMemberId",
                World.getPartyMemberDefinition("newPartyMemberId").id
            );
            Assert.equals("newPartyMemberId", assignment.definitionId);
        } finally {
            World.removeEntityDefinition("oldEntityId");
            World.removeEntityDefinition("newEntityId");
            World.removePartyMemberDefinition("oldPartyMemberId");
            World.removePartyMemberDefinition("newPartyMemberId");
            World.maps = previousMaps;
        }
    });

    test("Does not overwrite an existing definition while renaming", () => {
        World.setEntityDefinition({ id: "firstEntity", name: "First" });
        World.setEntityDefinition({ id: "secondEntity", name: "Second" });
        World.setPartyMemberDefinition({
            id: "firstMember",
            name: "First",
        });
        World.setPartyMemberDefinition({
            id: "secondMember",
            name: "Second",
        });

        Assert.isFalse(World.renameEntityDefinition(
            "firstEntity",
            "secondEntity"
        ));
        Assert.isFalse(World.renamePartyMemberDefinition(
            "firstMember",
            "secondMember"
        ));

        World.removeEntityDefinition("firstEntity");
        World.removeEntityDefinition("secondEntity");
        World.removePartyMemberDefinition("firstMember");
        World.removePartyMemberDefinition("secondMember");
    });
}
