"use strict";

/** One code editor, with lightweight source adapters for the existing save paths. */
class BAStardScriptSectionWorkspace {
    static bindings = new WeakMap();

    static hasCode(source) {
        if (typeof source !== "string" || ! source.trim()) {
            return false;
        }
        if (typeof BAStard === "undefined") {
            return true;
        }
        try {
            return BAStard.tokenize(source).some(token =>
                token.kind !== "eof");
        } catch {
            // Invalid authored code still counts as content worth inspecting.
            return true;
        }
    }

    static indicators(scripts, defaults = null) {
        const containsCode = source =>
            BAStardScriptSectionWorkspace.hasCode(source);
        const sources = object => [object?.common?.source,
            ...Object.values(object?.events ?? {}).map(unit => unit?.source)];
        const instance = sources(scripts).some(containsCode);
        const inherited = sources(defaults).some(containsCode);
        return (instance ? "•" : "") + (inherited ? "○" : "");
    }

    constructor(host, sections, options = {}) {
        this.host = host;
        this.options = options;
        this.owner = options.getOwner();
        this.sections = new Map(sections.map(section => [section.name, {
            ...section, id: section.input.id, diagnostics: [], state: null,
            partySection: section.input.dataset.partyScriptSection,
        }]));
        this.adapters = document.createElement("div");
        this.adapters.hidden = true;
        this.adapters.className = "bastard-script-adapters";
        for (const section of this.sections.values()) {
            this.adapters.append(...section.input.labels, section.input);
            BAStardScriptSectionWorkspace.bindings.set(section.input, this);
        }
        host.append(this.adapters);
        this.input = document.createElement("textarea");
        this.input.spellcheck = false;
        host.append(this.input);
        this.editor = BAStardCodeEditor.attach(this.input, options.editorOptions);
        this.editor.root.classList.add("bastard-script-workspace");
        BAStardScriptSectionWorkspace.bindings.set(this.input, this);
        this.selector = document.createElement("select");
        this.selector.id = `${this.editor.id}-section`;
        this.selector.setAttribute("aria-label", "Script section");
        const label = document.createElement("label");
        label.className = "bce-option bce-section-option";
        label.append("Script section ", this.selector);
        this.editor.toolbar.append(label);
        this.view = "instance";
        this.viewControls = document.createElement("div");
        this.viewControls.className = "bce-source-tabs";
        this.instanceButton = document.createElement("button");
        this.instanceButton.type = "button";
        this.instanceButton.textContent = "Instance";
        this.defaultButton = document.createElement("button");
        this.defaultButton.type = "button";
        this.defaultButton.textContent = "Definition (read-only)";
        this.instanceButton.addEventListener("click", () =>
            this.setView("instance"));
        this.defaultButton.addEventListener("click", () =>
            this.setView("default"));
        this.viewControls.append(this.instanceButton, this.defaultButton);
        this.editor.toolbar.append(this.viewControls);
        this.summary = document.createElement("div");
        this.summary.className = "bce-section-status";
        this.summary.setAttribute("role", "status");
        this.problems = document.createElement("div");
        this.problems.className = "bce-section-problems";
        this.editor.root.append(this.summary, this.problems);
        const events = document.createElement("optgroup");
        events.label = "Events";
        this.sectionOptions = new Map();
        for (const section of this.sections.values()) {
            const option = new Option(section.label, section.name);
            this.sectionOptions.set(section.name, option);
            if (section.name === "common") {
                this.selector.add(option);
            } else {
                events.append(option);
            }
        }
        if (events.children.length) {
            this.selector.append(events);
        }
        this.onSelect = () => this.select(this.selector.value);
        this.onInput = () => this.save();
        this.selector.addEventListener("change", this.onSelect);
        this.input.addEventListener("input", this.onInput);
        this.editors = Object.fromEntries([...this.sections].map(([name]) => [name, {
            setDiagnostics: (diagnostics, message) => this.setDiagnostics(name, diagnostics, message),
            dismiss: () => { if (name === this.current) this.editor.dismiss(); },
            destroy: () => this.destroy(),
        }]));
        this.select(sections[0].name, false);
    }

    read(name) {
        const owner = this.options.getOwner();
        if (this.options.getSource) return this.options.getSource(owner, name) ?? "";
        return name === "common" ? owner?.scripts?.common?.source ?? ""
            : owner?.scripts?.events?.[name]?.source ?? "";
    }

    save() {
        if (this.destroyed || this.view !== "instance" ||
            ! this.options.getOwner()) {
            return;
        }
        const section = this.sections.get(this.current);
        if (section.input.value === this.input.value) return;
        section.input.value = this.input.value;
        // Existing input handlers remain the only path that writes ObjectScripts.
        section.input.dispatchEvent(new Event("input", { bubbles: true }));
        this.updateSectionOptionLabels();
    }

    remember() {
        if (! this.current || this.view !== "instance") return;
        this.sections.get(this.current).state = {
            start: this.input.selectionStart, end: this.input.selectionEnd,
            direction: this.input.selectionDirection,
            top: this.input.scrollTop, left: this.input.scrollLeft,
        };
    }

