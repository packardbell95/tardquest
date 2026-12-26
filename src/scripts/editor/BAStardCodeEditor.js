"use strict";

const BAStardEditorHostFacts = typeof BAStard !== "undefined" ? BAStard.hostFacts :
    typeof require === "function" ? require("../engine/Scripting/BAStard.js").hostFacts : null;

/** Independent textarea editors; source always stays in the original input. */
class BAStardCodeEditor {
    static instances = new WeakMap();
    static activeEditors = new Set();
    static sequence = 0;
    static keywords = Object.freeze([
        "menu", "text", "portrait", "description", "close",
        "dialog", "input", "prompt", "option", "cancel", "ending", "in",
        "say", "as", "party", "member",
        "wait", "millisecond", "milliseconds", "second", "seconds",
        "minute", "minutes", "hour", "hours", "ending in", "and wait",
        "scope", "map visit", "function", "set", "to", "temporary", "clear", "increment",
        "decrement", "by", "if", "then", "else", "end", "loop", "times",
        "break", "continue", "return", "call", "into", "print", "true",
        "false", "not", "and", "or", "is", "less", "than", "greater",
        "at", "most", "least", "mod", "exists", "world", "region", "map", "visit",
        "event", "battle", "debug", "info", "warn", "error", "log",
        "give", "take", "buy", "sell", "trade", "with", "selling",
        "buying", "percent", "using", "from", "for",
        "emit", "cell",
        "entity", "actor", "target",
        "roll", "between", "decimal", "places", "adjust", "variable",
        "quest", "begin", "complete", "fail", "property", "active",
        "completed", "failed", "started",
    ]);

    static attach(input, options = {}) {
        return this.instances.get(input) ?? new this(input, options);
    }

    // We tolerate unfinished code so highlighting survives compiler errors.
    static tokens(source, registry = typeof BAStard !== "undefined"
        ? BAStard.helperRegistry : null) {
        const tokens = [];
        const modes = [{ kind: "code" }];
        let index = 0;
        const add = (kind, end) => {
            tokens.push({ kind, start: index, end });
            index = end;
        };
        while (index < source.length) {
            const mode = modes.at(-1);
            if (mode.kind === "string") {
                if (source.startsWith(mode.quote, index)) {
                    add("string", index + mode.quote.length);
                    modes.pop();
                } else if (source.startsWith("{{", index)) {
                    add("interpolation", index + 2);
                    modes.push({ kind: "interpolation" });
                } else {
                    let end = index;
                    while (end < source.length) {
                        const boundary = source.startsWith(mode.quote, end) ||
                            source.startsWith("{{", end);
                        if (boundary) {
                            break;
                        }
                        end += source[end] === "\\" ? 2 : 1;
                    }
                    add("string", Math.min(end, source.length));
                }
                continue;
            }
            if (mode.kind === "interpolation" &&
                source.startsWith("}}", index)) {
                add("interpolation", index + 2);
                modes.pop();
                continue;
            }
            if (source.startsWith("###", index)) {
                const end = source.indexOf("###", index + 3);
                add("comment", end < 0 ? source.length : end + 3);
            } else if (source[index] === "#") {
                const end = source.slice(index).search(/[\r\n]/);
                add("comment", end < 0 ? source.length : index + end);
            } else if (source[index] === '"') {
                const quote = source.startsWith('"""', index) ? '"""' : '"';
                add("string", index + quote.length);
                modes.push({ kind: "string", quote });
            } else {
                const remaining = source.slice(index);
                const match = /^(?:@[A-Za-z_][A-Za-z0-9_-]*|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[A-Za-z_]\w*|\s+|\*\*|\/\/|>>>|<<|>>|.)/i
                    .exec(remaining)[0];
                let kind = "operator";
                if (/^\s/.test(match)) {
                    kind = "plain";
                } else if (match[0] === "@") {
                    kind = "reference";
                } else if (/^[\d.]/.test(match) && match !== ".") {
                    kind = "number";
                } else if (/^[A-Za-z_]/.test(match)) {
                    kind = this.keywords.includes(match.toLowerCase())
                        ? "keyword" : "identifier";
                }
                add(kind, index + match.length);
            }
        }
        if (registry) {
            const significant = tokens.filter(token =>
                ! ["plain", "comment"].includes(token.kind));
            const phraseTokens = significant.map(token => ({
                kind: ["identifier", "keyword"].includes(token.kind)
                    ? "word" : token.kind,
                value: source.slice(token.start, token.end),
            }));
            const clauses = registry.descriptors.flatMap(descriptor =>
                descriptor.parameters.filter(parameter => parameter.clause)
                    .map(parameter => parameter.clause));
            const grammarWords = nodes => {
                const phrases = [];
                let consecutive = [];
                for (const node of [...nodes, null]) {
                    if (typeof node === "string") {
                        consecutive.push(node);
                        continue;
                    }
                    if (consecutive.length) phrases.push(consecutive);
                    consecutive = [];
                    if (node?.optional) phrases.push(...grammarWords(node.optional));
                    if (node?.choice) phrases.push(...node.choice.flatMap(grammarWords));
                    if (node?.modifiers) phrases.push(...node.modifiers.map(item => [item.keyword]));
                }
                return phrases;
            };
            clauses.push(...registry.descriptors.flatMap(descriptor =>
                grammarWords(descriptor.grammar ?? [])));
            const patterns = (registry.syntaxPhrases ?? [])
                .map(phrase => phrase.split(" "))
                .filter(words => words.length > 1);
            for (let index = 0; index < significant.length; ++index) {
                for (const clause of [...clauses, ...patterns]) {
                    const matches = clause.every((term, offset) =>
                        phraseTokens[index + offset]?.kind === "word" &&
                        phraseTokens[index + offset].value.toLowerCase() === term.toLowerCase());
                    if (matches) {
                        clause.forEach((term, offset) => {
                            significant[index + offset].kind = "keyword";
                        });
                    }
                }
            }
            const value = index => phraseTokens[index]?.value?.toLowerCase();
            const categories = new Set([
                "item", "items", "weapon", "weapons", "armor",
                "ring", "rings", "bitcoin", "bitcoins",
            ]);
            for (let index = 0; index < significant.length; ++index) {
                const current = value(index);
                const previous = value(index - 1);
                const next = value(index + 1);
                const followsIdentifier = ["string", "identifier", "number"]
                    .includes(significant[index - 1]?.kind);
                const contextualCategory = categories.has(current) &&
                    (followsIdentifier || previous === "of" ||
                        next === "equipped");
                const contextualHas = current === "has" &&
                    (["a", "an"].includes(next) ||
                        significant[index + 1]?.kind === "string");
                const contextualArticle = ["a", "an"].includes(current) &&
                    previous === "has";
                const contextualEquipped = current === "equipped" &&
                    (categories.has(previous) || next === "by");
                const contextualBattleAction = ["attack", "use"].includes(
                    current
                ) && ["string", "identifier", "reference"].includes(
                    significant[index + 1]?.kind
                );
                const contextualOn = current === "on" &&
                    ["item", "items"].includes(previous);
                const contextualPercent = current === "percent" &&
                    ["number", "identifier"].includes(
                        significant[index - 1]?.kind
                    );
                if (contextualCategory || contextualHas ||
                    contextualArticle || contextualEquipped ||
                    contextualBattleAction || contextualOn ||
                    contextualPercent) {
                    significant[index].kind = "keyword";
                }
            }
            for (let index = 0; index < significant.length; ++index) {
                const descriptor = registry.match(phraseTokens, index);
                const assignment = descriptor?.phrase === "set sprite" &&
                    phraseTokens[index + 2]?.value.toLowerCase() === "to";
                if (! descriptor || assignment) {
                    continue;
                }
                for (let offset = 0; offset < descriptor.words.length; ++offset) {
                    significant[index + offset].kind = "keyword";
                }
                index += descriptor.words.length - 1;
            }
        }
        return tokens;
    }

