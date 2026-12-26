"use strict";

/**
 * Editor controls for the TardQuest Editor
 */
const Editor = {
    wallFaces: Object.freeze(["north", "east", "south", "west"]),
    mapDirections: Object.freeze([
        Object.freeze({ name: "North", arrow: "↑" }),
        Object.freeze({ name: "East", arrow: "→" }),
        Object.freeze({ name: "South", arrow: "↓" }),
        Object.freeze({ name: "West", arrow: "←" }),
    ]),
    portraitFrameSize: Object.freeze({ width: 220, height: 168 }),
    mapShortcutDefinitions: Object.freeze({
        tools: Object.freeze({
            select: Object.freeze({ shortcut: "S", name: "Select",
                icon: "select", description: "Select a map cell or entity " +
                    "placement for inspection." }),
            brush: Object.freeze({ shortcut: "B", name: "Brush",
                icon: "brush", description: "Apply the current layer's " +
                    "material or effect. Right-click temporarily erases." }),
            eyedropper: Object.freeze({ shortcut: "I", name: "Eyedropper",
                icon: "eyedropper", description: "Sample the selected " +
                    "layer's value from a map cell." }),
            eraser: Object.freeze({ shortcut: "E", name: "Eraser",
                icon: "eraser", description: "Erase the active layer using " +
                    "the brush footprint. On Terrain, erasing a floor " +
                    "resets it to Dirt. Right-click temporarily paints." }),
            bucket: Object.freeze({ shortcut: "G", name: "Paint Bucket",
                icon: "bucket", description: "Fill the active selection, " +
                    "or one matching region when no selection exists. " +
                    "Right-click erases or resets the same target." }),
            wand: Object.freeze({ shortcut: "W", name: "Magic Wand",
                icon: "wand", description: "Select a matching region. Use " +
                    "Shift to add, Alt to subtract, or Ctrl/Cmd to toggle." }),
        }),
        layers: Object.freeze({
            terrain: Object.freeze({ shortcut: "Shift+T",
                name: "Terrain", icon: "surfaces",
                description: "Create or retexture floors, walls, and " +
                    "ceilings." }),
            lighting: Object.freeze({ shortcut: "Shift+L",
                name: "Lighting", icon: "lighting",
                description: "Paint cell lighting and brightness." }),
            fog: Object.freeze({ shortcut: "Shift+F", name: "Fog",
                icon: "fog", description: "Paint fog color and density." }),
            particles: Object.freeze({ shortcut: "Shift+P",
                name: "Particles", icon: "particles",
                description: "Paint atmospheric particle effects." }),
            entities: Object.freeze({ shortcut: "Shift+E",
                name: "Entities", icon: "entity",
                description: "Place and select authored entity definitions. " +
                    "Entity brush strokes are not included in map-cell undo." }),
            waypoints: Object.freeze({ name: "Waypoints", icon: "waypoint",
                description: "Create, select, and drag waypoints; connect " +
                    "them into ordered routes." }),
        }),
        actions: Object.freeze({
            move: Object.freeze({ shortcut: "Arrow keys", name: "Move cursor",
                description: "Move the selected map cell without editing." }),
            apply: Object.freeze({ shortcut: "Space", name: "Apply tool",
                description: "Apply the active tool once at the selected cell." }),
            delete: Object.freeze({ shortcut: "Delete", name: "Clear target",
                description: "Clear the current brush footprint. A selected " +
                    "entity is removed precisely outside painting tools." }),
            shape: Object.freeze({ shortcut: "X", name: "Toggle shape",
                icon: "circle", description: "Toggle between Circle and " +
                    "Square brush footprints." }),
            radiusDown: Object.freeze({ shortcut: "[",
                name: "Brush radius down",
                description: "Reduce brush radius by one step." }),
            radiusUp: Object.freeze({ shortcut: "]",
                name: "Brush radius up",
                description: "Increase brush radius by one step." }),
        }),
    }),
    coreStatFields: Object.freeze([
        Object.freeze({ key: "maxHp", label: "Maximum HP" }),
        Object.freeze({ key: "defense", label: "Defense" }),
        Object.freeze({ key: "strength", label: "Strength" }),
        Object.freeze({ key: "persuasion", label: "Persuasion" }),
        Object.freeze({ key: "endurance", label: "Endurance" }),
        Object.freeze({ key: "speed", label: "Speed" }),
        Object.freeze({ key: "luck", label: "Luck" }),
    ]),
    coreTraitFields: Object.freeze([
        Object.freeze({ key: "sightRange", label: "Sight Range" }),
        Object.freeze({
            key: "sightSensitivity",
            label: "Sight Sensitivity",
        }),
        Object.freeze({ key: "fieldOfView", label: "Field of View" }),
        Object.freeze({ key: "hearingRange", label: "Hearing Range" }),
        Object.freeze({
            key: "hearingSensitivity",
            label: "Hearing Sensitivity",
        }),
        Object.freeze({
            key: "persuasionAttempts",
            label: "Persuasion Attempts",
        }),
        Object.freeze({ key: "canAttack", label: "Can Attack", boolean: true }),
        Object.freeze({
            key: "canPersuade",
            label: "Can Persuade",
            boolean: true,
        }),
        Object.freeze({ key: "canRun", label: "Can Run", boolean: true }),
        Object.freeze({ key: "canUse", label: "Can Use", boolean: true }),
        Object.freeze({ key: "canEquip", label: "Can Equip", boolean: true }),
        Object.freeze({ key: "isFlying", label: "Is Flying", boolean: true }),
    ]),
    minimapControlFields: Object.freeze([
        { section: "Viewport", path: ["viewport", "widthCells"],
            label: "Width (cells)", type: "number", min: 1, max: 200, step: 1 },
        { section: "Viewport", path: ["viewport", "heightCells"],
            label: "Height (cells)", type: "number", min: 1, max: 200, step: 1 },
        { section: "Viewport", path: ["viewport", "lockToMapBounds"],
            label: "Lock camera to map bounds", type: "boolean" },
        { section: "Visibility", path: ["visibility", "showPreviouslyExplored"],
            label: "Show previously explored cells", type: "boolean" },
        { section: "Appearance", path: ["appearance", "void", "background"],
            label: "Void background", type: "color", nullable: true },
        { section: "Appearance", path: ["appearance", "void", "opacity"],
            label: "Void opacity", type: "number", min: 0, max: 1, step: 0.05 },
        { section: "Appearance", path: ["appearance", "unexplored", "character"],
            label: "Unexplored character", type: "text" },
        { section: "Appearance", path: ["appearance", "unexplored", "foreground"],
            label: "Unexplored color", type: "color", nullable: true },
        { section: "Appearance", path: ["appearance", "explored", "opacity"],
            label: "Explored opacity", type: "number", min: 0, max: 1,
            step: 0.05 },
        { section: "Appearance", path: ["appearance", "visible", "opacity"],
            label: "Visible opacity", type: "number", min: 0, max: 1,
            step: 0.05 },
        { section: "Appearance", path: ["appearance", "wall", "character"],
            label: "Wall character", type: "text" },
        { section: "Appearance", path: ["appearance", "wall", "foreground"],
            label: "Wall color", type: "color", nullable: true },
        { section: "Appearance", path: ["appearance", "wall", "background"],
            label: "Wall background", type: "color", nullable: true },
        { section: "Appearance", path: ["appearance", "floor", "character"],
            label: "Floor character", type: "text" },
        { section: "Appearance", path: ["appearance", "floor", "foreground"],
            label: "Floor color", type: "color", nullable: true },
        { section: "Appearance", path: ["appearance", "floor", "background"],
            label: "Floor background", type: "color", nullable: true },
        { section: "Appearance", path: ["appearance", "player", "character"],
            label: "Player fallback character", type: "text" },
        { section: "Appearance", path: ["appearance", "player", "foreground"],
            label: "Player color", type: "color", nullable: true },
        { section: "Appearance", path: ["appearance", "player", "scale"],
            label: "Player scale", type: "number", min: 0.05, max: 2,
            step: 0.05 },
        { section: "Appearance", path: ["appearance", "player", "layer"],
            label: "Player layer", type: "number", step: 1 },
        { section: "Tooltip", path: ["tooltip", "void", "enabled"],
            label: "Enable void tooltip", type: "boolean" },
        { section: "Tooltip", path: ["tooltip", "void", "title"],
            label: "Void tooltip title", type: "text" },
        { section: "Tooltip", path: ["tooltip", "void", "description"],
            label: "Void tooltip description", type: "text" },
    ]),

    world: null,
    currentRegionId: null,
    currentMapId: null,

    definitionEditing: {
        group: "entities",
        type: "entity",
        lastTypes: {
            entities: "entity",
            abilities: "move",
            inventory: "item",
            vocabulary: "vocabularyQuality",
            quests: "quest",
            presentations: "battlePresentation",
        },
        selectedIds: {
            entity: null,
            quest: null,
            spriteEffect: null,
            battlePresentation: null,
            move: null,
            statusEffect: null,
            partyMember: null,
            partyConfiguration: null,
            sprite: null,
            portrait: null,
            item: null,
            weapon: null,
            armor: null,
            ring: null,
            vocabularyQuality: null,
            utterance: null,
        },
    },

    partyConfigurationEditing: {
        expandedMembers: new Set(),
        expandedGroups: new Set(),
        initializedVariants: new Set(),
    },

    partyMemberVoicePreviewText: "Hello, adventurer.",

    definitionPreviewCleanups: [],

    mapSelection: {
        x: null,
        y: null,
        entityPlacementId: null,
    },

    mapRegionSelection: {
        mapId: null,
        width: 0,
        height: 0,
        mask: null,
        count: 0,
    },
    mapEditHistory: {
        undo: [],
        redo: [],
        maximumOperations: 50,
        maximumBytes: 64 * 1024 * 1024,
        bytes: 0,
    },
    mapEditGesture: null,
    mapSelectionGesture: null,
    mapSelectionPreviewElements: new Set(),
    mapSelectionContentsScope: "current",
    mapSelectionClipboard: null,
    mapTransformPreview: null,
    mapTransformPreviewElements: new Set(),
    mapTransformSourceElements: new Set(),
    mapCellElementCache: null,

    mapBrushPreviewElements: new Set(),
    mapBrushPreviewCoordinate: null,
    mapPointerPreviewCoordinate: null,
    mapPreviewOperation: null,
    mapEditingStatus: {
        message: null,
        clearTimer: null,
    },
    mapSidebarTab: "edit",
    heldMapActions: {
        space: false,
        delete: false,
        regionDelete: false,
    },
    mapKeyboardInteractionsInitialized: false,

    testPreview: {
        isActive: false,
        sessionId: null,
        nextSessionId: 1,
        documentReady: false,
        entryPayload: null,
        isRunning: false,
        isReady: false,
        pendingMode: null,
        nextRequestId: 1,
        activeRequestId: null,
        statusMessage: "Preview has not started.",
        updateQueued: false,
        playerPosition: null,
        activeMapId: null,
    },

    mapEditing: {
        tool: "brush",
        layer: "terrain",

        brushSettings: {
            shape: "circle",
            radius: 0,
            strength: 0.50,
            hardness: 0.50,
        },

        regionSettings: {
            mode: "contiguous",
            terrainBoundary: "matching",
            connectivity: 4,
            stopAtWalls: true,
            matchBy: {
                terrain: "texture",
                lighting: "both",
                fog: "both",
                particles: "both",
            },
            tolerance: {
                terrain: 0,
                lighting: 0.10,
                fog: 0.10,
                particles: 0.10,
            },
        },

        terrain: {
            target: "floor",
            wallFace: "all",
            textureIds: {
                floor: null,
                ceiling: null,
                wall: null,
            },
            selectedTextureIds: { floor: [], ceiling: [], wall: [] },
            randomization: {
                floor: { rotation: false, flips: false },
                ceiling: { rotation: false, flips: false },
                wall: { rotation: false, flips: false },
            },
            transforms: {
                floor: {
                    direction: "north",
                    flipHorizontal: false,
                    flipVertical: false,
                },
                ceiling: {
                    direction: "north",
                    flipHorizontal: false,
                    flipVertical: false,
                },
                wall: {
                    rotation: 0,
                    flipHorizontal: false,
                    flipVertical: false,
                },
            },
        },

        lighting: {
            color: "#ffffff",
            intensity: 1,
        },

        fog: {
            color: "#000000",
            density: 0.50,
        },

        particles: {
            density: 0.10,
            color: "#3584e4",
            opacity: 0.50,
            size: 8,
            verticalSpeed: 4,
            horizontalDirection: 45,
            horizontalSpeed: 3,
            swayAmplitude: 0,
            swayFrequency: 0,
        },

        brushes: {
            primary: {
                layer: "terrain",
                value: {
                    target: "floor",
                },
            },
        },

        entities: {
            selectedDefinitionId: null,
            partyConfigurationId: undefined,
            partyVariantId: null,
            preferredId: "",
        },

        entrance: {
            label: null,
            direction: 0,
            isSelecting: false,
        },
    },

    initialize: function() {
        this.world = World;
        this.initializeMajorTabLifecycle();
        const isNewWorld = this.world.regions.length === 0 &&
            this.world.maps.length === 0 &&
            this.world.getTextureDefinitions().length === 0;

        if (this.world.regions.length === 0) {
            this.world.createRegion("Region 1");
        }

        if (this.world.maps.length === 0) {
            const region = this.world.regions[0];
            this.world.createMap(region.id, "Map 1", 30, 11);
        }

        const initialMap = this.world.maps[0];
        this.currentRegionId = initialMap.regionId;
        this.selectMap(initialMap.id);
        this.initializeMapSidebarWorkspace();
        this.initializeWorldFileControls?.();
        if (isNewWorld) {
            this.initializeNewWorldPlayerDefinition();
            this.addStarterTextures?.();
            this.addStarterBackgrounds?.();
            this.initializeEditorMapTextures?.(initialMap);
            this.renderMap();
        }
        this.initializeWorldControls();
        this.initializeMinimapControls();
        this.initializeBAStardEditorPreferences?.();
        this.initializeScriptPreviewOutputPreferences?.();
        this.initializeEditorMusic?.();
        this.initializeSoundControls?.();
        this.initializeViewportOverlayControls?.();
        this.initializeImageDefinitionControls?.();
        this.initializeDefinitionControls();
        this.initializeTextureControls();
        this.initializeBackgroundControls();
        this.initializeImagePoolControls?.();
        this.initializeRegionCreationControls();
        this.initializeRegionRenameControls();
        this.initializeRegionRemovalControls();
        this.initializeMapCreationControls();
        this.initializeMapRenameControls();
        this.initializeMapMoveControls();
        this.initializeMapRemovalControls();
        this.initializeMapSelectionControls();
        this.initializeMapGeneratorControls?.();
        this.initializeEntityDefinitionPalette();
        this.initializePaneResizer();
        this.initializeMapResizer();
        this.initializeMapEditingControls();
        this.initializeMapEditingTooltips();
        this.initializeMapEditingInteractions();
        this.initializeMapEntranceControls();
        this.initializeMapEntityInspector();
        this.initializeTestPreviewControls();
        this.updateFacetScriptEditors?.();
        this.initializeInformationArchitecture?.();
    },

    initializeMajorTabLifecycle() {
        let selectedTab = document.querySelector(
            'input[name="editor-tab"]:checked')?.id;
        // Register before section-specific handlers, including the Assets
        // handler that rebuilds the shared definition workspace.
        document.querySelectorAll('input[name="editor-tab"]')
            .forEach($tab => $tab.addEventListener("change", event => {
                const { id, checked } = event.currentTarget;
                if (!checked || id === selectedTab) {
                    return;
                }
                const previousTab = selectedTab;
                selectedTab = id;
                if (previousTab === "tabDefinitions") {
                    this.clearDefinitionPreviews();
                }
                if (id === "tabDefinitions") {
                    this.definitionEditing.type =
                        this.definitionEditing.lastTypes[
                            this.definitionEditing.group
                        ] ?? "entity";
                    this.moveDefinitionWorkspace("definitions");
                    this.updateDefinitionTypeControls();
                    this.updateDefinitionList();
                    this.updateDefinitionEditor();
                }
            }));
    },

    getTestPreviewElements() {
        return {
            $tab: document.getElementById("tabTest"),
            $status: document.getElementById("testPreviewStatus"),
            $frame: document.getElementById("testPreviewFrame"),
            $clearOutput: document.getElementById("clearScriptPreviewOutput"),
        };
    },

    initializeTestPreviewControls() {
        const elements = this.getTestPreviewElements();
        const controls = Object.values(elements);
        if (controls.some($control => ! $control)) {
            return;
        }

        document.querySelectorAll('input[name="editor-tab"]')
            .forEach($tab => $tab.addEventListener("change", () => {
                this.synchronizeTestPreviewTab();
            }));

        elements.$clearOutput.addEventListener("click", () => {
            this.clearScriptPreviewOutput();
        });

        window.addEventListener("message", event => {
            this.handleTestPreviewMessage(event);
        });

        document.getElementById("editorStatusContext")?.addEventListener(
            "click", () => this.openTestStatusMap()
        );

        this.initializeTestPanel?.();

        this.updateTestPreviewControls();

        this.synchronizeTestPreviewTab();
    },

    synchronizeTestPreviewTab() {
        if (this.getTestPreviewElements().$tab?.checked) {
            this.enterTestPreview();
        } else {
            this.leaveTestPreview();
        }
    },

    enterTestPreview() {
        if (this.testPreview.isActive) {
            return false;
        }
        return this.startTestPreview();
    },

    leaveTestPreview(statusMessage = "Preview has not started.") {
        const state = this.testPreview;
        // Invalidate before calling runtime cleanup: cancellation may emit output.
        state.isActive = false;
        state.sessionId = null;
        state.isRunning = false;
        state.isReady = false;
        state.activeMapId = null;
        state.documentReady = false;
        state.pendingMode = null;
        state.activeRequestId = null;
        state.updateQueued = false;
        state.entryPayload = null;
        state.statusMessage = statusMessage;
        this.stopTestPanel?.();
        const frame = this.getTestPreviewElements().$frame;
        if (frame) {
            try {
                frame.contentWindow?.TardQuestEditorPreviewRuntime?.retire();
            } catch (error) {
                // Navigation is the final disposal boundary, including during load.
                console.warn("Could not retire the Test runtime", error);
            }
            frame.hidden = true;
            if (frame.getAttribute("src") !== "about:blank") {
                frame.src = "about:blank";
            }
        }
        this.updateTestPreviewControls();
        this.synchronizeEditorMusic?.();
    },

    startTestPreview() {
        const elements = this.getTestPreviewElements();
        // World-file replacement may explicitly recreate an active preview.
        // Never create a hidden game while another editor tab is selected.
        if (! elements.$tab?.checked || ! elements.$frame) {
            return false;
        }
        this.leaveTestPreview();
        this.testPreview.isActive = true;
        this.clearScriptPreviewOutput?.();
        try {
            const startMapId = this.currentMapId ?? this.world.maps[0]?.id;
            if (! startMapId) {
                throw new Error("Create a map before starting the preview.");
            }
            this.testPreview.entryPayload = {
                ...TardQuestWorldPackage.createPreviewBundle(
                    this.getAuthoredWorldData(), this.worldFileEditing?.assetStore
                ),
                startMapId,
                preserveState: false,
            };
        } catch (error) {
            this.failTestPreview(error.message);
            return false;
        }

        const sessionId = `${Date.now()}-${this.testPreview.nextSessionId++}`;
        this.testPreview.sessionId = sessionId;
        this.testPreview.isRunning = true;
        this.testPreview.pendingMode = "start";
        this.testPreview.statusMessage = "Loading preview…";
        this.startTestPanel?.();
        const previewUrl = new URL("game.html", window.location.href);
        previewUrl.searchParams.set("editorPreview", "1");
        previewUrl.searchParams.set("previewSessionId", sessionId);
        previewUrl.searchParams.set("previewStartedAtMs", String(Date.now()));
        elements.$frame.hidden = false;
        elements.$frame.src = previewUrl.href;
        this.updateTestPreviewControls();
        return true;
    },

    sendTestPreviewWorld() {
        const state = this.testPreview;
        const elements = this.getTestPreviewElements();
        const previewWindow = elements.$frame?.contentWindow;
        if (! state.isActive || ! elements.$tab?.checked ||
            ! state.documentReady || ! previewWindow ||
            state.pendingMode !== "start" || state.activeRequestId !== null) {
            return false;
        }
        const requestId = state.nextRequestId++;
        const message = EditorPreviewProtocol.createMessage(
            EditorPreviewProtocol.messageTypes.applyWorld,
            state.entryPayload,
            requestId,
            state.sessionId
        );
        state.entryPayload = null;
        state.pendingMode = null;
        state.activeRequestId = requestId;
        state.statusMessage = "Starting preview…";
        this.updateTestPreviewControls();
        previewWindow.postMessage(message, EditorPreviewProtocol.getTargetOrigin());
        return true;
    },

    queueTestPreviewWorldUpdate() {
        // Test is a snapshot taken at entry. Authored mutations are picked up on
        // the next visit, never applied over a running or hidden game session.
    },

    handleTestPreviewMessage(event) {
        const elements = this.getTestPreviewElements();
        const messageCameFromPreview =
            event.source === elements.$frame?.contentWindow &&
            EditorPreviewProtocol.isExpectedOrigin(event.origin);
        if (! this.testPreview.isActive || ! this.testPreview.isRunning ||
            ! elements.$tab?.checked || ! messageCameFromPreview ||
            ! EditorPreviewProtocol.isMessage(event.data) ||
            event.data.sessionId !== this.testPreview.sessionId) {
            return;
        }

        const message = event.data;
        switch (message.type) {
            case EditorPreviewProtocol.messageTypes.previewState:
                if (this.testPreview.isReady &&
                    EditorPreviewProtocol.isPreviewState(message.payload)) {
                    this.receiveTestPreviewState(message.payload);
                }
                break;

            case EditorPreviewProtocol.messageTypes.knowledgeSnapshot:
                if (this.testPreview.isReady &&
                    EditorPreviewProtocol.isKnowledgeSnapshot(message.payload)) {
                    this.receiveTestKnowledgeSnapshot?.(message.payload);
                }
                break;

            case EditorPreviewProtocol.messageTypes.scriptOutput:
                this.appendScriptPreviewOutput?.(message.payload);
                break;

            case EditorPreviewProtocol.messageTypes.ready:
                if (this.testPreview.documentReady) break;
                this.testPreview.documentReady = true;
                this.synchronizeEditorMusic?.();
                this.sendTestPreviewWorld();
                break;

            case EditorPreviewProtocol.messageTypes.worldApplied:
                this.finishTestPreviewUpdate(message);
                break;

            case EditorPreviewProtocol.messageTypes.error:
                this.failTestPreviewUpdate(message);
                break;
        }
    },

    finishTestPreviewUpdate(message) {
        const requestIsCurrent =
            this.testPreview.isRunning &&
            message.sessionId === this.testPreview.sessionId &&
            this.testPreview.activeRequestId !== null &&
            message.requestId === this.testPreview.activeRequestId;
        if (! requestIsCurrent) {
            return;
        }

        this.testPreview.pendingMode = null;
        this.testPreview.activeRequestId = null;

        this.testPreview.isReady = true;
        this.testPreview.activeMapId = message.payload?.mapId ?? null;
        this.updateEditorStatus();
        this.synchronizeEditorMusic?.();
        const mapName = message.payload?.mapName ?? "current map";
        const placementCount = message.payload?.activePlacementCount ?? 0;
        this.testPreview.statusMessage =
            `Previewing ${mapName}. ${placementCount} placed entities active.`;
        this.updateTestPreviewControls();
        this.synchronizeTestKnowledgeDebug?.();
        this.fitTestPreview?.();
        this.focusTestPreview?.();
    },

    failTestPreviewUpdate(message) {
        if (! this.testPreview.isRunning ||
            message.sessionId !== this.testPreview.sessionId ||
            (message.requestId !== this.testPreview.activeRequestId &&
                message.requestId !== null)) {
            return;
        }
        this.failTestPreview(
            message.payload?.message ?? "The preview could not be started."
        );
    },

    failTestPreview(message) {
        this.leaveTestPreview(`Preview failed: ${message}`);
        // A failed entry stays selected; only a real exit/re-entry retries it.
        this.testPreview.isActive = Boolean(
            this.getTestPreviewElements().$tab?.checked
        );
        this.appendScriptPreviewOutput?.({
            level: "error", code: "PREVIEW_START", owner: "preview",
            event: "start", message,
        });
    },

    updateTestPreviewControls() {
        const elements = this.getTestPreviewElements();
        const controls = Object.values(elements);
        if (controls.some($control => ! $control)) {
            return;
        }

        elements.$status.value = this.testPreview.statusMessage;
        elements.$status.hidden = this.testPreview.isReady;
        this.updateTestPanelControls?.();
    },

    initializeWorldControls() {
        const $name = document.getElementById("worldName");
        const $description = document.getElementById("worldDescription");
        const $manual = document.getElementById("worldSaveManual");
        const $quick = document.getElementById("worldSaveQuick");
        const $automaticSlots = document.getElementById(
            "worldSaveAutomaticSlots"
        );
        const $playerPartyMember = document.getElementById(
            "worldPlayerPartyMember"
        );
        const $playerEntity = document.getElementById("worldPlayerEntity");
        const $detectable = document.getElementById(
            "worldSightDetectableThreshold"
        );
        const $clear = document.getElementById("worldSightClearThreshold");

        this.updateWorldControls();
        this.initializeBattlePresentationDefaultControls?.();
        document.getElementById("worldInventoryAccess")?.addEventListener("change", event => {
            this.world.playerCapabilities.canOpenInventory = event.currentTarget.checked;
        });
        document.getElementById("worldStartMap")?.addEventListener(
            "change", event => {
                this.world.startingLocation = {
                    mapId: event.currentTarget.value,
                    entranceId: null,
                };
                this.updateWorldControls();
            }
        );
        document.getElementById("worldStartEntrance")?.addEventListener(
            "change", event => {
                this.world.startingLocation.entranceId =
                    event.currentTarget.value || null;
            }
        );

        $name.addEventListener("change", e => {
            const name = e.currentTarget.value.trim();
            if (name === "") {
                return;
            }

            this.world.name = name;
            this.renderWorldOverviewIdentity?.();
        });
        $description?.addEventListener("input", event => {
            this.world.description = event.currentTarget.value;
            this.renderWorldOverviewIdentity?.();
        });
        document.getElementById("worldSplashImage")?.addEventListener(
            "change", event => {
                this.world.splashImageId = event.currentTarget.value || null;
                this.renderWorldOverviewIdentity?.();
                this.updateImagePoolList?.();
            }
        );
        const $splashInput = document.getElementById(
            "worldSplashFileInput");
        document.getElementById("importWorldSplashImage")
            ?.addEventListener("click", () => $splashInput?.click());
        $splashInput?.addEventListener("change", async event => {
            const file = event.currentTarget.files?.[0] ?? null;
            event.currentTarget.value = "";
            if (! file) {
                return;
            }
            const $status = document.getElementById("worldSplashStatus");
            try {
                if (! this.isTextureImageFile(file)) {
                    throw new TypeError("Choose a supported image file.");
                }
                const image = await this.importImagePoolRecord({
                    file, relativePath: file.name,
                });
                this.world.splashImageId = image.id;
                this.renderWorldSplashImageChoices();
                this.renderWorldOverviewIdentity?.();
                this.updateImagePoolList?.();
                if ($status) {
                    $status.textContent = `${file.name} imported.`;
                }
            } catch (error) {
                if ($status) {
                    $status.textContent = error.message;
                }
            }
        });
        document.getElementById("addWorldAuthor")?.addEventListener(
            "click", () => {
                this.world.authors.push({ name: "" });
                this.renderWorldAuthors();
                this.renderWorldOverviewIdentity?.();
                document.querySelector(
                    "#worldAuthors details:last-child input[data-author-name]"
                )?.focus();
            }
        );
        $manual.addEventListener("change", event => {
            this.world.savePolicy.manual = event.currentTarget.checked;
        });

        $quick.addEventListener("change", event => {
            this.world.savePolicy.quick = event.currentTarget.checked;
        });

        $automaticSlots.addEventListener("change", event => {
            const slots = Number(event.currentTarget.value);
            const valid = Number.isInteger(slots) && slots >= 0 && slots <= 10;
            if (! valid) {
                event.currentTarget.value =
                    this.world.savePolicy.automaticSlots;
                return;
            }
            this.world.savePolicy.automaticSlots = slots;
        });

        $playerPartyMember?.addEventListener("change", event => {
            this.world.playerPartyMemberDefinitionId =
                event.currentTarget.value || null;
        });
        $playerEntity?.addEventListener("change", event => {
            this.world.playerEntityDefinitionId =
                event.currentTarget.value || null;
        });
        const saveSightThresholds = () => {
            try {
                this.world.sensory.sight =
                    SightPerceptionService.normalizeThresholds({
                        detectableThreshold: Number($detectable.value),
                        clearThreshold: Number($clear.value),
                    });
            } catch (error) {
                console.error(error);
                this.updateWorldControls();
            }
        };
        $detectable?.addEventListener("change", saveSightThresholds);
        $clear?.addEventListener("change", saveSightThresholds);
        this.renderWorldStatusCaps?.();
        this.renderWorldCombatRules();
        this.renderWorldHearingControls();
    },

    updateWorldControls() {
        const $name = document.getElementById("worldName");
        const $description = document.getElementById("worldDescription");
        const $manual = document.getElementById("worldSaveManual");
        const $quick = document.getElementById("worldSaveQuick");
        const $automaticSlots = document.getElementById(
            "worldSaveAutomaticSlots"
        );
        const $playerPartyMember = document.getElementById(
            "worldPlayerPartyMember"
        );
        const $playerEntity = document.getElementById("worldPlayerEntity");
        const $detectable = document.getElementById(
            "worldSightDetectableThreshold"
        );
        const $clear = document.getElementById("worldSightClearThreshold");
        if (! $name || ! $manual || ! $quick || ! $automaticSlots ||
            ! $playerPartyMember || ! $playerEntity || !$detectable ||
            !$clear) {
            return;
        }

        $name.value = this.world.name;
        if ($description) {
            $description.value = this.world.description;
        }
        this.renderWorldAuthors();
        this.renderWorldSplashImageChoices();
        this.renderWorldOverviewIdentity?.();
        this.renderWorldBattlePresentationDefaults?.();
        this.renderWorldStatusCaps?.();
        this.renderWorldCombatRules();
        $manual.checked = this.world.savePolicy.manual;
        const $inventoryAccess = document.getElementById("worldInventoryAccess");
        if ($inventoryAccess) $inventoryAccess.checked = this.world.playerCapabilities.canOpenInventory;
        $quick.checked = this.world.savePolicy.quick;
        $automaticSlots.value = this.world.savePolicy.automaticSlots;
        $detectable.value =
            this.world.sensory.sight.detectableThreshold;
        $clear.value = this.world.sensory.sight.clearThreshold;
        const $hostDefault = document.createElement("option");
        $hostDefault.value = "";
        $hostDefault.textContent = "Host default";
        $playerPartyMember.replaceChildren(
            $hostDefault,
            ...this.world.getPartyMemberDefinitions().map(definition => {
                const $option = document.createElement("option");
                $option.value = definition.id;
                $option.textContent = definition.name ?? definition.id;
                return $option;
            })
        );
        $playerPartyMember.value =
            this.world.playerPartyMemberDefinitionId ?? "";
        const $hostEntity = document.createElement("option");
        $hostEntity.value = "";
        $hostEntity.textContent = "Host default";
        $playerEntity.replaceChildren(
            $hostEntity,
            ...this.world.getEntityDefinitions().map(definition => {
                const $option = document.createElement("option");
                $option.value = definition.id;
                $option.textContent = definition.name ?? definition.id;
                return $option;
            })
        );
        $playerEntity.value = this.world.playerEntityDefinitionId ?? "";
        const $startMap = document.getElementById("worldStartMap");
        const $startEntrance = document.getElementById("worldStartEntrance");
        if (! $startMap || ! $startEntrance) {
            return;
        }
        $startMap.replaceChildren(...this.world.maps.map(gameMap => {
            const $option = document.createElement("option");
            const region = this.world.getRegion(gameMap.regionId);
            $option.value = gameMap.id;
            $option.textContent = `${region?.name ?? "Region"} / ${gameMap.name}`;
            return $option;
        }));
        const start = this.world.startingLocation;
        $startMap.value = start?.mapId ?? "";
        const gameMap = this.world.getMap(start?.mapId);
        $startEntrance.replaceChildren();
        const $default = document.createElement("option");
        $default.value = "";
        $default.textContent = "Default entrance";
        $startEntrance.append($default);
        for (const label of Object.keys(gameMap?.getNamedEntrances() ?? {})) {
            const $option = document.createElement("option");
            $option.value = label;
            $option.textContent = label;
            $startEntrance.append($option);
        }
        $startEntrance.value = start?.entranceId ?? "";
        this.renderWorldMinimapControls();
        this.renderWorldHearingControls();
    },

    renderWorldAuthors() {
        const $host = document.getElementById("worldAuthors");
        if (! $host) {
            return;
        }
        if (! this.world.authors.length) {
            const $empty = document.createElement("p");
            $empty.className = "empty-state";
            $empty.textContent = "No authors have been added.";
            $host.replaceChildren($empty);
            return;
        }
        const field = (label, control) => {
            const $label = document.createElement("label");
            $label.append(label, control);
            return $label;
        };
        $host.replaceChildren(...this.world.authors.map((author, index) => {
            const $details = document.createElement("details");
            $details.open = true;
            const $summary = document.createElement("summary");
            $summary.textContent = author.name || `Author ${index + 1}`;
            const $name = document.createElement("input");
            $name.dataset.authorName = "";
            $name.value = typeof author.name === "string" ? author.name : "";
            $name.addEventListener("input", () => {
                author.name = $name.value;
                $summary.textContent = author.name || `Author ${index + 1}`;
                this.renderWorldOverviewIdentity?.();
            });
            const $roles = document.createElement("input");
            $roles.dataset.authorRoles = "";
            $roles.value = Array.isArray(author.roles)
                ? author.roles.join(", ") : "";
            $roles.placeholder = "art, code, writing";
            $roles.addEventListener("change", () => {
                author.roles = $roles.value.split(",")
                    .map(role => role.trim()).filter(Boolean);
                this.renderWorldOverviewIdentity?.();
            });
            const $notes = document.createElement("textarea");
            $notes.dataset.authorNotes = "";
            $notes.rows = 3;
            $notes.value = typeof author.notes === "string" ? author.notes : "";
            $notes.addEventListener("input", () => {
                author.notes = $notes.value;
                this.renderWorldOverviewIdentity?.();
            });
            const $contacts = document.createElement("div");
            $contacts.className = "world-author-contacts";
            const renderContacts = () => {
                const methods = Array.isArray(author.contactMethods)
                    ? author.contactMethods : [];
                $contacts.replaceChildren(...methods.map((method, contactIndex) => {
                    const $row = document.createElement("div");
                    const $type = document.createElement("input");
                    $type.dataset.contactType = "";
                    $type.placeholder = "Type";
                    $type.setAttribute("aria-label",
                        `Contact method ${contactIndex + 1} type`);
                    $type.value = typeof method.type === "string" ? method.type : "";
                    $type.addEventListener("input", () => {
                        method.type = $type.value;
                        this.renderWorldOverviewIdentity?.();
                    });
                    const $value = document.createElement("input");
                    $value.dataset.contactValue = "";
                    $value.placeholder = "https://example.com";
                    $value.setAttribute("aria-label",
                        `Contact method ${contactIndex + 1} value`);
                    $value.value = typeof method.value === "string"
                        ? method.value : "";
                    $value.addEventListener("input", () => {
                        method.value = $value.value;
                        this.renderWorldOverviewIdentity?.();
                    });
                    const $remove = document.createElement("button");
                    $remove.type = "button";
                    $remove.textContent = "Remove";
                    $remove.setAttribute("aria-label",
                        `Remove contact method ${contactIndex + 1}`);
                    $remove.addEventListener("click", () => {
                        methods.splice(contactIndex, 1);
                        author.contactMethods = methods;
                        renderContacts();
                        this.renderWorldOverviewIdentity?.();
                    });
                    $row.append($type, $value, $remove);
                    return $row;
                }));
                $addContact.disabled = methods.length >= 3;
            };
            const $addContact = document.createElement("button");
            renderContacts();
            $addContact.type = "button";
            $addContact.textContent = "Add website (max 3)";
            $addContact.addEventListener("click", () => {
                if (! Array.isArray(author.contactMethods)) {
                    author.contactMethods = [];
                }
                if (author.contactMethods.length >= 3) {
                    return;
                }
                author.contactMethods.push({ type: "", value: "" });
                renderContacts();
            });
            const $removeAuthor = document.createElement("button");
            $removeAuthor.type = "button";
            $removeAuthor.textContent = "Remove author";
            $removeAuthor.addEventListener("click", () => {
                this.world.authors.splice(index, 1);
                this.renderWorldAuthors();
                this.renderWorldOverviewIdentity?.();
            });
            $details.append($summary, field("Name", $name),
                field("Roles", $roles), field("Quote / Notes", $notes));
            const $contactLabel = document.createElement("strong");
            $contactLabel.textContent = "Contact methods";
            $details.append($contactLabel, $contacts, $addContact, $removeAuthor);
            return $details;
        }));
    },

    renderWorldSplashImageChoices() {
        const $select = document.getElementById("worldSplashImage");
        if (! $select) {
            return;
        }
        const images = this.world.getImageDefinitions();
        const options = [new Option("No splash image", ""),
            ...images.map(image => new Option(image.name, image.id))];
        $select.replaceChildren(...options);
        $select.value = this.world.splashImageId ?? "";
    },

    getWorldRuntimeResourceAnalysis() {
        if (typeof WorldResourceAnalyzer === "undefined") {
            return null;
        }
        return new WorldResourceAnalyzer(this.world, {
            runtimeResourceManager: this.runtimeResourceManager,
        }).analyzeWorld(this.currentMapId);
    },

    renderWorldRuntimeResourceControls(analysis =
        this.getWorldRuntimeResourceAnalysis()) {
        const $host = document.getElementById("worldRuntimeResourceControls");
        if (! $host || ! analysis) {
            return;
        }
        const budgetBytes = WorldResourceAnalyzer.advisoryBudgetBytes;
        const format = bytes => `${ResourceAccounting.bytesToMiB(bytes)
            .toFixed(1)} MiB`;
        const $usage = document.createElement("div");
        $usage.className = "world-runtime-usage";
        const $number = document.createElement("strong");
        $number.textContent = format(analysis.largest.totalBytes);
        const $limit = document.createElement("span");
        $limit.textContent = ` / ${format(budgetBytes)} advisory budget`;
        $usage.append($number, $limit);

        const $bar = document.createElement("progress");
        $bar.max = budgetBytes;
        $bar.value = Math.min(analysis.largest.totalBytes, budgetBytes);
        $bar.setAttribute("aria-label", "Largest map memory estimate");

        const $breakdown = document.createElement("dl");
        $breakdown.className = "world-runtime-breakdown";
        for (const [label, value] of [
            [`Largest map (${analysis.largest.mapName})`,
                analysis.largest.totalBytes],
            [`Selected map (${analysis.selected.mapName})`,
                analysis.selected.totalBytes],
            ["Decoded cache", analysis.decodedCache.cachedBytes ?? 0],
        ]) {
            const $term = document.createElement("dt");
            $term.textContent = label;
            const $amount = document.createElement("dd");
            $amount.textContent = format(value);
            $breakdown.append($term, $amount);
        }
        const $help = document.createElement("p");
        $help.className = "form-help";
        $help.textContent = "Approximate runtime memory, not World file " +
            "size. Maps are estimated individually; streamed music and " +
            "ZIP package size are excluded.";
        $host.replaceChildren($usage, $bar, $breakdown, $help);
    },

    renderWorldHearingControls() {
        const $host = document.getElementById("worldHearingControls");
        if (! $host || ! this.world) return;
        const fields = [
            ["defaultTurnFactor", "Default turn factor", "number"],
            ["defaultWallTransmission", "Default wall transmission", "number"],
            ["rearMuffleEnabled", "Rear muffling enabled", "checkbox"],
        ];
        $host.replaceChildren(...fields.map(([property, label, type]) => {
            const $input = document.createElement("input");
            $input.type = type;
            $input.dataset.hearingProperty = property;
            if (type === "checkbox") {
                $input.checked = this.world.sensory.hearing[property];
            } else {
                $input.min = 0; $input.max = 1; $input.step = 0.01;
                $input.value = this.world.sensory.hearing[property];
            }
            $input.addEventListener("change", () => {
                try {
                    this.world.sensory.hearing =
                        SoundPropagationService.normalizeDefaults({
                            ...this.world.sensory.hearing,
                            [property]: type === "checkbox"
                                ? $input.checked : Number($input.value),
                        });
                } catch (error) {
                    console.error(error);
                    this.renderWorldHearingControls();
                }
            });
            const $row = document.createElement("div");
            $row.className = "world-config-row";
            const $label = document.createElement("label");
            $label.textContent = label;
            $label.htmlFor = $input.id = `worldHearing${property}`;
            $row.append($label, $input);
            return $row;
        }));
    },

    initializeMinimapControls() {
        this.renderWorldMinimapControls();
        this.renderMapMinimapControls();
    },

    initializeMapSidebarWorkspace() {
        const $sidebar = document.querySelector(".map-section .right.pane");
        const $header = $sidebar?.querySelector(".map-context-header");
        if (! $sidebar || ! $header ||
            document.getElementById("mapSidebarTabs")) {
            return;
        }

        const $switchLabel = document.createElement("label");
        $switchLabel.className = "map-quick-switcher";
        const $switchText = document.createElement("span");
        $switchText.textContent = "Change map";
        $switchText.className = "map-visually-hidden";
        const $switch = document.createElement("select");
        $switch.id = "mapQuickSwitch";
        $switch.setAttribute("aria-label", "Change current map");
        $switch.addEventListener("change", event => {
            if (event.currentTarget.value) {
                this.selectMap(event.currentTarget.value);
            }
        });
        $switchLabel.append($switchText, $switch);

        const $mode = document.createElement("output");
        $mode.id = "mapInteractionMode";
        $mode.setAttribute("aria-live", "polite");
        $header.append($switchLabel);

        const $tabs = document.createElement("div");
        $tabs.id = "mapSidebarTabs";
        $tabs.className = "map-sidebar-tabs";
        $tabs.setAttribute("role", "tablist");
        $tabs.setAttribute("aria-label", "Map workspace");

        const panels = {};
        for (const [name, label] of [
            ["edit", "Edit"], ["manage", "Manage"],
            ["properties", "Properties"], ["scripts", "Scripts"],
        ]) {
            const panelId = `mapSidebar${label}Panel`;
            const $tab = document.createElement("button");
            $tab.type = "button";
            $tab.id = `mapSidebar${label}Tab`;
            $tab.dataset.mapSidebarTab = name;
            $tab.textContent = label;
            $tab.setAttribute("role", "tab");
            $tab.setAttribute("aria-controls", panelId);
            $tab.addEventListener("click", () =>
                this.selectMapSidebarTab(name)
            );
            $tab.addEventListener("keydown", event => {
                if (! ["ArrowLeft", "ArrowRight", "Home", "End"]
                    .includes(event.key)) {
                    return;
                }
                event.preventDefault();
                const buttons = Array.from($tabs.children);
                const current = buttons.indexOf(event.currentTarget);
                const next = event.key === "Home" ? 0 :
                    event.key === "End" ? buttons.length - 1 :
                    (current + (event.key === "ArrowRight" ? 1 : -1) +
                        buttons.length) % buttons.length;
                buttons[next].focus();
                this.selectMapSidebarTab(
                    buttons[next].dataset.mapSidebarTab
                );
            });
            $tabs.appendChild($tab);

            const $panel = document.createElement("section");
            $panel.id = panelId;
            $panel.className = "map-sidebar-panel";
            $panel.dataset.mapSidebarPanel = name;
            $panel.setAttribute("role", "tabpanel");
            $panel.setAttribute("aria-labelledby", $tab.id);
            panels[name] = $panel;
        }

        $header.insertAdjacentElement("afterend", $tabs);
        $tabs.after(...Object.values(panels));

        const move = (panel, ...nodes) => nodes.filter(Boolean)
            .forEach(node => panels[panel].appendChild(node));
        const $region = document.getElementById("regionSelect")?.closest(
            "fieldset"
        );
        const $mapSelection = document.getElementById("mapSelect")?.closest(
            "fieldset"
        );
        const $generator = $sidebar.querySelector(".map-generator");
        move("manage", $sidebar.querySelector(".map-browser"), $region,
            $mapSelection, document.getElementById("mapContentActions"),
            $generator);

        const $minimapFieldset = document.getElementById("mapMinimapControls");
        const $minimapDetails = document.createElement("details");
        $minimapDetails.id = "mapMinimapDisclosure";
        $minimapDetails.className = "map-minimap-disclosure";
        const $minimapSummary = document.createElement("summary");
        $minimapSummary.append("Minimap Overrides ");
        const $minimapCount = document.createElement("output");
        $minimapCount.id = "mapMinimapOverrideCount";
        $minimapCount.textContent = "0 customized";
        $minimapSummary.appendChild($minimapCount);
        const $minimapHelp = $minimapFieldset?.querySelector(".form-help");
        const $minimapHost = document.getElementById(
            "mapMinimapOverrideControls"
        );
        const $resetMinimap = document.createElement("button");
        $resetMinimap.id = "resetMapMinimapOverrides";
        $resetMinimap.type = "button";
        $resetMinimap.textContent = "Reset All Overrides";
        $resetMinimap.addEventListener("click", () => {
            const gameMap = this.getCurrentMap();
            if (! gameMap || this.countMapMinimapOverrides(gameMap) === 0 ||
                ! window.confirm("Reset all minimap overrides for this map?")) {
                return;
            }
            gameMap.minimap = MinimapConfiguration.normalize({}, {
                sparse: true,
            });
            this.renderMapMinimapControls();
            this.scheduleInformationArchitectureUpdate?.();
        });
        $minimapDetails.append($minimapSummary);
        if ($minimapHelp) {
            $minimapHelp.textContent =
                "Checked settings customize this map; unchecked settings " +
                "inherit the current World defaults.";
            $minimapDetails.appendChild($minimapHelp);
        }
        if ($minimapHost) {
            $minimapDetails.append($minimapHost, $resetMinimap);
        }
        $minimapFieldset?.replaceWith($minimapDetails);

        move("properties", document.getElementById("mapBackgroundControls"),
            document.getElementById("mapDimensions"),
            document.getElementById("mapEntranceControls"), $minimapDetails);

        const $scriptHost = document.getElementById("mapScriptEditors");
        const $scriptDetails = $scriptHost?.closest("details");
        move("scripts", $scriptHost);
        $scriptDetails?.remove();

        // A shared section shell keeps each editing layer aligned without
        // changing the controls' identities or their existing listeners.
        const makeEditSection = (name, key, nodes) => {
            const $section = document.createElement("section");
            $section.className = "map-edit-chunk";
            $section.dataset.mapEditSection = key;
            const $heading = document.createElement("h3");
            $heading.className = "map-edit-chunk-heading";
            $heading.id = `mapEditSection${key[0].toUpperCase()}` +
                `${key.slice(1)}Heading`;
            $heading.textContent = name;
            $section.setAttribute("aria-labelledby", $heading.id);
            const $body = document.createElement("div");
            $body.className = "map-edit-chunk-body";
            $body.append(...nodes.filter(Boolean));
            $section.append($heading, $body);
            panels.edit.appendChild($section);
            return $section;
        };
        panels.edit.appendChild($mode);
        const $editing = $sidebar.querySelector(".map-editing-controls");
        const $primaryGroups = $editing?.querySelectorAll(
            ":scope > .editor-control-group"
        ) ?? [];
        makeEditSection("Layer", "layer", [$primaryGroups[0]]);
        makeEditSection("Tool", "tool", [$primaryGroups[1]]);
        makeEditSection("Brush", "brush", Array.from(
            $editing?.querySelectorAll(
                ":scope > [data-map-brush-controls]"
            ) ?? []
        ));
        makeEditSection("Region", "region", [
            $editing?.querySelector(":scope > [data-map-region-controls]"),
        ]);
        $editing?.remove();
        for (const [key, name] of [
            ["terrain", "Terrain"], ["lighting", "Lighting"],
            ["fog", "Fog"], ["particles", "Particles"],
            ["entities", "Entities"],
        ]) {
            makeEditSection(name, key, [
                $sidebar.querySelector(`[data-map-layer-controls="${key}"]`),
            ]);
        }

        const $selectionHeading = document.createElement("h2");
        $selectionHeading.className = "map-panel-heading selection-heading";
        $selectionHeading.textContent = "Selection";
        const $selectionDetails = document.createElement("div");
        $selectionDetails.id = "mapSelectionDetails";
        $selectionDetails.append($selectionHeading,
            document.getElementById("mapCellInspector"),
            document.getElementById("mapEntityInspector"));
        move("edit", $selectionDetails);
        this.updateMapEditSectionVisibility();

        $sidebar.querySelectorAll(":scope > .map-panel-heading")
            .forEach(node => node.remove());

        const $empty = document.createElement("div");
        $empty.id = "mapSidebarEmpty";
        $empty.className = "empty-state map-sidebar-empty";
        const $emptyText = document.createElement("p");
        $emptyText.textContent = "No map is selected.";
        const $manageButton = document.createElement("button");
        $manageButton.type = "button";
        $manageButton.textContent = "Manage maps";
        $manageButton.addEventListener("click", () =>
            this.selectMapSidebarTab("manage")
        );
        $empty.append($emptyText, $manageButton);
        $tabs.insertAdjacentElement("beforebegin", $empty);

        document.querySelectorAll('input[name="editor-tab"]')
            .forEach($tab => $tab.addEventListener("change", event => {
                if (event.currentTarget.id === "tabMap" &&
                    event.currentTarget.checked) {
                    this.refreshMapEntityInventoryFromDefinitions();
                }
                const exitingTabMap =
                    event.currentTarget.checked &&
                    event.currentTarget.id !== "tabMap";

                if (exitingTabMap) {
                    this.closeSurfaceTexturePicker?.();
                    this.clearHeldMapActions();
                    this.cancelMapEntrancePlacement();
                    this.clearMapBrushPreview();
                    if (typeof Tooltip !== "undefined") {
                        Tooltip.dismiss();
                    }
                }
            }));
        document.addEventListener("keydown", event => {
            if (event.key === "Escape" &&
                this.mapEditing.entrance.isSelecting) {
                this.cancelMapEntrancePlacement();
            }
        });

        this.selectMapSidebarTab(this.mapSidebarTab);
        this.updateMapSidebarWorkspace();
    },

    selectMapSidebarTab(tab) {
        const tabs = ["edit", "manage", "properties", "scripts"];
        if (! tabs.includes(tab)) {
            return false;
        }
        if (tab !== "edit") this.closeSurfaceTexturePicker?.();
        if (tab !== this.mapSidebarTab) {
            this.clearHeldMapActions();
            this.cancelMapEntrancePlacement();
        }
        this.mapSidebarTab = tab;
        if (tab !== "edit") {
            this.clearMapBrushPreview();
            if (typeof Tooltip !== "undefined") {
                Tooltip.dismiss();
            }
        }
        document.querySelectorAll("[data-map-sidebar-tab]").forEach($tab => {
            const selected = $tab.dataset.mapSidebarTab === tab;
            $tab.setAttribute("aria-selected", String(selected));
            $tab.tabIndex = selected ? 0 : -1;
        });
        document.querySelectorAll("[data-map-sidebar-panel]")
            .forEach($panel => {
                $panel.hidden = $panel.dataset.mapSidebarPanel !== tab;
            });
        return true;
    },

    cancelMapEntrancePlacement() {
        if (! this.mapEditing.entrance.isSelecting) {
            return false;
        }
        this.clearHeldMapActions();
        this.mapEditing.entrance.isSelecting = false;
        this.clearMapBrushPreview();
        this.updateMapEntranceControls();
        return true;
    },

    updateMapSidebarWorkspace() {
        const gameMap = this.getCurrentMap?.();
        const $sidebar = document.querySelector(".map-section .right.pane");
        if ($sidebar) {
            $sidebar.dataset.hasMap = String(Boolean(gameMap));
        }
        const $empty = document.getElementById("mapSidebarEmpty");
        if ($empty) {
            $empty.hidden = Boolean(gameMap);
        }
        const $width = document.getElementById("mapCurrentWidth");
        const $height = document.getElementById("mapCurrentHeight");
        if ($width) $width.value = gameMap?.width ?? "-";
        if ($height) $height.value = gameMap?.height ?? "-";
        this.updateMapQuickSwitcher?.();
    },

    getNestedValue(source, path) {
        return path.reduce((value, key) => value?.[key], source);
    },

    setNestedValue(target, path, value) {
        let owner = target;
        for (const key of path.slice(0, -1)) {
            owner[key] ??= {};
            owner = owner[key];
        }
        owner[path.at(-1)] = value;
    },

    deleteNestedValue(target, path) {
        const owners = [target];
        let owner = target;
        for (const key of path.slice(0, -1)) {
            owner = owner?.[key];
            if (! owner) {
                return;
            }
            owners.push(owner);
        }
        delete owner[path.at(-1)];
        for (let index = path.length - 2; index >= 0; index--) {
            const parent = owners[index];
            const key = path[index];
            if (parent[key] && Object.keys(parent[key]).length === 0) {
                delete parent[key];
            }
        }
    },

    minimapControlId(prefix, path) {
        return prefix + path.map(part =>
            part.charAt(0).toUpperCase() + part.slice(1)
        ).join("");
    },

    isCanonicalHexColor(value) {
        return /^#[0-9a-f]{6}$/i.test(String(value ?? ""));
    },

    createMinimapColorControl(field, value, id) {
        const $control = document.createElement("span");
        $control.className = "minimap-color-control";
        $control.dataset.minimapColorControl = "";
        $control.dataset.nullValue = value === null ? "true" : "false";

        const $picker = document.createElement("input");
        $picker.type = "color";
        $picker.id = id;
        $picker.value = this.isCanonicalHexColor(value) ? value : "#000000";
        $picker.setAttribute("aria-label", `${field.label} color picker`);

        const $text = document.createElement("input");
        $text.type = "text";
        $text.value = value ?? "";
        $text.setAttribute("aria-label", `${field.label} color value`);
        $text.placeholder = field.nullable ? "None" : "#000000";

        $picker.addEventListener("input", () => {
            $text.value = $picker.value.toLowerCase();
            $control.dataset.nullValue = "false";
        });
        $text.addEventListener("input", () => {
            $control.dataset.nullValue = "false";
            const next = $text.value.trim();
            if (this.isCanonicalHexColor(next)) {
                $picker.value = next;
            }
        });

        $control.append($picker, $text);
        if (field.nullable) {
            const $clear = document.createElement("button");
            $clear.type = "button";
            $clear.textContent = "None";
            $clear.setAttribute("aria-label", `Clear ${field.label}`);
            $clear.addEventListener("click", () => {
                $text.value = "";
                $control.dataset.nullValue = "true";
                $control.dispatchEvent(new Event("change", { bubbles: true }));
            });
            $control.appendChild($clear);
        }
        return $control;
    },

    createMinimapValueControl(field, value, id) {
        let $control;
        if (field.type === "color") {
            return this.createMinimapColorControl(field, value, id);
        } else if (field.type === "shape") {
            $control = document.createElement("select");
            for (const shape of ["square", "circle", "diamond", "triangle",
                "cross"]) {
                $control.appendChild(new Option(shape, shape));
            }
            $control.value = value;
        } else {
            $control = document.createElement("input");
            $control.type = field.type === "boolean" ? "checkbox" :
                field.type === "number" ? "number" : "text";
            if (field.type === "boolean") {
                $control.checked = value === true;
            } else {
                $control.value = value ?? "";
            }
            for (const property of ["min", "max", "step"]) {
                if (field[property] !== undefined) {
                    $control[property] = field[property];
                }
            }
        }
        $control.id = id;
        $control.dataset.minimapFieldType = field.path?.at(-1) === "character"
            ? "character" : field.type;
        return $control;
    },

    readMinimapControlValue($control, field) {
        if (field.type === "color") {
            if ($control.dataset.nullValue === "true") {
                return null;
            }
            const value = $control.querySelector('input[type="text"]')
                .value.trim();
            if (! value || ! globalThis.CSS?.supports?.("color", value)) {
                throw new TypeError(`${field.label} must be a valid color.`);
            }
            return this.isCanonicalHexColor(value) ? value.toLowerCase() : value;
        }
        if (field.type === "boolean") {
            return $control.checked;
        }
        if (field.type === "number") {
            return Number($control.value);
        }
        if (field.type === "nullableText") {
            return $control.value.trim() || null;
        }
        return $control.value.trim();
    },

    createWorldMinimapTerrainTable(createRow) {
        const $table = document.createElement("table");
        $table.className = "world-minimap-terrain";
        $table.setAttribute("aria-label", "Wall and floor appearance");
        const $head = $table.createTHead().insertRow();
        for (const text of ["", "Character", "Color", "Background"]) {
            const $heading = document.createElement("th");
            $heading.scope = "col"; $heading.textContent = text; $head.append($heading);
        }
        const $body = $table.createTBody();
        for (const kind of ["wall", "floor"]) {
            const $row = $body.insertRow();
            const $heading = document.createElement("th");
            $heading.scope = "row"; $heading.textContent = kind === "wall" ? "Wall" : "Floor";
            $row.append($heading);
            for (const property of ["character", "foreground", "background"]) {
                const field = this.minimapControlFields.find(field =>
                    field.path.join(".") === `appearance.${kind}.${property}`);
                $row.insertCell().append(createRow(field));
            }
        }
        return $table;
    },

    appendMinimapControlSections($host, createRow, { worldAppearance = false } = {}) {
        let section = null;
        let $section = null;
        for (const field of this.minimapControlFields) {
            if (field.section !== section) {
                section = field.section;
                $section = document.createElement("fieldset");
                $section.classList.add("editor-form-grid");
                const $legend = document.createElement("legend");
                $legend.textContent = section;
                $section.appendChild($legend);
                $host.appendChild($section);
            }
            if (worldAppearance && field.path[0] === "appearance" &&
                ["wall", "floor"].includes(field.path[1]) &&
                ["character", "foreground", "background"].includes(field.path[2])) {
                if (field.path[1] === "wall" && field.path[2] === "character") {
                    $section.append(this.createWorldMinimapTerrainTable(createRow));
                }
            } else $section.appendChild(createRow(field));
        }
    },

    renderWorldMinimapControls() {
        const $host = document.getElementById("worldMinimapControls");
        if (! $host || ! this.world) {
            return;
        }
        $host.replaceChildren();
        this.appendMinimapControlSections($host, field => {
            const id = this.minimapControlId("worldMinimap", field.path);
            const value = this.getNestedValue(this.world.minimap, field.path);
            const $control = this.createMinimapValueControl(field, value, id);
            $control.addEventListener("change", () => {
                const next = structuredClone(this.world.minimap);
                this.setNestedValue(
                    next, field.path,
                    this.readMinimapControlValue($control, field)
                );
                try {
                    this.world.minimap = MinimapConfiguration.normalize(next);
                    this.renderMapMinimapControls();
                } catch (error) {
                    console.error(error);
                    this.renderWorldMinimapControls();
                }
            });
            const $row = document.createElement("div");
            $row.className = "editor-form-row";
            $row.dataset.minimapPath = field.path.join(".");
            const $label = document.createElement("label");
            $label.htmlFor = id;
            $label.className = "editor-form-label";
            const $labelText = document.createElement("span");
            $labelText.className = "editor-form-label";
            $labelText.textContent = field.label;
            const $value = document.createElement("span");
            $value.className = "editor-form-value";
            $value.appendChild($control);
            $label.appendChild($labelText);
            $row.append($label, $value);
            return $row;
        }, { worldAppearance: true });
    },

    renderMapMinimapControls() {
        const $host = document.getElementById("mapMinimapOverrideControls");
        const gameMap = this.getCurrentMap?.();
        const $count = document.getElementById("mapMinimapOverrideCount");
        const $reset = document.getElementById("resetMapMinimapOverrides");
        if (! $host || ! this.world) {
            return;
        }
        const overrideCount = gameMap
            ? this.countMapMinimapOverrides(gameMap) : 0;
        if ($count) {
            $count.value = `${overrideCount} customized`;
        }
        if ($reset) {
            $reset.disabled = overrideCount === 0;
        }
        if (! gameMap) {
            $host.replaceChildren();
            return;
        }
        const activePath = document.activeElement?.closest?.(
            "[data-minimap-override-path]"
        )?.dataset.minimapOverridePath;
        const activeIndex = activePath
            ? Array.from(document.activeElement.closest(
                "[data-minimap-override-path]"
            ).querySelectorAll("input, select, button"))
                .indexOf(document.activeElement)
            : -1;
        const effective = MinimapConfiguration.effective(
            this.world.minimap, gameMap.minimap
        );
        $host.replaceChildren();
        this.appendMinimapControlSections($host, field => {
            const id = this.minimapControlId("mapMinimap", field.path);
            const overrideId = `${id}Override`;
            const authored = this.getNestedValue(gameMap.minimap, field.path);
            const isOverridden = authored !== undefined;
            const $row = document.createElement("div");
            $row.className = "minimap-override-control editor-form-row";
            $row.dataset.minimapOverridePath = field.path.join(".");
            const $overrideLabel = document.createElement("label");
            $overrideLabel.className = "minimap-override-label editor-form-label";
            const $override = document.createElement("input");
            $override.type = "checkbox";
            $override.id = overrideId;
            $override.checked = isOverridden;
            $overrideLabel.htmlFor = overrideId;
            const $labelText = document.createElement("span");
            $labelText.textContent = field.label;
            $overrideLabel.append($override, $labelText);
            const value = isOverridden ? authored :
                this.getNestedValue(effective, field.path);
            const $control = this.createMinimapValueControl(field, value, id);
            const setDisabled = disabled => {
                if ("disabled" in $control) {
                    $control.disabled = disabled;
                }
                $control.querySelectorAll?.("input, select, button")
                    .forEach(element => element.disabled = disabled);
            };
            setDisabled(! isOverridden);
            const $value = document.createElement("div");
            $value.className = "editor-form-value minimap-override-value";
            $value.appendChild($control);
            if (! isOverridden) {
                const inherited = this.getNestedValue(effective, field.path);
                const $inherited = document.createElement("small");
                $inherited.className = "minimap-inherited-value";
                $inherited.textContent = `Inherited: ${
                    inherited === null ? "None" : String(inherited)
                }`;
                $value.appendChild($inherited);
            }
            const save = () => {
                const next = structuredClone(gameMap.minimap);
                if ($override.checked) {
                    this.setNestedValue(next, field.path,
                        this.readMinimapControlValue($control, field));
                } else {
                    this.deleteNestedValue(next, field.path);
                }
                try {
                    gameMap.minimap = MinimapConfiguration.normalize(next, {
                        sparse: true,
                    });
                    this.renderMapMinimapControls();
                } catch (error) {
                    console.error(error);
                    this.renderMapMinimapControls();
                }
            };
            $override.addEventListener("change", () => {
                if ($override.checked) {
                    setDisabled(false);
                }
                save();
            });
            $control.addEventListener("change", save);
            $row.append($overrideLabel, $value);
            return $row;
        });
        if (activePath) {
            const $row = Array.from($host.querySelectorAll(
                "[data-minimap-override-path]"
            )).find(row => row.dataset.minimapOverridePath === activePath);
            const controls = $row?.querySelectorAll("input, select, button");
            controls?.[Math.max(0, activeIndex)]?.focus();
        }
    },

    countMapMinimapOverrides(gameMap = this.getCurrentMap?.()) {
        if (! gameMap) {
            return 0;
        }
        const countLeaves = value => {
            if (value === null || typeof value !== "object" ||
                Array.isArray(value)) {
                return 1;
            }
            return Object.values(value).reduce(
                (count, child) => count + countLeaves(child), 0
            );
        };
        return countLeaves(gameMap.minimap ?? {});
    },

    initializeDefinitionControls() {
        const $list = document.getElementById("definitionList");
        const $search = document.getElementById("definitionSearch");
        if (! $list || ! $search) {
            return;
        }

        document.querySelectorAll(`input[name="definition-group"]`)
            .forEach($control => {
                $control.addEventListener("change", event => {
                    if (! event.currentTarget.checked) {
                        return;
                    }

                    this.selectDefinitionGroup(event.currentTarget.value);
                });
            });

        document.querySelectorAll("[data-definition-group-button]")
            .forEach($button => {
                $button.addEventListener("click", event => {
                    this.selectDefinitionGroup(
                        event.currentTarget.dataset.definitionGroupButton
                    );
                });
            });

        document.querySelectorAll(`input[name="definition-type"]`)
            .forEach($control => {
                $control.addEventListener("change", event => {
                    if (! event.currentTarget.checked) {
                        return;
                    }

                    this.definitionEditing.type = event.currentTarget.value;
                    const group = this.getDefinitionGroupForType(
                        this.definitionEditing.type
                    );
                    if (group) {
                        this.definitionEditing.group = group;
                        this.definitionEditing.lastTypes[group] =
                            this.definitionEditing.type;
                    }
                    this.updateDefinitionTypeControls();
                    this.updateDefinitionList();
                    this.updateDefinitionEditor();
                });
            });

        $list.addEventListener("change", event => {
            this.selectDefinition(event.currentTarget.value);
        });

        const $entityList = document.getElementById("entityDefinitionList");
        $entityList?.addEventListener("click", event => {
            const $option = event.target.closest("[data-definition-id]");
            if ($option && $entityList.contains($option)) {
                this.selectDefinition($option.dataset.definitionId);
                $entityList.focus({ preventScroll: true });
            }
        });
        $entityList?.addEventListener("keydown", event => {
            const options = Array.from($entityList.querySelectorAll(
                '[role="option"]'));
            if (! options.length) {
                return;
            }
            const currentIndex = options.findIndex(option =>
                option.dataset.definitionId === this.getSelectedDefinitionId());
            let nextIndex;
            switch (event.key) {
                case "ArrowDown":
                    nextIndex = Math.min(currentIndex + 1,
                        options.length - 1);
                    break;
                case "ArrowUp":
                    nextIndex = Math.max(currentIndex < 0 ? 0 :
                        currentIndex - 1, 0);
                    break;
                case "Home":
                    nextIndex = 0;
                    break;
                case "End":
                    nextIndex = options.length - 1;
                    break;
                default:
                    return;
            }
            event.preventDefault();
            this.selectDefinition(options[nextIndex].dataset.definitionId);
            $entityList.querySelector('[aria-selected="true"]')
                ?.scrollIntoView({ block: "nearest" });
        });

        $search.addEventListener("input", () => this.updateDefinitionList());

        this.initializeDefinitionLifecycleControls();
        this.setRadioControlValue(
            "definition-group",
            this.definitionEditing.group
        );
        this.setRadioControlValue(
            "definition-type",
            this.definitionEditing.type
        );
        this.updateDefinitionTypeControls();
        this.updateDefinitionList();
        this.updateDefinitionEditor();
    },

    updateDefinitionTypeControls() {
        this.setRadioControlValue(
            "definition-group",
            this.definitionEditing.group
        );
        this.setRadioControlValue(
            "definition-type",
            this.definitionEditing.type
        );
        document.querySelectorAll("[data-definition-group]").forEach($group => {
            $group.hidden = $group.dataset.definitionGroup !==
                this.definitionEditing.group;
        });
        const groupLabels = {
            entities: "Entities & Parties",
            abilities: "Abilities & Effects",
            inventory: "Inventory",
            vocabulary: "Vocabulary",
            quests: "Quests",
            presentations: "Combat Presentation",
        };
        let description = document.getElementById("definitionGroupDescription");
        if (! description) {
            description = document.createElement("p"); description.id = "definitionGroupDescription"; description.className = "form-help";
            document.querySelector(".definitions-section .definitions-header").after(description);
        }
        description.textContent = {
            entities: "Map Entities are reusable definitions for placed map instances. Party Members define individual members; Party Configurations arrange reusable parties and variants.",
            abilities: "Moves and Status Effects support abilities during exploration and battles. Status Effects can also apply to off-map party members.",
            inventory: "Define reusable items and equipment, then assign them to inventories and loadouts.",
            vocabulary: "Qualities and utterances define the vocabulary used by persuasion.",
            quests: "Define world-wide quests, initial properties, and BAStard lifecycle handlers for Start, Update, Complete, and Fail.",
            presentations: "Define reusable sprite transformations and overlay-driven battle animations. Combat playback will use these definitions in Stage 3.",
        }[this.definitionEditing.group];
        const typeLabels = {
            entity: "Map Entities",
            quest: "Quests",
            spriteEffect: "Sprite Effects",
            battlePresentation: "Battle Presentations",
            partyMember: "Party Members",
            partyConfiguration: "Party Configurations",
            move: "Moves",
            statusEffect: "Status Effects",
            item: "Items",
            weapon: "Weapons",
            armor: "Armor",
            ring: "Rings",
            vocabularyQuality: "Qualities",
            utterance: "Utterances",
        };
        const $breadcrumb = document.getElementById(
            "definitionSectionBreadcrumb"
        );
        if ($breadcrumb) {
            $breadcrumb.textContent =
                `Definitions > ${groupLabels[this.definitionEditing.group]}`;
        }
        const $heading = document.getElementById("definitionGroupHeading");
        if ($heading) {
            $heading.textContent =
                typeLabels[this.definitionEditing.type] ??
                groupLabels[this.definitionEditing.group];
        }
        document.querySelectorAll("[data-definition-group-button]")
            .forEach($button => {
                const selected = $button.dataset.definitionGroupButton ===
                    this.definitionEditing.group;
                if (selected) {
                    $button.setAttribute("aria-current", "page");
                } else {
                    $button.removeAttribute("aria-current");
                }
            });
    },

    getDefinitionGroupForType(type) {
        if (type === "quest") {
            return "quests";
        }
        if (["spriteEffect", "battlePresentation"].includes(type)) {
            return "presentations";
        }
        if (["move", "statusEffect"].includes(type)) return "abilities";
        if (["entity", "partyMember", "partyConfiguration"].includes(type)) {
            return "entities";
        }
        if (["item", "weapon", "armor", "ring"].includes(type)) {
            return "inventory";
        }
        if (["vocabularyQuality", "utterance"].includes(type)) {
            return "vocabulary";
        }
        return null;
    },

    selectDefinitionGroup(group) {
        if (! Object.hasOwn(this.definitionEditing.lastTypes, group)) {
            return false;
        }
        this.definitionEditing.group = group;
        this.definitionEditing.type = this.definitionEditing.lastTypes[group];
        this.updateDefinitionTypeControls();
        this.updateDefinitionList();
        this.updateDefinitionEditor();
        return true;
    },

    selectDefinitionType(type) {
        if (type === "sprite") return this.openSpriteDefinition(this.definitionEditing.selectedIds.sprite);
        const group = this.getDefinitionGroupForType(type);
        if (! group) {
            return false;
        }
        this.definitionEditing.group = group;
        this.definitionEditing.type = type;
        this.definitionEditing.lastTypes[group] = type;
        this.updateDefinitionTypeControls();
        this.updateDefinitionList();
        this.updateDefinitionEditor();
        return true;
    },

    getActiveDefinitionType() {
        return this.definitionEditing.type;
    },

    isInventoryDefinitionType(type = this.getActiveDefinitionType()) {
        return ["item", "weapon", "armor", "ring"].includes(type);
    },

    canEditDefinitionId(type = this.getActiveDefinitionType()) {
        return ["entity", "quest", "spriteEffect", "battlePresentation", "move", "statusEffect", "partyMember", "partyConfiguration", "sprite", "portrait"]
            .includes(type) || ["vocabularyQuality", "utterance"]
                .includes(type) ||
            this.isInventoryDefinitionType(type);
    },

    isDefinitionIdValid(id) {
        return this.world.isDefinitionId(id);
    },

    configureDefinitionIdInput($id) {
        $id.setAttribute("pattern", "[A-Za-z0-9_\\-]+");
        $id.title = "Use letters, numbers, hyphens or underscores";
    },

    getDefinitionTypeLabel(type = this.getActiveDefinitionType()) {
        return {
            entity: "Map Entity",
            quest: "Quest",
            spriteEffect: "Sprite Effect",
            battlePresentation: "Battle Presentation",
            move: "Move",
            statusEffect: "Status Effect",
            partyMember: "Party Member",
            partyConfiguration: "Party Configuration",
            sprite: "Sprite",
            portrait: "Portrait",
            item: "Item",
            weapon: "Weapon",
            armor: "Armor",
            ring: "Ring",
            vocabularyQuality: "Quality",
            utterance: "Utterance",
        }[type] ?? "Definition";
    },

    getDefinitionTypePluralLabel(type = this.getActiveDefinitionType()) {
        return {
            entity: "map entities",
            quest: "quests",
            spriteEffect: "sprite effects",
            battlePresentation: "battle presentations",
            move: "moves",
            statusEffect: "status effects",
            partyMember: "party members",
            partyConfiguration: "party configurations",
            sprite: "sprites",
            portrait: "portraits",
            item: "items",
            weapon: "weapons",
            armor: "armor definitions",
            ring: "rings",
            vocabularyQuality: "qualities",
            utterance: "utterances",
        }[type] ?? "definitions";
    },

    getDefinitionDisplayName(definition) {
        switch (this.getActiveDefinitionType()) {
            case "quest":
                return definition.title;
            case "utterance":
                return definition.displayText;
            case "vocabularyQuality":
                return definition.id;
            default:
                return definition.name;
        }
    },

    setDefinitionDisplayName(definition, name) {
        if (this.getActiveDefinitionType() === "quest") {
            definition.title = name;
        } else if (this.getActiveDefinitionType() === "utterance") {
            definition.displayText = name;
        } else if (this.getActiveDefinitionType() !== "vocabularyQuality") {
            definition.name = name;
        }
    },

    moveDefinitionWorkspace(destination = "definitions") {
        const $workspace = document.getElementById("definitionWorkspace");
        const $host = document.getElementById(
            destination === "visual"
                ? "visualDefinitionWorkspaceHost"
                : "definitionsWorkspaceHost"
        );

        if ($workspace && $host && $workspace.parentElement !== $host) {
            $host.appendChild($workspace);
        }
    },

    initializeDefinitionLifecycleControls() {
        const $new = document.getElementById("newDefinition");
        const $duplicate = document.getElementById("duplicateDefinition");
        const $delete = document.getElementById("deleteDefinition");

        if (! $new || ! $duplicate || ! $delete) {
            return;
        }

        $new.addEventListener("click", () => {
            const type = this.getActiveDefinitionType();
            if (this.isImageDefinitionType(type)) {
                this.chooseImageDefinitionFiles(type);
                return;
            }
            this.createNewDefinition(type);
        });

        $duplicate.addEventListener("click", () =>
            this.duplicateCurrentDefinition());

        $delete.addEventListener("click", () => {
            this.deleteSelectedDefinition();
        });

    },

    getNewDefinitionIdentity(type = this.getActiveDefinitionType()) {
        return {
            sprite: { id: "sprite_1", name: "New Sprite" },
            entity: { id: "entity_1", name: "New Map Entity" },
            quest: { id: "quest-1", name: "New Quest" },
            spriteEffect: { id: "sprite-effect-1", name: "New Sprite Effect" },
            battlePresentation: {
                id: "battle-presentation-1", name: "New Battle Presentation",
            },
            move: { id: "move_1", name: "New Move" },
            statusEffect: { id: "status_1", name: "New Status Effect" },
            partyMember: { id: "party_member_1", name: "New Party Member" },
            partyConfiguration: {
                id: "party_configuration_1",
                name: "New Party Configuration",
            },
            item: { id: "item1", name: "New Item" },
            weapon: { id: "weapon1", name: "New Weapon" },
            armor: { id: "armor1", name: "New Armor" },
            ring: { id: "ring1", name: "New Ring" },
            vocabularyQuality: { id: "new-quality" },
            utterance: { id: "utterance_1", name: "New Utterance" },
        }[type] ?? { id: "definition_1", name: "New Definition" };
    },

    getDefinitionsForType(type) {
        const getter = {
            entity: "getEntityDefinitions",
            quest: "getQuestDefinitions",
            spriteEffect: "getSpriteEffectDefinitions",
            battlePresentation: "getBattlePresentationDefinitions",
            move: "getMoveDefinitions",
            statusEffect: "getStatusEffectDefinitions",
            partyMember: "getPartyMemberDefinitions",
            partyConfiguration: "getPartyConfigurationDefinitions",
            sprite: "getSpriteDefinitions",
            portrait: "getPortraitDefinitions",
            item: "getItemDefinitions",
            weapon: "getWeaponDefinitions",
            armor: "getArmorDefinitions",
            ring: "getRingDefinitions",
            vocabularyQuality: "getPersuasionQualityDefinitions",
            utterance: "getUtteranceDefinitions",
        }[type];
        return getter ? this.world[getter]() : [];
    },

    createUniqueDefinitionId(type, preferredBase) {
        let base = String(preferredBase ?? "").trim()
            .replace(/[^A-Za-z0-9_-]+/g, "_");
        if (! this.world.isDefinitionId(base)) {
            base = "definition_1";
        }

        const ids = new Set(this.getDefinitionsForType(type)
            .map(definition => definition.id));
        if (! ids.has(base)) {
            return base;
        }

        let suffix = 2;
        while (ids.has(`${base}-${suffix}`)) {
            suffix++;
        }
        return `${base}-${suffix}`;
    },

    focusPrimaryDefinitionField() {
        setTimeout(() => {
            const $field = document.querySelector(
                "#definitionEditor [data-definition-primary-field]"
            );
            $field?.focus();
            $field?.select();
        }, 0);
    },

    createNewDefinition(type = this.getActiveDefinitionType()) {
        if (type !== this.getActiveDefinitionType()) {
            if (! this.selectDefinitionType(type)) {
                this.definitionEditing.type = type;
            }
        }
        const previousId = this.getSelectedDefinitionId();
        const identity = this.getNewDefinitionIdentity(type);
        const id = this.createUniqueDefinitionId(type, identity.id);
        const definition = this.createDefinitionDefaults(id, identity.name);
        if (type === "sprite") {
            this.spriteDrafts.clear();
            this.spriteDrafts.set(id, definition);
            this.definitionEditing.selectedIds.sprite = id;
            this.updateDefinitionList();
            this.updateDefinitionEditor();
            this.focusPrimaryDefinitionField();
            return definition;
        }
        if (! this.setDefinition(definition)) {
            console.error(
                `Could not create ${this.getDefinitionTypeLabel(type)}.`
            );
            this.definitionEditing.selectedIds[type] = previousId;
            return null;
        }
        this.definitionEditing.selectedIds[type] = id;
        this.revealDefinition?.(id);
        if (type === "entity") {
            this.refreshEntityDefinitionConsumers();
        }
        this.updateDefinitionList();
        this.updateDefinitionEditor();
        this.focusPrimaryDefinitionField();
        return this.getDefinitionById(id);
    },

    duplicateCurrentDefinition() {
        if (this.getActiveDefinitionType() === "sprite" && this.spriteDrafts.size) return null;
        const source = this.getSelectedDefinition();
        if (! source) {
            return null;
        }
        const type = this.getActiveDefinitionType();
        const preferredId = this.isInventoryDefinitionType(type)
            ? `${source.id}Copy` : `${source.id}-copy`;
        const id = this.createUniqueDefinitionId(type, preferredId);
        const definition = structuredClone(source);
        definition.id = id;
        if (type === "quest") {
            definition.title = `${source.title} Copy`;
        } else if (type === "utterance") {
            definition.displayText = `${source.displayText} Copy`;
        } else if (type !== "vocabularyQuality") {
            definition.name = `${source.name} Copy`;
        }
        if (! this.setDefinition(definition)) {
            console.error(
                `Could not duplicate ${this.getDefinitionTypeLabel(type)}.`
            );
            return null;
        }
        this.definitionEditing.selectedIds[type] = id;
        this.revealDefinition?.(id);
        if (type === "entity") {
            this.refreshEntityDefinitionConsumers();
        }
        this.updateDefinitionList();
        this.updateDefinitionEditor();
        this.focusPrimaryDefinitionField();
        return this.getDefinitionById(id);
    },

    updateDefinitionEditor() {
        const $editor = document.getElementById("definitionEditor");
        if (! $editor) {
            return;
        }

        const spriteMode = this.getActiveDefinitionType() === "sprite";
        document.getElementById("definitionWorkspace")?.classList.toggle("sprite-authoring", spriteMode);
        $editor.classList.toggle("sprite-editor-active", spriteMode);
        if (spriteMode && this.renderSpriteWorkspace) {
            this.renderSpriteWorkspace($editor, this.getSelectedDefinition());
            this.scheduleSpriteSidebarLayout?.();
            return;
        }
        this.clearDefinitionPreviews();
        this.spriteWorkspaceState = null;

        const definition = this.getSelectedDefinition();
        if (! definition) {
            $editor.replaceChildren();

            const $message = document.createElement("p");
            const typeLabel = this.getDefinitionTypeLabel().toLowerCase();
            const vowels = ["a", "e", "i", "o", "u", "y"];
            const article = vowels.includes(typeLabel.slice(0, 1)) ? "an" : "a";
            $message.textContent =
                `Select ${article} ${typeLabel} definition to edit, ` +
                `or create a new one.`;
            $editor.appendChild($message);
            return;
        }

        const $heading = document.createElement("h2");
        $heading.textContent = this.getDefinitionDisplayName(definition);

        const $fieldset = document.createElement("fieldset");
        $fieldset.classList.add("definition-identity");

        const $legend = document.createElement("legend");
        $legend.textContent = "Identity";

        const type = this.getActiveDefinitionType();
        const qualityIsIdentity = type === "vocabularyQuality";

        const $id = document.createElement("input");
        $id.type = "text";
        $id.value = definition.id;
        $id.readOnly = ! this.canEditDefinitionId();
        if (qualityIsIdentity) {
            $id.dataset.definitionPrimaryField = "";
        }

        if (! $id.readOnly) {
            $id.required = true;
            this.configureDefinitionIdInput($id);
            if (! qualityIsIdentity) {
                $id.title = "Stable reference used by scripts and World data. " +
                    "Use letters, numbers, hyphens or underscores.";
            }
            $id.autocomplete = "off";
            $id.addEventListener("change", event => {
                const nextId = event.currentTarget.value.trim();
                if (
                    nextId === definition.id ||
                    ! this.isDefinitionIdValid(nextId) ||
                    ! this.renameDefinition(definition.id, nextId)
                ) {
                    event.currentTarget.value = definition.id;
                    return;
                }

                this.definitionEditing.selectedIds[
                    this.getActiveDefinitionType()
                ] = nextId;
                this.afterDefinitionIdRename(definition.id, nextId);
                this.updateDefinitionList();
                this.updateDefinitionEditor();
            });
        }

        const $idRow = this.createDefinitionControl(
            qualityIsIdentity ? "Name" : "ID", $id);
        $fieldset.append($legend, $idRow);
        if (! qualityIsIdentity) {
            const $name = document.createElement("input");
            $name.type = "text";
            $name.value = this.getDefinitionDisplayName(definition);
            $name.required = true;
            $name.autocomplete = "off";
            $name.dataset.definitionPrimaryField = "";

            $name.addEventListener("change", event => {
                const name = event.currentTarget.value.trim();
                if (! name) {
                    event.currentTarget.value =
                        this.getDefinitionDisplayName(definition);
                    return;
                }

                this.setDefinitionDisplayName(definition, name);

                if (! this.setDefinition(definition)) {
                    event.currentTarget.value =
                        this.getDefinitionDisplayName(definition);
                    return;
                }

                $heading.textContent = name;
                if (type === "entity") {
                    this.refreshEntityDefinitionConsumers();
                }
                this.updateDefinitionList();
            });

            $fieldset.insertBefore(this.createDefinitionControl(
                type === "utterance" ? "Display text" :
                    type === "quest" ? "Title" : "Name", $name), $idRow);
        }
        $editor.replaceChildren($heading, $fieldset);

        switch (this.getActiveDefinitionType()) {
            case "quest":
                this.appendQuestDefinitionEditor($editor, definition);
                break;

            case "spriteEffect":
                this.appendSpriteEffectDefinitionEditor($editor, definition);
                break;

            case "battlePresentation":
                this.appendBattlePresentationDefinitionEditor(
                    $editor, definition);
                break;

            case "entity":
                this.appendEntityMovementEditor($editor, definition);
                this.appendEntityAppearanceEditor($editor, definition);
                this.appendEntityMinimapEditor($editor, definition);
                this.appendEntityStartingItemsEditor($editor, definition);
                this.appendEntityPartyConfigurationEditor(
                    $editor, definition);
                this.appendEntityPartyCapacityEditor($editor, definition);
                this.appendEntityDefinitionScripts($editor, definition);
                break;

            case "statusEffect":
                this.appendStatusEffectDefinitionEditor($editor, definition);
                this.appendEntityDefinitionScripts($editor, definition, "statusEffect");
                break;

            case "move":
                this.appendMoveDefinitionEditor($editor, definition);
                this.appendBattlePresentationReference($editor, definition,
                    "battlePresentationId", "Move Presentation");
                this.appendEntityDefinitionScripts($editor, definition, "move");
                break;

            case "partyMember":
                this.appendPartyMemberAppearanceEditor($editor, definition);
                this.appendPartyMemberVoiceEditor($editor, definition);
                this.appendPartyMemberBaseStatsEditor($editor, definition);
                this.appendLearnedMovesEditor($editor,
                    () => this.world.getPartyMemberDefinition(definition.id)?.learnedMoves ?? [],
                    entries => {
                        const saved = this.world.setPartyMemberDefinition({
                            ...this.world.getPartyMemberDefinition(definition.id), learnedMoves: entries });
                        if (saved) definition.learnedMoves = structuredClone(entries);
                        return saved;
                    });
                this.appendPartyMemberBattleOptions($editor, definition);
                this.appendBattlePresentationReference($editor, definition,
                    "basicAttackPresentationId", "Basic Attack Presentation");
                this.appendPartyMemberPersuasionEditor($editor, definition);
                this.appendEntityDefinitionScripts($editor, definition, true);
                break;

            case "partyConfiguration":
                this.appendPartyConfigurationEditor($editor, definition);
                break;

            case "sprite":
                this.appendSpriteDefinitionEditor($editor, definition);
                break;

            case "portrait":
                this.appendPortraitDefinitionEditor($editor, definition);
                break;

            case "item":
                this.appendItemDefinitionEditor($editor, definition);
                break;

            case "weapon":
            case "armor":
            case "ring":
                this.appendEquipmentDefinitionEditor($editor, definition);
                break;

            case "vocabularyQuality":
                this.appendVocabularyQualityEditor($editor, definition);
                break;

            case "utterance":
                this.appendUtteranceDefinitionEditor($editor, definition);
                break;
        }

        const alignedLegends = new Set([
            "Minimap", "Appearance", "Voice", "Base Stats", "Use effect",
            "Use policy", "Display", "Quality weights",
            "Persuasion disposition", "Rendering", "Viewport presentation",
        ]);
        $editor.querySelectorAll(":scope > fieldset").forEach($section => {
            if (! alignedLegends.has(
                $section.querySelector(":scope > legend")?.textContent
            )) {
                return;
            }
            $section.classList.add("editor-form-grid");
            $section.querySelectorAll(":scope > label").forEach($label =>
                $label.classList.add("editor-form-row")
            );
        });
    },

    appendQuestDefinitionEditor($editor, definition) {
        const $descriptionGroup = document.createElement("fieldset");
        $descriptionGroup.className = "editor-form-grid";
        const $descriptionLegend = document.createElement("legend");
        $descriptionLegend.textContent = "Description";
        const $description = document.createElement("textarea");
        $description.rows = 4;
        $description.value = definition.description;
        $description.setAttribute("aria-label", "Quest description");
        $description.addEventListener("change", () => {
            this.saveDefinitionChange(definition, next => {
                next.description = $description.value;
            });
        });
        $descriptionGroup.append($descriptionLegend, $description);
        $editor.appendChild($descriptionGroup);

        const $properties = document.createElement("fieldset");
        $properties.className = "quest-definition-properties";
        const $propertiesLegend = document.createElement("legend");
        $propertiesLegend.textContent = "Initial Properties";
        $properties.appendChild($propertiesLegend);
        const $help = document.createElement("p");
        $help.className = "form-help";
        $help.textContent = "These values are copied independently into " +
            "each quest's runtime state when it begins.";
        $properties.appendChild($help);
        for (const [key, value] of Object.entries(
            definition.initialProperties ?? {}
        )) {
            const $row = document.createElement("div");
            $row.className = "quest-definition-property-row";
            const $key = document.createElement("input");
            $key.type = "text";
            $key.value = key;
            $key.setAttribute("aria-label", "Property name");
            this.configureDefinitionIdInput($key);
            const $type = document.createElement("select");
            $type.setAttribute("aria-label", `Type of ${key}`);
            for (const [id, label] of [
                ["number", "Number"], ["string", "String"],
                ["boolean", "Boolean"],
            ]) {
                $type.add(new Option(label, id));
            }
            $type.value = typeof value;
            const $value = $type.value === "boolean"
                ? document.createElement("select")
                : document.createElement("input");
            $value.setAttribute("aria-label", `Initial value of ${key}`);
            if ($type.value === "boolean") {
                $value.add(new Option("False", "false"));
                $value.add(new Option("True", "true"));
                $value.value = String(value);
            } else {
                $value.type = $type.value === "number" ? "number" : "text";
                $value.value = String(value);
                if ($type.value === "number") {
                    $value.step = "any";
                }
            }
            const save = () => {
                const nextKey = $key.value.trim();
                if (!this.world.isDefinitionId(nextKey)) {
                    $key.value = key;
                    return;
                }
                const nextType = $type.value;
                let nextValue = nextType === "boolean" ?
                    $value.value === "true" : nextType === "number" ?
                    Number($value.value) : $value.value;
                if (nextType !== typeof value) {
                    nextValue = nextType === "boolean" ? false :
                        nextType === "number" ? 0 : "";
                }
                if (!QuestDefinitionSchema.isValue(nextValue)) {
                    return;
                }
                const collision = nextKey !== key &&
                    Object.hasOwn(definition.initialProperties, nextKey);
                if (collision) {
                    $key.value = key;
                    return;
                }
                this.saveDefinitionChange(definition, next => {
                    delete next.initialProperties[key];
                    next.initialProperties[nextKey] = nextValue;
                });
            };
            $key.addEventListener("change", save);
            $type.addEventListener("change", save);
            $value.addEventListener("change", save);
            const $remove = document.createElement("button");
            $remove.type = "button";
            $remove.className = "danger-action";
            $remove.textContent = "×";
            $remove.title = `Remove ${key}`;
            $remove.setAttribute("aria-label", `Remove ${key}`);
            $remove.addEventListener("click", () => {
                this.saveDefinitionChange(definition, next => {
                    delete next.initialProperties[key];
                });
            });
            $row.append($key, $type, $value, $remove);
            $properties.appendChild($row);
        }
        const $add = document.createElement("button");
        $add.type = "button";
        $add.textContent = "+ Add Property";
        $add.addEventListener("click", () => {
            let index = 1;
            while (Object.hasOwn(definition.initialProperties,
                `property-${index}`)) {
                index++;
            }
            this.saveDefinitionChange(definition, next => {
                next.initialProperties[`property-${index}`] = 0;
            });
        });
        $properties.appendChild($add);
        $editor.appendChild($properties);

        const $scripts = document.createElement("fieldset");
        $scripts.className = "quest-definition-scripts";
        const $legend = document.createElement("legend");
        $legend.textContent = "BAStard Lifecycle Scripts";
        const $notice = document.createElement("p");
        $notice.className = "form-help";
        $notice.textContent = "Start runs when accepted; Update runs after " +
            "active quest properties change; Complete and Fail run once " +
            "when the quest reaches that status.";
        $scripts.append($legend, $notice);
        for (const [eventName, label] of [
            ["start", "Start"], ["update", "Update"],
            ["complete", "Complete"], ["fail", "Fail"],
        ]) {
            const $label = document.createElement("label");
            $label.className = "vertical";
            $label.textContent = label;
            const $script = document.createElement("textarea");
            $script.rows = 4;
            $script.value = definition.scripts?.[eventName] ?? "";
            $script.spellcheck = false;
            $script.addEventListener("change", () => {
                this.saveDefinitionChange(definition, next => {
                    next.scripts[eventName] = $script.value;
                });
            });
            $label.appendChild($script);
            $scripts.appendChild($label);
        }
        $editor.appendChild($scripts);
    },

    appendVocabularyQualityEditor($editor, definition) {
        const $label = document.createElement("label");
        $label.className = "vertical";
        $label.textContent = "Author notes / description";
        const $description = document.createElement("textarea");
        $description.id = "vocabularyQualityDescription";
        $description.value = definition.description ?? "";
        $description.addEventListener("change", () => {
            this.saveDefinitionChange(definition, next => {
                next.description = $description.value;
            });
        });
        $label.appendChild($description);
        $editor.appendChild($label);
    },

    appendPersuasionWeightEditor($editor, definition, options = {}) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = options.legend;
        $fieldset.appendChild($legend);
        const qualities = this.world.getPersuasionQualityDefinitions()
            .slice().sort((a, b) => a.id.localeCompare(b.id));
        if (! qualities.length) {
            const $message = document.createElement("p");
            $message.textContent =
                "Create vocabulary qualities before assigning weights.";
            $fieldset.appendChild($message);
        }
        for (const quality of qualities) {
            const $weight = document.createElement("input");
            $weight.type = "number";
            $weight.min = "-1";
            $weight.max = "1";
            $weight.step = "0.05";
            $weight.dataset.persuasionQualityId = quality.id;
            $weight.value = options.getWeights(definition)[quality.id] ?? 0;
            $weight.addEventListener("change", () => {
                const value = Number($weight.value);
                if (! Number.isFinite(value) || value < -1 || value > 1) {
                    $weight.reportValidity();
                    return;
                }
                this.saveDefinitionChange(definition, next => {
                    const weights = options.getWeights(next, true);
                    if (value === 0) {
                        delete weights[quality.id];
                    } else {
                        weights[quality.id] = value;
                    }
                });
            });
            $fieldset.appendChild(this.createDefinitionControl(
                quality.id, $weight));
        }
        $editor.appendChild($fieldset);
    },

    appendUtteranceDefinitionEditor($editor, definition) {
        this.appendPersuasionWeightEditor($editor, definition, {
            legend: "Quality weights",
            getWeights: (current, create = false) => {
                if (create) current.qualities ??= {};
                return current.qualities ?? {};
            },
        });
    },

    renderWorldCombatRules() {
        const host = document.getElementById("worldCombatRules");
        if (!host) return;
        const rules = BattleAccuracy.normalizeRules(this.world.combatRules);
        host.replaceChildren();
        const example = document.createElement("output");
        const refresh = () => {
            const matchups = [5, 10, 15].map(attackerLevel =>
                BattleAccuracy.calculateHitChance({ rules: this.world.combatRules,
                    attackerLevel, targetLevel: 10 }));
            example.textContent = `Hit chance: five levels below ${matchups[0].toFixed(2)}%, equal level ${matchups[1].toFixed(2)}%, five levels above ${matchups[2].toFixed(2)}%.`;
        };
        for (const [key, label] of [
            ["baseMissChancePercent", "Base miss chance (%)"],
            ["maximumNaturalMissChancePercent", "Maximum natural miss chance (%)"],
            ["missChancePerLevelDifferencePercent", "Miss chance per level difference (pp)"],
        ]) {
            const input = this.createDefinitionNumberInput({
                value: rules[key], minimum: 0, maximum: 100, step: "any", required: true,
                onChange: value => {
                    this.world.combatRules = BattleAccuracy.normalizeRules({ ...this.world.combatRules, [key]: value });
                    refresh();
                },
            });
            input.id = key;
            host.append(this.createDefinitionControl(label, input));
        }
        host.append(example);
        refresh();
    },

    appendMoveDefinitionEditor($editor, definition) {
        const $form = document.createElement("fieldset");
        $form.className = "move-definition-fields";
        const $legend = document.createElement("legend");
        $legend.textContent = "Move";
        const $status = document.createElement("p");
        $status.setAttribute("role", "status");
        $form.appendChild($legend);
        for (const [key, label, type] of [
            ["description", "Description", "textarea"],
            ["powerPoints", "Power Points", "number"],
            ["speedModifier", "Speed Modifier", "number"],
            ["targetPolicy", "Target policy", "select"],
        ]) {
            const $label = document.createElement("label");
            $label.textContent = label;
            const $input = document.createElement(type === "number" ? "input" : type);
            $input.id = `move${key[0].toUpperCase()}${key.slice(1)}`;
            if (type === "number") {
                $input.type = "number"; $input.step = "1";
                $input.min = key === "powerPoints" ? "1" : String(-Number.MAX_SAFE_INTEGER);
                $input.max = String(Number.MAX_SAFE_INTEGER);
                $input.required = true;
            }
            if (type === "select") {
                for (const [value, name] of [["self", "Self"], ["singleAlly", "Single ally"],
                    ["singleEnemy", "Single enemy"]]) $input.add(new Option(name, value));
            }
            $input.value = definition[key];
            $input.addEventListener("change", () => {
                const current = this.world.getMoveDefinition(definition.id);
                const next = { ...current, [key]: type === "number" ? $input.valueAsNumber : $input.value };
                try {
                    this.world.normalizeMoveDefinition(next);
                    if (! this.world.setMoveDefinition(next)) throw new Error("Power Points conflict with an authored learned move override.");
                    Object.assign(definition, next);
                    $status.textContent = "";
                } catch (error) {
                    $status.textContent = error.message;
                    $input.value = current[key];
                }
            });
            $label.appendChild($input); $form.appendChild($label);
        }
        const check = document.createElement("input");
        check.type = "checkbox"; check.id = "moveAccuracyCheck";
        check.checked = definition.accuracyCheck === true;
        const modifier = this.createDefinitionNumberInput({
            value: definition.accuracyModifier ?? 0, minimum: -100, maximum: 100, step: "any", required: true,
            onChange: value => {
                const next = { ...this.world.getMoveDefinition(definition.id), accuracyModifier: value };
                if (this.world.setMoveDefinition(next)) Object.assign(definition, next);
            },
        });
        modifier.id = "moveAccuracyModifier"; modifier.disabled = !check.checked;
        check.onchange = () => {
            const next = { ...this.world.getMoveDefinition(definition.id), accuracyCheck: check.checked };
            if (this.world.setMoveDefinition(next)) Object.assign(definition, next);
            modifier.disabled = !check.checked;
        };
        $form.append(this.createDefinitionControl("Check accuracy", check),
            this.createDefinitionControl("Accuracy modifier (pp)", modifier));
        $form.appendChild($status); $editor.appendChild($form);
        const $note = document.createElement("p");
        $note.textContent = "Use must return true or false. Each attempted execution costs 1 PP. Can Use is pure; After Use presents committed results. Unchecked Moves bypass accuracy. Checked Moves spend PP even on a miss.";
        $editor.appendChild($note);
        const $usage = document.createElement("section");
        $usage.className = "move-usage";
        const $heading = document.createElement("h3"); $heading.textContent = "Used by";
        $usage.appendChild($heading);
        const references = this.world.getMoveDefinitionReferences(definition.id);
        for (const reference of references) {
            const $line = document.createElement("p"); $line.textContent = reference.label;
            $usage.appendChild($line);
        }
        if (! references.length) $usage.append("No authored Learned Moves reference this Move.");
        const scriptReferences = this.world.getMoveScriptReferences?.(definition.id) ?? [];
        if (scriptReferences.length) {
            const $warning = document.createElement("p");
            $warning.textContent = `${scriptReferences.length} BAStard reference(s) use this ID. ` +
                "Renaming or deleting the Move requires updating those scripts; script text is not rewritten.";
            $usage.appendChild($warning);
        }
        $editor.appendChild($usage);
    },

    appendLearnedMovesEditor($host, getEntries, commit, options = {}) {
        const $section = document.createElement("fieldset");
        $section.className = "learned-moves-editor";
        $host.appendChild($section);

        const render = () => {
            $section.replaceChildren();
            const $legend = document.createElement("legend");
            $legend.textContent = "Learned Moves";
            $section.appendChild($legend);

            const inherited = options.override && getEntries() === undefined;
            const entries = structuredClone(inherited
                ? options.defaults() : getEntries() ?? []);
            const $status = document.createElement("p");
            $status.className = "learned-moves-status";
            $status.setAttribute("role", "status");
            const save = next => {
                try {
                    if (next !== undefined) {
                        this.world.normalizeLearnedMoves(next);
                    }
                    if (commit(next) === false) {
                        throw new Error("Could not save Learned Moves.");
                    }
                    render();
                } catch (error) {
                    $status.textContent = error.message;
                }
            };

            if (options.override) {
                const $label = document.createElement("label");
                $label.className = "learned-moves-mode-control";
                const $caption = document.createElement("span");
                $caption.textContent = "Learned Moves mode";
                const $mode = document.createElement("select");
                $mode.className = "learned-moves-mode";
                $mode.add(new Option("Inherit definition moves", "inherit"));
                $mode.add(new Option("Replace learned moves", "replace"));
                $mode.value = inherited ? "inherit" : "replace";
                $mode.addEventListener("change", () => save(
                    $mode.value === "inherit" ? undefined : entries));
                $label.append($caption, $mode);
                $section.appendChild($label);
                const $help = document.createElement("p");
                $help.className = "form-help";
                $help.textContent = "Replacement uses the whole ordered " +
                    "list; an empty replacement knows no moves.";
                $section.appendChild($help);
            }

            if (! entries.length) {
                const $empty = document.createElement("p");
                $empty.className = "form-help";
                $empty.textContent = "No learned moves.";
                $section.appendChild($empty);
            }

            const $list = document.createElement("div");
            $list.className = "learned-moves-list";
            entries.forEach((entry, index) => {
                const move = this.world.getMoveDefinition(entry.moveId);
                const $row = document.createElement("div");
                $row.className = "learned-move-row";
                $row.dataset.moveId = entry.moveId;
                const $name = document.createElement("strong");
                $name.className = "learned-move-name";
                $name.textContent = move
                    ? `${move.name} (${entry.moveId}) — ` +
                        `${move.powerPoints} Power Points`
                    : `Missing Move: ${entry.moveId}. ` +
                        "Choose a valid Move or remove this entry.";
                $row.appendChild($name);

                const $values = document.createElement("div");
                $values.className = "learned-move-values";
                for (const [key, label] of [
                    ["maxPowerPoints", "Maximum Power Points"],
                    ["currentPowerPoints", "Starting Power Points"],
                ]) {
                    const $label = document.createElement("label");
                    $label.className = "learned-move-stat";
                    const $caption = document.createElement("span");
                    $caption.textContent = label;
                    const $input = document.createElement("input");
                    $input.type = "number";
                    $input.min = "0";
                    $input.max = String(Number.MAX_SAFE_INTEGER);
                    $input.step = "1";
                    $input.value = entry[key] ?? "";
                    $input.disabled = inherited;
                    $input.placeholder = key === "maxPowerPoints"
                        ? `Inherit (${move?.powerPoints ?? "?"})`
                        : "Start full (" +
                            `${entry.maxPowerPoints ?? move?.powerPoints ?? "?"})`;
                    $input.addEventListener("change", () => {
                        const next = structuredClone(entries);
                        if ($input.value === "") {
                            delete next[index][key];
                        } else {
                            next[index][key] = $input.valueAsNumber;
                        }
                        save(next);
                    });
                    $label.append($caption, $input);
                    $values.appendChild($label);
                }
                $row.appendChild($values);

                const $actions = document.createElement("div");
                $actions.className = "learned-move-actions";
                for (const [action, label, disabled] of [
                    ["up", "Up", index === 0],
                    ["down", "Down", index === entries.length - 1],
                    ["remove", "Remove", false],
                ]) {
                    const $button = document.createElement("button");
                    $button.type = "button";
                    $button.dataset.learnedMoveAction = action;
                    $button.textContent = label;
                    $button.setAttribute("aria-label",
                        `${label} learned move ${entry.moveId}`);
                    $button.disabled = inherited || disabled;
                    $button.addEventListener("click", () => {
                        const next = structuredClone(entries);
                        if (action === "remove") {
                            next.splice(index, 1);
                        } else {
                            const other = index + (action === "up" ? -1 : 1);
                            [next[index], next[other]] =
                                [next[other], next[index]];
                        }
                        save(next);
                    });
                    $actions.appendChild($button);
                }
                $row.appendChild($actions);
                $list.appendChild($row);
            });
            $section.appendChild($list);

            const $addRow = document.createElement("div");
            $addRow.className = "learned-move-add";
            const $picker = document.createElement("select");
            $picker.className = "learned-move-picker";
            $picker.setAttribute("aria-label", "Move to learn");
            for (const move of this.world.getMoveDefinitions().filter(move =>
                ! entries.some(entry => entry.moveId === move.id))) {
                $picker.add(new Option(`${move.name} (${move.id})`, move.id));
            }
            $picker.disabled = inherited || ! $picker.options.length;
            const $add = document.createElement("button");
            $add.type = "button";
            $add.textContent = "Add Move";
            $add.disabled = $picker.disabled;
            $add.addEventListener("click", () => save([
                ...entries, { moveId: $picker.value },
            ]));
            $addRow.append($picker, $add);
            $section.append($addRow, $status);
            if (! this.world.getMoveDefinitions().length) {
                const $create = document.createElement("button");
                $create.type = "button";
                $create.textContent = "Create a Move Definition";
                $create.addEventListener("click", () => {
                    this.selectDefinitionType("move");
                    this.createNewDefinition("move");
                });
                $section.appendChild($create);
            }
        };
        render();
    },

    appendPartyMemberPersuasionEditor($editor, definition) {
        this.appendPersuasionWeightEditor($editor, definition, {
            legend: "Persuasion disposition",
            getWeights: (current, create = false) => {
                if (create) {
                    current.persuasion ??= {};
                    current.persuasion.disposition ??= {};
                }
                return current.persuasion?.disposition ?? {};
            },
        });
    },

    appendItemDefinitionEditor($editor, definition) {
        this.appendInventoryDetailsEditor($editor, definition);
        this.appendItemHealEditor($editor, definition);
        this.appendItemUsePolicyEditor($editor, definition);
        this.appendEntityDefinitionScripts($editor, definition, "item");
        this.appendInventoryCommerceEditor($editor, definition);
    },

    appendPartyMemberBattleOptions($editor, definition) {
        const $checkbox = document.createElement("input");
        $checkbox.id = "partyMemberCanUseItems";
        $checkbox.type = "checkbox";
        $checkbox.checked = definition.traits?.canUse === true;
        $checkbox.addEventListener("change", () => {
            this.saveDefinitionChange(definition, next => {
                next.traits ??= {};
                next.traits.canUse = $checkbox.checked;
            });
        });
        $editor.appendChild(this.createDefinitionControl(
            "Can use items", $checkbox));
    },

    appendItemHealEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Use effect";
        const $type = document.createElement("select");
        $type.id = "itemEffectType";
        for (const [value, label] of [["", "No declared effect"],
            ["heal", "Heal by a fixed amount"],
            ["healPercentage", "Heal a percentage of maximum HP"]]) {
            const $option = document.createElement("option");
            $option.value = value;
            $option.textContent = label;
            $type.appendChild($option);
        }
        $type.value = ["heal", "healPercentage"]
            .includes(definition.effect?.type) ? definition.effect.type : "";
        const updateAmountLabel = () => {
            $amountRow.querySelector("label").textContent = $type.value ===
                "healPercentage" ? "Maximum HP restored (%)" : "HP restored";
        };
        const $amount = document.createElement("input");
        $amount.id = "itemHealAmount";
        $amount.type = "number";
        $amount.min = "1";
        $amount.step = "1";
        $amount.value = definition.effect?.type === "healPercentage"
            ? definition.effect.percentage * 100
            : definition.effect?.amount ?? 5;
        $amount.disabled = $type.value === "";
        const save = () => {
            const amount = Number($amount.value);
            const invalidAmount = $type.value &&
                (! Number.isSafeInteger(amount) || amount < 1 ||
                    $type.value === "healPercentage" && amount > 100);
            if (invalidAmount) {
                $amount.reportValidity();
                return;
            }
            this.saveDefinitionChange(definition, next => {
                if ($type.value === "heal") {
                    next.effect = { type: "heal", amount };
                    next.usePolicy ??= {};
                    next.usePolicy.effectMode = "builtIn";
                } else if ($type.value === "healPercentage") {
                    next.effect = {
                        type: "healPercentage",
                        percentage: amount / 100,
                    };
                    next.usePolicy ??= {};
                    next.usePolicy.effectMode = "builtIn";
                } else {
                    delete next.effect;
                    next.usePolicy ??= {};
                    next.usePolicy.effectMode = "scripted";
                }
            });
            const $effectMode = document.getElementById("itemUseEffectMode");
            if ($effectMode) {
                $effectMode.value = $type.value === "heal"
                    || $type.value === "healPercentage"
                    ? "builtIn" : "scripted";
            }
            $amount.disabled = $type.value === "";
            updateAmountLabel();
        };
        $type.addEventListener("change", save);
        $amount.addEventListener("change", save);
        const $amountRow = this.createDefinitionControl("HP restored", $amount);
        updateAmountLabel();
        $fieldset.append($legend, this.createDefinitionControl("Effect", $type),
            $amountRow);
        $editor.appendChild($fieldset);
    },

    appendItemUsePolicyEditor($editor, definition) {
        const policy = ItemUseCoordinator.normalizePolicy(definition);
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Use policy";
        $fieldset.appendChild($legend);

        const save = () => this.saveDefinitionChange(definition, next => {
            next.usePolicy = {
                contexts: [
                    $exploration.checked ? "exploration" : null,
                    $battle.checked ? "battle" : null,
                ].filter(Boolean),
                actor: { role: $actor.value, living: $actorLiving.checked,
                    canUseItems: $actorCanUseItems.checked },
                target: { kind: $target.value, allegiance: $allegiance.value,
                    allowSelf: $allowSelf.checked,
                    living: $living.checked,
                    wounded: $wounded.checked,
                    required: $required.checked },
                consumption: $consumption.value,
                effectMode: $effectMode.value,
            };
        });
        const checkbox = (id, label, checked) => {
            const $input = document.createElement("input");
            $input.id = id;
            $input.type = "checkbox";
            $input.checked = checked;
            $input.addEventListener("change", save);
            $fieldset.appendChild(this.createDefinitionControl(label, $input));
            return $input;
        };
        const select = (id, label, value, options) => {
            const $select = document.createElement("select");
            $select.id = id;
            for (const [optionValue, text] of options) {
                const $option = document.createElement("option");
                $option.value = optionValue;
                $option.textContent = text;
                $select.appendChild($option);
            }
            $select.value = value;
            $select.addEventListener("change", save);
            $fieldset.appendChild(this.createDefinitionControl(label, $select));
            return $select;
        };

        const $exploration = checkbox("itemUseExploration",
            "Exploration", policy.contexts.includes("exploration"));
        const $battle = checkbox("itemUseBattle",
            "Battle", policy.contexts.includes("battle"));
        const $actor = select("itemUseActor", "Actor", policy.actor.role, [
            ["partyMember", "Any eligible party member"],
            ["playerCharacter", "Player character only"],
        ]);
        const $actorLiving = checkbox("itemUseLivingActor",
            "Require a living actor", policy.actor.living);
        const $actorCanUseItems = checkbox("itemUseCapableActor",
            "Require an actor who can use items", policy.actor.canUseItems);
        const $target = select("itemUseTarget", "Target", policy.target.kind, [
            ["none", "No target"], ["member", "Member"],
        ]);
        const $allegiance = select("itemUseAllegiance", "Target allegiance",
            policy.target.allegiance, [
                ["sameParty", "Same party"], ["enemy", "Enemy"],
        ]);
        const $allowSelf = checkbox("itemUseAllowSelf",
            "Allow self targeting", policy.target.allowSelf);
        const $living = checkbox("itemUseLivingTarget",
            "Require a living target", policy.target.living);
        const $wounded = checkbox("itemUseWoundedTarget",
            "Require a wounded target", policy.target.wounded);
        const $required = checkbox("itemUseRequiredTarget",
            "Require target selection", policy.target.required);
        const $consumption = select("itemUseConsumption", "Consumption",
            policy.consumption, [["onSuccess", "Consume on success"],
                ["never", "Never consume"]]);
        const $effectMode = select("itemUseEffectMode", "Effect mode",
            policy.effectMode, [["builtIn", "Declared built-in effect"],
                ["scripted", "Primary Use script"]]);
        const $message = document.createElement("textarea");
        $message.id = "itemUseSuccessMessage";
        $message.value = definition.messages?.useSuccess ?? "";
        $message.addEventListener("input", () => {
            this.saveDefinitionChange(definition, next => {
                next.messages ??= {};
                if ($message.value) {
                    next.messages.useSuccess = $message.value;
                } else {
                    delete next.messages.useSuccess;
                }
            });
        });
        $fieldset.appendChild(this.createDefinitionControl(
            "Success message ({actor}, {target}, and {amount} are replaced)",
            $message));

        $editor.appendChild($fieldset);
    },

    getInventoryEntryLabel(category) {
        return {
            items: "Item",
            weapons: "Weapon",
            armor: "Armor",
            rings: "Ring",
        }[category] ?? category;
    },

    appendEntityStartingItemsEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        $fieldset.className = "entity-starting-inventory";
        const $legend = document.createElement("legend");
        $legend.textContent = "Starting inventory";
        $fieldset.appendChild($legend);

        const $bitcoins = document.createElement("input");
        $bitcoins.type = "number";
        $bitcoins.min = "0";
        $bitcoins.step = "1";
        $bitcoins.value = definition.inventory?.bitcoins ?? 0;
        $bitcoins.addEventListener("change", () => {
            const quantity = $bitcoins.valueAsNumber;
            if (! Number.isSafeInteger(quantity) || quantity < 0) {
                $bitcoins.reportValidity();
                return;
            }
            this.saveDefinitionChange(definition, next => {
                next.inventory ??= {};
                next.inventory.bitcoins = quantity;
            });
        });
        $fieldset.appendChild(this.createDefinitionControl(
            "Bitcoins", $bitcoins));

        const collections = [
            ["items", "Items", this.world.getItemDefinitions()],
            ["weapons", "Weapons", this.world.getWeaponDefinitions()],
            ["armor", "Armor", this.world.getArmorDefinitions()],
            ["rings", "Rings", this.world.getRingDefinitions()],
        ];
        if (collections.every(([, , definitions]) => ! definitions.length)) {
            const $hint = document.createElement("p");
            $hint.textContent =
                "Create inventory definitions to add starting contents.";
            $fieldset.appendChild($hint);
        }

        const saveContents = (category, contents) => {
            return this.saveDefinitionChange(definition, next => {
                next.inventory ??= {};
                next.inventory[category] = contents;
            });
        };
        for (const [category, label, definitions] of collections) {
            const contents = definition.inventory?.[category] ?? {};
            const byId = new Map(definitions.map(value =>
                [value.id, value]));
            const $section = document.createElement("section");
            $section.className = "map-entity-inventory-category";
            $section.dataset.inventoryCategory = category;
            const $heading = document.createElement("h4");
            $heading.textContent = label;
            $section.appendChild($heading);

            const entries = Object.entries(contents).sort(([a], [b]) =>
                (byId.get(a)?.name ?? a).localeCompare(
                    byId.get(b)?.name ?? b));
            if (! entries.length) {
                const $empty = document.createElement("p");
                $empty.className = "empty-message";
                $empty.textContent = `No ${label.toLowerCase()} assigned.`;
                $section.appendChild($empty);
            }
            for (const [id, quantity] of entries) {
                const $row = document.createElement("div");
                $row.className = "map-entity-inventory-row";
                const $name = document.createElement("span");
                $name.textContent = byId.get(id)?.name ??
                    `Missing definition (${id})`;
                const $quantity = document.createElement("input");
                $quantity.type = "number";
                $quantity.min = "1";
                $quantity.step = "1";
                $quantity.value = String(quantity);
                $quantity.dataset.startingInventoryCategory = category;
                $quantity.dataset.startingInventoryId = id;
                $quantity.setAttribute("aria-label", `${label} ${id}`);
                $quantity.addEventListener("change", () => {
                    const value = $quantity.valueAsNumber;
                    if (! Number.isSafeInteger(value) || value < 1) {
                        $quantity.value = String(quantity);
                        $quantity.reportValidity();
                        return;
                    }
                    saveContents(category, { ...contents, [id]: value });
                });
                const $remove = document.createElement("button");
                $remove.type = "button";
                $remove.textContent = "×";
                const entryLabel = this.getInventoryEntryLabel(category);
                $remove.title = `Remove ${entryLabel}`;
                $remove.setAttribute("aria-label", `Remove ${entryLabel} ${id}`);
                $remove.addEventListener("click", () => {
                    const next = { ...contents };
                    delete next[id];
                    saveContents(category, next);
                });
                $row.append($name, $quantity, $remove);
                $section.appendChild($row);
            }

            const available = definitions.filter(value =>
                ! Object.hasOwn(contents, value.id)
            ).sort((a, b) => a.name.localeCompare(b.name));
            if (available.length) {
                const $add = document.createElement("div");
                $add.className = "map-entity-inventory-add";
                const $select = document.createElement("select");
                $select.setAttribute("aria-label", `Add ${label}`);
                for (const value of available) {
                    $select.appendChild(new Option(
                        `${value.name} (${value.id})`, value.id));
                }
                const $quantity = document.createElement("input");
                $quantity.type = "number";
                $quantity.min = "1";
                $quantity.step = "1";
                $quantity.value = "1";
                $quantity.setAttribute("aria-label", `New ${label} quantity`);
                const $button = document.createElement("button");
                $button.type = "button";
                $button.textContent = "+";
                const entryLabel = this.getInventoryEntryLabel(category);
                $button.title = `Add ${entryLabel}`;
                $button.setAttribute("aria-label", `Add ${entryLabel}`);
                $button.addEventListener("click", () => {
                    const amount = $quantity.valueAsNumber;
                    if (! $select.value || ! Number.isSafeInteger(amount) ||
                        amount < 1) {
                        $quantity.reportValidity();
                        return;
                    }
                    saveContents(category, {
                        ...contents, [$select.value]: amount,
                    });
                });
                $add.append($select, $quantity, $button);
                $section.appendChild($add);
            }
            $fieldset.appendChild($section);
        }
        $editor.appendChild($fieldset);
    },

    appendEntityPartyConfigurationEditor($editor, definition) {
        const $label = document.createElement("label");
        $label.className = "editor-form-row entity-party-setting";
        $label.textContent = "Party Configuration";
        const $select = document.createElement("select");
        const configurations = this.world.getPartyConfigurationDefinitions()
            .slice().sort((a, b) => a.name.localeCompare(b.name));
        for (const configuration of [null, ...configurations]) {
            const $option = document.createElement("option");
            $option.value = configuration?.id ?? "";
            $option.textContent = configuration
                ? `${configuration.name} (${configuration.id})`
                : "None";
            $select.appendChild($option);
        }
        $select.value = definition.partyConfigurationId ?? "";
        $select.addEventListener("change", () => {
            const nextId = $select.value || null;
            const previousId = definition.partyConfigurationId ?? null;
            const preview = this.world.previewChangeEntityPartyConfiguration(
                definition.id, nextId);
            if (! preview) {
                $select.value = previousId ?? "";
                window.alert("The Party Configuration change is not valid.");
                return;
            }
            if (preview.resetCount > 0 && ! window.confirm(
                `${preview.resetCount} placement variant selection(s) will ` +
                "be reset to Default because they do not exist in the new " +
                "Party Configuration. Continue?"
            )) {
                $select.value = previousId ?? "";
                return;
            }
            const result = this.world.changeEntityPartyConfiguration(
                definition.id, nextId);
            if (! result) {
                $select.value = previousId ?? "";
                window.alert(
                    "The Party Configuration change could not be saved."
                );
                return;
            }
            this.refreshEntityDefinitionConsumers();
            this.updateDefinitionEditor();
            this.updateMapEntityInspector();
            if (result.resetCount > 0) {
                window.alert(
                    `${result.resetCount} placement variant selection(s) ` +
                    "were reset to Default."
                );
            }
        });
        $label.appendChild($select);
        $editor.appendChild($label);
    },

    appendPartyConfigurationEditor($editor, definition) {
        const linkedMaximum = this.world.getPartyConfigurationMemberLimit(
            definition.id);
        const saveAndRefresh = mutate => {
            const current = this.world.getPartyConfigurationDefinition(
                definition.id);
            if (! current) return false;
            const next = structuredClone(current);
            mutate(next);
            if (! this.world.setPartyConfigurationDefinition(next)) {
                return false;
            }
            this.updateDefinitionEditor();
            this.updateMapEntityInspector();
            return true;
        };
        const saveMember = (variantId, slotId, mutate) => {
            const current = this.world.getPartyConfigurationDefinition(
                definition.id);
            const next = structuredClone(current);
            const nextVariant = next.variants.find(candidate =>
                candidate.id === variantId);
            const nextMember = nextVariant?.members.find(candidate =>
                candidate.slotId === slotId);
            if (! nextMember) return false;
            mutate(nextMember, nextVariant);
            if (! this.world.setPartyConfigurationDefinition(next)) {
                return false;
            }
            this.updateMapEntityInspector();
            return true;
        };
        const saveVariant = (variantId, mutate) => {
            const current = this.world.getPartyConfigurationDefinition(
                definition.id);
            const next = structuredClone(current);
            const nextVariant = next.variants.find(candidate =>
                candidate.id === variantId);
            if (! nextVariant) return false;
            mutate(nextVariant);
            if (! this.world.setPartyConfigurationDefinition(next)) {
                return false;
            }
            this.updateMapEntityInspector();
            return true;
        };
        const uniqueId = (base, ids) => {
            let id = base;
            let suffix = 2;
            while (ids.has(id)) id = `${base}-${suffix++}`;
            return id;
        };
        const createDefinitionSelect = (definitions, selected, noneLabel) => {
            const $control = document.createElement("select");
            const $none = document.createElement("option");
            $none.value = "";
            $none.textContent = noneLabel;
            $control.appendChild($none);
            for (const candidate of definitions) {
                const $option = document.createElement("option");
                $option.value = candidate.id;
                $option.textContent = candidate.name ?? candidate.id;
                $control.appendChild($option);
            }
            $control.value = selected ?? "";
            return $control;
        };
        const $variants = document.createElement("section");
        const $heading = document.createElement("h3");
        $heading.textContent = "Variants";
        $variants.appendChild($heading);

        definition.variants.forEach((variant, variantIndex) => {
            const $variant = document.createElement("fieldset");
            $variant.className = "party-configuration-variant";
            const $legend = document.createElement("legend");
            $legend.className = "party-variant-header";
            const $variantTitle = document.createElement("span");
            $variantTitle.textContent = `Variant: ${variant.name}` +
                (variantIndex === 0 ? " (Default)" : "");
            const $actions = document.createElement("span");
            $actions.className = "party-variant-actions";
            $variant.appendChild($legend);
            const makeText = (label, value, change) => {
                const $input = document.createElement("input");
                $input.type = "text";
                $input.value = value;
                $input.addEventListener("change", () => {
                    const next = $input.value.trim();
                    if (! next) {
                        $input.value = value;
                        return;
                    }
                    if (change(next) === false) {
                        $input.value = value;
                    }
                });
                $variant.appendChild(this.createDefinitionControl(
                    label, $input));
            };
            for (const [label, action, disabled] of [
                ["Up", -1, variantIndex === 0],
                ["Down", 1, variantIndex === definition.variants.length - 1],
                ["Duplicate", "duplicate", false],
                ["Delete", "delete", definition.variants.length === 1],
            ]) {
                const $button = document.createElement("button");
                $button.type = "button";
                $button.textContent = label;
                $button.disabled = disabled;
                $button.addEventListener("click", () => {
                    if (action === "delete") {
                        const referenced = this.world.maps.some(gameMap =>
                            gameMap.entityPlacements.some(placement => {
                                const entity = this.world.getEntityDefinition(
                                    placement.definitionId);
                                return entity?.partyConfigurationId ===
                                    definition.id &&
                                    placement.partyVariantId === variant.id;
                            }));
                        if (referenced) {
                            window.alert("Cannot delete a selected variant.");
                            return;
                        }
                    }
                    saveAndRefresh(next => {
                        if (action === "duplicate") {
                            const ids = new Set(next.variants.map(v => v.id));
                            const copy = structuredClone(
                                next.variants[variantIndex]);
                            copy.id = uniqueId(`${copy.id}-copy`, ids);
                            copy.name = `${copy.name} Copy`;
                            next.variants.splice(variantIndex + 1, 0, copy);
                        } else if (action === "delete") {
                            next.variants.splice(variantIndex, 1);
                        } else {
                            const [moved] = next.variants.splice(
                                variantIndex, 1);
                            next.variants.splice(variantIndex + action, 0,
                                moved);
                        }
                    });
                });
                $actions.appendChild($button);
            }
            $legend.append($variantTitle, $actions);

            makeText("Variant ID", variant.id, value => {
                const result = this.world.renamePartyConfigurationVariant(
                    definition.id, variant.id, value);
                if (! result) {
                    window.alert("The Variant ID could not be changed.");
                    return false;
                }
                const oldPrefix = `${definition.id}/${variant.id}`;
                const newPrefix = `${definition.id}/${value}`;
                for (const state of [
                    this.partyConfigurationEditing.expandedMembers,
                    this.partyConfigurationEditing.expandedGroups,
                ]) {
                    for (const key of [...state]) {
                        if (key.startsWith(`${oldPrefix}/`)) {
                            state.delete(key);
                            state.add(newPrefix + key.slice(oldPrefix.length));
                        }
                    }
                }
                this.partyConfigurationEditing.initializedVariants.delete(
                    oldPrefix);
                this.partyConfigurationEditing.initializedVariants.add(
                    newPrefix);
                this.updateDefinitionList();
                this.updateDefinitionEditor();
                this.updateMapEntityInspector();
                return true;
            });
            makeText("Name", variant.name, value => saveAndRefresh(next => {
                next.variants[variantIndex].name = value;
            }));

            const $membersHeading = document.createElement("h4");
            $membersHeading.textContent =
                `Party Members (${variant.members.length})`;
            $variant.appendChild($membersHeading);

            const $members = document.createElement("div");
            $members.className = "party-variant-members";
            if (! variant.members.length) {
                const $empty = document.createElement("p");
                $empty.className = "empty-message";
                $empty.textContent = "This variant has no party members.";
                $members.appendChild($empty);
            }
            const variantExpansionKey = `${definition.id}/${variant.id}`;
            const initializeVariantExpansion = ! this
                .partyConfigurationEditing.initializedVariants.has(
                    variantExpansionKey);
            this.partyConfigurationEditing.initializedVariants.add(
                variantExpansionKey);
            variant.members.forEach((member, memberIndex) => {
                const cardKey = `${definition.id}/${variant.id}/${member.slotId}`;
                if (initializeVariantExpansion && memberIndex === 0) {
                    this.partyConfigurationEditing.expandedMembers.add(cardKey);
                }
                const $item = document.createElement("section");
                $item.className = "party-member-card";
                $item.dataset.slotId = member.slotId;
                const $header = document.createElement("div");
                $header.className = "party-member-card-header";
                const bodyId = "party-member-body-" +
                    [definition.id, variant.id, member.slotId]
                        .map(value => encodeURIComponent(value)
                            .replaceAll("%", "_"))
                        .join("-");
                const $body = document.createElement("div");
                $body.className = "party-member-card-body";
                $body.id = bodyId;
                const $disclosure = document.createElement("button");
                $disclosure.type = "button";
                $disclosure.className = "party-member-disclosure";
                $disclosure.setAttribute("aria-controls", bodyId);
                const memberDefinition = this.world.getPartyMemberDefinition(
                    member.definitionId);
                const displayName = member.overrides.name ??
                    memberDefinition?.name ?? member.definitionId;
                let disclosureName = displayName;
                const $identity = document.createElement("span");
                $identity.className = "party-member-card-identity";
                const portraitId = Object.hasOwn(
                    member.overrides.portrait ?? {}, "name")
                    ? member.overrides.portrait.name
                    : memberDefinition?.portraitId ??
                        memberDefinition?.portrait?.name ?? "";
                const $portrait = document.createElement("span");
                $portrait.className = "party-member-portrait";
                $portrait.setAttribute("aria-hidden", "true");
                $portrait.addEventListener("click", event => {
                    event.preventDefault();
                    event.stopPropagation();
                });
                const $memberControls = document.createElement("span");
                $memberControls.className = "party-member-identity-controls";
                const $selectLabel = document.createElement("label");
                $selectLabel.className = "party-member-definition-control";
                const $selectCaption = document.createElement("span");
                $selectCaption.textContent = "Party Member Definition";
                const $select = document.createElement("select");
                const definitions = this.world.getPartyMemberDefinitions();
                const nameCounts = new Map();
                for (const candidate of definitions) {
                    const name = candidate.name ?? candidate.id;
                    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
                }
                for (const candidate of definitions) {
                    const $option = document.createElement("option");
                    $option.value = candidate.id;
                    const name = candidate.name ?? candidate.id;
                    $option.textContent = nameCounts.get(name) > 1
                        ? `${name} (${candidate.id})` : name;
                    $select.appendChild($option);
                }
                $select.value = member.definitionId;
                const $memberMeta = document.createElement("strong");
                $memberMeta.className = "party-member-position";
                $memberMeta.textContent = memberIndex === 0
                    ? "Leader" : `Position ${memberIndex + 1}`;
                const $navigate = document.createElement("button");
                $navigate.type = "button";
                $navigate.className = "party-member-definition-link";
                $navigate.textContent = "Go to definition";
                $navigate.setAttribute("aria-label",
                    `Go to party member definition ${displayName}`);
                $selectLabel.append($selectCaption, $select);
                $memberControls.append($selectLabel, $navigate);
                $identity.append($portrait, $memberControls, $memberMeta);
                let refreshMemberHeader = () => {};
                $navigate.addEventListener("click", event => {
                    event.preventDefault();
                    const selectedDefinition = this.world
                        .getPartyMemberDefinition($select.value);
                    this.selectDefinitionType("partyMember");
                    this.selectDefinition($select.value);
                    $navigate.setAttribute("aria-label",
                        `Go to party member definition ${
                            selectedDefinition?.name ?? $select.value}`);
                });
                const $memberActions = document.createElement("span");
                $memberActions.className = "party-member-card-actions";
                for (const [label, offset] of [["Up", -1], ["Down", 1]]) {
                    const $button = document.createElement("button");
                    $button.type = "button";
                    $button.textContent = label;
                    $button.disabled = memberIndex + offset < 0 ||
                        memberIndex + offset >= variant.members.length;
                    $button.addEventListener("click", event => {
                        event.preventDefault();
                        saveAndRefresh(next => {
                            const members = next.variants[variantIndex].members;
                            const [moved] = members.splice(memberIndex, 1);
                            members.splice(memberIndex + offset, 0, moved);
                        });
                    });
                    $memberActions.appendChild($button);
                }
                const $remove = document.createElement("button");
                $remove.type = "button";
                $remove.textContent = "Remove";
                $remove.addEventListener("click", event => {
                    event.preventDefault();
                    if ((Object.keys(member.overrides).length > 0 ||
                        member.scripts.common.source ||
                        Object.values(member.scripts.events).some(script =>
                            script.source)) && ! window.confirm(
                        `Remove ${displayName} and its overrides/scripts?`
                    )) return;
                    this.partyConfigurationEditing.expandedMembers.delete(
                        cardKey);
                    for (const key of [...this.partyConfigurationEditing
                        .expandedGroups]) {
                        if (key.startsWith(`${cardKey}/`)) {
                            this.partyConfigurationEditing.expandedGroups
                                .delete(key);
                        }
                    }
                    saveAndRefresh(next => next.variants[variantIndex]
                        .members.splice(memberIndex, 1));
                });
                $memberActions.appendChild($remove);
                $header.append($disclosure, $identity, $memberActions);
                $item.append($header, $body);
                $select.addEventListener("change", () => {
                    if (saveMember(variant.id, member.slotId, next => {
                        next.definitionId = $select.value;
                    })) {
                        this.updateDefinitionEditor();
                    } else {
                        $select.value = member.definitionId;
                    }
                });

                refreshMemberHeader = () => {
                    const current = this.world.getPartyConfigurationDefinition(
                        definition.id)?.variants.find(candidate =>
                            candidate.id === variant.id)?.members.find(
                            candidate => candidate.slotId === member.slotId);
                    if (! current) return;
                    const currentDefinition = this.world
                        .getPartyMemberDefinition(current.definitionId);
                    const currentName = current.overrides.name ??
                        currentDefinition?.name ?? current.definitionId;
                    const currentPortraitId = Object.hasOwn(
                        current.overrides.portrait ?? {}, "name")
                        ? current.overrides.portrait.name
                        : currentDefinition?.portraitId ??
                            currentDefinition?.portrait?.name ?? "";
                    const portrait = this.world.getPortraitDefinition(
                        currentPortraitId);
                    $portrait.replaceChildren();
                    delete $portrait.dataset.placeholder;
                    if (portrait) {
                        $portrait.appendChild(this.createPortraitPreview(
                            portrait, {
                                tint: current.overrides.portrait?.tint ??
                                    currentDefinition?.portrait?.tint,
                                flipped: current.overrides.portrait?.flipped ??
                                    currentDefinition?.portrait?.flipped === true,
                            }));
                    } else {
                        $portrait.textContent = "?";
                        $portrait.dataset.placeholder = "true";
                    }
                    $select.value = current.definitionId;
                    disclosureName = currentName;
                    $navigate.setAttribute("aria-label",
                        `Go to party member definition ${currentName}`);
                    $disclosure.setAttribute("aria-label",
                        `${$body.hidden ? "Expand" : "Collapse"} overrides ` +
                        `for ${currentName}, member ${memberIndex + 1}`);
                };
                refreshMemberHeader();

                const $overridesHeading = document.createElement("h5");
                $overridesHeading.className = "party-member-overrides-heading";
                $overridesHeading.textContent = "Overrides";
                $body.appendChild($overridesHeading);

                const createGroup = label => {
                    const $group = document.createElement("details");
                    $group.className = "party-member-override-group";
                    const groupKey = `${cardKey}/${label}`;
                    $group.open = this.partyConfigurationEditing.expandedGroups
                        .has(groupKey);
                    const $groupSummary = document.createElement("summary");
                    $groupSummary.textContent = label;
                    $group.appendChild($groupSummary);
                    $group.addEventListener("toggle", () => {
                        if ($group.open) {
                            this.partyConfigurationEditing.expandedGroups.add(
                                groupKey);
                        } else {
                            this.partyConfigurationEditing.expandedGroups.delete(
                                groupKey);
                        }
                    });
                    $body.appendChild($group);
                    return $group;
                };
                const setPath = (target, path, value, enabled) => {
                    let parent = target.overrides;
                    for (const key of path.slice(0, -1)) {
                        parent[key] ??= {};
                        parent = parent[key];
                    }
                    const key = path.at(-1);
                    if (enabled) parent[key] = value;
                    else delete parent[key];
                    for (let length = path.length - 1; length > 0; --length) {
                        let owner = target.overrides;
                        for (const key of path.slice(0, length - 1)) {
                            owner = owner[key];
                        }
                        const childKey = path[length - 1];
                        if (owner[childKey] &&
                            Object.keys(owner[childKey]).length === 0) {
                            delete owner[childKey];
                        }
                    }
                };
                const overrideControl = ($group, label, path, $control,
                    readValue) => {
                    const $row = document.createElement("div");
                    $row.className = "party-member-override-row";
                    $row.classList.add(`party-member-override-${$control.type ||
                        $control.tagName.toLowerCase()}`);
                    const $toggle = document.createElement("input");
                    $toggle.type = "checkbox";
                    $toggle.setAttribute("aria-label", `Override ${label}`);
                    let source = member.overrides;
                    const enabled = path.slice(0, -1).every(key => {
                        source = source?.[key];
                        return source !== undefined;
                    }) && Object.hasOwn(source ?? {}, path.at(-1));
                    $toggle.checked = enabled;
                    $control.disabled = ! enabled;
                    const save = () => {
                        const saved = saveMember(
                            variant.id, member.slotId,
                            next => setPath(next, path, readValue(),
                                $toggle.checked)
                        );
                        if (saved) refreshMemberHeader();
                        return saved;
                    };
                    $toggle.addEventListener("change", () => {
                        $control.disabled = ! $toggle.checked;
                        if (! save()) {
                            $toggle.checked = ! $toggle.checked;
                            $control.disabled = ! $toggle.checked;
                        }
                    });
                    $control.addEventListener("change", () => {
                        if ($toggle.checked && ! save()) {
                            $control.setCustomValidity("Invalid override value.");
                            $control.reportValidity();
                        } else {
                            $control.setCustomValidity("");
                        }
                    });
                    const $label = document.createElement("label");
                    $label.className = "party-member-override-label";
                    $label.append($toggle, document.createTextNode(label));
                    $row.append($label, $control);
                    $group.appendChild($row);
                };

                const $identityGroup = createGroup("Identity");
                const $name = document.createElement("input");
                $name.type = "text";
                $name.value = member.overrides.name ??
                    memberDefinition?.name ?? "";
                overrideControl($identityGroup, "Display Name", ["name"],
                    $name, () => $name.value);

                const $stats = createGroup("Statistics");
                const statFields = [
                    { key: "level", label: "Level", minimum: 1 },
                    ...this.coreStatFields.map(field => ({
                        ...field,
                        minimum: field.key === "maxHp" ? 1 : 0,
                    })),
                ];
                for (const field of statFields) {
                    const $input = document.createElement("input");
                    $input.type = "number";
                    $input.min = field.minimum;
                    $input.step = "1";
                    $input.value = member.overrides.baseStats?.[field.key] ??
                        memberDefinition?.baseStats?.[field.key] ??
                        this.createPartyMemberBaseStatsDefaults()[field.key];
                    overrideControl($stats, field.label,
                        ["baseStats", field.key], $input,
                        () => $input.valueAsNumber);
                }

                const $traits = createGroup("Traits");
                for (const field of this.coreTraitFields) {
                    const $input = document.createElement("input");
                    $input.type = field.boolean ? "checkbox" : "number";
                    if (! field.boolean) $input.step = "any";
                    const effective = member.overrides.traits?.[field.key] ??
                        memberDefinition?.traits?.[field.key] ??
                        (field.boolean ? false : 0);
                    if (field.boolean) $input.checked = effective === true;
                    else $input.value = effective;
                    overrideControl($traits, field.label,
                        ["traits", field.key], $input,
                        () => field.boolean ? $input.checked :
                            $input.valueAsNumber);
                }

                const $appearance = createGroup("Appearance");
                const $sprite = createDefinitionSelect(
                    this.world.getSpriteDefinitions(),
                    Object.hasOwn(member.overrides, "battleSpriteId")
                        ? member.overrides.battleSpriteId
                        : memberDefinition?.battleSpriteId,
                    "None");
                overrideControl($appearance, "Battle Sprite",
                    ["battleSpriteId"], $sprite,
                    () => $sprite.value || null);
                const $portraitSelect = createDefinitionSelect(
                    this.world.getPortraitDefinitions(), portraitId, "None");
                overrideControl($appearance, "Portrait", ["portrait", "name"],
                    $portraitSelect, () => $portraitSelect.value || null);
                const $tint = document.createElement("input");
                $tint.type = "color";
                $tint.value = /^#[0-9a-f]{6}$/i.test(
                    member.overrides.portrait?.tint)
                    ? member.overrides.portrait.tint : "#ffffff";
                overrideControl($appearance, "Portrait Tint",
                    ["portrait", "tint"], $tint, () => $tint.value);
                const $flipped = document.createElement("input");
                $flipped.type = "checkbox";
                $flipped.checked = member.overrides.portrait?.flipped ??
                    memberDefinition?.portrait?.flipped === true;
                overrideControl($appearance, "Flip Portrait",
                    ["portrait", "flipped"], $flipped,
                    () => $flipped.checked);

                const $equipment = createGroup("Equipment");
                for (const equipment of [
                    { label: "Weapon", path: ["equipped", "weapon"],
                        definitions: this.world.getWeaponDefinitions() },
                    { label: "Armor", path: ["equipped", "armor"],
                        definitions: this.world.getArmorDefinitions() },
                    { label: "Left Ring",
                        path: ["equipped", "ring", "left"],
                        definitions: this.world.getRingDefinitions() },
                    { label: "Right Ring",
                        path: ["equipped", "ring", "right"],
                        definitions: this.world.getRingDefinitions() },
                ]) {
                    let selected = member.overrides;
                    for (const key of equipment.path) selected = selected?.[key];
                    if (selected === undefined) {
                        selected = memberDefinition?.equipped;
                        for (const key of equipment.path.slice(1)) {
                            selected = selected?.[key];
                        }
                    }
                    const $control = createDefinitionSelect(
                        equipment.definitions, selected, "None (unequipped)");
                    overrideControl($equipment, equipment.label,
                        equipment.path, $control,
                        () => $control.value || null);
                }

                const getMoveOverride = () => this.world.getPartyConfigurationDefinition(definition.id)
                    ?.variants.find(value => value.id === variant.id)?.members
                    .find(value => value.slotId === member.slotId)?.overrides.learnedMoves;
                this.appendLearnedMovesEditor(createGroup("Learned Moves"), getMoveOverride,
                    entries => saveMember(variant.id, member.slotId, current => {
                        if (entries === undefined) delete current.overrides.learnedMoves;
                        else current.overrides.learnedMoves = entries;
                    }), { override: true, defaults: () => this.world.getPartyMemberDefinition(
                        this.world.getPartyConfigurationDefinition(definition.id)?.variants
                            .find(value => value.id === variant.id)?.members
                            .find(value => value.slotId === member.slotId)?.definitionId)?.learnedMoves ?? [] });

                const $scriptHost = document.createElement("div");
                $scriptHost.className = "party-member-script-host";
                $body.appendChild($scriptHost);
                let scriptsMounted = false;
                const mountScripts = () => {
                    if (scriptsMounted || $body.hidden) return;
                    scriptsMounted = true;
                    this.appendPartyConfigurationMemberScripts?.(
                        $scriptHost, definition.id, variant.id, member.slotId);
                };
                const setMemberExpanded = expanded => {
                    if (expanded) {
                        this.partyConfigurationEditing.expandedMembers.add(
                            cardKey);
                        $body.hidden = false;
                        mountScripts();
                    } else {
                        this.partyConfigurationEditing.expandedMembers.delete(
                            cardKey);
                        $body.hidden = true;
                    }
                    $disclosure.textContent = expanded ? "▾" : "▸";
                    $disclosure.setAttribute("aria-expanded",
                        String(expanded));
                    $disclosure.setAttribute("aria-label",
                        `${expanded ? "Collapse" : "Expand"} overrides ` +
                        `for ${disclosureName}, member ${memberIndex + 1}`);
                };
                $disclosure.addEventListener("click", () =>
                    setMemberExpanded($body.hidden));
                const initiallyExpanded = this.partyConfigurationEditing
                    .expandedMembers.has(cardKey);
                setMemberExpanded(initiallyExpanded);
                $members.appendChild($item);
            });
            $variant.appendChild($members);
            const $addMember = document.createElement("button");
            $addMember.type = "button";
            $addMember.textContent = "Add Party Member";
            $addMember.disabled = variant.members.length >= linkedMaximum ||
                this.world.getPartyMemberDefinitions().length === 0;
            if (variant.members.length >= linkedMaximum) {
                $addMember.title = `Linked entities allow at most ${
                    linkedMaximum} party member${linkedMaximum === 1
                        ? "" : "s"}.`;
            }
            $addMember.addEventListener("click", () => saveAndRefresh(next => {
                const members = next.variants[variantIndex].members;
                const slotIds = new Set(members.map(member => member.slotId));
                members.push({
                    slotId: uniqueId("member_1", slotIds),
                    definitionId: this.world.getPartyMemberDefinitions()[0].id,
                    overrides: {},
                    scripts: ObjectScripts.create(),
                });
            }));
            $variant.appendChild($addMember);

            const $inventory = document.createElement("details");
            $inventory.className = "party-variant-inventory";
            const $inventorySummary = document.createElement("summary");
            $inventorySummary.textContent = "Starting Inventory";
            const $inventoryToggleLabel = document.createElement("label");
            const $inventoryToggle = document.createElement("input");
            $inventoryToggle.type = "checkbox";
            $inventoryToggle.checked = variant.inventory !== undefined;
            $inventoryToggleLabel.append($inventoryToggle,
                document.createTextNode(" Override Starting Inventory"));
            const $inventoryControls = document.createElement("div");
            $inventoryControls.className = "party-variant-inventory-controls";
            $inventoryControls.hidden = ! $inventoryToggle.checked;
            const inheritedInventory = this.world.getEntityDefinitions()
                .find(entity =>
                    entity.partyConfigurationId === definition.id)?.inventory;
            const $inherited = document.createElement("p");
            $inherited.className = "editor-control-hint";
            $inherited.textContent = $inventoryToggle.checked
                ? "This complete inventory replaces the Entity Definition " +
                    "inventory unless a placement overrides a category."
                : `Using Entity Definition inventory: ${JSON.stringify(
                    inheritedInventory ?? {})}`;
            const inventoryValue = variant.inventory ?? {
                bitcoins: 0, items: {}, weapons: {}, armor: {}, rings: {},
            };
            let inventoryDraft = structuredClone(inventoryValue);
            const $bitcoins = document.createElement("input");
            $bitcoins.type = "number";
            $bitcoins.min = "0";
            $bitcoins.step = "1";
            $bitcoins.value = inventoryValue.bitcoins ?? 0;
            $bitcoins.addEventListener("change", () => {
                const value = $bitcoins.valueAsNumber;
                if (! Number.isSafeInteger(value) || value < 0 ||
                    ! saveVariant(variant.id, next => {
                        next.inventory.bitcoins = value;
                    })) {
                    $bitcoins.value = inventoryValue.bitcoins ?? 0;
                } else {
                    inventoryDraft.bitcoins = value;
                }
            });
            $inventoryControls.appendChild(this.createDefinitionControl(
                "Bitcoins", $bitcoins));
            const collections = [
                ["items", "Items", this.world.getItemDefinitions()],
                ["weapons", "Weapons", this.world.getWeaponDefinitions()],
                ["armor", "Armor", this.world.getArmorDefinitions()],
                ["rings", "Rings", this.world.getRingDefinitions()],
            ];
            for (const [category, label, definitions] of collections) {
                const $category = document.createElement("section");
                $category.className = "party-inventory-category";
                const renderCategory = () => {
                    $category.replaceChildren();
                    const $heading = document.createElement("h5");
                    $heading.textContent = label;
                    $category.appendChild($heading);
                    inventoryDraft[category] ??= {};
                    for (const [id, quantity] of Object.entries(
                        inventoryDraft[category])) {
                        const $row = document.createElement("div");
                        $row.className = "party-inventory-row";
                        const $name = document.createElement("span");
                        $name.textContent = definitions.find(candidate =>
                            candidate.id === id)?.name ?? id;
                        const $quantity = document.createElement("input");
                        $quantity.type = "number";
                        $quantity.min = "1";
                        $quantity.step = "1";
                        $quantity.value = quantity;
                        $quantity.setAttribute("aria-label", `${label} ${id}`);
                        $quantity.addEventListener("change", () => {
                            const value = $quantity.valueAsNumber;
                            if (! Number.isSafeInteger(value) || value < 1 ||
                                ! saveVariant(variant.id, next => {
                                    next.inventory[category][id] = value;
                                })) {
                                $quantity.value = quantity;
                            } else {
                                inventoryDraft[category][id] = value;
                            }
                        });
                        const $remove = document.createElement("button");
                        $remove.type = "button";
                        $remove.textContent = "Remove";
                        $remove.addEventListener("click", () => {
                            if (saveVariant(variant.id, next => {
                                delete next.inventory[category][id];
                            })) {
                                delete inventoryDraft[category][id];
                                renderCategory();
                            }
                        });
                        $row.append($name, $quantity, $remove);
                        $category.appendChild($row);
                    }
                    const $add = document.createElement("div");
                    $add.className = "party-inventory-add";
                    const available = definitions.filter(candidate =>
                        ! Object.hasOwn(inventoryDraft[category], candidate.id));
                    const $definition = createDefinitionSelect(
                        available, "", "Choose definition");
                    const $quantity = document.createElement("input");
                    $quantity.type = "number";
                    $quantity.min = "1";
                    $quantity.step = "1";
                    $quantity.value = "1";
                    $quantity.setAttribute("aria-label", `${label} quantity`);
                    const $button = document.createElement("button");
                    $button.type = "button";
                    $button.textContent = "Add";
                    $button.disabled = available.length === 0;
                    $button.addEventListener("click", () => {
                        const quantity = $quantity.valueAsNumber;
                        const id = $definition.value;
                        if (! id || ! Number.isSafeInteger(quantity) ||
                            quantity < 1) return;
                        if (saveVariant(variant.id, next => {
                            next.inventory[category][id] = quantity;
                        })) {
                            inventoryDraft[category][id] = quantity;
                            renderCategory();
                        }
                    });
                    $add.append($definition, $quantity, $button);
                    $category.appendChild($add);
                };
                renderCategory();
                $inventoryControls.appendChild($category);
            }
            $inventoryToggle.addEventListener("change", () => {
                if (! $inventoryToggle.checked) {
                    inventoryDraft = structuredClone(
                        this.world.getPartyConfigurationDefinition(
                            definition.id)?.variants.find(candidate =>
                            candidate.id === variant.id)?.inventory ??
                            inventoryDraft
                    );
                }
                if (! saveVariant(variant.id, next => {
                    if ($inventoryToggle.checked) {
                        next.inventory = structuredClone(inventoryDraft);
                    } else {
                        delete next.inventory;
                    }
                })) {
                    $inventoryToggle.checked =
                        ! $inventoryToggle.checked;
                    return;
                }
                $inventoryControls.hidden = ! $inventoryToggle.checked;
                $inherited.textContent = $inventoryToggle.checked
                    ? "This complete inventory replaces the Entity Definition " +
                        "inventory unless a placement overrides a category."
                    : `Using Entity Definition inventory: ${JSON.stringify(
                        inheritedInventory ?? {})}`;
            });
            $inventory.append($inventorySummary, $inventoryToggleLabel,
                $inherited, $inventoryControls);
            $variant.appendChild($inventory);
            $variants.appendChild($variant);
        });
        const $addVariant = document.createElement("button");
        $addVariant.type = "button";
        $addVariant.textContent = "Add Variant";
        $addVariant.addEventListener("click", () => saveAndRefresh(next => {
            const ids = new Set(next.variants.map(variant => variant.id));
            next.variants.push({
                id: uniqueId("variant_1", ids),
                name: "New Variant",
                members: [],
            });
        }));
        $variants.appendChild($addVariant);
        $editor.appendChild($variants);
    },

    appendEntityPartyCapacityEditor($editor, definition) {
        const $label = document.createElement("label");
        $label.className = "editor-form-row entity-party-setting";
        $label.textContent = "Maximum party members";
        const $input = document.createElement("input");
        $input.type = "number";
        $input.min = "1";
        $input.step = "1";
        $input.value = definition.maxPartyMembers ?? 6;
        $input.addEventListener("change", () => {
            const value = Number($input.value);
            if (! Number.isSafeInteger(value) || value < 1) {
                $input.reportValidity();
                return;
            }
            this.saveDefinitionChange(definition, next => {
                next.maxPartyMembers = value;
            });
        });
        $label.appendChild($input);
        $editor.appendChild($label);
    },

    appendEquipmentDefinitionEditor($editor, definition) {
        const type = this.getActiveDefinitionType();

        this.appendInventoryDetailsEditor($editor, definition);
        if (type === "weapon") {
            this.appendBattlePresentationReference($editor, definition,
                "attackPresentationId", "Attack Presentation");
        }
        this.appendCoreStatEditor(
            $editor,
            definition,
            "Core Stat Requirements",
            "coreStatRequirements",
            { minimum: 0, emptyHint: "No requirement" }
        );

        if (type === "weapon") {
            this.appendWeaponDamageEditor($editor, definition);
        } else {
            this.appendCoreStatEditor(
                $editor,
                definition,
                "Core Stat Modifiers",
                "coreStatModifiers",
                { emptyHint: "No modifier" }
            );
        }

        const accuracy = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.textContent = "Accuracy and evasion";
        accuracy.append(legend);
        for (const [key, label] of [["accuracyModifier", "Accuracy modifier (pp)"], ["evasionModifier", "Evasion modifier (pp)"]]) {
            const input = this.createDefinitionNumberInput({
                value: definition[key] ?? 0, minimum: -100, maximum: 100,
                step: "any", required: true,
                onChange: value => this.saveDefinitionChange(definition, next => next[key] = value),
            });
            input.id = key;
            accuracy.append(this.createDefinitionControl(label, input));
        }
        const help = document.createElement("p");
        help.textContent = "Positive accuracy improves hit chance. Positive evasion makes the wearer harder to hit.";
        accuracy.append(help);
        $editor.append(accuracy);
        this.appendCoreTraitEditor($editor, definition);
        this.appendEntityDefinitionScripts($editor, definition, type);
        this.appendInventoryCommerceEditor($editor, definition);
    },

    appendInventoryDetailsEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Display";
        $fieldset.appendChild($legend);

        const $article = document.createElement("input");
        $article.type = "text";
        $article.value = definition.article ?? "";
        $article.placeholder = "a, an, the, some…";
        $article.autocomplete = "off";
        $article.addEventListener("change", event => {
            this.saveDefinitionChange(definition, nextDefinition => {
                nextDefinition.article = event.currentTarget.value.trim();
            });
        });

        const $description = document.createElement("textarea");
        $description.rows = 5;
        $description.value = definition.description ?? "";
        $description.addEventListener("change", event => {
            this.saveDefinitionChange(definition, nextDefinition => {
                nextDefinition.description = event.currentTarget.value.trim();
            });
        });

        const $descriptionControl = this.createDefinitionControl(
            "Description",
            $description
        );
        $descriptionControl.classList.add("definition-multiline-control");

        const $icon = document.createElement("input");
        $icon.type = "text";
        $icon.value = definition.icon?.src ?? "";
        $icon.placeholder = "World image source";
        $icon.autocomplete = "off";
        $icon.addEventListener("change", event => {
            this.saveDefinitionChange(definition, nextDefinition => {
                const src = event.currentTarget.value.trim();
                if (src) {
                    nextDefinition.icon = {
                        ...nextDefinition.icon,
                        src,
                    };
                } else {
                    delete nextDefinition.icon;
                }
            });
        });

        $fieldset.append(
            this.createDefinitionControl("Article", $article),
            this.createDefinitionControl("Icon image", $icon),
            $descriptionControl
        );
        $editor.appendChild($fieldset);
    },

    appendInventoryCommerceEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Commerce and Drops";
        $fieldset.appendChild($legend);

        const fields = [
            {
                label: "Base Price",
                property: "price",
                minimum: 0,
                step: 1,
                defaultValue: 0,
            },
            {
                label: "Weight",
                property: "weight",
                minimum: 0,
                step: 1,
                defaultValue: 0,
            },
        ];

        const $grid = document.createElement("div");
        $grid.classList.add("definition-field-grid");

        for (const field of fields) {
            const $input = this.createDefinitionNumberInput({
                value: definition[field.property] ?? field.defaultValue,
                minimum: field.minimum,
                maximum: field.maximum,
                step: field.step,
                required: true,
                onChange: value => {
                    this.saveDefinitionChange(definition, nextDefinition => {
                        nextDefinition[field.property] = value;
                    });
                },
            });

            $grid.appendChild(
                this.createDefinitionControl(field.label, $input)
            );
        }

        const $hint = document.createElement("small");
        $hint.classList.add("editor-control-hint");
        $hint.textContent =
            "Chances range from 0 (never) to 1 (always).";

        $fieldset.append($grid, $hint);
        $editor.appendChild($fieldset);
    },

    appendWeaponDamageEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Damage";
        $fieldset.appendChild($legend);

        const fields = [
            {
                label: "Base Damage",
                path: ["damage", "base"],
                value: definition.damage?.base ?? 0,
            },
            {
                label: "Random Damage Multiplier",
                path: ["damage", "randomMultiplier"],
                value: definition.damage?.randomMultiplier ?? 0,
            },
            {
                label: "Maximum Random Damage Bonus",
                path: ["maxRandomDamageBonus"],
                value: definition.maxRandomDamageBonus ?? 0,
            },
        ];

        const $grid = document.createElement("div");
        $grid.classList.add("definition-field-grid");

        for (const field of fields) {
            const $input = this.createDefinitionNumberInput({
                value: field.value,
                minimum: 0,
                step: 1,
                required: true,
                onChange: value => {
                    this.saveDefinitionChange(definition, nextDefinition => {
                        if (field.path.length === 1) {
                            nextDefinition[field.path[0]] = value;
                            return;
                        }

                        nextDefinition[field.path[0]] = {
                            ...(nextDefinition[field.path[0]] ?? {}),
                            [field.path[1]]: value,
                        };
                    });
                },
            });

            $grid.appendChild(
                this.createDefinitionControl(field.label, $input)
            );
        }

        $fieldset.appendChild($grid);
        $editor.appendChild($fieldset);
    },

    appendCoreStatEditor(
        $editor,
        definition,
        title,
        property,
        options = {}
    ) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = title;
        $fieldset.appendChild($legend);

        const $grid = document.createElement("div");
        $grid.classList.add("definition-field-grid", "definition-stat-grid");

        for (const field of this.coreStatFields) {
            const savedValue = definition[property]?.[field.key];
            const $input = this.createDefinitionNumberInput({
                value: Number.isInteger(savedValue) ? savedValue : "",
                minimum: options.minimum,
                step: 1,
                placeholder: options.emptyHint ?? "No change",
                onChange: value => {
                    this.saveDefinitionChange(definition, nextDefinition => {
                        const values = {
                            ...(nextDefinition[property] ?? {}),
                        };

                        if (value === null) {
                            delete values[field.key];
                        } else {
                            values[field.key] = value;
                        }

                        nextDefinition[property] = values;
                    });
                },
            });

            $grid.appendChild(
                this.createDefinitionControl(field.label, $input)
            );
        }

        $fieldset.appendChild($grid);
        $editor.appendChild($fieldset);
    },

    appendCoreTraitEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Core Trait Modifiers";
        $fieldset.appendChild($legend);

        const $grid = document.createElement("div");
        $grid.classList.add("definition-field-grid", "definition-trait-grid");

        for (const field of this.coreTraitFields) {
            const savedValue = definition.coreTraitModifiers?.[field.key];
            let $control;

            if (field.boolean) {
                $control = document.createElement("select");
                for (const [ value, text ] of [
                    ["", "Unchanged"],
                    ["true", "Enabled"],
                    ["false", "Disabled"],
                ]) {
                    const $option = document.createElement("option");
                    $option.value = value;
                    $option.textContent = text;
                    $option.selected = value === String(savedValue ?? "");
                    $control.appendChild($option);
                }

                $control.addEventListener("change", event => {
                    const value = event.currentTarget.value === ""
                        ? null
                        : event.currentTarget.value === "true";
                    this.saveCoreTraitChange(definition, field.key, value);
                });
            } else {
                $control = this.createDefinitionNumberInput({
                    value: Number.isInteger(savedValue) ? savedValue : "",
                    step: 1,
                    placeholder: "No modifier",
                    onChange: value => {
                        this.saveCoreTraitChange(
                            definition,
                            field.key,
                            value
                        );
                    },
                });
            }

            $grid.appendChild(
                this.createDefinitionControl(field.label, $control)
            );
        }

        $fieldset.appendChild($grid);
        $editor.appendChild($fieldset);
    },

    saveCoreTraitChange(definition, key, value) {
        this.saveDefinitionChange(definition, nextDefinition => {
            const modifiers = {
                ...(nextDefinition.coreTraitModifiers ?? {}),
            };

            if (value === null) {
                delete modifiers[key];
            } else {
                modifiers[key] = value;
            }

            nextDefinition.coreTraitModifiers = modifiers;
        });
    },

    createDefinitionNumberInput(options = {}) {
        const $input = document.createElement("input");
        $input.type = "number";
        $input.value = options.value ?? "";
        $input.step = options.step ?? 1;
        $input.required = options.required === true;

        if (Number.isFinite(options.minimum)) {
            $input.min = options.minimum;
        }

        if (Number.isFinite(options.maximum)) {
            $input.max = options.maximum;
        }

        if (options.placeholder) {
            $input.placeholder = options.placeholder;
        }

        $input.addEventListener("change", event => {
            const rawValue = event.currentTarget.value;
            if (! event.currentTarget.checkValidity()) {
                event.currentTarget.reportValidity();
                return;
            }

            options.onChange?.(
                rawValue === "" ? null : Number.parseFloat(rawValue)
            );
        });

        return $input;
    },

    appendEntityAppearanceEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Sprite";
        $fieldset.appendChild($legend);

        const spriteIds = definition.spriteIds ??
            (definition.spriteId ? [definition.spriteId] : []);
        const $select = document.createElement("select");
        $select.multiple = true;
        $select.size = 5;
        for (const sprite of this.world.getSpriteDefinitions()) {
            const $option = new Option(sprite.name, sprite.id);
            $option.selected = spriteIds.includes(sprite.id);
            $select.appendChild($option);
        }
        $select.addEventListener("change", () => {
            this.saveDefinitionChange(definition, nextDefinition => {
                nextDefinition.spriteIds = Array.from($select.selectedOptions,
                    option => option.value);
                delete nextDefinition.spriteId;
            });
        });
        $fieldset.appendChild(
            this.createDefinitionControl("Default Sprites", $select)
        );
        for (const spriteId of spriteIds) {
            const sprite = this.world.getSpriteDefinition(spriteId);
            if (sprite) {
                $fieldset.appendChild(this.createSpritePreview(sprite));
            }
        }

        $editor.appendChild($fieldset);
    },

    appendEntityMovementEditor($editor, definition) {
        const fieldset = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.textContent = "Movement";
        const input = document.createElement("input");
        input.type = "number";
        input.min = "0";
        input.step = "1";
        input.value = definition.movementAllowance ?? 1;
        input.id = "entityMovementAllowance";
        input.addEventListener("change", () => {
            const value = input.valueAsNumber;
            if (! Number.isSafeInteger(value) || value < 0) {
                input.value = definition.movementAllowance ?? 1;
                return;
            }
            this.saveDefinitionChange(definition, next => {
                next.movementAllowance = value;
            });
        });
        const label = document.createElement("label");
        label.htmlFor = input.id;
        label.textContent = "Steps per movement turn";
        const help = document.createElement("p");
        help.textContent = "The Movement allowance script can override this value each turn. Turning and blocked attempts spend a step.";
        fieldset.append(legend, label, input, help);
        const timing = document.createElement("select");
        timing.id = "entityMovementTiming";
        timing.add(new Option("Turn-based", "turn"));
        timing.add(new Option("Real-time", "realtime"));
        timing.value = definition.realtimeMovement ? "realtime" : "turn";
        timing.addEventListener("change", () => this.saveDefinitionChange(definition, next => {
            if (timing.value === "realtime") next.realtimeMovement = {intervalMs: 500};
            else delete next.realtimeMovement;
        }));
        fieldset.append(this.createDefinitionControl("Movement timing", timing));
        if (definition.realtimeMovement) {
            const interval = document.createElement("input");
            interval.id = "entityMovementInterval";
            interval.type = "number";
            interval.min = "50"; interval.max = "60000"; interval.step = "1";
            interval.value = definition.realtimeMovement.intervalMs;
            interval.addEventListener("change", () => {
                if (!GameMap.isValidMovementInterval(interval.valueAsNumber)) {
                    interval.value = definition.realtimeMovement.intervalMs;
                    return;
                }
                this.saveDefinitionChange(definition, next => {next.realtimeMovement = {intervalMs: interval.valueAsNumber};});
            });
            fieldset.append(this.createDefinitionControl("Interval (ms)", interval));
            const timingHelp = document.createElement("p");
            timingHelp.textContent = "Milliseconds between movement opportunities (50–60,000). Steps per movement turn applies to each opportunity. Add a Move Plan script to choose a destination; timing alone leaves the entity stationary.";
            fieldset.append(timingHelp);
        }
        const lifetime = document.createElement("select");
        lifetime.id = "entitySpawnLifetime";
        lifetime.add(new Option("Persist for the session", "session"));
        lifetime.add(new Option("Despawn when the map visit ends", "visit"));
        lifetime.value = definition.spawnLifetime ?? "session";
        lifetime.addEventListener("change", () => this.saveDefinitionChange(definition, next => {next.spawnLifetime = lifetime.value;}));
        fieldset.append(this.createDefinitionControl("Spawned instance lifetime", lifetime));
        const knowledge = GameMap.Knowledge.normalize(definition.startingKnowledge);
        const mode = document.createElement("select");
        mode.id = "entityStartingKnowledge";
        for (const [value, text] of [["snapshot", "Complete snapshot at creation"], ["none", "No terrain knowledge"],
            ["local", "Remembered local region"], ["authored", "Authored terrain snapshot"]]) mode.add(new Option(text, value));
        mode.value = knowledge.mode;
        const unknown = document.createElement("select");
        unknown.id = "entityUnknownTerrain";
        unknown.add(new Option("Avoid unknown cells", "avoid"));
        unknown.add(new Option("Attempt unknown cells", "attempt"));
        unknown.value = knowledge.unknown;
        const radius = document.createElement("input");
        radius.id = "entityKnowledgeRadius"; radius.type = "number"; radius.min = "0"; radius.max = "256"; radius.step = "1";
        radius.value = knowledge.radius; radius.disabled = knowledge.mode !== "local";
        const cells = document.createElement("textarea");
        cells.id = "entityKnowledgeCells"; cells.rows = 4;
        cells.value = JSON.stringify(knowledge.cells, null, 2);
        cells.disabled = knowledge.mode !== "authored";
        const saveKnowledge = () => {
            try {
                const next = GameMap.Knowledge.normalize({mode: mode.value, unknown: unknown.value,
                    radius: radius.valueAsNumber, cells: JSON.parse(cells.value)});
                cells.setCustomValidity(""); radius.setCustomValidity("");
                this.saveDefinitionChange(definition, value => { value.startingKnowledge = next; });
            } catch (error) {
                const control = knowledge.mode === "local" ? radius : cells;
                control.setCustomValidity(error.message); control.reportValidity();
            }
        };
        for (const control of [mode, unknown, radius, cells]) control.addEventListener("change", saveKnowledge);
        fieldset.append(this.createDefinitionControl("Starting knowledge", mode),
            this.createDefinitionControl("Unknown terrain", unknown),
            this.createDefinitionControl("Remembered radius (cells)", radius),
            this.createDefinitionControl("Authored cells (JSON: x, y, blocked)", cells));
        const memoryHelp = document.createElement("p");
        memoryHelp.textContent = "Snapshots remember terrain at creation. Sight and contact update each creature’s own memory. Hidden traps are excluded. Placement JSON may override startingKnowledge.";
        fieldset.append(memoryHelp);
        $editor.appendChild(fieldset);
    },

    appendEntityMinimapEditor($editor, definition) {
        const minimap = definition.minimap ?? {};
        const marker = minimap.marker ?? {};
        const $fieldset = document.createElement("fieldset");
        $fieldset.className = "entity-minimap-fields";
        const $legend = document.createElement("legend");
        $legend.textContent = "Minimap";
        $fieldset.appendChild($legend);

        const save = change => this.saveDefinitionChange(
            definition,
            nextDefinition => {
                nextDefinition.minimap ??= {};
                change(nextDefinition.minimap);
            }
        );

        const $visible = document.createElement("input");
        $visible.type = "checkbox";
        $visible.checked = minimap.visible !== false;
        $visible.addEventListener("change", event => save(next => {
            next.visible = event.currentTarget.checked;
        }));

        const $visibility = document.createElement("select");
        for (const [value, label] of [
            ["current", "Currently observable"],
            ["explored", "Explored cells"],
            ["always", "Always"],
        ]) {
            $visibility.appendChild(new Option(label, value));
        }
        $visibility.value = minimap.visibility ?? "current";
        $visibility.addEventListener("change", event => save(next => {
            next.visibility = event.currentTarget.value;
        }));

        const createText = (value, onChange, placeholder = "") => {
            const $input = document.createElement("input");
            $input.type = "text";
            $input.value = value ?? "";
            $input.placeholder = placeholder;
            $input.addEventListener("change", event =>
                onChange(event.currentTarget.value.trim()));
            return $input;
        };
        const $character = createText(
            definition.mapCharacter ?? marker.character ?? "?",
            value => this.saveDefinitionChange(definition, nextDefinition => {
                nextDefinition.mapCharacter = Array.from(value)[0] ?? "";
                if (nextDefinition.minimap?.marker) {
                    delete nextDefinition.minimap.marker.character;
                    delete nextDefinition.minimap.marker.shape;
                    delete nextDefinition.minimap.marker.image;
                }
            })
        );
        $character.maxLength = 2;
        const createColor = (label, value, onChange) => {
            const field = { label, type: "color", nullable: true };
            const $control = this.createMinimapColorControl(
                field, value, `entityMinimap${label.replace(/\s+/g, "")}`
            );
            $control.addEventListener("change", () => {
                try {
                    onChange(this.readMinimapControlValue($control, field));
                } catch (error) {
                    console.error(error);
                    this.updateDefinitionEditor();
                }
            });
            return $control;
        };
        const $foreground = createColor(
            "Color", marker.foreground ?? marker.fill ?? "#ffffff",
            value => save(next => {
                next.marker ??= {};
                delete next.marker.fill;
                next.marker.foreground = value;
            })
        );
        const $background = createColor("Background", marker.background, value =>
            save(next => {
                next.marker ??= {};
                next.marker.background = value;
            }));

        const $scale = this.createDefinitionNumberInput({
            value: marker.scale ?? 1,
            minimum: 0.05,
            maximum: 2,
            step: 0.05,
            required: true,
            onChange: value => save(next => {
                next.marker ??= {};
                next.marker.scale = value;
            }),
        });
        const $layer = this.createDefinitionNumberInput({
            value: minimap.layer ?? 20,
            step: 1,
            required: true,
            onChange: value => save(next => {
                next.layer = value;
            }),
        });

        $fieldset.append(
            this.createDefinitionControl("Visible", $visible),
            this.createDefinitionControl("Visibility", $visibility),
            this.createDefinitionControl("Character", $character),
            this.createDefinitionControl("Color", $foreground),
            this.createDefinitionControl("Background", $background),
            this.createDefinitionControl("Scale", $scale),
            this.createDefinitionControl("Layer", $layer)
        );
        $editor.appendChild($fieldset);
    },

    appendPartyMemberAppearanceEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Appearance";
        $fieldset.appendChild($legend);

        const battleSpriteId = definition.battleSpriteId ?? "";
        const $battleSprite = this.createVisualDefinitionSelect({
            definitions: this.world.getSpriteDefinitions(),
            selectedId: battleSpriteId,
            emptyLabel: "No default battle sprite",
            onChange: value => {
                this.saveDefinitionChange(definition, nextDefinition => {
                    nextDefinition.battleSpriteId = value || null;
                });
            },
        });

        const portraitId = definition.portraitId ??
            definition.portrait?.name ?? "";
        const $portrait = this.createVisualDefinitionSelect({
            definitions: this.world.getPortraitDefinitions(),
            selectedId: portraitId,
            emptyLabel: "No default portrait",
            onChange: value => {
                this.saveDefinitionChange(definition, nextDefinition => {
                    nextDefinition.portraitId = value || null;
                    nextDefinition.portrait = {
                        ...(nextDefinition.portrait ?? {}),
                        name: value || "",
                    };
                });
            },
        });

        $fieldset.append(
            this.createDefinitionControl("Battle Sprite", $battleSprite),
            this.createDefinitionControl("Portrait", $portrait)
        );

        const $tintControls = document.createElement("div");
        $tintControls.classList.add("definition-inline-controls");

        const $tintEnabled = document.createElement("input");
        $tintEnabled.type = "checkbox";
        $tintEnabled.checked =
            typeof definition.portrait?.tint === "string";
        $tintEnabled.setAttribute("aria-label", "Enable portrait tint");

        const $tint = document.createElement("input");
        $tint.type = "color";
        $tint.value = /^#[0-9a-f]{6}$/i.test(definition.portrait?.tint)
            ? definition.portrait.tint
            : "#ffffff";
        $tint.disabled = ! $tintEnabled.checked;

        const saveTint = () => {
            this.saveDefinitionChange(definition, nextDefinition => {
                nextDefinition.portrait = {
                    ...(nextDefinition.portrait ?? {}),
                    name: nextDefinition.portraitId ??
                        nextDefinition.portrait?.name ?? "",
                    tint: $tintEnabled.checked ? $tint.value : null,
                };
            });
        };

        $tintEnabled.addEventListener("change", () => {
            $tint.disabled = ! $tintEnabled.checked;
            saveTint();
        });
        $tint.addEventListener("change", saveTint);
        $tintControls.append($tintEnabled, $tint);

        const $flipped = document.createElement("input");
        $flipped.type = "checkbox";
        $flipped.checked = definition.portrait?.flipped === true;
        $flipped.addEventListener("change", event => {
            this.saveDefinitionChange(definition, nextDefinition => {
                nextDefinition.portrait = {
                    ...(nextDefinition.portrait ?? {}),
                    name: nextDefinition.portraitId ??
                        nextDefinition.portrait?.name ?? "",
                    flipped: event.currentTarget.checked,
                };
            });
        });

        $fieldset.append(
            this.createDefinitionControl("Portrait Tint", $tintControls),
            this.createDefinitionControl("Flip Portrait", $flipped)
        );

        const selectedSprite =
            this.world.getSpriteDefinition(battleSpriteId);
        const selectedPortrait =
            this.world.getPortraitDefinition(portraitId);
        if (selectedSprite || selectedPortrait) {
            const $previews = document.createElement("div");
            $previews.classList.add("definition-appearance-previews");

            if (selectedSprite) {
                $previews.appendChild(this.createSpritePreview(selectedSprite));
            }

            if (selectedPortrait) {
                $previews.appendChild(this.createPortraitPreview(
                    selectedPortrait,
                    {
                        tint: definition.portrait?.tint,
                        flipped: definition.portrait?.flipped === true,
                    }
                ));
            }

            $fieldset.appendChild($previews);
        }

        $editor.appendChild($fieldset);
    },

    appendPartyMemberVoiceEditor($editor, definition) {
        const $fieldset = document.createElement("fieldset");
        $fieldset.classList.add("party-member-voice");
        const $legend = document.createElement("legend");
        $legend.textContent = "Voice";
        $fieldset.appendChild($legend);
        const voice = PartyMemberVoice.normalize(definition.voice);
        const controls = {};
        const endpoints = {
            pitch: ["High", "Low"],
            speed: ["Fast", "Slow"],
            mouth: ["Small", "Large"],
            throat: ["Wide", "Narrow"],
        };
        const readVoice = () => PartyMemberVoice.normalize(Object.fromEntries(
            Object.entries(controls).map(([name, input]) => [name, Number(input.value)])
        ));

        for (const [name, [left, right]] of Object.entries(endpoints)) {
            const range = PartyMemberVoice.ranges[name];
            const label = name[0].toUpperCase() + name.slice(1);
            const $input = document.createElement("input");
            $input.id = `partyMemberVoice${label}`;
            $input.type = "range";
            $input.min = range.minimum;
            $input.max = range.maximum;
            $input.step = 1;
            $input.value = voice[name];
            controls[name] = $input;
            const $row = this.createDefinitionControl(label, $input);
            const $control = document.createElement("div");
            $control.classList.add("party-member-voice-control");
            const $scale = document.createElement("div");
            $scale.classList.add("party-member-voice-scale");
            $scale.setAttribute("aria-hidden", "true");
            for (const text of [left, right]) {
                const $endpoint = document.createElement("span");
                $endpoint.textContent = text;
                $scale.appendChild($endpoint);
            }
            const $description = document.createElement("span");
            $description.id = `${$input.id}Description`;
            $description.classList.add("party-member-voice-scale-description");
            $description.textContent = `${range.minimum} is ${left}; ${range.maximum} is ${right}.`;
            $input.setAttribute("aria-describedby", $description.id);
            const $output = document.createElement("output");
            $output.id = `${$input.id}Value`;
            $output.setAttribute("for", $input.id);
            $output.setAttribute("aria-label", `${label} value`);
            const updateValue = () => { $output.value = $input.value; };
            $input.addEventListener("input", updateValue);
            $input.addEventListener("change", () => {
                updateValue();
                const value = Number($input.value);
                if (! Number.isInteger(value) || ! $input.checkValidity()) return;
                const current = this.getDefinitionById(definition.id) ?? definition;
                const currentVoice = PartyMemberVoice.normalize(current.voice);
                if (currentVoice[name] === value) return;
                const next = structuredClone(current);
                next.voice = PartyMemberVoice.normalize({ ...currentVoice, [name]: value });
                // Keep the same controls and focus throughout range/keyboard
                // interaction. The other form handlers share this definition.
                if (this.setDefinition(next)) definition.voice = { ...next.voice };
            });
            updateValue();
            $control.append($scale, $input, $output, $description);
            $row.appendChild($control);
            $fieldset.appendChild($row);
        }

        const $previewText = document.createElement("input");
        $previewText.id = "partyMemberVoicePreviewText";
        $previewText.type = "text";
        $previewText.value = this.partyMemberVoicePreviewText;
        $previewText.addEventListener("input", event => {
            this.partyMemberVoicePreviewText = event.currentTarget.value;
        });
        $fieldset.appendChild(this.createDefinitionControl(
            "Preview text",
            $previewText
        ));

        const $actions = document.createElement("div");
        $actions.classList.add("definition-inline-controls");
        const $preview = document.createElement("button");
        $preview.id = "previewPartyMemberVoice";
        $preview.type = "button";
        $preview.textContent = "Preview Voice";
        $preview.addEventListener("click", () => {
            SpeechSynthesizer.preview(this.partyMemberVoicePreviewText, readVoice());
        });
        const $stop = document.createElement("button");
        $stop.id = "stopPartyMemberVoicePreview";
        $stop.type = "button";
        $stop.textContent = "Stop";
        $stop.addEventListener("click", () => SpeechSynthesizer.stop());
        $actions.append($preview, $stop);
        $fieldset.appendChild($actions);
        $editor.appendChild($fieldset);
    },

    createVisualDefinitionSelect({
        definitions,
        selectedId,
        emptyLabel,
        onChange,
    }) {
        const $select = document.createElement("select");
        const $empty = document.createElement("option");
        $empty.value = "";
        $empty.textContent = emptyLabel;
        $select.appendChild($empty);

        const sortedDefinitions = definitions.slice().sort((a, b) =>
            a.name.localeCompare(b.name)
        );

        for (const definition of sortedDefinitions) {
            const $option = document.createElement("option");
            $option.value = definition.id;
            $option.textContent = `${definition.name} (${definition.id})`;
            $option.selected = definition.id === selectedId;
            $select.appendChild($option);
        }

        $select.value = selectedId;
        $select.addEventListener("change", event => {
            onChange(event.currentTarget.value);
        });

        return $select;
    },

    appendSpriteDefinitionEditor($editor, sourceDefinition) {
        this.appendSpriteWorkspace($editor, sourceDefinition);
    },

    appendPortraitDefinitionEditor($editor, sourceDefinition) {
        const portrait = this.getEditablePortraitDefinition(sourceDefinition);
        const $controls = document.createElement("div");
        $controls.classList.add("definition-visual-controls");

        const $sourceControls = this.createImageDefinitionSourceControls(
            "portrait",
            sourceDefinition
        );

        const $dimensions = document.createElement("div");
        $dimensions.classList.add("definition-dimensions");

        const createDimensionInput = (property, label) => {
            const $input = document.createElement("input");
            $input.type = "number";
            $input.value = portrait[property];
            $input.readOnly = true;
            $input.title = "Source frame dimensions; the game scales the portrait to fit.";
            $input.setAttribute("aria-label", label);

            return $input;
        };

        const $width = createDimensionInput("frameWidth", "Frame width");
        const $height = createDimensionInput("frameHeight", "Frame height");
        const $separator = document.createElement("span");
        $separator.textContent = "×";
        $separator.setAttribute("aria-hidden", "true");
        $dimensions.append($width, $separator, $height);

        const $frameCount = document.createElement("input");
        $frameCount.type = "number";
        $frameCount.min = 1;
        $frameCount.step = 1;
        $frameCount.value = portrait.frameCount;
        $frameCount.addEventListener("change", event => {
            const frameCount = event.currentTarget.valueAsNumber;
            const image = this.world.getImageDefinition(portrait.imageId);
            const valid = Number.isInteger(frameCount) && frameCount > 0 &&
                (! image || image.height % frameCount === 0);
            if (! valid) {
                event.currentTarget.value = portrait.frameCount;
                event.currentTarget.setCustomValidity(
                    "Frame Count must evenly divide the image height."
                );
                event.currentTarget.reportValidity();
                return;
            }
            event.currentTarget.setCustomValidity("");
            this.saveDefinitionChange(sourceDefinition, nextPortrait => {
                nextPortrait.frameCount = frameCount;
                nextPortrait.frameDelayMs = this.normalizeFrameDelays(
                    nextPortrait.frameDelayMs,
                    frameCount
                );
            });
        });

        const $playback = this.createPlaybackModeSelect(
            portrait.playbackMode,
            value => {
                this.saveDefinitionChange(sourceDefinition, nextPortrait => {
                    nextPortrait.playbackMode = value;
                });
            }
        );

        const $nextAnimation = this.createVisualDefinitionSelect({
            definitions: this.world.getPortraitDefinitions(),
            selectedId: portrait.nextAnimation ?? "",
            emptyLabel: "Stop after this animation",
            onChange: value => {
                this.saveDefinitionChange(sourceDefinition, nextPortrait => {
                    nextPortrait.nextAnimation = value || null;
                });
            },
        });

        const $fit = document.createElement("select");
        for (const mode of ["cover", "contain"]) {
            const option = document.createElement("option");
            option.value = mode;
            option.textContent = mode === "cover"
                ? "Cover (crop to fill)" : "Contain (show whole image)";
            $fit.append(option);
        }
        $fit.value = portrait.fit ?? "cover";
        $fit.addEventListener("change", () => {
            this.saveDefinitionChange(sourceDefinition, next => {
                next.fit = $fit.value;
            });
        });

        $controls.append(
            this.createDefinitionControl("Fit", $fit),
            this.createDefinitionControl("Shared Image", $sourceControls,
                { controlGroup: true }),
            this.createDefinitionControl("Frame Size", $dimensions),
            this.createDefinitionControl("Frame Count", $frameCount),
            this.createDefinitionControl("Playback", $playback),
            this.createDefinitionControl("Next Animation", $nextAnimation)
        );

        const $hint = document.createElement("small");
        $hint.classList.add("definition-visual-hint");
        $hint.textContent =
            "Portrait images can be any size. Multiple animation frames " +
            "are arranged vertically and are cropped or scaled to fit.";
        $controls.appendChild($hint);

        const $preview = this.createPortraitPreview(portrait);

        const $layout = document.createElement("div");
        $layout.classList.add("definition-visual-layout");
        $layout.append($controls, $preview);

        const $sheetFieldset = document.createElement("fieldset");
        const $sheetLegend = document.createElement("legend");
        $sheetLegend.textContent = "Portrait Animation";
        $sheetFieldset.append($sheetLegend, $layout);
        $editor.appendChild($sheetFieldset);

        this.appendPortraitFrameTimingEditor(
            $editor,
            sourceDefinition,
            portrait
        );
    },

    appendPortraitFrameTimingEditor($editor, sourceDefinition, portrait) {
        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = "Frame Timing";
        $fieldset.appendChild($legend);

        const $timings = document.createElement("div");
        $timings.classList.add("definition-frame-timings");

        portrait.frameDelayMs.forEach((delayMs, frameIndex) => {
            const $input = document.createElement("input");
            $input.type = "number";
            $input.min = 1;
            $input.step = 1;
            $input.value = delayMs;
            $input.addEventListener("change", event => {
                const value = event.currentTarget.valueAsNumber;
                if (! Number.isInteger(value) || value < 1) {
                    event.currentTarget.value = delayMs;
                    return;
                }

                this.saveDefinitionChange(sourceDefinition, nextPortrait => {
                    nextPortrait.frameDelayMs = this.normalizeFrameDelays(
                        nextPortrait.frameDelayMs,
                        portrait.frameCount
                    );
                    nextPortrait.frameDelayMs[frameIndex] = value;
                });
            });

            $timings.appendChild(this.createDefinitionControl(
                `Frame ${frameIndex + 1} (ms)`,
                $input
            ));
        });

        $fieldset.appendChild($timings);
        $editor.appendChild($fieldset);
    },

    createPlaybackModeSelect(selectedMode, onChange) {
        const $playback = document.createElement("select");
        for (const [ value, text ] of [
            [ "repeat", "Loop" ],
            [ "bidirectional", "Ping-pong" ],
            [ "once", "Play once" ],
        ]) {
            const $option = document.createElement("option");
            $option.value = value;
            $option.textContent = text;
            $option.selected = selectedMode === value;
            $playback.appendChild($option);
        }

        $playback.addEventListener("change", event => {
            onChange(event.currentTarget.value);
        });

        return $playback;
    },

    createSpritePreview(sprite) {
        const frame = sprite.lods?.[0]?.frames?.[
            sprite.defaultAnimation]?.[0];
        const image = this.world.getImageDefinition(
            frame?.imageId ?? frame?.directions?.[0]?.imageId);
        return this.createAnimationPreview({
            src: image?.src, frameWidth: image?.width,
            frameHeight: image?.height,
            animations: { idle: {
                firstFrame: 0, frameCount: 1,
                frameDurationMs: 100, loop: true,
            } },
            defaultAnimationId: "idle",
            label: "Sprite image preview",
        });
    },

    createPortraitPreview(portrait, options = {}) {
        const image = this.world.getImageDefinition(portrait.imageId);
        return this.createAnimationPreview({
            src: image?.src,
            frameWidth: image?.width ?? this.portraitFrameSize.width,
            frameHeight: image
                ? image.height / (portrait.frameCount ?? 1)
                : this.portraitFrameSize.height,
            animations: {
                [portrait.id]: {
                    firstFrame: 0,
                    frameCount: portrait.frameCount,
                    frameDelayMs: portrait.frameDelayMs,
                    playbackMode: portrait.playbackMode,
                },
            },
            defaultAnimationId: portrait.id,
            label: "Portrait animation preview",
            tint: options.tint ?? null,
            flipped: options.flipped === true,
        });
    },

    definitionControlId: 0,

    createDefinitionControl(label, $control, options = {}) {
        const isControlGroup = options.controlGroup === true ||
            ! ["INPUT", "SELECT", "TEXTAREA", "OUTPUT", "BUTTON"]
                .includes($control.tagName.toUpperCase());
        const $container = document.createElement("div");
        $container.classList.add("editor-control-group", "editor-form-row",
            "editor-field-row");
        if (isControlGroup) {
            $container.setAttribute("role", "group");
            $container.setAttribute("aria-label", label);
        }

        const $text = document.createElement(isControlGroup ? "span" : "label");
        $text.classList.add("editor-control-label", "editor-form-label");
        $text.textContent = label;
        if (! isControlGroup) {
            $control.id ||= `editorField${++this.definitionControlId}`;
            $text.htmlFor = $control.id;
        }

        $container.append($text, $control);
        return $container;
    },

    getEditableSpriteDefinition(sprite) {
        const editable = {
            ...this.createSpriteDefaults(),
            ...(sprite ?? {}),
            animations: this.normalizeSpriteAnimations(sprite?.animations),
        };

        editable.defaultAnimation =
            Object.hasOwn(editable.animations, editable.defaultAnimation)
                ? editable.defaultAnimation
                : Object.keys(editable.animations)[0];

        return editable;
    },

    getEditablePortraitDefinition(portrait) {
        const image = this.world.getImageDefinition(portrait?.imageId);
        const frameCount = Math.max(1,
            Math.floor(Number(portrait?.frameCount)) || 1);
        return {
            ...portrait,
            id: portrait?.id ?? "portrait",
            name: portrait?.name ?? "Portrait",
            imageId: portrait?.imageId ?? null,
            src: image?.src ?? "",
            frameWidth: image?.width ?? this.portraitFrameSize.width,
            frameHeight: image
                ? image.height / frameCount : this.portraitFrameSize.height,
            frameCount,
            frameDelayMs: this.normalizeFrameDelays(
                portrait?.frameDelayMs, frameCount
            ),
            playbackMode: portrait?.playbackMode ?? "repeat",
            nextAnimation: portrait?.nextAnimation ?? null,
        };
    },

    normalizeSpriteAnimations(animations) {
        const source = animations && Object.keys(animations).length
            ? animations : this.createSpriteDefaults().animations;
        return Object.fromEntries(Object.entries(source).map(
            ([id, animation]) => [id, {
                frameDurationMs: Number(animation.frameDurationMs) || 100,
                loop: animation.loop !== false,
                ...(animation.nextAnimation ? {
                    nextAnimation: animation.nextAnimation,
                } : {}),
            }]
        ));
    },

    normalizeFrameDelays(frameDelayMs, frameCount, fallbackDelayMs = 100) {
        const count = Math.max(1, Math.floor(Number(frameCount) || 1));
        const source = Array.isArray(frameDelayMs)
            ? frameDelayMs
            : [ frameDelayMs ];
        let previousDelayMs = fallbackDelayMs;
        const delays = source.map(value => {
            const delayMs = Math.floor(Number(value));
            if (Number.isInteger(delayMs) && delayMs > 0) {
                previousDelayMs = delayMs;
            }

            return previousDelayMs;
        });

        if (delays.length === 0) {
            delays.push(fallbackDelayMs);
        }

        return Array.from(
            { length: count },
            (_, index) => delays[Math.min(index, delays.length - 1)]
        );
    },

    saveDefinitionChange(definition, change) {
        const nextDefinition = structuredClone(definition);
        change(nextDefinition);

        const saved = this.setDefinition(nextDefinition);
        if (saved) {
            if (this.getActiveDefinitionType() === "entity") {
                this.refreshEntityDefinitionConsumers();
                this.updateDefinitionList();
            }
            this.updateDefinitionEditor();
            this.refreshMapEntityInventoryFromDefinitions();
        }
        return saved;
    },

    loadImageDimensions(src) {
        return new Promise((resolve, reject) => {
            const image = new Image();

            image.addEventListener("load", () => {
                if (image.naturalWidth < 1 || image.naturalHeight < 1) {
                    reject(new Error("The frame sheet has no dimensions"));
                    return;
                }

                resolve({
                    width: image.naturalWidth,
                    height: image.naturalHeight,
                });
            }, { once: true });

            image.addEventListener("error", () => {
                reject(new Error("Could not decode the selected image. Reload or replace the file."));
            }, { once: true });

            image.src = src;
        });
    },

    createFrameSheetRefreshButton(onRefresh) {
        const $button = document.createElement("button");
        $button.type = "button";
        $button.textContent = "🗘";
        $button.title = "Reload frame sheet preview";
        $button.setAttribute("aria-label", "Reload frame sheet preview");
        $button.addEventListener("click", () => onRefresh());
        return $button;
    },

    getPortraitFrameCount(imageSize) {
        // A portrait may be any size. A newly imported image is one frame.
        return imageSize.width > 0 && imageSize.height > 0 ? 1 : 0;
    },

    createAnimationPreview({
        src,
        frameWidth,
        frameHeight,
        animations = {},
        defaultAnimationId = "idle",
        label = "Animation preview",
        tint = null,
        flipped = false,
    }) {
        const $figure = document.createElement("figure");
        $figure.classList.add("definition-animation-preview");

        const $toolbar = document.createElement("div");
        $toolbar.classList.add("definition-preview-toolbar");

        const $animationLabel = document.createElement("label");
        $animationLabel.textContent = "Preview ";

        const $animation = document.createElement("select");
        const animationEntries = Object.entries(animations ?? {});

        if (animationEntries.length === 0) {
            animationEntries.push([
                "static",
                { firstFrame: 0, frameCount: 1, frameDurationMs: 100 }
            ]);
        }

        for (const [ id ] of animationEntries) {
            const $option = document.createElement("option");
            $option.value = id;
            $option.textContent = id;
            $option.selected = id === defaultAnimationId;
            $animation.appendChild($option);
        }

        if (! animationEntries.some(([ id ]) => id === defaultAnimationId)) {
            $animation.firstElementChild.selected = true;
        }

        $animationLabel.appendChild($animation);
        $toolbar.appendChild($animationLabel);

        const $stage = document.createElement("div");
        $stage.classList.add("definition-preview-stage");

        const $canvas = document.createElement("canvas");
        $canvas.setAttribute("role", "img");
        $canvas.setAttribute("aria-label", label);
        $stage.appendChild($canvas);

        const $status = document.createElement("figcaption");
        $status.setAttribute("aria-live", "polite");
        $status.textContent = src
            ? "Loading preview…"
            : "Enter a frame sheet path";

        $figure.append($toolbar, $stage, $status);

        const width = Math.max(1, Math.floor(Number(frameWidth) || 1));
        const height = Math.max(1, Math.floor(Number(frameHeight) || 1));
        $canvas.width = width;
        $canvas.height = height;

        const context = $canvas.getContext("2d");
        context.imageSmoothingEnabled = false;

        const image = new Image();
        let requestId = null;
        let running = false;
        let frameIndex = 0;
        let frameDirection = 1;
        let frameStartedAtMs = 0;

        const getAnimation = () =>
            animations[$animation.value] ?? animationEntries[0][1];

        const getFrameCount = animation => {
            const firstFrame = Math.max(
                0,
                Math.floor(Number(animation.firstFrame) || 0)
            );
            const availableFrames = Math.max(
                1,
                Math.floor(image.naturalHeight / height) - firstFrame
            );
            const requestedFrames = Number(animation.frameCount);

            return Number.isFinite(requestedFrames)
                ? Math.max(1, Math.floor(requestedFrames))
                : availableFrames;
        };

        const getFrameDelay = animation => {
            const delays = animation.frameDelayMs;
            const delay = Array.isArray(delays)
                ? delays[Math.min(frameIndex, delays.length - 1)]
                : delays ?? animation.frameDurationMs;

            return Math.max(1, Number(delay) || 100);
        };

        const draw = () => {
            const animation = getAnimation();
            const firstFrame = Math.max(
                0,
                Math.floor(Number(animation.firstFrame) || 0)
            );
            const frameCount = getFrameCount(animation);
            const sourceY = (firstFrame + frameIndex) * height;
            const sourceIsValid =
                image.naturalWidth >= width &&
                sourceY + height <= image.naturalHeight;

            context.clearRect(0, 0, width, height);
            if (! sourceIsValid) {
                $status.textContent =
                    `Frame ${firstFrame + frameIndex} is outside the image`;
                $figure.dataset.state = "error";
                return;
            }

            context.save();
            if (flipped) {
                context.translate(width, 0);
                context.scale(-1, 1);
            }

            const drawSource = () => context.drawImage(
                image,
                0,
                sourceY,
                width,
                height,
                0,
                0,
                width,
                height
            );

            drawSource();
            if (/^#[0-9a-f]{6}$/i.test(tint)) {
                context.globalCompositeOperation = "multiply";
                context.fillStyle = tint;
                context.fillRect(0, 0, width, height);
                context.globalCompositeOperation = "destination-in";
                drawSource();
            }

            context.restore();
            $figure.dataset.state = "ready";
            $status.textContent =
                `Frame ${frameIndex + 1} of ${frameCount} • ` +
                `sheet frame ${firstFrame + frameIndex} • ` +
                `${getFrameDelay(animation)}ms • ${width}×${height}px`;
        };

        const advanceFrame = animation => {
            const frameCount = getFrameCount(animation);
            if (frameCount <= 1) {
                running = false;
                return;
            }

            const playbackMode = animation.playbackMode ?? (
                animation.loop === false ? "once" : "repeat"
            );

            if (playbackMode === "bidirectional") {
                frameIndex += frameDirection;

                if (frameIndex >= frameCount - 1) {
                    frameIndex = frameCount - 1;
                    frameDirection = -1;
                } else if (frameIndex <= 0) {
                    frameIndex = 0;
                    frameDirection = 1;
                }
                return;
            }

            if (playbackMode === "once" && frameIndex >= frameCount - 1) {
                running = false;
                return;
            }

            frameIndex = (frameIndex + 1) % frameCount;
        };

        const animate = timestampMs => {
            if (! running) {
                requestId = null;
                return;
            }

            const animation = getAnimation();
            let transitions = 0;

            while (
                running &&
                timestampMs - frameStartedAtMs >= getFrameDelay(animation) &&
                transitions < 20
            ) {
                frameStartedAtMs += getFrameDelay(animation);
                advanceFrame(animation);
                transitions++;
            }

            draw();
            if (running) {
                requestId = requestAnimationFrame(animate);
            }
        };

        const restart = () => {
            if (requestId !== null) {
                cancelAnimationFrame(requestId);
            }

            frameIndex = 0;
            frameDirection = 1;
            frameStartedAtMs = performance.now();
            running = getFrameCount(getAnimation()) > 1;
            draw();

            requestId = running ? requestAnimationFrame(animate) : null;
        };

        $animation.addEventListener("change", restart);

        image.addEventListener("load", restart);
        image.addEventListener("error", () => {
            running = false;
            $figure.dataset.state = "error";
            $status.textContent = `Could not load ${src}`;
        });

        $figure.reload = () => {
            if (! src) {
                return false;
            }

            running = false;
            if (requestId !== null) {
                cancelAnimationFrame(requestId);
                requestId = null;
            }

            $status.textContent = "Loading preview…";
            $figure.dataset.state = "loading";

            const isUnqueryableSource = /^(data|blob):/i.test(src);
            const separator = src.includes("?") ? "&" : "?";
            image.src = isUnqueryableSource
                ? src
                : `${src}${separator}tqRefresh=${Date.now()}`;

            return true;
        };

        if (src) {
            image.src = src;
        }

        this.definitionPreviewCleanups.push(() => {
            running = false;
            if (requestId !== null) {
                cancelAnimationFrame(requestId);
            }
        });

        return $figure;
    },

    clearDefinitionPreviews() {
        for (const cleanup of this.definitionPreviewCleanups) {
            cleanup();
        }

        this.definitionPreviewCleanups = [];
    },

    appendPartyMemberBaseStatsEditor($editor, definition) {
        const defaults = this.createPartyMemberBaseStatsDefaults();
        const baseStats = {
            ...defaults,
            ...(definition.baseStats ?? {}),
        };
        const fields = [
            { key: "level", label: "Level", minimum: 1 },
            { key: "maxHp", label: "Max HP", minimum: 1 },
            { key: "defense", label: "Defense", minimum: 0 },
            { key: "strength", label: "Strength", minimum: 0 },
            { key: "persuasion", label: "Persuasion", minimum: 0 },
            { key: "endurance", label: "Endurance", minimum: 0 },
            { key: "speed", label: "Speed", minimum: 0 },
            { key: "luck", label: "Luck", minimum: 0 },
        ];

        const $fieldset = document.createElement("fieldset");
        $fieldset.classList.add("party-member-base-stats");
        const $legend = document.createElement("legend");
        $legend.textContent = "Base Stats";
        $fieldset.appendChild($legend);

        for (const field of fields) {
            const $input = document.createElement("input");
            $input.type = "number";
            $input.value = baseStats[field.key];
            $input.min = field.minimum;
            $input.step = 1;

            $input.addEventListener("change", event => {
                const value = event.currentTarget.valueAsNumber;
                const valueIsValid =
                    Number.isInteger(value) && value >= field.minimum;

                if (! valueIsValid) {
                    const savedValue = definition.baseStats?.[field.key];
                    const savedValueIsValid =
                        Number.isInteger(savedValue) &&
                        savedValue >= field.minimum;

                    event.currentTarget.value = savedValueIsValid
                        ? savedValue
                        : defaults[field.key];
                    return;
                }

                definition.baseStats = {
                    ...defaults,
                    ...(definition.baseStats ?? {}),
                    [field.key]: value,
                };
                this.setDefinition(definition);
            });

            $fieldset.appendChild(this.createDefinitionControl(
                field.label, $input));
        }

        $editor.appendChild($fieldset);
    },

    initializeRegionCreationControls() {
        const $button = document.getElementById("newRegion");
        const $dialog = document.getElementById("newRegionDialog");
        const $form = document.getElementById("newRegionForm");
        const $name = document.getElementById("newRegionName");
        if (! $button || ! $dialog || ! $form || ! $name) {
            return;
        }

        $button.addEventListener("click", () => {
            $form.reset();
            $dialog.showModal();
            $name.focus();
        });

        $form.addEventListener("submit", event => {
            const name = $name.value.trim();
            if (! name) {
                event.preventDefault();
                return;
            }

            const region = this.world.createRegion(name);
            this.updateRegionSelectionControl();
            this.selectRegion(region.id);

            const $newMapButton = document.getElementById("newMap");
            if ($newMapButton) {
                $newMapButton.disabled = false;
            }
        });

        $form.querySelector("[data-dialog-cancel]")
            ?.addEventListener("click", () => $dialog.close());
    },

    initializeRegionRenameControls() {
        const $button = document.getElementById("renameRegion");
        const $dialog = document.getElementById("renameRegionDialog");
        const $form = document.getElementById("renameRegionForm");
        const $name = document.getElementById("renameRegionName");
        if (! $button || ! $dialog || ! $form || ! $name) {
            return;
        }

        $button.addEventListener("click", () => {
            const region = this.world.getRegion(this.currentRegionId);
            if (! region) {
                return;
            }

            $name.value = region.name;
            $dialog.showModal();
            $name.select();
        });

        $form.addEventListener("submit", event => {
            const name = $name.value.trim();
            const renamed = this.world.renameRegion(this.currentRegionId, name);
            if (! renamed) {
                event.preventDefault();
                return;
            }

            this.updateRegionSelectionControl();
        });

        $form.querySelector("[data-dialog-cancel]")
            ?.addEventListener("click", () => $dialog.close());
    },

    initializeRegionRemovalControls() {
        const $button = document.getElementById("deleteRegion");
        const $dialog = document.getElementById("deleteRegionDialog");
        const $form = document.getElementById("deleteRegionForm");
        const $name = document.getElementById("deleteRegionName");
        const $confirm = document.getElementById("confirmDeleteRegion");
        if (! $button || ! $dialog || ! $form || ! $name || ! $confirm) {
            return;
        }

        $button.addEventListener("click", () => {
            const region = this.world.getRegion(this.currentRegionId);
            if (! region) {
                return;
            }

            $name.textContent = region.name;
            $dialog.showModal();
            $confirm.focus();
        });

        $form.addEventListener("submit", event => {
            const regionId = this.currentRegionId;
            const regionIndex =
                this.world.regions.findIndex(e => e.id === regionId);

            const removed = this.world.removeRegion(regionId);
            if (! removed) {
                event.preventDefault();
                return;
            }

            const nextRegionIndex =
                Math.min(regionIndex, this.world.regions.length - 1);
            const nextRegion = this.world.regions[nextRegionIndex] ?? null;
            if (nextRegion) {
                this.updateRegionSelectionControl();
                this.selectRegion(nextRegion.id);
                return;
            }

            this.currentRegionId = null;
            this.updateRegionSelectionControl();
            this.clearCurrentMap();
        });

        $form.querySelector("[data-dialog-cancel]")
            ?.addEventListener("click", () => $dialog.close());
    },

    initializeMapCreationControls() {
        document.getElementById("newMap")?.addEventListener("click", () => {
            if (this.currentRegionId) {
                this.openMapGeneratorDialog();
            }
        });
    },

    initializeMapRenameControls() {
        const $button = document.getElementById("renameMap");
        const $dialog = document.getElementById("renameMapDialog");
        const $name = document.getElementById("renameMapName");
        const $form = document.getElementById("renameMapForm");
        if (! $button || ! $dialog || ! $name || ! $form) {
            return;
        }

        $button.addEventListener("click", () => {
            const gameMap = this.getCurrentMap();
            if (! gameMap) {
                return;
            }

            $name.value = gameMap.name;
            $dialog.showModal();
            $name.select();
        });

        $form.addEventListener("submit", event => {
            const gameMap = this.getCurrentMap();
            const name = $name.value.trim();

            if (! gameMap || ! name) {
                event.preventDefault();
                return;
            }

            gameMap.name = name;
            this.updateMapSelectionControls();
        });

        $form.querySelector("[data-dialog-cancel]")
            ?.addEventListener("click", () => $dialog.close());
    },

    initializeMapMoveControls() {
        const $button = document.getElementById("moveMap");
        const $dialog = document.getElementById("moveMapDialog");
        const $form = document.getElementById("moveMapForm");
        const $name = document.getElementById("moveMapName");
        const $region = document.getElementById("moveMapRegion");
        if (! $button || ! $dialog || ! $form || ! $name || ! $region) {
            return;
        }

        $button.addEventListener("click", () => {
            const gameMap = this.getCurrentMap();
            if (! gameMap) {
                return;
            }

            const destinationRegions = this.world.regions
                .filter(region => region.id !== gameMap.regionId);

            if (destinationRegions.length === 0) {
                return;
            }

            $name.textContent = gameMap.name;
            $region.replaceChildren();

            for (const region of destinationRegions) {
                const $option = document.createElement("option");
                $option.value = region.id;
                $option.textContent = region.name;
                $region.appendChild($option);
            }

            $dialog.showModal();
            $region.focus();
        });

        $form.addEventListener("submit", event => {
            const gameMap = this.getCurrentMap();
            const destinationRegionId = $region.value;
            if (! gameMap || ! destinationRegionId) {
                event.preventDefault();
                return;
            }

            const moved =
                this.world.moveMapToRegion(gameMap.id, destinationRegionId);
            if (! moved) {
                event.preventDefault();
                return;
            }

            this.selectMap(gameMap.id);
        });

        $form.querySelector("[data-dialog-cancel]")
            ?.addEventListener("click", () => $dialog.close());

        $region.addEventListener("keydown", event => {
            if (event.key !== "Enter") {
                return;
            }

            event.preventDefault();
            $form.requestSubmit();
        });
    },

    initializeMapRemovalControls() {
        const $button = document.getElementById("deleteMap");
        const $dialog = document.getElementById("deleteMapDialog");
        const $form = document.getElementById("deleteMapForm");
        const $name = document.getElementById("deleteMapName");
        const $confirm = document.getElementById("confirmDeleteMap");
        if (! $button || ! $dialog || ! $form || ! $name || ! $confirm) {
            return;
        }

        $button.addEventListener("click", () => {
            const gameMap = this.getCurrentMap();
            if (! gameMap) {
                return;
            }

            $name.textContent = gameMap.name;
            $dialog.showModal();
            $confirm.focus();
        });

        $form.addEventListener("submit", event => {
            const gameMap = this.getCurrentMap();
            if (! gameMap) {
                event.preventDefault();
                return;
            }

            const regionId = gameMap.regionId;
            const regionMapsBeforeDeletion =
                this.world.getMapsForRegion(regionId);
            const mapIndex =
                regionMapsBeforeDeletion.findIndex(e => e.id === gameMap.id);
            const removed = this.world.removeMap(gameMap.id);
            if (! removed) {
                event.preventDefault();
                return;
            }
            this.clearMapEditHistory();

            const remainingMaps = this.world.getMapsForRegion(regionId);
            if (remainingMaps.length === 0) {
                this.updateRegionSelectionControl();
                this.clearCurrentMap();
                return;
            }

            const nextMapIndex = Math.min(mapIndex, remainingMaps.length - 1);
            this.selectMap(remainingMaps[nextMapIndex].id);
        });

        $form
            .querySelector("[data-dialog-cancel]")
            ?.addEventListener(
                "click",
                () => $dialog.close()
            );
    },

    initializeMapSelectionControls() {
        const $region = document.getElementById("regionSelect");
        const $map = document.getElementById("mapSelect");
        if (! $region || ! $map) {
            return;
        }

        $region.addEventListener("change", e => {
            this.selectRegion(e.currentTarget.value);
        });

        $map.addEventListener("change", e => {
            const mapId = e.currentTarget.value;
            if (! mapId) {
                return;
            }

            this.selectMap(mapId);
        });

        this.updateRegionSelectionControl();
        this.updateMapSelectionControls();
    },

    updateRegionSelectionControl() {
        const $region = document.getElementById("regionSelect");
        const $rename = document.getElementById("renameRegion");
        const $newMap = document.getElementById("newMap");
        if (! $region) {
            return;
        }

        $region.replaceChildren();

        if (this.world.regions.length === 0) {
            const $option = document.createElement("option");
            $option.value = "";
            $option.textContent = "No regions";

            $region.appendChild($option);
            $region.disabled = true;

            this.toggleRegionDeleteButton(false);

            if ($rename) {
                $rename.disabled = true;
            }

            if ($newMap) {
                $newMap.disabled = true;
            }

            return;
        }

        $region.disabled = false;

        for (const region of this.world.regions) {
            const $option = document.createElement("option");
            $option.value = region.id;
            $option.textContent = region.name;
            $option.selected = region.id === this.currentRegionId;
            $region.appendChild($option);
        }

        const hasCurrentRegion = Boolean(this.currentRegionId);
        const regionHasMaps =
            hasCurrentRegion &&
            this.world.getMapsForRegion(this.currentRegionId).length > 0;

        if ($rename) {
            $rename.disabled = ! hasCurrentRegion;
        }

        this.toggleRegionDeleteButton(hasCurrentRegion && ! regionHasMaps);

        if ($newMap) {
            $newMap.disabled = ! hasCurrentRegion;
        }
    },

    toggleRegionDeleteButton(enabled = true) {
        const $delete = document.getElementById("deleteRegion");
        if (! $delete) {
            return;
        }

        $delete.disabled = ! enabled;
        $delete.title = ! enabled
            ? "Move or delete this region's maps first"
            : "";
    },

    selectRegion(regionId) {
        const region = this.world.getRegion(regionId);
        if (! region) {
            return;
        }

        this.currentRegionId = regionId;
        const maps = this.world.getMapsForRegion(regionId);
        this.toggleRegionDeleteButton(maps.length === 0);

        if (maps.length === 0) {
            this.clearCurrentMap();
            return;
        }

        this.selectMap(maps[0].id);
    },

    initializeEntityDefinitionPalette() {
        const $search = document.getElementById("entityDefinitionSearch");
        const $palette = document.getElementById("entityDefinitionPalette");
        if (! $search || ! $palette) {
            return;
        }

        $search.addEventListener("input", () => {
            this.renderEntityDefinitionPalette();
        });

        $palette.addEventListener("change", e => {
            const $input = e.target.closest(`input[name="entity-definition"]`);
            if (! $input?.checked) {
                return;
            }

            this.mapEditing.entities.selectedDefinitionId = $input.value;
            this.updateEntityBrushPartyControls();
            this.setEntityBrushFromControls();
            this.refreshMapBrushPreview();
        });

        document.getElementById("entityBrushPartyConfiguration")
            ?.addEventListener("change", event => {
                const value = event.currentTarget.value;
                this.mapEditing.entities.partyConfigurationId =
                    value === "__inherit__" ? undefined :
                        value === "__none__" ? null : value;
                this.mapEditing.entities.partyVariantId = null;
                this.updateEntityBrushPartyControls();
                this.setEntityBrushFromControls();
            });
        document.getElementById("entityBrushPartyVariant")
            ?.addEventListener("change", event => {
                this.mapEditing.entities.partyVariantId =
                    event.currentTarget.value || null;
                event.currentTarget.title = event.currentTarget.selectedOptions[0]?.textContent ?? "";
                this.setEntityBrushFromControls();
            });

        this.refreshEntityDefinitionConsumers();
    },

    updateEntityBrushPartyControls() {
        if (typeof document === "undefined" ||
            typeof document.getElementById !== "function") return;
        const state = this.mapEditing.entities;
        const entity = this.world.getEntityDefinition(
            state.selectedDefinitionId);
        const $configuration = document.getElementById(
            "entityBrushPartyConfiguration");
        const $variant = document.getElementById("entityBrushPartyVariant");
        if (! $configuration || ! $variant) return;
        const selectedValue = state.partyConfigurationId === undefined
            ? "__inherit__" : state.partyConfigurationId === null
                ? "__none__" : state.partyConfigurationId;
        $configuration.replaceChildren(
            new Option("Use Entity Default", "__inherit__"),
            new Option("None", "__none__")
        );
        for (const definition of this.world.getPartyConfigurationDefinitions()) {
            if (! entity || ! this.world.validateEntityPlacementPartySelection(
                entity.id, definition.id)) continue;
            $configuration.appendChild(new Option(
                `${definition.name} (${definition.id})`, definition.id));
        }
        $configuration.value = [...$configuration.options].some(option =>
            option.value === selectedValue) ? selectedValue : "__inherit__";
        if ($configuration.value !== selectedValue) {
            state.partyConfigurationId = undefined;
        }
        const configurationId = state.partyConfigurationId === undefined
            ? entity?.partyConfigurationId ?? null
            : state.partyConfigurationId;
        const definition = this.world.getPartyConfigurationDefinition(
            configurationId);
        $variant.replaceChildren(new Option(
            definition?.variants[0]
                ? `Default (${definition.variants[0].name})` : "Default", ""));
        for (const variant of definition?.variants ?? []) {
            $variant.appendChild(new Option(variant.name, variant.id));
        }
        if (! definition?.variants.some(variant =>
            variant.id === state.partyVariantId)) {
            state.partyVariantId = null;
        }
        $variant.value = state.partyVariantId ?? "";
        $variant.disabled = ! definition;
        $configuration.title = $configuration.selectedOptions[0]?.textContent ?? "";
        $variant.title = $variant.selectedOptions[0]?.textContent ?? "";
    },

    createEntityMinimapGlyph(definition) {
        const marker = definition.minimap?.marker ?? {};
        const $glyph = document.createElement("span");
        $glyph.className = "entity-minimap-glyph blocky";
        $glyph.setAttribute("aria-hidden", "true");
        $glyph.textContent = definition.mapCharacter ??
            marker.character ?? "?";
        $glyph.style.color = marker.foreground ?? marker.fill ?? "#ffffff";
        $glyph.style.backgroundColor = marker.background ?? "#000000";
        return $glyph;
    },

    renderEntityDefinitionPalette() {
        const $palette = document.getElementById("entityDefinitionPalette");
        const $search = document.getElementById("entityDefinitionSearch");
        if (! $palette || ! $search) {
            return;
        }

        const query = $search.value.trim().toLowerCase();

        const definitions = this.world.getEntityDefinitions().filter(
            definition => {
                if (! query) {
                    return true;
                }

                const searchableValues = [
                    definition.id,
                    this.getDefinitionDisplayName(definition),
                    ...(definition.tags ?? []),
                ];

                return searchableValues
                    .some(v => String(v).toLowerCase().includes(query));
            }
        );

        $palette.replaceChildren();

        for (const definition of definitions) {
            const $label = document.createElement("label");
            const $input = document.createElement("input");
            const $content = document.createElement("span");
            const $name = document.createElement("strong");
            const $tags = document.createElement("small");

            $label.classList.add("entity-definition-choice");

            $input.type = "radio";
            $input.name = "entity-definition";
            $input.value = definition.id;

            $input.checked =
                definition.id === this.mapEditing.entities.selectedDefinitionId;
            $name.textContent = definition.name ?? definition.id;
            $tags.textContent = (definition.tags ?? []).join(" · ");

            $content.append($name, $tags);
            $label.append($input, this.createEntityMinimapGlyph(definition),
                $content);
            $palette.appendChild($label);
        }
    },

    refreshEntityDefinitionConsumers() {
        const definitions = this.world?.getEntityDefinitions?.() ?? [];
        const ids = new Set(definitions.map(definition => definition.id));
        const selectedId = this.mapEditing.entities.selectedDefinitionId;
        if (! selectedId || ! ids.has(selectedId)) {
            this.mapEditing.entities.selectedDefinitionId =
                definitions[0]?.id ?? null;
            if (typeof document !== "undefined") {
                this.setEntityBrushFromControls();
            }
        }
        if (typeof document !== "undefined") {
            this.renderEntityDefinitionPalette();
            this.updateEntityBrushPartyControls();
            this.updateMapEntityLayerAvailability();
        }
    },

    initializePaneResizer() {
        const $layout = document.getElementById("editorLayout");
        const $resizer = document.getElementById("paneResizer");
        if (! $layout || ! $resizer) {
            console.error("Editor pane resizer elements were not found");
            return;
        }

        const minimumRightPaneWidthPx = 240;
        const minimumLeftPaneWidthPx = 320;

        const resizePane = event => {
            const layoutBounds = $layout.getBoundingClientRect();
            const resizerWidthPx = $resizer.offsetWidth;

            const maximumRightPaneWidthPx = Math.max((
                layoutBounds.width -
                minimumLeftPaneWidthPx -
                resizerWidthPx
            ), 100);

            let rightPaneWidthPx = layoutBounds.right - event.clientX;

            rightPaneWidthPx =
                Math.max(minimumRightPaneWidthPx, rightPaneWidthPx);
            rightPaneWidthPx =
                Math.min(maximumRightPaneWidthPx, rightPaneWidthPx);

            $layout.style.setProperty(
                "--right-pane-width",
                `${rightPaneWidthPx}px`
            );
        };

        $resizer.addEventListener("pointerdown", e => {
            $resizer.setPointerCapture(e.pointerId);
            $resizer.classList.add("resizing");
        });

        $resizer.addEventListener("pointermove", e => {
            if (! $resizer.hasPointerCapture(e.pointerId)) {
                return;
            }

            resizePane(e);
        });

        const finishResize = e => {
            if (! $resizer.hasPointerCapture(e.pointerId)) {
                return;
            }

            $resizer.releasePointerCapture(e.pointerId);
            $resizer.classList.remove("resizing");
        };

        $resizer.addEventListener("pointerup", finishResize);
        $resizer.addEventListener("pointercancel", finishResize);
    },

    initializeMapEditingControls() {
        const $layerInputs =
            document.querySelectorAll(`input[name="map-edit-layer"]`);
        const $surfaceTargetInputs =
            document.querySelectorAll(`input[name="surface-target"]`);
        const $wallFaceInputs =
            document.querySelectorAll(`input[name="wall-face"]`);
        const $surfaceTextureId =
            document.getElementById("surfaceTextureId");
        const $surfaceRotation =
            document.getElementById("surfaceRotation");
        const $surfaceFlipHorizontal =
            document.getElementById("surfaceFlipHorizontal");
        const $surfaceFlipVertical =
            document.getElementById("surfaceFlipVertical");

        for (const $layerInput of $layerInputs) {
            $layerInput.addEventListener("change", e => {
                if (! e.currentTarget.checked) {
                    return;
                }

                this.setMapEditingLayer(e.currentTarget.value);
            });
        }

        for (const $surfaceTargetInput of $surfaceTargetInputs) {
            $surfaceTargetInput.addEventListener("change", e => {
                if (! e.currentTarget.checked) {
                    return;
                }

                this.mapEditing.terrain.target = e.currentTarget.value;
                this.updateSurfaceEditingControls();
                this.setTerrainBrushFromControls();
                this.renderMap();
                this.updateMapTransformPreview(null, { force: true });
                this.updateMapRegionHelp();
            });
        }

        for (const $wallFaceInput of $wallFaceInputs) {
            $wallFaceInput.addEventListener("change", e => {
                if (! e.currentTarget.checked) {
                    return;
                }

                this.mapEditing.terrain.wallFace = e.currentTarget.value;
                this.updateSurfaceEditingControls();
                this.setTerrainBrushFromControls();
            });
        }

        $surfaceTextureId.addEventListener("change", e => {
            const target = this.getTerrainEditingTarget();
            const textureId = e.currentTarget.value.trim() || null;

            this.setTerrainTexturePalette(target, [textureId]);
            this.updateSurfaceTextureSwatch(textureId);
            this.setTerrainBrushFromControls();
            this.updateSurfaceTexturePickerSelection?.();
        });

        $surfaceRotation.addEventListener("change", e => {
            const surfaceState = this.mapEditing.terrain;
            const target = this.getTerrainEditingTarget();
            const transform = surfaceState.transforms[target];

            if (target === "wall") {
                transform.rotation = Number(e.currentTarget.value);
            } else {
                transform.direction = e.currentTarget.value;
            }

            this.updateSurfaceTransformControls();
            this.setTerrainBrushFromControls();
        });

        for (const $button of document.querySelectorAll(
            "[data-surface-rotation]"
        )) {
            $button.addEventListener("click", () => {
                this.setTerrainRotationFromToggle(
                    $button.dataset.surfaceRotation
                );
            });
        }

        $surfaceFlipHorizontal.addEventListener("change", e => {
            const surfaceState = this.mapEditing.terrain;
            surfaceState.transforms[this.getTerrainEditingTarget()]
                .flipHorizontal =
                e.currentTarget.checked;
            this.setTerrainBrushFromControls();
        });

        $surfaceFlipVertical.addEventListener("change", e => {
            const surfaceState = this.mapEditing.terrain;
            surfaceState.transforms[this.getTerrainEditingTarget()]
                .flipVertical =
                e.currentTarget.checked;
            this.setTerrainBrushFromControls();
        });

        for (const [id, property] of [
            ["surfaceRandomizeRotation", "rotation"],
            ["surfaceRandomizeFlips", "flips"],
        ]) {
            document.getElementById(id).addEventListener("change", e => {
                const target = this.getTerrainEditingTarget();
                this.mapEditing.terrain.randomization[target][property] =
                    e.currentTarget.checked;
                this.updateSurfaceTransformControls();
                this.setTerrainBrushFromControls();
            });
        }


        const $toolInputs =
            document.querySelectorAll(`input[name="map-edit-tool"]`);

        for (const $toolInput of $toolInputs) {
            $toolInput.addEventListener("change", e => {
                if (! e.currentTarget.checked) {
                    return;
                }

                this.setMapEditingTool(e.currentTarget.value);
            });
        }

        const regionControls = [
            ["mapRegionMode", "mode", value => value],
            ["terrainBucketBoundary", "terrainBoundary", value => value],
            ["mapRegionConnectivity", "connectivity", value => Number(value)],
        ];
        for (const [id, property, convert] of regionControls) {
            document.getElementById(id)?.addEventListener("change", event => {
                this.mapEditing.regionSettings[property] =
                    convert(event.currentTarget.value);
                this.updateMapRegionControls();
            });
        }
        document.getElementById("mapRegionMatchBy")
            ?.addEventListener("change", event => {
                this.mapEditing.regionSettings.matchBy[
                    this.mapEditing.layer
                ] = event.currentTarget.value;
                this.updateMapRegionControls();
            });
        document.getElementById("mapRegionTolerance")
            ?.addEventListener("input", event => {
                const tolerance = this.clampUnitValue(
                    Number(event.currentTarget.value)
                );
                this.mapEditing.regionSettings.tolerance[
                    this.mapEditing.layer
                ] = tolerance;
                const $value = document.getElementById(
                    "mapRegionToleranceValue"
                );
                if ($value) $value.value = `${Math.round(tolerance * 100)}%`;
            });
        document.getElementById("mapRegionStopAtWalls")
            ?.addEventListener("change", event => {
                this.mapEditing.regionSettings.stopAtWalls =
                    event.currentTarget.checked;
            });
        for (const $scope of document.querySelectorAll(
            'input[name="map-selection-content-scope"]'
        )) {
            $scope.addEventListener("change", event => {
                if (! event.currentTarget.checked) return;
                this.mapSelectionContentsScope = event.currentTarget.value;
                this.updateMapSelectionContentsControls();
            });
        }
        const $brushShapeInputs =
            document.querySelectorAll(`input[name="map-brush-shape"]`);
        const $brushRadius = document.getElementById("mapBrushRadius");
        const $brushRadiusValue =
            document.getElementById("mapBrushRadiusValue");

        for (const $brushShapeInput of $brushShapeInputs) {
            $brushShapeInput.addEventListener("change", e => {
                if (! e.currentTarget.checked) {
                    return;
                }

                this.setMapBrushShape(e.currentTarget.value);
            });
        }

        $brushRadius.addEventListener("input", e => {
            const radius = Number.parseInt(e.currentTarget.value, 10);
            this.mapEditing.brushSettings.radius = radius;
            $brushRadiusValue.value = radius;
            this.refreshMapBrushPreview();
        });

        const $brushStrength = document.getElementById("mapBrushStrength");
        const $brushStrengthValue =
            document.getElementById("mapBrushStrengthValue");
        const $brushHardness = document.getElementById("mapBrushHardness");
        const $brushHardnessValue =
            document.getElementById("mapBrushHardnessValue");

        $brushStrength.addEventListener("input", e => {
            const strength = Number.parseFloat(e.currentTarget.value);
            this.mapEditing.brushSettings.strength = strength;
            $brushStrengthValue.value = strength.toFixed(2);
            this.refreshMapBrushPreview();
        });

        $brushHardness.addEventListener("input", e => {
            const hardness = Number.parseFloat(e.currentTarget.value);
            this.mapEditing.brushSettings.hardness = hardness;
            $brushHardnessValue.value = hardness.toFixed(2);
            this.refreshMapBrushPreview();
        });

        const $lightingColor = document.getElementById("lightingColor");
        const $lightingIntensity = document.getElementById("lightingIntensity");
        const $lightingIntensityValue =
            document.getElementById("lightingIntensityValue");

        $lightingColor.addEventListener("change", e => {
            this.mapEditing.lighting.color = e.currentTarget.value;
            this.setLightingBrushFromControls();
        });

        $lightingIntensity.addEventListener("input", e => {
            const intensity = Number.parseFloat(e.currentTarget.value);
            this.mapEditing.lighting.intensity = intensity;
            $lightingIntensityValue.value = intensity.toFixed(2);
        });

        $lightingIntensity.addEventListener("change", () => {
            this.setLightingBrushFromControls();
        });

        const $fogColor = document.getElementById("fogColor");
        const $fogDensity = document.getElementById("fogDensity");
        const $fogDensityValue = document.getElementById("fogDensityValue");

        $fogColor.addEventListener("change", e => {
            this.mapEditing.fog.color = e.currentTarget.value;
            this.setFogBrushFromControls();
        });

        $fogDensity.addEventListener("input", e => {
            const density = Number.parseFloat(e.currentTarget.value);
            this.mapEditing.fog.density = density;
            $fogDensityValue.value = density.toFixed(2);
        });

        $fogDensity.addEventListener("change", () => {
            this.setFogBrushFromControls();
        });

        // Keep native color pickers and copyable hex fields synchronized.
        for (const id of ["lightingColor", "fogColor", "particleColor"]) {
            const $picker = document.getElementById(id);
            const $hex = document.getElementById(`${id}Hex`);
            if (! $picker || ! $hex) {
                continue;
            }
            $picker.addEventListener("input", () => {
                $hex.value = $picker.value;
                $hex.setCustomValidity("");
            });
            const normalize = value => {
                const match = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(
                    value.trim()
                );
                if (! match) {
                    return null;
                }
                let digits = match[1].toLowerCase();
                if (digits.length === 3) {
                    digits = [...digits].map(digit => digit + digit).join("");
                }
                return `#${digits}`;
            };
            $hex.addEventListener("input", () => {
                const color = normalize($hex.value);
                $hex.setCustomValidity(color ? "" : "Use #RGB or #RRGGBB.");
                if (! color) {
                    return;
                }
                $picker.value = color;
                $picker.dispatchEvent(new Event("change", { bubbles: true }));
            });
            $hex.addEventListener("blur", () => {
                $hex.value = $picker.value;
                $hex.setCustomValidity("");
            });
        }

        const $directionDial = document.getElementById("particleDirectionDial");
        const $directionInput = document.getElementById(
            "particleHorizontalDirection"
        );
        if ($directionDial && $directionInput) {
            $directionDial.addEventListener("input", () => {
                $directionInput.value = $directionDial.value;
                $directionInput.dispatchEvent(new Event("input"));
            });
            $directionDial.addEventListener("change", () => {
                $directionInput.dispatchEvent(new Event("change"));
            });
        }
        const $particleColor = document.getElementById("particleColor");
        $particleColor.addEventListener("change", event => {
            this.mapEditing.particles.color = event.currentTarget.value;
            this.setParticleBrushFromControls();
        });
        const particleControls = [
            ["Density", "density", 2],
            ["Opacity", "opacity", 2],
            ["Size", "size", 1],
            ["VerticalSpeed", "verticalSpeed", 1],
            ["HorizontalDirection", "horizontalDirection", 0, "°"],
            ["HorizontalSpeed", "horizontalSpeed", 1],
            ["SwayAmplitude", "swayAmplitude", 2],
            ["SwayFrequency", "swayFrequency", 1],
        ];
        for (const [id, property, precision, suffix = ""] of
            particleControls) {
            const $input = document.getElementById(`particle${id}`);
            const $output = document.getElementById(`particle${id}Value`);
            $input.addEventListener("input", event => {
                const value = Number.parseFloat(event.currentTarget.value);
                if (! Number.isFinite(value)) {
                    return;
                }
                this.mapEditing.particles[property] = value;
                $output.value = `${value.toFixed(precision)}${suffix}`;
            });
            $input.addEventListener("change", () => {
                if (property === "horizontalDirection") {
                    const normalized = ((Math.round(
                        this.mapEditing.particles.horizontalDirection
                    ) % 360) + 360) % 360;
                    this.mapEditing.particles.horizontalDirection = normalized;
                    $input.value = normalized;
                    $output.value = `${normalized}°`;
                }
                this.setParticleBrushFromControls();
            });
            if (property === "horizontalDirection") {
                $input.addEventListener("input", () => {
                    const $dial = document.getElementById("particleDirectionDial");
                    if ($dial && Number.isFinite(Number($input.value))) {
                        $dial.value = $input.value;
                    }
                });
            }
        }

        this.synchronizeMapEditingControls();
    },

    getDefinitionsForCurrentType() {
        return this.getDefinitionsForType(this.getActiveDefinitionType());
    },

    getDefinitionById(id) {
        switch (this.getActiveDefinitionType()) {
            case "quest": return this.world.getQuestDefinition(id);
            case "spriteEffect":
                return this.world.getSpriteEffectDefinition(id);
            case "battlePresentation":
                return this.world.getBattlePresentationDefinition(id);
            case "move": return this.world.getMoveDefinition(id);
            case "statusEffect": return this.world.getStatusEffectDefinition(id);

            case "sprite":
                return this.spriteDrafts?.get(id) ?? this.world.getSpriteDefinition(id);

            case "portrait":
                return this.world.getPortraitDefinition(id);

            case "partyMember":
                return this.world.getPartyMemberDefinition(id);

            case "partyConfiguration":
                return this.world.getPartyConfigurationDefinition(id);

            case "item":
                return this.world.getItemDefinition(id);

            case "weapon":
                return this.world.getWeaponDefinition(id);

            case "armor":
                return this.world.getArmorDefinition(id);

            case "ring":
                return this.world.getRingDefinition(id);

            case "vocabularyQuality":
                return this.world.getPersuasionQualityDefinition(id);

            case "utterance":
                return this.world.getUtteranceDefinition(id);

            default:
                return this.world.getEntityDefinition(id);
        }
    },

    setDefinition(definition) {
        switch (this.getActiveDefinitionType()) {
            case "quest": return this.world.setQuestDefinition(definition);
            case "spriteEffect":
                return this.world.setSpriteEffectDefinition(definition);
            case "battlePresentation":
                return this.world.setBattlePresentationDefinition(definition);
            case "move": return this.world.setMoveDefinition(definition);
            case "statusEffect": return this.world.setStatusEffectDefinition(definition);

            case "sprite": {
                const normalized = this.getEditableSpriteDefinition(definition);
                return this.world.setSpriteDefinition(normalized);
            }

            case "portrait": {
                const normalized = this.getEditablePortraitDefinition(
                    definition
                );
                return this.world.setPortraitDefinition(normalized);
            }

            case "partyMember":
                return this.world.setPartyMemberDefinition(definition);

            case "partyConfiguration":
                return this.world.setPartyConfigurationDefinition(definition);

            case "item":
                return this.world.setItemDefinition(definition);

            case "weapon":
                return this.world.setWeaponDefinition(definition);

            case "armor":
                return this.world.setArmorDefinition(definition);

            case "ring":
                return this.world.setRingDefinition(definition);

            case "vocabularyQuality":
                return this.world.setPersuasionQualityDefinition(definition);

            case "utterance":
                return this.world.setUtteranceDefinition(definition);

            default:
                return this.world.setEntityDefinition(definition);
        }
    },

    renameDefinition(id, newId) {
        switch (this.getActiveDefinitionType()) {
            case "quest": return this.world.renameQuestDefinition(id, newId);
            case "spriteEffect":
                return this.world.renameSpriteEffectDefinition(id, newId);
            case "battlePresentation":
                return this.world.renameBattlePresentationDefinition(id, newId);
            case "move": return this.world.renameMoveDefinition(id, newId);
            case "statusEffect": return this.world.renameStatusEffectDefinition(id, newId);

            case "sprite": {
                if (! this.world.isDefinitionId(newId) ||
                    (id !== newId && this.getDefinitionsForType("sprite").some(sprite => sprite.id === newId))) return false;
                const draft = this.spriteDrafts?.get(id);
                if (this.world.getSpriteDefinition(id) && ! this.world.renameSpriteDefinition(id, newId)) return false;
                if (! draft && ! this.world.getSpriteDefinition(newId)) return false;
                if (draft) {
                    this.spriteDrafts.delete(id);
                    this.spriteDrafts.set(newId, { ...draft, id: newId });
                }
                return true;
            }

            case "portrait":
                return this.world.renamePortraitDefinition(id, newId);

            case "entity":
                return this.world.renameEntityDefinition(id, newId);

            case "partyMember":
                return this.world.renamePartyMemberDefinition(id, newId);

            case "partyConfiguration":
                return this.world.renamePartyConfigurationDefinition(id, newId);

            case "item":
                return this.world.renameItemDefinition(id, newId);

            case "weapon":
                return this.world.renameWeaponDefinition(id, newId);

            case "armor":
                return this.world.renameArmorDefinition(id, newId);

            case "ring":
                return this.world.renameRingDefinition(id, newId);

            case "vocabularyQuality":
                return this.world.renamePersuasionQualityDefinition(id, newId);

            case "utterance":
                return this.world.renameUtteranceDefinition(id, newId);

            default:
                return false;
        }
    },

    afterDefinitionIdRename(id, newId) {
        if (this.getActiveDefinitionType() === "entity") {
            if (this.mapEditing.entities.selectedDefinitionId === id) {
                this.mapEditing.entities.selectedDefinitionId = newId;
                this.setEntityBrushFromControls();
            }

            this.refreshEntityDefinitionConsumers();
            this.renderMap();
        }

        if (["entity", "move", "statusEffect", "partyMember", "partyConfiguration"].includes(
            this.getActiveDefinitionType()
        )) {
            this.updateMapEntityInspector();
        }
    },

    removeDefinition(id) {
        switch (this.getActiveDefinitionType()) {
            case "quest": return this.world.removeQuestDefinition(id);
            case "spriteEffect":
                return this.world.removeSpriteEffectDefinition(id);
            case "battlePresentation":
                return this.world.removeBattlePresentationDefinition(id);
            case "move": return this.world.removeMoveDefinition(id);
            case "statusEffect": return this.world.removeStatusEffectDefinition(id);

            case "sprite":
                if (this.world.getSpriteDefinition(id) && ! this.world.removeSpriteDefinition(id)) { window.alert(this.world.lastSpriteError); return false; }
                this.spriteDrafts?.delete(id);
                return true;

            case "portrait":
                return this.world.removePortraitDefinition(id);

            case "partyMember":
                return this.world.removePartyMemberDefinition(id);

            case "partyConfiguration":
                return this.world.removePartyConfigurationDefinition(id);

            case "item":
                return this.world.removeItemDefinition(id);

            case "weapon":
                return this.world.removeWeaponDefinition(id);

            case "armor":
                return this.world.removeArmorDefinition(id);

            case "ring":
                return this.world.removeRingDefinition(id);

            case "vocabularyQuality":
                return this.world.removePersuasionQualityDefinition(id);

            case "utterance":
                return this.world.removeUtteranceDefinition(id);

            default:
                return this.world.removeEntityDefinition(id);
        }
    },

    createPartyMemberBaseStatsDefaults() {
        return {
            level: 1,
            maxHp: 10,
            defense: 0,
            strength: 0,
            persuasion: 0,
            endurance: 0,
            speed: 0,
            luck: 0,
        };
    },

    createPartyMemberDefinitionDefaults(id, name) {
        return {
            id,
            name,
            battleSpriteId: null,
            portraitId: null,
            portrait: {
                name: "",
                tint: null,
                flipped: false,
            },
            voice: PartyMemberVoice.normalize(),
            baseStats: this.createPartyMemberBaseStatsDefaults(),
            scripts: ObjectScripts.create(),
        };
    },

    initializeNewWorldPlayerDefinition() {
        // Only the editor's empty-world template supplies a player.
        // Imported Worlds retain their own definitions and assignments.
        const alreadyConfigured =
            this.world.getPartyMemberDefinitions().length > 0 ||
            this.world.playerPartyMemberDefinitionId != null;
        if (alreadyConfigured) {
            return false;
        }

        const definition = this.createPartyMemberDefinitionDefaults(
            "player", "Player"
        );
        if (! this.world.setPartyMemberDefinition(definition)) {
            throw new Error("Could not initialize the starter player.");
        }
        this.world.playerPartyMemberDefinitionId = definition.id;
        return true;
    },

    createSpriteDefaults() {
        return {
            type: "billboard", directional: false,
            lods: [{ frames: { idle: [{ imageId: "" }] } }],
            worldWidth: 1, worldHeight: 1, depthOffset: 0,
            defaultAnimation: "idle",
            animations: { idle: {
                frameDurationMs: 100, loop: true,
            } },
        };
    },

    createPortraitDefaults() {
        return {
            imageId: null,
            frameCount: 1,
            frameDelayMs: [ 100 ],
            playbackMode: "repeat",
            nextAnimation: null,
        };
    },

    createInventoryDefinitionDefaults(id, name) {
        return {
            id,
            article: "",
            name,
            description: "",
            price: 0,
            weight: 0,
            usePolicy: {
                contexts: ["exploration"],
                actor: { role: "partyMember", living: true,
                    canUseItems: true },
                target: { kind: "none", allegiance: "sameParty",
                    allowSelf: true, living: true, wounded: false,
                    required: false },
                consumption: "onSuccess",
                effectMode: "scripted",
            },
        };
    },

    createEquipmentDefinitionDefaults(id, name) {
        return {
            ...this.createInventoryDefinitionDefaults(id, name),
            coreStatRequirements: {},
            coreStatModifiers: {},
            coreTraitModifiers: {},
        };
    },

    createDefinitionDefaults(id, name) {
        switch (this.getActiveDefinitionType()) {
            case "quest": return {
                id,
                title: name,
                description: "",
                initialProperties: {},
                scripts: {
                    start: "", update: "", complete: "", fail: "",
                },
            };
            case "spriteEffect": return {
                id, name, durationMs: 168, interpolation: "smooth",
                keyframes: [
                    { offset: 0, tintAmount: 1 },
                    { offset: 1, tintAmount: 0 },
                ],
            };
            case "battlePresentation": return {
                id, name, overlayId: null, impactEvent: null,
                hitEffectId: null, missEffectId: null, hitAnimation: null,
            };
            case "statusEffect": return StatusEffectDefinitions.normalize({ id, name });
            case "move": return { id, name, description: "", powerPoints: 10,
                speedModifier: 0, targetPolicy: "singleEnemy" };

            case "sprite":
                return {
                    id,
                    name,
                    ...this.createSpriteDefaults(),
                };

            case "portrait":
                return {
                    id,
                    name,
                    ...this.createPortraitDefaults(),
                };

            case "partyMember":
                return this.createPartyMemberDefinitionDefaults(id, name);

            case "partyConfiguration":
                return {
                    id,
                    name,
                    variants: [{
                        id: "variant_1",
                        name: "Default",
                        members: [],
                    }],
                };

            case "item":
                return this.createInventoryDefinitionDefaults(id, name);

            case "weapon":
                return {
                    ...this.createEquipmentDefinitionDefaults(id, name),
                    damage: {
                        base: 0,
                        randomMultiplier: 0,
                    },
                    maxRandomDamageBonus: 0,
                };

            case "armor":
            case "ring":
                return this.createEquipmentDefinitionDefaults(id, name);

            case "vocabularyQuality":
                return { id, description: "" };

            case "utterance":
                return { id, displayText: name, qualities: {} };

            default:
                return {
                    id,
                    name,
                    tags: [],
                    spriteId: null,
                    properties: {},
                    variables: {},
                    scripts: ObjectScripts.create(),
                };
        }
    },

    deleteSelectedDefinition() {
        const definition = this.getSelectedDefinition();
        if (! definition) {
            return false;
        }

        if (this.definitionEditing.type === "move" &&
            this.world.getMoveDefinitionReferences(definition.id).length) {
            window.alert("Cannot delete this Move while Learned Moves still reference it.");
            return false;
        }

        if (this.definitionEditing.type === "entity") {
            const isReferenced = this.world.maps.some(gameMap =>
                gameMap.entityPlacements?.some(placement =>
                    placement.definitionId === definition.id
                )
            );

            if (isReferenced) {
                window.alert(
                    `Cannot delete ${definition.name} because it is still ` +
                    `being used by a map`
                );
                return false;
            }
        }

        if (this.definitionEditing.type === "partyMember") {
            const isReferenced = this.world.getPartyConfigurationDefinitions()
                .some(configuration => configuration.variants.some(variant =>
                    variant.members.some(assignment =>
                        assignment.definitionId === definition.id))) ||
                this.world.maps.some(gameMap =>
                gameMap.entityPlacements?.some(placement =>
                    placement.party?.some(assignment =>
                        assignment.definitionId === definition.id
                    )
                )
            );

            if (isReferenced) {
                window.alert(
                    `Cannot delete ${definition.name} because it is still ` +
                    `assigned to a map entity`
                );
                return false;
            }
        }

        if (this.definitionEditing.type === "partyConfiguration") {
            const isReferenced = this.world.getEntityDefinitions().some(
                entity => entity.partyConfigurationId === definition.id);
            if (isReferenced) {
                window.alert(
                    `Cannot delete ${definition.name} because it is still ` +
                    `selected by a map entity definition`
                );
                return false;
            }
        }

        if (["battlePresentation", "spriteEffect"].includes(
            this.definitionEditing.type)) {
            const references = this.definitionEditing.type ===
                "battlePresentation"
                ? this.world.getBattlePresentationReferences(definition.id)
                : this.world.getSpriteEffectReferences(definition.id);
            if (references.length) {
                window.alert("Cannot delete this definition while it is " +
                    "referenced elsewhere. Update its dependents first.");
                return false;
            }
        }

        if (this.definitionEditing.type === "sprite") {
            const isReferenced =
                this.world.getEntityDefinitions().some(entity =>
                    entity.spriteId === definition.id ||
                    entity.spriteIds?.includes(definition.id)
                ) ||
                this.world.getPartyMemberDefinitions().some(partyMember =>
                    partyMember.battleSpriteId === definition.id
                ) || this.world.maps.some(gameMap =>
                    gameMap.entityPlacements.some(placement =>
                        placement.properties.spriteId === definition.id ||
                        placement.properties.spriteIds?.includes(definition.id)
                    )
                );

            if (isReferenced) {
                window.alert(
                    `Cannot delete ${definition.name} because it is still ` +
                    `selected by an entity or party member`
                );
                return false;
            }
        }

        if (this.definitionEditing.type === "portrait") {
            const isReferenced =
                this.world.getPartyMemberDefinitions().some(partyMember =>
                    partyMember.portraitId === definition.id ||
                    partyMember.portrait?.name === definition.id
                ) ||
                this.world.getPortraitDefinitions().some(portrait =>
                    portrait.id !== definition.id &&
                    portrait.nextAnimation === definition.id
                );

            if (isReferenced) {
                window.alert(
                    `Cannot delete ${definition.name} because it is still ` +
                    `selected by a party member or portrait transition`
                );
                return false;
            }
        }

        if (! window.confirm(
            `Delete ${this.getDefinitionDisplayName(definition)}?`
        )) {
            return false;
        }

        const definitions = this.getDefinitionsForCurrentType();
        const index = definitions.findIndex(e => e.id === definition.id);
        if (! this.removeDefinition(definition.id)) {
            return false;
        }

        const remainingDefinitions = this.getDefinitionsForCurrentType();
        const nextIndex = Math.min(index, remainingDefinitions.length - 1);
        const nextDefinition = remainingDefinitions[nextIndex] ?? null;

        this.definitionEditing.selectedIds[this.getActiveDefinitionType()] =
            nextDefinition?.id ?? null;

        if (this.getActiveDefinitionType() === "entity") {
            this.refreshEntityDefinitionConsumers();
        }

        this.updateDefinitionList();
        this.updateDefinitionEditor();

        return true;
    },

    getSelectedDefinitionId() {
        return this.definitionEditing.selectedIds[
            this.getActiveDefinitionType()
        ];
    },

    getSelectedDefinition() {
        const id = this.getSelectedDefinitionId();
        if (! id) {
            return null;
        }

        return this.getDefinitionById(id);
    },

    selectDefinition(id) {
        this.definitionEditing.selectedIds[this.getActiveDefinitionType()] = id;
        this.revealDefinition?.(id);
        this.updateDefinitionList();
        this.updateDefinitionEditor();
    },

    deselectDefinition() {
        this.definitionEditing.selectedIds[
            this.getActiveDefinitionType()
        ] = null;
    },

    updateDefinitionList() {
        this.syncCollectionState?.();
        this.updateImageDefinitionControls?.();
        if (["entity", "move", "statusEffect", "partyMember", "partyConfiguration"].includes(
            this.getActiveDefinitionType()
        )) {
            this.updateWorldControls();
        }
        const $list = document.getElementById("definitionList");
        const $search = document.getElementById("definitionSearch");
        if (! $list || ! $search) {
            return;
        }

        $search.setAttribute("aria-label", `Search ${this.getDefinitionTypePluralLabel()}`);
        $list.setAttribute("aria-label", this.getDefinitionTypePluralLabel());
        const search = $search.value.trim().toLowerCase();
        const selectedId = this.getSelectedDefinitionId();
        const $empty = document.querySelector(
            '[data-empty-for="definitionList"]'
        );
        if ($empty) {
            $empty.textContent = search
                ? `No ${this.getDefinitionTypePluralLabel()} match this filter.`
                : `No ${this.getDefinitionTypePluralLabel()} have been created.`;
        }

        const allDefinitions = this.getDefinitionsForCurrentType();
        const definitions = allDefinitions
            .filter(definition => {
                if (! search) {
                    return true;
                }

                const searchable = [
                    definition.id,
                    this.getDefinitionDisplayName(definition),
                    ...(definition.tags ?? []),
                ].join(" ").toLowerCase();

                return searchable.includes(search);
            })
            .sort((a, b) => this.getDefinitionDisplayName(a).localeCompare(
                this.getDefinitionDisplayName(b)
            ));

        $list.replaceChildren();
        const $entityList = document.getElementById("entityDefinitionList");
        const isEntityList = this.getActiveDefinitionType() === "entity";
        const entityListScrollTop = $entityList?.scrollTop ?? 0;
        if ($entityList) {
            $entityList.hidden = ! isEntityList;
            $entityList.replaceChildren();
        }
        $list.hidden = isEntityList && Boolean($entityList);
        $list.style.display = $list.hidden ? "none" : "";

        for (const definition of definitions) {
            const $option = document.createElement("option");
            $option.value = definition.id;
            $option.textContent = this.getActiveDefinitionType() ===
                "vocabularyQuality"
                ? definition.id
                : `${this.getDefinitionDisplayName(definition)} ` +
                    `(${definition.id})`;
            if (this.getActiveDefinitionType() === "sprite") {
                const errors = this.world.getSpriteDefinitionErrors(definition);
                $option.textContent += ` · ${definition.type}${definition.directional ? " / 8 views" : ""} · ${definition.lods?.length ?? 0} image(s)${errors.length ? " · Needs attention" : ""}`;
                $option.title = errors.join("\n");
            }
            $option.selected = definition.id === selectedId;
            $list.appendChild($option);
            if (isEntityList && $entityList) {
                const $row = document.createElement("div");
                $row.className = "entity-definition-list-option";
                $row.setAttribute("role", "option");
                $row.dataset.definitionId = definition.id;
                $row.id = `entity-definition-option-${definition.id}`;
                $row.setAttribute("aria-selected", String($option.selected));
                const $name = document.createElement("span");
                $name.className = "entity-definition-list-name";
                $name.textContent = $option.textContent;
                $row.append(this.createEntityMinimapGlyph(definition), $name);
                $entityList.appendChild($row);
                if ($option.selected) {
                    $entityList.setAttribute("aria-activedescendant", $row.id);
                }
            }
        }

        if (isEntityList && $entityList) {
            $entityList.scrollTop = entityListScrollTop;
        }
        if (isEntityList && $entityList && ! definitions.some(
            definition => definition.id === selectedId)) {
            $entityList.removeAttribute("aria-activedescendant");
        }

        if (selectedId && ! allDefinitions.some(e => e.id === selectedId)) {
            if (! (this.getActiveDefinitionType() === "sprite" && this.spriteDrafts?.has(selectedId))) {
                this.deselectDefinition();
                this.updateDefinitionEditor();
            }
        }

        this.renderSpriteCollection?.();
        const disabled = ! Boolean(this.getSelectedDefinition());
        const $duplicate = document.getElementById("duplicateDefinition");
        const $delete = document.getElementById("deleteDefinition");
        const $new = document.getElementById("newDefinition");
        if ($duplicate) {
            $duplicate.disabled = disabled || (this.getActiveDefinitionType() === "sprite" && this.spriteDrafts?.size > 0);
            $duplicate.title = "Duplicate a committed definition; Sprite copies reuse Image references.";
        }
        if ($delete) {
            $delete.disabled = disabled;
        }
        if ($new) {
            $new.textContent = this.isImageDefinitionType?.(this.getActiveDefinitionType()) ? "Import files…" : `New ${this.getDefinitionTypeLabel()}`;
            $new.ariaLabel = $new.textContent;
        }
    },

    updateMapSelectionControls() {
        this.updateFacetScriptEditors?.();
        this.updateMapMusicControls?.();
        const $region = document.getElementById("regionSelect");
        const $map = document.getElementById("mapSelect");
        if (! $region || ! $map) {
            return;
        }

        $region.value = this.currentRegionId ?? "";

        const maps = this.currentRegionId
            ? this.world.getMapsForRegion(this.currentRegionId)
            : [];

        $map.replaceChildren();

        const hasMap = Boolean(this.getCurrentMap());
        const $move = document.getElementById("moveMap");
        const $rename = document.getElementById("renameMap");
        const $delete = document.getElementById("deleteMap");

        if ($move) {
            const gameMap = this.getCurrentMap();
            const hasOtherRegion =
                gameMap &&
                this.world.regions.some(e => e.id !== gameMap.regionId);

            $move.disabled = ! gameMap || ! hasOtherRegion;
            $move.title = gameMap && ! hasOtherRegion
                ? "Create another region first"
                : "";
        }

        if ($rename) {
            $rename.disabled = ! hasMap;
        }

        if ($delete) {
            $delete.disabled = ! hasMap;
        }

        if (maps.length === 0) {
            const $option = document.createElement("option");
            $option.value = "";
            $option.textContent = "No maps";
            $option.selected = true;

            $map.appendChild($option);
            $map.disabled = true;
            this.updateMapSidebarWorkspace();
            return;
        }

        $map.disabled = false;

        for (const gameMap of maps) {
            const $option = document.createElement("option");
            $option.value = gameMap.id;
            $option.textContent = gameMap.name;
            $option.selected = gameMap.id === this.currentMapId;
            $map.appendChild($option);
        }
        this.updateMapSidebarWorkspace();
    },

    updateMapEditSectionVisibility() {
        for (const $section of document.querySelectorAll(
            ".map-edit-chunk"
        )) {
            const key = $section.dataset.mapEditSection;
            if (key === "layer" || key === "tool") {
                $section.hidden = false;
                continue;
            }
            if (key === "brush") {
                const controls = $section.querySelectorAll(
                    "[data-map-brush-controls]"
                );
                $section.hidden = ! Array.from(controls).some(
                    $control => ! $control.hidden
                );
                continue;
            }
            if (key === "region") {
                const $region = $section.querySelector(
                    "[data-map-region-controls]"
                );
                $section.hidden = ! $region || $region.hidden;
                continue;
            }
            const $layer = $section.querySelector(
                "[data-map-layer-controls]"
            );
            $section.hidden = ! $layer || $layer.hidden;
        }
    },

    updateMapBrushControls() {
        const $controls =
            document.querySelectorAll("[data-map-brush-controls]");
        const usesPaintingTool =
            this.mapEditing.layer !== "waypoints" &&
            ["brush", "eraser"].includes(this.mapEditing.tool);
        const usesBrushFootprint = usesPaintingTool && ! (
            this.mapEditing.layer === "entities" &&
            this.mapEditing.tool === "brush"
        );
        const usesLightingFogControls =
            usesPaintingTool &&
            (this.mapEditing.layer === "lighting" ||
                this.mapEditing.layer === "fog" ||
                this.mapEditing.layer === "particles");

        for (const $control of $controls) {
            const isLightingFogControl =
                $control.hasAttribute("data-map-lighting-fog-brush-controls");
            const controlIsVisible = isLightingFogControl
                ? usesLightingFogControls
                : usesBrushFootprint;
            $control.hidden = ! controlIsVisible;

            const $inputs = $control.querySelectorAll("input");

            for (const $input of $inputs) {
                $input.disabled = ! controlIsVisible;
            }
        }
        this.updateMapRegionControls();
        this.updateMapEditSectionVisibility();
    },

    updateMapRegionControls() {
        const usesRegionTool = ["bucket", "wand"]
            .includes(this.mapEditing.tool);
        const fillsSelection = this.isPaintBucketFillingSelection();
        const settings = this.mapEditing.regionSettings;
        const terrainBucket = this.mapEditing.layer === "terrain" &&
            this.mapEditing.tool === "bucket";
        const selectedBoundary = terrainBucket &&
            settings.terrainBoundary === "selected-textures";
        const $boundary = document.querySelector("[data-terrain-bucket-boundary]");
        if ($boundary) $boundary.hidden = ! terrainBucket;
        const $controls = document.querySelector("[data-map-region-controls]");
        if ($controls) {
            $controls.hidden = ! usesRegionTool;
            for (const $input of $controls.querySelectorAll("input, select")) {
                $input.disabled = ! usesRegionTool || fillsSelection;
            }
        }
        const values = {
            mapRegionMode: selectedBoundary ? "contiguous" : settings.mode,
            terrainBucketBoundary: settings.terrainBoundary,
            mapRegionConnectivity: String(settings.connectivity),
        };
        for (const [id, value] of Object.entries(values)) {
            const $control = document.getElementById(id);
            if ($control) $control.value = value;
        }
        const $matchBy = document.getElementById("mapRegionMatchBy");
        const matchChoices = {
            terrain: [["surface", "Surface / type"], ["texture", "Texture"],
                ["exact", "Exact properties"]],
            lighting: [["color", "Color (RGB)"],
                ["brightness", "Brightness"], ["both", "Color + brightness"],
                ["exact", "Exact properties"]],
            fog: [["density", "Density"], ["color", "Color"],
                ["both", "Density + color"], ["exact", "Exact properties"]],
            particles: [["density", "Density"], ["color", "Color"],
                ["both", "Density + color"], ["exact", "Exact properties"]],
        };
        if ($matchBy) {
            const choices = matchChoices[this.mapEditing.layer] ?? [];
            $matchBy.replaceChildren(...choices.map(([value, label]) =>
                new Option(label, value)));
            $matchBy.value = settings.matchBy[this.mapEditing.layer] ?? "both";
            $matchBy.disabled = ! usesRegionTool || fillsSelection || selectedBoundary;
        }
        const $mode = document.getElementById("mapRegionMode");
        if ($mode) $mode.disabled = ! usesRegionTool || fillsSelection || selectedBoundary;
        const tolerance = settings.tolerance[this.mapEditing.layer] ?? 0;
        const $tolerance = document.getElementById("mapRegionTolerance");
        const $toleranceValue = document.getElementById(
            "mapRegionToleranceValue"
        );
        const toleranceApplies = this.mapEditing.layer !== "terrain" &&
            settings.matchBy[this.mapEditing.layer] !== "exact";
        const $toleranceControl = document.querySelector(
            "[data-map-region-tolerance]"
        );
        if ($toleranceControl) $toleranceControl.hidden = ! toleranceApplies;
        if ($tolerance) {
            $tolerance.value = String(tolerance);
            $tolerance.disabled = ! usesRegionTool || fillsSelection ||
                ! toleranceApplies;
        }
        if ($toleranceValue) {
            $toleranceValue.value = `${Math.round(tolerance * 100)}%`;
        }
        const $stop = document.getElementById("mapRegionStopAtWalls");
        if ($stop) $stop.checked = settings.stopAtWalls;
        const $walls = document.querySelector("[data-map-region-walls]");
        if ($walls) $walls.hidden = this.mapEditing.layer !== "terrain";
        const $connectivity = document.getElementById(
            "mapRegionConnectivity"
        );
        if ($connectivity) {
            $connectivity.disabled = ! usesRegionTool || fillsSelection ||
                (! selectedBoundary && settings.mode === "global");
        }
        for (const $input of document.querySelectorAll('input[name="map-edit-tool"]')) {
            const supported = this.isMapToolSupportedForLayer(
                this.mapEditing.layer, $input.value);
            $input.disabled = ! supported;
            $input.closest(".editor-choice").hidden = ! supported;
        }
        this.updateMapRegionSelectionStatus({ refreshRegionControls: false });
        this.updateMapRegionHelp();
        this.updateMapEditSectionVisibility();
    },

    isPaintBucketFillingSelection(gameMap = this.getCurrentMap()) {
        return this.mapEditing.layer !== "entities" &&
            this.mapEditing.tool === "bucket" &&
            this.hasMapRegionDeleteTarget(gameMap);
    },

    updateMapRegionHelp() {
        const $help = document.getElementById("mapRegionHelp");
        const $stop = document.getElementById("mapRegionStopAtWalls");
        const gameMap = this.getCurrentMap();
        const cell = gameMap?.inBounds(this.mapSelection.x, this.mapSelection.y)
            ? gameMap.getCell(this.mapSelection.x, this.mapSelection.y) : null;
        const horizontalTerrain = this.mapEditing.layer === "terrain" &&
            ["floor", "ceiling"].includes(this.getTerrainEditingTarget());
        const wallStarted = horizontalTerrain &&
            cell?.isWall;
        const fillsSelection = this.isPaintBucketFillingSelection(gameMap);
        const selectedBoundary = this.mapEditing.layer === "terrain" &&
            this.mapEditing.tool === "bucket" &&
            this.mapEditing.regionSettings.terrainBoundary === "selected-textures";
        if ($help) {
            $help.textContent = fillsSelection
                ? `Fill Selection: all ${this.mapRegionSelection.count} ` +
                    `selected cell${this.mapRegionSelection.count === 1
                        ? "" : "s"} will be affected. Right-click to erase ` +
                    "or reset the selection."
                : selectedBoundary
                    ? "Fill connected cells until any selected texture. Open " +
                        "outlines can reach the map edge. Mode and Match by do not apply."
                : wallStarted
                    ? "Started on a wall: matches wall cells regardless of " +
                        "hidden floor or ceiling textures."
                    : "Click once to match a region. Right-click Paint " +
                        "Bucket to erase or reset it.";
        }
        if ($stop) {
            $stop.disabled = $stop.closest("[data-map-region-controls]")
                ?.hidden || fillsSelection || ! horizontalTerrain ||
                wallStarted;
            $stop.title = fillsSelection
                ? "Matching options do not apply while filling a selection."
                : wallStarted
                ? "Wall-started floor and ceiling matches always use walls."
                : "Keep open floor and ceiling matches from crossing walls.";
        }
    },

    supportedMapToolsByLayer: {
        terrain: ["select", "brush", "eraser", "eyedropper", "bucket", "wand"],
        lighting: ["select", "brush", "eraser", "eyedropper", "bucket", "wand"],
        fog: ["select", "brush", "eraser", "eyedropper", "bucket", "wand"],
        particles: ["select", "brush", "eraser", "eyedropper", "bucket", "wand"],
        entities: ["select", "brush", "eraser"],
        waypoints: ["select", "brush", "eraser"],
    },

    isMapToolSupportedForLayer(layer, tool) {
        return this.supportedMapToolsByLayer[layer]?.includes(tool) ?? false;
    },

    setMapEditingTool(tool) {
        if (tool === "paint") tool = "brush";
        if (! this.isMapToolSupportedForLayer(this.mapEditing.layer, tool)) {
            this.setRadioControlValue("map-edit-tool", this.mapEditing.tool);
            return false;
        }

        this.closeMapSelectionContextMenu?.();
        if (this.mapSelectionGesture) {
            this.mapSelectionGesture.cancelled = true;
        }
        if (this.mapTransformPreview && this.mapEditing.tool !== tool) {
            this.cancelMapSelectionTransform({ announce: false });
        }

        this.clearHeldMapActions();
        this.mapPreviewOperation = null;

        this.mapEditing.tool = tool;

        this.setRadioControlValue("map-edit-tool", this.mapEditing.tool);
        this.updateMapEditingLayerControls();
        this.updateMapBrushControls();
        this.updateSurfaceEditingControls();
        this.activateMapEditingLayerBrush();
        this.updateMapEntityInspector();
        this.refreshMapBrushPreview();
    },

    setLightingBrushFromControls() {
        const lightingState = this.mapEditing.lighting;
        const color = this.hexColorToRgb(lightingState.color);
        if (! color) {
            return;
        }

        const intensity = this.clampUnitValue(lightingState.intensity);

        this.setPrimaryMapBrush({
            layer: "lighting",
            value: {
                ambientLight: {
                    r: color.r * intensity,
                    g: color.g * intensity,
                    b: color.b * intensity,
                },
            },
        });
    },

    clampUnitValue(value) {
        return Math.min(1, Math.max(0, value));
    },

    hexColorToRgb(hexColor) {
        const match = /^#([0-9a-f]{6})$/i.exec(hexColor);
        if (! match) {
            return null;
        }

        const value = match[1];

        return {
            r: Number.parseInt(value.slice(0, 2), 16) / 255,
            g: Number.parseInt(value.slice(2, 4), 16) / 255,
            b: Number.parseInt(value.slice(4, 6), 16) / 255,
        };
    },

    setFogBrushFromControls() {
        const fogState = this.mapEditing.fog;
        const color = this.hexColorToRgb(fogState.color);
        if (! color) {
            return;
        }


        this.setPrimaryMapBrush({
            layer: "fog",
            value: {
                fogColor: color,
                fogDensity: this.clampUnitValue(fogState.density),
            },
        });
    },

    setParticleBrushFromControls() {
        const state = this.mapEditing.particles;
        const color = this.hexColorToRgb(state.color);
        if (! color) return;
        const horizontalVelocity = this.getAtmosphericParticleVelocity(
            state.horizontalDirection,
            state.horizontalSpeed
        );
        const atmosphericParticles = MapCell.normalizeAtmosphericParticles({
            density: state.density,
            color,
            opacity: state.opacity,
            size: state.size,
            verticalSpeed: state.verticalSpeed,
            horizontalVelocity,
            sway: {
                amplitude: state.swayAmplitude,
                frequency: state.swayFrequency,
            },
        });
        this.setPrimaryMapBrush({
            layer: "particles",
            value: { atmosphericParticles },
        });
    },

    getAtmosphericParticleVelocity(direction, speed) {
        const radians = Number(direction) * Math.PI / 180;
        const magnitude = Number(speed);
        return {
            x: Math.sin(radians) * magnitude,
            y: -Math.cos(radians) * magnitude,
        };
    },

    getAtmosphericParticleDirection(velocity, fallbackDirection = 0) {
        const speed = Math.hypot(velocity.x, velocity.y);
        if (speed <= Number.EPSILON) {
            return fallbackDirection;
        }
        return (Math.atan2(velocity.x, -velocity.y) * 180 / Math.PI + 360) %
            360;
    },

    isEntityBrushEditing() {
        return this.mapEditing.layer === "entities" &&
            this.mapEditing.tool === "brush";
    },

    getMapEntityInspectorMap() {
        return this.isEntityBrushEditing()
            ? this.entityBrushDraftMap ?? null
            : this.getCurrentMap();
    },

    getMapEntityInspectorPlacementId() {
        return this.isEntityBrushEditing()
            ? "brush_draft" : this.mapSelection.entityPlacementId;
    },

    getNextEntityPlacementId(gameMap, baseId) {
        if (! baseId || ! gameMap) {
            return baseId ?? "";
        }
        if (! gameMap.getEntityPlacement(baseId)) {
            return baseId;
        }
        let suffix = 2;
        while (gameMap.getEntityPlacement(`${baseId}-${suffix}`)) {
            suffix++;
        }
        return `${baseId}-${suffix}`;
    },

    syncEntityBrushPlacement() {
        const placement = this.entityBrushDraftMap
            ?.getEntityPlacement("brush_draft");
        if (! placement) {
            return;
        }
        const template = structuredClone(placement);
        delete template.x;
        delete template.y;
        delete template.id;
        if (this.mapEditing.entities.preferredId) {
            template.id = this.mapEditing.entities.preferredId;
        }
        this.setPrimaryMapBrush({
            layer: "entities",
            value: { placement: template },
        });
    },

    setEntityBrushFromControls() {
        const state = this.mapEditing.entities;
        const definitionId = state.selectedDefinitionId;
        if (! definitionId) {
            this.entityBrushDraftMap = null;
            this.mapEditing.brushes.primary = null;
            this.hideMapEntityInspector();
            this.refreshMapBrushPreview();
            return;
        }
        let draft = this.entityBrushDraftMap?.getEntityPlacement(
            "brush_draft");
        if (! draft || draft.definitionId !== definitionId) {
            this.entityBrushDraftMap = new GameMap(5, 5, {
                id: "editor-brush-draft",
            });
            draft = this.entityBrushDraftMap.addEntityPlacement(
                definitionId, 2, 2, { id: "brush_draft" }
            );
            state.preferredId = "";
            state.idBase = "";
        }
        this.entityBrushDraftMap.updateEntityPlacement(draft.id, {
            partyConfigurationId: state.partyConfigurationId,
            partyVariantId: state.partyVariantId,
        });
        this.syncEntityBrushPlacement();
        if (this.isEntityBrushEditing()) {
            this.updateMapEntityInspector();
        }
    },

    updateSurfaceEditingControls() {
        const surfaceState = this.mapEditing.terrain;
        const target = this.getTerrainEditingTarget();
        const $wallFaceControls =
            document.querySelector("[data-wall-face-controls]");
        const $textureInput =
            document.getElementById("surfaceTextureId");
        if ($wallFaceControls) {
            $wallFaceControls.hidden = target !== "wall" ||
                ! ["brush", "eyedropper", "bucket", "wand"]
                    .includes(this.mapEditing.tool);
        }

        if ($textureInput) {
            const textureId = surfaceState.textureIds[target];
            $textureInput.value = textureId ?? "";
        }

        this.updateSurfaceTransformControls();

        const $map = document.getElementById("map");
        if ($map) {
            $map.dataset.surfaceTarget = target;
            $map.dataset.wallFace = surfaceState.wallFace;
        }

    },

    getTerrainEditingTarget() {
        return this.mapEditing.terrain.target;
    },

    setTerrainRotationFromToggle(value) {
        if (! ["west", "east", "south", "random"].includes(value) ||
            this.mapEditing.layer !== "terrain") {
            return false;
        }
        const target = this.getTerrainEditingTarget();
        const surfaceState = this.mapEditing.terrain;
        const transform = surfaceState.transforms[target];
        const randomization = surfaceState.randomization[target];
        const current = target === "wall"
            ? { 90: "east", 180: "south", 270: "west" }[
                transform.rotation] ?? "north"
            : transform.direction;
        const active = value === "random"
            ? randomization.rotation
            : ! randomization.rotation && current === value;

        randomization.rotation = ! active && value === "random";
        if (value !== "random" || active) {
            const next = active ? "north" : value;
            if (target === "wall") {
                transform.rotation = {
                    north: 0, east: 90, south: 180, west: 270,
                }[next];
            } else {
                transform.direction = next;
            }
        }
        this.updateSurfaceTransformControls();
        this.setTerrainBrushFromControls();
        return true;
    },

    updateSurfaceTransformControls() {
        const surfaceState = this.mapEditing.terrain;
        const target = this.getTerrainEditingTarget();
        const transform = surfaceState.transforms[target];
        const randomization = surfaceState.randomization[target];
        const disabled = this.mapEditing.layer !== "terrain";
        const $rotation = document.getElementById("surfaceRotation");
        const $rotationLabel = document.getElementById("surfaceRotationLabel");
        const $flipHorizontal =
            document.getElementById("surfaceFlipHorizontal");
        const $flipVertical =
            document.getElementById("surfaceFlipVertical");

        if ($rotation && $rotationLabel) {
            const wallIsSelected = target === "wall";
            const choices = wallIsSelected
                ? [["0", "0°"], ["90", "90°"], ["180", "180°"],
                    ["270", "270°"]]
                : [["north", "North"], ["east", "East"],
                    ["south", "South"], ["west", "West"]];

            $rotation.replaceChildren(...choices.map(([value, label]) => {
                const $option = document.createElement("option");
                $option.value = value;
                $option.textContent = label;
                return $option;
            }));
            $rotationLabel.textContent = "Rotation";
            $rotation.value = wallIsSelected
                ? String(transform.rotation)
                : transform.direction;
            $rotation.disabled = disabled || randomization.rotation;
        }

        const activeDirection = target === "wall"
            ? { 90: "east", 180: "south", 270: "west" }[
                transform.rotation] ?? "north"
            : transform.direction;
        for (const $button of document.querySelectorAll(
            "[data-surface-rotation]"
        )) {
            const value = $button.dataset.surfaceRotation;
            const active = value === "random"
                ? randomization.rotation
                : ! randomization.rotation && activeDirection === value;
            $button.setAttribute("aria-pressed", String(active));
            $button.disabled = disabled;
        }

        if ($flipHorizontal) {
            $flipHorizontal.checked = transform.flipHorizontal;
            $flipHorizontal.disabled = disabled || randomization.flips;
        }

        if ($flipVertical) {
            $flipVertical.checked = transform.flipVertical;
            $flipVertical.disabled = disabled || randomization.flips;
        }

        for (const [id, property] of [
            ["surfaceRandomizeRotation", "rotation"],
            ["surfaceRandomizeFlips", "flips"],
        ]) {
            const $input = document.getElementById(id);
            if ($input) {
                $input.checked = randomization[property];
                $input.disabled = disabled;
            }
        }
    },

    setTerrainBrushFromControls() {
        const surfaceState = this.mapEditing.terrain;
        const target = this.getTerrainEditingTarget();
        const textureId = surfaceState.textureIds[target];
        const transform = surfaceState.transforms[target];

        const value = {
            target,
            textureId,
            selectedTextureIds: [...this.getTerrainTexturePalette(target)],
            transform: { ...transform },
            randomizeRotation: surfaceState.randomization[target].rotation,
            randomizeFlips: surfaceState.randomization[target].flips,
            floorTextureId: surfaceState.textureIds.floor,
        };

        if (target === "wall") {
            value.wallFace = surfaceState.wallFace;
        }

        this.setPrimaryMapBrush({ layer: "terrain", value });
    },

    setSurfaceBrushFromControls() {
        this.setTerrainBrushFromControls();
    },

    setMapEditingLayer(layer) {
        if (! this.supportedMapToolsByLayer[layer]) return false;
        if (layer === "entities" &&
            ! this.world.getEntityDefinitions().length) {
            this.setRadioControlValue("map-edit-layer", this.mapEditing.layer);
            return false;
        }
        this.closeMapSelectionContextMenu?.();
        if (this.mapSelectionGesture) {
            this.mapSelectionGesture.cancelled = true;
        }
        if (this.mapEditing.layer === layer) {
            return;
        }
        if (this.mapTransformPreview) {
            this.cancelMapSelectionTransform({ announce: false });
        }

        this.clearHeldMapActions();
        this.mapPreviewOperation = null;
        this.mapEditing.layer = layer;
        if (layer === "waypoints" ||
            ! this.isMapToolSupportedForLayer(layer, this.mapEditing.tool)) {
            this.mapEditing.tool = "select";
            this.setRadioControlValue("map-edit-tool", "select");
        }
        this.setRadioControlValue("map-edit-layer", layer);

        this.updateMapEditingLayerControls();
        this.activateMapEditingLayerBrush();
        this.updateSurfaceTransformControls();
        this.updateMapBrushControls();
        this.updateMapSelectionContentsControls();
        this.updateMapRegionSelectionStatus({
            refreshRegionControls: false,
            skipContentsControls: true,
        });
        this.renderMap();
        this.updateMapEntityInspector();
        this.updateMapTransformPreview(null, { force: true });
        this.refreshMapBrushPreview();
    },

    updateMapEntityLayerAvailability() {
        if (typeof document === "undefined" ||
            typeof document.querySelector !== "function" || ! this.world) {
            return;
        }
        const $input = document.querySelector(
            'input[name="map-edit-layer"][value="entities"]'
        );
        if (! $input) {
            return;
        }
        const available = this.world.getEntityDefinitions().length > 0;
        const $label = $input.closest("label");
        $input.disabled = ! available;
        if ($label) {
            // We use the custom tooltip exclusively, rather than showing
            // a duplicate native browser title for disabled layers.
            $label.removeAttribute("title");
            $label.setAttribute("aria-disabled", String(! available));
            const tooltip = this.mapShortcutDefinitions.layers.entities;
            $label.dataset.tooltiphtml = available
                ? this.getMapEditingTooltipHtml(tooltip)
                : this.getMapEditingTooltipHtml({
                    ...tooltip,
                    description: "Create a Map Entity definition first.",
                    notice: true,
                });
            if (typeof Tooltip !== "undefined") {
                Tooltip.refresh($label);
            }
        }
    },

    updateMapEditingLayerControls() {
        const $selectionDetails = document.getElementById("mapSelectionDetails");
        if ($selectionDetails) {
            $selectionDetails.hidden = ! (
                this.mapEditing.tool === "select" ||
                this.isEntityBrushEditing()
            ) || this.mapEditing.layer === "waypoints";
            const $heading = $selectionDetails.querySelector(
                ".selection-heading");
            if ($heading) {
                $heading.textContent = this.isEntityBrushEditing()
                    ? "Brush Template" : "Selection";
            }
        }
        this.updateSpatialResourceVisibility?.();
        this.validateSurfaceTexturePickerContext?.();
        this.updateMapEntityLayerAvailability();
        const $layerControls =
            document.querySelectorAll("[data-map-layer-controls]");

        for (const $controls of $layerControls) {
            const isActiveLayer =
                $controls.dataset.mapLayerControls === this.mapEditing.layer;
            const isBrushOnly =
                $controls.hasAttribute("data-map-brush-only-layer-controls");
            const isTerrainSelection =
                isActiveLayer && this.mapEditing.layer === "terrain" &&
                this.mapEditing.tool === "select";
            const isVisible =
                isActiveLayer && ! isTerrainSelection &&
                (! isBrushOnly || ["brush", "bucket"].includes(
                    this.mapEditing.tool));

            $controls.hidden = ! isVisible;

            for (const $input of $controls.querySelectorAll("input, select")) {
                $input.disabled = ! isVisible;
            }
        }

        const $map = document.getElementById("map");
        if ($map) {
            $map.dataset.editingLayer = this.mapEditing.layer;
        }
        this.updateMapEditSectionVisibility();
    },

    activateMapEditingLayerBrush() {
        switch (this.mapEditing.layer) {
            case "terrain":
                this.setTerrainBrushFromControls();
                break;

            case "lighting":
                this.setLightingBrushFromControls();
                break;

            case "fog":
                this.setFogBrushFromControls();
                break;

            case "particles":
                this.setParticleBrushFromControls();
                break;

            case "entities":
                this.setEntityBrushFromControls();
                break;
        }
    },

    setRadioControlValue(name, value) {
        const $inputs = document.querySelectorAll(`input[name="${name}"]`);

        for (const $input of $inputs) {
            $input.checked = $input.value === String(value);
        }
    },

    synchronizeMapEditingControls() {
        const editingState = this.mapEditing;
        if (editingState.tool === "paint") editingState.tool = "brush";
        if (! this.isMapToolSupportedForLayer(editingState.layer, editingState.tool)) {
            editingState.tool = "select";
        }
        const brushSettings = editingState.brushSettings;

        this.setRadioControlValue("map-edit-layer", editingState.layer);
        this.setRadioControlValue("map-edit-tool", editingState.tool);
        this.setRadioControlValue("map-brush-shape", brushSettings.shape);
        this.setRadioControlValue("surface-target", editingState.terrain.target);
        this.setRadioControlValue("wall-face", editingState.terrain.wallFace);

        const $radius = document.getElementById("mapBrushRadius");
        const $radiusValue = document.getElementById("mapBrushRadiusValue");
        const $strength = document.getElementById("mapBrushStrength");
        const $strengthValue = document.getElementById("mapBrushStrengthValue");
        const $hardness = document.getElementById("mapBrushHardness");
        const $hardnessValue = document.getElementById("mapBrushHardnessValue");

        if ($radius) {
            $radius.value = brushSettings.radius;
        }

        if ($radiusValue) {
            $radiusValue.value = brushSettings.radius;
        }

        if ($strength) {
            $strength.value = brushSettings.strength;
        }

        if ($strengthValue) {
            $strengthValue.value = brushSettings.strength.toFixed(2);
        }

        if ($hardness) {
            $hardness.value = brushSettings.hardness;
        }

        if ($hardnessValue) {
            $hardnessValue.value = brushSettings.hardness.toFixed(2);
        }

        this.updateMapEditingLayerControls();
        this.updateSurfaceEditingControls();
        this.updateLightingEditingControls();
        this.updateFogEditingControls();
        this.updateParticleEditingControls();
        this.updateMapBrushControls();
        this.renderEntityDefinitionPalette();
    },

    escapeTooltipHtml(value) {
        return String(value).replace(/[&<>"']/g, character => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;",
            "\"": "&quot;", "'": "&#39;",
        })[character]);
    },

    getMapEditingTooltipHtml(definition) {
        const escape = value => this.escapeTooltipHtml(value);
        const icon = definition.icon
            ? `<span class="${escape(definition.icon)} tool icon" ` +
                `aria-hidden="true"></span>`
            : "";
        const description = escape(definition.description);
        const detail = definition.notice
            ? `<span class="editor-map-tooltip-notice">` +
                `<span class="editor-map-tooltip-info-icon" ` +
                `aria-hidden="true">ⓘ</span>` +
                `<span>${description}</span></span>`
            : `<span>${description}</span>`;
        return `<div class="editor-map-tooltip">` +
            `<span class="editor-map-tooltip-heading">${icon}` +
            `<strong>${escape(definition.name)}</strong>` +
            (definition.shortcut
                ? `<kbd>${escape(definition.shortcut)}</kbd>` : "") +
            `</span>${detail}</div>`;
    },

    initializeMapEditingTooltips() {
        if (typeof Tooltip === "undefined") {
            return;
        }
        Tooltip.groupSettings = {
            ...Tooltip.groupSettings,
            mapEditingTools: {
                delayMs: 500, position: "bottom",
                hideAfterInteraction: true,
            },
            mapEditingLayers: {
                delayMs: 500, position: "bottom",
                hideAfterInteraction: true,
            },
            mapBrushControls: { delayMs: 500, position: "left" },
            mapBrushShapes: {
                delayMs: 500, position: "left",
                hideAfterInteraction: true,
            },
        };

        const initializeChoices = (name, definitions, groupId) => {
            for (const [value, definition] of Object.entries(definitions)) {
                const $input = document.querySelector(
                    `input[name="${name}"][value="${value}"]`
                );
                const $trigger = $input?.closest("label");
                if (! $input || ! $trigger) {
                    continue;
                }
                $input.setAttribute("aria-label",
                    definition.shortcut
                        ? `${definition.name} (${definition.shortcut})`
                        : definition.name);
                if (definition.shortcut) {
                    $input.setAttribute("aria-keyshortcuts", definition.shortcut);
                }
                $trigger.dataset.tooltipgroupid = groupId;
                $trigger.dataset.tooltiphtml =
                    this.getMapEditingTooltipHtml(definition);
                Tooltip.initialize($trigger);
            }
        };
        initializeChoices("map-edit-tool",
            this.mapShortcutDefinitions.tools, "mapEditingTools");
        initializeChoices("map-edit-layer",
            this.mapShortcutDefinitions.layers, "mapEditingLayers");
        this.updateMapEntityLayerAvailability();

        const shapeShortcut = this.mapShortcutDefinitions.actions.shape;
        for (const $shape of document.querySelectorAll(
            'input[name="map-brush-shape"]'
        )) {
            const shapeName = $shape.value === "circle" ? "Circle" : "Square";
            const definition = {
                ...shapeShortcut,
                name: shapeName,
                icon: $shape.value,
            };
            const $trigger = $shape.closest("label");
            $shape.setAttribute("aria-label",
                `${shapeName} (${shapeShortcut.shortcut})`);
            $shape.setAttribute("aria-keyshortcuts", shapeShortcut.shortcut);
            if ($trigger) {
                $trigger.dataset.tooltipgroupid = "mapBrushShapes";
                $trigger.dataset.tooltiphtml =
                    this.getMapEditingTooltipHtml(definition);
                Tooltip.initialize($trigger);
            }
        }

        const $radius = document.getElementById("mapBrushRadius");
        const $radiusTrigger = $radius?.closest("label");
        if ($radius && $radiusTrigger) {
            const down = this.mapShortcutDefinitions.actions.radiusDown;
            const up = this.mapShortcutDefinitions.actions.radiusUp;
            $radius.setAttribute("aria-keyshortcuts", "[ ]");
            $radiusTrigger.dataset.tooltipgroupid = "mapBrushControls";
            $radiusTrigger.dataset.tooltiphtml =
                `<div class="editor-map-tooltip"><strong>Brush radius</strong>` +
                `<span><kbd>${this.escapeTooltipHtml(down.shortcut)}</kbd> ` +
                `${this.escapeTooltipHtml(down.description)}</span>` +
                `<span><kbd>${this.escapeTooltipHtml(up.shortcut)}</kbd> ` +
                `${this.escapeTooltipHtml(up.description)}</span></div>`;
            Tooltip.initialize($radiusTrigger);
        }

    },

    mapKeyboardEventHasInteractiveOwner(event) {
        const path = typeof event?.composedPath === "function"
            ? event.composedPath()
            : [document.activeElement];
        const interactiveSelector = [
            "input", "select", "textarea", "button", "a[href]", "summary",
            "[contenteditable]:not([contenteditable='false'])",
            "[role='textbox']", "[role='combobox']", "[role='listbox']",
            "[role='option']", "[role='menu']", "[role='menuitem']",
            "[role='slider']", "[role='spinbutton']", "[role='tab']",
            "[role='tablist']", "[role='separator']", ".bastard-code-editor",
        ].join(",");
        return path.some(item => item instanceof Element &&
            item.matches(interactiveSelector));
    },

    isMapKeyboardEditingActive(event = null, requireEditWorkspace = true) {
        return Boolean(
            this.isMapTabActive() &&
            this.getCurrentMap() &&
            (! requireEditWorkspace || this.mapSidebarTab === "edit") &&
            ! this.mapEditing.entrance.isSelecting &&
            ! document.querySelector("dialog[open]") &&
            ! this.mapKeyboardEventHasInteractiveOwner(event)
        );
    },

    clearHeldMapActions() {
        const hadHeldAction =
            this.heldMapActions.space || this.heldMapActions.delete;
        this.heldMapActions.space = false;
        this.heldMapActions.delete = false;
        this.heldMapActions.regionDelete = false;
        if (hadHeldAction) this.commitMapEditGesture();
        if (hadHeldAction) {
            this.refreshMapBrushPreview();
        }
    },

    releaseHeldMapAction(event) {
        let released = false;
        if (event.key === " " || event.key === "Spacebar") {
            released = this.heldMapActions.space;
            this.heldMapActions.space = false;
        } else if (event.key === "Delete" || event.key === "Backspace") {
            released = this.heldMapActions.delete;
            this.heldMapActions.delete = false;
            this.heldMapActions.regionDelete = false;
        }
        if (released) {
            this.commitMapEditGesture();
            this.refreshMapBrushPreview();
        }
    },

    initializeMapKeyboardCursor(preferredCoordinate = null) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return false;
        }
        const current = {
            x: this.mapSelection.x,
            y: this.mapSelection.y,
        };
        const coordinate = gameMap.coordinateInBounds(preferredCoordinate ?? {})
            ? preferredCoordinate
            : gameMap.coordinateInBounds(current)
                ? current
                : gameMap.getEntrance();
        if (! gameMap.coordinateInBounds(coordinate)) {
            return false;
        }
        this.selectMapCell(coordinate.x, coordinate.y);
        this.updateEditorStatus(coordinate);
        return true;
    },

    moveMapKeyboardCursor(deltaX, deltaY) {
        const gameMap = this.getCurrentMap();
        if (! gameMap || ! this.initializeMapKeyboardCursor()) {
            return false;
        }
        const x = Math.min(gameMap.width - 1,
            Math.max(0, this.mapSelection.x + deltaX));
        const y = Math.min(gameMap.height - 1,
            Math.max(0, this.mapSelection.y + deltaY));
        const moved = x !== this.mapSelection.x || y !== this.mapSelection.y;
        if (moved) {
            this.selectMapCell(x, y);
        }
        this.updateEditorStatus({ x, y });
        this.updateMapBrushPreview(x, y);
        this.scrollMapKeyboardCursorIntoView();
        return moved;
    },

    scrollMapKeyboardCursorIntoView() {
        const { x, y } = this.mapSelection;
        document.querySelector(
            `#map .cell[data-x="${x}"][data-y="${y}"]`
        )?.scrollIntoView({ block: "nearest", inline: "nearest" });
    },

    adjustMapBrushRadius(direction) {
        if (this.mapEditing.layer === "entities" &&
            this.mapEditing.tool === "brush") {
            return false;
        }
        const $radius = document.getElementById("mapBrushRadius");
        if (! $radius) {
            return false;
        }
        const minimum = Number.parseFloat($radius.min || "0");
        const maximum = Number.parseFloat($radius.max || "10");
        const step = Number.parseFloat($radius.step || "1");
        const current = Number(this.mapEditing.brushSettings.radius);
        const next = Math.min(maximum, Math.max(minimum,
            current + direction * step));
        this.mapEditing.brushSettings.radius = next;
        $radius.value = String(next);
        const $output = document.getElementById("mapBrushRadiusValue");
        if ($output) {
            $output.value = String(next);
        }
        this.refreshMapBrushPreview();
        return true;
    },

    setMapBrushShape(shape) {
        if (this.mapEditing.layer === "entities" &&
            this.mapEditing.tool === "brush") {
            return false;
        }
        if (! ["circle", "square"].includes(shape)) {
            return false;
        }
        this.mapEditing.brushSettings.shape = shape;
        this.setRadioControlValue("map-brush-shape", shape);
        this.refreshMapBrushPreview();
        return true;
    },

    handleMapEditingKeydown(event) {
        const hasCommandModifier = event.ctrlKey || event.metaKey;
        const keyboardEditingActive = this.isMapKeyboardEditingActive(event);
        const mnemonic = event.key.toLowerCase();
        if (event.key === "Escape" &&
            ! document.getElementById("mapSelectionContextMenu")?.hidden) {
            event.preventDefault();
            this.closeMapSelectionContextMenu();
            document.getElementById("map")?.focus({ preventScroll: true });
            return true;
        }
        if (keyboardEditingActive && this.mapEditing.tool === "select" &&
            document.activeElement === document.getElementById("map") &&
            (event.key === "ContextMenu" ||
                event.key === "F10" && event.shiftKey)) {
            event.preventDefault();
            this.openMapSelectionContextMenu();
            return true;
        }
        if (keyboardEditingActive && hasCommandModifier && ! event.altKey) {
            const mapOwnsFocus = document.activeElement ===
                document.getElementById("map");
            if (mapOwnsFocus && mnemonic === "c") {
                event.preventDefault();
                if (! event.repeat) this.copyMapRegionSelection();
                return true;
            }
            if (mapOwnsFocus && mnemonic === "x") {
                event.preventDefault();
                if (! event.repeat) this.cutMapRegionSelection();
                return true;
            }
            if (mapOwnsFocus && mnemonic === "v") {
                event.preventDefault();
                if (! event.repeat) this.pasteMapSelection();
                return true;
            }
            if (mnemonic === "a") {
                event.preventDefault();
                if (! event.repeat) this.selectAllMapRegion();
                return true;
            }
            if (mnemonic === "d") {
                event.preventDefault();
                if (! event.repeat) this.clearMapRegionSelection();
                return true;
            }
            if (mnemonic === "z") {
                event.preventDefault();
                if (! event.repeat) {
                    event.shiftKey ? this.redoMapEdit() : this.undoMapEdit();
                }
                return true;
            }
            if (mnemonic === "y") {
                event.preventDefault();
                if (! event.repeat) this.redoMapEdit();
                return true;
            }
        }
        if (keyboardEditingActive && event.key === "Escape") {
            event.preventDefault();
            if (this.closeMapSelectionContextMenu()) {
                return true;
            } else if (this.mapTransformPreview) {
                this.cancelMapSelectionTransform();
            } else if (this.mapSelectionGesture) {
                this.mapSelectionGesture.cancelled = true;
                this.clearMapRectangleSelectionPreview();
            } else {
                this.clearMapRegionSelection();
            }
            return true;
        }
        if (hasCommandModifier || event.altKey ||
            ! this.isMapTabActive() || ! this.getCurrentMap() ||
            this.mapKeyboardEventHasInteractiveOwner(event) ||
            document.querySelector("dialog[open]")) {
            this.clearHeldMapActions();
            return false;
        }

        const definitions = event.shiftKey
            ? this.mapShortcutDefinitions.layers
            : this.mapShortcutDefinitions.tools;
        const match = Object.entries(definitions).find(([, definition]) =>
            definition.shortcut?.toLowerCase() ===
                (event.shiftKey ? `shift+${mnemonic}` : mnemonic)
        );
        if (match && ! event.repeat) {
            event.preventDefault();
            this.clearHeldMapActions();
            if (this.mapSidebarTab !== "edit") {
                this.selectMapSidebarTab("edit");
            }
            const [value] = match;
            if (event.shiftKey) {
                this.setMapEditingLayer(value);
            } else {
                this.setMapEditingTool(value);
            }
            if (this.initializeMapKeyboardCursor()) {
                this.updateMapBrushPreview(
                    this.mapSelection.x, this.mapSelection.y
                );
            }
            return true;
        }

        if (! this.isMapKeyboardEditingActive(event)) {
            this.clearHeldMapActions();
            return false;
        }

        const directions = {
            ArrowUp: [0, -1], ArrowDown: [0, 1],
            ArrowLeft: [-1, 0], ArrowRight: [1, 0],
        };
        if (directions[event.key]) {
            event.preventDefault();
            const moved = this.moveMapKeyboardCursor(...directions[event.key]);
            if (moved && this.heldMapActions.delete &&
                ! this.heldMapActions.regionDelete) {
                this.deleteSelectedMapContent();
            } else if (moved && this.heldMapActions.space &&
                ! ["bucket", "wand"].includes(this.mapEditing.tool)) {
                this.applyMapTool(
                    this.mapSelection.x, this.mapSelection.y, "primary"
                );
                this.updateMapBrushPreview(
                    this.mapSelection.x, this.mapSelection.y
                );
            }
            return true;
        }

        if ((event.key === " " || event.key === "Spacebar") &&
            ! event.shiftKey) {
            event.preventDefault();
            this.heldMapActions.space =
                ! ["bucket", "wand", "select"].includes(
                    this.mapEditing.tool);
            if (! event.repeat && this.initializeMapKeyboardCursor()) {
                if (this.mapEditing.tool === "select") {
                    this.applyOrdinaryMapSelection(
                        this.mapSelection.x, this.mapSelection.y
                    );
                } else {
                    this.beginMapEditGesture(
                        this.createMapOperationContext());
                    this.applyMapTool(
                        this.mapSelection.x, this.mapSelection.y, "primary"
                    );
                }
                this.updateMapBrushPreview(
                    this.mapSelection.x, this.mapSelection.y
                );
            }
            return true;
        }

        if ((event.key === "Delete" || event.key === "Backspace") &&
            ! event.shiftKey) {
            event.preventDefault();
            this.heldMapActions.delete = true;
            if (! event.repeat) {
                this.heldMapActions.regionDelete =
                    this.hasMapRegionDeleteTarget();
                if (! this.heldMapActions.regionDelete) {
                    this.beginMapEditGesture(this.createMapOperationContext({
                        fullStrength: true,
                    }));
                }
                this.deleteSelectedMapContent();
            }
            this.updateMapBrushPreview(
                this.mapSelection.x,
                this.mapSelection.y
            );
            return true;
        }

        if (mnemonic === "x" && ! event.shiftKey &&
            (this.mapEditing.tool === "brush" ||
                this.mapEditing.tool === "eraser")) {
            event.preventDefault();
            if (! event.repeat) {
                this.setMapBrushShape(
                    this.mapEditing.brushSettings.shape === "circle"
                        ? "square"
                        : "circle"
                );
            }
            return true;
        }

        if ((event.key === "[" || event.key === "]") && ! event.shiftKey) {
            event.preventDefault();
            if (! event.repeat) {
                this.adjustMapBrushRadius(event.key === "[" ? -1 : 1);
            }
            return true;
        }

        return false;
    },

    announceMapEditingStatus(message) {
        const $mode = document.getElementById("mapInteractionMode");
        if (! $mode) {
            return false;
        }
        if (this.mapEditingStatus.message === message) {
            this.updateMapInteractionModeStatus();
            return false;
        }
        if (this.mapEditingStatus.clearTimer !== null) {
            window.clearTimeout(this.mapEditingStatus.clearTimer);
        }
        this.mapEditingStatus.message = message;
        this.updateMapInteractionModeStatus();
        const clearTimer = window.setTimeout(() => {
            if (this.mapEditingStatus.clearTimer !== clearTimer) {
                return;
            }
            this.mapEditingStatus.message = null;
            this.mapEditingStatus.clearTimer = null;
            this.updateMapInteractionModeStatus();
        }, 2500);
        this.mapEditingStatus.clearTimer = clearTimer;
        return true;
    },

    updateMapInteractionModeStatus() {
        const $mode = document.getElementById("mapInteractionMode");
        if (! $mode) return false;
        const entranceMessage = this.mapEditing.entrance.isSelecting
            ? "Entrance placement active. Select a floor cell or press Escape."
            : "";
        $mode.textContent = this.mapEditingStatus.message || entranceMessage;
        return true;
    },

    initializeMapEditingInteractions() {
        const $map = document.getElementById("map");
        if (! $map) {
            console.error("Map element was not found");
            return;
        }
        if ($map.dataset.editingInteractionsInitialized === "true") {
            return;
        }
        $map.dataset.editingInteractionsInitialized = "true";

        const $selectionMenu = document.getElementById(
            "mapSelectionContextMenu");
        $selectionMenu?.addEventListener("click", event => {
            const command = event.target.closest(
                "[data-selection-command]")?.dataset.selectionCommand;
            if (! command) return;
            const actions = {
                all: () => this.selectAllMapRegion(),
                deselect: () => this.clearMapRegionSelection(),
                cut: () => this.cutMapRegionSelection(),
                copy: () => this.copyMapRegionSelection(),
                paste: () => this.pasteMapSelection(),
                "scope-all": () => {
                    this.mapSelectionContentsScope = "all";
                    this.updateMapSelectionContentsControls();
                },
                "scope-current": () => {
                    this.mapSelectionContentsScope = "current";
                    this.updateMapSelectionContentsControls();
                },
            };
            actions[command]?.();
            this.closeMapSelectionContextMenu();
            $map.focus({ preventScroll: true });
        });
        $selectionMenu?.addEventListener("keydown", event => {
            if (! ["ArrowDown", "ArrowUp", "Home", "End"].includes(
                event.key)) return;
            const buttons = [...$selectionMenu.querySelectorAll(
                "button:not(:disabled)")];
            if (buttons.length === 0) return;
            event.preventDefault();
            const index = buttons.indexOf(document.activeElement);
            const nextIndex = event.key === "Home" ? 0 :
                event.key === "End" ? buttons.length - 1 :
                    (index + (event.key === "ArrowDown" ? 1 : -1) +
                        buttons.length) % buttons.length;
            buttons[nextIndex].focus();
        });
        document.addEventListener("pointerdown", event => {
            if (! $selectionMenu?.hidden &&
                ! $selectionMenu.contains(event.target)) {
                this.closeMapSelectionContextMenu();
            }
        });

        if (! this.mapKeyboardInteractionsInitialized) {
            this.mapKeyboardInteractionsInitialized = true;
            document.addEventListener("keydown", event =>
                this.handleMapEditingKeydown(event)
            );
            document.addEventListener("keyup", event =>
                this.releaseHeldMapAction(event)
            );
            document.addEventListener("focusin", event => {
                if (this.mapKeyboardEventHasInteractiveOwner(event)) {
                    this.clearHeldMapActions();
                }
            });
            window.addEventListener("blur", () =>
                this.clearHeldMapActions()
            );
            document.addEventListener("visibilitychange", () => {
                if (document.hidden) {
                    this.clearHeldMapActions();
                }
            });
        }

        let activePointerId = null;
        let activeOperationContext = null;
        let activeStatusMessages = null;
        let isFocusingForPointer = false;
        let previousMapCoordinate = null;

        const getMapCoordinateFromPointer = e => {
            // The cell grid is authoritative even when Firefox reports a
            // captured pointer over the map shell or a preview overlay.
            const gameMap = this.getCurrentMap();
            const $firstCell = $map.firstElementChild;
            if (! gameMap || ! $firstCell) {
                return null;
            }

            const bounds = $firstCell.getBoundingClientRect();
            if (bounds.width <= 0 || bounds.height <= 0) {
                return null;
            }

            const x = Math.floor((e.clientX - bounds.left) /
                bounds.width);
            const y = Math.floor((e.clientY - bounds.top) /
                bounds.height);
            return gameMap.inBounds(x, y) ? { x, y } : null;
        };

        const getEntityPlacementIdFromPointer = event =>
            event.target.closest?.(".entity-placement-preview")
                ?.dataset.placementId ?? null;

        const applyToolAtPointer = e => {
            const coordinate = getMapCoordinateFromPointer(e);
            if (! coordinate) {
                previousMapCoordinate = null;
                return;
            }

            const isSameCoordinate =
                previousMapCoordinate &&
                previousMapCoordinate.x === coordinate.x &&
                previousMapCoordinate.y === coordinate.y;
            if (isSameCoordinate) {
                return;
            }

            const isOneShotRegionOperation = [
                "region-fill", "region-erase", "region-select",
            ].includes(activeOperationContext?.operation);
            if (isOneShotRegionOperation && previousMapCoordinate) return;

            const isTerrainMutation =
                activeOperationContext?.layer === "terrain" &&
                (activeOperationContext.operation === "paint" ||
                    activeOperationContext.operation === "erase");
            const selectionChanged = this.selectMapCell(
                coordinate.x,
                coordinate.y,
                { deferRefresh: isTerrainMutation }
            );

            const shouldInterpolate =
                (activeOperationContext?.operation === "paint" ||
                    activeOperationContext?.operation === "erase") &&
                previousMapCoordinate;

            let operationChanged = false;
            if (activeOperationContext?.operation !== "select") {
                const operationContext = isTerrainMutation
                    ? {
                        ...activeOperationContext,
                        deferControlRefresh: true,
                        statusMessages: activeStatusMessages,
                    }
                    : activeOperationContext;
                operationChanged = shouldInterpolate
                    ? this.applyMapToolStroke(
                        previousMapCoordinate,
                        coordinate,
                        operationContext
                    )
                    : this.applyMapOperation(
                        coordinate.x,
                        coordinate.y,
                        operationContext
                    );
            }
            if (isTerrainMutation &&
                (selectionChanged || operationChanged)) {
                this.updateMapCellInspector();
                this.updateMapEntranceControls();
            }
            this.updateMapBrushPreview(
                coordinate.x,
                coordinate.y,
                activeOperationContext
            );

            previousMapCoordinate = coordinate;
        };

        $map.addEventListener("pointerdown", e => {
            if (! this.isMapTabActive()) {
                return;
            }

            isFocusingForPointer = true;
            $map.focus({ preventScroll: true });
            isFocusingForPointer = false;

            if (this.mapEditing.entrance.isSelecting) {
                if (e.button !== 0) {
                    return;
                }

                const coordinate = getMapCoordinateFromPointer(e);
                this.updateEditorStatus(coordinate);

                if (coordinate) {
                    this.selectMapCell(coordinate.x, coordinate.y);
                    this.setMapEntranceAt(coordinate.x, coordinate.y);
                }

                return;
            }

            const isPaintButton = e.button === 0 || e.button === 2;
            if (! isPaintButton) {
                return;
            }
            if (this.mapEditing.tool === "select" && e.button !== 0) return;

            this.updateEditorStatus(getMapCoordinateFromPointer(e));

            activePointerId = e.pointerId;
            activeOperationContext = this.createMapOperationContext({
                invert: e.pointerType === "mouse" && e.button === 2,
                layer: this.mapEditing.layer,
                selectionAction: this.getMapSelectionAction(e),
            });
            activeStatusMessages = new Set();
            this.mapPreviewOperation = activeOperationContext;
            this.beginMapEditGesture(activeOperationContext);
            previousMapCoordinate = null;
            const pointerCoordinate = getMapCoordinateFromPointer(e);
            const selection = this.ensureMapRegionSelection();
            const action = this.getMapSelectionAction(e);
            const startsInsideSelection = Boolean(pointerCoordinate &&
                selection?.mask[pointerCoordinate.y * selection.width +
                    pointerCoordinate.x]);
            const pointedPlacementId = this.mapEditing.tool === "select" &&
                this.mapEditing.layer === "entities"
                ? getEntityPlacementIdFromPointer(e) : null;
            const priorFocus = { x: this.mapSelection.x,
                y: this.mapSelection.y,
                entityPlacementId: this.mapSelection.entityPlacementId };
            const isSelectionGesture = this.mapEditing.tool === "select" &&
                Boolean(pointerCoordinate);
            const wasFocused = Boolean(isSelectionGesture &&
                priorFocus.x === pointerCoordinate.x &&
                priorFocus.y === pointerCoordinate.y);
            const movesRegion = isSelectionGesture && startsInsideSelection &&
                action === "replace";
            const movesEntity = ! movesRegion && action === "replace" &&
                wasFocused && priorFocus.entityPlacementId !== null &&
                pointedPlacementId === priorFocus.entityPlacementId;
            const movesSingleCell = ! movesRegion && ! movesEntity &&
                action === "replace" && wasFocused &&
                (this.mapEditing.layer !== "entities" ||
                    priorFocus.entityPlacementId === null);
            let gestureKind = movesEntity ? "entity-move" :
                movesRegion || movesSingleCell ? "move" : "rectangle";
            if (isSelectionGesture && gestureKind === "move") {
                const began = movesRegion
                    ? this.beginMapSelectionMove(pointerCoordinate)
                    : this.beginMapSelectionMove(pointerCoordinate, {
                        coordinates: [pointerCoordinate],
                    });
                if (! began) gestureKind = "rectangle";
            }
            this.mapSelectionGesture = isSelectionGesture ? {
                    start: pointerCoordinate,
                    current: pointerCoordinate,
                    pointerStart: { x: e.clientX, y: e.clientY },
                    action,
                    kind: gestureKind,
                    placementId: movesEntity
                        ? priorFocus.entityPlacementId : null,
                    placementsBefore: movesEntity
                        ? this.getMapPlacementData() : null,
                    selectionBefore: movesEntity
                        ? this.captureMapSelectionState() : null,
                    priorFocus,
                    startsInsideSelection,
                    dragged: false,
                    cancelled: false,
                } : null;

            $map.setPointerCapture(e.pointerId);
            const isMovingSelection = ["move", "entity-move"].includes(
                this.mapSelectionGesture?.kind
            );
            if (isMovingSelection) {
                // A drag preview must not change focus or rebuild inspectors.
                previousMapCoordinate = pointerCoordinate;
            } else {
                applyToolAtPointer(e);
            }
        });

        $map.addEventListener("pointermove", e => {
            const coordinate = getMapCoordinateFromPointer(e);
            this.mapPointerPreviewCoordinate = coordinate;
            this.updateEditorStatus(coordinate);

            coordinate
                ? this.updateMapBrushPreview(coordinate.x, coordinate.y)
                : this.clearMapBrushPreview();

            if (e.pointerId !== activePointerId) {
                return;
            }

            const isMovingSelection = ["move", "entity-move"].includes(
                this.mapSelectionGesture?.kind
            );
            if (isMovingSelection) {
                // Keep the last in-bounds target without selecting every cell.
                if (coordinate) {
                    previousMapCoordinate = coordinate;
                }
            } else {
                applyToolAtPointer(e);
            }
            if (this.mapSelectionGesture && coordinate) {
                if (this.mapSelectionGesture.kind === "entity-move") {
                    const distance = Math.hypot(
                        e.clientX - this.mapSelectionGesture.pointerStart.x,
                        e.clientY - this.mapSelectionGesture.pointerStart.y
                    );
                    this.mapSelectionGesture.dragged = distance >= 4 &&
                        (coordinate.x !== this.mapSelectionGesture.start.x ||
                            coordinate.y !== this.mapSelectionGesture.start.y);
                    this.mapSelectionGesture.current = coordinate;
                } else if (this.mapSelectionGesture.kind === "move") {
                    this.mapSelectionGesture.current = coordinate;
                    const distance = Math.hypot(
                        e.clientX - this.mapSelectionGesture.pointerStart.x,
                        e.clientY - this.mapSelectionGesture.pointerStart.y
                    );
                    if (distance < 4) return;
                    this.mapSelectionGesture.dragged =
                        coordinate.x !== this.mapSelectionGesture.start.x ||
                        coordinate.y !== this.mapSelectionGesture.start.y;
                    const snapshot = this.mapTransformPreview?.snapshot;
                    if (snapshot && this.mapSelectionGesture.dragged) {
                        this.updateMapTransformPreview({
                            x: snapshot.minimumX + coordinate.x -
                                this.mapSelectionGesture.start.x,
                            y: snapshot.minimumY + coordinate.y -
                                this.mapSelectionGesture.start.y,
                        });
                    }
                } else {
                    this.updateMapRectangleSelectionPreview(coordinate);
                }
            }
        });

        $map.addEventListener("pointerleave", () => {
            this.mapPointerPreviewCoordinate = null;
            this.updateEditorStatus();
            if (activePointerId !== null) {
                if (this.mapSelectionGesture) {
                    const isMovingSelection = ["move", "entity-move"]
                        .includes(this.mapSelectionGesture.kind);
                    if (isMovingSelection) {
                        // Pointer capture allows a drag to re-enter the map.
                        return;
                    }
                    this.mapSelectionGesture.cancelled = true;
                    if (this.mapSelectionGesture.kind === "rectangle") {
                        this.clearMapRectangleSelectionPreview();
                    }
                }
                return;
            }

            if (document.activeElement === $map &&
                this.mapSidebarTab === "edit" &&
                this.initializeMapKeyboardCursor()) {
                this.updateMapBrushPreview(
                    this.mapSelection.x, this.mapSelection.y
                );
            } else {
                this.clearMapBrushPreview();
            }
        });

        $map.addEventListener("focus", () => {
            if (isFocusingForPointer) {
                return;
            }
            if (! this.isMapTabActive() || this.mapSidebarTab !== "edit") {
                return;
            }
            if (this.initializeMapKeyboardCursor()) {
                this.updateMapBrushPreview(
                    this.mapSelection.x, this.mapSelection.y
                );
                this.scrollMapKeyboardCursorIntoView();
            }
        });
        $map.addEventListener("blur", () => {
            if (! this.mapPointerPreviewCoordinate) {
                this.clearMapBrushPreview();
            }
        });
        $map.addEventListener("contextmenu", e => {
            if (! this.isMapTabActive()) {
                return;
            }

            e.preventDefault();
            if (this.mapEditing.tool === "select") {
                this.openMapSelectionContextMenu(e.clientX, e.clientY);
            }
        });

        const finishEditing = e => {
            if (e.pointerId !== activePointerId) {
                return;
            }

            const selectionGesture = this.mapSelectionGesture;
            const pointerCoordinate = getMapCoordinateFromPointer(e);
            const selectionDragEnd = pointerCoordinate ??
                previousMapCoordinate;
            const isMovingSelection = ["move", "entity-move"].includes(
                selectionGesture?.kind
            );
            const shouldCommitSelection = e.type === "pointerup" &&
                selectionGesture && ! selectionGesture.cancelled &&
                selectionDragEnd && (! isMovingSelection ||
                    Boolean(pointerCoordinate));
            if (shouldCommitSelection) {
                const changedCell = selectionGesture.start.x !==
                    selectionDragEnd.x || selectionGesture.start.y !==
                    selectionDragEnd.y;
                const pointerDistance = Math.hypot(
                    e.clientX - selectionGesture.pointerStart.x,
                    e.clientY - selectionGesture.pointerStart.y
                );
                const dragged = ["move", "entity-move"].includes(
                    selectionGesture.kind)
                    ? changedCell && (selectionGesture.dragged ||
                        pointerDistance >= 4)
                    : changedCell;
                if (selectionGesture.kind === "entity-move" && dragged) {
                    const gameMap = this.getCurrentMap();
                    const placement = gameMap?.getEntityPlacement(
                        selectionGesture.placementId);
                    const source = placement
                        ? { x: placement.x, y: placement.y } : null;
                    if (placement && gameMap.moveEntityPlacement(
                        placement.id, selectionDragEnd.x,
                        selectionDragEnd.y)) {
                        this.selectMapCell(selectionDragEnd.x,
                            selectionDragEnd.y, {
                                deferRefresh: true,
                                entityPlacementId: placement.id,
                            });
                        this.recordMapEditTransaction({
                            kind: "entity-move",
                            label: "Move entity placement",
                            maps: [{ mapId: gameMap.id, before: [], after: [],
                                placementsBefore:
                                    selectionGesture.placementsBefore,
                                placementsAfter:
                                    this.getMapPlacementData(gameMap) }],
                            selectionBefore: selectionGesture.selectionBefore,
                            selectionAfter: this.captureMapSelectionState(),
                        });
                        if (source) this.renderMapCell(source.x, source.y);
                        this.renderMapCell(selectionDragEnd.x,
                            selectionDragEnd.y);
                        this.updateMapCellInspector();
                        this.updateMapEntityInspector();
                        this.queueTestPreviewWorldUpdate();
                        this.scheduleInformationArchitectureUpdate?.();
                    }
                } else if (selectionGesture.kind === "move" && dragged) {
                    const snapshot = this.mapTransformPreview?.snapshot;
                    if (snapshot) this.updateMapTransformPreview({
                        x: snapshot.minimumX + selectionDragEnd.x -
                            selectionGesture.start.x,
                        y: snapshot.minimumY + selectionDragEnd.y -
                            selectionGesture.start.y,
                    });
                    this.commitMapSelectionTransform();
                } else if (selectionGesture.kind === "entity-move") {
                    this.selectMapCell(selectionDragEnd.x,
                        selectionDragEnd.y, {
                            entityPlacementId: selectionGesture.placementId,
                        });
                } else if (dragged) {
                    this.selectMapRectangle(selectionGesture.start,
                        selectionDragEnd, selectionGesture.action);
                } else if (selectionGesture.action === "replace") {
                    this.cancelMapSelectionTransform({ announce: false });
                    this.applyOrdinaryMapSelection(
                        selectionDragEnd.x, selectionDragEnd.y
                    );
                } else {
                    this.applyCoordinatesToMapRegionSelection(
                        [selectionDragEnd], selectionGesture.action
                    );
                }
            } else if (isMovingSelection) {
                this.cancelMapSelectionTransform({ announce: false });
            }
            this.clearMapRectangleSelectionPreview();
            if ($map.hasPointerCapture(e.pointerId)) {
                $map.releasePointerCapture(e.pointerId);
            }

            this.commitMapEditGesture();

            activePointerId = null;
            activeOperationContext = null;
            activeStatusMessages = null;
            this.mapPreviewOperation = null;
            previousMapCoordinate = null;
            this.mapSelectionGesture = null;
            this.refreshMapBrushPreview();
        };

        $map.addEventListener("pointerup", finishEditing);
        $map.addEventListener("pointercancel", finishEditing);
        // A captured pointer can be released by the browser before pointerup
        // reaches the map. Let the actual pointerup decide whether to commit.
        // Window handlers also cover a release after capture was lost.
        window.addEventListener("pointerup", finishEditing);
        window.addEventListener("pointercancel", finishEditing);
        window.addEventListener("blur", () => {
            if (activePointerId === null) {
                this.cancelMapSelectionTransform({ announce: false });
                return;
            }
            this.commitMapEditGesture();
            activePointerId = null;
            activeOperationContext = null;
            activeStatusMessages = null;
            this.mapPreviewOperation = null;
            previousMapCoordinate = null;
            this.clearMapRectangleSelectionPreview();
            this.cancelMapSelectionTransform({ announce: false });
            this.mapSelectionGesture = null;
            this.refreshMapBrushPreview();
        });
    },

    getMapEntityInspectorTagValues() {
        const gameMap = this.getMapEntityInspectorMap();
        const placement = gameMap?.getEntityPlacement(
            this.getMapEntityInspectorPlacementId()
        );
        const definition = placement && this.world.getEntityDefinition(
            placement.definitionId
        );
        return [...(placement?.properties.tags ?? definition?.tags ?? [])];
    },

    updateMapEntityTagsEditor(tags) {
        const $chips = document.getElementById("mapEntityTagChips");
        const $hidden = document.getElementById("mapEntityTags");
        if (! $chips || ! $hidden) {
            return;
        }
        const values = [...new Set(tags)];
        $hidden.value = values.join(", ");
        $chips.replaceChildren();
        for (const tag of values) {
            const $chip = document.createElement("span");
            $chip.className = "entity-tag-chip";
            const $label = document.createElement("span");
            $label.textContent = tag;
            const $remove = document.createElement("button");
            $remove.type = "button";
            $remove.textContent = "×";
            $remove.setAttribute("aria-label", `Remove tag ${tag}`);
            $remove.addEventListener("click", () => {
                this.applyMapEntityTags(values.filter(value => value !== tag));
            });
            $chip.append($label, $remove);
            $chips.appendChild($chip);
        }
        const $suggestions = document.getElementById(
            "mapEntityTagSuggestions"
        );
        if ($suggestions) {
            const known = new Set(this.world.getEntityDefinitions()
                .flatMap(definition => definition.tags ?? []));
            for (const placement of this.getCurrentMap()
                ?.entityPlacements ?? []) {
                for (const tag of placement.properties?.tags ?? []) {
                    known.add(tag);
                }
            }
            $suggestions.replaceChildren(...[...known]
                .filter(tag => ! values.includes(tag))
                .sort().map(tag => new Option(tag, tag)));
        }
    },

    applyMapEntityTags(tags) {
        const $hidden = document.getElementById("mapEntityTags");
        if (! $hidden) {
            return false;
        }
        $hidden.value = [...new Set(tags)].join(", ");
        $hidden.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
    },

    addMapEntityTag() {
        const $input = document.getElementById("mapEntityNewTag");
        const tag = $input?.value.trim();
        if (! tag) {
            return false;
        }
        const tags = this.getMapEntityInspectorTagValues();
        if (! tags.includes(tag)) {
            this.applyMapEntityTags([...tags, tag]);
        }
        $input.value = "";
        return true;
    },

    updateMapEntityMovementTiming(placement, definition) {
        const $timing = document.getElementById("mapEntityMovementTiming");
        const $row = document.getElementById(
            "mapEntityMovementIntervalRow"
        );
        if (! $timing || ! $row) {
            return;
        }
        const definedInterval = definition?.realtimeMovement?.intervalMs;
        $timing.options[0].textContent = definedInterval
            ? `Inherit definition (Real-time, ${definedInterval} ms)`
            : "Inherit definition (Turn-based)";
        const properties = placement.properties ?? {};
        $timing.value = properties.movementTiming === "turn"
            ? "turn" : properties.realtimeMovement ? "realtime" : "inherit";
        $row.hidden = $timing.value !== "realtime";
    },

    setMapEntityMovementTiming(timing) {
        const gameMap = this.getMapEntityInspectorMap();
        const placement = gameMap?.getEntityPlacement(
            this.getMapEntityInspectorPlacementId()
        );
        if (! placement) {
            return false;
        }
        const definition = this.world.getEntityDefinition(
            placement.definitionId
        );
        const properties = structuredClone(placement.properties);
        delete properties.movementTiming;
        delete properties.realtimeMovement;
        if (timing === "turn") {
            properties.movementTiming = "turn";
        } else if (timing === "realtime") {
            properties.realtimeMovement = {
                intervalMs: placement.properties.realtimeMovement?.intervalMs ??
                    definition?.realtimeMovement?.intervalMs ?? 500,
            };
        } else if (timing !== "inherit") {
            return false;
        }
        if (! gameMap.updateEntityPlacement(placement.id, { properties })) {
            return false;
        }
        if (! this.isEntityBrushEditing()) {
            this.renderMap();
        }
        this.updateMapEntityInspector();
        return true;
    },

    initializePlacementDetails() {
        for (const property of ["name", "tags", "spriteId", "id", "movementAllowance", "realtimeMovement"]) {
            const elementId = { name: "mapEntityName", tags: "mapEntityTags",
                spriteId: "mapEntitySprite", id: "mapEntityId",
                movementAllowance: "mapEntityMovementAllowance", realtimeMovement: "mapEntityMovementInterval" }[property];
            document.getElementById(elementId)?.addEventListener("change", event => {
                const gameMap = this.getMapEntityInspectorMap();
                const id = this.getMapEntityInspectorPlacementId();
                const placement = gameMap?.getEntityPlacement(id);
                if (! placement) {
                    return;
                }
                const value = event.currentTarget.value.trim();
                if (property === "movementAllowance" && value &&
                    (! Number.isSafeInteger(Number(value)) || Number(value) < 0)) {
                    this.updateMapEntityInspector();
                    return;
                }
                if (property === "realtimeMovement" && value && !GameMap.isValidMovementInterval(Number(value))) {
                    this.updateMapEntityInspector();
                    return;
                }
                if (property === "id") {
                    if (this.isEntityBrushEditing()) {
                        const valid = ! value || value !== "player" &&
                            /^[A-Za-z_][A-Za-z0-9_-]*$/.test(value);
                        if (! valid) {
                            event.currentTarget.setCustomValidity(
                                "Use letters, numbers, hyphens or underscores; " +
                                "start with a letter or underscore."
                            );
                            event.currentTarget.reportValidity();
                            return;
                        }
                        this.mapEditing.entities.idBase = value;
                        this.mapEditing.entities.preferredId =
                            this.getNextEntityPlacementId(
                                this.getCurrentMap(), value
                            );
                        event.currentTarget.setCustomValidity("");
                    } else if (! gameMap.renameEntityPlacement(id, value)) {
                        event.currentTarget.value = id;
                        event.currentTarget.setCustomValidity(
                            "Use a unique ID with letters, numbers, hyphens " +
                            "or underscores; start with a letter or underscore."
                        );
                        event.currentTarget.reportValidity();
                        return;
                    }
                    event.currentTarget.setCustomValidity("");
                    if (! this.isEntityBrushEditing()) {
                        this.mapSelection.entityPlacementId = value;
                    }
                } else {
                    const properties = structuredClone(placement.properties);
                    const shouldInherit =
                        property === "spriteId" && value === "__inherit__" &&
                        event.currentTarget.selectedOptions.length === 1 ||
                        ["name", "movementAllowance", "realtimeMovement"].includes(property) && ! value;
                    if (shouldInherit) {
                        delete properties[property];
                        if (property === "spriteId") {
                            delete properties.spriteIds;
                        }
                    } else {
                        if (property === "spriteId") {
                            properties.spriteIds = Array.from(
                                event.currentTarget.selectedOptions,
                                option => option.value
                            ).filter(id => id && id !== "__inherit__");
                            delete properties.spriteId;
                        } else {
                        properties[property] = property === "tags"
                            ? [...new Set(value.split(",").map(tag => tag.trim())
                                .filter(Boolean))]
                            : property === "movementAllowance" ? Number(value)
                            : property === "realtimeMovement" ? {intervalMs: Number(value)} : value || null;
                        }
                    }
                    gameMap.updateEntityPlacement(id, { properties });
                }
                if (! this.isEntityBrushEditing()) {
                    this.renderMap();
                }
                this.updateMapEntityInspector();
            });
        }
        document.getElementById("mapEntityAddTag")?.addEventListener(
            "click", () => this.addMapEntityTag()
        );
        document.getElementById("mapEntityNewTag")?.addEventListener(
            "keydown", event => {
                if (event.key !== "Enter") {
                    return;
                }
                event.preventDefault();
                this.addMapEntityTag();
            }
        );
        document.getElementById("mapEntityMovementTiming")?.addEventListener(
            "change", event => this.setMapEntityMovementTiming(
                event.currentTarget.value
            )
        );
        document.getElementById("useSelectedEntityAsBrush")
            ?.addEventListener("click", () => this.useSelectedEntityAsBrush());
        document.getElementById("resetEntityDetails")?.addEventListener("click", () => {
            const gameMap = this.getMapEntityInspectorMap();
            const placement = gameMap?.getEntityPlacement(
                this.getMapEntityInspectorPlacementId()
            );
            if (! placement) {
                return;
            }
            const properties = structuredClone(placement.properties);
            for (const property of ["name", "tags", "spriteId", "spriteIds", "movementAllowance", "realtimeMovement", "movementTiming"]) {
                delete properties[property];
            }
            gameMap.updateEntityPlacement(placement.id, { properties });
            this.renderMap();
            this.updateMapEntityInspector();
        });
    },

    initializeMapEntityInspector() {
        this.initializeEntityScripts?.();
        this.initializePlacementDetails?.();
        const $placement = document.getElementById("mapEntityPlacement");
        if ($placement) {
            $placement.addEventListener("change", e => {
                const gameMap = this.getMapEntityInspectorMap();
                if (! gameMap) {
                    return;
                }

                const placementId = e.currentTarget.value;
                const placement = gameMap.getEntityPlacement(placementId);
                if (! placement) {
                    return;
                }

                this.mapSelection.entityPlacementId = placementId;

                const { x, y } = this.mapSelection;
                this.renderMapCell(x, y);
                this.updateMapEntityInspector();
            });
        }

        const $direction = document.getElementById("mapEntityDirection");
        if (! $direction) {
            return;
        }

        $direction.addEventListener("change", e => {
            const placementId = this.getMapEntityInspectorPlacementId();
            const gameMap = this.getMapEntityInspectorMap();
            if (! gameMap || ! placementId) {
                return;
            }

            const direction = Number.parseInt(e.currentTarget.value, 10);
            gameMap.updateEntityPlacement(placementId, { direction });

            const { x, y } = this.mapSelection;
            this.renderMapCell(x, y);
            this.updateMapEntityInspector();
        });

        const $addPartyMember =
            document.getElementById("addMapEntityPartyMember");
        const $partyMemberDefinition =
            document.getElementById("mapEntityPartyMemberDefinition");

        document.getElementById("mapEntityPartyVariant")
            ?.addEventListener("change", event => {
                const gameMap = this.getMapEntityInspectorMap();
                const placement = gameMap?.getEntityPlacement(
                    this.getMapEntityInspectorPlacementId());
                if (! placement) return;
                gameMap.updateEntityPlacement(placement.id, {
                    partyVariantId: event.currentTarget.value || null,
                });
                this.updateMapEntityInspector();
            });

        document.getElementById("mapEntityPartyConfiguration")
            ?.addEventListener("change", event => {
                const gameMap = this.getMapEntityInspectorMap();
                const placement = gameMap?.getEntityPlacement(
                    this.getMapEntityInspectorPlacementId());
                if (! placement) return;
                const value = event.currentTarget.value;
                const selectedId = value === "__inherit__" ? undefined :
                    value === "__none__" ? null : value;
                const effectiveId = selectedId === undefined
                    ? this.world.getEntityDefinition(
                        placement.definitionId)?.partyConfigurationId ?? null
                    : selectedId;
                if (! this.world.validateEntityPlacementPartySelection(
                    placement.definitionId, effectiveId)) {
                    this.updateMapEntityInspector();
                    return;
                }
                const configuration = this.world
                    .getPartyConfigurationDefinition(effectiveId);
                const partyVariantId = configuration?.variants.some(variant =>
                    variant.id === placement.partyVariantId)
                    ? placement.partyVariantId : null;
                gameMap.updateEntityPlacement(placement.id, {
                    partyConfigurationId: selectedId,
                    partyVariantId,
                });
                this.updateMapEntityInspector();
            });

        document.getElementById("mapEntityOverrideParty")
            ?.addEventListener("change", event => {
                const gameMap = this.getMapEntityInspectorMap();
                const placement = gameMap?.getEntityPlacement(
                    this.getMapEntityInspectorPlacementId());
                if (! placement) return;
                const enabled = event.currentTarget.checked;
                if (! enabled && placement.party.length > 0 &&
                    ! window.confirm(
                        "Disable Override Party and discard its independent " +
                        "party?"
                    )) {
                    event.currentTarget.checked = true;
                    return;
                }
                if (enabled) {
                    const effective = this.world.resolveEffectiveEntityParty(
                        gameMap, placement).map(assignment => ({
                            definitionId: assignment.definitionId,
                            overrides: structuredClone(assignment.overrides),
                            scripts: ObjectScripts.toData(assignment.scripts),
                        }));
                    gameMap.updateEntityPlacement(placement.id, {
                        overrideParty: true,
                        party: effective,
                    });
                } else {
                    gameMap.updateEntityPlacement(placement.id, {
                        overrideParty: false,
                    });
                }
                this.updateMapEntityInspector();
            });

        document.getElementById("copyMapEntityPartyVariant")
            ?.addEventListener("click", () => {
                const gameMap = this.getMapEntityInspectorMap();
                const placement = gameMap?.getEntityPlacement(
                    this.getMapEntityInspectorPlacementId());
                if (! placement || ! placement.overrideParty) return;
                if (placement.party.length > 0 && ! window.confirm(
                    "Replace the independent party with a fresh copy of the " +
                    "selected variant?")) return;
                const templatePlacement = {
                    ...placement,
                    overrideParty: false,
                };
                const party = this.world.resolveEffectiveEntityParty(
                    gameMap, templatePlacement).map(assignment => ({
                        definitionId: assignment.definitionId,
                        overrides: structuredClone(assignment.overrides),
                        scripts: ObjectScripts.toData(assignment.scripts),
                    }));
                gameMap.updateEntityPlacement(placement.id, { party });
                this.updateMapEntityInspector();
            });

        document.getElementById("editMapEntityPartyConfiguration")
            ?.addEventListener("click", event => {
                const id = event.currentTarget.dataset.configurationId;
                if (! id || ! this.selectDefinitionType(
                    "partyConfiguration")) return;
                this.selectDefinition(id);
            });

        $addPartyMember?.addEventListener("click", () => {
            const placementId = this.getMapEntityInspectorPlacementId();
            const gameMap = this.getMapEntityInspectorMap();
            const definitionId = $partyMemberDefinition?.value;

            if (
                ! gameMap ||
                ! placementId ||
                ! this.world.getPartyMemberDefinition(definitionId)
            ) {
                return;
            }

            const assignment = gameMap.addPartyMemberAssignment(
                placementId,
                definitionId
            );
            if (assignment) {
                this.updateMapEntityInspector();
            }
        });

        const $party = document.getElementById("mapEntityParty");
        $party?.addEventListener("click", event => {
            const $button = event.target.closest(
                "button[data-party-action][data-party-assignment-id]"
            );
            if (! $button) {
                return;
            }

            const placementId = this.getMapEntityInspectorPlacementId();
            const gameMap = this.getMapEntityInspectorMap();
            if (! gameMap || ! placementId) {
                return;
            }

            const assignmentId = $button.dataset.partyAssignmentId;
            const action = $button.dataset.partyAction;
            let changed = false;

            if (action === "remove") {
                changed = gameMap.removePartyMemberAssignment(
                    placementId,
                    assignmentId
                );
            } else if (action === "move-up") {
                changed = gameMap.movePartyMemberAssignment(
                    placementId,
                    assignmentId,
                    -1
                );
            } else if (action === "move-down") {
                changed = gameMap.movePartyMemberAssignment(
                    placementId,
                    assignmentId,
                    1
                );
            }

            if (changed) {
                this.updateMapEntityInspector();
            }
        });

        const $remove = document.getElementById("removeMapEntity");
        if (! $remove) {
            return;
        }

        $remove.addEventListener("click", () => {
            this.removeSelectedEntityPlacement();
        });
    },

    initializeMapEntranceControls() {
        const $direction = document.getElementById("mapEntranceDirection");
        const $set = document.getElementById("setMapEntrance");
        const $selection = document.getElementById("mapEntranceSelection");
        const $newLabel = document.getElementById("mapEntranceNewLabel");
        const $add = document.getElementById("addMapEntrance");
        const $remove = document.getElementById("removeMapEntrance");
        if (! $direction || ! $set || ! $selection) {
            return;
        }

        $selection.addEventListener("change", event => {
            const label = event.currentTarget.value || null;
            this.mapEditing.entrance.label = label;
            const point = this.getCurrentMap()?.getEntrance(label);
            this.mapEditing.entrance.direction = point?.direction ?? null;
            this.mapEditing.entrance.isSelecting = false;
            this.updateMapEntranceControls();
        });
        $add.addEventListener("click", () => {
            const label = $newLabel.value.trim();
            const gameMap = this.getCurrentMap();
            const point = gameMap?.getEntrance();
            if (! gameMap || gameMap.getEntrance(label) ||
                ! gameMap.setNamedEntrance(label, point.x, point.y)) {
                $newLabel.setCustomValidity(
                    "Use a unique label starting with a letter or underscore."
                );
                $newLabel.reportValidity();
                return;
            }
            $newLabel.setCustomValidity("");
            $newLabel.value = "";
            this.mapEditing.entrance.label = label;
            this.mapEditing.entrance.direction = null;
            this.renderMapCell(point.x, point.y);
            this.updateMapEntranceControls();
            this.updateWorldControls();
        });
        $newLabel.addEventListener("input", () => {
            $newLabel.setCustomValidity("");
        });
        $remove.addEventListener("click", () => {
            const label = this.mapEditing.entrance.label;
            const gameMap = this.getCurrentMap();
            const point = gameMap?.getEntrance(label);
            if (! label || ! gameMap.removeNamedEntrance(label)) {
                return;
            }
            if (this.world.startingLocation?.mapId === gameMap.id &&
                this.world.startingLocation.entranceId === label) {
                this.world.startingLocation.entranceId = null;
            }
            this.mapEditing.entrance.label = null;
            this.mapEditing.entrance.direction = gameMap.getEntrance().direction;
            this.renderMapCell(point.x, point.y);
            this.updateMapEntranceControls();
            this.updateWorldControls();
        });
        $direction.addEventListener("change", event => {
            const label = this.mapEditing.entrance.label;
            const direction = event.currentTarget.value === "" ? null :
                Number.parseInt(event.currentTarget.value, 10);
            const point = this.getCurrentMap()?.getEntrance(label);
            const valid = point && (label === null
                ? this.getCurrentMap().setEntrance(point.x, point.y,
                    direction)
                : this.getCurrentMap().setNamedEntrance(label,
                    point.x, point.y, direction));
            if (! valid) {
                return;
            }
            this.mapEditing.entrance.direction = direction;
            this.renderMapCell(point.x, point.y);
            this.updateMapEntranceControls();
        });
        $set.addEventListener("click", () => {
            const state = this.mapEditing.entrance;
            state.isSelecting = ! state.isSelecting;
            this.clearMapBrushPreview();
            this.updateMapEntranceControls();
        });
        this.updateMapEntranceControls();
    },

    setMapEntranceAt(x, y) {
        const gameMap = this.getCurrentMap();
        const state = this.mapEditing.entrance;
        const previous = gameMap?.getEntrance(state.label);
        const updated = state.label === null
            ? gameMap?.setEntrance(x, y, state.direction)
            : gameMap?.setNamedEntrance(state.label, x, y,
                state.direction);
        if (! updated) {
            this.updateMapEntranceControls();
            return false;
        }
        state.isSelecting = false;
        if (previous.x !== x || previous.y !== y) {
            this.renderMapCell(previous.x, previous.y);
        }
        this.renderMapCell(x, y);
        this.updateMapEntranceControls();
        return true;
    },

    updateMapEntranceControls() {
        this.updateMapInteractionModeStatus();
        const $controls = document.getElementById("mapEntranceControls");
        const $status = document.getElementById("mapEntranceStatus");
        const $direction = document.getElementById("mapEntranceDirection");
        const $selection = document.getElementById("mapEntranceSelection");
        const $remove = document.getElementById("removeMapEntrance");
        const $set = document.getElementById("setMapEntrance");
        const $hint = document.getElementById("mapEntranceHint");
        const gameMap = this.getCurrentMap();
        if (! $controls || ! $status || ! $direction || ! $selection ||
            ! $remove || ! $set || ! $hint) {
            return;
        }
        const $map = document.getElementById("map");
        $controls.hidden = ! gameMap;
        if (! gameMap) {
            $map?.removeAttribute("data-setting-entrance");
            return;
        }
        $selection.replaceChildren();
        for (const label of [null,
            ...Object.keys(gameMap.getNamedEntrances())]) {
            const $option = document.createElement("option");
            $option.value = label ?? "";
            $option.textContent = label ?? "Default";
            $selection.append($option);
        }
        const selected = this.mapEditing.entrance;
        if (! gameMap.getEntrance(selected.label)) {
            selected.label = null;
        }
        $selection.value = selected.label ?? "";
        $remove.disabled = selected.label === null;
        const entrance = gameMap.getEntrance(selected.label);
        const direction = this.mapDirections[entrance.direction];
        $status.value = `(${entrance.x}, ${entrance.y})` +
            (direction ? `, facing ${direction.name}` : ", keep facing");
        $direction.querySelector('option[value=""]').hidden =
            selected.label === null;
        $direction.value = selected.direction === null ? "" :
            String(selected.direction);
        $set.textContent = selected.isSelecting ? "Cancel" : "Set Entrance";
        $set.setAttribute("aria-pressed", String(selected.isSelecting));
        if ($map) {
            $map.dataset.settingEntrance = String(selected.isSelecting);
        }
        $hint.textContent = selected.isSelecting
            ? "Select a floor cell. Wall cells cannot be entrances."
            : "Set the selected entrance on a walkable cell.";
        this.updateMapInteractionModeStatus();
    },

    removeSelectedEntityPlacement({ recordHistory = true } = {}) {
        const gameMap = this.getCurrentMap();
        const placementId = this.mapSelection.entityPlacementId;
        if (! gameMap || ! placementId) {
            return false;
        }

        const placement = gameMap.getEntityPlacement(placementId);
        if (! placement) {
            return false;
        }

        const { x, y } = placement;
        const placementsBefore = recordHistory
            ? this.getMapPlacementData(gameMap) : null;
        const selectionBefore = recordHistory
            ? this.captureMapSelectionState() : null;
        if (! gameMap.removeEntityPlacement(placementId)) {
            return false;
        }

        const remainingPlacements = gameMap.getEntityPlacementsAt(x, y);
        const nextPlacement = remainingPlacements.at(-1) ?? null;
        this.mapSelection.entityPlacementId = nextPlacement?.id ?? null;

        this.renderMapCell(x, y);
        this.refreshMapCellInspector(x, y);
        this.updateMapEntityInspector();
        this.queueTestPreviewWorldUpdate();
        this.scheduleInformationArchitectureUpdate?.();
        if (recordHistory) {
            this.recordMapEditTransaction({
                kind: "entity-remove",
                label: "Remove entity placement",
                maps: [{
                    mapId: gameMap.id,
                    before: [],
                    after: [],
                    placementsBefore,
                    placementsAfter: this.getMapPlacementData(gameMap),
                }],
                selectionBefore,
                selectionAfter: this.captureMapSelectionState(),
            });
        }
        return true;
    },

    updateMapEntityPlacementSelector() {
        const $control = document.getElementById("mapEntityPlacementControl");
        const $select = document.getElementById("mapEntityPlacement");
        const gameMap = this.getCurrentMap();
        const { x, y } = this.mapSelection;

        if (! $control || ! $select || ! gameMap?.inBounds(x, y)) {
            return;
        }

        const placements = gameMap.getEntityPlacementsAt(x, y);
        $select.replaceChildren();

        if (placements.length <= 1) {
            $control.hidden = true;
            return;
        }

        $control.hidden = false;

        for (const placement of placements) {
            const definition =
                this.world.getEntityDefinition(placement.definitionId);
            const $option = document.createElement("option");
            $option.value = placement.id;

            const name = definition?.name ?? placement.definitionId;
            $option.textContent = `${name} (${placement.id})`;
            $option.selected =
                placement.id === this.mapSelection.entityPlacementId;

            $select.appendChild($option);
        }
    },

    setPrimaryMapBrush(brush) {
        this.mapEditing.brushes.primary = structuredClone(brush);
    },

    isMapTabActive() {
        return Boolean(document.getElementById("tabMap")?.checked);
    },

    getMapEffectiveOperation(tool = this.mapEditing.tool, invert = false) {
        if (invert && tool === "brush") {
            return "erase";
        }
        if (invert && tool === "eraser") {
            return "paint";
        }
        return {
            select: "select",
            brush: "paint",
            eraser: "erase",
            eyedropper: "sample",
            bucket: invert ? "region-erase" : "region-fill",
            wand: "region-select",
        }[tool] ?? null;
    },

    createMapOperationContext({
        tool = this.mapEditing.tool,
        invert = false,
        layer = this.mapEditing.layer,
        fullStrength = false,
        selectionAction = "replace",
    } = {}) {
        const operation = !this.isMapToolSupportedForLayer(layer, tool)
            ? null : fullStrength
            ? "clear"
            : this.getMapEffectiveOperation(tool, invert);
        const primaryBrush = this.mapEditing.brushes.primary;
        return {
            operation,
            layer,
            fullStrength,
            ...(operation === "region-select" ? { selectionAction } : {}),
            brush: ["paint", "region-fill"].includes(operation) &&
                primaryBrush?.layer === layer
                ? structuredClone(primaryBrush)
                : null,
            ...(layer === "terrain" ? {
                terrain: {
                    target: this.getTerrainEditingTarget(),
                    wallFace: this.mapEditing.terrain.wallFace,
                    selectedTextureIds: [...this.getTerrainTexturePalette()],
                    boundary: this.mapEditing.regionSettings.terrainBoundary,
                },
            } : {}),
        };
    },

    applyMapOperation(x, y, context) {
        const layer = context?.layer ?? this.mapEditing.layer;
        const tool = context?.tool ?? ({ select: "select", paint: "brush",
            erase: "eraser", clear: "eraser", sample: "eyedropper",
            "region-fill": "bucket", "region-erase": "bucket", "region-select": "wand" })[context?.operation];
        if (!this.isMapToolSupportedForLayer(layer, tool)) return false;
        if (layer === "waypoints") return this.applySpatialMapOperation?.(x, y, context) ?? false;
        switch (context?.operation) {
            case "select":
                return this.selectMapCell(x, y);

            case "paint":
                return this.applyMapBrush(x, y, context.brush, context);

            case "erase":
                return this.applyMapEraser(x, y, context.layer, context);

            case "sample":
                return this.applyMapEyedropper(x, y);

            case "clear":
                return this.clearMapFootprint(x, y, context);

            case "region-fill":
            case "region-erase":
                return this.applyMapRegionFill(x, y, context);

            case "region-select":
                return this.applyMapRegionSelection(x, y, context);

            default:
                console.warn("Unknown map editing operation", context);
                return false;
        }
    },

    applyMapTool(x, y) {
        return this.applyMapOperation(
            x,
            y,
            this.mapEditGesture?.terrainContext ?? this.createMapOperationContext()
        );
    },

    applyOrdinaryMapSelection(x, y) {
        const selected = this.selectMapCell(x, y);
        const cleared = this.clearMapRegionSelection();
        return selected || cleared;
    },

    applyMapToolStroke(
        startCoordinate,
        endCoordinate,
        operationContext = this.createMapOperationContext()
    ) {
        const coordinates = this.getMapLineCoordinates(
            startCoordinate.x,
            startCoordinate.y,
            endCoordinate.x,
            endCoordinate.y
        );

        const strokeCoordinates = coordinates.slice(1);
        const isTerrainStroke = operationContext?.layer === "terrain" &&
            ["paint", "erase"].includes(operationContext.operation);
        if (isTerrainStroke) {
            return this.applyTerrainOperationAtCenters(
                strokeCoordinates,
                operationContext
            );
        }

        // The first coordinate was already painted by the previous event
        for (const coordinate of strokeCoordinates) {
            this.applyMapOperation(
                coordinate.x,
                coordinate.y,
                operationContext
            );
        }
    },

    findMapRegion(x, y, context = null) {
        const gameMap = this.getCurrentMap();
        if (! gameMap || typeof MapRegionMatcher === "undefined") {
            return { coordinates: [], count: 0, domain: "invalid" };
        }
        return MapRegionMatcher.find({
            gameMap,
            startX: x,
            startY: y,
            layer: this.mapEditing.layer,
            surface: context?.terrain?.target ?? this.getTerrainEditingTarget(),
            wallFace: context?.terrain?.wallFace ?? this.mapEditing.terrain.wallFace,
            boundary: context?.terrain?.boundary,
            selectedTextureIds: context?.terrain?.selectedTextureIds,
            mode: this.mapEditing.regionSettings.mode,
            connectivity: this.mapEditing.regionSettings.connectivity,
            stopAtWalls: this.mapEditing.regionSettings.stopAtWalls,
            matchBy: this.mapEditing.regionSettings.matchBy[
                this.mapEditing.layer
            ],
            tolerance: this.mapEditing.regionSettings.tolerance[
                this.mapEditing.layer
            ],
        });
    },

    applyMapRegionFill(x, y, context) {
        const gameMap = this.getCurrentMap();
        if (! gameMap || context.layer === "entities") {
            this.announceMapEditingStatus(
                "Paint Bucket is unavailable for Entities."
            );
            return false;
        }
        const selectedCoordinates =
            this.getMapRegionSelectionCoordinates(gameMap);
        const fillingSelection = selectedCoordinates.length > 0;
        if (fillingSelection &&
            ! this.isMapCellEligibleForPainting(x, y, gameMap)) {
            this.announceMapEditingStatus(
                "Start the Paint Bucket inside the active selection."
            );
            return false;
        }
        const region = fillingSelection
            ? {
                coordinates: selectedCoordinates,
                count: selectedCoordinates.length,
                domain: "selection",
            }
            : this.findMapRegion(x, y, context);
        if (region.count === 0) {
            const message = region.domain === "selected-texture-boundary"
                ? "This cell already has a selected texture; start inside the boundary."
                : context.layer === "terrain" &&
                this.getTerrainEditingTarget() === "wall"
                ? "Start a wall fill on an existing wall."
                : "No matching cells found.";
            this.announceMapEditingStatus(message);
            return false;
        }
        const erasing = context.operation === "region-erase";
        const terrainContext = {
            operation: erasing ? "erase" : "paint",
            layer: "terrain",
            brush: context.brush,
        };
        if (context.layer === "terrain" &&
            ! this.validateTerrainOperationTexture(
                terrainContext, region.coordinates)) return false;
        const texturePlan = context.layer === "terrain" && ! erasing
            ? this.planTerrainTextures(region.coordinates, context.brush)
            : null;

        const before = [];
        let skipped = 0;
        for (const coordinate of region.coordinates) {
            const { x: cellX, y: cellY } = coordinate;
            const cell = gameMap.getCell(cellX, cellY);
            if (context.layer === "terrain" && erasing &&
                this.getTerrainEditingTarget() === "wall" &&
                (this.isMapPerimeter(cellX, cellY) ||
                    this.isMapEntrance(cellX, cellY))) {
                skipped++;
                continue;
            }
            const snapshot = cell.toData();
            let changed = false;
            if (context.layer === "terrain") {
                changed = erasing
                    ? this.eraseTerrainMutation(cellX, cellY,
                        { textureValidated: true })
                    : this.applyTerrainBrushMutation(cellX, cellY,
                        this.terrainBrushWithTexture(context.brush,
                            texturePlan?.get(`${cellX},${cellY}`)),
                        { textureValidated: true });
            } else {
                changed = this.applyMapRegionEffectMutation(
                    cellX, cellY, context.layer, context.brush, erasing
                );
            }
            if (changed) before.push({ x: cellX, y: cellY, cell: snapshot });
        }
        if (before.length === 0) {
            this.announceMapEditingStatus(skipped
                ? `No eligible cells changed; ${skipped} protected skipped.`
                : fillingSelection
                    ? "The selection already has the requested values."
                    : "The matched region already has the requested values.");
            return false;
        }
        const after = before.map(entry => ({
            x: entry.x,
            y: entry.y,
            cell: gameMap.getCell(entry.x, entry.y).toData(),
        }));
        this.recordMapEditTransaction({
            mapId: gameMap.id,
            label: `${erasing ? "Clear" : "Fill"} ${context.layer}`,
            before,
            after,
        });
        this.finishMapTerrainOperation(before, { deferControlRefresh: false });
        const target = context.layer === "terrain"
            ? this.getTerrainEditingTarget() : context.layer;
        this.announceMapEditingStatus(
            `${erasing ? "Cleared" : "Filled"} ${before.length} ` +
            `${target} cell${before.length === 1 ? "" : "s"} ` +
            `(${region.domain})${skipped ? `; ${skipped} protected skipped` : ""}.`
        );
        return true;
    },

    applyMapRegionEffectMutation(x, y, layer, brush, erasing) {
        const gameMap = this.getCurrentMap();
        const cell = gameMap?.getCell(x, y);
        if (! cell) return false;
        let properties = null;
        if (layer === "lighting") {
            properties = { ambientLight: erasing
                ? { r: 0, g: 0, b: 0 }
                : structuredClone(brush?.value?.ambientLight) };
        } else if (layer === "fog") {
            properties = erasing
                ? { fogDensity: 0 }
                : { fogDensity: brush?.value?.fogDensity,
                    fogColor: structuredClone(brush?.value?.fogColor) };
        } else if (layer === "particles") {
            properties = erasing
                ? { atmosphericParticles: { density: 0 } }
                : { atmosphericParticles: structuredClone(
                    brush?.value?.atmosphericParticles) };
        }
        if (! properties || Object.values(properties).some(
            value => value === undefined)) return false;
        const before = JSON.stringify(cell.toData());
        gameMap.updateCell(x, y, properties);
        return before !== JSON.stringify(gameMap.getCell(x, y).toData());
    },

    beginMapEditGesture(context = {}) {
        if (this.mapEditGesture || context.layer === "entities" ||
            ! ["paint", "erase", "clear"].includes(context.operation)) {
            return false;
        }
        const gameMap = this.getCurrentMap();
        if (! gameMap) return false;
        this.mapEditGesture = {
            mapId: gameMap.id,
            label: `${context.operation === "paint" ? "Paint" : "Erase"} ` +
                context.layer,
            before: new Map(),
            terrainTextures: new Map(),
            terrainContext: context.layer === "terrain" &&
                context.operation === "paint" ? structuredClone(context) : null,
        };
        return true;
    },

    captureMapEditGestureCell(x, y) {
        const gesture = this.mapEditGesture;
        const gameMap = this.getCurrentMap();
        if (! gesture || gesture.mapId !== gameMap?.id ||
            ! gameMap.inBounds(x, y)) return false;
        const key = `${x},${y}`;
        if (! gesture.before.has(key)) {
            gesture.before.set(key, {
                x, y, cell: gameMap.getCell(x, y).toData(),
            });
        }
        return true;
    },

    commitMapEditGesture() {
        const gesture = this.mapEditGesture;
        this.mapEditGesture = null;
        const gameMap = this.world.getMap(gesture?.mapId);
        if (! gesture || ! gameMap) return false;
        const before = [];
        const after = [];
        for (const entry of gesture.before.values()) {
            const finalCell = gameMap.getCell(entry.x, entry.y)?.toData();
            if (! finalCell || JSON.stringify(entry.cell) ===
                JSON.stringify(finalCell)) continue;
            before.push(entry);
            after.push({ x: entry.x, y: entry.y, cell: finalCell });
        }
        if (before.length === 0) return false;
        this.recordMapEditTransaction({
            mapId: gesture.mapId,
            label: gesture.label,
            before,
            after,
        });
        return true;
    },

    recordMapEditTransaction(transaction) {
        const history = this.mapEditHistory;
        const bytes = JSON.stringify(transaction).length * 2;
        transaction.bytes = bytes;
        history.redo = [];
        history.undo.push(transaction);
        history.bytes += bytes;
        while (history.undo.length > history.maximumOperations ||
            (history.bytes > history.maximumBytes &&
                history.undo.length > 1)) {
            history.bytes -= history.undo.shift()?.bytes ?? 0;
        }
    },

    clearMapEditHistory() {
        this.mapEditGesture = null;
        this.mapEditHistory.undo = [];
        this.mapEditHistory.redo = [];
        this.mapEditHistory.bytes = 0;
    },

    restoreMapEditTransaction(transaction, property) {
        if (transaction?.type === "spatial") {
            return this.restoreSpatialEditTransaction(transaction, property);
        }
        if (Array.isArray(transaction?.maps)) {
            if (! ["before", "after"].includes(property)) return false;
            const expectedProperty = property === "before" ? "after" : "before";
            const placementProperty = property === "before"
                ? "placementsBefore" : "placementsAfter";
            const expectedPlacementProperty = property === "before"
                ? "placementsAfter" : "placementsBefore";
            const selectionProperty = property === "before"
                ? "selectionBefore" : "selectionAfter";
            const targetSelection = transaction[selectionProperty];
            const prepared = [];
            const placementIds = new Set();
            const assignmentIds = new Set();
            for (const state of transaction.maps) {
                const gameMap = this.world.getMap(state.mapId);
                if (! gameMap) return false;
                const cells = state[property] ?? [];
                const expectedCells = new Map((state[expectedProperty] ?? [])
                    .map(entry => [`${entry.x},${entry.y}`, entry]));
                const cellProperties = Object.hasOwn(state, "cellProperties")
                    ? state.cellProperties : null;
                if (cellProperties !== null &&
                    (! Array.isArray(cellProperties) ||
                    cellProperties.some(item => typeof item !== "string"))) {
                    return false;
                }
                const placementsChanged = Object.hasOwn(
                    state, placementProperty);
                const placements = placementsChanged
                    ? state[placementProperty] : null;
                if (cells.some(entry => ! gameMap.inBounds(entry.x, entry.y)) ||
                    placementsChanged && (! Array.isArray(placements) ||
                    placements.some(placement =>
                        ! gameMap.inBounds(placement.x, placement.y) ||
                        ! this.world.getEntityDefinition(
                            placement.definitionId)))) return false;
                for (const placement of placements ?? []) {
                    if (placementIds.has(`${gameMap.id}:${placement.id}`)) {
                        return false;
                    }
                    placementIds.add(`${gameMap.id}:${placement.id}`);
                    for (const assignment of placement.party ?? []) {
                        const assignmentKey = `${gameMap.id}:${assignment.id}`;
                        if (assignmentIds.has(assignmentKey) ||
                            ! this.world.getPartyMemberDefinition(
                                assignment.definitionId)) return false;
                        assignmentIds.add(assignmentKey);
                    }
                }
                if (placementsChanged && JSON.stringify(
                    this.getMapPlacementData(gameMap)) !== JSON.stringify(
                    state[expectedPlacementProperty])) {
                    this.announceMapEditingStatus(
                        "Undo/redo stopped because entity placements changed outside history."
                    );
                    return false;
                }
                const preparedCells = [];
                for (const entry of cells) {
                    const expected = expectedCells.get(`${entry.x},${entry.y}`);
                    if (! expected) return false;
                    const current = gameMap.getCell(entry.x, entry.y).toData();
                    if (! this.mapSelectionCellPatchMatches(
                        current, expected.cell, cellProperties)) {
                        this.announceMapEditingStatus(
                            "Undo/redo stopped because a changed map layer no longer matches history."
                        );
                        return false;
                    }
                    const target = this.mergeMapSelectionCellPatch(
                        current, entry.cell, cellProperties);
                    if (cellProperties === null ||
                        cellProperties.includes("type")) {
                        for (const textureId of [target.floorTextureId,
                            target.ceilingTextureId,
                            ...Object.values(target.wallTextureIds ?? {})]) {
                            if (textureId !== null &&
                                ! this.world.getTextureDefinition(textureId)) {
                                return false;
                            }
                        }
                        const isEntrance = [gameMap.getEntrance(),
                            ...Object.values(gameMap.getNamedEntrances())].some(
                            entrance => entrance.x === entry.x &&
                                entrance.y === entry.y);
                        if (isEntrance && target.isWall) return false;
                        if (this.isMapPerimeterFor(gameMap, entry.x, entry.y) &&
                            current.isWall && ! target.isWall) return false;
                    }
                    preparedCells.push({ x: entry.x, y: entry.y,
                        cell: target });
                }
                prepared.push({ gameMap, cells: preparedCells,
                    placementsChanged, placements,
                    rollbackCells: preparedCells.map(entry => ({
                        x: entry.x, y: entry.y,
                        cell: gameMap.getCell(entry.x, entry.y).toData() })),
                    rollbackPlacements: placementsChanged
                        ? this.getMapPlacementData(gameMap) : null,
                });
            }
            const selectionMap = targetSelection &&
                this.world.getMap(targetSelection.mapId);
            if (targetSelection && (! selectionMap ||
                targetSelection.width !== selectionMap.width ||
                targetSelection.height !== selectionMap.height ||
                targetSelection.mask?.length !==
                    selectionMap.width * selectionMap.height)) return false;
            const rollbackSelection = this.captureMapSelectionState();
            try {
                for (const state of prepared) {
                    for (const entry of state.cells) state.gameMap.setCell(
                        entry.x, entry.y, entry.cell.type, entry.cell);
                    if (state.placementsChanged &&
                        ! state.gameMap.replaceEntityPlacements(
                            state.placements)) throw new Error(
                            "Entity placements could not be restored.");
                }
                if (targetSelection &&
                    ! this.restoreMapSelectionState(targetSelection)) {
                    throw new Error("The map selection could not be restored.");
                }
            } catch (error) {
                for (const state of prepared.reverse()) {
                    for (const entry of state.rollbackCells) {
                        state.gameMap.setCell(entry.x, entry.y,
                            entry.cell.type, entry.cell);
                    }
                    if (state.placementsChanged) {
                        state.gameMap.replaceEntityPlacements(
                            state.rollbackPlacements);
                    }
                }
                if (rollbackSelection) {
                    this.restoreMapSelectionState(rollbackSelection);
                }
                this.announceMapEditingStatus(error.message);
                return false;
            }
            this.renderMap();
            this.updateMapCellInspector();
            this.updateMapEntityInspector();
            this.updateMapEntranceControls();
            this.queueTestPreviewWorldUpdate();
            this.scheduleInformationArchitectureUpdate?.();
            this.announceMapEditingStatus(
                `${property === "before" ? "Undid" : "Redid"} ${
                    transaction.label}.`
            );
            return true;
        }
        const gameMap = this.world.getMap(transaction?.mapId);
        if (! gameMap || ! ["before", "after"].includes(property)) return false;
        if (this.currentMapId !== transaction.mapId) this.selectMap(transaction.mapId);
        for (const entry of transaction[property]) {
            gameMap.setCell(entry.x, entry.y, entry.cell.type, entry.cell);
            this.renderMapCell(entry.x, entry.y);
        }
        this.updateMapCellInspector();
        this.updateMapEntranceControls();
        this.queueTestPreviewWorldUpdate();
        this.scheduleInformationArchitectureUpdate?.();
        this.announceMapEditingStatus(
            `${property === "before" ? "Undid" : "Redid"} ${transaction.label}.`
        );
        return true;
    },

    undoMapEdit() {
        const transaction = this.mapEditHistory.undo.pop();
        if (! transaction) return false;
        this.mapEditHistory.bytes -= transaction.bytes ?? 0;
        if (! this.restoreMapEditTransaction(transaction, "before")) {
            this.mapEditHistory.undo.push(transaction);
            this.mapEditHistory.bytes += transaction.bytes ?? 0;
            return false;
        }
        this.mapEditHistory.redo.push(transaction);
        return true;
    },

    redoMapEdit() {
        const transaction = this.mapEditHistory.redo.pop();
        if (! transaction) return false;
        if (! this.restoreMapEditTransaction(transaction, "after")) {
            this.mapEditHistory.redo.push(transaction);
            return false;
        }
        this.mapEditHistory.undo.push(transaction);
        this.mapEditHistory.bytes += transaction.bytes ?? 0;
        return true;
    },

    ensureMapRegionSelection() {
        const gameMap = this.getCurrentMap();
        const selection = this.mapRegionSelection;
        if (! gameMap) return null;
        if (selection.mapId !== gameMap.id || selection.width !== gameMap.width ||
            selection.height !== gameMap.height ||
            selection.mask?.length !== gameMap.width * gameMap.height) {
            selection.mapId = gameMap.id;
            selection.width = gameMap.width;
            selection.height = gameMap.height;
            selection.mask = new Uint8Array(gameMap.width * gameMap.height);
            selection.count = 0;
        }
        return selection;
    },

    isMapCellEligibleForPainting(x, y, gameMap = this.getCurrentMap()) {
        if (! gameMap?.inBounds(x, y)) return false;
        const selection = this.ensureMapRegionSelection();
        if (! selection?.count) return true;
        if (selection.mapId !== gameMap.id || selection.width !== gameMap.width ||
            selection.height !== gameMap.height) return false;
        return Boolean(selection.mask[y * selection.width + x]);
    },

    getMapSelectionAction(event) {
        if (event?.ctrlKey || event?.metaKey) return "toggle";
        if (event?.altKey) return "subtract";
        if (event?.shiftKey) return "union";
        return "replace";
    },

    applyCoordinatesToMapRegionSelection(coordinates, action = "replace") {
        const selection = this.ensureMapRegionSelection();
        if (! selection) return false;
        const previous = selection.mask.slice();
        if (action === "replace") selection.mask.fill(0);
        for (const { x, y } of coordinates) {
            if (x < 0 || y < 0 || x >= selection.width ||
                y >= selection.height) continue;
            const index = y * selection.width + x;
            if (action === "subtract") selection.mask[index] = 0;
            else if (action === "toggle") selection.mask[index] ^= 1;
            else selection.mask[index] = 1;
        }
        let changed = false;
        let count = 0;
        for (let index = 0; index < selection.mask.length; index++) {
            count += selection.mask[index];
            changed = changed || selection.mask[index] !== previous[index];
        }
        selection.count = count;
        if (changed) this.renderMapRegionSelection();
        this.updateMapRegionSelectionStatus();
        return changed;
    },

    applyMapRegionSelection(x, y, context = {}) {
        const region = this.findMapRegion(x, y);
        const changed = this.applyCoordinatesToMapRegionSelection(
            region.coordinates, context.selectionAction
        );
        this.announceMapEditingStatus(
            `Selected ${this.mapRegionSelection.count} cell${
                this.mapRegionSelection.count === 1 ? "" : "s"} ` +
            `(${region.domain}).`
        );
        return changed;
    },

    selectAllMapRegion() {
        const gameMap = this.getCurrentMap();
        if (! gameMap) return false;
        const coordinates = [];
        for (let y = 0; y < gameMap.height; y++) {
            for (let x = 0; x < gameMap.width; x++) coordinates.push({ x, y });
        }
        return this.applyCoordinatesToMapRegionSelection(coordinates);
    },

    clearMapRegionSelection({ render = true } = {}) {
        const selection = this.mapRegionSelection;
        const hadSelection = selection.count > 0;
        selection.mask?.fill(0);
        selection.count = 0;
        if (render && hadSelection) this.renderMapRegionSelection();
        this.updateMapRegionSelectionStatus();
        return hadSelection;
    },

    resetMapRegionSelection() {
        this.clearMapRectangleSelectionPreview();
        this.mapSelectionGesture = null;
        this.mapRegionSelection = {
            mapId: null, width: 0, height: 0, mask: null, count: 0,
        };
        this.updateMapRegionSelectionStatus();
    },

    openMapSelectionContextMenu(x = null, y = null) {
        const $menu = document.getElementById("mapSelectionContextMenu");
        const $map = document.getElementById("map");
        if (! $menu || ! $map || this.mapEditing.tool !== "select") {
            return false;
        }
        const bounds = $map.getBoundingClientRect();
        $menu.hidden = false;
        $menu.style.left = `${x ?? bounds.left + 16}px`;
        $menu.style.top = `${y ?? bounds.top + 16}px`;
        this.updateMapSelectionContentsControls();
        const menuBounds = $menu.getBoundingClientRect();
        $menu.style.left = `${Math.max(0, Math.min(
            Number.parseFloat($menu.style.left),
            window.innerWidth - menuBounds.width
        ))}px`;
        $menu.style.top = `${Math.max(0, Math.min(
            Number.parseFloat($menu.style.top),
            window.innerHeight - menuBounds.height
        ))}px`;
        $menu.querySelector("button:not(:disabled)")?.focus();
        return true;
    },

    closeMapSelectionContextMenu() {
        const $menu = document.getElementById("mapSelectionContextMenu");
        if (! $menu || $menu.hidden) return false;
        $menu.hidden = true;
        return true;
    },

    updateMapRegionSelectionStatus({ refreshRegionControls = true,
        skipContentsControls = false } = {}) {
        const count = this.mapRegionSelection.count || 0;
        const $count = document.getElementById("mapRegionSelectionCount");
        const $separator = document.getElementById(
            "editorStatusSelectionSeparator");
        if ($count) {
            const layer = this.mapEditing.layer;
            const layerName = layer.charAt(0).toUpperCase() + layer.slice(1);
            $count.value = `${count} selected · ${
                this.mapSelectionContentsScope === "all"
                    ? "All Layers"
                    : `Current Layer Only (${layerName})`}`;
            $count.hidden = count === 0 ||
                this.mapEditing.layer === "waypoints";
        }
        if ($separator) {
            $separator.hidden = count === 0 ||
                this.mapEditing.layer === "waypoints";
        }
        if (! skipContentsControls) this.updateMapSelectionContentsControls();
        if (refreshRegionControls) this.updateMapRegionControls();
    },

    renderMapRegionSelection() {
        const gameMap = this.getCurrentMap();
        const selection = this.ensureMapRegionSelection();
        const $map = document.getElementById("map");
        if (! gameMap || ! selection || ! $map) return;
        for (let y = 0; y < gameMap.height; y++) {
            for (let x = 0; x < gameMap.width; x++) {
                this.renderMapRegionSelectionCell(
                    x, y, $map.children[y * gameMap.width + x]
                );
            }
        }
    },

    renderMapRegionSelectionCell(x, y, $cell = null) {
        const selection = this.ensureMapRegionSelection();
        $cell ??= document.querySelector(
            `#map .cell[data-x="${x}"][data-y="${y}"]`
        );
        if (! selection || ! $cell) return;
        const selected = Boolean(selection.mask[y * selection.width + x]);
        $cell.classList.toggle("region-selected", selected);
        const neighborSelected = (nx, ny) => nx >= 0 && ny >= 0 &&
            nx < selection.width && ny < selection.height &&
            Boolean(selection.mask[ny * selection.width + nx]);
        $cell.classList.toggle("region-edge-north", selected &&
            ! neighborSelected(x, y - 1));
        $cell.classList.toggle("region-edge-east", selected &&
            ! neighborSelected(x + 1, y));
        $cell.classList.toggle("region-edge-south", selected &&
            ! neighborSelected(x, y + 1));
        $cell.classList.toggle("region-edge-west", selected &&
            ! neighborSelected(x - 1, y));
    },

    selectMapRectangle(start, end, action = "replace") {
        const coordinates = [];
        const left = Math.min(start.x, end.x);
        const right = Math.max(start.x, end.x);
        const top = Math.min(start.y, end.y);
        const bottom = Math.max(start.y, end.y);
        for (let y = top; y <= bottom; y++) {
            for (let x = left; x <= right; x++) coordinates.push({ x, y });
        }
        return this.applyCoordinatesToMapRegionSelection(coordinates, action);
    },

    updateMapRectangleSelectionPreview(current) {
        const gesture = this.mapSelectionGesture;
        const selection = this.ensureMapRegionSelection();
        const $map = document.getElementById("map");
        if (! gesture || gesture.cancelled || ! selection || ! $map) return;
        if (gesture.current.x === current.x &&
            gesture.current.y === current.y &&
            this.mapSelectionPreviewElements.size > 0) return;
        this.clearMapRectangleSelectionPreview();
        gesture.current = { ...current };
        const left = Math.min(gesture.start.x, current.x);
        const right = Math.max(gesture.start.x, current.x);
        const top = Math.min(gesture.start.y, current.y);
        const bottom = Math.max(gesture.start.y, current.y);
        for (let y = top; y <= bottom; y++) {
            for (let x = left; x <= right; x++) {
                const $cell = $map.children[y * selection.width + x];
                if (! $cell) continue;
                const selected = Boolean(
                    selection.mask[y * selection.width + x]
                );
                const removes = gesture.action === "subtract" ||
                    (gesture.action === "toggle" && selected);
                $cell.classList.add("selection-preview",
                    removes ? "selection-preview-remove" :
                        "selection-preview-add");
                this.mapSelectionPreviewElements.add($cell);
            }
        }
    },

    clearMapRectangleSelectionPreview() {
        for (const $cell of this.mapSelectionPreviewElements) {
            $cell.classList.remove("selection-preview",
                "selection-preview-add", "selection-preview-remove");
        }
        this.mapSelectionPreviewElements.clear();
    },

    getMapLineCoordinates(startX, startY, endX, endY) {
        let x = startX;
        let y = startY;
        const deltaX = Math.abs(endX - startX);
        const deltaY = Math.abs(endY - startY);
        const stepX = Math.sign(endX - startX);
        const stepY = Math.sign(endY - startY);
        const doubledDeltaX = deltaX * 2;
        const doubledDeltaY = deltaY * 2;

        let error = deltaX - deltaY;
        const coordinates = [];
        const coordinateCount = deltaX + deltaY + 1;

        for (let i = 0; i < coordinateCount; i++) {
            coordinates.push({ x, y });

            if (x === endX && y === endY) {
                break;
            }

            if (error > 0) {
                x += stepX;
                error -= doubledDeltaY;
            } else {
                y += stepY;
                error += doubledDeltaX;
            }
        }

        return coordinates;
    },

    selectMapCell(x, y, {
        deferRefresh = false,
        entityPlacementId = undefined,
    } = {}) {
        const gameMap = this.getCurrentMap();
        if (! gameMap?.inBounds(x, y)) {
            return false;
        }

        const previousX = this.mapSelection.x;
        const previousY = this.mapSelection.y;
        const previousPlacementId = this.mapSelection.entityPlacementId;
        const coordinateDidNotMove = previousX === x && previousY === y;

        this.mapSelection.x = x;
        this.mapSelection.y = y;
        this.mapSelection.entityPlacementId = null;

        if (this.mapEditing.layer === "entities") {
            const placements = gameMap.getEntityPlacementsAt(x, y);
            const requestedPlacement = entityPlacementId === undefined
                ? null
                : placements.find(item => item.id === entityPlacementId) ??
                    null;
            const placement = entityPlacementId !== undefined
                ? requestedPlacement
                : coordinateDidNotMove
                    ? placements.find(item => item.id === previousPlacementId) ??
                    placements.at(-1) ?? null
                    : placements.at(-1) ?? null;
            this.mapSelection.entityPlacementId = placement?.id ?? null;
        } else if (entityPlacementId !== undefined) {
            const placement = gameMap.getEntityPlacement(entityPlacementId);
            if (placement?.x === x && placement.y === y) {
                this.mapSelection.entityPlacementId = placement.id;
            }
        }

        if (Number.isInteger(previousX) && Number.isInteger(previousY) &&
            ! coordinateDidNotMove) {
            this.renderMapCell(previousX, previousY);
        }

        this.renderMapCell(x, y);
        const selectionChanged = ! coordinateDidNotMove ||
            previousPlacementId !== this.mapSelection.entityPlacementId;
        if (! deferRefresh) {
            this.updateMapCellInspector();
            this.updateMapEntranceControls();
            this.updateMapEntityInspector();
        }
        this.updateMapRegionHelp();
        return selectionChanged;
    },

    updateMapEntityInspector() {
        const $inspector = document.getElementById("mapEntityInspector");
        const gameMap = this.getMapEntityInspectorMap();
        const placementId = this.getMapEntityInspectorPlacementId();
        if (! gameMap || ! placementId) {
            this.hideMapEntityInspector();
            return;
        }

        const placement = gameMap.getEntityPlacement(placementId);
        if (! placement) {
            this.hideMapEntityInspector();
            return;
        }

        if (! this.isEntityBrushEditing()) {
            this.updateMapEntityPlacementSelector();
        }
        const $placementControl = document.getElementById(
            "mapEntityPlacementControl");
        if (this.isEntityBrushEditing() && $placementControl) {
            $placementControl.hidden = true;
        }
        const $cellInspector = document.getElementById(
            "mapCellInspector");
        if ($cellInspector && this.isEntityBrushEditing()) {
            $cellInspector.hidden = true;
        }
        const $legend = $inspector.querySelector("legend");
        if ($legend) {
            $legend.textContent = this.isEntityBrushEditing()
                ? "Entity Brush" : "Entity";
        }
        const $remove = document.getElementById("removeMapEntity");
        if ($remove) {
            $remove.hidden = this.isEntityBrushEditing();
        }

        const definition =
            this.world.getEntityDefinition(placement.definitionId);
        $inspector.hidden = false;

        document.getElementById("mapEntityName").value =
            placement.properties.name ?? definition?.name ??
                placement.definitionId;
        const $id = document.getElementById("mapEntityId");
        $id.value = this.isEntityBrushEditing()
            ? this.mapEditing.entities.preferredId ?? "" : placement.id;
        $id.placeholder = this.isEntityBrushEditing()
            ? "Auto-generated for each placement" : "";
        const $idLabel = document.getElementById("mapEntityIdLabel");
        if ($idLabel) {
            $idLabel.textContent = this.isEntityBrushEditing()
                ? "Next placement ID" : "ID";
        }
        const $useAsBrush = document.getElementById(
            "useSelectedEntityAsBrush"
        );
        if ($useAsBrush) {
            $useAsBrush.hidden = this.mapEditing.layer !== "entities" ||
                this.mapEditing.tool !== "select";
        }
        document.getElementById("mapEntityDefinitionId").value =
            placement.definitionId;
        this.updateMapEntityTagsEditor(
            placement.properties.tags ?? definition?.tags ?? []
        );
        const movementAllowance = document.getElementById("mapEntityMovementAllowance");
        movementAllowance.value = placement.properties.movementAllowance ?? "";
        movementAllowance.placeholder = `Use definition (${definition?.movementAllowance ?? 1})`;
        const movementInterval = document.getElementById("mapEntityMovementInterval");
        movementInterval.value = placement.properties.realtimeMovement?.intervalMs ?? "";
        movementInterval.placeholder = definition?.realtimeMovement
            ? `Definition (${definition.realtimeMovement.intervalMs} ms)`
            : "500";
        this.updateMapEntityMovementTiming(placement, definition);
        document.getElementById("mapEntityDirection").value =
            placement.direction;
        const $sprite = document.getElementById("mapEntitySprite");
        $sprite.replaceChildren(
            new Option("Use definition sprites", "__inherit__"),
            new Option("No sprite", "")
        );
        for (const sprite of this.world.getSpriteDefinitions()) {
            $sprite.appendChild(new Option(sprite.name, sprite.id));
        }
        const spriteIds = placement.properties.spriteIds
            ? [...placement.properties.spriteIds] :
            (Object.hasOwn(placement.properties, "spriteId")
                ? placement.properties.spriteId
                    ? [placement.properties.spriteId] : [""]
                : ["__inherit__"]);
        if (spriteIds.length === 0) {
            spriteIds.push("");
        }
        for (const option of $sprite.options) {
            option.selected = spriteIds.includes(option.value);
        }

        this.updateMapEntityPartyInspector(placement);
        this.updateMapEntityInventoryInspector(placement);
        this.updateEntityScripts?.(placement);
        if (this.isEntityBrushEditing()) {
            const state = this.mapEditing.entities;
            state.partyConfigurationId = Object.hasOwn(
                placement, "partyConfigurationId")
                ? placement.partyConfigurationId : undefined;
            state.partyVariantId = placement.partyVariantId ?? null;
            this.updateEntityBrushPartyControls();
            this.syncEntityBrushPlacement();
        }
    },

    refreshMapEntityInventoryFromDefinitions() {
        if (typeof document === "undefined" ||
            typeof document.getElementById !== "function" || ! this.world) {
            return;
        }
        const $inspector = document.getElementById("mapEntityInspector");
        const placementId = this.getMapEntityInspectorPlacementId?.();
        const placement = this.getMapEntityInspectorMap?.()
            ?.getEntityPlacement(placementId);
        if (placement && $inspector && ! $inspector.hidden) {
            this.updateMapEntityInventoryInspector(placement);
        }
    },

    updateMapEntityInventoryInspector(placement) {
        const $inventory = document.getElementById("mapEntityInventory");
        if (! $inventory) {
            return;
        }
        $inventory.replaceChildren();

        const inherited = this.world.resolveEffectiveEntityInventory(
            placement, { includePlacementOverrides: false }
        );
        const effective = this.world.resolveEffectiveEntityInventory(
            placement
        );
        const overridden = placement.properties.inventory ?? {};
        const collections = [
            ["bitcoins", "Bitcoins", []],
            ["items", "Items", this.world.getItemDefinitions()],
            ["weapons", "Weapons", this.world.getWeaponDefinitions()],
            ["armor", "Armor", this.world.getArmorDefinitions()],
            ["rings", "Rings", this.world.getRingDefinitions()],
        ];

        const saveCategory = (category, value, enabled = true) => {
            const gameMap = this.getMapEntityInspectorMap();
            const current = gameMap?.getEntityPlacement(placement.id);
            if (! current) {
                return false;
            }
            const properties = structuredClone(current.properties);
            const inventory = structuredClone(properties.inventory ?? {});
            if (enabled) {
                inventory[category] = structuredClone(value);
            } else {
                delete inventory[category];
            }
            if (Object.keys(inventory).length) {
                properties.inventory = inventory;
            } else {
                delete properties.inventory;
            }
            if (! gameMap.updateEntityPlacement(placement.id, {
                properties,
            })) {
                return false;
            }
            this.updateMapEntityInventoryInspector(current);
            if (this.isEntityBrushEditing()) {
                this.syncEntityBrushPlacement();
            }
            return true;
        };

        for (const [category, label, definitions] of collections) {
            const hasOverride = Object.hasOwn(overridden, category);
            const $section = document.createElement("section");
            $section.className = "map-entity-inventory-category";
            $section.dataset.inventoryCategory = category;

            const $heading = document.createElement("h4");
            $heading.textContent = label;
            const $toggleLabel = document.createElement("label");
            $toggleLabel.className = "map-entity-inventory-override";
            const $toggle = document.createElement("input");
            $toggle.type = "checkbox";
            $toggle.checked = hasOverride;
            $toggle.setAttribute("aria-label", `Override ${label}`);
            $toggleLabel.append($toggle,
                document.createTextNode(" Override"));
            $toggle.addEventListener("change", () => {
                const value = hasOverride ? inherited[category] :
                    effective[category];
                if (! saveCategory(category, value, $toggle.checked)) {
                    $toggle.checked = hasOverride;
                }
            });
            const $headingRow = document.createElement("div");
            $headingRow.className = "map-entity-inventory-heading";
            $headingRow.append($heading, $toggleLabel);
            $section.appendChild($headingRow);

            if (category === "bitcoins") {
                const $amount = document.createElement("input");
                $amount.type = "number";
                $amount.min = "0";
                $amount.step = "1";
                $amount.value = String(effective.bitcoins);
                $amount.disabled = ! hasOverride;
                $amount.setAttribute("aria-label", "Bitcoins quantity");
                $amount.addEventListener("change", () => {
                    const quantity = $amount.valueAsNumber;
                    if (! Number.isSafeInteger(quantity) || quantity < 0 ||
                        ! saveCategory(category, quantity)) {
                        $amount.value = String(effective.bitcoins);
                        $amount.reportValidity();
                    }
                });
                $section.appendChild($amount);
                $inventory.appendChild($section);
                continue;
            }

            const contents = effective[category];
            const definitionsById = new Map(definitions.map(definition =>
                [definition.id, definition]
            ));
            const entries = Object.entries(contents).sort(([first],
                [second]) => {
                const firstName = definitionsById.get(first)?.name ?? first;
                const secondName = definitionsById.get(second)?.name ?? second;
                return firstName.localeCompare(secondName);
            });
            if (entries.length === 0) {
                const $empty = document.createElement("p");
                $empty.className = "empty-message";
                $empty.textContent = hasOverride
                    ? `No ${label.toLowerCase()} assigned.`
                    : `No inherited ${label.toLowerCase()}.`;
                $section.appendChild($empty);
            }
            for (const [id, quantity] of entries) {
                const $row = document.createElement("div");
                $row.className = "map-entity-inventory-row";
                const $name = document.createElement("span");
                $name.textContent = definitionsById.get(id)?.name ??
                    `Missing definition (${id})`;
                if (! hasOverride) {
                    const $quantity = document.createElement("span");
                    $quantity.textContent = `× ${quantity}`;
                    $row.append($name, $quantity);
                } else {
                    const $quantity = document.createElement("input");
                    $quantity.type = "number";
                    $quantity.min = "1";
                    $quantity.step = "1";
                    $quantity.value = String(quantity);
                    $quantity.setAttribute("aria-label", `${label} ${id}`);
                    $quantity.addEventListener("change", () => {
                        const next = $quantity.valueAsNumber;
                        if (! Number.isSafeInteger(next) || next < 1 ||
                            ! saveCategory(category, {
                                ...contents, [id]: next,
                            })) {
                            $quantity.value = String(quantity);
                            $quantity.reportValidity();
                        }
                    });
                    const $remove = document.createElement("button");
                    $remove.type = "button";
                    $remove.textContent = "×";
                    const entryLabel = this.getInventoryEntryLabel(category);
                    $remove.title = `Remove ${entryLabel}`;
                    $remove.setAttribute("aria-label", `Remove ${entryLabel} ${id}`);
                    $remove.addEventListener("click", () => {
                        const next = { ...contents };
                        delete next[id];
                        saveCategory(category, next);
                    });
                    $row.append($name, $quantity, $remove);
                }
                $section.appendChild($row);
            }
            const available = definitions.filter(definition =>
                ! Object.hasOwn(contents, definition.id)
            ).sort((a, b) => a.name.localeCompare(b.name));
            if (hasOverride && available.length > 0) {
                const $add = document.createElement("div");
                $add.className = "map-entity-inventory-add";
                const $select = document.createElement("select");
                $select.setAttribute("aria-label", `Add ${label}`);
                for (const definition of available) {
                    $select.appendChild(new Option(
                        `${definition.name} (${definition.id})`, definition.id
                    ));
                }
                const $quantity = document.createElement("input");
                $quantity.type = "number";
                $quantity.min = "1";
                $quantity.step = "1";
                $quantity.value = "1";
                $quantity.setAttribute("aria-label", `New ${label} quantity`);
                const $button = document.createElement("button");
                $button.type = "button";
                $button.textContent = "+";
                const entryLabel = this.getInventoryEntryLabel(category);
                $button.title = `Add ${entryLabel}`;
                $button.setAttribute("aria-label", `Add ${entryLabel}`);
                $button.addEventListener("click", () => {
                    const quantity = $quantity.valueAsNumber;
                    if (! $select.value || ! Number.isSafeInteger(quantity) ||
                        quantity < 1) {
                        $quantity.reportValidity();
                        return;
                    }
                    saveCategory(category, {
                        ...contents, [$select.value]: quantity,
                    });
                });
                $add.append($select, $quantity, $button);
                $section.appendChild($add);
            }
            $inventory.appendChild($section);
        }
    },

    updateMapEntityPartyInspector(placement) {
        this.clearPartyMemberScriptEditors?.();
        const $definition =
            document.getElementById("mapEntityPartyMemberDefinition");
        const $add = document.getElementById("addMapEntityPartyMember");
        const $party = document.getElementById("mapEntityParty");
        const $empty = document.getElementById("mapEntityPartyEmpty");
        const $configuration = document.getElementById(
            "mapEntityPartyConfiguration");
        const $variant = document.getElementById("mapEntityPartyVariant");
        const $override = document.getElementById("mapEntityOverrideParty");
        const $addContainer = document.getElementById("mapEntityPartyAdd");
        const $editConfiguration = document.getElementById(
            "editMapEntityPartyConfiguration");
        const $copyVariant = document.getElementById(
            "copyMapEntityPartyVariant");

        if (! $definition || ! $add || ! $party || ! $empty) {
            return;
        }

        const entityDefinition = this.world.getEntityDefinition(
            placement.definitionId);
        const configurationId = this.world.resolveEntityPartyConfigurationId(
            placement);
        const configurationDefinition =
            this.world.getPartyConfigurationDefinition(configurationId);
        const overrideParty = placement.overrideParty === true;
        if ($configuration) {
            $configuration.replaceChildren(
                new Option("Use Entity Default", "__inherit__"),
                new Option("None", "__none__")
            );
            for (const definition of
                this.world.getPartyConfigurationDefinitions()) {
                if (! this.world.validateEntityPlacementPartySelection(
                    placement.definitionId, definition.id)) continue;
                $configuration.appendChild(new Option(
                    `${definition.name} (${definition.id})`, definition.id));
            }
            $configuration.value = Object.hasOwn(
                placement, "partyConfigurationId")
                ? placement.partyConfigurationId === null
                    ? "__none__" : placement.partyConfigurationId
                : "__inherit__";
        }
        if ($variant) {
            $variant.replaceChildren();
            const $default = document.createElement("option");
            $default.value = "";
            $default.textContent = configurationDefinition?.variants[0]
                ? `Default (${configurationDefinition.variants[0].name})`
                : "Default";
            $variant.appendChild($default);
            for (const variant of configurationDefinition?.variants ?? []) {
                const $option = document.createElement("option");
                $option.value = variant.id;
                $option.textContent = variant.name;
                $variant.appendChild($option);
            }
            $variant.value = placement.partyVariantId ?? "";
            $variant.disabled = ! configurationDefinition;
        }
        if ($override) $override.checked = overrideParty;
        if ($addContainer) $addContainer.hidden = ! overrideParty;
        if ($editConfiguration) {
            $editConfiguration.disabled = ! configurationDefinition;
            $editConfiguration.dataset.configurationId =
                configurationDefinition?.id ?? "";
        }
        if ($copyVariant) {
            $copyVariant.hidden = ! overrideParty;
            $copyVariant.disabled = ! configurationDefinition;
        }

        const selectedDefinitionId = $definition.value;
        const definitions = this.world.getPartyMemberDefinitions()
            .slice()
            .sort((a, b) => a.name.localeCompare(b.name));
        const party = this.world.resolveEffectiveEntityParty(
            this.getMapEntityInspectorMap(), placement);
        const maximumPartyMembers = Math.min(
            GameMap.maximumPartyMembers,
            entityDefinition?.maxPartyMembers ?? GameMap.maximumPartyMembers
        );
        const partyIsFull = party.length >= maximumPartyMembers;

        $definition.replaceChildren();
        $add.title = "";

        if (definitions.length === 0) {
            const $option = document.createElement("option");
            $option.value = "";
            $option.textContent = "No party member definitions";
            $definition.appendChild($option);
            $definition.disabled = true;
            $add.disabled = true;
        } else {
            for (const definition of definitions) {
                const $option = document.createElement("option");
                $option.value = definition.id;
                $option.textContent =
                    `${definition.name} (${definition.id})`;
                $definition.appendChild($option);
            }

            const selectionStillExists = definitions.some(
                definition => definition.id === selectedDefinitionId
            );
            if (selectionStillExists) {
                $definition.value = selectedDefinitionId;
            }

            $definition.disabled = false;
            $add.disabled = partyIsFull;
            $add.title = partyIsFull
                ? `A party can have up to ${maximumPartyMembers} ` +
                    `members`
                : "";
        }

        $party.replaceChildren();
        $empty.hidden = party.length > 0;

        party.forEach((assignment, index) => {
            const definition =
                this.world.getPartyMemberDefinition(assignment.definitionId);
            const $item = document.createElement("li");
            const $row = document.createElement("div");
            const $name = document.createElement("span");
            const $actions = document.createElement("div");

            $name.classList.add("map-entity-party-member-name");
            const memberName = definition
                ? `${definition.name} (${definition.id})`
                : `Missing definition (${assignment.definitionId})`;
            $name.textContent = index === 0
                ? `Leader: ${memberName}`
                : memberName;

            $actions.classList.add("map-entity-party-member-actions");
            $actions.hidden = ! overrideParty;

            const actions = [
                {
                    name: "move-up",
                    label: "Up",
                    disabled: index === 0,
                },
                {
                    name: "move-down",
                    label: "Down",
                    disabled: index === party.length - 1,
                },
                { name: "remove", label: "Remove", disabled: false },
            ];

            for (const action of actions) {
                const $button = document.createElement("button");
                $button.type = "button";
                $button.dataset.partyAction = action.name;
                $button.dataset.partyAssignmentId = assignment.id;
                $button.textContent = action.label;
                $button.disabled = action.disabled;
                $button.setAttribute(
                    "aria-label",
                    `${action.label} ${definition?.name ??
                        assignment.definitionId}`
                );
                $actions.appendChild($button);
            }

            $row.append($name, $actions);
            $item.appendChild($row);
            $party.appendChild($item);
            if (overrideParty) {
                this.appendLearnedMovesEditor($item, () => assignment.overrides.learnedMoves,
                    entries => {
                        if (entries === undefined) delete assignment.overrides.learnedMoves;
                        else assignment.overrides.learnedMoves = entries;
                        return true;
                    }, { override: true, defaults: () => definition?.learnedMoves ?? [] });
                this.appendPartyMemberAssignmentScripts?.($item, placement,
                    assignment);
            }
        });
    },

    hideMapEntityInspector() {
        this.clearInstanceScriptWorkspace?.();
        this.clearPartyMemberScriptEditors?.();
        const $inspector = document.getElementById("mapEntityInspector");
        const $placementControl =
            document.getElementById("mapEntityPlacementControl");

        if ($inspector) {
            $inspector.hidden = true;
        }

        if ($placementControl) {
            $placementControl.hidden = true;
        }
    },

    updateMapCellInspector() {
        const gameMap = this.getCurrentMap();
        const { x, y } = this.mapSelection;
        if (! gameMap?.inBounds(x, y)) {
            return;
        }

        const cell = gameMap.getCell(x, y);
        const $inspector = document.getElementById("mapCellInspector");
        const $position = document.getElementById("mapCellPosition");
        const $type = document.getElementById("mapCellType");
        const $floor = document.getElementById("mapCellFloorTexture");
        const $ceiling = document.getElementById("mapCellCeilingTexture");
        const $wallTextures = document.getElementById("mapCellWallTextures");

        $inspector.hidden = false;
        $position.value = `${x}, ${y}`;
        $type.value = cell.type;
        $floor.value = cell.floorTextureId ?? "None";
        $ceiling.value = cell.ceilingTextureId ?? "None";
        $wallTextures.hidden = ! cell.isWall;

        const $ambientLight = document.getElementById("mapCellAmbientLight");
        const ambientLight = {
            r: this.clampUnitValue(Number(cell.ambientLight?.r) || 0),
            g: this.clampUnitValue(Number(cell.ambientLight?.g) || 0),
            b: this.clampUnitValue(Number(cell.ambientLight?.b) || 0),
        };
        const intensity = Math.max(
            ambientLight.r,
            ambientLight.g,
            ambientLight.b
        );

        $ambientLight.value =
            `${this.rgbToHex(ambientLight)} ` +
            `(${Math.round(intensity * 100)}%)`;
        const $ambientSwatch = document.getElementById(
            "mapCellAmbientLightSwatch"
        );
        if ($ambientSwatch) {
            $ambientSwatch.style.backgroundColor = this.rgbToHex(ambientLight);
        }

        const $fog = document.getElementById("mapCellFog");
        const fogColor = {
            r: this.clampUnitValue(Number(cell.fogColor?.r) || 0),
            g: this.clampUnitValue(Number(cell.fogColor?.g) || 0),
            b: this.clampUnitValue(Number(cell.fogColor?.b) || 0),
        };
        const fogDensity = this.clampUnitValue(Number(cell.fogDensity) || 0);
        $fog.value =
            `${this.rgbToHex(fogColor)} ` +
            `(${Math.round(fogDensity * 100)}%)`;
        const $fogOverlay = document.querySelector("#mapCellFogSwatch > span");
        if ($fogOverlay) {
            const channels = [fogColor.r, fogColor.g, fogColor.b]
                .map(value => Math.round(this.clampUnitValue(
                    Number(value) || 0
                ) * 255));
            $fogOverlay.style.backgroundColor =
                `rgba(${channels.join(", ")}, ${fogDensity})`;
        }

        const particles = cell.atmosphericParticles;
        const $particles = document.getElementById(
            "mapCellAtmosphericParticles"
        );
        $particles.value = particles.density <= 0
            ? "None"
            : `Density ${Math.round(particles.density * 100)}%, ` +
                `${this.rgbToHex(particles.color)}, size ` +
                `${particles.size.toFixed(1)}, speed ` +
                `${particles.verticalSpeed.toFixed(1)}`;

        if (! cell.isWall) {
            return;
        }

        for (const wallFace of this.wallFaces) {
            const $output = $wallTextures
                .querySelector(`[data-wall-texture="${wallFace}"]`);

            if ($output) {
                $output.value = cell.wallTextureIds[wallFace] ?? "None";
            }
        }
    },

    refreshMapCellInspector(x, y) {
        const isSelected =
            this.mapSelection.x === x &&
            this.mapSelection.y === y;

        if (! isSelected) {
            return;
        }

        this.updateMapCellInspector();
    },

    applyMapBrush(
        x,
        y,
        brush = this.mapEditing.brushes.primary,
        context = {}
    ) {
        if (typeof brush === "string") {
            brush = this.mapEditing.brushes[brush];
        }
        if (! brush) {
            return false;
        }

        if (brush.layer === "terrain") {
            return this.applyTerrainOperationAtCenters(
                [{ x, y }],
                { ...context, operation: "paint", layer: "terrain", brush }
            );
        }

        const footprint = this.getMapBrushFootprintForBrush(x, y, brush);
        let changed = false;
        for (const coordinate of footprint) {
            if (! this.isMapCellEligibleForPainting(
                coordinate.x, coordinate.y)) continue;
            changed = this.applyMapBrushAtCoordinate(
                coordinate.x,
                coordinate.y,
                brush,
                coordinate.strength
            ) || changed;
        }
        if (changed) {
            this.queueTestPreviewWorldUpdate();
            this.scheduleInformationArchitectureUpdate?.();
        }
        return changed;
    },

    applyMapEraser(
        x,
        y,
        layer = this.mapEditing.layer,
        context = {}
    ) {
        if (layer === "terrain") {
            return this.applyTerrainOperationAtCenters(
                [{ x, y }],
                { ...context, operation: "erase", layer: "terrain" }
            );
        }
        const footprint = this.getMapBrushFootprint(x, y);
        let changed = false;
        for (const coordinate of footprint) {
            if (! this.isMapCellEligibleForPainting(
                coordinate.x, coordinate.y)) continue;
            changed = this.applyMapEraserAtCoordinate(
                coordinate.x,
                coordinate.y,
                coordinate.strength,
                layer
            ) || changed;
        }
        if (changed) {
            this.queueTestPreviewWorldUpdate();
            this.scheduleInformationArchitectureUpdate?.();
        }
        return changed;
    },

    deleteSelectedMapContent() {
        const gameMap = this.getCurrentMap();
        if (! gameMap) return false;
        if (this.hasMapRegionDeleteTarget(gameMap)) {
            return this.deleteMapRegionSelection(gameMap);
        }
        const { x, y } = this.mapSelection;
        if (! gameMap.inBounds(x, y)) {
            return false;
        }

        const usesPaintingTool =
            this.mapEditing.tool === "brush" ||
            this.mapEditing.tool === "eraser";
        if (this.mapEditing.layer === "entities" && ! usesPaintingTool) {
            const placementId = this.mapSelection.entityPlacementId;
            const placement = placementId
                ? gameMap.getEntityPlacement(placementId)
                : null;
            if (! placement || placement.x !== x || placement.y !== y) {
                this.announceMapEditingStatus(
                    "Select an entity placement before deleting it."
                );
                return false;
            }
            const changed = this.removeSelectedEntityPlacement();
            if (changed) {
                this.finishMapClearOperation(x, y);
            }
            return changed;
        }

        return this.clearMapFootprint(x, y, {
            operation: "clear",
            layer: this.mapEditing.layer,
            fullStrength: true,
        });
    },

    hasMapRegionDeleteTarget(gameMap = this.getCurrentMap()) {
        if (! gameMap) return false;
        const selection = this.ensureMapRegionSelection();
        return Boolean(selection?.count && selection.mapId === gameMap.id &&
            selection.width === gameMap.width &&
            selection.height === gameMap.height);
    },

    getMapRegionSelectionCoordinates(gameMap = this.getCurrentMap()) {
        const selection = this.ensureMapRegionSelection();
        if (! gameMap || ! selection?.count ||
            selection.mapId !== gameMap.id ||
            selection.width !== gameMap.width ||
            selection.height !== gameMap.height) return [];
        const coordinates = [];
        for (let index = 0; index < selection.mask.length; index++) {
            if (! selection.mask[index]) continue;
            coordinates.push({
                x: index % selection.width,
                y: Math.floor(index / selection.width),
            });
        }
        return coordinates;
    },

    updateMapSelectionContentsControls() {
        const hasSelection = Boolean(
            this.getMapRegionSelectionCoordinates().length);
        const clipboardValid = this.mapSelectionClipboard?.worldId ===
            this.world?.id;
        const $copy = document.getElementById("copyMapSelection");
        const $cut = document.getElementById("cutMapSelection");
        const $paste = document.getElementById("pasteMapSelection");
        if ($copy) {
            $copy.disabled = ! hasSelection && ! this.getSelectedMapEntity();
        }
        if ($cut) $cut.disabled = ! hasSelection;
        if ($paste) $paste.disabled = ! clipboardValid;
        const $menu = document.getElementById("mapSelectionContextMenu");
        if ($menu) {
            const setDisabled = (command, disabled) => {
                const $button = $menu.querySelector(
                    `[data-selection-command="${command}"]`);
                if ($button) $button.disabled = disabled;
            };
            setDisabled("cut", ! hasSelection);
            setDisabled("copy", ! hasSelection &&
                ! this.getSelectedMapEntity());
            setDisabled("deselect", ! hasSelection);
            setDisabled("paste", ! clipboardValid);
            for (const [command, value] of [
                ["scope-all", "all"], ["scope-current", "current"],
            ]) {
                $menu.querySelector(`[data-selection-command="${command}"]`)
                    ?.setAttribute("aria-checked", String(
                        this.mapSelectionContentsScope === value));
            }
        }
        const $help = document.getElementById("mapSelectionContentsHelp");
        if ($help) {
            const scopeDescription = this.mapSelectionContentsScope === "all"
                ? "All Layers includes Terrain, effects, and entities; " +
                    "destination entities remain stacked."
                : `Current Layer Only uses ${this.mapEditing.layer}.`;
            $help.textContent = `${scopeDescription} Drag inside to move; ` +
                "drag outside to make a rectangle. Shift/Ctrl/Alt changes " +
                "membership. Cut/Copy capture the exact shape, and Paste " +
                "applies it immediately at the selection or cursor. " +
                "Entrances stay fixed and may " +
                "block Terrain changes.";
        }
        this.setRadioControlValue?.("map-selection-content-scope",
            this.mapSelectionContentsScope);
        this.updateMapRegionSelectionStatus?.({
            refreshRegionControls: false,
            skipContentsControls: true,
        });
    },

    getMapPlacementData(gameMap = this.getCurrentMap()) {
        return structuredClone(gameMap?.toData().entityPlacements ?? []);
    },

    captureMapSelectionState() {
        const selection = this.ensureMapRegionSelection();
        if (! selection) return null;
        return {
            mapId: selection.mapId,
            width: selection.width,
            height: selection.height,
            mask: Array.from(selection.mask),
            count: selection.count,
            focus: structuredClone(this.mapSelection),
        };
    },

    restoreMapSelectionState(state) {
        const gameMap = this.world.getMap(state?.mapId);
        if (! gameMap || state.width !== gameMap.width ||
            state.height !== gameMap.height ||
            state.mask?.length !== gameMap.width * gameMap.height) return false;
        if (this.currentMapId !== gameMap.id) this.selectMap(gameMap.id);
        this.mapRegionSelection = {
            mapId: gameMap.id,
            width: gameMap.width,
            height: gameMap.height,
            mask: Uint8Array.from(state.mask),
            count: state.count,
        };
        if (gameMap.inBounds(state.focus?.x, state.focus?.y)) {
            this.selectMapCell(state.focus.x, state.focus.y, {
                entityPlacementId:
                    gameMap.getEntityPlacement(state.focus.entityPlacementId)
                        ? state.focus.entityPlacementId : null,
            });
        }
        this.renderMapRegionSelection();
        this.updateMapRegionSelectionStatus();
        return true;
    },

    createMapSelectionContentSnapshot({
        scope = this.mapSelectionContentsScope,
        layer = this.mapEditing.layer,
        coordinates: requestedCoordinates = null,
    } = {}) {
        const gameMap = this.getCurrentMap();
        const coordinates = requestedCoordinates === null
            ? this.getMapRegionSelectionCoordinates(gameMap)
            : requestedCoordinates.filter(coordinate =>
                gameMap?.inBounds(coordinate.x, coordinate.y));
        if (! gameMap || coordinates.length === 0) return null;
        const minimumX = Math.min(...coordinates.map(point => point.x));
        const minimumY = Math.min(...coordinates.map(point => point.y));
        const maximumX = Math.max(...coordinates.map(point => point.x));
        const maximumY = Math.max(...coordinates.map(point => point.y));
        const selectedKeys = new Set(coordinates.map(({ x, y }) => `${x},${y}`));
        const includesEntities = scope === "all" || layer === "entities";
        const focusedCellIsSelected = selectedKeys.has(
            `${this.mapSelection.x},${this.mapSelection.y}`);
        const focusedCoordinate = focusedCellIsSelected
            ? this.mapSelection : coordinates[0];
        const placements = includesEntities
            ? this.getMapPlacementData(gameMap).filter(placement =>
                selectedKeys.has(`${placement.x},${placement.y}`)).map(
                placement => ({ ...placement,
                    dx: placement.x - minimumX,
                    dy: placement.y - minimumY }))
            : [];
        return {
            worldId: this.world.id,
            sourceMapId: gameMap.id,
            scope,
            layer: scope === "all" ? "all" : layer,
            minimumX,
            minimumY,
            width: maximumX - minimumX + 1,
            height: maximumY - minimumY + 1,
            focusDx: focusedCoordinate.x - minimumX,
            focusDy: focusedCoordinate.y - minimumY,
            focusEntityPlacementId: focusedCellIsSelected
                ? this.mapSelection.entityPlacementId : null,
            cells: coordinates.map(({ x, y }) => ({
                dx: x - minimumX,
                dy: y - minimumY,
                cell: gameMap.getCell(x, y).toData(),
            })),
            placements,
        };
    },

    getMapTerrainCellProperties(data) {
        const properties = ["type", "sceneArtId", "displayName",
            "mapCharacter", "isWall", "isExplored", "ceilingTextureId",
            "floorTextureId", "ceilingTextureTransform",
            "floorTextureTransform", "wallTextureIds",
            "wallTextureTransforms"];
        return Object.fromEntries(properties.map(property =>
            [property, structuredClone(data[property])]));
    },

    getMapSelectionCellProperties(snapshot) {
        if (snapshot?.scope === "all") return null;
        if (snapshot?.layer === "terrain") {
            return Object.keys(this.getMapTerrainCellProperties({}));
        }
        return {
            lighting: ["ambientLight"],
            fog: ["fogDensity", "fogColor"],
            particles: ["atmosphericParticles"],
            entities: [],
        }[snapshot?.layer] ?? [];
    },

    getMapSelectionCellPatch(data, properties) {
        if (properties === null) return structuredClone(data);
        return Object.fromEntries(properties.map(property =>
            [property, structuredClone(data[property])]));
    },

    mapSelectionCellPatchMatches(data, expected, properties) {
        return JSON.stringify(this.getMapSelectionCellPatch(data, properties)) ===
            JSON.stringify(this.getMapSelectionCellPatch(expected, properties));
    },

    mergeMapSelectionCellPatch(data, patch, properties) {
        if (properties === null) return structuredClone(patch);
        const result = structuredClone(data);
        for (const property of properties) {
            result[property] = structuredClone(patch[property]);
        }
        return result;
    },

    mergeMapSelectionCellData(destination, source, snapshot) {
        if (snapshot.scope === "all") return structuredClone(source);
        const result = structuredClone(destination);
        if (snapshot.layer === "terrain") {
            Object.assign(result, this.getMapTerrainCellProperties(source));
        } else if (snapshot.layer === "lighting") {
            result.ambientLight = structuredClone(source.ambientLight);
        } else if (snapshot.layer === "fog") {
            result.fogDensity = source.fogDensity;
            result.fogColor = structuredClone(source.fogColor);
        } else if (snapshot.layer === "particles") {
            result.atmosphericParticles = structuredClone(
                source.atmosphericParticles);
        }
        return result;
    },

    clearMapSelectionCellData(source, snapshot) {
        const result = structuredClone(source);
        if (snapshot.scope === "all" || snapshot.layer === "terrain") {
            Object.assign(result, {
                type: "floor", isWall: false,
                sceneArtId: "void", displayName: "Unknown",
                mapCharacter: ".", floorTextureId: this.getFloorResetTextureId(),
                floorTextureTransform: this.getFloorResetTransform(),
                ceilingTextureId: null,
                ceilingTextureTransform:
                    this.getNeutralHorizontalTextureTransform(),
                wallTextureIds: Object.fromEntries(
                    this.wallFaces.map(face => [face, null])),
                wallTextureTransforms: Object.fromEntries(
                    this.wallFaces.map(face => [face, {
                        rotation: 0, flipHorizontal: false,
                        flipVertical: false,
                    }])),
            });
        }
        if (snapshot.scope === "all" || snapshot.layer === "lighting") {
            result.ambientLight = { r: 0, g: 0, b: 0 };
        }
        if (snapshot.scope === "all" || snapshot.layer === "fog") {
            result.fogDensity = 0;
        }
        if (snapshot.scope === "all" || snapshot.layer === "particles") {
            result.atmosphericParticles = {
                ...structuredClone(result.atmosphericParticles), density: 0,
            };
        }
        return result;
    },

    mapSelectionSnapshotUsesTerrain(snapshot) {
        return snapshot?.scope === "all" || snapshot?.layer === "terrain";
    },

    mapSelectionSnapshotUsesEntities(snapshot) {
        return snapshot?.scope === "all" || snapshot?.layer === "entities";
    },

    validateMapSelectionSnapshot(snapshot, gameMap, anchorX, anchorY,
        { clearsSource = false } = {}) {
        if (! snapshot || snapshot.worldId !== this.world.id || ! gameMap) {
            return { valid: false, reason: "Clipboard content belongs to another World." };
        }
        for (const entry of snapshot.cells) {
            if (! gameMap.inBounds(anchorX + entry.dx, anchorY + entry.dy)) {
                return { valid: false,
                    reason: "The selection would extend outside the map." };
            }
        }
        if (this.mapSelectionSnapshotUsesTerrain(snapshot)) {
            if (clearsSource && ! this.hasValidTerrainTexture(
                this.getFloorResetTextureId())) {
                return { valid: false,
                    reason: `The default floor texture \"${
                        this.getFloorResetTextureId()}\" is missing.` };
            }
            for (const entry of snapshot.cells) {
                for (const textureId of [entry.cell.floorTextureId,
                    entry.cell.ceilingTextureId,
                    ...Object.values(entry.cell.wallTextureIds ?? {})]) {
                    if (textureId !== null &&
                        ! this.world.getTextureDefinition(textureId)) {
                        return { valid: false,
                            reason: `Required texture \"${textureId}\" is missing.` };
                    }
                }
            }
        }
        if (this.mapSelectionSnapshotUsesEntities(snapshot)) {
            for (const placement of snapshot.placements) {
                if (! this.world.getEntityDefinition(placement.definitionId)) {
                    return { valid: false,
                        reason: `Required entity \"${placement.definitionId}\" is missing.` };
                }
                for (const assignment of placement.party ?? []) {
                    if (! this.world.getPartyMemberDefinition(
                        assignment.definitionId)) {
                        return { valid: false, reason: `Required party member \"${
                            assignment.definitionId}\" is missing.` };
                    }
                }
            }
        }
        return { valid: true, reason: "" };
    },

    validateMapSelectionDestination(snapshot, gameMap, anchorX, anchorY,
        type) {
        const sourceMap = this.world.getMap(snapshot?.sourceMapId);
        const clearsSource = type === "move" || type === "cut";
        if (clearsSource && ! sourceMap) return { valid: false,
            reason: "The source map is no longer available." };
        if (type === "move" && sourceMap !== gameMap) return { valid: false,
            reason: "Drag moves must stay on the same map." };
        const validation = this.validateMapSelectionSnapshot(
            snapshot, gameMap, anchorX, anchorY, { clearsSource });
        if (! validation.valid ||
            ! this.mapSelectionSnapshotUsesTerrain(snapshot)) {
            return validation;
        }
        const maps = new Map();
        const ensureCells = map => {
            if (! maps.has(map.id)) maps.set(map.id, { gameMap: map,
                cells: new Map() });
            return maps.get(map.id);
        };
        const sourceState = clearsSource ? ensureCells(sourceMap) : null;
        const destinationState = ensureCells(gameMap);
        const getCell = (state, x, y) => {
            const key = `${x},${y}`;
            if (! state.cells.has(key)) {
                state.cells.set(key, state.gameMap.getCell(x, y).isWall);
            }
            return key;
        };
        if (clearsSource) {
            for (const entry of snapshot.cells) {
                const x = snapshot.minimumX + entry.dx;
                const y = snapshot.minimumY + entry.dy;
                sourceState.cells.set(getCell(sourceState, x, y), false);
            }
        }
        if (type !== "cut") {
            for (const entry of snapshot.cells) {
                const x = anchorX + entry.dx;
                const y = anchorY + entry.dy;
                destinationState.cells.set(
                    getCell(destinationState, x, y), entry.cell.isWall);
            }
        }
        for (const state of maps.values()) {
            const entrances = [state.gameMap.getEntrance(),
                ...Object.values(state.gameMap.getNamedEntrances())];
            for (const entrance of entrances) {
                if (state.cells.get(`${entrance.x},${entrance.y}`) === true) {
                    return { valid: false,
                        reason: "An entrance cannot be overwritten by a wall." };
                }
            }
            for (const [key, isWall] of state.cells) {
                const [x, y] = key.split(",").map(Number);
                if (this.isMapPerimeterFor(state.gameMap, x, y) &&
                    state.gameMap.getCell(x, y).isWall && ! isWall) {
                    return { valid: false,
                        reason: "Perimeter walls cannot be removed." };
                }
            }
        }
        return { valid: true, reason: "" };
    },

    createUniqueCopiedId(prefix, usedIds) {
        let number = 2;
        let id = `${prefix}-${number}`;
        while (usedIds.has(id)) {
            number++;
            id = `${prefix}-${number}`;
        }
        usedIds.add(id);
        return id;
    },

    prepareMapSelectionTransform(snapshot, gameMap, anchorX, anchorY, type) {
        const sourceMap = this.world.getMap(snapshot?.sourceMapId);
        const clearsSource = type === "move" || type === "cut";
        const validation = this.validateMapSelectionDestination(
            snapshot, gameMap, anchorX, anchorY, type);
        if (! validation.valid) return validation;
        const maps = new Map();
        const ensureMapState = map => {
            if (! maps.has(map.id)) maps.set(map.id, {
                gameMap: map, cells: new Map(),
            });
            return maps.get(map.id);
        };
        const destinationState = ensureMapState(gameMap);
        const sourceState = clearsSource ? ensureMapState(sourceMap) : null;
        const ensureCell = (state, x, y) => {
            const key = `${x},${y}`;
            if (! state.cells.has(key)) {
                const cell = state.gameMap.getCell(x, y).toData();
                state.cells.set(key, { x, y, before: cell,
                    after: structuredClone(cell) });
            }
            return state.cells.get(key);
        };
        if (clearsSource) {
            for (const entry of snapshot.cells) {
                const x = snapshot.minimumX + entry.dx;
                const y = snapshot.minimumY + entry.dy;
                const cell = ensureCell(sourceState, x, y);
                cell.after = this.clearMapSelectionCellData(
                    cell.after, snapshot);
            }
        }
        if (type !== "cut") {
            for (const entry of snapshot.cells) {
                const x = anchorX + entry.dx;
                const y = anchorY + entry.dy;
                const cell = ensureCell(destinationState, x, y);
                cell.after = this.mergeMapSelectionCellData(
                    cell.after, entry.cell, snapshot);
            }
        }
        const includesEntities = this.mapSelectionSnapshotUsesEntities(snapshot);
        const changesPlacements = includesEntities &&
            snapshot.placements.length > 0;
        if (changesPlacements) {
            for (const state of maps.values()) {
                state.placementsBefore = this.getMapPlacementData(
                    state.gameMap);
                state.placementsAfter = structuredClone(
                    state.placementsBefore);
            }
        }
        if (changesPlacements && clearsSource) {
            const selectedIds = new Set(snapshot.placements.map(item => item.id));
            sourceState.placementsAfter = sourceState.placementsAfter.filter(
                placement => ! selectedIds.has(placement.id));
        }
        if (changesPlacements && type === "move") {
            for (const placement of snapshot.placements) {
                const moved = structuredClone(placement);
                delete moved.dx;
                delete moved.dy;
                moved.x = anchorX + placement.dx;
                moved.y = anchorY + placement.dy;
                sourceState.placementsAfter.push(moved);
            }
        } else if (changesPlacements && type === "paste") {
            const placementIds = new Set(destinationState.placementsAfter
                .map(placement => placement.id));
            const assignmentIds = new Set(destinationState.placementsAfter
                .flatMap(placement => placement.party.map(item => item.id)));
            for (const placement of snapshot.placements) {
                placementIds.add(placement.id);
                for (const assignment of placement.party ?? []) {
                    assignmentIds.add(assignment.id);
                }
            }
            for (const source of snapshot.placements) {
                const placement = structuredClone(source);
                delete placement.dx;
                delete placement.dy;
                placement.id = this.createUniqueCopiedId(
                    source.id, placementIds);
                placement.x = anchorX + source.dx;
                placement.y = anchorY + source.dy;
                placement.party = placement.party.map(assignment => ({
                    ...assignment,
                    id: this.createUniqueCopiedId(
                        assignment.id, assignmentIds),
                }));
                destinationState.placementsAfter.push(placement);
            }
        }
        for (const state of maps.values()) {
            state.cells = [...state.cells.values()].filter(cell =>
                JSON.stringify(cell.before) !== JSON.stringify(cell.after));
            state.placementsChanged = changesPlacements &&
                JSON.stringify(state.placementsBefore) !==
                    JSON.stringify(state.placementsAfter);
        }
        return { valid: true, reason: "", type, snapshot,
            anchorX, anchorY, maps: [...maps.values()] };
    },

    isMapPerimeterFor(gameMap, x, y) {
        return x === 0 || y === 0 || x === gameMap.width - 1 ||
            y === gameMap.height - 1;
    },

    getShiftedMapSelectionState(snapshot, gameMap, anchorX, anchorY,
        { preserveEntityIdentity = false } = {}) {
        const mask = new Uint8Array(gameMap.width * gameMap.height);
        for (const entry of snapshot.cells) {
            mask[(anchorY + entry.dy) * gameMap.width + anchorX + entry.dx] = 1;
        }
        return { mapId: gameMap.id, width: gameMap.width,
            height: gameMap.height, mask: Array.from(mask),
            count: snapshot.cells.length,
            focus: {
                x: anchorX + (snapshot.focusDx ?? snapshot.cells[0].dx),
                y: anchorY + (snapshot.focusDy ?? snapshot.cells[0].dy),
                entityPlacementId: preserveEntityIdentity
                    ? snapshot.focusEntityPlacementId : null,
            } };
    },

    applyPreparedMapSelectionTransform(prepared, label,
        selectionAfter = null) {
        if (! prepared?.valid) return false;
        const selectionBefore = this.captureMapSelectionState();
        const changed = prepared.maps.some(state =>
            state.cells.length > 0 || state.placementsChanged);
        if (! changed) return false;
        const applied = [];
        try {
            for (const state of prepared.maps) {
                applied.push(state);
                for (const entry of state.cells) {
                    state.gameMap.setCell(entry.x, entry.y,
                        entry.after.type, entry.after);
                }
                if (state.placementsChanged &&
                    ! state.gameMap.replaceEntityPlacements(
                        state.placementsAfter)) throw new Error(
                    "Entity placements could not be restored.");
            }
            if (selectionAfter &&
                ! this.restoreMapSelectionState(selectionAfter)) {
                throw new Error("The pasted selection could not be restored.");
            }
        } catch (error) {
            for (const state of applied.reverse()) {
                for (const entry of state.cells) state.gameMap.setCell(
                    entry.x, entry.y, entry.before.type, entry.before);
                if (state.placementsChanged) {
                    state.gameMap.replaceEntityPlacements(
                        state.placementsBefore);
                }
            }
            if (selectionBefore) {
                this.restoreMapSelectionState(selectionBefore);
            }
            this.announceMapEditingStatus(error.message);
            return false;
        }
        const transaction = {
            kind: prepared.type,
            label,
            scope: prepared.snapshot.scope,
            layer: prepared.snapshot.layer,
            maps: prepared.maps.map(state => ({
                mapId: state.gameMap.id,
                cellProperties: this.getMapSelectionCellProperties(
                    prepared.snapshot),
                before: state.cells.map(entry => ({ x: entry.x, y: entry.y,
                    cell: this.getMapSelectionCellPatch(entry.before,
                        this.getMapSelectionCellProperties(
                            prepared.snapshot)) })),
                after: state.cells.map(entry => ({ x: entry.x, y: entry.y,
                    cell: this.getMapSelectionCellPatch(entry.after,
                        this.getMapSelectionCellProperties(
                            prepared.snapshot)) })),
                ...(state.placementsChanged ? {
                    placementsBefore: state.placementsBefore,
                    placementsAfter: state.placementsAfter,
                } : {}),
            })),
            selectionBefore,
            selectionAfter: selectionAfter ?? selectionBefore,
        };
        this.recordMapEditTransaction(transaction);
        this.finishMapSelectionTransform(prepared.maps);
        return true;
    },

    finishMapSelectionTransform(states) {
        for (const state of states) {
            if (state.gameMap.id !== this.currentMapId) continue;
            for (const entry of state.cells) this.renderMapCell(entry.x, entry.y);
            if (state.placementsChanged) this.renderMap();
        }
        this.updateMapCellInspector();
        this.updateMapEntityInspector();
        this.updateMapEntranceControls();
        this.queueTestPreviewWorldUpdate();
        this.scheduleInformationArchitectureUpdate?.();
    },

    getSelectedMapEntity() {
        if (this.mapEditing.layer !== "entities" ||
            this.mapEditing.tool !== "select") {
            return null;
        }
        return this.getCurrentMap()?.getEntityPlacement(
            this.mapSelection.entityPlacementId
        ) ?? null;
    },

    createSelectedEntityClipboardSnapshot(placement) {
        const snapshot = this.createMapSelectionContentSnapshot({
            scope: "current", layer: "entities",
            coordinates: [{ x: placement.x, y: placement.y }],
        });
        if (! snapshot) {
            return null;
        }
        snapshot.placements = snapshot.placements.filter(
            value => value.id === placement.id
        );
        snapshot.isSingleEntity = true;
        return snapshot;
    },

    copyMapRegionSelection() {
        const snapshot = this.createMapSelectionContentSnapshot() ??
            (this.getSelectedMapEntity() &&
                this.createSelectedEntityClipboardSnapshot(
                    this.getSelectedMapEntity()
                ));
        if (! snapshot) {
            this.announceMapEditingStatus("Select map cells before copying.");
            return false;
        }
        this.mapSelectionClipboard = structuredClone(snapshot);
        this.updateMapSelectionContentsControls();
        if (snapshot.isSingleEntity) {
            this.announceMapEditingStatus(
                `Copied entity ${snapshot.placements[0]?.id}. ` +
                "Paste on a map cell to create a new entity."
            );
            return true;
        }
        this.announceMapEditingStatus(
            `Copied ${snapshot.cells.length} selected cell${
                snapshot.cells.length === 1 ? "" : "s"}. Entity script ` +
            "references remain unchanged in pasted copies."
        );
        return true;
    },

    cutMapRegionSelection() {
        const snapshot = this.createMapSelectionContentSnapshot();
        const gameMap = this.getCurrentMap();
        if (! snapshot || ! gameMap) {
            this.announceMapEditingStatus("Select map cells before cutting.");
            return false;
        }
        const prepared = this.prepareMapSelectionTransform(snapshot, gameMap,
            snapshot.minimumX, snapshot.minimumY, "cut");
        if (! prepared.valid) {
            this.announceMapEditingStatus(prepared.reason);
            return false;
        }
        const hasChanges = prepared.maps.some(state =>
            state.cells.length > 0 || state.placementsChanged);
        if (hasChanges && ! this.applyPreparedMapSelectionTransform(
            prepared, "Cut selection")) return false;
        this.mapSelectionClipboard = structuredClone(snapshot);
        this.updateMapSelectionContentsControls();
        this.announceMapEditingStatus(
            `${hasChanges ? "Cut" : "Copied"} ${snapshot.cells.length} ` +
            `selected cell${snapshot.cells.length === 1 ? "" : "s"}${
                hasChanges ? "." : "; its selected layer was already clear."}`
        );
        return true;
    },

    describeMapSelectionSnapshotScope(snapshot) {
        if (snapshot?.scope === "all") {
            return "All Layers";
        }

        const layer = String(snapshot?.layer ?? "current");
        return `Current Layer Only: ` +
            layer.charAt(0).toUpperCase() + layer.slice(1);
    },

    resolveMapSelectionPasteAnchor(gameMap, anchor = null) {
        if (anchor && gameMap?.inBounds(anchor.x, anchor.y)) {
            return { x: anchor.x, y: anchor.y };
        }
        const coordinates = this.getMapRegionSelectionCoordinates(gameMap);
        if (coordinates.length > 0) return {
            x: Math.min(...coordinates.map(point => point.x)),
            y: Math.min(...coordinates.map(point => point.y)),
        };
        if (gameMap?.inBounds(this.mapSelection.x, this.mapSelection.y)) {
            return { x: this.mapSelection.x, y: this.mapSelection.y };
        }
        return null;
    },

    pasteMapSelection(anchor = null) {
        const gameMap = this.getCurrentMap();
        const snapshot = this.mapSelectionClipboard;
        if (! gameMap || ! snapshot || snapshot.worldId !== this.world.id) {
            this.announceMapEditingStatus("Nothing from this World is available to paste.");
            this.updateMapSelectionContentsControls();
            return false;
        }
        const coordinate = this.resolveMapSelectionPasteAnchor(gameMap, anchor);
        if (! coordinate) {
            this.announceMapEditingStatus(
                "Select or focus a valid map cell before pasting.");
            return false;
        }
        if (this.mapTransformPreview) {
            this.cancelMapSelectionTransform({ announce: false });
        } else {
            this.clearMapTransformPreviewElements();
        }
        const prepared = this.prepareMapSelectionTransform(
            snapshot, gameMap, coordinate.x, coordinate.y, "paste");
        if (! prepared.valid) {
            this.announceMapEditingStatus(prepared.reason);
            return false;
        }
        const selectionAfter = this.getShiftedMapSelectionState(
            snapshot, gameMap, coordinate.x, coordinate.y);
        if (! this.applyPreparedMapSelectionTransform(
            prepared, "Paste selection", selectionAfter)) {
            this.announceMapEditingStatus(
                "Paste made no changes to the selected contents.");
            return false;
        }
        if (snapshot.isSingleEntity) {
            const state = prepared.maps.find(entry =>
                entry.gameMap.id === gameMap.id
            );
            const originalIds = new Set(
                state?.placementsBefore?.map(value => value.id) ?? []
            );
            const copy = state?.placementsAfter?.find(value =>
                ! originalIds.has(value.id)
            );
            if (copy) {
                this.selectMapCell(copy.x, copy.y, {
                    entityPlacementId: copy.id,
                });
            }
            this.updateMapSelectionContentsControls();
            this.announceMapEditingStatus(
                `Pasted entity ${copy?.id ?? "copy"}.`
            );
            return true;
        }
        this.updateMapSelectionContentsControls();
        this.announceMapEditingStatus(
            `Pasted ${snapshot.cells.length} cell${
                snapshot.cells.length === 1 ? "" : "s"}. ${
                this.describeMapSelectionSnapshotScope(snapshot)}.`
        );
        return true;
    },

    beginMapSelectionMove(start, options = {}) {
        const snapshot = this.createMapSelectionContentSnapshot(options);
        if (! snapshot) return false;
        this.mapTransformPreview = {
            type: "move", snapshot,
            start: { ...start }, anchorX: snapshot.minimumX,
            anchorY: snapshot.minimumY,
        };
        return true;
    },

    getMapCellElement(gameMap, x, y) {
        if (! gameMap?.inBounds(x, y) ||
            gameMap.id !== this.currentMapId) return null;
        const expectedLength = gameMap.width * gameMap.height;
        if (this.mapCellElementCache?.length !== expectedLength) {
            this.mapCellElementCache = [...document.querySelectorAll(
                "#map > .cell")];
        }
        return this.mapCellElementCache[y * gameMap.width + x] ?? null;
    },

    getMapTransformPreviewVisualSignature(preview) {
        const layer = preview.snapshot.scope === "all"
            ? "all" : preview.snapshot.layer;
        return `${layer}:${this.getTerrainEditingTarget()}`;
    },

    createMapTransformGhost(preview, entry) {
        const snapshot = preview.snapshot;
        const $ghost = document.createElement("div");
        $ghost.classList.add("selection-transform-ghost");
        const renderLayer = layer => {
            if (layer === "terrain") {
                $ghost.classList.toggle("ghost-wall", entry.cell.isWall);
                $ghost.classList.toggle("ghost-floor", ! entry.cell.isWall);
                this.renderMapCellSurfaces($ghost, entry.cell);
                $ghost.dataset.textureId = this.getTerrainEditingTarget() ===
                    "ceiling" ? entry.cell.ceilingTextureId ?? "" :
                    this.getTerrainEditingTarget() === "wall"
                        ? Object.values(entry.cell.wallTextureIds ?? {})
                            .filter(Boolean).join(",")
                        : entry.cell.floorTextureId ?? "";
            } else if (layer === "lighting") {
                this.renderMapCellLighting($ghost, entry.cell);
                $ghost.dataset.ambientLight = JSON.stringify(
                    entry.cell.ambientLight);
            } else if (layer === "fog") {
                this.renderMapCellFog($ghost, entry.cell);
                $ghost.dataset.fogDensity = String(entry.cell.fogDensity);
            } else if (layer === "particles") {
                this.renderMapCellAtmosphericParticles($ghost, entry.cell);
                $ghost.dataset.particleDensity = String(
                    entry.cell.atmosphericParticles?.density ?? 0);
            }
        };
        if (snapshot.scope === "all") {
            for (const layer of ["terrain", "lighting", "fog", "particles"]) {
                renderLayer(layer);
            }
        } else if (snapshot.layer !== "entities") {
            renderLayer(snapshot.layer);
        }
        if (this.mapSelectionSnapshotUsesEntities(snapshot)) {
            const placements = preview.placementsByOffset.get(
                `${entry.dx},${entry.dy}`) ?? [];
            if (placements.length > 0) {
                const placement = placements.at(-1);
                const definition = this.world.getEntityDefinition(
                    placement.definitionId);
                const $entity = document.createElement("div");
                $entity.classList.add("entity-placement-preview",
                    "entity-placement-ghost");
                $entity.textContent = definition?.mapCharacter ??
                    definition?.name?.charAt(0) ?? "?";
                $entity.title = placement.properties?.name ??
                    definition?.name ?? placement.definitionId;
                if (placements.length > 1) {
                    $entity.dataset.count = placements.length;
                }
                $ghost.appendChild($entity);
                $ghost.dataset.entityCount = String(placements.length);
            }
        }
        return $ghost;
    },

    ensureMapTransformPreviewGhosts(preview) {
        const signature = this.getMapTransformPreviewVisualSignature(preview);
        if (preview.visualSignature === signature && preview.ghosts) return;
        for (const descriptor of preview.ghosts ?? []) {
            descriptor.element.remove();
        }
        preview.placementsByOffset = new Map();
        for (const placement of preview.snapshot.placements) {
            const key = `${placement.dx},${placement.dy}`;
            if (! preview.placementsByOffset.has(key)) {
                preview.placementsByOffset.set(key, []);
            }
            preview.placementsByOffset.get(key).push(placement);
        }
        preview.ghosts = preview.snapshot.cells.map(entry => ({
            entry,
            element: this.createMapTransformGhost(preview, entry),
        }));
        preview.visualSignature = signature;
    },

    updateMapTransformPreview(anchor = null, { force = false } = {}) {
        const preview = this.mapTransformPreview;
        const gameMap = this.getCurrentMap();
        if (! preview || ! gameMap) return false;
        if (anchor) {
            preview.anchorX = anchor.x;
            preview.anchorY = anchor.y;
        }
        const signature = this.getMapTransformPreviewVisualSignature(preview);
        if (! force && preview.renderedAnchorX === preview.anchorX &&
            preview.renderedAnchorY === preview.anchorY &&
            preview.visualSignature === signature) return preview.valid;
        for (const $cell of this.mapTransformPreviewElements) {
            $cell.classList.remove("selection-transform-preview",
                "selection-transform-preview-invalid");
        }
        this.mapTransformPreviewElements.clear();
        this.ensureMapTransformPreviewGhosts(preview);
        const validation = this.validateMapSelectionDestination(
            preview.snapshot, gameMap, preview.anchorX, preview.anchorY,
            preview.type);
        preview.valid = validation.valid;
        preview.reason = validation.reason;
        for (const descriptor of preview.ghosts) {
            const { entry, element: $ghost } = descriptor;
            const x = preview.anchorX + entry.dx;
            const y = preview.anchorY + entry.dy;
            const $cell = this.getMapCellElement(gameMap, x, y);
            if (! $cell) {
                $ghost.remove();
                continue;
            }
            $cell.appendChild($ghost);
            $cell.classList.add("selection-transform-preview");
            if (! preview.valid) $cell.classList.add(
                "selection-transform-preview-invalid");
            this.mapTransformPreviewElements.add($cell);
        }
        if (preview.type === "move" &&
            this.mapTransformSourceElements.size === 0) {
            const sourceMap = this.world.getMap(preview.snapshot.sourceMapId);
            for (const entry of preview.snapshot.cells) {
                const $source = this.getMapCellElement(sourceMap,
                    preview.snapshot.minimumX + entry.dx,
                    preview.snapshot.minimumY + entry.dy);
                if (! $source) continue;
                $source.classList.add("selection-transform-source");
                this.mapTransformSourceElements.add($source);
            }
        }
        preview.renderedAnchorX = preview.anchorX;
        preview.renderedAnchorY = preview.anchorY;
        const dx = preview.anchorX - preview.snapshot.minimumX;
        const dy = preview.anchorY - preview.snapshot.minimumY;
        this.announceMapEditingStatus(preview.valid
            ? "Move preview " +
                `offset ${dx}, ${dy}. Release to commit; ` +
                "Escape cancels."
            : preview.reason);
        return preview.valid;
    },

    clearMapTransformPreviewElements() {
        for (const $cell of this.mapTransformPreviewElements) {
            $cell.classList.remove("selection-transform-preview",
                "selection-transform-preview-invalid");
        }
        this.mapTransformPreviewElements.clear();
        for (const $cell of this.mapTransformSourceElements) {
            $cell.classList.remove("selection-transform-source");
        }
        this.mapTransformSourceElements.clear();
        for (const descriptor of this.mapTransformPreview?.ghosts ?? []) {
            descriptor.element.remove();
        }
    },

    cancelMapSelectionTransform({ announce = true } = {}) {
        if (! this.mapTransformPreview) return false;
        this.clearMapTransformPreviewElements();
        this.mapTransformPreview = null;
        if (announce) {
            this.announceMapEditingStatus("Selection operation canceled.");
        } else {
            if (this.mapEditingStatus.clearTimer !== null) {
                window.clearTimeout(this.mapEditingStatus.clearTimer);
            }
            this.mapEditingStatus.message = null;
            this.mapEditingStatus.clearTimer = null;
            this.updateMapInteractionModeStatus();
        }
        return true;
    },

    commitMapSelectionTransform() {
        const preview = this.mapTransformPreview;
        const gameMap = this.getCurrentMap();
        if (! preview || preview.type !== "move" || ! gameMap) return false;
        this.updateMapTransformPreview();
        if (! preview.valid) {
            this.announceMapEditingStatus(preview.reason);
            return false;
        }
        const dx = preview.anchorX - preview.snapshot.minimumX;
        const dy = preview.anchorY - preview.snapshot.minimumY;
        if (dx === 0 && dy === 0) {
            this.cancelMapSelectionTransform({ announce: false });
            return false;
        }
        const prepared = this.prepareMapSelectionTransform(
            preview.snapshot, gameMap, preview.anchorX, preview.anchorY,
            preview.type);
        if (! prepared.valid) {
            preview.valid = false;
            preview.reason = prepared.reason;
            this.updateMapTransformPreview(null, { force: true });
            return false;
        }
        const selectionAfter = this.getShiftedMapSelectionState(
            preview.snapshot, gameMap, preview.anchorX, preview.anchorY, {
                preserveEntityIdentity: preview.type === "move",
            });
        const changed = this.applyPreparedMapSelectionTransform(
            prepared, "Move selection",
            selectionAfter);
        if (! changed) return false;
        this.clearMapTransformPreviewElements();
        this.mapTransformPreview = null;
        this.updateMapSelectionContentsControls();
        this.announceMapEditingStatus(
            `Moved ${preview.snapshot.cells.length} selected cell${
                preview.snapshot.cells.length === 1 ? "" : "s"}.`
        );
        return true;
    },

    deleteMapRegionSelection(gameMap = this.getCurrentMap()) {
        const layer = this.mapEditing.layer;
        if (! gameMap) return false;
        const coordinates = this.getMapRegionSelectionCoordinates(gameMap);
        if (coordinates.length === 0) return false;
        if (layer === "entities") {
            const selectedCoordinates = new Set(coordinates.map(
                ({ x, y }) => `${x},${y}`));
            const placementsBefore = this.getMapPlacementData(gameMap);
            const targets = placementsBefore.filter(placement =>
                selectedCoordinates.has(`${placement.x},${placement.y}`));
            if (targets.length === 0) {
                this.announceMapEditingStatus(
                    "No entity placements are inside the selected region."
                );
                return false;
            }
            const targetIds = new Set(targets.map(placement => placement.id));
            if (targetIds.size !== targets.length || targets.some(placement =>
                ! gameMap.getEntityPlacement(placement.id) ||
                ! this.world.getEntityDefinition(placement.definitionId))) {
                this.announceMapEditingStatus(
                    "The selected entity placements could not be validated."
                );
                return false;
            }
            const selectionBefore = this.captureMapSelectionState();
            const affectedCoordinates = [...new Map(targets.map(placement => [
                `${placement.x},${placement.y}`,
                { x: placement.x, y: placement.y },
            ])).values()];
            try {
                for (const placement of targets) {
                    if (! gameMap.removeEntityPlacement(placement.id)) {
                        throw new Error(
                            "The selected entities could not all be removed."
                        );
                    }
                }
                if (targetIds.has(this.mapSelection.entityPlacementId)) {
                    const next = gameMap.getEntityPlacementsAt(
                        this.mapSelection.x, this.mapSelection.y).at(-1);
                    this.mapSelection.entityPlacementId = next?.id ?? null;
                }
                const placementsAfter = this.getMapPlacementData(gameMap);
                const selectionAfter = this.captureMapSelectionState();
                this.recordMapEditTransaction({
                    kind: "entity-region-delete",
                    label: "Remove selected entities",
                    maps: [{
                        mapId: gameMap.id,
                        before: [],
                        after: [],
                        placementsBefore,
                        placementsAfter,
                    }],
                    selectionBefore,
                    selectionAfter,
                });
            } catch (error) {
                gameMap.replaceEntityPlacements(placementsBefore);
                if (selectionBefore) {
                    this.restoreMapSelectionState(selectionBefore);
                }
                this.announceMapEditingStatus(error.message);
                return false;
            }
            for (const { x, y } of affectedCoordinates) {
                this.renderMapCell(x, y);
            }
            this.updateMapCellInspector();
            this.updateMapEntityInspector();
            this.updateMapRegionSelectionStatus();
            this.queueTestPreviewWorldUpdate();
            this.scheduleInformationArchitectureUpdate?.();
            this.announceMapEditingStatus(
                `Removed ${targets.length} selected entity placement${
                    targets.length === 1 ? "" : "s"}.`
            );
            return true;
        }
        const terrainContext = { operation: "clear", layer: "terrain" };
        const statusMessages = new Set();
        if (layer === "terrain" && ! this.validateTerrainOperationTexture(
            { ...terrainContext, statusMessages }, coordinates
        )) return false;

        const before = [];
        let skipped = 0;
        for (const { x, y } of coordinates) {
            if (layer === "terrain" &&
                this.getTerrainEditingTarget() === "wall" &&
                (this.isMapPerimeter(x, y) || this.isMapEntrance(x, y))) {
                skipped++;
                continue;
            }
            const snapshot = gameMap.getCell(x, y).toData();
            const changed = layer === "terrain"
                ? this.eraseTerrainMutation(x, y,
                    { textureValidated: true })
                : this.applyMapRegionEffectMutation(
                    x, y, layer, null, true);
            if (changed) before.push({ x, y, cell: snapshot });
        }
        if (before.length === 0) {
            this.announceMapEditingStatus(skipped
                ? `No eligible cells changed; ${skipped} protected skipped.`
                : "The selected region is already clear.");
            return false;
        }
        const after = before.map(entry => ({
            x: entry.x,
            y: entry.y,
            cell: gameMap.getCell(entry.x, entry.y).toData(),
        }));
        const target = layer === "terrain"
            ? this.getTerrainEditingTarget() : layer;
        this.recordMapEditTransaction({
            mapId: gameMap.id,
            label: `Clear selected ${target}`,
            before,
            after,
        });
        this.finishMapTerrainOperation(before, { deferControlRefresh: false });
        this.announceMapEditingStatus(
            `Cleared ${before.length} selected ${target} cell${
                before.length === 1 ? "" : "s"}${skipped
                ? `; ${skipped} protected skipped` : ""}.`
        );
        return true;
    },

    clearMapFootprint(x, y, context = {}) {
        const layer = context.layer ?? this.mapEditing.layer;
        if (layer === "terrain") {
            return this.applyTerrainOperationAtCenters(
                [{ x, y }],
                { ...context, operation: "clear", layer: "terrain" }
            );
        }
        const footprint = this.getMapBrushFootprint(x, y);
        let changed = false;
        for (const coordinate of footprint) {
            if (! this.isMapCellEligibleForPainting(
                coordinate.x, coordinate.y)) continue;
            changed = this.clearMapLayerAtCoordinate(
                coordinate.x,
                coordinate.y,
                layer
            ) || changed;
        }
        if (changed) {
            this.finishMapClearOperation(x, y);
        }
        return changed;
    },

    clearMapLayerAtCoordinate(x, y, layer) {
        const gameMap = this.getCurrentMap();
        if (! gameMap?.inBounds(x, y)) {
            return false;
        }
        if (! this.isMapCellEligibleForPainting(x, y, gameMap)) return false;
        this.captureMapEditGestureCell(x, y);
        const cell = gameMap.getCell(x, y);
        switch (layer) {
            case "terrain":
                return this.eraseTerrain(x, y);

            case "lighting":
                if (cell.ambientLight.r !== 0 ||
                    cell.ambientLight.g !== 0 || cell.ambientLight.b !== 0
                ) {
                    this.eraseLighting(x, y, 1);
                    return true;
                }
                return false;

            case "fog":
                if (cell.fogDensity !== 0) {
                    this.eraseFog(x, y, 1);
                    return true;
                }
                return false;

            case "particles":
                if (cell.atmosphericParticles.density !== 0) {
                    this.eraseAtmosphericParticles(x, y, 1);
                    return true;
                }
                return false;

            case "entities":
                if (gameMap.getEntityPlacementsAt(x, y).length > 0) {
                    this.eraseEntityPlacements(x, y);
                    return true;
                }
                return false;

            default:
                return false;
        }
    },

    finishMapClearOperation(x, y) {
        this.updateMapCellInspector();
        this.updateMapEntityInspector();
        this.updateMapBrushPreview(x, y);
        this.queueTestPreviewWorldUpdate();
        this.scheduleInformationArchitectureUpdate?.();
    },

    getMapBrushFootprintForBrush(x, y, brush) {
        return brush?.layer === "entities" ||
            this.mapEditing.layer === "entities"
            ? [{ x, y, strength: 1 }]
            : this.getMapBrushFootprint(x, y);
    },

    getMapBrushFootprint(centerX, centerY) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return [];
        }

        const brushSettings = this.mapEditing.brushSettings;
        const radius = Math.max(0, Math.floor(brushSettings.radius));
        const coordinates = [];

        for (let y = centerY - radius; y <= centerY + radius; y++) {
            for (let x = centerX - radius; x <= centerX + radius; x++) {
                if (! gameMap.inBounds(x, y)) {
                    continue;
                }

                const deltaX = x - centerX;
                const deltaY = y - centerY;

                const isInBrush = this.isCoordinateInBrush(
                    deltaX,
                    deltaY,
                    brushSettings.shape,
                    radius
                );

                if (! isInBrush) {
                    continue;
                }

                const strength = this.getMapBrushCoordinateStrength(
                    deltaX,
                    deltaY,
                    brushSettings
                );

                coordinates.push({ x, y, strength });
            }
        }

        return coordinates;
    },

    getMapBrushCoordinateStrength(deltaX, deltaY, brushSettings) {
        const baseStrength = this.clampUnitValue(brushSettings.strength);
        if (brushSettings.radius === 0) {
            return baseStrength;
        }

        const distance = this.getMapBrushNormalizedDistance(
            deltaX,
            deltaY,
            brushSettings.shape,
            brushSettings.radius
        );

        const hardness = this.clampUnitValue(brushSettings.hardness);

        if (distance <= hardness) {
            return baseStrength;
        }

        if (hardness >= 1) {
            return baseStrength;
        }

        const falloffRange = 1 - hardness;
        const falloff = this.clampUnitValue((1 - distance) / falloffRange);

        return baseStrength * falloff;
    },

    getMapBrushNormalizedDistance(deltaX, deltaY, shape, radius) {
        if (radius === 0) {
            return 0;
        }

        const effectiveRadius = radius + 0.5;

        switch (shape) {
            case "circle":
                return Math.sqrt(
                    (deltaX * deltaX) +
                    (deltaY * deltaY)
                ) / effectiveRadius;

            case "square":
                return Math.max(
                    Math.abs(deltaX),
                    Math.abs(deltaY)
                ) / effectiveRadius;

            default:
                return 1;
        }
    },

    isCoordinateInBrush(deltaX, deltaY, shape, radius) {
        if (radius === 0) {
            return deltaX === 0 && deltaY === 0;
        }

        switch (shape) {
            case "circle":
                // A quarter-cell margin gives circular brushes a smoother
                // rasterized outline without turning outer corners square.
                const circularRadius = radius + 0.25;
                return (
                    (deltaX * deltaX) + (deltaY * deltaY) <=
                    circularRadius * circularRadius
                );

            case "square":
                return Math.abs(deltaX) <= radius && Math.abs(deltaY) <= radius;

            default:
                return false;
        }
    },

    clearMapBrushPreview() {
        for (const $cell of this.mapBrushPreviewElements) {
            $cell.classList.remove(
                "brush-preview",
                "brush-preview-paint",
                "brush-preview-erase",
                "brush-preview-clear"
            );
        }

        this.mapBrushPreviewElements.clear();
    },

    updateMapBrushPreview(x, y, operationContext = null) {
        this.mapBrushPreviewCoordinate = { x, y };
        this.clearMapBrushPreview();

        if (this.heldMapActions.delete &&
            this.heldMapActions.regionDelete) return;

        const context = operationContext ?? this.mapPreviewOperation ??
            (this.heldMapActions.delete
                ? this.createMapOperationContext({ fullStrength: true })
                : this.createMapOperationContext());
        const isPaintingOperation =
            context.operation === "paint" ||
            context.operation === "erase" ||
            context.operation === "clear";
        const brushPreviewIsHidden =
            ! isPaintingOperation ||
            this.mapEditing.entrance.isSelecting;
        if (brushPreviewIsHidden) {
            return;
        }

        const preciseEntityClear =
            context.operation === "clear" &&
            context.layer === "entities" &&
            this.mapEditing.tool !== "brush" &&
            this.mapEditing.tool !== "eraser";
        const footprint = context.layer === "waypoints"
            ? this.getCurrentMap()?.inBounds(x, y) ? [{ x, y, strength: 1 }] : []
            : context.operation === "paint" || preciseEntityClear
                ? this.getMapBrushFootprintForBrush(
                    x,
                    y,
                    context.operation === "paint"
                        ? context.brush
                        : { layer: "entities" }
                )
                : this.getMapBrushFootprint(x, y);
        const operationClass = context.operation === "paint"
            ? "brush-preview-paint"
            : context.operation === "clear"
                ? "brush-preview-clear"
                : "brush-preview-erase";

        for (const coordinate of footprint) {
            if (context.layer !== "waypoints" && ! this.isMapCellEligibleForPainting(
                coordinate.x, coordinate.y)) continue;
            const selector =
                `.cell[data-x="${coordinate.x}"][data-y="${coordinate.y}"]`;

            const $cell = document.querySelector(selector);
            if (! $cell) {
                continue;
            }

            $cell.classList.add("brush-preview", operationClass);
            this.mapBrushPreviewElements.add($cell);
        }
    },

    refreshMapBrushPreview() {
        const coordinate = this.mapBrushPreviewCoordinate;
        if (! coordinate) {
            return;
        }

        this.updateMapBrushPreview(coordinate.x, coordinate.y);
    },

    applyMapBrushAtCoordinate(x, y, brush, strength = 1) {
        if (! this.isMapCellEligibleForPainting(x, y)) return false;
        this.captureMapEditGestureCell(x, y);
        switch (brush.layer) {
            case "terrain":
                return this.applyTerrainBrush(x, y, brush);

            case "lighting":
                return this.paintLighting(x, y, brush, strength);

            case "fog":
                return this.paintFog(x, y, brush, strength);

            case "particles":
                return this.paintAtmosphericParticles(x, y, brush, strength);

            case "entities":
                return this.paintEntityPlacement(x, y, brush);
        }
        return false;
    },

    applyMapEraserAtCoordinate(
        x,
        y,
        strength = 1,
        layer = this.mapEditing.layer
    ) {
        if (! this.isMapCellEligibleForPainting(x, y)) return false;
        this.captureMapEditGestureCell(x, y);
        switch (layer) {
            case "terrain":
                return this.eraseTerrain(x, y);

            case "lighting":
                return this.eraseLighting(x, y, strength);

            case "fog":
                return this.eraseFog(x, y, strength);

            case "particles":
                return this.eraseAtmosphericParticles(x, y, strength);

            case "entities":
                return this.eraseEntityPlacements(x, y);
        }
        return false;
    },

    applyTerrainOperationAtCenters(centers, context) {
        if (! Array.isArray(centers) || centers.length === 0) return false;
        const operation = context?.operation;
        const brush = context?.brush;
        if (operation === "paint" && brush?.layer !== "terrain") return false;
        if (! ["paint", "erase", "clear"].includes(operation)) return false;

        const candidates = new Map();
        const painted = this.mapEditGesture?.terrainTextures;
        for (const center of centers) {
            const footprint = operation === "paint"
                ? this.getMapBrushFootprintForBrush(center.x, center.y, brush)
                : this.getMapBrushFootprint(center.x, center.y);
            for (const coordinate of footprint) {
                if (! this.isMapCellEligibleForPainting(
                    coordinate.x, coordinate.y)) continue;
                if (operation === "paint" &&
                    painted?.has(`${coordinate.x},${coordinate.y}`)) continue;
                candidates.set(`${coordinate.x},${coordinate.y}`, coordinate);
            }
        }

        if (! this.validateTerrainOperationTexture(
            context,
            [...candidates.values()]
        )) {
            return false;
        }

        const changedCells = [];
        const texturePlan = operation === "paint"
            ? this.planTerrainTextures([...candidates.values()], brush) : null;
        for (const coordinate of candidates.values()) {
            this.captureMapEditGestureCell(coordinate.x, coordinate.y);
            const changed = operation === "paint"
                ? this.applyTerrainBrushMutation(
                    coordinate.x, coordinate.y,
                    this.terrainBrushWithTexture(brush,
                        texturePlan?.get(`${coordinate.x},${coordinate.y}`)),
                    { textureValidated: true })
                : this.eraseTerrainMutation(
                    coordinate.x, coordinate.y,
                    { textureValidated: true });
            if (operation === "paint") painted?.set(
                `${coordinate.x},${coordinate.y}`,
                texturePlan?.get(`${coordinate.x},${coordinate.y}`));
            if (changed) changedCells.push(coordinate);
        }
        return this.finishMapTerrainOperation(changedCells, {
            deferControlRefresh: context.deferControlRefresh === true,
        });
    },

    getTerrainOperationTextureRequirement(context, coordinates = []) {
        const operation = context?.operation;
        const brush = context?.brush;
        const target = operation === "paint"
            ? brush?.value?.target
            : this.mapEditing.terrain.target;
        const gameMap = this.getCurrentMap();
        if (! gameMap) return null;

        const canUseTexture = coordinates.some(({ x, y }) => {
            if (! gameMap.inBounds(x, y)) return false;
            const cell = gameMap.getCell(x, y);
            if (operation === "paint") {
                if (target === "floor" || target === "ceiling") return true;
                if (target === "wall") {
                    return cell.isWall || ! this.isMapEntrance(x, y);
                }
                return false;
            }
            if (target === "floor") {
                const resetTransform = this.getFloorResetTransform();
                return cell.floorTextureId !==
                    this.getFloorResetTextureId() ||
                    ! this.surfaceTransformsMatch(
                        cell.floorTextureTransform, resetTransform);
            }
            return false;
        });
        if (! canUseTexture) return null;

        if (operation === "paint") {
            return { textureId: brush?.value?.textureId ?? null, target };
        }
        if (target === "floor") {
            return {
                textureId: this.getFloorResetTextureId(),
                target: "floor",
                missingMessage: `The default floor texture "${
                    this.getFloorResetTextureId()}" is missing. Add or import ` +
                    "it before resetting floors.",
            };
        }
        return null;
    },

    validateTerrainOperationTexture(context, coordinates = []) {
        const requirement = this.getTerrainOperationTextureRequirement(
            context,
            coordinates
        );
        if (! requirement) return true;
        const palette = context?.operation === "paint"
            ? context.brush?.value?.selectedTextureIds : null;
        if (palette?.length > 1) return palette.every(textureId =>
            this.requireTerrainTexture(textureId, requirement.target,
                { statusMessages: context?.statusMessages }));
        return this.requireTerrainTexture(
            requirement.textureId,
            requirement.target,
            { statusMessages: context?.statusMessages,
                message: requirement.missingMessage }
        );
    },

    blendUnitValue(currentValue, targetValue, strength) {
        const amount = this.clampUnitValue(strength);

        return this.clampUnitValue(
            currentValue +
            ((targetValue - currentValue) * amount)
        );
    },

    blendNumber(currentValue, targetValue, strength) {
        const amount = this.clampUnitValue(strength);
        return currentValue + (targetValue - currentValue) * amount;
    },

    applyTerrainBrush(x, y, brush) {
        const changed = this.applyTerrainBrushMutation(x, y, brush);
        return changed
            ? this.finishMapTerrainOperation([{ x, y }])
            : false;
    },

    applyTerrainBrushMutation(
        x,
        y,
        brush,
        { textureValidated = false } = {}
    ) {
        const gameMap = this.getCurrentMap();
        if (! gameMap?.inBounds(x, y)) return false;
        const cell = gameMap.getCell(x, y);
        const target = brush?.value?.target;
        const textureId = brush?.value?.textureId ?? null;
        const transform = target === "wall" ? null
            : this.resolveTerrainSurfaceTransform(brush, x, y);
        if (! textureValidated &&
            ! this.requireTerrainTexture(textureId, target)) return false;

        if (target === "floor") {
            if (cell.floorTextureId === textureId &&
                this.surfaceTransformsMatch(
                    cell.floorTextureTransform, transform)) return false;
            gameMap.updateCell(x, y, { floorTextureId: textureId,
                floorTextureTransform: { ...transform } });
            return true;
        }

        if (target === "ceiling") {
            if (cell.ceilingTextureId === textureId &&
                this.surfaceTransformsMatch(
                    cell.ceilingTextureTransform, transform)) return false;
            gameMap.updateCell(x, y, { ceilingTextureId: textureId,
                ceilingTextureTransform: { ...transform } });
            return true;
        }

        if (target !== "wall") return false;
        if (cell.isWall) {
            return this.paintWallSurface(x, y, cell, brush);
        }
        if (this.isMapEntrance(x, y)) return false;
        const options = this.getTerrainCellOptions(cell);
        options.wallTextureIds = Object.fromEntries(this.wallFaces.map(face =>
            [face, textureId]));
        options.wallTextureTransforms = Object.fromEntries(
            this.wallFaces.map(face => [face,
                this.resolveTerrainSurfaceTransform(brush, x, y, face)]));
        gameMap.setCell(x, y, "wall", options);
        return true;
    },

    getTerrainCellOptions(cell) {
        const options = cell.toData();
        for (const property of ["type", "isWall", "sceneArtId",
            "displayName", "mapCharacter"]) delete options[property];
        return options;
    },

    hasValidTerrainTexture(textureId) {
        return typeof textureId === "string" &&
            Boolean(this.world.getTextureDefinition(textureId));
    },

    getValidTerrainTextureId(selectedId, preferredId = null) {
        if (this.world.getTextureDefinition(selectedId)) return selectedId;
        if (this.world.getTextureDefinition(preferredId)) return preferredId;
        // Worlds saved before starter numbering retain their authored IDs.
        const legacyId = { "dirt-1": "dirt", "stone-1": "stone",
            "moss-1": "moss" }[preferredId];
        if (this.world.getTextureDefinition(legacyId)) return legacyId;
        return this.world.getTextureDefinitions()[0]?.id ?? null;
    },

    // The primary ID stays compatible with existing single-texture callers.
    // A changed primary invalidates an older palette instead of hiding it.
    getTerrainTexturePalette(target = this.getTerrainEditingTarget()) {
        const state = this.mapEditing.terrain;
        const primary = state.textureIds[target];
        const palette = state.selectedTextureIds?.[target] ?? [];
        return palette[0] === primary ? palette : primary ? [primary] : [];
    },

    setTerrainTexturePalette(target, textureIds) {
        const state = this.mapEditing.terrain;
        const palette = [...new Set(textureIds.filter(id =>
            typeof id === "string" && this.hasValidTerrainTexture(id)))];
        state.selectedTextureIds ??= {};
        state.selectedTextureIds[target] = palette;
        state.textureIds[target] = palette[0] ?? null;
    },

    planTerrainTextures(coordinates, brush) {
        const value = brush?.value;
        const gameMap = this.getCurrentMap();
        const eligible = value?.target === "wall"
            ? coordinates.filter(({ x, y }) =>
                gameMap.getCell(x, y)?.isWall || ! this.isMapEntrance(x, y))
            : coordinates;
        return TextureMixer.plan({ gameMap, coordinates: eligible,
            textureIds: value?.selectedTextureIds ?? [value?.textureId],
            surface: value?.target, wallFace: value?.wallFace });
    },

    terrainBrushWithTexture(brush, textureId) {
        return textureId === undefined ? brush : {
            ...brush, value: { ...brush.value, textureId },
        };
    },

    ensureTerrainTextureSelections() {
        const state = this.mapEditing.terrain;
        const preferred = this.starterTextureDefaults ?? {
            floor: "dirt-1", wall: "stone-1", ceiling: "white",
        };
        for (const target of ["floor", "wall", "ceiling"]) {
            const palette = this.getTerrainTexturePalette(target)
                .filter(id => this.hasValidTerrainTexture(id));
            this.setTerrainTexturePalette(target, palette.length ? palette : [
                this.getValidTerrainTextureId(state.textureIds[target], preferred[target]),
            ]);
        }
        return state.textureIds;
    },

    requireTerrainTexture(
        textureId,
        target,
        { statusMessages = null, message = null } = {}
    ) {
        if (this.hasValidTerrainTexture(textureId)) return true;
        const statusMessage = message ??
            `Choose or import a valid ${target} texture first.`;
        if (! statusMessages?.has(statusMessage)) {
            statusMessages?.add(statusMessage);
            this.announceMapEditingStatus(statusMessage);
        }
        return false;
    },

    getFloorResetTextureId() {
        const textureId = this.starterTextureDefaults?.floor ?? "dirt-1";
        if (textureId === "dirt-1" &&
            ! this.world.getTextureDefinition(textureId) &&
            this.world.getTextureDefinition("dirt")) return "dirt";
        return textureId;
    },

    getFloorResetTransform() {
        return this.getNeutralHorizontalTextureTransform();
    },

    getNeutralHorizontalTextureTransform() {
        return {
            direction: "north",
            flipHorizontal: false,
            flipVertical: false,
        };
    },

    finishTerrainEdit(x, y) {
        return this.finishMapTerrainOperation([{ x, y }]);
    },

    finishMapTerrainOperation(
        changedCells,
        { deferControlRefresh = false } = {}
    ) {
        const uniqueCells = new Map();
        for (const coordinate of changedCells ?? []) {
            uniqueCells.set(`${coordinate.x},${coordinate.y}`, coordinate);
        }
        if (uniqueCells.size === 0) return false;

        let selectedCellChanged = false;
        for (const coordinate of uniqueCells.values()) {
            this.renderMapCell(coordinate.x, coordinate.y);
            selectedCellChanged = selectedCellChanged || (
                this.mapSelection.x === coordinate.x &&
                this.mapSelection.y === coordinate.y
            );
        }
        if (! deferControlRefresh) {
            if (selectedCellChanged) this.updateMapCellInspector();
            this.updateMapEntranceControls();
        }
        this.queueTestPreviewWorldUpdate();
        this.scheduleInformationArchitectureUpdate?.();
        return true;
    },

    eraseTerrain(x, y) {
        const changed = this.eraseTerrainMutation(x, y);
        return changed
            ? this.finishMapTerrainOperation([{ x, y }])
            : false;
    },

    eraseTerrainMutation(x, y, { textureValidated = false } = {}) {
        const gameMap = this.getCurrentMap();
        if (! gameMap?.inBounds(x, y)) return false;
        const target = this.mapEditing.terrain.target;
        const cell = gameMap.getCell(x, y);
        if (target === "ceiling") {
            if (cell.ceilingTextureId === null) return false;
            gameMap.updateCell(x, y, {
                ceilingTextureId: null,
                ceilingTextureTransform:
                    this.getNeutralHorizontalTextureTransform(),
            });
            return true;
        }
        if (target === "wall") {
            if (! cell.isWall || this.isMapPerimeter(x, y)) return false;
            const options = this.getTerrainCellOptions(cell);
            gameMap.setCell(x, y, "floor", options);
            return true;
        }
        if (target !== "floor") return false;
        const floorTextureId = this.getFloorResetTextureId();
        const floorTextureTransform = this.getFloorResetTransform();
        if (cell.floorTextureId === floorTextureId &&
            this.surfaceTransformsMatch(
                cell.floorTextureTransform, floorTextureTransform)) {
            return false;
        }
        if (! textureValidated && ! this.requireTerrainTexture(
            floorTextureId,
            "floor",
            { message: `The default floor texture "${floorTextureId}" is ` +
                "missing. Add or import it before resetting floors." }
        )) return false;
        gameMap.updateCell(x, y, {
            floorTextureId,
            floorTextureTransform,
        });
        return true;
    },

    isMapEntrance(x, y) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) return false;
        const entrance = gameMap.getEntrance();
        return entrance.x === x && entrance.y === y ||
            Object.values(gameMap.getNamedEntrances()).some(point =>
                point.x === x && point.y === y);
    },

    isMapPerimeter(x, y) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return false;
        }

        return (
            x === 0 ||
            y === 0 ||
            x === gameMap.width - 1 ||
            y === gameMap.height - 1
        );
    },

    surfaceTransformsMatch(first, second) {
        return (
            first?.direction === second?.direction &&
            first?.rotation === second?.rotation &&
            first?.flipHorizontal === second?.flipHorizontal &&
            first?.flipVertical === second?.flipVertical
        );
    },

    resolveTerrainSurfaceTransform(brush, x, y, face = null) {
        const value = brush?.value ?? {};
        // Creating a wall still initializes every face. A specific-face brush
        // randomizes only that face; the others keep the manual transform.
        if (value.target === "wall" && value.wallFace !== "all" &&
            face !== value.wallFace) return { ...value.transform };
        return SurfaceTransformRandomizer.resolve({
            mapId: this.getCurrentMap()?.id, x, y, target: value.target, face,
            textureId: value.textureId, transform: value.transform,
            randomizeRotation: value.randomizeRotation,
            randomizeFlips: value.randomizeFlips,
        });
    },

    paintWallSurface(x, y, cell, brush) {
        if (! cell.isWall) {
            return false;
        }

        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return false;
        }

        const { wallFace, textureId } = brush.value;
        const transforms = Object.fromEntries(
            (wallFace === "all" ? this.wallFaces : [wallFace]).map(face =>
                [face, this.resolveTerrainSurfaceTransform(brush, x, y, face)]));
        if (wallFace === "all") {
            const alreadyMatches =
                this.wallFaces.every(f =>
                    cell.wallTextureIds[f] === textureId &&
                    this.surfaceTransformsMatch(
                        cell.wallTextureTransforms[f],
                        transforms[f]
                    )
                );
            if (alreadyMatches) {
                return false;
            }

            const wallTextureIds = {};
            const wallTextureTransforms = {};
            for (const face of this.wallFaces) {
                wallTextureIds[face] = textureId;
                wallTextureTransforms[face] = transforms[face];
            }

            gameMap.updateCell(x, y, {
                wallTextureIds,
                wallTextureTransforms,
            });
            return true;
        }

        if (! this.wallFaces.includes(wallFace)) {
            return false;
        }

        if (
            cell.wallTextureIds[wallFace] === textureId &&
            this.surfaceTransformsMatch(
                cell.wallTextureTransforms[wallFace],
                transforms[wallFace]
            )
        ) {
            return false;
        }

        gameMap.updateCell(x, y, {
            wallTextureIds: { [wallFace]: textureId },
            wallTextureTransforms: { [wallFace]: transforms[wallFace] },
        });
        return true;
    },

    paintLighting(x, y, brush, strength = 1) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return false;
        }

        const targetLight = brush.value?.ambientLight;
        if (! targetLight || strength <= 0) {
            return false;
        }

        const cell = gameMap.getCell(x, y);
        const currentLight = cell.ambientLight;

        const ambientLight = {
            r: this.blendUnitValue(currentLight.r, targetLight.r, strength),
            g: this.blendUnitValue(currentLight.g, targetLight.g, strength),
            b: this.blendUnitValue(currentLight.b, targetLight.b, strength),
        };

        const alreadyMatches =
            currentLight.r === ambientLight.r &&
            currentLight.g === ambientLight.g &&
            currentLight.b === ambientLight.b;

        if (alreadyMatches) {
            return false;
        }

        gameMap.updateCell(x, y, { ambientLight });

        this.renderMapCell(x, y);
        this.refreshMapCellInspector(x, y);
        return true;
    },

    eraseLighting(x, y, strength = 1) {
        const gameMap = this.getCurrentMap();
        if (! gameMap || strength <= 0) {
            return false;
        }

        const cell = gameMap.getCell(x, y);
        const currentLight = cell.ambientLight;
        const ambientLight = {
            r: this.blendUnitValue(currentLight.r, 0, strength),
            g: this.blendUnitValue(currentLight.g, 0, strength),
            b: this.blendUnitValue(currentLight.b, 0, strength),
        };
        const alreadyDark =
            currentLight.r === ambientLight.r &&
            currentLight.g === ambientLight.g &&
            currentLight.b === ambientLight.b;
        if (alreadyDark) {
            return false;
        }

        gameMap.updateCell(x, y, { ambientLight });
        this.renderMapCell(x, y);
        this.refreshMapCellInspector(x, y);
        return true;
    },

    paintFog(x, y, brush, strength = 1) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return false;
        }

        const targetFogColor = brush.value?.fogColor;
        const targetFogDensity = brush.value?.fogDensity;
        const hasValidFog = targetFogColor && Number.isFinite(targetFogDensity);
        if (! hasValidFog || strength <= 0) {
            return false;
        }

        const cell = gameMap.getCell(x, y);

        const fogColor = {
            r: this.blendUnitValue(cell.fogColor.r, targetFogColor.r, strength),
            g: this.blendUnitValue(cell.fogColor.g, targetFogColor.g, strength),
            b: this.blendUnitValue(cell.fogColor.b, targetFogColor.b, strength),
        };

        const fogDensity =
            this.blendUnitValue(cell.fogDensity, targetFogDensity, strength);

        const alreadyMatches =
            cell.fogDensity === fogDensity &&
            cell.fogColor.r === fogColor.r &&
            cell.fogColor.g === fogColor.g &&
            cell.fogColor.b === fogColor.b;

        if (alreadyMatches) {
            return false;
        }

        gameMap.updateCell(x, y, { fogDensity, fogColor });

        this.renderMapCell(x, y);
        this.refreshMapCellInspector(x, y);
        return true;
    },

    eraseFog(x, y, strength = 1) {
        const gameMap = this.getCurrentMap();
        if (! gameMap || strength <= 0) {
            return false;
        }

        const cell = gameMap.getCell(x, y);
        const fogDensity = this.blendUnitValue(
            cell.fogDensity,
            0,
            strength
        );
        if (cell.fogDensity === fogDensity) {
            return false;
        }

        gameMap.updateCell(x, y, { fogDensity });
        this.renderMapCell(x, y);
        this.refreshMapCellInspector(x, y);
        return true;
    },

    paintAtmosphericParticles(x, y, brush, strength = 1) {
        const gameMap = this.getCurrentMap();
        const requested = brush.value?.atmosphericParticles;
        if (! gameMap || ! requested || strength <= 0) {
            return false;
        }
        const cell = gameMap.getCell(x, y);
        const current = cell.atmosphericParticles;
        const blend = (from, to) => this.blendNumber(from, to, strength);
        const normalized = MapCell.normalizeAtmosphericParticles({
            density: blend(current.density, requested.density),
            color: {
                r: blend(current.color.r, requested.color.r),
                g: blend(current.color.g, requested.color.g),
                b: blend(current.color.b, requested.color.b),
            },
            opacity: blend(current.opacity, requested.opacity),
            size: blend(current.size, requested.size),
            verticalSpeed: blend(current.verticalSpeed,
                requested.verticalSpeed),
            horizontalVelocity: {
                x: blend(current.horizontalVelocity.x,
                    requested.horizontalVelocity.x),
                y: blend(current.horizontalVelocity.y,
                    requested.horizontalVelocity.y),
            },
            sway: {
                amplitude: blend(current.sway.amplitude,
                    requested.sway.amplitude),
                frequency: blend(current.sway.frequency,
                    requested.sway.frequency),
            },
        });
        if (JSON.stringify(current) === JSON.stringify(normalized)) {
            return false;
        }
        gameMap.updateCell(x, y, { atmosphericParticles: normalized });
        this.renderMapCell(x, y);
        this.refreshMapCellInspector(x, y);
        return true;
    },

    eraseAtmosphericParticles(x, y, strength = 1) {
        const gameMap = this.getCurrentMap();
        if (! gameMap || strength <= 0) return false;
        const cell = gameMap.getCell(x, y);
        const density = this.blendUnitValue(
            cell.atmosphericParticles.density, 0, strength
        );
        if (cell.atmosphericParticles.density === density) return false;
        gameMap.updateCell(x, y, {
            atmosphericParticles: { density },
        });
        this.renderMapCell(x, y);
        this.refreshMapCellInspector(x, y);
        return true;
    },

    paintEntityPlacement(x, y, brush) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return false;
        }

        const placement = brush.value?.placement;
        if (! placement?.definitionId) {
            return false;
        }

        const existingPlacements = gameMap.getEntityPlacementsAt(x, y);
        const alreadyExists = existingPlacements
            .some(e => e.definitionId === placement.definitionId);
        if (alreadyExists) {
            return false;
        }

        const options = structuredClone(placement);
        if (options.id) {
            const baseId = options.id;
            let suffix = 2;
            while (gameMap.getEntityPlacement(options.id)) {
                options.id = `${baseId}-${suffix++}`;
            }
        }
        const addedPlacement = gameMap.addEntityPlacement(
            placement.definitionId, x, y, options
        );
        if (! addedPlacement) {
            return false;
        }

        if (this.isEntityBrushEditing() &&
            this.mapEditing.entities.idBase) {
            this.mapEditing.entities.preferredId =
                this.getNextEntityPlacementId(
                    gameMap, this.mapEditing.entities.idBase
                );
            this.syncEntityBrushPlacement();
        }

        const previousX = this.mapSelection.x;
        const previousY = this.mapSelection.y;
        this.mapSelection.x = x;
        this.mapSelection.y = y;
        this.mapSelection.entityPlacementId = addedPlacement.id;

        if (
            Number.isInteger(previousX) &&
            Number.isInteger(previousY) &&
            (previousX !== x || previousY !== y)
        ) {
            this.renderMapCell(previousX, previousY);
        }

        this.renderMapCell(x, y);
        this.refreshMapCellInspector(x, y);
        this.updateMapCellInspector();
        this.updateMapEntityInspector();
        return true;
    },

    eraseEntityPlacements(x, y) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return false;
        }

        const placements = gameMap.getEntityPlacementsAt(x, y);
        if (placements.length === 0) {
            return false;
        }

        const erasedPlacementIds = new Set(placements.map(e => e.id));
        for (const placement of placements) {
            gameMap.removeEntityPlacement(placement.id);
        }

        if (erasedPlacementIds.has(this.mapSelection.entityPlacementId)) {
            this.mapSelection.entityPlacementId = null;
        }

        this.renderMapCell(x, y);
        this.refreshMapCellInspector(x, y);
        this.updateMapEntityInspector();
        return true;
    },

    applyMapEyedropper(x, y) {
        switch (this.mapEditing.layer) {
            case "terrain":
                this.sampleSurface(x, y);
                break;

            case "lighting":
                this.sampleLighting(x, y);
                break;

            case "fog":
                this.sampleFog(x, y);
                break;

            case "particles":
                this.sampleAtmosphericParticles(x, y);
                break;

            case "entities":
                this.sampleEntityPlacement(x, y);
                break;

            default:
                console.warn(
                    "Unsupported map editing layer",
                    { layer: this.mapEditing.layer }
                );
        }
    },

    sampleSurface(x, y) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return false;
        }

        const cell = gameMap.getCell(x, y);
        const surfaceState = this.mapEditing.terrain;
        const target = this.getTerrainEditingTarget();

        if (target === "wall" && ! cell.isWall) {
            this.announceMapEditingStatus("There is no wall to sample here.");
            return false;
        }

        let textureId = null;
        let transform = null;

        switch (target) {
            case "floor":
                textureId = cell.floorTextureId;
                transform = cell.floorTextureTransform;
                break;

            case "ceiling":
                textureId = cell.ceilingTextureId;
                transform = cell.ceilingTextureTransform;
                break;

            case "wall":
                textureId = this.sampleWallSurface(cell, surfaceState.wallFace);
                transform = this.sampleWallSurfaceTransform(
                    cell,
                    surfaceState.wallFace
                );
                break;

            default:
                return false;
        }

        if (target === "wall" && surfaceState.wallFace === "all" &&
            (! textureId || ! transform)) {
            this.announceMapEditingStatus(
                "Choose an individual wall face to sample.");
            return false;
        }
        if (! this.hasValidTerrainTexture(textureId)) {
            this.announceMapEditingStatus(
                target === "ceiling" && textureId === null
                    ? "There is no ceiling to sample here."
                    : `The ${target} texture is missing from this World.`);
            return false;
        }
        this.setTerrainTexturePalette(target, [textureId]);
        if (transform) {
            surfaceState.transforms[target] = { ...transform };
        }
        this.updateSurfaceEditingControls();
        this.setTerrainBrushFromControls();
        return true;
    },

    sampleWallSurface(cell, wallFace) {
        if (wallFace !== "all") {
            return cell.wallTextureIds[wallFace];
        }

        const textureIds = this.wallFaces.map(f => cell.wallTextureIds[f]);
        const firstTextureId = textureIds[0];
        const allFacesMatch = textureIds.every(t => t === firstTextureId);

        return allFacesMatch ? firstTextureId : null;
    },

    sampleWallSurfaceTransform(cell, wallFace) {
        if (wallFace !== "all") {
            return cell.wallTextureTransforms[wallFace];
        }

        const transforms = this.wallFaces.map(
            face => cell.wallTextureTransforms[face]
        );
        const firstTransform = transforms[0];
        const allFacesMatch = transforms.every(
            transform => this.surfaceTransformsMatch(transform, firstTransform)
        );

        return allFacesMatch ? firstTransform : null;
    },

    sampleLighting(x, y) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return;
        }

        const ambientLight = gameMap.getCell(x, y).ambientLight;
        const intensity = Math.max(
            ambientLight.r,
            ambientLight.g,
            ambientLight.b
        );

        let color = "#ffffff";
        if (intensity > 0) {
            color = this.rgbToHex({
                r: ambientLight.r / intensity,
                g: ambientLight.g / intensity,
                b: ambientLight.b / intensity,
            });
        }

        this.mapEditing.lighting.color = color;
        this.mapEditing.lighting.intensity = intensity;

        this.updateLightingEditingControls();
        this.setLightingBrushFromControls();
    },

    rgbToHex(color) {
        const toHex = value => {
            const channel = Math.round(this.clampUnitValue(value) * 255);
            return channel.toString(16).padStart(2, "0");
        };

        return `#${toHex(color.r)}${toHex(color.g)}${toHex(color.b)}`;
    },

    updateLightingEditingControls() {
        const lightingState = this.mapEditing.lighting;
        const $color = document.getElementById("lightingColor");
        const $intensity = document.getElementById("lightingIntensity");
        const $intensityValue = document.getElementById("lightingIntensityValue");

        if ($color) {
            $color.value = lightingState.color;
        }
        const $hex = document.getElementById("lightingColorHex");
        if ($hex) $hex.value = lightingState.color;

        if ($intensity) {
            $intensity.value = lightingState.intensity;
        }

        if ($intensityValue) {
            $intensityValue.value = lightingState.intensity.toFixed(2);
        }
    },

    sampleFog(x, y) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return;
        }

        const cell = gameMap.getCell(x, y);
        this.mapEditing.fog.color = this.rgbToHex(cell.fogColor);
        this.mapEditing.fog.density = cell.fogDensity;
        this.updateFogEditingControls();
        this.setFogBrushFromControls();
    },

    updateFogEditingControls() {
        const fogState = this.mapEditing.fog;
        const $color = document.getElementById("fogColor");
        const $density = document.getElementById("fogDensity");
        const $densityValue = document.getElementById("fogDensityValue");

        if ($color) {
            $color.value = fogState.color;
        }
        const $hex = document.getElementById("fogColorHex");
        if ($hex) $hex.value = fogState.color;

        if ($density) {
            $density.value = fogState.density;
        }

        if ($densityValue) {
            $densityValue.value = fogState.density.toFixed(2);
        }
    },

    sampleAtmosphericParticles(x, y) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) return;
        const particles = gameMap.getCell(x, y).atmosphericParticles;
        const velocity = particles.horizontalVelocity;
        const speed = Math.hypot(velocity.x, velocity.y);
        const direction = this.getAtmosphericParticleDirection(
            velocity,
            this.mapEditing.particles.horizontalDirection
        );
        this.mapEditing.particles = {
            density: particles.density,
            color: this.rgbToHex(particles.color),
            opacity: particles.opacity,
            size: particles.size,
            verticalSpeed: particles.verticalSpeed,
            horizontalDirection: direction,
            horizontalSpeed: speed,
            swayAmplitude: particles.sway.amplitude,
            swayFrequency: particles.sway.frequency,
        };
        this.updateParticleEditingControls();
        this.setParticleBrushFromControls();
    },

    updateParticleEditingControls() {
        const state = this.mapEditing.particles;
        const $color = document.getElementById("particleColor");
        if ($color) $color.value = state.color;
        const $hex = document.getElementById("particleColorHex");
        if ($hex) $hex.value = state.color;
        const $dial = document.getElementById("particleDirectionDial");
        if ($dial) $dial.value = state.horizontalDirection;
        const controls = [
            ["Density", "density", 2],
            ["Opacity", "opacity", 2],
            ["Size", "size", 1],
            ["VerticalSpeed", "verticalSpeed", 1],
            ["HorizontalDirection", "horizontalDirection", 0, "°"],
            ["HorizontalSpeed", "horizontalSpeed", 1],
            ["SwayAmplitude", "swayAmplitude", 2],
            ["SwayFrequency", "swayFrequency", 1],
        ];
        for (const [id, property, precision, suffix = ""] of controls) {
            const $input = document.getElementById(`particle${id}`);
            const $output = document.getElementById(`particle${id}Value`);
            if ($input) $input.value = state[property];
            if ($output) {
                $output.value = `${state[property].toFixed(precision)}${suffix}`;
            }
        }
    },

    useSelectedEntityAsBrush() {
        const placement = this.getSelectedMapEntity();
        if (! placement) {
            return false;
        }
        this.sampleEntityPlacement(placement.x, placement.y, placement.id,
            { retainId: true });
        this.setMapEditingTool("brush");
        this.announceMapEditingStatus(
            `Using ${placement.id} as the Entity Brush template.`
        );
        return true;
    },

    sampleEntityPlacement(x, y, placementId = null,
        { retainId = false } = {}) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return;
        }

        const placements = gameMap.getEntityPlacementsAt(x, y);
        if (placements.length === 0) {
            return;
        }

        const source = placements.find(entry => entry.id === placementId) ??
            placements[placements.length - 1];
        const placement = structuredClone(source);
        delete placement.id;
        delete placement.x;
        delete placement.y;

        this.mapEditing.entities.selectedDefinitionId = placement.definitionId;
        this.mapEditing.entities.partyConfigurationId = Object.hasOwn(
            placement, "partyConfigurationId")
            ? placement.partyConfigurationId : undefined;
        this.mapEditing.entities.partyVariantId =
            placement.partyVariantId ?? null;

        this.entityBrushDraftMap = new GameMap(5, 5, {
            id: "editor-brush-draft",
        });
        this.entityBrushDraftMap.addEntityPlacement(
            placement.definitionId, 2, 2,
            { ...placement, id: "brush_draft" }
        );
        let idBase = "";
        if (retainId) {
            const match = /^(.*)-([2-9][0-9]*)$/.exec(source.id);
            idBase = match && gameMap.getEntityPlacement(match[1])
                ? match[1] : source.id;
        }
        this.mapEditing.entities.idBase = idBase;
        this.mapEditing.entities.preferredId = this.getNextEntityPlacementId(
            gameMap, idBase
        );
        this.syncEntityBrushPlacement();
        this.renderEntityDefinitionPalette();
        this.updateEntityBrushPartyControls();
        this.updateMapEntityInspector();
    },

    receiveTestPreviewState(payload) {
        const state = this.testPreview;
        state.playerPosition = payload.player;
        const mapId = payload.mapId ?? payload.player?.mapId;
        if (typeof mapId === "string" && mapId.length > 0) {
            state.activeMapId = mapId;
        }
        const viewport = payload.viewport;
        if (viewport && (viewport.width !== state.viewport?.width ||
            viewport.height !== state.viewport?.height)) {
            state.viewport = viewport;
            this.fitTestPreview?.();
        }
        this.updateEditorStatus();
    },

    getTestStatusMap() {
        const isTest = document.getElementById("tabTest")?.checked;
        const state = this.testPreview;
        if (! isTest || ! state.isReady) {
            return null;
        }
        // Older preview packets only included the map ID on the player.
        const mapId = state.playerPosition?.mapId ?? state.activeMapId;
        return mapId ? this.world?.getMap(mapId) ?? null : null;
    },

    openTestStatusMap() {
        const gameMap = this.getTestStatusMap();
        if (! gameMap) {
            return false;
        }
        const $mapTab = document.getElementById("tabMap");
        if (! $mapTab) {
            return false;
        }
        const mapId = gameMap.id;
        // A native radio click runs the normal workspace lifecycle, including
        // disposing the Test snapshot, before rebuilding the selected map.
        $mapTab.click();
        this.selectMap(mapId);
        return true;
    },

    renderEditorStatusMap() {
        const isTest = document.getElementById("tabTest")?.checked;
        const testMap = this.getTestStatusMap();
        // Never show an authored selection as the active runtime map.
        const gameMap = isTest ? testMap : this.getCurrentMap();
        const region = gameMap && this.world?.regions?.find(entry =>
            entry.id === gameMap.regionId);
        const $status = document.getElementById("editorStatusContext");
        const $dimensions = document.getElementById("editorStatusDimensions");
        if ($status) {
            const label = gameMap
                ? `${region?.name ?? "Unknown region"} › ${gameMap.name}`
                : isTest ? "Waiting for preview map…" : "No map selected";
            if ($status.textContent !== label) {
                $status.textContent = label;
            }
            $status.disabled = ! testMap;
            $status.title = testMap ? "Open this map in the editor" : "";
        }
        if ($dimensions) {
            $dimensions.value = gameMap
                ? `${gameMap.width} × ${gameMap.height}`
                : "--";
        }
    },

    updateEditorStatus(coordinate = null) {
        if (document.getElementById("tabTest")?.checked) {
            coordinate = this.testPreview.isReady
                ? this.testPreview.playerPosition : null;
        }
        const $position = document.getElementById("editorStatusPosition");
        if ($position) {
            const showCoordinates =
                Number.isFinite(coordinate?.x) &&
                Number.isFinite(coordinate?.y);
            $position.textContent = showCoordinates
                ? `(${coordinate.x}, ${coordinate.y})`
                : "\u00A0";
        }
        this.renderEditorStatusMap();
    },

    getCurrentMap() {
        return this.world.getMap(this.currentMapId);
    },

    clearMapSelection() {
        this.mapSelection.x = null;
        this.mapSelection.y = null;
        this.mapSelection.entityPlacementId = null;

        const $cellInspector = document.getElementById("mapCellInspector");
        if ($cellInspector) {
            $cellInspector.hidden = true;
        }

        this.hideMapEntityInspector();
    },

    createNewMap(regionId, name, width, height, appearance = null) {
        const gameMap = this.world.createMap(regionId, name, width, height) ||
            null;
        if (gameMap && appearance !== false) {
            this.initializeEditorMapTextures?.(gameMap, appearance ?? {});
        }
        return gameMap;
    },

    selectMap(mapId) {
        this.closeMapSelectionContextMenu?.();
        const gameMap = this.world.getMap(mapId);
        if (! gameMap) {
            console.error("Invalid map ID", { mapId });
            return;
        }

        if (gameMap !== this.getCurrentMap()) this.closeSurfaceTexturePicker?.();

        this.clearHeldMapActions();
        this.cancelMapSelectionTransform({ announce: false });
        if (this.currentMapId !== mapId) this.resetMapRegionSelection();

        const previousCursor = {
            x: this.mapSelection.x,
            y: this.mapSelection.y,
        };
        this.currentRegionId = gameMap.regionId;
        this.currentMapId = mapId;
        this.mapEditing.entrance.isSelecting = false;
        this.mapEditing.entrance.label = null;
        this.clearMapSelection();

        const entrance = gameMap.getEntrance();
        this.mapEditing.entrance.direction =
            GameMap.isValidDirection(entrance.direction)
                ? entrance.direction
                : 0;

        const $map = document.getElementById("map");
        if ($map) {
            delete $map.dataset.empty;
        }

        this.initializeMap(
            gameMap.width,
            gameMap.height
        );
        this.initializeMapKeyboardCursor(previousCursor);

        this.updateRegionSelectionControl();
        this.updateMapSelectionControls();
        this.updateWorldControls();
        this.updateMapBackgroundControl?.();
        this.updateEditorStatus();
        this.updateMapEntranceControls();
        this.updateMapGeneratorControls?.();
        this.renderMapMinimapControls();
        this.updateMapSidebarWorkspace();
    },

    initializeMap(width, height) {
        const $map = document.getElementById("map");
        if (! $map) {
            console.error("Map element was not found");
            return;
        }

        this.mapWidth = width;
        this.mapHeight = height;

        $map.replaceChildren();
        $map.style.setProperty("--map-width", width);
        $map.style.setProperty("--map-height", height);

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                const $cell = this.createMapElement(x, y);
                $map.appendChild($cell);
            }
        }
        this.mapCellElementCache = [...$map.children];

        this.renderMap();
        this.resizeMap();
    },

    clearCurrentMap() {
        this.closeSurfaceTexturePicker?.();
        this.closeMapSelectionContextMenu?.();
        this.clearHeldMapActions();
        this.cancelMapSelectionTransform({ announce: false });
        this.resetMapRegionSelection();
        this.clearMapEditHistory();
        this.currentMapId = null;
        this.clearMapSelection();

        const $map = document.getElementById("map");
        if ($map) {
            $map.replaceChildren();
            $map.removeAttribute("style");
            $map.dataset.empty = "true";
        }
        this.mapCellElementCache = null;

        this.mapWidth = 0;
        this.mapHeight = 0;
        this.mapEditing.entrance.direction = 0;
        this.mapEditing.entrance.label = null;
        this.mapEditing.entrance.isSelecting = false;
        this.updateMapSelectionControls();
        this.updateWorldControls();
        this.updateMapBackgroundControl?.();
        this.updateEditorStatus();
        this.updateMapEntranceControls();
        this.updateMapGeneratorControls?.();
        this.renderMapMinimapControls();
        this.updateMapSidebarWorkspace();
    },

    createMapElement(x, y) {
        const $cell = document.createElement("div");
        $cell.dataset.x = x;
        $cell.dataset.y = y;
        $cell.classList.add("cell");

        return $cell;
    },

    renderMap() {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return;
        }

        for (let y = 0; y < gameMap.height; y++) {
            for (let x = 0; x < gameMap.width; x++) {
                this.renderMapCell(x, y);
            }
        }
    },

    renderMapCell(x, y) {
        const gameMap = this.getCurrentMap();
        const cell = gameMap.getCell(x, y);
        const $cell = this.getMapCellElement(gameMap, x, y);
        if (! $cell) {
            return;
        }

        $cell.replaceChildren();
        $cell.classList.toggle("wall", cell.isWall);
        $cell.classList.toggle("floor", ! cell.isWall);
        $cell.dataset.type = cell.type;

        switch (this.mapEditing.layer) {
            case "terrain":
                this.renderMapCellSurfaces($cell, cell);
                break;

            case "lighting":
                this.renderMapCellLighting($cell, cell);
                break;

            case "fog":
                this.renderMapCellFog($cell, cell);
                break;

            case "particles":
                this.renderMapCellAtmosphericParticles($cell, cell);
                break;
        }

        this.renderMapCellEntityPlacements($cell, x, y);
        this.renderMapCellEntrance($cell, x, y);

        const isSelected =
            this.mapSelection.x === x &&
            this.mapSelection.y === y;
        const hasSelectedPlacement = isSelected &&
            this.mapEditing.layer === "entities" &&
            Boolean(this.mapSelection.entityPlacementId) &&
            Boolean(gameMap.getEntityPlacement(
                this.mapSelection.entityPlacementId));
        $cell.classList.remove("selected");
        $cell.classList.toggle("focused-cell",
            isSelected && ! hasSelectedPlacement);
        this.renderMapRegionSelectionCell(x, y, $cell);
    },

    renderMapCellEntrance($cell, x, y) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return;
        }
        const points = [
            ["Default", gameMap.getEntrance()],
            ...Object.entries(gameMap.getNamedEntrances()),
        ].filter(([, point]) => point.x === x && point.y === y);
        if (points.length === 0) {
            return;
        }
        const $preview = document.createElement("div");
        $preview.classList.add("map-entrance-preview");
        const [, firstPoint] = points[0];
        const firstDirection = this.mapDirections[firstPoint.direction];
        $preview.textContent = points.length > 1 ? "◆" :
            firstDirection?.arrow ?? "◆";
        $preview.title = points.map(([label, point]) => {
            const direction = this.mapDirections[point.direction];
            return `${label} entrance: (${x}, ${y})` +
                (direction ? `, facing ${direction.name}` :
                    ", keep facing");
        }).join("; ");
        $preview.setAttribute("aria-hidden", "true");
        $cell.appendChild($preview);
    },

    renderMapCellSurfaces($cell, cell) {
        switch (this.getTerrainEditingTarget()) {
            case "floor":
                this.renderMapFloorSurface($cell, cell);
                break;

            case "ceiling":
                this.renderMapCeilingSurface($cell, cell);
                break;

            case "wall":
                this.renderMapWallSurfaces($cell, cell);
                break;
        }
    },

    renderMapFloorSurface($cell, cell) {
        const $surface =
            this.createSurfacePreview(cell.floorTextureId, "floor");
        $surface.classList.toggle("surface-under-wall", cell.isWall);
        $cell.appendChild($surface);
    },

    renderMapCeilingSurface($cell, cell) {
        const $surface =
            this.createSurfacePreview(cell.ceilingTextureId, "ceiling");
        $surface.classList.toggle("surface-under-wall", cell.isWall);
        $cell.appendChild($surface);
    },

    createSurfacePreview(textureId, type) {
        const $surface = document.createElement("div");

        $surface.classList.add("surface-preview", `surface-${type}`);

        if (textureId === null) {
            $surface.classList.add("surface-empty");
            $surface.title = "No texture";

            return $surface;
        }

        $surface.style.setProperty(
            "--surface-color",
            this.getTextureEditorColor(textureId)
        );

        $surface.dataset.textureId = textureId;
        $surface.title = textureId;

        return $surface;
    },

    getTextureEditorColor(textureId) {
        let hash = 0;
        for (let i = 0; i < textureId.length; i++) {
            hash = ((hash * 31) + textureId.charCodeAt(i)) >>> 0;
        }

        const hue = hash % 360;
        return `hsl(${hue} 55% 45%)`;
    },

    renderMapWallSurfaces($cell, cell) {
        if (! cell.isWall) {
            return;
        }

        for (const wallFace of this.wallFaces) {
            const textureId = cell.wallTextureIds[wallFace];

            const $surface = this.createSurfacePreview(textureId, "wall");
            $surface.classList.add("wall-face", `wall-face-${wallFace}`);
            $surface.dataset.wallFace = wallFace;

            $cell.appendChild($surface);
        }
    },

    renderMapCellLighting($cell, cell) {
        const ambientLight = cell.ambientLight;
        const red = Math.round(this.clampUnitValue(ambientLight.r) * 255);
        const green = Math.round(this.clampUnitValue(ambientLight.g) * 255);
        const blue = Math.round(this.clampUnitValue(ambientLight.b) * 255);

        const $preview = document.createElement("div");
        $preview.classList.add("lighting-preview");
        $preview.style.setProperty(
            "--lighting-color",
            `rgb(${red} ${green} ${blue})`
        );

        $preview.title =
            `Light: ${ambientLight.r.toFixed(2)}, ` +
            `${ambientLight.g.toFixed(2)}, ` +
            ambientLight.b.toFixed(2);

        $cell.appendChild($preview);
    },

    renderMapCellFog($cell, cell) {
        const density = this.clampUnitValue(cell.fogDensity);
        if (density === 0) {
            return;
        }

        const fogColor = cell.fogColor;

        const red = Math.round(this.clampUnitValue(fogColor.r) * 255);
        const green = Math.round(this.clampUnitValue(fogColor.g) * 255);
        const blue = Math.round(this.clampUnitValue(fogColor.b) * 255);

        const $preview = document.createElement("div");
        $preview.classList.add("fog-preview");

        $preview.style.setProperty(
            "--fog-color",
            `rgb(${red} ${green} ${blue})`
        );

        $preview.style.setProperty("--fog-density", density);
        $preview.title =
            `Fog: ${this.rgbToHex(fogColor)}, ${Math.round(density * 100)}%`;

        $cell.appendChild($preview);
    },

    renderMapCellAtmosphericParticles($cell, cell) {
        const particles = cell.atmosphericParticles;
        if (particles.density <= 0 || particles.opacity <= 0) {
            return;
        }
        const $preview = document.createElement("div");
        $preview.classList.add("particle-preview");
        $preview.style.color = this.rgbToHex(particles.color);
        $preview.style.opacity = String(particles.opacity);
        const previewScale = 25 + (particles.size - 1) / 15 * 50;
        $preview.style.setProperty("--particle-preview-size",
            `${previewScale}%`);
        const $marker = document.createElement("span");
        $marker.classList.add("particle-preview-marker");
        $preview.appendChild($marker);
        $preview.title = `Particles: density ` +
            `${Math.round(particles.density * 100)}%, ` +
            `${this.rgbToHex(particles.color)}, size ` +
            `${particles.size.toFixed(1)}`;
        $cell.appendChild($preview);
    },

    renderMapCellEntityPlacements($cell, x, y) {
        const gameMap = this.getCurrentMap();
        if (! gameMap) {
            return;
        }

        const placements = gameMap.getEntityPlacementsAt(x, y);
        if (placements.length === 0) {
            return;
        }

        const isSelectedCell =
            this.mapSelection.x === x &&
            this.mapSelection.y === y;

        const canShowSelectedPlacement =
            this.mapEditing.layer === "entities" &&
            isSelectedCell &&
            this.mapSelection.entityPlacementId;

        const selectedPlacement = canShowSelectedPlacement
            ? placements.find(e => e.id === this.mapSelection.entityPlacementId)
            : null;

        const placement = selectedPlacement ?? placements.at(-1);
        const definition =
            this.world.getEntityDefinition(placement.definitionId);

        const $preview = document.createElement("div");
        $preview.classList.add("entity-placement-preview");

        if (selectedPlacement) {
            $preview.classList.add("selected-placement");
        }

        $preview.dataset.placementId = placement.id;
        $preview.textContent =
            definition?.mapCharacter ??
            definition?.name?.charAt(0) ??
            "?";

        $preview.title = placement.properties.name ?? definition?.name ??
            placement.definitionId;

        if (placements.length > 1) {
            $preview.dataset.count = placements.length;
        }

        $cell.appendChild($preview);
    },

    initializeMapResizer() {
        const $leftPane = document.querySelector(".left.pane");
        if (! $leftPane) {
            console.error("Editor map pane was not found");
            return;
        }

        this.mapResizeObserver = new ResizeObserver(() => {
            this.resizeMap();
        });

        this.mapResizeObserver.observe($leftPane);
    },

    resizeMap() {
        const $leftPane = document.querySelector(".left.pane");
        const $map = document.getElementById("map");

        const hasMapDimensions =
            Number.isInteger(this.mapWidth) &&
            Number.isInteger(this.mapHeight);

        if (! $leftPane || ! $map || ! hasMapDimensions) {
            return;
        }

        const availableWidthPx = $leftPane.clientWidth;
        const availableHeightPx = $leftPane.clientHeight;
        const maximumCellWidthPx = availableWidthPx / this.mapWidth;
        const maximumCellHeightPx = availableHeightPx / this.mapHeight;

        const cellSizePx = Math.max(
            1,
            Math.floor(Math.min(maximumCellWidthPx, maximumCellHeightPx))
        );

        $map.style.setProperty("--map-cell-size", `${cellSizePx}px`);
    },
};
