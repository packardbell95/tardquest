"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {
    MinimapConfiguration,
    MinimapRenderer,
} = require("../../../scripts/Minimap.js");

const root = path.resolve(__dirname, "../../..");

function createMap(width = 12, height = 5) {
    const context = vm.createContext({ console, structuredClone });
    for (const filename of [
        "scripts/engine/Perception/EnvironmentPerception.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    const GameMap = vm.runInContext("GameMap", context);
    return { GameMap, map: new GameMap(width, height) };
}

function darken(map) {
    for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
            map.updateCell(x, y, {
                ambientLight: { r: 0, g: 0, b: 0 },
            });
        }
    }
}

function lightCorridor(map, fromX, toX, y, intensity = 1) {
    for (let x = fromX; x <= toX; x++) {
        map.updateCell(x, y, { ambientLight: {
            r: intensity, g: intensity, b: intensity,
        } });
    }
}

test("isolated bright explored cells remain explored across a dark gap", () => {
    const { GameMap, map } = createMap();
    const observer = { x: 1, y: 1 };
    const target = { x: 8, y: 1 };
    darken(map);
    map.conceal();
    map.revealSpot(target.x, target.y);
    map.updateCell(target.x, target.y, {
        ambientLight: { r: 1, g: 1, b: 1 },
    });

    assert.ok(map.getSightVisibilityAt(
        observer.x, observer.y, target.x, target.y, 3, 1
    ) >= GameMap.visibilityThreshold);
    assert.equal(map.hasClearSightPath(
        observer.x, observer.y, target.x, target.y
    ), true);
    map.revealFieldOfView(observer.x, observer.y, 3, 1, 1000);
    assert.equal(map.isCurrentlyVisible(target.x, target.y), false);
    assert.equal(map.isExplored(target.x, target.y), true);

    const renderer = Object.create(MinimapRenderer.prototype);
    renderer.gameMap = map;
    renderer.getEntityDefinition = () => null;
    renderer.getPlayer = () => null;
    assert.equal(renderer.getSemanticState(target.x, target.y),
        MinimapConfiguration.states.EXPLORED);
    const entity = { id: "remote", x: target.x, y: target.y, isActive: true };
    assert.equal(renderer.entityIsVisible(entity), false);
});

test("continuous illumination restores long-range minimap visibility", () => {
    const { map } = createMap();
    const observer = { x: 1, y: 1 };
    const target = { x: 8, y: 1 };
    darken(map);
    map.conceal();
    map.updateCell(target.x, target.y, {
        ambientLight: { r: 1, g: 1, b: 1 },
    });
    map.revealFieldOfView(observer.x, observer.y, 3);
    assert.equal(map.isCurrentlyVisible(target.x, target.y), false);
    assert.equal(map.isExplored(target.x, target.y), false);

    lightCorridor(map, observer.x + 1, target.x, observer.y);
    map.revealFieldOfView(observer.x, observer.y, 3);
    assert.equal(map.isCurrentlyVisible(target.x, target.y), true);

    map.updateCell(5, observer.y, {
        ambientLight: { r: 0, g: 0, b: 0 },
    });
    map.revealFieldOfView(observer.x, observer.y, 3);
    assert.equal(map.isCurrentlyVisible(target.x, target.y), false);
    assert.equal(map.isExplored(target.x, target.y), true);
});

test("a dynamic light must illuminate the path, not only the destination",
    () => {
    const { map } = createMap();
    const observer = { x: 1, y: 1 };
    const target = { x: 8, y: 1 };
    darken(map);
    map.conceal();
    const light = {
        id: "light",
        isActive: true,
        environmentDynamics: [{ light: {
            red: 255,
            green: 255,
            blue: 255,
            intensity: 1,
            radius: 9,
            softness: 1,
            visibilityDistance: 10,
        } }],
    };
    map.addEntity(light, observer.x, observer.y);
    map.revealFieldOfView(observer.x, observer.y, 3, 1, 500);
    assert.equal(map.isCurrentlyVisible(target.x, target.y), true);

    light.environmentDynamics[0].light.radius = 4;
    map.updateCell(target.x, target.y, {
        ambientLight: { r: 1, g: 1, b: 1 },
    });
    map.revealFieldOfView(observer.x, observer.y, 3, 1, 500);
    assert.equal(map.isCurrentlyVisible(target.x, target.y), false);
});

