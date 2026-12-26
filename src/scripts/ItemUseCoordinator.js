"use strict";

/** Coordinates validation, pending reservations, effects, and consumption. */
const ItemUseCoordinator = {
    _reservations: new WeakMap(),
    onCommitted: null,

    effects() {
        return typeof ItemEffectService !== "undefined"
            ? ItemEffectService : require("./ItemEffectService.js");
    },

    repository() {
        return typeof InventoryDefinitionRepository !== "undefined"
            ? InventoryDefinitionRepository : null;
    },

    contextName(context = {}) {
        if (typeof context === "string") {
            return context;
        }
        if (typeof context?.name === "string") {
            return context.name;
        }
        return typeof BattleSystem !== "undefined" && BattleSystem.isActive
            ? "battle" : "exploration";
    },

    normalizePolicy(definition = {}) {
        const declared = definition.usePolicy ?? {};
        const target = declared.target ?? {};
        const builtInEffect = this.effects().effectType(definition) !== false;
        return {
            contexts: Array.isArray(declared.contexts)
                ? [...declared.contexts]
                : [...(definition.usage?.availability ??
                    (builtInEffect ? ["exploration", "battle"] : []))],
            actor: {
                role: declared.actor?.role ?? "partyMember",
                living: declared.actor?.living !== false,
                canUseItems: declared.actor?.canUseItems !== false,
            },
            target: {
                kind: target.kind ?? (builtInEffect ? "member" : "none"),
                allegiance: target.allegiance ?? "sameParty",
                allowSelf: target.allowSelf !== false,
                living: target.living !== false,
                wounded: target.wounded === true || builtInEffect,
                required: target.required === true,
            },
            consumption: declared.consumption ??
                (definition.usage?.consumedAfterUse === false
                    ? "never" : "onSuccess"),
            effectMode: declared.effectMode ??
                (builtInEffect ? "builtIn" : "scripted"),
        };
    },

    isPlayerCharacter(member) {
        return member?.traits?.isPlayerCharacter === true;
    },

    validate(
        definition,
        actor,
        target = null,
        context = {},
        itemId = definition?.id
    ) {
        if (! definition || ! actor?.parent?.party?.includes(actor)) {
            return { allowed: false, reason: "The item user is unavailable." };
        }
        const policy = this.normalizePolicy(definition);
        const contextName = this.contextName(context);
        if (! policy.contexts.includes(contextName)) {
            return { allowed: false,
                reason: `This item cannot be used during ${contextName}.` };
        }
        if (policy.actor.living && actor.isDead()) {
            return { allowed: false, reason: "A defeated member cannot use items." };
        }
        if (policy.actor.canUseItems &&
            actor.getEffectiveTrait?.("canUse") !== true) {
            return { allowed: false, reason: "This member cannot use items." };
        }
        if (policy.actor.role === "playerCharacter" &&
            ! this.isPlayerCharacter(actor)) {
            return { allowed: false,
                reason: "Only the player character may use this item." };
        }

        let selectedTarget = target;
        if (policy.target.kind === "none") {
            selectedTarget = null;
        } else if (! selectedTarget && ! policy.target.required &&
            policy.target.allowSelf &&
            policy.target.allegiance !== "enemy") {
            selectedTarget = actor;
        }
        if (policy.target.kind === "member") {
            if (! selectedTarget) {
                if (policy.target.required || contextName === "battle") {
                    return { allowed: false,
                        reason: "This item needs a target." };
                }
            } else if (policy.target.allegiance === "sameParty" &&
                (selectedTarget.parent !== actor.parent ||
                    ! actor.parent.party.includes(selectedTarget))) {
                return { allowed: false,
                    reason: "The target is not in the user's party." };
            } else if (policy.target.allegiance === "enemy" &&
                selectedTarget.parent === actor.parent) {
                return { allowed: false,
                    reason: "The target is not an opponent." };
            }
            if (selectedTarget && ! policy.target.allowSelf &&
                selectedTarget === actor) {
                return { allowed: false,
                    reason: "The user cannot target themselves." };
            }
            if (selectedTarget && policy.target.living &&
                selectedTarget.isDead()) {
                return { allowed: false, reason: "The target is defeated." };
            }
            const maximumHp = selectedTarget?.getEffectiveCoreStat?.("maxHp");
            if (selectedTarget && policy.target.wounded &&
                selectedTarget.stats?.core?.hp >= maximumHp) {
                return { allowed: false, reason: "The target is not wounded." };
            }
        }
        if (typeof itemId !== "string" ||
            ! actor.parent.inventory?.hasItem(itemId)) {
            return { allowed: false, reason: "The item is not in stock." };
        }
        const reserved = this.reserved(actor.parent.inventory, itemId);
        const stock = actor.parent.inventory.contents.items[itemId] ?? 0;
        if (reserved >= stock) {
            return { allowed: false, reason: "The item is already reserved." };
        }
        const customResult = this.repository()?.canUseDispatcher?.(
            itemId, actor, selectedTarget, context);
        if (customResult === false) {
            return { allowed: false,
                reason: "The item's custom restriction rejected this use." };
        }
        return { allowed: true, policy, target: selectedTarget,
            context: contextName };
    },

    canUse(definition, actor, target = null, context = {}, itemId) {
        return this.validate(
            definition, actor, target, context, itemId).allowed;
    },

    eligibleTargets(definition, actor, candidates, context = {}, itemId) {
        return [...(candidates ?? [])].filter(target =>
            this.canUse(definition, actor, target, context, itemId));
    },

    reserved(inventory, itemId) {
        return this._reservations.get(inventory)?.get(itemId) ?? 0;
    },

    reserve(inventory, itemId) {
        let reservations = this._reservations.get(inventory);
        if (! reservations) {
            reservations = new Map();
            this._reservations.set(inventory, reservations);
        }
        reservations.set(itemId, (reservations.get(itemId) ?? 0) + 1);
    },

    release(inventory, itemId) {
        const reservations = this._reservations.get(inventory);
        const remaining = (reservations?.get(itemId) ?? 1) - 1;
        if (remaining > 0) {
            reservations.set(itemId, remaining);
        } else {
            reservations?.delete(itemId);
        }
    },

    async settleScript(result) {
        if (! result?.suspended) {
            return result?.value;
        }
        try {
            const completed = await result.completion;
            if (result.cancelled || completed?.cancelled) {
                return false;
            }
            return completed && typeof completed === "object" &&
                Object.hasOwn(completed, "value")
                ? completed.value : completed;
        } catch (error) {
            console.error("Item script failed", error);
            return false;
        }
    },

    async use(definition, actor, target = null, context = {}, itemId) {
        itemId ??= definition?.id;
        const validation = this.validate(
            definition, actor, target, context, itemId);
        if (! validation.allowed) {
            return false;
        }
        const settlement = validation.context === "battle"
            ? context?.battleSettlement : null;
        const isCurrent = () => settlement?.isCurrent?.() !== false;
        const settle = async result => {
            const release = settlement?.trackScript?.(result);
            try { return await this.settleScript(result); }
            finally { release?.(); }
        };
        const inventory = actor.parent.inventory;
        this.reserve(inventory, itemId);
        try {
            if (! isCurrent()) return false;
            const policy = validation.policy;
            const hpBefore = validation.target?.stats?.core?.hp ?? null;
            let successful = false;
            if (policy.effectMode === "builtIn") {
                const effectDefinition = definition.id === itemId
                    ? definition : { ...definition, id: itemId };
                successful = this.effects().use(
                    effectDefinition, actor, validation.target);
            } else if (policy.effectMode === "scripted") {
                const result = this.repository()?.primaryUseDispatcher?.(
                        itemId, actor, validation.target, context);
                successful = await settle(result) === true;
            }
            if (! successful || ! isCurrent()) {
                return false;
            }
            const hpAfter = validation.target?.stats?.core?.hp ?? null;
            if (policy.consumption === "onSuccess" &&
                ! inventory.deductItem(itemId)) {
                console.error("Could not consume a committed item", { itemId });
                return false;
            }
            const outcome = Object.freeze({ actor, target: validation.target, itemId,
                successful: true, committed: true,
                actualHpLost: hpBefore === null ? 0 : Math.max(0, hpBefore - hpAfter),
                actualHpGained: hpBefore === null ? 0 : Math.max(0, hpAfter - hpBefore),
                targetWasDefeated: hpBefore > 0 && hpAfter <= 0 });
            try {
                this.onCommitted?.({ definition, itemId, actor,
                    target: validation.target, context,
                    amount: hpBefore === null ? 0 : hpAfter - hpBefore });
            } catch (error) {
                console.error("Item success reporting failed", error);
            }
            // Effects and consumption are committed. A battle response can
            // suspend here or cancel presentation, without changing success.
            if (settlement) {
                try {
                    if (! isCurrent() || await settlement.onCommitted(outcome) === false ||
                        ! isCurrent()) return true;
                } catch (error) {
                    console.error("Battle item settlement failed after commit", error);
                    return true;
                }
            }
            const repository = this.repository();
            const afterUseDispatcher = repository?.afterUseDispatcher ??
                repository?.scriptDispatcher;
            try {
                const afterUse = afterUseDispatcher?.(
                    itemId, actor, validation.target ?? actor, context);
                await settle(afterUse);
            } catch (error) {
                // Presentation happens after commit and cannot refund an item.
                console.error("Item After Use script failed", error);
            }
            return true;
        } finally {
            this.release(inventory, itemId);
        }
    },
};

if (typeof module !== "undefined" && module.exports) {
    module.exports = ItemUseCoordinator;
}
