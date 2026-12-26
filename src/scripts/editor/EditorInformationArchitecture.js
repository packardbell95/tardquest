"use strict";

/* Editor-only information architecture and project-state presentation.
 * This module intentionally derives everything from World instead of adding
 * UI state to the World format. */
Object.assign(Editor, {
    informationArchitecture: {
        /* The saved signature is the current clean baseline. On startup this
         * is the untouched starter World, which need not exist in a file. */
        savedSignature: null,
        initialSignature: null,
        currentSignature: null,
        dirty: true,
        initialized: false,
        refreshTimer: null,
        observer: null,
        mapBrowserKey: null,
        mapQuickSwitcherOptionsKey: null,
        problemKey: null,
        problemOwners: [],
        worldTab: "overview",
        overviewInspectorTab: "problems",
    },

    initializeInformationArchitecture() {
        const state = this.informationArchitecture;
        if (state.initialized) {
            return;
        }
        state.initialized = true;

        const $worldTabs = [...document.querySelectorAll("[data-world-tab]")];
        for (const [$index, $tab] of $worldTabs.entries()) {
            $tab.addEventListener("click", () =>
                this.selectWorldTab($tab.dataset.worldTab));
            $tab.addEventListener("keydown", event => {
                if (! ["ArrowLeft", "ArrowRight", "Home", "End"]
                    .includes(event.key)) {
                    return;
                }
                event.preventDefault();
                const next = event.key === "Home" ? 0 :
                    event.key === "End" ? $worldTabs.length - 1 :
                    ($index + (event.key === "ArrowRight" ? 1 : -1) +
                        $worldTabs.length) % $worldTabs.length;
                this.selectWorldTab($worldTabs[next].dataset.worldTab);
                $worldTabs[next].focus();
            });
        }
        for (const [index, tabId] of ["problems", "resources"].entries()) {
            const $tab = document.getElementById(index === 0
                ? "worldProblemsTab" : "worldResourcesTab");
            $tab?.addEventListener("click", () => {
                this.selectWorldInspectorTab(tabId);
            });
            $tab?.addEventListener("keydown", event => {
                if (! ["ArrowLeft", "ArrowRight", "Home", "End"]
                    .includes(event.key)) {
                    return;
                }
                event.preventDefault();
                const next = event.key === "Home" ? 0 :
                    event.key === "End" ? 1 : 1 - index;
                const target = next === 0 ? "problems" : "resources";
                this.selectWorldInspectorTab(target);
                document.getElementById(next === 0
                    ? "worldProblemsTab" : "worldResourcesTab")?.focus();
            });
        }
        this.selectWorldInspectorTab(state.overviewInspectorTab);
        this.selectWorldTab(state.worldTab);

        document.querySelectorAll("[data-editor-destination]").forEach(
            $button => $button.addEventListener("click", () => {
                this.openEditorDestination($button.dataset.editorDestination);
            })
        );
        document.querySelectorAll("[data-editor-tab]").forEach(
            $button => $button.addEventListener("click", () => {
                this.openEditorDestination($button.dataset.editorTab);
            })
        );
        document.addEventListener("change", () => this.updateAssetNavigation());
        this.updateAssetNavigation();
        for (const id of [
            "definitionEditor", "textureEditor", "backgroundEditor",
            "soundEditor", "viewportOverlayEditor", "mapCellInspector",
            "mapEntityInspector",
        ]) {
            const $inspector = document.getElementById(id);
            $inspector?.classList.add("inspector");
        }

        const $mapSearch = document.getElementById("mapBrowserSearch");
        const $mapList = document.getElementById("mapBrowserList");
        $mapSearch?.addEventListener("input", () => {
            state.mapBrowserKey = null;
            this.updateMapBrowser();
        });
        $mapList?.addEventListener("change", event => {
            if (event.currentTarget.value) {
                this.selectMap(event.currentTarget.value);
                this.updateInformationArchitecture(true);
            }
        });

        window.addEventListener("beforeunload", event => {
            if (! this.hasUnsavedWorldChanges()) {
                return;
            }
            event.preventDefault();
            event.returnValue = "";
        });

        for (const eventName of ["change", "input", "click", "pointerup"]) {
            document.addEventListener(eventName, () => {
                this.scheduleInformationArchitectureUpdate();
            });
        }

        const $workspace = document.getElementById("editorWorkspace");
        if ($workspace && typeof MutationObserver === "function") {
            state.observer = new MutationObserver(mutations => {
                const editorChanged = mutations.some(mutation =>
                    ! mutation.target.closest?.(
                        "#worldOverview, #worldProblems, #mapContextBreadcrumb, " +
                        "#mapBrowserList, #mapQuickSwitch, [data-empty-for], " +
                        "[data-count-for]"
                    )
                );
                if (editorChanged) {
                    this.scheduleInformationArchitectureUpdate(50);
                }
            });
            state.observer.observe($workspace, {
                childList: true,
                characterData: true,
                subtree: true,
            });
        }

        state.initialSignature = this.getWorldSignature();
        if (state.initialSignature !== null) {
            state.savedSignature = state.initialSignature;
        }
        this.updateWorldDirtyState(state.initialSignature);
        this.installCollectionEmptyStates();
        this.updateInformationArchitecture(true);
    },

    scheduleInformationArchitectureUpdate(delay = 0) {
        const state = this.informationArchitecture;
        if (state.refreshTimer !== null) {
            clearTimeout(state.refreshTimer);
        }
        state.refreshTimer = window.setTimeout(() => {
            state.refreshTimer = null;
            this.updateInformationArchitecture();
        }, delay);
    },

    getWorldSignature() {
        try {
            return JSON.stringify(this.getAuthoredWorldData?.() ?? this.world.toData());
        } catch (error) {
            console.warn("Could not determine the editor save state", error);
            return null;
        }
    },

    updateWorldDirtyState(signature = this.getWorldSignature()) {
        const state = this.informationArchitecture;
        state.currentSignature = signature;
        if (signature === null || state.savedSignature === null) {
            /* A serialization failure cannot prove that authored work is
             * clean. Preserve the safe, protective state. */
            state.dirty = true;
        } else {
            state.dirty = signature !== state.savedSignature;
        }
        return state.dirty;
    },

    hasUnsavedWorldChanges() {
        const dirty = this.updateWorldDirtyState();
        this.updateSaveStateIndicators();
        return dirty;
    },

    markWorldSaved(signature = this.getWorldSignature()) {
        const currentSignature = this.getWorldSignature();
        if (signature === null) {
            this.updateWorldDirtyState(signature);
            this.updateSaveStateIndicators();
            return false;
        }
        this.informationArchitecture.savedSignature = signature;
        this.updateWorldDirtyState(currentSignature);
        this.updateSaveStateIndicators();
        this.updateInformationArchitecture(true);
        return true;
    },

    confirmDiscardUnsavedWorld(action = "Open another World") {
        if (! this.hasUnsavedWorldChanges()) {
            return true;
        }
        return window.confirm(
            `${action} and discard the current unsaved changes?`
        );
    },

    updateInformationArchitecture(force = false) {
        const state = this.informationArchitecture;
        const signature = this.getWorldSignature();
        const worldChanged = signature !== state.currentSignature;
        this.updateWorldDirtyState(signature);

        this.updateSaveStateIndicators();
        this.updateMapContext();
        this.updateMapBrowser();
        this.updateCollectionEmptyStates();

        if (force || worldChanged) {
            const problems = this.getWorldScriptProblems();
            this.updateWorldOverview(problems);
            this.updateWorldProblems(problems);
        }
    },

    selectWorldTab(tabId = "overview") {
        const tabs = [...document.querySelectorAll("[data-world-tab]")];
        const valid = tabs.some(tab => tab.dataset.worldTab === tabId)
            ? tabId : "overview";
        this.informationArchitecture.worldTab = valid;
        for (const $tab of tabs) {
            const selected = $tab.dataset.worldTab === valid;
            if (selected) {
                $tab.setAttribute("aria-current", "page");
            } else {
                $tab.removeAttribute("aria-current");
            }
            $tab.tabIndex = selected ? 0 : -1;
        }
        document.querySelectorAll("[data-world-panel]").forEach($panel => {
            $panel.hidden = $panel.dataset.worldPanel !== valid;
        });
        return valid;
    },

    updateSaveStateIndicators() {
        const dirty = this.informationArchitecture.dirty;
        const savedToFile = ! dirty && Boolean(
            this.worldFileEditing?.filename
        );
        const status = dirty ? "dirty" : savedToFile ? "saved" : "clean";
        const text = dirty ? "Unsaved changes" :
            savedToFile ? "Saved" : "No changes";
        const $output = document.getElementById("editorStatusSaveState");
        if (! $output) {
            return;
        }
        $output.textContent = text;
        $output.dataset.saveState = status;
        if (dirty) {
            $output.dataset.dirty = "true";
        } else {
            delete $output.dataset.dirty;
        }
    },

    updateAssetNavigation() {
        for (const $button of document.querySelectorAll(
            "#assetNavigation [data-editor-tab]"
        )) {
            if (document.getElementById($button.dataset.editorTab).checked) {
                $button.setAttribute("aria-current", "page");
            } else {
                $button.removeAttribute("aria-current");
            }
        }

        const visualLabels = {
            image: "Images",
            surface: "Textures",
            background: "Backgrounds",
            sprite: "Sprites",
            portrait: "Portraits",
            viewportOverlay: "Viewport Overlays",
        };
        const $visualHeading = document.getElementById(
            "visualSectionHeading"
        );
        if ($visualHeading) {
            $visualHeading.textContent =
                visualLabels[this.textureSectionType] ?? "Visuals";
        }

        const $audioHeading = document.getElementById(
            "audioSectionHeading"
        );
        if ($audioHeading) {
            $audioHeading.textContent = this.soundEditing.type === "music"
                ? "Music" : "Sound Effects";
        }
    },

    openEditorDestination(destination) {
        if (destination?.startsWith("#")) {
            const $target = document.querySelector(destination);
            if ($target?.closest(".world-workspace")) {
                this.openEditorDestination("tabWorld");
                this.selectWorldTab($target.closest("[data-world-panel]")
                    ?.dataset.worldPanel ?? "overview");
                if ($target instanceof HTMLDetailsElement) {
                    $target.open = true;
                }
            }
            $target?.scrollIntoView({
                behavior: "smooth",
                block: "start",
            });
            return;
        }
        const $tab = document.getElementById(destination);
        if (! $tab) {
            return;
        }
        $tab.checked = true;
        $tab.dispatchEvent(new Event("change", { bubbles: true }));
    },

    createOverviewCard(label, value, destination = null) {
        const $card = document.createElement("article");
        $card.className = "summary-card";
        const $label = document.createElement("small");
        $label.textContent = label;
        const $value = destination
            ? document.createElement("button")
            : document.createElement("strong");
        $value.textContent = String(value);
        if (destination) {
            $value.type = "button";
            $value.classList.add("clickable");
            $value.dataset.editorDestination = destination;
            $value.addEventListener("click", () => {
                this.openEditorDestination(destination);
            });
        }

        $card.append($label, $value);
        return $card;
    },

    createEditorUsagePanel(references = []) {
        const $section = document.createElement("section");
        $section.className = "usage-panel";
        const $heading = document.createElement("h3");
        $heading.textContent = "Used by";
        $section.appendChild($heading);
        if (! references.length) {
            const $empty = document.createElement("p");
            $empty.textContent = "No direct references found.";
            $section.appendChild($empty);
            return $section;
        }
        const $list = document.createElement("ul");
        for (const reference of references) {
            const $item = document.createElement("li");
            const $button = document.createElement("button");
            $button.type = "button";
            $button.textContent = reference.label;
            $button.addEventListener("click", () => {
                if (reference.mapId && this.world.getMap(reference.mapId)) {
                    this.selectMap(reference.mapId);
                    this.openEditorDestination("tabMap");
                }
            });
            $item.appendChild($button);
            $list.appendChild($item);
        }
        $section.appendChild($list);
        return $section;
    },

    selectWorldInspectorTab(tabId = "problems") {
        const selected = tabId === "resources" ? "resources" : "problems";
        this.informationArchitecture.overviewInspectorTab = selected;
        for (const [tab, tabElementId, panelId] of [
            ["problems", "worldProblemsTab", "worldProblems"],
            ["resources", "worldResourcesTab", "worldRuntimeResources"],
        ]) {
            const active = selected === tab;
            const $tab = document.getElementById(tabElementId);
            const $panel = document.getElementById(panelId);
            $tab?.setAttribute("aria-selected", String(active));
            if ($tab) {
                $tab.tabIndex = active ? 0 : -1;
            }
            if ($panel) {
                $panel.hidden = ! active;
            }
        }
        if (selected === "resources") {
            this.renderWorldRuntimeResourceControls?.();
        }
    },

    renderWorldOverviewIdentity() {
        const $name = document.getElementById("worldOverviewName");
        const $description = document.getElementById(
            "worldOverviewDescription");
        const $splash = document.getElementById("worldOverviewSplash");
        const $image = document.getElementById("worldOverviewSplashImage");
        const $authors = document.getElementById("worldOverviewAuthors");
        if (! $name || ! $description || ! $splash || ! $image || ! $authors) {
            return;
        }
        $name.textContent = this.world.name || "Untitled World";
        $description.textContent = this.world.description?.trim() ||
            "No description provided.";
        $description.classList.toggle("empty-state",
            ! this.world.description?.trim());
        const splash = this.world.getImageDefinition(
            this.world.splashImageId
        );
        $splash.hidden = ! splash;
        if (splash) {
            if ($image.src !== splash.src) {
                $image.src = splash.src;
            }
            $image.alt = `${this.world.name} splash artwork`;
        } else {
            $image.removeAttribute("src");
        }
        if (! this.world.authors.length) {
            const $empty = document.createElement("p");
            $empty.className = "empty-state";
            $empty.textContent = "No authors listed.";
            $authors.replaceChildren($empty);
            return;
        }
        const cards = this.world.authors.map((author, index) => {
            const $card = document.createElement("article");
            $card.className = "world-overview-author";
            const $heading = document.createElement("div");
            $heading.className = "world-overview-author-heading";
            const $name = document.createElement("strong");
            $name.textContent = author.name || `Author ${index + 1}`;
            $heading.append($name);
            if (Array.isArray(author.roles) && author.roles.length) {
                const $roles = document.createElement("em");
                $roles.textContent = author.roles.join(", ");
                $heading.append($roles);
            }
            $card.append($heading);
            if (typeof author.notes === "string" &&
                author.notes.trim()) {
                const $notes = document.createElement("blockquote");
                $notes.textContent = author.notes;
                $card.append($notes);
            }
            const $links = document.createElement("div");
            $links.className = "world-overview-author-links";
            const contacts = Array.isArray(author.contactMethods)
                ? author.contactMethods : [];
            for (const method of contacts) {
                if ($links.childElementCount >= 3) {
                    break;
                }
                const value = String(method?.value ?? "").trim();
                let url;
                try {
                    url = new URL(value);
                } catch {
                    continue;
                }
                if (! ["http:", "https:"].includes(url.protocol)) {
                    continue;
                }
                const $link = document.createElement("a");
                $link.href = url.href;
                $link.target = "_blank";
                $link.rel = "noopener noreferrer";
                const label = typeof method.type === "string"
                    ? method.type.trim() : "";
                $link.textContent = label || url.hostname;
                $links.append($link);
            }
            if ($links.childElementCount) {
                $card.append($links);
            }
            return $card;
        });
        $authors.replaceChildren(...cards);
    },

    updateWorldOverview(problems = this.getWorldScriptProblems()) {
        this.renderWorldOverviewIdentity();
        this.renderWorldSplashImageChoices?.();
        const analysis = this.getWorldRuntimeResourceAnalysis?.();
        const $total = document.getElementById("worldResourceTotal");
        if ($total && analysis) {
            const value = ResourceAccounting.bytesToMiB(
                analysis.largest.totalBytes);
            const budget = ResourceAccounting.bytesToMiB(
                WorldResourceAnalyzer.advisoryBudgetBytes);
            $total.textContent = `${Math.ceil(value)} / ${budget} MiB`;
        }
        if (this.informationArchitecture.overviewInspectorTab ===
            "resources") {
            this.renderWorldRuntimeResourceControls?.(analysis);
        }
    },

    updateMapContext() {
        const gameMap = this.getCurrentMap?.() ?? null;
        const region = gameMap
            ? this.world.regions.find(entry => entry.id === gameMap.regionId)
            : null;
        const $breadcrumb = document.getElementById("mapContextBreadcrumb");
        if ($breadcrumb) {
            $breadcrumb.textContent = region?.name ?? "No region selected";
        }
        this.renderEditorStatusMap();
        this.updateMapQuickSwitcher?.();
    },

    updateMapQuickSwitcher() {
        const $switch = document.getElementById("mapQuickSwitch");
        if (! $switch) {
            return;
        }
        const optionsModel = this.world.regions.map(region => ({
            id: region.id,
            name: region.name,
            maps: this.world.getMapsForRegion(region.id).map(gameMap => ({
                id: gameMap.id,
                name: gameMap.name,
            })),
        })).filter(region => region.maps.length > 0);
        const optionsKey = JSON.stringify(optionsModel);
        const hasMaps = optionsModel.length > 0;
        const state = this.informationArchitecture;
        const optionsChanged =
            state.mapQuickSwitcherOptionsKey !== optionsKey;

        if (! optionsChanged) {
            $switch.disabled = ! hasMaps;
            const selectedId = hasMaps ? this.currentMapId ?? "" : "";
            if ($switch.value !== selectedId) {
                $switch.value = selectedId;
            }
            return;
        }

        const groups = [];
        for (const region of optionsModel) {
            const $group = document.createElement("optgroup");
            $group.label = region.name;
            for (const gameMap of region.maps) {
                const $option = document.createElement("option");
                $option.value = gameMap.id;
                $option.textContent = gameMap.name;
                $group.appendChild($option);
            }
            groups.push($group);
        }
        state.mapQuickSwitcherOptionsKey = optionsKey;
        if (! groups.length) {
            const $option = document.createElement("option");
            $option.value = "";
            $option.textContent = "No maps";
            $switch.replaceChildren($option);
            $switch.disabled = true;
            return;
        }
        $switch.disabled = false;
        $switch.replaceChildren(...groups);
        $switch.value = this.currentMapId ?? "";
    },

    updateMapBrowser() {
        const $search = document.getElementById("mapBrowserSearch");
        const $list = document.getElementById("mapBrowserList");
        const $empty = document.getElementById("mapBrowserEmpty");
        if (! $search || ! $list || ! $empty) {
            return;
        }
        const filter = $search.value.trim().toLocaleLowerCase();
        $search.dataset.active = String(Boolean(filter));
        const entries = this.world.maps.map(gameMap => {
            const region = this.world.regions.find(
                entry => entry.id === gameMap.regionId
            );
            return { gameMap, region };
        }).filter(({ gameMap, region }) =>
            `${region?.name ?? ""} ${gameMap.name} ${gameMap.id}`
                .toLocaleLowerCase().includes(filter)
        );
        const key = JSON.stringify({
            filter,
            selected: this.currentMapId,
            entries: entries.map(({ gameMap, region }) => [
                gameMap.id, gameMap.name, region?.id, region?.name,
            ]),
        });
        if (key === this.informationArchitecture.mapBrowserKey) {
            return;
        }
        this.informationArchitecture.mapBrowserKey = key;
        $list.replaceChildren();
        for (const region of this.world.regions) {
            const regionEntries = entries.filter(
                entry => entry.gameMap.regionId === region.id
            );
            if (! regionEntries.length) {
                continue;
            }
            const $group = document.createElement("optgroup");
            $group.label = region.name;
            for (const { gameMap } of regionEntries) {
                const $option = document.createElement("option");
                $option.value = gameMap.id;
                $option.textContent = gameMap.name;
                $option.selected = gameMap.id === this.currentMapId;
                $group.appendChild($option);
            }
            $list.appendChild($group);
        }
        $empty.hidden = entries.length > 0;
        $list.hidden = entries.length === 0;
        $list.setAttribute(
            "aria-label",
            filter ? `Maps filtered by ${$search.value}` : "Maps"
        );
    },

    getWorldScriptProblems() {
        try {
            return [...this.world.compileScripts().entries.flatMap(entry =>
                entry.diagnostics.map((diagnostic, diagnosticOrdinal) => ({
                    path: entry.path,
                    owner: entry.owner,
                    diagnostic,
                    diagnosticOrdinal,
                }))
            ), ...(this.world.getMoveProblems?.() ?? []), ...(this.world.getStatusProblems?.() ?? []), ...(this.world.getBattlePresentationProblems?.() ?? []), ...(this.getSpriteProblems?.() ?? [])];
        } catch (error) {
            console.warn("Could not compile World scripts", error);
            return [];
        }
    },

    updateWorldProblems(problems = this.getWorldScriptProblems()) {
        const totalCount = problems.length;
        const filter = document.getElementById("worldProblemFilter")?.value ?? "all";
        if (filter !== "all") problems = problems.filter(problem => filter === "sprites" ? problem.owner?.kind === "sprite" : problem.owner?.kind !== "sprite");
        const $list = document.getElementById("worldProblemsList");
        const $empty = document.getElementById("worldProblemsEmpty");
        const $count = document.getElementById("worldProblemCount");
        if (! $list || ! $empty || ! $count) {
            return;
        }
        const key = JSON.stringify(problems.map(({ path, diagnostic,
            diagnosticOrdinal }) => [
            path, diagnostic.message, diagnostic.source?.name,
            diagnostic.code, diagnostic.source?.start, diagnostic.source?.end,
            diagnostic.source?.line, diagnostic.source?.column,
            diagnosticOrdinal,
        ]));
        const state = this.informationArchitecture;
        const ownersChanged = state.problemOwners.length !== problems.length ||
            problems.some((problem, index) =>
                state.problemOwners[index] !== problem.owner);
        if (key === state.problemKey && ! ownersChanged) {
            return;
        }
        state.problemKey = key;
        state.problemOwners = problems.map(problem => problem.owner);
        $count.textContent = String(totalCount);
        document.getElementById("worldProblemsTab")?.classList.toggle(
            "has-problems", totalCount > 0
        );
        $empty.textContent = totalCount
            ? "No problems match this filter." : "No problems found";
        $empty.hidden = problems.length > 0;
        $list.hidden = problems.length === 0;
        const $filter = document.getElementById("worldProblemFilter")
            ?.closest("label");
        if ($filter) {
            $filter.hidden = totalCount === 0;
        }
        $list.replaceChildren(...problems.map(problem => {
            const $item = document.createElement("li");
            const $button = document.createElement("button");
            $button.type = "button";
            $button.className = "problem-button";
            const $message = document.createElement("strong");
            $message.textContent = problem.diagnostic.message;
            const $context = document.createElement("small");
            const source = problem.diagnostic.source?.name;
            $context.textContent = source
                ? `${problem.path} · ${source}` : problem.path;
            $button.append($message, $context);
            $button.addEventListener("click", () => {
                this.navigateToEditorProblem(problem);
            });
            $item.appendChild($button);
            return $item;
        }));
    },

    setScriptProblemNavigationStatus(message = "", error = false) {
        const $status = document.getElementById(
            "worldProblemNavigationStatus"
        );
        if (! $status) {
            return;
        }
        $status.textContent = message;
        $status.dataset.error = String(Boolean(error));
    },

    resolveScriptProblemDestination(problem) {
        const current = this.world.getScriptOwners().find(entry =>
            entry.owner === problem.owner && entry.path === problem.path
        );
        if (! current) {
            return { kind: "stale" };
        }
        if (problem.path === "world") {
            return { kind: "world" };
        }
        let match = problem.path.match(
            /^map:([^/]+)\/entity:([^/]+)\/member:([^/]+)$/
        );
        if (match) {
            return { kind: "partyAssignment", mapId: match[1],
                placementId: match[2], assignmentId: match[3] };
        }
        match = problem.path.match(/^map:([^/]+)\/entity:([^/]+)$/);
        if (match) {
            return { kind: "entityInstance", mapId: match[1],
                placementId: match[2] };
        }
        match = problem.path.match(/^map:([^/]+)$/);
        if (match) {
            return { kind: "map", mapId: match[1] };
        }
        match = problem.path.match(/^([A-Za-z]+)Definition:(.+)$/);
        if (match) {
            const types = {
                entity: "entity", move: "move", statusEffect: "statusEffect", partyConfiguration: "partyConfiguration", partyMember: "partyMember", item: "item",
                weapon: "weapon", armor: "armor", ring: "ring",
            };
            return types[match[1]]
                ? { kind: "definition", type: types[match[1]], id: match[2] }
                : { kind: "unsupported" };
        }
        match = problem.path.match(/^viewportOverlay:(.+)$/);
        if (match) {
            return { kind: "viewportOverlay", id: match[1] };
        }
        return { kind: "unsupported" };
    },

    openScriptProblemDestination(destination) {
        if (destination.kind === "world") {
            this.openEditorDestination("tabWorld");
            this.selectWorldTab("scripts");
            return document.getElementById("worldScriptEditors");
        }
        if (destination.kind === "map") {
            const gameMap = this.world.getMap(destination.mapId);
            if (! gameMap) {
                return null;
            }
            this.selectMap(gameMap.id);
            this.openEditorDestination("tabMap");
            this.selectMapSidebarTab?.("scripts");
            return document.getElementById("mapScriptEditors");
        }
        if (["entityInstance", "partyAssignment"].includes(
            destination.kind
        )) {
            const gameMap = this.world.getMap(destination.mapId);
            const placement = gameMap?.getEntityPlacement(
                destination.placementId
            );
            const assignment = destination.kind === "partyAssignment"
                ? placement?.party.find(member =>
                    member.id === destination.assignmentId) : null;
            if (! placement || destination.kind === "partyAssignment" &&
                ! assignment) {
                return null;
            }
            this.selectMap(gameMap.id);
            this.openEditorDestination("tabMap");
            this.selectMapSidebarTab?.("edit");
            this.setMapEditingLayer?.("entities");
            this.selectMapCell?.(placement.x, placement.y);
            this.mapSelection.entityPlacementId = placement.id;
            this.renderMapCell?.(placement.x, placement.y);
            this.updateMapEntityInspector?.();
            if (assignment) {
                const $details = Array.from(document.querySelectorAll(
                    "[data-party-scripts]"
                )).find(element =>
                    element.dataset.partyScripts === assignment.id);
                if (! $details) {
                    return null;
                }
                $details.open = true;
                return $details;
            }
            return document.getElementById("mapEntityInspector");
        }
        if (destination.kind === "definition") {
            this.openEditorDestination("tabDefinitions");
            if (! this.selectDefinitionType?.(destination.type)) {
                return null;
            }
            this.selectDefinition?.(destination.id);
            return this.getSelectedDefinitionId?.() === destination.id
                ? document.getElementById("definitionEditor") : null;
        }
        if (destination.kind === "viewportOverlay") {
            if (! this.world.getViewportOverlayDefinition(destination.id)) {
                return null;
            }
            this.openEditorDestination("tabImages");
            this.textureSectionType = "viewportOverlay";
            this.setRadioControlValue?.("texture-type", "viewportOverlay");
            this.updateTextureTypePanels?.();
            this.refreshViewportOverlayControls?.(destination.id);
            return document.getElementById("viewportOverlayEditor");
        }
        return null;
    },

    getScriptProblemSection(diagnostic, overlay = false) {
        const sourceName = diagnostic.source?.name ?? "";
        if (sourceName.endsWith(":functions")) {
            return "common";
        }
        if (overlay && sourceName.includes(":event:")) {
            return `event_${sourceName.split(":event:").at(-1)}`;
        }
        return sourceName.split(":").at(-1) || "common";
    },

    revealScriptProblemDiagnostic(destination, diagnostic) {
        const section = this.getScriptProblemSection(
            diagnostic, destination.kind === "viewportOverlay"
        );
        let inputs = [];
        if (destination.kind === "world") {
            inputs = [document.getElementById(`worldSource_${section}`),
                document.getElementById("worldSource_common")];
        } else if (destination.kind === "map") {
            inputs = [document.getElementById(`mapSource_${section}`),
                document.getElementById("mapSource_common")];
        } else if (destination.kind === "definition") {
            inputs = [document.getElementById(`definitionSource_${section}`),
                document.getElementById("definitionSource_common")];
        } else if (destination.kind === "entityInstance") {
            inputs = [document.getElementById(section === "common"
                ? "entityScriptCommon" : `entitySource_${section}`),
            document.getElementById("entityScriptCommon")];
        } else if (destination.kind === "partyAssignment") {
            const $details = Array.from(document.querySelectorAll(
                "[data-party-scripts]"
            )).find(element => element.dataset.partyScripts ===
                destination.assignmentId);
            inputs = [$details?.querySelector(
                `[data-party-script-section="${section}"]`
            ), $details?.querySelector('[data-party-script-section="common"]')];
        } else if (destination.kind === "viewportOverlay") {
            inputs = [document.getElementById(`overlaySource_${section}`),
                document.getElementById("overlaySource_common")];
        }
        for (const input of [...new Set(inputs.filter(Boolean))]) {
            input.closest("details")?.setAttribute("open", "");
            const workspace = typeof BAStardScriptSectionWorkspace === "undefined"
                ? null : BAStardScriptSectionWorkspace.bindings.get(input);
            if (workspace?.revealDiagnostic(input, diagnostic)) {
                workspace.input.scrollIntoView({ block: "center" });
                return true;
            }
            const editor = typeof BAStardCodeEditor === "undefined"
                ? null : BAStardCodeEditor.instances.get(input);
            if (! editor?.revealDiagnostic(diagnostic)) {
                continue;
            }
            input.scrollIntoView({ block: "center" });
            return true;
        }
        return false;
    },

    navigateToEditorProblem(problem) {
        if (problem.diagnostic?.code === "BATTLE_PRESENTATION_REFERENCE") {
            if (!this.world.getBattlePresentationDefinition(problem.owner.id)) return false;
            this.openEditorDestination("tabDefinitions");
            this.selectDefinitionType("battlePresentation");
            this.selectDefinition(problem.owner.id);
            return true;
        }
        if (problem.owner?.kind === "sprite") {
            this.openSpriteDefinition(problem.owner.id);
            return true;
        }
        this.setScriptProblemNavigationStatus();
        const destination = this.resolveScriptProblemDestination(problem);
        if (["stale", "unsupported"].includes(destination.kind)) {
            const message = destination.kind === "stale"
                ? "This script owner no longer exists. Problems were refreshed."
                : "No editor is currently available for this script owner.";
            if (destination.kind === "stale") {
                this.updateInformationArchitecture(true);
            }
            this.setScriptProblemNavigationStatus(message, true);
            return false;
        }
        const $target = this.openScriptProblemDestination(destination);
        if (! $target) {
            this.updateInformationArchitecture(true);
            this.setScriptProblemNavigationStatus(
                "This script target no longer exists. Problems were refreshed.",
                true
            );
            return false;
        }
        if (! this.revealScriptProblemDiagnostic(
            destination, problem.diagnostic
        )) {
            this.setScriptProblemNavigationStatus(
                "The script opened, but this source is no longer available.",
                true
            );
            return false;
        }
        return true;
    },

    installCollectionEmptyStates() {
        const collections = [
            ["definitionList", "definitionSearch",
                "No definitions match this filter."],
            ["textureList", "textureSearch",
                "No surfaces match this filter."],
            ["backgroundList", "backgroundSearch",
                "No backgrounds match this filter."],
            ["soundList", "soundSearch",
                "No audio assets match this filter."],
        ];
        for (const [id, searchId, message] of collections) {
            const $list = document.getElementById(id);
            if (! $list || document.querySelector(`[data-empty-for="${id}"]`)) {
                continue;
            }
            const $count = document.createElement("output");
            $count.className = "collection-count";
            $count.dataset.countFor = id;
            $count.dataset.search = searchId;
            $count.setAttribute("aria-live", "polite");
            $list.insertAdjacentElement("beforebegin", $count);
            const $empty = document.createElement("p");
            $empty.className = "empty-state";
            $empty.dataset.emptyFor = id;
            $empty.textContent = message;
            $empty.hidden = true;
            $list.insertAdjacentElement("afterend", $empty);
        }
    },

    updateCollectionEmptyStates() {
        document.querySelectorAll("[data-empty-for]").forEach($empty => {
            const $list = document.getElementById($empty.dataset.emptyFor);
            if (! $list) {
                return;
            }
            const empty = $list.options.length === 0;
            $empty.hidden = ! empty;
            $list.hidden = empty;
        });
        document.querySelectorAll("[data-count-for]").forEach($count => {
            const $list = document.getElementById($count.dataset.countFor);
            const $search = document.getElementById($count.dataset.search);
            if (! $list || ! $search) {
                return;
            }
            const count = $list.options.length;
            const filtered = Boolean($search.value.trim());
            $search.dataset.active = String(filtered);
            const selectedIsHidden = filtered && count > 0 &&
                ! Array.from($list.options).some(option => option.selected) &&
                this.collectionHasRetainedSelection($list.id);
            $count.textContent = `${count} ${
                count === 1 ? "item" : "items"}${
                filtered ? " matching filter" : ""}${
                selectedIsHidden ? " · selected item hidden" : ""}`;
        });
    },

    collectionHasRetainedSelection(listId) {
        switch (listId) {
            case "definitionList":
                return Boolean(this.getSelectedDefinitionId?.());
            case "textureList":
                return Boolean(this.textureEditing?.selectedId);
            case "backgroundList":
                return Boolean(this.backgroundEditing?.selectedId);
            case "soundList":
                return Boolean(this.soundEditing?.selectedIds[
                    this.soundEditing.type
                ]);
            default:
                return false;
        }
    },
});
