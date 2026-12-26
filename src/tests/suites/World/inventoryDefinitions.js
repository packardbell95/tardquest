"use strict";

function World_inventoryDefinitions() {
    const item = {
        id: "healingPotion",
        article: "a",
        name: "HEALING POTION",
        description: "Restores a little health.",
        merchantStockChance: 0.75,
        chestDropChance: 0.5,
        weight: 1,
        price: 20,
    };
    const weapon = {
        id: "testSword",
        article: "a",
        name: "TEST SWORD",
        description: "Useful for testing sharp things.",
        coreStatRequirements: { strength: 4 },
        coreStatModifiers: {},
        coreTraitModifiers: { sightRange: 1 },
        damage: { base: 3, randomMultiplier: 2 },
        maxRandomDamageBonus: 4,
        weight: 2,
        price: 30,
    };
    const armor = {
        id: "testArmor",
        article: "some",
        name: "TEST ARMOR",
        description: "Protective test equipment.",
        coreStatRequirements: { endurance: 3 },
        coreStatModifiers: { defense: 2 },
        coreTraitModifiers: {},
        weight: 3,
        price: 25,
    };
    const ring = {
        id: "testRing",
        article: "a",
        name: "TEST RING",
        description: "One test ring to rule them all.",
        coreStatRequirements: {},
        coreStatModifiers: { luck: 1 },
        coreTraitModifiers: { canRun: false },
        weight: 1,
        price: 40,
    };

    test("Stores every inventory definition type independently", () => {
        Assert.isTrue(World.setItemDefinition(item));
        Assert.isTrue(World.setWeaponDefinition(weapon));
        Assert.isTrue(World.setArmorDefinition(armor));
        Assert.isTrue(World.setRingDefinition(ring));

        item.name = "Changed outside World";
        Assert.equals(
            "HEALING POTION",
            World.getItemDefinition("healingPotion").name
        );
        Assert.equals(3, World.getWeaponDefinition("testSword").damage.base);
        Assert.equals(
            2,
            World.getArmorDefinition("testArmor").coreStatModifiers.defense
        );
        Assert.isFalse(
            World.getRingDefinition("testRing").coreTraitModifiers.canRun
        );
    });

    test("Includes inventory definitions in serialized world data", () => {
        const worldData = World.toData();

        Assert.isFalse(Object.hasOwn(
            worldData.itemDefinitions.healingPotion,
            "chestDropChance"
        ));
        Assert.equals(
            4,
            worldData.weaponDefinitions.testSword.maxRandomDamageBonus
        );
        Assert.isFalse(Object.hasOwn(
            worldData.itemDefinitions.healingPotion,
            "merchantStockChance"
        ));
        Assert.equals(40, worldData.ringDefinitions.testRing.price);
    });

    test("Restores inventory definitions from world data", () => {
        const worldData = World.toData();
        Assert.isTrue(World.fromData(worldData));
        Assert.equals(
            "Restores a little health.",
            World.getItemDefinition("healingPotion").description
        );
        Assert.equals(
            2,
            World.getWeaponDefinition("testSword").damage.randomMultiplier
        );
    });

    test("Supports world data without inventory definitions", () => {
        const worldData = World.toData();
        delete worldData.itemDefinitions;
        delete worldData.weaponDefinitions;
        delete worldData.armorDefinitions;
        delete worldData.ringDefinitions;

        Assert.isTrue(World.fromData(worldData));
        Assert.deepEquals([], World.getItemDefinitions());
        Assert.deepEquals([], World.getWeaponDefinitions());
        Assert.deepEquals([], World.getArmorDefinitions());
        Assert.deepEquals([], World.getRingDefinitions());
    });

    test("Accepts hyphenated inventory IDs but rejects spaces", () => {
        Assert.isTrue(World.setItemDefinition({
            ...item,
            id: "healing-potion",
        }));
        Assert.isTrue(World.setWeaponDefinition({
            ...weapon,
            id: "test_sword",
        }));
        Assert.isFalse(World.setItemDefinition({
            ...item,
            id: "healing potion",
        }));
        Assert.isNull(World.getItemDefinition("healing potion"));
        Assert.notNull(World.getItemDefinition("healing-potion"));
        Assert.notNull(World.getWeaponDefinition("test_sword"));
        World.removeItemDefinition("healing-potion");
        World.removeWeaponDefinition("test_sword");
    });

    test("Discards legacy randomized inventory metadata", () => {
        const legacyItem = {
            ...item,
            id: "legacyItem",
            chestDrop: true,
        };

        Assert.isTrue(World.setItemDefinition(legacyItem));
        Assert.isUndefined(
            World.getItemDefinition("legacyItem").chestDropChance
        );
        Assert.isUndefined(World.getItemDefinition("legacyItem").chestDrop);
        Assert.isUndefined(
            World.getItemDefinition("legacyItem").merchantStockChance
        );
        World.removeItemDefinition("legacyItem");
    });

    test("Renames inventory definitions without overwriting IDs", () => {
        Assert.isTrue(World.setItemDefinition(item));
        Assert.isTrue(World.setItemDefinition({
            ...item,
            id: "existingItem",
        }));
        Assert.isFalse(
            World.renameItemDefinition("healingPotion", "existingItem")
        );
        Assert.isTrue(
            World.renameItemDefinition("healingPotion", "healthDrink")
        );
        Assert.isNull(World.getItemDefinition("healingPotion"));
        Assert.equals(
            "healthDrink",
            World.getItemDefinition("healthDrink").id
        );
    });

    World.removeItemDefinition("healthDrink");
    World.removeItemDefinition("existingItem");
    World.removeWeaponDefinition("testSword");
    World.removeArmorDefinition("testArmor");
    World.removeRingDefinition("testRing");
}
