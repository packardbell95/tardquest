"use strict";

function InventoryDefinitionRepository_allTests() {
    test("Materializes authored inventory metadata", () => {
        const definitions = InventoryDefinitionRepository
            .createRuntimeDefinitions([
                {
                    id: "newItem",
                    article: "a",
                    name: "NEW ITEM",
                    description: "Authored in the editor.",
                    weight: 1,
                    price: 5,
                },
            ], "item");

        Assert.equals("NEW ITEM", definitions.newItem.name);
        Assert.isType("function", definitions.newItem.use);
        Assert.deepEquals([], definitions.newItem.usage.availability);
    });

    test("Authored IDs do not inherit legacy item behavior", () => {
        const definitions = InventoryDefinitionRepository
            .createRuntimeDefinitions([
                {
                    id: "canOfHamms",
                    article: "the",
                    name: "RENAMED BEER",
                    description: "Metadata supplied by a world.",
                    weight: 2,
                    price: 99,
                },
            ], "item");

        Assert.equals("RENAMED BEER", definitions.canOfHamms.name);
        Assert.equals(99, definitions.canOfHamms.price);
        Assert.notEquals(
            ITEMS.canOfHamms?.use,
            definitions.canOfHamms.use
        );
        Assert.isFalse(definitions.canOfHamms.use());
    });

    test("Definition IDs never imply presentation or behavior", () => {
        const definitions = InventoryDefinitionRepository
            .createRuntimeDefinitions([{
                id: "canOfHamms",
                name: "MIGRATED SANDWICH",
                icon: { src: "sandwich.png" },
            }], "item");

        Assert.equals("sandwich.png", definitions.canOfHamms.icon.src);
        Assert.isFalse(definitions.canOfHamms.use());
    });

    test("An explicitly empty authored collection stays empty", () => {
        const definitions = InventoryDefinitionRepository
            .createRuntimeDefinitions(
                [],
                "weapon"
            );

        Assert.deepEquals([], Object.keys(definitions));
    });

}
