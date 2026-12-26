"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const GameStateCoordinator = require(
    "../../../scripts/GameStateCoordinator.js"
);

function member(type, name) {
    return {
        id: Math.random(),
        type,
        name,
        stats: {
            core: { hp: 10, maxHp: 10 },
            progression: { level: 1, experience: 0 },
        },
        traits: { canAttack: true },
        equipped: {
            weapon: null,
            armor: null,
            ring: { left: null, right: null },
        },
        persuadedBy: {},
        portrait: {},
        voice: {},
        talkSlots: [],
        releaseMessages: ["Goodbye."],
    };
}

function entity(party = [member("player", "Player")]) {
    const value = {
        x: 2,
        y: 3,
        direction: 1,
        isActive: true,
        isAlive: true,
        movementDisabled: false,
        target: null,
        targetReason: null,
        targetEntityId: null,
        alertLevel: 0,
        stunTurns: 0,
        stepsTakenOnCurrentFloor: 4,
        spriteIds: ["player"],
        environmentDynamics: [],
        inventory: {
            contents: {
                bitcoins: 7,
                items: { potion: 2 },
                weapons: {},
                armor: {},
                rings: {},
            },
        },
        party,
    };
    for (const partyMember of party) {
        partyMember.parent = value;
    }
    return value;
}

function fixture(options = {}) {
    const cells = Array.from({ length: 10 }, () =>
        Array.from({ length: 10 }, () => ({
            isWall: false,
            isExplored: false,
            currentlyVisible: false,
        }))
    );
    let runtimeCellOverrides = [];
    const gameMap = {
        id: "start",
        width: 10,
        height: 10,
        inBounds: (x, y) => x >= 0 && y >= 0 && x < 10 && y < 10,
        getCell: (x, y) => cells[y][x],
        exportRuntimeCellOverrides: () =>
            structuredClone(runtimeCellOverrides),
        restoreRuntimeCellOverrides: overrides => {
            runtimeCellOverrides = structuredClone(overrides);
            for (const override of overrides) {
                Object.assign(cells[override.y][override.x], override.cell);
            }
            return true;
        },
        setRuntimeCellOverrides: overrides => {
            runtimeCellOverrides = structuredClone(overrides);
        },
    };
    const world = {
        id: "test_world",
        maps: [gameMap],
        getMap: id => ["start", "crypt"].includes(id) ? gameMap : null,
    };
    const player = entity();
    let bridgeState = { value: 3 };
    let loadedMapId = null;
    let refreshCount = 0;
    let restoredMapLoads = 0;
    const restoreEvents = [];
    const bridge = {
        exportGameplayState: () => structuredClone(bridgeState),
        validateGameplayState: state => {
            if (state.invalid) {
                throw new TypeError("Invalid bridge state.");
            }
        },
        restoreGameplayState: state => {
            restoreEvents.push(["bridgeRestore", state.value]);
            bridgeState = structuredClone(state);
            if (state.failRestore && options.failBridgeRestore) {
                throw new Error("Bridge restore failed.");
            }
        },
        dispatchRestoredMapLoad: () => {
            ++restoredMapLoads;
            restoreEvents.push(["mapLoad", bridgeState.value, player.x]);
        },
    };
    const coordinator = new GameStateCoordinator({
        getWorld: () => world,
        getMap: () => gameMap,
        getPlayer: () => player,
        getScriptBridge: () => bridge,
        loadMap: async mapId => {
            restoreEvents.push(["loadMap", mapId]);
            loadedMapId = mapId;
            gameMap.id = mapId;
        },
        createPartyMember: state => member(state.type, state.name),
        afterRestore: () => {
            refreshCount++;
            restoreEvents.push(["refresh", bridgeState.value, player.x]);
        },
    });
    return {
        world,
        gameMap,
        player,
        coordinator,
        getBridgeState: () => bridgeState,
        getLoadedMapId: () => loadedMapId,
        getRefreshCount: () => refreshCount,
        getRestoredMapLoads: () => restoredMapLoads,
        getRestoreEvents: () => restoreEvents,
    };
}

