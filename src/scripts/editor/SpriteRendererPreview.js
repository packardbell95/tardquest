"use strict";

Object.assign(Editor, {
    spritePreviewSettings: null,
    spritePreviewView: null,

    appendSpriteRendererPreview(host, sprite, errors) {
        const fieldset = document.createElement("fieldset");
        fieldset.className = "sprite-renderer-preview";
        const legend = document.createElement("legend");
        legend.textContent = "Game-rendered preview";
        const frame = document.createElement("iframe");
        frame.title = "Game-rendered Sprite preview";
        frame.className = "sprite-preview-frame";
        const status = document.createElement("output");
        status.className = "sprite-preview-status";
        status.setAttribute("aria-live", "polite");
        const errorStatus = document.createElement("output");
        errorStatus.className = "sprite-preview-error";
        errorStatus.setAttribute("role", "alert");
        errorStatus.hidden = true;
        const details = document.createElement("details");
        const detailSummary = document.createElement("summary");
        detailSummary.textContent = "Renderer diagnostics";
        const detailText = document.createElement("p");
        details.append(detailSummary, detailText);
        const viewer = this.world.getPlayerPartyMemberDefinition?.();
        const traits = viewer?.baseTraits ?? viewer?.traits ?? {};
        const settings = this.spritePreviewSettings ??= {
            distance: 1, facing: 0, sightRange: traits.sightRange ?? 2,
            sightSensitivity: traits.sightSensitivity ?? 1,
            mapId: "", anchorX: 1, anchorY: 1, cameraFacing: 1,
            animation: sprite.defaultAnimation, playing: true,
        };
        const token = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
        const targetOrigin = location.protocol === "file:" || location.origin === "null" ? "*" : location.origin;
        const previewUrl = new URL("sprite-preview.html", location.href);
        previewUrl.searchParams.set("previewToken", token);
        let disposed = false;
        let ready = false;
        let visible = true;
        let currentSprite = sprite;
        let currentErrors = errors;
        let requestId = 0;
        let timer = null;
        let initializationTimer = null;
        const controls = document.createElement("div");
        controls.className = "sprite-preview-controls";
        const inputs = new Map();
        const command = (action, data) => {
            if (disposed || ! ready) return;
            try {
                frame.contentWindow.postMessage({ type: "sprite-preview-command", token, action, data }, targetOrigin);
            } catch (error) { fail("Could not communicate with the Sprite preview.", error, "boot"); }
        };
        const fail = (message, error = null, kind = "scene") => {
            if (disposed) return;
            errorStatus.hidden = false;
            errorStatus.textContent = message;
            errorStatus.dataset.errorType = kind;
            if (kind === "boot") clearTimeout(initializationTimer);
            fieldset.dataset.state = "error";
            status.textContent = kind === "validation" ? "Assign Images or fix the configuration to preview." : "Preview failed";
            if (error) console.error("Sprite preview failed", error);
        };
        const effectivePlaying = () => settings.playing && visible && ! document.hidden;
        const send = () => {
            clearTimeout(timer);
            timer = null;
            if (disposed || ! ready) return;
            ++requestId;
            if (currentErrors.length) {
                command("invalidate");
                fail("Fix the highlighted Sprite assignments to preview this Sprite.", null, "validation");
                return;
            }
            errorStatus.hidden = true;
            try {
                const map = settings.mapId ? this.world.getMap(settings.mapId)?.toData() : null;
                const images = Object.fromEntries(this.world.getImageDefinitions()
                    .map(image => [image.id, image]));
                const textureIds = new Set();
                for (const row of map?.cells ?? []) for (const cell of row) {
                    if (cell.floorTextureId) textureIds.add(cell.floorTextureId);
                    if (cell.ceilingTextureId) textureIds.add(cell.ceilingTextureId);
                    for (const id of Object.values(cell.wallTextureIds ?? {})) if (id) textureIds.add(id);
                }
                const textures = Object.fromEntries([...textureIds].map(id => [id, this.world.textureDefinitions[id]]).filter(([, value]) => value));
                const background = map ? this.world.backgroundDefinitions[map.backgroundId] : null;
                const bundle = TardQuestWorldPackage.createPreviewBundle({
                    spriteDefinitions: { [currentSprite.id]: currentSprite },
                    imageDefinitions: images, textureDefinitions: textures,
                    backgroundDefinitions: background ? { [background.id]: background } : {},
                }, this.worldFileEditing?.assetStore);
                command("configure", {
                    requestId, sprite: bundle.worldData.spriteDefinitions[currentSprite.id],
                    images: bundle.worldData.imageDefinitions,
                    textures: bundle.worldData.textureDefinitions,
                    backgrounds: bundle.worldData.backgroundDefinitions,
                    assets: bundle.assets,
                    entityDefinitions: map ? Object.fromEntries((map.entityPlacements ?? []).map(placement =>
                        [placement.definitionId, this.world.entityDefinitions[placement.definitionId]])) : {},
                    map, settings: { ...settings, playing: effectivePlaying() },
                    viewport: { width: 368, height: 348 },
                });
            } catch (error) {
                command("invalidate");
                fail(error.message, error, "scene");
            }
        };
        const queue = () => { clearTimeout(timer); timer = setTimeout(send, 80); };
        for (const [property, label, minimum, maximum, step] of [
            ["distance", "Distance in cells", 1, 64, 1],
            ["sightRange", "Sight range", 0, 64, 1],
            ["sightSensitivity", "Sight sensitivity", 0, 16, 0.1],
            ["anchorX", "Camera cell X", 0, 511, 1],
            ["anchorY", "Camera cell Y", 0, 511, 1],
        ]) {
            const input = document.createElement("input");
            input.type = "number";
            input.min = minimum; input.max = maximum; input.step = step;
            input.value = settings[property];
            input.setAttribute("aria-label", label);
            input.onchange = () => {
                settings[property] = Math.max(minimum, Math.min(maximum, Number(input.value) || 0));
                queue();
            };
            inputs.set(property, input);
            controls.append(this.createDefinitionControl(label, input));
        }
        const advanced = document.createElement("details"); advanced.className = "sprite-viewer-settings";
        const advancedTitle = document.createElement("summary"); advancedTitle.textContent = "Environment and viewer settings";
        const advancedFields = document.createElement("div"); advancedFields.className = "sprite-preview-controls";
        advanced.append(advancedTitle, advancedFields);
        for (const property of ["sightRange", "sightSensitivity", "anchorX", "anchorY"]) advancedFields.append(inputs.get(property).closest(".editor-form-row"));
        const selectControl = (property, label, entries) => {
            const select = document.createElement("select");
            select.setAttribute("aria-label", label);
            for (const [value, name] of entries) select.append(new Option(name, value));
            select.value = String(settings[property]);
            select.onchange = () => {
                settings[property] = ["facing", "cameraFacing"].includes(property) ? Number(select.value) : select.value;
                if (property === "mapId") {
                    inputs.get("anchorX").disabled = ! settings.mapId;
                    inputs.get("anchorY").disabled = ! settings.mapId;
                    inputs.get("cameraFacing").disabled = ! settings.mapId;
                }
                queue();
            };
            inputs.set(property, select);
            controls.append(this.createDefinitionControl(label, select, { controlGroup: property === "facing" }));
            return select;
        };
        const facingSelect = selectControl("facing", "Relative facing", ["Front", "Front-right", "Right", "Back-right", "Back", "Back-left", "Left", "Front-left"].map((name, index) => [index, name]));
        facingSelect.closest(".editor-form-row").setAttribute("aria-label", "Relative facing controls");
        const facingRow = document.createElement("div"); facingRow.className = "sprite-preview-facing-row";
        facingSelect.before(facingRow); facingRow.append(facingSelect);
        const setFacing = value => {
            facingSelect.value = String(value);
            settings.facing = Number(facingSelect.value);
            queue();
        };
        facingSelect.onchange = () => setFacing(facingSelect.value);
        const rotateFacing = delta => {
            const count = facingSelect.options.length;
            if (facingSelect.disabled || ! count) return;
            const index = ((facingSelect.selectedIndex + delta) % count + count) % count;
            setFacing(facingSelect.options[index].value);
        };
        const rotationButtons = [["◀", "left", -1], ["▶", "right", 1]].map(([symbol, direction, delta]) => {
            const button = this.spriteButton(symbol, () => rotateFacing(delta));
            button.setAttribute("aria-label", `Rotate relative facing ${direction}`);
            button.title = `Rotate relative facing ${direction}`;
            facingRow.append(button);
            return button;
        });
        selectControl("animation", "Preview animation", []);
        const environment = selectControl("mapId", "Environment", []);
        selectControl("cameraFacing", "Camera direction", [[0, "North"], [1, "East"], [2, "South"], [3, "West"]]);
        for (const property of ["mapId", "cameraFacing"]) advancedFields.append(inputs.get(property).closest(".editor-form-row"));
        const play = this.spriteButton(settings.playing ? "Pause" : "Play", () => {
            settings.playing = ! settings.playing;
            play.textContent = settings.playing ? "Pause" : "Play";
            command("playing", effectivePlaying());
        });
        const buttons = document.createElement("div");
        buttons.className = "sprite-preview-actions";
        buttons.append(play, this.spriteButton("Reset animation", () => command("reset")),
            this.spriteButton("Reset to clear chamber", () => {
                settings.mapId = "";
                environment.value = "";
                inputs.get("anchorX").disabled = true;
                inputs.get("anchorY").disabled = true;
                inputs.get("cameraFacing").disabled = true;
                queue();
            }));
        const note = document.createElement("small");
        note.textContent = "Preview only — does not change the World. Nonpositive sensitivity uses 1, as in gameplay. Lighting can extend sight. World mode respects geometry; choose a walkable camera cell or reset to the chamber.";
        fieldset.append(legend, frame, status, errorStatus, controls, buttons, advanced, details, note);
        host.append(fieldset);
        const replaceOptions = (select, entries, value) => {
            const key = JSON.stringify(entries);
            if (select.dataset.options !== key) {
                select.replaceChildren(...entries.map(([id, name]) => new Option(name, id)));
                select.dataset.options = key;
            }
            select.value = String(value);
        };
        const update = (nextSprite, nextErrors) => {
            currentSprite = structuredClone(nextSprite);
            currentErrors = nextErrors;
            if (! Object.hasOwn(nextSprite.animations, settings.animation)) settings.animation = nextSprite.defaultAnimation;
            replaceOptions(inputs.get("animation"), Object.keys(nextSprite.animations).map(id => [id, id]), settings.animation);
            if (settings.mapId && ! this.world.getMap(settings.mapId)) settings.mapId = "";
            replaceOptions(environment, [["", "Neutral test chamber"], ...this.world.maps.map(map => [map.id, map.name])], settings.mapId);
            const facingUnavailable = ! nextSprite.directional || nextSprite.type !== "billboard";
            facingSelect.disabled = facingUnavailable;
            for (const button of rotationButtons) { button.disabled = facingUnavailable; button.hidden = facingUnavailable; }
            inputs.get("anchorX").disabled = ! settings.mapId;
            inputs.get("anchorY").disabled = ! settings.mapId;
            inputs.get("cameraFacing").disabled = ! settings.mapId;
            queue();
        };
        const receive = event => {
            if (event.source !== frame.contentWindow || event.data?.token !== token ||
                (location.protocol !== "file:" && location.origin !== "null" && event.origin !== location.origin)) return;
            const message = event.data;
            if (message.type === "sprite-preview-ready") {
                clearTimeout(initializationTimer);
                ready = true;
                fieldset.dataset.booted = "true";
                send();
            } else if (message.type === "sprite-preview-boot-error") {
                clearTimeout(initializationTimer);
                fail(`Sprite preview could not initialize: ${message.message}`, null, "boot");
            } else if (message.requestId === requestId && ! currentErrors.length) {
                if (message.type === "sprite-preview-loading") {
                    fieldset.dataset.state = "loading";
                    status.textContent = "Loading image resources…";
                } else if (message.type === "sprite-preview-diagnostics") {
                    const data = message.diagnostics;
                    if (data.error) { fail(data.error, null, data.errorType); return; }
                    fieldset.dataset.state = "ready";
                    errorStatus.hidden = true;
                    const count = currentSprite.lods.length;
                    const label = count === 1 ? "All distances" : count === 3 ? ["Near", "Mid", "Far"][data.lodIndex] : `${data.lodIndex + 1} of ${count}`;
                    const summary = `Distance: ${data.distance} cells · LOD: ${label} · Images: ${data.sheetName} · Visibility: ${data.visibility}`;
                    if (status.textContent !== summary) status.textContent = summary;
                    const diagnostic = `Row ${data.row}, direction ${data.column}. ${data.reason} Bands: ${data.bands}`;
                    if (detailText.textContent !== diagnostic) detailText.textContent = diagnostic;
                    fieldset.dataset.diagnostics = JSON.stringify(data);
                }
            }
        };
        window.addEventListener("message", receive);
        frame.onload = () => {
            if (ready || disposed || (! errorStatus.hidden && errorStatus.dataset.errorType === "boot")) return;
            // HTTP documents are readable here. Opaque file documents may only
            // expose their controller through the validated message handshake.
            try {
                if (! frame.contentWindow.SpritePreview) fail("Sprite preview page loaded without its controller. Check sprite-preview.html and its scripts.", null, "boot");
            } catch { /* The file-origin handshake remains authoritative. */ }
        };
        frame.onerror = () => fail("Could not load sprite-preview.html. Restore the preview page and reload.", null, "boot");
        initializationTimer = setTimeout(() => {
            if (! ready) fail("Sprite preview did not initialize. Check that sprite-preview.html and its dependencies are included in the source bundle.", null, "boot");
        }, 8000);
        const observer = new IntersectionObserver(entries => {
            visible = entries[0]?.isIntersecting === true;
            command("playing", effectivePlaying());
        });
        observer.observe(frame);
        const visibility = () => command("playing", effectivePlaying());
        document.addEventListener("visibilitychange", visibility);
        const view = {
            fieldset,
            frame,
            update,
            settings,
            setFacing: value => {
                if (value === undefined || value === null) return;
                setFacing(Number(value));
            },
            setAnimation: value => {
                if (!value || !Object.hasOwn(currentSprite.animations ?? {}, value)) {
                    return;
                }
                settings.animation = value;
                const control = inputs.get("animation");
                if (control) {
                    control.value = value;
                }
                queue();
            },
            dispose: null,
        };
        const cleanup = () => {
            if (disposed) return;
            command("dispose");
            disposed = true;
            clearTimeout(timer); clearTimeout(initializationTimer);
            observer.disconnect();
            window.removeEventListener("message", receive);
            document.removeEventListener("visibilitychange", visibility);
            try { frame.contentWindow?.SpritePreview?.dispose(); } catch { /* pagehide also disposes opaque frames */ }
            fieldset.remove();
            if (this.spritePreviewView === view) this.spritePreviewView = null;
        };
        view.dispose = cleanup;
        this.spritePreviewView = view;
        this.definitionPreviewCleanups.push(cleanup);
        fieldset.dataset.state = "booting";
        status.textContent = "Starting game renderer…";
        frame.src = previewUrl.href;
        update(sprite, errors);
        return view;
    },
});
