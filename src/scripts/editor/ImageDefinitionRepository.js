"use strict";

Object.assign(Editor, {
    imageDefinitionEditing: {
        sourceHandles: new Map(),
        pendingSelection: null,
        busy: false,
        status: { spriteSheet: "", portrait: "" },
    },

    isImageDefinitionType(type) {
        return type === "spriteSheet";
    },

    initializeImageDefinitionControls() {
        document.getElementById("scanImageDefinitionDirectory")
            ?.addEventListener("click", () => {
                this.chooseImageDefinitionFiles(
                    this.getActiveDefinitionType(), null, true
                );
            });

        for (const id of [
            "imageDefinitionFileInput", "imageDefinitionDirectoryInput",
        ]) {
            document.getElementById(id)?.addEventListener(
                "change", async event => {
                    const pending =
                        this.imageDefinitionEditing.pendingSelection;
                    const records = Array.from(event.currentTarget.files ?? [])
                        .map(file => ({
                            file,
                            relativePath: file.webkitRelativePath || file.name,
                        }));
                    event.currentTarget.value = "";
                    this.imageDefinitionEditing.pendingSelection = null;
                    if (pending) {
                        await this.importImageDefinitionRecords(
                            pending.type, records, pending.targetId
                        );
                    }
                }
            );
        }
    },

    updateImageDefinitionControls() {
        const type = this.getActiveDefinitionType();
        const isImage = this.isImageDefinitionType(type);
        const busy = this.imageDefinitionEditing.busy;
        const $imports = document.getElementById("imageDefinitionImports");
        const $new = document.getElementById("newDefinition");
        const $scan = document.getElementById("scanImageDefinitionDirectory");
        const $status = document.getElementById("imageDefinitionStatus");
        if ($imports) {
            $imports.hidden = ! isImage;
        }
        if ($new) {
            $new.textContent = isImage ? "Import files…" : `New ${this.getDefinitionTypeLabel(type)}`;
            $new.disabled = isImage && busy;
            // Move the existing control so its file-picker handler remains unique.
            const host = document.querySelector(isImage
                ? "#imageDefinitionImports .image-import-toolbar"
                : "#definitionLifecycleControls");
            if (host && $new.parentElement !== host) {
                if (isImage) host.append($new);
                else host.prepend($new);
            }
        }
        if ($scan) {
            $scan.disabled = busy;
        }
        if ($status) {
            $status.textContent = this.imageDefinitionEditing.status[type] ?? "";
        }
    },

    async chooseImageDefinitionFiles(type, targetId = null, directory = false) {
        if (! ["spriteSheet", "portrait"].includes(type) ||
            this.imageDefinitionEditing.busy) {
            return;
        }
        const picker = directory ? "showDirectoryPicker" : "showOpenFilePicker";
        if (typeof window[picker] !== "function") {
            const inputId = directory
                ? "imageDefinitionDirectoryInput"
                : "imageDefinitionFileInput";
            const $input = document.getElementById(inputId);
            this.imageDefinitionEditing.pendingSelection = { type, targetId };
            $input.multiple = ! targetId;
            $input.click();
            return;
        }

        try {
            let records;
            if (directory) {
                const handle = await window.showDirectoryPicker({ mode: "read" });
                records = await this.collectTextureDirectoryFiles(
                    handle, handle.name
                );
            } else {
                const handles = await window.showOpenFilePicker({
                    multiple: ! targetId,
                    types: [{
                        description: "Image files",
                        accept: {
                            "image/*": [
                                ".avif", ".bmp", ".gif", ".jpg", ".jpeg",
                                ".png", ".svg", ".webp",
                            ],
                        },
                    }],
                });
                records = await Promise.all(handles.map(async handle => ({
                    file: await handle.getFile(),
                    handle,
                    relativePath: handle.name,
                })));
            }
            await this.importImageDefinitionRecords(type, records, targetId);
        } catch (error) {
            if (error?.name !== "AbortError") {
                this.imageDefinitionEditing.status[type] =
                    `Could not select images: ${error.message}`;
                this.updateImageDefinitionControls();
            }
        }
    },

    getImageDefinitionCollection(type) {
        return type === "spriteSheet"
            ? this.world.spriteSheetDefinitions
            : this.world.portraitDefinitions;
    },

    createImageDefinitionId(type, filename) {
        const baseId = filename.replace(/\.[^.]+$/, "")
            .toLowerCase().replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || type;
        const collection = this.getImageDefinitionCollection(type);
        let id = baseId;
        let suffix = 2;
        while (Object.hasOwn(collection, id) ||
            ! this.world.isDefinitionId(id)) {
            id = `${baseId}-${suffix}`;
            ++suffix;
        }
        return id;
    },

    async importImageDefinitionRecords(type, records, targetId = null) {
        if (! ["spriteSheet", "portrait"].includes(type) ||
            this.imageDefinitionEditing.busy) {
            return [];
        }
        const images = records.filter(record =>
            this.isTextureImageFile(record.file)
        );
        const imported = [];
        const previousIds = new Set(Object.keys(this.getImageDefinitionCollection(type)));
        const failures = records.filter(record => ! this.isTextureImageFile(record.file))
            .map(record => `${record.file.name}: unsupported image type (skipped).`);
        this.imageDefinitionEditing.busy = true;
        this.imageDefinitionEditing.status[type] = "Loading images…";
        this.updateImageDefinitionControls();
        try {
            for (const record of images) {
                try {
                    imported.push(await this.importImageDefinitionRecord(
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
            this.imageDefinitionEditing.busy = false;
        }

        const message = images.length === 0
            ? "No supported image files were selected."
            : `${imported.filter(image => ! previousIds.has(image.id)).length} added, ${imported.filter(image => previousIds.has(image.id)).length} updated, ${failures.length} failed.`;
        this.imageDefinitionEditing.status[type] = [message, ...failures]
            .join(" ");
        if (imported.length > 0) {
            this.definitionEditing.selectedIds[type] = imported.at(-1).id;
            if (this.getActiveDefinitionType() === type) {
                document.getElementById("definitionSearch").value = "";
            }
        }
        if (type === "spriteSheet") {
            this.revalidateSpriteDrafts?.();
            this.spriteSheetSuggestions = []; // Creation is an explicit action, never a reload side effect.
        }
        this.updateDefinitionList();
        this.updateDefinitionEditor();
        return imported;
    },

    async importImageDefinitionRecord(type, record, targetId = null) {
        if (! ["spriteSheet", "portrait"].includes(type)) {
            throw new TypeError("Unknown image definition type.");
        }
        const { file, handle } = record;
        const sourcePath = String(record.relativePath || file.name)
            .replaceAll("\\", "/");
        const collection = this.getImageDefinitionCollection(type);
        const existing = targetId
            ? collection[targetId]
            : Object.values(collection).find(definition =>
                definition.sourcePath === sourcePath
            );
        if (targetId && ! existing) {
            throw new Error("The selected image no longer exists.");
        }

        if (type === "portrait") {
            const image = await this.importImagePoolRecord(record);
            const definition = existing ? structuredClone(existing) : {
                ...this.createPortraitDefaults(),
                id: this.createImageDefinitionId(type, file.name),
                name: file.name.replace(/\.[^.]+$/, ""),
            };
            definition.imageId = image.id;
            if (image.height % definition.frameCount !== 0) {
                definition.frameCount = 1;
                definition.frameDelayMs = [100];
            }
            if (! this.world.setPortraitDefinition(definition)) {
                throw new Error("Portrait could not be saved.");
            }
            return definition;
        }
        const dataUrl = await this.fileToDataUrl(file);
        const dimensions = await this.loadImageDimensions(dataUrl);
        const targetChanged = targetId && collection[targetId] !== existing;
        if (targetChanged ||
            collection !== this.getImageDefinitionCollection(type)) {
            throw new Error("The image selection changed while loading.");
        }
        const src = type === "spriteSheet" && this.registerWorldAsset
            ? this.registerWorldAsset(file, file.name) : dataUrl;
        const defaults = type === "spriteSheet"
            ? {}
            : this.createPortraitDefaults();
        const definition = existing ? structuredClone(existing) : {
            ...defaults,
            id: this.createImageDefinitionId(type, type === "spriteSheet" ? sourcePath : file.name),
            name: file.name.replace(/\.[^.]+$/, ""),
        };
        const sheet = definition;
        sheet.src = src;
        if (type === "portrait") {
            definition.frameCount = this.getPortraitFrameCount(dimensions);
            definition.frameDelayMs = this.normalizeFrameDelays(
                definition.frameDelayMs, definition.frameCount
            );
        } else {
            sheet.width = dimensions.width;
            sheet.height = dimensions.height;
        }
        Object.assign(sheet, {
            sourceName: file.name,
            sourcePath,
            mimeType: file.type || null,
            byteSize: file.size,
            lastModified: file.lastModified || null,
        });
        const saved = type === "spriteSheet"
            ? this.world.setSpriteSheetDefinition(definition)
            : this.world.setPortraitDefinition(definition);
        if (! saved) {
            throw new Error("The image could not be stored.");
        }
        if (type === "spriteSheet" && existing?.src !== src) {
            this.releaseUnusedSpriteSheetSource?.(existing?.src);
        }
        const key = `${type}:${definition.id}`;
        if (handle) {
            this.imageDefinitionEditing.sourceHandles.set(key, handle);
        } else {
            this.imageDefinitionEditing.sourceHandles.delete(key);
        }
        return definition;
    },

    renameImageDefinitionSourceHandle(type, id, newId) {
        const handles = this.imageDefinitionEditing.sourceHandles;
        const key = `${type}:${id}`;
        if (handles.has(key)) {
            handles.set(`${type}:${newId}`, handles.get(key));
            handles.delete(key);
        }
    },

    async reloadImageDefinition(type, id) {
        if (this.imageDefinitionEditing.busy) {
            return;
        }
        const handle = this.imageDefinitionEditing.sourceHandles
            .get(`${type}:${id}`);
        if (! handle) {
            await this.chooseImageDefinitionFiles(type, id);
            return;
        }
        try {
            const definition = this.getImageDefinitionCollection(type)[id];
            const sheet = definition;
            await this.importImageDefinitionRecords(type, [{
                file: await handle.getFile(),
                handle,
                relativePath: sheet.sourcePath,
            }], id);
        } catch (error) {
            this.imageDefinitionEditing.status[type] =
                `Could not reload image: ${error.message}`;
            this.updateImageDefinitionControls();
        }
    },

    createImageDefinitionSourceControls(type, definition) {
        if (type === "portrait") {
            const controls = document.createElement("div");
            controls.className = "image-definition-source-controls";
            const picker = this.createSharedImagePicker({
                selectedId: definition.imageId,
                commitOnChange: true,
                onChange: imageId => {
                    const image = this.world.getImageDefinition(imageId);
                    if (! image) {
                        return;
                    }
                    this.saveDefinitionChange(definition, next => {
                        next.imageId = imageId;
                        if (image.height % (next.frameCount ?? 1) !== 0) {
                            next.frameCount = 1;
                            next.frameDelayMs = [100];
                        }
                    });
                    this.updateImagePoolList();
                },
            });
            const importButton = document.createElement("button");
            importButton.type = "button";
            importButton.textContent = "Import Image…";
            importButton.addEventListener("click", () => {
                this.chooseImageDefinitionFiles("portrait", definition.id);
            });
            controls.append(picker, importButton);
            return controls;
        }

        const sheet = definition;
        const $controls = document.createElement("div");
        $controls.classList.add(
            "definition-frame-sheet-input", "image-definition-source-controls"
        );
        const $source = document.createElement("input");
        $source.type = "text";
        $source.readOnly = true;
        $source.value = sheet.sourceName ||
            (sheet.src ? "Existing image" : "No image loaded");
        $source.title = sheet.sourcePath || $source.value;
        $source.setAttribute("aria-label", "Image file");
        const $choose = document.createElement("button");
        $choose.type = "button";
        $choose.textContent = sheet.src ? "📂 Replace File" : "📂 Load Image";
        $choose.addEventListener("click", () => {
            this.chooseImageDefinitionFiles(type, definition.id);
        });
        const $reload = this.createFrameSheetRefreshButton(() => {
            this.reloadImageDefinition(type, definition.id);
        });
        $reload.disabled = ! sheet.src;
        $reload.title = "Reload from disk (select the file again if needed)";
        $reload.setAttribute("aria-label", "Reload image from disk");
        $controls.append($source, $choose, $reload);
        return $controls;
    },
});
