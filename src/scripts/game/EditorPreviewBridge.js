"use strict";

const EditorPreviewBridge = {
    initialize() {
        const parameters = new URLSearchParams(window.location.search);
        if (window.parent === window ||
            parameters.get("editorPreview") !== "1") return;
        this.sessionId = parameters.get("previewSessionId");
        if (! this.sessionId) return;
        this.retired = false;
        this.initializeKnowledgeDebug();
        this.messageListener = event => this.handleMessage(event);
        this.pagehideListener = () => this.retire();
        this.mapReadyListener = () => {
            if (this.stateTimer !== null) {
                this.refreshPreviewState(true);
            }
        };
        window.addEventListener("tq-preview-map-ready", this.mapReadyListener);
        window.addEventListener("message", this.messageListener);
        window.addEventListener("pagehide", this.pagehideListener);
        this.sendMessage(EditorPreviewProtocol.messageTypes.ready, {
            canApplyWorld: Boolean(
                window.TardQuestEditorPreviewRuntime?.applyWorld),
        });
    },

    retire() {
        if (this.retired) return;
        this.retired = true;
        this.stopKnowledgeDebug();
        if (this.stateTimer !== null) clearInterval(this.stateTimer);
        this.stateTimer = null;
        this.stateSignature = null;
        if (this.knowledgeDebug) {
            this.knowledgeDebug.selectedId = null;
            this.knowledgeDebug.signature = null;
        }
        window.removeEventListener("tq-preview-map-ready",
            this.mapReadyListener);
        window.removeEventListener("message", this.messageListener);
        window.removeEventListener("pagehide", this.pagehideListener);
        window.TardQuestEditorPreviewRuntime?.retire();
    },

    initializeKnowledgeDebug() {
        this.knowledgeDebug = {
            active: false, selectedId: null, signature: null,
        };
        this.stateTimer = null;
        this.stateSignature = null;
        this.lastStateSentAtMs = null;
    },

    stopKnowledgeDebug() {
        if (this.knowledgeDebug) this.knowledgeDebug.active = false;
    },

    setKnowledgeDebugActive(active) {
        if (! this.knowledgeDebug || this.retired) return;
        this.knowledgeDebug.active = active;
        if (active) this.refreshKnowledgeDebug(true);
    },

    startPreviewState() {
        if (this.retired) return;
        this.refreshPreviewState(true);
        if (this.stateTimer !== null) clearInterval(this.stateTimer);
        this.stateTimer = setInterval(() => this.refreshPreviewState(), 300);
    },

    refreshPreviewState(force = false) {
        if (this.retired) return;
        const session = window.TardQuestWorldRuntime;
        const player = session?.player;
        const surface = document.getElementById("interface");
        const width = surface ? Math.max(surface.offsetWidth,
            surface.scrollWidth) + surface.offsetLeft : 0;
        const height = surface ? Math.max(surface.offsetHeight,
            surface.scrollHeight) + surface.offsetTop : 0;
        const payload = {
            mapId: typeof session?.map?.id === "string"
                ? session.map.id : null,
            player: Number.isFinite(player?.x) && Number.isFinite(player?.y) &&
                typeof session?.map?.id === "string"
                ? { x: player.x, y: player.y, mapId: session.map.id } : null,
            viewport: width > 0 && height > 0 ? { width, height } : null,
        };
        const signature = JSON.stringify(payload);
        const nowMs = Date.now();
        const heartbeatDue = this.lastStateSentAtMs === null ||
            nowMs - this.lastStateSentAtMs >= 2000;
        if (force || signature !== this.stateSignature || heartbeatDue) {
            this.stateSignature = signature;
            this.lastStateSentAtMs = nowMs;
            this.sendMessage(EditorPreviewProtocol.messageTypes.previewState,
                payload);
        }
        this.refreshKnowledgeDebug(force);
    },

    getKnowledgeDebugEntities() {
        const session = window.TardQuestWorldRuntime;
        return session?.map?.entities.filter(entity =>
            entity !== session.player && entity.isActive && entity.isAlive &&
            (entity.knowledge || entity.placementId || entity.runtimeEntityId)
        ) ?? [];
    },

    knowledgeDebugEntityId(entity) {
        return String(entity.placementId ?? entity.runtimeEntityId ?? entity.id);
    },

    refreshKnowledgeDebug(force = false) {
        const debug = this.knowledgeDebug;
        const session = window.TardQuestWorldRuntime;
        const map = session?.map;
        if (this.retired || ! debug?.active || ! map) return;
        const entities = this.getKnowledgeDebugEntities();
        const entity = entities.find(candidate =>
            this.knowledgeDebugEntityId(candidate) === debug.selectedId
        ) ?? entities[0];
        debug.selectedId = entity ? this.knowledgeDebugEntityId(entity) : null;
        const payload = {
            npcs: entities.map(npc => ({
                id: this.knowledgeDebugEntityId(npc),
                name: String(npc.name ?? this.knowledgeDebugEntityId(npc)),
            })),
            selectedId: debug.selectedId, belief: null, diagnostics: null,
            details: "",
        };
        if (entity) {
            const memory = entity.knowledge;
            const goal = entity.hasTarget?.() ? entity.target : null;
            const path = memory && goal ? map.findBelievedPath(entity,
                [entity.x, entity.y], [goal.x, goal.y]) : null;
            const goalText = goal ? `${goal.x},${goal.y}` : "none";
            const routeText = path ? `${path.length - 1} steps` : "unavailable";
            payload.details = `Goal: ${goalText}; believed route: ${routeText}.`;
            if (memory) {
                payload.belief = {
                    width: memory.width, height: memory.height,
                    cells: Array.from(memory.cells),
                    hazards: [...memory.hazards.keys()].map(key => {
                        const [x, y] = key.split(",").map(Number);
                        return { x, y };
                    }),
                    route: (path ?? []).map(([x, y]) => ({ x, y })),
                    goal: goal ? { x: goal.x, y: goal.y } : null,
                    blocked: memory.lastBlocked ? {
                        x: memory.lastBlocked.x, y: memory.lastBlocked.y,
                    } : null,
                    position: { x: entity.x, y: entity.y },
                };
                const blocked = memory.lastBlocked;
                payload.details = `Revision ${memory.revision}; unknown: ` +
                    `${memory.unknown}; goal: ${goalText}; believed route: ` +
                    `${routeText}; last blocked: ${blocked
                        ? `${blocked.x},${blocked.y} (${blocked.obstruction})`
                        : "none"}.`;
            }
            const turn = entity._movementTurnDebug;
            const sequences = session.scriptBridge?.sequences?.inspect() ?? [];
            payload.diagnostics = {
                revision: memory?.revision ?? null,
                unknownCells: memory ? memory.cells.reduce((count, cell) =>
                    count + (cell === 0 ? 1 : 0), 0) : null,
                unknownPolicy: memory?.unknown ?? null,
                goal: goal ? { x: goal.x, y: goal.y } : null,
                route: { available: Boolean(path),
                    steps: path ? Math.max(0, path.length - 1) : null },
                lastBlocked: memory?.lastBlocked ? {
                    x: memory.lastBlocked.x, y: memory.lastBlocked.y,
                    obstruction: memory.lastBlocked.obstruction,
                } : null,
                remainingSteps: turn?.remaining ?? 0,
                lastAllowance: turn?.allowance ?? null,
                spawner: session.scriptBridge?.entitySpawnerId(entity) || null,
                movementOwner: entity.scriptedMovementOwner?.session.id ?? null,
                sequences: sequences.map(sequence => ({
                    owner: sequence.owner, locked: sequence.locked,
                    tasks: sequence.tasks.map(task => ({
                        kind: task.kind, outcome: task.outcome,
                    })),
                })),
                inputLocks: GameControl.inputLocks.inspect().map(lock => ({
                    owner: lock.owner, movement: lock.movement,
                    actions: lock.actions,
                })),
            };
            payload.details += ` Remaining steps: ${turn?.remaining ?? 0}; ` +
                `last allowance: ${turn?.allowance ?? "none"}; spawner: ` +
                `${session.scriptBridge?.entitySpawnerId(entity) || "none"}; ` +
                `movement owner: ` +
                `${entity.scriptedMovementOwner?.session.id ?? "none"}.`;
            payload.details += ` Sequences: ${sequences.length
                ? sequences.map(sequence => `${sequence.owner}` +
                    `${sequence.locked ? " (input locked)" : ""}: ` +
                    sequence.tasks.filter(task => task.outcome === "running")
                        .map(task => task.kind).join(", ")).join("; ")
                : "none"}.`;
            payload.details += ` Input locks: ${GameControl.inputLocks.inspect()
                .map(lock => lock.owner).join(", ") || "none"}.`;
        }
        payload.details = payload.details.slice(0, 20000);
        const signature = JSON.stringify(payload);
        if (force || signature !== debug.signature) {
            debug.signature = signature;
            this.sendMessage(EditorPreviewProtocol.messageTypes
                .knowledgeSnapshot, payload);
        }
    },

    async handleMessage(event) {
        const messageCameFromEditor =
            ! this.retired && Boolean(this.sessionId) &&
            EditorPreviewProtocol.isMessage(event.data) &&
            event.data.sessionId === this.sessionId &&
            event.source === window.parent &&
            EditorPreviewProtocol.isExpectedOrigin(event.origin);
        if (messageCameFromEditor && EditorPreviewProtocol.isMessage(
            event.data, EditorPreviewProtocol.messageTypes.musicActive
        )) {
            const payload = event.data.payload ?? {};
            const runtime = window.TardQuestEditorPreviewRuntime;
            if (typeof runtime?.setPresentationActive === "function") {
                runtime.setPresentationActive(payload.active === true, {
                    speechEnabled: payload.speechEnabled !== false,
                });
            } else {
                runtime?.setMusicActive?.(payload.active === true);
            }
            return;
        }
        if (messageCameFromEditor && event.data.type ===
            EditorPreviewProtocol.messageTypes.knowledgeActive) {
            if (typeof event.data.payload?.active === "boolean") {
                this.setKnowledgeDebugActive(event.data.payload.active);
            }
            return;
        }
        if (messageCameFromEditor && event.data.type ===
            EditorPreviewProtocol.messageTypes.knowledgeSelect) {
            const id = event.data.payload?.entityId;
            if (typeof id === "string" && this.getKnowledgeDebugEntities()
                .some(entity => this.knowledgeDebugEntityId(entity) === id)) {
                this.knowledgeDebug.selectedId = id;
                this.refreshKnowledgeDebug(true);
            }
            return;
        }
        const messageIsApplicable =
            EditorPreviewProtocol.isMessage(
                event.data,
                EditorPreviewProtocol.messageTypes.applyWorld
            );
        if (! messageCameFromEditor || ! messageIsApplicable) {
            return;
        }

        const runtime = window.TardQuestEditorPreviewRuntime;
        if (typeof runtime?.applyWorld !== "function") {
            this.sendError(
                event.data.requestId,
                "The game preview runtime is unavailable."
            );
            return;
        }

        try {
            const result = await runtime.applyWorld(event.data.payload);
            if (! result?.success) {
                this.sendError(
                    event.data.requestId,
                    result?.message ?? "The world data could not be applied."
                );
                return;
            }

            this.sendMessage(
                EditorPreviewProtocol.messageTypes.worldApplied,
                result,
                event.data.requestId
            );
            this.startPreviewState();
        } catch (error) {
            console.error("Could not apply the editor preview world", error);
            this.sendError(
                event.data.requestId,
                error?.message ?? "The world data could not be applied."
            );
        }
    },

    sendError(requestId, message) {
        this.sendMessage(
            EditorPreviewProtocol.messageTypes.error,
            { message },
            requestId
        );
    },

    sendMessage(type, payload = {}, requestId = null) {
        if (this.retired || ! this.sessionId) return;
        const message = EditorPreviewProtocol.createMessage(
            type,
            payload,
            requestId,
            this.sessionId
        );

        window.parent.postMessage(
            message,
            EditorPreviewProtocol.getTargetOrigin()
        );
    },
};

EditorPreviewBridge.initialize();
