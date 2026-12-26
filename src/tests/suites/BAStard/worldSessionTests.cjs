"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

global.GameSaveRepository = class {};
global.GameStateCoordinator = require("../../../scripts/GameStateCoordinator.js");
global.GameSavePolicy = class {};
global.GameSaveSlotManager = class {};

const TardQuestWorldSession = require(
    "../../../scripts/TardQuestWorldSession.js"
);

function gameMap(id, entrance = { x: 1, y: 1, direction: 0 },
    renderPixelSize = 8) {
    const cells = Array.from({ length: 5 }, () =>
        Array.from({ length: 5 }, () => ({
            isWall: false, isExplored: false, currentlyVisible: false,
        }))
    );
    return {
        id,
        name: id,
        regionId: "region",
        width: 5,
        height: 5,
        renderPixelSize,
        getEntrance: label => label === null || label === undefined
            ? { ...entrance } : label === "side"
                ? { x: 2, y: 3, direction: null } : null,
        setWall(x, y) {
            cells[y][x].isWall = true;
        },
        entityMoved() {},
        inBounds: (x, y) => x >= 0 && y >= 0 && x < 5 && y < 5,
        getCell: (x, y) => cells[y][x],
        addEntity(entity, x, y, direction) {
            entity.x = x;
            entity.y = y;
            entity.direction = direction;
        },
    };
}

