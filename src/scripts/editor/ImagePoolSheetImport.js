"use strict";

/** Import only selected cell images. A source sheet never enters the World. */
Object.assign(Editor, {
    initializeImagePoolSheetControls() {
        const byId = id => document.getElementById(id);
        byId("extractPoolSheet")?.addEventListener("click", () => {
            byId("imagePoolSheetFile")?.click();
        });
        byId("imagePoolSheetFile")?.addEventListener("change", async event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) {
                await this.openImagePoolSheetExtractor(file);
            }
        });
        byId("imagePoolSheetDialog")?.addEventListener("close", () => {
            this.closeImagePoolSheetExtractor();
        });
        byId("imagePoolSheetDialog")?.addEventListener("cancel", event => {
            if (this.imagePoolSheetState?.busy) {
                event.preventDefault();
            }
        });
        byId("imagePoolSheetDialog")?.querySelector("form")
            ?.addEventListener("submit", event => {
                if (this.imagePoolSheetState?.busy) {
                    event.preventDefault();
                }
            });
        byId("imagePoolSheetSelectAll")?.addEventListener("click", () => {
            this.setImagePoolSheetSelection(true);
        });
        byId("imagePoolSheetSelectNone")?.addEventListener("click", () => {
            this.setImagePoolSheetSelection(false);
        });
        byId("imagePoolSheetImport")?.addEventListener("click", () => {
            this.importSelectedSheetFrames();
        });
    },

    setImagePoolSheetStatus(message) {
        const output = document.getElementById("imagePoolSheetStatus");
        if (output) {
            output.textContent = message;
        }
    },

    async openImagePoolSheetExtractor(file, initial = {}) {
        this.closeImagePoolSheetExtractor();
        const sourceUrl = URL.createObjectURL(file);
        const image = new Image();
        try {
            image.src = sourceUrl;
            await image.decode();
            if (! image.naturalWidth || ! image.naturalHeight) {
                throw new Error("The sheet contains no image pixels.");
            }
            const state = {
                file, sourceUrl, image, frames: [], selected: new Set(),
                busy: false, usedRows: initial.usedRows ?? null,
            };
            this.imagePoolSheetState = state;
            const controls = document.getElementById(
                "imagePoolSheetControls"
            );
            controls.replaceChildren();
            const defaultSize = Math.min(32, image.naturalWidth,
                image.naturalHeight);
            const fields = [
                ["Frame width", "frameWidth",
                    initial.frameWidth ?? defaultSize, 1],
                ["Frame height", "frameHeight",
                    initial.frameHeight ?? defaultSize, 1],
                ["Left/right margin", "marginX", 0, 0],
                ["Top/bottom margin", "marginY", 0, 0],
                ["Horizontal spacing", "spacingX", 0, 0],
                ["Vertical spacing", "spacingY", 0, 0],
            ];
            state.inputs = {};
            for (const [name, key, value, minimum] of fields) {
                const label = document.createElement("label");
                label.textContent = name;
                const input = document.createElement("input");
                input.type = "number";
                input.min = minimum;
                input.step = 1;
                input.value = value;
                input.addEventListener("change", () => {
                    this.updateImagePoolSheetGrid();
                });
                label.append(input);
                controls.append(label);
                state.inputs[key] = input;
            }
            const dialog = document.getElementById("imagePoolSheetDialog");
            dialog.showModal();
            this.updateImagePoolSheetGrid();
        } catch (error) {
            if (this.imagePoolSheetState?.sourceUrl !== sourceUrl) {
                URL.revokeObjectURL(sourceUrl);
            }
            this.closeImagePoolSheetExtractor();
            this.setImagePoolStatus(`Could not open Sprite Sheet: ` +
                error.message);
        }
    },

    closeImagePoolSheetExtractor() {
        const state = this.imagePoolSheetState;
        if (state?.busy) {
            return;
        }
        if (state) {
            URL.revokeObjectURL(state.sourceUrl);
            this.imagePoolSheetState = null;
        }
    },

    updateImagePoolSheetGrid() {
        const state = this.imagePoolSheetState;
        if (! state || state.busy) {
            return;
        }
        const grid = document.getElementById("imagePoolSheetGrid");
        grid.replaceChildren();
        try {
            const options = {
                width: state.image.naturalWidth,
                height: state.image.naturalHeight,
            };
            for (const [key, input] of Object.entries(state.inputs)) {
                options[key] = Number(input.value);
            }
            const layout = SpriteSheetExtraction.layout(options);
            state.frames = layout.frames;
            // Preserve selected positions when the extraction grid changes.
            state.selected = new Set(layout.frames.flatMap((frame, index) =>
                ! state.usedRows || state.usedRows.has(frame.row)
                    ? [index] : []
            ));
            layout.frames.forEach((frame, index) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "image-sheet-frame";
                button.setAttribute("aria-pressed", "false");
                button.title = `Row ${frame.row + 1}, column ${frame.column + 1}`;
                const canvas = document.createElement("canvas");
                const scale = Math.min(1, 72 / Math.max(frame.width,
                    frame.height));
                canvas.width = Math.max(1, Math.round(frame.width * scale));
                canvas.height = Math.max(1, Math.round(frame.height * scale));
                const context = canvas.getContext("2d");
                context.imageSmoothingEnabled = false;
                context.drawImage(state.image, frame.x, frame.y,
                    frame.width, frame.height, 0, 0, canvas.width,
                    canvas.height);
                const caption = document.createElement("span");
                caption.textContent = `${frame.row + 1}:${frame.column + 1}`;
                button.append(canvas, caption);
                button.addEventListener("click", () => {
                    if (state.selected.has(index)) {
                        state.selected.delete(index);
                    } else {
                        state.selected.add(index);
                    }
                    state.usedRows = null;
                    this.refreshImagePoolSheetSelection();
                });
                grid.append(button);
            });
            this.refreshImagePoolSheetSelection();
        } catch (error) {
            state.frames = [];
            state.selected.clear();
            this.setImagePoolSheetStatus(error.message);
            document.getElementById("imagePoolSheetImport").disabled = true;
        }
    },

    setImagePoolSheetSelection(selected) {
        const state = this.imagePoolSheetState;
        if (! state || state.busy) {
            return;
        }
        state.usedRows = null;
        state.selected = selected
            ? new Set(state.frames.map((_, index) => index))
            : new Set();
        this.refreshImagePoolSheetSelection();
    },

    refreshImagePoolSheetSelection() {
        const state = this.imagePoolSheetState;
        if (! state) {
            return;
        }
        const grid = document.getElementById("imagePoolSheetGrid");
        [...grid.children].forEach((button, index) => {
            const selected = state.selected.has(index);
            button.classList.toggle("is-selected", selected);
            button.setAttribute("aria-pressed", String(selected));
        });
        const count = state.selected.size;
        this.setImagePoolSheetStatus(`${count} of ${state.frames.length} ` +
            `frames selected · ${state.image.naturalWidth} × ` +
            `${state.image.naturalHeight} source pixels`);
        document.getElementById("imagePoolSheetImport").disabled =
            count === 0 || state.busy;
    },

    async importSelectedSheetFrames() {
        const state = this.imagePoolSheetState;
        if (! state || state.busy || ! state.selected.size) {
            return;
        }
        state.busy = true;
        const button = document.getElementById("imagePoolSheetImport");
        button.disabled = true;
        const created = [];
        try {
            const stem = state.file.name.replace(/\.[^.]+$/, "");
            for (const index of [...state.selected].sort((a, b) => a - b)) {
                const frame = state.frames[index];
                const label = `${stem}-r${frame.row + 1}-c${frame.column + 1}`;
                const id = this.createPoolImageId(label);
                const blob = await SpriteSheetExtraction.crop(
                    state.image, frame
                );
                const src = this.registerWorldAsset(blob, `${id}.png`);
                const definition = {
                    id, name: label, src,
                    width: frame.width, height: frame.height,
                    sourceName: state.file.name,
                    sourcePath: `${state.file.name}#${frame.row + 1}:` +
                        `${frame.column + 1}`,
                    mimeType: "image/png", byteSize: blob.size,
                };
                if (! this.world.setImageDefinition(definition)) {
                    this.releasePoolImageSource(src);
                    throw new Error(this.world.lastImageError);
                }
                created.push(definition);
            }
            this.imagePoolEditing.selectedId = created[0].id;
            document.getElementById("imagePoolFilter").value = "unassigned";
            this.imagePoolEditing.filter = "unassigned";
            this.updateImagePoolList();
            this.setImagePoolStatus(`Imported ${created.length} frames from ` +
                `${state.file.name}; the source sheet was not saved.`);
            state.busy = false;
            document.getElementById("imagePoolSheetDialog").close();
        } catch (error) {
            // A failed batch should not leave half-extracted assets behind.
            for (const definition of created) {
                this.world.removeImageDefinition(definition.id);
                this.releasePoolImageSource(definition.src);
            }
            this.setImagePoolSheetStatus(`Import failed: ${error.message}`);
            state.busy = false;
            this.refreshImagePoolSheetSelection();
        }
    },
});
