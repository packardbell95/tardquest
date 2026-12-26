"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const BAStard = require(
    "../../../scripts/engine/Scripting/BAStard.js"
);

const root = path.resolve(__dirname, "../../..");

class DraftMap {
    constructor(width, height, options = {}) {
        this.id = options.id;
        this.placements = [];
    }

    getEntityPlacement(id) {
        return this.placements.find(placement => placement.id === id) ?? null;
    }

    getEntityPlacementsAt(x, y) {
        return this.placements.filter(placement =>
            placement.x === x && placement.y === y);
    }

    addEntityPlacement(definitionId, x, y, options = {}) {
        if (options.id && this.getEntityPlacement(options.id)) {
            return null;
        }
        const placement = {
            id: options.id ?? `entity_${this.placements.length + 1}`,
            definitionId, x, y, direction: options.direction ?? 0,
            properties: structuredClone(options.properties ?? {}),
            variables: structuredClone(options.variables ?? {}),
            scripts: structuredClone(options.scripts ?? {
                common: { source: "" }, events: {},
            }),
            partyVariantId: options.partyVariantId ?? null,
            party: structuredClone(options.party ?? []),
        };
        if (Object.hasOwn(options, "partyConfigurationId") &&
            options.partyConfigurationId !== undefined) {
            placement.partyConfigurationId = options.partyConfigurationId;
        }
        this.placements.push(placement);
        return placement;
    }

    updateEntityPlacement(id, properties) {
        const placement = this.getEntityPlacement(id);
        if (! placement) {
            return false;
        }
        for (const [key, value] of Object.entries(properties)) {
            if (value === undefined) {
                delete placement[key];
            } else {
                placement[key] = structuredClone(value);
            }
        }
        return true;
    }
}

function createEditor() {
    const context = vm.createContext({
        console, structuredClone, BAStard,
        GameMap: DraftMap, BAStardProgramCache: class {},
        document: {},
    });
    for (const filename of [
        "scripts/engine/Scripting/ObjectScripts.js",
        "scripts/editor/BAStardScriptSectionWorkspace.js",
        "scripts/editor/Editor.js",
    ]) {
        vm.runInContext(fs.readFileSync(path.join(root, filename), "utf8"),
            context, { filename });
    }
    const Editor = vm.runInContext("Editor", context);
    const workspace = vm.runInContext("BAStardScriptSectionWorkspace", context);
    const editor = Object.create(Editor);
    editor.mapEditing = {
        layer: "entities", tool: "brush",
        entities: {
            selectedDefinitionId: "goblin", partyVariantId: null,
            partyConfigurationId: undefined, preferredId: "",
        },
        brushes: {},
    };
    editor.mapSelection = { x: 2, y: 2, entityPlacementId: null };
    editor.updateMapEntityInspector = () => {};
    editor.renderMapCell = () => {};
    editor.refreshMapCellInspector = () => {};
    editor.updateMapCellInspector = () => {};
    return { editor, workspace };
}

test("the brush keeps authored placement data and generates unique IDs", () => {
    const { editor } = createEditor();
    const map = new DraftMap(12, 12, { id: "map" });
    editor.getCurrentMap = () => map;
    editor.setEntityBrushFromControls();
    const draft = editor.getScriptEditingPlacement
        ? editor.getScriptEditingPlacement()
        : editor.entityBrushDraftMap.getEntityPlacement("brush_draft");
    assert.equal(draft.definitionId, "goblin");
    draft.properties.name = "Sewer Goblin";
    draft.scripts.events.touch = { source: "say \"Hello\"" };
    editor.mapEditing.entities.preferredId = "sewer-goblin";
    editor.syncEntityBrushPlacement();
    const brush = editor.mapEditing.brushes.primary;
    assert.equal(editor.paintEntityPlacement(3, 3, brush), true);
    assert.equal(editor.paintEntityPlacement(4, 3, brush), true);
    assert.deepEqual(map.placements.map(p => p.id), [
        "sewer-goblin", "sewer-goblin-2",
    ]);
    assert.equal(map.placements[0].properties.name, "Sewer Goblin");
    map.placements[0].properties.name = "Modified separately";
    assert.equal(map.placements[1].properties.name, "Sewer Goblin");
    assert.equal(editor.entityBrushDraftMap.getEntityPlacement(
        "brush_draft").properties.name, "Sewer Goblin");
});

test("script indicators distinguish authored, inherited and comment-only", () => {
    const { workspace } = createEditor();
    const source = value => ({
        common: { source: value }, events: {},
    });
    assert.equal(workspace.hasCode("# merely a comment"), false);
    assert.equal(workspace.hasCode("say \"Hi\""), true);
    assert.equal(workspace.indicators(source(""), source("")), "");
    assert.equal(workspace.indicators(source("say \"Hi\""), null), "•");
    assert.equal(workspace.indicators(null, source("say \"Hi\"")), "○");
    assert.equal(workspace.indicators(source("return 1"), source("return 2")),
        "•○");
});

