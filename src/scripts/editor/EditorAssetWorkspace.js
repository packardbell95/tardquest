"use strict";

/* Collection/navigation state is editor-only and never part of a World package. */
Object.assign(Editor, {
    collectionUiState: new Map(),
    collectionType: null,

    collectionState(type = this.getActiveDefinitionType()) {
        if (! this.collectionUiState.has(type)) this.collectionUiState.set(type, { query: "", scrollTop: 0, closedFolders: new Set() });
        return this.collectionUiState.get(type);
    },

    collectionScroller(type) {
        return type === "sprite" ? document.getElementById("spriteCollectionBrowser")
            : document.querySelector("#definitionWorkspace .definitions-list");
    },

    syncCollectionState() {
        const search = document.getElementById("definitionSearch");
        if (! search || this.collectionType === this.getActiveDefinitionType()) return;
        if (this.collectionType) {
            Object.assign(this.collectionState(this.collectionType), { query: search.value, scrollTop: this.collectionScroller(this.collectionType)?.scrollTop ?? 0 });
        }
        this.collectionType = this.getActiveDefinitionType();
        const state = this.collectionState();
        search.value = state.query;
        const scroller = this.collectionScroller(this.collectionType);
        if (scroller) scroller.scrollTop = state.scrollTop;
    },

    revealDefinition(id) {
        if (typeof document === "undefined") return;
        this.syncCollectionState();
        const search = document.getElementById("definitionSearch");
        const record = this.getDefinitionById(id);
        if (search?.value && record && ! `${record.name} ${record.id}`.toLowerCase().includes(search.value.toLowerCase())) {
            search.value = "";
            this.collectionState().query = "";
            document.getElementById("collectionNotice").textContent = `Filter cleared to reveal ${record.name ?? record.id}.`;
        }
    },

    renderSpriteCollection() {
        const pane = document.querySelector("#definitionWorkspace .definitions-list");
        if (! pane) return;
        const spriteMode = this.getActiveDefinitionType() === "sprite";
        pane.classList.toggle("sprite-collection-active", spriteMode);
        const collection = pane.querySelector(".sprite-sidebar-collection");
        if (spriteMode) collection?.setAttribute("aria-label", "Sprites");
        else collection?.removeAttribute("aria-label");
        let browser = document.getElementById("spriteCollectionBrowser");
        if (this.getActiveDefinitionType() !== "sprite") { browser?.remove(); return; }
        if (! browser) {
            browser = document.createElement("div"); browser.id = "spriteCollectionBrowser";
            browser.tabIndex = 0; browser.setAttribute("role", "region"); browser.setAttribute("aria-label", "Sprite results");
            document.getElementById("definitionList").after(browser);
            browser.onscroll = () => { this.collectionState("sprite").scrollTop = browser.scrollTop; };
        }
        const scrollTop = this.collectionState("sprite").scrollTop;
        const focusedId = browser.contains(document.activeElement) ? document.activeElement.dataset.spriteId : null;
        browser.replaceChildren(...Array.from(document.getElementById("definitionList").options, option => {
            const sprite = this.world.getSpriteDefinition(option.value);
            const row = this.spriteButton("", () => this.confirmSpriteNavigation({ kind: "record", type: "sprite", id: sprite.id })); row.className = "sprite-collection-row";
            row.dataset.spriteId = sprite.id;
            row.setAttribute("aria-pressed", String(sprite.id === this.getSelectedDefinitionId()));
            const frame = sprite.lods[0]?.frames?.[
                sprite.defaultAnimation]?.[0];
            const imageId = frame?.imageId ??
                frame?.directions?.[0]?.imageId;
            const source = this.world.getImageDefinition(imageId);
            if (source) {
                const image = document.createElement("img");
                image.src = source.src;
                image.alt = "";
                image.loading = "lazy";
                row.append(image);
            }
            const text = document.createElement("span");
            const name = document.createElement("strong"); name.textContent = sprite.name;
            const meta = document.createElement("small"); meta.textContent = `${sprite.type === "billboard" ? "Billboard" : "Surface"} · ${sprite.lods.length} distance variant(s)${this.world.getSpriteDefinitionErrors(sprite).length ? " · Needs attention" : ""}`;
            text.append(name, meta); row.append(text); return row;
        }));
        if (focusedId) browser.querySelector(`[data-sprite-id="${CSS.escape(focusedId)}"]`)?.focus({ preventScroll: true });
        browser.scrollTop = scrollTop;
    },

    navigateResource(type, id) {
        this.confirmSpriteNavigation({ kind: "resource", type, id });
    },

    // Descriptors capture intent before discarding/rebuilding the current inspector.
    assetNavigationDestination(target) {
        const tab = target.closest("header .tab");
        if (tab) return { kind: "tab", tab: tab.htmlFor };
        const route = target.closest("[data-asset-link]");
        if (route) return { kind: "resource", type: route.dataset.assetLink };
        const destination = target.closest("[data-editor-tab], [data-editor-destination]");
        if (destination) return { kind: "tab", tab: destination.dataset.editorTab ?? destination.dataset.editorDestination };
        const group = target.closest("[data-definition-group-button]");
        if (group) return { kind: "group", group: group.dataset.definitionGroupButton };
        const radio = target.matches('input[type="radio"]') ? target : target.closest(".editor-choice")?.querySelector('input[type="radio"]');
        if (radio?.name === "texture-type") return { kind: "asset", type: radio.value };
        if (radio?.name === "definition-type") return { kind: "type", type: radio.value };
        if (radio?.name === "definition-group") return { kind: "group", group: radio.value };
        const action = target.closest("#openWorldFile, #newDefinition, #duplicateDefinition, #deleteDefinition");
        if (action && ! action.disabled) return { kind: "action", action: action.id, type: this.getActiveDefinitionType(), id: this.getSelectedDefinitionId() };
        return null;
    },

    performAssetNavigation(destination) {
        const previousGuard = this.assetNavigationAllowed;
        this.assetNavigationAllowed = true;
        try {
            const { kind, type, id } = destination;
            if (kind === "tab") {
                this.openEditorDestination(destination.tab);
                const tab = CSS.escape(destination.tab);
                document.querySelector(`#assetNavigation [data-editor-tab="${tab}"]`)
                    ?.focus();
                if (! ["tabImages", "tabSounds"].includes(destination.tab)) {
                    document.querySelector(`header .tab[for="${tab}"]`)?.focus();
                }
            } else if (kind === "asset" || kind === "resource" && ["sprite", "portrait"].includes(type)) {
                this.textureSectionType = type;
                this.setRadioControlValue("texture-type", type);
                this.openEditorDestination("tabImages");
                if (id !== undefined) this.selectDefinition(id);
                document.querySelector(`input[name="texture-type"][value="${CSS.escape(type)}"]`)?.focus();
            } else if (kind === "group") {
                this.openEditorDestination("tabDefinitions"); this.selectDefinitionGroup(destination.group);
                document.querySelector(`[data-definition-group-button="${CSS.escape(destination.group)}"]`)?.focus();
            } else if (kind === "type" || kind === "resource") {
                this.openEditorDestination("tabDefinitions"); this.selectDefinitionType(type);
                if (id !== undefined) this.selectDefinition(id);
                document.querySelector(`input[name="definition-type"][value="${CSS.escape(type)}"]`)?.focus();
            } else if (kind === "record") {
                this.selectDefinition(id);
                document.querySelector(`[data-sprite-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
            } else if (kind === "problem") {
                this.navigateToEditorProblem(destination.problem);
            } else if (kind === "action") {
                if (destination.action === "openWorldFile") {
                    if (this.confirmDiscardUnsavedWorld?.() !== false) this.chooseWorldFile();
                } else if (destination.action === "newDefinition") {
                    if (this.isImageDefinitionType(type)) this.chooseImageDefinitionFiles(type);
                    else this.createNewDefinition(type);
                } else if (["duplicateDefinition", "deleteDefinition"].includes(destination.action)) {
                    // Applying another draft can change selection. The operation still belongs
                    // to its captured record; a discarded new record no longer has an action.
                    if (! this.getDefinitionsForType(type).some(record => record.id === id)) return;
                    if (type !== this.getActiveDefinitionType()) this.selectDefinitionType(type);
                    this.selectDefinition(id);
                    if (destination.action === "duplicateDefinition") this.duplicateCurrentDefinition();
                    else this.deleteSelectedDefinition();
                }
            }
            if (kind === "resource") {
                const scroll = this.collectionState(type).resourceScrolls?.get(this.getSelectedDefinitionId());
                const pane = [...document.querySelectorAll(".section .editor-full-pane")].find(element => element.checkVisibility());
                if (pane && scroll !== undefined) pane.scrollTop = scroll;
            }
        } finally {
            this.assetNavigationAllowed = previousGuard;
        }
    },

    confirmSpriteNavigation(destination) {
        if (this.spriteNavigationDialog) return;
        if (destination.kind === "resource") {
            const state = this.collectionState();
            state.resourceScrolls ??= new Map();
            const pane = [...document.querySelectorAll(".section .editor-full-pane")].find(element => element.checkVisibility());
            if (pane) state.resourceScrolls.set(this.getSelectedDefinitionId(), pane.scrollTop);
        }
        const go = () => this.performAssetNavigation(destination);
        if (! this.spriteDrafts.size || this.assetNavigationAllowed) { go(); return; }
        const trigger = document.activeElement;
        const dialog = document.createElement("dialog"); dialog.className = "sprite-navigation-review";
        this.spriteNavigationDialog = dialog;
        const text = document.createElement("p"); text.textContent = "Unapplied Sprite edits are not included in the saved or tested World. Apply them, discard them, or stay here.";
        const ids = [...this.spriteDrafts.keys()];
        const close = () => {
            dialog.close(); dialog.remove(); this.spriteNavigationDialog = null;
            if (trigger?.isConnected) trigger.focus({ preventScroll: true });
        };
        const error = document.createElement("output"); error.setAttribute("role", "alert");
        const apply = this.spriteButton("Apply and continue", () => {
            if (ids.every(id => ! this.spriteDrafts.has(id) || this.applySpriteWorkingCopy(id))) { close(); go(); }
            else error.textContent = this.world.lastSpriteError || "The Sprite could not be applied. Review its validation errors or choose Stay.";
        });
        apply.disabled = ids.some(id => this.world.getSpriteDefinitionErrors(this.spriteDrafts.get(id)).length > 0);
        dialog.append(text, error, apply, this.spriteButton("Discard and continue", () => {
            for (const id of ids) this.discardSpriteWorkingCopy(id);
            close(); go();
        }), this.spriteButton("Stay", close));
        dialog.oncancel = event => { event.preventDefault(); close(); };
        document.body.append(dialog); dialog.showModal();
    },

    initializeAssetWorkspace() {
        const pane = document.querySelector("#definitionWorkspace .definitions-list");
        const notice = document.createElement("output"); notice.id = "collectionNotice"; notice.setAttribute("aria-live", "polite"); pane.querySelector(".sprite-sidebar-collection").prepend(notice);
        document.querySelectorAll("[data-asset-link]").forEach(link => link.onclick = event => {
            event.preventDefault(); this.navigateResource(link.dataset.assetLink);
        });
        document.querySelectorAll(".definition-group-state input").forEach(input => { input.tabIndex = -1; });
        document.querySelector(".definition-group-state").setAttribute("aria-hidden", "true");
        document.querySelectorAll("header .tab").forEach(label => {
            label.tabIndex = 0; label.setAttribute("role", "button");
            label.onclick = event => {
                event.preventDefault();
                const control = document.getElementById(label.htmlFor);
                control.checked = true;
                control.dispatchEvent(new Event("change", { bubbles: true }));
                label.focus();
            };
            label.onkeydown = event => { if (["Enter", " "].includes(event.key)) { event.preventDefault(); label.click(); } };
        });
        document.querySelectorAll("body > .tab-control").forEach(input => { input.tabIndex = -1; });
        document.getElementById("worldProblemFilter").onchange = () => { this.informationArchitecture.problemKey = null; this.updateWorldProblems(); };
        // Capture navigation before radio defaults or category handlers change editing context.
        document.addEventListener("click", event => {
            if (! this.spriteDrafts.size || this.assetNavigationAllowed || event.target.closest("dialog")) return;
            const destination = this.assetNavigationDestination(event.target);
            if (! destination) return;
            event.preventDefault(); event.stopImmediatePropagation();
            this.confirmSpriteNavigation(destination);
        }, true);
        document.addEventListener("change", event => {
            const input = event.target;
            const previous = input.name === "texture-type" ? this.textureSectionType : input.name === "definition-type" ? this.definitionEditing.type
                : input.name === "definition-group" ? this.definitionEditing.group : null;
            if (! previous || input.value === previous || ! this.spriteDrafts.size || this.assetNavigationAllowed) return;
            const destination = this.assetNavigationDestination(input);
            if (! destination) return;
            event.stopImmediatePropagation();
            this.setRadioControlValue(input.name, previous);
            this.confirmSpriteNavigation(destination);
        }, true);
        document.getElementById("definitionList").addEventListener("change", event => {
            if (! this.spriteDrafts.size || this.assetNavigationAllowed) return;
            event.stopImmediatePropagation(); const id = event.target.value; event.target.value = this.getSelectedDefinitionId();
            this.confirmSpriteNavigation({ kind: "record", type: this.getActiveDefinitionType(), id });
        }, true);
        window.addEventListener("beforeunload", event => { if (this.spriteDrafts.size) { event.preventDefault(); event.returnValue = ""; } });
        const updateNavigation = () => document.querySelectorAll("header .tab").forEach(label => {
            const selected = document.getElementById(label.htmlFor).checked || (label.htmlFor === "tabImages" && document.getElementById("tabSounds").checked);
            label.setAttribute("aria-pressed", String(selected));
        });
        document.addEventListener("change", updateNavigation);
        updateNavigation();
        this.initializeSpriteSidebarLayout();
        this.updateDefinitionList();
    },

    initializeSpriteSidebarLayout() {
        const workspace = document.getElementById("definitionWorkspace");
        const pane = document.querySelector(".images-section .editor-full-pane");
        let pending = false;
        this.scheduleSpriteSidebarLayout = () => {
            if (pending) return;
            pending = true;
            requestAnimationFrame(() => {
                pending = false;
                if (! workspace.classList.contains("sprite-authoring") || ! workspace.checkVisibility()) return;
                // Measure the workspace's position in its scroll container, independent
                // of the inspector's document height and the sticky sidebar's position.
                const inset = workspace.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop;
                const available = Math.floor(Math.min(pane.clientHeight, innerHeight - pane.getBoundingClientRect().top)
                    - Math.max(0, inset) - parseFloat(getComputedStyle(pane).paddingBottom));
                workspace.style.setProperty("--sprite-sidebar-height", `${Math.max(0, available)}px`);
                const collection = workspace.querySelector(".sprite-sidebar-collection");
                const fixedHeight = (parent, results) => {
                    if (! parent) return 0;
                    const children = [...parent.children].filter(child => child !== results && child.checkVisibility());
                    return children.reduce((height, child) => {
                        const style = getComputedStyle(child);
                        return height + child.getBoundingClientRect().height + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
                    }, 0) + children.length * (parseFloat(getComputedStyle(parent).rowGap) || 0);
                };
                const rem = parseFloat(getComputedStyle(workspace).fontSize);
                const topMinimum = fixedHeight(collection, document.getElementById("spriteCollectionBrowser")) + 3 * rem;
                workspace.style.setProperty("--sprite-collection-minimum", `${Math.ceil(topMinimum)}px`);
                workspace.classList.toggle("sprite-sidebar-stacked", available < topMinimum + 2 * rem);
            });
        };
        const observer = new ResizeObserver(this.scheduleSpriteSidebarLayout);
        observer.observe(pane);
        observer.observe(document.querySelector(".images-section .definitions-header"));
        window.addEventListener("resize", this.scheduleSpriteSidebarLayout);
    },
});

Object.assign(Editor, {
    appendSpriteUsage(host, sprite) {
        const section = this.spriteFieldset(host, "Used by");
        let count = 0;
        for (const [type, records, uses] of [
            ["entity", this.world.getEntityDefinitions(), record => record.spriteId === sprite.id || record.spriteIds?.includes(sprite.id)],
            ["partyMember", this.world.getPartyMemberDefinitions(), record => record.battleSpriteId === sprite.id],
        ]) for (const record of records.filter(uses)) { section.append(this.spriteButton(record.name, () => this.navigateResource(type, record.id))); ++count; }
        const references = this.world.getMoveScriptReferences?.(sprite.id, "sprite") ?? [];
        for (const reference of references) {
            const button = this.spriteButton(`Script: ${reference.path}`, () => this.confirmSpriteNavigation({ kind: "problem", problem: { ...reference, diagnostic: { source: reference.source }, diagnosticOrdinal: 0 } }));
            section.append(button); ++count;
        }
        if (! count) section.append("No direct references found. Dynamic script references may not be discoverable.");
    },
});

const assetEntityAppearance = Editor.appendEntityAppearanceEditor;
Editor.appendEntityAppearanceEditor = function(host, definition) {
    assetEntityAppearance.call(this, host, definition);
    const fieldset = host.lastElementChild;
    const hint = document.createElement("p"); hint.className = "form-help";
    hint.textContent = "Select multiple Sprites for separate appearances/layers (Ctrl/Cmd-click). Distance variants belong inside each Sprite.";
    fieldset.append(hint);
    const ids = definition.spriteIds ?? (definition.spriteId ? [definition.spriteId] : []);
    if (ids.length) {
        const actions = document.createElement("div"); actions.className = "entity-sprite-actions";
        for (const id of ids) actions.append(this.spriteButton(`Edit Sprite: ${this.world.getSpriteDefinition(id)?.name ?? id}`, () => this.navigateResource("sprite", id)));
        fieldset.append(actions);
    }
};
const assetPartyAppearance = Editor.appendPartyMemberAppearanceEditor;
Editor.appendPartyMemberAppearanceEditor = function(host, definition) {
    assetPartyAppearance.call(this, host, definition);
    if (definition.battleSpriteId) host.append(this.spriteButton("Edit battle Sprite", () => this.navigateResource("sprite", definition.battleSpriteId)));
};

