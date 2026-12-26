"use strict";

Object.assign(Editor, {
    initializeViewportOverlayControls() {
        const host = document.getElementById("viewportOverlayEditor");
        if (! host) {
            return;
        }

        host.innerHTML = `
            <div class="textures-workspace overlay-workspace">
                <aside class="textures-list form overlay-collection">
                    <div class="overlay-import-actions">
                        <button type="button" id="overlayOpenFile">
                            📂 Load Videos
                        </button>
                        <button type="button" id="overlayOpenFolder">
                            🔎 Scan Folder
                        </button>
                    </div>
                    <input id="overlayFileInput" type="file" multiple hidden
                        accept="video/webm,.webm">
                    <input id="overlayFolderInput" type="file" multiple hidden
                        webkitdirectory>
                    <input id="overlaySearch" type="search"
                        placeholder="Name, ID, or source..."
                        aria-label="Search viewport overlays"
                        autocomplete="off">
                    <output id="overlayCount" aria-live="polite"></output>
                    <select id="viewportOverlayList" size="14"
                        aria-label="Viewport overlays"></select>
                    <button type="button" id="overlayDelete" disabled>
                        🗑️ Delete Video
                    </button>
                </aside>
                <div class="textures-editor form overlay-detail">
                    <h2 id="overlayHeading">Select a viewport overlay</h2>
                    <div class="overlay-detail-columns">
                        <section class="overlay-fields">
                            <fieldset id="overlayIdentity" disabled>
                                <legend>Identity</legend>
                                <div class="editor-control-group">
                                    <label for="viewportOverlayId">ID</label>
                                    <input id="viewportOverlayId"
                                        autocomplete="off">
                                </div>
                                <div class="editor-control-group">
                                    <label for="viewportOverlayName">Name</label>
                                    <input id="viewportOverlayName"
                                        autocomplete="off">
                                </div>
                            </fieldset>
                            <fieldset id="overlayTimingEditor" disabled>
                                <legend>Event Timings</legend>
                                <p id="overlayFrameInfo"></p>
                                <div class="overlay-frame-controls">
                                    <button type="button"
                                        id="overlayPreviousFrame"
                                        aria-label="Previous frame">◀</button>
                                    <output id="overlayPlayhead">0.000 ms</output>
                                    <button type="button" id="overlayNextFrame"
                                        aria-label="Next frame">▶</button>
                                </div>
                                <input id="overlayFrameIndex" type="range"
                                    min="0" max="0" value="0" step="1"
                                    aria-label="Video frame">
                                <button type="button" id="overlayAddCue">
                                    + Add Event at Playhead
                                </button>
                                <div id="overlayCues"></div>
                            </fieldset>
                        </section>
                        <fieldset id="overlayPreviewFieldset">
                            <legend>WebM Preview</legend>
                            <video id="viewportOverlayPreview" controls
                                playsinline hidden></video>
                            <p id="overlayPreviewEmpty">
                                Select a video to preview it.
                            </p>
                        </fieldset>
                    </div>
                </div>
            </div>
            <output id="viewportOverlayStatus" class="texture-status"
                role="status" aria-live="polite"></output>`;

        const list = host.querySelector("#viewportOverlayList");
        const search = host.querySelector("#overlaySearch");
        const count = host.querySelector("#overlayCount");
        const heading = host.querySelector("#overlayHeading");
        const identifier = host.querySelector("#viewportOverlayId");
        const name = host.querySelector("#viewportOverlayName");
        const identity = host.querySelector("#overlayIdentity");
        const preview = host.querySelector("#viewportOverlayPreview");
        const emptyPreview = host.querySelector("#overlayPreviewEmpty");
        const status = host.querySelector("#viewportOverlayStatus");
        const remove = host.querySelector("#overlayDelete");
        const timing = host.querySelector("#overlayTimingEditor");
        const frameInfo = host.querySelector("#overlayFrameInfo");
        const frameIndex = host.querySelector("#overlayFrameIndex");
        const rows = host.querySelector("#overlayCues");
        const playhead = host.querySelector("#overlayPlayhead");
        const previousFrame = host.querySelector("#overlayPreviousFrame");
        const nextFrame = host.querySelector("#overlayNextFrame");
        const addCue = host.querySelector("#overlayAddCue");
        let selectedCueIndex = -1;

        const formatTime = timeMs => `${Number(timeMs).toFixed(3)} ms`;
        const currentDefinition = () =>
            this.world.getViewportOverlayDefinition(list.value);
        const frameTimes = () => currentDefinition()?.frameTimesMs ?? [];
        const nearestFrameIndex = timeMs => {
            const frames = frameTimes();
            if (! frames.length) {
                return 0;
            }
            let index = 0;
            for (let i = 1; i < frames.length; ++i) {
                if (Math.abs(frames[i] - timeMs) <
                    Math.abs(frames[index] - timeMs)) {
                    index = i;
                }
            }
            return index;
        };
        const showPlayhead = () => {
            const frames = frameTimes();
            if (! frames.length) {
                playhead.textContent = "0.000 ms";
                return;
            }
            const index = nearestFrameIndex(preview.currentTime * 1000);
            frameIndex.value = String(index);
            playhead.textContent = formatTime(frames[index]);
        };
        const seekFrame = index => {
            const frames = frameTimes();
            if (! frames.length) {
                return;
            }
            const clamped = Math.max(0, Math.min(frames.length - 1, index));
            const timestampMs = frames[clamped];
            preview.pause();
            frameIndex.value = String(clamped);
            playhead.textContent = formatTime(timestampMs);
            preview.currentTime = timestampMs / 1000;
        };
        preview.addEventListener("timeupdate", showPlayhead);
        preview.addEventListener("seeked", showPlayhead);
        frameIndex.addEventListener("input", () => {
            seekFrame(Number(frameIndex.value));
        });
        previousFrame.addEventListener("click", () => {
            seekFrame(Number(frameIndex.value) - 1);
        });
        nextFrame.addEventListener("click", () => {
            seekFrame(Number(frameIndex.value) + 1);
        });

        const saveCues = nextCues => {
            const definition = currentDefinition();
            if (! definition || ! this.world.setViewportOverlayDefinition({
                ...definition,
                cues: nextCues,
            })) {
                status.textContent = "Use a valid event ID and frame timestamp.";
                return false;
            }
            status.textContent = "";
            return true;
        };
        const showCues = () => {
            const definition = currentDefinition();
            const frames = definition?.frameTimesMs ?? [];
            timing.disabled = ! definition;
            frameIndex.disabled = ! frames.length;
            frameIndex.max = String(Math.max(0, frames.length - 1));
            previousFrame.disabled = ! frames.length;
            nextFrame.disabled = ! frames.length;
            addCue.disabled = ! frames.length;
            frameInfo.textContent = frames.length
                ? `${frames.length} video frames available for event markers.`
                : "No frame timestamps available for this video.";
            rows.replaceChildren();

            for (const [index, cue] of (definition?.cues ?? []).entries()) {
                const row = document.createElement("div");
                row.className = "overlay-event-row";
                row.dataset.overlayCue = String(index);
                row.classList.toggle("selected", index === selectedCueIndex);

                const event = document.createElement("input");
                event.type = "text";
                event.dataset.cueField = "event";
                event.setAttribute("aria-label", "Event ID");
                event.value = cue.event;
                event.addEventListener("focus", () => {
                    selectedCueIndex = index;
                    seekFrame(nearestFrameIndex(cue.startMs));
                    showSelection();
                });
                event.addEventListener("change", () => {
                    const current = currentDefinition();
                    const nextCues = structuredClone(current.cues ?? []);
                    nextCues[index].event = event.value.trim();
                    if (! saveCues(nextCues)) {
                        event.value = current.cues[index].event;
                    }
                });

                const previous = document.createElement("button");
                previous.type = "button";
                previous.textContent = "◀";
                previous.title = "Move event to previous frame";
                previous.setAttribute("aria-label", previous.title);
                const cueFrame = nearestFrameIndex(cue.startMs);
                previous.disabled = ! frames.length || cueFrame === 0;
                const timestamp = document.createElement("span");
                timestamp.className = "overlay-event-time";
                timestamp.dataset.cueField = "startMs";
                timestamp.textContent = formatTime(cue.startMs);
                const next = document.createElement("button");
                next.type = "button";
                next.textContent = "▶";
                next.title = "Move event to next frame";
                next.setAttribute("aria-label", next.title);
                next.disabled = ! frames.length ||
                    cueFrame === frames.length - 1;
                const moveCue = direction => {
                    const current = currentDefinition();
                    const nextCues = structuredClone(current.cues ?? []);
                    const targetFrame = nearestFrameIndex(cue.startMs) +
                        direction;
                    nextCues[index].startMs = frames[targetFrame];
                    if (saveCues(nextCues)) {
                        selectedCueIndex = index;
                        seekFrame(targetFrame);
                        showCues();
                    }
                };
                previous.addEventListener("click", () => moveCue(-1));
                next.addEventListener("click", () => moveCue(1));

                const deleteButton = document.createElement("button");
                deleteButton.type = "button";
                deleteButton.className =
                    "overlay-remove-event editor-colored-glyph-button";
                deleteButton.textContent = "×";
                deleteButton.title = "Remove Event";
                deleteButton.setAttribute("aria-label", "Remove Event");
                deleteButton.addEventListener("click", () => {
                    const current = currentDefinition();
                    const currentCue = current?.cues?.[index];
                    if (! currentCue) {
                        return;
                    }
                    const message = `Remove event '${currentCue.event}' at ` +
                        `${formatTime(currentCue.startMs)}?`;
                    if (! window.confirm(message)) {
                        return;
                    }
                    const nextCues = structuredClone(current.cues ?? []);
                    nextCues.splice(index, 1);
                    if (saveCues(nextCues)) {
                        selectedCueIndex = -1;
                        showCues();
                    }
                });
                row.addEventListener("click", event => {
                    if (event.target.closest("button")) {
                        return;
                    }
                    selectedCueIndex = index;
                    seekFrame(nearestFrameIndex(cue.startMs));
                    showSelection();
                });
                row.append(event, previous, timestamp, next, deleteButton);
                rows.appendChild(row);
            }
        };
        const showSelection = () => {
            for (const row of rows.children) {
                row.classList.toggle("selected",
                    Number(row.dataset.overlayCue) === selectedCueIndex);
            }
        };
        addCue.addEventListener("click", () => {
            const definition = currentDefinition();
            if (! definition?.frameTimesMs?.length) {
                return;
            }
            const timestampMs = definition.frameTimesMs[Number(frameIndex.value)];
            const existing = new Set((definition.cues ?? []).map(
                cue => cue.event));
            let eventName = "event";
            let suffix = 1;
            while (existing.has(eventName)) {
                eventName = `event_${++suffix}`;
            }
            const nextCues = [...(definition.cues ?? []), {
                event: eventName, startMs: timestampMs,
            }];
            if (saveCues(nextCues)) {
                selectedCueIndex = nextCues.length - 1;
                showCues();
            }
        });

        const updateDetails = () => {
            const definition = currentDefinition();
            selectedCueIndex = -1;
            preview.pause();
            preview.removeAttribute("src");
            preview.load();
            preview.hidden = ! definition;
            emptyPreview.hidden = Boolean(definition);
            heading.textContent = definition?.name ??
                "Select a viewport overlay";
            identifier.value = definition?.id ?? "";
            name.value = definition?.name ?? "";
            identity.disabled = ! definition;
            remove.disabled = ! definition;
            frameIndex.value = "0";
            if (definition) {
                preview.src = definition.src;
            }
            showCues();
            const frames = definition?.frameTimesMs ?? [];
            playhead.textContent = formatTime(frames[0] ?? 0);
        };
        const refresh = selectedId => {
            const definitions = this.world.getViewportOverlayDefinitions()
                .sort((first, second) => first.name.localeCompare(
                    second.name));
            const previous = selectedId ?? list.value;
            const query = search.value.trim().toLowerCase();
            const visible = definitions.filter(definition =>
                [definition.id, definition.name, definition.sourcePath ?? ""]
                    .some(value => value.toLowerCase().includes(query)));
            // A direct navigation request must be visible even with a filter.
            if (selectedId && definitions.some(item => item.id === selectedId) &&
                ! visible.some(item => item.id === selectedId)) {
                search.value = "";
                return refresh(selectedId);
            }
            list.replaceChildren();
            for (const definition of visible) {
                const option = document.createElement("option");
                option.value = definition.id;
                option.textContent = `${definition.name} (${definition.id})`;
                list.appendChild(option);
            }
            const itemCount = visible.length;
            count.textContent = query
                ? `${itemCount} ${itemCount === 1 ? "item" : "items"} ` +
                    "matching filter"
                : `${itemCount} ${itemCount === 1 ? "item" : "items"}`;
            list.value = visible.some(item => item.id === previous)
                ? previous : visible[0]?.id ?? "";
            updateDetails();
        };
        this.refreshViewportOverlayControls = refresh;
        list.addEventListener("change", updateDetails);
        search.addEventListener("input", () => refresh());
        preview.addEventListener("error", () => {
            if (preview.getAttribute("src")) {
                status.textContent = "This WebM video could not be decoded.";
            }
        });
        identifier.addEventListener("change", () => {
            const definition = currentDefinition();
            if (! definition) {
                return;
            }
            const id = identifier.value.trim();
            const collision = id !== definition.id &&
                this.world.getViewportOverlayDefinition(id);
            const valid = ! collision &&
                this.world.renameViewportOverlayDefinition(definition.id, id);
            if (! valid) {
                identifier.value = definition.id;
                status.textContent = "Choose a valid, unique overlay ID.";
                return;
            }
            refresh(id);
            status.textContent = "";
        });
        name.addEventListener("change", () => {
            const definition = currentDefinition();
            if (! definition) {
                return;
            }
            if (! this.world.setViewportOverlayDefinition({
                ...definition,
                name: name.value.trim() || definition.name,
            })) {
                name.value = definition.name;
                return;
            }
            refresh(definition.id);
        });
        remove.addEventListener("click", () => {
            if (! this.world.removeViewportOverlayDefinition(list.value)) {
                status.textContent = this.world.lastBattlePresentationError ??
                    "The overlay could not be removed.";
                return;
            }
            refresh();
            status.textContent = "";
        });
        for (const [buttonId, inputId] of [
            ["overlayOpenFile", "overlayFileInput"],
            ["overlayOpenFolder", "overlayFolderInput"],
        ]) {
            const input = host.querySelector(`#${inputId}`);
            const button = host.querySelector(`#${buttonId}`);
            button.addEventListener("click", () => input.click());
            input.addEventListener("change", async () => {
                const controls = host.querySelectorAll("button, select, input");
                controls.forEach(element => { element.disabled = true; });
                let result;
                try {
                    result = await this.importViewportOverlayFiles(input.files);
                } catch (error) {
                    status.textContent = `Video import failed: ${error.message}`;
                } finally {
                    input.value = "";
                    controls.forEach(element => { element.disabled = false; });
                    refresh(result?.selectedId);
                    if (result) {
                        status.textContent = [
                            `Loaded ${result.imported} video(s).`,
                            ...result.failures,
                        ].join(" ");
                    }
                }
            });
        }
        refresh();
    },

    async importViewportOverlayFiles(files) {
        const videos = Array.from(files).filter(file => /\.webm$/i
            .test(file.name));
        const result = { imported: 0, failures: [], selectedId: null };
        for (const file of videos) {
            try {
                result.selectedId = await this.importViewportOverlay(file);
                ++result.imported;
            } catch (error) {
                result.failures.push(`${file.webkitRelativePath || file.name}: ` +
                    error.message);
            }
        }
        return result;
    },

    async importViewportOverlay(file) {
        if (! /\.webm$/i.test(file.name)) {
            throw new Error("Viewport overlays must be WebM videos.");
        }
        let frameTimesMs;
        try {
            frameTimesMs = VideoFrameTimings.webm(await file.arrayBuffer());
        } catch (error) {
            throw new Error(`WebM frame timestamps could not be read: ` +
                error.message);
        }
        if (! frameTimesMs.length) {
            throw new Error("WebM frame timestamps are unavailable.");
        }

        const sourcePath = file.webkitRelativePath || file.name;
        const existing = this.world.getViewportOverlayDefinitions().find(
            definition => definition.sourcePath === sourcePath);
        const name = file.name.replace(/\.[^.]+$/, "");
        const baseId = name.replace(/[^A-Za-z0-9_]/g, "_") || "overlay";
        let id = existing?.id ?? baseId;
        let suffix = 1;
        while (! existing && this.world.getViewportOverlayDefinition(id)) {
            id = `${baseId}_${++suffix}`;
        }
        const videoBlob = new Blob([file], { type: "video/webm" });
        let src;
        if (typeof this.registerWorldAsset === "function") {
            src = this.registerWorldAsset(videoBlob, file.name);
        } else {
            src = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject(
                    new Error("Unable to read video."));
                reader.readAsDataURL(videoBlob);
            });
        }
        const cues = (existing?.cues ?? []).filter(cue =>
            frameTimesMs.some(timestampMs =>
                Math.abs(timestampMs - cue.startMs) < 0.001)).map(cue => ({
            event: cue.event, startMs: cue.startMs,
        }));
        const saved = this.world.setViewportOverlayDefinition({
            id,
            name: existing?.name ?? name,
            src,
            sourcePath,
            cues,
            frameTimesMs,
            scripts: existing?.scripts,
        });
        if (! saved) {
            throw new Error("Invalid overlay data.");
        }
        return id;
    },
});
