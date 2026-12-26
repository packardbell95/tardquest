"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");

function setup() {
    const context = vm.createContext({ console, structuredClone, window: {} });
    for (const filename of [
        "scripts/engine/Scripting/BAStard.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Scripting/BAStardProgramCache.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
        "scripts/engine/Entities/Party/PartyMemberVoice.js",
        "scripts/engine/Entities/Party/PartyMemberMoves.js",
        "scripts/SpriteDefinitionSchema.js",
        "scripts/BattlePresentationSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    const { World, GameMap } = vm.runInContext("({ World, GameMap })", context);
    World.clear();
    const region = World.createRegion("Party Test");
    const gameMap = World.createMap(region.id, "Encounters", 7, 7);
    World.setPartyMemberDefinition({
        id: "rat", name: "Rat", baseStats: { maxHp: 5 },
    });
    World.setPartyMemberDefinition({
        id: "fish", name: "Fish", baseStats: { maxHp: 8 },
    });
    assert.equal(World.setPartyConfigurationDefinition({
        id: "sewer_rats",
        name: "Sewer Rats",
        variants: [{
            id: "solo", name: "Default", members: [{
                slotId: "rat_1", definitionId: "rat", overrides: {},
                scripts: { common: {
                    source: "function squeak return 1 end",
                },
                    events: {} },
            }],
        }, {
            id: "pack", name: "Rat Pack", members: [1, 2, 3].map(number => ({
                slotId: `rat_${number}`,
                definitionId: "rat",
                overrides: { name: `Rat ${number}` },
            })),
        }],
    }), true);
    assert.equal(World.setEntityDefinition({
        id: "sewer_rat", name: "Sewer Rat",
        partyConfigurationId: "sewer_rats",
    }), true);
    return { World, GameMap, gameMap };
}

test("shared variants resolve by reference with stable independent identities",
    () => {
        const { World, gameMap } = setup();
        const first = gameMap.addEntityPlacement("sewer_rat", 2, 2);
        const second = gameMap.addEntityPlacement("sewer_rat", 3, 2, {
            partyVariantId: "pack",
        });
        const defaultParty = World.resolveEffectiveEntityParty(gameMap, first);
        const pack = World.resolveEffectiveEntityParty(gameMap, second);
        assert.equal(defaultParty.length, 1);
        assert.equal(pack.length, 3);
        assert.notEqual(defaultParty[0].id, pack[0].id);
        assert.equal(
            World.resolveEffectiveEntityParty(gameMap, second)[0].id,
            pack[0].id
        );
        pack[0].overrides.name = "Changed runtime clone";
        assert.equal(World.getPartyConfigurationDefinition("sewer_rats")
            .variants[1].members[0].overrides.name, "Rat 1");
    });

test("shared edits propagate while placement overrides remain independent", () => {
    const { World, gameMap } = setup();
    const shared = gameMap.addEntityPlacement("sewer_rat", 2, 2, {
        partyVariantId: "pack",
    });
    const custom = gameMap.addEntityPlacement("sewer_rat", 3, 2, {
        partyVariantId: "pack",
    });
    const copied = World.resolveEffectiveEntityParty(gameMap, custom).map(
        assignment => ({
            definitionId: assignment.definitionId,
            overrides: assignment.overrides,
            scripts: assignment.scripts,
        }));
    assert.equal(gameMap.updateEntityPlacement(custom.id, {
        overrideParty: true,
        party: copied,
    }), true);
    const configuration = structuredClone(
        World.getPartyConfigurationDefinition("sewer_rats"));
    configuration.variants[1].members.push({
        slotId: "fish_1", definitionId: "fish", overrides: {},
    });
    assert.equal(World.setPartyConfigurationDefinition(configuration), true);
    assert.equal(World.resolveEffectiveEntityParty(gameMap, shared).length, 4);
    assert.equal(World.resolveEffectiveEntityParty(gameMap, custom).length, 3);
    assert.equal(new Set(custom.party.map(member => member.id)).size, 3);
    assert.equal(gameMap.updateEntityPlacement(custom.id, {
        overrideParty: false,
    }), true);
    assert.equal(custom.party.length, 0);
    assert.equal(World.resolveEffectiveEntityParty(gameMap, custom).length, 4);
});

test("placement configuration selection preserves inherit, none, and explicit",
    () => {
        const { World, gameMap } = setup();
        assert.equal(World.setPartyConfigurationDefinition({
            id: "fish_school", name: "Fish School", variants: [{
                id: "shoal", name: "Shoal", members: [{
                    slotId: "fish_1", definitionId: "fish", overrides: {},
                }],
            }],
        }), true);
        const inherited = gameMap.addEntityPlacement("sewer_rat", 2, 2, {
            partyVariantId: "pack",
        });
        const none = gameMap.addEntityPlacement("sewer_rat", 3, 2, {
            partyConfigurationId: null,
        });
        const explicit = gameMap.addEntityPlacement("sewer_rat", 4, 2, {
            partyConfigurationId: "fish_school",
            partyVariantId: "shoal",
        });
        assert.equal(Object.hasOwn(inherited, "partyConfigurationId"), false);
        assert.equal(World.resolveEffectiveEntityParty(gameMap, none).length, 0);
        assert.equal(World.resolveEffectiveEntityParty(gameMap, explicit)[0]
            .definitionId, "fish");

        assert.equal(World.changeEntityPartyConfiguration(
            "sewer_rat", null).resetCount, 1);
        assert.equal(inherited.partyVariantId, null);
        assert.equal(explicit.partyVariantId, "shoal");
        assert.equal(World.renamePartyConfigurationDefinition(
            "fish_school", "river_fish"), true);
        assert.equal(explicit.partyConfigurationId, "river_fish");
        assert.equal(World.removePartyConfigurationDefinition(
            "river_fish"), false);
        assert.equal(gameMap.updateEntityPlacement(explicit.id, {
            partyConfigurationId: undefined,
            partyVariantId: null,
        }), true);
        assert.equal(Object.hasOwn(explicit, "partyConfigurationId"), false);

        const data = World.toData();
        const saved = data.maps[0].entityPlacements;
        assert.equal(Object.hasOwn(saved.find(item =>
            item.id === inherited.id), "partyConfigurationId"), false);
        assert.equal(saved.find(item => item.id === none.id)
            .partyConfigurationId, null);
        assert.equal(World.fromData(data), true);
    });

test("Default follows variant order while explicit selections remain stable",
    () => {
        const { World, gameMap } = setup();
        const followsDefault = gameMap.addEntityPlacement(
            "sewer_rat", 2, 2);
        const explicit = gameMap.addEntityPlacement("sewer_rat", 3, 2, {
            partyVariantId: "pack",
        });
        const configuration = structuredClone(
            World.getPartyConfigurationDefinition("sewer_rats"));
        configuration.variants.reverse();
        assert.equal(World.setPartyConfigurationDefinition(configuration), true);
        assert.equal(World.resolveEffectiveEntityParty(
            gameMap, followsDefault).length, 3);
        assert.equal(World.resolveEffectiveEntityParty(
            gameMap, explicit).length, 3);
        assert.equal(explicit.partyVariantId, "pack");
    });

test("configuration replacement cannot remove an explicitly selected variant",
    () => {
        const { World, gameMap } = setup();
        const explicit = gameMap.addEntityPlacement("sewer_rat", 3, 2, {
            partyVariantId: "pack",
        });
        const original = structuredClone(
            World.getPartyConfigurationDefinition("sewer_rats"));
        const replacement = structuredClone(original);
        replacement.variants = replacement.variants.filter(variant =>
            variant.id !== "pack");
        assert.equal(World.setPartyConfigurationDefinition(replacement), false);
        assert.equal(JSON.stringify(
            World.getPartyConfigurationDefinition("sewer_rats")
        ), JSON.stringify(original));
        assert.equal(explicit.partyVariantId, "pack");
        const unlinkedEntity = structuredClone(
            World.getEntityDefinition("sewer_rat"));
        unlinkedEntity.partyConfigurationId = null;
        assert.equal(World.setEntityDefinition(unlinkedEntity), false);
        assert.equal(World.removeEntityDefinition("sewer_rat"), false);

        const reordered = structuredClone(original);
        reordered.variants.reverse();
        reordered.variants[0].name = "Pack (First)";
        assert.equal(World.setPartyConfigurationDefinition(reordered), true);
        assert.equal(explicit.partyVariantId, "pack");
        const data = World.toData();
        assert.equal(World.fromData(data), true);
    });

test("configuration data round-trips and legacy inline parties migrate", () => {
    const { World, gameMap } = setup();
    const linked = gameMap.addEntityPlacement("sewer_rat", 2, 2, {
        partyVariantId: "pack",
    });
    const legacy = gameMap.addEntityPlacement("sewer_rat", 3, 2, {
        party: [{ id: "legacy_rat", definitionId: "rat", overrides: {} }],
    });
    const data = World.toData();
    delete data.maps[0].entityPlacements[1].overrideParty;
    assert.equal(World.fromData(data), true);
    const restoredMap = World.getMap(gameMap.id);
    assert.equal(restoredMap.getEntityPlacement(linked.id).partyVariantId,
        "pack");
    assert.equal(restoredMap.getEntityPlacement(legacy.id).overrideParty, true);
    assert.equal(restoredMap.getEntityPlacement(legacy.id).party[0].id,
        "legacy_rat");
    assert.equal(World.getPartyConfigurationDefinition("sewer_rats")
        .variants[0].members[0].scripts.common.source,
    "function squeak return 1 end");
});

test("renames update references and referenced definitions cannot be removed",
    () => {
        const { World } = setup();
        assert.equal(World.renamePartyMemberDefinition("rat", "sewer_rat"),
            true);
        assert.equal(World.getPartyConfigurationDefinition("sewer_rats")
            .variants[1].members[0].definitionId, "sewer_rat");
        assert.equal(World.removePartyMemberDefinition("sewer_rat"), false);
        assert.equal(World.renamePartyConfigurationDefinition(
            "sewer_rats", "sewer_encounters"), true);
        assert.equal(World.getEntityDefinition("sewer_rat")
            .partyConfigurationId, "sewer_encounters");
        assert.equal(World.removePartyConfigurationDefinition(
            "sewer_encounters"), false);
    });

test("invalid variants and dangling member references are rejected", () => {
    const { World, GameMap } = setup();
    assert.equal(World.setPartyConfigurationDefinition({
        id: "broken", name: "Broken", variants: [{
            id: "same", name: "One", members: [],
        }, {
            id: "same", name: "Two", members: [],
        }],
    }), false);
    assert.equal(World.setPartyConfigurationDefinition({
        id: "too_large", name: "Too Large", variants: [{
            id: "large", name: "Large",
            members: Array.from({ length: GameMap.maximumPartyMembers + 1 },
                (_, index) => ({ slotId: `slot_${index}`,
                    definitionId: "rat" })),
        }],
    }), false);
    assert.equal(World.setPartyConfigurationDefinition({
        id: "missing", name: "Missing", variants: [{
            id: "missing", name: "Missing", members: [{
                slotId: "ghost", definitionId: "ghost",
            }],
        }],
    }), false);
    const data = World.toData();
    data.maps[0].entityPlacements.push({
        id: "dangling_variant",
        definitionId: "sewer_rat",
        x: 4,
        y: 4,
        direction: 0,
        properties: {},
        variables: {},
        partyVariantId: "retired",
        overrideParty: false,
        party: [],
    });
    assert.equal(World.fromData(data), false);
});

test("variant renames atomically update explicit references on every map",
    () => {
        const { World, gameMap } = setup();
        const secondRegion = World.createRegion("Elsewhere");
        const secondMap = World.createMap(
            secondRegion.id, "More Encounters", 7, 7);
        const first = gameMap.addEntityPlacement("sewer_rat", 2, 2, {
            partyVariantId: "pack",
        });
        const followsDefault = gameMap.addEntityPlacement(
            "sewer_rat", 3, 2);
        const dormant = secondMap.addEntityPlacement("sewer_rat", 2, 2, {
            partyVariantId: "pack",
            overrideParty: true,
            party: [{ id: "custom_fish", definitionId: "fish",
                overrides: { name: "Custom" } }],
        });
        World.setEntityDefinition({ id: "unrelated", name: "Unrelated" });
        const unrelated = secondMap.addEntityPlacement("unrelated", 3, 2, {
            partyVariantId: "pack", overrideParty: true,
        });

        const result = World.renamePartyConfigurationVariant(
            "sewer_rats", "pack", "rat_pack");
        assert.deepEqual({ ...result }, {
            success: true, updatedReferences: 2,
        });
        assert.equal(World.getPartyConfigurationDefinition("sewer_rats")
            .variants[1].id, "rat_pack");
        assert.equal(first.partyVariantId, "rat_pack");
        assert.equal(dormant.partyVariantId, "rat_pack");
        assert.equal(followsDefault.partyVariantId, null);
        assert.equal(unrelated.partyVariantId, "pack");
        assert.equal(dormant.overrideParty, true);
        assert.equal(dormant.party[0].overrides.name, "Custom");
        assert.equal(World.fromData(World.toData()), true);
    });

test("renaming an explicitly selected first variant preserves explicitness",
    () => {
        const { World, gameMap } = setup();
        const explicit = gameMap.addEntityPlacement("sewer_rat", 2, 2, {
            partyVariantId: "solo",
        });
        const followsDefault = gameMap.addEntityPlacement(
            "sewer_rat", 3, 2);
        assert.ok(World.renamePartyConfigurationVariant(
            "sewer_rats", "solo", "single"));
        assert.equal(explicit.partyVariantId, "single");
        assert.equal(followsDefault.partyVariantId, null);

        const configuration = structuredClone(
            World.getPartyConfigurationDefinition("sewer_rats"));
        configuration.variants.reverse();
        assert.equal(World.setPartyConfigurationDefinition(configuration), true);
        assert.equal(explicit.partyVariantId, "single");
        assert.equal(World.resolveEffectiveEntityParty(
            gameMap, followsDefault).length, 3);
        assert.equal(World.resolveEffectiveEntityParty(
            gameMap, explicit).length, 1);
    });

test("invalid, duplicate, and failed variant renames leave World data intact",
    () => {
        const { World, gameMap } = setup();
        const placement = gameMap.addEntityPlacement("sewer_rat", 2, 2, {
            partyVariantId: "pack",
        });
        const original = JSON.stringify(World.toData());
        assert.equal(World.renamePartyConfigurationVariant(
            "sewer_rats", "pack", "solo"), false);
        assert.equal(World.renamePartyConfigurationVariant(
            "sewer_rats", "pack", ""), false);
        assert.equal(World.renamePartyConfigurationVariant(
            "sewer_rats", "missing", "new"), false);
        assert.equal(JSON.stringify(World.toData()), original);

        Object.defineProperty(placement, "partyVariantId", {
            value: "pack", writable: false, configurable: true,
        });
        assert.equal(World.renamePartyConfigurationVariant(
            "sewer_rats", "pack", "rat_pack"), false);
        assert.equal(JSON.stringify(World.toData()), original);
        Object.defineProperty(placement, "partyVariantId", {
            value: "pack", writable: true, configurable: true,
        });

        const same = World.renamePartyConfigurationVariant(
            "sewer_rats", "pack", "pack");
        assert.deepEqual({ ...same }, {
            success: true, updatedReferences: 0,
        });
        assert.equal(JSON.stringify(World.toData()), original);
    });

test("entity configuration changes preserve compatible variants and reset only incompatible ones",
    () => {
        const { World, gameMap } = setup();
        assert.equal(World.setPartyConfigurationDefinition({
            id: "mixed", name: "Mixed", variants: [{
                id: "pack", name: "Compatible Pack", members: [],
            }, {
                id: "school", name: "School", members: [{
                    slotId: "fish_1", definitionId: "fish",
                }],
            }],
        }), true);
        const compatible = gameMap.addEntityPlacement("sewer_rat", 2, 2, {
            partyVariantId: "pack",
        });
        const incompatible = gameMap.addEntityPlacement("sewer_rat", 3, 2, {
            partyVariantId: "solo",
        });
        const dormant = gameMap.addEntityPlacement("sewer_rat", 4, 2, {
            partyVariantId: "solo", overrideParty: true,
            party: [{ id: "custom_rat", definitionId: "rat",
                overrides: { name: "Mine" } }],
        });

        const preview = World.previewChangeEntityPartyConfiguration(
            "sewer_rat", "mixed");
        assert.equal(preview.resetCount, 2);
        assert.equal(World.getEntityDefinition("sewer_rat")
            .partyConfigurationId, "sewer_rats");
        assert.equal(incompatible.partyVariantId, "solo");

        const result = World.changeEntityPartyConfiguration(
            "sewer_rat", "mixed");
        assert.deepEqual({ ...result }, { success: true, resetCount: 2 });
        assert.equal(World.getEntityDefinition("sewer_rat")
            .partyConfigurationId, "mixed");
        assert.equal(compatible.partyVariantId, "pack");
        assert.equal(incompatible.partyVariantId, null);
        assert.equal(dormant.partyVariantId, null);
        assert.equal(dormant.overrideParty, true);
        assert.equal(dormant.party[0].overrides.name, "Mine");
        assert.equal(World.fromData(World.toData()), true);
    });

test("changing an entity configuration to None preserves custom parties",
    () => {
        const { World, gameMap } = setup();
        const custom = gameMap.addEntityPlacement("sewer_rat", 2, 2, {
            partyVariantId: "pack", overrideParty: true,
            party: [{ id: "custom_rat", definitionId: "rat",
                overrides: { hp: 2 } }],
        });
        const result = World.changeEntityPartyConfiguration(
            "sewer_rat", null);
        assert.deepEqual({ ...result }, { success: true, resetCount: 1 });
        assert.equal(World.getEntityDefinition("sewer_rat")
            .partyConfigurationId, null);
        assert.equal(custom.partyVariantId, null);
        assert.equal(custom.overrideParty, true);
        assert.equal(custom.party[0].overrides.hp, 2);
        assert.equal(World.fromData(World.toData()), true);
    });

test("missing and oversized entity configuration changes are atomic", () => {
    const { World, GameMap, gameMap } = setup();
    const current = structuredClone(World.getEntityDefinition("sewer_rat"));
    current.maxPartyMembers = 3;
    assert.equal(World.setEntityDefinition(current), true);
    assert.equal(World.setPartyConfigurationDefinition({
        id: "too_many", name: "Too Many", variants: [{
            id: "crowd", name: "Crowd",
            members: Array.from({ length: 4 }, (_, index) => ({
                slotId: `rat_${index}`, definitionId: "rat",
            })),
        }],
    }), true);
    gameMap.addEntityPlacement("sewer_rat", 2, 2, {
        partyVariantId: "pack",
    });
    const original = JSON.stringify(World.toData());
    assert.equal(World.previewChangeEntityPartyConfiguration(
        "sewer_rat", "missing"), false);
    assert.equal(World.changeEntityPartyConfiguration(
        "sewer_rat", "too_many"), false);
    assert.equal(JSON.stringify(World.toData()), original);
    assert.equal(World.fromData(World.toData()), true);
    assert.ok(GameMap.maximumPartyMembers >= 4);
});

test("variant inventory and member equipment round-trip with explicit empty values",
    () => {
        const { World } = setup();
        assert.equal(World.setItemDefinition({
            id: "ration", name: "Ration",
        }), true);
        assert.equal(World.setWeaponDefinition({
            id: "knife", name: "Knife",
        }), true);
        assert.equal(World.setArmorDefinition({
            id: "coat", name: "Coat",
        }), true);
        assert.equal(World.setRingDefinition({
            id: "ruby", name: "Ruby Ring",
        }), true);
        const configuration = structuredClone(
            World.getPartyConfigurationDefinition("sewer_rats"));
        configuration.variants[0].inventory = {
            bitcoins: 0,
            items: { ration: 2 },
            weapons: {}, armor: {}, rings: {},
        };
        configuration.variants[0].members[0].overrides = {
            name: "Leader Rat",
            baseStats: { endurance: 0 },
            traits: { canUse: false },
            equipped: {
                weapon: "knife",
                armor: null,
                ring: { left: "ruby", right: null },
            },
        };
        assert.equal(World.setPartyConfigurationDefinition(
            configuration), true);
        const data = World.toData();
        assert.deepEqual(data.partyConfigurationDefinitions.sewer_rats
            .variants[0].inventory, {
            bitcoins: 0,
            items: { ration: 2 },
            weapons: {}, armor: {}, rings: {},
        });
        assert.equal(World.fromData(data), true);
        const restored = World.getPartyConfigurationDefinition("sewer_rats")
            .variants[0];
        assert.equal(restored.members[0].overrides.baseStats.endurance, 0);
        assert.equal(restored.members[0].overrides.traits.canUse, false);
        assert.equal(restored.members[0].overrides.equipped.armor, null);
        assert.equal(restored.members[0].overrides.equipped.ring.right, null);
        assert.equal(World.removeWeaponDefinition("knife"), false);
        assert.equal(World.renameWeaponDefinition("knife", "blade"), true);
        assert.equal(World.getPartyConfigurationDefinition("sewer_rats")
            .variants[0].members[0].overrides.equipped.weapon, "blade");
        assert.equal(World.getPartyConfigurationDefinition("sewer_rats")
            .variants[0].inventory.items.ration, 2);
    });

test("invalid variant inventory and equipment references are rejected atomically",
    () => {
        const { World } = setup();
        const original = JSON.stringify(World.toData());
        const badInventory = structuredClone(
            World.getPartyConfigurationDefinition("sewer_rats"));
        badInventory.variants[0].inventory = {
            items: { missing: 1 },
        };
        assert.equal(World.setPartyConfigurationDefinition(
            badInventory), false);
        const badEquipment = structuredClone(
            World.getPartyConfigurationDefinition("sewer_rats"));
        badEquipment.variants[0].members[0].overrides.equipped = {
            weapon: "missing",
        };
        assert.equal(World.setPartyConfigurationDefinition(
            badEquipment), false);
        assert.equal(JSON.stringify(World.toData()), original);
    });
