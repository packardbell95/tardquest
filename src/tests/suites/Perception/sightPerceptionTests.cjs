"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadPerception() {
    const context = vm.createContext({
        console,
        structuredClone,
        performance,
        crypto: require("node:crypto").webcrypto,
    });
    const root = path.resolve(__dirname, "../../..");
    for (const filename of [
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Perception/EnvironmentPerception.js",
        "scripts/engine/Perception/SightPerceptionService.js",
        "scripts/engine/Perception/SensoryEventTracker.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    return {
        context,
        GameMap: vm.runInContext("GameMap", context),
        Sight: vm.runInContext("SightPerceptionService", context),
        Tracker: vm.runInContext("SensoryEventTracker", context),
    };
}

function createOpenMap(GameMap, width = 12, height = 12) {
    const map = new GameMap(width, height, { id: "sight_test" });
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            map.setCell(x, y, "floor", {
                ambientLight: { r: 1, g: 1, b: 1 },
                fogDensity: 0,
            });
        }
    }
    return map;
}

function observer(x, y, direction = 0, traits = {}) {
    const effective = {
        sightRange: 8,
        sightSensitivity: 2,
        fieldOfView: 90,
        ...traits,
    };
    return {
        id: "observer",
        x,
        y,
        direction,
        getEffectiveTrait: name => effective[name],
    };
}

test("sight classifications use exact authored threshold boundaries", () => {
    const { Sight } = loadPerception();
    const thresholds = { detectableThreshold: 0.2, clearThreshold: 0.7 };
    assert.equal(Sight.classify(0.199, thresholds), "hidden");
    assert.equal(Sight.classify(0.2, thresholds), "ambiguous");
    assert.equal(Sight.classify(0.699, thresholds), "ambiguous");
    assert.equal(Sight.classify(0.7, thresholds), "clear");
    assert.throws(() => Sight.normalizeThresholds({
        detectableThreshold: 0.8,
        clearThreshold: 0.7,
    }), /detectable < clear/);
});

test("observer-relative sight handles distance, FOV, and cardinal facing", () => {
    const { GameMap } = loadPerception();
    const map = createOpenMap(GameMap);
    const guard = observer(5, 5, 0);

    const north = map.observeCell(guard, 5, 2);
    assert.equal(north.inFieldOfView, true);
    assert.equal(north.lineOfSight, true);
    assert.equal(north.classification, "clear");
    assert.equal(map.observeCell(guard, 5, 8).inFieldOfView, false);

    guard.direction = 1;
    assert.equal(map.observeCell(guard, 8, 5).inFieldOfView, true);
    guard.direction = 2;
    assert.equal(map.observeCell(guard, 5, 8).inFieldOfView, true);
    guard.direction = 3;
    assert.equal(map.observeCell(guard, 2, 5).inFieldOfView, true);

    const boundary = map.observeCell(observer(5, 5, 0), 7, 3);
    assert.equal(boundary.inFieldOfView, true);
    const behind = map.observeCell(observer(5, 5, 0), 7, 7);
    assert.equal(behind.inFieldOfView, false);
    const allAround = observer(5, 5, 0, { fieldOfView: 360 });
    assert.equal(map.observeCell(allAround, 5, 8).inFieldOfView, true);
    assert.equal(map.observeCell(allAround, 5, 5).distance, 0);
});

test("line of sight exposes walls but blocks cells and corner seams behind them",
    () => {
        const { GameMap } = loadPerception();
        const map = createOpenMap(GameMap);
        const guard = observer(2, 5, 1, { fieldOfView: 180 });
        map.setCell(4, 5, "wall");
        assert.equal(map.observeCell(guard, 4, 5).lineOfSight, true);
        assert.equal(map.observeCell(guard, 5, 5).lineOfSight, false);

        map.setCell(4, 5, "floor");
        map.setCell(3, 4, "wall");
        map.setCell(4, 5, "wall");
        assert.equal(map.hasClearSightPath(3, 5, 4, 4), false);
    });

test("light sampling combines ambient, occluded dynamics, and pulse time", () => {
    const { GameMap } = loadPerception();
    const map = createOpenMap(GameMap);
    for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
            map.updateCell(x, y, { ambientLight: { r: 0, g: 0, b: 0 } });
        }
    }
    const source = {
        id: "lamp", isActive: true, environmentDynamics: [{ light: {
            red: 255, green: 255, blue: 255,
            intensity: 0.5, radius: 6, softness: 6,
            pulseAmount: 0.5, pulseSpeed: 1,
        } }],
    };
    map.addEntity(source, 2, 2, 0);
    const baseline = map.getLightLevelAt(3, 2, 0);
    const peak = map.getLightLevelAt(3, 2, 250);
    assert.ok(peak > baseline, JSON.stringify({ baseline, peak }));
    assert.ok(baseline >= 0 && peak <= 1);

    map.setCell(3, 2, "wall");
    assert.equal(map.getLightLevelAt(4, 2, 250), 0);
});

test("illumination extends perception while fog monotonically obscures it", () => {
    const { GameMap } = loadPerception();
    const map = createOpenMap(GameMap);
    const guard = observer(1, 5, 1, {
        sightRange: 3,
        sightSensitivity: 1,
        fieldOfView: 90,
    });
    const bright = map.observeCell(guard, 6, 5);
    assert.equal(bright.withinMaximumRange, true);
    assert.ok(bright.visibility >= GameMap.visibilityThreshold);

    map.updateCell(6, 5, { fogDensity: 0.2 });
    const lightFog = map.observeCell(guard, 6, 5);
    map.updateCell(6, 5, { fogDensity: 4 });
    const denseFog = map.observeCell(guard, 6, 5);
    assert.ok(lightFog.visibility < bright.visibility);
    assert.ok(denseFog.visibility < lightFog.visibility);
    assert.equal(denseFog.classification, "hidden");
});

