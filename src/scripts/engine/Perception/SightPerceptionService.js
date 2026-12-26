"use strict";

/** Canonical, renderer-independent observer-relative visual perception. */
const SightPerceptionService = (() => {
    const classifications = Object.freeze({
        HIDDEN: "hidden",
        AMBIGUOUS: "ambiguous",
        CLEAR: "clear",
    });
    const defaultThresholds = Object.freeze({
        detectableThreshold: 0.2,
        clearThreshold: 0.7,
    });

    function normalizeThresholds(value = {}) {
        const detectableThreshold = Number(
            value.detectableThreshold ?? defaultThresholds.detectableThreshold
        );
        const clearThreshold = Number(
            value.clearThreshold ?? defaultThresholds.clearThreshold
        );
        if (! Number.isFinite(detectableThreshold) ||
            ! Number.isFinite(clearThreshold) ||
            detectableThreshold < 0 || detectableThreshold > 1 ||
            clearThreshold < 0 || clearThreshold > 1 ||
            clearThreshold <= detectableThreshold) {
            throw new TypeError(
                "Sight thresholds require 0 <= detectable < clear <= 1."
            );
        }
        return { detectableThreshold, clearThreshold };
    }

    function classify(visibility, thresholds = defaultThresholds) {
        const normalized = normalizeThresholds(thresholds);
        if (visibility < normalized.detectableThreshold) {
            return classifications.HIDDEN;
        }
        return visibility < normalized.clearThreshold
            ? classifications.AMBIGUOUS
            : classifications.CLEAR;
    }

    function trait(observer, name, fallback) {
        const value = observer?.leader?.getEffectiveTrait?.(name) ??
            observer?.getEffectiveTrait?.(name) ?? observer?.[name] ?? fallback;
        return Number(value);
    }

    function inFieldOfView(observer, targetX, targetY) {
        const differenceX = targetX - observer.x;
        const differenceY = targetY - observer.y;
        if (differenceX === 0 && differenceY === 0) {
            return true;
        }
        const fieldOfView = trait(observer, "fieldOfView", 90);
        if (fieldOfView >= 360) {
            return true;
        }
        if (! Number.isFinite(fieldOfView) || fieldOfView <= 0) {
            return false;
        }
        const facing = -90 + 90 * (((Number(observer.direction) || 0) % 4 + 4) % 4);
        const bearing = Math.atan2(differenceY, differenceX) * 180 / Math.PI;
        const difference = Math.abs(((bearing - facing + 540) % 360) - 180);
        return difference <= fieldOfView / 2 + Number.EPSILON;
    }

    function hiddenResult(observer, targetX, targetY, distance = Infinity) {
        return {
            visibility: 0,
            classification: classifications.HIDDEN,
            visible: false,
            distance,
            inFieldOfView: false,
            lineOfSight: false,
            withinMaximumRange: false,
            lightLevel: 0,
            obscurance: 0,
            unassistedVisibility: 0,
            illuminatedVisibility: 0,
            observerX: observer?.x ?? null,
            observerY: observer?.y ?? null,
            targetX,
            targetY,
        };
    }

    function observeCell(map, observer, targetX, targetY, options = {}) {
        const valid = map?.inBounds?.(targetX, targetY) &&
            Number.isFinite(observer?.x) && Number.isFinite(observer?.y);
        const distance = valid
            ? Math.hypot(targetX - observer.x, targetY - observer.y)
            : Infinity;
        if (! valid) {
            return hiddenResult(observer, targetX, targetY, distance);
        }
        const sightRange = trait(observer, "sightRange", 0);
        const sightSensitivity = trait(observer, "sightSensitivity", 1);
        const maximumRange = map.getSightVisibilityRange(sightRange);
        const withinMaximumRange = distance < maximumRange || distance === 0;
        const fieldOfView = inFieldOfView(observer, targetX, targetY);
        const lineOfSight = withinMaximumRange && fieldOfView &&
            map.hasClearSightPath(observer.x, observer.y, targetX, targetY);
        const thresholds = options.thresholds ?? map.sightThresholds ??
            defaultThresholds;
        // Routing only needs the classification; a target outside the sight
        // geometry cannot become clear through light or fog.
        if (options.classificationOnly && ! lineOfSight) {
            return { classification: classify(0, thresholds) };
        }
        const timeMs = Number(options.timeMs ?? 0);
        const unobscuredVisibility = map.getSightVisibilityAt(
            observer.x, observer.y, targetX, targetY,
            sightRange, sightSensitivity, timeMs
        );
        const obscurance = typeof map.getFogObscuranceAlongRay === "function"
            ? map.getFogObscuranceAlongRay(
                observer.x, observer.y, targetX, targetY, timeMs
            )
            : map.getFogObscuranceAt(targetX, targetY, timeMs, distance);
        const visibility = lineOfSight
            ? Math.max(0, Math.min(1, unobscuredVisibility * (1 - obscurance)))
            : 0;
        const classification = classify(visibility, thresholds);
        if (options.classificationOnly) {
            return { classification };
        }
        const lightLevel = map.getLightLevelAt(targetX, targetY, timeMs);
        const unassistedVisibility = map.constructor
            .getUnassistedSightVisibility(distance, sightRange, sightSensitivity);
        const illuminatedVisibility = Math.max(
            0, unobscuredVisibility - unassistedVisibility
        );
        return {
            visibility,
            classification,
            visible: classification !== classifications.HIDDEN,
            distance,
            inFieldOfView: fieldOfView,
            lineOfSight,
            withinMaximumRange,
            lightLevel,
            obscurance,
            unassistedVisibility,
            illuminatedVisibility,
            observerX: observer.x,
            observerY: observer.y,
            targetX,
            targetY,
        };
    }

    function observeEntity(map, observer, target, options = {}) {
        const result = observeCell(map, observer, target?.x, target?.y, options);
        return { ...result, observer, target: target ?? null };
    }

    return Object.freeze({
        classifications,
        defaultThresholds,
        normalizeThresholds,
        classify,
        inFieldOfView,
        observeCell,
        observeEntity,
    });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = SightPerceptionService;
}
