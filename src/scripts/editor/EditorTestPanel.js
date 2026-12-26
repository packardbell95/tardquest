"use strict";

/** Presentation for the Test snapshot; runtime state arrives via the bridge. */
Object.assign(Editor, {
    knowledgeMapPalette: Object.freeze({
        unknown: { label: "Unknown", color: "#68717a" },
        floor: { label: "Floor", color: "#e5e9eb" },
        wall: { label: "Wall", color: "#080c10" },
        hazard: { label: "Hazard", color: "#ffe15c" },
        route: { label: "Route", color: "#26c8de" },
        goal: { label: "Goal", color: "#40dd65" },
        position: { label: "NPC position", color: "#ff5263" },
        blocked: { label: "Blocked attempt", color: "#ff963c" },
    }),
    getTestPanelElements() {
        return {
            pane: document.getElementById("testPreviewPane"),
            stage: document.getElementById("testPreviewStage"),
            panel: document.getElementById("entityKnowledgeDebug"),
            selection: document.getElementById("knowledgeDebugSelection"),
            select: document.getElementById("knowledgeDebugEntity"),
            status: document.getElementById("knowledgeDebugStatus"),
            canvas: document.getElementById("knowledgeDebugCanvas"),
            mapAndLegend: document.getElementById("knowledgeMapAndLegend"),
            legend: document.getElementById("knowledgeDebugLegend"),
            info: document.getElementById("knowledgeDebugInfo"),
        };
    },

    initializeTestPanel() {
        const elements = this.getTestPanelElements();
        const entries = Object.entries(this.knowledgeMapPalette).map(([key, { label, color }]) => {
            const row = document.createElement("li"); row.dataset.beliefColor = key;
            const swatch = document.createElement("span");
            swatch.className = "knowledge-legend-swatch";
            swatch.style.backgroundColor = color; swatch.setAttribute("aria-hidden", "true");
            row.append(swatch, document.createTextNode(label));
            return row;
        });
        elements.legend.querySelector("ul").replaceChildren(...entries);
        elements.pane?.addEventListener("click", event => {
            if (event.target === elements.pane ||
                event.target === elements.stage) this.focusTestPreview();
        });
        elements.pane?.addEventListener("focus", event => {
            if (event.target === elements.pane) this.focusTestPreview();
        });
        elements.panel?.addEventListener("toggle", () => {
            this.synchronizeTestKnowledgeDebug();
        });
        elements.select?.addEventListener("change", () => {
            this.clearTestKnowledgeDiagnostics();
            this.sendTestPanelMessage(
                EditorPreviewProtocol.messageTypes.knowledgeSelect,
                { entityId: elements.select.value });
        });
        window.addEventListener("pagehide", () => this.leaveTestPreview());
    },

    focusTestPreview() {
        const { $tab, $frame } = this.getTestPreviewElements();
        const { pane, stage } = this.getTestPanelElements();
        if (! this.testPreview.isActive || ! this.testPreview.isRunning ||
            ! this.testPreview.isReady || ! $tab?.checked || ! $frame ||
            $frame.hidden || stage?.hidden || ! pane?.getClientRects().length ||
            $frame.getAttribute("src") === "about:blank") return false;
        $frame.focus({ preventScroll: true });
        $frame.contentWindow?.focus();
        return true;
    },

    startTestPanel() {
        const pane = this.getTestPanelElements().pane;
        if (pane && typeof ResizeObserver !== "undefined") {
            this.testPreview.resizeObserver = new ResizeObserver(() => {
                this.fitTestPreview();
            });
            this.testPreview.resizeObserver.observe(pane);
        }
        this.updateEditorStatus();
    },

    stopTestPanel() {
        const state = this.testPreview;
        state.resizeObserver?.disconnect();
        state.resizeObserver = null;
        state.playerPosition = null;
        state.viewport = null;
        state.knowledgeSnapshot = null;
        state.knowledgeOptionsSignature = null;
        state.knowledgeCanvasSignature = null;
        this.clearTestKnowledgeDiagnostics();
        const select = this.getTestPanelElements().select;
        select?.replaceChildren();
        this.setTestKnowledgeMapVisible(false);
        this.updateEditorStatus(this.mapSelection);
    },

    sendTestPanelMessage(type, payload) {
        const elements = this.getTestPreviewElements();
        const state = this.testPreview;
        if (! state.isActive || ! state.isReady ||
            ! elements.$tab?.checked) return false;
        elements.$frame?.contentWindow?.postMessage(
            EditorPreviewProtocol.createMessage(type, payload, null,
                state.sessionId), EditorPreviewProtocol.getTargetOrigin());
        return true;
    },

    synchronizeTestKnowledgeDebug() {
        this.sendTestPanelMessage(
            EditorPreviewProtocol.messageTypes.knowledgeActive,
            { active: this.getTestPanelElements().panel?.open === true });
    },

    fitTestPreview() {
        if (! this.testPreview.isActive) return;
        const { pane, stage } = this.getTestPanelElements();
        const frame = this.getTestPreviewElements().$frame;
        if (! pane || ! stage || ! frame) return;
        const { width, height } = this.testPreview.viewport ?? {
            width: 696, height: 646,
        };
        if (! pane.clientWidth || ! pane.clientHeight) return;
        const scale = Math.min(pane.clientWidth / width,
            pane.clientHeight / height, 1);
        frame.style.width = `${width}px`;
        frame.style.height = `${height}px`;
        frame.style.transform = `scale(${scale})`;
        stage.style.width = `${width * scale}px`;
        stage.style.height = `${height * scale}px`;
    },

    updateTestPanelControls() {
        const elements = this.getTestPanelElements();
        if (! elements.stage || ! elements.status) return;
        elements.stage.hidden = ! this.testPreview.isReady;
        if (this.testPreview.isReady && this.testPreview.knowledgeSnapshot) {
            return;
        }
        elements.selection.hidden = true;
        this.setTestKnowledgeMapVisible(false);
        this.clearTestKnowledgeDiagnostics();
        const message = this.testPreview.statusMessage.startsWith(
            "Preview failed:") ? this.testPreview.statusMessage
            : this.testPreview.isReady ? "Waiting for NPC debug data…"
                : "Waiting for game preview…";
        this.setTestKnowledgeStatus(message);
    },

    setTestKnowledgeStatus(message) {
        const status = this.getTestPanelElements().status;
        if (! status) return;
        // Avoid announcing an unchanged empty/loading state every heartbeat.
        if (status.textContent !== message) status.textContent = message;
        status.hidden = ! message;
    },

    setTestKnowledgeMapVisible(visible) {
        const elements = this.getTestPanelElements();
        for (const element of [elements.mapAndLegend, elements.canvas, elements.legend]) {
            if (element) element.hidden = !visible;
        }
    },

    receiveTestKnowledgeSnapshot(snapshot) {
        const elements = this.getTestPanelElements();
        if (! elements.panel?.open) return;
        const state = this.testPreview;
        state.knowledgeSnapshot = snapshot;
        const signature = JSON.stringify(snapshot.npcs);
        if (signature !== state.knowledgeOptionsSignature) {
            const options = snapshot.npcs.map(npc => {
                const option = document.createElement("option");
                option.value = npc.id;
                option.textContent = npc.name;
                return option;
            });
            elements.select.replaceChildren(...options);
            state.knowledgeOptionsSignature = signature;
        }
        elements.select.value = snapshot.selectedId ?? "";
        const hasNpc = snapshot.npcs.length > 0;
        elements.selection.hidden = ! hasNpc;
        this.setTestKnowledgeMapVisible(hasNpc && Boolean(snapshot.belief));
        this.renderTestKnowledgeDiagnostics(hasNpc && snapshot.belief
            ? snapshot.diagnostics : null);
        this.setTestKnowledgeStatus(! hasNpc
            ? "No active NPCs to inspect on this map."
            : ! snapshot.belief ? "No belief data available for this NPC." : "");
        const canvasSignature = JSON.stringify(snapshot.belief);
        if (canvasSignature !== state.knowledgeCanvasSignature) {
            state.knowledgeCanvasSignature = canvasSignature;
            if (snapshot.belief) {
                this.drawTestKnowledgeMap(elements.canvas, snapshot.belief);
            } else {
                elements.canvas.width = elements.canvas.height = 0;
            }
        }
    },

    clearTestKnowledgeDiagnostics() {
        const info = this.getTestPanelElements().info;
        if (info) {
            info.hidden = true;
            info.replaceChildren();
        }
        this.testPreview.knowledgeDiagnosticsSignature = null;
    },

    renderTestKnowledgeDiagnostics(diagnostics) {
        if (! diagnostics) {
            this.clearTestKnowledgeDiagnostics();
            return;
        }
        const signature = JSON.stringify(diagnostics);
        if (signature === this.testPreview.knowledgeDiagnosticsSignature) return;
        this.testPreview.knowledgeDiagnosticsSignature = signature;
        const info = this.getTestPanelElements().info;
        info.hidden = false;
        const point = value => value ? `(${value.x}, ${value.y})` : "None";
        const belief = [
            ["revision", "Revision", diagnostics.revision ?? "—"],
            ["unknownCells", "Unknown cells", diagnostics.unknownCells ?? "—"],
            ["unknownPolicy", "Unknown terrain", diagnostics.unknownPolicy ?? "—"],
            ["goal", "Goal", point(diagnostics.goal)],
            ["route", "Believed route", diagnostics.route.available
                ? `${diagnostics.route.steps} steps` : "Unavailable"],
            ["lastBlocked", "Last blocked", diagnostics.lastBlocked
                ? `${point(diagnostics.lastBlocked)} — ` +
                    diagnostics.lastBlocked.obstruction : "None"],
            ["remainingSteps", "Remaining steps", diagnostics.remainingSteps],
            ["lastAllowance", "Last allowance", diagnostics.lastAllowance ?? "None"],
            ["spawner", "Spawner", diagnostics.spawner ?? "None"],
            ["movementOwner", "Movement owner", diagnostics.movementOwner ?? "None"],
        ];
        const runtime = [
            ["sequences", "Active sequences", diagnostics.sequences.map(sequence =>
                `${sequence.owner}${sequence.locked ? " (input locked)" : ""}: ` +
                (sequence.tasks.filter(task => task.outcome === "running")
                    .map(task => task.kind).join(", ") || "No running tasks")
            ).join("\n") || "None"],
            ["inputLocks", "Input locks", diagnostics.inputLocks.map(lock =>
                lock.owner).join("\n") || "None"],
        ];
        const group = (title, rows, className) => {
            const heading = document.createElement("h3");
            heading.textContent = title;
            const list = document.createElement("dl");
            list.className = className;
            for (const [key, label, value] of rows) {
                const pair = document.createElement("div");
                pair.className = "knowledge-diagnostic";
                if (["lastBlocked", "spawner", "movementOwner", "sequences",
                    "inputLocks"].includes(key) &&
                    String(value).length > 14) {
                    pair.className += " knowledge-diagnostic-wide";
                }
                pair.dataset.diagnostic = key;
                const term = document.createElement("dt");
                term.textContent = label;
                const description = document.createElement("dd");
                description.textContent = String(value);
                pair.append(term, description);
                list.append(pair);
            }
            return [heading, list];
        };
        info.replaceChildren(...group("Belief and movement", belief,
            "knowledge-diagnostics-grid"), ...group("Runtime (global)", runtime,
            "knowledge-runtime-grid"));
    },

    drawTestKnowledgeMap(canvas, belief) {
        const palette = this.knowledgeMapPalette;
        const scale = Math.max(1, Math.min(10,
            Math.floor(300 / Math.max(belief.width, belief.height))));
        canvas.width = belief.width * scale;
        canvas.height = belief.height * scale;
        const context = canvas.getContext("2d");
        const paint = (point, color) => {
            if (! point) return;
            context.fillStyle = color;
            context.fillRect(point.x * scale, point.y * scale, scale, scale);
        };
        for (let y = 0; y < belief.height; y++) {
            for (let x = 0; x < belief.width; x++) {
                paint({ x, y }, [palette.unknown.color, palette.floor.color, palette.wall.color][
                    belief.cells[y * belief.width + x]]);
            }
        }
        for (const point of belief.hazards) paint(point, palette.hazard.color);
        for (const point of belief.route) paint(point, palette.route.color);
        paint(belief.goal, palette.goal.color);
        paint(belief.blocked, palette.blocked.color);
        paint(belief.position, palette.position.color);
    },
});
