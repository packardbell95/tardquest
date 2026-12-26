"use strict";

Object.assign(Editor, {
    mapGeneratorPreview: null,
    mapGeneratorPreviewSignature: null,
    mapGeneratorRefreshTimer: null,
    mapGeneratorTexturePalettes: null,
    mapGeneratorPickerTarget: null,
    mapGeneratorPickerAnchorTextureId: null,

    mapGeneratorSettingDefinitions: Object.freeze([
        { id: "mapGeneratorFloorPercent", option: "floorPercent",
            label: "Floor %", value: 40, min: 10, max: 80,
            algorithms: ["agent-dungeon"] },
        { id: "mapGeneratorCorridorWidth", option: "corridorWidth",
            label: "Corridor Width", value: 1, min: 1, max: 3,
            algorithms: ["labyrinth", "rooms-corridors", "ruins"] },
        { id: "mapGeneratorBraidPercent", option: "braidPercent",
            label: "Braid / Loops %", value: 15, min: 0, max: 100,
            algorithms: ["labyrinth"] },
        { id: "mapGeneratorMinimumBlockSize", option: "minimumBlockSize",
            label: "Minimum Block Size", value: 3, min: 1, max: 20,
            algorithms: ["blocks"] },
        { id: "mapGeneratorMaximumBlockSize", option: "maximumBlockSize",
            label: "Maximum Block Size", value: 8, min: 1, max: 40,
            algorithms: ["blocks"] },
        { id: "mapGeneratorPassageWidth", option: "passageWidth",
            label: "Passage Width", value: 2, min: 1, max: 8,
            algorithms: ["blocks"] },
        { id: "mapGeneratorBlockDensity", option: "blockDensity",
            label: "Block Density %", value: 25, min: 0, max: 70,
            algorithms: ["blocks"] },
        { id: "mapGeneratorMinimumRoomSize", option: "minimumRoomSize",
            label: "Minimum Room Size", value: 3, min: 2, max: 20,
            algorithms: ["rooms-corridors", "ruins"] },
        { id: "mapGeneratorMaximumRoomSize", option: "maximumRoomSize",
            label: "Maximum Room Size", value: 9, min: 2, max: 40,
            algorithms: ["rooms-corridors", "ruins"] },
        { id: "mapGeneratorInitialWallDensity", option: "initialWallDensity",
            label: "Initial Wall Density %", value: 45, min: 0, max: 100,
            algorithms: ["caverns"] },
        { id: "mapGeneratorSmoothingIterations",
            option: "smoothingIterations", label: "Smoothing Iterations",
            value: 4, min: 0, max: 10, algorithms: ["caverns"] },
        { id: "mapGeneratorConnectionWidth", option: "connectionWidth",
            label: "Connection Width", value: 1, min: 1, max: 4,
            algorithms: ["caverns"] },
        { id: "mapGeneratorObstacleDensity", option: "obstacleDensity",
            label: "Obstacle Density %", value: 6, min: 0, max: 60,
            algorithms: ["open-areas"],
            styles: ["open-field", "woodland-clearing", "arena"] },
        { id: "mapGeneratorClusterSize", option: "clusterSize",
            label: "Cluster Size", value: 2, min: 1, max: 6,
            algorithms: ["open-areas"], styles: ["open-field"] },
        { id: "mapGeneratorClearingSize", option: "clearingSize",
            label: "Clearing Size", value: 5, min: 2, max: 20,
            algorithms: ["open-areas"], styles: ["woodland-clearing"] },
        { id: "mapGeneratorPathWidth", option: "pathWidth",
            label: "Path Width", value: 2, min: 1, max: 6,
            algorithms: ["open-areas"], styles: ["woodland-clearing"] },
        { id: "mapGeneratorBuildingDensity", option: "buildingDensity",
            label: "Building Density %", value: 25, min: 0, max: 65,
            algorithms: ["open-areas"], styles: ["town-square"] },
        { id: "mapGeneratorStreetWidth", option: "streetWidth",
            label: "Street Width", value: 2, min: 1, max: 8,
            algorithms: ["open-areas"], styles: ["town-square"] },
        { id: "mapGeneratorPlazaSize", option: "plazaSize",
            label: "Plaza Size", value: 7, min: 3, max: 30,
            algorithms: ["open-areas"], styles: ["town-square"] },
        { id: "mapGeneratorCourtSize", option: "courtSize",
            label: "Court Size %", value: 70, min: 30, max: 95,
            algorithms: ["open-areas"], styles: ["courtyard"] },
        { id: "mapGeneratorPillarSpacing", option: "pillarSpacing",
            label: "Pillar Spacing", value: 5, min: 2, max: 12,
            algorithms: ["open-areas"], styles: ["courtyard", "grand-hall"] },
        { id: "mapGeneratorAisleWidth", option: "aisleWidth",
            label: "Aisle Width", value: 3, min: 1, max: 9,
            algorithms: ["open-areas"], styles: ["grand-hall"] },
        { id: "mapGeneratorSideAlcoves", option: "sideAlcoves",
            label: "Side Alcoves", value: true, type: "checkbox",
            algorithms: ["open-areas"], styles: ["grand-hall"] },
        { id: "mapGeneratorArenaShape", option: "arenaShape",
            label: "Arena Shape", value: "rounded", type: "select",
            choices: { rounded: "Rounded", rectangular: "Rectangular" },
            algorithms: ["open-areas"], styles: ["arena"] },
        { id: "mapGeneratorCenterClearance", option: "centerClearance",
            label: "Center Clearance", value: 5, min: 2, max: 30,
            algorithms: ["open-areas"], styles: ["arena"] },
        { id: "mapGeneratorDeteriorationPercent",
            option: "deteriorationPercent", label: "Deterioration %",
            value: 25, min: 0, max: 100, algorithms: ["ruins"] },
        { id: "mapGeneratorOpeningFrequency", option: "openingFrequency",
            label: "Opening Frequency %", value: 35, min: 0, max: 100,
            algorithms: ["ruins"] },
    ]),

    initializeMapGeneratorControls() {
        const $algorithm = document.getElementById("mapGeneratorAlgorithm");
        const $style = document.getElementById("mapGeneratorStyle");
        const $variant = document.getElementById("mapGeneratorTownVariant");
        const $settings = document.getElementById("mapGeneratorSettings");
        const $dialog = document.getElementById("mapGeneratorDialog");
        const $cancel = document.getElementById("cancelMapGenerator");
        const $apply = document.getElementById("applyGeneratedMap");
        const $newSeed = document.getElementById("newMapGeneratorSeed");
        if (! $algorithm || ! $style || ! $variant || ! $settings ||
            ! $dialog || ! $cancel || ! $apply ||
            ! $newSeed) return;

        $algorithm.replaceChildren(...Object.entries(
            MapLayoutGenerator.registry).map(([id, definition]) =>
            new Option(definition.label, id)));
        $algorithm.value = "empty";
        $style.replaceChildren(...Object.entries(
            MapLayoutGenerator.openAreaStyles).map(([id, definition]) =>
            new Option(definition.label, id)));
        $variant.replaceChildren(...Object.entries(
            MapLayoutGenerator.townVariants).map(([id, label]) =>
            new Option(label, id)));
        for (const definition of this.mapGeneratorSettingDefinitions) {
            const $label = document.createElement("label");
            $label.className = "editor-control-group";
            $label.dataset.mapGeneratorSetting = definition.option;
            const $text = document.createElement("span");
            $text.className = "editor-control-label";
            $text.textContent = definition.label;
            let $input;
            if (definition.type === "select") {
                $input = document.createElement("select");
                $input.append(...Object.entries(definition.choices).map(
                    ([value, label]) => new Option(label, value)));
                $input.value = definition.value;
            } else {
                $input = document.createElement("input");
                $input.type = definition.type ?? "number";
                if ($input.type === "checkbox") $input.checked = definition.value;
                else {
                    $input.value = definition.value;
                    $input.dataset.mapGeneratorDefault = definition.value;
                    $input.min = definition.min;
                    $input.max = definition.max;
                }
            }
            $input.id = definition.id;
            $input.dataset.mapGeneratorOption = definition.option;
            $label.append($text, $input);
            $settings.appendChild($label);
        }

        const geometryChanged = event => {
            if (event.type === "change") {
                this.clampMapGeneratorNumber(event.currentTarget);
            }
            this.updateMapGeneratorSettingsVisibility();
            this.mapGeneratorPreview = null;
            this.mapGeneratorPreviewSignature = null;
            $apply.disabled = true;
            clearTimeout(this.mapGeneratorRefreshTimer);
            const delay = event.type === "input" ? 100 : 0;
            this.mapGeneratorRefreshTimer = setTimeout(() =>
                this.generateMapPreview(), delay);
        };
        for (const $control of document.querySelectorAll(
            "#mapGeneratorAlgorithm, #mapGeneratorStyle, " +
            "#mapGeneratorTownVariant, #mapGeneratorSeed, " +
            "#mapGeneratorWidth, #mapGeneratorHeight, " +
            "[data-map-generator-option]"
        )) {
            $control.addEventListener("change", geometryChanged);
            if ($control.matches("input:not([type=checkbox])")) {
                $control.addEventListener("input", geometryChanged);
            }
        }
        $cancel.addEventListener("click", () => $dialog.close("cancel"));
        $dialog.addEventListener("close", () => {
            clearTimeout(this.mapGeneratorRefreshTimer);
            this.mapGeneratorRefreshTimer = null;
        });
        $apply.addEventListener("click", () => {
            if (this.applyGeneratedMapPreview()) {
                $dialog.close("created");
            }
        });
        $newSeed.addEventListener("click", () => {
            document.getElementById("mapGeneratorSeed").value =
                this.createMapGeneratorSeed();
            this.generateMapPreview();
        });
        this.initializeMapGeneratorTexturePicker();
        document.getElementById("mapGeneratorSeed").value =
            this.createMapGeneratorSeed();
        this.resetMapGeneratorTexturePalettes();
        this.updateMapGeneratorSettingsVisibility();
        this.updateMapGeneratorControls();
        this.generateMapPreview();
    },

    openMapGeneratorDialog() {
        const dialog = document.getElementById("mapGeneratorDialog");
        if (! dialog || dialog.open) {
            return;
        }
        const algorithm = document.getElementById("mapGeneratorAlgorithm");
        algorithm.value = "empty";
        document.getElementById("mapGeneratorName").value = "";
        document.getElementById("mapGeneratorSeed").value =
            this.createMapGeneratorSeed();
        this.resetMapGeneratorTexturePalettes();
        this.updateMapGeneratorSettingsVisibility();
        dialog.showModal();
        this.generateMapPreview();
        document.getElementById("mapGeneratorName")?.focus();
    },

    updateMapGeneratorSettingsVisibility() {
        const algorithm = document.getElementById("mapGeneratorAlgorithm")?.value;
        const style = document.getElementById("mapGeneratorStyle")?.value;
        const open = algorithm === "open-areas";
        // Even an empty layout needs a seed to reproduce its textures.
        document.getElementById("mapGeneratorSeedControl").hidden = false;
        document.getElementById("mapGeneratorStyleControl").hidden = ! open;
        document.getElementById("mapGeneratorTownVariantControl").hidden =
            ! open || style !== "town-square";
        for (const definition of this.mapGeneratorSettingDefinitions) {
            const visible = definition.algorithms.includes(algorithm) &&
                (! definition.styles || definition.styles.includes(style));
            const $setting = document.getElementById(definition.id)?.closest(
                "[data-map-generator-setting]");
            if ($setting) $setting.hidden = ! visible;
        }
        const selected = MapLayoutGenerator.registry[algorithm];
        const description = open
            ? MapLayoutGenerator.openAreaStyles[style]?.description
            : selected?.description;
        document.getElementById("mapGeneratorDescription").textContent =
            description ?? "";
    },

    createMapGeneratorSeed() {
        if (globalThis.crypto?.getRandomValues) {
            const values = new Uint32Array(2);
            globalThis.crypto.getRandomValues(values);
            return Array.from(values, value =>
                value.toString(16).padStart(8, "0")).join("");
        }
        return `${Date.now()}_${Math.floor(Math.random() * 1000000)}`;
    },

    clampMapGeneratorNumber($input, commit = true) {
        if (! $input || $input.type !== "number") {
            return null;
        }
        const minimum = $input.min === "" ? -Infinity : Number($input.min);
        const maximum = $input.max === "" ? Infinity : Number($input.max);
        const fallback = Number($input.dataset.mapGeneratorDefault ??
            $input.defaultValue ?? minimum);
        const parsed = $input.value.trim() === "" ? NaN : Number($input.value);
        const value = Number.isFinite(parsed) ? parsed : fallback;
        const bounded = Math.max(minimum, Math.min(maximum,
            Number.isFinite(value) ? Math.round(value) : minimum));
        if (commit) {
            $input.value = String(bounded);
        }
        return bounded;
    },

    getMapGeneratorOptions() {
        const options = {
            algorithm: document.getElementById("mapGeneratorAlgorithm")?.value,
            style: document.getElementById("mapGeneratorStyle")?.value,
            variant: document.getElementById("mapGeneratorTownVariant")?.value,
            seed: document.getElementById("mapGeneratorSeed")?.value,
            width: this.clampMapGeneratorNumber(
                document.getElementById("mapGeneratorWidth"), false),
            height: this.clampMapGeneratorNumber(
                document.getElementById("mapGeneratorHeight"), false),
        };
        document.querySelectorAll("[data-map-generator-option]").forEach(
            $input => {
                options[$input.dataset.mapGeneratorOption] =
                    $input.type === "checkbox" ? $input.checked :
                        $input.type === "number" ?
                            this.clampMapGeneratorNumber($input, false) :
                            $input.value;
            });
        return options;
    },

    getMapGeneratorSignature(options = this.getMapGeneratorOptions()) {
        return JSON.stringify(options);
    },

    setMapGeneratorStatus(message, isError = false) {
        const $status = document.getElementById("mapGeneratorStatus");
        if ($status) {
            $status.textContent = message;
            $status.dataset.error = String(isError);
        }
    },

    generateMapPreview() {
        const $apply = document.getElementById("applyGeneratedMap");
        const options = this.getMapGeneratorOptions();
        try {
            this.mapGeneratorPreview = MapLayoutGenerator.generate(options);
            this.mapGeneratorPreviewSignature =
                this.getMapGeneratorSignature(options);
            this.renderMapGeneratorPreview(this.mapGeneratorPreview);
            const definition = MapLayoutGenerator.registry[options.algorithm];
            const label = options.algorithm === "open-areas"
                ? MapLayoutGenerator.openAreaStyles[options.style].label
                : definition.label;
            this.setMapGeneratorStatus(`${label}: ${
                this.mapGeneratorPreview.floorCount} floor cells (${this
                    .mapGeneratorPreview.actualFloorPercent.toFixed(1)}%).`);
            if ($apply) $apply.disabled = ! this.currentRegionId;
            return this.mapGeneratorPreview;
        } catch (error) {
            this.mapGeneratorPreview = null;
            this.mapGeneratorPreviewSignature = null;
            this.renderMapGeneratorPreview(null);
            this.setMapGeneratorStatus(error.message, true);
            if ($apply) $apply.disabled = true;
            return null;
        }
    },

    renderMapGeneratorPreview(preview) {
        const $canvas = document.getElementById("mapGeneratorPreview");
        const context = $canvas?.getContext("2d");
        if (! context) return;
        if (! preview) {
            context.clearRect(0, 0, $canvas.width, $canvas.height); return;
        }
        $canvas.width = preview.width; $canvas.height = preview.height;
        context.fillStyle = "#777";
        context.fillRect(0, 0, preview.width, preview.height);
        context.fillStyle = "#222";
        for (let y = 0; y < preview.height; ++y) {
            for (let x = 0; x < preview.width; ++x) {
                if (! preview.cells[y][x]) context.fillRect(x, y, 1, 1);
            }
        }
        context.fillStyle = "#ffe100";
        context.fillRect(preview.entrance.x, preview.entrance.y, 1, 1);
    },

    getGeneratedMapName() {
        const requested = document.getElementById("mapGeneratorName")
            ?.value.trim();
        if (requested) {
            return requested;
        }
        const names = new Set(this.world.maps.map(gameMap => gameMap.name));
        const prefix = this.getMapGeneratorOptions().algorithm === "empty"
            ? "Map" : "Generated Map";
        let number = 1;
        while (names.has(`${prefix} ${number}`)) {
            ++number;
        }
        return `${prefix} ${number}`;
    },

    applyGeneratedMapPreview() {
        const preview = this.mapGeneratorPreview;
        if (! preview || ! this.currentRegionId ||
            this.mapGeneratorPreviewSignature !==
                this.getMapGeneratorSignature()) {
            this.setMapGeneratorStatus(
                "Generate a current preview before creating the map.", true);
            this.updateMapGeneratorControls();
            return null;
        }
        const gameMap = this.createNewMap(this.currentRegionId,
            this.getGeneratedMapName(), preview.width, preview.height, false);
        if (! gameMap) {
            this.setMapGeneratorStatus("The generated map could not be created.",
                true);
            return null;
        }
        for (let y = 0; y < preview.height; ++y) {
            for (let x = 0; x < preview.width; ++x) {
                gameMap.setCell(x, y, preview.cells[y][x] ? "wall" : "floor",
                    { isExplored: false });
            }
        }
        this.initializeEditorMapTextures?.(gameMap, {
            seed: this.getMapGeneratorOptions().seed,
            palettes: this.getMapGeneratorAppearancePalettes(),
        });
        gameMap.setEntrance(preview.entrance.x, preview.entrance.y,
            preview.entrance.direction);
        this.selectMap(gameMap.id);
        this.setMapGeneratorStatus(`Created ${gameMap.name}.`);
        return gameMap;
    },

    getMapGeneratorAppearancePalettes() {
        const available = new Set(this.world?.getTextureDefinitions?.()
            .map(({ id }) => id) ?? []);
        const defaults = this.getStarterMapAppearancePalettes?.() ?? {
            floor: [], wall: [], ceiling: [],
        };
        const selected = this.mapGeneratorTexturePalettes ?? defaults;
        return MapAppearanceGenerator.normalizePalettes(selected, available);
    },

    resetMapGeneratorTexturePalettes() {
        this.mapGeneratorTexturePalettes =
            this.getStarterMapAppearancePalettes?.() ?? {
                floor: [], wall: [], ceiling: [],
            };
        for (const target of ["ceiling", "wall", "floor"]) {
            this.updateMapGeneratorTextureSummary(target);
        }
    },

    updateMapGeneratorTextureSummary(target) {
        const $summary = document.getElementById(
            `mapGenerator${target[0].toUpperCase()}${target.slice(1)}Summary`);
        if (! $summary) {
            return;
        }
        const selected = this.mapGeneratorTexturePalettes?.[target] ?? [];
        const textures = selected.map(id => this.world?.getTextureDefinition?.(id))
            .filter(Boolean);
        $summary.replaceChildren();
        if (! textures.length) {
            $summary.textContent = target === "ceiling" ?
                "None (open sky)" : "No textures selected";
            $summary.title = "";
            return;
        }
        const names = [];
        for (const texture of textures) {
            const name = texture.name || texture.id;
            names.push(name);
            const $swatch = document.createElement("span");
            $swatch.className = "map-generator-selected-texture";
            $swatch.title = `${name} (${texture.id})`;
            $swatch.setAttribute("aria-label", name);
            if (texture.src) {
                const $image = document.createElement("img");
                $image.src = texture.src;
                $image.alt = "";
                $image.loading = "lazy";
                $swatch.append($image);
            } else {
                $swatch.textContent = "?";
            }
            $summary.append($swatch);
        }
        const $accessibleNames = document.createElement("span");
        $accessibleNames.className = "map-visually-hidden";
        $accessibleNames.textContent = names.join(", ");
        $summary.append($accessibleNames);
        $summary.title = names.join(", ");
    },

    initializeMapGeneratorTexturePicker() {
        const $dialog = document.getElementById(
            "mapGeneratorTexturePicker");
        if (! $dialog) {
            return;
        }
        for (const target of ["ceiling", "wall", "floor"]) {
            document.getElementById(
                `mapGenerator${target[0].toUpperCase()}${target.slice(1)}Choose`)
                ?.addEventListener("click", () =>
                    this.openMapGeneratorTexturePicker(target));
        }
        document.getElementById("mapGeneratorTexturePickerSearch")
            ?.addEventListener("input", () =>
                this.renderMapGeneratorTexturePicker());
        document.getElementById("mapGeneratorTexturePickerDone")
            ?.addEventListener("click", () => $dialog.close());
        $dialog.addEventListener("close", () => {
            this.mapGeneratorPickerTarget = null;
            this.mapGeneratorPickerAnchorTextureId = null;
        });
    },

    openMapGeneratorTexturePicker(target) {
        const $dialog = document.getElementById(
            "mapGeneratorTexturePicker");
        if (! $dialog || ! ["floor", "wall", "ceiling"].includes(target)) {
            return;
        }
        this.mapGeneratorPickerTarget = target;
        this.mapGeneratorPickerAnchorTextureId = null;
        document.getElementById("mapGeneratorTexturePickerTitle")
            .textContent = `Choose ${target} textures`;
        document.getElementById("mapGeneratorTexturePickerSearch").value = "";
        this.renderMapGeneratorTexturePicker();
        $dialog.showModal();
    },

    chooseMapGeneratorTexture(textureId, { ctrlKey = false,
        metaKey = false, shiftKey = false } = {}, visibleIds = null) {
        const target = this.mapGeneratorPickerTarget;
        const selected = this.mapGeneratorTexturePalettes?.[target];
        if (! selected || ! this.world.getTextureDefinition(textureId)) {
            return false;
        }
        const additive = ctrlKey || metaKey;
        let updated;
        if (shiftKey) {
            const ids = visibleIds ?? Array.from(document.querySelectorAll(
                "#mapGeneratorTexturePickerInventory .surface-texture-tile"
            )).filter($tile => ! $tile.hidden).map($tile =>
                $tile.dataset.textureId);
            const start = ids.indexOf(this.mapGeneratorPickerAnchorTextureId);
            const finish = ids.indexOf(textureId);
            if (start >= 0 && finish >= 0) {
                const range = ids.slice(Math.min(start, finish),
                    Math.max(start, finish) + 1);
                updated = additive ? [...new Set([...selected, ...range])] :
                    range;
            } else {
                updated = [textureId];
                this.mapGeneratorPickerAnchorTextureId = textureId;
            }
        } else {
            this.mapGeneratorPickerAnchorTextureId = textureId;
            updated = additive ? selected.includes(textureId) ?
                selected.filter(id => id !== textureId) :
                [...selected, textureId] : [textureId];
        }
        // Ceiling may be empty; floors and walls need a surface texture.
        if (! updated.length && target !== "ceiling") {
            return false;
        }
        selected.splice(0, selected.length, ...updated);
        this.updateMapGeneratorTextureSummary(target);
        return true;
    },

    updateMapGeneratorTexturePickerSelection() {
        const target = this.mapGeneratorPickerTarget;
        const selected = this.mapGeneratorTexturePalettes?.[target] ?? [];
        const $list = document.getElementById(
            "mapGeneratorTexturePickerInventory");
        for (const $tile of $list?.querySelectorAll(
            ".surface-texture-tile") ?? []) {
            $tile.setAttribute("aria-pressed", String(
                selected.includes($tile.dataset.textureId)));
        }
    },

    renderMapGeneratorTexturePicker() {
        const target = this.mapGeneratorPickerTarget;
        const $list = document.getElementById(
            "mapGeneratorTexturePickerInventory");
        if (! target || ! $list) {
            return;
        }
        const query = document.getElementById(
            "mapGeneratorTexturePickerSearch")?.value.trim().toLowerCase()
            ?? "";
        $list.replaceChildren();
        for (const texture of this.world.getTextureDefinitions()) {
            const name = texture.name || texture.id;
            if (! `${name} ${texture.id}`.toLowerCase().includes(query)) {
                continue;
            }
            const $tile = document.createElement("button");
            $tile.type = "button";
            $tile.className = "surface-texture-tile";
            $tile.dataset.textureId = texture.id;
            $tile.title = `${name} (${texture.id})`;
            const $preview = document.createElement("span");
            $preview.className = "surface-texture-tile-preview";
            if (texture.src) {
                const $image = document.createElement("img");
                $image.alt = "";
                $image.loading = "lazy";
                $image.src = texture.src;
                $preview.append($image);
            }
            const $label = document.createElement("strong");
            $label.textContent = name;
            const $id = document.createElement("small");
            $id.textContent = texture.id;
            $tile.append($preview, $label, $id);
            $tile.addEventListener("click", event => {
                if (event.detail > 1) {
                    return;
                }
                this.chooseMapGeneratorTexture(texture.id, event);
                this.updateMapGeneratorTexturePickerSelection();
            });
            $tile.addEventListener("dblclick", event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey) {
                    return;
                }
                this.chooseMapGeneratorTexture(texture.id);
                $list.closest("dialog")?.close();
            });
            $tile.addEventListener("keydown", event => {
                if (! ["Enter", " "].includes(event.key) ||
                    ! (event.ctrlKey || event.metaKey || event.shiftKey)) {
                    return;
                }
                event.preventDefault();
                if (! event.repeat) {
                    this.chooseMapGeneratorTexture(texture.id, event);
                    this.updateMapGeneratorTexturePickerSelection();
                }
            });
            $list.append($tile);
        }
        if (target === "ceiling") {
            const $clear = document.createElement("button");
            $clear.type = "button";
            $clear.textContent = "Clear Ceiling Textures";
            $clear.addEventListener("click", () => {
                this.mapGeneratorTexturePalettes.ceiling.length = 0;
                this.mapGeneratorPickerAnchorTextureId = null;
                this.updateMapGeneratorTextureSummary(target);
                this.updateMapGeneratorTexturePickerSelection();
            });
            $list.prepend($clear);
        }
        this.updateMapGeneratorTexturePickerSelection();
    },

    updateMapGeneratorControls() {
        const $apply = document.getElementById("applyGeneratedMap");
        if ($apply) $apply.disabled = ! this.currentRegionId ||
            ! this.mapGeneratorPreview || this.mapGeneratorPreviewSignature !==
                this.getMapGeneratorSignature();
    },
});
