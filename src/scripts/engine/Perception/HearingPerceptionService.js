"use strict";

/** Converts a physical sound signal into one listener's perceived response. */
const HearingPerceptionService = (() => {
    const perceptualAudioEpsilon = 0.001;
    const clampUnit = value => Math.max(0, Math.min(1, Number(value) || 0));

    function listenerTrait(listener, name, fallback) {
        return Number(listener?.leader?.getEffectiveTrait?.(name) ??
            listener?.getEffectiveTrait?.(name) ?? listener?.[name] ?? fallback);
    }

    function getTraits(listener) {
        const hearingRange = Math.max(0,
            listenerTrait(listener, "hearingRange", 0));
        const hearingSensitivity = Math.max(0,
            listenerTrait(listener, "hearingSensitivity", 1));
        return Object.freeze({ hearingRange, hearingSensitivity });
    }

    function smoothstep(value) {
        const normalized = clampUnit(value);
        return normalized * normalized * (3 - 2 * normalized);
    }

    function getHearingResponse({ signalAmplitude = 0,
        effectiveDistance = Infinity, hearingRange = 0,
        hearingSensitivity = 1 } = {}) {
        const signal = clampUnit(signalAmplitude);
        const range = Math.max(0, Number(hearingRange) || 0);
        const sensitivity = Math.max(0, Number(hearingSensitivity) || 0);
        const distance = Math.max(0, Number(effectiveDistance));
        const withinRange = signal > 0 && range > 0 &&
            Number.isFinite(distance) && distance < range;
        const normalizedDistance = withinRange ? distance / range : 1;
        const rangeGain = withinRange ? 1 - smoothstep(normalizedDistance) : 0;
        const perceivedAmplitude = clampUnit(signal * rangeGain * sensitivity);
        return Object.freeze({
            signalAmplitude: signal,
            effectiveDistance: distance,
            hearingRange: range,
            hearingSensitivity: sensitivity,
            normalizedDistance,
            rangeGain,
            perceivedAmplitude,
            audible: perceivedAmplitude >= perceptualAudioEpsilon,
        });
    }

    function perceive(signalAmplitude, effectiveDistance, listener) {
        return getHearingResponse({ signalAmplitude, effectiveDistance,
            ...getTraits(listener) });
    }

    return Object.freeze({ perceptualAudioEpsilon, getTraits,
        getHearingResponse, perceive });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = HearingPerceptionService;
}
