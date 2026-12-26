"use strict";

/** Authored move validation and the single owner of per-member Power Point operations. */
const PartyMemberMoves = (() => {
    const record = value => value !== null && typeof value === "object" && ! Array.isArray(value);
    const id = value => typeof value === "string" && value.trim() !== "";
    const points = value => Number.isSafeInteger(value) && value >= 0;
    const resolve = (definitions, moveId) => typeof definitions === "function"
        ? definitions(moveId) : Object.hasOwn(definitions ?? {}, moveId) ? definitions[moveId] : null;
    const targetPolicies = Object.freeze(["self", "singleAlly", "singleEnemy"]);
    const normalizeDefinition = definition => {
        if (! record(definition) || ! id(definition.id) || ! id(definition.name) ||
            ! points(definition.powerPoints) || definition.powerPoints === 0 ||
            definition.accuracyCheck !== undefined && typeof definition.accuracyCheck !== "boolean" ||
            definition.accuracyModifier !== undefined &&
                (!Number.isFinite(definition.accuracyModifier) || Math.abs(definition.accuracyModifier) > 100) ||
            definition.speedModifier !== undefined && ! Number.isSafeInteger(definition.speedModifier) ||
            definition.description !== undefined && typeof definition.description !== "string" ||
            definition.targetPolicy !== undefined && ! targetPolicies.includes(definition.targetPolicy)) {
            throw new TypeError("Move requires an ID, name, positive integer Power Points, " +
                "integer Speed Modifier, and supported target policy.");
        }
        const scripts = (typeof ObjectScripts !== "undefined" ? ObjectScripts :
            require("../../Scripting/ObjectScripts.js")).fromData(definition.scripts);
        if (Object.keys(scripts.events).some(name =>
            ! ["canUse", "use", "afterUse"].includes(name))) {
            throw new TypeError("Move events must be canUse, use, or afterUse.");
        }
        return { id: definition.id, name: definition.name,
            description: definition.description ?? "", powerPoints: definition.powerPoints,
            speedModifier: definition.speedModifier ?? 0,
            accuracyCheck: definition.accuracyCheck ?? false, accuracyModifier: definition.accuracyModifier ?? 0,
            targetPolicy: definition.targetPolicy ?? "singleEnemy", scripts };
    };
    const normalize = (entries, definitions, runtime = false) => {
        if (! Array.isArray(entries)) throw new TypeError("Learned Moves must be an ordered list.");
        const seen = new Set();
        return entries.map(entry => {
            if (! record(entry) || ! id(entry.moveId) || seen.has(entry.moveId)) {
                throw new TypeError("Learned Moves require unique move IDs.");
            }
            if (entry.maxPowerPoints !== undefined && ! points(entry.maxPowerPoints) ||
                entry.currentPowerPoints !== undefined && ! points(entry.currentPowerPoints)) {
                throw new TypeError(`Invalid Power Points for move '${entry.moveId}'.`);
            }
            const definition = resolve(definitions, entry.moveId);
            if (! definition) throw new TypeError(`Unknown learned move '${entry.moveId}'.`);
            seen.add(entry.moveId);
            const maximum = runtime ? entry.maxPowerPoints : entry.maxPowerPoints ?? definition.powerPoints;
            const current = runtime ? entry.currentPowerPoints : entry.currentPowerPoints ?? maximum;
            if (! points(maximum) || ! points(current) || current > maximum) {
                throw new TypeError(`Invalid Power Points for move '${entry.moveId}'.`);
            }
            return { moveId: entry.moveId,
                ...(runtime || entry.maxPowerPoints !== undefined ? { maxPowerPoints: maximum } : {}),
                ...(runtime || entry.currentPowerPoints !== undefined ? { currentPowerPoints: current } : {}) };
        });
    };
    const initialize = (entries, definitions) => normalize(entries, definitions).map(entry => ({
        moveId: entry.moveId,
        maxPowerPoints: entry.maxPowerPoints ?? resolve(definitions, entry.moveId).powerPoints,
        currentPowerPoints: entry.currentPowerPoints ?? entry.maxPowerPoints ??
            resolve(definitions, entry.moveId).powerPoints,
    }));
    const known = (member, moveId) => id(moveId) && member.resolveMoveDefinition?.(moveId)
        ? member.learnedMoves.find(entry => entry.moveId === moveId) : null;
    const changed = member => member.onLearnedMovesChanged?.(member.getLearnedMoves());
    const methods = {
        resolveMoveDefinition: () => null,
        getLearnedMoves() { return this.learnedMoves.map(entry => ({ ...entry })); },
        knowsMove(moveId) { return Boolean(known(this, moveId)); },
        getMovePowerPoints(moveId, maximum = false) {
            const entry = known(this, moveId);
            return entry ? entry[maximum ? "maxPowerPoints" : "currentPowerPoints"] : false;
        },
        learnMove(moveId) {
            if (! id(moveId)) return false;
            const definition = this.resolveMoveDefinition(moveId);
            if (! definition || this.learnedMoves.some(entry => entry.moveId === moveId)) return false;
            const maximum = definition.powerPoints;
            if (! points(maximum) || maximum === 0 || definition.id !== moveId) return false;
            this.learnedMoves.push({ moveId, currentPowerPoints: maximum, maxPowerPoints: maximum });
            changed(this);
            return true;
        },
        forgetMove(moveId) {
            if (! id(moveId)) return false;
            const index = this.learnedMoves.findIndex(entry => entry.moveId === moveId);
            if (index < 0) return false;
            this.learnedMoves.splice(index, 1);
            changed(this);
            return true;
        },
        spendMovePowerPoints(moveId, amount) {
            const entry = known(this, moveId);
            if (! entry || ! points(amount) || amount > entry.currentPowerPoints) return false;
            entry.currentPowerPoints -= amount;
            if (amount) changed(this);
            return true;
        },
        restoreMovePowerPoints(moveId, amount) {
            const entry = known(this, moveId);
            if (! entry || ! points(amount)) return false;
            const restored = Math.min(amount, entry.maxPowerPoints - entry.currentPowerPoints);
            entry.currentPowerPoints += restored;
            if (restored) changed(this);
            return restored;
        },
        adjustMoveMaximumPowerPoints(moveId, delta) {
            const entry = known(this, moveId);
            if (! entry || ! Number.isSafeInteger(delta) || ! points(entry.maxPowerPoints + delta)) return false;
            entry.maxPowerPoints += delta;
            entry.currentPowerPoints = Math.min(entry.currentPowerPoints, entry.maxPowerPoints);
            if (delta) changed(this);
            return true;
        },
    };
    return Object.freeze({ normalizeDefinition, normalize, initialize, targetPolicies,
        methods: Object.freeze(methods) });
})();

if (typeof module !== "undefined" && module.exports) module.exports = PartyMemberMoves;
