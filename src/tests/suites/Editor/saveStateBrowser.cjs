"use strict";
const { selectScriptSection } = require("../../helpers/scriptWorkspace.cjs");

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const useFirefox = process.env.BASTARD_BROWSER === "firefox";
let browserEngine;
try {
    const playwright = require("playwright");
    browserEngine = useFirefox ? playwright.firefox : playwright.chromium;
} catch {
    // Browser checks remain optional for the dependency-free game.
}

test("world save identity and multiple records work in the editor", {
    skip: ! browserEngine && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (request, response) => {
        const filename = path.resolve(root,
            `.${new URL(request.url, "http://localhost").pathname}`);
        if (! filename.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            const content = await fs.readFile(filename);
            const types = { ".js": "text/javascript", ".css": "text/css",
                ".html": "text/html", ".woff": "font/woff" };
            response.setHeader("Content-Type",
                types[path.extname(filename)] ?? "application/octet-stream");
            response.end(content);
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => new Promise(resolve => server.close(resolve)));
    const browser = await browserEngine.launch({
        executablePath: process.env.BASTARD_BROWSER_EXECUTABLE || undefined,
        headless: true,
        ...(useFirefox ? { firefoxUserPrefs: {
            "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0,
        } } : { args: ["--no-sandbox", "--disable-dev-shm-usage"] }),
    });
    context.after(() => browser.close());
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined");
    assert.equal(await page.locator("#worldId").count(), 0);
    await page.locator("[data-world-tab=configuration]").click();
    assert.equal(await page.locator("#worldSaveManual").isChecked(), true);
    assert.equal(await page.locator("#worldSaveQuick").isChecked(), false);
    await page.locator("label:has(#worldSaveManual)").click();
    await page.locator("label:has(#worldSaveQuick)").click();
    await page.locator("#worldSaveAutomaticSlots").fill("4");
    await page.locator("#worldSaveAutomaticSlots").dispatchEvent("change");
    await page.locator("[data-world-tab=scripts]").click();
    await selectScriptSection(page, "#worldSource_savePlan");
    await selectScriptSection(page, "#worldSource_savePlan");
    await page.locator("#worldSource_savePlan").fill("return true");
    const result = await page.evaluate(async () => {
        const namespace = `test:${Date.now()}`;
        const saves = new GameSaveRepository({ namespace });
        await saves.save(World.id, "manual_1", { visits: 1 }, {
            name: "First",
        });
        await saves.save(World.id, "manual_2", { visits: 2 }, {
            name: "Second",
        });
        const listed = await saves.list(World.id);
        const loaded = await saves.load(World.id, "manual_2");
        for (const record of listed) {
            await saves.delete(World.id, record.saveId);
        }
        return {
            worldId: World.id,
            serializedId: World.toData().id,
            savePolicy: World.toData().savePolicy,
            savePlan: World.toData().scripts.events.savePlan.source,
            saves: listed.map(record => record.saveId).sort(),
            visits: loaded.state.visits,
        };
    });
    assert.match(result.worldId, /^world_[a-z0-9_]+$/);
    assert.equal(result.serializedId, result.worldId);
    assert.deepEqual({
        savePolicy: result.savePolicy,
        savePlan: result.savePlan,
        saves: result.saves,
        visits: result.visits,
    }, {
        savePolicy: {
            manual: false,
            quick: true,
            automaticSlots: 4,
        },
        savePlan: "return true",
        saves: ["manual_1", "manual_2"],
        visits: 2,
    });

    const migration = await page.evaluate(async () => {
        const namespace = `legacy-test-${Date.now()}`;
        const legacy = new GameSaveRepository({
            namespace,
            storage: localStorage,
        });
        await legacy.save("legacy_world", "manual_1", { visits: 9 }, {
            name: "Legacy save",
        });
        const legacyKey = `${namespace}:v1:legacy_world:manual_1`;
        const indexed = new GameSaveRepository({
            namespace,
            storage: new GameSaveIndexedDBStorage({
                databaseName: `migration-test-${Date.now()}`,
                legacyPrefix: `${namespace}:v1:`,
            }),
        });
        const imported = await indexed.load("legacy_world", "manual_1");
        const legacyRemained = localStorage.getItem(legacyKey) !== null;
        localStorage.removeItem(legacyKey);
        const retained = await indexed.load("legacy_world", "manual_1");
        await indexed.delete("legacy_world", "manual_1");
        const fallbackNamespace = `${namespace}-fallback`;
        const fallback = new GameSaveRepository({
            namespace: fallbackNamespace,
            storage: new GameSaveIndexedDBStorage({
                indexedDB: false,
                legacyStorage: localStorage,
                legacyPrefix: `${fallbackNamespace}:v1:`,
            }),
        });
        await fallback.save("legacy_world", "manual_2", { visits: 4 }, {
            name: "Fallback save",
        });
        const fallbackRecord = await fallback.load(
            "legacy_world",
            "manual_2"
        );
        await fallback.delete("legacy_world", "manual_2");
        return {
            name: imported.name,
            visits: imported.state.visits,
            legacyRemained,
            retainedAfterLegacyRemoval: retained.state.visits,
            fallbackVisits: fallbackRecord.state.visits,
        };
    });
    assert.deepEqual(migration, {
        name: "Legacy save",
        visits: 9,
        legacyRemained: true,
        retainedAfterLegacyRemoval: 9,
        fallbackVisits: 4,
    });

    await page.goto(
        `http://127.0.0.1:${server.address().port}/game.html?editorPreview=1`
    );
    await page.waitForFunction(() =>
        typeof window.TardQuestEditorPreviewRuntime?.applyWorld === "function"
    );
    const gameplay = await page.evaluate(async () => {
        World.clear();
        World.name = "Crypt Campaign";
        const region = World.createRegion("Crypt");
        const gameMap = World.createMap(region.id, "Entrance", 5, 5);
        World.createMap(region.id, "Depths", 5, 5);
        World.setEntityDefinition({
            id: "guard",
            name: "Guard",
            mapCharacter: "G",
        });
        gameMap.addEntityPlacement("guard", 2, 1, {
            id: "guard",
            scripts: {
                events: {
                    touch: { source: "increment visits" },
                },
            },
        });
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: gameMap.id,
            preserveState: false,
        });
        const guard = MAP.entities.find(value =>
            value.placementId === "guard"
        );
        guard.onTouch(MAP, playerEntity);
        guard.x = 1;
        guard.y = 2;
        guard.direction = 3;
        guard.inventory.contents.bitcoins = 17;
        playerEntity.inventory.contents.bitcoins = 41;
        const state = TardQuestEditorPreviewRuntime.captureGameState();
        playerEntity.x = 1;
        playerEntity.inventory.contents.bitcoins = 0;
        await TardQuestEditorPreviewRuntime.restoreGameState(state);
        const record = await TardQuestEditorPreviewRuntime.createSave({
            name: "Gameplay test",
        });
        playerEntity.x = 1;
        playerEntity.inventory.contents.bitcoins = 0;
        await TardQuestEditorPreviewRuntime.loadSave(record.saveId);
        const availableSaveCount =
            (await TardQuestEditorPreviewRuntime.listSaves()).length;
        await TardQuestEditorPreviewRuntime.deleteSave(record.saveId);
        const finalGuard = MAP.entities.find(value =>
            value.placementId === "guard"
        );
        return {
            mapId: MAP.id,
            playerX: playerEntity.x,
            playerBitcoins: playerEntity.inventory.contents.bitcoins,
            guardX: finalGuard.x,
            guardY: finalGuard.y,
            guardDirection: finalGuard.direction,
            guardBitcoins: finalGuard.inventory.contents.bitcoins,
            visits: scriptEventBridge.inspectEntity(MAP.id, "guard")
                .variables.visits,
            availableSaveCount,
        };
    });
    assert.deepEqual(gameplay, {
        mapId: "map-1",
        playerX: 2,
        playerBitcoins: 41,
        guardX: 1,
        guardY: 2,
        guardDirection: 3,
        guardBitcoins: 17,
        visits: 1,
        availableSaveCount: 1,
    });

    await page.evaluate(() => SystemMenus.openSettings());
    assert.equal(await page.locator(
        '#menu [data-option-id="quickSave"]'
    ).getAttribute("aria-disabled"), "true");
    await page.locator('#menu [data-option-id="saveGame"]').click();
    await page.locator('#menu [data-option-id="_new"]').click();
    await page.locator("#playerTextInput").fill("Menu save");
    await page.evaluate(() => GameControl.handlePlayerTextInput());
    await page.waitForFunction(() =>
        GameControl.awaitingPlayerText === false
    );
    await page.evaluate(async () => {
        for (let i = 0; i < 100; ++i) {
            if ((await TardQuestEditorPreviewRuntime.listSaves()).length ===
                1) {
                return;
            }
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        throw new Error("The menu save did not finish.");
    });
    const menuSaveId = await page.evaluate(async () =>
        (await TardQuestEditorPreviewRuntime.listSaves())[0].saveId
    );
    await page.evaluate(() => {
        menu.closeThrough("saveGame");
        playerEntity.x = 1;
    });
    await page.locator('#menu [data-option-id="loadGame"]').click();
    await page.locator(
        `#menu [data-option-id="${menuSaveId}"]`
    ).click();
    await page.locator('#menu [data-option-id="confirm"]').click();
    await page.waitForFunction(() =>
        playerEntity.x === 2 && ! menu.isOpen()
    );
    const menuResult = await page.evaluate(async saveId => ({
        name: (await TardQuestEditorPreviewRuntime.listSaves())[0].name,
        playerX: playerEntity.x,
        deleted: await TardQuestEditorPreviewRuntime.deleteSave(saveId),
    }), menuSaveId);
    assert.deepEqual(menuResult, {
        name: "Menu save",
        playerX: 2,
        deleted: true,
    });
    await page.evaluate(() => {
        BattleSystem.isActive = true;
        SystemMenus.openSettings();
    });
    const disabledSave = page.locator(
        '#menu [data-option-id="saveGame"]'
    );
    assert.equal(await disabledSave.getAttribute("aria-disabled"), "true");
    await disabledSave.click({ force: true });
    assert.equal(
        await page.evaluate(() => menu.getCurrentMenuId()),
        "gameSettings"
    );
    await page.evaluate(() => {
        BattleSystem.isActive = false;
        menu.closeAll();
    });
    const policyResult = await page.evaluate(async () => {
        World.savePolicy.manual = false;
        let centralRestriction = null;
        try {
            await TardQuestEditorPreviewRuntime.createSave({
                name: "Disallowed save",
            });
        } catch (error) {
            centralRestriction = error.message;
        }
        World.savePolicy.manual = true;
        const worldData = World.toData();
        worldData.scripts.events.savePlan = {
            source: `
                if event kind is "manual" and
                    event source is "systemMenu" then
                    return "Saving is only permitted at a shrine."
                end
                return true
            `,
        };
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData,
            startMapId: MAP.id,
            preserveState: true,
        });
        SystemMenus.openSettings();
        return {
            centralRestriction,
            reason: GameSaveMenus.getSaveRestriction(),
            loadRestriction: GameSaveMenus.getLoadRestriction(),
        };
    });
    assert.deepEqual(policyResult, {
        centralRestriction: "Manual saving is disabled for this World.",
        reason: "Saving is only permitted at a shrine.",
        loadRestriction: null,
    });
    assert.equal(await page.locator(
        '#menu [data-option-id="saveGame"]'
    ).getAttribute("aria-disabled"), "true");
    assert.equal(await page.locator(
        '#menu [data-option-id="loadGame"]'
    ).getAttribute("aria-disabled"), "false");
    await page.evaluate(() => menu.closeAll());
    await page.evaluate(() => {
        World.savePolicy.quick = true;
        World.savePolicy.automaticSlots = 2;
        playerEntity.inventory.contents.bitcoins = 1;
        SystemMenus.openSettings();
    });
    assert.equal(await page.locator(
        '#menu [data-option-id="quickSave"]'
    ).getAttribute("aria-disabled"), "false");
    await page.locator('#menu [data-option-id="quickSave"]').click();
    const managedSaves = await page.evaluate(async () => {
        playerEntity.inventory.contents.bitcoins = 2;
        const quick = await TardQuestEditorPreviewRuntime.quickSave();
        playerEntity.inventory.contents.bitcoins = 3;
        const first = await TardQuestEditorPreviewRuntime.automaticSave(
            "mapEntered"
        );
        playerEntity.inventory.contents.bitcoins = 4;
        const second = await TardQuestEditorPreviewRuntime.automaticSave(
            "mapEntered"
        );
        playerEntity.inventory.contents.bitcoins = 5;
        const third = await TardQuestEditorPreviewRuntime.automaticSave(
            "mapEntered"
        );
        const listed = await TardQuestEditorPreviewRuntime.listSaves();
        await TardQuestEditorPreviewRuntime.loadSave(quick.saveId);
        const quickBitcoins = playerEntity.inventory.contents.bitcoins;
        await TardQuestEditorPreviewRuntime.loadSave(third.saveId);
        const rotatedBitcoins = playerEntity.inventory.contents.bitcoins;
        for (const record of listed) {
            await TardQuestEditorPreviewRuntime.deleteSave(record.saveId);
        }
        return {
            quickId: quick.saveId,
            automaticIds: [first.saveId, second.saveId, third.saveId],
            listedIds: listed.map(record => record.saveId).sort(),
            quickBitcoins,
            rotatedBitcoins,
        };
    });
    assert.deepEqual(managedSaves, {
        quickId: "quicksave",
        automaticIds: ["autosave_1", "autosave_2", "autosave_1"],
        listedIds: ["autosave_1", "autosave_2", "quicksave"],
        quickBitcoins: 2,
        rotatedBitcoins: 5,
    });
    const deferredAutomaticSave = await page.evaluate(async () => {
        BattleSystem.isActive = true;
        const blocked = requestAutomaticSave("battleEnded");
        const blockedCount =
            (await TardQuestEditorPreviewRuntime.listSaves()).length;
        BattleSystem.isActive = false;
        const completed = await flushPendingAutomaticSave();
        const completedCount =
            (await TardQuestEditorPreviewRuntime.listSaves()).length;
        await TardQuestEditorPreviewRuntime.deleteSave(completed.saveId);
        return {
            blocked,
            blockedCount,
            completedId: completed.saveId,
            completedCount,
        };
    });
    assert.deepEqual(deferredAutomaticSave, {
        blocked: true,
        blockedCount: 0,
        completedId: "autosave_1",
        completedCount: 1,
    });
    const automaticTrigger = await page.evaluate(async () => {
        const worldData = World.toData();
        const entranceMapId = worldData.maps[0].id;
        const depthsMapId = worldData.maps[1].id;
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData,
            startMapId: depthsMapId,
            preserveState: true,
        });
        const afterEntry = await TardQuestEditorPreviewRuntime.listSaves();
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: depthsMapId,
            preserveState: true,
        });
        const afterSameMapApply =
            await TardQuestEditorPreviewRuntime.listSaves();
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: depthsMapId,
            preserveState: false,
        });
        const afterSameMapReset =
            await TardQuestEditorPreviewRuntime.listSaves();
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: entranceMapId,
            preserveState: true,
        });
        const afterSecondEntry =
            await TardQuestEditorPreviewRuntime.listSaves();
        await TardQuestEditorPreviewRuntime.loadSave("autosave_1");
        const afterRestore = await TardQuestEditorPreviewRuntime.listSaves();
        for (const record of afterRestore) {
            await TardQuestEditorPreviewRuntime.deleteSave(record.saveId);
        }
        return {
            afterEntry: afterEntry.map(record => record.saveId),
            afterSameMapApply: afterSameMapApply.map(record => record.saveId),
            afterSameMapReset: afterSameMapReset.map(record => record.saveId),
            afterSecondEntry: afterSecondEntry.map(record => record.saveId),
            afterRestoreCount: afterRestore.length,
            restoredMapId: MAP.id,
        };
    });
    assert.deepEqual(automaticTrigger, {
        afterEntry: ["autosave_1"],
        afterSameMapApply: ["autosave_1"],
        afterSameMapReset: ["autosave_1"],
        afterSecondEntry: ["autosave_2", "autosave_1"],
        afterRestoreCount: 2,
        restoredMapId: "map-2",
    });
    const scriptedAutomaticSave = await page.evaluate(async () => {
        const entrance = World.getMap("map-1");
        const guardPlacement = entrance.getEntityPlacement("guard");
        World.setObjectScripts(guardPlacement, { events: {
            touch: {
                source: 'request automatic save "shrine"',
            },
        } });
        World.setObjectScripts(World, { events: {
            savePlan: { source: `
                if event kind is "automatic" then
                    if event source is "worldScript" and
                        event trigger is "shrine" then
                        return true
                    end
                    return "Only the shrine may create this autosave."
                end
                return true
            ` },
        } });
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: entrance.id,
            preserveState: true,
        });
        const beforeTouch = await TardQuestEditorPreviewRuntime.listSaves();
        const guard = MAP.entities.find(entity =>
            entity.placementId === "guard"
        );
        guard.onTouch(MAP, playerEntity);
        let afterTouch = [];
        const deadline = performance.now() + 1000;
        while (afterTouch.length === 0 && performance.now() < deadline) {
            await new Promise(resolve => setTimeout(resolve, 20));
            afterTouch = await TardQuestEditorPreviewRuntime.listSaves();
        }
        return {
            beforeTouch: beforeTouch.length,
            saveIds: afterTouch.map(record => record.saveId),
        };
    });
    assert.deepEqual(scriptedAutomaticSave, {
        beforeTouch: 0,
        saveIds: ["autosave_1"],
    });
    const scriptedManualMenu = await page.evaluate(async () => {
        for (const record of await TardQuestEditorPreviewRuntime.listSaves()) {
            await TardQuestEditorPreviewRuntime.deleteSave(record.saveId);
        }
        const placement = MAP.getEntityPlacement("guard");
        World.setObjectScripts(placement, { events: {
            touch: {
                source: "open save menu set menuClosed to true",
            },
        } });
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: MAP.id,
            preserveState: true,
        });
        TardQuestEditorPreviewRuntime.setMusicActive(true);
        const guard = MAP.entities.find(entity =>
            entity.placementId === "guard"
        );
        const result = scriptEventBridge.dispatch(
            MAP.getEntityPlacement("guard"),
            guard,
            "touch",
            MAP,
            playerEntity
        );
        const suspended = result.suspended;
        for (let i = 0; i < 100 && ! menu.isOpen(); ++i) {
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        const openMenuId = menu.getCurrentMenuId();
        menu.close();
        await result.completion;
        return {
            suspended,
            openMenuId,
            currentMenuId: menu.getCurrentMenuId(),
            menuClosed: scriptEventBridge.inspectEntity(MAP.id, "guard")
                .variables.menuClosed,
        };
    });
    assert.deepEqual(scriptedManualMenu, {
        suspended: true,
        openMenuId: "saveGame",
        currentMenuId: null,
        menuClosed: true,
    });
    const unloadedMapState = await page.evaluate(async () => {
        const entrance = World.getMap("map-1");
        const depths = World.getMap("map-2");
        const placement = entrance.getEntityPlacement("guard");
        World.setObjectScripts(placement, { events: {
            touch: {
                source: `
                    increment retainedVisits
                    set rememberedPlayer to @player
                `,
            },
        } });
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: entrance.id,
            preserveState: false,
        });
        const guard = MAP.entities.find(entity =>
            entity.placementId === "guard"
        );
        guard.onTouch(MAP, playerEntity);
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: depths.id,
            preserveState: true,
        });
        const record = await TardQuestEditorPreviewRuntime.createSave({
            name: "Unloaded map state",
        });
        await TardQuestEditorPreviewRuntime.loadSave(record.saveId);
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: entrance.id,
            preserveState: true,
        });
        const state = scriptEventBridge.inspectEntity(
            entrance.id,
            "guard"
        );
        await TardQuestEditorPreviewRuntime.deleteSave(record.saveId);
        return {
            retainedVisits: state.variables.retainedVisits,
            rememberedPlayer: state.variables.rememberedPlayer,
        };
    });
    assert.equal(unloadedMapState.retainedVisits, 1);
    assert.equal(unloadedMapState.rememberedPlayer.active, true);
    assert.equal(unloadedMapState.rememberedPlayer.reference,
        '["player"]');
    const recruitedMemberState = await page.evaluate(async () => {
        World.clear();
        const region = World.createRegion("Recruitment");
        const home = World.createMap(region.id, "Home", 5, 5);
        const sourceMap = World.createMap(region.id, "Source", 5, 5);
        home.setEntrance(2, 2, 0);
        sourceMap.setEntrance(2, 2, 0);
        World.setEntityDefinition({
            id: "companionSource",
            name: "Companion Source",
        });
        World.setPartyMemberDefinition({
            id: "companion",
            name: "Companion",
            battleSpriteId: null,
            portrait: {},
            baseStats: {
                level: 1,
                maxHp: 10,
                defense: 0,
                strength: 0,
                persuasion: 0,
                endurance: 0,
                speed: 0,
                luck: 0,
            },
            scripts: {
                events: {
                    battlePlan: { source: "return false" },
                },
            },
        });
        const placement = sourceMap.addEntityPlacement(
            "companionSource",
            1,
            1,
            { id: "companion_source" }
        );
        const assignment = sourceMap.addPartyMemberAssignment(
            placement.id,
            "companion",
            { id: "companion_1" }
        );
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: sourceMap.id,
            preserveState: false,
        });
        const source = MAP.entities.find(entity =>
            entity.placementId === placement.id
        );
        const recruited = source.party[0];
        source.party = [];
        source.isActive = false;
        source.isAlive = false;
        playerEntity.addPartyMember(recruited);
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: home.id,
            preserveState: true,
        });
        const record = await TardQuestEditorPreviewRuntime.createSave({
            name: "Recruited member",
        });
        await TardQuestEditorPreviewRuntime.loadSave(record.saveId);
        const restored = playerEntity.party.find(member =>
            member.type === "companion"
        );
        const restoredDetails = {
            assignmentId: restored?.assignmentId,
            origin: restored?.scriptOrigin,
            ownerId: restored?.scriptOwner?.id,
            definitionId: restored?.scriptDefaults?.id,
            hasBattlePlan: typeof restored?.planBattle === "function",
        };
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: sourceMap.id,
            preserveState: true,
        });
        const sourceExists = MAP.entities.some(entity =>
            entity.placementId === placement.id
        );
        const companionCount = playerEntity.party.filter(member =>
            member.type === "companion"
        ).length;
        await TardQuestEditorPreviewRuntime.deleteSave(record.saveId);
        return {
            ...restoredDetails,
            sourceExists,
            companionCount,
            expectedAssignmentId: assignment.id,
        };
    });
    assert.deepEqual(recruitedMemberState, {
        assignmentId: "companion_1",
        origin: {
            mapId: "map-2",
            entityId: "companion_source",
            assignmentId: "companion_1",
        },
        ownerId: "companion_1",
        definitionId: "companion",
        hasBattlePlan: true,
        sourceExists: false,
        companionCount: 1,
        expectedAssignmentId: "companion_1",
    });
    const explorationState = await page.evaluate(async () => {
        const home = World.getMap("map-1");
        home.conceal();
        home.revealSpot(0, 0);
        const record = await TardQuestEditorPreviewRuntime.createSave({
            name: "Exploration state",
        });
        home.reveal();
        await TardQuestEditorPreviewRuntime.loadSave(record.saveId);
        const restoredHome = World.getMap("map-1");
        const result = {
            firstCell: restoredHome.getCell(0, 0).isExplored,
            secondCell: restoredHome.getCell(1, 0).isExplored,
            currentlyVisible: restoredHome.getCell(0, 0).currentlyVisible,
        };
        await TardQuestEditorPreviewRuntime.deleteSave(record.saveId);
        return result;
    });
    assert.deepEqual(explorationState, {
        firstCell: true,
        secondCell: false,
        currentlyVisible: false,
    });
    const lifecycleState = await page.evaluate(async () => {
        const home = World.getMap("map-1");
        const source = World.getMap("map-2");
        World.setObjectScripts(home, { events: {
            mapLoad: { source: 'print "home loaded"' },
            mapUnload: { source: 'print "home unloaded"' },
        } });
        World.setObjectScripts(source, { events: {
            mapLoad: { source: 'print "source loaded"' },
            mapUnload: { source: 'print "source unloaded"' },
        } });
        const messages = [];
        const presentation = {
            holdEvents: [],
            transactionStarted: false,
            lifecycleComplete: false,
            earlyFrames: 0,
            restoredFrames: 0,
        };
        const originalSendMessage = EditorPreviewBridge.sendMessage;
        const originalSuspendPresentation =
            SceneRenderer.suspendPresentation;
        const originalResumePresentation =
            SceneRenderer.resumePresentation;
        const originalPresentFrame = SceneRenderer.presentFrame;
        EditorPreviewBridge.sendMessage = function(type, payload, requestId) {
            if (type === EditorPreviewProtocol.messageTypes.scriptOutput) {
                messages.push(payload.message);
                if (presentation.transactionStarted &&
                    payload.message === "home loaded") {
                    presentation.lifecycleComplete = true;
                }
            }
            return originalSendMessage.call(
                EditorPreviewBridge,
                type,
                payload,
                requestId
            );
        };
        SceneRenderer.suspendPresentation = function() {
            presentation.transactionStarted = true;
            presentation.holdEvents.push("begin");
            return originalSuspendPresentation.call(this);
        };
        SceneRenderer.resumePresentation = function(token) {
            const resumed = originalResumePresentation.call(this, token);
            if (resumed) presentation.holdEvents.push("end");
            return resumed;
        };
        SceneRenderer.presentFrame = function(timeMs) {
            const presented = originalPresentFrame.call(this, timeMs);
            if (presented && presentation.transactionStarted) {
                if (presentation.lifecycleComplete) {
                    ++presentation.restoredFrames;
                } else {
                    ++presentation.earlyFrames;
                }
            }
            return presented;
        };
        try {
            await TardQuestEditorPreviewRuntime.applyWorld({
                worldData: World.toData(),
                startMapId: home.id,
                preserveState: false,
            });
            const record = await TardQuestEditorPreviewRuntime.createSave({
                name: "Silent restoration",
            });
            messages.length = 0;
            await TardQuestEditorPreviewRuntime.applyWorld({
                worldData: World.toData(),
                startMapId: source.id,
                preserveState: true,
            });
            const ordinaryTransition = [...messages];
            messages.length = 0;
            await TardQuestEditorPreviewRuntime.loadSave(record.saveId);
            const restoration = [...messages];
            messages.length = 0;
            await TardQuestEditorPreviewRuntime.applyWorld({
                worldData: World.toData(),
                startMapId: source.id,
                preserveState: true,
            });
            const transitionAfterRestore = [...messages];
            await TardQuestEditorPreviewRuntime.deleteSave(record.saveId);
            return {
                ordinaryTransition,
                restoration,
                transitionAfterRestore,
                presentation: {
                    holdEvents: presentation.holdEvents,
                    earlyFrames: presentation.earlyFrames,
                    restoredFramePresented:
                        presentation.restoredFrames > 0,
                    suspended: SceneRenderer.isPresentationSuspended(),
                },
            };
        } finally {
            EditorPreviewBridge.sendMessage = originalSendMessage;
            SceneRenderer.suspendPresentation = originalSuspendPresentation;
            SceneRenderer.resumePresentation = originalResumePresentation;
            SceneRenderer.presentFrame = originalPresentFrame;
        }
    });
    assert.deepEqual(lifecycleState, {
        ordinaryTransition: ["home unloaded", "source loaded"],
        restoration: ["home loaded"],
        transitionAfterRestore: ["home unloaded", "source loaded"],
        presentation: {
            holdEvents: ["begin", "end"],
            earlyFrames: 0,
            restoredFramePresented: true,
            suspended: false,
        },
    });
    const invalidBridgeState = await page.evaluate(async () => {
        const home = World.getMap("map-1");
        const source = World.getMap("map-2");
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: home.id,
            preserveState: true,
        });
        const state = TardQuestEditorPreviewRuntime.captureGameState();
        // Corrupt the version alone, preserving the player/lifetime metadata
        // so this case specifically exercises unsupported runtime state data.
        state.bridge.scripts.runtime.formatVersion = -1;
        await TardQuestEditorPreviewRuntime.applyWorld({
            worldData: World.toData(),
            startMapId: source.id,
            preserveState: true,
        });
        const originalPresentFrame = SceneRenderer.presentFrame;
        let rejected = false;
        let framesAfterRejection = 0;
        SceneRenderer.presentFrame = function(timeMs) {
            const presented = originalPresentFrame.call(this, timeMs);
            if (presented && rejected) ++framesAfterRejection;
            return presented;
        };
        SceneRenderer.setEffect("drunkenness", 0.1);
        let message = null;
        try {
            await TardQuestEditorPreviewRuntime.restoreGameState(state);
        } catch (error) {
            message = error.message;
            rejected = true;
        }
        try {
            await new Promise(resolve => setTimeout(resolve, 130));
        } finally {
            SceneRenderer.setEffect("drunkenness", 0);
            SceneRenderer.presentFrame = originalPresentFrame;
        }
        return {
            message,
            mapId: MAP.id,
            animationContinued: framesAfterRejection > 0,
        };
    });
    assert.deepEqual(invalidBridgeState, {
        message: "Unsupported BAStard state data.",
        mapId: "map-2",
        animationContinued: true,
    });
    assert.deepEqual(errors, []);
});