test("brush shows the next ID and advances it after each placement", () => {
    const { editor } = createEditor();
    const map = new DraftMap(12, 12, { id: "map" });
    editor.getCurrentMap = () => map;
    editor.setEntityBrushFromControls();
    editor.mapEditing.entities.idBase = "goblin-guard";
    editor.mapEditing.entities.preferredId = "goblin-guard";
    editor.syncEntityBrushPlacement();

    assert.equal(editor.paintEntityPlacement(3, 3,
        editor.mapEditing.brushes.primary), true);
    assert.equal(editor.mapEditing.entities.preferredId, "goblin-guard-2");
    assert.equal(editor.mapEditing.brushes.primary.value.placement.id,
        "goblin-guard-2");

    assert.equal(editor.paintEntityPlacement(4, 3,
        editor.mapEditing.brushes.primary), true);
    assert.equal(editor.mapEditing.entities.preferredId, "goblin-guard-3");
    assert.deepEqual(map.placements.map(item => item.id),
        ["goblin-guard", "goblin-guard-2"]);
});

test("single-entity copy excludes other entities occupying the same cell", () => {
    const { editor } = createEditor();
    const map = new DraftMap(8, 8, { id: "map" });
    const source = map.addEntityPlacement("goblin", 2, 2, {
        id: "guard", properties: { tags: ["watchman"] },
        scripts: { common: { source: "" },
            events: { touch: { source: 'say "Guard"' } } },
    });
    map.addEntityPlacement("goblin", 2, 2, { id: "another-guard" });
    editor.mapEditing.tool = "select";
    editor.mapSelection = { x: 2, y: 2, entityPlacementId: source.id };
    editor.getCurrentMap = () => map;
    editor.world = { id: "world" };
    editor.updateMapSelectionContentsControls = () => {};
    editor.announceMapEditingStatus = () => {};
    editor.createMapSelectionContentSnapshot = options => {
        if (! options?.coordinates) {
            return null;
        }
        return {
            worldId: "world", sourceMapId: "map",
            scope: "current", layer: "entities",
            minimumX: 2, minimumY: 2, width: 1, height: 1,
            cells: [{ dx: 0, dy: 0, cell: {} }],
            placements: map.placements.map(placement => ({
                ...structuredClone(placement), dx: 0, dy: 0,
            })),
        };
    };

    assert.equal(editor.copyMapRegionSelection(), true);
    assert.equal(editor.mapSelectionClipboard.isSingleEntity, true);
    assert.deepEqual(editor.mapSelectionClipboard.placements
        .map(placement => placement.id), ["guard"]);
    assert.equal(editor.mapSelectionClipboard.placements[0]
        .scripts.events.touch.source, 'say "Guard"');
    assert.deepEqual(editor.mapSelectionClipboard.placements[0]
        .properties.tags, ["watchman"]);
    const used = new Set(["guard", "guard-2"]);
    assert.equal(editor.createUniqueCopiedId("guard", used), "guard-3");
});

test("Use as Brush clones the selected placement", () => {
    const { editor } = createEditor();
    const map = new DraftMap(8, 8, { id: "map" });
    const source = map.addEntityPlacement("goblin", 2, 2, {
        id: "sentry", properties: { name: "Sentry" },
        scripts: { common: { source: "" },
            events: { touch: { source: 'say "Halt"' } } },
    });
    editor.getCurrentMap = () => map;
    editor.mapEditing.tool = "select";
    editor.mapSelection.entityPlacementId = source.id;
    editor.renderEntityDefinitionPalette = () => {};
    editor.updateEntityBrushPartyControls = () => {};
    editor.announceMapEditingStatus = () => {};
    editor.setMapEditingTool = tool => {
        editor.mapEditing.tool = tool;
        editor.setEntityBrushFromControls();
    };

    assert.equal(editor.useSelectedEntityAsBrush(), true);
    assert.equal(editor.mapEditing.tool, "brush");
    const draft = editor.entityBrushDraftMap.getEntityPlacement("brush_draft");
    assert.equal(draft.properties.name, "Sentry");
    assert.equal(draft.scripts.events.touch.source, 'say "Halt"');
    assert.equal(editor.mapEditing.brushes.primary.value.placement.id,
        "sentry-2");
});

test("movement timing overrides and inherits definition settings", () => {
    const { editor } = createEditor();
    const map = new DraftMap(8, 8, { id: "map" });
    const placement = map.addEntityPlacement("goblin", 2, 2, {
        id: "sentry", properties: {},
    });
    editor.mapEditing.tool = "select";
    editor.mapSelection.entityPlacementId = placement.id;
    editor.getCurrentMap = () => map;
    editor.world = {
        getEntityDefinition: () => ({
            id: "goblin", realtimeMovement: { intervalMs: 250 },
        }),
    };
    editor.renderMap = () => {};

    assert.equal(editor.setMapEntityMovementTiming("turn"), true);
    assert.equal(placement.properties.movementTiming, "turn");
    assert.equal(placement.properties.realtimeMovement, undefined);
    assert.equal(editor.setMapEntityMovementTiming("realtime"), true);
    assert.equal(placement.properties.realtimeMovement.intervalMs, 250);
    assert.equal(placement.properties.movementTiming, undefined);
    assert.equal(editor.setMapEntityMovementTiming("inherit"), true);
    assert.equal(placement.properties.realtimeMovement, undefined);
    assert.equal(placement.properties.movementTiming, undefined);
});
