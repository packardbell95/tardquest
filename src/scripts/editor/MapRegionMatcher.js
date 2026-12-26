"use strict";

/** Read-only, deterministic region matching for editor map tools. */
const MapRegionMatcher = (() => {
    const wallFaces = ["north", "east", "south", "west"];
    const stable = value => JSON.stringify(value);

    const terrainSignature = (cell, surface, matchBy, wallFace) => {
        if (matchBy === "surface") {
            if (surface === "wall") return Boolean(cell.isWall);
            if (surface === "ceiling") return cell.ceilingTextureId !== null;
            return true;
        }
        if (surface === "wall") {
            const faces = wallFace === "all" ? wallFaces : [wallFace];
            return stable(faces.map(face => matchBy === "exact"
                ? [cell.wallTextureIds?.[face] ?? null,
                    cell.wallTextureTransforms?.[face] ?? null]
                : cell.wallTextureIds?.[face] ?? null));
        }
        const textureProperty = `${surface}TextureId`;
        if (matchBy === "exact") {
            return stable([
                cell[textureProperty] ?? null,
                cell[`${surface}TextureTransform`] ?? null,
            ]);
        }
        return stable(cell[textureProperty] ?? null);
    };

    const clampUnit = (value, fallback = 0) => {
        const number = Number(value);
        return Number.isFinite(number)
            ? Math.min(1, Math.max(0, number)) : fallback;
    };
    const color = (value, fallback = 0) => [
        clampUnit(value?.r, fallback),
        clampUnit(value?.g, fallback),
        clampUnit(value?.b, fallback),
    ];
    const within = (first, second, tolerance) =>
        Math.abs(first - second) <= tolerance;
    const colorWithin = (first, second, tolerance) => first.every(
        (value, index) => within(value, second[index], tolerance)
    );
    const visibilityEpsilon = 1e-6;

    const effectValues = (cell, layer) => {
        if (layer === "lighting") {
            const rgb = color(cell.ambientLight, 1);
            return { color: rgb, brightness: Math.max(...rgb) };
        }
        if (layer === "fog") return {
            density: clampUnit(cell.fogDensity),
            color: color(cell.fogColor),
        };
        if (layer === "particles") return {
            density: clampUnit(cell.atmosphericParticles?.density),
            color: color(cell.atmosphericParticles?.color, 1),
            exact: stable(cell.atmosphericParticles ?? null),
        };
        return {};
    };

    const effectMatches = (seed, candidate, layer, matchBy, tolerance) => {
        const first = effectValues(seed, layer);
        const second = effectValues(candidate, layer);
        if (layer === "fog") {
            if (matchBy === "exact") return stable({
                density: first.density, color: first.color,
            }) === stable({ density: second.density, color: second.color });
            const densityMatches = within(
                first.density, second.density, tolerance
            );
            if (matchBy === "density") return densityMatches;
            const colorMatches = colorWithin(
                first.color, second.color, tolerance
            );
            if (matchBy === "color") return colorMatches;
            const bothInvisible = first.density <= visibilityEpsilon &&
                second.density <= visibilityEpsilon;
            return densityMatches && (bothInvisible || colorMatches);
        }
        if (layer === "lighting") {
            if (matchBy === "exact") {
                return stable(first.color) === stable(second.color);
            }
            const brightnessMatches = within(
                first.brightness, second.brightness, tolerance
            );
            if (matchBy === "brightness") return brightnessMatches;
            const colorMatches = colorWithin(
                first.color, second.color, tolerance
            );
            return matchBy === "color"
                ? colorMatches : colorMatches && brightnessMatches;
        }
        if (layer === "particles") {
            if (matchBy === "exact") return first.exact === second.exact;
            const densityMatches = within(
                first.density, second.density, tolerance
            );
            if (matchBy === "density") return densityMatches;
            const colorMatches = colorWithin(
                first.color, second.color, tolerance
            );
            if (matchBy === "color") return colorMatches;
            const bothInvisible = first.density <= visibilityEpsilon &&
                second.density <= visibilityEpsilon;
            return densityMatches && (bothInvisible || colorMatches);
        }
        return false;
    };

    function find(options = {}) {
        const gameMap = options.gameMap;
        const width = Number(gameMap?.width);
        const height = Number(gameMap?.height);
        const startX = Number(options.startX);
        const startY = Number(options.startY);
        const valid = Number.isInteger(width) && Number.isInteger(height) &&
            width > 0 && height > 0 && Number.isInteger(startX) &&
            Number.isInteger(startY) && startX >= 0 && startY >= 0 &&
            startX < width && startY < height &&
            typeof gameMap?.getCell === "function";
        if (! valid) return { coordinates: [], count: 0, domain: "invalid" };

        const seed = gameMap.getCell(startX, startY);
        if (! seed) return { coordinates: [], count: 0, domain: "invalid" };
        const layer = ["terrain", "lighting", "fog", "particles"]
            .includes(options.layer) ? options.layer : "terrain";
        const surface = ["floor", "wall", "ceiling"].includes(options.surface)
            ? options.surface : "floor";
        const selectedBoundary = layer === "terrain" &&
            options.boundary === "selected-textures";
        const excluded = new Set((options.selectedTextureIds ?? [])
            .filter(id => typeof id === "string" && id.length > 0));
        const mode = ! selectedBoundary && options.mode === "global"
            ? "global" : "contiguous";
        const connectivity = Number(options.connectivity) === 8 ? 8 : 4;
        const stopAtWalls = options.stopAtWalls !== false;
        const allowedMatchModes = layer === "terrain"
            ? ["surface", "texture", "exact"]
            : layer === "lighting"
                ? ["color", "brightness", "both", "exact"]
                : ["density", "color", "both", "exact"];
        const matchBy = allowedMatchModes.includes(options.matchBy)
            ? options.matchBy : layer === "terrain" ? "texture" : "both";
        const tolerance = clampUnit(options.tolerance, 0);
        const wallFace = wallFaces.includes(options.wallFace)
            ? options.wallFace : "all";
        const wallSurface = layer === "terrain" && surface === "wall";
        const hiddenWallSurface = layer === "terrain" &&
            (surface === "floor" || surface === "ceiling") && seed.isWall;
        if (wallSurface && ! seed.isWall) {
            return { coordinates: [], count: 0, domain: "open-no-wall" };
        }

        // A wall boundary compares the active face, or ANY face when all are
        // targeted. This mirrors the mixer's same-face neighbor read view.
        const isSelectedTexture = cell => surface === "wall"
            ? (wallFace === "all" ? wallFaces : [wallFace])
                .some(face => excluded.has(cell.wallTextureIds?.[face]))
            : excluded.has(cell[`${surface}TextureId`]);
        if (selectedBoundary && isSelectedTexture(seed)) {
            return { coordinates: [], count: 0,
                domain: "selected-texture-boundary" };
        }

        const seedSignature = layer === "terrain"
            ? terrainSignature(seed, surface, matchBy, wallFace) : null;
        const qualifies = cell => {
            if (! cell) return false;
            if (selectedBoundary) {
                if (isSelectedTexture(cell)) return false;
                if (hiddenWallSurface || wallSurface) return Boolean(cell.isWall);
                return ! stopAtWalls || ! cell.isWall;
            }
            if (hiddenWallSurface || wallSurface) return Boolean(cell.isWall) &&
                (hiddenWallSurface || terrainSignature(
                    cell, surface, matchBy, wallFace) === seedSignature);
            if (layer === "terrain") {
                if (stopAtWalls && (surface === "floor" ||
                    surface === "ceiling") && cell.isWall) return false;
                return terrainSignature(cell, surface, matchBy, wallFace) ===
                    seedSignature;
            }
            return effectMatches(seed, cell, layer, matchBy, tolerance);
        };
        const domain = hiddenWallSurface
            ? (mode === "global" ? "wall-global" : "wall-connected")
            : wallSurface
                ? (mode === "global" ? "wall-global" : "wall-connected")
                : mode === "global"
                    ? "global"
                    : layer === "terrain" && stopAtWalls &&
                        (surface === "floor" || surface === "ceiling")
                        ? "open-connected"
                        : `${layer}-connected`;
        const matched = new Uint8Array(width * height);

        if (mode === "global") {
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    if (qualifies(gameMap.getCell(x, y))) {
                        matched[y * width + x] = 1;
                    }
                }
            }
        } else if (qualifies(seed)) {
            const visited = new Uint8Array(width * height);
            const queue = new Int32Array(width * height);
            let head = 0;
            let tail = 0;
            const startIndex = startY * width + startX;
            visited[startIndex] = 1;
            queue[tail++] = startIndex;
            const directions = connectivity === 8
                ? [[0, -1], [1, 0], [0, 1], [-1, 0],
                    [1, -1], [1, 1], [-1, 1], [-1, -1]]
                : [[0, -1], [1, 0], [0, 1], [-1, 0]];
            while (head < tail) {
                const index = queue[head++];
                const x = index % width;
                const y = Math.floor(index / width);
                matched[index] = 1;
                for (const [dx, dy] of directions) {
                    const nx = x + dx;
                    const ny = y + dy;
                    if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
                        continue;
                    }
                    const nextIndex = ny * width + nx;
                    if (visited[nextIndex]) continue;
                    const preventsTerrainCornerCutting = layer === "terrain" &&
                        (surface === "floor" || surface === "ceiling") &&
                        stopAtWalls && ! hiddenWallSurface;
                    if (dx !== 0 && dy !== 0 &&
                        preventsTerrainCornerCutting) {
                        const first = gameMap.getCell(x + dx, y);
                        const second = gameMap.getCell(x, y + dy);
                        if (first?.isWall && second?.isWall) continue;
                    }
                    if (! qualifies(gameMap.getCell(nx, ny))) continue;
                    visited[nextIndex] = 1;
                    queue[tail++] = nextIndex;
                }
            }
        }

        const coordinates = [];
        for (let index = 0; index < matched.length; index++) {
            if (matched[index]) coordinates.push({
                x: index % width,
                y: Math.floor(index / width),
            });
        }
        return { coordinates, count: coordinates.length, domain };
    }

    return Object.freeze({ find });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = MapRegionMatcher;
}
