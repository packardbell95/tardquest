"use strict";

/** Applies engine and authored World policy to requests that create saves. */
class GameSavePolicy {
    static requestKinds = new Set(["manual", "quick", "automatic"]);
    static requestSources = new Set([
        "systemMenu", "keyboard", "item", "worldScript", "engine",
    ]);

    #getWorld;
    #getEngineRestriction;
    #evaluateSavePlan;

    constructor(options = {}) {
        for (const name of [
            "getWorld", "getEngineRestriction", "evaluateSavePlan",
        ]) {
            if (typeof options[name] !== "function") {
                throw new TypeError(`GameSavePolicy requires ${name}.`);
            }
        }
        this.#getWorld = options.getWorld;
        this.#getEngineRestriction = options.getEngineRestriction;
        this.#evaluateSavePlan = options.evaluateSavePlan;
    }

    normalizeRequest(request = {}) {
        const kind = request.kind ?? "manual";
        const source = request.source ?? "systemMenu";
        if (! GameSavePolicy.requestKinds.has(kind)) {
            throw new TypeError(`Unknown save request kind '${kind}'.`);
        }
        if (! GameSavePolicy.requestSources.has(source)) {
            throw new TypeError(`Unknown save request source '${source}'.`);
        }
        if (request.trigger !== undefined &&
            typeof request.trigger !== "string") {
            throw new TypeError("A save request trigger must be text.");
        }
        return Object.freeze({
            kind,
            source,
            trigger: request.trigger || false,
            mapId: request.mapId ?? false,
            regionId: request.regionId ?? false,
            requester: request.requester ?? false,
        });
    }

    evaluate(request = {}) {
        let context;
        try {
            context = this.normalizeRequest(request);
        } catch (error) {
            return this.#denied(error.message, null, "INVALID_REQUEST");
        }

        const engineRestriction = this.#getEngineRestriction(context);
        if (engineRestriction) {
            return this.#denied(
                engineRestriction,
                context,
                "ENGINE_RESTRICTION"
            );
        }

        const world = this.#getWorld();
        const settings = world?.savePolicy ?? {
            manual: true,
            quick: false,
            automaticSlots: 0,
        };
        const settingRestriction = this.#settingRestriction(settings, context);
        if (settingRestriction) {
            return this.#denied(settingRestriction, context,
                "WORLD_SETTING");
        }

        let script;
        try {
            script = this.#evaluateSavePlan(context);
        } catch (error) {
            return this.#denied(
                "The World save policy could not be evaluated.",
                context,
                error.code ?? "SAVE_PLAN_ERROR"
            );
        }
        if (! script || script.implemented === false) {
            return Object.freeze({ allowed: true, reason: null, context,
                code: "ALLOWED" });
        }
        if (script.error) {
            return this.#denied(
                "The World save policy could not be evaluated.",
                context,
                script.error.code ?? "SAVE_PLAN_ERROR"
            );
        }
        if (script.value === true) {
            return Object.freeze({ allowed: true, reason: null, context,
                code: "ALLOWED" });
        }
        if (script.value === false) {
            return this.#denied(
                "Saving is not allowed here.", context, "SAVE_PLAN_DENIED"
            );
        }
        if (typeof script.value === "string") {
            const reason = script.value.trim() || "Saving is not allowed here.";
            return this.#denied(reason, context, "SAVE_PLAN_DENIED");
        }
        return this.#denied(
            "The World save policy returned an invalid result.",
            context,
            "SAVE_PLAN_RESULT"
        );
    }

    getRestriction(request = {}) {
        const decision = this.evaluate(request);
        return decision.allowed ? null : decision.reason;
    }

    #settingRestriction(settings, context) {
        if (context.kind === "manual" && settings.manual !== true) {
            return "Manual saving is disabled for this World.";
        }
        if (context.kind === "quick" && settings.quick !== true) {
            return "Quick saving is disabled for this World.";
        }
        if (context.kind === "automatic" &&
            (! Number.isInteger(settings.automaticSlots) ||
                settings.automaticSlots < 1)) {
            return "Automatic saving is disabled for this World.";
        }
        return null;
    }

    #denied(reason, context, code) {
        return Object.freeze({
            allowed: false,
            reason,
            context,
            code,
        });
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = GameSavePolicy;
}
