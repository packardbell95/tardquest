"use strict";

/** Assign authored texture IDs and transforms after map geometry is created.
 * All pseudo-random choices depend on the supplied seed, never the map ID.
 */
const MapAppearanceGenerator = (() => {
    const faces = ["north", "east", "south", "west"];
    const defaults = {
        floor: { direction: "north", flipHorizontal: false,
            flipVertical: false },
        ceiling: { direction: "north", flipHorizontal: false,
            flipVertical: false },
        wall: { rotation: 0, flipHorizontal: false, flipVertical: false },
    };

    function normalizePalettes(palettes = {}, available = null) {
        const allowed = available ? new Set(available) : null;
        return Object.fromEntries(["floor", "wall", "ceiling"].map(surface => [
            surface,
            [...new Set((Array.isArray(palettes[surface])
                ? palettes[surface] : []).filter(id =>
                typeof id === "string" && id.length > 0 &&
                (! allowed || allowed.has(id))))],
        ]));
    }

    function apply(gameMap, { seed = "", palettes = {} } = {}) {
        if (! gameMap) {
            return false;
        }
        const chosen = normalizePalettes(palettes);
        const coordinates = [];
        const wallCoordinates = [];
        for (let y = 0; y < gameMap.height; ++y) {
            for (let x = 0; x < gameMap.width; ++x) {
                const coordinate = { x, y };
                coordinates.push(coordinate);
                if (gameMap.getCell(x, y).isWall) {
                    wallCoordinates.push(coordinate);
                }
            }
        }
        const plans = Object.fromEntries([
            ["floor", coordinates], ["ceiling", coordinates],
            ["wall", wallCoordinates],
        ].map(([surface, points]) => [surface, TextureMixer.plan({
            gameMap, coordinates: points, textureIds: chosen[surface],
            surface, seed,
        })]));
        const transform = (surface, x, y, textureId, face = null) => {
            if (textureId === null) {
                return { ...defaults[surface] };
            }
            return SurfaceTransformRandomizer.resolve({
                mapId: seed, x, y, target: surface, face, textureId,
                transform: defaults[surface],
                randomizeRotation: true,
                randomizeFlips: true,
            });
        };

        for (const { x, y } of coordinates) {
            const key = `${x},${y}`;
            const floorTextureId = plans.floor.get(key) ?? null;
            const ceilingTextureId = plans.ceiling.get(key) ?? null;
            const changes = {
                floorTextureId,
                ceilingTextureId,
                floorTextureTransform: transform(
                    "floor", x, y, floorTextureId),
                ceilingTextureTransform: transform(
                    "ceiling", x, y, ceilingTextureId),
            };
            if (gameMap.getCell(x, y).isWall) {
                const wallTextureId = plans.wall.get(key) ?? null;
                changes.wallTextureIds = Object.fromEntries(faces.map(face =>
                    [face, wallTextureId]));
                changes.wallTextureTransforms = Object.fromEntries(
                    faces.map(face => [face, transform(
                        "wall", x, y, wallTextureId, face)]));
            }
            gameMap.updateCell(x, y, changes);
        }
        return true;
    }

    return Object.freeze({ apply, normalizePalettes });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = MapAppearanceGenerator;
}
