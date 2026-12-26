"use strict";

/** Editor-only texture planning. Coordinates and palette order anchor the pattern.
 * Wall neighbors compare the same face; "all" compares every distinct face ID
 * of each neighboring wall. Open cells have no wall surface to compare.
 */
const TextureMixer = (() => {
    const faces = ["north", "east", "south", "west"];
    const key = (x, y) => `${x},${y}`;
    const hash = value => {
        let result = 2166136261;
        for (let index = 0; index < value.length; index++) {
            result = Math.imul(result ^ value.charCodeAt(index), 16777619);
        }
        result = Math.imul(result ^ (result >>> 16), 0x7feb352d);
        result = Math.imul(result ^ (result >>> 15), 0x846ca68b);
        return (result ^ (result >>> 16)) >>> 0;
    };

    function surfaceTextureIds(cell, surface = "floor", wallFace = "all") {
        if (! cell) return [];
        if (surface !== "wall") return [cell[`${surface}TextureId`] ?? null];
        if (! cell.isWall) return [];
        return [...new Set((wallFace === "all" ? faces : [wallFace])
            .map(face => cell.wallTextureIds?.[face] ?? null))];
    }

    function plan({ gameMap, coordinates = [], textureIds = [],
        surface = "floor", wallFace = "all", seed = null } = {}) {
        const palette = [...new Set(textureIds.filter(id =>
            typeof id === "string" && id.length > 0))];
        const eligible = new Map();
        for (const { x, y } of coordinates) {
            if (Number.isInteger(x) && Number.isInteger(y) && x >= 0 &&
                y >= 0 && x < gameMap?.width && y < gameMap?.height) {
                eligible.set(key(x, y), { x, y });
            }
        }
        const result = new Map();
        if (! palette.length) return result;
        const ordered = [...eligible.values()].sort((a, b) =>
            a.y - b.y || a.x - b.x);
        for (const { x, y } of ordered) {
            const coordinateKey = key(x, y);
            if (palette.length <= 2) {
                // Keep the phase fixed even at conflicting existing boundaries.
                result.set(coordinateKey, palette[(x + y + (seed === null ? 0 : hash(String(seed)) %
                    palette.length)) % palette.length]);
                continue;
            }
            const internal = new Map();
            const external = new Map();
            for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
                const nx = x + dx;
                const ny = y + dy;
                const neighborKey = key(nx, ny);
                if (eligible.has(neighborKey)) {
                    const id = result.get(neighborKey);
                    if (id !== undefined) internal.set(id,
                        (internal.get(id) ?? 0) + 1);
                } else if (nx >= 0 && ny >= 0 && nx < gameMap.width &&
                    ny < gameMap.height) {
                    for (const id of surfaceTextureIds(
                        gameMap.getCell(nx, ny), surface, wallFace)) {
                        external.set(id, (external.get(id) ?? 0) + 1);
                    }
                }
            }
            let best;
            let bestScore = Infinity;
            let bestTie = Infinity;
            for (const id of palette) {
                // Prefer no internal repeats, then the fewest boundary repeats.
                const score = (internal.get(id) ?? 0) * 5 +
                    (external.get(id) ?? 0);
                const tie = hash(seed === null ? `${coordinateKey}:${id}` :
                    `${seed}:${coordinateKey}:${id}`);
                if (score < bestScore || (score === bestScore && tie < bestTie)) {
                    best = id;
                    bestScore = score;
                    bestTie = tie;
                }
            }
            result.set(coordinateKey, best);
        }
        return result;
    }

    return Object.freeze({ plan, surfaceTextureIds });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = TextureMixer;
}
