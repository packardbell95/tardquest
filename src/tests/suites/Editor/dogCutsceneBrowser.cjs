"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), http = require("node:http");
const fs = require("node:fs/promises"), path = require("node:path");
let firefox; try {({firefox} = require("playwright"));} catch {}

test("Firefox: dog intro, persistent inventory access, victory, save/load and Test cleanup", {timeout: 180000, skip: !firefox}, async t => {
    const root = path.resolve(__dirname, "../../..");
    const server = http.createServer(async (req, res) => {
        const file = path.resolve(root, `.${new URL(req.url, "http://localhost").pathname}`);
        if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
        try {
            res.setHeader("Content-Type", {".js": "text/javascript", ".html": "text/html", ".css": "text/css", ".webm": "video/webm"}[path.extname(file)] ?? "application/octet-stream");
            res.end(await fs.readFile(file));
        } catch {res.writeHead(404).end();}
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => {server.closeAllConnections(); return new Promise(resolve => server.close(resolve));});
    const browser = await firefox.launch({headless: true, firefoxUserPrefs: {"media.autoplay.default": 0, "media.autoplay.blocking_policy": 0}});
    t.after(() => browser.close()); t.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({viewport: {width: 1440, height: 1100}}); page.setDefaultTimeout(20000);
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`); await page.waitForFunction(() => typeof Editor !== "undefined" && Editor.world?.maps.length);
    const load = () => page.evaluate(async () => Editor.loadWorldFile(new File([
        await (await fetch("examples/movement-cutscene-laboratory.tqworld")).blob(),
    ], "movement-cutscene-laboratory.tqworld")));
    assert.equal(await load(), true);
    await page.locator("#worldTabConfiguration").click();
    assert.equal(await page.locator("#worldInventoryAccess").isChecked(), false);
    await page.locator('label').filter({has: page.locator("#worldInventoryAccess")}).click();
    assert.equal(await page.evaluate(() => World.playerCapabilities.canOpenInventory), true);
    await page.locator('label').filter({has: page.locator("#worldInventoryAccess")}).click();
    assert.equal(await page.evaluate(async () => {
        const opened = await TardQuestWorldPackage.open(await TardQuestWorldPackage.create(World.toData()));
        const value = opened.worldData.playerCapabilities.canOpenInventory; opened.assetStore.close(); return value;
    }), false);
    const preview = {
        evaluate: callback => page.locator("#testPreviewFrame").evaluate(async (element, source) => {
            try {return await element.contentWindow.eval(`(${source})()`);} catch (error) {throw new Error(error.message);}
        }, callback.toString()),
        wait: callback => page.waitForFunction(source => {try {return document.getElementById("testPreviewFrame").contentWindow.eval(`(${source})()`);} catch {return false;}}, callback.toString()),
    };
    const exercise = async host => {
        await host.wait(() => window.TardQuestWorldRuntime?.scriptBridge.sequences.active);
        const start = await host.evaluate(() => {
            menu.closeAll(); const session = TardQuestWorldRuntime, bridge = session.scriptBridge;
            session.player.inventory.contents.bitcoins = 37;
            window.dogInventoryBefore = JSON.stringify(session.player.inventory.contents);
            window.dogOtherRelease = GameControl.acquireInputLock("independent dog test");
            const before = {x: session.player.x, y: session.player.y}; PlayerInput.up(); PlayerInput.inventory();
            document.dispatchEvent(new KeyboardEvent("keydown", {key: "i", bubbles: true, cancelable: true}));
            return {locked: bridge.sequences.inputLocked, canOpen: bridge.playerCapabilities.canOpenInventory,
                x: session.player.x, y: session.player.y, before, saves: session.getSaveRestriction(),
                realtime: MapEntityRealtimeMovementHandler.canMove(), inventoryOpen: menu.isOpenInBreadcrumbs("inventory")};
        });
        assert.deepEqual(start.before, {x: 6, y: 7}); assert.equal(start.locked, true); assert.equal(start.canOpen, false);
        assert.equal(start.x, 6); assert.equal(start.y, 7); assert.equal(start.realtime, true); assert.equal(start.inventoryOpen, false);
        assert.match(start.saves, /sequence/);
        const modalPause = await host.evaluate(async () => {
            const session = TardQuestWorldRuntime, dog = session.map.entities.find(e => e.type === "intro_dog");
            Modal.open("Presentation pause", "Movement resumes when this dialog closes.", []);
            const before = {x: dog.x, y: dog.y, direction: session.player.direction};
            const paused = !MapEntityRealtimeMovementHandler.canMove();
            await new Promise(resolve => setTimeout(resolve, 180));
            const stable = dog.x === before.x && dog.y === before.y && session.player.direction === before.direction;
            Modal.close(); return {paused, stable};
        });
        assert.deepEqual(modalPause, {paused: true, stable: true});
        await host.wait(() => TardQuestWorldRuntime.scriptBridge.inspectEntity(TardQuestWorldRuntime.map.id, "courtyard_ball")?.variables.steps > 0 && TardQuestWorldRuntime.scriptBridge.sequences.active);
        await host.wait(() => TardQuestWorldRuntime.scriptBridge.inspectEntity(TardQuestWorldRuntime.map.id, "director")?.variables.sceneDone === true && !TardQuestWorldRuntime.scriptBridge.sequences.active);
        const end = await host.evaluate(async () => {
            const session = TardQuestWorldRuntime, bridge = session.scriptBridge, map = session.map;
            const vars = bridge.inspectEntity(map.id, "director").variables;
            const independentStillHeld = !GameControl.enabled; window.dogOtherRelease();
            PlayerInput.inventory(); const menuAttempt = SystemMenus.openInventory(), sidebarAttempt = InventorySidebar.open("items");
            document.querySelector('#inventory [name="main"] button.items').click();
            const blocked = !menu.isOpenInBreadcrumbs("inventory") && InventorySidebar.getCurrentSectionElement()?.getAttribute("name") === "main";
            const save = session.captureGameState(); bridge.setPlayerInventoryAccess(true); await session.restoreGameState(save); menu.closeAll();
            const restoredDenied = !bridge.playerCapabilities.canOpenInventory;
            bridge.setPlayerInventoryAccess(true); SystemMenus.openInventory();
            const wasOpen = menu.isOpenInBreadcrumbs("inventory"); bridge.setPlayerInventoryAccess(false);
            const menuClosed = !menu.isOpenInBreadcrumbs("inventory");
            bridge.setPlayerInventoryAccess(true); InventorySidebar.open("items"); bridge.setPlayerInventoryAccess(false);
            const sidebarClosed = InventorySidebar.getCurrentSectionElement()?.getAttribute("name") === "main";
            bridge.setPlayerInventoryAccess(true); InventorySidebar.openInventoryModal("Inventory confirmation", "Choose equipment", []);
            bridge.setPlayerInventoryAccess(false); const modalClosed = !Modal.isOpen();
            Modal.open("Independent interaction", "This is not inventory", []); bridge.setPlayerInventoryAccess(true); bridge.setPlayerInventoryAccess(false);
            const otherModalPreserved = Modal.isOpen(); Modal.close();
            return {approach: vars.approachOutcome, bite: vars.biteOutcome, escape: vars.escapeOutcome, exit: vars.exitOutcome,
                independentStillHeld, controls: GameControl.enabled, locked: bridge.sequences.inputLocked, blocked,
                menuAttempt, sidebarAttempt, restoredDenied, wasOpen, menuClosed, sidebarClosed, modalClosed, otherModalPreserved,
                dogGone: !session.map.entities.some(e => e.type === "intro_dog"), direction: session.player.direction,
                unchanged: JSON.stringify(session.player.inventory.contents) === window.dogInventoryBefore,
                notice: !document.getElementById("inventoryAccessNotice").hidden,
                buttonsDisabled: [...document.querySelectorAll('#inventory [name="main"] button')].every(button => button.disabled),
                clock: session.gameplayClock.tick};
        });
        assert.deepEqual(end, {approach: "arrived", bite: "cue", escape: "arrived", exit: "arrived", independentStillHeld: true,
            controls: true, locked: false, blocked: true, menuAttempt: false, sidebarAttempt: false, restoredDenied: true,
            wasOpen: true, menuClosed: true, sidebarClosed: true, modalClosed: true, otherModalPreserved: true, dogGone: true, direction: 1, unchanged: true,
            notice: true, buttonsDisabled: true, clock: 0});
        const victory = await host.evaluate(async () => {
            const session = TardQuestWorldRuntime, bridge = session.scriptBridge;
            battleTransitionAnimationsEnabled = false;
            await session.teleport({mapName: "Dog yard", x: 6, y: 8, direction: 0}); menu.closeAll();
            const dog = session.map.entities.find(e => e.placementId === "later_dog");
            BattleSystem.startEncounter(session.player, dog); dog.damageParty(1000); BattleSystem.settleBattleEntity(dog);
            await BattleSystem.endEncounter("player won"); menu.closeAll();
            const unlocked = bridge.playerCapabilities.canOpenInventory;
            const save = session.captureGameState(); bridge.setPlayerInventoryAccess(false); await session.restoreGameState(save); menu.closeAll();
            PlayerInput.inventory(); const keyboardWorks = menu.isOpenInBreadcrumbs("inventory"); menu.closeAll();
            InventorySidebar.open("items"); const sidebarWorks = InventorySidebar.getCurrentSectionElement()?.getAttribute("name") === "items";
            InventorySidebar.open("main");
            await session.teleport({mapName: "Arrival courtyard", x: 6, y: 7, direction: 0}); menu.closeAll();
            return {unlocked, restored: bridge.playerCapabilities.canOpenInventory, keyboardWorks, sidebarWorks,
                unchanged: JSON.stringify(session.player.inventory.contents) === window.dogInventoryBefore,
                noReplay: !bridge.sequences.active && !session.map.entities.some(e => e.type === "intro_dog")};
        });
        assert.deepEqual(victory, {unlocked: true, restored: true, keyboardWorks: true, sidebarWorks: true, unchanged: true, noReplay: true});
    };
    const tour = async host => {
        const results = await host.evaluate(async () => {
            const session = TardQuestWorldRuntime, bridge = session.scriptBridge, tick = session.gameplayClock.tick;
            const transfer = async (entity, name) => {
                if (!entity) throw new Error(`Missing authored portal to ${name}`);
                entity.onTouch(session.map, session.player);
                for (let n = 0; n < 1000 && (pendingTeleport || session.map.name !== name); n++) await new Promise(resolve => setTimeout(resolve, 5));
                if (pendingTeleport || session.map.name !== name) throw new Error(`Authored portal failed to reach ${name}`);
                menu.closeAll();
            };
            const enter = async name => {
                if (session.map.name !== "Arrival courtyard") await transfer(session.map.entities.find(e => e.placementId?.startsWith("return_")), "Arrival courtyard");
                if (name === "Arrival courtyard") return;
                const placement = session.map.entityPlacements.find(p => session.world.getEntityDefinition(p.definitionId)?.name === `${name} entrance`);
                await transfer(session.map.entities.find(e => e.placementId === placement?.id), name);
            };
            const variables = id => bridge.inspectEntity(session.map.id, id).variables;
            await enter("Patrol hall");
            const west = session.map.entities.find(e => e.placementId === "guard_west");
            const ownIndex = variables("guard_west").stopIndex;
            west.onTouch(session.map, session.player);
            const distracted = west.resolveMovementAllowance(session.map) === 0;
            for (let n = 0; n < 3; n++) west.tick(session.map);
            west.teleportTo(8, 2, 3); west.onTouch(session.map, session.player);
            const frightened = west.resolveMovementAllowance(session.map) === 3;
            session.map.moveEntities(); const fleeingHome = west.target.x === session.map.getWaypoint("west_post").x && west.x < 8;
            for (let n = 0; n < 3; n++) west.tick(session.map);
            const resumed = west.resolveMovementAllowance(session.map) === 1 && variables("guard_west").stopIndex === ownIndex;
            west.turnLeft(); session.player.teleportTo(west.x, west.y + 1, 0); bridge.updateSightPerception(0, {force: true});
            const pursued = variables("guard_west").investigating === true;
            const seen = [variables("guard_west").lastSeenX, variables("guard_west").lastSeenY];
            session.map.setCell(west.x, west.y + 1, "wall");
            session.player.teleportTo(15, 9, 0); bridge.updateSightPerception(0, {force: true});
            const remembered = variables("guard_west").lastSeenX === seen[0] && variables("guard_west").lastSeenY === seen[1];
            for (let n = 0; n < 4; n++) west.tick(session.map);
            const guard = {distracted, frightened, fleeingHome, resumed, pursued, remembered, searchEnded: !variables("guard_west").investigating};
            await enter("Remembered corridors");
            const blind = session.map.entities.find(e => e.placementId === "blind"), sighted = session.map.entities.find(e => e.placementId === "sighted");
            const known = (actor, x, y) => actor.knowledge.cells[y * session.map.width + x];
            const before = known(blind, 5, 2);
            for (let n = 0; n < 8; n++) session.map.moveEntities();
            const memory = {before, learned: known(blind, 5, 2), oldWall: known(blind, 9, 2), sightedOpen: known(sighted, 9, 6), contacts: variables("blind").contacts > 0};
            await enter("Two Sigils");
            const spawner = () => session.map.entities.find(e => e.placementId === "sigil_west");
            const child = () => session.map.entities.find(e => e.runtimeEntityId && e.isActive && bridge.entitySpawnerId(e) === "sigil_west");
            spawner().onTouch(session.map, session.player); for (let n = 0; n < 3; n++) spawner().tick(session.map);
            const faster = child().resolveMovementAllowance(session.map), visit = bridge.currentVisit.id;
            const save = session.captureGameState(); await session.restoreGameState(save); menu.closeAll();
            const restored = bridge.currentVisit.id === visit && child().resolveMovementAllowance(session.map) === 2;
            const independent = bridge.inspectVisit("sigil_east").variables.defeats === 0;
            await enter("Arrival courtyard"); await enter("Two Sigils");
            const reset = bridge.currentVisit.id !== visit && bridge.inspectVisit("sigil_west").variables.defeats === 0 && child().resolveMovementAllowance(session.map) === 1;
            await enter("Realtime hazard"); MapEntityRealtimeMovementHandler.stop();
            const release = GameControl.acquireInputLock("compatibility tour");
            session.map.setCell(3, 3, "wall"); session.map.moveRealtimeEntities();
            const impact = variables("ball").impacts === 1;
            for (let n = 0; n < 8; n++) session.map.moveRealtimeEntities();
            const realtime = {impact, moved: variables("ball").steps > 0, inputLocked: !GameControl.enabled};
            release();
            return {guard, memory, sigil: {faster, restored, independent, reset}, realtime,
                clockDelta: session.gameplayClock.tick - tick, inventoryUnchanged: JSON.stringify(session.player.inventory.contents) === window.dogInventoryBefore};
        });
        assert.deepEqual(results, {guard: {distracted: true, frightened: true, fleeingHome: true, resumed: true, pursued: true, remembered: true, searchEnded: true},
            memory: {before: 1, learned: 2, oldWall: 2, sightedOpen: 1, contacts: true}, sigil: {faster: 2, restored: true, independent: true, reset: true},
            realtime: {impact: true, moved: true, inputLocked: true}, clockDelta: 0, inventoryUnchanged: true});
    };
    await page.locator('label[for="tabTest"]').click();
    await t.test("editor Test: dog, inventory, saves, defeat and all compatibility rooms", async () => {await exercise(preview); await tour(preview);});
    await page.locator('label[for="tabMap"]').click();
    await page.locator('label[for="tabTest"]').click();
    await preview.wait(() => window.TardQuestWorldRuntime?.scriptBridge.sequences.active);
    await preview.evaluate(() => { window.parent.retiredDog = {
        session: TardQuestWorldRuntime, controls: GameControl,
        overlay: document.getElementById("scriptViewportOverlay"),
    }; });
    await page.locator('label[for="tabMap"]').click();
    await page.waitForFunction(() => document.getElementById("testPreviewFrame").contentWindow.location.href === "about:blank");
    assert.deepEqual(await page.evaluate(() => ({
        active: retiredDog.session.scriptBridge.sequences.active,
        locks: retiredDog.controls.inputLocks.inspect().length,
        inventory: retiredDog.session.scriptBridge.playerCapabilities.canOpenInventory,
        overlayHidden: retiredDog.overlay.hidden,
    })), {active: false, locks: 0, inventory: false, overlayHidden: true});
    await t.test("missing bite cue and blocked escape fall back without granting inventory", async () => {
        await page.locator('label[for="tabTest"]').click();
        await preview.wait(() => window.TardQuestWorldRuntime?.scriptBridge.sequences.active);
        const dogId = await preview.evaluate(() => {
            menu.closeAll(); const session = TardQuestWorldRuntime;
            const overlay = session.world.getViewportOverlayDefinition("dog_bite"); session.world.setViewportOverlayDefinition({...overlay, cues: []});
            const exit = session.map.getWaypoint("dogExit"); session.map.setCell(exit.x, exit.y, "wall");
            const dog = session.map.entities.find(e => e.type === "intro_dog");
            EditorPreviewBridge.refreshKnowledgeDebug();
            return String(dog.placementId ?? dog.id);
        });
        await page.locator("#knowledgeDebugEntity").selectOption(dogId);
        await page.waitForFunction(() => document.querySelector(
            '[data-diagnostic="spawner"] dd')?.textContent === "director" &&
            document.querySelector('[data-diagnostic="movementOwner"] dd')
                ?.textContent.startsWith("sequence_"));
        await preview.wait(() => TardQuestWorldRuntime.scriptBridge.inspectEntity(TardQuestWorldRuntime.map.id, "director")?.variables.sceneDone === true);
        const fallback = await preview.evaluate(() => {
            const session = TardQuestWorldRuntime, bridge = session.scriptBridge, vars = bridge.inspectEntity(session.map.id, "director").variables;
            return {bite: vars.biteOutcome, exit: vars.exitOutcome, active: bridge.sequences.active,
                allowed: bridge.playerCapabilities.canOpenInventory, controls: GameControl.enabled, locks: GameControl.inputLocks.inspect().length};
        });
        assert.deepEqual(fallback, {bite: "failed", exit: "blocked", active: false, allowed: false, controls: true, locks: 0});
    });
    await page.goto(`${origin}/game.html?world=examples/movement-cutscene-laboratory.tqworld`);
    await page.waitForFunction(() => typeof TardQuestStandaloneRuntime?.start === "function"); await page.locator("#startGameBtn").click();
    await t.test("standalone package runs every authored acceptance behavior", async () => {
        const host = {evaluate: callback => page.evaluate(callback), wait: callback => page.waitForFunction(callback)};
        await exercise(host); await tour(host);
    });
    assert.equal(await page.locator("#entityKnowledgeDebug").count(), 0); assert.deepEqual(errors, []);
});
