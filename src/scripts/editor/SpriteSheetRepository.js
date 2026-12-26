"use strict";

/* Sheets own images; Sprites own layout and behavior. Working copies never enter packages. */
const spriteEditorSaveChange = Editor.saveDefinitionChange;
const spriteEditorDefinitions = Editor.getDefinitionsForType;
Object.assign(Editor, {
    spriteDrafts: new Map(),
    spriteSheetSelection: new Set(),
    spriteSheetSuggestions: [],

    // Working copies are editor-only. Save, Test and dirty state use committed data.
    revalidateSpriteDrafts() {},

    getAuthoredWorldData() { return this.world.toData(); },

    getDefinitionsForType(type) { return spriteEditorDefinitions.call(this, type); },

    saveDefinitionChange(definition, change) {
        if (this.getActiveDefinitionType() !== "sprite") return spriteEditorSaveChange.call(this, definition, change);
        this.cancelSpriteSheetPicker?.(this.spriteWorkspaceState);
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

    releaseUnusedSpriteSheetSource(src) {
        if (! src) return;
        const seen = new WeakSet();
        const usesSource = value => {
            if (! value || typeof value !== "object" || seen.has(value)) return false;
            seen.add(value);
            return value.src === src || Object.values(value).some(usesSource);
        };
        const collections = typeof TardQuestWorldPackage !== "undefined"
            ? Object.keys(TardQuestWorldPackage.collectionFolders)
            : ["spriteSheetDefinitions", "portraitDefinitions", "textureDefinitions", "backgroundDefinitions"];
        if (collections.some(key => usesSource(this.world[key]))) return;
        const store = this.worldFileEditing?.assetStore;
        const asset = store?.entries().find(asset => asset.url === src);
        if (asset) store.remove(asset.path);
    },

    removeEditorSpriteSheet(id) {
        const source = this.world.getSpriteSheetDefinition(id)?.src;
        const draftUsages = [...this.spriteDrafts.values()].filter(sprite => sprite.lods.some(lod => lod.sheetId === id));
        if (draftUsages.length || ! this.world.removeSpriteSheetDefinition(id)) {
            window.alert(draftUsages.length ? `Sheet is used by unfinished Sprites: ${draftUsages.map(sprite => sprite.id).join(", ")}.` : this.world.lastSpriteError);
            return false;
        }
        this.releaseUnusedSpriteSheetSource(source);
        this.imageDefinitionEditing.sourceHandles.delete(`spriteSheet:${id}`);
        this.spriteSheetSelection.delete(id);
        return true;
    },

    proposeSpritesFromSheets(sheets) {
        const groups = new Map();
        const proposals = [];
        for (const sheet of sheets) {
            const path = sheet.sourcePath || sheet.name || sheet.id;
            const slash = path.lastIndexOf("/");
            const folder = path.slice(0, slash + 1);
            const stem = path.slice(slash + 1).replace(/\.[^.]+$/, "");
            const match = stem.match(/^(.*?)(?:[-_ ]?)(near|mid|far)$/i);
            if (match && (folder || match[1])) {
                const key = `${folder}${match[1]}`;
                if (! groups.has(key)) groups.set(key, []);
                groups.get(key).push({ sheet, rank: ["near", "mid", "far"].indexOf(match[2].toLowerCase()) });
            } else proposals.push({ name: this.spriteNameFromPath(stem), sheetIds: [sheet.id] });
        }
        for (const [key, entries] of groups) {
            const ambiguous = new Set(entries.map(entry => entry.rank)).size !== entries.length || entries.length < 2;
            if (ambiguous) {
                for (const { sheet } of entries) proposals.push({ name: this.spriteNameFromPath(sheet.name), sheetIds: [sheet.id], note: "Ambiguous distance group; kept separate." });
            } else proposals.push({ name: this.spriteNameFromPath(key.replace(/\/$/, "").split("/").at(-1)), sheetIds: entries.sort((a, b) => a.rank - b.rank).map(entry => entry.sheet.id) });
        }
        return proposals;
    },

    spriteNameFromPath(path) {
        return String(path).replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\b\w/g, character => character.toUpperCase());
    },

    // Pure proposal: all context is supplied by the caller, with no World writes or UI state.
    inferSpriteFrameLayout({ sheets, directional = false, sprite = null, contextSheets = [], preferredRowCount = null, preferredAspectRatio = 1, frameLayouts = {} }) {
        const columns = (sprite?.type ?? "billboard") === "billboard" && directional ? 8 : 1;
        const positiveInteger = value => Number.isInteger(value) && value > 0;
        const requiredRows = Math.max(1, ...Object.values(sprite?.animations ?? {}).map(animation =>
            Number.isInteger(animation.firstFrame) && positiveInteger(animation.frameCount) ? animation.firstFrame + animation.frameCount : 1));
        const contextRows = (sprite?.lods ?? []).flatMap(lod => {
            const sheet = contextSheets.find(sheet => sheet.id === lod.sheetId);
            const rows = sheet?.height / lod.frameHeight;
            return sheet && positiveInteger(lod.frameWidth) && sheet.width / lod.frameWidth === columns && positiveInteger(rows) && rows >= requiredRows ? [rows] : [];
        });
        const common = counts => counts.length && counts.every(count => count === counts[0]) ? counts[0] : null;
        const knownRows = common(contextRows);
        const chosenRows = knownRows ?? preferredRowCount;
        const warnings = [];
        let manualChoiceRequired = false;
        const layouts = sheets.map(sheet => {
            const authored = Object.hasOwn(frameLayouts, sheet.id) ? frameLayouts[sheet.id] : {};
            const width = sheet.width / columns;
            let frameWidth = positiveInteger(width) ? width : 0;
            let frameHeight = 0, reason;
            if (chosenRows !== null) {
                const height = sheet.height / chosenRows;
                frameHeight = positiveInteger(chosenRows) && positiveInteger(height) ? height : 0;
                reason = knownRows !== null ? "Existing Sprite row layout" : "Chosen animation-row layout";
            } else {
                const squareHeight = frameWidth / preferredAspectRatio;
                if (positiveInteger(squareHeight) && positiveInteger(sheet.height / squareHeight) && sheet.height / squareHeight >= requiredRows) {
                    frameHeight = squareHeight;
                    reason = "Square-frame suggestion (inferred, editable)";
                } else {
                    const height = sheet.height / requiredRows;
                    frameHeight = positiveInteger(height) ? height : 0;
                    reason = "Frame layout needs review; conservative animation-row layout";
                    manualChoiceRequired = true;
                    warnings.push(`${sheet.name ?? sheet.id}: Frame layout needs review. Choose a frame height or row count; image dimensions do not establish the intended frames.`);
                }
            }
            if (Object.keys(authored).length) reason = `Author override (suggested ${frameWidth || "?"} × ${frameHeight || "?"}px); remaining fields inferred`;
            if (Object.hasOwn(authored, "frameWidth")) frameWidth = authored.frameWidth;
            if (Object.hasOwn(authored, "frameHeight")) frameHeight = authored.frameHeight;
            const observedColumns = positiveInteger(frameWidth) ? sheet.width / frameWidth : 0;
            const rows = positiveInteger(frameHeight) ? sheet.height / frameHeight : 0;
            const valid = positiveInteger(frameWidth) && positiveInteger(frameHeight) && observedColumns === columns && positiveInteger(rows) && rows >= requiredRows &&
                (chosenRows === null || rows === chosenRows);
            if (! valid) {
                manualChoiceRequired = true;
                warnings.push(`${sheet.name ?? sheet.id}: Frame layout needs review; use exactly ${columns} column(s), integral frames and ${chosenRows ?? `at least ${requiredRows}`} animation rows.`);
            }
            return { sheetId: sheet.id, frameWidth, frameHeight, columns: observedColumns, rows, reason, valid };
        });
        const sharedRows = common(layouts.map(layout => layout.rows));
        const compatible = layouts.length > 0 && layouts.every(layout => layout.valid) && sharedRows !== null;
        if (layouts.length > 1 && sharedRows === null) {
            manualChoiceRequired = true;
            warnings.push(`Frame layout needs review: distance variants have different row counts (${layouts.map(layout => `${layout.sheetId}: ${layout.rows}`).join(", ")}). Adjust frame heights to match.`);
        }
        const resolutions = layouts.filter(layout => layout.valid).map(layout => `${layout.frameWidth}x${layout.frameHeight}`);
        if (new Set(resolutions).size < resolutions.length) warnings.push("Some sheets have identical frame resolution. Resolution alone cannot determine which belongs nearer; review the distance order.");
        return { layouts, compatible, sharedRows: compatible ? sharedRows : null, warnings, manualChoiceRequired };
    },

    spriteCreationFrameLayout(sheet, options = {}) {
        const proposal = this.inferSpriteFrameLayout({ sheets: [sheet], directional: options.directional,
            sprite: { type: options.type ?? "billboard", animations: options.animations ?? {} },
            preferredRowCount: options.preferredRowCount, frameLayouts: options.frameLayouts });
        const { sheetId, frameWidth, frameHeight } = proposal.layouts[0];
        return { sheetId, frameWidth, frameHeight };
    },

    orderSpriteSheetsForCreation(ids, options = {}) {
        // This is an initial suggestion only. Callers retain subsequent manual order.
        const rank = sheet => {
            const match = String(sheet?.sourcePath ?? sheet?.name ?? sheet?.id).replace(/\.[^.]+$/, "").match(/(?:^|[-_ /])(near|mid|middle|far)$/i);
            return match ? ({ near: 0, mid: 1, middle: 1, far: 2 })[match[1].toLowerCase()] : 1;
        };
        return ids.map((id, index) => {
            const sheet = this.world.getSpriteSheetDefinition(id);
            const frame = sheet ? this.spriteCreationFrameLayout(sheet, options) : {};
            const valid = Number.isInteger(frame.frameWidth) && frame.frameWidth > 0 && Number.isInteger(frame.frameHeight) && frame.frameHeight > 0;
            return { id, index, sheet, width: valid ? frame.frameWidth : 0, height: valid ? frame.frameHeight : 0 };
        }).sort((a, b) => b.width * b.height - a.width * a.height || b.width - a.width || b.height - a.height || rank(a.sheet) - rank(b.sheet) || a.index - b.index)
            .map(entry => entry.id);
    },

    prepareSpriteCreationRows(rows, options = {}) {
        const reserved = new Set([...this.world.getSpriteDefinitions().map(sprite => sprite.id), ...this.spriteDrafts.keys()]);
        const sprites = [], errors = [];
        for (const row of rows) {
            const name = String(row.name ?? "").trim();
            const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "sprite";
            let id = base, suffix = 2;
            while (reserved.has(id)) id = `${base}_${suffix++}`;
            reserved.add(id);
            if (! name) errors.push("Enter a name for every Sprite.");
            const sprite = { ...this.createSpriteDefaults(), id, name, directional: Boolean(options.directional) };
            if (options.type) sprite.type = options.type;
            if (options.plane) sprite.plane = options.plane;
            if (options.animations) sprite.animations = structuredClone(options.animations);
            if (options.defaultAnimation) sprite.defaultAnimation = options.defaultAnimation;
            const proposal = this.inferSpriteFrameLayout({ sheets: row.ids.map(id => this.world.getSpriteSheetDefinition(id)).filter(Boolean),
                directional: sprite.directional, sprite, preferredRowCount: row.preferredRowCount ?? options.preferredRowCount, frameLayouts: options.frameLayouts });
            if (! proposal.compatible) errors.push(...proposal.warnings);
            if (! options.animations && Object.hasOwn(sprite.animations, sprite.defaultAnimation)) {
                const initial = sprite.animations[sprite.defaultAnimation];
                if (options.useAllRows && proposal.sharedRows) initial.frameCount = proposal.sharedRows;
                if (options.initialAnimationDurationMs !== undefined) initial.frameDurationMs = options.initialAnimationDurationMs;
                if (options.initialAnimationLoop !== undefined) initial.loop = options.initialAnimationLoop;
            }
            sprite.lods = row.ids.map(sheetId => {
                const sheet = this.world.getSpriteSheetDefinition(sheetId);
                if (! sheet) return { sheetId, frameWidth: 0, frameHeight: 0 };
                if (sprite.directional && sheet.width % 8) errors.push(`${sheet.name ?? sheet.id}: width ${sheet.width} must divide exactly into eight view columns.`);
                const { frameWidth, frameHeight } = proposal.layouts.find(layout => layout.sheetId === sheetId);
                return { sheetId, frameWidth, frameHeight };
            });
            errors.push(...this.world.getSpriteDefinitionErrors(sprite));
            sprites.push(sprite);
        }
        if (! rows.length) errors.push("Select at least one Sprite Sheet.");
        return { sprites, errors };
    },

    prepareSpriteCreation(ids, name = "New Sprite", options = {}) {
        const rows = options.oneEach ? ids.map(id => ({ ids: [id], name: this.spriteNameFromPath(this.world.getSpriteSheetDefinition(id)?.name ?? id) })) : [{ ids, name }];
        return this.prepareSpriteCreationRows(rows, options);
    },

    commitSpriteCreation(candidates) {
        const errors = [], ids = new Set();
        for (const sprite of candidates) {
            if (ids.has(sprite.id) || this.world.getSpriteDefinition(sprite.id) || this.spriteDrafts.has(sprite.id)) errors.push(`Sprite ID ${sprite.id} is already in use. Review the generated IDs again.`);
            ids.add(sprite.id);
            errors.push(...this.world.getSpriteDefinitionErrors(sprite));
        }
        if (! candidates.length) errors.push("No Sprites to create.");
        if (errors.length) return { sprites: [], errors };
        try {
            for (const sprite of candidates) {
                if (! this.world.setSpriteDefinition(sprite)) throw new Error(this.world.lastSpriteError || `Could not create Sprite ${sprite.id}.`);
            }
            return { sprites: candidates, errors: [] };
        } catch (error) {
            // IDs were reserved above and none existed before this synchronous batch.
            // Remove even a failing setter's partial write, leaving existing data intact.
            for (const id of ids) delete this.world.spriteDefinitions[id];
            return { sprites: [], errors: [`No Sprites were created. ${error.message}`] };
        }
    },

    createSpriteFromSheets(ids, name = "New Sprite", options = {}) {
        const prepared = this.prepareSpriteCreation(ids, name, options);
        if (prepared.errors.length) { this.world.lastSpriteError = prepared.errors.join("\n"); return null; }
        const result = this.commitSpriteCreation(prepared.sprites);
        if (result.errors.length) this.world.lastSpriteError = result.errors.join("\n");
        return result.sprites[0] ?? null;
    },

    spriteButton(label, action) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = label;
        button.addEventListener("click", action);
        return button;
    },

    appendSpriteSheetLibrary(host) {
        // The canonical browser is mounted in the collection pane, never the inspector.
        this.renderSheetCollection?.();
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

    appendSpriteSheetEditor(host, sheet) {
        const info = document.createElement("p");
        info.textContent = `${sheet.sourcePath ?? sheet.name} · ${sheet.width}×${sheet.height}px · ${sheet.byteSize ?? 0} bytes. Reimporting the same source path updates this sheet without changing its ID.`;
        const image = document.createElement("img");
        image.className = "sprite-sheet-source-preview";
        image.src = sheet.src; image.alt = sheet.name;
        host.append(info, image, this.createImageDefinitionSourceControls("spriteSheet", sheet));
        const remove = this.spriteButton("Delete Sprite Sheet", () => this.deleteSelectedDefinition());
        const users = this.world.getSpriteDefinitions().filter(sprite => sprite.lods.some(lod => lod.sheetId === sheet.id));
        remove.disabled = users.length > 0;
        remove.title = users.length ? "Remove this sheet from its consuming Sprites before deleting it." : "Delete unused source sheet";
        host.append(remove);
        for (const sprite of this.getDefinitionsForType("sprite").filter(sprite => sprite.lods?.some(lod => lod.sheetId === sheet.id))) {
            host.append(this.spriteButton(`Used by ${sprite.name ?? sprite.id}`, () => this.navigateResource ? this.navigateResource("sprite", sprite.id) : this.openSpriteDefinition(sprite.id)));
        }

    },

    reviewSpriteSheetAssignment(ids, commit, options = {}) {
        ids = ids.filter(id => this.world.getSpriteSheetDefinition(id));
        if (! ids.length) return;
        if (ids.length === 1 && ! options.alwaysReview) { commit(ids); return; }

        const dialog = document.createElement("dialog");
        const title = document.createElement("h3");
        title.textContent = "Review distance variants — closest to farthest";
        const list = document.createElement("ol");
        const render = () => {
            list.replaceChildren();
            ids.forEach((id, index) => {
                const row = document.createElement("li");
                row.append(this.world.getSpriteSheetDefinition(id).sourcePath ?? id);
                for (const [label, offset] of [["Move Up", -1], ["Move Down", 1]]) {
                    const button = this.spriteButton(label, () => {
                        [ids[index], ids[index + offset]] = [ids[index + offset], ids[index]];
                        render();
                    });
                    button.disabled = index + offset < 0 || index + offset >= ids.length;
                    row.append(button);
                }
                list.append(row);
            });
        };
        render();
        dialog.append(title, list, this.spriteButton("Assign Sheets", () => { dialog.close(); dialog.remove(); commit(ids); }), this.spriteButton("Cancel", () => { dialog.close(); dialog.remove(); }));
        document.body.append(dialog); dialog.showModal();
        dialog.addEventListener("cancel", () => dialog.remove(), { once: true });
    },

    inferSpriteSlot(sprite, sheet, old = null) {
        const proposal = this.inferSpriteFrameLayout({ sheets: [sheet], directional: sprite.directional, sprite,
            contextSheets: this.world.getSpriteSheetDefinitions() });
        const { frameWidth, frameHeight, columns, rows } = proposal.layouts[0];
        const valid = old && Number.isInteger(old.frameWidth) && old.frameWidth > 0 && Number.isInteger(old.frameHeight) && old.frameHeight > 0 &&
            sheet.width / old.frameWidth === columns && sheet.height / old.frameHeight === rows;
        return { sheetId: sheet.id, frameWidth: valid ? old.frameWidth : frameWidth, frameHeight: valid ? old.frameHeight : frameHeight };
    },

    assignSpriteSheets(sprite, ids, index = null) {
        this.saveDefinitionChange(sprite, next => {
            const slots = ids.map((id, offset) => this.inferSpriteSlot(next, this.world.getSpriteSheetDefinition(id), index === null ? null : next.lods[index + offset]));
            const state = this.spriteWorkspaceState;
            if (state?.id === next.id && index !== null && state.slotStates[index]) {
                const slot = slots[0];
                state.slotStates[index].layoutNotice = `Suggested ${slot.frameWidth} × ${slot.frameHeight}px frames from the assigned image and Sprite row layout. Editable below; animations are preserved.`;
            }
            if (index !== null) next.lods.splice(index, 1, ...slots);
            else if (next.lods.length === 1 && ! next.lods[0].sheetId) next.lods = slots;
            else next.lods.push(...slots);
        });
    },

    spriteDropTarget(element, action) {
        element.classList.add("sprite-drop-target");
        element.ondragover = event => { event.preventDefault(); event.stopPropagation(); element.classList.add("sprite-drop-active"); };
        element.ondragleave = () => element.classList.remove("sprite-drop-active");
        element.ondrop = event => {
            event.preventDefault(); event.stopPropagation(); element.classList.remove("sprite-drop-active");
            const sheets = event.dataTransfer.getData("application/x-tardquest-sheets");
            const slot = event.dataTransfer.getData("application/x-tardquest-slot");
            try { action(sheets ? JSON.parse(sheets) : null, slot === "" ? null : Number(slot)); }
            catch (error) { window.alert(error.message); }
        };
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