test("fog obscurance integrates partial and multiple cells across the sight ray",
    () => {
        const { GameMap } = loadPerception();
        const map = createOpenMap(GameMap, 8, 5);
        const guard = observer(0, 1, 1, {
            sightRange: 8,
            sightSensitivity: 2,
            fieldOfView: 90,
        });
        const clear = map.observeCell(guard, 6, 1);

        map.updateCell(3, 1, { fogDensity: 1 });
        const intermediate = map.observeCell(guard, 6, 1);
        assert.ok(intermediate.visibility < clear.visibility,
            "fog in a clear target's sight path must reduce visibility");
        assert.ok(Math.abs(intermediate.obscurance - (1 - Math.exp(-1))) < 1e-9);

        map.updateCell(4, 1, { fogDensity: 1 });
        const multiple = map.observeCell(guard, 6, 1);
        assert.ok(multiple.obscurance > intermediate.obscurance);

        map.updateCell(3, 1, { fogDensity: 0 });
        map.updateCell(4, 1, { fogDensity: 0 });
        map.updateCell(6, 1, { fogDensity: 1 });
        const targetOnly = map.observeCell(guard, 6, 1);
        const halfCellObscurance = 1 - Math.exp(-0.5);
        assert.ok(Math.abs(targetOnly.obscurance - halfCellObscurance) < 1e-9,
            "target fog should apply only across the traversed half-cell");

        map.updateCell(6, 1, { fogDensity: 0 });
        assert.ok(Math.abs(map.observeCell(guard, 6, 1).visibility -
            clear.visibility) < 1e-9);
    });

test("dynamic fog updates sight without observer or target movement", () => {
    const { GameMap } = loadPerception();
    const map = createOpenMap(GameMap, 8, 5);
    const guard = observer(0, 1, 1, {
        sightRange: 8,
        sightSensitivity: 2,
        fieldOfView: 90,
    });
    map.addEntity({
        id: "pulsing_fog",
        isActive: true,
        environmentDynamics: [{ fog: {
            density: 1,
            radius: 1.5,
            softness: 0.5,
            pulseAmount: 0.75,
            pulseSpeed: 1,
        } }],
    }, 3, 1, 0);

    const baseline = map.observeCell(guard, 6, 1, { timeMs: 0 });
    const peak = map.observeCell(guard, 6, 1, { timeMs: 250 });
    assert.ok(peak.obscurance > baseline.obscurance);
    assert.ok(peak.visibility < baseline.visibility);
});

test("entity perception preserves references and transition tracker avoids spam",
    () => {
        const { GameMap, Tracker } = loadPerception();
        const map = createOpenMap(GameMap);
        const guard = observer(5, 5, 0);
        const target = { id: "target", x: 5, y: 3 };
        const result = map.observeEntity(guard, target);
        assert.equal(result.observer, guard);
        assert.equal(result.target, target);

        const tracker = new Tracker();
        assert.equal(tracker.update("pair", {
            classification: "hidden", visibility: 0,
        }, { silent: true }), null);
        assert.equal(tracker.update("pair", {
            classification: "ambiguous", visibility: 0.3,
        }).eventName, "sightEnter");
        assert.equal(tracker.update("pair", {
            classification: "ambiguous", visibility: 0.4,
        }), null);
        assert.equal(tracker.update("pair", {
            classification: "clear", visibility: 0.8,
        }).eventName, "sightChange");
        assert.equal(tracker.update("pair", {
            classification: "hidden", visibility: 0,
        }).eventName, "sightLeave");
    });

test("terrain sight skips unchanged memories but still checks changed cells",
    () => {
        const { GameMap } = loadPerception();
        const map = createOpenMap(GameMap, 15, 15);
        const guard = observer(7, 7, 0);
        const knowledge = new GameMap.Knowledge(map, guard, {
            mode: "snapshot",
        });
        const original = map.observeCell.bind(map);
        let sampled = 0;
        map.observeCell = (...args) => {
            sampled++;
            return original(...args);
        };

        assert.equal(knowledge.observeSight(map, guard), false);
        assert.equal(sampled, 0);
        map.setCell(7, 6, "wall");
        map.setCell(7, 8, "wall");
        assert.equal(knowledge.observeSight(map, guard), true);
        assert.equal(sampled, 2);
        assert.equal(knowledge.passable(7, 6), false);
        assert.equal(knowledge.passable(7, 8), true);

        guard.direction = 2;
        assert.equal(knowledge.observeSight(map, guard), true);
        assert.equal(sampled, 3);
        assert.equal(knowledge.passable(7, 8), false);

        const unknown = new GameMap.Knowledge(map, guard, { mode: "none" });
        assert.equal(unknown.observeSight(map, guard), true);
        assert.equal(unknown.cells[8 * map.width + 7], 2);
        assert.equal(unknown.cells[6 * map.width + 7], 0);
    }
);

test("classification-only perception matches full diagnostics", () => {
    const { GameMap } = loadPerception();
    const map = createOpenMap(GameMap, 15, 15);
    const guard = observer(7, 7, 0);
    map.setCell(6, 6, "wall");
    map.updateCell(7, 5, { fogDensity: 0.8 });
    for (const direction of [0, 1, 2, 3]) {
        guard.direction = direction;
        for (const target of [
            { x: 7, y: 4 }, { x: 6, y: 6 }, { x: 5, y: 5 },
            { x: 14, y: 14 }, { x: 7, y: 8 },
        ]) {
            const full = map.observeEntity(guard, target);
            const fast = map.observeEntity(guard, target, {
                classificationOnly: true,
            });
            assert.equal(fast.classification, full.classification);
        }
    }
});