test("fog can truncate an otherwise visible corridor", () => {
    const { map } = createMap();
    const observer = { x: 1, y: 1 };
    const target = { x: 8, y: 1 };
    map.conceal();
    map.updateCell(4, observer.y, { fogDensity: 10 });
    map.revealFieldOfView(observer.x, observer.y, 3, 1, 1000);
    assert.equal(map.isCurrentlyVisible(target.x, target.y), false);

    map.updateCell(4, observer.y, { fogDensity: 0 });
    map.revealFieldOfView(observer.x, observer.y, 3, 1, 1000);
    assert.equal(map.isCurrentlyVisible(target.x, target.y), true);
});

test("near darkness stays traversable and threshold equality is accepted", () => {
    const { GameMap, map } = createMap(8, 5);
    const observer = { x: 1, y: 1 };
    darken(map);
    map.conceal();
    map.revealFieldOfView(observer.x, observer.y, 5);
    assert.equal(map.isCurrentlyVisible(2, 1), true);
    assert.equal(map.isCurrentlyVisible(4, 1), true);

    const calls = new Map();
    map.getMinimapSightVisibilityAt = (_ox, _oy, x, y) => {
        const key = `${x},${y}`;
        calls.set(key, (calls.get(key) ?? 0) + 1);
        if (x === 5) return GameMap.visibilityThreshold - 1e-9;
        if (x === 4) return GameMap.visibilityThreshold;
        return 1;
    };
    map.revealFieldOfView(observer.x, observer.y, 3);
    assert.equal(map.isCurrentlyVisible(4, 1), true);
    assert.equal(map.isCurrentlyVisible(5, 1), false);
    assert.equal(map.isCurrentlyVisible(6, 1), false);
    assert.ok([...calls.values()].every(count => count === 1));
});

test("static minimap sight is reused until relevant state changes", () => {
    const { map } = createMap();
    const sample = map.getMinimapSightVisibilityAt.bind(map);
    let sampled = 0;
    map.getMinimapSightVisibilityAt = (...args) => {
        sampled++;
        return sample(...args);
    };
    map.revealFieldOfView(1, 1, 3);
    assert.ok(sampled > 0);
    const revision = map.getMinimapCellRevision(1, 1);
    const firstSampleCount = sampled;
    const walker = { id: "walker", isActive: true };
    map.addEntity(walker, 8, 2);
    walker.x = 7;
    map.entityMoved(walker, 8, 2);
    map.revealFieldOfView(1, 1, 3);
    assert.equal(sampled, firstSampleCount);
    assert.equal(map.getMinimapCellRevision(1, 1), revision);

    // Even direct edits to an exposed cell invalidate the cached sight field.
    map.getCell(4, 1).fogDensity = 10;
    map.revealFieldOfView(1, 1, 3);
    assert.ok(sampled > firstSampleCount);
    assert.equal(map.isCurrentlyVisible(8, 1), false);
    map.getCell(4, 1).fogDensity = 0;
    map.revealFieldOfView(1, 1, 3);
    assert.equal(map.isCurrentlyVisible(8, 1), true);

    map.setCell(4, 1, "wall");
    map.revealFieldOfView(1, 1, 3);
    assert.equal(map.isCurrentlyVisible(8, 1), false);
    map.setCell(4, 1, "floor");
    map.revealFieldOfView(1, 1, 3);
    assert.equal(map.isCurrentlyVisible(8, 1), true);

    // A restored/cleared visibility flag is restored without sampling again.
    const beforeConceal = sampled;
    map.conceal();
    map.revealFieldOfView(1, 1, 3);
    assert.equal(sampled, beforeConceal);
    assert.equal(map.isCurrentlyVisible(8, 1), true);
});

test("moving or newly attached dynamic fog bypasses static sight reuse", () => {
    const { map } = createMap();
    const source = { id: "fog", isActive: true, environmentDynamics: [] };
    map.addEntity(source, 4, 1);
    map.revealFieldOfView(1, 1, 3, 1, 0);
    assert.equal(map.isCurrentlyVisible(8, 1), true);
    source.environmentDynamics.push({
        fog: { density: 10, radius: 1.5, softness: 1 },
    });
    map.revealFieldOfView(1, 1, 3, 1, 0);
    assert.equal(map.isCurrentlyVisible(8, 1), false);
    source.environmentDynamics.length = 0;
    map.revealFieldOfView(1, 1, 3, 1, 0);
    assert.equal(map.isCurrentlyVisible(8, 1), true);
});
