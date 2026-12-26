"use strict";

/** Pure sampling helpers shared by gameplay perception calculations. */
const EnvironmentPerception = (() => {
    const clamp = value => Math.max(0, Math.min(1, Number(value) || 0));

    function pulseMultiplier(component, timeMs = 0) {
        const amount = Math.max(0, Number(component?.pulseAmount ?? 0));
        if (amount === 0) {
            return 1;
        }
        const speed = Number(component?.pulseSpeed ?? 1);
        const pulse = Math.sin(Number(timeMs) * 0.001 * Math.PI * 2 * speed);
        return Math.max(0, 1 + pulse * amount);
    }

    function radialAmount(component, distance, timeMs = 0) {
        const radius = Math.max(0, Number(component?.radius ?? 1));
        if (radius === 0 || distance >= radius) {
            return 0;
        }
        const softness = Math.max(
            Number.EPSILON,
            Number(component?.softness ?? radius)
        );
        const edgeStart = Math.max(0, radius - softness);
        const amount = distance <= edgeStart
            ? 1
            : Math.max(0, 1 - (distance - edgeStart) / softness);
        return Math.max(0, amount * pulseMultiplier(component, timeMs));
    }

    function colorStrength(component) {
        return clamp(Math.max(
            Number(component?.red ?? 255),
            Number(component?.green ?? 255),
            Number(component?.blue ?? 255)
        ) / 255);
    }

    function combine(values) {
        const remaining = values.reduce(
            (remaining, value) => remaining * (1 - clamp(value)), 1
        );
        return clamp(1 - remaining);
    }

    /**
     * Integrate a cell-density field between two points. Coordinates are in
     * map space, so callers normally pass cell centers (x + 0.5, y + 0.5).
     * The grid traversal gives boundary cells their actual partial length.
     */
    function integrateGridTransmittance(
        startX,
        startY,
        endX,
        endY,
        densityAt
    ) {
        const differenceX = Number(endX) - Number(startX);
        const differenceY = Number(endY) - Number(startY);
        const distance = Math.hypot(differenceX, differenceY);
        if (! Number.isFinite(distance) || distance <= 0 ||
            typeof densityAt !== "function") {
            return 1;
        }

        let cellX = Math.floor(startX);
        let cellY = Math.floor(startY);
        const stepX = Math.sign(differenceX);
        const stepY = Math.sign(differenceY);
        const deltaX = stepX === 0 ? Infinity : Math.abs(1 / differenceX);
        const deltaY = stepY === 0 ? Infinity : Math.abs(1 / differenceY);
        let nextX = stepX > 0
            ? (cellX + 1 - startX) / differenceX
            : stepX < 0 ? (startX - cellX) / -differenceX : Infinity;
        let nextY = stepY > 0
            ? (cellY + 1 - startY) / differenceY
            : stepY < 0 ? (startY - cellY) / -differenceY : Infinity;
        let position = 0;
        let opticalDepth = 0;

        while (position < 1) {
            const boundary = Math.min(1, nextX, nextY);
            const segmentLength = Math.max(0, boundary - position) * distance;
            const density = Math.max(0, Number(densityAt(cellX, cellY)) || 0);
            opticalDepth += density * segmentLength;
            if (boundary >= 1) break;

            // Crossing a corner enters the diagonal cell directly. Advancing
            // both axes also avoids attributing length to a zero-width cell.
            if (nextX <= boundary + Number.EPSILON) {
                cellX += stepX;
                nextX += deltaX;
            }
            if (nextY <= boundary + Number.EPSILON) {
                cellY += stepY;
                nextY += deltaY;
            }
            position = boundary;
        }
        return Math.exp(-opticalDepth);
    }

    return Object.freeze({
        clamp,
        pulseMultiplier,
        radialAmount,
        colorStrength,
        combine,
        integrateGridTransmittance,
    });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = EnvironmentPerception;
}
