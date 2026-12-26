"use strict";

/** World-authored combat presentation data, independent of battle mechanics. */
const BattlePresentationSchema = {
    effectProperties: Object.freeze([
        "translateX", "translateY", "rotation", "skewX", "skewY",
        "scaleX", "scaleY", "brightness", "contrast", "hueRotation",
        "invert", "opacity", "tintRed", "tintGreen", "tintBlue",
        "tintAmount",
    ]),
    // Editor input constraints, not migration-time restrictions: Worlds
    // created before these controls existed remain readable and editable.
    effectPropertyInputs: Object.freeze({
        brightness: Object.freeze({ minimum: 0 }),
        contrast: Object.freeze({ minimum: 0 }),
        invert: Object.freeze({ minimum: 0, maximum: 1, step: 0.1 }),
        opacity: Object.freeze({ minimum: 0, maximum: 1, step: 0.1 }),
        tintAmount: Object.freeze({ minimum: 0, maximum: 1, step: 0.1 }),
        tintRed: Object.freeze({ minimum: 0, maximum: 255, step: 1 }),
        tintGreen: Object.freeze({ minimum: 0, maximum: 255, step: 1 }),
        tintBlue: Object.freeze({ minimum: 0, maximum: 255, step: 1 }),
    }),
    outcomes: Object.freeze(["hit", "miss", "blocked"]),
    outcomeMedia(definition, hitResult) {
        if (!this.outcomes.includes(hitResult)) return { animation: null, effectId: null, soundId: null };
        return {
            animation: definition?.[hitResult + "Animation"] ?? null,
            effectId: definition?.[hitResult + "EffectId"] ?? null,
            soundId: definition?.[hitResult + "SoundId"] ?? null,
        };
    },
    defaults: Object.freeze([
        "basicAttackId", "persuasionId", "escapeId", "battleStartId",
        "battleEndId", "levelUpId", "statAllocationId",
    ]),
    isRecord(value) {
        return value !== null && typeof value === "object" &&
            !Array.isArray(value);
    },
    isId(value) {
        return typeof value === "string" &&
            /^[A-Za-z0-9_-]+$/.test(value) &&
            value !== "prototype" && !Object.hasOwn(Object.prototype, value);
    },
    optionalId(value, label) {
        if (value === undefined || value === null || value === "") {
            return null;
        }
        if (!this.isId(value)) {
            throw new TypeError(`${label} must be a valid ID.`);
        }
        return value;
    },
    normalizeEffect(definition) {
        if (!this.isRecord(definition) || !this.isId(definition.id) ||
            typeof definition.name !== "string" ||
            !definition.name.trim()) {
            throw new TypeError("Sprite Effect requires an ID and name.");
        }
        const durationMs = definition.durationMs;
        if (!Number.isFinite(durationMs) || durationMs <= 0 ||
            durationMs > 60000) {
            throw new TypeError("Sprite Effect duration must be 1–60000 ms.");
        }
        const interpolation = definition.interpolation ?? "smooth";
        if (!["smooth", "linear", "step"].includes(interpolation)) {
            throw new TypeError("Invalid Sprite Effect interpolation.");
        }
        const frames = definition.keyframes;
        if (!Array.isArray(frames) || frames.length < 2 ||
            frames.length > 256) {
            throw new TypeError("Sprite Effects require 2–256 keyframes.");
        }
        let previous = -1;
        const keyframes = frames.map((frame, index) => {
            if (!this.isRecord(frame) ||
                !Number.isFinite(frame.offset) ||
                frame.offset < 0 || frame.offset > 1 ||
                frame.offset <= previous) {
                throw new TypeError(`Invalid keyframe offset at ${index}.`);
            }
            previous = frame.offset;
            const normalized = { offset: frame.offset };
            for (const [name, value] of Object.entries(frame)) {
                if (name === "offset") {
                    continue;
                }
                if (!this.effectProperties.includes(name) ||
                    !Number.isFinite(value)) {
                    throw new TypeError(`Invalid keyframe property: ${name}`);
                }
                normalized[name] = value;
            }
            return normalized;
        });
        if (keyframes[0].offset !== 0 ||
            keyframes[keyframes.length - 1].offset !== 1) {
            throw new TypeError("Sprite Effects must start at 0 and end at 1.");
        }
        return {
            id: definition.id,
            name: definition.name.trim(),
            durationMs,
            interpolation,
            keyframes,
        };
    },
    normalizePresentation(definition) {
        if (!this.isRecord(definition) || !this.isId(definition.id) ||
            typeof definition.name !== "string" ||
            !definition.name.trim()) {
            throw new TypeError("Battle Presentation requires an ID and name.");
        }
        const impactEvent = definition.impactEvent ?? null;
        if (impactEvent !== null &&
            (typeof impactEvent !== "string" ||
                !/^[A-Za-z_][A-Za-z0-9_]*$/.test(impactEvent))) {
            throw new TypeError("Invalid impact event name.");
        }
        const reactions = {};
        for (const outcome of this.outcomes) {
            const animation = definition[outcome + "Animation"] ?? null;
            if (animation !== null && (typeof animation !== "string" || !/^[A-Za-z0-9_-]+$/.test(animation)))
                throw new TypeError(`Invalid ${outcome} animation name.`);
            reactions[outcome + "Animation"] = animation;
            reactions[outcome + "EffectId"] = this.optionalId(definition[outcome + "EffectId"], outcome + " effect");
            reactions[outcome + "SoundId"] = this.optionalId(definition[outcome + "SoundId"], outcome + " sound");
        }
        const authoredEvents = definition.eventEffects ?? [];
        if (!Array.isArray(authoredEvents) ||
            authoredEvents.length > 32) {
            throw new TypeError("Invalid additional cue reactions.");
        }
        const usedEvents = new Set();
        const eventEffects = authoredEvents.map(entry => {
            if (!this.isRecord(entry) ||
                typeof entry.event !== "string" ||
                !/^[A-Za-z_][A-Za-z0-9_]*$/.test(entry.event) ||
                usedEvents.has(entry.event)) {
                throw new TypeError("Invalid or duplicate cue reaction event.");
            }
            usedEvents.add(entry.event);
            const effectId = this.optionalId(entry.effectId,
                "Cue Sprite Effect");
            if (!effectId) {
                throw new TypeError("Cue reaction requires a Sprite Effect.");
            }
            return { event: entry.event, effectId };
        });
        return {
            id: definition.id,
            name: definition.name.trim(),
            eventEffects,
            overlayId: this.optionalId(definition.overlayId, "Overlay"),
            impactEvent,
            ...reactions,
        };
    },
    normalizeDefaults(value) {
        if (value === undefined || value === null) {
            value = {};
        }
        if (!this.isRecord(value) ||
            Object.keys(value).some(key => !this.defaults.includes(key))) {
            throw new TypeError("Invalid World battle presentation defaults.");
        }
        const result = {};
        for (const name of this.defaults) {
            result[name] = this.optionalId(value[name], name);
        }
        return result;
    },
    validateReferences(data) {
        const effects = data.spriteEffectDefinitions;
        const presentations = data.battlePresentationDefinitions;
        const overlays = data.viewportOverlayDefinitions;
        const checkPresentation = (id, where) => {
            if (id !== null && id !== undefined &&
                !Object.hasOwn(presentations, id)) {
                throw new TypeError(`${where} references missing Battle ` +
                    `Presentation '${id}'.`);
            }
        };
        for (const definition of Object.values(presentations)) {
            if (definition.overlayId &&
                !Object.hasOwn(overlays, definition.overlayId)) {
                throw new TypeError(`${definition.id} references missing ` +
                    `Viewport Overlay '${definition.overlayId}'.`);
            }
            if (definition.impactEvent && !definition.overlayId) {
                throw new TypeError(`${definition.id} has an impact event ` +
                    "but no overlay.");
            }
            if (definition.eventEffects.length && !definition.overlayId) {
                throw new TypeError(`${definition.id} has cue reactions ` +
                    "but no overlay.");
            }
            for (const entry of definition.eventEffects) {
                if (!overlays[definition.overlayId].cues?.some(cue =>
                    cue.event === entry.event)) {
                    throw new TypeError(`${definition.id} references missing ` +
                        `cue reaction event '${entry.event}'.`);
                }
                if (!Object.hasOwn(effects, entry.effectId)) {
                    throw new TypeError(`${definition.id} references missing ` +
                        `Sprite Effect '${entry.effectId}'.`);
                }
            }
            if (definition.impactEvent &&
                !overlays[definition.overlayId].cues?.some(cue =>
                    cue.event === definition.impactEvent)) {
                throw new TypeError(`${definition.id} references missing ` +
                    `impact event '${definition.impactEvent}'.`);
            }
            for (const field of this.outcomes.map(outcome => outcome + "EffectId")) {
                const effectId = definition[field];
                if (effectId && !Object.hasOwn(effects, effectId)) {
                    throw new TypeError(`${definition.id} references missing ` +
                        `Sprite Effect '${effectId}'.`);
                }
            }
            for (const outcome of this.outcomes) {
                const soundId = definition[outcome + "SoundId"];
                if (soundId && !Object.hasOwn(data.soundEffectDefinitions ?? {}, soundId))
                    throw new TypeError(`${definition.id} references missing Sound Effect '${soundId}'.`);
            }
        }
        for (const [field, id] of Object.entries(data.battlePresentationDefaults)) {
            checkPresentation(id, `World ${field}`);
        }
        const references = [
            [data.partyMemberDefinitions, "basicAttackPresentationId"],
            [data.weaponDefinitions, "attackPresentationId"],
            [data.moveDefinitions, "battlePresentationId"],
        ];
        for (const [definitions, field] of references) {
            for (const definition of Object.values(definitions)) {
                checkPresentation(definition[field],
                    `${definition.id}.${field}`);
            }
        }
        return true;
    },
};

if (typeof module !== "undefined" && module.exports) {
    module.exports = BattlePresentationSchema;
}
