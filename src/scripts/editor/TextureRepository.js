"use strict";

const EDITOR_TEXTURE_FILE_PATTERN =
    /\.(?:avif|bmp|gif|jpe?g|png|svg|webp)$/i;

Object.assign(Editor, {
    textureEditing: {
        selectedId: null,
        sourceHandles: new Map(),
        pendingRefreshId: null,
        busy: false,
    },
    surfaceTexturePicker: null,

    getTextureElements() {
        return {
            $load: document.getElementById("loadTextureFiles"),
            $scan: document.getElementById("scanTextureDirectory"),
            $starters: document.getElementById("addStarterTextures"),
            $fileInput: document.getElementById("textureFileInput"),
            $directoryInput: document.getElementById("textureDirectoryInput"),
            $refreshInput: document.getElementById("textureRefreshInput"),
            $search: document.getElementById("textureSearch"),
            $list: document.getElementById("textureList"),
            $delete: document.getElementById("deleteTexture"),
            $editor: document.getElementById("textureEditor"),
            $status: document.getElementById("textureStatus"),
        };
    },

    initializeTextureControls() {
        const elements = this.getTextureElements();
        if (Object.values(elements).some($element => ! $element)) {
            console.error("Texture repository controls were not found");
            return;
        }

        elements.$load.addEventListener("click", () => {
            this.chooseTextureFiles();
        });

        elements.$scan.addEventListener("click", () => {
            this.chooseTextureDirectory();
        });

        elements.$starters.addEventListener("click", () => {
            const legacy = this.detectLegacyTextureReferences?.() ??
                { total: 0 };
            const upgradeLegacy = legacy.total > 0 && window.confirm(
                `This World has ${legacy.total} legacy texture reference` +
                `${legacy.total === 1 ? "" : "s"}. Add starter textures and ` +
                "upgrade those references?"
            );
            if (legacy.total > 0 && ! upgradeLegacy) return;
            const result = this.addStarterTextures?.({ upgradeLegacy });
            if (! result) return;
            const message = `Added ${result.added.length} starter texture` +
                `${result.added.length === 1 ? "" : "s"}.` +
                (result.remapped ? ` Upgraded ${result.remapped} references.` : "") +
                (result.unresolved.length
                    ? ` Unresolved: ${result.unresolved.join(", ")}.` : "");
            this.setTextureStatus(message);
        });

        elements.$fileInput.addEventListener("change", async event => {
            const records = Array.from(event.currentTarget.files ?? [])
                .map(file => ({
                    file,
                    handle: null,
                    relativePath: file.webkitRelativePath || file.name,
                }));

            event.currentTarget.value = "";
            await this.importTextureRecords(records);
        });

        elements.$directoryInput.addEventListener("change", async event => {
            const records = Array.from(event.currentTarget.files ?? [])
                .map(file => ({
                    file,
                    handle: null,
                    relativePath: file.webkitRelativePath || file.name,
                }));

            event.currentTarget.value = "";
            await this.importTextureRecords(records);
        });

        elements.$refreshInput.addEventListener("change", async event => {
            const textureId = this.textureEditing.pendingRefreshId;
            const file = event.currentTarget.files?.[0] ?? null;

            this.textureEditing.pendingRefreshId = null;
            event.currentTarget.value = "";

            if (! textureId || ! file) {
                return;
            }

            await this.importTextureRecords(
                [{ file, handle: null, relativePath: file.name }],
                { targetId: textureId }
            );
        });

        elements.$search.addEventListener("input", () => {
            this.updateTextureList();
        });

        elements.$list.addEventListener("change", event => {
            this.selectTexture(event.currentTarget.value);
        });

        elements.$delete.addEventListener("click", () => {
            this.deleteSelectedTexture();
        });

        this.ensureTerrainTextureSelections();
        this.initializeSurfaceTexturePicker();
        this.updateTextureList();
        this.updateTextureEditor();
        this.updateSurfaceEditingControls();
    },

    setTextureRepositoryBusy(busy) {
        this.textureEditing.busy = busy;
        const elements = this.getTextureElements();

        if (elements.$load) {
            elements.$load.disabled = busy;
        }

        if (elements.$scan) {
            elements.$scan.disabled = busy;
        }

        if (elements.$starters) {
            elements.$starters.disabled = busy;
        }

        if (elements.$delete) {
            elements.$delete.disabled =
                busy || ! this.getSelectedTexture();
        }
    },

    setTextureStatus(message) {
        const $status = document.getElementById("textureStatus");
        if ($status) {
            $status.value = message;
            $status.textContent = message;
        }
    },

    async chooseTextureFiles() {
        if (this.textureEditing.busy) {
            return;
        }

        if (typeof window.showOpenFilePicker !== "function") {
            document.getElementById("textureFileInput")?.click();
            return;
        }

        try {
            const handles = await window.showOpenFilePicker({
                multiple: true,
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

            const records = await Promise.all(handles.map(async handle => ({
                file: await handle.getFile(),
                handle,
                relativePath: handle.name,
            })));

            await this.importTextureRecords(records);
        } catch (error) {
            if (error?.name !== "AbortError") {
                console.error("Could not select texture images", error);
                this.setTextureStatus("Could not open the image picker.");
            }
        }
    },

    async chooseTextureDirectory() {
        if (this.textureEditing.busy) {
            return;
        }

        if (typeof window.showDirectoryPicker !== "function") {
            document.getElementById("textureDirectoryInput")?.click();
            return;
        }

        try {
            const directory = await window.showDirectoryPicker({
                mode: "read",
            });
            this.setTextureStatus(`Scanning ${directory.name}…`);
            const records = await this.collectTextureDirectoryFiles(
                directory,
                directory.name
            );
            await this.importTextureRecords(records);
        } catch (error) {
            if (error?.name !== "AbortError") {
                console.error("Could not scan texture directory", error);
                this.setTextureStatus("Could not scan the selected directory.");
            }
        }
    },

    async collectTextureDirectoryFiles(directoryHandle, path) {
        const records = [];

        for await (const [ name, handle ] of directoryHandle.entries()) {
            const entryPath = `${path}/${name}`;

            if (handle.kind === "directory") {
                records.push(...await this.collectTextureDirectoryFiles(
                    handle,
                    entryPath
                ));
                continue;
            }

            const file = await handle.getFile();
            if (this.isTextureImageFile(file)) {
                records.push({ file, handle, relativePath: entryPath });
            }
        }

        return records;
    },

    isTextureImageFile(file) {
        return (
            file instanceof File &&
            (
                file.type.startsWith("image/") ||
                EDITOR_TEXTURE_FILE_PATTERN.test(file.name)
            )
        );
    },

    fileToDataUrl(file) {
        if (typeof this.registerWorldAsset === "function") {
            return Promise.resolve(this.registerWorldAsset(file));
        }
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.addEventListener("load", () => resolve(reader.result), {
                once: true,
            });
            reader.addEventListener("error", () => reject(
                new Error(`Could not read ${file.name}`)
            ), { once: true });
            reader.readAsDataURL(file);
        });
    },

    createTextureFromSharedImage(imageId) {
        const image = this.world.getImageDefinition(imageId);
        if (! image) {
            return false;
        }
        const id = this.createTextureId(image.id);
        if (! this.world.setTextureDefinition({
            id, name: image.name, imageId, labels: [],
        })) {
            return false;
        }
        this.textureEditing.selectedId = id;
        this.textureRepositoryChanged();
        this.updateImagePoolList();
        return true;
    },

    async importTextureRecords(records, options = {}) {
        const targetId = options.targetId ?? null;
        const imageRecords = records.filter(record =>
            this.isTextureImageFile(record.file)
        );

        if (imageRecords.length === 0) {
            this.setTextureStatus("No supported image files were selected.");
            return [];
        }

        this.setTextureRepositoryBusy(true);
        this.setTextureStatus(
            targetId
                ? "Reloading texture…"
                : `Loading ${imageRecords.length} texture` +
                    `${imageRecords.length === 1 ? "" : "s"}…`
        );

        const imported = [];
        const failed = [];

        for (const record of imageRecords) {
            try {
                const texture = await this.importTextureRecord(
                    record,
                    targetId
                );
                imported.push(texture);
            } catch (error) {
                console.error("Could not import texture", {
                    file: record.file?.name,
                    error,
                });
                failed.push(record.file?.name ?? "Unknown image");
            }

            if (targetId) {
                break;
            }
        }

        this.setTextureRepositoryBusy(false);

        if (imported.length > 0) {
            this.textureEditing.selectedId = imported.at(-1).id;
        }

        this.textureRepositoryChanged();

        const loadedMessage = imported.length === 1
            ? "Loaded 1 texture."
            : `Loaded ${imported.length} textures.`;
        const failedMessage = failed.length > 0
            ? ` Could not load ${failed.length}: ${failed.join(", ")}.`
            : "";
        this.setTextureStatus(`${loadedMessage}${failedMessage}`);

        return imported;
    },

    async importTextureRecord(record, targetId = null) {
        const { file, handle } = record;
        const relativePath = String(
            record.relativePath || file.webkitRelativePath || file.name
        ).replaceAll("\\", "/");

        const existing = targetId
            ? this.world.getTextureDefinition(targetId)
            : this.world.getTextureDefinitions().find(texture =>
                this.world.getImageDefinition(texture.imageId)
                    ?.sourcePath === relativePath
            );

        const image = await this.importImagePoolRecord(record);
        const pathParts = relativePath.split("/").filter(Boolean);
        const filename = pathParts.at(-1) ?? file.name;
        const filenameWithoutExtension = filename.replace(/\.[^.]+$/, "");
        const id = existing?.id ?? this.createTextureId(relativePath);
        const texture = {
            id,
            name: existing?.name ?? filenameWithoutExtension,
            imageId: image.id,
            labels: existing
                ? this.normalizeTextureLabels(existing.labels)
                : this.normalizeTextureLabels(pathParts.slice(0, -1)),
        };
        if (! this.world.setTextureDefinition(texture)) {
            throw new Error(`Could not save texture ${texture.id}`);
        }

        if (handle) {
            this.textureEditing.sourceHandles.set(texture.id, handle);
        } else if (targetId) {
            this.textureEditing.sourceHandles.delete(texture.id);
        }

        return texture;
    },

    createTextureId(relativePath) {
        const pathWithoutExtension = String(relativePath)
            .replaceAll("\\", "/")
            .replace(/\.[^./]+$/, "");
        const baseId = pathWithoutExtension
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "texture";
        const reservedIds = new Set(this.world.getTextureDefinitions()
            .map(texture => texture.id));

        let id = baseId;
        let suffix = 2;
        while (reservedIds.has(id)) {
            id = `${baseId}-${suffix++}`;
        }

        return id;
    },

    normalizeTextureLabels(labels) {
        const source = Array.isArray(labels)
            ? labels
            : String(labels ?? "").split(",");
        const normalized = [];
        const seen = new Set();

        for (const label of source) {
            const value = String(label).trim();
            const comparisonValue = value.toLowerCase();

            if (! value || seen.has(comparisonValue)) {
                continue;
            }

            seen.add(comparisonValue);
            normalized.push(value);
        }

        return normalized;
    },

    getSelectedTexture() {
        return this.textureEditing.selectedId
            ? this.world.getTextureDefinition(this.textureEditing.selectedId)
            : null;
    },

    selectTexture(id) {
        this.textureEditing.selectedId =
            this.world.getTextureDefinition(id) ? id : null;
        this.updateTextureList();
        this.updateTextureEditor();
    },

    updateTextureList() {
        const elements = this.getTextureElements();
        if (! elements.$list || ! elements.$search) {
            return;
        }

        const query = elements.$search.value.trim().toLowerCase();
        const allTextures = this.world.getTextureDefinitions();
        const textures = allTextures
            .filter(texture => {
                if (! query) {
                    return true;
                }

                return [
                    texture.id,
                    texture.name,
                    texture.sourcePath,
                    ...this.normalizeTextureLabels(texture.labels),
                ].some(value =>
                    String(value ?? "").toLowerCase().includes(query)
                );
            })
            .sort((first, second) =>
                String(first.name).localeCompare(String(second.name))
            );

        elements.$list.replaceChildren();

        for (const texture of textures) {
            const labels = this.normalizeTextureLabels(texture.labels);
            const $option = document.createElement("option");
            $option.value = texture.id;
            $option.textContent = `${texture.name} (${texture.id})` +
                (labels.length > 0 ? `: ${labels.join(" · ")}` : "");
            $option.selected = texture.id === this.textureEditing.selectedId;
            elements.$list.appendChild($option);
        }

        if (
            this.textureEditing.selectedId &&
            ! allTextures.some(texture =>
                texture.id === this.textureEditing.selectedId
            )
        ) {
            this.textureEditing.selectedId = null;
            this.updateTextureEditor();
        }

        elements.$delete.disabled =
            this.textureEditing.busy || ! this.getSelectedTexture();
    },

    updateTextureEditor() {
        const $editor = document.getElementById("textureEditor");
        if (! $editor) {
            return;
        }

        const texture = this.getSelectedTexture();
        if (! texture) {
            const $message = document.createElement("p");
            $message.textContent = this.world.getTextureDefinitions().length > 0
                ? "Select a texture to edit"
                : "Load an image to create your first texture";
            $editor.replaceChildren($message);
            $editor.append(this.createImagePoolCreationPanel(
                "Surface Texture", imageId =>
                    this.createTextureFromSharedImage(imageId)
            ));
            return;
        }

        const $heading = document.createElement("h2");
        $heading.textContent = texture.name;

        const $identity = document.createElement("fieldset");
        const $identityLegend = document.createElement("legend");
        $identityLegend.textContent = "Identity and Organization";

        const $identityControls = document.createElement("div");
        $identityControls.classList.add("texture-identity-controls");

        const $id = document.createElement("input");
        $id.type = "text";
        $id.value = texture.id;
        $id.required = true;
        $id.pattern = "\\S+";
        $id.title = "IDs must be unique and cannot contain spaces.";
        $id.autocomplete = "off";
        $id.addEventListener("input", event => {
            event.currentTarget.setCustomValidity("");
        });
        $id.addEventListener("change", event => {
            const newId = event.currentTarget.value;
            const validationMessage = this.getTextureIdValidationMessage(
                newId,
                texture.id
            );

            if (validationMessage) {
                event.currentTarget.setCustomValidity(validationMessage);
                event.currentTarget.reportValidity();
                this.setTextureStatus(validationMessage);
                return;
            }

            if (! this.renameTexture(texture.id, newId)) {
                const message = "Could not rename the texture ID.";
                event.currentTarget.setCustomValidity(message);
                event.currentTarget.reportValidity();
                this.setTextureStatus(message);
            }
        });

        const $name = document.createElement("input");
        $name.type = "text";
        $name.value = texture.name;
        $name.required = true;
        $name.autocomplete = "off";
        $name.addEventListener("change", event => {
            const name = event.currentTarget.value.trim();
            if (! name) {
                event.currentTarget.value = texture.name;
                return;
            }

            this.saveTextureChange(texture.id, nextTexture => {
                nextTexture.name = name;
            });
        });

        const $labels = document.createElement("input");
        $labels.type = "text";
        $labels.value = this.normalizeTextureLabels(texture.labels).join(", ");
        $labels.placeholder = "dungeon, stone, region one";
        $labels.autocomplete = "off";
        $labels.addEventListener("change", event => {
            const labels = this.normalizeTextureLabels(
                event.currentTarget.value
            );
            this.saveTextureChange(texture.id, nextTexture => {
                nextTexture.labels = labels;
            });
        });

        const $labelsHint = document.createElement("small");
        $labelsHint.classList.add("editor-control-hint");
        $labelsHint.textContent =
            "Separate labels with commas. The first label groups this " +
            "texture in the Surfaces dropdown.";

        $identityControls.append(
            this.createDefinitionControl("ID", $id),
            this.createDefinitionControl("Name", $name),
            this.createDefinitionControl("Labels", $labels),
            $labelsHint
        );
        $identity.append($identityLegend, $identityControls);

        const labels = this.normalizeTextureLabels(texture.labels);
        if (labels.length > 0) {
            const $labelList = document.createElement("ul");
            $labelList.classList.add("texture-label-list");
            for (const label of labels) {
                const $label = document.createElement("li");
                $label.textContent = label;
                $labelList.appendChild($label);
            }
            $identity.appendChild($labelList);
        }

        const $imageFieldset = document.createElement("fieldset");
        const $imageLegend = document.createElement("legend");
        $imageLegend.textContent = "Image";
        const $imageLayout = document.createElement("div");
        $imageLayout.classList.add("texture-image-layout");

        const $imageControls = document.createElement("div");
        $imageControls.classList.add("texture-image-controls");

        const $source = document.createElement("input");
        $source.type = "text";
        $source.value = texture.sourcePath ?? texture.sourceName ?? "Embedded";
        $source.readOnly = true;

        const $dimensions = document.createElement("output");
        $dimensions.value = `${texture.width} × ${texture.height} px`;
        $dimensions.textContent = $dimensions.value;

        const $size = document.createElement("output");
        $size.value = this.formatTextureByteSize(texture.byteSize);
        $size.textContent = $size.value;

        const $refresh = document.createElement("button");
        $refresh.type = "button";
        $refresh.textContent = "🗘";
        $refresh.title = this.textureEditing.sourceHandles.has(texture.id)
            ? "Reload texture from its original file"
            : "Choose the externally updated image file";
        $refresh.setAttribute("aria-label", $refresh.title);
        $refresh.addEventListener("click", () => {
            this.refreshTexture(texture.id);
        });

        const $replace = document.createElement("button");
        $replace.type = "button";
        $replace.textContent = "Replace Image...";
        $replace.addEventListener("click", () => {
            this.chooseTextureReplacement(texture.id);
        });

        const $actions = document.createElement("div");
        $actions.classList.add("texture-source-actions");
        $actions.append($refresh, $replace);

        $imageControls.append(
            this.createDefinitionControl("Shared Image",
                this.createSharedImagePicker({
                    selectedId: texture.imageId,
                    commitOnChange: true,
                    onChange: imageId => this.saveTextureChange(
                        texture.id, next => { next.imageId = imageId; }
                    ),
                }), { controlGroup: true })
        );
        $imageControls.append(
            this.createDefinitionControl("Source", $source),
            this.createDefinitionControl("Dimensions", $dimensions),
            this.createDefinitionControl("File Size", $size),
            this.createDefinitionControl("Image", $actions,
                { controlGroup: true })
        );

        const $preview = document.createElement("figure");
        $preview.classList.add("texture-preview", "surface-texture-preview");
        const $stage = document.createElement("div");
        $stage.classList.add("texture-preview-stage",
            "texture-preview-stage--surface");
        const $image = document.createElement("img");
        $image.src = texture.src;
        $image.alt = `${texture.name} texture preview`;
        const $caption = document.createElement("figcaption");
        $caption.textContent =
            `${texture.name} • ${texture.width}×${texture.height}px`;
        $stage.appendChild($image);
        $preview.append($stage, $caption);
        if (texture.width !== texture.height) {
            const $note = document.createElement("small");
            $note.classList.add("texture-dimension-note");
            $note.textContent =
                "Square images are recommended for surface textures.";
            $preview.appendChild($note);
        }

        $imageLayout.append($imageControls, $preview);
        $imageFieldset.append($imageLegend, $imageLayout);
        const references = this.world.maps.filter(gameMap =>
            gameMap.cells.some(row => row.some(cell =>
                cell.floorTextureId === texture.id ||
                cell.ceilingTextureId === texture.id ||
                Object.values(cell.wallTextureIds ?? {}).includes(texture.id)
            ))
        ).map(gameMap => ({
            mapId: gameMap.id,
            label: gameMap.name,
        }));
        const $usage = this.createEditorUsagePanel?.(references);
        $editor.replaceChildren($heading, $identity, $imageFieldset,
            this.createImagePoolCreationPanel("Surface Texture", imageId =>
                this.createTextureFromSharedImage(imageId)));
        if ($usage) {
            $editor.appendChild($usage);
        }
    },

    getTextureIdValidationMessage(textureId, currentId = null) {
        if (typeof textureId !== "string" || textureId === "") {
            return "Texture ID is required.";
        }

        if (/\s/.test(textureId)) {
            return "Texture IDs cannot contain spaces or other whitespace.";
        }

        const idChanged = textureId !== currentId;
        const idAlreadyExists =
            this.world.getTextureDefinition(textureId);

        if (idChanged && idAlreadyExists) {
            return `Texture ID \"${textureId}\" already exists.`;
        }

        return "";
    },

    renameTexture(textureId, newId) {
        if (
            this.getTextureIdValidationMessage(newId, textureId) ||
            ! this.world.renameTextureDefinition(textureId, newId)
        ) {
            return false;
        }

        if (textureId === newId) {
            return true;
        }

        if (this.textureEditing.sourceHandles.has(textureId)) {
            const handle = this.textureEditing.sourceHandles.get(textureId);
            this.textureEditing.sourceHandles.set(newId, handle);
            this.textureEditing.sourceHandles.delete(textureId);
        }

        if (this.textureEditing.pendingRefreshId === textureId) {
            this.textureEditing.pendingRefreshId = newId;
        }

        this.textureEditing.selectedId = newId;

        if (this.surfaceTexturePicker?.anchorTextureId === textureId) {
            this.surfaceTexturePicker.anchorTextureId = newId;
        }

        for (const [ target, selectedId ] of
            Object.entries(this.mapEditing.terrain.textureIds)) {
            if (selectedId === textureId) {
                this.mapEditing.terrain.textureIds[target] = newId;
            }
            const palettes = this.mapEditing.terrain.selectedTextureIds;
            if (palettes?.[target]) palettes[target] = palettes[target]
                .map(id => id === textureId ? newId : id);
        }

        for (const brush of Object.values(this.mapEditing.brushes)) {
            if (
                brush?.layer === "terrain" &&
                brush.value?.textureId === textureId
            ) {
                brush.value.textureId = newId;
            }
        }

        this.textureRepositoryChanged();
        this.setTextureStatus(`Renamed texture ID to ${newId}.`);
        return true;
    },

    saveTextureChange(textureId, change) {
        const sourceTexture = this.world.getTextureDefinition(textureId);
        if (! sourceTexture) {
            return false;
        }

        const texture = structuredClone(sourceTexture);
        change(texture);
        texture.labels = this.normalizeTextureLabels(texture.labels);

        if (! this.world.setTextureDefinition(texture)) {
            return false;
        }

        this.textureRepositoryChanged();
        return true;
    },

    formatTextureByteSize(byteSize) {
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

    async refreshTexture(textureId) {
        const handle = this.textureEditing.sourceHandles.get(textureId);
        if (! handle) {
            await this.chooseTextureReplacement(textureId);
            return;
        }

        try {
            const file = await handle.getFile();
            const sourceTexture = this.world.getTextureDefinition(textureId);
            await this.importTextureRecords([{
                file,
                handle,
                relativePath: sourceTexture?.sourcePath ?? handle.name,
            }], { targetId: textureId });
        } catch (error) {
            console.error("Could not refresh texture", error);
            this.setTextureStatus("Could not reload the texture source.");
        }
    },

    async chooseTextureReplacement(textureId) {
        if (this.textureEditing.busy) {
            return;
        }

        if (typeof window.showOpenFilePicker !== "function") {
            this.textureEditing.pendingRefreshId = textureId;
            document.getElementById("textureRefreshInput")?.click();
            return;
        }

        try {
            const [ handle ] = await window.showOpenFilePicker({
                multiple: false,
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
            const file = await handle.getFile();
            await this.importTextureRecords(
                [{ file, handle, relativePath: file.name }],
                { targetId: textureId }
            );
        } catch (error) {
            if (error?.name !== "AbortError") {
                console.error("Could not replace texture image", error);
                this.setTextureStatus("Could not replace the texture image.");
            }
        }
    },

    countTextureReferences(textureId) {
        let references = 0;

        for (const gameMap of this.world.maps) {
            for (const row of gameMap.cells) {
                for (const cell of row) {
                    if (cell.floorTextureId === textureId) {
                        references++;
                    }
                    if (cell.ceilingTextureId === textureId) {
                        references++;
                    }
                    references += Object.values(cell.wallTextureIds ?? {})
                        .filter(id => id === textureId).length;
                }
            }
        }

        return references;
    },

    deleteSelectedTexture() {
        const texture = this.getSelectedTexture();
        if (! texture) {
            return false;
        }

        const referenceCount = this.countTextureReferences(texture.id);
        if (referenceCount > 0) {
            window.alert(
                `Cannot delete ${texture.name} because it is used by ` +
                `${referenceCount} map surface` +
                `${referenceCount === 1 ? "" : "s"}.`
            );
            return false;
        }

        if (! window.confirm(`Delete texture ${texture.name}?`)) {
            return false;
        }

        const textures = this.world.getTextureDefinitions()
            .sort((first, second) =>
                String(first.name).localeCompare(String(second.name))
            );
        const index = textures.findIndex(entry => entry.id === texture.id);

        if (! this.world.removeTextureDefinition(texture.id)) {
            return false;
        }

        this.textureEditing.sourceHandles.delete(texture.id);
        for (const target of Object.keys(this.mapEditing.terrain.textureIds)) {
            const remaining = this.getTerrainTexturePalette(target)
                .filter(id => id !== texture.id);
            this.setTerrainTexturePalette(target, remaining);
        }
        this.ensureTerrainTextureSelections();

        const remaining = this.world.getTextureDefinitions()
            .sort((first, second) =>
                String(first.name).localeCompare(String(second.name))
            );
        this.textureEditing.selectedId =
            remaining[Math.min(index, remaining.length - 1)]?.id ?? null;
        this.textureRepositoryChanged();
        this.setTextureStatus(`Deleted ${texture.name}.`);
        return true;
    },

    textureRepositoryChanged() {
        // Keep the existing missing-single-texture diagnostic, but never retain
        // deleted IDs inside a painting mixture after an asset refresh.
        const preferred = this.starterTextureDefaults ?? {
            floor: "dirt-1", wall: "stone-1", ceiling: "white",
        };
        for (const target of ["floor", "ceiling", "wall"]) {
            const palette = this.getTerrainTexturePalette(target);
            if (palette.length <= 1) continue;
            const valid = palette.filter(id => this.hasValidTerrainTexture(id));
            this.setTerrainTexturePalette(target, valid.length ? valid : [
                this.getValidTerrainTextureId(null, preferred[target]),
            ]);
        }
        this.updateTextureList();
        this.updateTextureEditor();
        this.updateSurfaceEditingControls();
        this.setSurfaceBrushFromControls();
        if (this.surfaceTexturePicker) this.renderSurfaceTexturePicker();
        this.renderMap();
    },

    getTextureDefinitionForPreview(textureId) {
        return this.world.getTextureDefinition(textureId);
    },

    appendSurfaceTextureOption($parent, texture, labelSuffix = "") {
        const $option = document.createElement("option");
        $option.value = texture.id;
        $option.textContent = `${texture.name}${labelSuffix}`;
        $parent.appendChild($option);
    },

    getSurfaceTextureGroups() {
        const groups = new Map();
        const textures = this.world.getTextureDefinitions()
            .sort((first, second) =>
                String(first.name).localeCompare(String(second.name))
            );

        for (const texture of textures) {
            const labels = this.normalizeTextureLabels(texture.labels);
            const groupName = labels[0] ?? "Unlabelled";
            const secondaryLabels = labels.slice(1);
            const group = groups.get(groupName) ?? [];
            group.push({ texture, secondaryLabels });
            groups.set(groupName, group);
        }

        return new Map(Array.from(groups.entries())
            .sort(([ first ], [ second ]) => first.localeCompare(second)));
    },

    populateSurfaceTextureSelect($select, selectedId) {
        $select.replaceChildren(new Option("No texture", ""));

        for (const [ groupName, entries ] of this.getSurfaceTextureGroups()) {
            const $group = document.createElement("optgroup");
            $group.label = groupName;

            for (const { texture, secondaryLabels } of entries) {
                const labelSuffix = secondaryLabels.length > 0
                    ? `: ${secondaryLabels.join(" · ")}`
                    : "";
                this.appendSurfaceTextureOption(
                    $group,
                    texture,
                    labelSuffix
                );
            }

            $select.appendChild($group);
        }

        const selectedTextureExists = selectedId === null ||
            Boolean(this.world.getTextureDefinition(selectedId));

        if (! selectedTextureExists) {
            const $missing = document.createElement("option");
            $missing.value = selectedId;
            $missing.textContent = `Missing texture (${selectedId})`;
            $select.appendChild($missing);
        }

        $select.value = selectedId ?? "";
    },

    updateSurfaceEditingControls() {
        this.validateSurfaceTexturePickerContext();
        const surfaceState = this.mapEditing.terrain;
        const $wallFaceControls =
            document.querySelector("[data-wall-face-controls]");
        const $textureSelect =
            document.getElementById("surfaceTextureId");
        if ($wallFaceControls) {
            $wallFaceControls.hidden =
                this.getTerrainEditingTarget?.() !== "wall" ||
                ! ["brush", "eyedropper", "bucket", "wand"].includes(this.mapEditing.tool);
        }

        const target = this.getTerrainEditingTarget?.() ?? surfaceState.target;
        const textureId = surfaceState.textureIds[target];
        if ($textureSelect) {
            this.populateSurfaceTextureSelect($textureSelect, textureId);
        }
        this.updateSurfaceTextureSwatch(textureId);
        this.updateSurfaceTransformControls();

        const $map = document.getElementById("map");
        if ($map) {
            $map.dataset.surfaceTarget = target;
            $map.dataset.wallFace = surfaceState.wallFace;
        }
    },

    updateSurfaceTextureSwatch(textureId) {
        const $swatch = document.getElementById("surfaceTexturePreview");
        if (! $swatch) {
            return;
        }

        $swatch.style.backgroundImage = "none";
        $swatch.style.backgroundColor = textureId === null
            ? "transparent"
            : this.getTextureEditorColor(textureId);
        const texture = this.world.getTextureDefinition(textureId);
        const name = texture ? `${texture.name} (${texture.id})`
            : textureId ? `Missing texture (${textureId})` : "No texture";
        const count = this.getTerrainTexturePalette().length;
        const summary = count > 1 ? `${count} textures selected; ${name}` : name;
        $swatch.title = `Choose texture visually: ${summary}`;
        $swatch.dataset.textureCount = count > 1 ? String(count) : "";
        $swatch.setAttribute("aria-description", summary);
        if (texture?.src) {
            $swatch.style.backgroundImage =
                `url(${JSON.stringify(texture.src)})`;
        }
    },

    initializeSurfaceTexturePicker() {
        const $dialog = document.getElementById("surfaceTexturePicker");
        document.getElementById("surfaceTexturePreview")?.addEventListener(
            "click", () => this.openSurfaceTexturePicker());
        if (! $dialog) return;
        document.getElementById("surfaceTexturePickerSearch")
            .addEventListener("input", () => this.filterSurfaceTexturePicker());
        document.getElementById("surfaceTexturePickerClear")
            .addEventListener("click", () => {
                const $search = document.getElementById("surfaceTexturePickerSearch");
                $search.value = "";
                this.filterSurfaceTexturePicker();
                $search.focus();
            });
        document.getElementById("surfaceTexturePickerDone")
            .addEventListener("click", () => this.closeSurfaceTexturePicker());
        $dialog.addEventListener("cancel", event => {
            event.preventDefault();
            this.closeSurfaceTexturePicker();
        });
        $dialog.addEventListener("close", () => {
            if (! $dialog.open) this.closeSurfaceTexturePicker();
        });
        $dialog.addEventListener("keydown", event => {
            // Keep Map shortcuts (including Space, Delete and selection keys)
            // from consuming keys owned by the modal and its native controls.
            event.stopPropagation();
            if (event.key === "Escape") {
                event.preventDefault();
                this.closeSurfaceTexturePicker();
                return;
            }
            if (event.key !== "Tab") return;
            const controls = [...$dialog.querySelectorAll(
                "input, button, summary")].filter($control =>
                ! $control.disabled && $control.getClientRects().length > 0);
            const first = controls[0];
            const last = controls.at(-1);
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
            } else if (! event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
            }
        });
    },

    getSurfaceTexturePickerContext() {
        const target = this.getTerrainEditingTarget();
        return {
            world: this.world,
            map: this.getCurrentMap(),
            target,
            wallFace: target === "wall" ? this.mapEditing.terrain.wallFace : null,
            layer: this.mapEditing.layer,
            tool: this.mapEditing.tool,
        };
    },

    validateSurfaceTexturePickerContext() {
        if (! this.surfaceTexturePicker) return false;
        const current = this.getSurfaceTexturePickerContext();
        const captured = this.surfaceTexturePicker.context;
        if (Object.keys(captured).some(key => captured[key] !== current[key])) {
            this.closeSurfaceTexturePicker();
            return false;
        }
        return true;
    },

    openSurfaceTexturePicker() {
        const $dialog = document.getElementById("surfaceTexturePicker");
        if (! $dialog || $dialog.open || ! this.getCurrentMap()) return;
        this.clearHeldMapActions();
        this.clearMapBrushPreview();
        if (typeof Tooltip !== "undefined") Tooltip.dismiss();
        const context = this.getSurfaceTexturePickerContext();
        this.surfaceTexturePicker = {
            context, tiles: [], groups: [], anchorTextureId: null,
        };
        const targetName = context.target === "wall"
            ? `wall (${context.wallFace === "all" ? "all faces" : context.wallFace})`
            : context.target;
        document.getElementById("surfaceTexturePickerHeading").textContent =
            `Choose ${targetName} Texture`;
        document.getElementById("surfaceTexturePickerTarget").textContent =
            `Texture for ${targetName} on ${context.map.name}.`;
        document.getElementById("surfaceTexturePickerSearch").value = "";
        this.renderSurfaceTexturePicker();
        $dialog.showModal();
        document.getElementById("surfaceTexturePickerInventory").scrollTop = 0;
        document.getElementById("surfaceTexturePickerSearch").focus();
    },

    closeSurfaceTexturePicker() {
        if (! this.surfaceTexturePicker) return;
        this.surfaceTexturePicker = null;
        document.getElementById("surfaceTexturePicker").close();
        // Release image elements and references to the previous World/Map.
        document.getElementById("surfaceTexturePickerInventory").replaceChildren();
        document.getElementById("surfaceTexturePreview").focus({ preventScroll: true });
    },

    renderSurfaceTexturePicker() {
        if (! this.validateSurfaceTexturePickerContext()) return;
        const state = this.surfaceTexturePicker;
        const $inventory = document.getElementById("surfaceTexturePickerInventory");
        $inventory.replaceChildren();
        state.tiles = [];
        state.groups = [];
        const appendTile = ($parent, texture, { missing = false } = {}) => {
            const id = texture?.id ?? null;
            const name = missing ? "Missing texture" : texture?.name || id || "No texture";
            const labels = this.normalizeTextureLabels(texture?.labels);
            const $tile = document.createElement("button");
            $tile.type = "button";
            $tile.className = "surface-texture-tile";
            $tile.dataset.textureId = id ?? "";
            $tile.disabled = missing;
            $tile.title = [name, id, ...labels].filter(Boolean).join(" · ");
            const $preview = document.createElement("span");
            $preview.className = "surface-texture-tile-preview";
            $preview.setAttribute("aria-hidden", "true");
            const $fallback = document.createElement("span");
            $fallback.textContent = missing ? "Missing asset" : id ? "No image" : "None";
            $preview.append($fallback);
            if (id) $preview.style.backgroundColor = this.getTextureEditorColor(id);
            if (texture?.src) {
                const $image = document.createElement("img");
                $image.alt = "";
                $image.loading = "lazy";
                $image.decoding = "async";
                $image.addEventListener("error", () => $image.remove(), { once: true });
                $image.src = texture.src;
                $preview.append($image);
            }
            const $name = document.createElement("strong");
            $name.textContent = name;
            const $id = document.createElement("small");
            $id.textContent = id ?? "Clear this target's texture";
            $tile.append($preview, $name, $id);
            $tile.addEventListener("click", event => {
                if (event.detail <= 1) this.chooseSurfaceTexture(id, event);
            });
            $tile.addEventListener("dblclick", event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                if (this.chooseSurfaceTexture(id)) this.closeSurfaceTexturePicker();
            });
            $tile.addEventListener("keydown", event => {
                if (! ["Enter", " "].includes(event.key) ||
                    ! (event.ctrlKey || event.metaKey || event.shiftKey)) return;
                // Suppress native button activation for modified gestures so
                // Space/Enter cannot toggle the palette a second time.
                event.preventDefault();
                if (! event.repeat) this.chooseSurfaceTexture(id, event);
            });
            $parent.append($tile);
            state.tiles.push({ $tile, id,
                query: [id, name, ...labels].join(" ").toLowerCase() });
            return $tile;
        };
        const $special = document.createElement("div");
        $special.className = "surface-texture-tile-grid";
        $inventory.append($special);
        appendTile($special, null);
        const selectedId = this.mapEditing.terrain.textureIds[state.context.target];
        if (selectedId && ! this.world.getTextureDefinition(selectedId)) {
            appendTile($special, { id: selectedId }, { missing: true });
        }
        for (const [name, entries] of this.getSurfaceTextureGroups()) {
            const $group = document.createElement("details");
            $group.open = true;
            const $heading = document.createElement("summary");
            $heading.textContent = name;
            const $grid = document.createElement("div");
            $grid.className = "surface-texture-tile-grid";
            $group.append($heading, $grid);
            $inventory.append($group);
            const tiles = entries.map(({ texture }) => appendTile($grid, texture));
            state.groups.push({ $group, tiles });
        }
        this.updateSurfaceTexturePickerSelection();
        this.filterSurfaceTexturePicker();
    },

    filterSurfaceTexturePicker() {
        const state = this.surfaceTexturePicker;
        if (! state) return;
        const query = document.getElementById("surfaceTexturePickerSearch")
            .value.trim().toLowerCase();
        for (const { $tile, query: searchable } of state.tiles) {
            $tile.hidden = ! searchable.includes(query);
        }
        for (const { $group, tiles } of state.groups) {
            $group.hidden = tiles.every($tile => $tile.hidden);
        }
        document.getElementById("surfaceTexturePickerEmpty").hidden =
            state.tiles.some(({ $tile }) => ! $tile.hidden);
    },

    updateSurfaceTexturePickerSelection() {
        if (! this.validateSurfaceTexturePickerContext()) return;
        const state = this.surfaceTexturePicker;
        const selectedId = this.mapEditing.terrain.textureIds[state.context.target];
        const palette = this.getTerrainTexturePalette(state.context.target);
        for (const { $tile, id } of state.tiles) {
            $tile.setAttribute("aria-pressed", String(
                palette.length ? palette.includes(id) : id === selectedId));
        }
        const texture = this.world.getTextureDefinition(selectedId);
        document.getElementById("surfaceTexturePickerSelection").value =
            palette.length > 1 ? `${palette.length} textures selected` :
            selectedId ? texture ? `${texture.name} (${selectedId})`
                : `Missing texture (${selectedId})` : "No texture";
    },

    setSurfaceTexturePickerPalette(textureIds) {
        if (! this.validateSurfaceTexturePickerContext()) return false;
        const target = this.surfaceTexturePicker.context.target;
        this.setTerrainTexturePalette(target, textureIds);
        const textureId = this.mapEditing.terrain.textureIds[target];
        this.populateSurfaceTextureSelect(
            document.getElementById("surfaceTextureId"), textureId);
        this.updateSurfaceTextureSwatch(textureId);
        this.setTerrainBrushFromControls();
        this.updateSurfaceTexturePickerSelection();
        return true;
    },

    chooseSurfaceTexture(textureId, { ctrlKey = false, metaKey = false,
        shiftKey = false } = {}) {
        if (! this.validateSurfaceTexturePickerContext()) return false;
        if (textureId !== null && ! this.world.getTextureDefinition(textureId)) {
            this.renderSurfaceTexturePicker();
            return false;
        }
        const state = this.surfaceTexturePicker;
        if (textureId === null) {
            state.anchorTextureId = null;
            return this.setSurfaceTexturePickerPalette([]);
        }
        const palette = this.getTerrainTexturePalette(state.context.target);
        const additive = ctrlKey || metaKey;
        if (shiftKey) {
            // Recompute visual order for each gesture: search, collapsed groups,
            // and asset refreshes can all change it without changing the anchor.
            const visibleIds = state.tiles.filter(({ $tile, id }) =>
                id !== null && ! $tile.disabled && ! $tile.hidden &&
                $tile.closest("details")?.open !== false &&
                $tile.getClientRects().length > 0 &&
                this.hasValidTerrainTexture(id)).map(({ id }) => id);
            const anchorIndex = visibleIds.indexOf(state.anchorTextureId);
            const clickedIndex = visibleIds.indexOf(textureId);
            if (anchorIndex >= 0 && clickedIndex >= 0) {
                const range = visibleIds.slice(Math.min(anchorIndex, clickedIndex),
                    Math.max(anchorIndex, clickedIndex) + 1);
                return this.setSurfaceTexturePickerPalette(
                    additive ? [...palette, ...range] : range);
            }
            // A hidden or deleted anchor starts a new single selection, even
            // for an additive range, rather than including unexpected tiles.
            state.anchorTextureId = textureId;
            return this.setSurfaceTexturePickerPalette([textureId]);
        }
        state.anchorTextureId = textureId;
        return this.setSurfaceTexturePickerPalette(additive
            ? palette.includes(textureId)
                ? palette.filter(id => id !== textureId) : [...palette, textureId]
            : [textureId]);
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

        const texture = this.world.getTextureDefinition(textureId);
        if (texture?.src) {
            $surface.style.setProperty(
                "--surface-image",
                `url(${JSON.stringify(texture.src)})`
            );
            $surface.title = `${texture.name} (${texture.id})`;
        } else {
            $surface.title = textureId;
        }

        $surface.dataset.textureId = textureId;
        return $surface;
    },

});
