"use strict";

// Old worlds can still reference "default", but no raster is built in.
const EDITOR_BUILT_IN_BACKGROUNDS = Object.freeze([]);
const EDITOR_LEGACY_BACKGROUND = Object.freeze({
    id: "default",
    name: "Legacy Default (Darkness)",
    type: "radial",
    projection: "fixed",
    quantize: true,
    centerX: 0.5,
    centerY: 0.5,
    radius: 0.5,
    stops: [
        { position: 0, color: "#000000" },
        { position: 1, color: "#010311" },
    ],
});

Object.assign(Editor, {
    textureSectionType: "image",

    backgroundEditing: {
        selectedId: null,
        sourceHandles: new Map(),
        pendingRefreshId: null,
        busy: false,
        previewAnimationFrameId: null,
    },

    getBackgroundElements() {
        return {
            $load: document.getElementById("loadBackgroundFiles"),
            $scan: document.getElementById("scanBackgroundDirectory"),
            $fileInput: document.getElementById("backgroundFileInput"),
            $directoryInput:
                document.getElementById("backgroundDirectoryInput"),
            $refreshInput:
                document.getElementById("backgroundRefreshInput"),
            $search: document.getElementById("backgroundSearch"),
            $list: document.getElementById("backgroundList"),
            $delete: document.getElementById("deleteBackground"),
            $editor: document.getElementById("backgroundEditor"),
            $status: document.getElementById("backgroundStatus"),
        };
    },

    initializeBackgroundControls() {
        const elements = this.getBackgroundElements();
        if (Object.values(elements).some($element => ! $element)) {
            console.error("Background repository controls were not found");
            return;
        }

        document.querySelectorAll(`input[name="texture-type"]`)
            .forEach($control => {
                $control.addEventListener("change", event => {
                    if (! event.currentTarget.checked) {
                        return;
                    }

                    this.textureSectionType = event.currentTarget.value;
                    if (["sprite", "portrait"].includes(
                        this.textureSectionType
                    )) {
                        this.definitionEditing.type = this.textureSectionType;
                        this.moveDefinitionWorkspace("visual");
                        this.updateDefinitionList();
                        this.updateDefinitionEditor();
                    }
                    this.updateTextureTypePanels();
                });
            });

        document.getElementById("tabImages")?.addEventListener("change", event => {
            if (! event.currentTarget.checked) return;
            if (["sprite", "portrait"].includes(this.textureSectionType)) {
                this.definitionEditing.type = this.textureSectionType;
                this.moveDefinitionWorkspace("visual");
                this.updateDefinitionList();
                this.updateDefinitionEditor();
            }
            this.updateTextureTypePanels();
        });

        elements.$load.addEventListener("click", () => {
            this.chooseBackgroundFiles();
        });

        elements.$scan.addEventListener("click", () => {
            this.chooseBackgroundDirectory();
        });

        elements.$fileInput.addEventListener("change", async event => {
            const records = Array.from(event.currentTarget.files ?? [])
                .map(file => ({
                    file,
                    handle: null,
                    relativePath: file.webkitRelativePath || file.name,
                }));

            event.currentTarget.value = "";
            await this.importBackgroundRecords(records);
        });

        elements.$directoryInput.addEventListener("change", async event => {
            const records = Array.from(event.currentTarget.files ?? [])
                .map(file => ({
                    file,
                    handle: null,
                    relativePath: file.webkitRelativePath || file.name,
                }));

            event.currentTarget.value = "";
            await this.importBackgroundRecords(records);
        });

        elements.$refreshInput.addEventListener("change", async event => {
            const backgroundId = this.backgroundEditing.pendingRefreshId;
            const file = event.currentTarget.files?.[0] ?? null;

            this.backgroundEditing.pendingRefreshId = null;
            event.currentTarget.value = "";

            if (! backgroundId || ! file) {
                return;
            }

            await this.importBackgroundRecords(
                [{ file, handle: null, relativePath: file.name }],
                { targetId: backgroundId }
            );
        });

        elements.$search.addEventListener("input", () => {
            this.updateBackgroundList();
        });

        elements.$list.addEventListener("change", event => {
            this.selectBackground(event.currentTarget.value);
        });

        elements.$delete.addEventListener("click", () => {
            this.deleteSelectedBackground();
        });
        document.getElementById("createBackground")
            ?.addEventListener("click", () => {
                this.createProceduralBackground();
            });

        const $mapBackground = document.getElementById("mapBackground");
        $mapBackground?.addEventListener("change", event => {
            const gameMap = this.getCurrentMap();
            const backgroundId = event.currentTarget.value;
            const backgroundExists =
                this.world.getBackgroundDefinition(backgroundId) ||
                this.getBuiltInBackgroundDefinition(backgroundId);

            if (! gameMap || ! backgroundExists) {
                this.updateMapBackgroundControl();
                return;
            }

            gameMap.backgroundId = backgroundId;
            this.updateMapBackgroundPreview();
            this.queueTestPreviewWorldUpdate();
        });

        const $preview = document.getElementById("mapBackgroundPreview");
        const $picker = document.getElementById("mapBackgroundPicker");
        $preview?.addEventListener("click", () => {
            this.openMapBackgroundPicker();
        });
        document.getElementById("mapBackgroundPickerDone")
            ?.addEventListener("click", () => $picker?.close());

        const $mapCeilingHeight =
            document.getElementById("mapCeilingHeight");
        $mapCeilingHeight?.addEventListener("change", event => {
            const gameMap = this.getCurrentMap();
            const value = event.currentTarget.valueAsNumber;
            if (! gameMap || ! GameMap.isValidCeilingHeight(value)) {
                event.currentTarget.value = gameMap?.ceilingHeight ??
                    GameMap.defaultCeilingHeight;
                event.currentTarget.reportValidity();
                return;
            }
            gameMap.ceilingHeight = value;
            this.queueTestPreviewWorldUpdate();
        });

        const $mapRenderPixelSize =
            document.getElementById("mapRenderPixelSize");
        $mapRenderPixelSize?.addEventListener("change", event => {
            const gameMap = this.getCurrentMap();
            const value = event.currentTarget.valueAsNumber;
            if (! gameMap || ! GameMap.isValidRenderPixelSize(value)) {
                event.currentTarget.value = gameMap?.renderPixelSize ??
                    GameMap.defaultRenderPixelSize;
                event.currentTarget.reportValidity();
                return;
            }
            gameMap.renderPixelSize = value;
            this.queueTestPreviewWorldUpdate();
        });

        this.setRadioControlValue("texture-type", this.textureSectionType);
        this.updateTextureTypePanels();
        this.updateBackgroundList();
        this.updateBackgroundEditor();
        this.updateMapBackgroundControl();
    },

    updateTextureTypePanels() {
        const $panels = document.querySelectorAll(
            "[data-texture-type-panel]"
        );

        for (const $panel of $panels) {
            const panelType = $panel.dataset.textureTypePanel;
            $panel.hidden = panelType === "visual"
                ? !["sprite", "portrait"].includes(this.textureSectionType)
                : panelType !== this.textureSectionType;
        }
        this.updateAssetNavigation?.();
        if (this.textureSectionType === "image") {
            // Recount assignments whenever the Images workspace is opened.
            this.updateImagePoolList?.();
        }
    },

    setBackgroundRepositoryBusy(busy) {
        this.backgroundEditing.busy = busy;
        const elements = this.getBackgroundElements();

        if (elements.$load) {
            elements.$load.disabled = busy;
        }

        if (elements.$scan) {
            elements.$scan.disabled = busy;
        }

        if (elements.$delete) {
            elements.$delete.disabled =
                busy || ! this.getSelectedBackground();
        }
    },

    setBackgroundStatus(message) {
        const $status = document.getElementById("backgroundStatus");
        if ($status) {
            $status.value = message;
            $status.textContent = message;
        }
    },

    async chooseBackgroundFiles() {
        if (this.backgroundEditing.busy) {
            return;
        }

        if (typeof window.showOpenFilePicker !== "function") {
            document.getElementById("backgroundFileInput")?.click();
            return;
        }

        try {
            const handles = await window.showOpenFilePicker({
                multiple: true,
                types: [{
                    description: "Panoramic background images",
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

            await this.importBackgroundRecords(records);
        } catch (error) {
            if (error?.name !== "AbortError") {
                console.error("Could not select background images", error);
                this.setBackgroundStatus("Could not open the image picker.");
            }
        }
    },

    async chooseBackgroundDirectory() {
        if (this.backgroundEditing.busy) {
            return;
        }

        if (typeof window.showDirectoryPicker !== "function") {
            document.getElementById("backgroundDirectoryInput")?.click();
            return;
        }

        try {
            const directory = await window.showDirectoryPicker({
                mode: "read",
            });
            this.setBackgroundStatus(`Scanning ${directory.name}…`);
            const records = await this.collectTextureDirectoryFiles(
                directory,
                directory.name
            );
            await this.importBackgroundRecords(records);
        } catch (error) {
            if (error?.name !== "AbortError") {
                console.error("Could not scan background directory", error);
                this.setBackgroundStatus(
                    "Could not scan the selected directory."
                );
            }
        }
    },

    createBackgroundFromSharedImage(imageId) {
        const image = this.world.getImageDefinition(imageId);
        if (! image) {
            return false;
        }
        const id = this.createBackgroundId(image.id);
        if (! this.world.setBackgroundDefinition({
            id, name: image.name, type: "image", imageId,
            projection: "panorama", frameCount: 1,
            frameDelayMs: 100, quantize: false,
        })) {
            return false;
        }
        this.backgroundEditing.selectedId = id;
        this.backgroundRepositoryChanged?.();
        this.updateBackgroundList();
        this.updateBackgroundEditor();
        this.updateImagePoolList();
        return true;
    },

    async importBackgroundRecords(records, options = {}) {
        const targetId = options.targetId ?? null;
        const imageRecords = records.filter(record =>
            this.isTextureImageFile(record.file)
        );

        if (imageRecords.length === 0) {
            this.setBackgroundStatus(
                "No supported background images were selected."
            );
            return [];
        }

        this.setBackgroundRepositoryBusy(true);
        this.setBackgroundStatus(
            targetId
                ? "Reloading background…"
                : `Loading ${imageRecords.length} background` +
                    `${imageRecords.length === 1 ? "" : "s"}…`
        );

        const imported = [];
        const failed = [];

        for (const record of imageRecords) {
            try {
                const background = await this.importBackgroundRecord(
                    record,
                    targetId
                );
                imported.push(background);
            } catch (error) {
                console.error("Could not import background", {
                    file: record.file?.name,
                    error,
                });
                failed.push(record.file?.name ?? "Unknown image");
            }

            if (targetId) {
                break;
            }
        }

        this.setBackgroundRepositoryBusy(false);

        if (imported.length > 0) {
            this.backgroundEditing.selectedId = imported.at(-1).id;
        }

        this.backgroundRepositoryChanged();

        const loadedMessage = imported.length === 1
            ? "Loaded 1 background."
            : `Loaded ${imported.length} backgrounds.`;
        const failedMessage = failed.length > 0
            ? ` Could not load ${failed.length}: ${failed.join(", ")}.`
            : "";
        this.setBackgroundStatus(`${loadedMessage}${failedMessage}`);

        return imported;
    },

    async importBackgroundRecord(record, targetId = null) {
        const { file, handle } = record;
        const relativePath = String(
            record.relativePath || file.webkitRelativePath || file.name
        ).replaceAll("\\", "/");

        const existing = targetId
            ? this.world.getBackgroundDefinition(targetId)
            : this.world.getBackgroundDefinitions().find(background =>
                this.world.getImageDefinition(background.imageId)
                    ?.sourcePath === relativePath
            );

        const image = await this.importImagePoolRecord(record);
        const filename = relativePath.split("/").filter(Boolean).at(-1) ??
            file.name;
        const id = existing?.id ?? this.createBackgroundId(relativePath);
        const background = {
            id,
            name: existing?.name ?? filename.replace(/\.[^.]+$/, ""),
            type: "image",
            imageId: image.id,
            projection: existing?.projection ?? "panorama",
            quantize: existing?.quantize ?? false,
            frameCount: existing?.frameCount ?? 1,
            frameDelayMs: existing?.frameDelayMs ?? 100,
        };
        if (image.height % background.frameCount !== 0) {
            throw new Error(
                `Image height must be divisible by ${background.frameCount}.`
            );
        }
        if (! this.world.setBackgroundDefinition(background)) {
            throw new Error(`Could not save background ${background.id}`);
        }

        if (handle) {
            this.backgroundEditing.sourceHandles.set(background.id, handle);
        } else if (targetId) {
            this.backgroundEditing.sourceHandles.delete(background.id);
        }

        return background;
    },

    createBackgroundId(relativePath) {
        const pathWithoutExtension = String(relativePath)
            .replaceAll("\\", "/")
            .replace(/\.[^./]+$/, "");
        const baseId = pathWithoutExtension
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "background";
        const reservedIds = new Set([
            ...EDITOR_BUILT_IN_BACKGROUNDS.map(background => background.id),
            ...this.world.getBackgroundDefinitions().map(
                background => background.id
            ),
        ]);

        let id = baseId;
        let suffix = 2;
        while (reservedIds.has(id)) {
            id = `${baseId}-${suffix++}`;
        }

        return id;
    },

    createProceduralBackground(type = "solid") {
        const labels = {
            solid: "Solid Color",
            linear: "Linear Gradient",
            radial: "Radial Gradient",
        };
        if (! Object.hasOwn(labels, type)) {
            return false;
        }
        const id = this.createBackgroundId(labels[type]);
        const background = {
            id,
            name: labels[type],
            type,
            projection: "fixed",
            quantize: true,
            color: "#24243c",
            angle: 0,
            centerX: 0.5,
            centerY: 0.5,
            radius: 0.75,
            stops: [
                { position: 0, color: "#18254a" },
                { position: 1, color: "#b57779" },
            ],
        };
        if (! this.world.setBackgroundDefinition(background)) {
            return false;
        }
        this.backgroundEditing.selectedId = id;
        this.backgroundRepositoryChanged();
        this.setBackgroundStatus(`Created ${labels[type]} background.`);
        return true;
    },

    // Stop positions are stored in [0, 1], with hundredth-percent precision.
    normalizeBackgroundStopPosition(value) {
        const number = Number(value);
        if (! Number.isFinite(number)) {
            return 0;
        }
        return Math.round(Math.max(0, Math.min(1, number)) * 10000) /
            10000;
    },

    getBackgroundStopPercent(position) {
        return Math.round(this.normalizeBackgroundStopPosition(position) *
            10000) / 100;
    },

    interpolateBackgroundStopColor(firstColor, secondColor, fraction) {
        const components = color => [1, 3, 5].map(index =>
            parseInt(color.slice(index, index + 2), 16)
        );
        const first = components(firstColor);
        const second = components(secondColor);
        return "#" + first.map((value, index) => Math.round(
            value + (second[index] - value) * fraction
        ).toString(16).padStart(2, "0")).join("");
    },

    createIntermediateBackgroundStop(stops) {
        const ordered = [...stops].sort((a, b) =>
            a.position - b.position
        );
        let gapIndex = ordered.length - 2;
        const minimumGap = 0.0002;
        if (ordered[gapIndex + 1].position -
            ordered[gapIndex].position < minimumGap) {
            let largestGap = -1;
            for (let index = 0; index < ordered.length - 1; index++) {
                const gap = ordered[index + 1].position -
                    ordered[index].position;
                if (gap > largestGap) {
                    largestGap = gap;
                    gapIndex = index;
                }
            }
        }
        const left = ordered[gapIndex];
        const right = ordered[gapIndex + 1];
        const position = this.normalizeBackgroundStopPosition(
            (left.position + right.position) / 2
        );
        if (position <= left.position || position >= right.position) {
            return null;
        }
        const fraction = (position - left.position) /
            (right.position - left.position);
        return {
            position,
            color: this.interpolateBackgroundStopColor(
                left.color, right.color, fraction
            ),
        };
    },

    reverseBackgroundStops(stops) {
        return [...stops].sort((a, b) => a.position - b.position)
            .reverse().map(stop => ({
                color: stop.color,
                position: this.normalizeBackgroundStopPosition(
                    1 - stop.position
                ),
            }));
    },

    reorderBackgroundStops(stops, fromIndex, toIndex) {
        const ordered = [...stops].sort((a, b) =>
            a.position - b.position
        );
        if (! Number.isInteger(fromIndex) ||
            ! Number.isInteger(toIndex) ||
            fromIndex < 0 || toIndex < 0 ||
            fromIndex >= ordered.length || toIndex >= ordered.length) {
            return null;
        }
        const positions = ordered.map(stop => stop.position);
        const [moved] = ordered.splice(fromIndex, 1);
        ordered.splice(toIndex, 0, moved);
        return ordered.map((stop, index) => ({
            color: stop.color,
            position: positions[index],
        }));
    },

    getBackgroundCssPreview(background) {
        if (! background || background.type === "image" ||
            ! background.type) {
            return "";
        }
        if (background.type === "solid") {
            return background.color;
        }
        const stops = [...(background.stops ?? [])]
            .sort((first, second) => first.position - second.position)
            .map(stop => `${stop.color} ${stop.position * 100}%`)
            .join(", ");
        if (background.type === "linear") {
            const cssAngle = (180 - background.angle + 360) % 360;
            return `linear-gradient(${cssAngle}deg, ${stops})`;
        }
        if (background.type === "radial") {
            return `radial-gradient(circle at ` +
                `${background.centerX * 100}% ${background.centerY * 100}%, ` +
                `${stops})`;
        }
        return "";
    },

    getProceduralBackgroundPreviewSrc(background, width = 320,
        height = 180) {
        if (! background || ! ["solid", "linear", "radial"].includes(
            background.type
        ) || typeof document.createElement !== "function") {
            return null;
        }
        try {
            const $canvas = document.createElement("canvas");
            $canvas.width = width;
            $canvas.height = height;
            const context = $canvas.getContext("2d");
            if (! context) {
                return null;
            }
            if (background.type === "solid") {
                context.fillStyle = background.color;
            } else {
                const stops = [...background.stops].sort((a, b) =>
                    a.position - b.position
                );
                let gradient;
                if (background.type === "linear") {
                    const angle = background.angle * Math.PI / 180;
                    const dx = Math.sin(angle);
                    const dy = Math.cos(angle);
                    const extent = (Math.abs(dx) * width +
                        Math.abs(dy) * height) / 2;
                    gradient = context.createLinearGradient(
                        width / 2 - dx * extent,
                        height / 2 - dy * extent,
                        width / 2 + dx * extent,
                        height / 2 + dy * extent
                    );
                } else {
                    const x = background.centerX * width;
                    const y = background.centerY * height;
                    gradient = context.createRadialGradient(
                        x, y, 0, x, y,
                        Math.max(width, height) * background.radius
                    );
                }
                for (const stop of stops) {
                    gradient.addColorStop(stop.position, stop.color);
                }
                context.fillStyle = gradient;
            }
            context.fillRect(0, 0, width, height);
            return $canvas.toDataURL("image/png");
        } catch (error) {
            console.warn("Unable to render background thumbnail", error);
            return null;
        }
    },

    getSelectedBackground() {
        return this.backgroundEditing.selectedId
            ? this.world.getBackgroundDefinition(
                this.backgroundEditing.selectedId
            )
            : null;
    },

    selectBackground(id) {
        this.backgroundEditing.selectedId =
            this.world.getBackgroundDefinition(id) ? id : null;
        this.updateBackgroundList();
        this.updateBackgroundEditor();
    },

    updateBackgroundList() {
        const elements = this.getBackgroundElements();
        if (! elements.$list || ! elements.$search) {
            return;
        }

        const query = elements.$search.value.trim().toLowerCase();
        const allBackgrounds = this.world.getBackgroundDefinitions();
        const backgrounds = allBackgrounds
            .filter(background => {
                if (! query) {
                    return true;
                }

                return [
                    background.id,
                    background.name,
                    background.sourcePath,
                ].some(value =>
                    String(value ?? "").toLowerCase().includes(query)
                );
            })
            .sort((first, second) =>
                String(first.name).localeCompare(String(second.name))
            );

        elements.$list.replaceChildren();
        for (const background of backgrounds) {
            const $option = document.createElement("option");
            $option.value = background.id;
            $option.textContent = `${background.name} (${background.id})`;
            $option.selected =
                background.id === this.backgroundEditing.selectedId;
            elements.$list.appendChild($option);
        }

        if (
            this.backgroundEditing.selectedId &&
            ! allBackgrounds.some(background =>
                background.id === this.backgroundEditing.selectedId
            )
        ) {
            this.backgroundEditing.selectedId = null;
            this.updateBackgroundEditor();
        }

        elements.$delete.disabled =
            this.backgroundEditing.busy || ! this.getSelectedBackground();
        this.updateCollectionEmptyStates?.();
    },

    updateBackgroundEditor() {
        this.stopBackgroundPreviewAnimation();
        const $editor = document.getElementById("backgroundEditor");
        if (! $editor) {
            return;
        }

        const background = this.getSelectedBackground();
        if (! background) {
            const $message = document.createElement("p");
            $message.textContent =
                this.world.getBackgroundDefinitions().length > 0
                    ? "Select a background to edit"
                    : "Import an image or create a procedural background.";
            $editor.replaceChildren($message);
            $editor.append(this.createImagePoolCreationPanel(
                "Background", imageId =>
                    this.createBackgroundFromSharedImage(imageId)
            ));
            return;
        }

        const $heading = document.createElement("h2");
        $heading.textContent = background.name;

        const $identity = document.createElement("fieldset");
        const $identityLegend = document.createElement("legend");
        $identityLegend.textContent = "Identity";
        const $identityControls = document.createElement("div");
        $identityControls.classList.add("texture-identity-controls");

        const $id = document.createElement("input");
        $id.type = "text";
        $id.value = background.id;
        $id.required = true;
        $id.pattern = "\\S+";
        $id.title = "IDs must be unique and cannot contain spaces.";
        $id.autocomplete = "off";
        $id.addEventListener("input", event => {
            event.currentTarget.setCustomValidity("");
        });
        $id.addEventListener("change", event => {
            const newId = event.currentTarget.value;
            const validationMessage = this.getBackgroundIdValidationMessage(
                newId,
                background.id
            );

            if (validationMessage) {
                event.currentTarget.setCustomValidity(validationMessage);
                event.currentTarget.reportValidity();
                this.setBackgroundStatus(validationMessage);
                return;
            }

            if (! this.renameBackground(background.id, newId)) {
                const message = "Could not rename the background ID.";
                event.currentTarget.setCustomValidity(message);
                event.currentTarget.reportValidity();
                this.setBackgroundStatus(message);
            }
        });

        const $name = document.createElement("input");
        $name.type = "text";
        $name.value = background.name;
        $name.required = true;
        $name.autocomplete = "off";
        $name.addEventListener("change", event => {
            const name = event.currentTarget.value.trim();
            if (! name) {
                event.currentTarget.value = background.name;
                return;
            }

            this.saveBackgroundChange(background.id, nextBackground => {
                nextBackground.name = name;
            });
        });

        $identityControls.append(
            this.createDefinitionControl("ID", $id),
            this.createDefinitionControl("Name", $name)
        );
        $identity.append($identityLegend, $identityControls);

        const $appearance = document.createElement("fieldset");
        $appearance.classList.add("background-appearance");
        const $appearanceLegend = document.createElement("legend");
        $appearanceLegend.textContent = "Appearance";
        $appearance.appendChild($appearanceLegend);

        const isImage = (background.type ?? "image") === "image";
        if (! isImage) {
            const $type = document.createElement("select");
            $type.classList.add("background-type-select");
            for (const [value, label] of [
                ["solid", "Solid Color"],
                ["linear", "Linear Gradient"],
                ["radial", "Radial Gradient"],
            ]) {
                const $option = document.createElement("option");
                $option.value = value;
                $option.textContent = label;
                $type.appendChild($option);
            }
            $type.value = background.type;
            $type.addEventListener("change", event => {
                const nextType = event.currentTarget.value;
                this.saveBackgroundChange(background.id, next => {
                    next.type = nextType;
                    next.projection = "fixed";
                    next.color ??= "#24243c";
                    next.angle ??= 0;
                    next.centerX ??= 0.5;
                    next.centerY ??= 0.5;
                    next.radius ??= 0.75;
                    next.stops ??= [
                        { position: 0, color: "#18254a" },
                        { position: 1, color: "#b57779" },
                    ];
                }, { refreshEditor: true });
            });
            $appearance.appendChild(this.createDefinitionControl(
                "Type", $type
            ));
        }

        const $quantize = document.createElement("input");
        $quantize.type = "checkbox";
        $quantize.checked = background.quantize ?? ! isImage;
        $quantize.title = "Use the map's Render Pixel Size for this background";
        $quantize.addEventListener("change", event => {
            this.saveBackgroundChange(background.id, next => {
                next.quantize = event.currentTarget.checked;
            });
        });
        $appearance.appendChild(this.createDefinitionControl(
            "Quantize", $quantize
        ));

        if (isImage) {
            const $projection = document.createElement("select");
            $projection.classList.add("background-projection-select");
            for (const [value, label] of [
                ["panorama", "Panorama (rotates with camera)"],
                ["fixed", "Fixed (one screen wide)"],
            ]) {
                const $option = document.createElement("option");
                $option.value = value;
                $option.textContent = label;
                $projection.appendChild($option);
            }
            $projection.value = background.projection ?? "panorama";
            $projection.addEventListener("change", event => {
                this.saveBackgroundChange(background.id, next => {
                    next.projection = event.currentTarget.value;
                }, { refreshEditor: true });
            });
            $appearance.appendChild(this.createDefinitionControl(
                "Projection", $projection
            ));
        } else {
            const addNumber = (label, key, min, max, step, scale = 1) => {
                const $field = document.createElement("input");
                $field.type = "number";
                $field.min = min;
                $field.max = max;
                $field.step = step;
                $field.value = background[key] * scale;
                $field.addEventListener("change", event => {
                    const value = event.currentTarget.valueAsNumber;
                    if (! Number.isFinite(value) || value < min ||
                        value > max) {
                        event.currentTarget.value = background[key] * scale;
                        return;
                    }
                    this.saveBackgroundChange(background.id, next => {
                        next[key] = value / scale;
                    });
                });
                $appearance.appendChild(this.createDefinitionControl(
                    label, $field
                ));
            };
            if (background.type === "solid") {
                const $colorRow = document.createElement("div");
                $colorRow.className = "background-color-pair";
                const $color = document.createElement("input");
                $color.type = "color";
                $color.value = background.color;
                const $hex = document.createElement("input");
                $hex.type = "text";
                $hex.value = background.color;
                $hex.maxLength = 7;
                $hex.setAttribute("aria-label", "Background hex color");
                const commitColor = () => {
                    $hex.value = $color.value;
                    this.saveBackgroundChange(background.id, next => {
                        next.color = $color.value;
                    });
                };
                $color.addEventListener("change", commitColor);
                $hex.addEventListener("change", () => {
                    const text = $hex.value.trim();
                    const expanded = /^#[0-9a-fA-F]{3}$/.test(text)
                        ? `#${[...text.slice(1)].map(c => c + c).join("")}`
                        : text;
                    if (! /^#[0-9a-fA-F]{6}$/.test(expanded)) {
                        $hex.value = background.color;
                        return;
                    }
                    $color.value = expanded;
                    commitColor();
                });
                $colorRow.append($color, $hex);
                $appearance.appendChild(this.createDefinitionControl(
                    "Color", $colorRow
                ));
            } else {
                if (background.type === "linear") {
                    addNumber("Angle (°)", "angle", 0, 360, 1);
                } else {
                    addNumber("Center X (%)", "centerX", 0, 100, 1, 100);
                    addNumber("Center Y (%)", "centerY", 0, 100, 1, 100);
                    addNumber("Radius (%)", "radius", 1, 200, 1, 100);
                }
                const $stops = document.createElement("div");
                $stops.className = "background-gradient-stops";
                const orderedStops = background.stops.map((stop, index) => ({
                    ...stop,
                    originalIndex: index,
                })).sort((first, second) =>
                    first.position - second.position
                );
                orderedStops.forEach((stop, index) => {
                    const $row = document.createElement("div");
                    $row.className = "background-gradient-stop";
                    $row.dataset.stopIndex = index;

                    const moveStop = destinationIndex => {
                        const nextStops = this.reorderBackgroundStops(
                            background.stops, index, destinationIndex
                        );
                        if (! nextStops || index === destinationIndex) {
                            return;
                        }
                        this.saveBackgroundChange(background.id, next => {
                            next.stops = nextStops;
                        }, { refreshEditor: true });
                    };
                    const $handle = document.createElement("span");
                    $handle.className = "background-stop-handle";
                    $handle.textContent = "⠿";
                    $handle.draggable = true;
                    $handle.tabIndex = 0;
                    $handle.title =
                        "Drag to reorder, or use Up/Down arrow keys";
                    $handle.setAttribute("role", "button");
                    $handle.setAttribute("aria-label",
                        `Reorder color stop ${index + 1}`);
                    $handle.setAttribute("aria-keyshortcuts",
                        "ArrowUp ArrowDown");
                    $handle.addEventListener("dragstart", event => {
                        this.backgroundEditing.draggedStopIndex = index;
                        if (event.dataTransfer) {
                            event.dataTransfer.effectAllowed = "move";
                            event.dataTransfer.setData("text/plain",
                                String(index));
                        }
                    });
                    $handle.addEventListener("dragend", () => {
                        this.backgroundEditing.draggedStopIndex = null;
                    });
                    $handle.addEventListener("keydown", event => {
                        const offset = event.key === "ArrowUp" ? -1 :
                            event.key === "ArrowDown" ? 1 : 0;
                        if (! offset) {
                            return;
                        }
                        event.preventDefault();
                        moveStop(Math.max(0, Math.min(
                            orderedStops.length - 1, index + offset
                        )));
                    });
                    $row.addEventListener("dragover", event => {
                        if (Number.isInteger(
                            this.backgroundEditing.draggedStopIndex
                        )) {
                            event.preventDefault();
                            $row.classList.add("background-stop-drop-target");
                        }
                    });
                    $row.addEventListener("dragleave", () => {
                        $row.classList.remove("background-stop-drop-target");
                    });
                    $row.addEventListener("drop", event => {
                        event.preventDefault();
                        $row.classList.remove("background-stop-drop-target");
                        const fromIndex =
                            this.backgroundEditing.draggedStopIndex;
                        this.backgroundEditing.draggedStopIndex = null;
                        if (Number.isInteger(fromIndex)) {
                            const moved = this.reorderBackgroundStops(
                                background.stops, fromIndex, index
                            );
                            if (moved && fromIndex !== index) {
                                this.saveBackgroundChange(background.id,
                                    next => {
                                        next.stops = moved;
                                    }, { refreshEditor: true });
                            }
                        }
                    });
                    const $position = document.createElement("input");
                    $position.type = "number";
                    $position.min = 0;
                    $position.max = 100;
                    $position.step = 0.01;
                    $position.value = this.getBackgroundStopPercent(
                        stop.position
                    );
                    $position.title = "Stop position (%)";
                    $position.setAttribute("aria-label", "Stop position (%)");
                    const $color = document.createElement("input");
                    $color.type = "color";
                    $color.value = stop.color;
                    $color.title = "Stop color";
                    const $hex = document.createElement("input");
                    $hex.type = "text";
                    $hex.value = stop.color;
                    $hex.maxLength = 7;
                    $hex.setAttribute("aria-label", "Stop hex color");
                    const commit = (refreshEditor = false) => {
                        const percent = Number($position.value);
                        if ($position.value.trim() === "" ||
                            ! Number.isFinite(percent)) {
                            $position.value = this.getBackgroundStopPercent(
                                stop.position
                            );
                            return;
                        }
                        const position = this.normalizeBackgroundStopPosition(
                            percent / 100
                        );
                        $position.value = this.getBackgroundStopPercent(position);
                        this.saveBackgroundChange(background.id, next => {
                            next.stops[stop.originalIndex] = {
                                position,
                                color: $color.value,
                            };
                            if (refreshEditor) {
                                next.stops.sort((first, second) =>
                                    first.position - second.position
                                );
                            }
                        }, { refreshEditor });
                    };
                    $position.addEventListener("change", () => commit(true));
                    $color.addEventListener("change", () => {
                        $hex.value = $color.value;
                        commit();
                    });
                    $hex.addEventListener("change", () => {
                        const text = $hex.value.trim();
                        const expanded = /^#[0-9a-fA-F]{3}$/.test(text)
                            ? `#${[...text.slice(1)].map(c => c + c)
                                .join("")}` : text;
                        if (! /^#[0-9a-fA-F]{6}$/.test(expanded)) {
                            $hex.value = stop.color;
                            return;
                        }
                        $color.value = expanded;
                        $hex.value = expanded;
                        commit();
                    });
                    const $remove = document.createElement("button");
                    $remove.type = "button";
                    $remove.textContent = "×";
                    $remove.className =
                        "background-stop-remove editor-colored-glyph-button";
                    $remove.disabled = background.stops.length <= 2;
                    $remove.title = $remove.disabled
                        ? "A gradient requires at least two color stops"
                        : "Remove color stop";
                    $remove.addEventListener("click", () => {
                        this.saveBackgroundChange(background.id, next => {
                            next.stops.splice(stop.originalIndex, 1);
                        }, { refreshEditor: true });
                    });
                    $row.append($handle, $position, $color, $hex, $remove);
                    $stops.appendChild($row);
                });
                const $actions = document.createElement("div");
                $actions.className = "background-stop-actions";
                const $add = document.createElement("button");
                $add.type = "button";
                $add.textContent = "+ Add Stop";
                $add.disabled = background.stops.length >= 16;
                $add.addEventListener("click", () => {
                    const stop = this.createIntermediateBackgroundStop(
                        background.stops
                    );
                    if (! stop) {
                        this.setBackgroundStatus(
                            "There is no space between the color stops."
                        );
                        return;
                    }
                    this.saveBackgroundChange(background.id, next => {
                        next.stops.push(stop);
                        next.stops.sort((first, second) =>
                            first.position - second.position
                        );
                    }, { refreshEditor: true });
                });
                const $reverse = document.createElement("button");
                $reverse.type = "button";
                $reverse.textContent = "⇄ Reverse Stops";
                $reverse.title = "Reverse gradient colors and positions";
                $reverse.addEventListener("click", () => {
                    this.saveBackgroundChange(background.id, next => {
                        next.stops = this.reverseBackgroundStops(next.stops);
                    }, { refreshEditor: true });
                });
                $actions.append($add, $reverse);
                $stops.appendChild($actions);
                $appearance.appendChild(this.createDefinitionControl(
                    "Color Stops", $stops
                ));
            }
        }

        const $imageFieldset = document.createElement("fieldset");
        const $imageLegend = document.createElement("legend");
        $imageLegend.textContent = isImage ? "Image" : "Preview";
        const $imageLayout = document.createElement("div");
        $imageLayout.classList.add("background-image-layout");
        const $imageControls = document.createElement("div");
        $imageControls.classList.add("texture-image-controls");

        const $source = document.createElement("input");
        $source.type = "text";
        $source.value =
            background.sourcePath ?? background.sourceName ?? "Embedded";
        $source.readOnly = true;

        const $dimensions = document.createElement("output");
        $dimensions.value =
            `${background.width} × ${background.height} px`;
        $dimensions.textContent = $dimensions.value;

        const $size = document.createElement("output");
        $size.value = this.formatTextureByteSize(background.byteSize);
        $size.textContent = $size.value;

        const $refresh = document.createElement("button");
        $refresh.type = "button";
        $refresh.textContent = "🗘";
        $refresh.title =
            this.backgroundEditing.sourceHandles.has(background.id)
                ? "Reload background from its original file"
                : "Choose the externally updated image file";
        $refresh.setAttribute("aria-label", $refresh.title);
        $refresh.addEventListener("click", () => {
            this.refreshBackground(background.id);
        });

        const $replace = document.createElement("button");
        $replace.type = "button";
        $replace.textContent = "Replace Image...";
        $replace.addEventListener("click", () => {
            this.chooseBackgroundReplacement(background.id);
        });

        const $actions = document.createElement("div");
        $actions.classList.add("texture-source-actions");
        $actions.append($refresh, $replace);

        if (isImage) {
            $imageControls.append(this.createDefinitionControl(
                "Shared Image", this.createSharedImagePicker({
                    selectedId: background.imageId,
                    commitOnChange: true,
                    onChange: imageId => this.saveBackgroundChange(
                        background.id, next => { next.imageId = imageId; },
                        { refreshEditor: true }
                    ),
                }), { controlGroup: true }
            ));
        }

        if (isImage) {
        $imageControls.append(
            this.createDefinitionControl("Source", $source),
            this.createDefinitionControl("Dimensions", $dimensions),
            this.createDefinitionControl("File Size", $size),
            this.createDefinitionControl("Image", $actions,
                { controlGroup: true })
        );

        }

        const $preview = document.createElement("figure");
        $preview.classList.add("texture-preview", "background-preview");
        const $stage = document.createElement("div");
        $stage.classList.add("texture-preview-stage");
        const frameHeight = isImage && background.height > 0
            ? background.height / (background.frameCount ?? 1)
            : 270;
        const frameWidth = isImage && background.width > 0
            ? background.width : 480;
        $stage.style.aspectRatio = `${frameWidth} / ${frameHeight}`;
        const $image = document.createElement("img");
        const previewSrc = isImage ? background.src :
            this.getProceduralBackgroundPreviewSrc(background, 480, 270);
        if (previewSrc) {
            $image.src = previewSrc;
            $image.alt = `${background.name} background preview`;
            $stage.appendChild($image);
        } else {
            const $procedural = document.createElement("div");
            $procedural.className = "background-procedural-preview";
            $procedural.style.background =
                this.getBackgroundCssPreview(background);
            $stage.appendChild($procedural);
        }
        const $caption = document.createElement("figcaption");
        $caption.textContent = isImage &&
            background.projection !== "fixed"
            ? "North | East | South | West"
            : "Fixed viewport background";
        $preview.append($stage, $caption);

        $imageLayout.append($preview, $imageControls);
        $imageFieldset.append($imageLegend, $imageLayout);

        const $animation = document.createElement("fieldset");
        const $animationLegend = document.createElement("legend");
        $animationLegend.textContent = "Animation";
        const $frameCount = document.createElement("input");
        $frameCount.type = "number";
        $frameCount.min = 1;
        $frameCount.step = 1;
        $frameCount.value = background.frameCount ?? 1;
        $frameCount.addEventListener("change", event => {
            const value = event.currentTarget.valueAsNumber;
            const valid = Number.isInteger(value) && value > 0 &&
                background.height % value === 0;
            if (! valid) {
                const message =
                    `Frame Count must divide the ${background.height}px ` +
                    "image height evenly.";
                event.currentTarget.setCustomValidity(message);
                event.currentTarget.reportValidity();
                event.currentTarget.value = background.frameCount ?? 1;
                this.setBackgroundStatus(message);
                return;
            }
            event.currentTarget.setCustomValidity("");
            this.saveBackgroundChange(background.id, next => {
                next.frameCount = value;
            }, { refreshEditor: true });
        });

        const $frameDelay = document.createElement("input");
        $frameDelay.type = "number";
        $frameDelay.min = 1;
        $frameDelay.step = 1;
        $frameDelay.value = background.frameDelayMs ?? 100;
        $frameDelay.disabled = (background.frameCount ?? 1) === 1;
        $frameDelay.addEventListener("change", event => {
            const value = event.currentTarget.valueAsNumber;
            if (! Number.isFinite(value) || value <= 0) {
                event.currentTarget.value = background.frameDelayMs ?? 100;
                event.currentTarget.reportValidity();
                return;
            }
            this.saveBackgroundChange(background.id, next => {
                next.frameDelayMs = value;
            });
        });
        $animation.append(
            $animationLegend,
            this.createDefinitionControl("Frame Count", $frameCount),
            this.createDefinitionControl("Frame Delay (ms)", $frameDelay)
        );

        const $columns = document.createElement("div");
        $columns.className = "background-editor-columns";
        const $details = document.createElement("div");
        $details.className = "background-editor-details";
        $details.append($identity, $appearance);
        $columns.append($details, $imageFieldset);
        $editor.replaceChildren($heading, $columns);
        $editor.append(this.createImagePoolCreationPanel(
            "Background", imageId =>
                this.createBackgroundFromSharedImage(imageId)
        ));
        if (isImage) {
            $editor.appendChild($animation);
        }
        const references = this.world.maps
            .filter(gameMap => gameMap.backgroundId === background.id)
            .map(gameMap => ({ mapId: gameMap.id, label: gameMap.name }));
        const $usage = this.createEditorUsagePanel?.(references);
        if ($usage) {
            $editor.appendChild($usage);
        }
        if (isImage) {
            this.startBackgroundPreviewAnimation($stage, background);
        }
    },

    stopBackgroundPreviewAnimation() {
        if (this.backgroundEditing.previewAnimationFrameId !== null) {
            cancelAnimationFrame(
                this.backgroundEditing.previewAnimationFrameId
            );
            this.backgroundEditing.previewAnimationFrameId = null;
        }
    },

    startBackgroundPreviewAnimation($stage, background) {
        const frameCount = background.frameCount ?? 1;
        if (frameCount <= 1) return;
        const $sourceImage = $stage.querySelector("img");
        if (! $sourceImage) return;
        const $canvas = document.createElement("canvas");
        $canvas.className = $sourceImage.className;
        $canvas.setAttribute("aria-label", $sourceImage.alt);
        const startedAt = performance.now();
        const draw = timeMs => {
            if (! $stage.isConnected) return;
            if ($sourceImage.complete && $sourceImage.naturalWidth > 0) {
                const frameHeight = $sourceImage.naturalHeight / frameCount;
                $canvas.width = $sourceImage.naturalWidth;
                $canvas.height = frameHeight;
                const frame = Math.floor(
                    (timeMs - startedAt) / background.frameDelayMs
                ) % frameCount;
                $canvas.getContext("2d").drawImage(
                    $sourceImage,
                    0, frame * frameHeight,
                    $sourceImage.naturalWidth, frameHeight,
                    0, 0, $canvas.width, $canvas.height
                );
                $sourceImage.hidden = true;
                if (! $canvas.isConnected) $stage.appendChild($canvas);
            }
            this.backgroundEditing.previewAnimationFrameId =
                requestAnimationFrame(draw);
        };
        this.backgroundEditing.previewAnimationFrameId =
            requestAnimationFrame(draw);
    },

    getBackgroundIdValidationMessage(backgroundId, currentId = null) {
        if (typeof backgroundId !== "string" || backgroundId === "") {
            return "Background ID is required.";
        }

        if (/\s/.test(backgroundId)) {
            return "Background IDs cannot contain spaces or other whitespace.";
        }

        const idChanged = backgroundId !== currentId;
        const idAlreadyExists =
            this.world.getBackgroundDefinition(backgroundId) ||
            this.getBuiltInBackgroundDefinition(backgroundId);

        if (idChanged && idAlreadyExists) {
            return `Background ID \"${backgroundId}\" already exists.`;
        }

        return "";
    },

    renameBackground(backgroundId, newId) {
        if (
            this.getBackgroundIdValidationMessage(newId, backgroundId) ||
            ! this.world.renameBackgroundDefinition(backgroundId, newId)
        ) {
            return false;
        }

        if (backgroundId === newId) {
            return true;
        }

        if (this.backgroundEditing.sourceHandles.has(backgroundId)) {
            const handle =
                this.backgroundEditing.sourceHandles.get(backgroundId);
            this.backgroundEditing.sourceHandles.set(newId, handle);
            this.backgroundEditing.sourceHandles.delete(backgroundId);
        }

        if (this.backgroundEditing.pendingRefreshId === backgroundId) {
            this.backgroundEditing.pendingRefreshId = newId;
        }

        this.backgroundEditing.selectedId = newId;
        this.backgroundRepositoryChanged();
        this.setBackgroundStatus(`Renamed background ID to ${newId}.`);
        return true;
    },

    saveBackgroundChange(backgroundId, change, options = {}) {
        const sourceBackground =
            this.world.getBackgroundDefinition(backgroundId);
        if (! sourceBackground) {
            return false;
        }

        const background = structuredClone(sourceBackground);
        change(background);

        if (! this.world.setBackgroundDefinition(background)) {
            return false;
        }

        this.backgroundRepositoryChanged({
            refreshEditor: options.refreshEditor === true,
        });
        return true;
    },

    async refreshBackground(backgroundId) {
        const handle = this.backgroundEditing.sourceHandles.get(backgroundId);
        if (! handle) {
            await this.chooseBackgroundReplacement(backgroundId);
            return;
        }

        try {
            const file = await handle.getFile();
            const sourceBackground =
                this.world.getBackgroundDefinition(backgroundId);
            await this.importBackgroundRecords([{
                file,
                handle,
                relativePath: sourceBackground?.sourcePath ?? handle.name,
            }], { targetId: backgroundId });
        } catch (error) {
            console.error("Could not refresh background", error);
            this.setBackgroundStatus("Could not reload the background source.");
        }
    },

    async chooseBackgroundReplacement(backgroundId) {
        if (this.backgroundEditing.busy) {
            return;
        }

        if (typeof window.showOpenFilePicker !== "function") {
            this.backgroundEditing.pendingRefreshId = backgroundId;
            document.getElementById("backgroundRefreshInput")?.click();
            return;
        }

        try {
            const [ handle ] = await window.showOpenFilePicker({
                multiple: false,
                types: [{
                    description: "Panoramic background image",
                    accept: {
                        "image/*": [
                            ".avif", ".bmp", ".gif", ".jpg", ".jpeg",
                            ".png", ".svg", ".webp",
                        ],
                    },
                }],
            });
            const file = await handle.getFile();
            await this.importBackgroundRecords(
                [{ file, handle, relativePath: file.name }],
                { targetId: backgroundId }
            );
        } catch (error) {
            if (error?.name !== "AbortError") {
                console.error("Could not replace background image", error);
                this.setBackgroundStatus(
                    "Could not replace the background image."
                );
            }
        }
    },

    countBackgroundReferences(backgroundId) {
        return this.world.maps.filter(gameMap =>
            gameMap.backgroundId === backgroundId
        ).length;
    },

    deleteSelectedBackground() {
        const background = this.getSelectedBackground();
        if (! background) {
            return false;
        }

        const referenceCount = this.countBackgroundReferences(background.id);
        if (referenceCount > 0) {
            window.alert(
                `Cannot delete ${background.name} because it is used by ` +
                `${referenceCount} map${referenceCount === 1 ? "" : "s"}.`
            );
            return false;
        }

        if (! window.confirm(`Delete background ${background.name}?`)) {
            return false;
        }

        const backgrounds = this.world.getBackgroundDefinitions()
            .sort((first, second) =>
                String(first.name).localeCompare(String(second.name))
            );
        const index = backgrounds.findIndex(entry =>
            entry.id === background.id
        );

        if (! this.world.removeBackgroundDefinition(background.id)) {
            return false;
        }

        this.backgroundEditing.sourceHandles.delete(background.id);
        const remaining = this.world.getBackgroundDefinitions()
            .sort((first, second) =>
                String(first.name).localeCompare(String(second.name))
            );
        this.backgroundEditing.selectedId =
            remaining[Math.min(index, remaining.length - 1)]?.id ?? null;
        this.backgroundRepositoryChanged();
        this.setBackgroundStatus(`Deleted ${background.name}.`);
        return true;
    },

    captureBackgroundEditorViewState() {
        const $editor = document.getElementById("backgroundEditor");
        if (! $editor) {
            return null;
        }
        const scrollPositions = [];
        let $ancestor = $editor;
        while ($ancestor) {
            if ($ancestor.scrollTop || $ancestor.scrollLeft) {
                scrollPositions.push({
                    element: $ancestor,
                    top: $ancestor.scrollTop,
                    left: $ancestor.scrollLeft,
                });
            }
            $ancestor = $ancestor.parentElement;
        }
        const $active = document.activeElement;
        let focusPath = null;
        let selection = null;
        if ($active && $editor.contains($active)) {
            focusPath = [];
            let $node = $active;
            while ($node !== $editor) {
                const $parent = $node.parentElement;
                if (! $parent) {
                    focusPath = null;
                    break;
                }
                focusPath.unshift(Array.from($parent.children)
                    .indexOf($node));
                $node = $parent;
            }
            if (typeof $active.selectionStart === "number") {
                selection = [$active.selectionStart, $active.selectionEnd];
            }
        }
        return { scrollPositions, focusPath, selection };
    },

    restoreBackgroundEditorViewState(state) {
        if (! state) {
            return;
        }
        let $node = document.getElementById("backgroundEditor");
        if (state.focusPath && $node) {
            for (const index of state.focusPath) {
                $node = $node?.children[index];
            }
            if ($node && typeof $node.focus === "function") {
                $node.focus({ preventScroll: true });
                if (state.selection &&
                    typeof $node.setSelectionRange === "function") {
                    $node.setSelectionRange(...state.selection);
                }
            }
        }
        for (const position of state.scrollPositions) {
            position.element.scrollTop = position.top;
            position.element.scrollLeft = position.left;
        }
    },

    updateBackgroundLivePreview() {
        const background = this.getSelectedBackground();
        const $editor = document.getElementById("backgroundEditor");
        if (! background || ! $editor) {
            return;
        }
        const $heading = $editor.querySelector("h2");
        if ($heading) {
            $heading.textContent = background.name;
        }
        if (["solid", "linear", "radial"].includes(background.type)) {
            const $image = $editor.querySelector(
                ".background-preview .texture-preview-stage img"
            );
            if ($image) {
                const src = this.getProceduralBackgroundPreviewSrc(
                    background, 480, 270
                );
                if (src) {
                    $image.src = src;
                }
                $image.alt = `${background.name} background preview`;
            }
        }
    },

    backgroundRepositoryChanged(options = {}) {
        const { refreshEditor = true } = options;
        const state = refreshEditor
            ? this.captureBackgroundEditorViewState?.() : null;
        this.updateBackgroundList();
        if (refreshEditor) {
            this.updateBackgroundEditor();
            this.restoreBackgroundEditorViewState?.(state);
        } else {
            this.updateBackgroundLivePreview?.();
        }
        this.updateMapBackgroundControl();
        this.queueTestPreviewWorldUpdate();
    },

    getBuiltInBackgroundDefinition(backgroundId) {
        if (backgroundId === EDITOR_LEGACY_BACKGROUND.id) {
            return EDITOR_LEGACY_BACKGROUND;
        }
        if (backgroundId === "darkness") {
            return { ...EDITOR_LEGACY_BACKGROUND, id: "darkness",
                name: "Darkness (fallback)" };
        }
        return null;
    },

    appendMapBackgroundOption($select, background, suffix = "") {
        const $option = document.createElement("option");
        $option.value = background.id;
        $option.textContent = `${background.name}${suffix}`;
        $select.appendChild($option);
    },

    updateMapBackgroundControl() {
        const $select = document.getElementById("mapBackground");
        if (! $select) {
            return;
        }

        const gameMap = this.getCurrentMap();
        const $height = document.getElementById("mapCeilingHeight");
        if ($height) {
            $height.min = GameMap.minimumCeilingHeight;
            $height.max = GameMap.maximumCeilingHeight;
            $height.value = gameMap?.ceilingHeight ??
                GameMap.defaultCeilingHeight;
            $height.disabled = ! gameMap;
        }
        const $pixelSize = document.getElementById("mapRenderPixelSize");
        if ($pixelSize) {
            $pixelSize.min = GameMap.minimumRenderPixelSize;
            $pixelSize.max = GameMap.maximumRenderPixelSize;
            $pixelSize.value = gameMap?.renderPixelSize ??
                GameMap.defaultRenderPixelSize;
            $pixelSize.disabled = ! gameMap;
        }
        $select.replaceChildren();

        if (! gameMap) {
            const $option = document.createElement("option");
            $option.value = "";
            $option.textContent = "No map selected";
            $select.appendChild($option);
            $select.disabled = true;
            this.updateMapBackgroundPreview();
            return;
        }

        $select.disabled = false;

        const backgrounds = this.getMapBackgroundChoices()
            .sort((first, second) =>
                String(first.name).localeCompare(String(second.name))
            );
        for (const background of backgrounds) {
            this.appendMapBackgroundOption(
                $select,
                background,
                ` (${background.id})`
            );
        }

        const backgroundExists = backgrounds.some(background =>
            background.id === gameMap.backgroundId
        );

        if (! backgroundExists) {
            const $missing = document.createElement("option");
            $missing.value = gameMap.backgroundId;
            $missing.textContent =
                `Missing background (${gameMap.backgroundId})`;
            $select.appendChild($missing);
        }

        $select.value = gameMap.backgroundId;
        this.updateMapBackgroundPreview();
    },

    getMapBackgroundChoices() {
        const backgrounds = this.world.getBackgroundDefinitions().sort(
            (first, second) => String(first.name).localeCompare(
                String(second.name)
            )
        );
        const currentId = this.getCurrentMap()?.backgroundId;
        if (currentId && ! backgrounds.some(item => item.id === currentId)) {
            const fallback = this.getBuiltInBackgroundDefinition(currentId);
            if (fallback) {
                return [fallback, ...backgrounds];
            }
        }
        return backgrounds;
    },

    updateMapBackgroundPreview() {
        const $button = document.getElementById("mapBackgroundPreview");
        const $image = document.getElementById("mapBackgroundPreviewImage");
        const $empty = document.getElementById("mapBackgroundPreviewEmpty");
        if (! $button || ! $image || ! $empty) {
            return;
        }
        const gameMap = this.getCurrentMap();
        const background = gameMap && this.getMapBackgroundChoices()
            .find(choice => choice.id === gameMap.backgroundId);
        $button.disabled = ! gameMap;
        const proceduralStyle = this.getBackgroundCssPreview(background);
        const previewSrc = background?.src ||
            this.getProceduralBackgroundPreviewSrc(background, 400, 100);
        if ($button.style) {
            $button.style.background = proceduralStyle || "";
        }
        $image.hidden = ! previewSrc;
        $empty.hidden = Boolean(previewSrc || proceduralStyle);
        if (previewSrc) {
            $image.src = previewSrc;
            $image.alt = `Preview of ${background.name}`;
        } else {
            $image.removeAttribute("src");
            $empty.textContent = gameMap
                ? "Background unavailable" : "No map selected";
        }
        $button.title = background
            ? `Choose background (currently ${background.name})`
            : "Choose a background";
    },

    openMapBackgroundPicker() {
        const gameMap = this.getCurrentMap();
        const $dialog = document.getElementById("mapBackgroundPicker");
        const $list = document.getElementById("mapBackgroundPickerList");
        const $select = document.getElementById("mapBackground");
        if (! gameMap || ! $dialog || ! $list || ! $select) {
            return;
        }
        $list.replaceChildren();
        for (const background of this.getMapBackgroundChoices()) {
            const $choice = document.createElement("button");
            $choice.type = "button";
            $choice.className = "map-background-picker-choice";
            $choice.dataset.backgroundId = background.id;
            $choice.setAttribute("aria-pressed", String(
                background.id === gameMap.backgroundId
            ));
            const $image = document.createElement("img");
            const proceduralStyle = this.getBackgroundCssPreview(background);
            const previewSrc = background.src ||
                this.getProceduralBackgroundPreviewSrc(
                    background, 256, 64
                );
            if (previewSrc) {
                $image.src = previewSrc;
                $image.alt = "";
                $image.loading = "lazy";
                $choice.appendChild($image);
            } else if (proceduralStyle) {
                const $colorPreview = document.createElement("div");
                $colorPreview.className = "map-background-picker-color";
                if ($colorPreview.style) {
                    $colorPreview.style.background = proceduralStyle;
                }
                $choice.appendChild($colorPreview);
            }
            const $name = document.createElement("span");
            $name.textContent = background.name;
            $choice.appendChild($name);
            const chooseBackground = () => {
                $select.value = background.id;
                $select.dispatchEvent(new Event("change", { bubbles: true }));
                for (const $tile of $list.children) {
                    $tile.setAttribute("aria-pressed", String(
                        $tile.dataset.backgroundId === background.id
                    ));
                }
            };
            $choice.addEventListener("click", event => {
                if (event.detail <= 1) {
                    chooseBackground();
                }
            });
            $choice.addEventListener("dblclick", event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey) {
                    return;
                }
                chooseBackground();
                $dialog.close();
            });
            $list.appendChild($choice);
        }
        $dialog.showModal();
    },
});