test("gameplay state captures player, party, inventory, and bridge state",
    () => {
    const game = fixture();
    game.gameMap.getCell(4, 5).isExplored = true;
    const state = game.coordinator.capture();
    assert.equal(state.format, "tardquest-game-state");
    assert.equal(state.worldId, "test_world");
    assert.equal(state.currentMapId, "start");
    assert.equal(state.player.x, 2);
    assert.equal(state.player.inventory.items.potion, 2);
    assert.equal(state.player.party[0].type, "player");
    assert.deepEqual(state.player.party[0].releaseMessages, ["Goodbye."]);
    assert.deepEqual(state.maps, [{
        id: "start",
        width: 10,
        height: 10,
        explored: [54],
    }]);
    assert.deepEqual(state.bridge, { value: 3 });
});

test("gameplay state restores authored-map exploration", async () => {
    const game = fixture();
    game.gameMap.getCell(1, 2).isExplored = true;
    game.gameMap.getCell(8, 7).isExplored = true;
    const saved = game.coordinator.capture();
    game.gameMap.getCell(1, 2).isExplored = false;
    game.gameMap.getCell(3, 4).isExplored = true;
    game.gameMap.getCell(3, 4).currentlyVisible = true;

    await game.coordinator.restore(saved);

    assert.equal(game.gameMap.getCell(1, 2).isExplored, true);
    assert.equal(game.gameMap.getCell(8, 7).isExplored, true);
    assert.equal(game.gameMap.getCell(3, 4).isExplored, false);
    assert.equal(game.gameMap.getCell(3, 4).currentlyVisible, false);
});

test("gameplay state validates, captures, and restores environment dynamics",
    async () => {
    const game = fixture();
    game.player.environmentDynamics = [{
        id: "torch.outer",
        light: { red: 128, green: 64, blue: 0, intensity: 0.5,
            radius: 5, softness: 2, pulseAmount: 0.2, pulseSpeed: 1,
            visibilityDistance: 10 },
    }];
    const saved = game.coordinator.capture();
    game.player.environmentDynamics = [];

    await game.coordinator.restore(saved);

    assert.deepEqual(game.player.environmentDynamics,
        saved.player.environmentDynamics);

    saved.player.environmentDynamics[0].light.radius = -1;
    await assert.rejects(
        () => game.coordinator.restore(saved),
        /light\.radius must be a finite number/
    );
});

test("gameplay state captures and restores runtime terrain before the player",
    async () => {
    const game = fixture();
    game.gameMap.setRuntimeCellOverrides([{
        x: 2,
        y: 3,
        cell: { type: "floor", isWall: false, floorTextureId: "rubble" },
    }]);
    const saved = game.coordinator.capture();
    assert.equal(saved.maps[0].cellOverrides[0].cell.floorTextureId, "rubble");
    game.gameMap.getCell(2, 3).isWall = true;

    await game.coordinator.restore(saved);

    assert.equal(game.gameMap.getCell(2, 3).isWall, false);
    assert.equal(game.gameMap.getCell(2, 3).floorTextureId, "rubble");
});

test("gameplay state restores a map before applying mutable state",
    async () => {
    const game = fixture();
    game.player.party[0].scriptOrigin = {
        mapId: "start",
        entityId: "recruiter",
        assignmentId: "member_1",
    };
    const saved = game.coordinator.capture();
    saved.currentMapId = "crypt";
    saved.player.x = 7;
    saved.player.y = 6;
    saved.player.inventory.bitcoins = 99;
    saved.player.party.push({
        ...structuredClone(saved.player.party[0]),
        id: "companion_1",
        type: "dog",
        name: "Erok",
    });
    saved.bridge = { value: 8 };
    game.player.x = 1;
    game.player.inventory.contents.bitcoins = 0;
    await game.coordinator.restore(saved);
    assert.equal(game.getLoadedMapId(), "crypt");
    assert.equal(game.player.x, 7);
    assert.equal(game.player.y, 6);
    assert.equal(game.player.inventory.contents.bitcoins, 99);
    assert.deepEqual(game.player.party.map(value => value.name), [
        "Player",
        "Erok",
    ]);
    assert.ok(game.player.party.every(value => value.parent === game.player));
    assert.deepEqual(game.player.party[0].scriptOrigin, {
        mapId: "start",
        entityId: "recruiter",
        assignmentId: "member_1",
    });
    assert.deepEqual(game.getBridgeState(), { value: 8 });
    assert.equal(game.getRestoredMapLoads(), 1);
    assert.equal(game.getRefreshCount(), 1);
    assert.deepEqual(game.getRestoreEvents(), [
        ["loadMap", "crypt"],
        ["bridgeRestore", 8],
        ["mapLoad", 8, 7],
        ["refresh", 8, 7],
    ]);
});