    static range(source, span = {}) {
        let start = span.start;
        if (! Number.isFinite(start)) {
            const lines = source.split("\n");
            const line = Math.max(0, (span.line ?? 1) - 1);
            start = lines.slice(0, line).reduce(
                (length, text) => length + text.length + 1, 0
            ) + Math.max(0, (span.column ?? 1) - 1);
        }
        start = Math.min(source.length, Math.max(0, start));
        const end = Math.min(source.length, Math.max(start,
            Number.isFinite(span.end) ? span.end : start + 1));
        return { start, end };
    }

    static resourceLiteralAt(source, caret) {
        const lineStart = source.lastIndexOf("\n", caret - 1) + 1;
        const lineEndIndex = source.indexOf("\n", caret);
        const lineEnd = lineEndIndex < 0 ? source.length : lineEndIndex;
        const before = source.slice(lineStart, caret);
        let openQuote = -1;
        let escaped = false;
        for (let index = 0; index < before.length; ++index) {
            const character = before[index];
            if (escaped) {
                escaped = false;
            } else if (character === "\\") {
                escaped = true;
            } else if (character === '"') {
                openQuote = openQuote < 0 ? index : -1;
            } else if (character === "#" && openQuote < 0) {
                return null;
            }
        }
        if (openQuote >= 0) {
            const start = lineStart + openQuote;
            if (source.startsWith('"""', start)) {
                return null;
            }
            let closingQuote = caret;
            escaped = false;
            while (closingQuote < lineEnd) {
                const character = source[closingQuote];
                if (escaped) {
                    escaped = false;
                } else if (character === "\\") {
                    escaped = true;
                } else if (character === '"') {
                    break;
                }
                ++closingQuote;
            }
            const partial = source.slice(start + 1, caret);
            if (partial.includes("{{")) {
                return null;
            }
            return {
                start,
                end: closingQuote < lineEnd ? closingQuote + 1 : caret,
                partial,
                head: source.slice(lineStart, start),
                tail: source.slice(
                    closingQuote < lineEnd ? closingQuote + 1 : caret,
                    lineEnd
                ),
                quoted: true,
            };
        }
        const match = /[A-Za-z0-9_.-]*$/.exec(before);
        const partial = match?.[0] ?? "";
        const start = caret - partial.length;
        const suffix = /^[A-Za-z0-9_.-]*/.exec(
            source.slice(caret, lineEnd)
        )?.[0] ?? "";
        return {
            start,
            end: caret + suffix.length,
            partial,
            head: source.slice(lineStart, start),
            tail: source.slice(caret + suffix.length, lineEnd),
            quoted: false,
        };
    }

