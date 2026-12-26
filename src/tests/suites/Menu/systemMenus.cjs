"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const systemMenusPath = path.resolve(
    __dirname,
    "../../../scripts/game/SystemMenus.js"
);

test("system menu entry points open direct definitions", () => {
    const openedDefinitions = [];
    const context = vm.createContext({
        menu: {
            closeThrough: menuId => {
                context.closedMenuId = menuId;
            },
            isOpenInBreadcrumbs: menuId => menuId === "gameSettings",
            open: definition => openedDefinitions.push(definition),
        },
    });
    const source = fs.readFileSync(systemMenusPath, "utf8");
    vm.runInContext(
        `${source}; globalThis.systemMenus = SystemMenus;`,
        context
    );

    context.systemMenus.openSettings();
    context.systemMenus.openInventory();
    context.systemMenus.openStatAllocation();

    assert.deepEqual(
        openedDefinitions.map(definition => definition.id),
        ["gameSettings", "inventory", "statAllocation"]
    );
    assert.equal(context.systemMenus.isSettingsOpen(), true);
    context.systemMenus.closeSettings();
    assert.equal(context.closedMenuId, "gameSettings");
});

test("named menu registration and legacy content menus are absent", () => {
    const systemMenusSource = fs.readFileSync(systemMenusPath, "utf8");
    const menuSource = fs.readFileSync(path.resolve(
        __dirname,
        "../../../scripts/Menu.js"
    ), "utf8");

    assert.doesNotMatch(systemMenusSource, /menu\.setMenus/);
    assert.doesNotMatch(menuSource, /setMenus\s*\(/);
    assert.doesNotMatch(
        systemMenusSource,
        /^\s*(merchant|gambler|erok|pigeon|treasureChest):/m
    );
});

test("stat reset and allocation preserve independently spent and increased Power Points", () => {
    const Repository = require("../../../scripts/engine/Entities/Party/PartyMemberDefinitionRepository.js");
    global.WEAPONS = {}; global.ARMOR = {}; global.RINGS = {};
    const definition = { id: "hero", name: "Hero", statPoints: 2,
        baseStats: { maxHp: 10, strength: 1 }, learnedMoves: [{ moveId: "spark" }] };
    const world = { getMoveDefinition: id => id === "spark" ? { id, powerPoints: 10 } : null,
        getPlayerPartyMemberDefinition: () => definition };
    const member = Repository.create(definition, world);
    member.statPoints = 2;
    member.spendMovePowerPoints("spark", 4);
    member.adjustMoveMaximumPowerPoints("spark", 3);
    const expected = member.getLearnedMoves();
    let allocation;
    const context = vm.createContext({
        World: world, PartyMemberDefinitionRepository: Repository,
        playerEntity: { leader: member, refreshStats() {} }, isLevelUpAllocation: false,
        menu: { open: definition => { allocation = definition; } }, updateBattleLog() {},
    });
    vm.runInContext(`${fs.readFileSync(systemMenusPath, "utf8")}; SystemMenus.openStatAllocation();`, context);
    allocation.select("strength");
    assert.equal(member.stats.core.strength, 2);
    assert.deepEqual(member.getLearnedMoves(), expected);
    allocation.select("reset");
    assert.equal(member.stats.core.strength, 1);
    assert.deepEqual(member.getLearnedMoves(), expected);
});