    select(name, flush = true) {
        if (this.destroyed || ! this.sections.has(name)) return;
        if (flush) {
            if (this.owner !== this.options.getOwner()) this.refresh();
            this.save();
            this.remember();
        }
        if (this.current) {
            const previous = this.sections.get(this.current);
            previous.input.id = previous.id;
            if (previous.partySection) previous.input.dataset.partyScriptSection = previous.partySection;
        }
        const section = this.sections.get(name);
        // The visible textarea takes the active section's original ID; inactive
        // adapters keep their IDs. There is exactly one element for each ID.
        section.input.removeAttribute("id");
        this.current = name;
        this.input.id = section.id;
        this.input.dataset.scriptSection = name;
        if (section.partySection) {
            delete section.input.dataset.partyScriptSection;
            this.input.dataset.partyScriptSection = name;
        }
        this.input.setAttribute("aria-label", `BAStard source: ${section.label}`);
        this.input.placeholder = section.input.placeholder;
        section.input.value = this.read(name);
        this.updateDefaultControls();
        this.editor.value = this.view === "default"
            ? this.defaultSource(name) : section.input.value;
        const state = this.view === "instance" ? section.state : null;
        this.input.setSelectionRange(state?.start ?? 0, state?.end ?? 0,
            state?.direction ?? "none");
        this.input.scrollTop = state?.top ?? 0;
        this.input.scrollLeft = state?.left ?? 0;
        this.editor.synchronizeScroll();
        this.selector.value = name;
        this.editor.setDiagnostics(this.view === "default"
            ? [] : section.diagnostics, section.message);
        this.updateProblems();
    }

    defaultSource(name) {
        return this.options.getDefaultSource?.(this.options.getOwner(), name)
            ?? "";
    }

    updateDefaultControls() {
        const hasDefaults = BAStardScriptSectionWorkspace.hasCode(
            this.defaultSource(this.current));
        if (! hasDefaults) {
            this.view = "instance";
        }
        this.viewControls.hidden = ! hasDefaults;
        this.instanceButton.setAttribute("aria-pressed",
            String(this.view === "instance"));
        this.defaultButton.setAttribute("aria-pressed",
            String(this.view === "default"));
        this.input.readOnly = this.view === "default";
        this.editor.setAutocomplete(this.view === "instance" &&
            this.editor.options.autocomplete !== false);
        this.editor.help.textContent = this.view === "default"
            ? "Definition source (read-only). Edit it in Definitions."
            : "Tab indents. Escape, then Tab leaves the editor.";
    }

    setView(view) {
        if (this.destroyed || ! ["instance", "default"].includes(view) ||
            view === this.view) {
            return;
        }
        this.save();
        this.remember();
        this.view = view;
        this.select(this.current, false);
    }

    refresh() {
        if (this.destroyed) return;
        const owner = this.options.getOwner();
        const changed = owner !== this.owner;
        this.owner = owner;
        if (changed) {
            this.view = "instance";
            for (const section of this.sections.values()) {
                section.state = null;
                section.diagnostics = [];
            }
        } else {
            this.remember();
        }
        for (const [name, section] of this.sections) section.input.value = this.read(name);
        this.select(changed ? this.sections.keys().next().value : this.current, false);
    }

    setDiagnostics(name, diagnostics, message) {
        if (this.destroyed) return;
        const section = this.sections.get(name);
        section.diagnostics = diagnostics;
        section.message = message;
        if (name === this.current && this.view === "instance") {
            this.editor.setDiagnostics(diagnostics, message);
        }
        if (! this.updatePending) {
            this.updatePending = true;
            queueMicrotask(() => {
                this.updatePending = false;
                if (! this.destroyed) this.updateProblems();
            });
        }
    }

    updateSectionOptionLabels() {
        for (const [name, section] of this.sections) {
            const option = this.sectionOptions.get(name);
            // The read-only Definition view must never count as instance code.
            const source = name === this.current && this.view !== "default"
                ? this.input.value : this.read(name);
            const populated = BAStardScriptSectionWorkspace.hasCode(source);
            const inherited = BAStardScriptSectionWorkspace.hasCode(
                this.defaultSource?.(name));
            const prefix = this.options?.entityInstanceIndicators
                ? (populated ? "•" : "◦") +
                    (inherited ? "•" : "◦")
                : populated ? "•" : " ";
            const count = section.diagnostics.length;
            const problemLabel = count === 1 ? "problem" : "problems";
            option.textContent = `${prefix} ${section.label}` +
                (count ? ` (${count} ${problemLabel})` : "");
        }
    }

    updateProblems() {
        let total = 0;
        this.problems.replaceChildren();
        for (const [name, section] of this.sections) {
            total += section.diagnostics.length;
            for (const diagnostic of section.diagnostics) {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "bce-section-problem";
                button.textContent = `Go to ${section.label}: ` +
                    (diagnostic.external ? `Related source (${diagnostic.source?.name ?? "shared"}): ` : "") +
                    diagnostic.message;
                button.addEventListener("click", () => {
                    this.select(name);
                    this.editor.revealDiagnostic(diagnostic);
                });
                this.problems.append(button);
            }
        }
        this.updateSectionOptionLabels();
        this.summary.textContent = `Problems: all sections (${total}) · ` +
            `Current section: ${this.sections.get(this.current)?.diagnostics.length ?? 0} errors`;
    }

    revealDiagnostic(input, diagnostic) {
        const section = [...this.sections.values()].find(section =>
            section.input === input || this.input === input && section.name === this.current);
        if (! section) return false;
        this.select(section.name);
        return this.editor.revealDiagnostic(diagnostic);
    }

    destroy() {
        if (this.destroyed) return;
        this.destroyed = true;
        this.options.onDestroy?.();
        this.selector.removeEventListener("change", this.onSelect);
        this.input.removeEventListener("input", this.onInput);
        BAStardScriptSectionWorkspace.bindings.delete(this.input);
        this.editor.destroy();
        this.input.remove();
        for (const section of this.sections.values()) {
            BAStardScriptSectionWorkspace.bindings.delete(section.input);
            section.input.id = section.id;
            if (section.partySection) section.input.dataset.partyScriptSection = section.partySection;
        }
        this.host.append(...this.adapters.childNodes);
        this.adapters.remove();
    }
}