    static simpleArguments(source) {
        return source.match(
            /"(?:\\.|[^"\\])*"|@[A-Za-z_][A-Za-z0-9_-]*|(?:\d+(?:\.\d*)?|\.\d+)|[A-Za-z_]\w*/g
        ) ?? [];
    }

    static grammarContext(source, caret, registry) {
        const before = source.slice(0, caret);
        const partial = /[A-Za-z_][A-Za-z_0-9]*$/.exec(before)?.[0] ?? "";
        const start = caret - partial.length;
        const factContext = /\b(event|context)\s+$/i.exec(source.slice(0, start));
        if (factContext && BAStardEditorHostFacts) {
            const facts = BAStardEditorHostFacts[factContext[1].toLowerCase()];
            return {
                partial, replacementStart: start,
                replacementEnd: caret + /^[A-Za-z_0-9]*/.exec(source.slice(caret))[0].length,
                keywords: facts.filter(fact => fact.toLowerCase().startsWith(partial.toLowerCase())),
            };
        }
        if (! registry?.continuation) return null;
        const state = registry.continuation(source.slice(0, start));
        if (! state || state.complete || state.header && ! state.subject) return null;
        const keywords = state.keywords.filter(keyword => keyword.startsWith(partial.toLowerCase()));
        // An unfinished ordinary phrase (quantity o...) can also look like a
        // possible predicate subject. Let whole-phrase completion handle it
        // when none of that predicate's next keywords match the partial word.
        if (state.subject && state.header && partial && !keywords.length) return null;
        return { ...state, partial, replacementStart: start,
            replacementEnd: caret + /^[A-Za-z_0-9]*/.exec(source.slice(caret))[0].length,
            keywords };
    }

    static resourceContext(source, caret, registry = null) {
        const literal = this.resourceLiteralAt(source, caret);
        if (! literal || ! registry) {
            return null;
        }
        const compactHead = literal.head.trim().replace(/\s+/g, " ");
        const normalizedHead = compactHead.toLowerCase();
        const result = (kind, details = {}) => ({
            kind,
            partial: literal.partial,
            replacementStart: literal.start,
            replacementEnd: literal.end,
            insertStyle: kind === "entityReference" ? "reference" : "quoted",
            details,
        });
        if (/(?:^|\s)quest$/i.test(compactHead)) {
            return result("quest");
        }
        const questProperty = /(?:^|\s)quest\s+"([^"]+)"\s+property$/i
            .exec(compactHead);
        if (questProperty) {
            return result("questProperty", { questId: questProperty[1] });
        }
        const ruleExists = (helperId, parameter) =>
            registry.completionRules?.some(rule =>
                rule.helperId === helperId && rule.parameter === parameter
            );
        const grammar = registry.continuation?.(source.slice(0, literal.start));
        const argument = grammar?.parameters.find(parameter => parameter.completionKind);
        if (argument) return result(argument.completionKind);

        if (ruleExists("teleportMap", "region") &&
            normalizedHead === "teleport to region") {
            return result("region");
        }
        if (ruleExists("teleportMap", "map")) {
            if (normalizedHead === "teleport to map") {
                return result("map", { implicitRegion: true });
            }
            const regionMap = /^teleport to region\s+"([^"]+)"\s+map$/i
                .exec(compactHead);
            if (regionMap) {
                return result("map", { regionName: regionMap[1] });
            }
        }
        if (ruleExists("teleportMap", "entrance")) {
            const destination = /^teleport to\s+(?:region\s+"([^"]+)"\s+)?map\s+"([^"]+)"\s+at entrance$/i
                .exec(compactHead);
            if (destination) {
                return result("entrance", {
                    regionName: destination[1] ?? null,
                    mapName: destination[2],
                });
            }
        }

        for (const rule of registry.completionRules ?? []) {
            if (rule.helperId === "teleportMap") {
                continue;
            }
            if (normalizedHead === rule.phrase) {
                return result(rule.completionKind);
            }
        }

        const descriptors = [...(registry.descriptors ?? [])].sort(
            (first, second) => second.phrase.length - first.phrase.length
        );
        for (const descriptor of descriptors) {
            // Teleport destinations are dependent slots: maps require a
            // statically known region and entrances require a statically
            // known map. The dedicated handling above deliberately withholds
            // suggestions when either preceding expression is computed.
            if (descriptor.id === "teleportMap") {
                continue;
            }
            // Declarative grammars are resolved by the parser above. Counting
            // words here would mistake prepositions and modifiers for values.
            if (descriptor.grammar && ! descriptor.patternOnly) continue;
            const phrasePattern = new RegExp(
                `${descriptor.kind === "command" ? "^" : "(?:^|\\s)"}` +
                `${descriptor.phrase.replaceAll(" ", "\\s+")}\\s*`
            );
            const match = phrasePattern.exec(normalizedHead);
            if (! match) {
                continue;
            }
            const afterPhrase = normalizedHead.slice(
                match.index + match[0].length
            );
            for (const parameter of descriptor.parameters) {
                if (! parameter.completionKind || ! parameter.clause) {
                    continue;
                }
                const clause = parameter.clause.join(" ");
                if (afterPhrase.endsWith(clause)) {
                    return result(parameter.completionKind);
                }
            }
            const argumentCount = this.simpleArguments(afterPhrase).length;
            const parameter = descriptor.parameters[argumentCount];
            if (parameter?.completionKind && ! parameter.clause) {
                return result(parameter.completionKind);
            }
        }
        return null;
    }

    static resourceInsertion(id, style = "quoted") {
        if (style === "reference") {
            return `@${String(id).replace(/^@/, "")}`;
        }
        const escaped = String(id).replaceAll("\\", "\\\\")
            .replaceAll('"', '\\"');
        return `"${escaped}"`;
    }

    constructor(input, options = {}) {
        this.input = input;
        this.options = options;
        this.diagnostics = [];
        this.candidates = [];
        this.selectedCandidate = 0;
        this.composing = false;
        this.listeners = [];
        this.originalClass = input.className;
        this.originalWrap = input.getAttribute("wrap");
        this.originalReadOnly = input.readOnly;
        this.originalStyle = input.getAttribute("style");
        this.id = `bastard-editor-${++BAStardCodeEditor.sequence}`;
        BAStardCodeEditor.instances.set(input, this);
        BAStardCodeEditor.activeEditors.add(this);

        const make = (tag, className, text = "") => {
            const element = document.createElement(tag);
            element.className = className;
            element.textContent = text;
            return element;
        };
        this.root = make("div", "bastard-code-editor");
        input.before(this.root);
        this.toolbar = make("div", "bce-toolbar");
        this.viewport = make("div", "bce-viewport");
        this.gutter = make("div", "bce-gutter");
        this.numbers = make("pre", "bce-numbers");
        this.gutter.appendChild(this.numbers);
        this.highlight = make("pre", "bce-highlight");
        this.code = make("code", "bce-code");
        this.highlight.appendChild(this.code);
        this.gutter.setAttribute("aria-hidden", "true");
        this.highlight.setAttribute("aria-hidden", "true");
        this.popup = make("div", "bce-completions");
        this.popup.id = `${this.id}-completions`;
        this.popup.setAttribute("role", "listbox");
        this.popup.setAttribute("aria-label", "Code suggestions");
        this.popup.hidden = true;
        input.classList.add("bce-input");
        input.wrap = "off";
        input.spellcheck = false;
        input.readOnly = options.readOnly ?? input.readOnly;
        input.setAttribute("autocomplete", "off");
        input.setAttribute("autocapitalize", "off");
        input.setAttribute("aria-controls", this.popup.id);
        this.help = make("div", "bce-help",
            input.readOnly ? "Read-only source." :
                "Tab indents. Escape, then Tab leaves the editor.");
        this.help.id = `${this.id}-help`;
        this.originalDescription = input.getAttribute("aria-describedby");
        input.setAttribute("aria-describedby", [
            this.originalDescription, this.help.id,
        ].filter(Boolean).join(" "));
        this.status = make("div", "bce-diagnostics");
        this.status.setAttribute("aria-live", "polite");
        this.viewport.append(this.gutter, this.highlight, input, this.popup);
        this.root.append(this.toolbar, this.viewport, this.help, this.status);

        this.listen(input, "input", () => {
            this.render();
            if (! this.composing) {
                this.suggest();
            }
        });
        this.listen(input, "scroll", () => this.synchronizeScroll());
        this.listen(input, "keydown", event => this.keydown(event));
        this.listen(input, "click", () => this.dismiss());
        this.listen(input, "blur", () => this.dismiss());
        this.listen(input, "compositionstart", () => {
            this.composing = true;
            this.dismiss();
        });
        this.listen(input, "compositionend", () => {
            this.composing = false;
            this.render();
            this.suggest();
        });
        this.setTheme(options.theme ?? "noctis", options.colors);
        this.setFont(options.font ?? "dejavu");
        this.setFontSize(options.fontSize ?? 14);
        this.setAutocomplete(options.autocomplete ?? true);
        if (typeof ResizeObserver !== "undefined") {
            this.resizeObserver = new ResizeObserver(() =>
                this.synchronizeScroll());
            this.resizeObserver.observe(this.viewport);
        }
        this.render();
    }

    listen(element, type, listener) {
        element.addEventListener(type, listener);
        this.listeners.push(() => element.removeEventListener(type, listener));
    }

    get value() {
        return this.input.value;
    }

    set value(source) {
        this.input.value = source;
        this.dismiss();
        this.render();
    }

    setTheme(theme, colors = {}) {
        this.root.dataset.theme = theme;
        for (const [name, color] of Object.entries(colors ?? {})) {
            if (/^[a-z-]+$/.test(name)) {
                this.root.style.setProperty(`--bce-${name}`, color);
            }
        }
    }

    setFont(font) {
        this.root.dataset.font = font;
        this.synchronizeScroll();
    }

    setFontSize(fontSize) {
        const size = Number(fontSize);
        this.fontSize = Number.isFinite(size) && size >= 10 && size <= 24
            ? size : 14;
        this.root.style.setProperty("--bce-font-size", `${this.fontSize}px`);
        this.synchronizeScroll();
    }

    setAutocomplete(enabled) {
        this.autocomplete = Boolean(enabled) && ! this.input.readOnly;
        this.input.setAttribute("aria-autocomplete",
            this.autocomplete ? "list" : "none");
        this.dismiss();
    }

    render() {
        const source = this.value;
        this.tokens = BAStardCodeEditor.tokens(source,
            this.options.helperRegistry ?? (typeof BAStard !== "undefined"
                ? BAStard.helperRegistry : null));
        const ranges = this.diagnostics.filter(entry =>
            ! entry.external && entry.source)
            .map(entry => BAStardCodeEditor.range(source, entry.source));
        const boundaries = new Set([0, source.length]);
        for (const { start, end } of [...this.tokens, ...ranges]) {
            boundaries.add(start);
            boundaries.add(end);
        }
        const positions = [...boundaries].sort((first, second) => first - second);
        const fragment = document.createDocumentFragment();
        let tokenIndex = 0;
        for (let i = 0; i + 1 < positions.length; ++i) {
            const start = positions[i];
            const end = positions[i + 1];
            while (this.tokens[tokenIndex]?.end <= start) {
                ++tokenIndex;
            }
            const span = document.createElement("span");
            span.className = `bce-${this.tokens[tokenIndex]?.kind ?? "plain"}`;
            if (ranges.some(range => range.start < end && range.end > start)) {
                span.classList.add("bce-error");
            }
            span.textContent = source.slice(start, end);
            fragment.appendChild(span);
        }
        if (ranges.some(range => range.start === source.length)) {
            const marker = document.createElement("span");
            marker.className = "bce-error bce-eof";
            marker.textContent = " ";
            fragment.appendChild(marker);
        }
        fragment.appendChild(document.createTextNode("\n"));
        this.code.replaceChildren(fragment);
        const lineCount = source.split("\n").length;
        this.numbers.textContent = Array.from({ length: lineCount },
            (_, index) => index + 1).join("\n");
        this.root.style.setProperty("--bce-gutter-width",
            `${Math.max(3, String(lineCount).length + 2)}ch`);
        this.synchronizeScroll();
    }

    synchronizeScroll() {
        this.code.style.transform =
            `translate(${-this.input.scrollLeft}px, ${-this.input.scrollTop}px)`;
        this.numbers.style.transform =
            `translateY(${-this.input.scrollTop}px)`;
        this.highlight.style.width = `${this.input.clientWidth}px`;
        if (! this.popup.hidden) {
            this.positionPopup();
        }
    }

    setDiagnostics(diagnostics = [], message = "No errors in this section.") {
        this.externalEditor?.destroy();
        this.externalPanel?.remove();
        this.externalEditor = null;
        this.externalPanel = null;
        this.diagnostics = diagnostics.map(entry => {
            if (! entry.source || typeof entry.sourceText !== "string") {
                return entry;
            }
            const original = entry.sourceText;
            const range = BAStardCodeEditor.range(original, entry.source);
            const normalize = text => text.replace(/\r\n?/g, "\n");
            return {
                ...entry,
                sourceText: normalize(original),
                source: {
                    ...entry.source,
                    start: normalize(original.slice(0, range.start)).length,
                    end: normalize(original.slice(0, range.end)).length,
                },
            };
        });
        this.status.replaceChildren();
        if (! diagnostics.length) {
            this.status.textContent = message;
        }
        for (const diagnostic of this.diagnostics) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "bce-diagnostic";
            button.textContent = diagnostic.message;
            button.addEventListener("click", () => this.reveal(diagnostic));
            this.status.appendChild(button);
        }
        this.render();
    }

    reveal(diagnostic) {
        if (diagnostic.external) {
            this.externalEditor?.destroy();
            this.externalPanel?.remove();
            this.externalPanel = document.createElement("details");
            this.externalPanel.className = "bce-external";
            this.externalPanel.open = true;
            const summary = document.createElement("summary");
            summary.textContent = "Related source (read-only)";
            const input = document.createElement("textarea");
            input.value = diagnostic.sourceText ?? "";
            input.setAttribute("aria-label", "Definition source with error");
            this.externalPanel.append(summary, input);
            this.root.appendChild(this.externalPanel);
            this.externalEditor = new BAStardCodeEditor(input, {
                theme: this.root.dataset.theme,
                font: this.root.dataset.font,
                fontSize: this.fontSize,
                readOnly: true,
            });
            const local = { ...diagnostic, external: false };
            this.externalEditor.setDiagnostics([local]);
            this.externalEditor.reveal(local);
            return;
        }
        if (! diagnostic.source) {
            this.input.focus();
            return;
        }
        const { start, end } = BAStardCodeEditor.range(
            this.value, diagnostic.source
        );
        this.input.focus();
        this.input.setSelectionRange(start, end);
        const style = getComputedStyle(this.input);
        const line = this.value.slice(0, start).split("\n").length - 1;
        const lineHeight = parseFloat(style.lineHeight);
        this.input.scrollTop = Math.max(0, line * lineHeight -
            this.input.clientHeight / 3);
        const column = this.value.slice(0, start).split("\n").at(-1)
            .replace(/\t/g, "    ").length;
        this.input.scrollLeft = Math.max(0, column * this.characterWidth() -
            this.input.clientWidth / 2);
        this.synchronizeScroll();
    }

    revealDiagnostic(reference) {
        const sameSource = (first, second) => {
            if (! first && ! second) {
                return true;
            }
            if (! first || ! second || first.name !== second.name) {
                return false;
            }
            const positions = [
                "line", "column", "endLine", "endColumn",
            ];
            const hasPositions = positions.some(position =>
                first[position] !== undefined || second[position] !== undefined
            );
            return hasPositions
                ? positions.every(position =>
                    first[position] === second[position])
                : first.start === second.start && first.end === second.end;
        };
        const diagnostic = this.diagnostics.find(entry =>
            entry.code === reference?.code &&
            entry.message === reference?.message &&
            sameSource(entry.source, reference?.source)
        );
        if (! diagnostic) {
            return false;
        }
        this.reveal(diagnostic);
        return true;
    }

    characterWidth() {
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        const style = getComputedStyle(this.input);
        context.font = `${style.fontStyle} ${style.fontWeight} ` +
            `${style.fontSize} ${style.fontFamily}`;
        return context.measureText("0").width;
    }

    suggest() {
        this.dismiss();
        const caret = this.input.selectionStart;
        const canSuggest = this.autocomplete && ! this.composing &&
            caret === this.input.selectionEnd;
        if (! canSuggest) {
            return;
        }
        const registry = this.options.helperRegistry ??
            (typeof BAStard !== "undefined" ? BAStard.helperRegistry : null);
        const grammar = BAStardCodeEditor.grammarContext(this.value, caret, registry);
        const resourceContext = BAStardCodeEditor.resourceContext(this.value, caret, registry);
        // A concrete resource slot takes precedence over a speculative
        // subject header (for example, "entrance" followed by an entrance ID).
        const grammarCandidates = () => (resourceContext && grammar?.subject && grammar.header
            ? [] : grammar?.keywords ?? []).map(keyword => ({
            label: keyword, insertText: keyword,
            replacementStart: grammar.replacementStart,
            replacementEnd: grammar.replacementEnd,
        }));
        if (resourceContext &&
            typeof this.options.getResourceCompletions === "function") {
            const editorContext = typeof this.options.getEditorContext ===
                "function"
                ? this.options.getEditorContext(this.input)
                : this.options.editorContext ?? null;
            const provided = this.options.getResourceCompletions({
                kind: resourceContext.kind,
                partial: resourceContext.partial,
                editorContext,
                details: resourceContext.details,
            }) ?? [];
            const partial = resourceContext.partial.toLocaleLowerCase();
            const seen = new Set();
            this.candidates = provided.filter(candidate => {
                const id = typeof candidate?.id === "string"
                    ? candidate.id.trim()
                    : "";
                const name = typeof candidate?.label === "string"
                    ? candidate.label
                    : "";
                const matches = ! partial ||
                    id.toLocaleLowerCase().startsWith(partial) ||
                    name.toLocaleLowerCase().startsWith(partial);
                const key = `${resourceContext.kind}\0${id}`;
                if (! id || ! matches || seen.has(key)) {
                    return false;
                }
                seen.add(key);
                return true;
            }).sort((first, second) => {
                const firstId = first.id.toLocaleLowerCase();
                const secondId = second.id.toLocaleLowerCase();
                const firstExact = firstId === partial;
                const secondExact = secondId === partial;
                if (firstExact !== secondExact) {
                    return Number(secondExact) - Number(firstExact);
                }
                return firstId.localeCompare(secondId);
            }).slice(0, 12).map(candidate => ({
                ...candidate,
                label: candidate.id,
                detail: candidate.label && candidate.label !== candidate.id
                    ? candidate.label
                    : "",
                insertText: BAStardCodeEditor.resourceInsertion(
                    candidate.id,
                    resourceContext.insertStyle
                ),
                replacementStart: resourceContext.replacementStart,
                replacementEnd: resourceContext.replacementEnd,
            }));
            this.candidates = [...grammarCandidates(), ...this.candidates];
            if (this.candidates.length) {
                this.openCandidates();
            }
            return;
        }
        const beforeCaret = this.value.slice(0, caret);
        const prefix = /[A-Za-z_][A-Za-z_0-9]*$/.exec(beforeCaret);
        const token = this.tokens.find(token =>
            token.start < caret && token.end >= caret);
        const excluded = ["string", "comment", "reference"]
            .includes(token?.kind);
        if (excluded) {
            return;
        }
        if (grammar) {
            this.candidates = grammarCandidates();
            if (this.candidates.length) this.openCandidates();
            return;
        }
        const phrases = [
            ...(registry?.descriptors.filter(entry => ! entry.patternOnly)
                .flatMap(entry => [entry.phrase,
                    ...entry.parameters.filter(parameter => parameter.clause)
                        .map(parameter => parameter.clause.join(" "))]) ?? []),
            ...(registry?.syntaxPhrases ?? []),
        ];
        let matchedPrefix = prefix?.[0] ?? "";
        let prefixStart = caret - matchedPrefix.length;
        for (const phrase of phrases) {
            for (let count = 1; count <= phrase.split(" ").length; ++count) {
                const pattern = new RegExp(
                    `(?:[A-Za-z_][A-Za-z_0-9]*\\s+){${count - 1}}` +
                    "[A-Za-z_][A-Za-z_0-9]*[ \t]*$"
                );
                const match = pattern.exec(beforeCaret);
                const candidatePrefix = match?.[0].toLowerCase()
                    .replace(/\s+/g, " ");
                const valid = candidatePrefix &&
                    phrase.toLowerCase().startsWith(candidatePrefix) &&
                    candidatePrefix.length > matchedPrefix.length;
                if (valid) {
                    matchedPrefix = candidatePrefix;
                    prefixStart = match.index;
                }
            }
        }
        if (! matchedPrefix) {
            return;
        }
        this.completionStart = prefixStart;
        const suffix = /^[A-Za-z_0-9]*/.exec(this.value.slice(caret))[0];
        this.completionEnd = caret + suffix.length;
        const keywords = this.options.keywords ?? BAStardCodeEditor.keywords;
        this.candidates = [...new Set([...keywords, ...phrases])]
            .filter(keyword => keyword.toLowerCase().startsWith(matchedPrefix.toLowerCase()) &&
                keyword.toLowerCase() !== matchedPrefix.toLowerCase() &&
                (keyword !== "scope" || registry?.canDeclareScope?.(this.value.slice(0, prefixStart))) &&
                (!["ending", "ending in"].includes(keyword) || /play\s+portrait\b[^\n]*$/i.test(this.value.slice(0, caret))))
            .sort((first, second) => {
                const firstIsPhrase = first.includes(" ");
                const secondIsPhrase = second.includes(" ");
                if (firstIsPhrase !== secondIsPhrase) {
                    return Number(firstIsPhrase) - Number(secondIsPhrase);
                }
                const firstIsExactPhrase = phrases.includes(first);
                const secondIsExactPhrase = phrases.includes(second);
                const isPhraseRoot = candidate => ! candidate.includes(" ") &&
                    phrases.some(phrase => phrase.startsWith(`${candidate} `));
                const firstIsRoot = isPhraseRoot(first);
                const secondIsRoot = isPhraseRoot(second);
                const firstIsGrammar = firstIsExactPhrase || firstIsRoot;
                const secondIsGrammar = secondIsExactPhrase || secondIsRoot;
                if (firstIsGrammar !== secondIsGrammar) {
                    return Number(secondIsGrammar) - Number(firstIsGrammar);
                }
                if (second.startsWith(first)) {
                    return -1;
                }
                if (first.startsWith(second)) {
                    return 1;
                }
                return first.localeCompare(second);
            }).slice(0, 8).map(keyword => ({
                label: keyword,
                insertText: keyword,
                replacementStart: this.completionStart,
                replacementEnd: this.completionEnd,
            }));
        if (! this.candidates.length) {
            return;
        }
        this.openCandidates();
    }

    openCandidates() {
        this.selectedCandidate = 0;
        this.popup.replaceChildren();
        this.candidates.forEach((candidate, index) => {
            const option = document.createElement("div");
            option.id = `${this.id}-candidate-${index}`;
            option.setAttribute("role", "option");
            const primary = document.createElement("span");
            primary.className = "bce-completion-primary";
            primary.textContent = candidate.label;
            option.appendChild(primary);
            if (candidate.detail || candidate.typeLabel) {
                const secondary = document.createElement("span");
                secondary.className = "bce-completion-secondary";
                secondary.textContent = [candidate.detail, candidate.typeLabel]
                    .filter(Boolean).join(" · ");
                option.appendChild(secondary);
            }
            option.addEventListener("mousedown", event => {
                event.preventDefault();
                this.selectedCandidate = index;
                this.acceptCompletion();
            });
            this.popup.appendChild(option);
        });
        this.popup.hidden = false;
        this.selectCandidate();
        this.positionPopup();
    }

    selectCandidate() {
        Array.from(this.popup.children).forEach((option, index) => {
            option.setAttribute("aria-selected",
                String(index === this.selectedCandidate));
        });
        const selected = this.popup.children[this.selectedCandidate];
        this.input.setAttribute("aria-activedescendant", selected.id);
        const bottom = selected.offsetTop + selected.offsetHeight;
        if (selected.offsetTop < this.popup.scrollTop) {
            this.popup.scrollTop = selected.offsetTop;
        } else if (bottom > this.popup.scrollTop + this.popup.clientHeight) {
            this.popup.scrollTop = bottom - this.popup.clientHeight;
        }
    }

    positionPopup() {
        const lines = this.value.slice(0, this.input.selectionStart).split("\n");
        const style = getComputedStyle(this.input);
        const lineHeight = parseFloat(style.lineHeight);
        const column = lines.at(-1).replace(/\t/g, "    ").length;
        const left = this.input.offsetLeft + parseFloat(style.paddingLeft) +
            column * this.characterWidth() - this.input.scrollLeft;
        const top = parseFloat(style.paddingTop) + lines.length * lineHeight -
            this.input.scrollTop;
        this.popup.style.left = `${Math.max(0, Math.min(left,
            this.viewport.clientWidth - this.popup.offsetWidth))}px`;
        this.popup.style.top = `${Math.max(0, Math.min(top,
            this.viewport.clientHeight - this.popup.offsetHeight))}px`;
    }

    dismiss() {
        this.candidates = [];
        this.popup.hidden = true;
        this.input.removeAttribute("aria-activedescendant");
    }

    replace(start, end, text) {
        this.input.focus();
        this.input.setSelectionRange(start, end);
        // We prefer the native edit operation to preserve browser undo history.
        const inserted = document.execCommand?.("insertText", false, text);
        if (! inserted) {
            this.input.setRangeText(text, start, end, "end");
            this.input.dispatchEvent(new Event("input", { bubbles: true }));
        }
        this.render();
    }

    acceptCompletion() {
        const candidate = this.candidates[this.selectedCandidate];
        if (! candidate) {
            return;
        }
        this.replace(
            candidate.replacementStart,
            candidate.replacementEnd,
            candidate.insertText
        );
        this.dismiss();
    }

    keydown(event) {
        if (event.isComposing || this.composing || event.keyCode === 229) {
            return;
        }
        if (event.key === "Escape") {
            this.dismiss();
            this.escapeTab = true;
            return;
        }
        if (event.key === "Tab" && this.escapeTab) {
            this.escapeTab = false;
            return;
        }
        this.escapeTab = false;
        if (event.ctrlKey || event.metaKey || event.altKey) {
            if (event.ctrlKey && event.code === "Space") {
                event.preventDefault();
                this.suggest();
            } else {
                this.dismiss();
            }
            return;
        }
        if (! this.popup.hidden) {
            if (["ArrowDown", "ArrowUp"].includes(event.key)) {
                event.preventDefault();
                const offset = event.key === "ArrowDown" ? 1 : -1;
                this.selectedCandidate = (this.selectedCandidate + offset +
                    this.candidates.length) % this.candidates.length;
                this.selectCandidate();
                return;
            }
            if (["Enter", "Tab"].includes(event.key) && ! event.shiftKey) {
                event.preventDefault();
                this.acceptCompletion();
                return;
            }
            if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                this.dismiss();
            }
        }
        if (event.key === "Tab" && ! this.input.readOnly) {
            event.preventDefault();
            const start = this.input.selectionStart;
            const end = this.input.selectionEnd;
            if (start === end && ! event.shiftKey) {
                this.replace(start, end, "    ");
            } else {
                const lineStart = this.value.lastIndexOf("\n", start - 1) + 1;
                const selected = this.value.slice(lineStart, end);
                const replacement = event.shiftKey
                    ? selected.replace(/^(?: {1,4}|\t)/gm, "")
                    : selected.replace(/^/gm, "    ");
                this.replace(lineStart, end, replacement);
                this.input.setSelectionRange(lineStart,
                    lineStart + replacement.length);
            }
            this.dismiss();
        }
    }

    destroy() {
        this.externalEditor?.destroy();
        this.listeners.forEach(remove => remove());
        this.resizeObserver?.disconnect();
        this.root.before(this.input);
        this.root.remove();
        this.input.className = this.originalClass;
        this.input.readOnly = this.originalReadOnly;
        for (const [name, value] of [
            ["wrap", this.originalWrap], ["style", this.originalStyle],
            ["aria-describedby", this.originalDescription],
        ]) {
            if (value === null) {
                this.input.removeAttribute(name);
            } else {
                this.input.setAttribute(name, value);
            }
        }
        for (const name of ["aria-controls", "aria-autocomplete",
            "aria-activedescendant"]) {
            this.input.removeAttribute(name);
        }
        BAStardCodeEditor.instances.delete(this.input);
        BAStardCodeEditor.activeEditors.delete(this);
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = BAStardCodeEditor;
}
