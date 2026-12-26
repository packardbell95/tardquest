"use strict";

/** The Images workspace owns source images, not how other assets use them. */
Object.assign(Editor, {
    imagePoolEditing: {
        selectedId: null,
        busy: false,
        filter: "unassigned",
    },

    initializeImagePoolControls() {
        const byId = id => document.getElementById(id);
        byId("newPoolImage")?.addEventListener("click", () => {
            this.createBlankPoolImage();
        });
        byId("loadPoolImages")?.addEventListener("click", () => {
            byId("imagePoolFiles")?.click();
        });
        byId("scanPoolImages")?.addEventListener("click", () => {
            byId("imagePoolDirectory")?.click();
        });
        for (const id of ["imagePoolFiles", "imagePoolDirectory"]) {
            byId(id)?.addEventListener("change", async event => {
                const records = Array.from(event.currentTarget.files ?? [])
                    .map(file => ({
                        file,
                        relativePath: file.webkitRelativePath || file.name,
                    }));
                event.currentTarget.value = "";
                await this.importImagePoolRecords(records);
            });
        }
        byId("imagePoolSearch")?.addEventListener("input", () => {
            this.updateImagePoolList();
        });
        byId("imagePoolFilter")?.addEventListener("change", event => {
            this.imagePoolEditing.filter = event.currentTarget.value;
            this.updateImagePoolList();
        });
        byId("imagePoolList")?.addEventListener("click", event => {
            const row = event.target.closest("[data-image-id]");
            if (row) {
                this.selectPoolImage(row.dataset.imageId);
            }
        });
        byId("imagePoolList")?.addEventListener("keydown", event => {
            if (! ["ArrowUp", "ArrowDown", "Home", "End"].includes(
                event.key)) {
                return;
            }
            const rows = [...event.currentTarget.querySelectorAll(
                "[data-image-id]"
            )];
            if (! rows.length) {
                return;
            }
            event.preventDefault();
            const current = rows.findIndex(row =>
                row.dataset.imageId === this.imagePoolEditing.selectedId
            );
            const next = event.key === "Home" ? 0 :
                event.key === "End" ? rows.length - 1 :
                Math.max(0, Math.min(rows.length - 1,
                    current + (event.key === "ArrowDown" ? 1 : -1)));
            const nextId = rows[next].dataset.imageId;
            this.selectPoolImage(nextId);
            [...event.currentTarget.querySelectorAll("[data-image-id]")]
                .find(row => row.dataset.imageId === nextId)?.focus();
        });
        this.initializeImagePoolSheetControls?.();
        byId("deletePoolImage")?.addEventListener("click", () => {
            this.deleteSelectedPoolImage();
        });
        this.updateImagePoolList();
    },

    setImagePoolStatus(message) {
        const status = document.getElementById("imagePoolStatus");
        if (status) {
            status.textContent = message;
        }
    },

    async importImagePoolRecords(records) {
        if (this.imagePoolEditing.busy) {
            return [];
        }
        const imported = [];
        const errors = [];
        this.imagePoolEditing.busy = true;
        for (const id of ["loadPoolImages", "scanPoolImages"]) {
            document.getElementById(id).disabled = true;
        }
        try {
            for (const record of records) {
                try {
                    if (! this.isTextureImageFile(record.file)) {
                        throw new TypeError("Unsupported image file.");
                    }
                    imported.push(await this.importImagePoolRecord(record));
                } catch (error) {
                    errors.push(`${record.file?.name ?? "Image"}: ` +
                        error.message);
                }
            }
        } finally {
            this.imagePoolEditing.busy = false;
            for (const id of ["loadPoolImages", "scanPoolImages"]) {
                document.getElementById(id).disabled = false;
            }
        }
        if (imported.length) {
            this.imagePoolEditing.selectedId = imported.at(-1).id;
        }
        this.updateImagePoolList();
        this.setImagePoolStatus(`${imported.length} image(s) imported.` +
            (errors.length ? ` ${errors.join(" ")}` : ""));
        return imported;
    },

    createPoolImageId(filename) {
        const base = String(filename).replace(/\.[^.]+$/, "")
            .toLowerCase().replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "image";
        let id = base;
        let suffix = 2;
        while (this.world.getImageDefinition(id)) {
            id = `${base}-${suffix}`;
            ++suffix;
        }
        return id;
    },

    releasePoolImageSource(src) {
        const asset = this.worldFileEditing?.assetStore?.entries()?.find(
            entry => entry.url === src
        );
        if (asset) {
            this.worldFileEditing.assetStore.remove(asset.path);
        }
    },

    async importImagePoolRecord(record) {
        const file = record.file;
        const sourcePath = String(record.relativePath || file.name)
            .replaceAll("\\", "/");
        const existing = this.world.getImageDefinitions().find(image =>
            image.sourcePath === sourcePath
        );
        const src = this.registerWorldAsset(file, file.name);
        let dimensions;
        try {
            dimensions = await this.loadImageDimensions(src);
            const definition = {
                id: existing?.id ?? this.createPoolImageId(file.name),
                name: existing?.name ?? file.name.replace(/\.[^.]+$/, ""),
                src,
                width: dimensions.width,
                height: dimensions.height,
                sourcePath,
                sourceName: file.name,
                mimeType: file.type || null,
                byteSize: file.size,
            };
            if (! this.world.setImageDefinition(definition)) {
                throw new Error(this.world.lastImageError ??
                    "The image could not be saved.");
            }
            if (existing?.src && existing.src !== src) {
                this.releasePoolImageSource(existing.src);
            }
            return definition;
        } catch (error) {
            this.releasePoolImageSource(src);
            throw error;
        }
    },

    selectPoolImage(id) {
        if (! this.world.getImageDefinition(id)) {
            return;
        }
        this.imagePoolEditing.selectedId = id;
        this.updateImagePoolList();
    },

    imagePoolAssignmentLabel(usages) {
        if (! usages.length) {
            return "Unassigned";
        }
        const categories = new Map();
        for (const usage of usages) {
            categories.set(usage.type, (categories.get(usage.type) || 0) + 1);
        }
        return [...categories].map(([type, count]) =>
            count > 1 ? `${count} ${type}s` : type
        ).join(" · ");
    },

    updateImagePoolList() {
        const list = document.getElementById("imagePoolList");
        if (! list) {
            return;
        }
        const state = this.imagePoolEditing;
        const allImages = this.world.getImageDefinitions();
        const assignedCount = allImages.filter(image =>
            this.world.getImageUsages(image.id).length > 0).length;
        const counts = {
            unassigned: allImages.length - assignedCount,
            assigned: assignedCount,
            all: allImages.length,
        };
        const filter = document.getElementById("imagePoolFilter");
        if (filter) {
            for (const option of filter.options) {
                const label = option.value === "all" ? "All Images" :
                    option.value === "assigned" ? "Assigned" :
                        "Unassigned";
                option.textContent = `${label} (${counts[option.value]})`;
            }
        }
        const images = ImageAssetSchema.filter(allImages, this.world, {
            filter: state.filter,
            query: document.getElementById("imagePoolSearch")?.value,
        });
        if (! images.some(image => image.id === state.selectedId)) {
            state.selectedId = images[0]?.id ?? null;
        }
        list.replaceChildren(...images.map(image => {
            const usages = this.world.getImageUsages(image.id);
            const button = document.createElement("button");
            button.type = "button";
            button.className = "image-pool-list-item";
            button.dataset.imageId = image.id;
            button.setAttribute("role", "option");
            button.setAttribute("aria-selected", String(
                image.id === state.selectedId
            ));
            button.tabIndex = image.id === state.selectedId ? 0 : -1;
            if (image.id === state.selectedId) {
                button.classList.add("is-selected");
            }
            const thumbnail = document.createElement("img");
            thumbnail.className = "image-pool-thumbnail";
            thumbnail.src = image.src;
            thumbnail.alt = "";
            thumbnail.loading = "lazy";
            const description = document.createElement("span");
            description.className = "image-pool-list-description";
            const title = document.createElement("strong");
            title.textContent = image.name;
            const subtitle = document.createElement("small");
            subtitle.textContent = this.imagePoolAssignmentLabel(usages);
            description.append(title, subtitle);
            button.append(thumbnail, description);
            button.title = usages.length ? usages.map(usage =>
                `${usage.type}: ${usage.name}`
            ).join("\n") : "Unassigned";
            return button;
        }));
        this.updateImagePoolEditor();
    },

    setImagePoolZoom(mode, factor = this.imagePoolEditing.zoom ?? 1) {
        const state = this.imagePoolEditing;
        state.zoomMode = mode;
        state.zoom = Math.max(0.125, Math.min(16, factor));
        const image = this.world.getImageDefinition(state.selectedId);
        const preview = document.getElementById("imagePoolPreviewImage");
        const indicator = document.getElementById("imagePoolZoomValue");
        if (! preview || ! image) {
            return;
        }
        const fit = mode === "fit";
        preview.classList.toggle("is-fit", fit);
        preview.parentElement?.classList.toggle("is-fit", fit);
        // Fit fills the available preview space, including for tiny images.
        // The object-fit rule preserves aspect ratio and nearest-neighbor pixels.
        preview.style.width = fit ? "100%" :
            `${image.width * state.zoom}px`;
        preview.style.height = fit ? "100%" :
            `${image.height * state.zoom}px`;
        if (indicator) {
            indicator.textContent = fit ? "Fit" :
                `${Math.round(state.zoom * 100)}%`;
        }
    },

    updateImagePoolEditor() {
        const editor = document.getElementById("imagePoolEditor");
        if (! editor) {
            return;
        }
        const image = this.world.getImageDefinition(
            this.imagePoolEditing.selectedId
        );
        editor.replaceChildren();
        const deleteButton = document.getElementById("deletePoolImage");
        if (deleteButton) {
            deleteButton.disabled = ! image ||
                this.world.getImageUsages(image.id).length > 0;
        }
        if (! image) {
            const message = document.createElement("p");
            message.textContent = "No images match this filter. Import " +
                "images or choose All Images to browse assigned ones.";
            editor.append(message);
            return;
        }
        const layout = document.createElement("div");
        layout.className = "image-pool-editor-layout";
        const details = document.createElement("div");
        details.className = "image-pool-editor-details";
        const heading = document.createElement("h2");
        heading.textContent = image.name;
        const identity = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.textContent = "Image";
        identity.append(legend);
        const makeField = (label, value, onChange) => {
            const row = document.createElement("label");
            row.className = "image-pool-field";
            const title = document.createElement("span");
            title.textContent = label;
            const input = document.createElement("input");
            input.type = "text";
            input.value = value ?? "";
            input.addEventListener("change", () => {
                onChange(input.value.trim());
            });
            row.append(title, input);
            identity.append(row);
        };
        makeField("ID", image.id, nextId => {
            if (nextId !== image.id &&
                ! this.world.renamePoolImageDefinition(image.id, nextId)) {
                this.setImagePoolStatus(this.world.lastImageError ??
                    "Could not rename Image ID.");
            } else {
                this.imagePoolEditing.selectedId = nextId;
            }
            this.updateImagePoolList();
        });
        makeField("Name", image.name, name => {
            if (! this.world.setImageDefinition({ ...image, name })) {
                this.setImagePoolStatus(this.world.lastImageError);
            }
            this.updateImagePoolList();
        });
        const usages = this.world.getImageUsages(image.id);
        const assignmentBox = document.createElement("fieldset");
        const assignmentTitle = document.createElement("legend");
        assignmentTitle.textContent = `Assignments (${usages.length})`;
        assignmentBox.append(assignmentTitle);
        if (usages.length) {
            const list = document.createElement("ul");
            list.className = "image-pool-usage-list";
            for (const usage of usages) {
                const item = document.createElement("li");
                const type = document.createElement("strong");
                type.textContent = `${usage.type}: `;
                item.append(type, document.createTextNode(usage.name));
                list.append(item);
            }
            assignmentBox.append(list);
        } else {
            const message = document.createElement("p");
            message.textContent = "Unassigned — available for Sprites, " +
                "Textures, Backgrounds, and Portraits.";
            assignmentBox.append(message);
        }
        details.append(heading, identity, assignmentBox);

        const previewPane = document.createElement("section");
        previewPane.className = "image-pool-preview-pane";
        previewPane.setAttribute("aria-label", "Image preview");
        const toolbar = document.createElement("div");
        toolbar.className = "image-pool-preview-toolbar";
        const title = document.createElement("h3");
        title.textContent = "Preview";
        const controls = document.createElement("div");
        controls.className = "image-pool-zoom-controls";
        const makeButton = (label, action, titleText = label) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = label;
            button.title = titleText;
            button.addEventListener("click", action);
            controls.append(button);
            return button;
        };
        makeButton("Edit Pixels…", () => this.openPixelImageEditor(image.id),
            "Open the layered pixel editor");
        makeButton("Duplicate Image", () =>
            this.duplicatePoolImage(image.id),
            "Duplicate this Image before editing shared artwork");
        makeButton("Fit", () => this.setImagePoolZoom("fit"),
            "Fit the entire image inside the preview");
        makeButton("100%", () => this.setImagePoolZoom("manual", 1),
            "Display each source pixel at one screen pixel");
        makeButton("−", () => this.setImagePoolZoom("manual",
            (this.imagePoolEditing.zoomMode === "fit" ? 1 :
                this.imagePoolEditing.zoom ?? 1) / 2), "Zoom out");
        const zoomValue = document.createElement("output");
        zoomValue.id = "imagePoolZoomValue";
        controls.append(zoomValue);
        makeButton("+", () => this.setImagePoolZoom("manual",
            (this.imagePoolEditing.zoomMode === "fit" ? 1 :
                this.imagePoolEditing.zoom ?? 1) * 2), "Zoom in");
        toolbar.append(title, controls);
        const viewport = document.createElement("div");
        viewport.className = "image-pool-preview-viewport";
        const preview = document.createElement("img");
        preview.src = image.src;
        preview.alt = image.name;
        preview.id = "imagePoolPreviewImage";
        preview.className = "image-pool-preview-image";
        preview.draggable = false;
        const previewContent = document.createElement("div");
        previewContent.className = "image-pool-preview-content";
        previewContent.append(preview);
        viewport.append(previewContent);
        const footer = document.createElement("footer");
        footer.className = "image-pool-preview-footer";
        const dimensions = document.createElement("span");
        dimensions.textContent = `${image.width} × ${image.height} px`;
        const source = document.createElement("span");
        source.textContent = image.sourcePath ?? image.sourceName ?? "";
        source.title = source.textContent;
        footer.append(dimensions, source);
        previewPane.append(toolbar, viewport, footer);
        layout.append(details, previewPane);
        editor.append(layout);
        this.setImagePoolZoom(this.imagePoolEditing.zoomMode ?? "fit");
    },

    /** Reusable picker for any image-consuming definition editor. */
    createSharedImagePicker(options = {}) {
        const panel = document.createElement("div");
        panel.className = "shared-image-picker";
        const filter = document.createElement("select");
        filter.setAttribute("aria-label", "Image assignment filter");
        for (const [value, name] of [
            ["unassigned", "Unassigned"],
            ["assigned", "Assigned"],
            ["all", "All Images"],
        ]) {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = name;
            filter.append(option);
        }
        const search = document.createElement("input");
        search.type = "search";
        search.placeholder = "Search Images…";
        search.setAttribute("aria-label", "Search shared Images");
        const list = document.createElement("select");
        list.setAttribute("aria-label", "Shared Image");
        const selectedId = options.selectedId ?? null;
        const render = () => {
            const previousId = list.value || selectedId;
            const images = ImageAssetSchema.filter(
                this.world.getImageDefinitions(), this.world, {
                    filter: filter.value,
                    query: search.value,
                }
            );
            // Preserve an existing assignment even if the default filter
            // intentionally hides images that are already in use.
            const current = this.world.getImageDefinition(selectedId);
            if (current && ! images.some(image => image.id === current.id)) {
                images.unshift(current);
            }
            list.replaceChildren(...images.map(image => {
                const option = document.createElement("option");
                option.value = image.id;
                option.textContent = `${image.name} (${image.id})`;
                return option;
            }));
            if (images.some(image => image.id === previousId)) {
                list.value = previousId;
            }
            list.disabled = images.length === 0;
            if (typeof options.onChange === "function" &&
                options.commitOnChange === true) {
                // Only a user-initiated selection commits an assignment.
                list.onchange = () => options.onChange(list.value);
            }
        };
        filter.addEventListener("change", render);
        search.addEventListener("input", render);
        panel.append(filter, search, list);
        if (options.commitOnChange === true &&
            typeof options.onChange === "function") {
            // An explicit action also supports lists with only one candidate.
            const assignButton = document.createElement("button");
            assignButton.type = "button";
            assignButton.textContent = "Use Selected Image";
            assignButton.addEventListener("click", () => {
                if (list.value) {
                    options.onChange(list.value);
                }
            });
            panel.append(assignButton);
        }
        panel.getSelectedImageId = () => list.value || null;
        panel.imageSelect = list;
        render();
        return panel;
    },

    createImagePoolCreationPanel(label, onCreate) {
        const panel = document.createElement("fieldset");
        panel.className = "image-pool-creation";
        const legend = document.createElement("legend");
        legend.textContent = `Create ${label} from Image Pool`;
        const picker = this.createSharedImagePicker();
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `Create ${label}`;
        button.addEventListener("click", () => {
            const imageId = picker.getSelectedImageId();
            if (imageId) {
                onCreate(imageId);
            }
        });
        panel.append(legend, picker, button);
        return panel;
    },

    deleteSelectedPoolImage() {
        const id = this.imagePoolEditing.selectedId;
        const image = this.world.getImageDefinition(id);
        if (! image) {
            return false;
        }
        if (! this.world.removeImageDefinition(id)) {
            this.setImagePoolStatus(this.world.lastImageError);
            this.updateImagePoolEditor();
            return false;
        }
        this.releasePoolImageSource(image.src);
        for (const layer of image.editLayers ?? []) {
            this.releasePoolImageSource(layer.src);
        }
        this.imagePoolEditing.selectedId = null;
        this.updateImagePoolList();
        this.setImagePoolStatus(`Deleted ${image.name}.`);
        return true;
    },
});
