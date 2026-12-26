"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const vm = require("node:vm");
const TardQuestWorldPackage = require(
    "../../../scripts/TardQuestWorldPackage.js"
);
const useFirefox = process.env.BASTARD_BROWSER === "firefox";
let browserEngine;
try {
    const playwright = require("playwright");
    browserEngine = useFirefox ? playwright.firefox : playwright.chromium;
} catch {
    // Browser checks remain optional for the dependency-free game.
}

test("C4 routes from inventory to an eligible enemy and advances once", {
    skip: ! browserEngine && "Install Playwright to run browser checks.",
}, async context => {
    const root = path.resolve(__dirname, "../../..");
    const fixtureContext = vm.createContext({});
    vm.runInContext(await fs.readFile(path.join(
        root, "tests/fixtures/development-world.js"
    ), "utf8"), fixtureContext);
    const worldData = JSON.parse(JSON.stringify(
        fixtureContext.TARDQUEST_DEVELOPMENT_WORLD_FIXTURE
    ));
    const playerDefinition = worldData.entityDefinitions.player;
    playerDefinition.spriteIds = [];
    playerDefinition.inventory.items = { brickOfC4: 2 };
    worldData.entityDefinitions = { player: playerDefinition };
    worldData.partyMemberDefinitions = {
        [worldData.playerPartyMemberDefinitionId]:
            worldData.partyMemberDefinitions[
                worldData.playerPartyMemberDefinitionId
            ],
    };
    const c4 = worldData.itemDefinitions.brickOfC4;
    delete c4.icon;
    worldData.itemDefinitions = { brickOfC4: c4 };
    for (const collection of [
        "soundEffectDefinitions", "musicDefinitions",
        "viewportOverlayDefinitions", "spriteDefinitions", "imageDefinitions",
        "portraitDefinitions", "textureDefinitions",
        "backgroundDefinitions", "weaponDefinitions", "armorDefinitions",
        "ringDefinitions",
    ]) {
        worldData[collection] = {};
    }
    const packageBlob = await TardQuestWorldPackage.create(worldData);
    const packageBytes = Buffer.from(await packageBlob.arrayBuffer());
    const server = http.createServer(async (request, response) => {
        const pathname = new URL(request.url, "http://localhost").pathname;
        if (pathname === "/worlds/item-targeting.tqworld") {
            response.setHeader("Content-Type", "application/zip");
            response.end(packageBytes);
            return;
        }
        const filename = path.resolve(root, `.${pathname}`);
        if (! filename.startsWith(root + path.sep)) {
            response.writeHead(403).end();
            return;
        }
        try {
            const types = { ".js": "text/javascript", ".css": "text/css",
                ".html": "text/html", ".woff": "font/woff" };
            response.setHeader("Content-Type",
                types[path.extname(filename)] ?? "application/octet-stream");
            response.end(await fs.readFile(filename));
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
    context.diagnostic(`${useFirefox ? "Firefox" : "Chromium"} ${browser.version()}`);
    context.after(() => browser.close());
    const page = await browser.newPage();
    await page.goto(
        `http://127.0.0.1:${server.address().port}/game.html?world=` +
        encodeURIComponent("worlds/item-targeting.tqworld")
    );
    await page.waitForFunction(() =>
        typeof window.TardQuestStandaloneRuntime?.start === "function");
    await page.locator("#startGameBtn").click();
    await page.waitForFunction(expectedName =>
        window.TardQuestWorldRuntime?.world?.name === expectedName,
        worldData.name
    );

    const result = await page.evaluate(async () => {
        const enemy = MapEntityBuilder("testEnemy");
        const target = PartyMemberDefinitionRepository.create({
            id: "testTarget",
            name: "Test Target",
            baseStats: { maxHp: 30 },
            portrait: { name: "", tint: "#ff0000" },
        });
        enemy.addPartyMember(target);
        BattleSystem.isActive = true;
        BattleSystem.playerEntity = playerEntity;
        BattleSystem.enemyEntity = enemy;
        BattleSystem.playerPartyMemberIndex = 0;
        BattleSystem.battleRestrictions = [];
        BattleSystem.queuedMoves = [];
        const originalOnQueue = BattleSystem.onQueueMove;
        BattleSystem.onQueueMove = null;
        GameControl.initializeEnemyPartySection(enemy);

        InventorySidebar.open("items");
        document.querySelector(
            '#inventory [name="items"] [data-id="brickOfC4"]'
        ).click();
        const picker = {
            active: document.getElementById("enemyParty")
                .classList.contains("active"),
            eligible: [...document.querySelectorAll(
                "#enemyParty [data-party-member-id]"
            )].filter(element => ! element.hidden).length,
        };
        const targetButton = document.querySelector(
            "#enemyParty [data-party-member-id]"
        );
        picker.hasSelectionHandler = typeof targetButton.onclick === "function";
        await targetButton.onclick();
        const move = BattleSystem.queuedMoves[0];
        const before = playerEntity.inventory.contents.items.brickOfC4;
        const originalPrimary = InventoryDefinitionRepository
            .primaryUseDispatcher;
        const originalAfter = InventoryDefinitionRepository.afterUseDispatcher;
        const originalResolve = BattleSystem.resolveResponse;
        const originalNext = BattleSystem.onUseItemEnd;
        let advanced = 0;
        InventoryDefinitionRepository.primaryUseDispatcher = () => ({
            value: true,
        });
        InventoryDefinitionRepository.afterUseDispatcher = null;
        BattleSystem.resolveResponse = async () => true;
        BattleSystem.onUseItemEnd = () => { ++advanced; };
        const successful = await BattleSystem.performUseItem(
            move.actor, move.itemId, move.target);
        InventoryDefinitionRepository.primaryUseDispatcher = originalPrimary;
        InventoryDefinitionRepository.afterUseDispatcher = originalAfter;
        BattleSystem.resolveResponse = originalResolve;
        BattleSystem.onUseItemEnd = originalNext;
        BattleSystem.onQueueMove = originalOnQueue;
        return {
            picker,
            move: {
                type: move.type,
                itemId: move.itemId,
                targetName: move.target.name,
            },
            successful,
            consumed: before -
                playerEntity.inventory.contents.items.brickOfC4,
            advanced,
        };
    });

    assert.deepEqual(result, {
        picker: { active: true, eligible: 1, hasSelectionHandler: true },
        move: {
            type: "use item",
            itemId: "brickOfC4",
            targetName: "Test Target",
        },
        successful: true,
        consumed: 1,
        advanced: 1,
    });
    const iconIsolation = await page.evaluate(() => {
        const make = src => InventorySidebar.createButton(
            "items",
            "brickOfC4",
            { name: "Same ID", description: "", icon: { src } },
            1
        );
        const first = make("world-a.png");
        const second = make("world-b.png");
        return {
            first: first.querySelector(".icon").style.backgroundImage,
            second: second.querySelector(".icon").style.backgroundImage,
            className: first.className,
        };
    });
    assert.notEqual(iconIsolation.first, iconIsolation.second);
    assert.equal(iconIsolation.className, "inventory-entry");

    const editorPage = await browser.newPage();
    await editorPage.goto(
        `http://127.0.0.1:${server.address().port}/editor.html`
    );
    await editorPage.waitForFunction(() => Editor.world?.maps.length > 0);
    await editorPage.locator('label[for="tabDefinitions"]').click();
    await editorPage.locator('[data-definition-group-button="inventory"]')
        .click();
    await editorPage.locator('#inventoryDefinitionTypes label.editor-choice')
        .filter({
            has: editorPage
                .locator('input[name="definition-type"][value="item"]'),
        }).click();
    const preservedPolicy = await editorPage.evaluate(() => {
        if (! World.getItemDefinition("brickOfC4")) {
            World.setItemDefinition({
                id: "brickOfC4",
                name: "Brick of C4",
                description: "Explosive",
                usePolicy: {
                    contexts: ["exploration", "battle"],
                    actor: { role: "partyMember", living: true,
                        canUseItems: true },
                    target: { kind: "member", allegiance: "enemy",
                        allowSelf: true, living: true, wounded: false,
                        required: false },
                    consumption: "onSuccess",
                    effectMode: "scripted",
                },
            });
            Editor.updateDefinitionList();
        }
        Editor.selectDefinition("brickOfC4");
        const allegianceBefore = document.getElementById(
            "itemUseAllegiance"
        ).value;
        const descriptionLabel = [...document.querySelectorAll(
            "#definitionEditor label"
        )].find(label => label.textContent.trim() === "Description");
        const description = document.getElementById(descriptionLabel.htmlFor);
        description.value = "Edited without changing targeting.";
        description.dispatchEvent(new Event("change"));
        const policy = World.getItemDefinition("brickOfC4").usePolicy;
        return {
            allegianceBefore,
            allegianceAfter: policy.target.allegiance,
            targetKind: policy.target.kind,
            required: policy.target.required,
        };
    });
    assert.deepEqual(preservedPolicy, {
        allegianceBefore: "enemy",
        allegianceAfter: "enemy",
        targetKind: "member",
        required: false,
    });
});
