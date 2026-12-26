"use strict";

/* A Portrait is a presentation of a shared World Image. */
Object.assign(Editor, {
    isImageDefinitionType() {
        return false;
    },

    imageDefinitionEditing: {
        sourceHandles: new Map(),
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

        throw new TypeError("Only Portraits have Image source controls.");
    },

    async chooseImageDefinitionFiles(type, targetId) {
        if (type !== "portrait") {
            return;
        }
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/*";
        input.addEventListener("change", async () => {
            const file = input.files?.[0];
            if (! file) {
                return;
            }
            try {
                const image = await this.importImagePoolRecord({
                    file,
                    relativePath: file.name,
                });
                const portrait = this.world.getPortraitDefinition(targetId);
                if (! portrait) {
                    return;
                }
                const next = structuredClone(portrait);
                next.imageId = image.id;
                if (image.height % next.frameCount !== 0) {
                    next.frameCount = 1;
                    next.frameDelayMs = [100];
                }
                if (! this.world.setPortraitDefinition(next)) {
                    throw new Error("Portrait could not be saved.");
                }
                this.updateDefinitionEditor();
                this.updateImagePoolList();
            } catch (error) {
                window.alert(`Could not import portrait: ${error.message}`);
            }
        }, { once: true });
        input.click();
    },
});