function fixture(options = {}) {
    const maps = [gameMap("start", undefined, 1), gameMap("crypt", {
        x: 3,
        y: 2,
        direction: 2,
    }, 20)];
    const world = {
        id: "world_one",
        maps,
        spriteDefinitions: {},
        regions: [{ id: "region", name: "Dungeon" }],
        getRegion: id => id === "region"
            ? { id: "region", name: "Dungeon" } : null,
        savePolicy: {
            manual: true,
            quick: true,
            automaticSlots: 2,
        },
        fromData(data) {
            if (data?.valid === false) {
                return false;
            }
            if (typeof data?.id === "string") {
                this.id = data.id;
            }
            return true;
        },
        toData() {
            return { valid: true, id: this.id };
        },
        getMap: id => maps.find(map => map.id === id) ?? null,
        getTextureDefinitions: () => ({}),
    };
    const player = {
        id: 1,
        x: 0,
        y: 0,
        direction: 0,
        movementDisabled: true,
        turningDirection: "left",
        isActive: true,
        isAlive: true,
        target: null,
        targetReason: null,
        targetEntityId: null,
        alertLevel: 0,
        stunTurns: 0,
        stepsTakenOnCurrentFloor: 0,
        spriteIds: [],
        environmentDynamics: [],
        inventory: { contents: {
            bitcoins: 0, items: {}, weapons: {}, armor: {}, rings: {},
        } },
        party: [],
    };
    const events = [];
    const scheduled = [];
    const outputs = [];
    const activePresentationHolds = new Set();
    let nextPresentationHoldId = 1;
    let appearanceChange;
    let bridgeState = { value: 1 };
    let bridgeRestoreCount = 0;
    const refresh = () => events.push(options.observeRefresh
        ? ["refresh", player.x, player.y, bridgeState.value]
        : ["refresh"]);
    const bridge = {
        overlays: { inputLocked: false },
        dialogue: { inputLocked: false },
        menus: { inputLocked: false },
        apply(...values) {
            events.push(["apply", values[1].id, values[3], values[4]]);
            if (options.appearanceOnApply) {
                appearanceChange?.();
            }
            return 4;
        },
        exportGameplayState: () => structuredClone(bridgeState),
        validateGameplayState: () => true,
        restoreGameplayState(state) {
            bridgeState = structuredClone(state);
            events.push(["bridgeRestore", bridgeState.value]);
            ++bridgeRestoreCount;
            if (options.failEveryBridgeRestore ||
                options.failFirstBridgeRestore && bridgeRestoreCount === 1) {
                throw new Error(`bridge restore ${bridgeState.value} failed`);
            }
        },
        dispatchRestoredMapLoad() {
            if (options.lifecycleMutates) {
                ++bridgeState.value;
            }
            events.push(["restoredMapLoad", bridgeState.value]);
        },
        evaluateSavePlan: () => ({ implemented: false }),
    };
    const records = new Map();
    const repository = {
        async create(worldId, state, saveOptions) {
            const record = {
                worldId,
                saveId: "created",
                state,
                playTimeMs: saveOptions.playTimeMs,
            };
            records.set(record.saveId, record);
            return record;
        },
        async save(worldId, saveId, state, saveOptions) {
            const record = {
                worldId,
                saveId,
                state,
                playTimeMs: saveOptions.playTimeMs,
            };
            records.set(saveId, record);
            return record;
        },
        async load(worldId, saveId) {
            const record = records.get(saveId);
            return record?.worldId === worldId ? record : null;
        },
        list: async worldId => [...records.values()].filter(record =>
            record.worldId === worldId
        ),
        delete: async (worldId, saveId) => {
            const record = records.get(saveId);
            if (record?.worldId !== worldId) {
                return false;
            }
            return records.delete(saveId);
        },
    };
    let session;
    const stateCoordinator = {
        capture: () => ({
            currentMapId: session.map.id,
            marker: "captured",
        }),
        restore: async state => {
            if (options.restoreMap) {
                await session.applyWorld({
                    worldData: { valid: true },
                    startMapId: state.currentMapId,
                    dispatchLifecycle: false,
                    deferRefresh: true,
                });
                if (options.appearanceDuringRestore) {
                    appearanceChange();
                }
            }
            events.push(["restore", state.currentMapId]);
            return state;
        },
    };
    const savePolicy = {
        evaluate: request => ({
            allowed: options.denySaves !== true,
            reason: "Denied",
            code: "DENIED",
            context: request,
        }),
        getRestriction: () => options.denySaves ? "Denied" : null,
    };
    const slotCalls = [];
    const slotRequests = [];
    const saveSlots = {
        quick: async (saveOptions, request) => {
            slotCalls.push(["quick"]);
            slotRequests.push(request);
            return true;
        },
        automatic: async (count, saveOptions, request) => {
            slotCalls.push(["automatic", count, request.trigger]);
            slotRequests.push(request);
            if (options.automaticSave) {
                return options.automaticSave({
                    session,
                    count,
                    saveOptions,
                    request,
                });
            }
            return true;
        },
    };
    let currentTimeMs = 100;
    session = new TardQuestWorldSession({
        world,
        player,
        createScriptBridge(onOutput, onAppearance) {
            bridge.output = onOutput;
            appearanceChange = onAppearance;
            return bridge;
        },
        saveRepository: repository,
        stateCoordinator: options.realCoordinator ? undefined : stateCoordinator,
        savePolicy,
        saveSlots,
        setMap: map => events.push(["setMap", map.id]),
        applyWorldDefinitions: () => events.push(["definitions"]),
        configurePlayer: (gameWorld, entity, configureOptions) => events.push([
            "player", gameWorld.id, entity.id,
            configureOptions.preserveState,
        ]),
        stopMovement: () => events.push(["stop"]),
        configureMap: map => events.push([
            "configure", map.id, map.renderPixelSize,
        ]),
        loadTextureDefinitions: async () => events.push(["textures"]),
        loadSpriteDefinitions: async () => events.push(["sprites"]),
        createEnvironmentMap: map => events.push(["environment", map.id]),
        setBackground: map => events.push(["background", map.id]),
        clearPlayerPose: () => events.push(["pose"]),
        beginScenePresentationHold: () => {
            const token = { id: nextPresentationHoldId++ };
            activePresentationHolds.add(token);
            events.push(["holdBegin", token.id]);
            return token;
        },
        endScenePresentationHold: token => {
            events.push(["holdEnd", token?.id]);
            activePresentationHolds.delete(token);
        },
        refresh,
        scheduleTask: callback => scheduled.push(callback),
        clockMs: () => currentTimeMs,
        onOutput: entry => outputs.push(entry),
    });
    return {
        session,
        world,
        player,
        events,
        scheduled,
        outputs,
        bridge,
        records,
        slotCalls,
        slotRequests,
        activePresentationHolds,
        appearanceChange: () => appearanceChange(),
        getBridgeState: () => structuredClone(bridgeState),
        setBridgeState: state => { bridgeState = structuredClone(state); },
        setTime: timeMs => {
            currentTimeMs = timeMs;
        },
    };
}

