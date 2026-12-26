"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const BAStardMenuAdapter = require(
    "../../../scripts/engine/Scripting/BAStardMenuAdapter.js"
);

const flush = () => new Promise(resolve => setImmediate(resolve));

test("trade-with syntax suspends with configurable pricing rates", async () => {
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("merchant", {
        kind: "entity", mapId: "market", entityId: "merchant",
    });
    const player = runtime.createScope("player", {
        kind: "entity", mapId: "market", entityId: "player",
    });
    const calls = [];
    let finish;
    const commerce = { open(...args) {
        calls.push(args);
        const completion = new Promise(resolve => {
            finish = resolve;
        });
        completion.cancel = () => finish("cancelled");
        return completion;
    } };
    const source = "call trade with @player selling at 125 percent " +
        "and buying at 40 percent into outcome";
    const result = runtime.run(BAStard.compile({ handlers: { touch: source } }),
        "touch", {
            owner,
            mapId: "market",
            entities: { player },
            helperContext: { commerce },
        });
    assert.equal(result.suspended, true);
    assert.deepEqual(calls[0].slice(0, 4), [owner, player, 125, 40]);
    finish("completed");
    await result.completion;
    assert.equal(runtime.get(owner, "outcome"), "completed");
});

test("trade-with defaults to full sell and half buy prices", () => {
    const program = BAStard.compile({ handlers: {
        touch: "trade with @player",
    } });
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("merchant", {
        kind: "entity", mapId: "market", entityId: "merchant",
    });
    const player = runtime.createScope("player", {
        kind: "entity", mapId: "market", entityId: "player",
    });
    const calls = [];
    const commerce = { open(...args) {
        calls.push(args);
        return Promise.resolve("completed");
    } };
    runtime.run(program, "touch", { owner, mapId: "market",
        entities: { player }, helperContext: { commerce } });
    assert.deepEqual(calls[0].slice(0, 4), [owner, player, 100, 50]);
    assert.equal(calls[0][4], false);
});

test("trade-with accepts a pure merchant pricing function", async () => {
    const functions = `
        function merchantPrice action category definitionId
            basePrice listedPrice customer
            if definitionId is "smallHeal" then
                return 12
            end
            return listedPrice
        end
    `;
    const program = BAStard.compile({ functions, handlers: {
        touch: "trade with @player using prices from merchantPrice",
    } });
    const runtime = new BAStard.Runtime();
    const owner = runtime.createScope("merchant", {
        kind: "entity", mapId: "market", entityId: "merchant",
    });
    const player = runtime.createScope("player", {
        kind: "entity", mapId: "market", entityId: "player",
    });
    let call;
    const result = runtime.run(program, "touch", {
        owner,
        mapId: "market",
        entities: { player },
        helperContext: { commerce: { open(...args) {
            call = args;
            return Promise.resolve("completed");
        } } },
    });
    assert.equal(call[4], "merchantPrice");
    const price = runtime.evaluateFunction(program, call[4], [
        "buy", "items", "smallHeal", 10, 10, player,
    ], { owner, mapId: "market", entities: { player } });
    assert.equal(price.value, 12);
    await result.completion;
});

test("trade pricing functions have a fixed pure contract", () => {
    assert.throws(() => BAStard.compile({
        functions: "function bad price return price end",
        handlers: {
            touch: "trade with @player using prices from bad",
        },
    }), error => error.code === "PRICING_PARAMETERS");
    assert.throws(() => BAStard.compile({
        functions: `
            function bad action category definitionId
                basePrice listedPrice customer
                set rememberedPrice to listedPrice
                return listedPrice
            end
        `,
        handlers: {
            touch: "trade with @player using prices from bad",
        },
    }), error => error.code === "IMPURE_PRICING");
    assert.throws(() => BAStard.compile({ handlers: {
        touch: "trade with @player using prices from missing",
    } }), error => error.code === "UNKNOWN_FUNCTION");
});

test("trade-with is limited to interaction handlers", () => {
    assert.throws(() => BAStard.compile({ handlers: {
        battlePlan: "trade with @player",
    } }), error => error.code === "HELPER_CONTEXT");
    assert.throws(() => BAStard.compile({ handlers: {
        touch: "trade @player",
    } }), BAStard.ScriptError);
});

class FakeMenu {
    stack = [];

    open(definition, data, onClose) {
        this.stack.push({ definition, data, onClose });
    }

    render() {}

    isOpenInBreadcrumbs(id) {
        return this.stack.some(frame => frame.definition.id === id);
    }

    getCurrentMenuId() {
        return this.stack.at(-1)?.definition.id ?? null;
    }

    closeThrough(id) {
        while (this.stack.length) {
            const frame = this.stack.pop();
            frame.onClose?.(frame.data);
            if (frame.definition.id === id) {
                break;
            }
        }
    }

    closeAll() {
        if (this.stack[0]) {
            this.closeThrough(this.stack[0].definition.id);
        }
    }

    handleInput() {}
}

