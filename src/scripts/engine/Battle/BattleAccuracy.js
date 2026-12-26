"use strict";

/** World-owned accuracy rules and the single combat probability calculation. */
const BattleAccuracy = (() => {
    const defaults = Object.freeze({
        baseMissChancePercent: 5,
        maximumNaturalMissChancePercent: 10,
        missChancePerLevelDifferencePercent: 1,
    });
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    function normalizeRules(source = {}) {
        if (!source || typeof source !== "object" || Array.isArray(source) ||
            Object.keys(source).some(key => !Object.hasOwn(defaults, key))) {
            throw new TypeError("Invalid combat rules.");
        }
        const rules = { ...defaults, ...source };
        for (const [key, value] of Object.entries(rules)) {
            if (!Number.isFinite(value) || value < 0 || value > 100)
                throw new TypeError(`${key} must be a finite percentage from 0 to 100.`);
        }
        return rules;
    }

    function normalizeModifier(value = 0) {
        if (!Number.isFinite(value) || Math.abs(value) > 100)
            throw new TypeError("Accuracy and evasion modifiers must be between -100 and 100 percentage points.");
        return value;
    }

    function calculateHitChance({ rules, attackerLevel, targetLevel,
        accuracyModifier = 0, evasionModifier = 0, moveAccuracyModifier = 0 }) {
        rules = normalizeRules(rules);
        if (![attackerLevel, targetLevel].every(level => Number.isSafeInteger(level) && level > 0) ||
            ![accuracyModifier, evasionModifier, moveAccuracyModifier].every(Number.isFinite)) {
            throw new TypeError("Invalid runtime accuracy inputs.");
        }
        const naturalMiss = clamp(rules.baseMissChancePercent +
            (targetLevel - attackerLevel) * rules.missChancePerLevelDifferencePercent,
            0, rules.maximumNaturalMissChancePercent);
        return 100 - clamp(naturalMiss - accuracyModifier + evasionModifier - moveAccuracyModifier, 0, 100);
    }

    function memberModifier(member, kind, world) {
        const equipped = member.equipped ?? {};
        const weapons = world?.weaponDefinitions ?? (typeof WEAPONS !== "undefined" ? WEAPONS : {});
        const armor = world?.armorDefinitions ?? (typeof ARMOR !== "undefined" ? ARMOR : {});
        const rings = world?.ringDefinitions ?? (typeof RINGS !== "undefined" ? RINGS : {});
        const equippedPiece = (definitions, id) => typeof id === "string" &&
            Object.hasOwn(definitions, id) ? definitions[id] : null;
        const pieces = [equippedPiece(weapons, equipped.weapon), equippedPiece(armor, equipped.armor),
            equippedPiece(rings, equipped.ring?.left), equippedPiece(rings, equipped.ring?.right)];
        return pieces.reduce((total, piece) => total + normalizeModifier(piece?.[kind + "Modifier"]), 0) +
            (member.statusService?.combatModifier(member, kind) ?? 0);
    }

    function forAction(world, actor, target, move = null) {
        return calculateHitChance({
            rules: world?.combatRules,
            attackerLevel: actor?.stats?.progression?.level,
            targetLevel: target?.stats?.progression?.level,
            accuracyModifier: memberModifier(actor, "accuracy", world),
            evasionModifier: memberModifier(target, "evasion", world),
            moveAccuracyModifier: normalizeModifier(move?.accuracyModifier),
        });
    }

    function roll(hitChance, random) {
        if (!Number.isFinite(hitChance) || hitChance < 0 || hitChance > 100)
            throw new TypeError("Invalid hit chance.");
        return hitChance === 100 || hitChance > 0 && random() < hitChance / 100;
    }

    function facts(detail = {}) {
        return {
            hitChance: detail.hitChance ?? false,
            accuracyChecked: detail.accuracyChecked ?? false,
            attackConnected: detail.attackConnected ?? false,
            hitResult: detail.hitResult ?? false,
            criticalHit: detail.criticalHit ?? false,
        };
    }

    return Object.freeze({ facts, normalizeRules, normalizeModifier, calculateHitChance, forAction, roll });
})();

if (typeof module !== "undefined" && module.exports) module.exports = BattleAccuracy;
