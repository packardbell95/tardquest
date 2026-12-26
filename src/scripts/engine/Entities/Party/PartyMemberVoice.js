"use strict";

/** Shared authored/runtime rules for SAM party-member voices. */
const PartyMemberVoice = (() => {
    const defaults = Object.freeze({
        pitch: 48,
        speed: 45,
        mouth: 163,
        throat: 160,
    });
    const ranges = Object.freeze({
        pitch: Object.freeze({ minimum: 0, maximum: 255 }),
        speed: Object.freeze({ minimum: 1, maximum: 255 }),
        mouth: Object.freeze({ minimum: 0, maximum: 255 }),
        throat: Object.freeze({ minimum: 0, maximum: 255 }),
    });

    function normalize(value = undefined) {
        if (value !== undefined && (value === null ||
            typeof value !== "object" || Array.isArray(value))) {
            throw new TypeError("Party member voice must be an object.");
        }
        const source = value ?? {};
        const unknown = Object.keys(source).find(name => ! (name in ranges));
        if (unknown) {
            throw new TypeError(
                `Unsupported party member voice property: ${unknown}.`
            );
        }
        const voice = { ...defaults, ...source };
        for (const [name, range] of Object.entries(ranges)) {
            const candidate = voice[name];
            if (! Number.isInteger(candidate) ||
                candidate < range.minimum || candidate > range.maximum) {
                throw new RangeError(
                    `Party member voice ${name} must be an integer from ` +
                    `${range.minimum} through ${range.maximum}.`
                );
            }
        }
        return voice;
    }

    function isValid(value) {
        try {
            normalize(value);
            return true;
        } catch {
            return false;
        }
    }

    return Object.freeze({ defaults, ranges, normalize, isValid });
})();

if (typeof module !== "undefined") {
    module.exports = PartyMemberVoice;
}
