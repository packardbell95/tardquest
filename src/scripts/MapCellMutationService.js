"use strict";

/** Validates and atomically applies authored runtime terrain/surface edits. */
class MapCellMutationService {
    #textureExists;

    constructor(options = {}) {
        this.#textureExists = options.textureExists ?? (() => true);
    }

    #isRecord(value) {
        return value !== null && typeof value === "object" &&
            ! Array.isArray(value);
    }

    #usesValidTextures(change) {
        const ids = [change.floorTextureId, change.ceilingTextureId];
        if (this.#isRecord(change.wallTextureIds)) {
            ids.push(...Object.values(change.wallTextureIds));
        }
        return ids.filter(id => id !== undefined && id !== null)
            .every(id => typeof id === "string" && this.#textureExists(id));
    }

    #isUnitValue(value) {
        return typeof value === "number" && Number.isFinite(value) &&
            value >= 0 && value <= 1;
    }

    #isFiniteInRange(value, minimum, maximum) {
        return typeof value === "number" && Number.isFinite(value) &&
            value >= minimum && value <= maximum;
    }

    #applyEnvironmentChange(gameMap, x, y, properties) {
        if (! gameMap?.inBounds?.(x, y) || ! Number.isInteger(x) ||
            ! Number.isInteger(y)) {
            return false;
        }
        const baseline = gameMap.getCell(x, y).toData();
        gameMap.updateCell(x, y, properties);
        gameMap.recordRuntimeCellOverride?.(x, y, baseline);
        return true;
    }

    setLighting(gameMap, x, y, red, green, blue) {
        if (! [red, green, blue].every(value => this.#isUnitValue(value))) {
            return false;
        }
        return this.#applyEnvironmentChange(gameMap, x, y, {
            ambientLight: { r: red, g: green, b: blue },
        });
    }

    setFog(gameMap, x, y, density, red, green, blue) {
        if (! [density, red, green, blue].every(
            value => this.#isUnitValue(value))) {
            return false;
        }
        return this.#applyEnvironmentChange(gameMap, x, y, {
            fogDensity: density,
            fogColor: { r: red, g: green, b: blue },
        });
    }

    setParticleDensity(gameMap, x, y, density) {
        if (! this.#isUnitValue(density)) return false;
        return this.#applyEnvironmentChange(gameMap, x, y, {
            atmosphericParticles: { density },
        });
    }

    setParticleColor(gameMap, x, y, red, green, blue) {
        if (! [red, green, blue].every(value => this.#isUnitValue(value))) {
            return false;
        }
        return this.#applyEnvironmentChange(gameMap, x, y, {
            atmosphericParticles: { color: { r: red, g: green, b: blue } },
        });
    }

    setParticleOpacity(gameMap, x, y, opacity) {
        if (! this.#isUnitValue(opacity)) return false;
        return this.#applyEnvironmentChange(gameMap, x, y, {
            atmosphericParticles: { opacity },
        });
    }

    setParticleSize(gameMap, x, y, size) {
        if (! this.#isFiniteInRange(size, 1, 16)) return false;
        return this.#applyEnvironmentChange(gameMap, x, y, {
            atmosphericParticles: { size },
        });
    }

    setParticleVerticalSpeed(gameMap, x, y, speed) {
        if (! this.#isFiniteInRange(speed, -8, 8)) return false;
        return this.#applyEnvironmentChange(gameMap, x, y, {
            atmosphericParticles: { verticalSpeed: speed },
        });
    }

    setParticleVelocity(gameMap, x, y, velocityX, velocityY) {
        if (! [velocityX, velocityY].every(value =>
            this.#isFiniteInRange(value, -8, 8))) return false;
        return this.#applyEnvironmentChange(gameMap, x, y, {
            atmosphericParticles: {
                horizontalVelocity: { x: velocityX, y: velocityY },
            },
        });
    }

    setParticleSway(gameMap, x, y, amplitude, frequency) {
        if (! this.#isFiniteInRange(amplitude, 0, 0.5) ||
            ! this.#isFiniteInRange(frequency, 0, 8)) return false;
        return this.#applyEnvironmentChange(gameMap, x, y, {
            atmosphericParticles: { sway: { amplitude, frequency } },
        });
    }

    clearParticles(gameMap, x, y) {
        return this.#applyEnvironmentChange(gameMap, x, y, {
            atmosphericParticles: { density: 0 },
        });
    }

    applyBatch(gameMap, changes, options = {}) {
        if (! gameMap || ! Array.isArray(changes) || changes.length === 0) {
            return false;
        }
        const occupied = new Set((options.actors ?? gameMap.entities ?? [])
            .filter(entity => entity?.isAlive !== false)
            .map(entity => `${entity.x},${entity.y}`));
        const entrances = [gameMap.getEntrance?.(),
            ...Object.values(gameMap.getNamedEntrances?.() ?? {})]
            .filter(Boolean)
            .map(point => `${point.x},${point.y}`);
        const protectedCoordinates = new Set([
            ...entrances,
            ...(options.protectedCoordinates ?? []).map(
                point => `${point.x},${point.y}`),
        ]);
        const seen = new Set();
        const prepared = [];
        for (const change of changes) {
            const key = `${change?.x},${change?.y}`;
            const typeIsValid = change?.type === undefined ||
                change.type === "floor" || change.type === "wall";
            if (! this.#isRecord(change) || ! gameMap.inBounds(
                change.x, change.y) || seen.has(key) || ! typeIsValid ||
                ! this.#usesValidTextures(change)) {
                return false;
            }
            const current = gameMap.getCell(change.x, change.y).toData();
            const nextType = change.type ?? current.type;
            const next = {
                ...current,
                ...structuredClone(change),
                type: nextType,
                isWall: change.type === undefined
                    ? current.isWall : change.type === "wall",
            };
            delete next.x;
            delete next.y;
            if (next.isWall && (occupied.has(key) ||
                protectedCoordinates.has(key))) {
                return false;
            }
            if (this.#isRecord(change.wallTextureIds)) {
                next.wallTextureIds = {
                    ...current.wallTextureIds,
                    ...change.wallTextureIds,
                };
            }
            prepared.push({ x: change.x, y: change.y, cell: next });
            seen.add(key);
        }
        for (const edit of prepared) {
            const baseline = gameMap.getCell(edit.x, edit.y).toData();
            gameMap.setCell(edit.x, edit.y, edit.cell.type, edit.cell);
            gameMap.recordRuntimeCellOverride?.(edit.x, edit.y, baseline);
        }
        return true;
    }

    reveal(gameMap, coordinates = null) {
        if (! gameMap) {
            return false;
        }
        if (coordinates === null) {
            gameMap.reveal();
            return true;
        }
        if (! Array.isArray(coordinates) || coordinates.some(point =>
            ! gameMap.inBounds(point?.x, point?.y))) {
            return false;
        }
        for (const point of coordinates) {
            gameMap.revealSpot(point.x, point.y, point.radius ?? 0);
        }
        return true;
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = MapCellMutationService;
}
