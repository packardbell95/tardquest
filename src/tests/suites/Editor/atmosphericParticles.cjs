"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "../../..");
const plain = value => JSON.parse(JSON.stringify(value));

function setup() {
    const context = vm.createContext({ console, structuredClone });
    for (const filename of [
        "scripts/engine/Scripting/BAStard.js",
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/engine/Scripting/BAStardProgramCache.js",
        "scripts/CorridorTagger.js",
        "scripts/EntityMovementPlanner.js",
        "scripts/Map.js",
        "scripts/engine/Entities/Party/PartyMemberVoice.js",
        "scripts/engine/Entities/Party/PartyMemberMoves.js",
        "scripts/SpriteDefinitionSchema.js",
        "scripts/BattlePresentationSchema.js", "scripts/engine/Battle/BattleAccuracy.js", "scripts/World.js",
        "scripts/editor/Editor.js",
        "scripts/editor/SpriteEditorSupport.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    const { Editor, GameMap } = vm.runInContext("({ Editor, GameMap })",
        context);
    const gameMap = new GameMap(5, 5);
    Editor.getCurrentMap = () => gameMap;
    Editor.renderMapCell = () => {};
    Editor.refreshMapCellInspector = () => {};
    Editor.updateParticleEditingControls = () => {};
    Editor.setPrimaryMapBrush = brush => { Editor.lastBrush = brush; };
    return { Editor, gameMap, context };
}

test("particle editor defaults initialize the brush without changing cells",
    () => {
    const { Editor, gameMap } = setup();
    assert.deepEqual(plain(Editor.mapEditing.particles), {
        density: 0.1,
        color: "#3584e4",
        opacity: 0.5,
        size: 8,
        verticalSpeed: 4,
        horizontalDirection: 45,
        horizontalSpeed: 3,
        swayAmplitude: 0,
        swayFrequency: 0,
    });
    Editor.setParticleBrushFromControls();
    assert.equal(gameMap.getCell(2, 2).atmosphericParticles.density, 0);
    const brush = Editor.lastBrush.value.atmosphericParticles;
    assert.equal(brush.size, 8);
    assert.ok(Math.abs(brush.horizontalVelocity.x - 3 / Math.sqrt(2)) <
        1e-9);
    assert.ok(Math.abs(brush.horizontalVelocity.y + 3 / Math.sqrt(2)) <
        1e-9);
});

test("particle direction controls use compass angles and round trip", () => {
    const { Editor, gameMap } = setup();
    const expected = new Map([
        [0, { x: 0, y: -3 }],
        [90, { x: 3, y: 0 }],
        [180, { x: 0, y: 3 }],
        [270, { x: -3, y: 0 }],
        [45, { x: 3 / Math.sqrt(2), y: -3 / Math.sqrt(2) }],
    ]);
    for (const [direction, velocity] of expected) {
        Editor.mapEditing.particles.horizontalDirection = direction;
        Editor.mapEditing.particles.horizontalSpeed = 3;
        Editor.setParticleBrushFromControls();
        const actual = Editor.lastBrush.value.atmosphericParticles
            .horizontalVelocity;
        assert.ok(Math.abs(actual.x - velocity.x) < 1e-9, `${direction}° x`);
        assert.ok(Math.abs(actual.y - velocity.y) < 1e-9, `${direction}° y`);
        gameMap.updateCell(2, 2, { atmosphericParticles: {
            horizontalVelocity: actual,
        } });
        Editor.sampleAtmosphericParticles(2, 2);
        assert.ok(Math.abs(
            Editor.mapEditing.particles.horizontalDirection - direction
        ) < 1e-9, `${direction}° direction`);
        assert.ok(Math.abs(
            Editor.mapEditing.particles.horizontalSpeed - 3
        ) < 1e-9, `${direction}° speed`);
    }
});

test("sampling zero horizontal speed preserves the current direction", () => {
    const { Editor, gameMap } = setup();
    Editor.mapEditing.particles.horizontalDirection = 123;
    gameMap.updateCell(2, 2, { atmosphericParticles: {
        horizontalVelocity: { x: 0, y: 0 },
    } });
    Editor.sampleAtmosphericParticles(2, 2);
    assert.equal(Editor.mapEditing.particles.horizontalDirection, 123);
    assert.equal(Editor.mapEditing.particles.horizontalSpeed, 0);
});

test("particle brush blends every authored field", () => {
    const { Editor, gameMap } = setup();
    const target = {
        density: 1,
        color: { r: 0, g: 0.5, b: 1 },
        opacity: 0.5,
        size: 5,
        verticalSpeed: -4,
        horizontalVelocity: { x: 2, y: -2 },
        sway: { amplitude: 0.4, frequency: 4 },
    };
    Editor.paintAtmosphericParticles(2, 2, {
        value: { atmosphericParticles: target },
    }, 0.5);
    assert.deepEqual(plain(gameMap.getCell(2, 2).atmosphericParticles), {
        density: 0.5,
        color: { r: 0.5, g: 0.75, b: 1 },
        opacity: 0.75,
        size: 3,
        verticalSpeed: -2,
        horizontalVelocity: { x: 1, y: -1 },
        sway: { amplitude: 0.2, frequency: 2 },
    });
});

test("particle eraser reduces density and preserves latent style", () => {
    const { Editor, gameMap } = setup();
    gameMap.updateCell(2, 2, { atmosphericParticles: {
        density: 0.8, color: { r: 0.1, g: 0.2, b: 0.3 }, opacity: 0.6,
        size: 6, verticalSpeed: 2,
        horizontalVelocity: { x: -1, y: 2 },
        sway: { amplitude: 0.3, frequency: 5 },
    } });
    const before = plain(gameMap.getCell(2, 2).atmosphericParticles);
    Editor.eraseAtmosphericParticles(2, 2, 0.25);
    const after = plain(gameMap.getCell(2, 2).atmosphericParticles);
    assert.ok(Math.abs(after.density - 0.6) < 1e-9);
    assert.deepEqual({ ...after, density: before.density }, before);
});

test("velocity vectors blend diagonally and eyedropper reconstructs controls",
    () => {
    const { Editor, gameMap } = setup();
    gameMap.updateCell(2, 2, { atmosphericParticles: {
        density: 1,
        horizontalVelocity: { x: 1, y: 0 },
    } });
    const target = plain(gameMap.getCell(2, 2).atmosphericParticles);
    target.horizontalVelocity = { x: 0, y: -1 };
    Editor.paintAtmosphericParticles(2, 2, {
        value: { atmosphericParticles: target },
    }, 0.5);
    const velocity = gameMap.getCell(2, 2).atmosphericParticles
        .horizontalVelocity;
    assert.equal(velocity.x, 0.5);
    assert.equal(velocity.y, -0.5);

    Editor.sampleAtmosphericParticles(2, 2);
    assert.ok(Math.abs(Editor.mapEditing.particles.horizontalDirection - 45) <
        1e-9);
    assert.ok(Math.abs(Editor.mapEditing.particles.horizontalSpeed -
        Math.SQRT1_2) < 1e-9);
    const sampledVelocity = Editor.lastBrush.value.atmosphericParticles
        .horizontalVelocity;
    assert.ok(Math.abs(sampledVelocity.x - 0.5) < 1e-9);
    assert.ok(Math.abs(sampledVelocity.y + 0.5) < 1e-9);
});

test("overlapping soft strokes retain smooth intermediate particle fields",
    () => {
    const { Editor, gameMap } = setup();
    const fastSmall = { atmosphericParticles: {
        density: 1,
        color: { r: 0, g: 0.25, b: 1 },
        opacity: 1,
        size: 1,
        verticalSpeed: 8,
        horizontalVelocity: { x: 2, y: 0 },
        sway: { amplitude: 0, frequency: 0 },
    } };
    const slowLarge = { atmosphericParticles: {
        density: 0.5,
        color: { r: 1, g: 1, b: 1 },
        opacity: 0.5,
        size: 7,
        verticalSpeed: 0,
        horizontalVelocity: { x: 0, y: -2 },
        sway: { amplitude: 0.4, frequency: 4 },
    } };

    Editor.paintAtmosphericParticles(1, 2, { value: fastSmall }, 1);
    Editor.paintAtmosphericParticles(2, 2, { value: fastSmall }, 1);
    Editor.paintAtmosphericParticles(2, 2, { value: slowLarge }, 0.5);
    Editor.paintAtmosphericParticles(3, 2, { value: slowLarge }, 1);

    const left = gameMap.getCell(1, 2).atmosphericParticles;
    const overlap = gameMap.getCell(2, 2).atmosphericParticles;
    const right = gameMap.getCell(3, 2).atmosphericParticles;
    assert.equal(left.size, 1);
    assert.equal(right.size, 7);
    assert.equal(overlap.size, 4);
    assert.equal(overlap.verticalSpeed, 4);
    assert.deepEqual(plain(overlap.horizontalVelocity), { x: 1, y: -1 });
    assert.deepEqual(plain(overlap.color), { r: 0.5, g: 0.625, b: 1 });
    assert.equal(overlap.sway.amplitude, 0.2);
    assert.equal(overlap.sway.frequency, 2);
});

test("particle map markers use bounded cell-relative geometry", () => {
    const { Editor, gameMap, context } = setup();
    const created = [];
    context.document = {
        createElement() {
            const properties = new Map();
            const element = {
                textContent: "",
                children: [],
                appendChild(child) { this.children.push(child); },
                classList: { add(value) { element.className = value; } },
                style: {
                    setProperty(name, value) { properties.set(name, value); },
                    getPropertyValue(name) { return properties.get(name); },
                },
            };
            created.push(element);
            return element;
        },
    };
    const cellElement = { appendChild(value) { this.child = value; } };
    gameMap.updateCell(2, 2, { atmosphericParticles: {
        density: 1, opacity: 0.5, size: 16,
    } });
    Editor.renderMapCellAtmosphericParticles(
        cellElement,
        gameMap.getCell(2, 2)
    );
    assert.equal(created.length, 2);
    assert.equal(cellElement.child.textContent, "");
    assert.equal(cellElement.child.className, "particle-preview");
    assert.equal(cellElement.child.children[0].className,
        "particle-preview-marker");
    assert.equal(cellElement.child.style.getPropertyValue(
        "--particle-preview-size"
    ), "75%");
});
