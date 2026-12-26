"use strict";

Object.assign(Editor, {
    worldFileEditing: {
        handle: null,
        filename: null,
        assetStore: null,
        nextAssetNumber: 1,
        busy: false,
        status: "World has not been saved.",
    },

    initializeWorldFileControls() {
        this.worldFileEditing.assetStore ??= new TardQuestAssetStore();
        const $new = document.getElementById("newWorldFile");
        const $open = document.getElementById("openWorldFile");
        const $save = document.getElementById("saveWorldFile");
        const $saveAs = document.getElementById("saveWorldFileAs");
        const $input = document.getElementById("worldFileInput");
        if (! $open || ! $save || ! $saveAs || ! $input) {
            return;
        }

        $new?.addEventListener("click", () => {
            if (this.confirmDiscardUnsavedWorld?.("Create a new World") ===
                false) {
                return;
            }
            this.createNewWorld();
        });
        $open.addEventListener("click", () => {
            if (this.confirmDiscardUnsavedWorld?.() === false) {
                return;
            }
            this.chooseWorldFile();
        });
        for (const id of ["saveWorldFile", "editorStatusSaveWorld"]) {
            document.getElementById(id)?.addEventListener(
                "click", () => this.saveWorldFile()
            );
        }
        for (const id of ["saveWorldFileAs", "editorStatusSaveWorldAs"]) {
            document.getElementById(id)?.addEventListener(
                "click", () => this.saveWorldFile(true)
            );
        }
        $input.addEventListener("change", async event => {
            const file = event.currentTarget.files?.[0] ?? null;
            event.currentTarget.value = "";
            if (file) {
                await this.loadWorldFile(file);
            }
        });
        window.addEventListener("pagehide", () => {
            this.clearDefinitionPreviews();
            this.worldFileEditing.assetStore?.close();
        });
        this.updateWorldFileControls();
    },

    registerWorldAsset(blob, name = blob?.name) {
        if (! (blob instanceof Blob)) {
            throw new TypeError("An imported World asset must be a file.");
        }
        this.worldFileEditing.assetStore ??= new TardQuestAssetStore();
        const safeName = String(name || "asset.bin")
            .replaceAll("\\", "_")
            .replace(/[^A-Za-z0-9_.-]+/g, "_")
            .replace(/^[-_.]+|[-_.]+$/g, "") || "asset.bin";
        const number = this.worldFileEditing.nextAssetNumber++;
        return this.worldFileEditing.assetStore.register(
            `editor-assets/${number}_${safeName}`,
            blob
        );
    },

    getWorldFilePickerOptions() {
        return {
            types: [{
                description: "TardQuest World",
                accept: {
                    "application/zip": [".tqworld"],
                },
            }],
        };
    },

    createNewWorld() {
        if (this.worldFileEditing.busy) {
            return false;
        }
        this.setWorldFileBusy(true);
        try {
            this.leaveTestPreview?.("New World created.");
            this.clearDefinitionPreviews();
            this.worldFileEditing.assetStore?.close();
            this.worldFileEditing.assetStore = new TardQuestAssetStore();
            this.worldFileEditing.nextAssetNumber = 1;
            this.worldFileEditing.handle = null;
            this.worldFileEditing.filename = null;
            this.world.clear();
            const region = this.world.createRegion("Region 1");
            const gameMap = this.world.createMap(
                region.id, "Map 1", 30, 11
            );
            this.initializeNewWorldPlayerDefinition();
            this.addStarterTextures?.();
            this.addStarterBackgrounds?.();
            this.initializeEditorMapTextures?.(gameMap);
            this.refreshEditorAfterWorldLoad();
            this.setWorldFileStatus("New World created. Save to a file " +
                "when you're ready.");
            this.updateInformationArchitecture?.(true);
            return true;
        } catch (error) {
            this.setWorldFileStatus(
                `The new World could not be created: ${error.message}`
            );
            return false;
        } finally {
            this.setWorldFileBusy(false);
        }
    },

    async chooseWorldFile() {
        if (this.worldFileEditing.busy) {
            return false;
        }
        if (typeof window.showOpenFilePicker !== "function") {
            document.getElementById("worldFileInput")?.click();
            return true;
        }

        try {
            const [handle] = await window.showOpenFilePicker({
                ...this.getWorldFilePickerOptions(),
                multiple: false,
            });
            return await this.loadWorldFile(await handle.getFile(), handle);
        } catch (error) {
            if (error?.name === "AbortError") {
                return false;
            }
            this.setWorldFileStatus(
                `The World file could not be opened: ${error.message}`
            );
            return false;
        }
    },

    async loadWorldFile(file, handle = null) {
        if (! (file instanceof File) || this.worldFileEditing.busy) {
            return false;
        }
        if (! file.name.toLowerCase().endsWith(".tqworld")) {
            this.setWorldFileStatus(
                "Open a .tqworld World package."
            );
            return false;
        }
        this.setWorldFileBusy(true);
        let openedPackage = null;
        try {
            openedPackage = await TardQuestWorldPackage.open(file);
            if (! this.world.fromData(openedPackage.worldData)) {
                throw new Error(this.world.lastLoadError ??
                    "The package does not contain a valid World.");
            }
            this.clearDefinitionPreviews();
            this.worldFileEditing.assetStore?.close();
            this.worldFileEditing.assetStore = openedPackage.assetStore;
            this.worldFileEditing.nextAssetNumber = 1;
            openedPackage = null;
            this.worldFileEditing.handle = handle;
            this.worldFileEditing.filename = file.name;
            this.resetMapRegionSelection?.();
            this.clearMapEditHistory?.();
            this.cancelMapSelectionTransform?.({ announce: false });
            this.mapSelectionClipboard = null;
            this.refreshEditorAfterWorldLoad();
            this.setWorldFileStatus(`Opened ${file.name}.`);
            this.markWorldSaved?.();
            return true;
        } catch (error) {
            openedPackage?.assetStore.close();
            this.setWorldFileStatus(error.message);
            return false;
        } finally {
            this.setWorldFileBusy(false);
        }
    },

    async saveWorldFile(saveAs = false) {
        if (this.worldFileEditing.busy) {
            return false;
        }
        this.setWorldFileBusy(true);
        try {
            const worldData = this.getAuthoredWorldData();
            SpriteDefinitionSchema.assertWorld(worldData);
            const savedSignature = JSON.stringify(worldData);
            let handle = saveAs ? null : this.worldFileEditing.handle;
            if (! handle && typeof window.showSaveFilePicker === "function") {
                handle = await window.showSaveFilePicker({
                    ...this.getWorldFilePickerOptions(),
                    suggestedName: TardQuestWorldPackage.suggestFilename(
                        this.world.name
                    ),
                });
            }

            const blob = await TardQuestWorldPackage.create(
                worldData,
                { assetStore: this.worldFileEditing.assetStore }
            );
            if (handle) {
                const writable = await handle.createWritable();
                await writable.write(blob);
                await writable.close();
                this.worldFileEditing.handle = handle;
                this.worldFileEditing.filename = handle.name;
            } else {
                const filename = TardQuestWorldPackage.suggestFilename(
                    this.world.name
                );
                this.downloadWorldFile(blob, filename);
                this.worldFileEditing.handle = null;
                // The browser may rename the download after we suggest it.
                this.worldFileEditing.filename = null;
            }
            this.setWorldFileStatus("World saved.");
            this.markWorldSaved?.(savedSignature);
            return true;
        } catch (error) {
            if (error?.name !== "AbortError") {
                this.setWorldFileStatus(
                    `The World could not be saved: ${error.message}`
                );
            }
            return false;
        } finally {
            this.setWorldFileBusy(false);
        }
    },

    downloadWorldFile(blob, filename) {
        const url = URL.createObjectURL(blob);
        const $link = document.createElement("a");
        $link.download = filename;
        $link.href = url;
        $link.click();
        setTimeout(() => URL.revokeObjectURL(url), 0);
    },

    refreshEditorAfterWorldLoad() {
        this.selectWorldInspectorTab?.("problems");
        this.informationArchitecture.problemKey = null;
        this.selectWorldTab?.("overview");
        document.querySelectorAll("audio, video").forEach($media => {
            $media.pause();
        });
        this.editorMapMusic?.update(null, null, false);
        this.textureEditing?.sourceHandles.clear();
        this.backgroundEditing?.sourceHandles.clear();
        this.imageDefinitionEditing?.sourceHandles.clear();
        if (this.imagePoolEditing) {
            this.imagePoolEditing.selectedId = null;
            this.imagePoolEditing.filter = "unassigned";
            const filter = document.getElementById("imagePoolFilter");
            if (filter) {
                filter.value = "unassigned";
            }
            const search = document.getElementById("imagePoolSearch");
            if (search) {
                search.value = "";
            }
        }
        this.spriteDrafts?.clear();
        this.collectionUiState?.clear();
        this.spritePreviewSettings = null;
        this.clearDefinitionPreviews();
        this.soundEditing?.sourceHandles.clear();
        this.mediaDefinitionEditing?.sourceHandles.clear();
        this.textureEditing.selectedId = null;
        this.ensureTerrainTextureSelections?.();
        // Show the background used by the loaded map, rather than an empty
        // editor even when the package includes imported backgrounds.
        const activeMap = this.world.getMap(
            this.world.startingLocation?.mapId
        ) ?? this.world.maps[0] ?? null;
        const assignedBackground = activeMap &&
            this.world.getBackgroundDefinition(activeMap.backgroundId);
        this.backgroundEditing.selectedId = assignedBackground?.id ??
            this.world.getBackgroundDefinitions()[0]?.id ?? null;
        this.soundEditing.selectedIds = {
            soundEffect: null,
            music: null,
        };
        for (const type of Object.keys(this.definitionEditing.selectedIds)) {
            this.definitionEditing.selectedIds[type] = null;
        }
        this.mapEditing.entities.selectedDefinitionId = null;
        this.facetScriptOwners.world = null;
        this.facetScriptOwners.map = null;

        this.updateWorldControls();
        this.updateSoundControls?.();
        this.updateSoundEditor?.();
        this.updateTextureList?.();
        this.updateTextureEditor?.();
        const legacyTextures = this.detectLegacyTextureReferences?.();
        if (legacyTextures?.total > 0) {
            this.setTextureStatus?.(
                `${legacyTextures.total} legacy texture reference` +
                `${legacyTextures.total === 1 ? "" : "s"} need an upgrade. ` +
                "Use Add Starter Textures in Assets → Images → Textures."
            );
        }
        this.updateBackgroundList?.();
        this.updateBackgroundEditor?.();
        this.updateImagePoolList?.();
        this.updateImagePoolEditor?.();
        this.refreshViewportOverlayControls?.();
        this.updateDefinitionList();
        this.updateDefinitionEditor();
        this.refreshEntityDefinitionConsumers();

        const firstMap = this.world.getMap(
            this.world.startingLocation?.mapId
        ) ?? this.world.maps[0] ?? null;
        if (firstMap) {
            this.selectMap(firstMap.id);
        } else {
            this.currentRegionId = this.world.regions[0]?.id ?? null;
            this.updateRegionSelectionControl();
            this.clearCurrentMap();
        }

        if (this.getTestPreviewElements().$tab?.checked) {
            this.startTestPreview();
        }
    },

    setWorldFileBusy(busy) {
        this.worldFileEditing.busy = busy;
        this.updateWorldFileControls();
    },

    setWorldFileStatus(message) {
        this.worldFileEditing.status = message;
        this.updateWorldFileControls();
    },

    updateWorldFileControls() {
        const busy = this.worldFileEditing.busy;
        for (const id of [
            "newWorldFile", "openWorldFile", "saveWorldFile", "saveWorldFileAs",
            "editorStatusSaveWorld", "editorStatusSaveWorldAs",
        ]) {
            const $button = document.getElementById(id);
            if ($button) {
                $button.disabled = busy;
            }
        }
        const $status = document.getElementById("worldFileStatus");
        if ($status) {
            $status.textContent = this.worldFileEditing.status;
        }
    },
});