test("World session applies maps through host adapters", async () => {
    const game = fixture();
    const result = await game.session.applyWorld({
        worldData: { valid: true },
        startMapId: "start",
    });

    assert.deepEqual(result, {
        success: true,
        mapId: "start",
        mapName: "start",
        preservedState: false,
        activePlacementCount: 4,
    });
    assert.equal(game.session.map.id, "start");
    assert.deepEqual(
        [game.player.x, game.player.y, game.player.direction],
        [1, 1, 0]
    );
    assert.deepEqual(game.events, [
        ["definitions"],
        ["player", "world_one", 1, false],
        ["textures"],
        ["stop"],
        ["setMap", "start"],
        ["configure", "start", 1],
        ["apply", "start", false, { dispatchLifecycle: true }],
        ["sprites"],
        ["environment", "start"],
        ["background", "start"],
        ["pose"],
        ["refresh"],
    ]);
});

test("map activation applies each destination's render pixel size", async () => {
    const game = fixture();
    for (const mapId of ["start", "crypt", "start"]) {
        await game.session.applyWorld({ worldData: {}, startMapId: mapId });
    }
    assert.deepEqual(game.events.filter(([name]) => name === "configure"), [
        ["configure", "start", 1],
        ["configure", "crypt", 20],
        ["configure", "start", 1],
    ]);
});

test("same-map edits preserve position while transitions request autosaves",
    async () => {
    const game = fixture();
    await game.session.applyWorld({
        worldData: {},
        startMapId: "start",
    });
    game.player.x = 4;
    game.player.y = 3;
    game.player.direction = 1;
    const sameMap = await game.session.applyWorld({
        worldData: {},
        startMapId: "start",
        preserveState: true,
    });
    assert.equal(sameMap.preservedState, true);
    assert.deepEqual(
        [game.player.x, game.player.y, game.player.direction],
        [4, 3, 1]
    );

    await game.session.applyWorld({
        worldData: {},
        startMapId: "crypt",
    });
    assert.deepEqual(game.slotCalls, [
        ["automatic", 2, "mapEntered"],
    ]);
    assert.equal(game.slotRequests[0].worldId, "world_one");
});

test("switching World identity discards mutable state and isolates saves",
    async () => {
    const game = fixture();
    await game.session.applyWorld({
        worldData: { id: "world_one" },
        startMapId: "start",
    });
    game.player.x = 4;
    game.player.y = 3;
    game.player.direction = 1;
    game.setTime(600);
    await game.session.createSave({ name: "World one" });
    game.session.requestAutomaticSave("staleWorldEvent");

    const switched = await game.session.applyWorld({
        worldData: { id: "world_two" },
        startMapId: "start",
        preserveState: true,
    });

    assert.equal(switched.preservedState, false);
    assert.deepEqual(
        [game.player.x, game.player.y, game.player.direction],
        [1, 1, 0]
    );
    assert.deepEqual(game.events.filter(([name]) => name === "player").at(-1),
        ["player", "world_two", 1, false]);
    assert.deepEqual(game.events.filter(([name]) => name === "apply").at(-1),
        ["apply", "start", false, { dispatchLifecycle: true }]);
    assert.deepEqual(await game.session.listSaves(), []);
    await assert.rejects(game.session.loadSave("created"),
        /does not exist/);

    await game.scheduled[0]();
    assert.deepEqual(game.slotCalls, []);
    game.setTime(650);
    assert.equal(game.session.getPlayTimeMs(), 50);
});

