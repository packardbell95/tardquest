"use strict";
Object.assign(Editor, {
    appendStatusEffectDefinitionEditor(host, definition) {
        const form = document.createElement("fieldset"), message = document.createElement("p");
        form.className = "status-effect-fields";
        const legend = document.createElement("legend"); legend.textContent = "Status Effect"; form.append(legend);
        const save = change => {
            const next = structuredClone(this.world.getStatusEffectDefinition(definition.id));
            change(next);
            try {
                StatusEffectDefinitions.normalize(next);
                if (! this.world.setStatusEffectDefinition(next)) throw new Error("Invalid Status Effect.");
                Object.assign(definition, this.world.getStatusEffectDefinition(definition.id)); message.textContent = "";
            } catch (error) { message.textContent = error.message; }
        };
        const field = (label, key, value, type, options, change) => {
            const row = document.createElement("label"); row.textContent = label;
            const input = document.createElement(options ? "select" : type === "textarea" ? "textarea" : "input");
            input.id = `status${key}`;
            if (options) for (const option of options) input.add(new Option(option, option));
            else if (type !== "textarea") input.type = type;
            if (type === "checkbox") input.checked = value;
            else input.value = value ?? "";
            if (type === "number") { input.min = "0"; input.step = "any"; }
            input.addEventListener("change", () => save(d => change(d, type === "checkbox" ? input.checked : type === "number" ? input.value === "" ? null : Number(input.value) : input.value)));
            row.append(input); form.append(row); return input;
        };
        field("Description", "Description", definition.description, "textarea", null, (d, v) => d.description = v);
        field("Maximum stacks", "MaxStacks", definition.maxStacks, "number", null, (d, v) => d.maxStacks = v);
        field("Activation scope", "ActivationScope", definition.activationScope, "text", ["member", "battle", "activeMap"], (d, v) => d.activationScope = v);
        field("React to zero damage", "IncludeZero", definition.includeZero, "checkbox", null, (d, v) => d.includeZero = v);
        field("Reapplication", "Reapply", definition.reapply, "text", ["refresh", "stack", "stackRefresh", "ignore"], (d, v) => d.reapply = v);
        field("Unlimited duration", "Unlimited", definition.duration.unlimited === true, "checkbox", null, (d, v) => d.duration = v ? { unlimited: true } : { timeUnits: 1 });
        for (const key of ["timeUnits", "activations"]) field(key === "timeUnits" ? "Logical time units (blank to disable)" : "Activations (blank to disable)", key, definition.duration[key], "number", null, (d, v) => {
            delete d.duration.unlimited;
            if (v === null) delete d.duration[key]; else d.duration[key] = v;
        });
        for (const key of Object.keys(definition.persistence)) field(key, key, definition.persistence[key], "checkbox", null, (d, v) => d.persistence[key] = v);
        const arrays = [
            ["modifiers", "Modifier", { kind: "core", stat: "strength", operation: "add", value: 1 }, {
                kind: ["core", "trait", "outgoingDamage", "ppCost", "accuracy", "evasion"], stat: [...StatusEffectDefinitions.coreStats, ...StatusEffectDefinitions.numericTraits, ...StatusEffectDefinitions.booleanTraits], operation: ["add", "multiply", "override"], value: null, perStack: "boolean", stackScaling: ["linear", "compound"],
            }],
            ["effects", "Event effect", { event: "timeTick", type: "damage", amount: 1 }, {
                event: StatusEffectDefinitions.events, type: ["damage", "heal", "retaliate", "adjustDamage"], amount: null, ratio: null, perStack: "boolean", battleOnly: "boolean", allowDead: "boolean", includeZero: "boolean",
            }],
        ];
        for (const [collection, label, defaults, fields] of arrays) {
            definition[collection].forEach((entry, index) => {
                const row = document.createElement("fieldset"), title = document.createElement("legend"); title.textContent = `${label} ${index + 1}`; row.append(title);
                for (const [key, fieldChoices] of Object.entries(fields)) {
                    if (collection === "modifiers" && key === "stat" && ! ["core", "trait"].includes(entry.kind)) continue;
                    const accuracyModifier = collection === "modifiers" && ["accuracy", "evasion"].includes(entry.kind);
                    if (accuracyModifier && ["operation", "stackScaling"].includes(key)) continue;
                    const booleanModifier = collection === "modifiers" && entry.kind === "trait" && StatusEffectDefinitions.booleanTraits.includes(entry.stat);
                    const choices = collection === "modifiers" && key === "stat"
                        ? entry.kind === "core" ? StatusEffectDefinitions.coreStats : [...StatusEffectDefinitions.numericTraits, ...StatusEffectDefinitions.booleanTraits]
                        : collection === "modifiers" && key === "operation" ? booleanModifier ? ["override"] : ["add", "multiply"]
                        : key === "value" && booleanModifier ? "boolean" : fieldChoices;
                    const input = document.createElement(Array.isArray(choices) ? "select" : "input");
                    input.setAttribute("aria-label", `${label} ${index + 1} ${key}`);
                    if (Array.isArray(choices)) { for (const option of choices) input.add(new Option(option, option)); input.value = entry[key] ?? choices[0]; }
                    else if (choices === "boolean") { input.type = "checkbox"; input.checked = entry[key] === true; }
                    else { input.type = "text"; input.value = entry[key] ?? 0; }
                    if (accuracyModifier && key === "value") {
                        input.type = "number"; input.min = "-100"; input.max = "100"; input.step = "any"; input.required = true;
                    }
                    input.addEventListener("change", () => {
                        if (accuracyModifier && key === "value" && !input.reportValidity()) return;
                        save(d => {
                            const next = d[collection][index];
                            next[key] = Array.isArray(choices) ? input.value : choices === "boolean" ? input.checked : Number(input.value);
                            if (collection === "modifiers" && ["kind", "stat"].includes(key)) {
                                const stats = next.kind === "core" ? StatusEffectDefinitions.coreStats : [...StatusEffectDefinitions.numericTraits, ...StatusEffectDefinitions.booleanTraits];
                                if (["core", "trait"].includes(next.kind) && ! stats.includes(next.stat)) next.stat = stats[0];
                                if (! ["core", "trait"].includes(next.kind)) delete next.stat;
                                const boolean = next.kind === "trait" && StatusEffectDefinitions.booleanTraits.includes(next.stat);
                                if (["accuracy", "evasion"].includes(next.kind)) {
                                    next.operation = "add"; next.stackScaling = "linear";
                                    next.value = typeof next.value === "number" ? Math.max(-100, Math.min(100, next.value)) : 0;
                                } else if (boolean) { next.operation = "override"; if (typeof next.value !== "boolean") next.value = true; }
                                else if (next.operation === "override") { next.operation = "add"; next.value = 0; }
                            }
                        });
                        if (collection === "modifiers" && ["kind", "stat"].includes(key)) this.updateDefinitionEditor();
                    });
                    const text = document.createElement("label"); text.textContent = accuracyModifier && key === "value" ? (entry.kind === "accuracy" ? "Add accuracy (pp; positive improves hit chance)" : "Add evasion (pp; positive reduces incoming hit chance)") : key; text.append(input); row.append(text);
                }
                const remove = document.createElement("button"); remove.type = "button"; remove.textContent = `Remove ${label}`;
                remove.onclick = () => { save(d => d[collection].splice(index, 1)); this.updateDefinitionEditor(); };
                row.append(remove); form.append(row);
            });
            const add = document.createElement("button"); add.type = "button"; add.textContent = `Add ${label}`;
            add.onclick = () => { save(d => d[collection].push(defaults)); this.updateDefinitionEditor(); }; form.append(add);
        }
        for (const action of ["attack", "learned move", "use item", "run", "persuade"]) field(`Prevent ${action}`, `Prevent${action}`, definition.actionRules.prevent?.includes(action), "checkbox", null, (d, v) => {
            const rules = new Set(d.actionRules.prevent ?? []); v ? rules.add(action) : rules.delete(action); d.actionRules.prevent = [...rules];
        });
        field("Replace action with Attack", "ReplaceWithAttack", definition.actionRules.replaceWithAttack === true, "checkbox", null, (d, v) => d.actionRules.replaceWithAttack = v);
        field("Target policy override", "TargetPolicy", definition.actionRules.targetPolicy ?? "", "text", ["", "self", "singleAlly", "singleEnemy"], (d, v) => {
            if (v) d.actionRules.targetPolicy = v; else delete d.actionRules.targetPolicy;
        });
        message.setAttribute("role", "status"); form.append(message); host.append(form);
        const usage = document.createElement("p"); usage.className = "status-effect-usage";
        usage.textContent = `${this.world.getStatusEffectReferences(definition.id).length} authored script reference(s). Referenced IDs cannot be renamed or deleted until their scripts are updated.`;
        host.append(usage);
    },
    renderWorldStatusCaps() {
        const host = document.querySelector('[data-world-panel="configuration"]');
        if (! host || typeof StatusEffectDefinitions === "undefined") return;
        let form = document.getElementById("worldStatusCaps");
        if (! form) { form = document.createElement("details"); form.id = "worldStatusCaps"; host.append(form); }
        form.replaceChildren(); const title = document.createElement("summary"); title.textContent = "Status modifier caps"; form.append(title);
        const note = document.createElement("p"); note.textContent = "Caps apply once after chronological modifiers, relative to the equipment-aware value. Blank means no authored limit. Zero-value maximum controls a zero baseline."; form.append(note);
        const message = document.createElement("p"); message.setAttribute("role", "status");
        for (const [group, stats] of [["coreStatCaps", StatusEffectDefinitions.coreStats], ["traitCaps", StatusEffectDefinitions.numericTraits]]) for (const stat of stats) {
            const row = document.createElement("fieldset"), legend = document.createElement("legend"); legend.textContent = stat; row.append(legend);
            for (const key of ["minimum", "maximum", "multiplierMax", "zeroMaximum"]) {
                const label = document.createElement("label"); label.textContent = { minimum: "Lower limit", maximum: "Upper limit", multiplierMax: "Upper multiplier of base plus equipment", zeroMaximum: "Upper limit for a zero baseline" }[key];
                const input = document.createElement("input"); input.type = "number"; input.min = "0"; input.step = "any"; input.id = `statusCap_${stat}_${key}`;
                input.value = this.world.statusRules[group][stat]?.[key] ?? "";
                input.onchange = () => {
                    const rules = structuredClone(this.world.statusRules); rules[group][stat] ??= {};
                    if (input.value === "") delete rules[group][stat][key]; else rules[group][stat][key] = Number(input.value);
                    try { StatusEffectDefinitions.normalizeRules(rules); this.world.setStatusRules(rules); message.textContent = ""; }
                    catch (error) { message.textContent = error.message; }
                };
                label.append(input); row.append(label);
            }
            form.append(row);
        }
        form.append(message);
    },
});
