"use strict";

Object.assign(Editor, {
    getMovementScriptWarnings(owner, program) {
        if (! owner || ! program) {
            return [];
        }
        const definition = owner.definitionId
            ? this.world.getEntityDefinition(owner.definitionId)
            : owner;
        const hasMovement = Boolean(program.handlers.movePlan?.instructions.length);
        const scheduled = Boolean(owner.properties?.realtimeMovement ?? definition?.realtimeMovement);
        const warnings = [];
        if (scheduled && !hasMovement) warnings.push({
            level: "warn", code: "REALTIME_MOVE_PLAN_MISSING", eventName: "movePlan",
            message: "Real-time timing is configured, but this entity has no Move Plan script. Add a Move Plan that returns a destination; timing alone leaves it stationary.",
        });
        if (!hasMovement) warnings.push(...[
            ["beforeMove", "Before Move"],
            ["afterMove", "After Move"],
        ].filter(([eventName]) => program.handlers[eventName]?.instructions.length)
            .map(([eventName, label]) => ({
                level: "warn", code: "MOVEMENT_EVENT_INACTIVE", eventName,
                message: `${label} will not currently run because this entity has no movement behavior.`,
            })));
        return warnings;
    },

    codeEditorOptions: {
        theme: "noctis",
        font: "dejavu",
        fontSize: 14,
        autocomplete: true,
        getResourceCompletions: request =>
            Editor.getBAStardResourceCompletions(request),
    },

    baStardPreferenceKeys: Object.freeze({
        theme: "tardquest.editor.bastard.theme",
        font: "tardquest.editor.bastard.font",
        fontSize: "tardquest.editor.bastard.fontSize",
        autocomplete: "tardquest.editor.bastard.autocomplete",
        outputOrder: "tardquest.editor.bastard.outputOrder",
        timeFormat: "tardquest.editor.bastard.timeFormat",
    }),

    initializeBAStardEditorPreferences() {
        const themeSelect = document.getElementById("editorBAStardTheme");
        const fontSelect = document.getElementById("editorBAStardFont");
        const fontSizeSelect = document.getElementById(
            "editorBAStardFontSize");
        const autocompleteToggle = document.getElementById(
            "editorBAStardAutocomplete");
        const preview = document.getElementById("editorBAStardThemePreview");
        if (! themeSelect || ! fontSelect || ! fontSizeSelect ||
            ! autocompleteToggle || ! preview) {
            return;
        }
        const storedOption = (select, key, fallback) => {
            const stored = localStorage.getItem(key);
            return Array.from(select.options).some(option =>
                option.value === stored) ? stored : fallback;
        };
        this.codeEditorOptions.theme = storedOption(themeSelect,
            this.baStardPreferenceKeys.theme, "noctis");
        this.codeEditorOptions.font = storedOption(fontSelect,
            this.baStardPreferenceKeys.font, "dejavu");
        this.codeEditorOptions.fontSize = Number(storedOption(fontSizeSelect,
            this.baStardPreferenceKeys.fontSize, "14"));
        this.codeEditorOptions.autocomplete = localStorage.getItem(
            this.baStardPreferenceKeys.autocomplete) !== "false";
        themeSelect.value = this.codeEditorOptions.theme;
        fontSelect.value = this.codeEditorOptions.font;
        fontSizeSelect.value = String(this.codeEditorOptions.fontSize);
        autocompleteToggle.checked = this.codeEditorOptions.autocomplete;
        const apply = () => {
            const theme = themeSelect.value;
            const font = fontSelect.value;
            const fontSize = Number(fontSizeSelect.value);
            const autocomplete = autocompleteToggle.checked;
            this.codeEditorOptions.theme = theme;
            this.codeEditorOptions.font = font;
            this.codeEditorOptions.fontSize = fontSize;
            this.codeEditorOptions.autocomplete = autocomplete;
            preview.dataset.theme = theme;
            preview.dataset.font = font;
            preview.style.setProperty("--bce-font-size", `${fontSize}px`);
            if (typeof BAStardCodeEditor !== "undefined") {
                for (const editor of BAStardCodeEditor.activeEditors) {
                    editor.setTheme(theme);
                    editor.setFont(font);
                    editor.setFontSize(fontSize);
                    editor.setAutocomplete(autocomplete);
                }
            }
        };
        themeSelect.addEventListener("change", () => {
            localStorage.setItem(this.baStardPreferenceKeys.theme,
                themeSelect.value);
            apply();
        });
        fontSelect.addEventListener("change", () => {
            localStorage.setItem(this.baStardPreferenceKeys.font,
                fontSelect.value);
            apply();
        });
        fontSizeSelect.addEventListener("change", () => {
            localStorage.setItem(this.baStardPreferenceKeys.fontSize,
                fontSizeSelect.value);
            apply();
        });
        autocompleteToggle.addEventListener("change", () => {
            localStorage.setItem(this.baStardPreferenceKeys.autocomplete,
                String(autocompleteToggle.checked));
            apply();
        });
        apply();
    },

    getBAStardCodeEditorOptions(ownerDescriptor = null) {
        return {
            ...this.codeEditorOptions,
            getEditorContext: () => this.getBAStardEditorContextForOwner(
                typeof ownerDescriptor === "function"
                    ? ownerDescriptor()
                    : ownerDescriptor
            ),
        };
    },

    getBAStardEditorContextForOwner(owner = null) {
        const requestedMapId = typeof owner?.mapId === "string"
            ? owner.mapId
            : owner?.scope === "map" && typeof owner?.ownerId === "string"
                ? owner.ownerId
                : null;
        let gameMap = requestedMapId
            ? this.world?.getMap?.(requestedMapId) ?? null
            : null;
        if (gameMap && owner?.placementId) {
            const placement = gameMap.getEntityPlacement?.(owner.placementId);
            const missingAssignment = owner.scope === "partyAssignment" &&
                ! placement?.party?.some(member => member.id === owner.ownerId);
            if (! placement || missingAssignment) {
                gameMap = null;
            }
        }
        return {
            scope: owner?.scope ?? "unknown",
            mapId: gameMap?.id ?? null,
            regionId: gameMap?.regionId ?? null,
            ownerId: owner?.ownerId ?? null,
            ownerType: owner?.ownerType ?? null,
            placementId: owner?.placementId ?? null,
            configurationId: owner?.configurationId ?? null,
            variantId: owner?.variantId ?? null,
        };
    },

    getBAStardResourceCompletions(request = {}) {
        const world = this.world ?? (typeof World !== "undefined" ? World : null);
        if (! world) {
            return [];
        }
        const sources = {
            soundEffect: ["getSoundEffectDefinitions", "Sound Effect"],
            music: ["getMusicDefinitions", "Music"],
            sprite: ["getSpriteDefinitions", "Sprite"],
            portrait: ["getPortraitDefinitions", "Portrait"],
            texture: ["getTextureDefinitions", "Texture"],
            entityDefinition: ["getEntityDefinitions", "Entity Definition"],
            quest: ["getQuestDefinitions", "Quest"],
            moveDefinition: ["getMoveDefinitions", "Move"],
            statusEffectDefinition: ["getStatusEffectDefinitions", "Status Effect"],
            partyMemberDefinition: ["getPartyMemberDefinitions",
                "Party Member"],
            item: ["getItemDefinitions", "Item"],
            weapon: ["getWeaponDefinitions", "Weapon"],
            armor: ["getArmorDefinitions", "Armor"],
            ring: ["getRingDefinitions", "Ring"],
        };
        const source = sources[request.kind];
        if (source) {
            const [method, typeLabel] = source;
            const definitions = typeof world[method] === "function"
                ? world[method]()
                : [];
            return this.normalizeBAStardResourceCompletions(
                definitions,
                request.kind,
                typeLabel
            );
        }

        const details = request.details ?? {};
        if (request.kind === "questProperty") {
            const quest = world.getQuestDefinition?.(details.questId);
            return this.normalizeBAStardResourceCompletions(
                Object.keys(quest?.initialProperties ?? {}).map(id => ({
                    id, name: id,
                })), "questProperty", "Quest Property"
            );
        }
        if (request.kind === "region") {
            return this.normalizeBAStardResourceCompletions(
                (world.regions ?? []).map(region => ({
                    id: region.name,
                    name: region.id === region.name
                        ? region.name
                        : `${region.name} (${region.id})`,
                })),
                "region",
                "Region"
            );
        }
        if (request.kind === "map") {
            let regions = world.regions ?? [];
            if (details.regionName) {
                regions = regions.filter(region =>
                    region.name === details.regionName
                );
                if (regions.length !== 1) {
                    return [];
                }
            } else if (details.implicitRegion) {
                const regionId = request.editorContext?.regionId;
                if (! regionId) {
                    return [];
                }
                regions = regions.filter(region => region.id === regionId);
            }
            const regionIds = new Set(regions.map(region => region.id));
            const maps = (world.maps ?? []).filter(gameMap =>
                regionIds.has(gameMap.regionId)
            );
            const counts = new Map();
            for (const gameMap of maps) {
                counts.set(gameMap.name, (counts.get(gameMap.name) ?? 0) + 1);
            }
            return this.normalizeBAStardResourceCompletions(
                maps.filter(gameMap => counts.get(gameMap.name) === 1)
                    .map(gameMap => ({
                        id: gameMap.name,
                        name: world.getRegion?.(gameMap.regionId)?.name ?? "Map",
                    })),
                "map",
                "Map"
            );
        }
        if (["waypoint", "route"].includes(request.kind)) {
            const map = world.maps.find(map => map.id === request.editorContext?.mapId);
            return this.normalizeBAStardResourceCompletions(
                map?.[request.kind === "waypoint" ? "waypoints" : "routes"] ?? [], request.kind, request.kind);
        }
        if (request.kind === "entrance") {
            const regions = details.regionName
                ? (world.regions ?? []).filter(region =>
                    region.name === details.regionName)
                : (world.regions ?? []).filter(region =>
                    region.id === request.editorContext?.regionId);
            if (regions.length !== 1) {
                return [];
            }
            const maps = (world.maps ?? []).filter(gameMap =>
                gameMap.regionId === regions[0].id &&
                gameMap.name === details.mapName
            );
            if (maps.length !== 1) {
                return [];
            }
            return this.normalizeBAStardResourceCompletions(
                Object.keys(maps[0].getNamedEntrances?.() ?? {}).map(id => ({
                    id, name: maps[0].name,
                })),
                "entrance",
                "Entrance"
            );
        }
        if (request.kind === "entityEvent") {
            const context = request.editorContext;
            const placement = context?.scope === "entityInstance"
                ? world.getMap?.(context.mapId)?.getEntityPlacement?.(context.placementId) : null;
            const definition = placement ? world.getEntityDefinition(placement.definitionId)
                : context?.scope === "definition" && context.ownerType === "entity"
                    ? world.getEntityDefinition(context.ownerId) : null;
            const names = new Set([...Object.keys(definition?.scripts?.events ?? {}),
                ...Object.keys(placement?.scripts?.events ?? {})]);
            return this.normalizeBAStardResourceCompletions([...names]
                .filter(name => !BAStard.engineOnlyEntityEvents.includes(name))
                .map(id => ({ id, name: id })), "entityEvent", "Entity Event");
        }
        if (request.kind === "entityReference") {
            const gameMap = request.editorContext?.mapId
                ? world.getMap?.(request.editorContext.mapId)
                : null;
            return this.normalizeBAStardResourceCompletions(
                (gameMap?.entityPlacements ?? []).map(placement => ({
                    id: placement.id,
                    name: placement.properties?.name ?? placement.definitionId,
                })),
                "entityReference",
                "Map Entity"
            );
        }
        return [];
    },

    normalizeBAStardResourceCompletions(definitions, kind, typeLabel) {
        if (! Array.isArray(definitions)) {
            return [];
        }
        const seen = new Set();
        return definitions.flatMap(definition => {
            const id = typeof definition?.id === "string"
                ? definition.id.trim()
                : "";
            if (! id || seen.has(id)) {
                return [];
            }
            seen.add(id);
            const label = typeof definition.name === "string" &&
                definition.name.trim()
                ? definition.name.trim()
                : id;
            return [{ id, label, kind, typeLabel }];
        }).sort((first, second) => first.id.localeCompare(second.id));
    },

    showScriptEditorDiagnostics(owner, editors, diagnostics) {
        if (! editors) {
            return;
        }
        const grouped = Object.fromEntries(Object.keys(editors).map(
            section => [section, []]));
        for (const diagnostic of diagnostics) {
            const sourceName = diagnostic.source?.name ?? "";
            const sectionName = sourceName.split(":").at(-1);
            const section = sectionName === "functions"
                ? "common" : sectionName;
            const inheritedMember = sourceName.startsWith(
                "partyMemberDefinition:"
            );
            const inherited = Boolean(owner.definitionId) &&
                (inheritedMember || sourceName.startsWith("entityDefinition:"));
            const shared = sourceName === "world:functions" && owner !== this.world;
            const sourceOwner = shared ? this.world : inherited
                ? inheritedMember
                    ? this.world.getPartyMemberDefinition(owner.definitionId)
                    : this.world.getEntityDefinition(owner.definitionId)
                : owner;
            const sourceText = section === "common"
                ? sourceOwner?.scripts.common.source
                : sourceOwner?.scripts.events[section]?.source;
            const target = Object.hasOwn(grouped, section) ? section : "common";
            grouped[target].push({
                ...diagnostic,
                external: shared || inherited || target !== section && Boolean(sourceText),
                sourceText,
            });
        }
        for (const [section, editor] of Object.entries(editors)) {
            editor.setDiagnostics(grouped[section], diagnostics.length
                ? "No error reported in this section."
                : "Scripts compile successfully. Changes apply on Test.");
        }
    },

    appendEntityDefinitionScripts($editor, definition, ownerType = false) {
        const facet = ["world", "map"].includes(ownerType);
        const statusEffect = ownerType === "statusEffect";
        const move = ownerType === "move";
        const item = ownerType === "item" || move;
        const equipment = ["weapon", "armor", "ring"].includes(ownerType);
        const partyMember = ownerType === true;
        const $section = document.createElement("section");
        $section.classList.add("entity-script-editor");
        if (ownerType !== "world") {
            const $heading = document.createElement("h3");
            $heading.textContent = "BAStard scripts";
            $section.append($heading);
        }
        const $description = document.createElement("p");
        $description.textContent = facet
            ? ownerType === "world"
                ? "Load and Unload follow map transitions. Save Plan may " +
                    "further restrict save creation and must remain pure."
                : "Load and Unload run when the preview enters or leaves a map."
            : statusEffect
            ? "Status handlers settle synchronously in bounded mechanics exchanges. Use member queries and queued status effects; presentation belongs in battle responses."
            : item
            ? "Can Use is a read-only eligibility check. Use is the primary " +
                "scripted effect; After Use presents the committed result."
            : equipment
            ? "Equip and Remove run after successful equipment changes."
            : "Default behavior for instances of this " +
            (partyMember ? "party member. Battle plans choose actions; responses react afterward." :
                "entity. Map Load and Map Unload run synchronously when the " +
                "owning map is activated or retired. Runtime entities may " +
                "also react to turns, collisions, wall impacts, explosions, " +
                "removal, and defeat.");
        $section.append($description);

        const $diagnostics = document.createElement("pre");
        $diagnostics.id = facet ? `${ownerType}ScriptDiagnostics` :
            "definitionScriptDiagnostics";
        $diagnostics.setAttribute("role", "status");
        $diagnostics.setAttribute("aria-live", "polite");
        const editors = typeof BAStardCodeEditor === "undefined" ? null : {};
        const updateDiagnostics = current => {
            const { program, diagnostics } = this.world.getScriptProgram(current);
            const warnings = ! facet && ! item && ! equipment && ! partyMember
                ? this.getMovementScriptWarnings(current, program) : [];
            const messages = [...diagnostics, ...warnings];
            $diagnostics.textContent = messages.length
                ? messages.map(entry => entry.message).join("\n")
                : "Scripts compile successfully. Changes apply on the Test tab.";
            $diagnostics.dataset.error = String(diagnostics.length > 0);
            $diagnostics.dataset.warning = String(warnings.length > 0);
            $diagnostics.hidden = Boolean(editors) && warnings.length === 0;
            this.showScriptEditorDiagnostics(current, editors, diagnostics);
        };

        const sections = statusEffect ? [["common", "Common functions"], ...StatusEffectDefinitions.events.map(name => [name, name])] : facet ? [
            ["common", "Common functions"], ["mapLoad", "Map Load"],
            ["mapUnload", "Map Unload"],
            ...(ownerType === "world"
                ? [["savePlan", "Save Plan"]] : []),
        ] : item ? [
            ["common", "Common functions"], ["canUse", "Can Use"],
            ["use", "Use"], ["afterUse", "After Use"],
        ] : equipment ? [
            ["common", "Common functions"], ["equip", "Equip"],
            ["remove", "Remove"],
        ] : partyMember ? [
            ["common", "Common functions"], ["battlePlan", "Battle plan"],
            ["persuade", "Persuade"],
            ["actionResolved", "Action resolved"], ["memberDeath", "Member death"],
            ["battleEnd", "Battle end"],
        ] : [
            ["common", "Common functions"],
            ["mapLoad", "Map Load"], ["mapUnload", "Map Unload"],
            ["act", "Act"], ["childEnded", "Spawned child ended"], ["sequence", "Scripted sequence"],
            ["movePlan", "Movement Destination"],
            ["movementAllowance", "Movement allowance"],
            ["movementBlocked", "Movement blocked"],
            ["destinationReached", "Destination reached"],
            ["pathUnavailable", "Path unavailable"],
            ["beforeMove", "Before Move"],
            ["afterMove", "After Move"],
            ["touch", "Touch"],
            ["enter", "Enter"],
            ["collision", "Realtime collision"],
            ["wallImpact", "Realtime wall impact"],
            ["explode", "Explosion"],
            ["sightEnter", "Sight Enter"],
            ["sightChange", "Sight Change"],
            ["sightLeave", "Sight Leave"],
            ["hear", "Hear"],
            ["remove", "Before removal"], ["defeat", "Before defeat"],
        ];
        if (! facet && ! item && ! equipment && ! partyMember) {
            const $movementHelp = document.createElement("p");
            $movementHelp.className = "entity-script-help";
            $movementHelp.textContent = "Act runs once whenever this entity " +
                "gets an opportunity to act, even when it does not move. It " +
                "runs synchronously after the existing movement phase. " +
                "Movement planning via Movement Destination is autonomous and " +
                "has no side effects. Movement allowance returns a nonnegative integer, " +
                "frozen for this turn. Before Move and After Move run " +
                "synchronously around each committed step; commands are allowed, " +
                "but scripts that pause are not. Scripted sequence runs when triggered by an event and can await owned movement, tracking and overlays. From Map Load, trigger \"sequence\".";
            $section.appendChild($movementHelp);
        }
        const definitionOwnerType = partyMember ? "partyMember" :
            typeof ownerType === "string" ? ownerType : "entity";
        const editorOwner = facet
            ? ownerType === "world"
                ? { scope: "world", ownerType: "world", ownerId: definition.id }
                : { scope: "map", ownerType: "map", ownerId: definition.id,
                    mapId: definition.id }
            : { scope: "definition", ownerType: definitionOwnerType,
                ownerId: definition.id };
        const getCurrent = () => facet
            ? ownerType === "world" ? this.world :
                this.world.getMap(definition.id)
            : equipment
            ? this.world.getInventoryDefinition(
                `${ownerType}Definitions`, definition.id)
            : statusEffect
            ? this.world.getStatusEffectDefinition(definition.id)
            : move
            ? this.world.getMoveDefinition(definition.id)
            : item
            ? this.world.getItemDefinition(definition.id)
            : partyMember
            ? this.world.getPartyMemberDefinition(definition.id)
            : this.world.getEntityDefinition(definition.id);

        let workspace = null;
        const bindings = [];
        const sourceCleanups = [];
        for (const [name, label] of sections) {
            const $label = document.createElement("label");
            const $source = document.createElement("textarea");
            $source.id = facet ? `${ownerType}Source_${name}` :
                `definitionSource_${name}`;
            $label.htmlFor = $source.id;
            $label.textContent = ownerType === "world" ? "Source" : label;
            $source.spellcheck = false;
            $source.setAttribute("autocapitalize", "off");
            $source.value = name === "common"
                ? definition.scripts.common.source
                : definition.scripts.events[name]?.source ?? "";
            const saveSource = () => {
                // We keep focus while saving into the current definition.
                if (workspace?.destroyed) return;
                const current = getCurrent();
                if (! current) {
                    return;
                }
                const scripts = ObjectScripts.fromData(current.scripts);
                const section = name === "common" ? scripts : scripts.events;
                section[name] = { source: $source.value };
                this.world.setObjectScripts(current, scripts);
                definition.scripts = current.scripts;
                updateDiagnostics(current);
                if (ownerType === "world") {
                    this.facetScriptDiagnostics.map?.();
                }
                const placement = this.getScriptEditingPlacement();
                if (partyMember) {
                    this.refreshPartyMemberScriptDiagnostics(current.id);
                } else if (! facet && ! item && ! equipment &&
                    placement?.definitionId === current.id) {
                    this.updateEntityScriptDiagnostics(placement);
                }
            };
            $source.addEventListener("input", saveSource);
            sourceCleanups.push(() => $source.removeEventListener("input", saveSource));
            $section.append($label, $source);
            bindings.push({ name, label, input: $source });
        }
        if (editors) {
            workspace = new BAStardScriptSectionWorkspace($section, bindings, {
                getOwner: getCurrent,
                editorOptions: this.getBAStardCodeEditorOptions(editorOwner),
            });
            Object.assign(editors, workspace.editors);
        }
        if (editors) {
            const cleanups = facet ? this.facetScriptCleanups[ownerType] :
                this.definitionPreviewCleanups;
            cleanups.push(() => {
                sourceCleanups.forEach(cleanup => cleanup());
                Object.values(editors).forEach(editor => editor.destroy());
            });
        }
        if (facet) {
            this.facetScriptDiagnostics[ownerType] = () =>
                getCurrent() && updateDiagnostics(getCurrent());
        }
        updateDiagnostics(definition);
        $section.appendChild($diagnostics);
        $editor.appendChild($section);
    },

    facetScriptCleanups: { world: [], map: [] },
    facetScriptDiagnostics: {},
    facetScriptOwners: {},

    updateFacetScriptEditors() {
        for (const type of ["world", "map"]) {
            const host = document.getElementById(`${type}ScriptEditors`);
            const owner = type === "world" ? this.world : this.getCurrentMap();
            if (! host || this.facetScriptOwners[type] === owner) {
                continue;
            }
            for (const cleanup of this.facetScriptCleanups[type]) {
                cleanup();
            }
            this.facetScriptCleanups[type] = [];
            delete this.facetScriptDiagnostics[type];
            this.facetScriptOwners[type] = owner;
            host.replaceChildren();
            if (owner) {
                this.appendEntityDefinitionScripts(host, owner, type);
            }
        }
    },

    partyMemberScriptEditors: [],

    clearPartyMemberScriptEditors() {
        for (const record of this.partyMemberScriptEditors) {
            for (const cleanup of record.cleanups) {
                cleanup();
            }
            for (const editor of Object.values(record.editors ?? {})) {
                editor.destroy();
            }
        }
        this.partyMemberScriptEditors = [];
    },

    refreshPartyMemberScriptDiagnostics(definitionId) {
        for (const record of this.partyMemberScriptEditors) {
            if (record.definitionId === definitionId) {
                record.updateDiagnostics();
            }
        }
    },

    appendPartyMemberOverrideScripts($item, options) {
        const {
            editorOwner,
            ownerId,
            title,
            getCurrent,
            registerCleanup,
        } = options;
        const $details = document.createElement("section");
        $details.classList.add("entity-script-editor");
        $details.dataset.partyScripts = ownerId;
        const $summary = document.createElement("h4");
        $summary.textContent = title;
        const $description = document.createElement("p");
        $description.textContent = "Blank or comment-only fields use the " +
            "definition. Common replaces its entire Common section. " +
            "Return false in Battle plan to take no action.";
        const $diagnostics = document.createElement("pre");
        $diagnostics.setAttribute("role", "status");
        const editors = typeof BAStardCodeEditor === "undefined" ? null : {};
        const cleanups = [];
        const bindings = [];
        const updateDiagnostics = () => {
            const current = getCurrent();
            if (! current) {
                return;
            }
            const draft = this.isEntityBrushEditing() &&
                editorOwner.scope === "partyAssignment";
            const { diagnostics } = draft
                ? this.world.scriptPrograms.get(current,
                    "editor:brush:party", this.world.getPartyMemberDefinition(
                        current.definitionId))
                : this.world.getScriptProgram(current);
            $diagnostics.textContent = diagnostics.length
                ? diagnostics.map(entry => entry.message).join("\n")
                : "Scripts compile successfully. Changes apply on Test.";
            $diagnostics.hidden = Boolean(editors);
            $details.dataset.error = String(diagnostics.length > 0);
            $summary.textContent = title +
                (diagnostics.length ? ": contains errors" : "");
            this.showScriptEditorDiagnostics(current, editors, diagnostics);
        };
        $details.append($summary, $description);
        for (const [name, label] of [["common", "Common functions"],
            ["battlePlan", "Battle plan"], ["persuade", "Persuade"],
            ["actionResolved", "Action resolved"],
            ["memberDeath", "Member death"], ["battleEnd", "Battle end"]]) {
            const $label = document.createElement("label");
            const $source = document.createElement("textarea");
            $source.id = `partySource_${ownerId}_${name}`;
            $source.dataset.partyScriptSection = name;
            $label.htmlFor = $source.id;
            $label.textContent = label;
            $source.spellcheck = false;
            $source.setAttribute("autocapitalize", "off");
            $source.placeholder = "Use definition source";
            const currentScripts = getCurrent()?.scripts ??
                ObjectScripts.create();
            $source.value = name === "common"
                ? currentScripts.common.source
                : currentScripts.events[name]?.source ?? "";
            const saveSource = () => {
                const current = getCurrent();
                if (! current) {
                    return;
                }
                const scripts = ObjectScripts.fromData(current.scripts);
                const section = name === "common" ? scripts : scripts.events;
                section[name] = { source: $source.value };
                if (this.isEntityBrushEditing() &&
                    editorOwner.scope === "partyAssignment") {
                    current.scripts = scripts;
                    this.syncEntityBrushPlacement();
                } else {
                    this.world.setObjectScripts(current, scripts);
                }
                updateDiagnostics();
            };
            $source.addEventListener("input", saveSource);
            cleanups.push(() => $source.removeEventListener("input", saveSource));
            $details.append($label, $source);
            bindings.push({ name, label, input: $source });
        }
        if (editors) {
            const workspace = new BAStardScriptSectionWorkspace(
                $details, bindings, {
                    getOwner: getCurrent,
                    getDefaultSource: (owner, name) => {
                        const definition = this.world.getPartyMemberDefinition(
                            owner?.definitionId);
                        return name === "common"
                            ? definition?.scripts?.common?.source ?? ""
                            : definition?.scripts?.events?.[name]?.source ?? "";
                    },
                    editorOptions: this.getBAStardCodeEditorOptions(
                        editorOwner),
                });
            Object.assign(editors, workspace.editors);
        }
        registerCleanup?.({ editors, updateDiagnostics, cleanups });
        $details.appendChild($diagnostics);
        $item.appendChild($details);
        updateDiagnostics();
    },

    appendPartyMemberAssignmentScripts($item, placement, assignment) {
        const mapId = this.getMapEntityInspectorMap().id;
        this.appendPartyMemberOverrideScripts($item, {
            editorOwner: {
                scope: "partyAssignment",
                ownerType: "partyMemberAssignment",
                ownerId: assignment.id,
                placementId: placement.id,
                mapId,
            },
            ownerId: assignment.id,
            title: `BAStard overrides (${assignment.id})`,
            getCurrent: () => {
                const currentPlacement = this.getScriptEditingPlacement();
                const isSelected = this.getMapEntityInspectorMap()?.id ===
                    mapId && currentPlacement?.id === placement.id;
                if (! isSelected) return null;
                return currentPlacement.party.find(member =>
                    member.id === assignment.id) ?? null;
            },
            registerCleanup: record => this.partyMemberScriptEditors.push({
                ...record,
                definitionId: assignment.definitionId,
            }),
        });
    },

    appendPartyConfigurationMemberScripts($item, configurationId,
        variantId, slotId) {
        const ownerId = `${configurationId}_${variantId}_${slotId}`;
        const getCurrent = () => this.world
            .getPartyConfigurationDefinition(configurationId)
            ?.variants.find(variant => variant.id === variantId)
            ?.members.find(member => member.slotId === slotId) ?? null;
        this.appendPartyMemberOverrideScripts($item, {
            editorOwner: {
                scope: "partyConfigurationMember",
                ownerType: "partyConfigurationMember",
                ownerId: slotId,
                configurationId,
                variantId,
            },
            ownerId,
            title: "BAStard Scripts",
            getCurrent,
            registerCleanup: record => {
                this.definitionPreviewCleanups.push(() => {
                    for (const cleanup of record.cleanups) cleanup();
                    for (const editor of Object.values(
                        record.editors ?? {})) {
                        editor.destroy();
                    }
                });
            },
        });
    },

    getScriptEditingPlacement() {
        return this.getMapEntityInspectorMap()?.getEntityPlacement(
            this.getMapEntityInspectorPlacementId()
        ) ?? null;
    },

    initializeEntityScripts() {
        const common = document.getElementById("entityScriptCommon");
        if (! common) return;
        this.instanceScriptHost = common.closest(".entity-script-editor");
        this.instanceScriptSources = [...this.instanceScriptHost.querySelectorAll("textarea")]
            .map(input => ({
                name: input.id === "entityScriptCommon" ? "common" : input.id.slice("entitySource_".length),
                label: input.labels[0]?.textContent.trim() ?? input.id,
                input,
            }));
        for (const { input } of this.instanceScriptSources) {
            input.addEventListener("input", () => this.saveEntityScripts());
        }
        this.instanceCodeEditors = null;
    },

    clearInstanceScriptWorkspace() {
        this.instanceScriptWorkspace?.destroy();
        this.instanceScriptWorkspace = null;
        this.instanceCodeEditors = null;
    },

    saveEntityScripts() {
        const placement = this.getScriptEditingPlacement();
        if (! placement) {
            return;
        }
        const scripts = ObjectScripts.fromData(placement.scripts);
        scripts.common.source = document.getElementById("entityScriptCommon").value;
        for (const eventName of ["mapLoad", "mapUnload", "act", "childEnded", "sequence", "touch",
            "enter", "movePlan", "movementAllowance", "movementBlocked",
            "destinationReached", "pathUnavailable", "beforeMove", "afterMove",
            "collision", "wallImpact", "explode", "sightEnter", "sightChange",
            "sightLeave", "hear", "remove", "defeat"]) {
            // We retain draft text even when it does not define a handler.
            scripts.events[eventName] = {
                source: document.getElementById(
                    `entitySource_${eventName}`
                ).value,
            };
        }
        if (this.isEntityBrushEditing()) {
            placement.scripts = scripts;
            this.syncEntityBrushPlacement();
        } else {
            this.world.setObjectScripts(placement, scripts);
        }
        if (! this.isEntityBrushEditing()) {
            this.updateMapEntityPlacementSelector();
        }
        this.updateEntityScriptDiagnostics(placement);
    },

    updateEntityScripts(placement) {
        if (! this.instanceScriptSources) return;
        if (this.instanceScriptWorkspace?.owner !== placement) {
            this.clearInstanceScriptWorkspace();
            for (const { name, input } of this.instanceScriptSources) {
                input.value = name === "common" ? placement.scripts.common.source
                    : placement.scripts.events[name]?.source ?? "";
            }
            if (typeof BAStardCodeEditor !== "undefined") {
                const mapId = this.getCurrentMap().id;
                const ownerId = placement.id;
                const getOwner = () => this.getScriptEditingPlacement() ===
                    placement ? placement : null;
                const getDefaultSource = (owner, name) => {
                    const definition = this.world.getEntityDefinition(
                        owner?.definitionId);
                    return name === "common"
                        ? definition?.scripts?.common?.source ?? ""
                        : definition?.scripts?.events?.[name]?.source ?? "";
                };
                this.instanceScriptWorkspace = new BAStardScriptSectionWorkspace(
                    this.instanceScriptHost, this.instanceScriptSources, {
                        getOwner,
                        getDefaultSource,
                        entityInstanceIndicators: true,
                        editorOptions: this.getBAStardCodeEditorOptions({
                            scope: "entityInstance", ownerType: "entityInstance",
                            ownerId, placementId: ownerId, mapId,
                        }),
                    });
                this.instanceCodeEditors = this.instanceScriptWorkspace.editors;
            }
        } else {
            this.instanceScriptWorkspace.refresh();
        }
        this.updateEntityScriptDiagnostics(placement);
    },

    updateEntityScriptDiagnostics(placement) {
        const $diagnostics = document.getElementById("entityScriptDiagnostics");
        if (! $diagnostics) {
            return;
        }
        const { program, diagnostics } = this.isEntityBrushEditing()
            ? this.world.scriptPrograms.get(
                placement, "editor:brush", this.world.getEntityDefinition(
                    placement.definitionId))
            : this.world.getScriptProgram(placement);
        const warnings = program
            ? this.getMovementScriptWarnings(placement, program) : [];
        const messages = [...diagnostics, ...warnings];
        $diagnostics.textContent = messages.length
            ? messages.map(entry => entry.message).join("\n")
            : "Scripts compile successfully. Changes apply on the Test tab.";
        $diagnostics.dataset.error = String(diagnostics.length > 0);
        $diagnostics.dataset.warning = String(warnings.length > 0);
        $diagnostics.hidden = Boolean(this.instanceCodeEditors) &&
            warnings.length === 0;
        this.showScriptEditorDiagnostics(placement, this.instanceCodeEditors,
            diagnostics);
    },

    scriptPreviewOutputOrder: "newest-first",
    scriptPreviewTimeFormat: "12-hour",

    getDefaultScriptPreviewTimeFormat(locale = undefined) {
        try {
            const options = new Intl.DateTimeFormat(locale, { hour: "numeric" })
                .resolvedOptions();
            if (typeof options.hour12 === "boolean") {
                return options.hour12 ? "12-hour" : "24-hour";
            }
        } catch {
            // Use a 12-hour clock if locale information is unavailable.
        }
        return "12-hour";
    },

    resolveScriptPreviewTimeFormat(value) {
        return ["12-hour", "24-hour"].includes(value)
            ? value : this.getDefaultScriptPreviewTimeFormat();
    },

    initializeScriptPreviewOutputPreferences() {
        const select = document.getElementById("editorBAStardOutputOrder");
        const timeFormat = document.getElementById("editorBAStardTimeFormat");
        if (! select) return;
        let stored;
        let storedTimeFormat;
        try {
            stored = localStorage.getItem(this.baStardPreferenceKeys.outputOrder);
            storedTimeFormat = localStorage.getItem(
                this.baStardPreferenceKeys.timeFormat);
        } catch {
            // A storage restriction should not disable the editor's log.
        }
        this.scriptPreviewTimeFormat = this.resolveScriptPreviewTimeFormat(
            storedTimeFormat);
        if (timeFormat) {
            timeFormat.value = this.scriptPreviewTimeFormat;
            timeFormat.addEventListener("change", () => {
                this.setScriptPreviewTimeFormat(timeFormat.value);
            });
        }
        this.setScriptPreviewOutputOrder(stored, { persist: false });
        select.addEventListener("change", () => {
            this.setScriptPreviewOutputOrder(select.value);
        });
    },

    setScriptPreviewOutputOrder(value, { persist = true } = {}) {
        this.scriptPreviewOutputOrder = value === "newest-last"
            ? value : "newest-first";
        const select = document.getElementById("editorBAStardOutputOrder");
        if (select) select.value = this.scriptPreviewOutputOrder;
        if (persist) {
            try {
                localStorage.setItem(this.baStardPreferenceKeys.outputOrder,
                    this.scriptPreviewOutputOrder);
            } catch {
                // Keep the selection usable for this editor session.
            }
        }
        this.renderScriptPreviewOutput();
    },

    setScriptPreviewTimeFormat(value) {
        this.scriptPreviewTimeFormat = this.resolveScriptPreviewTimeFormat(value);
        const select = document.getElementById("editorBAStardTimeFormat");
        if (select) select.value = this.scriptPreviewTimeFormat;
        try {
            localStorage.setItem(this.baStardPreferenceKeys.timeFormat,
                this.scriptPreviewTimeFormat);
        } catch {
            // Keep timestamps usable when persistent storage is unavailable.
        }
        const output = document.getElementById("scriptPreviewOutput");
        if (! output) return;
        const scroll = this.captureScriptPreviewScroll(output);
        for (const node of output.children) {
            const entry = this.scriptPreviewEntries?.find(record =>
                String(record.id) === node.dataset.entryId);
            if (entry) this.updateScriptPreviewTimestamp(
                node.querySelector(".script-output-time"), entry.timestamp);
        }
        this.restoreScriptPreviewScroll(output, scroll);
    },

    updateScriptPreviewTimestamp(node, timestamp) {
        const date = new Date(timestamp);
        const options = { hour: this.scriptPreviewTimeFormat === "12-hour"
            ? "numeric" : "2-digit", minute: "2-digit", second: "2-digit",
            hourCycle: this.scriptPreviewTimeFormat === "12-hour" ? "h12" : "h23" };
        node.textContent = date.toLocaleTimeString(undefined, options);
        node.dateTime = date.toISOString();
        node.title = date.toLocaleString(undefined, { ...options,
            year: "numeric", month: "long", day: "numeric", timeZoneName: "short" });
        node.setAttribute("aria-label", `Logged at ${node.title}`);
    },

    getScriptPreviewOwnerContext(owner) {
        const maps = this.world?.maps ?? [];
        const entityMap = maps.filter(candidate =>
            owner.startsWith(`${candidate.id}/`))
            .sort((a, b) => b.id.length - a.id.length)[0];
        const map = entityMap ?? (owner.startsWith("map:")
            ? maps.find(candidate => candidate.id === owner.slice(4)) : null);
        if (! map) return null;
        return { mapName: String(map.name ?? map.id).slice(0, 4096),
            entityId: entityMap ? owner.slice(map.id.length + 1) || null : null };
    },

    getScriptPreviewEventDescription(event, ownerContext = null) {
        const entity = ownerContext?.entityId
            ? `@${ownerContext.entityId.replace(/^@/, "")}` : "the entity";
        const map = ownerContext?.mapName
            ? `the map ${ownerContext.mapName}` : "this map";
        const descriptions = {
            touch: `An actor touched ${entity}`,
            enter: `An actor entered ${entity}'s cell`,
            act: `${entity} received an opportunity to act`,
            load: `${entity} was loaded into the running map`,
            unload: `${entity} was unloaded from the running map`,
            mapLoad: `The game entered ${map}`,
            mapUnload: `The game left ${map}`,
            movePlan: `${entity} planned its next destination`,
            beforeMove: `${entity} was about to attempt a movement step`,
            afterMove: `${entity} completed a movement step`,
            defeat: `${entity} was defeated`,
            hear: `${entity} heard a sound`,
            sight: `${entity}'s visual perception changed`,
            talk: `An actor started a conversation with ${entity}`,
            runtime: "Output from the running preview",
            start: "The editor was starting the game preview",
        };
        return Object.hasOwn(descriptions, event) ? descriptions[event]
            : `The ${event} script event ran`;
    },

    normalizeScriptPreviewOutputEntry(entry) {
        if (typeof entry?.message !== "string") return null;
        const text = (value, fallback) =>
            ["string", "number"].includes(typeof value)
                ? String(value).slice(0, 4096) : fallback;
        const owner = text(entry.owner, "preview");
        return {
            level: ["debug", "info", "warn", "error", "log"]
                .includes(entry.level) ? entry.level : "log",
            owner,
            ownerContext: this.getScriptPreviewOwnerContext(owner),
            event: text(entry.event, "runtime"),
            code: typeof entry.code === "string" && entry.code
                ? entry.code.slice(0, 4096) : null,
            message: entry.message.slice(0, 2000),
            timestamp: Date.now(),
        };
    },

    createScriptPreviewOutputElement(entry) {
        const node = document.createElement("div");
        node.className = "script-output-entry";
        node.dataset.entryId = String(entry.id);
        const level = document.createElement("span");
        level.className = "script-output-level";
        level.dataset.level = entry.level;
        const label = entry.level === "warn" ? "Warning"
            : entry.level[0].toUpperCase() + entry.level.slice(1);
        level.title = label;
        level.setAttribute("role", "img");
        level.setAttribute("aria-label", label);
        const content = document.createElement("div");
        content.className = "script-output-content";
        const context = document.createElement("div");
        context.className = "script-output-context";
        const header = document.createElement("div");
        header.className = "script-output-header";
        const field = (className, value, title) => {
            const span = document.createElement("span");
            span.className = className;
            span.textContent = value;
            span.title = title;
            return span;
        };
        const separator = document.createElement("span");
        separator.textContent = " / ";
        separator.setAttribute("aria-hidden", "true");
        if (entry.code) {
            context.append(field("script-output-code", `[${entry.code}]`,
                "Log message code"));
            const space = document.createElement("span");
            space.textContent = " ";
            space.setAttribute("aria-hidden", "true");
            context.append(space);
        }
        const owner = entry.ownerContext;
        const entity = owner?.entityId
            ? `@${owner.entityId.replace(/^@/, "")}` : null;
        const ownerLabel = owner ? `${owner.mapName}${entity ? `: ${entity}` : ""}`
            : entry.owner;
        const ownerTitle = owner ? entity
            ? `Logged by ${entity} in the map ${owner.mapName}`
            : `Logged by the map ${owner.mapName}` : entry.owner === "world"
                ? "Logged by the world script" : `Logged by ${entry.owner}`;
        context.append(field("script-output-owner", ownerLabel, ownerTitle), separator,
            field("script-output-event", entry.event,
                this.getScriptPreviewEventDescription(entry.event, owner)));
        const time = document.createElement("time");
        time.className = "script-output-time";
        this.updateScriptPreviewTimestamp(time, entry.timestamp);
        header.append(context, time);
        const message = document.createElement("div");
        message.className = "script-output-message";
        message.textContent = entry.message;
        content.append(header, message);
        node.append(level, content);
        return node;
    },

    captureScriptPreviewScroll(output) {
        const newestFirst = this.scriptPreviewOutputOrder === "newest-first";
        const following = newestFirst ? output.scrollTop <= 24
            : output.scrollHeight - output.clientHeight - output.scrollTop <= 24;
        if (following) return { following, anchors: [] };
        const bounds = output.getBoundingClientRect();
        const anchors = [...output.children].map(node => ({
            node, bounds: node.getBoundingClientRect(),
        })).filter(entry => entry.bounds.bottom > bounds.top &&
            entry.bounds.top < bounds.bottom);
        return { following, anchors };
    },

    restoreScriptPreviewScroll(output, scroll) {
        if (scroll.following) {
            output.scrollTop = this.scriptPreviewOutputOrder === "newest-first"
                ? 0 : output.scrollHeight;
            return;
        }
        // Use a surviving visible entry as the anchor. This also accounts for
        // differently sized entries evicted at either end of the 100-item cap.
        const anchor = scroll.anchors.find(entry => output.contains(entry.node));
        if (anchor) output.scrollTop +=
            anchor.node.getBoundingClientRect().top - anchor.bounds.top;
    },

    renderScriptPreviewOutput() {
        const output = document.getElementById("scriptPreviewOutput");
        if (! output) return;
        const entries = [...(this.scriptPreviewEntries ?? [])];
        if (this.scriptPreviewOutputOrder === "newest-first") entries.reverse();
        // Reordering retained history is not a new batch of script events.
        output.setAttribute("aria-live", "off");
        output.replaceChildren(...entries.map(entry =>
            this.createScriptPreviewOutputElement(entry)));
        output.scrollTop = this.scriptPreviewOutputOrder === "newest-first"
            ? 0 : output.scrollHeight;
        if (this.scriptPreviewAnnouncementFrame) {
            cancelAnimationFrame(this.scriptPreviewAnnouncementFrame);
        }
        this.scriptPreviewAnnouncementFrame = requestAnimationFrame(() => {
            output.setAttribute("aria-live", "polite");
            this.scriptPreviewAnnouncementFrame = null;
        });
    },

    appendScriptPreviewOutput(entry) {
        const output = document.getElementById("scriptPreviewOutput");
        const normalized = this.normalizeScriptPreviewOutputEntry(entry);
        if (! output || ! normalized) return;
        const scroll = this.captureScriptPreviewScroll(output);
        this.nextScriptPreviewEntryId = (this.nextScriptPreviewEntryId ?? 0) + 1;
        const record = { ...normalized, id: this.nextScriptPreviewEntryId };
        this.scriptPreviewEntries ??= [];
        this.scriptPreviewEntries.push(record);
        const node = this.createScriptPreviewOutputElement(record);
        const newestFirst = this.scriptPreviewOutputOrder === "newest-first";
        if (newestFirst) output.prepend(node);
        else output.append(node);
        if (this.scriptPreviewEntries.length > 100) {
            this.scriptPreviewEntries.shift();
            (newestFirst ? output.lastElementChild : output.firstElementChild)
                ?.remove();
        }
        this.restoreScriptPreviewScroll(output, scroll);
    },

    clearScriptPreviewOutput() {
        this.scriptPreviewEntries = [];
        document.getElementById("scriptPreviewOutput")?.replaceChildren();
    },
});