test("an in-flight autosave cannot write after switching Worlds", async () => {
    let releaseSlotSelection;
    const slotSelection = new Promise(resolve => {
        releaseSlotSelection = resolve;
    });
    const game = fixture({
        async automaticSave({ session, saveOptions, request }) {
            await slotSelection;
            return session.save("autosave_1", saveOptions, request);
        },
    });
    await game.session.applyWorld({
        worldData: { id: "world_one" },
        startMapId: "start",
    });

    const saving = game.session.automaticSave("timer");
    await game.session.applyWorld({
        worldData: { id: "world_two" },
        startMapId: "start",
        preserveState: true,
    });
    releaseSlotSelection();

    await assert.rejects(saving,
        /active World changed before the save could be written/);
    assert.deepEqual([...game.records.values()], []);
});

test("restoring through the session suppresses transition autosaves",
    async () => {
    const game = fixture({ restoreMap: true, appearanceDuringRestore: true });
    await game.session.applyWorld({
        worldData: {},
        startMapId: "start",
    });
    game.events.length = 0;
    await game.session.restoreGameState({ currentMapId: "crypt" });
    assert.equal(game.session.map.id, "crypt");
    assert.equal(game.session.isRestoring, false);
    assert.deepEqual(game.slotCalls, []);
    assert.equal(game.scheduled.length, 0);
    assert.deepEqual(game.events.filter(([name]) =>
        ["apply", "restore", "refresh"].includes(name)), [
            ["apply", "crypt", false, { dispatchLifecycle: false }],
            ["restore", "crypt"],
            ["refresh"],
        ]);
});

test("real coordinator renders only after restored state and lifecycle", async () => {
    const game = fixture({
        realCoordinator: true,
        observeRefresh: true,
        appearanceOnApply: true,
        lifecycleMutates: true,
    });
    await game.session.applyWorld({ worldData: {}, startMapId: "crypt" });
    game.player.x = 4;
    game.player.y = 3;
    game.setBridgeState({ value: 8 });
    const saved = game.session.captureGameState();
    await game.session.applyWorld({ worldData: {}, startMapId: "start" });
    game.events.length = 0;
    game.scheduled.length = 0;
    game.slotCalls.length = 0;

    await game.session.restoreGameState(saved);

    assert.equal(game.scheduled.length, 0,
        "appearance refreshes are coalesced into the final restore frame");
    assert.deepEqual(game.events.filter(([name]) => [
        "holdBegin", "apply", "bridgeRestore", "restoredMapLoad",
        "holdEnd", "refresh",
    ].includes(name)), [
        ["holdBegin", 1],
        ["apply", "crypt", false, { dispatchLifecycle: false }],
        ["bridgeRestore", 8],
        ["restoredMapLoad", 9],
        ["holdEnd", 1],
        ["refresh", 4, 3, 9],
    ]);
    assert.deepEqual(game.slotCalls, []);
});

test("restore validation releases presentation and refreshes the valid scene",
    async () => {
    const game = fixture({ realCoordinator: true });
    await game.session.applyWorld({ worldData: {}, startMapId: "start" });
    game.player.x = 2;
    game.player.y = 3;
    game.setBridgeState({ value: 7 });
    const unchanged = {
        mapId: game.session.map.id,
        x: game.player.x,
        y: game.player.y,
        bridge: game.getBridgeState(),
    };
    game.events.length = 0;

    await assert.rejects(game.session.restoreGameState({}),
        /Unsupported gameplay save state/);

    assert.deepEqual(game.events, [
        ["holdBegin", 1],
        ["holdEnd", 1],
        ["refresh"],
    ]);
    assert.equal(game.activePresentationHolds.size, 0);
    assert.deepEqual({
        mapId: game.session.map.id,
        x: game.player.x,
        y: game.player.y,
        bridge: game.getBridgeState(),
    }, unchanged);
    assert.deepEqual(game.slotCalls, []);
});

