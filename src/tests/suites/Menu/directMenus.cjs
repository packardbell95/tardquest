"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
let chromium;
try {
    ({ chromium } = require("playwright"));
} catch {
    const runtimeModules = process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES;
    if (runtimeModules) {
        ({ chromium } = require(path.join(runtimeModules, "playwright")));
    }
}

test("direct menus, breadcrumbs, and portraits", { skip: !chromium }, async () => {
    const browser = await chromium.launch({
        executablePath: process.env.BASTARD_BROWSER_EXECUTABLE,
        args: ["--no-sandbox"],
    });
    try {
        const page = await browser.newPage();
        await page.setContent('<div id="menu"></div>');
        await page.addScriptTag({ content: fs.readFileSync(path.resolve(
            __dirname, "../../../scripts/Menu.js"), "utf8") });
        const result = await page.evaluate(async () => {
            const checks = [];
            function check(condition) {
                if (!condition) { throw new Error(`Check ${checks.length + 1}`); }
                checks.push(true);
            }
            const shown = [];
            let finish;
            let cancelled = false;
            const menu = new Menu(document.querySelector("#menu"));
            menu.setPortraitPresenter({
                show: name => shown.push(name), hide: () => shown.push(null),
                play: () => {
                    const playback = new Promise(resolve => { finish = resolve; });
                    playback.cancel = () => { cancelled = true; finish("cancelled"); };
                    return playback;
                },
            });
            const leader = { name: "Merchant", portrait: { name: "idle" } };
            menu.open({ text: "<b>Welcome</b>", options: [
                { id: "buy", displayText: "Buy", description: "<b>Browse</b>" },
                { id: "leave", displayText: "Leave" },
            ] }, { leader });
            check(menu.getFullTitle() === "Merchant");
            check(shown.at(-1) === "idle");
            check(!document.querySelector(".landing b"));
            check(document.querySelector(".selectionDescription").textContent ===
                "<b>Browse</b>");
            menu.setSelection(1);
            menu.open({ title: "Buy", portrait: null, options: [] });
            check(menu.getFullTitle() === "Merchant > Buy");
            check(menu.getMenuData().leader === leader);
            check(shown.at(-1) === null);
            menu.close();
            check(shown.at(-1) === "idle");
            check(document.querySelector(".selected").dataset.optionId === "leave");
            menu.open({ options: [] });
            check(menu.getFullTitle() === "Merchant");
            menu.close();
            menu.close();
            check(shown.at(-1) === null);
            menu.open({ options: [] }, { leader });
            check(shown.at(-1) === "idle");
            const animation = menu.playPortrait("pet");
            finish("completed");
            check(await animation === "completed");
            check(shown.at(-1) === "idle");
            const replaced = menu.playPortrait("pet");
            const replacement = menu.playPortrait("pet");
            check(await replaced === "replaced");
            finish("completed");
            check(await replacement === "completed");
            const interrupted = menu.playPortrait("pet");
            menu.open({ title: "Other", portrait: "other", options: [] });
            check(cancelled);
            check(await interrupted === "cancelled");
            check(shown.at(-1) === "other");
            menu.closeAll();
            check(!menu.isOpen());
            return checks.length;
        });
        assert.equal(result, 20);
        await page.evaluate(() => {
            window.test = (name, callback) => callback();
            window.Assert = {
                equals: (expected, actual) => {
                    if (expected !== actual) { throw new Error("Legacy title"); }
                },
                isNull: value => {
                    if (value !== null) { throw new Error("Legacy null title"); }
                },
            };
        });
        await page.addScriptTag({ content: fs.readFileSync(path.join(
            __dirname, "allTests.js"), "utf8") });
        await page.evaluate(() => Menu_allTests());
    } finally {
        await browser.close();
    }
});


test("one-shot portraits finish on frames and cancel on replacement", async () => {
    const vm = require("node:vm");
    const source = fs.readFileSync(path.resolve(__dirname,
        "../../../scripts/Portrait.js"), "utf8");
    const context = vm.createContext({ console });
    vm.runInContext(source + ";globalThis.portrait = Portrait;", context);
    const portrait = context.portrait;
    portrait._show = () => true;
    portrait.getFrameCount = () => 2;
    portrait.animationDefinition = { playbackMode: "repeat" };
    portrait.animationRequestId = null;
    portrait.frame = 0;
    portrait.running = true;
    const playback = portrait.playOnce("pet");
    assert.equal(portrait.advanceFrame(100), "advanced");
    assert.equal(portrait.advanceFrame(200), "finished");
    assert.equal(await playback, "completed");
    const cancelled = portrait.playOnce("pet");
    cancelled.cancel();
    assert.equal(await cancelled, "cancelled");
    portrait._show = () => false;
    assert.equal(await portrait.playOnce("missing"), "failed");
});

test("persistent portraits are idempotent while one-shot playback restarts", () => {
    const vm = require("node:vm");
    const source = fs.readFileSync(path.resolve(__dirname,
        "../../../scripts/Portrait.js"), "utf8");
    const context = vm.createContext({ console });
    vm.runInContext(source + ";globalThis.portrait = Portrait;", context);
    const portrait = context.portrait;
    const classes = new Set(["hidden"]);
    portrait.$canvas = {};
    portrait.$container = { classList: {
        contains: name => classes.has(name),
        add: name => classes.add(name),
        remove: name => classes.delete(name),
    } };
    portrait.$header = { textContent: "" };
    portrait.images.inventory = {};
    let starts = 0;
    portrait.startAnimation = (name, options) => {
        starts++;
        portrait.animationName = name;
        portrait.frame = 0;
        portrait.tint = options.tint;
        portrait.flipped = options.flipped;
        return true;
    };

    assert.equal(portrait.show("inventory", { text: "Inventory" }), true);
    portrait.animationName = "inventory_open";
    portrait.frame = 4;
    const requestMarker = {};
    portrait.animationRequestId = requestMarker;
    assert.equal(portrait.show("inventory", {
        text: "Inventory > Equipment",
    }), true);
    assert.equal(starts, 1);
    assert.equal(portrait.animationName, "inventory_open");
    assert.equal(portrait.frame, 4);
    assert.equal(portrait.animationRequestId, requestMarker);
    assert.equal(portrait.$header.textContent, "Inventory > Equipment");

    portrait.show("inventory", { text: "Tinted", tint: "#fff" });
    assert.equal(starts, 2);
    portrait.show("inventory", {
        text: "Flipped", tint: "#fff", flipped: true,
    });
    assert.equal(starts, 3);

    portrait._show("inventory", { text: "Once" }, {
        forceRestart: true,
        persistent: false,
    });
    assert.equal(starts, 4);
    assert.equal(portrait.requestedAnimationName, null);
});
