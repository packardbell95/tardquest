"use strict";

const EDITOR_AUDIO_EXTENSIONS = [
    ".aac", ".aif", ".aiff", ".flac", ".m4a", ".mp3", ".mp4",
    ".oga", ".ogg", ".opus", ".wav", ".weba", ".webm",
];

Object.assign(Editor, {
    soundEditing: {
        type: "soundEffect",
        selectedIds: { soundEffect: null, music: null },
        status: { soundEffect: "", music: "" },
        sourceHandles: new Map(),
        pendingSelection: null,
        busy: false,
    },

    getSoundCollection(type) {
        return type === "music"
            ? this.world.musicDefinitions
            : this.world.soundEffectDefinitions;
    },

    setSoundDefinition(type, definition) {
        return type === "music"
            ? this.world.setMusicDefinition(definition)
            : this.world.setSoundEffectDefinition(definition);
    },

    initializeSoundControls() {
        document.querySelectorAll('input[name="sound-type"]')
            .forEach($input => $input.addEventListener("change", event => {
                if (! event.currentTarget.checked) {
                    return;
                }
                this.soundEditing.type = event.currentTarget.value;
                document.getElementById("soundSearch").value = "";
                this.updateSoundControls();
                this.updateSoundEditor();
            }));
        document.getElementById("loadSoundFiles").addEventListener("click", () => {
            this.chooseSoundFiles(this.soundEditing.type);
        });
        document.getElementById("scanSoundDirectory")
            .addEventListener("click", () => {
                this.chooseSoundFiles(this.soundEditing.type, null, true);
            });
        for (const inputId of ["soundFileInput", "soundDirectoryInput"]) {
            document.getElementById(inputId)
                .addEventListener("change", async event => {
                    const pending = this.soundEditing.pendingSelection;
                    const records = Array.from(event.currentTarget.files ?? [])
                        .map(file => ({ file,
                            sourcePath: file.webkitRelativePath || file.name }));
                    event.currentTarget.value = "";
                    this.soundEditing.pendingSelection = null;
                    if (pending) {
                        await this.importSoundRecords(
                            pending.type, records, pending.targetId
                        );
                    }
                });
        }
        document.getElementById("soundSearch").addEventListener("input", () => {
            this.updateSoundControls();
            this.updateSoundEditor();
        });
        document.getElementById("soundList").addEventListener("change", event => {
            this.soundEditing.selectedIds[this.soundEditing.type] =
                event.currentTarget.value;
            this.updateSoundControls();
            this.updateSoundEditor();
        });
        document.getElementById("deleteSound").addEventListener("click", () => {
            const type = this.soundEditing.type;
            const id = this.soundEditing.selectedIds[type];
            const definition = this.getSoundCollection(type)[id];
            const presentations = type === "soundEffect" ? this.world.getBattlePresentationSoundReferences(id) : [];
            if (presentations.length) {
                this.soundEditing.status[type] = "Used by Battle Presentations: " +
                    [...new Set(presentations.map(reference => reference.owner.name))].join(", ") +
                    ". Clear those sound assignments before deleting.";
                this.updateSoundControls();
                return;
            }
            const mapReferences = type === "music"
                ? this.world.maps.filter(gameMap => gameMap.musicId === id)
                : [];
            const referenceWarning = mapReferences.length
                ? ` It is used by ${mapReferences.length} map${
                    mapReferences.length === 1 ? "" : "s"}; deleting it will ` +
                    "clear those music assignments."
                : "";
            if (! definition || this.soundEditing.busy ||
                ! window.confirm(`Delete ${definition.name}?${referenceWarning}`)) {
                return;
            }
            if (type === "music") {
                for (const gameMap of this.world.maps) {
                    if (gameMap.musicId === id) {
                        gameMap.musicId = null;
                    }
                }
            }
            delete this.getSoundCollection(type)[id];
            this.soundEditing.sourceHandles.delete(`${type}:${id}`);
            this.soundEditing.selectedIds[type] = null;
            this.updateSoundControls();
            this.updateSoundEditor();
        });
        document.querySelectorAll('input[name="editor-tab"]')
            .forEach($input => $input.addEventListener("change", () => {
                document.querySelectorAll("#soundEditor audio")
                    .forEach($audio => $audio.pause());
            }));
        this.updateSoundControls();
        this.updateSoundEditor();
    },

    isSoundFile(file) {
        return file instanceof File && (
            file.type.startsWith("audio/") ||
            EDITOR_AUDIO_EXTENSIONS.some(extension =>
                file.name.toLowerCase().endsWith(extension)
            )
        );
    },

    async collectSoundDirectoryFiles(directory, sourcePath = directory.name) {
        const records = [];
        for await (const [name, handle] of directory.entries()) {
            const entryPath = `${sourcePath}/${name}`;
            if (handle.kind === "directory") {
                records.push(...await this.collectSoundDirectoryFiles(
                    handle, entryPath
                ));
                continue;
            }
            const file = await handle.getFile();
            if (this.isSoundFile(file)) {
                records.push({ file, handle, sourcePath: entryPath });
            }
        }
        return records;
    },

    async chooseSoundFiles(type, targetId = null, directory = false) {
        if (this.soundEditing.busy) {
            return;
        }
        const picker = directory ? "showDirectoryPicker" : "showOpenFilePicker";
        if (typeof window[picker] !== "function") {
            const $input = document.getElementById(directory
                ? "soundDirectoryInput" : "soundFileInput");
            this.soundEditing.pendingSelection = { type, targetId };
            $input.multiple = ! targetId;
            $input.click();
            return;
        }
        try {
            let records;
            if (directory) {
                records = await this.collectSoundDirectoryFiles(
                    await window.showDirectoryPicker({ mode: "read" })
                );
            } else {
                const handles = await window.showOpenFilePicker({
                    multiple: ! targetId,
                    types: [{ description: "Audio files",
                        accept: { "audio/*": EDITOR_AUDIO_EXTENSIONS } }],
                });
                records = await Promise.all(handles.map(async handle => ({
                    file: await handle.getFile(), handle,
                    sourcePath: handle.name,
                })));
            }
            await this.importSoundRecords(type, records, targetId);
        } catch (error) {
            if (error?.name !== "AbortError") {
                this.soundEditing.status[type] = error.message;
                this.updateSoundControls();
            }
        }
    },

    loadSoundDuration(src) {
        return new Promise((resolve, reject) => {
            const audio = new Audio();
            const timeoutMs = 15000;
            const finish = error => {
                clearTimeout(timeoutId);
                audio.onloadedmetadata = null;
                audio.onerror = null;
                const durationSeconds = audio.duration;
                audio.removeAttribute("src");
                audio.load();
                if (error) {
                    reject(error);
                    return;
                }
                resolve(Number.isFinite(durationSeconds)
                    ? durationSeconds : null);
            };
            const timeoutId = setTimeout(() => {
                finish(new Error("Audio metadata loading timed out."));
            }, timeoutMs);
            audio.onloadedmetadata = () => finish();
            audio.onerror = () => finish(new Error(
                "This file could not be decoded by the browser."
            ));
            audio.preload = "metadata";
            audio.src = src;
        });
    },

    async importSoundRecord(type, record, targetId = null) {
        const { file, handle } = record;
        const collection = this.getSoundCollection(type);
        const sourcePath = String(record.sourcePath || file.name)
            .replaceAll("\\", "/");
        const existing = targetId
            ? collection[targetId]
            : Object.values(collection).find(sound =>
                sound.sourcePath === sourcePath
            );
        if (targetId && ! existing) {
            throw new Error("The selected sound no longer exists.");
        }
        const src = await this.fileToDataUrl(file);
        const durationSeconds = await this.loadSoundDuration(src);
        const targetChanged = targetId && collection[targetId] !== existing;
        if (targetChanged || collection !== this.getSoundCollection(type)) {
            throw new Error("The sound selection changed while loading.");
        }
        const name = file.name.replace(/\.[^.]+$/, "");
        const baseId = name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "sound";
        let id = existing?.id ?? baseId;
        let suffix = 2;
        while (! existing && Object.hasOwn(collection, id)) {
            id = `${baseId}-${suffix}`;
            ++suffix;
        }
        const definition = {
            ...(existing ?? {}), id, name: existing?.name ?? name,
            src, sourceName: file.name, sourcePath,
            mimeType: file.type || null, byteSize: file.size,
            lastModified: file.lastModified || null, durationSeconds,
        };
        if (! this.setSoundDefinition(type, definition)) {
            throw new Error("The sound could not be stored.");
        }
        const key = `${type}:${id}`;
        if (handle) {
            this.soundEditing.sourceHandles.set(key, handle);
        } else {
            this.soundEditing.sourceHandles.delete(key);
        }
        return definition;
    },

    async importSoundRecords(type, records, targetId = null) {
        if (this.soundEditing.busy) {
            return [];
        }
        const sounds = records.filter(record => this.isSoundFile(record.file));
        const imported = [];
        const failures = [];
        this.soundEditing.busy = true;
        this.soundEditing.status[type] = "Loading audio…";
        this.updateSoundControls();
        try {
            for (const record of sounds) {
                try {
                    imported.push(await this.importSoundRecord(
                        type, record, targetId
                    ));
                } catch (error) {
                    failures.push(`${record.file.name}: ${error.message}`);
                }
                if (targetId) {
                    break;
                }
            }
        } finally {
            this.soundEditing.busy = false;
        }
        const message = sounds.length
            ? `Loaded ${imported.length} audio file(s).`
            : "No supported audio files were selected.";
        this.soundEditing.status[type] = [message, ...failures].join(" ");
        if (imported.length) {
            this.soundEditing.selectedIds[type] = imported.at(-1).id;
            if (this.soundEditing.type === type) {
                document.getElementById("soundSearch").value = "";
            }
        }
        this.updateSoundControls();
        this.updateSoundEditor();
        return imported;
    },

    async reloadSound(type, id) {
        const handle = this.soundEditing.sourceHandles.get(`${type}:${id}`);
        if (! handle) {
            await this.chooseSoundFiles(type, id);
            return;
        }
        try {
            await this.importSoundRecords(type, [{
                file: await handle.getFile(), handle,
                sourcePath: this.getSoundCollection(type)[id].sourcePath,
            }], id);
        } catch (error) {
            this.soundEditing.status[type] = error.message;
            this.updateSoundControls();
        }
    },

    updateSoundControls() {
        this.updateMapMusicControls?.();
        const { type, busy, selectedIds, status } = this.soundEditing;
        const search = document.getElementById("soundSearch").value
            .trim().toLowerCase();
        const allSounds = Object.values(this.getSoundCollection(type));
        const sounds = allSounds
            .filter(sound => `${sound.name} ${sound.id}`
                .toLowerCase().includes(search))
            .sort((first, second) => first.name.localeCompare(second.name));
        if (! allSounds.some(sound => sound.id === selectedIds[type])) {
            selectedIds[type] = null;
        }
        const $list = document.getElementById("soundList");
        $list.replaceChildren();
        for (const sound of sounds) {
            const $option = new Option(`${sound.name} (${sound.id})`, sound.id);
            $option.selected = selectedIds[type] === sound.id;
            $list.appendChild($option);
        }
        $list.value = selectedIds[type] ?? "";
        document.getElementById("loadSoundFiles").disabled = busy;
        document.getElementById("scanSoundDirectory").disabled = busy;
        document.getElementById("deleteSound").disabled =
            busy || ! selectedIds[type];
        document.getElementById("soundStatus").textContent = status[type];
    },

    updateSoundEditor() {
        const $editor = document.getElementById("soundEditor");
        $editor.querySelectorAll("audio").forEach($audio => $audio.pause());
        $editor.replaceChildren();
        this.synchronizeEditorMusic?.();
        const type = this.soundEditing.type;
        const id = this.soundEditing.selectedIds[type];
        const definition = this.getSoundCollection(type)[id];
        if (! definition) {
            const $message = document.createElement("p");
            $message.textContent = "Load audio files or select a sound to edit.";
            $editor.appendChild($message);
            return;
        }
        const $heading = document.createElement("h2");
        $heading.textContent = definition.name;
        const $fieldset = document.createElement("fieldset");
        $fieldset.classList.add("audio-field-grid");
        const $legend = document.createElement("legend");
        $legend.textContent = "Identity";
        $fieldset.appendChild($legend);
        for (const property of ["id", "name"]) {
            const $input = document.createElement("input");
            $input.id = `soundIdentity_${property}`;
            $input.type = "text";
            $input.value = definition[property];
            $input.required = true;
            $input.addEventListener("change", () => {
                const value = $input.value.trim();
                const collection = this.getSoundCollection(type);
                const duplicateId = property === "id" && value !== id &&
                    Object.hasOwn(collection, value);
                if (! value || duplicateId || this.soundEditing.busy) {
                    $input.value = definition[property];
                    return;
                }
                const next = { ...definition, [property]: value };
                const renamedSound = type === "soundEffect" && property === "id" && value !== id;
                const saved = renamedSound ? this.world.renameSoundEffectDefinition(id, value) :
                    this.setSoundDefinition(type, next);
                if (!saved) { $input.value = definition[property]; return; }
                if (property === "id" && value !== id) {
                    if (type === "music") {
                        for (const gameMap of this.world.maps) {
                            if (gameMap.musicId === id) {
                                gameMap.musicId = value;
                            }
                        }
                    }
                    delete collection[id];
                    const handles = this.soundEditing.sourceHandles;
                    if (handles.has(`${type}:${id}`)) {
                        handles.set(`${type}:${value}`, handles.get(`${type}:${id}`));
                        handles.delete(`${type}:${id}`);
                    }
                    this.soundEditing.selectedIds[type] = value;
                }
                this.updateSoundControls();
                this.updateSoundEditor();
            });
            const $label = document.createElement("label");
            $label.textContent = property === "id" ? "ID" : "Name";
            $label.htmlFor = $input.id;
            $fieldset.append($label, $input);
        }
        if (type === "soundEffect") {
            const $tagsInput = document.createElement("input");
            $tagsInput.type = "text";
            $tagsInput.id = "soundIdentity_tags";
            $tagsInput.value = (definition.tags ?? []).join(", ");
            $tagsInput.placeholder = "footstep, movement, human";
            $tagsInput.dataset.soundProperty = "tags";
            $tagsInput.addEventListener("change", () => {
                const tags = [...new Set($tagsInput.value.split(",")
                    .map(tag => tag.trim()).filter(Boolean))];
                if (! this.world.setSoundEffectDefinition({
                    ...definition, tags,
                })) {
                    this.updateSoundEditor();
                    return;
                }
                this.updateSoundEditor();
            });
            const $tagsLabel = document.createElement("label");
            $tagsLabel.textContent = "Tags";
            $tagsLabel.htmlFor = $tagsInput.id;
            $fieldset.append($tagsLabel, $tagsInput);
        }
        const $source = document.createElement("p");
        $source.textContent = `File: ${definition.sourceName || "Audio"}`;
        let $spatialControls = null;
        if (type === "soundEffect") {
            const hearing = this.world.sensory.hearing;
            const spatial = SoundPropagationService.normalizeSpatial(
                definition.spatial, hearing
            );
            const $spatial = document.createElement("fieldset");
            $spatial.classList.add("audio-field-grid");
            $spatialControls = $spatial;
            const $spatialLegend = document.createElement("legend");
            $spatialLegend.textContent = "Spatial Emission";
            $spatial.appendChild($spatialLegend);
            const fields = [
                ["loudness", "Loudness", "number", 0.01],
                ["propagationMode", "Propagation mode", "select", null],
                ["reverbInfluence", "Reverb influence", "number", 0.01],
            ];
            for (const [property, label, inputType, step] of fields) {
                const $input = inputType === "select"
                    ? document.createElement("select")
                    : document.createElement("input");
                $input.id = `soundSpatial_${property}`;
                if (inputType === "select") {
                    $input.append(new Option("Environment", "environment"),
                        new Option("Direct / Through Walls", "direct"));
                    $input.value = spatial[property];
                } else {
                    $input.type = inputType;
                    if (inputType === "checkbox") {
                        $input.checked = spatial[property];
                    } else {
                        $input.min = 0;
                        $input.max = 1;
                        $input.step = step;
                        $input.value = spatial[property];
                    }
                }
                $input.dataset.spatialProperty = property;
                $input.addEventListener("change", () => {
                    const value = inputType === "checkbox" ? $input.checked :
                        inputType === "number" ? Number($input.value) :
                            $input.value;
                    const next = { ...definition,
                        spatial: { ...spatial, [property]: value } };
                    if (! this.world.setSoundEffectDefinition(next)) {
                        this.updateSoundEditor();
                        return;
                    }
                    this.updateSoundEditor();
                });
                const $label = document.createElement("label");
                $label.textContent = label;
                $label.htmlFor = $input.id;
                $spatial.append($label, $input);
            }
            const $propagationHelp = document.createElement("p");
            $propagationHelp.className = "audio-field-help";
            $propagationHelp.textContent = spatial.propagationMode ===
                "environment"
                ? "Environment: sound travels through open map space and " +
                    "respects walls."
                : "Direct: sound travels directly toward the listener and " +
                    "may transmit through walls.";
            $spatial.appendChild($propagationHelp);
        }
        const $audio = document.createElement("audio");
        $audio.dataset.soundType = type;
        if (type === "music") {
            for (const eventName of [
                "play", "pause", "ended", "emptied", "error",
            ]) {
                $audio.addEventListener(eventName, () => {
                    this.synchronizeEditorMusic?.();
                });
            }
        }
        $audio.controls = true;
        $audio.preload = "metadata";
        $audio.src = definition.src;
        const $previewStatus = document.createElement("p");
        $previewStatus.className = "sound-preview-status";
        $previewStatus.hidden = true;
        $audio.addEventListener("error", () => {
            $previewStatus.hidden = false;
            $previewStatus.textContent =
                "This sound could not be loaded for editor preview.";
        });
        const $actions = document.createElement("div");
        $actions.classList.add("sound-import-actions");
        for (const [label, action] of [
            ["Replace File...", () => this.chooseSoundFiles(type, id)],
            ["Reload from Disk", () => this.reloadSound(type, id)],
        ]) {
            const $button = document.createElement("button");
            $button.type = "button";
            $button.textContent = label;
            $button.addEventListener("click", action);
            $actions.appendChild($button);
        }
        $editor.append($heading, $fieldset);
        if ($spatialControls) {
            $editor.appendChild($spatialControls);
        }
        $editor.append($source, $audio, $previewStatus, $actions);
        if (type === "music") {
            const references = this.world.maps
                .filter(gameMap => gameMap.musicId === id)
                .map(gameMap => ({ mapId: gameMap.id, label: gameMap.name }));
            const $usage = this.createEditorUsagePanel?.(references);
            if ($usage) {
                $editor.appendChild($usage);
            }
        }
    },
});
