"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const {getEditorBrowser,launchEditorBrowser}=require("../../helpers/editorBrowser.cjs");
const browserType=getEditorBrowser();

test("dialogue and choices through Menu in the editor preview", {
    skip: ! browserType && "Install Playwright to run browser checks.",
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
            response.setHeader("Content-Type", types[path.extname(filename)] ??
                "application/octet-stream");
            response.end(content);
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const browser = await launchEditorBrowser(browserType,context);
    context.after(async () => {
        await browser.close();
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.world?.maps.length > 0);
    await page.evaluate(() => {
        World.clear();
        const region = World.createRegion("Dialogue");
        const map = World.createMap(region.id, "Dialogue", 9, 9);
        World.setEntityDefinition({ id: "guard", name: "Guard", scripts: {
            events: { touch: { source: `dialog "Hello <b>traveller</b>"
                prompt "Where?"
                    option "North" description "Travel north."
                        set chosen to "north"
                    option "South" description "Travel south."
                        set chosen to "south" dialog "South it is"
                    cancel set chosen to false
                end print "Choice: {{ chosen }}"` } },
        } });
        Editor.definitionEditing.type = "partyMember";
        World.setPartyMemberDefinition({
            ...Editor.createDefinitionDefaults("guide", "Guide"),
        });
        const placement = map.addEntityPlacement("guard", 2, 4,
            { id: "guard_1" });
        map.addPartyMemberAssignment(placement.id, "guide");
        map.setEntrance(4, 4, 0);
        Editor.currentMapId = map.id;
        Editor.currentRegionId = region.id;
    });
    const navigation = page.waitForEvent("framenavigated", frame =>
        frame.url().includes("editorPreview=1"));
    await page.locator('label[for="tabTest"]').click();
    const frame = await navigation;
    await frame.waitForFunction(() =>
        window.TardQuestEditorPreviewRuntime && World.maps.length > 0);
    await frame.evaluate(() => {
        menu.closeAll();
        window.shownPortraits = [];
        menu.setPortraitPresenter({
            show: name => window.shownPortraits.push(name),
            hide: () => window.shownPortraits.push(null),
        });
        const guard = MAP.entities.find(entity => entity.placementId === "guard_1");
        guard.leader.portrait = { name: "idle" };
        window.dialogueInvocation = guard.onTouch(MAP, playerEntity);
    });
    await frame.waitForFunction(() => menu.getFullTitle() === "Guide");
    assert.equal(await frame.locator(".bastard-dialogue").count(), 0);
    assert.equal(await frame.locator("#menu .landing").textContent(),
        "Hello <b>traveller</b>");
    assert.equal(await frame.locator("#menu .landing b").count(), 0);
    assert.equal(await frame.evaluate(() => window.shownPortraits.at(-1)), "idle");
    const position = await frame.evaluate(() => ({ x: playerEntity.x, y: playerEntity.y }));
    await frame.evaluate(() => PlayerInput._handleInput("strafeLeft"));
    assert.deepEqual(await frame.evaluate(() => ({ x: playerEntity.x, y: playerEntity.y })), position);
    await frame.getByRole("button", { name: "Continue", exact: true }).click();
    await frame.waitForFunction(() =>
        document.querySelector("#menu .landing").textContent === "Where?");
    assert.equal(await frame.locator("#menu .selectionDescription").textContent(),
        "Travel north.");
    await frame.locator("#menu").press("ArrowDown");
    assert.equal(await frame.locator("#menu .selectionDescription").textContent(),
        "Travel south.");
    await frame.locator("#menu").press("Enter");
    await frame.waitForFunction(() =>
        document.querySelector("#menu .landing").textContent === "South it is");
    assert.equal(await frame.evaluate(() => menu.getFullTitle()), "Guide");
    await frame.locator('#menu [data-option-id="0"]').click();
    await frame.evaluate(async () => { await window.dialogueInvocation.completion; });
    assert.deepEqual(await frame.evaluate(() => window.dialogueInvocation.output),
        ["Choice: south"]);
    assert.equal(await frame.evaluate(() => menu.isOpen()), false);

    await frame.evaluate(() => {
        MAP.getEntityPlacement("guard_1").scripts = { events: { touch: {
            source: `menu "Profile" option "Name"
                input "Your exact name" into enteredName
                option "Leave" close menu end`
        } } };
        const guard = MAP.entities.find(entity => entity.placementId === "guard_1");
        guard.scriptProgram=World.getScriptProgram(guard.scriptOwner).program;
        window.inputMenuInvocation = guard.onTouch(MAP, playerEntity);
    });
    await frame.getByRole("button", { name: "Name", exact: true }).click();
    await frame.waitForFunction(() =>
        document.activeElement?.id === "playerTextInput"
    );
    assert.equal(await frame.locator("#menu").evaluate(
        element => element.classList.contains("blurred")
    ), true);
    await frame.locator("#playerTextInput").fill("  Exact Name  ");
    await frame.locator("#playerTextInput").press("Enter");
    await frame.waitForFunction(() =>
        scriptEventBridge.inspectEntity(MAP.id, "guard_1")
            .variables.enteredName === "  Exact Name  "
    );
    await frame.waitForFunction(() =>
        !document.querySelector("#menu").classList.contains("blurred")
    );
    assert.equal(await frame.locator("#menu").evaluate(
        element => element.classList.contains("blurred")
    ), false);
    await frame.waitForFunction(() =>
        document.activeElement?.getAttribute("aria-label") === "Name"
    );
    await frame.getByRole("button", { name: "Leave", exact: true }).click();
    await frame.evaluate(async () => {
        await window.inputMenuInvocation.completion;
    });
    await frame.waitForFunction(() => !GameControl.awaitingPlayerText);

    await frame.evaluate(() => {
        MAP.getEntityPlacement("guard_1").scripts = { events: { touch: { source:
            `menu "Root" portrait "idle" option "Ask"
                prompt "Confirm?" option "Yes" print "yes"
                    cancel print "cancelled" end
                option "Leave" close menu end`
        } } };
        const guard = MAP.entities.find(entity => entity.placementId === "guard_1");
        guard.scriptProgram=World.getScriptProgram(guard.scriptOwner).program;
        window.parentInvocation = guard.onTouch(MAP, playerEntity);
    });
    await frame.locator('#menu [data-option-id="0"]').click();
    await frame.waitForFunction(() =>
        document.querySelector("#menu .landing").textContent === "Confirm?");
    await frame.locator("#menu").press("Escape");
    await frame.waitForFunction(() => menu.getFullTitle() === "Root" &&
        document.querySelectorAll("#menu .option").length === 2);
    assert.deepEqual(await frame.evaluate(() => window.parentInvocation.output),
        ["cancelled"]);
    assert.equal(await frame.evaluate(() => window.shownPortraits.at(-1)), "idle");
    await frame.locator('#menu [data-option-id="0"]').click();
    await frame.waitForFunction(() =>
        document.querySelector("#menu .landing").textContent === "Confirm?");
    await frame.evaluate(()=>{window.parent.retiredDialogueCheck={menu,bridge:scriptEventBridge,invocation:window.parentInvocation};});
    await page.locator('label[for="tabWorld"]').click();
    await page.waitForFunction(()=>!Editor.testPreview.isActive&&document.getElementById("testPreviewFrame").getAttribute("src")==="about:blank");
    assert.equal(await page.evaluate(()=>window.retiredDialogueCheck.menu.isOpen()),false);
    assert.equal(await page.evaluate(()=>window.retiredDialogueCheck.invocation.cancelled),true);
    assert.equal(await page.evaluate(()=>window.retiredDialogueCheck.bridge.menus.inputLocked),false);
    assert.deepEqual(await page.evaluate(()=>window.retiredDialogueCheck.invocation.output),
        ["cancelled"]);
    await page.evaluate(()=>delete window.retiredDialogueCheck);
    assert.deepEqual(errors, []);
});
