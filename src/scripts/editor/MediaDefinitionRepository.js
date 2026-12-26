"use strict";

const EDITOR_SOUND_EFFECT_FILE_PATTERN =
    /\.(?:aac|flac|m4a|mp3|oga|ogg|wav|weba)$/i;
const EDITOR_VIEWPORT_OVERLAY_FILE_PATTERN = /\.webm$/i;

Object.assign(Editor, {
    mediaDefinitionEditing: {
        sourceHandles: new Map(),
        pendingSelection: null,
    },

    initializeMediaDefinitionControls() {
        const $input = document.getElementById("mediaDefinitionFileInput");
        if (! $input) {
            return;
        }

        $input.addEventListener("change", async event => {
            const pending = this.mediaDefinitionEditing.pendingSelection;
            const file = event.currentTarget.files?.[0] ?? null;
            this.mediaDefinitionEditing.pendingSelection = null;
            event.currentTarget.value = "";

            if (pending && file) {
                await this.loadMediaDefinitionFile(
                    pending.type,
                    pending.id,
                    file,
                    null
                );
            }
        });
    },

    getMediaDefinitionHandleKey(type, id) {
        return `${type}:${id}`;
    },

    renameMediaDefinitionSourceHandle(type, id, newId) {
        if (! ["soundEffect", "viewportOverlay"].includes(type)) {
            return;
        }

        const oldKey = this.getMediaDefinitionHandleKey(type, id);
        const newKey = this.getMediaDefinitionHandleKey(type, newId);
        const handle = this.mediaDefinitionEditing.sourceHandles.get(oldKey);
        if (handle) {
            this.mediaDefinitionEditing.sourceHandles.set(newKey, handle);
            this.mediaDefinitionEditing.sourceHandles.delete(oldKey);
        }
    },

    removeMediaDefinitionSourceHandle(type, id) {
        this.mediaDefinitionEditing.sourceHandles.delete(
            this.getMediaDefinitionHandleKey(type, id)
        );
    },

    getMediaDefinitionFileOptions(type) {
        if (type === "soundEffect") {
            return {
                description: "Audio files",
                accept: {
                    "audio/*": [
                        ".aac", ".flac", ".m4a", ".mp3", ".oga", ".ogg",
                        ".wav", ".weba",
                    ],
                },
            };
        }

        return {
            description: "WebM video files",
            accept: { "video/webm": [".webm"] },
        };
    },

    mediaDefinitionFileIsValid(type, file) {
        if (! (file instanceof File)) {
            return false;
        }

        if (type === "soundEffect") {
            return file.type
                ? file.type.startsWith("audio/")
                : EDITOR_SOUND_EFFECT_FILE_PATTERN.test(file.name);
        }

        return file.type
            ? file.type === "video/webm"
            : EDITOR_VIEWPORT_OVERLAY_FILE_PATTERN.test(file.name);
    },

    mediaDefinitionFileToDataUrl(file) {
        if (typeof this.registerWorldAsset === "function") {
            return Promise.resolve(this.registerWorldAsset(file));
        }
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.addEventListener("load", () => resolve(reader.result), {
                once: true,
            });
            reader.addEventListener("error", () => reject(reader.error), {
                once: true,
            });
            reader.readAsDataURL(file);
        });
    },

    async chooseMediaDefinitionFile(type, id) {
        const options = this.getMediaDefinitionFileOptions(type);

        if (typeof window.showOpenFilePicker !== "function") {
            const $input = document.getElementById(
                "mediaDefinitionFileInput"
            );
            if (! $input) {
                return;
            }

            $input.accept = type === "soundEffect"
                ? "audio/*"
                : "video/webm";
            this.mediaDefinitionEditing.pendingSelection = { type, id };
            $input.click();
            return;
        }

        try {
            const [ handle ] = await window.showOpenFilePicker({
                multiple: false,
                types: [options],
            });
            await this.loadMediaDefinitionFile(
                type,
                id,
                await handle.getFile(),
                handle
            );
        } catch (error) {
            if (error?.name !== "AbortError") {
                console.error("Could not select definition media", error);
                window.alert("The selected media file could not be loaded.");
            }
        }
    },

    async loadMediaDefinitionFile(type, id, file, handle = null) {
        if (! this.mediaDefinitionFileIsValid(type, file)) {
            const label = type === "soundEffect" ? "audio" : "WebM video";
            window.alert(`Choose a valid ${label} file.`);
            return false;
        }

        const definition = type === "soundEffect"
            ? this.world.getSoundEffectDefinition(id)
            : this.world.getViewportOverlayDefinition(id);
        if (! definition) {
            return false;
        }

        try {
            const nextDefinition = structuredClone(definition);
            nextDefinition.src = await this.mediaDefinitionFileToDataUrl(file);
            nextDefinition.sourceName = file.name;
            nextDefinition.sourcePath = file.webkitRelativePath || file.name;
            nextDefinition.mimeType = file.type;
            nextDefinition.byteSize = file.size;

            const saved = type === "soundEffect"
                ? this.world.setSoundEffectDefinition(nextDefinition)
                : this.world.setViewportOverlayDefinition(nextDefinition);
            if (! saved) {
                return false;
            }

            const key = this.getMediaDefinitionHandleKey(type, id);
            if (handle) {
                this.mediaDefinitionEditing.sourceHandles.set(key, handle);
            } else {
                this.mediaDefinitionEditing.sourceHandles.delete(key);
            }

            this.updateDefinitionEditor();
            return true;
        } catch (error) {
            console.error("Could not load definition media", error);
            window.alert("The selected media file could not be loaded.");
            return false;
        }
    },

    async refreshMediaDefinition(type, id) {
        const key = this.getMediaDefinitionHandleKey(type, id);
        const handle = this.mediaDefinitionEditing.sourceHandles.get(key);
        if (! handle) {
            await this.chooseMediaDefinitionFile(type, id);
            return;
        }

        try {
            await this.loadMediaDefinitionFile(
                type,
                id,
                await handle.getFile(),
                handle
            );
        } catch (error) {
            console.error("Could not reload definition media", error);
            window.alert("The media source could not be reloaded from disk.");
        }
    },

    appendMediaDefinitionEditor($editor, definition) {
        const type = this.getActiveDefinitionType();
        const isAudio = type === "soundEffect";
        const hasSource = typeof definition.src === "string" &&
            definition.src !== "";

        const $fieldset = document.createElement("fieldset");
        const $legend = document.createElement("legend");
        $legend.textContent = isAudio ? "Audio File" : "WebM Overlay";

        const $layout = document.createElement("div");
        $layout.classList.add("definition-media-layout");
        const $controls = document.createElement("div");
        $controls.classList.add("definition-media-controls");

        const $source = document.createElement("input");
        $source.type = "text";
        $source.readOnly = true;
        $source.value = definition.sourcePath || definition.sourceName ||
            "No file selected";

        const $size = document.createElement("output");
        $size.value = hasSource
            ? this.formatMediaDefinitionByteSize(definition.byteSize)
            : "-";
        $size.textContent = $size.value;

        const $actions = document.createElement("div");
        $actions.classList.add("definition-media-actions");
        const $choose = document.createElement("button");
        $choose.type = "button";
        $choose.textContent = hasSource ? "Replace File..." : "Choose File...";
        $choose.addEventListener("click", () => {
            this.chooseMediaDefinitionFile(type, definition.id);
        });

        const $refresh = document.createElement("button");
        $refresh.type = "button";
        $refresh.textContent = "🗘 Reload from Disk";
        $refresh.disabled = ! hasSource;
        $refresh.title = this.mediaDefinitionEditing.sourceHandles.has(
            this.getMediaDefinitionHandleKey(type, definition.id)
        )
            ? "Reload the original file from disk"
            : "Choose the updated file from disk";
        $refresh.addEventListener("click", () => {
            this.refreshMediaDefinition(type, definition.id);
        });
        $actions.append($choose, $refresh);

        $controls.append(
            this.createDefinitionControl("Source", $source),
            this.createDefinitionControl("File Size", $size),
            this.createDefinitionControl("File", $actions,
                { controlGroup: true })
        );

        const $preview = document.createElement("figure");
        $preview.classList.add("definition-media-preview");
        if (hasSource) {
            const $media = document.createElement(
                isAudio ? "audio" : "video"
            );
            $media.controls = true;
            $media.preload = "metadata";
            $media.src = definition.src;
            const $error = document.createElement("figcaption");
            $error.className = "definition-media-error";
            $error.hidden = true;
            $media.addEventListener("error", () => {
                $error.hidden = false;
                $error.textContent = isAudio
                    ? "This sound could not be loaded for preview."
                    : "This video could not be loaded for preview.";
            });
            if (! isAudio) {
                $media.loop = true;
                $media.muted = true;
                $media.playsInline = true;
            }
            $preview.append($media, $error);
        } else {
            const $message = document.createElement("p");
            $message.textContent = isAudio
                ? "Choose an audio file to preview this sound effect."
                : "Choose a WebM file to preview this viewport overlay.";
            $preview.appendChild($message);
        }

        $layout.append($controls, $preview);
        $fieldset.append($legend, $layout);
        $editor.appendChild($fieldset);
    },

    formatMediaDefinitionByteSize(byteSize) {
        const bytes = Number(byteSize);
        if (! Number.isFinite(bytes) || bytes < 0) {
            return "Unknown";
        }
        if (bytes < 1024) {
            return `${bytes} B`;
        }
        if (bytes < 1024 * 1024) {
            return `${(bytes / 1024).toFixed(1)} KB`;
        }
        return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    },
});
