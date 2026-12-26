"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const {getEditorBrowser,launchEditorBrowser}=require("../../helpers/editorBrowser.cjs");
const browserType=getEditorBrowser();

test("standalone startup loads an authored World through the shared session", {
    skip: ! browserType && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    let standaloneWorldData = null;
    let standaloneWorldPackage = null;
    const server = http.createServer(async (request, response) => {
        const url = new URL(request.url, "http://localhost");
        if (url.pathname === "/worlds/demo.tqworld") {
            response.setHeader("Content-Type", "application/zip");
            response.end(standaloneWorldPackage);
            return;
        }
        const filename = path.resolve(root, `.${url.pathname}`);
        if (! filename.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            const content = await fs.readFile(filename);
            const types = {
                ".js": "text/javascript",
                ".css": "text/css",
                ".html": "text/html",
                ".woff": "font/woff",
            };
            response.setHeader(
                "Content-Type",
                types[path.extname(filename)] ??
                    "application/octet-stream"
            );
            response.end(content);
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => new Promise(resolve => server.close(resolve)));
    const browser = await launchEditorBrowser(browserType,context);
    context.after(() => browser.close());
    const page = await browser.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));

    const origin = `http://127.0.0.1:${server.address().port}`;
    await page.goto(`${origin}/editor.html`);
    await page.waitForFunction(() => typeof Editor !== "undefined");
    await page.evaluate(() => {
        World.clear();
        Editor.updateWorldControls();
    });
    await page.locator("#worldResourcesTab").click();
    assert.equal(await page.locator(
        "#worldRuntimeResourceControls progress"
    ).count(), 1);
    assert.match(await page.locator("#worldRuntimeResources").textContent(),
        /Approximate runtime memory/);
    assert.match(await page.locator("#worldRuntimeResources").textContent(),
        /ZIP package size are excluded/);
    await page.locator("[data-world-tab=configuration]").click();
    await page.locator("#worldSightDetectableThreshold").fill("0.25");
    await page.locator("#worldSightDetectableThreshold").dispatchEvent(
        "change"
    );
    await page.locator("#worldSightClearThreshold").fill("0.8");
    await page.locator("#worldSightClearThreshold").dispatchEvent("change");
    await page.locator(
        '[data-hearing-property="defaultTurnFactor"]'
    ).fill("0.75");
    await page.locator(
        '[data-hearing-property="defaultTurnFactor"]'
    ).dispatchEvent("change");
    const authored = await page.evaluate(async () => {
        World.name = "Standalone Campaign";
        const region = World.createRegion("Crypt");
        const entrance = World.createMap(
            region.id,
            "Entrance",
            5,
            5
        );
        const depths = World.createMap(region.id, "Depths", 5, 5);
        entrance.setEntrance(1, 1, 0);
        depths.setEntrance(3, 2, 2);
        World.setPartyMemberDefinition({
            id: "authoredHero",
            name: "Authored Hero",
            battleSpriteId: null,
            portrait: { name: "", tint: "#123456", flipped: false },
            baseStats: {
                level: 4,
                maxHp: 33,
                defense: 2,
                strength: 9,
                persuasion: 1,
                endurance: 3,
                speed: 8,
                luck: 6,
            },
            traits: { isPlayerCharacter: true, canUse: true },
        });
        World.playerPartyMemberDefinitionId = "authoredHero";
        World.setItemDefinition({ id: "ration", name: "Ration" });
        World.setEntityDefinition({
            id: "authoredPlayerEntity",
            name: "Authored Player Entity",
            tags: ["customPlayer"],
            spriteIds: [],
            maxPartyMembers: 7,
            inventory: {
                bitcoins: 12,
                items: { ration: 3 },
            },
        });
        World.playerEntityDefinitionId = "authoredPlayerEntity";
        const data = World.toData();
        data.scripts.events.mapLoad = {
            source: 'increment launches print "Authored World loaded."',
        };
        data.soundEffectDefinitions = {
            door: {
                id: "door",
                name: "Door",
                src: "data:audio/ogg;base64,T2dnUw==",
            },
        };
        const blob = await TardQuestWorldPackage.create(data);
        return {
            data,
            packageBytes: [
                ...new Uint8Array(await blob.arrayBuffer()),
            ],
        };
    });
    standaloneWorldData = authored.data;
    standaloneWorldPackage = Buffer.from(authored.packageBytes);
    const gameUrl = `${origin}/game.html?world=` +
        encodeURIComponent("worlds/demo.tqworld") +
        `&map=${encodeURIComponent(standaloneWorldData.maps[1].id)}`;
    await page.goto(gameUrl);
    await page.waitForFunction(() =>
        typeof window.TardQuestStandaloneRuntime?.start === "function"
    );
    await page.locator("#startGameBtn").click();
    await page.waitForFunction(expectedMapId =>
        window.TardQuestWorldRuntime?.map?.id === expectedMapId,
        standaloneWorldData.maps[1].id
    );
    const result = await page.evaluate(async () => {
        const loaded = await TardQuestStandaloneRuntime.load();
        const saved = TardQuestWorldRuntime.captureGameState();
        const worldScope = saved.bridge.scripts.runtime.scopes.find(
            scope => scope.kind === "world"
        );
        return {
            loaded,
            authoredWorld: TardQuestStandaloneRuntime.authoredWorld,
            worldName: TardQuestWorldRuntime.world.name,
            sightThresholds: structuredClone(
                TardQuestWorldRuntime.world.sensory.sight
            ),
            hearingDefaults: structuredClone(
                TardQuestWorldRuntime.world.sensory.hearing
            ),
            mapId: TardQuestWorldRuntime.map.id,
            playerPosition: [playerEntity.x, playerEntity.y],
            entityCount: TardQuestWorldRuntime.map.entities.length,
            playerMember: {
                type: playerEntity.leader.type,
                name: playerEntity.leader.name,
                level: playerEntity.leader.stats.progression.level,
                hp: playerEntity.leader.stats.core.hp,
                strength: playerEntity.leader.stats.core.strength,
                canUse: playerEntity.leader.traits.canUse,
                isPlayerCharacter:
                    playerEntity.leader.traits.isPlayerCharacter,
                portraitTint: playerEntity.leader.portrait.tint,
            },
            playerEntity: {
                type: playerEntity.type,
                name: playerEntity.name,
                tags: playerEntity.tags,
                maxPartyMembers: playerEntity.maxPartyMembers,
                inventory: structuredClone(playerEntity.inventory.contents),
            },
            launches: worldScope.variables.launches,
            soundSource:
                TardQuestWorldRuntime.world.soundEffectDefinitions.door.src,
            log: document.getElementById("battleLog").textContent,
        };
    });
    assert.equal(result.loaded.source, "url");
    assert.equal(result.authoredWorld, true);
    assert.equal(result.worldName, "Standalone Campaign");
    assert.deepEqual(result.sightThresholds, {
        detectableThreshold: 0.25,
        clearThreshold: 0.8,
    });
    assert.equal(result.hearingDefaults.defaultTurnFactor, 0.75);
    assert.equal(Object.hasOwn(result.hearingDefaults,
        "minimumAudibleAmplitude"), false);
    assert.equal(Object.hasOwn(result.hearingDefaults,
        "defaultDistanceLoss"), false);
    assert.equal(result.mapId, standaloneWorldData.maps[1].id);
    assert.deepEqual(result.playerPosition, [3, 2]);
    assert.equal(result.entityCount, 1);
    assert.deepEqual(result.playerMember, {
        type: "authoredHero",
        name: "Authored Hero",
        level: 4,
        hp: 33,
        strength: 9,
        canUse: true,
        isPlayerCharacter: true,
        portraitTint: "#123456",
    });
    assert.deepEqual(result.playerEntity, {
        type: "player",
        name: "Authored Player Entity",
        tags: ["customPlayer"],
        maxPartyMembers: 7,
        inventory: {
            bitcoins: 12,
            items: { ration: 3 },
            weapons: {},
            armor: {},
            rings: {},
        },
    });
    assert.equal(result.launches, 1);
    assert.match(result.soundSource, /^blob:/);
    assert.match(result.log, /Authored World loaded/);
    assert.deepEqual(errors.filter(message =>
        ! message.includes("user didn't interact")
    ), []);

    const defaultPage = await browser.newPage();
    const defaultErrors = [];
    defaultPage.on("pageerror", error => defaultErrors.push(error.message));
    await defaultPage.goto(`${origin}/game.html`);
    await defaultPage.waitForFunction(() =>
        typeof window.TardQuestStandaloneRuntime?.load === "function"
    );
    const defaultWorld = await defaultPage.evaluate(() => ({
        authoredWorld: TardQuestStandaloneRuntime.authoredWorld,
        request: TardQuestStandaloneRuntime.request,
        mapId: TardQuestWorldRuntime.map?.id,
        error: document.getElementById("standaloneWorldError")?.textContent,
        embeddedWorld: "TARDQUEST_WORLD_DATA" in window,
        embeddedDefault: "TARDQUEST_DEFAULT_WORLD_DATA" in window,
    }));
    assert.equal(defaultWorld.authoredWorld, false);
    assert.equal(defaultWorld.request, null);
    assert.equal(defaultWorld.mapId, null);
    assert.match(defaultWorld.error, /No World supplied.*\?world=/);
    assert.equal(defaultWorld.embeddedWorld, false);
    assert.equal(defaultWorld.embeddedDefault, false);
    const loadError = await defaultPage.evaluate(async () => {
        try {
            await TardQuestStandaloneRuntime.load();
            return null;
        } catch (error) {
            return error.message;
        }
    });
    assert.match(loadError, /No World supplied/);
    assert.deepEqual(defaultErrors.filter(message =>
        ! message.includes("user didn't interact")
    ), []);
});
