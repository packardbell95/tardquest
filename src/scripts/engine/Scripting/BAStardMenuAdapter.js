"use strict";

/** We present persistent script menus through the existing Menu controls. */
class BAStardMenuAdapter {
    #menu;
    #sessions = [];
    #sequence = 0;
    #active = false;
    #portraitRequest = null;

    constructor(menuInstance) {
        this.#menu = menuInstance;
    }

    setActive(active) {
        this.#active = Boolean(active);
        if (!this.#active) {
            this.closeAll();
        }
    }

    get inputLocked() {
        return this.#sessions.length > 0;
    }

    handleInput(action) {
        if (!this.inputLocked) {
            return false;
        }
        this.#menu.handleInput(action);
        return true;
    }

    playPortrait(name) {
        const ownsCurrentPage = this.#sessions.some(session =>
            session.id === this.#menu?.getCurrentMenuId()
        );
        if (!this.#active || !ownsCurrentPage) {
            return Promise.resolve("failed");
        }
        const completion = this.#menu.playPortrait(name);
        this.#portraitRequest = completion;
        completion.cancel = () => {
            if (this.#portraitRequest === completion) {
                this.#portraitRequest = null;
                this.#menu.cancelPortraitPlayback();
            }
        };
        const release = () => {
            if (this.#portraitRequest === completion) {
                this.#portraitRequest = null;
            }
        };
        completion.then(release, release);
        return completion;
    }

    open(definition, data = {}, onDismiss = () => {}) {
        const id = `bastard_menu_${++this.#sequence}`;
        const session = { id, definition, waiting: null, closed: false,
            closing: false };
        const settle = value => {
            const waiting = session.waiting;
            session.waiting = null;
            waiting?.resolve(value);
        };
        const close = () => {
            if (session.closed) {
                return;
            }
            session.closed = true;
            const actionPending = !session.waiting && !session.closing;
            settle(false);
            this.#sessions = this.#sessions.filter(entry => entry !== session);
            if (actionPending) {
                onDismiss();
            }
        };
        const presentation = {
            id,
            title: definition.title,
            text: () => session.definition.text,
            getOptions: () => session.definition.options.map((option, index) => ({
                id: `${index}`,
                displayText: option.label,
                description: option.description,
                select: () => settle(index),
            })),
        };
        if (Object.hasOwn(definition, "portrait")) {
            presentation.portrait = definition.portrait;
        }
        if (this.#active && this.#menu) {
            this.#sessions.push(session);
            this.#menu.open(presentation, data, close);
        } else {
            session.closing = true;
            close();
        }
        return {
            next: updatedDefinition => {
                session.definition = updatedDefinition;
                const completion = new Promise(resolve => {
                    session.waiting = { resolve };
                });
                completion.cancel = () => this.closeAll();
                if (session.closed) {
                    settle(false);
                } else {
                    this.#menu.render();
                }
                return completion;
            },
            close: () => {
                session.closing = true;
                if (this.#menu?.isOpenInBreadcrumbs(id)) {
                    this.#menu.closeThrough(id);
                }
                close();
            },
        };
    }

    openTrade(configuration, data = {}) {
        const inventory = configuration.inventory;
        const owner = configuration.owner;
        const counterparty = configuration.counterparty;
        if (! this.#active || ! this.#menu || ! inventory ||
            ! owner || ! counterparty) {
            return Promise.resolve("failed");
        }

        const id = `bastard_trade_${++this.#sequence}`;
        const state = { message: "" };
        let settled = false;
        let outcome = "completed";
        let resolveCompletion;
        const completion = new Promise(resolve => {
            resolveCompletion = resolve;
        });
        const session = { id, trade: true };
        const settle = value => {
            if (settled) {
                return;
            }
            settled = true;
            this.#sessions = this.#sessions.filter(entry => entry !== session);
            resolveCompletion(value);
        };
        const calculatedPrice = (entry, rate, mode) => {
            const listedPrice = Math.round(entry.price * rate / 100);
            if (! Number.isSafeInteger(listedPrice) || listedPrice < 0) {
                return null;
            }
            if (typeof configuration.price !== "function") {
                return listedPrice;
            }
            let price;
            try {
                price = configuration.price({
                    action: mode,
                    category: entry.category,
                    definitionId: entry.id,
                    basePrice: entry.price,
                    listedPrice,
                    customer: counterparty,
                });
            } catch (error) {
                configuration.onPriceError?.(error);
                return null;
            }
            if (price === false) {
                return null;
            }
            if (! Number.isSafeInteger(price) || price < 0) {
                const error = new Error(
                    "A pricing function must return a nonnegative whole " +
                    "number or false."
                );
                error.code = "PRICING_RESULT";
                configuration.onPriceError?.(error);
                return null;
            }
            return price;
        };
        const stock = (reference, rate, mode) => inventory.entries(reference)
            .map(entry => ({ ...entry,
                calculatedPrice: calculatedPrice(entry, rate, mode) }))
            .filter(entry => entry.calculatedPrice !== null);
        const categoryNames = {
            items: ["item", "items"],
            weapons: ["weapon", "weapons"],
            armor: ["armor", "armor"],
            rings: ["ring", "rings"],
        };
        const categories = [
            { id: "items", name: "Items" },
            { id: "weapons", name: "Weapons" },
            { id: "armor", name: "Armor" },
            { id: "rings", name: "Rings" },
        ];
        const requestQuantity = async (mode, entry) => {
            if (typeof configuration.requestQuantity !== "function") {
                return 1;
            }
            const action = mode === "buy" ? "buy" : "sell";
            const answer = await configuration.requestQuantity(
                `How many ${entry.name} would you like to ${action}? ` +
                `(1-${entry.quantity})`
            );
            if (answer === false) {
                return false;
            }
            const quantityText = String(answer);
            const validFormat = /^[1-9][0-9]*$/.test(quantityText);
            const quantity = validFormat ? Number(quantityText) : 0;
            const validQuantity = validFormat &&
                Number.isSafeInteger(quantity) &&
                quantity <= entry.quantity;
            if (! validQuantity) {
                state.message = `Enter a whole number from 1 to ` +
                    `${entry.quantity}.`;
                return false;
            }
            return quantity;
        };
        const trade = async (mode, entry) => {
            try {
                const quantity = await requestQuantity(mode, entry);
                if (quantity === false || settled ||
                    ! this.#menu.isOpenInBreadcrumbs(id)) {
                    this.#menu.render();
                    return;
                }
                const totalPrice = entry.calculatedPrice * quantity;
                if (! Number.isSafeInteger(totalPrice)) {
                    state.message = "That quantity produces an invalid price.";
                    this.#menu.render();
                    return;
                }
                const operation = mode === "buy" ? "sell" : "buy";
                const success = inventory.trade(
                    operation,
                    owner,
                    counterparty,
                    entry.category,
                    entry.id,
                    quantity,
                    totalPrice,
                    configuration.transactionContext
                );
                state.message = success
                    ? `${quantity} ${entry.name} traded successfully.`
                    : "That trade could not be completed.";
                this.#menu.render();
            } catch {
                if (! settled) {
                    state.message = "The quantity request failed.";
                    this.#menu.render();
                }
            }
        };
        const stockMenu = (
            mode,
            category,
            title,
            reference,
            rate
        ) => ({
            id: `${id}_${mode}_${category}`,
            title,
            text: () => state.message || "Choose a ware.",
            getOptions: () => [
                ...stock(reference, rate, mode)
                    .filter(entry => entry.category === category)
                    .map(entry => ({
                        id: `${entry.category}:${entry.id}`,
                        displayText: entry.name,
                        trailText: `${entry.calculatedPrice} BTC each`,
                        description: `${entry.quantity} ${categoryNames[
                            entry.category
                        ][entry.quantity === 1 ? 0 : 1]} available.`,
                        select: () => trade(mode, entry),
                    })),
                { id: "_back", displayText: "Back" },
            ],
        });
        const categoryMenu = (mode, title, reference, rate) => ({
            id: `${id}_${mode}`,
            title,
            text: () => stock(reference, rate, mode).length
                ? "Choose a category."
                : "Nothing is currently available.",
            getOptions: () => {
                const entries = stock(reference, rate, mode);
                return [
                    ...categories.flatMap(category => {
                        const categoryEntries = entries.filter(entry =>
                            entry.category === category.id
                        );
                        if (! categoryEntries.length) {
                            return [];
                        }
                        const quantity = categoryEntries.reduce(
                            (total, entry) => total + entry.quantity,
                            0
                        );
                        return [{
                            id: category.id,
                            displayText: category.name,
                            trailText: quantity.toLocaleString(undefined),
                            description: `${categoryEntries.length} ` +
                                `${categoryEntries.length === 1
                                    ? "kind"
                                    : "kinds"} available.`,
                            select: (menuData, activeMenu) => {
                                state.message = "";
                                activeMenu.open(stockMenu(
                                    mode,
                                    category.id,
                                    category.name,
                                    reference,
                                    rate
                                ));
                            },
                        }];
                    }),
                    { id: "_back", displayText: "Back" },
                ];
            },
        });
        const root = {
            id,
            text: "What would you like to do?",
            options: [
                {
                    id: "buy",
                    displayText: "Buy",
                    description: "Buy from this merchant.",
                    select: (menuData, activeMenu) => {
                        state.message = "";
                        activeMenu.open(categoryMenu("buy", "Buy", owner,
                            configuration.sellingRate));
                    },
                },
                {
                    id: "sell",
                    displayText: "Sell",
                    description: "Sell to this merchant.",
                    select: (menuData, activeMenu) => {
                        state.message = "";
                        activeMenu.open(categoryMenu("sell", "Sell", counterparty,
                            configuration.buyingRate));
                    },
                },
                { id: "_back", displayText: "Leave" },
            ],
        };
        this.#sessions.push(session);
        this.#menu.open(root, data, () => settle(outcome));
        completion.cancel = () => {
            if (settled) {
                return;
            }
            outcome = "cancelled";
            if (this.#menu.isOpenInBreadcrumbs(id)) {
                this.#menu.closeThrough(id);
            } else {
                settle(outcome);
            }
        };
        return completion;
    }

    closeAll() {
        const root = this.#sessions[0];
        if (root && this.#menu.isOpenInBreadcrumbs(root.id)) {
            this.#menu.closeThrough(root.id);
        }
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = BAStardMenuAdapter;
}
