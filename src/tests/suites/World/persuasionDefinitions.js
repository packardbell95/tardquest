"use strict";

function World_persuasionDefinitions() {
    const qualityIds = ["testReassurance", "testCuriosity"];
    const utteranceId = "testGrufta";
    const partyMemberId = "testPersuasionTarget";

    const cleanUp = () => {
        World.removePartyMemberDefinition(partyMemberId);
        World.removeUtteranceDefinition(utteranceId);
        qualityIds.forEach(id =>
            World.removePersuasionQualityDefinition(id));
    };

    test("Stores and restores World-authored persuasion definitions", () => {
        cleanUp();
        Assert.isTrue(World.setPersuasionQualityDefinition({
            id: qualityIds[0],
            name: "Legacy redundant name",
            description: "Calming intent.",
        }));
        Assert.isTrue(World.setPersuasionQualityDefinition({
            id: qualityIds[1],
        }));
        Assert.isTrue(World.setUtteranceDefinition({
            id: utteranceId,
            displayText: "GRUFTA",
            qualities: {
                [qualityIds[0]]: 0.8,
                [qualityIds[1]]: 0.25,
            },
        }));
        Assert.isTrue(World.setPartyMemberDefinition({
            id: partyMemberId,
            name: "Listener",
            persuasion: {
                disposition: {
                    [qualityIds[0]]: 0.7,
                    [qualityIds[1]]: -0.2,
                },
            },
        }));

        const data = World.toData();
        Assert.equals(
            0.8,
            data.utteranceDefinitions[utteranceId]
                .qualities[qualityIds[0]]
        );
        Assert.isTrue(World.fromData(data));
        Assert.isUndefined(
            data.persuasionQualityDefinitions[qualityIds[0]].name
        );
        Assert.equals(qualityIds[0],
            World.getPersuasionQualityDefinition(qualityIds[0]).id);
        Assert.equals(
            -0.2,
            World.getPartyMemberDefinition(partyMemberId)
                .persuasion.disposition[qualityIds[1]]
        );
        cleanUp();
    });

    test("Rejects unknown qualities and nonfinite weights", () => {
        cleanUp();
        Assert.isFalse(World.setPersuasionQualityDefinition({ id: "" }));
        Assert.isTrue(World.setPersuasionQualityDefinition({
            id: qualityIds[0],
        }));
        Assert.isFalse(World.setUtteranceDefinition({
            id: utteranceId,
            displayText: "UNKNOWN",
            qualities: { notDefined: 0.5 },
        }));
        Assert.isFalse(World.setUtteranceDefinition({
            id: utteranceId,
            displayText: "TOO MUCH",
            qualities: { [qualityIds[0]]: Infinity },
        }));
        cleanUp();
    });

    test("Renaming and removing qualities updates authored references", () => {
        cleanUp();
        Assert.isTrue(World.setPersuasionQualityDefinition({
            id: qualityIds[0],
        }));
        Assert.isTrue(World.setUtteranceDefinition({
            id: utteranceId,
            displayText: "GRUFTA",
            qualities: { [qualityIds[0]]: 0.5 },
        }));
        Assert.isTrue(World.setPartyMemberDefinition({
            id: partyMemberId,
            persuasion: { disposition: { [qualityIds[0]]: 0.75 } },
        }));

        Assert.isTrue(World.renamePersuasionQualityDefinition(
            qualityIds[0], qualityIds[1]
        ));
        Assert.equals(
            0.5,
            World.getUtteranceDefinition(utteranceId)
                .qualities[qualityIds[1]]
        );
        Assert.equals(
            0.75,
            World.getPartyMemberDefinition(partyMemberId)
                .persuasion.disposition[qualityIds[1]]
        );
        Assert.isTrue(World.removePersuasionQualityDefinition(qualityIds[1]));
        Assert.isUndefined(
            World.getUtteranceDefinition(utteranceId)
                .qualities[qualityIds[1]]
        );
        cleanUp();
    });
}
