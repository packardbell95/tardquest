"use strict";

/** Assemble sprites from independently stored World Images. */
Object.assign(Editor, {
    spriteWorkspaceState: null,

    renderSpriteWorkspace(host, sprite) {
        this.clearDefinitionPreviews();
        host.replaceChildren();
        if (!sprite) {
            host.textContent = "Create a Sprite and assign Images to its " +
                "animation frames. Import Images first under Visuals → Images.";
            return;
        }
        const root = document.createElement("div");
        root.className = "sprite-composition-layout";
        const inspector = document.createElement("div");
        inspector.className = "sprite-composition-inspector";
        const preview = document.createElement("aside");
        preview.className = "sprite-composition-preview";
        root.append(inspector, preview);
        host.append(root);
        const state = { id: sprite.id, sprite, root, inspector, preview };
        this.spriteWorkspaceState = state;
        if (sprite.directional) {
            const active = this.spriteDirectionalActiveTarget;
            const frame = active?.spriteId === sprite.id &&
                sprite.lods[active.lodIndex]?.frames?.[
                    active.animationName]?.[active.frameIndex];
            const lodExpanded = frame && (
                this.spriteLodOpenStates?.get(
                    `${sprite.id}:${active.lodIndex}`) ??
                active.lodIndex === 0);
            const expanded = lodExpanded && this.isSpriteFrameExpanded(
                sprite.id, active.lodIndex, active.animationName,
                active.frameIndex);
            if (!expanded || !frame.directions?.[active.directionIndex]) {
                this.spriteDirectionalActiveTarget =
                    this.spriteDirectionalClearedForSpriteId === sprite.id
                        ? null
                        : this.findFirstExpandedSpriteDirectionalTarget(
                            sprite);
            }
        }
        const errors = this.world.getSpriteDefinitionErrors(sprite);
        const title = document.createElement("h2");
        title.textContent = sprite.name;
        const status = document.createElement("output");
        status.className = "sprite-validation";
        status.id = "spriteValidationSummary";
        status.setAttribute("aria-live", "polite");
        status.dataset.invalid = String(errors.length > 0);
        status.textContent = errors.length ? errors.join(" ") :
            "All frames reference World Images.";
        const actions = document.createElement("div");
        actions.className = "sprite-working-actions";
        const pending = this.spriteDrafts.has(sprite.id);
        if (pending) {
            const apply = this.spriteButton(
                this.world.getSpriteDefinition(sprite.id) ?
                    "Apply Changes" : "Create Sprite",
                () => this.applySpriteWorkingCopy(sprite.id));
            apply.disabled = errors.length > 0;
            const cancel = this.spriteButton("Discard changes",
                () => this.discardSpriteWorkingCopy(sprite.id));
            actions.append(apply, cancel);
        }
        inspector.append(title, status, actions);
        const identity = this.spriteFieldset(inspector, "Identity");
        const id = document.createElement("input");
        id.type = "text";
        id.value = sprite.id;
        id.setAttribute("aria-label", "Sprite ID");
        id.onchange = () => {
            const next = id.value.trim();
            if (!this.renameDefinition(sprite.id, next)) {
                id.setCustomValidity("Enter an unused Sprite ID.");
                id.reportValidity();
                return;
            }
            this.definitionEditing.selectedIds.sprite = next;
            this.updateDefinitionList();
            this.updateDefinitionEditor();
        };
        identity.append(this.createDefinitionControl("ID", id));
        this.spriteInput(state, identity, "Name", sprite.name,
            value => value.trim() || sprite.name,
            next => { next.name = next.__value; }, "text");

        const rendering = this.spriteFieldset(inspector, "Rendering");
        this.spriteSelect(state, rendering, "Type", sprite.type,
            ["billboard", "surface"], (next, value) => {
                next.type = value;
                if (value === "surface") {
                    next.directional = false;
                    next.plane ??= "floor";
                    for (const lod of next.lods) {
                        for (const [name, frames] of Object.entries(
                            lod.frames)) {
                            lod.frames[name] = frames.map(frame =>
                                frame.directions?.[0] ?? frame);
                        }
                    }
                }
            });
        if (sprite.type === "surface") {
            this.spriteSelect(state, rendering, "Plane", sprite.plane,
                ["floor", "ceiling", "wall"],
                (next, value) => { next.plane = value; });
        }
        this.spriteSelect(state, rendering, "Directional", String(
            sprite.directional), ["false", "true"], (next, value) => {
                next.directional = value === "true";
                for (const lod of next.lods) {
                    for (const [name, frames] of Object.entries(lod.frames)) {
                        lod.frames[name] = frames.map(frame =>
                            next.directional ? {
                                directions: Array.from({ length: 8 }, () =>
                                    { return { imageId: frame.imageId ??
                                        frame.directions?.[0]?.imageId ?? "" }; })
                            } : frame.directions?.[0] ?? frame);
                    }
                }
            });
        for (const [key, label] of [
            ["worldWidth", "World width (cells)"],
            ["worldHeight", "World height (cells)"],
            ["depthOffset", "Depth offset (cells)"],
        ]) {
            this.spriteInput(state, rendering, label, sprite[key],
                Number, next => { next[key] = next.__value; }, "number");
        }
        this.spriteSelect(state, rendering, "Default Animation",
            sprite.defaultAnimation, Object.keys(sprite.animations),
            (next, value) => { next.defaultAnimation = value; });

        if (sprite.directional) {
            const repair = this.spriteFieldset(inspector,
                "Earlier directional assignments");
            const explanation = document.createElement("p");
            explanation.className = "sprite-directional-repair-note";
            explanation.textContent = "Only if images were assigned using " +
                "the original Stage 8 compass: its left and right views " +
                "were reversed. This swaps those assignments in every " +
                "animation and distance variant. Do not use it on " +
                "Sprites whose directions already render correctly.";
            const fixButton = this.spriteButton(
                "Correct earlier reversed assignments", () => {
                    if (!window.confirm(
                        "Reverse this Sprite's left/right directional " +
                        "Image assignments in every animation, frame, " +
                        "and distance variant? This is only for Sprites " +
                        "authored with the earlier Stage 8 compass."
                    )) {
                        return;
                    }
                    this.saveDefinitionChange({ id: state.id }, next => {
                        this.reverseSpriteDirectionalAssignments(next);
                    });
                });
            repair.append(explanation, fixButton);
        }

        const animations = this.spriteFieldset(inspector, "Animations");
        const animationNames = Object.keys(sprite.animations);
        for (const [name, animation] of Object.entries(sprite.animations)) {
            const row = document.createElement("div");
            row.className = "sprite-animation-row";
            const heading = document.createElement("strong");
            heading.className = "sprite-animation-name";
            heading.textContent = name;
            if (name === sprite.defaultAnimation) {
                heading.title = "Default animation";
            }
            const duration = document.createElement("label");
            duration.className = "sprite-animation-setting";
            duration.textContent = "Frame duration (ms)";
            const durationInput = document.createElement("input");
            durationInput.type = "number";
            durationInput.min = "0.000001";
            durationInput.step = "any";
            durationInput.value = String(animation.frameDurationMs);
            durationInput.setAttribute("aria-label",
                `${name} frame duration (ms)`);
            durationInput.onchange = () => {
                if (!durationInput.reportValidity()) {
                    return;
                }
                this.saveDefinitionChange({ id: state.id }, next => {
                    next.animations[name].frameDurationMs =
                        Number(durationInput.value);
                });
            };
            duration.append(durationInput);
            const loopLabel = document.createElement("label");
            loopLabel.className = "sprite-animation-loop";
            const loop = document.createElement("input");
            loop.type = "checkbox";
            loop.checked = animation.loop;
            loop.setAttribute("aria-label", `${name} loop`);
            loop.onchange = () => this.saveDefinitionChange(
                { id: state.id }, next => {
                    next.animations[name].loop = loop.checked;
                });
            loopLabel.append(loop, "Loop");
            row.append(heading, duration, loopLabel);
            if (animationNames.length > 1) {
                const remove = this.spriteButton("×", () => {
                    const confirmed = window.confirm(
                        `Delete animation "${name}" and all its frames?`);
                    if (!confirmed) {
                        return;
                    }
                    this.saveDefinitionChange({ id: state.id }, next => {
                        delete next.animations[name];
                        for (const lod of next.lods) {
                            delete lod.frames[name];
                        }
                        if (next.defaultAnimation === name) {
                            next.defaultAnimation =
                                Object.keys(next.animations)[0];
                        }
                    });
                });
                remove.className = "sprite-frame-remove " +
                    "sprite-animation-delete";
                remove.title = `Delete animation ${name}`;
                remove.setAttribute("aria-label", `Delete animation ${name}`);
                row.append(remove);
            }
            animations.append(row);
        }
        const addAnimation = this.spriteButton("Add animation", () => {
            const name = window.prompt("Animation name", "hurt")?.trim();
            if (!name || !/^[A-Za-z0-9_-]+$/.test(name) ||
                Object.hasOwn(sprite.animations, name)) {
                return;
            }
            this.saveDefinitionChange({ id: state.id }, next => {
                next.animations[name] = {
                    frameDurationMs: 100, loop: false,
                };
                for (const lod of next.lods) {
                    const initial = lod.frames[next.defaultAnimation]?.[0];
                    lod.frames[name] = [structuredClone(initial ??
                        SpriteFrameEditing.frameFromImage("",
                            next.directional))];
                }
            });
        });
        animations.append(addAnimation);

        const library = this.spriteFieldset(inspector, "Image library");
        this.appendSpriteImageLibrary(library, state, sprite);

        const variants = this.spriteFieldset(inspector, "Distance variants");
        sprite.lods.forEach((lod, lodIndex) => {
            const variant = document.createElement("details");
            const openStates = this.spriteLodOpenStates ??= new Map();
            const openKey = `${state.id}:${lodIndex}`;
            variant.open = openStates.has(openKey) ?
                openStates.get(openKey) : lodIndex === 0;
            variant.addEventListener("toggle", () => {
                if (!variant.isConnected) {
                    return;
                }
                openStates.set(openKey, variant.open);
                const active = this.spriteDirectionalActiveTarget;
                if (!variant.open && active?.spriteId === state.id &&
                    active.lodIndex === lodIndex) {
                    this.clearSpriteDirectionalTarget(state);
                }
            });
            const summary = document.createElement("summary");
            summary.textContent = sprite.lods.length === 1 ?
                "All distances" : `LOD ${lodIndex + 1}`;
            variant.append(summary);
            for (const name of Object.keys(sprite.animations)) {
                const group = document.createElement("fieldset");
                const legend = document.createElement("legend");
                legend.textContent = name;
                group.append(legend);
                const frames = lod.frames[name] ?? [];
                (frames).forEach((frame, frameIndex) => {
                    const row = document.createElement("div");
                    row.className = "sprite-image-frame-row";
                    row.dataset.frameIndex = String(frameIndex);
                    const heading = document.createElement("div");
                    heading.className = "sprite-frame-heading";
                    const handle = document.createElement("span");
                    handle.className = "sprite-frame-drag-handle";
                    handle.draggable = true;
                    handle.tabIndex = 0;
                    handle.title = "Drag to reorder this frame";
                    handle.setAttribute("aria-label",
                        `Drag frame ${frameIndex + 1} to reorder`);
                    handle.textContent = "⠿";
                    handle.ondragstart = event => {
                        event.dataTransfer.setData(
                            "application/x-tardquest-frame", JSON.stringify({
                                spriteId: state.id, name, frameIndex,
                            }));
                        event.dataTransfer.effectAllowed = "move";
                    };
                    const body = document.createElement("div");
                    body.className = "sprite-frame-body";
                    this.spriteFrameBodyIdCounter ??= 0;
                    const bodyId = `sprite-frame-body-${
                        ++this.spriteFrameBodyIdCounter}`;
                    body.id = bodyId;
                    const expanded = this.isSpriteFrameExpanded(
                        state.id, lodIndex, name, frameIndex);
                    body.hidden = !expanded;
                    const toggle = document.createElement("button");
                    toggle.type = "button";
                    toggle.className = "sprite-frame-toggle";
                    toggle.setAttribute("aria-controls", bodyId);
                    toggle.setAttribute("aria-expanded", String(expanded));
                    toggle.title = "Expand or collapse this frame";
                    const chevron = document.createElement("span");
                    chevron.className = "sprite-frame-chevron";
                    chevron.setAttribute("aria-hidden", "true");
                    chevron.textContent = "▾";
                    const label = document.createElement("span");
                    label.textContent = `Frame ${frameIndex + 1}`;
                    toggle.append(chevron, label);
                    toggle.onclick = () => {
                        const nextExpanded = body.hidden;
                        body.hidden = !nextExpanded;
                        toggle.setAttribute("aria-expanded",
                            String(nextExpanded));
                        this.setSpriteFrameExpanded(state.id, lodIndex,
                            name, frameIndex, nextExpanded);
                        const active = this.spriteDirectionalActiveTarget;
                        const isActive = active?.spriteId === state.id &&
                            active.lodIndex === lodIndex &&
                            active.animationName === name &&
                            active.frameIndex === frameIndex;
                        if (!nextExpanded && isActive) {
                            this.clearSpriteDirectionalTarget(state);
                        }
                        if (nextExpanded && sprite.directional && !active) {
                            this.activateSpriteDirectionalTarget(state, {
                                lodIndex, animationName: name, frameIndex,
                                directionIndex:
                                    this.getSelectedDirectionalFrameViewIndex(
                                        state.id, lodIndex, name,
                                        frameIndex, frame),
                            });
                        }
                    };
                    heading.append(handle, toggle);
                    const actions = document.createElement("div");
                    actions.className = "sprite-frame-actions";
                    const move = (label, destination) => {
                        const button = this.spriteButton(label, () =>
                            this.saveDefinitionChange({ id: state.id },
                                next => SpriteFrameEditing.move(
                                    next, name, frameIndex, destination)));
                        button.disabled = destination < 0 ||
                            destination >= frames.length;
                        button.setAttribute("aria-label",
                            `${label === "↑" ? "Move up" : "Move down"} ` +
                            `frame ${frameIndex + 1} of ${name}`);
                        actions.append(button);
                    };
                    move("↑", frameIndex - 1);
                    move("↓", frameIndex + 1);
                    const duplicate = this.spriteButton("Duplicate", () =>
                        this.saveDefinitionChange({ id: state.id }, next =>
                            SpriteFrameEditing.duplicate(next, name,
                                frameIndex)));
                    duplicate.setAttribute("aria-label",
                        `Duplicate frame ${frameIndex + 1} of ${name}`);
                    actions.append(duplicate);
                    if (frames.length > 1) {
                        const remove = this.spriteButton("×", () =>
                            this.saveDefinitionChange({ id: state.id }, next =>
                                SpriteFrameEditing.remove(next, name,
                                    frameIndex)));
                        remove.className = "sprite-frame-remove";
                        remove.title = `Remove frame ${frameIndex + 1} of ${name}`;
                        remove.setAttribute("aria-label",
                            `Remove frame ${frameIndex + 1} of ${name}`);
                        actions.append(remove);
                    }
                    heading.append(actions);
                    row.append(heading);
                    if (sprite.directional) {
                        body.append(this.renderDirectionalSpriteFrameEditor(
                            state,
                            sprite,
                            lodIndex,
                            name,
                            frameIndex,
                            frame,
                        ));
                    } else {
                        const views = [frame];
                        const pickers = document.createElement("div");
                        pickers.className = "sprite-frame-image-selectors";
                        views.forEach((view, directionIndex) => {
                            const picker = this.spriteImagePicker(
                                view?.imageId ?? "", imageId =>
                                    this.saveDefinitionChange({ id: state.id },
                                        next => {
                                            const target = next.lods[lodIndex]
                                                .frames[name][frameIndex];
                                            if (next.directional) {
                                                target.directions[directionIndex]
                                                    .imageId = imageId;
                                            } else {
                                                target.imageId = imageId;
                                            }
                                        }));
                            picker.setAttribute("aria-label", sprite.directional
                                ? `Frame ${frameIndex + 1}, view ${directionIndex + 1}`
                                : `Frame ${frameIndex + 1} Image`);
                            pickers.append(picker);
                        });
                        body.append(pickers);
                        this.spriteFrameDropTarget(row, state, name,
                            frameIndex, lodIndex);
                    }
                    row.append(body);
                    group.append(row);
                });
                const add = this.spriteButton("Add frame", () =>
                    this.saveDefinitionChange({ id: state.id }, next =>
                        SpriteFrameEditing.insert(next, name,
                            next.lods[0].frames[name].length)));
                if (lodIndex > 0) {
                    add.disabled = true;
                    add.title = "Add frames in the first LOD to " +
                        "keep distance variants synchronized.";
                }
                group.append(add);
                // Directional Images must be dropped on an exact view.
                // The group-level drop handler would insert an extra frame.
                if (lodIndex === 0 && !sprite.directional) {
                    this.spriteFrameDropTarget(group, state, name,
                        frames.length, lodIndex);
                }
                variant.append(group);
            }
            if (sprite.lods.length > 1) {
                const removeLod = this.spriteButton("Remove LOD", () =>
                    this.saveDefinitionChange({ id: state.id }, next => {
                        next.lods.splice(lodIndex, 1);
                    }));
                variant.append(removeLod);
            }
            variants.append(variant);
        });
        variants.append(this.spriteButton("Add distance variant", () =>
            this.saveDefinitionChange({ id: state.id }, next => {
                next.lods.push(structuredClone(next.lods.at(-1)));
            })));
        this.appendSpriteExport(inspector, state, sprite);
        this.appendSpriteUsage?.(inspector, sprite);
        this.appendSpriteRendererPreview(preview, sprite, errors);
        if (sprite.directional) {
            const active = this.spriteDirectionalActiveTarget;
            if (active) {
                this.spritePreviewView?.setAnimation?.(
                    active.animationName);
                this.spritePreviewView?.setFacing?.(
                    active.directionIndex);
            }
            this.updateSpriteDirectionalTarget(state);
        }
    },

    appendSpriteExport(parent, state, sprite) {
        const section = this.spriteFieldset(parent, "Export Sprite");
        const note = document.createElement("p");
        note.className = "sprite-export-hint";
        note.textContent = "Export authored Image frames as a PNG sheet or " +
            "individual PNGs. Exports do not modify this World.";
        const controls = document.createElement("div");
        controls.className = "sprite-export-controls";
        const selector = (label, entries) => {
            const container = document.createElement("label");
            container.textContent = label;
            const select = document.createElement("select");
            for (const [value, name] of entries) {
                select.append(new Option(name, String(value)));
            }
            container.append(select);
            controls.append(container);
            return select;
        };
        const animation = selector("Animation", [
            ["*", "All animations"],
            ...Object.keys(sprite.animations).map(name => [name, name]),
        ]);
        const lod = selector("Distance variant", sprite.lods.map(
            (_, index) => [index, sprite.lods.length === 1 ?
                "All distances" : `LOD ${index + 1}`]));
        const direction = sprite.directional ? selector("Direction", [
            "Front", "Front-right", "Right", "Back-right", "Back",
            "Back-left", "Left", "Front-left",
        ].map((name, index) => [index, name])) : null;
        const format = selector("Format", [
            ["sheet", "Sprite Sheet (PNG)"],
            ["sheet-zip", "Sprite Sheet + metadata (ZIP)"],
            ["frames-zip", "Individual PNG frames (ZIP)"],
        ]);
        const columns = document.createElement("input");
        columns.type = "number";
        columns.min = "1";
        columns.max = "512";
        columns.step = "1";
        columns.value = "4";
        const padding = document.createElement("input");
        padding.type = "number";
        padding.min = "0";
        padding.max = "64";
        padding.step = "1";
        padding.value = "0";
        const numeric = (label, input) => {
            const container = document.createElement("label");
            container.textContent = label;
            container.append(input);
            controls.append(container);
        };
        numeric("Columns", columns);
        numeric("Padding (px)", padding);
        const update = () => {
            const sheet = format.value !== "frames-zip";
            columns.disabled = !sheet;
            padding.disabled = !sheet;
        };
        format.onchange = update;
        update();
        const status = document.createElement("output");
        status.className = "sprite-export-status";
        status.setAttribute("aria-live", "polite");
        const button = this.spriteButton("Export", async () => {
            if (!columns.reportValidity() || !padding.reportValidity()) {
                return;
            }
            button.disabled = true;
            status.dataset.error = "false";
            status.textContent = "Preparing export…";
            try {
                const source = this.spriteDrafts.get(state.id) ?? sprite;
                const images = Object.fromEntries(
                    this.world.getImageDefinitions().map(image =>
                        [image.id, image]));
                const options = {
                    animationName: animation.value,
                    lodIndex: Number(lod.value),
                    directionIndex: Number(direction?.value ?? 0),
                    mode: format.value,
                    columns: Number(columns.value),
                    padding: Number(padding.value),
                };
                const plan = SpriteImageExport.plan(source, images,
                    options);
                const result = await SpriteImageExport.build(plan, options);
                this.downloadWorldFile(result.blob, result.filename);
                status.textContent = "Sprite exported.";
            } catch (error) {
                status.dataset.error = "true";
                status.textContent = `Export failed: ${error.message}`;
            } finally {
                button.disabled = false;
            }
        });
        section.append(note, controls, button, status);
    },

    appendSpriteImageLibrary(parent, state, sprite) {
        const preferences = this.spriteImageLibraryState ??= {
            filter: "sprite", query: "", animationName: "",
        };
        const toolbar = document.createElement("div");
        toolbar.className = "sprite-image-library-toolbar";
        const destination = document.createElement("select");
        if (!sprite.directional) {
            destination.setAttribute("aria-label", "Add image to animation");
            for (const name of Object.keys(sprite.animations)) {
                destination.append(new Option(`Add to ${name}`, name));
            }
            if (Object.hasOwn(sprite.animations, preferences.animationName)) {
                destination.value = preferences.animationName;
            }
            destination.onchange = () => {
                preferences.animationName = destination.value;
            };
        }
        const filter = document.createElement("select");
        filter.setAttribute("aria-label", "Sprite image filter");
        for (const [key, label] of [
            ["sprite", "Sprite Images"],
            ["unassigned", "Unassigned"],
            ["assigned", "Assigned"],
            ["all", "All Images"],
        ]) {
            filter.append(new Option(label, key));
        }
        filter.value = preferences.filter;
        const search = document.createElement("input");
        search.type = "search";
        search.placeholder = "Search Images…";
        search.setAttribute("aria-label", "Search Sprite Images");
        search.value = preferences.query;
        if (!sprite.directional) {
            toolbar.append(destination);
        } else {
            const target = document.createElement("output");
            target.className = "sprite-image-library-target";
            target.setAttribute("aria-live", "polite");
            state.libraryTargetLabel = target;
            parent.append(target);
        }
        toolbar.append(filter, search);
        const list = document.createElement("div");
        list.className = "sprite-image-library-list";
        const update = () => {
            preferences.filter = filter.value;
            preferences.query = search.value;
            const selectedImageId = sprite.directional
                ? this.getSpriteDirectionalAssignedImageId(state) : "";
            const images = this.getSpriteImageCandidates(
                filter.value, search.value, selectedImageId);
            const candidateIds = JSON.stringify(images.map(image =>
                image.id));
            if (candidateIds === state.libraryCandidateIds) {
                this.updateSpriteImageLibraryHighlight(state);
                return;
            }
            const previousScrollTop = list.scrollTop;
            list.replaceChildren();
            state.libraryCandidateIds = candidateIds;
            state.libraryTiles = [];
            for (const image of images) {
                const tile = this.spriteButton(image.name, () => {
                    if (sprite.directional) {
                        const target = this.spriteDirectionalActiveTarget;
                        this.assignSpriteDirectionalImage(state.id, target,
                            image.id);
                        return;
                    }
                    preferences.animationName = destination.value;
                    this.saveDefinitionChange({ id: state.id }, next =>
                        SpriteFrameEditing.insert(next, destination.value,
                            next.lods[0].frames[destination.value].length,
                            image.id));
                });
                tile.className = "sprite-image-library-item";
                if (sprite.directional) {
                    tile.dataset.imageId = image.id;
                    state.libraryTiles.push(tile);
                }
                tile.draggable = true;
                tile.title = sprite.directional
                    ? `Assign ${image.name} to the selected direction; ` +
                        "or drag onto a directional thumbnail"
                    : `Add ${image.name} to ${destination.value}; ` +
                        "or drag onto a frame to replace its image";
                tile.ondragstart = event => {
                    event.dataTransfer.setData(
                        "application/x-tardquest-image", image.id);
                    event.dataTransfer.effectAllowed = "copy";
                };
                const thumbnail = document.createElement("img");
                thumbnail.src = image.src;
                thumbnail.alt = "";
                thumbnail.loading = "lazy";
                const title = document.createElement("span");
                title.textContent = image.name;
                tile.replaceChildren(thumbnail, title);
                list.append(tile);
            }
            if (!images.length) {
                const message = document.createElement("p");
                message.textContent = "No Images match. Change the filter " +
                    "or import Images in Visuals → Images.";
                list.append(message);
            }
            list.scrollTop = previousScrollTop;
            this.updateSpriteImageLibraryHighlight(state);
        };
        if (sprite.directional) {
            state.refreshSpriteImageLibrary = update;
        }
        filter.onchange = update;
        search.oninput = update;
        update();
        const help = document.createElement("p");
        help.className = "sprite-image-library-hint";
        help.textContent = sprite.directional
            ? "Select a directional thumbnail in a specific frame and " +
                "distance variant, then click an Image to replace only " +
                "that view. You can also drag an Image directly onto it. " +
                "Use Add frame to create animation frames."
            : "Click to append a frame, or drag an Image onto a frame " +
                "to replace it. Use the drag handle on a frame to " +
                "reorder it. Changes stay synchronized across LODs.";
        parent.append(toolbar, list, help);
    },

    spriteFrameDropTarget(element, state, animationName, frameIndex,
        lodIndex) {
        element.addEventListener("dragover", event => {
            const types = [...(event.dataTransfer?.types ?? [])];
            if (!types.includes("application/x-tardquest-image") &&
                !types.includes("application/x-tardquest-frame")) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            element.classList.add("sprite-frame-drop-hover");
        });
        element.addEventListener("dragleave", event => {
            if (!element.contains(event.relatedTarget)) {
                element.classList.remove("sprite-frame-drop-hover");
            }
        });
        element.addEventListener("drop", event => {
            // A nested directional drop must not turn into a frame edit.
            if (event.target.closest?.(".sprite-directional-frame-editor")) {
                return;
            }
            const imageId = event.dataTransfer.getData(
                "application/x-tardquest-image");
            const dragged = event.dataTransfer.getData(
                "application/x-tardquest-frame");
            if (!imageId && !dragged) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            element.classList.remove("sprite-frame-drop-hover");
            if (imageId && this.world.getImageDefinition(imageId)) {
                this.saveDefinitionChange({ id: state.id }, next => {
                    if (frameIndex === next.lods[0].frames[
                        animationName].length) {
                        SpriteFrameEditing.insert(next, animationName,
                            frameIndex, imageId);
                    } else {
                        SpriteFrameEditing.replace(next, animationName,
                            lodIndex, frameIndex, imageId);
                    }
                });
                return;
            }
            if (!dragged || frameIndex ===
                state.sprite.lods[0].frames[animationName]?.length) {
                return;
            }
            let frame;
            try {
                frame = JSON.parse(dragged);
            } catch (_) {
                return;
            }
            if (frame.spriteId !== state.id ||
                frame.name !== animationName) {
                return;
            }
            this.saveDefinitionChange({ id: state.id }, next =>
                SpriteFrameEditing.move(next, animationName,
                    frame.frameIndex, frameIndex));
        });
    },


    renderDirectionalSpriteFrameEditor(state, sprite, lodIndex,
        animationName, frameIndex, frame) {
        const container = document.createElement("div");
        container.className = "sprite-directional-frame-editor";
        container.dataset.lodIndex = String(lodIndex);
        container.dataset.animationName = animationName;
        container.dataset.frameIndex = String(frameIndex);
        const metadata = this.getSpriteDirectionalMetadata();
        const initialSelection = this.getSelectedDirectionalFrameViewIndex(
            state.id, lodIndex, animationName, frameIndex, frame);
        const panel = document.createElement("div");
        panel.className = "sprite-directional-panel";
        const grid = document.createElement("div");
        grid.className = "sprite-directional-grid";
        grid.setAttribute("role", "group");
        grid.setAttribute("aria-label",
            `Directional images for frame ${frameIndex + 1}`);
        const directionsByIndex = new Map((frame.directions ?? []).map(
            (view, index) => [index, view]));
        const slotsByViewIndex = new Map();
        const center = document.createElement("div");
        center.className = "sprite-directional-center";
        const compass = document.createElement("div");
        compass.className = "sprite-directional-compass";
        const needle = document.createElement("div");
        needle.className = "sprite-directional-compass-needle";
        const hub = document.createElement("div");
        hub.className = "sprite-directional-compass-hub";
        compass.append(needle, hub);
        center.append(compass);

        const details = document.createElement("div");
        details.className = "sprite-directional-details";
        const selectedHeading = document.createElement("div");
        selectedHeading.className = "sprite-directional-selection";
        const orientation = document.createElement("p");
        orientation.className = "sprite-directional-orientation";
        const assignment = document.createElement("p");
        assignment.className = "sprite-directional-assignment";
        const pickerHost = document.createElement("div");
        pickerHost.className = "sprite-directional-picker-host";
        const help = document.createElement("p");
        help.className = "sprite-directional-help";
        help.textContent = "Click a direction to inspect or assign it. " +
            "Drag Images from the library onto a directional thumbnail " +
            "to replace it.";
        details.append(selectedHeading, orientation, assignment, pickerHost,
            help);

        const renderSelection = (viewIndex, activate = false) => {
            const selected = metadata.find(entry =>
                entry.viewIndex === viewIndex) ?? metadata[0];
            this.setSelectedDirectionalFrameViewIndex(
                state.id, lodIndex, animationName, frameIndex,
                selected.viewIndex);
            needle.style.transform =
                `translate(-50%, 0) rotate(${selected.degrees}deg)`;
            selectedHeading.textContent =
                `Selected direction: ${selected.name}`;
            orientation.textContent = `${selected.name} is highlighted. ` +
                "The compass points there; the camera remains fixed below " +
                "South and looks upward.";
            // A direction is selected only when this exact frame owns the
            // page-wide active assignment target.
            for (const [otherIndex, slot] of slotsByViewIndex) {
                const active = activate &&
                    otherIndex === selected.viewIndex;
                slot.dataset.selected = String(active);
                slot.setAttribute("aria-pressed", String(active));
            }
            const selectedView =
                directionsByIndex.get(selected.viewIndex) ?? { imageId: "" };
            const selectedImage = selectedView.imageId ?
                this.world.getImageDefinition(selectedView.imageId) : null;
            assignment.textContent = selectedImage
                ? `Assigned image: ${selectedImage.name} ` +
                    `(${selectedImage.width}×${selectedImage.height})`
                : "Assigned image: none";
            pickerHost.replaceChildren(this.spriteImagePicker(
                selectedView.imageId ?? "",
                imageId => {
                    const target = {
                        lodIndex, animationName, frameIndex,
                        directionIndex: selected.viewIndex,
                    };
                    this.assignSpriteDirectionalImage(state.id, target,
                        imageId);
                }
            ));
            pickerHost.firstChild?.setAttribute("aria-label",
                `Assign image for ${selected.name}`);
            if (activate) {
                this.activateSpriteDirectionalTarget(state, {
                    lodIndex, animationName, frameIndex,
                    directionIndex: selected.viewIndex,
                });
            }
        };

        for (const direction of metadata) {
            const slot = document.createElement("button");
            slot.type = "button";
            slot.className = "sprite-direction-slot";
            slot.dataset.direction = direction.key;
            const view = directionsByIndex.get(direction.viewIndex) ??
                { imageId: "" };
            if (!view.imageId) {
                slot.dataset.missing = "true";
            }
            slot.title = `${direction.name} view`;
            const thumbWrap = document.createElement("span");
            thumbWrap.className = "sprite-direction-slot-thumb";
            const image = view.imageId ?
                this.world.getImageDefinition(view.imageId) : null;
            if (image?.src) {
                const thumbnail = document.createElement("img");
                thumbnail.src = image.src;
                thumbnail.alt = "";
                thumbnail.loading = "lazy";
                thumbWrap.append(thumbnail);
            } else {
                const missing = document.createElement("span");
                missing.className = "sprite-direction-slot-missing";
                missing.textContent = "Missing";
                thumbWrap.append(missing);
            }
            const label = document.createElement("span");
            label.className = "sprite-direction-slot-label";
            label.textContent = direction.shortLabel;
            slot.append(thumbWrap, label);
            slot.onclick = () => renderSelection(
                direction.viewIndex, true);
            slot.addEventListener("dragover", event => {
                const types = [...(event.dataTransfer?.types ?? [])];
                if (!types.includes("application/x-tardquest-image")) {
                    return;
                }
                event.preventDefault();
                event.stopPropagation();
                slot.classList.add("sprite-frame-drop-hover");
            });
            slot.addEventListener("dragleave", event => {
                if (!slot.contains(event.relatedTarget)) {
                    slot.classList.remove("sprite-frame-drop-hover");
                }
            });
            slot.addEventListener("drop", event => {
                const imageId = event.dataTransfer.getData(
                    "application/x-tardquest-image");
                if (!imageId || !this.world.getImageDefinition(imageId)) {
                    return;
                }
                event.preventDefault();
                event.stopPropagation();
                slot.classList.remove("sprite-frame-drop-hover");
                renderSelection(direction.viewIndex, true);
                this.assignSpriteDirectionalImage(state.id, {
                    lodIndex, animationName, frameIndex,
                    directionIndex: direction.viewIndex,
                }, imageId);
            });
            slotsByViewIndex.set(direction.viewIndex, slot);
            grid.append(slot);
            if (direction.key === "west") {
                grid.append(center);
            }
        }
        panel.append(grid);
        const camera = document.createElement("div");
        camera.className = "sprite-directional-camera";
        camera.setAttribute("aria-hidden", "true");
        const cameraIcon = document.createElement("span");
        cameraIcon.className = "sprite-directional-camera-icon";
        cameraIcon.textContent = "📷";
        const cameraArrow = document.createElement("span");
        cameraArrow.className = "sprite-directional-camera-arrow";
        cameraArrow.textContent = "↑";
        camera.append(cameraIcon, cameraArrow);
        panel.append(camera);
        container.append(panel, details);
        renderSelection(initialSelection);
        return container;
    },

    clearSpriteDirectionalTarget(state) {
        this.spriteDirectionalActiveTarget = null;
        this.spriteDirectionalClearedForSpriteId = state.id;
        this.updateSpriteDirectionalTarget(state);
    },

    activateSpriteDirectionalTarget(state, target) {
        this.spriteDirectionalClearedForSpriteId = null;
        this.spriteDirectionalActiveTarget = {
            spriteId: state.id,
            ...target,
        };
        this.updateSpriteDirectionalTarget(state);
        this.spritePreviewView?.setAnimation?.(target.animationName);
        this.spritePreviewView?.setFacing?.(target.directionIndex);
    },

    getSpriteDirectionalAssignedImageId(state) {
        const target = this.spriteDirectionalActiveTarget;
        if (!state.sprite.directional || target?.spriteId !== state.id) {
            return "";
        }
        return state.sprite.lods?.[target.lodIndex]?.frames?.[
            target.animationName]?.[target.frameIndex]?.directions?.[
            target.directionIndex]?.imageId ?? "";
    },

    updateSpriteImageLibraryHighlight(state) {
        const imageId = this.getSpriteDirectionalAssignedImageId(state);
        const hasTarget = this.spriteDirectionalActiveTarget?.spriteId ===
            state.id;
        for (const tile of state.libraryTiles ?? []) {
            const isCurrent = Boolean(imageId &&
                tile.dataset.imageId === imageId);
            tile.classList.toggle("is-current-assignment", isCurrent);
            tile.disabled = !hasTarget;
            if (isCurrent) {
                tile.setAttribute("aria-current", "true");
            } else {
                tile.removeAttribute("aria-current");
            }
        }
    },

    updateSpriteDirectionalTarget(state) {
        const active = this.spriteDirectionalActiveTarget;
        const target = active?.spriteId === state.id ? active : null;
        const direction = target && this.getSpriteDirectionalMetadata().find(
            entry => entry.viewIndex === target.directionIndex);
        if (state.libraryTargetLabel) {
            if (target) {
                const lodName = state.sprite.lods.length === 1
                    ? "All distances" : `LOD ${target.lodIndex + 1}`;
                state.libraryTargetLabel.textContent =
                    `Click an Image to replace: ${lodName} / ` +
                    `${target.animationName} / Frame ${target.frameIndex + 1}` +
                    ` / ${direction?.name ?? "South"}`;
            } else {
                state.libraryTargetLabel.textContent =
                    "Expand a frame and select one direction to assign an " +
                    "Image. No direction is selected.";
            }
        }
        for (const tile of state.libraryTiles ?? []) {
            tile.disabled = !target;
        }
        state.refreshSpriteImageLibrary?.();
        for (const panel of state.inspector.querySelectorAll(
            ".sprite-directional-frame-editor")) {
            const isActive = target &&
                Number(panel.dataset.lodIndex) === target.lodIndex &&
                panel.dataset.animationName === target.animationName &&
                Number(panel.dataset.frameIndex) === target.frameIndex;
            panel.dataset.active = String(Boolean(isActive));
            for (const slot of panel.querySelectorAll(
                ".sprite-direction-slot")) {
                const item = this.getSpriteDirectionalMetadata().find(
                    entry => entry.key === slot.dataset.direction);
                const selected = Boolean(isActive) &&
                    item?.viewIndex === target.directionIndex;
                slot.dataset.selected = String(selected);
                slot.setAttribute("aria-pressed", String(selected));
            }
        }
    },

    assignSpriteDirectionalImage(spriteId, target, imageId) {
        const belongsToAnotherSprite = target?.spriteId &&
            target.spriteId !== spriteId;
        if (!this.world.getImageDefinition(imageId) ||
            !target || belongsToAnotherSprite) {
            return false;
        }
        const source = this.spriteDrafts.get(spriteId) ??
            this.world.getSpriteDefinition(spriteId);
        const view = source?.directional &&
            source.lods?.[target.lodIndex]?.frames?.[
                target.animationName]?.[target.frameIndex]
                ?.directions?.[target.directionIndex];
        if (!view) {
            return false;
        }
        this.setSelectedDirectionalFrameViewIndex(spriteId,
            target.lodIndex, target.animationName, target.frameIndex,
            target.directionIndex);
        this.spriteDirectionalClearedForSpriteId = null;
        this.spriteDirectionalActiveTarget = {
            spriteId, lodIndex: target.lodIndex,
            animationName: target.animationName,
            frameIndex: target.frameIndex,
            directionIndex: target.directionIndex,
        };
        this.saveDefinitionChange({ id: spriteId }, next => {
            SpriteFrameEditing.replace(next, target.animationName,
                target.lodIndex, target.frameIndex, imageId,
                target.directionIndex);
        });
        return true;
    },

    spriteFrameOpenKey(spriteId, lodIndex, animationName, frameIndex) {
        return JSON.stringify([spriteId, lodIndex, animationName,
            frameIndex]);
    },

    isSpriteFrameExpanded(spriteId, lodIndex, animationName, frameIndex) {
        const key = this.spriteFrameOpenKey(spriteId, lodIndex,
            animationName, frameIndex);
        return (this.spriteFrameOpenStates ?? new Map()).get(key) ?? true;
    },

    setSpriteFrameExpanded(spriteId, lodIndex, animationName, frameIndex,
        expanded) {
        const states = this.spriteFrameOpenStates ??= new Map();
        states.set(this.spriteFrameOpenKey(spriteId, lodIndex,
            animationName, frameIndex), Boolean(expanded));
    },

    findFirstExpandedSpriteDirectionalTarget(sprite) {
        for (let lodIndex = 0; lodIndex < sprite.lods.length; lodIndex++) {
            const lodExpanded = this.spriteLodOpenStates?.get(
                `${sprite.id}:${lodIndex}`) ?? lodIndex === 0;
            if (!lodExpanded) {
                continue;
            }
            for (const animationName of Object.keys(sprite.animations)) {
                const frames = sprite.lods[lodIndex].frames[animationName] ?? [];
                for (let frameIndex = 0; frameIndex < frames.length;
                    frameIndex++) {
                    if (!this.isSpriteFrameExpanded(sprite.id, lodIndex,
                        animationName, frameIndex)) {
                        continue;
                    }
                    return {
                        spriteId: sprite.id, lodIndex, animationName,
                        frameIndex, directionIndex: 0,
                    };
                }
            }
        }
        return null;
    },

    reverseSpriteDirectionalAssignments(sprite) {
        if (!sprite.directional) {
            return;
        }
        for (const lod of sprite.lods ?? []) {
            for (const frames of Object.values(lod.frames ?? {})) {
                for (const frame of frames) {
                    if (frame.directions?.length !== 8) {
                        continue;
                    }
                    const original = frame.directions;
                    frame.directions = original.map((_, index) =>
                        original[(8 - index) % 8]);
                }
            }
        }
    },

    getSpriteDirectionalMetadata() {
        return [
            // The camera stays south of the entity. The renderer indexes
            // clockwise from its front: S=0, SE=1, E=2, NE=3, N=4,
            // NW=5, W=6, SW=7. Older Stage 8 UI reversed the side views.
            { key: "northwest", shortLabel: "NW", name: "Northwest",
                degrees: 315, viewIndex: 5 },
            { key: "north", shortLabel: "N", name: "North",
                degrees: 0, viewIndex: 4 },
            { key: "northeast", shortLabel: "NE", name: "Northeast",
                degrees: 45, viewIndex: 3 },
            { key: "west", shortLabel: "W", name: "West",
                degrees: 270, viewIndex: 6 },
            { key: "east", shortLabel: "E", name: "East",
                degrees: 90, viewIndex: 2 },
            { key: "southwest", shortLabel: "SW", name: "Southwest",
                degrees: 225, viewIndex: 7 },
            { key: "south", shortLabel: "S", name: "South",
                degrees: 180, viewIndex: 0 },
            { key: "southeast", shortLabel: "SE", name: "Southeast",
                degrees: 135, viewIndex: 1 },
        ];
    },

    getSelectedDirectionalFrameViewIndex(spriteId, lodIndex, animationName,
        frameIndex, frame) {
        const key = `${spriteId}:${lodIndex}:${animationName}:${frameIndex}`;
        const state = this.spriteDirectionalFrameSelection ??= new Map();
        const stored = state.get(key);
        if (Number.isInteger(stored)) {
            return stored;
        }
        const firstAssigned = frame?.directions?.findIndex(view =>
            Boolean(view?.imageId));
        const fallback = firstAssigned >= 0 ? firstAssigned : 0;
        state.set(key, fallback);
        return fallback;
    },

    setSelectedDirectionalFrameViewIndex(spriteId, lodIndex, animationName,
        frameIndex, viewIndex) {
        const key = `${spriteId}:${lodIndex}:${animationName}:${frameIndex}`;
        const state = this.spriteDirectionalFrameSelection ??= new Map();
        state.set(key, viewIndex);
    },

    spriteFieldset(parent, title) {
        const fieldset = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.textContent = title;
        fieldset.append(legend);
        parent.append(fieldset);
        return fieldset;
    },

    spriteInput(state, parent, label, value, convert, write,
        type = "text") {
        const input = document.createElement("input");
        input.type = type;
        input.value = String(value ?? "");
        if (type === "number") {
            input.step = "any";
        }
        input.onchange = () => this.saveDefinitionChange({ id: state.id },
            next => {
                next.__value = convert(input.value);
                write(next);
                delete next.__value;
            });
        parent.append(this.createDefinitionControl(label, input));
        return input;
    },

    spriteSelect(state, parent, label, value, values, write) {
        const select = document.createElement("select");
        for (const item of values) {
            select.append(new Option(item, item));
        }
        select.value = String(value);
        select.onchange = () => this.saveDefinitionChange({ id: state.id },
            next => write(next, select.value));
        parent.append(this.createDefinitionControl(label, select));
        return select;
    },

    /** Show reusable Sprite frames without exposing unrelated assets by default. */
    getSpriteImageCandidates(filter = "sprite", query = "",
        selectedId = "") {
        const needle = String(query).trim().toLowerCase();
        return this.world.getImageDefinitions().filter(image => {
            const usages = this.world.getImageUsages(image.id);
            const assigned = usages.length > 0;
            const usedBySprite = usages.some(usage =>
                usage.type === "Sprite");
            const matchesFilter = filter === "all" ||
                filter === "assigned" && assigned ||
                filter === "unassigned" && !assigned ||
                filter === "sprite" && (!assigned || usedBySprite);
            const matchesSearch = !needle ||
                `${image.name} ${image.id}`.toLowerCase().includes(needle);
            return (matchesFilter || image.id === selectedId) &&
                matchesSearch;
        });
    },

    spriteImagePicker(selectedId, assign) {
        const container = document.createElement("span");
        container.className = "sprite-image-picker";
        const search = document.createElement("input");
        search.type = "search";
        search.placeholder = "Search Images…";
        search.setAttribute("aria-label", "Search frame Images");
        const filter = document.createElement("select");
        filter.setAttribute("aria-label", "Frame Image filter");
        for (const [id, label] of [
            ["sprite", "Sprite Images"],
            ["unassigned", "Unassigned"],
            ["assigned", "Assigned"],
            ["all", "All Images"],
        ]) {
            filter.append(new Option(label, id));
        }
        const options = document.createElement("select");
        options.setAttribute("aria-label", "Frame Image");
        const refresh = () => {
            const images = this.getSpriteImageCandidates(
                filter.value, search.value, selectedId);
            const placeholder = new Option("Choose Image…", "");
            // This is a prompt, not a command to clear a valid frame.
            placeholder.disabled = true;
            options.replaceChildren(placeholder, ...images.map(image =>
                new Option(`${image.name} ` +
                    `(${image.width}×${image.height})`, image.id)));
            options.value = images.some(image => image.id === selectedId)
                ? selectedId : "";
        };
        filter.onchange = refresh;
        search.oninput = refresh;
        options.onchange = () => {
            if (options.value) {
                assign(options.value);
            }
        };
        refresh();
        container.append(filter, search, options);
        return container;
    },
});
