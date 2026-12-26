"use strict";

/** We inspect declarative effects without running item-use functions. */
const ItemEffectService = {
    effectType(definition) {
        if (this.healAmount(definition) !== false) {
            return "heal";
        }
        if (this.healPercentage(definition) !== false) {
            return "healPercentage";
        }
        return false;
    },

    healAmount(definition) {
        const amount = definition?.effect?.amount;
        const valid = definition?.effect?.type === "heal" &&
            Number.isSafeInteger(amount) && amount > 0;
        return valid ? amount : false;
    },

    healPercentage(definition) {
        const percentage = definition?.effect?.percentage;
        const valid = definition?.effect?.type === "healPercentage" &&
            Number.isFinite(percentage) && percentage > 0 && percentage <= 1;
        return valid ? percentage : false;
    },

    requestedHeal(definition, target) {
        const amount = this.healAmount(definition);
        if (amount !== false) {
            return amount;
        }
        const percentage = this.healPercentage(definition);
        if (percentage === false || ! target) {
            return false;
        }
        return Math.ceil(
            target.getEffectiveCoreStat("maxHp") * percentage
        );
    },

    estimateHeal(definition, actor, target) {
        const amount = this.requestedHeal(definition, target);
        const validTarget = target && target.parent === actor?.parent &&
            ! target.isDead();
        if (amount === false || ! validTarget) {
            return false;
        }
        const missingHp = Math.max(0,
            target.getEffectiveCoreStat("maxHp") - target.stats.core.hp);
        return Math.min(amount, missingHp);
    },

    canUse(definition, actor, target) {
        const estimate = this.estimateHeal(definition, actor, target);
        const canUseItems = typeof actor?.getEffectiveTrait === "function" &&
            actor.getEffectiveTrait("canUse") === true;
        return Boolean(actor && ! actor.isDead() && canUseItems &&
            actor.parent?.party?.includes(actor) &&
            actor.parent.party.includes(target) && estimate > 0 &&
            actor.parent.inventory?.hasItem(definition.id));
    },

    useHeal(definition, actor, target) {
        if (! this.canUse(definition, actor, target)) {
            return false;
        }
        return Boolean(target.heal(this.requestedHeal(definition, target)));
    },

    use(definition, actor, target) {
        return this.effectType(definition) !== false &&
            this.useHeal(definition, actor, target);
    },
};

if (typeof module !== "undefined" && module.exports) {
    module.exports = ItemEffectService;
}
