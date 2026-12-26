"use strict";

const EditorPreviewProtocol = Object.freeze({
    namespace: "tardquest-editor-preview",
    version: 1,

    messageTypes: Object.freeze({
        ready: "ready",
        musicActive: "music-active",
        applyWorld: "apply-world",
        worldApplied: "world-applied",
        error: "error",
        scriptOutput: "script-output",
        previewState: "preview-state",
        knowledgeSnapshot: "knowledge-snapshot",
        knowledgeActive: "knowledge-active",
        knowledgeSelect: "knowledge-select",
    }),

    createMessage(type, payload = {}, requestId = null, sessionId = null) {
        return {
            namespace: this.namespace,
            version: this.version,
            type,
            requestId,
            sessionId,
            payload,
        };
    },

    isMessage(message, type = null) {
        const messageIsValid =
            message !== null &&
            typeof message === "object" &&
            ! Array.isArray(message) &&
            message.namespace === this.namespace &&
            message.version === this.version &&
            typeof message.type === "string";
        if (! messageIsValid) {
            return false;
        }

        return type === null || message.type === type;
    },

    isExpectedOrigin(origin) {
        return window.location.origin === "null" ||
            origin === window.location.origin;
    },

    isPoint(value) {
        return value !== null && typeof value === "object" &&
            Number.isFinite(value.x) && Number.isFinite(value.y);
    },

    isPreviewState(payload) {
        return payload !== null && typeof payload === "object" &&
            ! Array.isArray(payload) &&
            (payload.mapId === undefined || payload.mapId === null ||
                (typeof payload.mapId === "string" &&
                    payload.mapId.length > 0 &&
                    payload.mapId.length <= 4096)) &&
            (payload.player === null || (this.isPoint(payload.player) &&
                typeof payload.player.mapId === "string")) &&
            (payload.viewport === null || (
                Number.isFinite(payload.viewport?.width) &&
                Number.isFinite(payload.viewport?.height) &&
                payload.viewport.width > 0 &&
                payload.viewport.height > 0 &&
                payload.viewport.width <= 16384 &&
                payload.viewport.height <= 16384));
    },

    isKnowledgeDiagnostics(value) {
        if (! value || typeof value !== "object" || Array.isArray(value)) {
            return false;
        }
        const count = number => Number.isSafeInteger(number) && number >= 0;
        const text = string => typeof string === "string" &&
            string.length <= 4096;
        const point = position => position === null ||
            (this.isPoint(position) && count(position.x) && count(position.y) &&
                position.x <= 1048576 && position.y <= 1048576);
        return (value.revision === null || count(value.revision)) &&
            (value.unknownCells === null || (count(value.unknownCells) &&
                value.unknownCells <= 1048576)) &&
            [null, "avoid", "attempt"].includes(value.unknownPolicy) &&
            point(value.goal) && point(value.lastBlocked) &&
            (value.lastBlocked === null || text(value.lastBlocked.obstruction)) &&
            typeof value.route?.available === "boolean" &&
            (value.route.available ? count(value.route.steps)
                : value.route.steps === null) &&
            count(value.remainingSteps) &&
            (value.lastAllowance === null || count(value.lastAllowance)) &&
            (value.spawner === null || text(value.spawner)) &&
            (value.movementOwner === null || text(value.movementOwner)) &&
            Array.isArray(value.sequences) && value.sequences.length <= 32 &&
            value.sequences.every(sequence => text(sequence?.owner) &&
                typeof sequence.locked === "boolean" &&
                Array.isArray(sequence.tasks) && sequence.tasks.length <= 64 &&
                sequence.tasks.every(task => text(task?.kind) &&
                    text(task.outcome))) &&
            Array.isArray(value.inputLocks) && value.inputLocks.length <= 128 &&
            value.inputLocks.every(lock => text(lock?.owner) &&
                typeof lock.movement === "boolean" &&
                typeof lock.actions === "boolean");
    },

    isKnowledgeSnapshot(payload) {
        if (! payload || ! Array.isArray(payload.npcs) ||
            payload.npcs.length > 10000 ||
            ! payload.npcs.every(npc => typeof npc?.id === "string" &&
                npc.id.length > 0 && typeof npc.name === "string") ||
            new Set(payload.npcs.map(npc => npc.id)).size !==
                payload.npcs.length || (payload.details !== undefined &&
                    (typeof payload.details !== "string" ||
                        payload.details.length > 20000))) {
            return false;
        }
        if (payload.npcs.length === 0) {
            return payload.selectedId === null && payload.belief === null &&
                (payload.diagnostics === undefined || payload.diagnostics === null);
        }
        // Older preview fixtures may still supply only the legacy details text.
        if (! payload.npcs.some(npc => npc.id === payload.selectedId) ||
            (payload.diagnostics === undefined
                ? typeof payload.details !== "string"
                : ! this.isKnowledgeDiagnostics(payload.diagnostics))) {
            return false;
        }
        const belief = payload.belief;
        if (belief === null) return true;
        if (! belief || ! Number.isInteger(belief.width) ||
            ! Number.isInteger(belief.height) || belief.width < 1 ||
            belief.height < 1 || belief.width * belief.height > 1048576 ||
            ! Array.isArray(belief.cells) ||
            belief.cells.length !== belief.width * belief.height ||
            ! belief.cells.every(cell => [0, 1, 2].includes(cell))) {
            return false;
        }
        const inBounds = point => this.isPoint(point) &&
            Number.isInteger(point.x) && Number.isInteger(point.y) &&
            point.x >= 0 && point.y >= 0 && point.x < belief.width &&
            point.y < belief.height;
        return [belief.hazards, belief.route].every(points =>
            Array.isArray(points) && points.length <= 1048576 &&
            points.every(inBounds)) && inBounds(belief.position) &&
            [belief.goal, belief.blocked].every(point =>
                point === null || inBounds(point));
    },

    getTargetOrigin() {
        return window.location.origin === "null"
            ? "*"
            : window.location.origin;
    },
});
