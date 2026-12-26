"use strict";

const SoundHearingPerception =
    typeof HearingPerceptionService !== "undefined"
        ? HearingPerceptionService
        : (typeof require === "function"
            ? require("./HearingPerceptionService.js")
            : null);

/** Calculates source/environment signal before listener hearing is applied. */
const SoundPropagationService = (() => {
    let sequence = 0;
    const directions = Object.freeze(["north", "east", "south", "west"]);
    const deltas = Object.freeze([[0, -1], [1, 0], [0, 1], [-1, 0]]);
    const defaults = Object.freeze({
        defaultTurnFactor: 0.85,
        defaultWallTransmission: 0.25,
        rearMuffleEnabled: true,
    });
    const spatialDefaults = Object.freeze({
        loudness: 1,
        propagationMode: "environment",
        reverbInfluence: 0.15,
    });
    const clamp = value => Math.max(0, Math.min(1, Number(value) || 0));

    function normalizeTags(tags = []) {
        if (! Array.isArray(tags) || tags.some(tag =>
            typeof tag !== "string" || tag.trim() === "")) {
            throw new TypeError("Sound tags must be non-empty strings.");
        }
        return [...new Set(tags.map(tag => tag.trim()))];
    }

    class MaxHeap {
        #values = [];
        #sequence = 0;
        get size() { return this.#values.length; }
        #higher(first, second) {
            return first.value.amplitude > second.value.amplitude ||
                first.value.amplitude === second.value.amplitude &&
                first.sequence < second.sequence;
        }
        push(value) {
            const entry = { value, sequence: this.#sequence++ };
            this.#values.push(entry);
            let index = this.#values.length - 1;
            while (index > 0) {
                const parent = Math.floor((index - 1) / 2);
                if (! this.#higher(entry, this.#values[parent])) break;
                this.#values[index] = this.#values[parent];
                index = parent;
            }
            this.#values[index] = entry;
        }
        pop() {
            if (! this.#values.length) return null;
            const first = this.#values[0];
            const last = this.#values.pop();
            if (this.#values.length && last) {
                let index = 0;
                while (true) {
                    const left = index * 2 + 1;
                    if (left >= this.#values.length) break;
                    const right = left + 1;
                    const child = right < this.#values.length &&
                        this.#higher(this.#values[right], this.#values[left])
                        ? right : left;
                    if (! this.#higher(this.#values[child], last)) break;
                    this.#values[index] = this.#values[child];
                    index = child;
                }
                this.#values[index] = last;
            }
            return first.value;
        }
    }

    function normalizeDefaults(value = {}) {
        const result = {
            defaultTurnFactor: Number(value.defaultTurnFactor ??
                defaults.defaultTurnFactor),
            defaultWallTransmission: Number(value.defaultWallTransmission ??
                defaults.defaultWallTransmission),
            rearMuffleEnabled: value.rearMuffleEnabled ??
                defaults.rearMuffleEnabled,
        };
        if ([result.defaultTurnFactor, result.defaultWallTransmission]
            .some(number => ! Number.isFinite(number) || number < 0 ||
                number > 1) || typeof result.rearMuffleEnabled !== "boolean") {
            throw new TypeError("Invalid hearing configuration.");
        }
        return result;
    }

    function normalizeSpatial(spatial = {}) {
        if (! spatial || typeof spatial !== "object" || Array.isArray(spatial)) {
            throw new TypeError("Invalid spatial sound configuration.");
        }
        const properties = new Set([
            "diegetic", "baseAmplitude", "loudness", "propagationMode",
            "distanceLoss", "turnFactor", "wallTransmission",
            "minimumAudibleAmplitude", "reverbInfluence",
        ]);
        if (Object.keys(spatial).some(property => ! properties.has(property))) {
            throw new TypeError("Invalid spatial sound configuration.");
        }
        const result = {
            loudness: Number(spatial.loudness ?? spatial.baseAmplitude ??
                spatialDefaults.loudness),
            propagationMode: spatial.propagationMode ??
                spatialDefaults.propagationMode,
            reverbInfluence: Number(spatial.reverbInfluence ??
                spatialDefaults.reverbInfluence),
        };
        if (! ["environment", "direct"].includes(result.propagationMode) ||
            [result.loudness, result.reverbInfluence].some(number =>
                ! Number.isFinite(number) || number < 0 || number > 1)) {
            throw new TypeError("Invalid spatial sound configuration.");
        }
        return result;
    }

    function createEmission(map, soundId, x, y, options = {}) {
        if (! map?.inBounds?.(x, y) || typeof soundId !== "string" || !soundId) {
            return null;
        }
        const spatial = normalizeSpatial(options.spatial);
        return Object.freeze({
            id: `soundEvent_${++sequence}`,
            soundId,
            category: options.category ?? null,
            mapId: map.id,
            source: Object.freeze({ x, y }),
            sourceEntity: options.sourceEntity ?? null,
            amplitude: clamp(options.amplitude ?? spatial.loudness),
            spatial: Object.freeze(spatial),
            environment: Object.freeze(normalizeDefaults(options.hearing)),
            tags: Object.freeze(normalizeTags(options.tags)),
        });
    }

    function arrivalDirection(stepDirection) {
        return directions[(stepDirection + 2) % 4];
    }

    function relativeDirection(arrival, facing = 0) {
        const arrivalIndex = directions.indexOf(arrival);
        if (arrivalIndex < 0) return "same";
        return ["front", "right", "back", "left"][(arrivalIndex -
            (((Number(facing) || 0) % 4 + 4) % 4) + 4) % 4];
    }

    function relativeBearing(sourceX, sourceY, listener) {
        const dx = sourceX - listener.x;
        const dy = sourceY - listener.y;
        if (dx === 0 && dy === 0) return 0;
        const bearing = Math.atan2(dx, -dy);
        const facing = (((Number(listener.direction) || 0) % 4 + 4) % 4) *
            Math.PI / 2;
        return Math.max(-1, Math.min(1, Math.sin(bearing - facing)));
    }

    function propagationBounds(listeners) {
        if (listeners === undefined) return Infinity;
        return listeners.reduce((maximum, listener) => Math.max(maximum,
            SoundHearingPerception.getTraits(listener).hearingRange), 0);
    }

    function environment(map, emission, listeners) {
        const states = new Map();
        const directionalStates = new Map();
        const maximumDistance = propagationBounds(listeners);
        const queue = new MaxHeap();
        queue.push({ x: emission.source.x, y: emission.source.y,
            amplitude: emission.amplitude, pathDistance: 0, pathCost: 0,
            direction: null, arrivalDirection: "same", turns: 0,
            predecessorX: null, predecessorY: null });
        while (queue.size) {
            const state = queue.pop();
            const key = `${state.x},${state.y}`;
            const directionalKey = `${key},${state.direction ?? "source"}`;
            if ((directionalStates.get(directionalKey) ?? -1) >=
                state.amplitude) continue;
            directionalStates.set(directionalKey, state.amplitude);
            if ((states.get(key)?.amplitude ?? -1) < state.amplitude) {
                states.set(key, state);
            }
            if (state.pathDistance >= maximumDistance) continue;
            for (let direction = 0; direction < 4; direction++) {
                const [dx, dy] = deltas[direction];
                const x = state.x + dx;
                const y = state.y + dy;
                if (! map.inBounds(x, y) || map.getCell(x, y).isWall) continue;
                const turned = state.direction !== null &&
                    state.direction !== direction;
                const amplitude = state.amplitude * (turned
                    ? emission.environment.defaultTurnFactor : 1);
                // Traversal is bounded by listener range (or the finite map).
                // Do not discard a weak physical signal before a highly
                // sensitive listener has had a chance to perceive it.
                if (amplitude <= 0) continue;
                queue.push({ x, y, amplitude,
                    pathDistance: state.pathDistance + 1,
                    pathCost: state.pathCost + 1 + Number(turned),
                    direction, arrivalDirection: arrivalDirection(direction),
                    turns: state.turns + Number(turned),
                    predecessorX: state.x, predecessorY: state.y });
            }
        }
        return states;
    }

    function wallCrossings(map, source, target) {
        const steps = Math.max(Math.abs(target.x - source.x),
            Math.abs(target.y - source.y));
        let walls = 0;
        for (let step = 1; step <= steps; step++) {
            const x = Math.round(source.x + (target.x - source.x) * step / steps);
            const y = Math.round(source.y + (target.y - source.y) * step / steps);
            if (map.getCell(x, y).isWall) walls++;
        }
        return walls;
    }

    function direct(map, emission, x, y) {
        const distance = Math.hypot(x - emission.source.x,
            y - emission.source.y);
        const walls = wallCrossings(map, emission.source, { x, y });
        const amplitude = emission.amplitude * Math.pow(
            emission.environment.defaultWallTransmission, walls
        );
        const bearing = Math.abs(x - emission.source.x) >=
            Math.abs(y - emission.source.y)
            ? (x > emission.source.x ? 3 : 1)
            : (y > emission.source.y ? 0 : 2);
        return { x, y, amplitude, pathDistance: distance, pathCost: distance,
            arrivalDirection: x === emission.source.x && y === emission.source.y
                ? "same" : directions[bearing], turns: 0,
            predecessorX: emission.source.x, predecessorY: emission.source.y };
    }

    function propagate(map, emission, options = {}) {
        return emission.spatial.propagationMode === "environment"
            ? environment(map, emission, options.listeners)
            : null;
    }

    function perceive(map, emission, listener, propagation = null) {
        const state = emission.spatial.propagationMode === "environment"
            ? propagation?.get(`${listener.x},${listener.y}`) ?? null
            : direct(map, emission, listener.x, listener.y);
        const response = SoundHearingPerception.perceive(
            state?.amplitude ?? 0,
            state?.pathDistance ?? Infinity,
            listener
        );
        const audible = Boolean(state && response.audible);
        const apparentX = state?.predecessorX ?? emission.source.x;
        const apparentY = state?.predecessorY ?? emission.source.y;
        return Object.freeze({ audible,
            amplitude: response.signalAmplitude,
            perceivedAmplitude: response.perceivedAmplitude,
            propagatedAmplitude: response.signalAmplitude,
            rangeGain: response.rangeGain,
            hearingRange: response.hearingRange,
            hearingSensitivity: response.hearingSensitivity,
            recognition: audible ? "recognized" : "inaudible",
            recognized: audible,
            soundId: audible ? emission.soundId : null,
            tags: Object.freeze(audible ? [...emission.tags] : []),
            source: emission.source,
            listener: Object.freeze({ x: listener.x, y: listener.y }),
            sourceX: emission.source.x, sourceY: emission.source.y,
            listenerX: listener.x, listenerY: listener.y,
            pathDistance: state?.pathDistance ?? Infinity,
            pathCost: state?.pathCost ?? Infinity,
            arrivalDirection: state?.arrivalDirection ?? "none",
            relativeDirection: state
                ? relativeDirection(state.arrivalDirection, listener.direction)
                : "none",
            relativeBearing: state
                ? relativeBearing(apparentX, apparentY, listener) : 0,
            turns: state?.turns ?? 0,
            reflectionCount: state?.turns ?? 0,
            propagationMode: emission.spatial.propagationMode,
            soundEventId: emission.id,
            sourceEntity: emission.sourceEntity });
    }

    return Object.freeze({ defaults, spatialDefaults, directions,
        normalizeDefaults, normalizeTags,
        normalizeSpatial, createEmission, relativeDirection, relativeBearing, propagate,
        perceive });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = SoundPropagationService;
}
