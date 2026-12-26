"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
let firefox;
try { ({ firefox } = require("playwright")); } catch {}

test("Firefox: compact Party Member stats and voice sliders", {
    timeout: 120000,
    skip: ! firefox && "Install Playwright to run browser checks.",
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
            response.setHeader("Content-Type", {
                ".js": "text/javascript", ".css": "text/css",
                ".html": "text/html", ".png": "image/png",
            }[path.extname(filename)] ?? "application/octet-stream");
            response.end(await fs.readFile(filename));
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    context.after(() => {
        server.closeAllConnections();
        return new Promise(resolve => server.close(resolve));
    });
    const browser = await firefox.launch({ headless: true });
    context.after(() => browser.close());
    context.diagnostic(`Firefox ${browser.version()}`);
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/editor.html`);
    await page.waitForFunction(() => Editor.informationArchitecture.initialized &&
        document.getElementById("spatialResources"));
    await page.evaluate(() => {
        Editor.openEditorDestination("tabDefinitions");
        Editor.selectDefinitionType("partyMember");
        window.controlMemberId = Editor.createNewDefinition("partyMember").id;
        window.voiceCalls = [];
        SpeechSynthesizer.preview = (text, voice) => window.voiceCalls.push([text, structuredClone(voice)]);
        SpeechSynthesizer.stop = () => window.voiceCalls.push(["stop"]);
        Editor.markWorldSaved();
    });
    const voice = page.locator(".party-member-voice");
    const stats = page.locator(".party-member-base-stats");
    const slider = name => page.locator(`#partyMemberVoice${name}`);
    const output = name => page.locator(`#partyMemberVoice${name}Value`);
    const configuration = () => page.evaluate(() => structuredClone(
        World.getPartyMemberDefinition(window.controlMemberId).voice));
    const specifications = [
        ["Pitch", 0, 255, 48, "High", "Low"],
        ["Speed", 1, 255, 45, "Fast", "Slow"],
        ["Mouth", 0, 255, 163, "Small", "Large"],
        ["Throat", 0, 255, 160, "Wide", "Narrow"],
    ];

    await context.test("voice sliders have exact defaults, ranges, labels, and endpoints", async () => {
        for (const [name, min, max, value, left, right] of specifications) {
            const input = voice.getByRole("slider", { name, exact: true });
            assert.equal(await input.getAttribute("id"), `partyMemberVoice${name}`);
            assert.equal(await input.getAttribute("type"), "range");
            assert.equal(await input.getAttribute("min"), String(min));
            assert.equal(await input.getAttribute("max"), String(max));
            assert.equal(await input.getAttribute("step"), "1");
            assert.equal(await input.inputValue(), String(value));
            assert.equal(await output(name).innerText(), String(value));
            assert.equal(await output(name).getAttribute("for"), `partyMemberVoice${name}`);
            assert.deepEqual(await input.locator("xpath=..").locator(".party-member-voice-scale span")
                .allTextContents(), [left, right]);
            const description = await input.getAttribute("aria-describedby");
            assert.equal(await page.locator(`#${description}`).textContent(), `${min} is ${left}; ${max} is ${right}.`);
            assert.equal(await input.evaluate(field => field.labels.length), 1);
        }
        assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), false);
        assert.deepEqual(await page.evaluate(() => window.voiceCalls), []);
    });

    await context.test("input updates the value immediately; commit saves without rebuilding", async () => {
        const before = await page.evaluate(() => {
            window.retainedVoiceSlider = document.getElementById("partyMemberVoicePitch");
            window.retainedDefinitionEditor = document.querySelector("#definitionEditor .bastard-code-editor");
            return Editor.getWorldSignature();
        });
        await slider("Pitch").focus();
        await slider("Pitch").evaluate(input => {
            input.value = "137";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        assert.equal(await output("Pitch").innerText(), "137");
        assert.equal((await configuration()).pitch, 48);
        assert.equal(await page.evaluate(() => Editor.getWorldSignature()), before);
        // Preview can read a currently dragged value before its change commit.
        await page.evaluate(() => document.getElementById("previewPartyMemberVoice").click());
        assert.equal(await page.evaluate(() => window.voiceCalls[0][1].pitch), 137);
        assert.equal((await configuration()).pitch, 48);
        await slider("Pitch").dispatchEvent("change");
        assert.equal((await configuration()).pitch, 137);
        assert.equal(await page.evaluate(() => Editor.hasUnsavedWorldChanges()), true);
        assert.equal(await slider("Pitch").evaluate(input => input === window.retainedVoiceSlider &&
            input === document.activeElement), true);
        assert.equal(await page.evaluate(() => document.querySelector("#definitionEditor .bastard-code-editor") ===
            window.retainedDefinitionEditor), true);
        assert.equal(await page.evaluate(() => window.voiceCalls.length), 1);
    });

    await context.test("native keyboard controls save exact integers and retain focus", async () => {
        for (const [name, min, max] of specifications) {
            await slider(name).focus();
            await page.keyboard.press("Home");
            assert.equal(await slider(name).inputValue(), String(min));
            assert.equal(await output(name).innerText(), String(min));
            assert.equal((await configuration())[name.toLowerCase()], min);
            await page.keyboard.press("End");
            assert.equal(await slider(name).inputValue(), String(max));
            assert.equal((await configuration())[name.toLowerCase()], max);
            await page.keyboard.press("ArrowLeft");
            assert.equal(await slider(name).inputValue(), String(max - 1));
            await page.keyboard.press("ArrowRight");
            assert.equal(await slider(name).inputValue(), String(max));
            assert.equal(await slider(name).evaluate(input => input === document.activeElement), true);
        }
        assert.equal(await page.evaluate(() => window.voiceCalls.length), 1);
    });

    await context.test("pointer dragging keeps the same slider and preview uses its final configuration", async () => {
        const input = slider("Mouth");
        await input.scrollIntoViewIfNeeded();
        await input.evaluate(node => { window.draggedVoiceSlider = node; });
        const box = await input.boundingBox();
        await page.mouse.move(box.x + box.width - 8, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 8 });
        assert.equal(await input.evaluate(node => node === window.draggedVoiceSlider), true);
        const live = Number(await input.inputValue());
        assert.ok(live > 0 && live < 255);
        assert.equal(await output("Mouth").innerText(), String(live));
        await page.mouse.up();
        assert.equal((await configuration()).mouth, live);
        assert.equal(await input.evaluate(node => node === window.draggedVoiceSlider &&
            node === document.activeElement), true);
        await page.locator("#partyMemberVoicePreviewText").fill("Phase E voice preview");
        await voice.getByRole("button", { name: "Preview Voice", exact: true }).click();
        assert.deepEqual(await page.evaluate(() => window.voiceCalls.at(-1)), ["Phase E voice preview", await configuration()]);
        await voice.getByRole("button", { name: "Stop", exact: true }).click();
        assert.deepEqual(await page.evaluate(() => window.voiceCalls.at(-1)), ["stop"]);
        assert.equal(await page.evaluate(() => JSON.stringify(World.toData()).includes("Phase E voice preview")), false);
    });

    await context.test("Base Stats retain existing integer minima, no artificial maxima, and large values", async () => {
        assert.equal(await stats.getByRole("spinbutton").count(), 8);
        for (const name of ["Level", "Max HP", "Defense", "Strength", "Persuasion", "Endurance", "Speed", "Luck"]) {
            const input = stats.getByRole("spinbutton", { name, exact: true });
            assert.equal(await input.getAttribute("min"), ["Level", "Max HP"].includes(name) ? "1" : "0");
            assert.equal(await input.getAttribute("step"), "1");
            assert.equal(await input.getAttribute("max"), null);
            await input.fill("9999");
            await input.press("Tab");
            assert.equal(await input.inputValue(), "9999");
        }
        const luck = stats.getByRole("spinbutton", { name: "Luck", exact: true });
        const lastVoice = await configuration();
        await luck.fill("1000000");
        await luck.press("Tab");
        assert.equal(await page.evaluate(() => World.getPartyMemberDefinition(window.controlMemberId).baseStats.luck), 1000000);
        assert.deepEqual(await configuration(), lastVoice);
        for (const invalid of ["-1", "0.5"]) {
            await luck.fill(invalid);
            assert.equal(await luck.evaluate(input => input.checkValidity()), false);
            await luck.evaluate(input => input.reportValidity());
            assert.equal(await stats.evaluate(panel => panel.scrollWidth <= panel.clientWidth), true);
            await luck.press("Tab");
            assert.equal(await luck.inputValue(), "1000000");
        }
    });

    await context.test("round-trip and owner switches preserve voices without leaking UI state", async () => {
        const saved = await configuration();
        const data = await page.evaluate(async () => {
            const blob = await TardQuestWorldPackage.create(World.toData(), {
                assetStore: Editor.worldFileEditing.assetStore,
            });
            const opened = await TardQuestWorldPackage.open(blob);
            const data = opened.worldData;
            opened.assetStore.close();
            return data;
        });
        const id = await page.evaluate(() => window.controlMemberId);
        assert.deepEqual(data.partyMemberDefinitions[id].voice, saved);
        assert.equal(data.partyMemberDefinitions[id].baseStats.luck, 1000000);
        await page.evaluate(() => Editor.createNewDefinition("partyMember"));
        assert.deepEqual(await voice.getByRole("slider").evaluateAll(inputs => inputs.map(input => Number(input.value))),
            [48, 45, 163, 160]);
        await page.evaluate(() => Editor.selectDefinition(window.controlMemberId));
        assert.deepEqual(await configuration(), saved);
        assert.deepEqual(await voice.getByRole("slider").evaluateAll(inputs => inputs.map(input => Number(input.value))),
            [saved.pitch, saved.speed, saved.mouth, saved.throat]);
    });

    await context.test("labels align and controls fit desktop, laptop, and narrow inspector widths", async () => {
        for (const size of [{ width: 1440, height: 1000 }, { width: 1024, height: 768 }]) {
            await page.setViewportSize(size);
            for (const [name, panel] of [["voice", voice], ["stats", stats]]) {
                assert.equal(await panel.evaluate(node => node.scrollWidth <= node.clientWidth), true, name);
                await panel.evaluate(node => node.scrollIntoView({ block: "center" }));
                await panel.screenshot({ path: `/tmp/phase-e-${name}-${size.width}.png` });
            }
            const geometry = await stats.getByRole("spinbutton").evaluateAll(inputs => inputs.map(input => ({
                x: input.getBoundingClientRect().x,
                width: input.getBoundingClientRect().width,
                label: input.labels.length,
            })));
            assert.ok(geometry.every(field => field.label === 1 && field.width >= 65 && field.width <= 125));
            assert.ok(geometry.every(field => Math.abs(field.width - geometry[0].width) < 1 &&
                Math.abs(field.x - geometry[0].x) < 1));
            assert.ok((await slider("Pitch").boundingBox()).width >= 100);
            assert.ok((await slider("Pitch").boundingBox()).width <= 330);
        }
        await page.locator("#definitionEditor").evaluate(panel => { panel.style.width = "19rem"; });
        for (const panel of [voice, stats]) {
            assert.equal(await panel.evaluate(node => node.scrollWidth <= node.clientWidth), true);
        }
        assert.ok((await slider("Pitch").boundingBox()).width >= 100);
        await voice.evaluate(node => node.scrollIntoView({ block: "center" }));
        await voice.screenshot({ path: "/tmp/phase-e-voice-narrow.png" });
    });
    assert.deepEqual(errors, []);
});
