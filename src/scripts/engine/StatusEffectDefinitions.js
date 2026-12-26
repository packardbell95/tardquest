"use strict";

/** Authored data only. No runtime instances or balance-specific status IDs. */
const StatusEffectDefinitions = (() => {
    const coreStats = ["maxHp", "defense", "strength", "persuasion", "endurance", "speed", "luck"];
    const numericTraits = ["sightRange", "sightSensitivity", "fieldOfView", "hearingRange", "hearingSensitivity", "persuasionAttempts"];
    const booleanTraits = ["canAttack", "canPersuade", "canRun", "canUse", "canEquip", "isFlying"];
    const events = ["onApply", "onStackChange", "onExpire", "onRemove", "timeTick", "turnStart", "turnEnd", "roundStart", "roundEnd", "beforeAction", "beforeDamage", "afterDamage", "afterAction", "memberDeath", "battleEnd"];
    const record = value => value !== null && typeof value === "object" && ! Array.isArray(value);
    const integer = value => Number.isSafeInteger(value) && value >= 0;
    const check = (condition, message) => { if (! condition) throw new TypeError(message); };
    function normalizeRules(source = {}) {
        check(record(source) && Object.keys(source).every(key => ["coreStatCaps", "traitCaps"].includes(key)), "Status rules must contain supported cap groups.");
        const result = { coreStatCaps: {}, traitCaps: {} };
        for (const [group, names] of [["coreStatCaps", coreStats], ["traitCaps", numericTraits]]) {
            check(source[group] === undefined || record(source[group]), "Invalid status cap collection.");
            for (const [stat, cap] of Object.entries(source[group] ?? {})) {
                check(names.includes(stat) && record(cap), "Unknown status cap statistic.");
                check(Object.keys(cap).every(key => ["minimum", "maximum", "multiplierMax", "zeroMaximum"].includes(key)), "Unknown status cap field.");
                for (const value of Object.values(cap)) check(Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER, "Status caps must be finite nonnegative numbers.");
                check(cap.minimum === undefined || cap.maximum === undefined || cap.minimum <= cap.maximum, "Status cap minimum exceeds maximum.");
                check(stat !== "maxHp" || (cap.maximum ?? 1) >= 1 && (cap.zeroMaximum ?? 1) >= 1, "Maximum HP must remain positive.");
                result[group][stat] = { ...cap };
            }
        }
        return result;
    }
    function normalize(definition) {
        check(record(definition) && typeof definition.id === "string" && definition.id.trim().length > 0 && definition.id.length <= 256 && ! /[\x00-\x1f]/.test(definition.id), "Status Effect requires a valid ID.");
        const d = structuredClone(definition);
        d.name ??= d.id; d.description ??= "";
        check(typeof d.name === "string" && typeof d.description === "string", "Invalid status text.");
        d.activationScope ??= "member"; check(["member", "battle", "activeMap"].includes(d.activationScope), "Unknown status activation scope.");
        d.includeZero ??= false; check(typeof d.includeZero === "boolean", "Invalid zero-damage subscription.");
        d.scope ??= "member"; check(d.scope === "member", "Only member-owned statuses are supported.");
        d.maxStacks ??= 1; d.reapply ??= "refresh";
        check(integer(d.maxStacks) && d.maxStacks >= 1 && d.maxStacks <= Number.MAX_SAFE_INTEGER, "Invalid maximum stacks.");
        check(["refresh", "stack", "stackRefresh", "ignore"].includes(d.reapply), "Invalid status reapplication policy.");
        d.duration ??= { unlimited: true };
        check(record(d.duration), "Invalid status duration.");
        for (const key of ["timeUnits", "activations"]) if (d.duration[key] !== undefined)
            check(integer(d.duration[key]) && d.duration[key] > 0, "Status durations and activations must be positive safe integers.");
        check(d.duration.unlimited === undefined || typeof d.duration.unlimited === "boolean", "Invalid unlimited duration.");
        check(d.duration.unlimited === true || d.duration.timeUnits !== undefined || d.duration.activations !== undefined, "Declare an unlimited duration explicitly.");
        check(d.duration.unlimited !== true || d.duration.timeUnits === undefined && d.duration.activations === undefined, "Unlimited status cannot also declare counters.");
        check(d.duration.expiresWhen === undefined || d.duration.expiresWhen === "any", "Status exhaustion uses any enabled counter.");
        check(Object.keys(d.duration).every(key => ["timeUnits", "activations", "unlimited", "expiresWhen"].includes(key)), "Unknown status duration field.");
        d.persistence = { throughBattle: true, throughDeath: false, throughRevival: true, throughMap: true, activeWhileDead: false, ...d.persistence };
        check(Object.values(d.persistence).every(value => typeof value === "boolean") && Object.keys(d.persistence).every(key => ["throughBattle", "throughDeath", "throughRevival", "throughMap", "activeWhileDead"].includes(key)), "Invalid status persistence policy.");
        d.modifiers ??= []; d.effects ??= []; d.actionRules ??= {};
        check(Array.isArray(d.modifiers) && d.modifiers.length <= 64, "Invalid status modifiers.");
        d.modifiers = d.modifiers.map(m => {
            check(record(m) && ["core", "trait", "outgoingDamage", "ppCost", "accuracy", "evasion"].includes(m.kind), "Unknown modifier kind.");
            if (["accuracy", "evasion"].includes(m.kind)) {
                check(m.operation === "add" && m.stat === undefined &&
                    Number.isFinite(m.value) && Math.abs(m.value) <= 100 &&
                    (m.stackScaling === undefined || m.stackScaling === "linear"),
                    "Accuracy and evasion require signed additive percentage points and linear stacking.");
            }
            const boolean = m.kind === "trait" && booleanTraits.includes(m.stat);
            check(m.kind !== "core" || coreStats.includes(m.stat), "Unknown core modifier (current HP is not a buff target).");
            check(m.kind !== "trait" || [...numericTraits, ...booleanTraits].includes(m.stat), "Unknown trait modifier.");
            check(boolean ? m.operation === "override" && typeof m.value === "boolean" : ["add", "multiply"].includes(m.operation) && Number.isFinite(m.value) && Math.abs(m.value) <= Number.MAX_SAFE_INTEGER, "Invalid status modifier operation/value.");
            check(m.perStack === undefined || typeof m.perStack === "boolean", "Invalid stack intensity.");
            check(m.stackScaling === undefined || ["linear", "compound"].includes(m.stackScaling), "Invalid stack scaling.");
            return { ...m, perStack: m.perStack !== false, stackScaling: m.stackScaling ?? "linear" };
        });
        check(Array.isArray(d.effects) && d.effects.length <= 32, "Invalid status effects.");
        const effectEvents = new Set();
        d.effects = d.effects.map(e => {
            check(! effectEvents.has(`${e?.event}:${e?.type}`), "Duplicate status effect callback.");
            effectEvents.add(`${e?.event}:${e?.type}`);
            check(record(e) && events.includes(e.event) && ["damage", "heal", "retaliate", "adjustDamage"].includes(e.type), "Unknown status event/effect.");
            check(e.type !== "retaliate" || e.event === "afterDamage", "Retaliation requires afterDamage.");
            check(e.type !== "adjustDamage" || e.event === "beforeDamage", "Damage adjustment requires beforeDamage.");
            check(Number.isFinite(e.amount ?? 0) && Math.abs(e.amount ?? 0) <= 1000000000 && Number.isFinite(e.ratio ?? 0) && Math.abs(e.ratio ?? 0) <= 1000000, "Invalid effect amount/ratio.");
            check(e.type === "adjustDamage" || (e.amount ?? 0) >= 0 && (e.ratio ?? 0) >= 0, "Damage/healing/retaliation amounts cannot be negative.");
            for (const key of ["battleOnly", "includeZero", "allowDead", "perStack"]) check(e[key] === undefined || typeof e[key] === "boolean", "Invalid status effect flag.");
            return { ...e, perStack: e.perStack !== false };
        });
        check(record(d.actionRules) && Object.keys(d.actionRules).every(key => ["prevent", "replaceWithAttack", "targetPolicy"].includes(key)), "Invalid status action rules.");
        check(d.actionRules.prevent === undefined || Array.isArray(d.actionRules.prevent) && d.actionRules.prevent.every(type => ["attack", "learned move", "use item", "run", "persuade"].includes(type)), "Unknown restricted action.");
        check(d.actionRules.replaceWithAttack === undefined || typeof d.actionRules.replaceWithAttack === "boolean", "Invalid action replacement.");
        check(d.actionRules.targetPolicy === undefined || ["self", "singleAlly", "singleEnemy"].includes(d.actionRules.targetPolicy), "Invalid status target policy.");
        const scripts = typeof ObjectScripts !== "undefined" ? ObjectScripts : require("./Scripting/ObjectScripts.js");
        d.scripts = scripts.copyOwner(d, `statusEffectDefinition:${d.id}`).scripts;
        check(Object.keys(d.scripts.events).every(name => events.includes(name)), "Unknown status script event.");
        return d;
    }
    return Object.freeze({ normalize, normalizeRules, coreStats, numericTraits, booleanTraits, events });
})();
if (typeof module !== "undefined" && module.exports) module.exports = StatusEffectDefinitions;
