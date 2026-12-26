"use strict";

/** Editor-only, paint-time orientations. No mutable state or traversal inputs.
 * Map ID, coordinates, surface, face, and the selected texture ID anchor each
 * result. Separate salts keep rotation and the two flips independent.
 */
const SurfaceTransformRandomizer = (() => {
    const directions = ["north", "east", "south", "west"];

    function hash(value) {
        let result = 2166136261;
        for (let index = 0; index < value.length; ++index) {
            result = Math.imul(result ^ value.charCodeAt(index), 16777619);
        }
        result = Math.imul(result ^ (result >>> 16), 0x7feb352d);
        result = Math.imul(result ^ (result >>> 15), 0x846ca68b);
        return (result ^ (result >>> 16)) >>> 0;
    }

    function resolve({ mapId, x, y, target, face = null, textureId = null,
        transform, randomizeRotation = false, randomizeFlips = false }) {
        const result = { ...transform };
        if (! randomizeRotation && ! randomizeFlips) return result;
        const key = JSON.stringify([mapId ?? "", x, y, target, face, textureId]);
        if (randomizeRotation) {
            const rotation = hash(`${key}:rotation`) % 4;
            if (target === "wall") result.rotation = rotation * 90;
            else result.direction = directions[rotation];
        }
        if (randomizeFlips) {
            result.flipHorizontal = Boolean(hash(`${key}:horizontal`) & 1);
            result.flipVertical = Boolean(hash(`${key}:vertical`) & 1);
        }
        return result;
    }

    return Object.freeze({ resolve });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = SurfaceTransformRandomizer;
}