test("generated menus list wares and route atomic transactions", async () => {
    const activeMenu = new FakeMenu();
    const adapter = new BAStardMenuAdapter(activeMenu);
    adapter.setActive(true);
    const trades = [];
    const quantityRequests = [];
    const inventory = {
        entries(reference) {
            return reference === "merchant"
                ? [{ category: "items", id: "potion", quantity: 2,
                    name: "Potion", price: 8 }]
                : [{ category: "weapons", id: "sword", quantity: 1,
                    name: "Sword", price: 30 }];
        },
        trade(...args) {
            trades.push(args);
            return true;
        },
    };
    const completion = adapter.openTrade({
        inventory,
        owner: "merchant",
        counterparty: "player",
        sellingRate: 125,
        buyingRate: 40,
        requestQuantity: message => {
            quantityRequests.push(message);
            return Promise.resolve(quantityRequests.length === 1 ? "2" : "1");
        },
        transactionContext: { origin: { event: "touch" } },
    }, { entity: { name: "Merchant" } });
    const root = activeMenu.stack[0].definition;
    root.options[0].select({}, activeMenu);
    let categoryMenu = activeMenu.stack.at(-1).definition;
    let categoryOptions = categoryMenu.getOptions();
    assert.deepEqual(categoryOptions.slice(0, -1).map(option => option.id), [
        "items",
    ]);
    assert.equal(categoryOptions[0].trailText, "2");
    categoryOptions[0].select({}, activeMenu);
    let stockMenu = activeMenu.stack.at(-1).definition;
    let options = stockMenu.getOptions();
    assert.equal(options[0].displayText, "Potion");
    assert.equal(options[0].trailText, "10 BTC each");
    options[0].select();
    await flush();
    assert.deepEqual(trades[0].slice(0, 7), [
        "sell", "merchant", "player", "items", "potion", 2, 20,
    ]);
    activeMenu.closeThrough(categoryMenu.id);
    root.options[1].select({}, activeMenu);
    categoryMenu = activeMenu.stack.at(-1).definition;
    categoryOptions = categoryMenu.getOptions();
    assert.deepEqual(categoryOptions.slice(0, -1).map(option => option.id), [
        "weapons",
    ]);
    categoryOptions[0].select({}, activeMenu);
    stockMenu = activeMenu.stack.at(-1).definition;
    options = stockMenu.getOptions();
    assert.equal(options[0].trailText, "12 BTC each");
    options[0].select();
    await flush();
    assert.deepEqual(trades[1].slice(0, 7), [
        "buy", "merchant", "player", "weapons", "sword", 1, 12,
    ]);
    assert.match(quantityRequests[0], /1-2/);
    activeMenu.closeThrough(root.id);
    assert.equal(await completion, "completed");
});

test("generated menus apply callbacks and omit false or invalid prices", () => {
    const activeMenu = new FakeMenu();
    const adapter = new BAStardMenuAdapter(activeMenu);
    adapter.setActive(true);
    const errors = [];
    const inventory = {
        entries: () => [
            { category: "items", id: "potion", quantity: 2,
                name: "Potion", price: 8 },
            { category: "items", id: "hidden", quantity: 1,
                name: "Hidden", price: 9 },
            { category: "items", id: "broken", quantity: 1,
                name: "Broken", price: 10 },
        ],
        trade: () => true,
    };
    adapter.openTrade({
        inventory,
        owner: "merchant",
        counterparty: "player",
        sellingRate: 125,
        buyingRate: 50,
        price: details => {
            assert.equal(details.customer, "player");
            assert.equal(details.action, "buy");
            if (details.definitionId === "hidden") {
                return false;
            }
            if (details.definitionId === "broken") {
                return 1.5;
            }
            assert.equal(details.basePrice, 8);
            assert.equal(details.listedPrice, 10);
            return 11;
        },
        onPriceError: error => errors.push(error),
    });
    activeMenu.stack[0].definition.options[0].select({}, activeMenu);
    const categoryMenu = activeMenu.stack.at(-1).definition;
    categoryMenu.getOptions()[0].select({}, activeMenu);
    const options = activeMenu.stack.at(-1).definition.getOptions();
    assert.deepEqual(options.map(option => option.displayText), [
        "Potion", "Back",
    ]);
    assert.equal(options[0].trailText, "11 BTC each");
    assert.ok(errors.some(error => error.code === "PRICING_RESULT"));
});

test("trade quantities reject malformed, excessive, and cancelled input",
async () => {
    const activeMenu = new FakeMenu();
    const adapter = new BAStardMenuAdapter(activeMenu);
    adapter.setActive(true);
    const answers = [" 2", "4", false, "3"];
    const trades = [];
    const inventory = {
        entries: () => [{ category: "items", id: "potion", quantity: 3,
            name: "Potion", price: 8 }],
        trade: (...args) => {
            trades.push(args);
            return true;
        },
    };
    adapter.openTrade({
        inventory,
        owner: "merchant",
        counterparty: "player",
        sellingRate: 100,
        buyingRate: 50,
        requestQuantity: () => Promise.resolve(answers.shift()),
    });
    activeMenu.stack[0].definition.options[0].select({}, activeMenu);
    const categoryMenu = activeMenu.stack.at(-1).definition;
    categoryMenu.getOptions()[0].select({}, activeMenu);
    const stockMenu = activeMenu.stack.at(-1).definition;

    for (let i = 0; i < 4; i++) {
        stockMenu.getOptions()[0].select();
        await flush();
    }

    assert.equal(trades.length, 1);
    assert.deepEqual(trades[0].slice(0, 7), [
        "sell", "merchant", "player", "items", "potion", 3, 24,
    ]);
});

test("cancelling generated commerce closes its pages and settles", async () => {
    const activeMenu = new FakeMenu();
    const adapter = new BAStardMenuAdapter(activeMenu);
    adapter.setActive(true);
    const completion = adapter.openTrade({
        inventory: { entries: () => [], trade: () => false },
        owner: "merchant",
        counterparty: "player",
        sellingRate: 100,
        buyingRate: 50,
    });
    completion.cancel();
    await flush();
    assert.equal(await completion, "cancelled");
    assert.equal(activeMenu.stack.length, 0);
});
