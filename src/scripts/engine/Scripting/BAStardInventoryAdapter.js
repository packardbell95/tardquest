"use strict";

/** Exposes map-entity inventories without imposing merchant behavior. */
class BAStardInventoryAdapter {
    #world = null;
    #resolveEntity;
    #output;

    constructor(resolveEntity = () => null, onOutput = () => {}) {
        this.#resolveEntity = resolveEntity;
        this.#output = onOutput;
    }

    apply(world) {
        this.#world = world;
    }

    #category(value) {
        const normalized = String(value).toLowerCase();
        return ({
            item: "items",
            items: "items",
            weapon: "weapons",
            weapons: "weapons",
            armor: "armor",
            ring: "rings",
            rings: "rings",
        })[normalized] ?? null;
    }

    #definition(category, id) {
        const normalized = this.#category(category);
        const getters = {
            items: "getItemDefinition",
            weapons: "getWeaponDefinition",
            armor: "getArmorDefinition",
            rings: "getRingDefinition",
        };
        const getter = getters[normalized];
        return getter ? this.#world?.[getter]?.(id) ?? null : null;
    }

    #inventory(reference) {
        return this.#resolveEntity(reference)?.inventory ?? null;
    }

    #canReceive(entity, definition, quantity) {
        const weight = Number(definition?.weight ?? 0);
        if (! Number.isFinite(weight) || weight < 0 ||
            typeof entity?.getWeight !== "function" ||
            typeof entity?.getWeightCapacity !== "function") {
            return true;
        }
        try {
            const currentWeight = Number(entity.getWeight());
            const capacity = Number(entity.getWeightCapacity());
            if (! Number.isFinite(currentWeight) ||
                ! Number.isFinite(capacity)) {
                return false;
            }
            return currentWeight + weight * quantity <= capacity;
        } catch {
            return false;
        }
    }

    #notifyTrade(source, recipient, category, id, payer, payee, price) {
        const notifications = [
            () => source.onInventoryContentsChanged?.(category, id),
            () => recipient.onInventoryContentsChanged?.(category, id),
            ...(price > 0 ? [
                () => payer.onBitcoinChange?.(payer.contents.bitcoins),
                () => payee.onBitcoinChange?.(payee.contents.bitcoins),
            ] : []),
        ];
        for (const notify of notifications) {
            try {
                notify();
            } catch (error) {
                console.error("Inventory trade notification failed", error);
            }
        }
    }

    #warn(message, context) {
        this.#output({
            ...context.origin,
            source: context.source,
            helper: context.helper,
            level: "warn",
            code: "INVENTORY_REQUEST",
            message,
        });
    }

    count(reference, category, id) {
        const normalized = this.#category(category);
        const contents = this.#inventory(reference)?.contents;
        if (! normalized || ! contents) {
            return 0;
        }
        const quantity = contents[normalized]?.[id];
        return Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0;
    }

    bitcoins(reference) {
        const value = this.#inventory(reference)?.contents?.bitcoins;
        return Number.isSafeInteger(value) && value >= 0 ? value : 0;
    }

    name(category, id) {
        const name = this.#definition(category, id)?.name;
        return typeof name === "string" ? name : false;
    }

    price(category, id) {
        const price = this.#definition(category, id)?.price;
        return Number.isFinite(price) && price >= 0 ? price : false;
    }

    entries(reference) {
        const contents = this.#inventory(reference)?.contents;
        if (! contents) {
            return [];
        }
        const entries = [];
        for (const category of ["items", "weapons", "armor", "rings"]) {
            for (const [id, quantity] of Object.entries(
                contents[category] ?? {}
            )) {
                const definition = this.#definition(category, id);
                const valid = definition && Number.isSafeInteger(quantity) &&
                    quantity > 0 && Number.isFinite(definition.price) &&
                    definition.price >= 0;
                if (! valid) {
                    continue;
                }
                entries.push({ category, id, quantity,
                    name: String(definition.name || id),
                    price: definition.price });
            }
        }
        return entries.sort((first, second) =>
            first.category.localeCompare(second.category) ||
            first.name.localeCompare(second.name) ||
            first.id.localeCompare(second.id)
        );
    }

    give(reference, category, id, quantity, context = {}) {
        const normalized = this.#category(category);
        const inventory = this.#inventory(reference);
        const methods = {
            items: "addItem",
            weapons: "addWeapon",
            armor: "addArmor",
            rings: "addRing",
        };
        if (! inventory || ! normalized) {
            this.#warn("Inventory target or category is unavailable.", context);
            return false;
        }
        if (! this.#definition(normalized, id)) {
            this.#warn(`Unknown ${normalized} definition '${id}'.`, context);
            return false;
        }
        inventory[methods[normalized]](id, quantity);
        return true;
    }

    take(reference, category, id, quantity) {
        const normalized = this.#category(category);
        const inventory = this.#inventory(reference);
        const methods = {
            items: "deductItem",
            weapons: "deductWeapon",
            armor: "deductArmor",
            rings: "deductRing",
        };
        if (! inventory || ! normalized) {
            return false;
        }
        return inventory[methods[normalized]](id, quantity);
    }

    giveBitcoins(reference, quantity, context = {}) {
        const inventory = this.#inventory(reference);
        if (! inventory) {
            this.#warn("Inventory target is unavailable.", context);
            return false;
        }
        return inventory.giveBitcoins(quantity);
    }

    takeBitcoins(reference, quantity) {
        return this.#inventory(reference)?.takeBitcoins(quantity) ?? false;
    }

    trade(operation, ownerReference, counterpartyReference, category, id,
        quantity, price, context = {}) {
        const ownerEntity = this.#resolveEntity(ownerReference);
        const counterpartyEntity = this.#resolveEntity(counterpartyReference);
        const normalized = this.#category(category);
        const definition = this.#definition(normalized, id);
        const invalid = ! ["buy", "sell"].includes(operation) ||
            ! ownerEntity?.inventory ||
            ! counterpartyEntity?.inventory || ownerEntity === counterpartyEntity ||
            ! normalized || ! definition;
        if (invalid) {
            this.#warn("Commerce participants or definition are unavailable.",
                context);
            return false;
        }

        const ownerSells = operation === "sell";
        const sourceEntity = ownerSells ? ownerEntity : counterpartyEntity;
        const recipientEntity = ownerSells ? counterpartyEntity : ownerEntity;
        const payerEntity = ownerSells ? counterpartyEntity : ownerEntity;
        const payeeEntity = ownerSells ? ownerEntity : counterpartyEntity;
        const source = sourceEntity.inventory;
        const recipient = recipientEntity.inventory;
        const payer = payerEntity.inventory;
        const payee = payeeEntity.inventory;
        const sourceQuantity = source.contents[normalized]?.[id] ?? 0;
        const recipientQuantity = recipient.contents[normalized]?.[id] ?? 0;
        const payerBitcoins = payer.contents.bitcoins;
        const payeeBitcoins = payee.contents.bitcoins;
        const quantitiesValid = Number.isSafeInteger(sourceQuantity) &&
            Number.isSafeInteger(recipientQuantity) &&
            sourceQuantity >= quantity &&
            recipientQuantity <= Number.MAX_SAFE_INTEGER - quantity;
        const bitcoinsValid = Number.isSafeInteger(payerBitcoins) &&
            Number.isSafeInteger(payeeBitcoins) && payerBitcoins >= price &&
            payeeBitcoins <= Number.MAX_SAFE_INTEGER - price;
        if (! quantitiesValid || ! bitcoinsValid ||
            ! this.#canReceive(recipientEntity, definition, quantity)) {
            this.#warn("Commerce failed because stock, funds, or capacity " +
                "were insufficient.", context);
            return false;
        }

        source.contents[normalized][id] -= quantity;
        if (source.contents[normalized][id] < 1) {
            delete source.contents[normalized][id];
        }
        recipient.contents[normalized] ??= {};
        recipient.contents[normalized][id] = recipientQuantity + quantity;
        payer.contents.bitcoins -= price;
        payee.contents.bitcoins += price;
        this.#notifyTrade(source, recipient, normalized, id, payer, payee,
            price);
        return true;
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = BAStardInventoryAdapter;
}
