"use strict";

/* Sprite definitions are composed from shared Image assets. */
const spriteEditorSaveChange = Editor.saveDefinitionChange;
const spriteEditorDefinitions = Editor.getDefinitionsForType;
Object.assign(Editor, {
    spriteDrafts: new Map(),

    // Working copies are editor-only. Save, Test and dirty state use committed data.
    revalidateSpriteDrafts() {},

    getAuthoredWorldData() { return this.world.toData(); },

    getDefinitionsForType(type) { return spriteEditorDefinitions.call(this, type); },

    saveDefinitionChange(definition, change) {
        if (this.getActiveDefinitionType() !== "sprite") return spriteEditorSaveChange.call(this, definition, change);
        const committed = this.world.getSpriteDefinition(definition.id);
        const next = structuredClone(this.spriteDrafts.get(definition.id) ?? committed ?? definition);
        change(next);
        if (committed && ! this.world.getSpriteDefinitionErrors(next).length && this.world.setSpriteDefinition(next)) this.spriteDrafts.delete(next.id);
        else this.spriteDrafts.set(next.id, next);
        this.updateDefinitionList();
        this.updateDefinitionEditor();
        return true;
    },

    applySpriteWorkingCopy(id = this.getSelectedDefinitionId()) {
        const draft = this.spriteDrafts.get(id);
        if (! draft || this.world.getSpriteDefinitionErrors(draft).length || ! this.world.setSpriteDefinition(draft)) return false;
        this.spriteDrafts.delete(id);
        this.definitionEditing.selectedIds.sprite = id;
        this.revealDefinition?.(id);
        this.updateDefinitionList();
        this.updateDefinitionEditor();
        return true;
    },

    discardSpriteWorkingCopy(id = this.getSelectedDefinitionId()) {
        this.spriteDrafts.delete(id);
        if (! this.world.getSpriteDefinition(id)) this.definitionEditing.selectedIds.sprite = null;
        this.updateDefinitionList();
        this.updateDefinitionEditor();
    },

    spriteButton(label, action) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", action);
        return button;
    },

    openSpriteDefinition(id) {
        this.textureSectionType = "sprite";
        this.definitionEditing.type = "sprite";
        if (id !== undefined) this.definitionEditing.selectedIds.sprite = id;
        this.setRadioControlValue("texture-type", "sprite");
        if (! document.getElementById("tabImages").checked && this.openEditorDestination) this.openEditorDestination("tabImages");
        else document.getElementById("tabImages").checked = true;
        this.moveDefinitionWorkspace("visual");
        this.updateTextureTypePanels();
        this.updateDefinitionList();
        this.updateDefinitionEditor();
        return true;
    },

    appendSpriteWorkspace(host, sprite) {
        this.renderSpriteWorkspace(host, sprite);
    },

    getSpriteProblems() {
        const scriptProblems = this.world.getMoveScriptReferences(null, "sprite").filter(reference => ! this.world.getSpriteDefinition(reference.moveId)).map(reference => ({
            owner: reference.owner, path: reference.path,
            diagnostic: { code: "SPRITE_REFERENCE", message: `BAStard references missing Sprite '${reference.moveId}'. Update the Sprite ID in the script.`, source: reference.source }, diagnosticOrdinal: 0,
        }));
        return [...scriptProblems, ...this.world.getSpriteDefinitions().flatMap(sprite => this.world.getSpriteDefinitionErrors(sprite).map(message => ({
            path: `spriteDefinitions.${sprite.id}`, owner: { kind: "sprite", id: sprite.id },
            diagnostic: { severity: "error", message }, diagnosticOrdinal: 0,
        })))];
    },
});
