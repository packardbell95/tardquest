"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const read = filename =>
    fs.readFileSync(path.join(root, filename), "utf8");
const html = read("game.html");

function setup({ canAttack = true, learnedMoves = ["blast"] } = {}) {
    const section = { id: "battleInput" };
    const buttons = ["attack", "moves", "persuade", "run"].map(name => ({
        name,
        disabled: true,
        dataset: {},
        classList: new Set(),
        getAttribute: () => name,
        setAttribute() { this.disabled = true; },
        removeAttribute() { this.disabled = false; },
        matches() { return ! this.disabled; },
        closest: () => section,
        click() { this.selected = true; },
    }));

    for (let i = 0; i < buttons.length; i++) {
        const button = buttons[i];
        button.classList.contains = button.classList.has;
        button.classList.remove = button.classList.delete;
        button.previousElementSibling = buttons[i - 1];
        button.nextElementSibling = buttons[i + 1];
    }

    const actor = {
        id: 1,
        isDead: () => false,
        getLearnedMoves: () => learnedMoves,
        getEffectiveTrait: name => name !== "canAttack" || canAttack,
    };

    const cursors = [];
    const activeButtons = () => buttons.filter(
        button => button.classList.has("ui-active")
    );
    const inventoryItems = { setAttribute() {}, removeAttribute() {} };
    const context = vm.createContext({
        console,
        performance,
        window: {},
        TITLE_SCREEN: { isActive: false },
        Modal: { isOpen: () => false },
        menu: { isOpen: () => false, isFocused: () => false },
        Portrait: { showPartyMember() {} },
        BattleQueueSidebar: { refresh() {} },
        playSFX() {},
        UiCursor: {
            add: button => cursors.push(button),
            remove: () => { cursors.length = 0; },
        },
        BattleSystem: {
            isActive: true,
            roundCommitted: false,
            playerEntity: { party: [actor] },
            getActivePlayerPartyMember: () => actor,
            attackRestricted: () => false,
            persuadeRestricted: () => false,
            runRestricted: () => false,
            battleRestrictions: [],
        },
        document: {
            querySelectorAll(selector) {
                return selector === ".ui-active" ? activeButtons() : buttons;
            },
            querySelector(selector) {
                switch (selector) {
                    case ".ui-active":
                        return activeButtons()[0];
                    case "#battleInput [name]:not(:disabled)":
                        return buttons.find(button => ! button.disabled);
                    case '#inventory [name="main"] > button.items':
                        return inventoryItems;
                    default:
                        throw new Error(`Unexpected selector: ${selector}`);
                }
            },
        },
    });

    for (const filename of [
        "scripts/game/GameControl.js",
        "scripts/PlayerInput.js",
        "scripts/TqGamepad.js",
    ]) {
        vm.runInContext(read(filename), context);
    }

    const controls = vm.runInContext("GameControl", context);
    const playerInput = vm.runInContext("PlayerInput", context);
    const gamepad = vm.runInContext("TqGamepad", context);
    controls.update = () => controls.updateCombatControls();
    controls.showPlayerPartySection = () => {};

    const start = html.indexOf("        BattleSystem.onCommandPhaseStart =");
    const end = html.indexOf("        BattleSystem.onQueueMove =", start);
    assert.ok(start >= 0 && end > start);
    vm.runInContext(html.slice(start, end), context);

    return {
        battle: context.BattleSystem,
        controls,
        playerInput,
        gamepad,
        buttons,
        active: () => activeButtons()[0]?.name,
        cursors,
    };
}

test("command phases activate the first enabled battle command", () => {
    const game = setup();
    game.controls.disableControls();
    game.battle.onCommandPhaseStart();

    assert.equal(game.controls.CursorUi.isActive, true);
    assert.equal(game.active(), "attack");
    assert.equal(game.cursors[0], game.buttons[0]);

    game.playerInput.down();
    assert.equal(game.active(), "moves");

    game.gamepad.routeDirection("up", 1);
    game.gamepad.routeDirection("up", 0);
    assert.equal(game.active(), "attack");

    game.playerInput.primary();
    assert.equal(game.buttons[0].selected, true);

    game.battle.onCommandPhaseEnd();
    assert.equal(game.controls.CursorUi.isActive, false);
    assert.equal(game.active(), undefined);
    assert.equal(game.cursors.length, 0);

    game.battle.onCommandPhaseStart();
    assert.equal(game.active(), "attack");
});

test("initial cursor and navigation skip disabled battle commands", () => {
    const restricted = setup({ canAttack: false });
    restricted.battle.onCommandPhaseStart();
    assert.equal(restricted.active(), "moves");

    const unlearned = setup({ learnedMoves: [] });
    unlearned.battle.onCommandPhaseStart();
    unlearned.playerInput.down();
    assert.equal(unlearned.active(), "persuade");
});

test("Moves retains its accessible name and uses the bundled GIF", () => {
    const button = html.match(/<button\s+name="moves"[^>]*><\/button>/);
    assert.ok(button);
    assert.match(button[0], /aria-label="Moves"/);
    const css = read("styles.css");
    const match = css.match(
        /button\[name="moves"\]\s*\{\s*background-image:\s*url\(([^)]+)\)/
    );
    assert.ok(match);
    const asset = fs.readFileSync(path.join(root, match[1]));
    assert.equal(asset.subarray(0, 3).toString(), "GIF");
    assert.ok(read("scripts/preloader-v2.js").includes(`"./${match[1]}"`));
});