test("restore keeps presentation held through a successful rollback",
    async () => {
    const game = fixture({
        realCoordinator: true,
        failFirstBridgeRestore: true,
        observeRefresh: true,
    });
    await game.session.applyWorld({ worldData: {}, startMapId: "crypt" });
    game.setBridgeState({ value: 8 });
    const destination = game.session.captureGameState();
    await game.session.applyWorld({ worldData: {}, startMapId: "start" });
    game.setBridgeState({ value: 1 });
    game.events.length = 0;

    await assert.rejects(game.session.restoreGameState(destination),
        /bridge restore 8 failed/);

    assert.deepEqual(game.events.filter(([name]) => [
        "holdBegin", "apply", "bridgeRestore", "restoredMapLoad",
        "holdEnd", "refresh",
    ].includes(name)), [
        ["holdBegin", 1],
        ["apply", "crypt", false, { dispatchLifecycle: false }],
        ["bridgeRestore", 8],
        ["apply", "start", false, { dispatchLifecycle: false }],
        ["bridgeRestore", 1],
        ["restoredMapLoad", 1],
        ["holdEnd", 1],
        ["refresh", 1, 1, 1],
    ]);
    assert.equal(game.activePresentationHolds.size, 0);
    assert.equal(game.session.map.id, "start");
});

test("unrecoverable restore stays fail-closed until deliberate recovery",
    async () => {
    const game = fixture({
        realCoordinator: true,
        failEveryBridgeRestore: true,
    });
    await game.session.applyWorld({ worldData: {}, startMapId: "crypt" });
    game.setBridgeState({ value: 8 });
    const destination = game.session.captureGameState();
    await game.session.applyWorld({ worldData: {}, startMapId: "start" });
    game.setBridgeState({ value: 1 });
    game.events.length = 0;

    await assert.rejects(game.session.restoreGameState(destination), error =>
        error instanceof AggregateError && error.errors.length === 2);

    assert.equal(game.activePresentationHolds.size, 1);
    assert.deepEqual(game.events.filter(([name]) =>
        ["holdBegin", "holdEnd", "refresh"].includes(name)), [
            ["holdBegin", 1],
        ]);

    game.events.length = 0;
    await assert.rejects(game.session.restoreGameState({}),
        /Unsupported gameplay save state/);
    assert.equal(game.activePresentationHolds.size, 1,
        "invalid retry must not release the older fail-closed hold");
    assert.deepEqual(game.events, [
        ["holdBegin", 2],
        ["holdEnd", 2],
    ]);

    game.events.length = 0;
    const invalidRecovery = await game.session.applyWorld({
        worldData: { valid: false },
        startMapId: "start",
    });
    assert.equal(invalidRecovery.success, false);
    assert.equal(game.activePresentationHolds.size, 1);
    assert.deepEqual(game.events, []);

    game.events.length = 0;
    await game.session.applyWorld({ worldData: {}, startMapId: "start" });
    assert.equal(game.activePresentationHolds.size, 0);
    assert.deepEqual(game.events.filter(([name]) =>
        ["holdEnd", "refresh"].includes(name)), [
            ["holdEnd", 1],
            ["refresh"],
        ]);
});

test("save operations use one session clock and World identity", async () => {
    const game = fixture();
    await game.session.applyWorld({
        worldData: {},
        startMapId: "start",
    });
    game.setTime(600);
    const created = await game.session.createSave(
        { name: "First" },
        { kind: "manual", source: "engine" }
    );
    assert.equal(created.worldId, "world_one");
    assert.equal(created.playTimeMs, 500);
    assert.deepEqual(created.state, {
        currentMapId: "start",
        marker: "captured",
    });
    assert.equal((await game.session.listSaves()).length, 1);

    game.setTime(900);
    await game.session.loadSave("created");
    game.setTime(1000);
    assert.equal(game.session.getPlayTimeMs(), 600);
    assert.equal(await game.session.deleteSave("created"), true);
});

