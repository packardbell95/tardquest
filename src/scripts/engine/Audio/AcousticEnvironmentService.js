"use strict";

/**
 * Renderer- and audio-backend-independent local acoustic analysis.
 * Geometry metrics are calculated separately from the SAM reverb mapping so
 * other audio renderers can reuse the same environmental model later.
 */
const AcousticEnvironmentService = (() => {
    const directions = Object.freeze([
        Object.freeze([0, -1]), Object.freeze([1, -1]),
        Object.freeze([1, 0]), Object.freeze([1, 1]),
        Object.freeze([0, 1]), Object.freeze([-1, 1]),
        Object.freeze([-1, 0]), Object.freeze([-1, -1]),
    ]);
    const defaults = Object.freeze({
        sampleRadius: 12,
        densityRadius: 4,
        transitionDurationMs: 250,
        immediateTransitionAmount: 0.4,
    });
    const neutralProfile = Object.freeze({
        wetGain: 0,
        dryGain: 1,
        delayTimeSeconds: 0,
        decay: 0,
        totalDelays: 0,
        lowpassFilterCutoffHz: 22050,
    });
    const continuousProfileFields = Object.freeze([
        "wetGain", "dryGain", "delayTimeSeconds", "decay",
        "lowpassFilterCutoffHz",
    ]);
    const clamp = (value, minimum = 0, maximum = 1) =>
        Math.max(minimum, Math.min(maximum, Number(value) || 0));
    const round = (value, places = 6) => {
        const scale = 10 ** places;
        return Math.round(value * scale) / scale;
    };
    const isMap = map => map && typeof map.inBounds === "function" &&
        typeof map.getCell === "function";

    function options(value = {}) {
        const normalized = {
            sampleRadius: Number(value.sampleRadius ?? defaults.sampleRadius),
            densityRadius: Number(value.densityRadius ?? defaults.densityRadius),
            transitionDurationMs: Number(value.transitionDurationMs ??
                defaults.transitionDurationMs),
            immediateTransitionAmount: Number(
                value.immediateTransitionAmount ??
                defaults.immediateTransitionAmount
            ),
        };
        if (! Number.isInteger(normalized.sampleRadius) ||
            normalized.sampleRadius < 1 || normalized.sampleRadius > 32 ||
            ! Number.isInteger(normalized.densityRadius) ||
            normalized.densityRadius < 1 || normalized.densityRadius > 16 ||
            ! Number.isFinite(normalized.transitionDurationMs) ||
            normalized.transitionDurationMs < 0 ||
            ! Number.isFinite(normalized.immediateTransitionAmount) ||
            normalized.immediateTransitionAmount < 0 ||
            normalized.immediateTransitionAmount > 1) {
            throw new RangeError("Invalid acoustic environment options.");
        }
        return normalized;
    }

    function coordinate(listener) {
        const x = Math.floor(Number(listener?.x));
        const y = Math.floor(Number(listener?.y));
        if (! Number.isInteger(x) || ! Number.isInteger(y)) {
            throw new TypeError("An acoustic listener coordinate is required.");
        }
        return { x, y };
    }

    function isWall(map, x, y) {
        return ! map.inBounds(x, y) || map.getCell(x, y).isWall === true;
    }

    function directionalSamples(map, origin, radius) {
        return directions.map(([dx, dy]) => {
            for (let step = 1; step <= radius; step++) {
                const x = origin.x + dx * step;
                const y = origin.y + dy * step;
                if (isWall(map, x, y)) {
                    return Object.freeze({
                        distance: step - 1,
                        wallDistance: step,
                        blocked: true,
                    });
                }
            }
            return Object.freeze({
                distance: radius,
                wallDistance: radius,
                blocked: false,
            });
        });
    }

    function nearbyWallDensity(map, origin, radius) {
        let walls = 0;
        let samples = 0;
        for (let y = origin.y - radius; y <= origin.y + radius; y++) {
            for (let x = origin.x - radius; x <= origin.x + radius; x++) {
                if (x === origin.x && y === origin.y) continue;
                samples++;
                if (isWall(map, x, y)) walls++;
            }
        }
        return samples ? walls / samples : 0;
    }

    function analyze(map, listener, requestedOptions = {}) {
        if (! isMap(map)) {
            throw new TypeError("A map with wall-query helpers is required.");
        }
        const settings = options(requestedOptions);
        const origin = coordinate(listener);
        const rays = directionalSamples(map, origin, settings.sampleRadius);
        const distances = rays.map(ray => ray.distance);
        const distanceTotal = distances.reduce((sum, value) => sum + value, 0);
        const averageDistance = distanceTotal / distances.length;
        const openness = clamp(averageDistance / settings.sampleRadius);
        const blockedFraction = rays.filter(ray => ray.blocked).length /
            rays.length;
        const variance = distances.reduce((sum, distance) =>
            sum + (distance - averageDistance) ** 2, 0) / distances.length;
        const directionalVariance = clamp(
            Math.sqrt(variance) / settings.sampleRadius
        );
        const wallDensity = nearbyWallDensity(
            map, origin, settings.densityRadius
        );
        const enclosure = clamp(
            blockedFraction * 0.65 + (1 - openness) * 0.35
        );
        const ceilingHeight = Math.max(1, Number(map.ceilingHeight) || 1);
        const ceilingScale = clamp((ceilingHeight - 1) / 7);
        const roomScale = clamp(openness * 0.75 + ceilingScale * 0.25);
        const reflectionDensity = clamp(
            enclosure * 0.5 + wallDensity * 0.35 +
            (1 - openness) * 0.15
        );
        return Object.freeze({
            origin: Object.freeze(origin),
            sampleRadius: settings.sampleRadius,
            directionalDistances: Object.freeze(distances),
            minimumDistance: Math.min(...distances),
            maximumDistance: Math.max(...distances),
            averageDistance: round(averageDistance),
            blockedFraction: round(blockedFraction),
            wallDensity: round(wallDensity),
            directionalVariance: round(directionalVariance),
            openness: round(openness),
            enclosure: round(enclosure),
            roomScale: round(roomScale),
            reflectionDensity: round(reflectionDensity),
            ceilingHeight,
        });
    }

    function profileFromMetrics(metrics) {
        if (! metrics || typeof metrics !== "object") {
            throw new TypeError("Acoustic environment metrics are required.");
        }
        const enclosure = clamp(metrics.enclosure);
        const roomScale = clamp(metrics.roomScale);
        const reflectionDensity = clamp(metrics.reflectionDensity);
        if (enclosure < 0.02) return neutralProfile;
        const wetGain = clamp(
            enclosure * (0.08 + reflectionDensity * 0.2), 0, 0.25
        );
        return Object.freeze({
            wetGain: round(wetGain),
            dryGain: round(clamp(1 - wetGain * 0.2, 0.9, 1)),
            delayTimeSeconds: round(clamp(
                0.006 + roomScale * 0.039, 0.006, 0.045
            )),
            decay: round(clamp(
                0.05 + enclosure * (0.1 + roomScale * 0.38), 0, 0.5
            )),
            totalDelays: Math.max(1, Math.min(4,
                Math.round(1 + reflectionDensity * 3))),
            lowpassFilterCutoffHz: Math.round(clamp(
                21000 - reflectionDensity * 6500 - enclosure * 1500,
                10000,
                22050
            )),
        });
    }

    function interpolateProfile(first, second, amount) {
        const alpha = clamp(amount);
        const profile = {};
        for (const field of continuousProfileFields) {
            profile[field] = round(
                first[field] + (second[field] - first[field]) * alpha
            );
        }
        profile.totalDelays = Math.round(
            first.totalDelays +
            (second.totalDelays - first.totalDelays) * alpha
        );
        return Object.freeze(profile);
    }

    function createTracker(requestedOptions = {}) {
        const settings = options(requestedOptions);
        const clock = typeof requestedOptions.clock === "function"
            ? requestedOptions.clock
            : () => typeof performance !== "undefined"
                ? performance.now()
                : Date.now();
        let record = null;
        let analysisCount = 0;

        const keyFor = (map, listener) => {
            const origin = coordinate(listener);
            return `${map.id ?? "map"}:${origin.x},${origin.y}:` +
                `${map.revision ?? 0}:${map.ceilingHeight ?? 1}`;
        };
        const updateCurrent = now => {
            if (! record) return null;
            const elapsed = Math.max(0, now - record.transitionStartedAtMs);
            const durationAmount = settings.transitionDurationMs === 0
                ? 1 : clamp(elapsed / settings.transitionDurationMs);
            const amount = Math.max(
                settings.immediateTransitionAmount,
                durationAmount
            );
            record.profile = interpolateProfile(
                record.transitionFrom, record.rawProfile, amount
            );
            return record.profile;
        };
        const refresh = (map, listener) => {
            if (! isMap(map)) {
                throw new TypeError("A map with wall-query helpers is required.");
            }
            const key = keyFor(map, listener);
            const now = clock();
            if (record?.map === map && record.key === key) {
                return updateCurrent(now);
            }
            const metrics = analyze(map, listener, settings);
            const rawProfile = profileFromMetrics(metrics);
            const previous = record?.profile ?? rawProfile;
            record = {
                map, key, metrics, rawProfile,
                transitionFrom: previous,
                transitionStartedAtMs: now,
                profile: previous,
            };
            analysisCount++;
            return updateCurrent(now);
        };
        return Object.freeze({
            getProfile: refresh,
            getMetrics(map, listener) {
                refresh(map, listener);
                return record.metrics;
            },
            inspect(map, listener) {
                refresh(map, listener);
                return Object.freeze({
                    key: record.key,
                    metrics: record.metrics,
                    rawProfile: record.rawProfile,
                    profile: record.profile,
                    analysisCount,
                });
            },
            invalidate() { record = null; },
            get analysisCount() { return analysisCount; },
        });
    }

    /**
     * Cache a final, source-centered acoustic target. Unlike createTracker(),
     * this never interpolates from the last queried origin; Web Audio owns the
     * short audible transition when a voice is updated.
     */
    function createProfileCache(requestedOptions = {}) {
        const settings = options(requestedOptions);
        let record = null;
        let analysisCount = 0;
        const keyFor = (map, source) => {
            const origin = coordinate(source);
            return `${origin.x},${origin.y}:` +
                `${map.revision ?? 0}:${map.ceilingHeight ?? 1}:` +
                `${settings.sampleRadius}:${settings.densityRadius}`;
        };
        const refresh = (map, source) => {
            if (! isMap(map)) {
                throw new TypeError("A map with wall-query helpers is required.");
            }
            const key = keyFor(map, source);
            if (record?.map === map && record.key === key) {
                return record.profile;
            }
            const metrics = analyze(map, source, settings);
            record = { map, key, metrics,
                profile: profileFromMetrics(metrics) };
            analysisCount++;
            return record.profile;
        };
        return Object.freeze({
            getProfile: refresh,
            inspect(map, source) {
                refresh(map, source);
                return Object.freeze({ ...record, analysisCount });
            },
            invalidate() { record = null; },
            get analysisCount() { return analysisCount; },
        });
    }

    return Object.freeze({
        defaults, neutralProfile, analyze, profileFromMetrics,
        interpolateProfile, createTracker, createProfileCache,
    });
})();

if (typeof module !== "undefined") {
    module.exports = AcousticEnvironmentService;
}