test("recruits with the same local assignment retain distinct save identities and objects", async () => {
    const game = fixture();
    const origins = [
        {mapId: "start", entityId: "merchant", assignmentId: "leader"},
        {mapId: "crypt", entityId: "merchant", assignmentId: "leader"},
        {mapId: "start", entityId: "runtime_1", assignmentId: "leader"},
        {mapId: "start", entityId: "runtime_1", runtimeEntityId: "runtime_1", assignmentId: "leader"},
    ];
    const recruits = origins.map((origin, index) => Object.assign(member("recruit", `Recruit ${index}`), {
        scriptOrigin: origin, assignmentId: "leader", saveId: "leader", parent: game.player,
    }));
    game.player.party.push(...recruits);
    const saved = game.coordinator.capture();
    assert.equal(new Set(saved.player.party.map(value => value.id)).size, 5);
    assert.deepEqual(saved.player.party.slice(1).map(value => JSON.parse(value.id)), origins.map(origin => [
        origin.runtimeEntityId ? "runtimeMember" : "member", origin.mapId, origin.entityId, origin.assignmentId,
    ]));
    game.player.party = [game.player.party[0], ...recruits.toReversed()];
    await game.coordinator.restore(saved);
    for (let index = 0; index < recruits.length; ++index) assert.equal(game.player.party[index + 1], recruits[index]);
    // Earlier saves used the local assignment ID. Origin metadata still
    // identifies the correct member after loading that older representation.
    saved.player.party.slice(1).forEach((value, index) => { value.id = `legacy_${index}`; });
    game.player.party = [game.player.party[0], ...recruits.toReversed()];
    await game.coordinator.restore(saved);
    for (let index = 0; index < recruits.length; ++index) assert.equal(game.player.party[index + 1], recruits[index]);
});

test("a save for another World is rejected before loading its map",
    async () => {
    const game = fixture();
    const saved = game.coordinator.capture();
    saved.worldId = "different_world";
    await assert.rejects(
        () => game.coordinator.restore(saved),
        /different World/
    );
    assert.equal(game.getLoadedMapId(), null);
});

test("invalid gameplay data is rejected before changing the active map",
    async () => {
    const game = fixture();
    const saved = game.coordinator.capture();
    saved.player.inventory.items.potion = -1;
    await assert.rejects(
        () => game.coordinator.restore(saved),
        /Saved items are invalid/
    );
    assert.equal(game.getLoadedMapId(), null);
});

test("invalid bridge data is rejected before changing the active map",
    async () => {
    const game = fixture();
    const saved = game.coordinator.capture();
    saved.currentMapId = "crypt";
    saved.bridge.invalid = true;
    await assert.rejects(
        () => game.coordinator.restore(saved),
        /Invalid bridge state/
    );
    assert.equal(game.getLoadedMapId(), null);
    assert.equal(game.player.x, 2);
});

test("invalid party data is rejected before changing the active map",
    async () => {
    const game = fixture();
    const saved = game.coordinator.capture();
    saved.currentMapId = "crypt";
    saved.player.party[0].stats.core = [];
    await assert.rejects(
        () => game.coordinator.restore(saved),
        /party member state is invalid/
    );
    assert.equal(game.getLoadedMapId(), null);
});

test("an invalid saved position is rejected before changing maps",
    async () => {
    const game = fixture();
    const saved = game.coordinator.capture();
    saved.currentMapId = "crypt";
    saved.player.x = 20;
    await assert.rejects(
        () => game.coordinator.restore(saved),
        /position is not walkable/
    );
    assert.equal(game.getLoadedMapId(), null);
});