test("appearance updates refresh and retry deferred automatic saves",
    async () => {
    const game = fixture();
    await game.session.applyWorld({
        worldData: {},
        startMapId: "start",
    });
    game.session.requestAutomaticSave("dialogClosed");
    assert.equal(game.scheduled.length, 1);
    game.appearanceChange();
    assert.equal(game.scheduled.length, 2);
    await game.scheduled[1]();
    assert.deepEqual(game.slotCalls, [
        ["automatic", 2, "dialogClosed"],
    ]);
    assert.equal(game.events.at(-1)[0], "refresh");
});

test("invalid World data fails without changing the active map", async () => {
    const game = fixture();
    const result = await game.session.applyWorld({
        worldData: { valid: false },
        startMapId: "start",
    });
    assert.equal(result.success, false);
    assert.equal(game.session.map, null);
    assert.deepEqual(game.events, []);
});


test("teleport moves between maps without reloading World data", async () => {
    const game = fixture();
    await game.session.applyWorld({
        worldData: { valid: true }, startMapId: "start",
    });
    game.player.x = 2;
    game.player.y = 2;
    game.player.direction = 1;
    game.events.length = 0;
    const moved = await game.session.teleport({ mapName: "crypt" });
    assert.equal(moved.success, true);
    assert.equal(game.session.map.id, "crypt");
    assert.deepEqual([game.player.x, game.player.y, game.player.direction],
        [2, 2, 1]);
    assert.equal(game.events.some(([name]) => name === "definitions"), false);
    assert.equal(game.events.some(([name]) => name === "textures"), false);
    assert.equal(game.events.find(([name]) => name === "apply")[2], true);

    const named = await game.session.teleport({
        mapName: "start", entranceName: "side", facing: "west",
    });
    assert.equal(named.success, true);
    assert.deepEqual([game.player.x, game.player.y, game.player.direction],
        [2, 3, 3]);
});

test("invalid teleport does not leave the current map", async () => {
    const game = fixture();
    await game.session.applyWorld({
        worldData: { valid: true }, startMapId: "start",
    });
    game.world.getMap("crypt").setWall(1, 1);
    for (const options of [
        { mapName: "crypt", x: 10, y: 1 },
        { mapName: "crypt", x: 1, y: 1 },
        { mapName: "crypt", x: 1.5, y: 1 },
        { mapName: "crypt", entranceName: "missing" },
        { mapName: "crypt", facing: "up" },
        { regionName: "Missing", mapName: "crypt" },
    ]) {
        const result = await game.session.teleport(options);
        assert.equal(result.success, false);
        assert.equal(game.session.map.id, "start");
        assert.deepEqual([game.player.x, game.player.y], [1, 1]);
    }
});

test("default entrance and same-map teleport use their selected cells",
    async () => {
        const game = fixture();
        await game.session.applyWorld({
            worldData: { valid: true }, startMapId: "start",
        });
        game.player.direction = 1;
        game.events.length = 0;
        const local = await game.session.teleport({
            mapName: "start", x: 2, y: 2,
        });
        assert.equal(local.success, true);
        assert.deepEqual([game.player.x, game.player.y,
            game.player.direction], [2, 2, 1]);
        assert.equal(game.events.some(([name]) => name === "apply"), false);

        const arrived = await game.session.teleport({
            regionName: "Dungeon", mapName: "crypt", entranceName: null,
        });
        assert.equal(arrived.success, true);
        assert.deepEqual([game.player.x, game.player.y,
            game.player.direction], [3, 2, 2]);
    });

test("new sessions use the World's selected map and entrance", async () => {
    const game = fixture();
    game.world.startingLocation = {
        mapId: "crypt", entranceId: "side",
    };
    const result = await game.session.applyWorld({
        worldData: { valid: true },
    });
    assert.equal(result.mapId, "crypt");
    assert.deepEqual([game.player.x, game.player.y, game.player.direction],
        [2, 3, 2]);
});