test("duplicate party and exploration identities are rejected", async () => {
    const game = fixture();
    const duplicateParty = game.coordinator.capture();
    duplicateParty.player.party.push(
        structuredClone(duplicateParty.player.party[0])
    );
    await assert.rejects(
        () => game.coordinator.restore(duplicateParty),
        /member IDs must be unique/
    );
    const duplicateMaps = game.coordinator.capture();
    duplicateMaps.maps.push(structuredClone(duplicateMaps.maps[0]));
    await assert.rejects(
        () => game.coordinator.restore(duplicateMaps),
        /exploration state is invalid/
    );
    assert.equal(game.getLoadedMapId(), null);
});

test("incompatible exploration is rejected before changing maps",
    async () => {
    const game = fixture();
    const saved = game.coordinator.capture();
    saved.currentMapId = "crypt";
    saved.maps[0].width = 9;
    await assert.rejects(
        () => game.coordinator.restore(saved),
        /does not match map start/
    );
    assert.equal(game.getLoadedMapId(), null);
});

test("older gameplay state without exploration remains loadable",
    async () => {
    const game = fixture();
    const saved = game.coordinator.capture();
    delete saved.maps;
    delete saved.player.party[0].releaseMessages;
    await game.coordinator.restore(saved);
    assert.equal(game.getLoadedMapId(), "start");
    assert.deepEqual(game.player.party[0].releaseMessages, ["Goodbye."]);
});

test("an application failure rolls the live game back atomically", async () => {
    const game = fixture({ failBridgeRestore: true });
    game.gameMap.getCell(1, 2).isExplored = true;
    const saved = game.coordinator.capture();
    saved.currentMapId = "crypt";
    saved.player.x = 7;
    saved.player.y = 6;
    saved.player.inventory.bitcoins = 99;
    saved.maps[0].explored = [43];
    saved.bridge = { value: 8, failRestore: true };

    await assert.rejects(
        () => game.coordinator.restore(saved),
        /Bridge restore failed/
    );

    assert.equal(game.gameMap.id, "start");
    assert.equal(game.player.x, 2);
    assert.equal(game.player.y, 3);
    assert.equal(game.player.inventory.contents.bitcoins, 7);
    assert.equal(game.gameMap.getCell(1, 2).isExplored, true);
    assert.equal(game.gameMap.getCell(3, 4).isExplored, false);
    assert.deepEqual(game.getBridgeState(), { value: 3 });
    assert.equal(game.getRefreshCount(), 1);
    assert.equal(game.getRestoredMapLoads(), 1);
    assert.deepEqual(game.getRestoreEvents(), [
        ["loadMap", "crypt"],
        ["bridgeRestore", 8],
        ["loadMap", "start"],
        ["bridgeRestore", 3],
        ["mapLoad", 3, 2],
        ["refresh", 3, 2],
    ]);
});

test("rollback failures preserve both restore errors", async () => {
    let loadCount = 0;
    const cells = Array.from({ length: 2 }, () =>
        Array.from({ length: 2 }, () => ({
            isWall: false,
            isExplored: false,
            currentlyVisible: false,
        }))
    );
    const gameMap = {
        id: "start",
        width: 2,
        height: 2,
        inBounds: (x, y) => x >= 0 && y >= 0 && x < 2 && y < 2,
        getCell: (x, y) => cells[y][x],
    };
    const player = entity();
    player.x = 0;
    player.y = 0;
    const bridge = {
        exportGameplayState: () => ({ value: 1 }),
        validateGameplayState: () => {},
        restoreGameplayState: () => {
            throw new Error("State application failed.");
        },
    };
    const coordinator = new GameStateCoordinator({
        getWorld: () => ({
            id: "test_world",
            maps: [gameMap],
            getMap: () => gameMap,
        }),
        getMap: () => gameMap,
        getPlayer: () => player,
        getScriptBridge: () => bridge,
        loadMap: async mapId => {
            ++loadCount;
            gameMap.id = mapId;
            if (loadCount === 2) {
                throw new Error("Rollback map failed.");
            }
        },
    });
    const saved = coordinator.capture();
    saved.currentMapId = "crypt";

    await assert.rejects(() => coordinator.restore(saved), error => {
        assert.equal(error instanceof AggregateError, true);
        assert.match(error.message, /could not be restored or rolled back/);
        assert.match(error.errors[0].message, /State application failed/);
        assert.match(error.errors[1].message, /Rollback map failed/);
        return true;
    });
});
