"use strict";

/**
 * BAStard dependency-free scripting core with resumable invocations.
 * The compiler emits immutable instruction objects. No JavaScript evaluation
 * or unrestricted access to host objects is exposed to scripts.
 */
const BAStard = (() => {
    const VERSION = 35;
    const STATE_VERSION = 1;
    const MAX_SOURCE_LENGTH = 1_000_000;
    const MAX_TOKENS = 100_000;
    const MAX_DEPTH = 128;
    const MAX_PARAMETERS = 64;
    const TIME_UNITS = Object.freeze({
        millisecond: 1, milliseconds: 1,
        second: 1000, seconds: 1000,
        minute: 60000, minutes: 60000,
        hour: 3600000, hours: 3600000,
    });
    const TIME_UNIT_NAMES = Object.freeze(Object.keys(TIME_UNITS));
    const SCOPES = new Set(["world", "region", "map", "event", "battle", "visit"]);
    const CONTEXTUAL_REFERENCES = new Set(["entity", "actor", "target"]);
    // Engine facts/cleanup are required for these entry points. Custom names,
    // including collision, wallImpact, sequence and explode, remain dispatchable.
    const engineOnlyEntityEvents = Object.freeze([
        "mapLoad", "mapUnload", "savePlan", "movePlan", "movementAllowance",
        "touch", "enter", "act", "turn", "beforeMove", "afterMove", "movementBlocked",
        "destinationReached", "pathUnavailable", "sightEnter", "sightChange", "sightLeave", "hear",
        "remove", "defeat", "childEnded", "battlePlan", "battleStart", "battleEnd",
        "beforeAttack", "afterAttack", "beforeDamage", "afterDamage", "persuade",
        "canUse", "use", "afterUse", "equip", "unequip", "apply", "expire", "timeTick",
        "onApply", "onStackChange", "onExpire", "onRemove", "turnStart", "turnEnd",
        "roundStart", "roundEnd", "beforeAction", "afterAction", "actionResolved", "memberDeath",
    ]);
    // Intentional read-only host facts. Keep this contract aligned with
    // BAStardEventBridge (#facts, lifecycle, inventory, sight, hearing, cues),
    // BAStardBattleAdapter responses, and MapEntityBuilder movement metadata.
    // A recognized fact never falls back to an authored variable.
    const hostFacts = Object.freeze({
        context: Object.freeze(["name", "x", "y", "direction", "baseMovementAllowance"]),
        event: Object.freeze([
            "name", "actor", "entity", "target", "targetEntity", "kind",
            "source", "trigger", "mapId", "regionId", "requester", "requesterName",
            "x", "y", "fromX", "fromY", "toX", "toY", "direction",
            "child", "childId", "lifecycleReason", "visitId", "restored",
            "actorId", "attemptedX", "attemptedY", "obstruction", "stepConsumed", "knowledgeChanged",
            "itemId", "equipmentId", "equipmentType", "hand", "context", "actionType", "deceased",
            "successful", "damage", "outcome", "utterances",
            "moveId", "initialTarget", "committed", "powerPointsSpent",
            "requestedAmount", "calculatedDamage", "actualHpLost", "actualHpGained",
            "targetWasDefeated", "executionError", "cancelled",
            "hitChance", "accuracyChecked", "attackConnected", "hitResult", "criticalHit",
            "owner", "attacker", "statusId", "stacks", "exchangeId", "eventId", "parentEventId", "preventedDamage", "logicalTick", "cause",
            "visibility", "previousVisibility", "sightClassification",
            "previousSightClassification", "distance", "targetX", "targetY",
            "lightLevel", "inFieldOfView", "lineOfSight",
            "sound", "soundRecognized", "soundRecognition", "soundTags",
            "soundEventId", "sourceX", "sourceY", "sourceEntity", "amplitude",
            "perceivedAmplitude", "arrivalDirection", "relativeDirection",
            "pathDistance", "reflectionCount", "propagationMode",
            "overlayId", "startMs", "mediaTimeMs", "cueLatenessMs",
        ]),
    });
    const LEVELS = new Set(["debug", "info", "warn", "error", "log"]);
    const FORBIDDEN_NAMES = new Set([
        "__proto__", "prototype", "constructor",
    ]);
    const KEYWORDS = new Set([
        ...SCOPES, ...LEVELS,
        "scope", "function", "set", "to", "temporary", "clear", "increment",
        "decrement", "by", "if", "then", "else", "end", "loop", "times",
        "break", "continue", "return", "call", "into", "print", "true",
        "false", "not", "and", "or", "is", "less", "than", "greater",
        "at", "most", "least", "mod", "exists", "ending", "in", "wait",
        // We reserve deferred commands so they cannot become missing variables.
        "while", "for", "each", "in", "do", "dialog", "input", "prompt",
        "menu", "text", "portrait", "description", "close",
        "option", "cancel", "wait", "send", "give", "take", "buy", "sell",
        "say",
        "trade", "with", "selling", "buying", "percent", "using",
        "prices", "from", "transfer",
        "teleport", "emit", "repeating", "battle", "go", "public", "undefined", "self", "local",
        "roll", "between", "decimal", "places",
        "quest",
    ]);
    const compiledPrograms = new WeakSet();
    const references = new WeakMap();
    const hasOwn = (value, name) => Object.hasOwn(value, name);
    const word = token => token?.kind === "word"
        ? token.value.toLowerCase()
        : null;
    const isName = token => token?.kind === "word" &&
        ! CONTEXTUAL_REFERENCES.has(word(token)) &&
        ! KEYWORDS.has(word(token)) &&
        ! FORBIDDEN_NAMES.has(token.value);

    class ScriptError extends Error {
        constructor(code, message, source = null) {
            const location = source
                ? ` (${source.name}:${source.line}:${source.column})`
                : "";
            super(message + location);
            this.name = "BAStardError";
            this.code = code;
            this.source = source;
            this.frames = [];
        }
    }

    function fail(code, message, source) {
        throw new ScriptError(code, message, source);
    }

    class Source {
        constructor(text, name) {
            if (typeof text !== "string") {
                fail("SOURCE_TYPE", "Script source must be a string.");
            }
            this.text = text;
            this.name = name;
            this.lines = [0];
            if (text.length > MAX_SOURCE_LENGTH) {
                fail("SOURCE_LIMIT", "Script source is too large.", this.span(0, 0));
            }
            for (let i = 0; i < text.length; ++i) {
                if (text[i] === "\n") {
                    this.lines.push(i + 1);
                } else if (text[i] === "\r" && text[i + 1] !== "\n") {
                    this.lines.push(i + 1);
                }
            }
        }

        position(offset) {
            let low = 0;
            let high = this.lines.length;
            while (low + 1 < high) {
                const middle = Math.floor((low + high) / 2);
                if (this.lines[middle] <= offset) {
                    low = middle;
                } else {
                    high = middle;
                }
            }
            return { line: low + 1, column: offset - this.lines[low] + 1 };
        }

        span(start, end = start + 1) {
            const beginning = this.position(start);
            const ending = this.position(end);
            return {
                name: this.name, start, end,
                line: beginning.line, column: beginning.column,
                endLine: ending.line, endColumn: ending.column,
            };
        }
    }

    class Lexer {
        constructor(source) {
            this.source = source;
            this.text = source.text;
            this.index = 0;
            this.tokenCount = 0;
            this.depth = 0;
        }

        token(kind, value, start, extras = {}) {
            if (++this.tokenCount > MAX_TOKENS) {
                fail("TOKEN_LIMIT", "Too many tokens.", this.source.span(start));
            }
            return {
                kind, value, source: this.source.span(start, this.index),
                ...extras,
            };
        }

        scan(interpolation = false) {
            if (++this.depth > MAX_DEPTH) {
                fail("NESTING_LIMIT", "Strings are nested too deeply.",
                    this.source.span(this.index));
            }
            const tokens = [];
            try {
                while (this.index < this.text.length) {
                    const start = this.index;
                    const character = this.text[start];
                    if (interpolation && this.text.startsWith("}}", start)) {
                        tokens.push(this.token("eof", "", start));
                        this.index += 2;
                        return tokens;
                    }
                    if (/\s/.test(character)) {
                        ++this.index;
                        continue;
                    }
                    if (this.text.startsWith("###", start)) {
                        const end = this.text.indexOf("###", start + 3);
                        if (end === -1) {
                            fail("UNTERMINATED_COMMENT", "Unclosed block comment.",
                                this.source.span(start));
                        }
                        this.index = end + 3;
                        continue;
                    }
                    if (character === "#") {
                        while (this.index < this.text.length &&
                            ! /[\r\n]/.test(this.text[this.index])) {
                            ++this.index;
                        }
                        continue;
                    }
                    if (character === '"') {
                        tokens.push(this.string());
                        continue;
                    }
                    if (/[0-9]/.test(character)) {
                        const match = this.text.slice(start).match(
                            /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/
                        )[0];
                        this.index += match.length;
                        const number = Number(match);
                        if (! Number.isFinite(number)) {
                            fail("NUMBER_RANGE", "Number must be finite.",
                                this.source.span(start, this.index));
                        }
                        tokens.push(this.token("number", number, start));
                        continue;
                    }
                    const isReference = character === "@";
                    if (isReference || /[A-Za-z_]/.test(character)) {
                        const identifierStart = start + Number(isReference);
                        const pattern = isReference
                            ? /^[A-Za-z_][A-Za-z0-9_-]*/
                            : /^[A-Za-z_][A-Za-z0-9_]*/;
                        const match = this.text.slice(identifierStart).match(
                            pattern
                        );
                        if (! match) {
                            fail("REFERENCE_NAME", "Expected an ID after @.",
                                this.source.span(start));
                        }
                        this.index = identifierStart + match[0].length;
                        tokens.push(this.token(
                            isReference ? "reference" : "word", match[0], start
                        ));
                        continue;
                    }
                    const operator = this.text.slice(start).match(
                        /^(?:>>>|\*\*|\/\/|<<|>>|[+\-*/&|^~=,%])/
                    );
                    if (operator) {
                        this.index += operator[0].length;
                        tokens.push(this.token("operator", operator[0], start));
                        continue;
                    }
                    fail("UNEXPECTED_CHARACTER",
                        `Unexpected character ${JSON.stringify(character)}.`,
                        this.source.span(start));
                }
                if (interpolation) {
                    fail("UNTERMINATED_INTERPOLATION", "Expected }}.",
                        this.source.span(this.index, this.index));
                }
                tokens.push(this.token("eof", "", this.index));
                return tokens;
            } finally {
                --this.depth;
            }
        }

        string() {
            const start = this.index;
            const triple = this.text.startsWith('"""', start);
            const delimiter = triple ? '"""' : '"';
            this.index += delimiter.length;
            const parts = [];
            let literal = "";
            const flush = () => {
                parts.push(literal);
                literal = "";
            };
            while (this.index < this.text.length) {
                if (this.text.startsWith(delimiter, this.index)) {
                    this.index += delimiter.length;
                    flush();
                    if (triple) {
                        this.dedent(parts);
                    }
                    return this.token("string", null, start, { parts });
                }
                if (this.text.startsWith("{{", this.index)) {
                    flush();
                    this.index += 2;
                    parts.push({ tokens: this.scan(true) });
                    continue;
                }
                const character = this.text[this.index++];
                if (character === "\\") {
                    if (this.text.startsWith("{{", this.index)) {
                        literal += "{{";
                        this.index += 2;
                        continue;
                    }
                    const escape = this.text[this.index++];
                    const escapes = {
                        '"': '"', "\\": "\\", n: "\n", r: "\r", t: "\t",
                    };
                    if (! hasOwn(escapes, escape)) {
                        fail("INVALID_ESCAPE", "Unknown string escape.",
                            this.source.span(this.index - 2, this.index));
                    }
                    literal += escapes[escape];
                    continue;
                }
                if (! triple && /[\r\n]/.test(character)) {
                    fail("STRING_NEWLINE", "Use triple quotes for multiline text.",
                        this.source.span(this.index - 1));
                }
                if (triple && character === "\r") {
                    if (this.text[this.index] === "\n") {
                        ++this.index;
                    }
                    literal += "\n";
                } else {
                    literal += character;
                }
            }
            fail("UNTERMINATED_STRING", "Unclosed string.",
                this.source.span(start, this.index));
        }

        dedent(parts) {
            // We dedent literal source text before inserting runtime values.
            const template = parts.map(part =>
                typeof part === "string" ? part : "X"
            ).join("");
            const openingNewline = template.startsWith("\n");
            const trailingLine = /\n[ \t]*$/.exec(template);
            const contentStart = openingNewline ? 1 : 0;
            const contentEnd = trailingLine ? trailingLine.index : template.length;
            const lines = template.slice(contentStart, contentEnd).split("\n");
            const indents = lines.filter(line => line.trim()).map(line =>
                /^[ \t]*/.exec(line)[0].length
            );
            const indentation = indents.length
                ? indents.reduce((minimum, value) => Math.min(minimum, value))
                : 0;
            let offset = 0;
            let lineStart = true;
            let removed = 0;
            for (let i = 0; i < parts.length; ++i) {
                if (typeof parts[i] !== "string") {
                    ++offset;
                    lineStart = false;
                    continue;
                }
                let output = "";
                for (let characterIndex = 0; characterIndex < parts[i].length;
                    ++characterIndex) {
                    const character = parts[i][characterIndex];
                    const position = offset++;
                    if (position < contentStart || position >= contentEnd) {
                        continue;
                    }
                    const strip = lineStart && /[ \t]/.test(character) &&
                        removed < indentation;
                    if (strip) {
                        ++removed;
                        continue;
                    }
                    output += character;
                    if (character === "\n") {
                        lineStart = true;
                        removed = 0;
                    } else {
                        lineStart = false;
                    }
                }
                parts[i] = output;
            }
        }
    }

    function tokenize(text, sourceName = "script") {
        return new Lexer(new Source(text, sourceName)).scan();
    }

    const PRECEDENCE = new Map([
        ["or", 10], ["and", 20], ["is", 40], ["|", 50], ["^", 60],
        ["&", 70], ["<<", 80], [">>", 80], [">>>", 80],
        ["+", 90], ["-", 90], ["*", 100], ["/", 100],
        ["//", 100], ["mod", 100], ["**", 120],
    ]);
    const INVENTORY_CATEGORIES = Object.freeze({
        item: "items", items: "items",
        weapon: "weapons", weapons: "weapons",
        armor: "armor",
        ring: "rings", rings: "rings",
        bitcoin: "bitcoins", bitcoins: "bitcoins",
    });
    const EQUIPMENT_CATEGORIES = new Set(["weapons", "armor", "rings"]);
    const PURE_EVENT_CONTEXTS = new Set(["movePlan", "movementAllowance", "battlePlan", "canUse"]);
    const PLANNING_EVENT_CONTEXTS = new Set(["movePlan", "movementAllowance", "battlePlan"]);
    const LOCAL_PLANNING_CONTEXTS = new Set(["canUse", "movePlan", "movementAllowance"]);
    const SYNCHRONOUS_EVENT_CONTEXTS = new Set([
        "act", "beforeMove", "afterMove",
        "movementBlocked", "destinationReached", "pathUnavailable",
    ]);
    const syntaxPhrases = Object.freeze([
        "quest", "begin quest", "complete quest", "fail quest",
        "set quest", "increment quest", "decrement quest",
        "quantity of", "name of", "price of", "in inventory of",
        "give", "take", "buy", "sell", "trade with", "selling at",
        "buying at", "using prices from", "to", "from", "for", "has",
        "has a", "has an",
        "equipped", "equipped by", "on left hand", "on right hand",
        "attack", "use", "on", "teleport to", "at entrance",
        "facing", "emit sound", "emit repeating sound", "emit sound from",
        "emit sound from cell", "stop repeating sound", "stop sound",
        "party leader", "party member", "party count", "variable",
        "base core stat", "effective core stat", "progression stat",
        "base trait", "effective trait", "party effective core stat endurance",
        "roll into", "roll between", "with 2 decimal places into",
        "adjust",
        ...["base", "effective"].flatMap(qualifier => [
            ...["hp", "maxHp", "defense", "strength", "persuasion",
                "endurance", "speed", "luck"].map(stat =>
                `${qualifier} core stat ${stat}`),
            ...["sightRange", "sightSensitivity", "fieldOfView", "hearingRange",
                "hearingSensitivity", "persuasionAttempts", "canAttack",
                "canPersuade", "canRun", "canUse", "canEquip", "isFlying"]
                .map(trait => `${qualifier} trait ${trait}`),
        ]),
        ...["level", "experience", "totalExperience"].map(stat =>
            `progression stat ${stat}`),
    ]);
    const completionKinds = Object.freeze(["statusEffectDefinition",
        "soundEffect", "music", "sprite", "portrait", "texture",
        "entityDefinition", "partyMemberDefinition", "moveDefinition", "item", "weapon",
        "armor", "ring", "region", "map", "entrance", "entityReference", "entityEvent", "waypoint", "route",
        "quest", "questProperty",
    ]);

    // Grammar nodes describe the tail after a helper's phrase. Distinct initial
    // keywords take priority over a single argument fallback, without backtracking.
    function grammarFirst(nodes) {
        const result = [];
        for (const node of nodes) {
            if (typeof node === "string") return [...result, node];
            if (node.parameter || node.duration) return [...result, null];
            if (node.choice) return [...result,
                ...node.choice.flatMap(grammarFirst)];
            if (node.optional) result.push(...grammarFirst(node.optional));
            if (node.modifiers) result.push(...node.modifiers.map(item => item.keyword));
        }
        return result;
    }

    function helperGrammar(entry, parameters) {
        const names = new Map(parameters.map(parameter => [parameter.name, parameter]));
        if (names.size !== parameters.length) {
            fail("HELPER_REGISTRY", "Helper parameter names must be unique.");
        }
        const subject = entry.subject ?? null;
        if (subject && (! names.has(subject.parameter) || entry.kind !== "query" ||
            ! Array.isArray(subject.connector))) {
            fail("HELPER_REGISTRY", "Invalid helper subject.");
        }
        const raw = entry.grammar ?? parameters.filter(parameter =>
            parameter.name !== subject?.parameter).map(parameter =>
            parameter.clause ? { optional: [...parameter.clause,
                { [parameter.duration ? "duration" : "parameter"]: parameter.name }] }
                : { [parameter.duration ? "duration" : "parameter"]: parameter.name });
        let count = 0;
        const keyword = value => typeof value === "string" &&
            /^[a-z_][a-z_0-9]*$/.test(value) &&
            ! ["then", "else", "end", "into"].includes(value);
        const normalize = (nodes, depth = 0) => {
            if (! Array.isArray(nodes) || depth > 16 || (count += nodes.length) > 256) {
                fail("HELPER_REGISTRY", "Invalid or excessive helper grammar.");
            }
            const normalized = nodes.map(node => {
                if (typeof node === "string" && keyword(node)) return node;
                if (! node || typeof node !== "object" || Object.keys(node).length !== 1) {
                    fail("HELPER_REGISTRY", "Invalid helper grammar node.");
                }
                if (node.parameter && names.has(node.parameter) &&
                    node.parameter !== subject?.parameter) {
                    return Object.freeze({ parameter: node.parameter });
                }
                if (node.duration && names.get(node.duration)?.duration === true &&
                    node.duration !== subject?.parameter) {
                    return Object.freeze({ duration: node.duration });
                }
                if (node.bind && Object.keys(node.bind).length === 2 &&
                    names.has(node.bind.parameter) && node.bind.parameter !== subject?.parameter &&
                    ["string", "number", "boolean"].includes(typeof node.bind.value) &&
                    (typeof node.bind.value !== "number" || Number.isFinite(node.bind.value))) {
                    return Object.freeze({ bind: Object.freeze({ ...node.bind }) });
                }
                if (node.optional) {
                    const optional = normalize(node.optional, depth + 1);
                    if (typeof optional[0] !== "string") {
                        fail("HELPER_REGISTRY", "Optional clauses must start with a keyword.");
                    }
                    return Object.freeze({ optional });
                }
                if (Array.isArray(node.choice) && node.choice.length > 1) {
                    const choice = node.choice.map(branch => normalize(branch, depth + 1));
                    const keywords = choice.filter(branch => typeof branch[0] === "string")
                        .map(branch => branch[0]);
                    const argumentsOnly = choice.filter(branch =>
                        branch[0]?.parameter || branch[0]?.duration);
                    if (keywords.length + argumentsOnly.length !== choice.length ||
                        argumentsOnly.length > 1 || new Set(keywords).size !== keywords.length) {
                        fail("HELPER_REGISTRY", "Grammar choices need distinct initial keywords and at most one argument fallback.");
                    }
                    return Object.freeze({ choice: Object.freeze(choice) });
                }
                if (Array.isArray(node.modifiers) && node.modifiers.length) {
                    const modifiers = node.modifiers.map(item => {
                        if (! item || ! keyword(item.keyword) ||
                            names.get(item.parameter)?.type !== "boolean" ||
                            names.get(item.parameter)?.default !== false) {
                            fail("HELPER_REGISTRY", "Modifiers need boolean parameters defaulting to false.");
                        }
                        return Object.freeze({ keyword: item.keyword, parameter: item.parameter });
                    });
                    if (new Set(modifiers.map(item => item.keyword)).size !== modifiers.length) {
                        fail("HELPER_REGISTRY", "Duplicate grammar modifiers.");
                    }
                    return Object.freeze({ modifiers: Object.freeze(modifiers) });
                }
                fail("HELPER_REGISTRY", "Unknown helper grammar node or parameter.");
            });
            for (let index = 0; index < normalized.length; ++index) {
                const node = normalized[index];
                if (! node.optional && ! node.modifiers) continue;
                const first = grammarFirst([node]);
                if (grammarFirst(normalized.slice(index + 1)).some(term => first.includes(term))) {
                    fail("HELPER_REGISTRY", "Ambiguous optional clause or modifier keyword.");
                }
            }
            return Object.freeze(normalized);
        };
        if (subject?.connector.some(term => ! keyword(term))) {
            fail("HELPER_REGISTRY", "Invalid subject connector.");
        }
        const grammar = normalize(raw);
        // Each possible branch must bind a parameter exactly once, or supply
        // its declared default. This catches omissions without changing arity.
        const bindings = (nodes, paths = [new Set(subject ? [subject.parameter] : [])]) => {
            for (const node of nodes) {
                if (typeof node === "string") continue;
                if (node.optional) {
                    paths = [...paths, ...bindings(node.optional, paths.map(path => new Set(path)))];
                } else if (node.choice) {
                    paths = node.choice.flatMap(branch => bindings(branch,
                        paths.map(path => new Set(path))));
                } else {
                    for (const name of node.modifiers?.map(item => item.parameter) ??
                        [node.bind?.parameter ?? node.parameter ?? node.duration]) {
                        for (const path of paths) {
                            if (path.has(name)) fail("HELPER_REGISTRY", "Grammar binds a parameter twice.");
                            path.add(name);
                        }
                    }
                }
                if (paths.length > 1024) fail("HELPER_REGISTRY", "Too many grammar branches.");
            }
            return paths;
        };
        if (bindings(grammar).some(path => parameters.some(parameter =>
            ! path.has(parameter.name) && ! hasOwn(parameter, "default")))) {
            fail("HELPER_REGISTRY", "Every grammar branch must bind required parameters.");
        }
        return { grammar, subject: subject ? Object.freeze({
            parameter: subject.parameter, connector: Object.freeze([...subject.connector]),
        }) : null };
    }

    class GrammarCompletion {
        constructor(keywords, parameters) {
            this.keywords = keywords;
            this.parameters = parameters;
        }
    }

    /** Descriptors drive parsing, completion and native dispatch together. */
    class HelperRegistry {
        #implementations;

        constructor(entries = [], version = "1") {
            if (! Array.isArray(entries)) {
                fail("HELPER_REGISTRY", "Helper entries must be an array.");
            }
            const types = new Set(["integer", "number", "string", "boolean",
                "entity", "entityOrFalse", "stringOrFalse", "numberOrFalse",
                "member", "memberOrFalse", "actionOrFalse", "scalarOrFalse"]);
            const knownCompletionKinds = new Set(completionKinds);
            const identifiers = new Set();
            const phrases = new Set();
            this.#implementations = new Map();
            this.descriptors = Object.freeze(entries.map(entry => {
                if (! entry || typeof entry.phrase !== "string") {
                    fail("HELPER_REGISTRY", "A helper needs a phrase.");
                }
                const parameters = entry.parameters ?? [];
                const contexts = entry.contexts ?? ["*"];
                const completionRules = entry.completionRules ?? [];
                const badMetadata = ! Array.isArray(parameters) ||
                    parameters.length > MAX_PARAMETERS ||
                    ! Array.isArray(contexts) || contexts.length === 0 ||
                    contexts.some(context => typeof context !== "string") ||
                    ! types.has(entry.returns ?? "boolean") ||
                    ! Array.isArray(completionRules) ||
                    completionRules.some(rule => ! rule ||
                        typeof rule.phrase !== "string" ||
                        ! /^[a-z][a-z0-9 ]*$/.test(rule.phrase) ||
                        typeof rule.parameter !== "string" ||
                        ! knownCompletionKinds.has(rule.completionKind)) ||
                    entry.suspends !== undefined &&
                        (typeof entry.suspends !== "boolean" ||
                            entry.suspends && entry.kind !== "command") ||
                    entry.statementOnly !== undefined &&
                        (typeof entry.statementOnly !== "boolean" ||
                            entry.statementOnly && entry.kind !== "command") ||
                    parameters.some(parameter => ! parameter ||
                        typeof parameter.name !== "string" ||
                        ! types.has(parameter.type) ||
                        (parameter.duration !== undefined &&
                            (parameter.duration !== true ||
                                ! ["integer", "number"].includes(parameter.type))) ||
                        parameter.completionKind !== undefined &&
                            ! knownCompletionKinds.has(
                                parameter.completionKind
                            ) ||
                        [parameter.minimum, parameter.maximum].some(limit =>
                            limit !== undefined && ! Number.isFinite(limit)
                        ) || parameter.minimum > parameter.maximum);
                if (badMetadata) {
                    fail("HELPER_REGISTRY", "Invalid helper metadata.");
                }
                if (completionRules.some(rule => ! parameters.some(
                    parameter => parameter.name === rule.parameter
                ))) {
                    fail("HELPER_REGISTRY",
                        "Completion rule references an unknown parameter.");
                }
                let optionalSeen = false;
                for (const parameter of parameters) {
                    if (parameter.clause) {
                        const validClause = Array.isArray(parameter.clause) &&
                            parameter.clause.length > 0 &&
                            parameter.clause.every(term =>
                                typeof term === "string" &&
                                /^[a-z_][a-z_0-9]*$/.test(term) &&
                                ! ["then", "end", "into"].includes(term)
                            ) && hasOwn(parameter, "default");
                        if (! validClause) {
                            fail("HELPER_REGISTRY", "Invalid optional clause.");
                        }
                        optionalSeen = true;
                    } else if (optionalSeen) {
                        fail("HELPER_REGISTRY", "Optional clauses must come last.");
                    }
                }
                const phrase = entry.phrase.toLowerCase().trim();
                const words = phrase.split(/\s+/);
                const invalid = typeof entry.id !== "string" ||
                    ! /^[A-Za-z_][A-Za-z_0-9]*$/.test(entry.id) ||
                    identifiers.has(entry.id) || phrases.has(`${!!entry.subject}:${words.join(" ")}`) ||
                    words.some((term, index) =>
                        ! /^[a-z_][a-z_0-9]*$/.test(term) ||
                        ["then", "to", "into"].includes(term) ||
                        term === "end" &&
                            (entry.kind !== "command" || index !== 0)) ||
                    ! ["query", "command"].includes(entry.kind) ||
                    entry.patternOnly !== undefined &&
                        typeof entry.patternOnly !== "boolean" ||
                    entry.kind === "command" && KEYWORDS.has(words[0]) &&
                        ! ["set", "clear", "wait", "give", "take", "buy",
                            "sell", "trade", "teleport", "emit", "end", "say", "adjust",
                            "cancel", "increment", "decrement", "begin",
                            "complete", "fail"]
                            .includes(words[0]) ||
                    typeof entry.invoke !== "function";
                if (invalid) {
                    fail("HELPER_REGISTRY", "Invalid or duplicate helper.");
                }
                identifiers.add(entry.id);
                phrases.add(`${!!entry.subject}:${words.join(" ")}`);
                this.#implementations.set(entry.id, entry.invoke);
                const grammar = helperGrammar(entry, parameters);
                return Object.freeze({
                    id: entry.id, phrase: words.join(" "),
                    version: String(entry.version ?? "1"),
                    words: Object.freeze(words), kind: entry.kind,
                    ...grammar,
                    statementOnly: entry.statementOnly ?? false,
                    parameters: Object.freeze((entry.parameters ?? []).map(
                        parameter => Object.freeze({ ...parameter,
                            ...(parameter.clause ? { clause:
                                Object.freeze([...parameter.clause]) } : {}),
                        })
                    )),
                    returns: entry.returns ?? "boolean",
                    patternOnly: entry.patternOnly ?? false,
                    suspends: entry.suspends ?? false,
                    contexts: Object.freeze([...(entry.contexts ?? ["*"])]),
                    capability: entry.capability ?? null,
                    documentation: entry.documentation ?? "",
                    completionRules: Object.freeze(completionRules.map(rule =>
                        Object.freeze({
                            phrase: rule.phrase.trim().toLowerCase()
                                .replace(/\s+/g, " "),
                            parameter: rule.parameter,
                            completionKind: rule.completionKind,
                        })
                    )),
                });
            }).sort((first, second) => first.id.localeCompare(second.id)));
            this.completionRules = Object.freeze(this.descriptors.flatMap(
                descriptor => descriptor.completionRules.map(rule =>
                    Object.freeze({ ...rule, helperId: descriptor.id })
                )
            ).sort((first, second) =>
                second.phrase.length - first.phrase.length
            ));
            this.identity = JSON.stringify([String(version), this.descriptors]);
            this.syntaxPhrases = syntaxPhrases;
            Object.freeze(this);
        }

        match(tokens, index, kind = null) {
            return this.descriptors.filter(descriptor =>
                ! descriptor.patternOnly &&
                ! descriptor.subject &&
                (! kind || descriptor.kind === kind) &&
                descriptor.words.every((term, offset) =>
                    word(tokens[index + offset]) === term
                )
            ).sort((first, second) =>
                second.words.length - first.words.length
            )[0] ?? null;
        }

        matchSubject(tokens, index) {
            return this.descriptors.filter(descriptor => descriptor.subject &&
                ! descriptor.patternOnly).map(descriptor => {
                const connector = descriptor.subject.connector;
                const offset = connector.every((term, position) =>
                    word(tokens[index + position]) === term) ? connector.length : 0;
                return { descriptor, offset };
            }).filter(({ descriptor, offset }) => descriptor.words.every((term, position) =>
                word(tokens[index + offset + position]) === term))
                .sort((a, b) => b.descriptor.words.length - a.descriptor.words.length)[0] ?? null;
        }

        canDeclareScope(source) {
            try {
                const tokens = tokenize(source, "completion");
                const { signatures, declarations } = functionDeclarations(tokens, this);
                const parser = new Parser(tokens, signatures, { parameters: [], instructions: [] }, this);
                if (!parser.at("function")) {
                    parser.block();
                    return parser.routine.instructions.length === 0;
                }
                while (parser.peek().kind !== "eof") {
                    parser.expect("function");
                    const name = parser.name();
                    const parameters = declarations.get(name);
                    for (const ignored of parameters) parser.name();
                    parser.routine = { name: name.value, parameters, instructions: [] };
                    parser.block(new Set(["end"]));
                    if (parser.peek().kind === "eof") return parser.routine.instructions.length === 0;
                    parser.expect("end");
                }
            } catch (error) {
                if (!(error instanceof ScriptError)) throw error;
            }
            return false;
        }

        // Uses the parser's own grammar walker and expression parser. The
        // editor passes complete tokens before the partial word at the caret.
        continuation(source) {
            let tokens;
            try { tokens = tokenize(source, "completion"); }
            catch (error) {
                if (error instanceof ScriptError) return null;
                throw error;
            }
            let best = null;
            const boundaries = new Map();
            const commandBoundary = start => {
                if (start === 0 || ["then", "else"].includes(word(tokens[start - 1]))) return true;
                if (word(tokens[start - 1]) === "return") return false;
                if (boundaries.has(start)) return boundaries.get(start);
                let valid = false;
                try {
                    const { signatures, declarations } = functionDeclarations(tokens, this);
                    const prefix = new Parser([...tokens.slice(0, start),
                        { ...tokens[start], kind: "eof", value: "" }], signatures,
                        { instructions: [] }, this);
                    if (prefix.at("function")) {
                        while (prefix.peek().kind !== "eof") {
                            prefix.expect("function");
                            const name = prefix.name();
                            const parameters = declarations.get(name);
                            for (const ignored of parameters) prefix.name();
                            prefix.routine = { name: name.value, parameters, instructions: [] };
                            prefix.block(new Set(["end"]));
                            prefix.expect("end");
                        }
                    } else prefix.block(new Set());
                    valid = true;
                } catch (error) {
                    if (! (error instanceof ScriptError)) throw error;
                    // A complete statement inside a still-open function/if/loop
                    // is a valid boundary even though the surrounding block ends later.
                    valid = error.code === "EXPECTED_TOKEN" &&
                        error.source?.start === tokens[start].source.start &&
                        error.message.startsWith("Expected 'end'.");
                }
                boundaries.set(start, valid);
                return valid;
            };
            for (let start = tokens.length - 2; start >= 0; --start) {
                if (word(tokens[start]) !== "scope" || !commandBoundary(start)) continue;
                const tail = tokens.slice(start + 1, -1);
                let keywords = null;
                if (tail.length === 1 && isName(tail[0])) keywords = ["to"];
                if (tail.length === 2 && isName(tail[0]) && word(tail[1]) === "to")
                    keywords = ["world", "region", "map", "map visit", "event", "battle"];
                if (tail.length === 3 && word(tail[1]) === "to" && word(tail[2]) === "map") keywords = ["visit"];
                if (keywords) return { start, keywords, parameters: [], complete: false, header: false, subject: false };
            }
            for (let start = Math.max(0, tokens.length - 512); start < tokens.length - 1; ++start) {
                for (const descriptor of this.descriptors) {
                    if (descriptor.patternOnly) continue;
                    if (! descriptor.subject && word(tokens[start]) !== descriptor.words[0]) continue;
                    const parser = new Parser(tokens, new Map(), null, this);
                    parser.index = start;
                    parser.completingGrammar = true;
                    parser.matchedGrammarWords = 0;
                    const args = new Map();
                    try {
                        if (descriptor.subject) {
                            args.set(descriptor.subject.parameter, parser.expression(0, true));
                        }
                        const header = descriptor.subject
                            ? [...(descriptor.subject.connector.length ? [{ optional: descriptor.subject.connector }] : []), ...descriptor.words]
                            : descriptor.words;
                        const pending = [];
                        parser.grammarHeader = true;
                        parser.grammarNodes(header, descriptor, args, pending);
                        parser.grammarHeader = false;
                        parser.grammarNodes(descriptor.grammar, descriptor, args, pending);
                        if (descriptor.kind === "command" && !descriptor.statementOnly && descriptor.id !== "playPortrait") {
                            const overlay = ["playViewportOverlay", "playViewportOverlayCue"].includes(descriptor.id);
                            if (parser.accept("into")) {
                                if (parser.peek().kind === "eof") throw new GrammarCompletion([], [{ name: "result", type: "variable" }]);
                                parser.destination();
                            } else if (parser.peek().kind === "eof") pending.push("into");
                            if (overlay) {
                                if (parser.accept("and")) {
                                    if (parser.peek().kind === "eof") throw new GrammarCompletion(["wait"], []);
                                    parser.expect("wait");
                                } else if (parser.peek().kind === "eof") pending.push("and");
                            }
                        }
                        if (pending.length && parser.peek().kind === "eof") {
                            throw new GrammarCompletion([...new Set(pending)], []);
                        }
                        if (parser.peek().kind !== "eof") continue;
                    } catch (error) {
                        if (! (error instanceof GrammarCompletion)) {
                            if (error instanceof ScriptError) continue;
                            throw error;
                        }
                        if (descriptor.kind === "command" && ! commandBoundary(start)) continue;
                        // A complete short header's argument wins over an
                        // unfinished longer phrase at the same source boundary.
                        if ((parser.matchedGrammarWords || descriptor.subject) &&
                            (! best || start < best.start || start === best.start &&
                                best.header && !parser.grammarHeader)) {
                            best = { start, helperId: descriptor.id, keywords: error.keywords,
                                parameters: error.parameters, complete: false, header: parser.grammarHeader,
                                subject: !! descriptor.subject };
                        }
                        continue;
                    }
                    if (descriptor.kind === "command" && ! commandBoundary(start)) continue;
                    if (parser.matchedGrammarWords && (! best || start < best.start ||
                        start === best.start && best.header)) {
                        best = { start, helperId: descriptor.id, keywords: [],
                            parameters: [], complete: true };
                    }
                }
            }
            return best;
        }

        get(id) {
            return this.descriptors.find(descriptor => descriptor.id === id);
        }

        invoke(id, args, context) {
            return this.#implementations.get(id)(args, context);
        }
    }

    // We give standalone runtimes cancellable delays without a game dependency.
    const timerService = Object.freeze({
        wait(durationMs) {
            let resolveCompletion;
            let settled = false;
            const completion = new Promise(resolve => {
                resolveCompletion = resolve;
            });
            const timeoutId = setTimeout(() => {
                settled = true;
                resolveCompletion("completed");
            }, durationMs);
            completion.cancel = () => {
                if (settled) {
                    return;
                }
                settled = true;
                clearTimeout(timeoutId);
                resolveCompletion("cancelled");
            };
            return completion;
        },
    });

    const helperRegistry = new HelperRegistry([
        {
            id: "questValue", phrase: "quest", kind: "query",
            capability: "quests", returns: "scalarOrFalse",
            parameters: [
                { name: "id", type: "string", completionKind: "quest" },
                { name: "operation", type: "string", default: "" },
                { name: "property", type: "string", default: "" },
            ],
            grammar: [
                { parameter: "id" },
                { choice: [
                    ["is", { choice: [
                        ["active", { bind: { parameter: "operation",
                            value: "active" } }],
                        ["completed", { bind: { parameter: "operation",
                            value: "completed" } }],
                        ["failed", { bind: { parameter: "operation",
                            value: "failed" } }],
                        ["not", "started", { bind: {
                            parameter: "operation", value: "notStarted" } }],
                    ] }],
                    ["has", "started", { bind: {
                        parameter: "operation", value: "started" } }],
                    ["property", { parameter: "property" }, { bind: {
                        parameter: "operation", value: "property" } }],
                ] },
            ],
            documentation: "Read quest status or a quest-local property.",
            invoke: ([id, operation, property], context) => {
                const quests = context.quests;
                if (operation === "property") {
                    const value = quests.getProperty(id, property);
                    return value === undefined ? false : value;
                }
                const status = quests.getStatus(id);
                if (operation === "started") {
                    return status !== null && status !== "notStarted";
                }
                return status !== null && status === operation;
            },
        },
        ...[
            ["beginQuest", "begin quest", "begin"],
            ["completeQuest", "complete quest", "complete"],
            ["failQuest", "fail quest", "fail"],
        ].map(([id, phrase, operation]) => ({
            id, phrase, kind: "command", capability: "quests",
            returns: "boolean",
            parameters: [{ name: "id", type: "string",
                completionKind: "quest" }],
            documentation: `${operation} a quest once, returning whether it changed.`,
            invoke: ([id], context) => context.quests[operation](id),
        })),
        {
            id: "setQuestProperty", phrase: "set quest",
            kind: "command", capability: "quests", returns: "boolean",
            parameters: [
                { name: "id", type: "string", completionKind: "quest" },
                { name: "property", type: "string" },
                { name: "value", type: "scalarOrFalse" },
            ],
            grammar: [{ parameter: "id" }, "property",
                { parameter: "property" }, "to", { parameter: "value" }],
            documentation: "Write a quest-local property for a started quest.",
            invoke: ([id, property, value], context) =>
                context.quests.setProperty(id, property, value),
        },
        ...[
            ["incrementQuestProperty", "increment quest", 1],
            ["decrementQuestProperty", "decrement quest", -1],
        ].map(([id, phrase, sign]) => ({
            id, phrase, kind: "command", capability: "quests",
            returns: "boolean",
            parameters: [
                { name: "id", type: "string", completionKind: "quest" },
                { name: "property", type: "string" },
                { name: "amount", type: "number", default: 1,
                    clause: ["by"] },
            ],
            grammar: [{ parameter: "id" }, "property",
                { parameter: "property" },
                { optional: ["by", { parameter: "amount" }] }],
            documentation: "Change a numeric quest property by an amount.",
            invoke: ([questId, property, amount], context) =>
                context.quests.increment(questId, property, amount * sign),
        })),
        {
            id: "teleportMap", phrase: "teleport", kind: "command",
            patternOnly: true, capability: "navigation",
            contexts: ["touch", "enter"], returns: "boolean",
            parameters: [
                { name: "region", type: "stringOrFalse",
                    completionKind: "region" },
                { name: "map", type: "string", completionKind: "map" },
                { name: "mode", type: "string" },
                { name: "x", type: "numberOrFalse" },
                { name: "y", type: "numberOrFalse" },
                { name: "entrance", type: "stringOrFalse",
                    completionKind: "entrance" },
                { name: "facing", type: "stringOrFalse" },
            ],
            completionRules: [
                { phrase: "teleport to region", parameter: "region",
                    completionKind: "region" },
                { phrase: "teleport to map", parameter: "map",
                    completionKind: "map" },
                { phrase: "at entrance", parameter: "entrance",
                    completionKind: "entrance" },
            ],
            documentation: "Move the player to an authored map entrance or cell.",
            invoke: (args, context) => context.navigation.teleport(args),
        },
        {
            id: "waypointLocation", phrase: "waypoint location", kind: "query",
            version: "2",
            parameters: [{ name: "id", type: "string", completionKind: "waypoint" }],
            returns: "stringOrFalse", capability: "map",
            documentation: "Resolve a map-local waypoint to a movement destination; false if missing.",
            invoke: ([id], context) => context.map.waypointLocation(id, context),
        },
        {
            id: "routeWaypoint", phrase: "route waypoint", kind: "query",
            version: "2",
            parameters: [{ name: "id", type: "string", completionKind: "route" }, { name: "index", type: "integer", minimum: 0 }],
            returns: "stringOrFalse", capability: "map",
            documentation: "Resolve a zero-based route stop to a movement destination; false for missing stops.",
            invoke: ([id, index], context) => context.map.routeWaypoint(id, index, context),
        },
        ...[["entityHomeWaypoint", "home waypoint of", "homeWaypointId"],
            ["entityPatrolRoute", "patrol route of", "patrolRouteId"]].map(([id, phrase, binding]) => ({
            id, phrase, kind: "query", parameters: [{ name: "entity", type: "entityOrFalse" }],
            returns: "stringOrFalse", capability: "map", documentation: "Read a placement's map-local spatial binding.",
            invoke: ([entity], context) => context.map.spatialBinding(entity, binding),
        })),
        {
            id: "routeLength", phrase: "route length", kind: "query",
            version: "2",
            parameters: [{ name: "id", type: "string", completionKind: "route" }],
            returns: "numberOrFalse", capability: "map", documentation: "Number of authored stops in a map-local route.",
            invoke: ([id], context) => context.map.routeLength(id, context),
        },
        {
            id: "entityAtWaypoint", phrase: "entity at waypoint", kind: "query",
            parameters: [{ name: "entity", type: "entityOrFalse" }, { name: "id", type: "string", completionKind: "waypoint" }],
            returns: "boolean", capability: "map", documentation: "Whether an entity is at a map-local waypoint.",
            invoke: ([entity, id], context) => context.map.entityAtWaypoint(entity, id),
        },
        {
            id: "cellAt", phrase: "cell at", kind: "query",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" }],
            returns: "stringOrFalse", capability: "map",
            documentation: "Coordinates within the active map.",
            invoke: ([x, y], context) => {
                const map = context.map;
                const validMap = Number.isSafeInteger(map.width) &&
                    Number.isSafeInteger(map.height) && map.width > 0 &&
                    map.height > 0;
                if (! validMap) {
                    fail("HELPER_CAPABILITY", "Invalid map bounds.", context.source);
                }
                if (x < 0 || y < 0 || x >= map.width || y >= map.height) {
                    return false;
                }
                return `${x},${y}`;
            },
        },
        {
            id: "playerCanOpenInventory", phrase: "player can open inventory", kind: "query",
            capability: "map", parameters: [], returns: "boolean",
            documentation: "Read the saved player capability to open inventory; independent of item eligibility and transient control locks.",
            invoke: (args, context) => context.map.playerCanOpenInventory(),
        },
        {
            id: "setPlayerInventoryAccess", phrase: "set player inventory access", kind: "command",
            capability: "map", parameters: [{name: "allowed", type: "boolean"}], returns: "boolean",
            documentation: "Allow or deny opening inventory. Persists through gameplay saves; denying closes any open inventory UI without changing contents.",
            invoke: ([allowed], context) => context.map.setPlayerInventoryAccess(allowed),
        },
        ...[
            ["cellIsWall", "cell is wall at", "isWall"],
            ["cellIsExplored", "cell is explored at", "isExplored"],
            ["cellIsOccupied", "cell is occupied at", "isOccupied"],
        ].map(([id, phrase, method]) => ({
            id, phrase, kind: "query", capability: "map",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" }],
            returns: "boolean",
            documentation: `Read whether a map ${method.slice(2).toLowerCase()} ` +
                "condition is true at a coordinate.",
            invoke: ([x, y], context) => context.map[method](x, y),
        })),
        {
            id: "taggedWith", phrase: "tagged with", kind: "query", capability: "map",
            parameters: [{ name: "tag", type: "string" }], returns: "boolean",
            documentation: 'Test the current live entity: tagged with "enemy". Missing entity contexts report a diagnostic.',
            invoke: ([tag], context) => context.map.taggedWith(context.contextualReferences.entity, tag, context),
        },
        {
            id: "subjectTaggedWith", phrase: "tagged with", kind: "query", capability: "map",
            subject: { parameter: "subject", connector: ["is"] },
            parameters: [{ name: "subject", type: "entityOrFalse" }, { name: "tag", type: "string" }],
            returns: "boolean",
            documentation: 'Test an exact live entity: actor is tagged with "enemy" (is is optional). Invalid subjects return false with a diagnostic.',
            invoke: ([subject, tag], context) => context.map.taggedWith(subject, tag, context),
        },
        {
            id: "entityTaggedWith", phrase: "entity tagged with", kind: "query", capability: "map",
            parameters: [{ name: "tag", type: "string" }], returns: "entityOrFalse",
            documentation: 'Find the oldest live entity tagged with a string anywhere on the active map. This unranked lookup does not require knowledge or an observer; no match returns false.',
            invoke: ([tag], context) => context.map.selectTaggedEntity(tag, null, false, false, false, context),
        },
        ...["closest", "farthest"].map(rank => ({
            id: `${rank}TaggedEntity`, phrase: rank, kind: "query", capability: "map",
            parameters: [...["direct", "absolute", "visible"].map(name => ({ name, type: "boolean", default: false })),
                { name: "tag", type: "string" }],
            grammar: [{ modifiers: ["direct", "absolute", "visible"].map(keyword => ({ keyword, parameter: keyword })) },
                "entity", "tagged", "with", { parameter: "tag" }],
            returns: "entityOrFalse",
            documentation: `${rank} [direct] [absolute] [visible] entity tagged with a string. Modifiers are unordered and single-use. Requires a current entity; defaults to known-cell candidates and shortest believed travel distance. Direct uses Euclidean distance, absolute uses actual terrain/candidates, visible requires current sight. Ties use runtime creation order; no match returns false.`,
            invoke: ([direct, absolute, visible, tag], context) =>
                context.map.selectTaggedEntity(tag, rank, direct, absolute, visible, context),
        })),
        {
            id: "entityAt", phrase: "entity at", kind: "query",
            capability: "map",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" }],
            returns: "entityOrFalse",
            documentation: "Find the first active entity at a map coordinate.",
            invoke: (args, context) => context.map.entityAt(...args),
        },
        {
            id: "eventSoundHasTag", phrase: "event sound has tag",
            kind: "query", capability: "soundEvent", contexts: ["hear"],
            parameters: [{ name: "tag", type: "string" }],
            returns: "boolean",
            documentation: "Test a recognized sound's authored semantic tags.",
            invoke: ([tag], context) => context.soundEvent.hasTag(tag),
        },
        {
            id: "entityHasTrait", phrase: "entity has trait", kind: "query",
            capability: "map",
            parameters: [{ name: "entity", type: "entityOrFalse" },
                { name: "trait", type: "string" }],
            returns: "boolean",
            documentation: "Test the effective trait of an entity's leader.",
            invoke: (args, context) => context.map.entityHasTrait(...args),
        },
        {
            id: "partyMemberCount", phrase: "party member count", kind: "query",
            capability: "map",
            parameters: [{ name: "entity", type: "entityOrFalse" }],
            returns: "integer",
            documentation: "Count all current party slots on an active entity.",
            invoke: (args, context) => context.map.partyMemberCount(...args),
        },
        {
            id: "partyMemberAt", phrase: "party member at", kind: "query",
            capability: "map",
            parameters: [{ name: "entity", type: "entityOrFalse" },
                { name: "index", type: "integer", minimum: 0 }],
            returns: "memberOrFalse",
            documentation: "Read a current party member by zero-based slot.",
            invoke: (args, context) => context.map.partyMemberAt(...args),
        },
        {
            id: "partyLeader", phrase: "party leader", kind: "query",
            capability: "map",
            parameters: [{ name: "entity", type: "entityOrFalse" }],
            returns: "memberOrFalse",
            documentation: "Read slot zero of an active entity's party.",
            invoke: (args, context) => context.map.partyMemberAt(args[0], 0),
        },
        ...[
            ["memberKnowsMove", "member knows move", "query", "boolean", "knowsMove"],
            ["memberMovePowerPoints", "member move power points", "query", "numberOrFalse", "getMovePowerPoints"],
            ["memberMoveMaximumPowerPoints", "member move maximum power points", "query", "numberOrFalse", "maximum"],
            ["learnMemberMove", "learn member move", "command", "boolean", "learnMove"],
            ["forgetMemberMove", "forget member move", "command", "boolean", "forgetMove"],
            ["spendMemberMovePowerPoints", "spend member move power points", "command", "boolean", "spendMovePowerPoints", "amount"],
            ["restoreMemberMovePowerPoints", "restore member move power points", "command", "numberOrFalse", "restoreMovePowerPoints", "amount"],
            ["adjustMemberMoveMaximumPowerPoints", "adjust member move maximum power points", "command", "boolean", "adjustMoveMaximumPowerPoints", "delta"],
        ].map(([id, phrase, kind, returns, operation, amount]) => ({
            id, phrase, kind, returns, capability: "map",
            parameters: [{ name: "member", type: "memberOrFalse" },
                { name: "moveId", type: "string", completionKind: "moveDefinition" },
                ...(amount ? [{ name: amount, type: "integer",
                    ...(amount === "amount" ? { minimum: 0 } : {}) }] : [])],
            documentation: `${phrase}: manage one live member's learned move and Power Points.`,
            invoke: (args, context) => context.map.memberMove(operation, ...args),
        })),
        ...[
            ["applyMemberStatus", "apply member status", "command", "boolean", "apply"],
            ["removeMemberStatus", "remove member status", "command", "boolean", "remove"],
            ["memberHasStatus", "member has status", "query", "boolean", "has"],
            ["memberStatusStacks", "member status stacks", "query", "numberOrFalse", "stacks"],
            ["memberStatusTime", "member status remaining time", "query", "numberOrFalse", "remainingTimeUnits"],
            ["memberStatusActivations", "member status remaining activations", "query", "numberOrFalse", "remainingActivations"],
        ].map(([id, phrase, kind, returns, operation]) => ({
            id, phrase, kind, returns, capability: "map",
            ...(kind === "command" && { contexts: ["use", "touch", "enter", "act", "mapLoad", "mapUnload", "explode", "onApply", "onStackChange", "onExpire", "onRemove", "timeTick", "beforeAction", "beforeDamage", "afterDamage", "afterAction", "memberDeath", "battleEnd", "turnStart", "turnEnd", "roundStart", "roundEnd"] }),
            parameters: [{ name: "member", type: "memberOrFalse" }, { name: "statusId", type: "string", completionKind: "statusEffectDefinition" }],
            documentation: `${phrase}: validated member-owned status; remaining unlimited counters read false.`,
            invoke: (args, context) => context.map.memberStatus(operation, ...args),
        })),
        ...[["queueStatusDamage", "queue status damage", "direct"], ["queueStatusHealing", "queue status healing", "healing"]].map(([id, phrase, mode]) => ({
            id, phrase, kind: "command", returns: "boolean", capability: "statusRequests",
            contexts: ["onApply", "onStackChange", "onExpire", "onRemove", "timeTick", "afterDamage", "memberDeath", "beforeAction", "afterAction", "turnStart", "turnEnd", "roundStart", "roundEnd", "battleEnd"],
            parameters: [{ name: "member", type: "memberOrFalse" }, { name: "amount", type: "integer", minimum: 0, maximum: 1000000000 }],
            documentation: "Queue a member-local effect in the current causal exchange; cannot suspend or open UI.",
            invoke: ([member, amount], context) => context.statusRequests.queue(member, amount, mode),
        })),
        {
            id: "adjustPendingDamage", phrase: "adjust pending damage", kind: "command", returns: "boolean",
            capability: "statusRequests", contexts: ["beforeDamage"],
            parameters: [{ name: "amount", type: "integer", minimum: -1000000000, maximum: 1000000000 }],
            documentation: "Adjust pending damage through its bounded pre-damage request.",
            invoke: ([amount], context) => context.statusRequests.adjustDamage(amount),
        },
        {
            id: "memberMoveCount", phrase: "member move count", kind: "query",
            capability: "map", parameters: [{ name: "member", type: "memberOrFalse" }],
            returns: "integer", documentation: "Count a live member's ordered learned moves.",
            invoke: ([member], context) => context.map.memberMoveCount(member),
        },
        {
            id: "memberMoveAt", phrase: "member move at", kind: "query",
            capability: "map", parameters: [{ name: "member", type: "memberOrFalse" },
                { name: "index", type: "integer", minimum: 0 }],
            returns: "stringOrFalse", documentation: "Read a learned move ID by zero-based slot.",
            invoke: (args, context) => context.map.memberMoveAt(...args),
        },
        {
            id: "memberBaseStat", phrase: "member base stat", kind: "query",
            capability: "map",
            parameters: [{ name: "member", type: "memberOrFalse" },
                { name: "stat", type: "string" }],
            returns: "numberOrFalse",
            documentation: "Read a live member's persisted base core stat.",
            invoke: (args, context) => context.map.memberBaseStat(...args),
        },
        {
            id: "memberEffectiveStat", phrase: "member effective stat",
            kind: "query", capability: "map",
            parameters: [{ name: "member", type: "memberOrFalse" },
                { name: "stat", type: "string" }],
            returns: "numberOrFalse",
            documentation: "Read a live member's core stat including equipment.",
            invoke: (args, context) => context.map.memberEffectiveStat(...args),
        },
        {
            id: "adjustMemberCoreStat", phrase: "adjust member core stat",
            kind: "command", capability: "map",
            parameters: [{ name: "member", type: "memberOrFalse" },
                { name: "stat", type: "string" },
                { name: "delta", type: "integer" }],
            returns: "boolean",
            documentation: "Persistently adjust a bounded non-HP base core stat.",
            invoke: (args, context) => context.map.adjustMemberCoreStat(...args),
        },
        {
            id: "memberProgressionStat", phrase: "member progression stat",
            kind: "query", capability: "map", patternOnly: true,
            parameters: [{ name: "member", type: "memberOrFalse" },
                { name: "stat", type: "string" }],
            returns: "numberOrFalse",
            documentation: "Read a live member's progression stat.",
            invoke: (args, context) => context.map.memberProgressionStat(...args),
        },
        {
            id: "memberTrait", phrase: "member trait",
            kind: "query", capability: "map", patternOnly: true,
            parameters: [{ name: "member", type: "memberOrFalse" },
                { name: "trait", type: "string" },
                { name: "effective", type: "boolean" }],
            returns: "scalarOrFalse",
            documentation: "Read an explicitly base or effective scalar trait.",
            invoke: (args, context) => context.map.memberTrait(...args),
        },
        {
            id: "partyEffectiveStat", phrase: "party effective stat",
            kind: "query", capability: "map", patternOnly: true,
            parameters: [{ name: "entity", type: "entityOrFalse" },
                { name: "stat", type: "string" }],
            returns: "numberOrFalse",
            documentation: "Sum effective Endurance of living party members.",
            invoke: (args, context) => context.map.partyEffectiveStat(...args),
        },
        {
            id: "healPartyMember", phrase: "heal party member", kind: "command",
            capability: "map",
            parameters: [{ name: "member", type: "memberOrFalse" },
                { name: "amount", type: "integer", minimum: 0 }],
            returns: "integer",
            documentation: "Heal a living member and return actual HP restored.",
            invoke: (args, context) => context.map.healPartyMember(...args),
        },
        {
            id: "healPartyMemberFraction", phrase: "heal party member fraction",
            kind: "command", capability: "map",
            parameters: [{ name: "member", type: "memberOrFalse" },
                { name: "fraction", type: "number", minimum: 0,
                    maximum: 1 }],
            returns: "integer",
            documentation: "Heal by the ceiling of effective max HP times a fraction and return actual HP restored.",
            invoke: (args, context) =>
                context.map.healPartyMemberFraction(...args),
        },
        {
            id: "entityCanSee", phrase: "entity can see", kind: "query",
            capability: "map",
            parameters: [{ name: "observer", type: "entityOrFalse" },
                { name: "target", type: "entityOrFalse" }],
            returns: "boolean",
            documentation: "Test current visual perception between two active entities.",
            invoke: (args, context) => context.map.entityCanSee(...args),
        },
        {
            id: "entitySightVisibility", phrase: "entity sight visibility",
            kind: "query", capability: "map",
            parameters: [{ name: "observer", type: "entityOrFalse" },
                { name: "target", type: "entityOrFalse" }],
            returns: "numberOrFalse",
            documentation: "Read normalized visual perception between active entities.",
            invoke: (args, context) =>
                context.map.entitySightVisibility(...args),
        },
        {
            id: "entitySightClassification",
            phrase: "entity sight classification", kind: "query",
            capability: "map",
            parameters: [{ name: "observer", type: "entityOrFalse" },
                { name: "target", type: "entityOrFalse" }],
            returns: "stringOrFalse",
            documentation: "Read hidden, ambiguous, or clear entity perception.",
            invoke: (args, context) =>
                context.map.entitySightClassification(...args),
        },
        {
            id: "entityCanSeeCell", phrase: "entity can see cell",
            kind: "query", capability: "map",
            parameters: [{ name: "observer", type: "entityOrFalse" },
                { name: "x", type: "integer" },
                { name: "y", type: "integer" }],
            returns: "boolean",
            documentation: "Test current visual perception of a map coordinate.",
            invoke: (args, context) => context.map.entityCanSeeCell(...args),
        },
        {
            id: "cellSightVisibility", phrase: "cell sight visibility",
            kind: "query", capability: "map",
            parameters: [{ name: "observer", type: "entityOrFalse" },
                { name: "x", type: "integer" },
                { name: "y", type: "integer" }],
            returns: "numberOrFalse",
            documentation: "Read normalized visual perception of a coordinate.",
            invoke: (args, context) => context.map.cellSightVisibility(...args),
        },
        {
            id: "cellSightClassification",
            phrase: "cell sight classification", kind: "query",
            capability: "map",
            parameters: [{ name: "observer", type: "entityOrFalse" },
                { name: "x", type: "integer" },
                { name: "y", type: "integer" }],
            returns: "stringOrFalse",
            documentation: "Read hidden, ambiguous, or clear cell perception.",
            invoke: (args, context) =>
                context.map.cellSightClassification(...args),
        },
        {
            id: "lightLevelAt", phrase: "light level at", kind: "query",
            capability: "map",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" }],
            returns: "numberOrFalse",
            documentation: "Read normalized current illumination at a coordinate.",
            invoke: (args, context) => context.map.lightLevelAt(...args),
        },
        {
            id: "applyEntityLight", phrase: "apply entity light",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "entity", type: "entityOrFalse" },
                { name: "id", type: "string" },
                ...["red", "green", "blue"].map(name => ({
                    name, type: "number", minimum: 0, maximum: 255,
                })),
                { name: "intensity", type: "number", minimum: 0,
                    maximum: 10 },
                { name: "radius", type: "number", minimum: 0, maximum: 64 },
                { name: "softness", type: "number", minimum: 0, maximum: 64 },
                { name: "pulseAmount", type: "number", minimum: 0,
                    maximum: 10 },
                { name: "pulseSpeed", type: "number", minimum: 0,
                    maximum: 100 },
                { name: "visibilityDistance", type: "number", minimum: 0,
                    maximum: 64 }],
            documentation: "Replace an identified in-canvas light on an active entity.",
            invoke: (args, context) => context.map.applyEntityLight(...args),
        },
        {
            id: "applyEntityFog", phrase: "apply entity fog",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "entity", type: "entityOrFalse" },
                { name: "id", type: "string" },
                ...["red", "green", "blue"].map(name => ({
                    name, type: "number", minimum: 0, maximum: 255,
                })),
                { name: "density", type: "number", minimum: 0, maximum: 1 },
                { name: "radius", type: "number", minimum: 0, maximum: 64 },
                { name: "softness", type: "number", minimum: 0, maximum: 64 },
                { name: "pulseAmount", type: "number", minimum: 0,
                    maximum: 10 },
                { name: "pulseSpeed", type: "number", minimum: 0,
                    maximum: 100 },
                { name: "cappedToCeiling", type: "boolean" }],
            documentation: "Replace identified in-canvas fog on an active entity.",
            invoke: (args, context) => context.map.applyEntityFog(...args),
        },
        {
            id: "removeEntityEnvironmentDynamics",
            phrase: "remove entity environment dynamics", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "entity", type: "entityOrFalse" },
                { name: "id", type: "string" }],
            documentation: "Remove an identified light or fog group from an entity.",
            invoke: (args, context) =>
                context.map.removeEntityEnvironmentDynamics(...args),
        },
        {
            id: "entitySpawner", phrase: "spawner of", kind: "query",
            capability: "map", returns: "entityOrFalse",
            parameters: [{ name: "entity", type: "entityOrFalse" }],
            documentation: "Return the live entity that spawned this exact child in the current map visit, or false.",
            invoke: (args, context) => context.map.entitySpawner(...args),
        },
        {
            id: "faceEntityToward", phrase: "face", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{name: "entity", type: "entityOrFalse", default: false, completionKind: "entityReference"},
                {name: "x", type: "integer"}, {name: "y", type: "integer"}],
            grammar: [{ choice: [
                ["toward", "cell", { parameter: "x" }, { parameter: "y" }],
                [{ parameter: "entity" }, "toward", "cell", { parameter: "x" }, { parameter: "y" }],
            ] }],
            documentation: "Face an entity toward a cell without moving it or granting a movement opportunity.",
            invoke: ([entity, x, y], context) => context.map.faceEntityToward(
                context.omittedParameters.includes("entity") ? context.contextualReferences.entity : entity, x, y),
        },
        {
            id: "setEntityMovementAllowance", phrase: "set entity movement allowance", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "entity", type: "entityOrFalse" }, { name: "steps", type: "integer", minimum: 0 }],
            documentation: "Override an entity's movement allowance on its next movement turn. Does not grant combat actions or clock ticks.",
            invoke: (args, context) => context.map.setEntityMovementAllowance(...args),
        },
        {
            id: "resetEntityMovementAllowance", phrase: "reset entity movement allowance", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "entity", type: "entityOrFalse" }],
            documentation: "Clear a movement allowance override, restoring the authored allowance calculation next turn.",
            invoke: (args, context) => context.map.resetEntityMovementAllowance(...args),
        },
        {
            id: "spawnEntity", phrase: "spawn entity", kind: "command",
            capability: "map", returns: "entityOrFalse",
            parameters: [{ name: "definitionId", type: "string",
                completionKind: "entityDefinition" },
                { name: "variantId", type: "stringOrFalse", default: false },
                { name: "x", type: "integer", default: 0 },
                { name: "y", type: "integer", default: 0 },
                { name: "direction", type: "integer", minimum: 0,
                    maximum: 3 },
                { name: "waypointId", type: "string", default: "", completionKind: "waypoint" },
                { name: "scriptId", type: "stringOrFalse", default: false }],
            grammar: [{ parameter: "definitionId" }, "at", { choice: [
                ["cell", { parameter: "x" }, { parameter: "y" }],
                ["waypoint", { parameter: "waypointId" }],
            ] }, "facing", { choice: [
                ...["north", "east", "south", "west"].map((keyword, value) => [keyword, { bind: { parameter: "direction", value } }]),
                ["direction", { parameter: "direction" }],
            ] }, { optional: ["as", "party", "variant", { parameter: "variantId" }] },
            { optional: ["with", "script", "id", { parameter: "scriptId" }] }],
            documentation: 'Spawn a saved owned entity at cell x y or waypoint "id", facing north/east/south/west (or direction <0..3>). Optional clauses: as party variant "id", then with script id "name". Omitted/false ID is anonymous; duplicate/invalid names fail before spawning.',
            invoke: ([definitionId, variantId, x, y, direction, waypointId, scriptId], context) =>
                context.omittedParameters.includes("waypointId")
                    ? context.map.spawnEntity(definitionId, variantId, x, y, direction, scriptId, context)
                    : context.map.spawnEntityAtWaypoint(definitionId, waypointId, direction, variantId, scriptId, context),
        },
        {
            id: "setEntityScriptId", phrase: "set script id of", kind: "command", capability: "map",
            parameters: [{ name: "entity", type: "entityOrFalse", completionKind: "entityReference" },
                { name: "id", type: "stringOrFalse" }],
            grammar: [{ parameter: "entity" }, "to", { parameter: "id" }], returns: "boolean",
            documentation: 'Name or rename a live spawned entity on the active map. False clears its name. IDs are case-sensitive identifiers; player is reserved. Duplicate or invalid requests return false without changing either entity. Internal identity, ownership and tasks stay unchanged.',
            invoke: ([entity, id], context) => context.map.setEntityScriptId(entity, id, context),
        },
        {
            id: "entityScriptId", phrase: "script id of", kind: "query", capability: "map",
            parameters: [{ name: "entity", type: "entityOrFalse", completionKind: "entityReference" }],
            returns: "stringOrFalse",
            documentation: 'Read the live entity\'s script ID, or false for anonymous/unavailable entities. The player\'s special ID is player. This never exposes the internal spawned-instance ID.',
            invoke: ([entity], context) => context.map.entityScriptId(entity, context),
        },
        {
            id: "removeEntity", phrase: "remove", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "entity", type: "entityOrFalse", completionKind: "entityReference" },
                { name: "afterSequence", type: "boolean", default: false }],
            grammar: [{ parameter: "entity" }, { optional: ["after", "sequence",
                { bind: { parameter: "afterSequence", value: true } }] }],
            documentation: "Remove an entity immediately, or register invocation-owned cleanup with after sequence. Permanently remove an active authored or runtime entity.",
            invoke: ([entity], context) => context.map.removeEntity(entity),
        },
        {
            id: "trigger", phrase: "trigger", kind: "command", statementOnly: true,
            capability: "map",
            parameters: [
                { name: "name", type: "string", completionKind: "entityEvent" },
                { name: "recipient", type: "entityOrFalse", default: false,
                    completionKind: "entityReference" },
                { name: "x", type: "numberOrFalse", default: false },
                { name: "y", type: "numberOrFalse", default: false },
            ],
            grammar: [{ parameter: "name" }, { optional: ["on", { choice: [
                ["entities", "at", { parameter: "x" }, { parameter: "y" }],
                [{ parameter: "recipient" }],
            ] }] }],
            documentation: 'Queue an authored event: trigger "flash" [on entity | on entities at x y]. Defaults to the current entity. Does not await handlers; engine events are protected.',
            invoke: ([name, recipient, x, y], context) => context.map.trigger(
                name, context.omittedParameters.includes("recipient") ? context.contextualReferences.entity : recipient,
                x, y, !context.omittedParameters.includes("x"), context),
        },
        {
            id: "damageEntityParty", phrase: "damage entity party",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "entity", type: "entityOrFalse" },
                { name: "damage", type: "integer", minimum: 1 }],
            documentation: "Damage every living member attached to an entity.",
            invoke: (args, context) => context.map.damageEntityParty(...args),
        },
        {
            id: "damageEntityPartyFraction", phrase: "damage entity party fraction",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "entity", type: "entityOrFalse" },
                { name: "fraction", type: "number", minimum: 0,
                    maximum: 1 }],
            documentation: "Damage each member by a fraction of effective maximum HP.",
            invoke: (args, context) =>
                context.map.damageEntityPartyFraction(...args),
        },
        {
            id: "defeatEntity", phrase: "defeat entity", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "entity", type: "entityOrFalse" }],
            documentation: "Defeat and persistently deactivate an entity.",
            invoke: (args, context) => context.map.defeatEntity(...args),
        },
        {
            id: "setCellLighting", phrase: "set cell lighting",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "red", type: "number", minimum: 0, maximum: 1 },
                { name: "green", type: "number", minimum: 0, maximum: 1 },
                { name: "blue", type: "number", minimum: 0, maximum: 1 }],
            documentation: "Immediately set persistent runtime lighting on " +
                "cell x,y. Red, green, and blue are each from 0 through 1.",
            invoke: (args, context) => context.map.setCellLighting(...args),
        },
        {
            id: "setCellFog", phrase: "set cell fog",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "density", type: "number", minimum: 0, maximum: 1 },
                { name: "red", type: "number", minimum: 0, maximum: 1 },
                { name: "green", type: "number", minimum: 0, maximum: 1 },
                { name: "blue", type: "number", minimum: 0, maximum: 1 }],
            documentation: "Immediately set persistent runtime fog on cell " +
                "x,y. Density, red, green, and blue are each from 0 through 1.",
            invoke: (args, context) => context.map.setCellFog(...args),
        },
        {
            id: "setCellParticleDensity",
            phrase: "set cell particle density", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "density", type: "number", minimum: 0,
                    maximum: 1 }],
            grammar: ["at", { parameter: "x" }, { parameter: "y" }, "to", { parameter: "density" }],
            documentation: "Set persistent atmospheric-particle density on " +
                "cell x,y from 0 through 1.",
            invoke: (args, context) => context.map
                .setCellParticleDensity(...args),
        },
        {
            id: "setCellParticleColor",
            phrase: "set cell particles color", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "red", type: "number", minimum: 0, maximum: 1 },
                { name: "green", type: "number", minimum: 0, maximum: 1 },
                { name: "blue", type: "number", minimum: 0, maximum: 1 }],
            documentation: "Set persistent atmospheric-particle RGB color " +
                "on cell x,y using normalized channels.",
            invoke: (args, context) => context.map
                .setCellParticleColor(...args),
        },
        {
            id: "setCellParticleOpacity",
            phrase: "set cell particles opacity", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "opacity", type: "number", minimum: 0,
                    maximum: 1 }],
            documentation: "Set persistent atmospheric-particle opacity on " +
                "cell x,y from 0 through 1.",
            invoke: (args, context) => context.map
                .setCellParticleOpacity(...args),
        },
        {
            id: "setCellParticleSize", phrase: "set cell particles size",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "size", type: "number", minimum: 1, maximum: 16 }],
            documentation: "Set atmospheric-particle raster size on cell x,y " +
                "from 1 through 16 near-camera pixels.",
            invoke: (args, context) => context.map
                .setCellParticleSize(...args),
        },
        {
            id: "setCellParticleVerticalSpeed",
            phrase: "set cell particles vertical speed", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "speed", type: "number", minimum: -8,
                    maximum: 8 }],
            documentation: "Set vertical particle speed on cell x,y. Positive " +
                "falls and negative rises.",
            invoke: (args, context) => context.map
                .setCellParticleVerticalSpeed(...args),
        },
        {
            id: "setCellParticleVelocity",
            phrase: "set cell particles velocity", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "velocityX", type: "number", minimum: -8,
                    maximum: 8 },
                { name: "velocityY", type: "number", minimum: -8,
                    maximum: 8 }],
            documentation: "Set map-relative horizontal particle velocity " +
                "on cell x,y.",
            invoke: (args, context) => context.map
                .setCellParticleVelocity(...args),
        },
        {
            id: "setCellParticleSway", phrase: "set cell particles sway",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "amplitude", type: "number", minimum: 0,
                    maximum: 0.5 },
                { name: "frequency", type: "number", minimum: 0,
                    maximum: 8 }],
            documentation: "Set particle sway amplitude and cycles per second " +
                "on cell x,y.",
            invoke: (args, context) => context.map
                .setCellParticleSway(...args),
        },
        {
            id: "clearCellParticles", phrase: "clear cell particles",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" }],
            documentation: "Clear atmospheric particles on cell x,y by " +
                "setting density to zero.",
            invoke: (args, context) => context.map.clearCellParticles(...args),
        },
        {
            id: "beginTerrainBatch", phrase: "begin terrain batch",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [],
            documentation: "Begin an atomic batch of terrain edits.",
            invoke: (args, context) => context.map.beginTerrainBatch(),
        },
        {
            id: "setCellTerrain", phrase: "set cell terrain",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "type", type: "string" }],
            documentation: "Queue a wall or floor change in the active batch.",
            invoke: (args, context) => context.map.setTerrain(...args),
        },
        {
            id: "setCellSurface", phrase: "set cell surface",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "surface", type: "string" },
                { name: "face", type: "stringOrFalse" },
                { name: "textureId", type: "stringOrFalse",
                    completionKind: "texture" }],
            documentation: "Queue a floor, ceiling, or wall texture change.",
            invoke: (args, context) => context.map.setSurface(...args),
        },
        {
            id: "setCellExplored", phrase: "set cell explored",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "explored", type: "boolean" }],
            documentation: "Queue an exploration-state change in the active batch.",
            invoke: (args, context) => context.map.setExplored(...args),
        },
        {
            id: "commitTerrainBatch", phrase: "commit terrain batch",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [],
            documentation: "Validate and atomically commit queued terrain edits.",
            invoke: (args, context) => context.map.commitTerrainBatch(),
        },
        {
            id: "revealCell", phrase: "reveal cell", kind: "command",
            capability: "map", returns: "boolean",
            parameters: [{ name: "x", type: "integer" },
                { name: "y", type: "integer" },
                { name: "radius", type: "integer", minimum: 0,
                    maximum: 20 }],
            documentation: "Reveal a bounded square around a map coordinate.",
            invoke: (args, context) => context.map.revealCell(...args),
        },
        {
            id: "revealCurrentMap", phrase: "reveal current map",
            kind: "command", capability: "map", returns: "boolean",
            parameters: [], documentation: "Reveal every cell on the active map.",
            invoke: (args, context) => context.map.revealMap(),
        },
        ...["exists", "name", "x", "y", "direction"].map(property => ({
            id: `entity_${property}`, phrase: property === "exists" ? "exists" : `entity ${property}`,
            ...(property === "exists" ? { subject: { parameter: "entity", connector: [] } } : {}),
            kind: "query",
            parameters: [{ name: "entity", type: "entityOrFalse" }],
            returns: property === "exists" ? "boolean" :
                property === "name" ? "stringOrFalse" : "numberOrFalse",
            documentation: `Read an active entity's ${property}.`,
            invoke: ([reference], context) => {
                if (property === "exists") {
                    return context.entityExists(reference);
                }
                return context.entityExists(reference)
                    ? context.entityProperty(reference, property) : false;
            },
        })),
        {
            id: "soundPerformanceActive",
            phrase: "sound performance is active", kind: "query",
            capability: "audio",
            parameters: [{ name: "soundId", type: "string",
                completionKind: "soundEffect" }],
            returns: "boolean",
            documentation: "Test whether an identified sound performance is active.",
            invoke: ([id], context) => context.audio.isPerformanceActive(id),
        },
        {
            id: "playSoundPerformance", phrase: "play sound performance",
            kind: "command", capability: "audio", returns: "string",
            suspends: true,
            parameters: [{ name: "soundId", type: "string",
                completionKind: "soundEffect" },
                { name: "spriteId", type: "stringOrFalse",
                    completionKind: "sprite",
                    clause: ["with", "viewport", "sprite"], default: false },
                { name: "volume", type: "number", minimum: 0, maximum: 1,
                    clause: ["at", "volume"], default: 1 },
                { name: "suppressMusic", type: "boolean",
                    clause: ["while", "suppressing", "music"], default: true }],
            documentation: "Play a cancellable sound presentation, optionally " +
                "showing a viewport sprite and temporarily suppressing music.",
            invoke: (args, context) =>
                context.audio.playSoundPerformance(...args, context),
        },
        {
            id: "emitSound", phrase: "emit sound", kind: "command",
            patternOnly: true, capability: "audio", returns: "boolean",
            parameters: [{ name: "soundId", type: "string",
                completionKind: "soundEffect" },
                { name: "sourceKind", type: "string" },
                { name: "entity", type: "entityOrFalse" },
                { name: "x", type: "numberOrFalse" },
                { name: "y", type: "numberOrFalse" }],
            completionRules: [{ phrase: "emit sound", parameter: "soundId",
                completionKind: "soundEffect" }],
            documentation: "Emit a spatial sound from the event entity, an " +
                "explicit entity, or a map cell.",
            invoke: ([soundId, kind, entity, x, y], context) =>
                context.audio.emitSound(soundId, { kind, entity, x, y }, context),
        },
        {
            id: "emitRepeatingSound", phrase: "emit repeating sound",
            kind: "command", patternOnly: true, capability: "audio",
            returns: "boolean",
            parameters: [{ name: "soundId", type: "string",
                completionKind: "soundEffect" },
                { name: "sourceKind", type: "string" },
                { name: "entity", type: "entityOrFalse" },
                { name: "x", type: "numberOrFalse" },
                { name: "y", type: "numberOrFalse" }],
            completionRules: [{ phrase: "emit repeating sound",
                parameter: "soundId", completionKind: "soundEffect" }],
            documentation: "Ensure an owner-scoped repeating spatial emitter exists.",
            invoke: ([soundId, kind, entity, x, y], context) =>
                context.audio.emitRepeatingSound(soundId,
                    { kind, entity, x, y }, context),
        },
        {
            id: "stopSpatialSound", phrase: "stop sound", kind: "command",
            patternOnly: true, capability: "audio", returns: "boolean",
            parameters: [{ name: "soundId", type: "stringOrFalse",
                completionKind: "soundEffect" },
                { name: "sourceKind", type: "string" },
                { name: "x", type: "numberOrFalse" },
                { name: "y", type: "numberOrFalse" }],
            completionRules: [{ phrase: "stop sound", parameter: "soundId",
                completionKind: "soundEffect" }],
            documentation: "Immediately stop matching sounds owned by this script.",
            invoke: ([soundId, kind, x, y], context) =>
                context.audio.stopSpatialSound(soundId,
                    { kind, x, y }, false, context),
        },
        {
            id: "stopRepeatingSound", phrase: "stop repeating sound",
            kind: "command", patternOnly: true, capability: "audio",
            returns: "boolean",
            parameters: [{ name: "soundId", type: "stringOrFalse",
                completionKind: "soundEffect" },
                { name: "sourceKind", type: "string" },
                { name: "x", type: "numberOrFalse" },
                { name: "y", type: "numberOrFalse" }],
            completionRules: [{ phrase: "stop repeating sound",
                parameter: "soundId", completionKind: "soundEffect" }],
            documentation: "Gracefully stop matching repeating sounds owned by this script.",
            invoke: ([soundId, kind, x, y], context) =>
                context.audio.stopSpatialSound(soundId,
                    { kind, x, y }, true, context),
        },
        ...[
            ["playSound", "play sound", "playSound", [
                { name: "soundId", type: "string",
                    completionKind: "soundEffect" },
                { name: "volume", type: "number", minimum: 0, maximum: 1,
                    clause: ["at", "volume"], default: 1 },
            ]],
            ["playMusic", "play music", "playMusic", [
                { name: "musicId", type: "string",
                    completionKind: "music" },
            ]],
            ["pauseMusic", "pause music", "pauseMusic", []],
            ["resumeMusic", "resume music", "resumeMusic", []],
            ["stopMusic", "stop music", "stopMusic", []],
        ].map(([id, phrase, method, parameters]) => ({
            id, phrase, kind: "command", parameters, returns: "boolean",
            capability: "audio", documentation: `Game audio: ${phrase}.`,
            invoke: (args, context) => context.audio[method](...args, context),
        })),
        ...[
            ["battleActor", "battle actor", [], "member", "actor"],
            ["battleMemberCount", "battle member count", [
                { name: "side", type: "string" },
            ], "integer", "count"],
            ["battleMemberAt", "battle member at", [
                { name: "side", type: "string" },
                { name: "index", type: "integer", minimum: 0 },
            ], "memberOrFalse", "at"],
            ["battleLowestHpMember", "battle member with lowest hp", [
                { name: "side", type: "string" },
                { name: "typeId", type: "stringOrFalse",
                    clause: ["of", "type"], default: false },
            ], "memberOrFalse", "lowestHp"],
            ["battleMostMissingHpMember", "battle member with most missing hp", [
                { name: "side", type: "string" },
                { name: "typeId", type: "stringOrFalse",
                    clause: ["of", "type"], default: false },
            ], "memberOrFalse", "mostMissingHp"],
            ["battleMemberCountOfType", "battle member count of type", [
                { name: "side", type: "string" },
                { name: "typeId", type: "string" },
            ], "integer", "countOfType"],
            ["battleMemberOfTypeAt", "battle member of type at", [
                { name: "side", type: "string" },
                { name: "typeId", type: "string" },
                { name: "index", type: "integer", minimum: 0 },
            ], "memberOrFalse", "ofTypeAt"],
            ["itemCount", "item count", [
                { name: "itemId", type: "string", completionKind: "item" },
            ], "integer", "itemCount"],
            ["itemHealAmount", "item heal amount", [
                { name: "itemId", type: "string", completionKind: "item" },
                { name: "target", type: "memberOrFalse" },
            ], "numberOrFalse", "itemHealAmount"],
            ["useItemAction", "use item action", [
                { name: "itemId", type: "string", completionKind: "item" },
                { name: "target", type: "memberOrFalse" },
            ], "actionOrFalse", "useItem"],
            ["useMoveAction", "use move", [
                { name: "moveId", type: "string", completionKind: "moveDefinition" },
                { name: "target", type: "memberOrFalse" },
            ], "actionOrFalse", "useMove"],
            ["attackAction", "attack action", [
                { name: "target", type: "memberOrFalse" },
            ], "actionOrFalse", "attack"],
        ].map(([id, phrase, parameters, returns, method]) => ({
            id, phrase, parameters, returns, kind: "query",
            patternOnly: ["useItemAction", "useMoveAction", "attackAction"].includes(id),
            completionRules: id === "useItemAction" ? [{
                phrase: "use", parameter: "itemId", completionKind: "item",
            }] : id === "useMoveAction" ? [{
                phrase: "use move", parameter: "moveId", completionKind: "moveDefinition",
            }] : [],
            capability: "battle", contexts:
                ["useItemAction", "useMoveAction", "attackAction"].includes(id) ? ["battlePlan"] :
                    ["battlePlan", "persuade", "actionResolved",
                        "memberDeath", "battleEnd"],
            documentation: `Battle planning: ${phrase}.`,
            invoke: (args, context) => context.battle[method](...args),
        })),
        ...[
            ["battlePhysicalDamage", "battle physical damage", "physical"],
            ["battleDirectDamage", "battle direct damage", "direct"],
            ["battleHealing", "battle healing", "healing"],
        ].map(([id, phrase, mode]) => ({
            id, phrase, kind: "query", capability: "moveEffects", contexts: ["use"],
            parameters: [{ name: "target", type: "member" },
                { name: "amount", type: "integer", minimum: 0, maximum: 1000000000 }],
            returns: "boolean", documentation: "Request a validated Move effect. " +
                "Physical damage subtracts half Defense; direct damage bypasses numeric Defense.",
            invoke: ([target, amount], context) => context.moveEffects.apply(target, amount, mode),
        })),
        ...["id", "type", "name", "hp", "maxHp", "alive",
            "playerCharacter"].map(property => ({
            id: `member_${property}`,
            phrase: property === "maxHp" ? "member max hp" :
                property === "playerCharacter"
                    ? "member is player character" :
                `member ${property}`,
            kind: "query", contexts: ["battlePlan", "canUse", "use", "afterUse",
                "equip", "remove",
                "persuade", "actionResolved", "memberDeath", "battleEnd", "timeTick", "beforeDamage", "afterDamage", "onApply", "onStackChange", "onRemove", "onExpire", "beforeAction", "afterAction", "roundStart", "roundEnd", "turnStart", "turnEnd"],
            capability: "battle",
            parameters: [{ name: "member", type: "memberOrFalse" }],
            returns: ["id", "type", "name"].includes(property) ? "stringOrFalse" :
                ["alive", "playerCharacter"].includes(property)
                    ? "boolean" : "numberOrFalse",
            documentation: `Read a combatant's ${property}.`,
            invoke: ([reference], context) =>
                context.battle.property(reference, property),
        })),
        {
            id: "playerUsedUtterance", phrase: "player used utterance",
            kind: "query", capability: "battle", contexts: ["persuade"],
            parameters: [{ name: "utteranceId", type: "string" }],
            returns: "boolean",
            documentation: "Whether the player's selected persuasion phrase " +
                "contains an utterance ID, independent of phrase order.",
            invoke: ([utteranceId], context) =>
                context.battle.usedUtterance(utteranceId),
        },
        {
            id: "leaveBattle", phrase: "leave battle", kind: "command",
            capability: "battle",
            contexts: ["battlePlan", "persuade", "actionResolved",
                "memberDeath", "battleEnd"],
            parameters: [], returns: "boolean",
            documentation: "Remove self from the current battle without " +
                "treating self as defeated.",
            invoke: (args, context) => context.battle.leave(),
        },
        {
            id: "endBattle", phrase: "end battle", kind: "command",
            capability: "battle",
            contexts: ["battlePlan", "persuade", "actionResolved",
                "memberDeath", "battleEnd"],
            parameters: [], returns: "boolean",
            documentation: "End the current encounter without defeat rewards.",
            invoke: (args, context) => context.battle.end(),
        },
        {
            id: "startBattle", phrase: "start battle", kind: "command",
            returns: "boolean", suspends: true, capability: "encounters",
            contexts: ["touch", "enter"], parameters: [],
            documentation: "Start a battle against this event's entity.",
            invoke: (args, context) => context.encounters.start(),
        },
        {
            id: "openSaveMenu", phrase: "open save menu", kind: "command",
            returns: "string", suspends: true, capability: "saves",
            contexts: ["touch", "enter", "use", "mapLoad"],
            parameters: [],
            documentation: "Open the client's manual save menu and wait " +
                "until it closes.",
            invoke: (args, context) => context.saves.openMenu(context),
        },
        {
            id: "requestAutomaticSave", phrase: "request automatic save",
            kind: "command", returns: "boolean", capability: "saves",
            parameters: [{ name: "trigger", type: "string" }],
            documentation: "Request a policy-controlled rotating automatic " +
                "save using a descriptive trigger.",
            invoke: ([trigger], context) =>
                context.saves.requestAutomatic(trigger, context),
        },
        {
            id: "playPortrait", phrase: "play portrait", kind: "command",
            returns: "string", suspends: true, capability: "menus",
            contexts: ["touch", "enter"],
            parameters: [{ name: "animationName", type: "string" }],
            documentation: "Play one portrait cycle in the active script menu, " +
                "then restore its default; optionally ending in a variable.",
            invoke: ([name], context) => context.menus.playPortrait(name),
        },
        {
            id: "say", phrase: "say", kind: "command",
            returns: "boolean", suspends: true, capability: "speech",
            parameters: [
                { name: "message", type: "string" },
                { name: "definitionId", type: "stringOrFalse",
                    completionKind: "partyMemberDefinition",
                    clause: ["as", "party", "member"], default: false },
            ],
            documentation: "Speak as this script's party member or entity " +
                "leader; optionally select the first active member matching " +
                "a party-member definition ID.",
            invoke: ([message, definitionId], context) =>
                context.speech.say(message, definitionId, context),
        },
        {
            id: "setSequenceMovementAllowance", phrase: "set sequence movement allowance", kind: "command", capability: "sequences", returns: "boolean",
            parameters: [{name: "actor", type: "entityOrFalse", completionKind: "entityReference"}, {name: "steps", type: "integer", minimum: 0}],
            documentation: "Temporarily override an actor's autonomous movement allowance for this invocation. Completion, failure and cancellation remove only this invocation's layer, preserving other overrides.",
            invoke: (args, context) => context.sequences.setMovementAllowance(...args),
        },
        {
            id: "removeEntityAfterSequence", phrase: "remove after sequence", patternOnly: true, kind: "command", capability: "sequences", returns: "boolean",
            parameters: [{name: "actor", type: "entityOrFalse", completionKind: "entityReference"}],
            documentation: "Register idempotent entity removal when this invocation completes, fails or is cancelled. The player cannot be owned. Ordinary early removal remains safe.",
            invoke: ([actor], context) => context.sequences.removeEntityAfter(actor),
        },
        {
            id: "startMovement", phrase: "start moving", kind: "command", capability: "sequences", returns: "stringOrFalse",
            parameters: [{name: "actor", type: "entityOrFalse", completionKind: "entityReference"},
                {name: "destinationKind", type: "string"},
                {name: "waypoint", type: "stringOrFalse", default: false, completionKind: "waypoint"},
                {name: "location", type: "stringOrFalse", default: false},
                {name: "target", type: "entityOrFalse", default: false, completionKind: "entityReference"},
                {name: "x", type: "integer", default: 0}, {name: "y", type: "integer", default: 0},
                {name: "cadenceMs", type: "integer", duration: true, minimum: 16, maximum: 60000},
                {name: "timeoutMs", type: "integer", duration: true, minimum: 16, maximum: 120000, default: 10000}],
            grammar: [{ parameter: "actor" }, "toward", { choice: [
                ["waypoint", { parameter: "waypoint" }, { bind: { parameter: "destinationKind", value: "waypoint" } }],
                ["location", { parameter: "location" }, { bind: { parameter: "destinationKind", value: "location" } }],
                [{ parameter: "target" }, { bind: { parameter: "destinationKind", value: "entity" } }],
                ["cell", { parameter: "x" }, { parameter: "y" }, { bind: { parameter: "destinationKind", value: "cell" } }],
            ] }, "every", { duration: "cadenceMs" },
            { optional: ["within", { duration: "timeoutMs" }] }],
            documentation: 'Start an invocation-owned movement task toward waypoint "id", location "x,y", an entity reference, or cell x y, every <cadence> <unit> [within <timeout> <unit>]. Default timeout is 10000 ms. Returns an owned task handle or false; wait for task returns its outcome.',
            invoke: ([actor, kind, waypoint, location, target, x, y, cadence, timeout], context) =>
                context.sequences.move(actor, kind === "cell" ? "location" : kind,
                    kind === "cell" ? `${x},${y}` : kind === "waypoint" ? waypoint : kind === "entity" ? target : location,
                    cadence, timeout),
        },
        {
            id: "trackPlayerFacing", phrase: "track player facing", kind: "command", capability: "sequences", returns: "stringOrFalse",
            parameters: [{name: "target", type: "entityOrFalse"}, {name: "cadenceMs", type: "integer", duration: true, minimum: 16, maximum: 60000},
                {name: "timeoutMs", type: "integer", duration: true, minimum: 16, maximum: 120000, default: 10000}],
            grammar: ["toward", { parameter: "target" }, "every", { duration: "cadenceMs" },
                { optional: ["within", { duration: "timeoutMs" }] }],
            documentation: "Continuously turn the player one cardinal direction toward the target's current position, without advancing gameplay time.",
            invoke: (args, context) => context.sequences.track(...args),
        },
        {
            id: "facePlayerToward", phrase: "face player toward", kind: "command", capability: "sequences", returns: "boolean",
            parameters: [{name: "target", type: "entityOrFalse"}],
            documentation: "Turn the player one cardinal step toward a live target; scripted facing is independent of user input locks.",
            invoke: ([target], context) => context.sequences.face(target),
        },
        ...[["lockSequenceInput", "lock sequence input", "lock"], ["releaseSequenceInput", "release sequence input", "unlock"]].map(([id, phrase, operation]) => ({
            id, phrase, kind: "command", capability: "sequences", returns: "boolean", parameters: [],
            documentation: "Acquire or release only this invocation's movement/menu input lock. Simulation continues.",
            invoke: (args, context) => context.sequences[operation](),
        })),
        {
            id: "waitSequenceTask", phrase: "wait for task", kind: "command", capability: "sequences", returns: "string", suspends: true,
            parameters: [{name: "task", type: "stringOrFalse"}],
            documentation: "Wait for this invocation's task: arrived, blocked, target unavailable, cancelled or failed. No scheduler is blocked.",
            invoke: ([task], context) => context.sequences.wait(task),
        },
        {
            id: "sequenceTaskOutcome", phrase: "sequence task outcome", kind: "query", capability: "sequences", returns: "stringOrFalse",
            parameters: [{name: "task", type: "stringOrFalse"}],
            documentation: "Query a task owned by this invocation; running until settled, or false for an unavailable handle.",
            invoke: ([task], context) => context.sequences.outcome(task),
        },
        {
            id: "cancelSequenceTask", phrase: "cancel sequence task", kind: "command", capability: "sequences", returns: "boolean",
            parameters: [{name: "task", type: "stringOrFalse"}],
            documentation: "Cancel only this invocation's task, releasing its movement/facing ownership.",
            invoke: ([task], context) => context.sequences.cancelTask(task),
        },
        {
            id: "waitSequenceEvent", phrase: "wait for event", kind: "command", capability: "sequences", returns: "string", suspends: true,
            parameters: [{name: "event", type: "string"}, {name: "timeoutMs", type: "integer", duration: true, minimum: 16, maximum: 120000}],
            grammar: [{ parameter: "event" }, "within", { duration: "timeoutMs" }],
            documentation: "Wait for a future event on this invocation's entity: event, failed (timeout), or cancelled. Existing handlers retain their normal facts.",
            invoke: (args, context) => context.sequences.waitEvent(...args),
        },
        {
            id: "cancelSequence", phrase: "cancel sequence", kind: "command", capability: "sequences", returns: "string", suspends: true, parameters: [],
            documentation: "Cancel this invocation and all of its tasks, overlays and locks. Statements after this command do not execute.",
            invoke: (args, context) => context.sequences.cancel(),
        },
        {
            id: "waitDuration", phrase: "wait", kind: "command",
            returns: "string", suspends: true, capability: "timers",
            parameters: [{ name: "durationMs", type: "number", duration: true, minimum: 0,
                maximum: 2147483647 }],
            grammar: [{ duration: "durationMs" }],
            documentation: "Pause this invocation for an explicit duration (milliseconds, seconds, minutes or hours).",
            invoke: ([durationMs], context) => context.timers.wait(durationMs),
        },
        {
            id: "playViewportOverlay", phrase: "play viewport overlay",
            kind: "command", returns: "string", capability: "overlays",
            suspends: true,
            parameters: [{ name: "overlayId", type: "string" }],
            documentation: "Play an overlay and suspend until its outcome; " +
                "optionally into a variable, then and wait to lock player input.",
            invoke: ([id], context) => context.overlays.playRequest
                ? context.overlays.playRequest(id, context)
                : context.overlays.play(id, context),
        },
        {
            id: "playViewportOverlayCue",
            phrase: "play viewport overlay cue", kind: "command",
            returns: "string", suspends: true, capability: "overlays",
            parameters: [{ name: "overlayId", type: "string" },
                { name: "cueName", type: "string" }],
            documentation: "Play an overlay and suspend until a named cue; " +
                "completion or failure provides a gameplay fallback point.",
            invoke: ([id, cue], context) =>
                context.overlays.playUntilCue(id, cue, context),
        },
        {
            id: "stopViewportOverlay", phrase: "stop viewport overlay",
            kind: "command", returns: "boolean", capability: "overlays",
            parameters: [], documentation: "Stop the scripted viewport overlay.",
            invoke: (args, context) => context.overlays.stop(),
        },
        {
            id: "showViewportSprite", phrase: "show viewport sprite",
            kind: "command", returns: "boolean", capability: "overlays",
            parameters: [{ name: "spriteId", type: "string",
                completionKind: "sprite" }],
            documentation: "Show a persistent World sprite over the viewport.",
            invoke: ([id], context) => context.overlays.showSprite(id),
        },
        {
            id: "hideViewportSprite", phrase: "hide viewport sprite",
            kind: "command", returns: "boolean", capability: "overlays",
            parameters: [{ name: "spriteId", type: "string",
                completionKind: "sprite" }],
            documentation: "Hide a persistent World sprite from the viewport.",
            invoke: ([id], context) => context.overlays.hideSprite(id),
        },
        {
            id: "flashViewportSprite", phrase: "flash viewport sprite",
            kind: "command", returns: "boolean", capability: "overlays",
            parameters: [{ name: "spriteId", type: "string",
                completionKind: "sprite" },
                { name: "durationMs", type: "number", duration: true, minimum: 0,
                    maximum: 60000 }],
            documentation: "Show a transient World sprite for a bounded duration.",
            invoke: (args, context) => context.overlays.flashSprite(...args),
        },
        {
            id: "transitionSceneEffect", phrase: "transition scene effect",
            kind: "command", returns: "boolean", capability: "overlays",
            parameters: [{ name: "effectId", type: "string" },
                { name: "value", type: "number", minimum: 0, maximum: 1 },
                { name: "durationMs", type: "number", duration: true, minimum: 0,
                    maximum: 2147483647 }],
            documentation: "Transition a supported renderer effect.",
            invoke: (args, context) =>
                context.overlays.transitionEffect(...args),
        },
        {
            id: "pulseSceneEffect", phrase: "pulse scene effect",
            kind: "command", returns: "boolean", capability: "overlays",
            parameters: [{ name: "effectId", type: "string" },
                { name: "value", type: "number", minimum: 0, maximum: 1 },
                { name: "riseMs", type: "number", duration: true, minimum: 0,
                    maximum: 600000 },
                { name: "holdMs", type: "number", duration: true, minimum: 0,
                    maximum: 600000 },
                { name: "fallMs", type: "number", duration: true, minimum: 0,
                    maximum: 600000 }],
            documentation: "Start a cancellable, nonblocking renderer-effect pulse.",
            invoke: (args, context) => context.overlays.pulseEffect(...args),
        },
        {
            id: "shakeViewport", phrase: "shake viewport",
            kind: "command", returns: "boolean", capability: "overlays",
            parameters: [{ name: "durationMs", type: "number", duration: true, minimum: 0,
                maximum: 60000 }, { name: "intensity", type: "number",
                minimum: 0, maximum: 40 }],
            documentation: "Shake the viewport for a bounded duration.",
            invoke: (args, context) => context.overlays.shake(...args),
        },
        ...["set", "add", "remove"].map(operation => ({
            id: `${operation}Sprite`, phrase: `${operation} sprite`,
            kind: "command", returns: "boolean", capability: "sprites",
            parameters: [{ name: "entity", type: "entityOrFalse",
                completionKind: "entityReference" },
                { name: "spriteId", type: "string",
                    completionKind: "sprite" }],
            documentation: `${operation} an entity sprite attachment.`,
            invoke: (args, context) => context.sprites.change(operation,
                ...args, context),
        })),
        {
            id: "inventoryCount", phrase: "inventory count", kind: "query",
            returns: "integer", capability: "inventory", patternOnly: true,
            parameters: [
                { name: "category", type: "string" },
                { name: "definitionId", type: "string" },
                { name: "entity", type: "entityOrFalse",
                    clause: ["for", "entity"], default: false },
            ],
            documentation: "Count an inventory definition on this owner or " +
                "an explicitly selected entity.",
            invoke: ([category, id, entity], context) =>
                context.inventory.count(entity || context.owner, category, id),
        },
        {
            id: "inventoryBitcoins", phrase: "inventory bitcoins",
            kind: "query", returns: "integer", capability: "inventory",
            patternOnly: true,
            parameters: [{ name: "entity", type: "entityOrFalse",
                clause: ["for", "entity"], default: false }],
            documentation: "Read this owner's or another entity's bitcoins.",
            invoke: ([entity], context) =>
                context.inventory.bitcoins(entity || context.owner),
        },
        ...[
            ["inventoryName", "inventory name", "stringOrFalse", "name"],
            ["inventoryPrice", "inventory price", "numberOrFalse", "price"],
        ].map(([id, phrase, returns, method]) => ({
            id, phrase, kind: "query", returns, capability: "inventory",
            patternOnly: true,
            parameters: [
                { name: "category", type: "string" },
                { name: "definitionId", type: "string" },
            ],
            documentation: `Read an inventory definition's ${method}.`,
            invoke: (args, context) => context.inventory[method](...args),
        })),
        ...[
            ["giveInventory", "give inventory", "give", ["to", "entity"]],
            ["takeInventory", "take inventory", "take", ["from", "entity"]],
        ].map(([id, phrase, method, clause]) => ({
            id, phrase, kind: "command", returns: "boolean",
            capability: "inventory", patternOnly: true,
            parameters: [
                { name: "category", type: "string" },
                { name: "definitionId", type: "string" },
                { name: "quantity", type: "integer", minimum: 1 },
                { name: "entity", type: "entityOrFalse", clause,
                    default: false },
            ],
            documentation: `${phrase} for this owner or another entity.`,
            invoke: ([category, definitionId, quantity, entity], context) =>
                context.inventory[method](entity || context.owner, category,
                    definitionId, quantity, { ...context, helper: phrase }),
        })),
        ...[
            ["giveBitcoins", "give bitcoins", "giveBitcoins", ["to", "entity"]],
            ["takeBitcoins", "take bitcoins", "takeBitcoins",
                ["from", "entity"]],
        ].map(([id, phrase, method, clause]) => ({
            id, phrase, kind: "command", returns: "boolean",
            capability: "inventory", patternOnly: true,
            parameters: [
                { name: "quantity", type: "integer", minimum: 1 },
                { name: "entity", type: "entityOrFalse", clause,
                    default: false },
            ],
            documentation: `${phrase} for this owner or another entity.`,
            invoke: ([quantity, entity], context) =>
                context.inventory[method](entity || context.owner, quantity,
                    { ...context, helper: phrase }),
        })),
        ...[
            ["buyInventory", "buy inventory", "buy"],
            ["sellInventory", "sell inventory", "sell"],
        ].map(([id, phrase, operation]) => ({
            id, phrase, kind: "command", returns: "boolean",
            capability: "inventory", patternOnly: true,
            parameters: [
                { name: "category", type: "string" },
                { name: "definitionId", type: "string" },
                { name: "quantity", type: "integer", minimum: 1 },
                { name: "counterparty", type: "entityOrFalse" },
                { name: "price", type: "integer", minimum: 0 },
            ],
            documentation: `${operation} inventory in one atomic transaction.`,
            invoke: ([category, definitionId, quantity, counterparty, price],
                context) => context.inventory.trade(operation, context.owner,
                counterparty, category, definitionId, quantity, price,
                { ...context, helper: phrase }),
        })),
        {
            id: "tradeMenu", phrase: "trade with", kind: "command",
            returns: "string", suspends: true, capability: "commerce",
            contexts: ["touch", "enter"], patternOnly: true,
            parameters: [
                { name: "counterparty", type: "entityOrFalse" },
                { name: "sellingRate", type: "number", minimum: 0,
                    maximum: 10000 },
                { name: "buyingRate", type: "number", minimum: 0,
                    maximum: 10000 },
                { name: "pricingFunction", type: "stringOrFalse" },
            ],
            documentation: "Open generated buying and selling menus.",
            invoke: ([counterparty, sellingRate, buyingRate, pricingFunction],
                context) => {
                if (! counterparty || ! context.entityExists(counterparty)) {
                    return Promise.resolve("failed");
                }
                return context.commerce.open(context.owner, counterparty,
                    sellingRate, buyingRate, pricingFunction, context);
            },
        },
        {
            id: "equipmentHas", phrase: "has equipment", kind: "query",
            returns: "boolean", capability: "equipment", patternOnly: true,
            parameters: [
                { name: "member", type: "memberOrFalse" },
                { name: "definitionId", type: "string" },
                { name: "category", type: "string" },
                { name: "slot", type: "stringOrFalse" },
            ],
            documentation: "Check a party member's equipped definition.",
            invoke: (args, context) => context.equipment.has(...args),
        },
        {
            id: "equipmentEquipped", phrase: "equipment equipped by",
            kind: "query", returns: "stringOrFalse",
            capability: "equipment", patternOnly: true,
            parameters: [
                { name: "member", type: "memberOrFalse" },
                { name: "category", type: "string" },
                { name: "slot", type: "stringOrFalse" },
            ],
            documentation: "Read a party member's equipped definition ID.",
            invoke: (args, context) => context.equipment.equipped(...args),
        },
    ]);

    class Parser {
        constructor(tokens, signatures, routine = null, registry = helperRegistry) {
            this.registry = registry;
            this.tokens = tokens;
            this.signatures = signatures;
            this.routine = routine;
            this.index = 0;
            this.depth = 0;
            this.loops = [];
            this.nextLoop = 0;
            this.menus = [];
            this.matchedGrammarWords = 0;
        }

        peek() {
            return this.tokens[this.index];
        }

        take() {
            return this.tokens[this.index++];
        }

        at(value) {
            const token = this.peek();
            return word(token) === value ||
                token?.kind === "operator" && token.value === value;
        }

        accept(value) {
            if (this.at(value)) {
                return this.take();
            }
            return null;
        }

        expect(value) {
            const token = this.accept(value);
            if (! token) {
                const hint = isName(this.peek())
                    ? " Use 'variable' before custom scoped variable names if accessing a reference." : "";
                fail("EXPECTED_TOKEN", `Expected '${value}'.${hint}`, this.peek().source);
            }
            return token;
        }

        name(allowContextual = false) {
            const token = this.peek();
            if (!allowContextual && CONTEXTUAL_REFERENCES.has(word(token))) {
                fail("CONTEXTUAL_REFERENCE_READ_ONLY", `'${word(token)}' is a read-only contextual entity reference. Rename the authored variable or parameter.`, token.source);
            }
            if (! isName(token) && !(allowContextual && CONTEXTUAL_REFERENCES.has(word(token)))) {
                fail("EXPECTED_NAME", "Expected an unreserved name.",
                    token.source);
            }
            return this.take();
        }

        emit(op, token, fields = {}) {
            const index = this.routine.instructions.length;
            this.routine.instructions.push({ op, source: token.source, ...fields });
            return index;
        }

        boundVariable(name, source) {
            const binding = this.routine?.bindings?.[name];
            return binding ? { kind: "access", target: { kind: "scope", name: binding, source },
                name, variableOnly: true, declaredScope: true, source }
                : { kind: "variable", name, source };
        }

        scopeDeclaration() {
            const token = this.take();
            if (this.depth !== 1) fail("SCOPE_NESTED", "Scope declarations belong in the routine prologue, outside nested blocks.", token.source);
            if (this.routine.instructions.length) fail("SCOPE_LATE", "Declare scopes before executable statements.", token.source);
            const name = this.peek();
            if (!isName(name)) fail("SCOPE_NAME", "A scope declaration needs an unreserved variable name, not a contextual reference.", name.source);
            this.take();
            if (this.signatures.has(name.value) || this.routine.parameters?.includes(name.value))
                fail("SCOPE_NAME_CONFLICT", "A scoped name cannot name a function or parameter.", name.source);
            this.routine.bindings ??= Object.create(null);
            if (Object.keys(this.routine.bindings).some(key => key.toLowerCase() === name.value.toLowerCase())) fail("SCOPE_DUPLICATE", `Duplicate scope declaration for '${name.value}'.`, name.source);
            this.expect("to");
            const scope = this.take();
            let kind = word(scope);
            if (kind === "map" && this.accept("visit")) kind = "visit";
            else if (kind === "visit" || !SCOPES.has(kind))
                fail("SCOPE_KIND", "Expected world, region, map, map visit, event or battle scope.", scope.source);
            if (kind === "map" && isName(this.peek()) && !this.registry.match(this.tokens, this.index, "command"))
                fail("SCOPE_KIND", "Use 'map visit' for visit storage, or end the map declaration before the next statement.", this.peek().source);
            this.routine.bindings[name.value] = kind;
            (this.routine.bindingSources ??= Object.create(null))[name.value] = scope.source;
        }

        destination() {
            const token = this.peek();
            let target = null;
            if (SCOPES.has(word(token))) {
                this.take();
                target = { kind: "scope", name: word(token), source: token.source };
            } else if (token.kind === "reference") {
                this.take();
                target = {
                    kind: "reference", id: token.value, source: token.source,
                };
            } else if (CONTEXTUAL_REFERENCES.has(word(token)) &&
                word(this.tokens[this.index + 1]) === "variable") {
                this.take();
                target = { kind: "contextualReference", name: word(token), source: token.source };
            } else if (isName(token) &&
                word(this.tokens[this.index + 1]) === "variable") {
                this.take();
                target = this.boundVariable(token.value, token.source);
            }
            if (target && ! this.accept("variable")) {
                fail("SCOPED_VARIABLE", "Use 'variable' before a scoped variable name.",
                    this.peek().source);
            }
            const variableOnly = !! target;
            const name = this.name();
            return target ? { kind: "access", target, name: name.value, variableOnly, source: token.source }
                : this.boundVariable(name.value, token.source);
        }

        startsExpression() {
            return this.startsExpressionAt(this.index);
        }

        startsExpressionAt(index) {
            if (this.registry.match(this.tokens, index, "command")) {
                return false;
            }
            if (this.registry.match(this.tokens, index, "query")) {
                return true;
            }
            const token = this.tokens[index];
            return ["number", "string", "reference"].includes(token.kind) ||
                isName(token) || CONTEXTUAL_REFERENCES.has(word(token)) || SCOPES.has(word(token)) ||
                ["true", "false", "not", "exists"].includes(word(token)) ||
                token.kind === "operator" && ["+", "-", "~"].includes(token.value);
        }

        expression(minimum = 0, simple = false) {
            if (++this.depth > MAX_DEPTH) {
                fail("NESTING_LIMIT", "Expression is nested too deeply.",
                    this.peek().source);
            }
            try {
                let left = this.primary(simple);
                if (simple) {
                    return left;
                }
                while (true) {
                    const token = this.peek();
                    const operator = word(token) ?? token.value;
                    const subject = this.registry.matchSubject(this.tokens, this.index);
                    if (subject && minimum <= 40) {
                        if (left.comparison || left.kind === "presence") {
                            fail("CHAINED_COMPARISON", "Comparisons cannot chain.", token.source);
                        }
                        this.index += subject.offset;
                        left = this.nativeInvocation(subject.descriptor, left);
                        left.comparison = true;
                        continue;
                    }
                    if (operator === "has") {
                        const precedence = 40;
                        if (precedence < minimum) {
                            return left;
                        }
                        if (left.kind === "presence" || left.comparison) {
                            fail("CHAINED_COMPARISON",
                                "Comparisons cannot chain.", token.source);
                        }
                        this.take();
                        left = this.equipmentPredicate(left, token);
                        continue;
                    }
                    const precedence = PRECEDENCE.get(operator);
                    if (precedence === undefined || precedence < minimum) {
                        return left;
                    }
                    this.take();
                    if (operator === "is") {
                        if (left.kind === "presence" || left.comparison) {
                            fail("CHAINED_COMPARISON", "Comparisons cannot chain.",
                                token.source);
                        }
                        const negate = !! this.accept("not");
                        if (this.accept("set")) {
                            if (!["variable", "access"].includes(left.kind)) {
                                fail("PRESENCE_TARGET", "'is set' needs a variable.",
                                    left.source);
                            }
                            left = {
                                kind: "presence", value: left, negate,
                                source: token.source,
                            };
                            continue;
                        }
                        let comparison = "equal";
                        if (this.accept("less")) {
                            this.expect("than");
                            comparison = "less";
                        } else if (this.accept("greater")) {
                            this.expect("than");
                            comparison = "greater";
                        } else if (this.accept("at")) {
                            if (this.accept("most")) {
                                comparison = "atMost";
                            } else {
                                this.expect("least");
                                comparison = "atLeast";
                            }
                        }
                        left = {
                            kind: "binary", operator: comparison, negate,
                            comparison: true, left,
                            right: this.expression(precedence + 1),
                            source: token.source,
                        };
                    } else {
                        left = {
                            kind: "binary", operator, left,
                            right: this.expression(precedence +
                                Number(operator !== "**")),
                            source: token.source,
                        };
                    }
                }
            } finally {
                --this.depth;
            }
        }

        grammarNodes(nodes, descriptor, args, pending = [], used = new Set()) {
            const expected = (keywords = [], parameters = []) => {
                if (this.completingGrammar && this.peek().kind === "eof") {
                    throw new GrammarCompletion([...new Set([...pending, ...keywords])], parameters);
                }
            };
            for (let index = 0; index < nodes.length; ++index) {
                const node = nodes[index];
                if (typeof node === "string") {
                    expected([node]);
                    if (! this.at(node)) {
                        fail("HELPER_KEYWORD", `Expected '${node}' in '${descriptor.phrase}'.` +
                            (pending.length ? ` Available clauses/modifiers: ${pending.join(", ")}.` : ""),
                            this.peek().source);
                    }
                    this.take();
                    ++this.matchedGrammarWords;
                    pending.length = 0;
                } else if (node.bind) {
                    args.set(node.bind.parameter, this.literal(node.bind.value, this.tokens[this.index - 1]?.source ?? this.peek().source));
                } else if (node.duration) {
                    const parameter = descriptor.parameters.find(item =>
                        item.name === node.duration);
                    expected([], [parameter]);
                    if (! this.startsExpression()) {
                        fail("HELPER_ARITY", `Expected duration '${parameter.name}' ` +
                            `in '${descriptor.phrase}'.`, this.peek().source);
                    }
                    const amount = this.expression(0, true);
                    const unit = word(this.peek());
                    if (this.completingGrammar && this.peek().kind === "eof") {
                        throw new GrammarCompletion(TIME_UNIT_NAMES, []);
                    }
                    if (! Object.hasOwn(TIME_UNITS, unit)) {
                        fail("DURATION_UNIT", `Expected an explicit time unit ` +
                            `(milliseconds, seconds, minutes or hours) ` +
                            `in '${descriptor.phrase}'.`, this.peek().source);
                    }
                    const unitToken = this.take();
                    args.set(node.duration, {
                        kind: "duration", value: amount,
                        unit, factor: TIME_UNITS[unit],
                        source: { ...amount.source, end: unitToken.source.end,
                            endLine: unitToken.source.endLine,
                            endColumn: unitToken.source.endColumn },
                    });
                    pending.length = 0;
                } else if (node.parameter) {
                    const parameter = descriptor.parameters.find(item => item.name === node.parameter);
                    expected([], [parameter]);
                    const following = grammarFirst(nodes.slice(index + 1));
                    if (! this.startsExpression() || word(this.peek()) !== null &&
                        following.includes(word(this.peek()))) {
                        fail("HELPER_ARITY", `Expected ${parameter.type} argument '${parameter.name}' ` +
                            `in '${descriptor.phrase}'.`, this.peek().source);
                    }
                    args.set(node.parameter, this.expression(0, true));
                    if (nodes[index + 1]?.parameter) this.accept(",");
                    pending.length = 0;
                } else if (node.optional) {
                    const first = node.optional[0];
                    if (this.at(first)) {
                        if (used.has(first)) fail("HELPER_CLAUSE_DUPLICATE",
                            `Duplicate clause '${first}'.`, this.peek().source);
                        used.add(first);
                        this.grammarNodes(node.optional, descriptor, args, pending, used);
                    } else if (this.peek().kind === "eof") {
                        pending.push(first);
                    }
                } else if (node.choice) {
                    const first = node.choice.filter(branch => typeof branch[0] === "string")
                        .map(branch => branch[0]);
                    const fallback = node.choice.find(branch => branch[0]?.parameter);
                    expected(first, fallback ? [descriptor.parameters.find(parameter =>
                        parameter.name === fallback[0].parameter)] : []);
                    if (descriptor.id === "startMovement" && this.at("entity") && word(this.tokens[this.index + 1]) !== "every")
                        fail("RETIRED_MOVEMENT_TARGET", "Use 'toward @player' or 'toward targetReference' without entity.", this.peek().source);
                    const branch = node.choice.find(branch => typeof branch[0] === "string" &&
                        this.at(branch[0])) ?? (this.startsExpression() ? fallback : null);
                    if (! branch) fail("HELPER_KEYWORD",
                        `Expected ${first.map(term => `'${term}'`).join(" or ")} in '${descriptor.phrase}'.`,
                        this.peek().source);
                    this.grammarNodes(branch, descriptor, args, pending, used);
                } else if (node.modifiers) {
                    while (true) {
                        const modifier = node.modifiers.find(item => this.at(item.keyword));
                        if (! modifier) break;
                        if (used.has(modifier.keyword)) fail("HELPER_MODIFIER_DUPLICATE",
                            `Duplicate modifier '${modifier.keyword}'. Use each modifier once.`, this.peek().source);
                        used.add(modifier.keyword);
                        args.set(modifier.parameter, this.literal(true, this.take().source));
                        ++this.matchedGrammarWords;
                        pending.length = 0;
                    }
                    pending.push(...node.modifiers
                        .filter(item => ! used.has(item.keyword)).map(item => item.keyword));
                }
            }
        }

        nativeInvocation(descriptor, subject = null) {
            const token = this.peek();
            if (descriptor.id === "removeEntity" && word(this.tokens[this.index + 1]) === "entity") {
                const after = word(this.tokens[this.index + 2]) === "after" && word(this.tokens[this.index + 3]) === "sequence";
                if (this.startsExpressionAt(this.index + (after ? 4 : 2)))
                    fail("RETIRED_ENTITY_REMOVE", "Use 'remove visitor' or 'remove visitor after sequence', with the reference before after sequence.", token.source);
            }
            this.index += descriptor.words.length;
            const lastToken = this.tokens[this.index - 1];
            const source = { ...token.source,
                end: lastToken.source.end,
                endLine: lastToken.source.endLine,
                endColumn: lastToken.source.endColumn };
            const bindings = new Map(subject ? [[descriptor.subject.parameter, subject]] : []);
            const used = new Set();
            this.grammarNodes(descriptor.grammar, descriptor, bindings, [], used);
            if (used.has(word(this.peek()))) {
                fail("HELPER_CLAUSE_DUPLICATE", `Duplicate or misplaced clause '${word(this.peek())}'.`,
                    this.peek().source);
            }
            if (descriptor.grammar.some(node => node.optional?.[0] === word(this.peek()))) {
                fail("HELPER_CLAUSE_ORDER", `Clause '${word(this.peek())}' is out of order in '${descriptor.phrase}'.`,
                    this.peek().source);
            }
            const args = descriptor.parameters.map(parameter => bindings.get(parameter.name) ??
                { ...this.literal(parameter.default, source), omitted: true });
            if (descriptor.id === "removeEntity") {
                const cleanup = args[1].value;
                if (cleanup) args.pop();
                return { kind: "native", id: cleanup ? "removeEntityAfterSequence" : descriptor.id, args, source };
            }
            return { kind: "native", id: descriptor.id, args, source };
        }

        literal(value, source) {
            return { kind: "literal", value, source };
        }

        patternedNative(id, args, source) {
            if (! this.registry.get(id)) {
                fail("HELPER_REGISTRY", `Missing patterned helper '${id}'.`,
                    source);
            }
            return { kind: "native", id, args, source };
        }

        inventoryCategory(equipmentOnly = false) {
            const token = this.peek();
            const category = INVENTORY_CATEGORIES[word(token)];
            const valid = category && (! equipmentOnly ||
                EQUIPMENT_CATEGORIES.has(category));
            if (! valid) {
                fail("INVENTORY_CATEGORY", equipmentOnly
                    ? "Expected weapon, armor, or ring."
                    : "Expected an inventory category.", token.source);
            }
            this.take();
            return { category, source: token.source };
        }

        inventoryTarget(source) {
            if (! this.accept("in")) {
                return this.literal(false, source);
            }
            this.expect("inventory");
            this.expect("of");
            return this.expression(0, true);
        }

        inventoryQuery(kind) {
            const token = this.take();
            this.expect("of");
            if (kind === "quantity" &&
                ["bitcoin", "bitcoins"].includes(word(this.peek()))) {
                this.take();
                const entity = this.inventoryTarget(token.source);
                return this.patternedNative("inventoryBitcoins", [entity],
                    token.source);
            }
            const definitionId = this.expression(0, true);
            const { category } = this.inventoryCategory();
            if (category === "bitcoins") {
                fail("INVENTORY_CATEGORY",
                    `${kind} does not accept a bitcoin definition.`,
                    token.source);
            }
            if (kind === "quantity") {
                const entity = this.inventoryTarget(token.source);
                return this.patternedNative("inventoryCount", [
                    this.literal(category, token.source), definitionId, entity,
                ], token.source);
            }
            return this.patternedNative(kind === "name"
                ? "inventoryName" : "inventoryPrice", [
                this.literal(category, token.source), definitionId,
            ], token.source);
        }

        equipmentHand(category, required = false) {
            if (! this.accept("on")) {
                if (required) {
                    fail("EQUIPMENT_SLOT",
                        "A ring lookup needs a left or right hand.",
                        this.peek().source);
                }
                return this.literal(false, this.peek().source);
            }
            const token = this.peek();
            if (! ["left", "right"].includes(word(token))) {
                fail("EQUIPMENT_SLOT", "Expected left or right.",
                    token.source);
            }
            this.take();
            this.expect("hand");
            if (category !== "rings") {
                fail("EQUIPMENT_SLOT", "Only rings use hand qualifiers.",
                    token.source);
            }
            return this.literal(word(token), token.source);
        }

        equippedBy() {
            const token = this.peek();
            const { category } = this.inventoryCategory(true);
            this.expect("equipped");
            this.expect("by");
            const member = this.expression(0, true);
            const slot = this.equipmentHand(category, category === "rings");
            return this.patternedNative("equipmentEquipped", [member,
                this.literal(category, token.source), slot], token.source);
        }

        equipmentPredicate(member, token) {
            if (this.at("a") || this.at("an")) {
                this.take();
            }
            const definitionId = this.expression(0, true);
            const { category } = this.inventoryCategory(true);
            this.expect("equipped");
            const slot = this.equipmentHand(category);
            return this.patternedNative("equipmentHas", [member, definitionId,
                this.literal(category, token.source), slot], token.source);
        }

        battleAction() {
            const token = this.take();
            if (word(token) === "attack") {
                const target = this.expression(0, true);
                return this.patternedNative("attackAction", [target],
                    token.source);
            }
            if (this.accept("move")) {
                const moveId = this.expression(0, true);
                this.expect("on");
                const target = this.expression(0, true);
                return this.patternedNative("useMoveAction", [moveId, target], token.source);
            }
            const itemId = this.expression(0, true);
            if (! ["item", "items"].includes(word(this.peek()))) {
                fail("INVENTORY_CATEGORY", "Expected item or items.",
                    this.peek().source);
            }
            this.take();
            this.expect("on");
            const target = this.expression(0, true);
            return this.patternedNative("useItemAction", [itemId, target],
                token.source);
        }

        inventoryChange(token) {
            const operation = word(token);
            const quantity = this.expression(0, true);
            let definitionId;
            let category;
            if (["bitcoin", "bitcoins"].includes(word(this.peek()))) {
                category = "bitcoins";
                definitionId = null;
                this.take();
            } else {
                definitionId = this.expression(0, true);
                category = this.inventoryCategory().category;
                if (category === "bitcoins") {
                    fail("INVENTORY_CATEGORY",
                        "Bitcoin transfers do not use a definition ID.",
                        token.source);
                }
            }
            const clause = operation === "give" ? "to" : "from";
            const entity = this.accept(clause)
                ? this.expression(0, true)
                : this.literal(false, token.source);
            if (category === "bitcoins") {
                return this.patternedNative(operation === "give"
                    ? "giveBitcoins" : "takeBitcoins", [quantity, entity],
                    token.source);
            }
            return this.patternedNative(operation === "give"
                ? "giveInventory" : "takeInventory", [
                this.literal(category, token.source), definitionId, quantity,
                entity,
            ], token.source);
        }

        commerceChange(token) {
            const operation = word(token);
            const quantity = this.expression(0, true);
            const definitionId = this.expression(0, true);
            const { category } = this.inventoryCategory();
            if (category === "bitcoins") {
                fail("INVENTORY_CATEGORY",
                    "Commerce needs an item, weapon, armor, or ring.",
                    token.source);
            }
            this.expect(operation === "buy" ? "from" : "to");
            const counterparty = this.expression(0, true);
            this.expect("for");
            const price = this.expression(0, true);
            if (! ["bitcoin", "bitcoins"].includes(word(this.peek()))) {
                fail("INVENTORY_CATEGORY", "Expected bitcoin or bitcoins.",
                    this.peek().source);
            }
            this.take();
            return this.patternedNative(operation === "buy"
                ? "buyInventory" : "sellInventory", [
                this.literal(category, token.source), definitionId, quantity,
                counterparty, price,
            ], token.source);
        }

        commerceMenu(token) {
            this.expect("with");
            const counterparty = this.expression(0, true);
            let sellingRate = this.literal(100, token.source);
            let buyingRate = this.literal(50, token.source);
            let pricingFunction = this.literal(false, token.source);
            if (this.accept("selling")) {
                this.expect("at");
                sellingRate = this.expression(0, true);
                this.expect("percent");
            }
            if (this.accept("and")) {
                this.expect("buying");
                this.expect("at");
                buyingRate = this.expression(0, true);
                this.expect("percent");
            } else if (this.accept("buying")) {
                this.expect("at");
                buyingRate = this.expression(0, true);
                this.expect("percent");
            }
            if (this.accept("using")) {
                this.expect("prices");
                this.expect("from");
                const name = this.name();
                if (! this.signatures.has(name.value)) {
                    fail("UNKNOWN_FUNCTION",
                        `Unknown pricing function '${name.value}'.`,
                        name.source);
                }
                pricingFunction = this.literal(name.value, name.source);
            }
            return this.patternedNative("tradeMenu", [counterparty,
                sellingRate, buyingRate, pricingFunction], token.source);
        }

        primary(simple) {
            return this.properties(this.atom(simple));
        }

        properties(target) {
            while (true) {
                const token = this.peek();
                const keyword = word(token);
                if (keyword === "variable") {
                    this.take();
                    target = { kind: "access", target,
                        name: this.name().value, variableOnly: true,
                        source: token.source };
                } else if (keyword === "party") {
                    this.take();
                    if (this.accept("leader")) {
                        target = this.patternedNative("partyLeader", [target],
                            token.source);
                    } else if (this.accept("count")) {
                        target = this.patternedNative("partyMemberCount", [target],
                            token.source);
                    } else if (this.accept("member")) {
                        const sign = this.peek();
                        const signedLiteral = sign.kind === "operator" &&
                            ["+", "-"].includes(sign.value) &&
                            this.tokens[this.index + 1]?.kind === "number";
                        let index;
                        if (signedLiteral) {
                            this.take();
                            const number = this.take();
                            index = this.literal((sign.value === "-" ? -1 : 1) * number.value,
                                { ...sign.source, end: number.source.end,
                                    endLine: number.source.endLine,
                                    endColumn: number.source.endColumn });
                        } else {
                            index = this.atom(true);
                        }
                        if (index.kind === "literal" &&
                            (! Number.isSafeInteger(index.value) || index.value < 0)) {
                            fail("PARTY_INDEX", "Party member slots use zero-based nonnegative integers.",
                                index.source);
                        }
                        target = this.patternedNative("partyMemberAt", [target, index], token.source);
                    } else {
                        this.expect("effective");
                        this.expect("core");
                        this.expect("stat");
                        const stat = this.name();
                        if (stat.value !== "endurance") {
                            fail("PARTY_AGGREGATE", "Only living-party effective " +
                                "Endurance has aggregate semantics.", stat.source);
                        }
                        target = this.patternedNative("partyEffectiveStat", [target,
                            this.literal(stat.value, stat.source)], token.source);
                    }
                } else if (["base", "effective", "progression"].includes(keyword)) {
                    const entityTarget = target.kind === "reference" ||
                        target.kind === "native" && ["entity", "entityOrFalse"].includes(
                            this.registry.get(target.id).returns);
                    if (entityTarget) {
                        fail("PARTY_MEMBER_REQUIRED", "Select party leader or party member " +
                            "before reading member properties.", token.source);
                    }
                    this.take();
                    let id;
                    if (keyword === "progression") {
                        this.expect("stat");
                        id = "memberProgressionStat";
                    } else if (this.accept("core")) {
                        this.expect("stat");
                        id = keyword === "base" ? "memberBaseStat"
                            : "memberEffectiveStat";
                    } else {
                        this.expect("trait");
                        id = "memberTrait";
                    }
                    const name = this.name();
                    const args = [target, this.literal(name.value, name.source)];
                    if (id === "memberTrait") {
                        args.push(this.literal(keyword === "effective", token.source));
                    }
                    target = this.patternedNative(id, args, token.source);
                } else if (["core", "trait"].includes(keyword)) {
                    fail("PROPERTY_QUALIFIER", "Specify base or effective before " +
                        "a core stat or trait.", token.source);
                } else {
                    return target;
                }
            }
        }

        atom(simple) {
            if (this.at("entity") && word(this.tokens[this.index + 1]) === "exists" && this.startsExpressionAt(this.index + 2))
                fail("RETIRED_ENTITY_EXISTS", "Use '<reference> exists', for example 'visitor exists'.", this.peek().source);
            const command = this.registry.match(this.tokens, this.index, "command");
            if (command?.statementOnly) {
                fail("HELPER_STATEMENT_ONLY", `'${command.phrase}' is a statement, not an expression.`,
                    this.peek().source);
            }
            const query = word(this.peek());
            const inventoryQuery = ["quantity", "name", "price"].includes(query) &&
                word(this.tokens[this.index + 1]) === "of";
            const equipmentQuery = EQUIPMENT_CATEGORIES.has(
                INVENTORY_CATEGORIES[query]
            ) && word(this.tokens[this.index + 1]) === "equipped";
            const battleAction = query === "attack" &&
                this.startsExpressionAt(this.index + 1) || query === "use";
            if (inventoryQuery || equipmentQuery || battleAction) {
                if (simple) {
                    fail("SIMPLE_ARGUMENT",
                        "Store nested queries in a variable first.",
                        this.peek().source);
                }
                return inventoryQuery
                    ? this.inventoryQuery(query)
                    : equipmentQuery ? this.equippedBy() : this.battleAction();
            }
            const descriptor = this.registry.match(this.tokens, this.index, "query");
            if (descriptor) {
                if (simple) {
                    fail("SIMPLE_ARGUMENT", "Store nested calls in a variable first.",
                        this.peek().source);
                }
                return this.nativeInvocation(descriptor);
            }
            const token = this.take();
            if (token.kind === "number") {
                return { kind: "literal", value: token.value, source: token.source };
            }
            if (token.kind === "string") {
                const parts = token.parts.map(part => {
                    if (typeof part === "string") {
                        return part;
                    }
                    const parser = new Parser(part.tokens, this.signatures, this.routine, this.registry);
                    const expression = parser.expression();
                    if (parser.peek().kind !== "eof") {
                        fail("INTERPOLATION_EXPRESSION",
                            "Interpolation accepts one expression; use 'variable' before custom scoped variable names.",
                            parser.peek().source);
                    }
                    return expression;
                });
                return { kind: "string", parts, source: token.source };
            }
            const keyword = word(token);
            if (keyword === "true" || keyword === "false") {
                return {
                    kind: "literal", value: keyword === "true",
                    source: token.source,
                };
            }
            const unary = token.kind === "operator" &&
                ["+", "-", "~"].includes(token.value);
            if (unary || ! simple && ["not", "exists"].includes(keyword)) {
                return {
                    kind: "unary", operator: unary ? token.value : keyword,
                    value: this.expression(keyword === "not" ? 30 : 110, simple),
                    source: token.source,
                };
            }
            if (token.kind === "reference") {
                const target = {
                    kind: "reference", id: token.value, source: token.source,
                };
                if (hostFacts.context.includes(this.peek().value)) {
                    return { kind: "access", target, name: this.take().value,
                        hostOnly: true, source: token.source };
                }
                return target;
            }
            if (SCOPES.has(keyword)) {
                const variableOnly = !! this.accept("variable");
                const name = this.name(!variableOnly);
                const facts = keyword === "event" ? hostFacts.event : hostFacts.context;
                if (! variableOnly && ! facts.includes(name.value)) {
                    fail("SCOPED_VARIABLE", "Use 'variable' before a custom scoped variable name.",
                        name.source);
                }
                return {
                    kind: "access",
                    target: { kind: "scope", name: keyword, source: token.source },
                    name: name.value, variableOnly, hostOnly: ! variableOnly,
                    source: token.source,
                };
            }
            if (CONTEXTUAL_REFERENCES.has(keyword)) {
                return { kind: "contextualReference", name: keyword, source: token.source };
            }
            if (isName(token)) {
                if (this.signatures.has(token.value)) {
                    if (simple) {
                        fail("SIMPLE_ARGUMENT", "Store nested calls in a variable first.",
                            token.source);
                    }
                    return this.invocation(token);
                }
                return this.boundVariable(token.value, token.source);
            }
            fail("EXPECTED_EXPRESSION", "Expected an expression.", token.source);
        }

        invocation(token) {
            const parameters = this.signatures.get(token.value);
            if (! parameters) {
                fail("UNKNOWN_FUNCTION", `Unknown function '${token.value}'.`,
                    token.source);
            }
            const args = parameters.map(() => this.expression(0, true));
            return {
                kind: "invoke", name: token.value, args, source: token.source,
            };
        }

        block(stops = new Set()) {
            if (++this.depth > MAX_DEPTH) {
                fail("NESTING_LIMIT", "Blocks are nested too deeply.",
                    this.peek().source);
            }
            try {
                while (this.peek().kind !== "eof" && ! stops.has(word(this.peek()))) {
                    this.statement();
                }
            } finally {
                --this.depth;
            }
        }

        endingClause() {
            if (!this.accept("ending")) {
                return null;
            }
            this.expect("in");
            return this.destination();
        }

        roll(token) {
            let minimum = this.literal(-2147483648, token.source);
            let maximum = this.literal(2147483647, token.source);
            let probability = null;
            if (this.accept("between")) {
                minimum = this.expression(21);
                this.expect("and");
                maximum = this.expression(21);
            } else if (! this.at("with") && ! this.at("into")) {
                probability = this.expression();
                this.expect("%");
            }
            let precision = this.literal(0, token.source);
            if (! probability && this.accept("with")) {
                precision = this.expression();
                this.expect("decimal");
                this.expect("places");
            }
            this.expect("into");
            this.emit("roll", token, { minimum, maximum, probability, precision,
                destination: this.destination() });
        }

        overlayClauses(call) {
            let destination = null;
            if (this.at("ending")) fail("RETIRED_OVERLAY_RESULT", "Use 'into result' for viewport overlay results.", this.peek().source);
            if (this.accept("into")) destination = this.destination();
            if (this.accept("and")) {
                this.expect("wait");
                call.lockInput = true;
            }
            return destination;
        }

        teleportStatement() {
            const token = this.take();
            this.expect("to");
            let region = this.literal(false, token.source);
            if (this.accept("region")) {
                region = this.expression(0, true);
            }
            this.expect("map");
            const map = this.expression(0, true);
            let mode = "preserve";
            let x = this.literal(false, token.source);
            let y = this.literal(false, token.source);
            let entrance = this.literal(false, token.source);
            if (this.accept("at")) {
                if (this.accept("entrance")) {
                    mode = "entrance";
                    if (! this.at("facing") && this.startsExpression()) {
                        entrance = this.expression(0, true);
                    }
                } else {
                    mode = "coordinates";
                    x = this.expression(0, true);
                    this.accept(",");
                    y = this.expression(0, true);
                }
            }
            let facing = this.literal(false, token.source);
            if (this.accept("facing")) {
                const direction = word(this.peek());
                if (["north", "east", "south", "west"].includes(direction)) {
                    this.take();
                    facing = this.literal(direction, token.source);
                } else {
                    facing = this.expression(0, true);
                }
            }
            const args = [region, map, this.literal(mode, token.source),
                x, y, entrance, facing];
            const call = this.patternedNative("teleportMap", args,
                token.source);
            this.emit("call", token, { call, destination: null });
            this.emit("return", token, {
                value: this.literal(false, token.source),
            });
        }

        soundEmissionStatement() {
            const token = this.take();
            const repeating = this.accept("repeating");
            this.expect("sound");
            const soundId = this.expression(0, true);
            let kind = "eventEntity";
            let entity = this.literal(false, token.source);
            let x = this.literal(false, token.source);
            let y = this.literal(false, token.source);
            if (this.accept("from")) {
                if (this.accept("cell")) {
                    kind = "cell";
                    x = this.expression(0, true);
                    this.accept(",");
                    y = this.expression(0, true);
                } else {
                    kind = "entity";
                    entity = this.expression(0, true);
                }
            }
            const call = this.patternedNative(repeating
                ? "emitRepeatingSound" : "emitSound", [soundId,
                this.literal(kind, token.source), entity, x, y], token.source);
            const destination = this.accept("into") ? this.destination() : null;
            this.emit("call", token, { call, destination });
        }

        soundStopStatement() {
            const token = this.take();
            const repeating = this.accept("repeating");
            this.expect("sound");
            let soundId = this.literal(false, token.source);
            const nextCommand = this.registry.match(this.tokens, this.index,
                "command");
            if (this.peek().kind === "string" ||
                isName(this.peek()) && ! nextCommand) {
                soundId = this.expression(0, true);
            }
            let kind = "any";
            let x = this.literal(false, token.source);
            let y = this.literal(false, token.source);
            if (this.accept("at")) {
                this.expect("cell");
                kind = "cell";
                x = this.expression(0, true);
                this.accept(",");
                y = this.expression(0, true);
            }
            const call = this.patternedNative(repeating
                ? "stopRepeatingSound" : "stopSpatialSound", [soundId,
                this.literal(kind, token.source), x, y], token.source);
            const destination = this.accept("into") ? this.destination() : null;
            this.emit("call", token, { call, destination });
        }

        statement() {
            if (this.at("scope")) { this.scopeDeclaration(); return; }
            if (this.at("emit")) {
                this.soundEmissionStatement();
                return;
            }
            if (this.at("stop") && (word(this.tokens[this.index + 1]) ===
                "sound" || word(this.tokens[this.index + 1]) === "repeating")) {
                this.soundStopStatement();
                return;
            }
            if (this.at("teleport")) {
                this.teleportStatement();
                return;
            }
            if (this.at("trade")) {
                const token = this.take();
                const call = this.commerceMenu(token);
                this.emit("call", token, { call, destination: null });
                return;
            }
            if (this.at("buy") || this.at("sell")) {
                const token = this.take();
                const call = this.commerceChange(token);
                this.emit("call", token, { call, destination: null });
                return;
            }
            if (this.at("give") || this.at("take")) {
                const token = this.take();
                const call = this.inventoryChange(token);
                this.emit("call", token, { call, destination: null });
                return;
            }
            const descriptor = this.registry.match(this.tokens, this.index,
                "command");
            const assignment = this.at("set") &&
                isName(this.tokens[this.index + 1]) &&
                word(this.tokens[this.index + 2]) === "to";
            if (descriptor && ! assignment) {
                const token = this.peek();
                const call = this.nativeInvocation(descriptor);
                const destination = ["playViewportOverlay", "playViewportOverlayCue"].includes(descriptor.id)
                    ? this.overlayClauses(call)
                    : descriptor.id === "playPortrait" ? this.endingClause()
                        : this.accept("into") ? this.destination() : null;
                if (descriptor.statementOnly && destination) {
                    fail("HELPER_STATEMENT_ONLY", `'${descriptor.phrase}' does not return a value; remove 'into'.`,
                        destination.source);
                }
                this.emit("call", token, { call, destination });
                return;
            }
            const token = this.take();
            const command = word(token);
            if (command === "roll") {
                this.roll(token);
            } else if (command === "adjust") {
                const property = this.expression(0, true);
                if (property.kind !== "native" || property.id !== "memberBaseStat") {
                    fail("STAT_ADJUSTMENT", "Adjust requires an explicit member " +
                        "base core stat.", token.source);
                }
                this.expect("by");
                const delta = this.expression();
                this.emit("call", token, { call: this.patternedNative(
                    "adjustMemberCoreStat", [...property.args, delta], token.source),
                    destination: null });
            } else if (["set", "clear", "temporary", "increment", "decrement"].includes(command)) {
                const destination = this.destination();
                let value;
                if (command === "set") {
                    this.expect("to");
                    value = this.expression();
                } else if (["increment", "decrement"].includes(command)) {
                    value = this.accept("by") ? this.expression() : {
                        kind: "literal", value: 1, source: token.source,
                    };
                }
                this.emit(command, token, { destination, ...(value && { value }) });
            } else if (command === "dialog") {
                this.emit("dialogue", token, { value: this.expression(),
                    options: null });
            } else if (command === "input") {
                const value = this.expression();
                this.expect("into");
                this.emit("dialogue", token, { value, options: null,
                    input: true, destination: this.destination() });
            } else if (command === "menu") {
                this.menu(token);
            } else if (command === "close") {
                this.expect("menu");
                const menu = this.menus.at(-1);
                if (!menu) {
                    fail("MENU_CONTEXT", "Close menu needs an enclosing menu.",
                        token.source);
                }
                this.emit("menuExit", token, { start: menu.start });
            } else if (command === "prompt") {
                this.choice(token);
            } else if (command === "if") {
                this.conditional(token);
            } else if (command === "loop") {
                const count = this.expression();
                this.expect("times");
                const id = this.nextLoop++;
                const start = this.emit("loopStart", token, { id, count, end: null });
                const loop = { id, breaks: [], continues: [] };
                this.loops.push(loop);
                this.block(new Set(["end"]));
                const end = this.expect("end");
                const next = this.emit("loopNext", end, { id, body: start + 1 });
                const after = next + 1;
                this.routine.instructions[start].end = after;
                for (const index of loop.breaks) {
                    this.routine.instructions[index].target = after;
                }
                for (const index of loop.continues) {
                    this.routine.instructions[index].target = next;
                }
                this.loops.pop();
            } else if (command === "break" || command === "continue") {
                const loop = this.loops.at(-1);
                if (! loop) {
                    fail("LOOP_CONTROL", `${command} needs an enclosing loop.`,
                        token.source);
                }
                const index = this.emit(command === "break" ? "loopBreak" : "jump",
                    token, { id: loop.id, target: null });
                loop[command === "break" ? "breaks" : "continues"].push(index);
            } else if (command === "call") {
                const commerceMenu = this.at("trade");
                const commerceChange = this.at("buy") || this.at("sell");
                const inventoryChange = this.at("give") || this.at("take");
                const patterned = commerceMenu || commerceChange ||
                    inventoryChange;
                const helper = patterned ? null :
                    this.registry.match(this.tokens, this.index);
                if (helper?.statementOnly) {
                    fail("HELPER_STATEMENT_ONLY", `Use '${helper.phrase}' as a statement without 'call' or 'into'.`,
                        this.peek().source);
                }
                const call = commerceMenu
                    ? this.commerceMenu(this.take())
                    : commerceChange
                    ? this.commerceChange(this.take())
                    : inventoryChange
                    ? this.inventoryChange(this.take())
                    : helper ? this.nativeInvocation(helper)
                        : this.invocation(this.name());
                const overlay = ["playViewportOverlay", "playViewportOverlayCue"].includes(helper?.id);
                const destination = overlay
                    ? this.overlayClauses(call)
                    : helper?.id === "playPortrait" && !this.at("into")
                        ? this.endingClause()
                        : this.accept("into") ? this.destination() : null;
                this.emit("call", token, { call, destination });
            } else if (command === "return") {
                const helper = this.registry.match(this.tokens, this.index, "command");
                if (helper?.statementOnly) {
                    fail("HELPER_STATEMENT_ONLY", `'${helper.phrase}' is a statement, not an expression.`,
                        this.peek().source);
                }
                const value = this.startsExpression() ? this.expression() : {
                    kind: "literal", value: false, source: token.source,
                };
                this.emit("return", token, { value });
            } else if (command === "print" || command === "log") {
                let level = "log";
                if (command === "log" && LEVELS.has(word(this.peek()))) {
                    level = word(this.take());
                }
                this.emit(command, token, { level, value: this.expression() });
            } else {
                fail("UNKNOWN_STATEMENT", `Unsupported statement '${token.value}'. Use 'variable' before custom scoped variable names.`,
                    token.source);
            }
        }

        menu(token) {
            const title = this.startsExpression() ? this.expression() : null;
            const portrait = this.accept("portrait") ? this.expression() : null;
            const text = this.accept("text") ? this.expression() : null;
            const options = [];
            const start = this.emit("menu", token, {
                title, portrait, text, options, end: null,
            });
            const menu = { start };
            this.menus.push(menu);
            while (this.accept("option")) {
                const label = this.expression();
                const description = this.accept("description")
                    ? this.expression() : null;
                options.push({ label, description,
                    target: this.routine.instructions.length });
                this.block(new Set(["option", "end"]));
                this.emit("jump", token, { target: start });
            }
            this.expect("end");
            this.routine.instructions[start].end =
                this.routine.instructions.length;
            this.menus.pop();
        }

        choice(token) {
            const value = this.expression();
            const options = [];
            const choice = this.emit("dialogue", token, {
                value, options, cancelTarget: null,
            });
            const finishes = [];
            while (this.accept("option")) {
                const label = this.expression();
                const description = this.accept("description")
                    ? this.expression() : null;
                options.push({ label, description,
                    target: this.routine.instructions.length });
                this.block(new Set(["option", "cancel", "end"]));
                finishes.push(this.emit("jump", token, { target: null }));
            }
            if (! options.length) {
                fail("CHOICE_OPTIONS", "A prompt needs at least one option.",
                    token.source);
            }
            const instruction = this.routine.instructions[choice];
            if (this.accept("cancel")) {
                instruction.cancelTarget = this.routine.instructions.length;
                this.block(new Set(["end"]));
            }
            this.expect("end");
            const after = this.routine.instructions.length;
            instruction.cancelTarget ??= after;
            for (const index of finishes) {
                this.routine.instructions[index].target = after;
            }
        }

        conditional(token) {
            const condition = this.expression();
            this.expect("then");
            const branch = this.emit("jumpIfFalse", token, { condition, target: null });
            this.block(new Set(["else", "end"]));
            if (this.accept("else")) {
                const finish = this.emit("jump", token, { target: null });
                this.routine.instructions[branch].target =
                    this.routine.instructions.length;
                if (this.accept("if")) {
                    if (++this.depth > MAX_DEPTH) {
                        fail("NESTING_LIMIT", "Too many else-if branches.", token.source);
                    }
                    this.conditional(token);
                    --this.depth;
                } else {
                    this.block(new Set(["end"]));
                    this.expect("end");
                }
                this.routine.instructions[finish].target =
                    this.routine.instructions.length;
            } else {
                this.expect("end");
                this.routine.instructions[branch].target =
                    this.routine.instructions.length;
            }
        }
    }

    function visitTree(root, callback) {
        const pending = [[root, 0]];
        while (pending.length) {
            const [value, depth] = pending.pop();
            if (! value || typeof value !== "object") {
                continue;
            }
            if (depth > MAX_DEPTH) {
                fail("NESTING_LIMIT", "Compiled expression is too deep.", value.source);
            }
            callback(value);
            if (value.source) {
                callback(value.source);
            }
            for (const [key, child] of Object.entries(value)) {
                if (key !== "source") {
                    pending.push([child, depth + 1]);
                }
            }
        }
    }

    function functionDeclarations(tokens, registry, onError = null) {
        const signatures = new Map();
        const signatureSources = new Map();
        const declarations = new WeakMap();
        const namesBySource = new Map();
        for (let index = 0; index < tokens.length; ++index) {
            if (word(tokens[index]) !== "function") {
                continue;
            }
            try {
                const name = tokens[++index];
                if (CONTEXTUAL_REFERENCES.has(word(name))) {
                    fail("CONTEXTUAL_REFERENCE_READ_ONLY", "Contextual reference names cannot name functions.", name.source);
                }
                const names = namesBySource.get(name.source.name) ?? new Set();
                namesBySource.set(name.source.name, names);
                if (! isName(name) || names.has(name.value)) {
                    fail("FUNCTION_NAME", "Invalid or duplicate function name.", name.source);
                }
                const parameters = [];
                if (CONTEXTUAL_REFERENCES.has(word(tokens[index + 1])) &&
                    !registry.match(tokens, index + 1, "command")) {
                    fail("CONTEXTUAL_REFERENCE_READ_ONLY", "Rename the parameter: contextual references are read-only.", tokens[index + 1].source);
                }
                while (isName(tokens[index + 1]) &&
                    ! registry.match(tokens, index + 1, "command")) {
                    const parameter = tokens[++index];
                    if (parameters.includes(parameter.value)) {
                        fail("PARAMETER_NAME", "Duplicate parameter.", parameter.source);
                    }
                    parameters.push(parameter.value);
                    if (CONTEXTUAL_REFERENCES.has(word(tokens[index + 1])) &&
                        !registry.match(tokens, index + 1, "command")) {
                        fail("CONTEXTUAL_REFERENCE_READ_ONLY", "Rename the parameter: contextual references are read-only.", tokens[index + 1].source);
                    }
                    if (parameters.length > MAX_PARAMETERS) {
                        fail("PARAMETER_LIMIT", "Too many function parameters.", parameter.source);
                    }
                }
                names.add(name.value);
                declarations.set(name, parameters);
                signatures.set(name.value, parameters);
                signatureSources.set(name.value, name.source);
            } catch (error) {
                if (! onError || ! (error instanceof ScriptError)) throw error;
                onError(error);
            }
        }
        // Function names and value names are distinct at compile time.
        for (const [name, parameters] of signatures) {
            if (parameters.some(parameter => signatures.has(parameter))) {
                const error = new ScriptError("PARAMETER_NAME",
                    `A parameter of '${name}' names a function.`, signatureSources.get(name));
                if (! onError) throw error;
                onError(error);
            }
        }
        return { signatures, declarations };
    }

    function compile(input) {
        const definition = typeof input === "string"
            ? { handlers: { main: input } }
            : input;
        if (! definition || typeof definition !== "object") {
            fail("COMPILE_INPUT", "Pass source text or {functions, handlers}.");
        }
        const registry = definition.helperRegistry ?? helperRegistry;
        if (! (registry instanceof HelperRegistry)) {
            fail("HELPER_REGISTRY", "Pass a BAStard HelperRegistry.");
        }
        const sourceName = definition.sourceName ?? "BAStard";
        const requestedSynchronousHandlers =
            definition.synchronousHandlers ?? [];
        if (! Array.isArray(requestedSynchronousHandlers) ||
            requestedSynchronousHandlers.some(name =>
                typeof name !== "string")) {
            fail("SYNCHRONOUS_HANDLERS",
                "synchronousHandlers must be an array of event names.");
        }
        const synchronousHandlers = new Set([
            ...SYNCHRONOUS_EVENT_CONTEXTS,
            ...requestedSynchronousHandlers,
        ]);
        const mechanicsHandlers = new Set(definition.mechanicsHandlers ?? []);
        const sourceNames = definition.sourceNames ?? {};
        const units = definition.functionUnits ?? [{
            source: definition.functions ?? "",
            name: sourceNames.functions ?? `${sourceName}:functions`,
        }];
        const tokens = [];
        for (const unit of units) {
            const sourceTokens = tokenize(unit.source, unit.name);
            tokens.push(...sourceTokens);
        }
        if (! tokens.length) {
            tokens.push(tokenize("", `${sourceName}:functions`)[0]);
        }
        const { signatures, declarations } =
            functionDeclarations(tokens, registry);
        const functions = Object.create(null);
        const routineSources = new WeakMap();
        const parser = new Parser(tokens, signatures, null, registry);
        while (parser.index < tokens.length - 1) {
            if (parser.peek().kind === "eof") {
                parser.take();
                continue;
            }
            parser.expect("function");
            const name = parser.name();
            const parameters = declarations.get(name);
            for (const parameter of parameters) {
                if (parser.name().value !== parameter) {
                    fail("FUNCTION_HEADER", "Invalid function header.", name.source);
                }
            }
            const routine = { name: name.value, parameters, instructions: [] };
            routineSources.set(routine, name.source);
            parser.routine = routine;
            parser.block(new Set(["end"]));
            parser.expect("end");
            functions[name.value] = routine;
        }
        const handlers = Object.create(null);
        if (definition.handlers === null || typeof (definition.handlers ?? {}) !== "object" ||
            Array.isArray(definition.handlers)) {
            fail("HANDLERS_TYPE", "Handlers must be a dictionary of source strings.");
        }
        for (const [name, source] of Object.entries(definition.handlers ?? {})) {
            const routine = { name, parameters: [], instructions: [] };
            const handlerTokens = tokenize(source, sourceNames.handlers?.[name] ??
                `${sourceName}:${name}`);
            routineSources.set(routine, handlerTokens[0].source);
            const handlerParser = new Parser(handlerTokens, signatures, routine, registry);
            handlerParser.block();
            handlers[name] = routine;
        }
        const program = { version: VERSION, helperIdentity: registry.identity,
            functions, handlers, synchronousHandlers };
        const calls = new Map();
        const effectful = new Set();
        const hasDirectEffect = (routine, node) =>
            node.kind === "native" && registry.get(node.id).kind === "command" ||
            node.op === "roll" || node.op === "menu" || node.op === "dialogue" ||
            node.op === "print" || node.op === "log" || node.op === "temporary" ||
            node.destination && (node.destination.kind !== "variable" ||
                ! routine.parameters.includes(node.destination.name));
        for (const routine of [...Object.values(functions), ...Object.values(handlers)]) {
            const targets = new Map();
            visitTree(routine, node => {
                if (node.kind === "invoke") {
                    targets.set(node.name, node.source);
                }
                if (hasDirectEffect(routine, node)) {
                    effectful.add(routine);
                }
            });
            calls.set(routine, targets);
        }
        const checking = new Set();
        const checked = new Set();
        const check = (routine, depth = 0, source = routineSources.get(routine)) => {
            if (checking.has(routine)) {
                fail("RECURSION", `Recursive call involving '${routine.name}'.`, source);
            }
            if (depth > MAX_DEPTH) {
                fail("CALL_GRAPH_LIMIT", "Function call graph is too deep.", source);
            }
            if (checked.has(routine)) {
                return;
            }
            checking.add(routine);
            for (const [target, callSource] of calls.get(routine)) {
                check(functions[target], depth + 1, callSource);
                if (effectful.has(functions[target])) {
                    effectful.add(routine);
                }
            }
            checking.delete(routine);
            checked.add(routine);
            routine.pure = ! effectful.has(routine);
        };
        for (const routine of calls.keys()) {
            check(routine);
            for (const instruction of routine.instructions) {
                // The outer invocation of a CALL statement may have effects.
                const expressions = { ...instruction };
                if (instruction.op === "call") {
                    delete expressions.call;
                    expressions.arguments = instruction.call.args;
                }
                visitTree(expressions, node => {
                    if (node.kind === "native" &&
                        registry.get(node.id).kind === "command") {
                        fail("EFFECTFUL_EXPRESSION", "Use a command as a statement.",
                            node.source);
                    }
                    if (node.kind === "invoke" && effectful.has(functions[node.name])) {
                        fail("EFFECTFUL_EXPRESSION",
                            `Use 'call' for effectful function '${node.name}'.`, node.source);
                    }
                });
                if (instruction.destination &&
                    signatures.has(instruction.destination.name)) {
                    fail("VARIABLE_FUNCTION_COLLISION",
                        "A variable cannot use a function name.", instruction.source);
                }
            }
        }
        for (const routine of calls.keys()) {
            visitTree(routine.instructions, node => {
                if (node.kind !== "native" || node.id !== "tradeMenu") {
                    return;
                }
                const pricingName = node.args[3]?.value;
                if (! pricingName) {
                    return;
                }
                const pricingRoutine = functions[pricingName];
                if (pricingRoutine.parameters.length !== 6) {
                    fail("PRICING_PARAMETERS",
                        `Pricing function '${pricingName}' needs six parameters.`,
                        node.args[3].source);
                }
                if (! pricingRoutine.pure) {
                    fail("IMPURE_PRICING",
                        `Pricing function '${pricingName}' must be pure.`,
                        node.args[3].source);
                }
            });
        }
        for (const [eventName, handler] of Object.entries(handlers)) {
            if (eventName === "savePlan" && ! handler.pure) {
                const instruction = handler.instructions.find(instruction => {
                    let effect = false;
                    visitTree(instruction, node => {
                        if (hasDirectEffect(handler, node) || node.kind === "invoke" &&
                            effectful.has(functions[node.name])) effect = true;
                    });
                    return effect;
                });
                fail(
                    "IMPURE_SAVE_PLAN",
                    "Save Plan must not change state or perform actions.",
                    instruction?.source ?? routineSources.get(handler)
                );
            }
            const visited = new Set();
            const validateHelpers = routine => {
                if (visited.has(routine)) {
                    return;
                }
                visited.add(routine);
                visitTree(routine, node => {
                    if (["movePlan", "movementAllowance"].includes(eventName) &&
                        ["print", "log"].includes(node.op)) {
                        fail("HELPER_CONTEXT", "Movement planning cannot produce output.", node.source);
                    }
                    if (node.op === "roll" && (LOCAL_PLANNING_CONTEXTS.has(eventName) || eventName === "savePlan" || mechanicsHandlers.has(eventName))) {
                        fail("RANDOM_CONTEXT", "Random values are not available in " +
                            eventName + ".", node.source);
                    }
                    if (LOCAL_PLANNING_CONTEXTS.has(eventName) && node.destination &&
                        node.destination.kind !== "variable") {
                        fail("HELPER_CONTEXT", "Read-only planning may assign local values " +
                            "but cannot change scoped variables.", node.source);
                    }
                    if (PLANNING_EVENT_CONTEXTS.has(eventName) &&
                        node.destination?.kind === "access" &&
                        ["scope", "reference"].includes(node.destination.target.kind)) {
                        fail("HELPER_CONTEXT", "Planning may update the owner's AI " +
                            "memory, but cannot write another scope.", node.source);
                    }
                    if (node.op === "menu" &&
                        (! ["touch", "enter"].includes(eventName) ||
                            synchronousHandlers.has(eventName))) {
                        fail("HELPER_CONTEXT", "Menus are currently available " +
                            "in Touch and Enter interactions only.", node.source);
                    }
                    if (node.op === "dialogue" &&
                        (PURE_EVENT_CONTEXTS.has(eventName) ||
                            synchronousHandlers.has(eventName))) {
                        fail("HELPER_CONTEXT", "Dialogue is not allowed in " +
                            eventName + ".", node.source);
                    }
                    if (node.kind === "invoke") {
                        validateHelpers(functions[node.name]);
                    } else if (node.kind === "native") {
                        const descriptor = registry.get(node.id);
                        const statusSafe = descriptor.capability === "statusRequests" ||
                            /^member_/.test(descriptor.id) ||
                            ["memberBaseStat", "memberEffectiveStat", "memberProgressionStat", "memberBaseTrait", "memberEffectiveTrait", "applyMemberStatus", "removeMemberStatus", "memberHasStatus", "memberStatusStacks", "memberStatusTime", "memberStatusActivations"].includes(descriptor.id);
                        if (mechanicsHandlers.has(eventName) && ! statusSafe) fail("STATUS_MECHANICS_CONTEXT", "Status mechanics permit member-local queries and queued effects only.", node.source);
                        const prohibited = ! descriptor.contexts.includes("*") &&
                            ! descriptor.contexts.includes(eventName) ||
                            (descriptor.kind === "command" || descriptor.capability === "sequences") &&
                            PURE_EVENT_CONTEXTS.has(eventName) ||
                            (descriptor.suspends || descriptor.capability === "sequences" && descriptor.kind === "command") &&
                            synchronousHandlers.has(eventName);
                        if (prohibited) {
                            const message = descriptor.suspends &&
                                synchronousHandlers.has(eventName)
                                ? `${descriptor.phrase} is not available in ` +
                                    `${eventName} because ${eventName} is ` +
                                    "synchronous."
                                : descriptor.kind === "command" &&
                                    PURE_EVENT_CONTEXTS.has(eventName)
                                    ? `${descriptor.phrase} is not available in ` +
                                        `planning callback '${eventName}'.`
                                    : `${descriptor.phrase} is not allowed in ` +
                                        `${eventName}.`;
                            fail("HELPER_CONTEXT",
                                message,
                                node.source);
                        }
                    }
                });
            };
            validateHelpers(handler);
        }
        visitTree(program, Object.freeze);
        compiledPrograms.add(program);
        return program;
    }

    /** Report the first error in every source section using the same compiler.
     * Recovery sources are temporary validation inputs, never authored code or
     * an executable result for the invalid owner. */
    function diagnose(input, firstError = null) {
        if (! firstError) {
            try {
                compile(input);
                return [];
            } catch (error) {
                firstError = error;
            }
        }
        const definition = typeof input === "string"
            ? { handlers: { main: input } } : input;
        const sourceName = definition?.sourceName ?? "BAStard";
        const sourceNames = definition?.sourceNames ?? {};
        const registry = definition?.helperRegistry ?? helperRegistry;
        const units = [...(definition?.functionUnits ?? [{
            source: definition?.functions ?? "",
            name: sourceNames.functions ?? `${sourceName}:functions`,
        }])];
        const handlers = { ...definition?.handlers };
        const diagnostics = [];
        const recovered = new Set();

        const stubFunctions = unit => {
            // A lexical error may occur inside a function body. Read the valid
            // prefix with the real lexer to retain already-declared signatures.
            let prefix = unit.source;
            let tokens = [];
            while (typeof prefix === "string") {
                try {
                    tokens = tokenize(prefix, unit.name);
                    break;
                } catch (error) {
                    if (! (error instanceof ScriptError)) throw error;
                    const start = error.source?.start;
                    if (! Number.isInteger(start) || start >= prefix.length) break;
                    prefix = prefix.slice(0, start);
                }
            }
            const { signatures } = functionDeclarations(tokens, registry, () => {});
            return [...signatures].map(([name, parameters]) => {
                const args = parameters.map((_, index) => {
                    let argument = `__diagnostic_arg_${index}`;
                    while (signatures.has(argument)) argument += "_";
                    return argument;
                });
                return `function ${name} ${args.join(" ")} return false end`;
            }).join("\n");
        };

        let error = firstError;
        // Every failed pass removes one handler or replaces one function unit,
        // so recovery is bounded by the number of distinct source sections.
        while (true) {
            if (! error) {
                try {
                    compile({ ...definition, functionUnits: units, handlers });
                    break;
                } catch (failure) {
                    error = failure;
                }
            }
            if (! (error instanceof ScriptError)) throw error;
            const name = error.source?.name;
            if (recovered.has(name)) break;
            diagnostics.push(error);
            recovered.add(name);
            const handler = Object.keys(handlers).find(event =>
                (sourceNames.handlers?.[event] ?? `${sourceName}:${event}`) === name);
            const unitIndex = units.findIndex(unit => unit.name === name);
            if (handler !== undefined) {
                delete handlers[handler];
            } else if (unitIndex !== -1) {
                const unit = units[unitIndex];
                units[unitIndex] = { ...unit, source: stubFunctions(unit) };
            } else {
                break;
            }
            error = null;
        }
        return diagnostics;
    }

    function number(value, source) {
        if (typeof value === "boolean") {
            return Number(value);
        }
        if (typeof value !== "number" || ! Number.isFinite(value)) {
            fail("NUMERIC_TYPE", "Expected a finite number or boolean.", source);
        }
        return value;
    }

    function finite(value, source) {
        if (! Number.isFinite(value)) {
            fail("NUMBER_RANGE", "Calculation did not produce a finite number.", source);
        }
        return Object.is(value, -0) ? 0 : value;
    }

    function bitWord(value, source) {
        const result = number(value, source);
        if (! Number.isInteger(result) || result < -2147483648 || result > 4294967295) {
            fail("BITWISE_WORD", "Bitwise operand must fit a 32-bit word.", source);
        }
        return result;
    }

    function truth(value) {
        return value !== false && value !== 0 && value !== "";
    }

    function display(value) {
        const record = references.get(value);
        return record ? record.entityId ? `@${record.entityId}` :
            `<${record.kind}:${record.key}>` : String(value);
    }

    function binary(operator, left, right, source) {
        if (operator === "equal") {
            return left === right;
        }
        if (["less", "greater", "atMost", "atLeast"].includes(operator)) {
            if (typeof left !== "string" || typeof right !== "string") {
                left = number(left, source);
                right = number(right, source);
            }
            if (operator === "less") {
                return left < right;
            }
            if (operator === "greater") {
                return left > right;
            }
            return operator === "atMost" ? left <= right : left >= right;
        }
        if (["&", "|", "^", "<<", ">>", ">>>"].includes(operator)) {
            left = bitWord(left, source);
            if (["<<", ">>", ">>>"].includes(operator)) {
                right = number(right, source);
                if (! Number.isInteger(right) || right < 0 || right > 31) {
                    fail("SHIFT_COUNT", "Shift count must be an integer from 0 to 31.",
                        source);
                }
            } else {
                right = bitWord(right, source);
            }
            switch (operator) {
                case "&": return left & right;
                case "|": return left | right;
                case "^": return left ^ right;
                case "<<": return left << right;
                case ">>": return left >> right;
                case ">>>": return left >>> right;
            }
        }
        left = number(left, source);
        right = number(right, source);
        if (["/", "//", "mod"].includes(operator) && right === 0) {
            fail("DIVISION_BY_ZERO", "Cannot divide by zero.", source);
        }
        switch (operator) {
            case "+": return finite(left + right, source);
            case "-": return finite(left - right, source);
            case "*": return finite(left * right, source);
            case "/": return finite(left / right, source);
            case "**": return finite(left ** right, source);
            case "//": return finite(Math.floor(left / right), source);
            case "mod": {
                // Avoid overflow in a - floor(a / b) * b for large finite values.
                const remainder = left % right;
                return finite(remainder !== 0 &&
                    Math.sign(remainder) !== Math.sign(right)
                    ? remainder + right : remainder, source);
            }
            default: fail("INTERNAL_OPERATOR", "Unknown compiled operator.", source);
        }
    }

    /** Session-owned Mulberry32 stream. Range sampling uses rejection rather
     * than floating point scaling/modulo bias, including 53-bit decimal grids. */
    class Random {
        #state;

        constructor(seed = Math.floor(Math.random() * 4294967296)) {
            this.restore(seed);
        }

        static validState(state) {
            return Number.isInteger(state) && state >= 0 && state <= 4294967295;
        }

        get state() { return this.#state; }

        restore(state) {
            if (! Random.validState(state)) {
                fail("RANDOM_STATE", "Random state must be an unsigned 32-bit integer.");
            }
            this.#state = state;
        }

        nextWord() {
            this.#state = (this.#state + 0x6D2B79F5) >>> 0;
            let word = this.#state;
            word = Math.imul(word ^ word >>> 15, word | 1);
            word ^= word + Math.imul(word ^ word >>> 7, word | 61);
            return (word ^ word >>> 14) >>> 0;
        }

        #below(size) {
            if (size === 1n) return 0n;
            // Use only as many bits as needed to keep rejection probability
            // below one half. Never concatenate words through Number.
            const bits = (size - 1n).toString(2).length;
            const mask = (1n << BigInt(bits)) - 1n;
            let sample;
            do {
                sample = BigInt(this.nextWord());
                if (bits > 32) sample = sample << 32n | BigInt(this.nextWord());
                sample &= mask;
            } while (sample >= size);
            return sample;
        }

        #scaled(value, places, ceiling) {
            // Interpret decimal endpoints as written, avoiding e.g.
            // floor(0.29 * 100) === 28 at the boundary of the grid.
            const [coefficient, exponent = "0"] = String(value).split(/e/i);
            const [whole, fraction = ""] = coefficient.split(".");
            const digits = BigInt(whole + fraction);
            const power = Number(exponent) - fraction.length + places;
            if (power >= 0) return digits * 10n ** BigInt(power);
            const divisor = 10n ** BigInt(-power);
            const quotient = digits / divisor;
            const remainder = digits % divisor;
            return quotient + (remainder === 0n ? 0n
                : ceiling ? BigInt(digits > 0n) : -BigInt(digits < 0n));
        }

        between(minimum = -2147483648, maximum = 2147483647, places = 0) {
            if (typeof minimum !== "number" || ! Number.isFinite(minimum) ||
                typeof maximum !== "number" || ! Number.isFinite(maximum) ||
                ! Number.isInteger(places) || places < 0 || places > 6) {
                fail("RANDOM_RANGE", "Roll needs finite bounds and 0–6 decimal places.");
            }
            const low = this.#scaled(Math.min(minimum, maximum), places, true);
            const high = this.#scaled(Math.max(minimum, maximum), places, false);
            const limit = BigInt(Number.MAX_SAFE_INTEGER);
            if (low > high || low < -limit || high > limit) {
                fail("RANDOM_RANGE", "Roll grid must be nonempty with safe integer steps.");
            }
            return Number(low + this.#below(high - low + 1n)) / 10 ** places;
        }

        percent(probability) {
            if (typeof probability !== "number" || ! Number.isFinite(probability)) {
                fail("RANDOM_RANGE", "Probability must be finite.");
            }
            if (probability <= 0) return false;
            if (probability >= 100) return true;
            // Sample a uniform 53-bit fraction, independent of the range API.
            return Number(this.#below(1n << 53n)) / 9007199254740992 < probability / 100;
        }
    }

    class Runtime {
        #records = new Map();
        #entities = new Map();
        #playerReference = null;
        #sequence = 0;
        #nextEntityCreationOrder = 1;
        #running = false;
        #pending = new Set();
        #configuration;
        #onPrint;
        #onLog;
        #helpers;
        #timers;
        #random;

        constructor(configuration = {}) {
            this.#random = new Random(configuration.randomSeed);
            this.#helpers = configuration.helperRegistry ?? helperRegistry;
            if (! (this.#helpers instanceof HelperRegistry)) {
                fail("HELPER_REGISTRY", "Pass a BAStard HelperRegistry.");
            }
            this.#timers = configuration.timers ?? timerService;
            if (typeof this.#timers?.wait !== "function") {
                fail("CONFIGURATION", "Timers must provide wait(durationMs).");
            }
            const defaults = {
                maxLoopIterations: 1000, maxOperations: 100000,
                maxCallDepth: 32, maxStringLength: 65536,
            };
            this.#configuration = {};
            for (const [name, fallback] of Object.entries(defaults)) {
                const value = configuration[name] ?? fallback;
                if (! Number.isSafeInteger(value) || value <
                    (name === "maxLoopIterations" ? 0 : 1)) {
                    fail("CONFIGURATION", `Invalid ${name}.`);
                }
                this.#configuration[name] = value;
            }
            // Keep native stack usage bounded even with permissive host settings.
            this.#configuration.maxCallDepth = Math.min(
                this.#configuration.maxCallDepth, MAX_DEPTH
            );
            for (const name of ["onPrint", "onLog"]) {
                if (configuration[name] !== undefined &&
                    typeof configuration[name] !== "function") {
                    fail("CONFIGURATION", `${name} must be a function.`);
                }
            }
            this.#onPrint = configuration.onPrint;
            this.#onLog = configuration.onLog;
        }

        #record(reference, active = true, source = null) {
            const record = references.get(reference);
            if (! record || record.runtime !== this || record.destroyed ||
                active && ! record.active) {
                fail("SCOPE_UNAVAILABLE", "Scope is unavailable in this runtime.", source);
            }
            return record;
        }

        #name(name) {
            if (typeof name !== "string" ||
                ! /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ||
                FORBIDDEN_NAMES.has(name) || KEYWORDS.has(name.toLowerCase())) {
                fail("VARIABLE_NAME", `Invalid variable name '${String(name)}'.`);
            }
        }

        #value(value) {
            if (typeof value === "string") {
                if (value.length > this.#configuration.maxStringLength) {
                    fail("STRING_LIMIT", "String is too long.");
                }
            } else if (typeof value === "number") {
                number(value);
            } else if (typeof value !== "boolean") {
                const record = references.get(value);
                if (! record || record.runtime !== this) {
                    fail("SCOPE_UNAVAILABLE", "Value is not a reference from this runtime.");
                }
            }
            return value;
        }

        randomFraction() { return this.#random.nextWord() / 4294967296; }

        cancelAll() {
            for (const task of [...this.#pending]) {
                task.cancel();
            }
        }

        #cancelFor(reference) {
            for (const task of [...this.#pending]) {
                if (task.references.has(reference)) {
                    task.cancel();
                }
            }
        }

        createScope(key, options = {}) {
            // Host commands may create new, isolated scopes (for example a
            // runtime entity) while a handler is running. Existing scope
            // lifecycle remains guarded by load/unload/destroy.
            if (typeof key !== "string" || ! key || this.#records.has(key)) {
                fail("SCOPE_KEY", "Scope keys must be nonempty and unique.");
            }
            const kind = options.kind ?? "entity";
            if (! SCOPES.has(kind) && kind !== "entity" &&
                kind !== "member" && kind !== "action" &&
                kind !== "move" && kind !== "statusEffect" && kind !== "item" && kind !== "equipment" && kind !== "overlay") {
                fail("SCOPE_KIND", "Unknown scope kind.");
            }
            const { mapId = null, entityId = null } = options;
            if (mapId !== null && typeof mapId !== "string" ||
                entityId !== null && (kind !== "entity" || ! mapId && entityId !== "player" ||
                    ! /^[A-Za-z_][A-Za-z0-9_-]*$/.test(entityId))) {
                fail("ENTITY_ID", "Entity IDs require an entity scope and map ID.");
            }
            if (entityId === "player" && this.#playerReference ||
                entityId !== "player" && entityId && this.#entities.get(mapId)?.has(entityId)) {
                fail("DUPLICATE_ENTITY", "Duplicate entity ID within this map.");
            }
            const variables = new Map();
            const properties = new Map();
            for (const [input, target] of [
                [options.variables ?? {}, variables],
                [options.properties ?? {}, properties],
            ]) {
                for (const [name, value] of Object.entries(input)) {
                    this.#name(name);
                    target.set(name, this.#value(value));
                }
            }
            if ([...variables.keys()].some(name => properties.has(name))) {
                fail("PROPERTY_COLLISION", "Host properties and variables must differ.");
            }
            const reference = Object.freeze(Object.create(null));
            if (kind === "entity" && this.#nextEntityCreationOrder >= Number.MAX_SAFE_INTEGER) {
                fail("ENTITY_LIMIT", "Entity creation order limit exceeded.");
            }
            const record = {
                runtime: this, key, kind, mapId, entityId,
                creationOrder: kind === "entity" ? this.#nextEntityCreationOrder++ : null,
                incarnation: ++this.#sequence, variables, properties,
                temporary: new Set(), active: true, retired: false, destroyed: false, reference,
            };
            references.set(reference, record);
            this.#records.set(key, record);
            if (entityId === "player") this.#playerReference = reference;
            else this.#claimEntityName(record);
            return reference;
        }

        #releaseEntityName(record) {
            const names = this.#entities.get(record.mapId);
            if (record.entityId && names?.get(record.entityId) === record.reference) {
                names.delete(record.entityId);
                if (!names.size) this.#entities.delete(record.mapId);
            }
        }

        #claimEntityName(record) {
            if (record.kind !== "entity" || !record.entityId || record.reference === this.#playerReference) return;
            const names = this.#entities.get(record.mapId) ?? new Map();
            const existing = names.get(record.entityId);
            if (existing && existing !== record.reference) fail("DUPLICATE_ENTITY", "Script ID is already in use on this map.");
            names.set(record.entityId, record.reference);
            this.#entities.set(record.mapId, names);
        }

        bindPlayer(reference) {
            const record = this.#record(reference);
            if (record.kind !== "entity" || record.retired || this.#playerReference && this.#playerReference !== reference ||
                record.entityId && record.entityId !== "player") fail("ENTITY_BINDING", "The universal player binding requires its own entity scope.");
            this.#releaseEntityName(record);
            this.#playerReference = reference;
        }

        entityScriptId(reference) {
            if (!this.exists(reference) || references.get(reference).kind !== "entity") return false;
            return reference === this.#playerReference ? "player" : references.get(reference).entityId ?? false;
        }

        isEntityScriptIdAvailable(mapId, id) {
            return typeof mapId === "string" && mapId.length > 0 &&
                typeof id === "string" && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(id) &&
                id !== "player" && !this.#entities.get(mapId)?.has(id);
        }

        setEntityScriptId(reference, id) {
            if (!this.exists(reference) || id !== false && typeof id !== "string") return false;
            const record = references.get(reference), next = id === false ? null : id;
            if (record.kind !== "entity" || record.retired || reference === this.#playerReference || !record.mapId ||
                next !== null && next !== record.entityId && !this.isEntityScriptIdAvailable(record.mapId, next)) return false;
            this.#releaseEntityName(record);
            record.entityId = next;
            this.#claimEntityName(record);
            return true;
        }

        retireEntity(reference) {
            if (this.#running) fail("REENTRANCY", "Cannot retire an entity during execution.");
            const record = this.#record(reference, false);
            if (record.kind !== "entity") fail("SCOPE_KIND", "Only entities can be retired.");
            this.unload(reference);
            record.retired = true;
        }

        exists(reference) {
            const record = references.get(reference);
            return !! record && record.runtime === this && record.active &&
                ! record.destroyed && !record.retired;
        }

        get isRunning() {
            return this.#running;
        }

        entityCreationOrder(reference) {
            const record = references.get(reference);
            return this.exists(reference) && record.kind === "entity" ? record.creationOrder : Infinity;
        }

        getScopeReference(key) {
            if (typeof key !== "string" || ! key) {
                fail("SCOPE_KEY", "Scope keys must be nonempty strings.");
            }
            const record = this.#records.get(key);
            return record && ! record.destroyed ? record.reference : null;
        }

        get(reference, name) {
            this.#name(name);
            if (! this.exists(reference)) {
                return false;
            }
            const record = this.#record(reference);
            return record.properties.has(name) ? record.properties.get(name) :
                record.variables.has(name) ? record.variables.get(name) : false;
        }

        has(reference, name) {
            this.#name(name);
            if (! this.exists(reference)) {
                return false;
            }
            const record = this.#record(reference);
            return record.properties.has(name) || record.variables.has(name);
        }

        set(reference, name, value) {
            this.#name(name);
            const record = this.#record(reference);
            if (record.properties.has(name)) {
                fail("READ_ONLY_PROPERTY", `Host property '${name}' is read-only.`);
            }
            record.variables.set(name, this.#value(value));
        }

        updateProperties(reference, values) {
            if (this.#running) {
                fail("REENTRANCY", "Cannot update host properties during execution.");
            }
            const record = this.#record(reference);
            const entries = Object.entries(values);
            for (const [name, value] of entries) {
                this.#name(name);
                this.#value(value);
                if (! record.properties.has(name)) {
                    fail("UNKNOWN_PROPERTY", `Unknown host property '${name}'.`);
                }
            }
            for (const [name, value] of entries) {
                record.properties.set(name, value);
            }
        }

        replaceProperties(reference, values) {
            if (this.#running) {
                fail("REENTRANCY",
                    "Cannot replace host properties during execution.");
            }
            const record = this.#record(reference);
            const properties = new Map();
            for (const [name, value] of Object.entries(values)) {
                this.#name(name);
                this.#value(value);
                properties.set(name, value);
            }
            record.properties = properties;
        }

        unload(reference) {
            if (this.#running) {
                fail("REENTRANCY", "Cannot unload a scope during execution.");
            }
            this.#cancelFor(reference);
            const record = this.#record(reference, false);
            for (const name of record.temporary) {
                record.variables.delete(name);
            }
            record.active = false;
            this.#releaseEntityName(record);
        }

        load(reference) {
            if (this.#running) {
                fail("REENTRANCY", "Cannot load a scope during execution.");
            }
            const record = this.#record(reference, false);
            if (record.retired) fail("SCOPE_UNAVAILABLE", "A retired entity cannot be loaded without restoring its saved lifetime.");
            this.#claimEntityName(record);
            record.active = true;
        }

        destroy(reference) {
            if (this.#running) {
                fail("REENTRANCY", "Cannot destroy a scope during execution.");
            }
            this.#cancelFor(reference);
            const record = this.#record(reference, false);
            record.destroyed = true;
            record.active = false;
            this.#records.delete(record.key);
            this.#releaseEntityName(record);
            if (this.#playerReference === reference) this.#playerReference = null;
        }

        inspect(reference) {
            const record = this.#record(reference, false);
            const serialize = value => {
                const target = references.get(value);
                return target ? {
                    reference: target.key, incarnation: target.incarnation,
                    active: this.exists(value),
                } : value;
            };
            const dictionary = values => Object.fromEntries(
                [...values].map(([name, value]) => [name, serialize(value)])
            );
            return {
                key: record.key, kind: record.kind, mapId: record.mapId,
                entityId: record.entityId, incarnation: record.incarnation,
                creationOrder: record.creationOrder,
                retired: record.retired,
                active: record.active, variables: dictionary(record.variables),
                properties: dictionary(record.properties),
                temporary: [...record.temporary],
            };
        }

        snapshot() {
            return [...this.#records.values()].map(record =>
                this.inspect(record.reference)
            );
        }

        exportState() {
            const encode = value => {
                const target = references.get(value);
                if (! target) {
                    return value;
                }
                const stable = target.runtime === this && ! target.destroyed &&
                    ! ["event", "action"].includes(target.kind);
                return stable ? { referenceKey: target.key } : false;
            };
            const scopes = [...this.#records.values()]
                .filter(record => ! record.destroyed &&
                    ! ["event", "action"].includes(record.kind))
                .sort((first, second) => first.key.localeCompare(second.key))
                .map(record => ({
                    key: record.key,
                    kind: record.kind,
                    mapId: record.mapId,
                    entityId: record.entityId,
                    ...(record.kind === "entity" && { creationOrder: record.creationOrder, active: record.active, retired: record.retired }),
                    variables: Object.fromEntries(
                        [...record.variables]
                            .filter(([name]) => ! record.temporary.has(name))
                            .sort(([first], [second]) =>
                                first.localeCompare(second))
                            .map(([name, value]) => [name, encode(value)])
                    ),
                }));
            return { formatVersion: STATE_VERSION, randomState: this.#random.state,
                nextEntityCreationOrder: this.#nextEntityCreationOrder,
                playerKey: this.#playerReference ? references.get(this.#playerReference).key : null, scopes };
        }

        #stateEntries(state) {
            const validState = state && typeof state === "object" &&
                ! Array.isArray(state) &&
                state.formatVersion === STATE_VERSION &&
                Array.isArray(state.scopes);
            if (! validState) {
                fail("STATE_FORMAT", "Unsupported BAStard state data.");
            }
            if (! Random.validState(state.randomState)) {
                fail("STATE_FORMAT", "Invalid saved session random state.");
            }
            const entries = new Map();
            const entityKeys = new Map();
            const creationOrders = new Set();
            if (state.nextEntityCreationOrder !== undefined &&
                (!Number.isSafeInteger(state.nextEntityCreationOrder) || state.nextEntityCreationOrder < 1)) {
                fail("STATE_FORMAT", "Invalid saved entity creation counter.");
            }
            for (const entry of state.scopes) {
                const validEntry = entry && typeof entry === "object" &&
                    ! Array.isArray(entry) && typeof entry.key === "string" &&
                    entry.key.length > 0 && typeof entry.kind === "string" &&
                    (SCOPES.has(entry.kind) || [
                        "entity", "member", "action", "move", "statusEffect", "item", "equipment",
                        "overlay",
                    ].includes(entry.kind)) &&
                    (entry.mapId == null ||
                        typeof entry.mapId === "string") &&
                    (entry.entityId == null || entry.kind === "entity" &&
                        (typeof entry.mapId === "string" || entry.entityId === "player") &&
                        /^[A-Za-z_][A-Za-z0-9_-]*$/.test(entry.entityId)) &&
                    (entry.active === undefined || typeof entry.active === "boolean") &&
                    (entry.retired === undefined || entry.kind === "entity" && typeof entry.retired === "boolean") &&
                    !(entry.retired && entry.active === true) &&
                    entry.variables && typeof entry.variables === "object" &&
                    ! Array.isArray(entry.variables) &&
                    ! entries.has(entry.key);
                if (! validEntry) {
                    fail("STATE_FORMAT", "Invalid BAStard scope state.");
                }
                if (entry.creationOrder !== undefined) {
                    if (entry.kind !== "entity" || !Number.isSafeInteger(entry.creationOrder) || entry.creationOrder < 1 ||
                        entry.creationOrder >= Number.MAX_SAFE_INTEGER ||
                        creationOrders.has(entry.creationOrder) || state.nextEntityCreationOrder !== undefined &&
                        entry.creationOrder >= state.nextEntityCreationOrder) {
                        fail("STATE_FORMAT", "Invalid or duplicate saved entity creation order.");
                    }
                    creationOrders.add(entry.creationOrder);
                }
                if (entry.entityId != null && (entry.entityId === "player" || entry.active !== false && !entry.retired)) {
                    const entityKey = entry.entityId === "player" ? "@player" : `${entry.mapId}\u0000${entry.entityId}`;
                    if (entityKeys.has(entityKey)) {
                        fail("STATE_FORMAT", "Duplicate saved entity scope.");
                    }
                    entityKeys.set(entityKey, entry.key);
                }
                for (const [name, value] of Object.entries(entry.variables)) {
                    this.#name(name);
                    const keys = value && typeof value === "object" &&
                        ! Array.isArray(value) ? Object.keys(value) : [];
                    const encodedReference = keys.length === 1 &&
                        keys[0] === "referenceKey" &&
                        typeof value.referenceKey === "string" &&
                        value.referenceKey.length > 0;
                    const unsupportedObject = typeof value === "object" &&
                        ! encodedReference;
                    if (unsupportedObject) {
                        fail("STATE_FORMAT", "Invalid BAStard state value.");
                    }
                    if (! encodedReference) {
                        this.#value(value);
                    }
                }
                entries.set(entry.key, entry);
            }
            if (state.playerKey !== undefined && state.playerKey !== null &&
                (typeof state.playerKey !== "string" || entries.get(state.playerKey)?.kind !== "entity" ||
                    entries.get(state.playerKey).retired || entries.get(state.playerKey).entityId && entries.get(state.playerKey).entityId !== "player")) {
                fail("STATE_FORMAT", "Invalid saved player identity.");
            }
            if (state.playerKey && entityKeys.has("@player") && entityKeys.get("@player") !== state.playerKey) {
                fail("STATE_FORMAT", "Conflicting saved player identities.");
            }
            return entries;
        }

        #validateSavedEntityNames(state, entries, createMissing, retireMissing = false) {
            const currentPlayer = this.#playerReference && references.get(this.#playerReference);
            const savedPlayer = state.playerKey ?? [...entries.values()].find(entry => entry.entityId === "player")?.key;
            if (savedPlayer && currentPlayer && savedPlayer !== currentPlayer.key) fail("STATE_FORMAT", "Saved player conflicts with the runtime player identity.");
            if (savedPlayer && this.#records.has(savedPlayer) && this.#records.get(savedPlayer).kind !== "entity") fail("STATE_FORMAT", "Saved player is not a runtime entity.");
            const names = new Map();
            for (const entry of entries.values()) {
                const record = this.#records.get(entry.key);
                if (record?.kind === "entity" && (entry.kind !== "entity" || record.mapId !== (entry.mapId ?? null) ||
                    currentPlayer === record && entry.entityId && entry.entityId !== "player")) {
                    fail("STATE_FORMAT", "Saved entity scope conflicts with its runtime identity.");
                }
                if (entry.kind !== "entity" || entry.entityId == null || entry.entityId === "player" || entry.active === false || entry.retired ||
                    !record && !createMissing) continue;
                names.set(`${entry.mapId}\u0000${entry.entityId}`, entry.key);
            }
            for (const record of this.#records.values()) {
                if (retireMissing || record.kind !== "entity" || entries.has(record.key) || !record.active || record.retired || !record.entityId) continue;
                const existing = names.get(`${record.mapId}\u0000${record.entityId}`);
                if (existing && existing !== record.key) fail("STATE_FORMAT", "Saved entity scope conflicts with a live script ID.");
            }
            return savedPlayer;
        }

        #rebuildEntityNames() {
            this.#entities.clear();
            for (const record of this.#records.values()) {
                if (record.kind === "entity" && record.active && !record.retired) {
                    this.#claimEntityName(record);
                }
            }
        }

        validateState(state, options = {}) {
            const entries = this.#stateEntries(state);
            this.#validateSavedEntityNames(state, entries, options.createMissing === true, options.retireMissingEntities === true);
            return true;
        }

        importState(state, options = {}) {
            if (this.#running) fail("REENTRANCY", "Cannot restore state during execution.");
            const entries = this.#stateEntries(state);
            const savedPlayer = this.#validateSavedEntityNames(state, entries, options.createMissing === true, options.retireMissingEntities === true);
            if (options.createMissing === true) {
                for (const entry of entries.values()) {
                    if (this.#records.has(entry.key)) {
                        continue;
                    }
                    const reference = this.createScope(entry.key, {
                        kind: entry.kind,
                        mapId: entry.mapId ?? null,
                        entityId: null,
                    });
                    this.unload(reference);
                }
            }
            const decode = value => {
                const encodedReference = value && typeof value === "object" &&
                    ! Array.isArray(value) &&
                    Object.keys(value).length === 1 &&
                    typeof value.referenceKey === "string";
                if (! encodedReference) {
                    return value;
                }
                const target = this.#records.get(value.referenceKey);
                return target && ! target.destroyed
                    ? target.reference : false;
            };
            const replacements = [];
            let missingScopes = 0;
            for (const entry of entries.values()) {
                const record = this.#records.get(entry.key);
                if (! record || record.destroyed || record.kind !== entry.kind) {
                    ++missingScopes;
                    continue;
                }
                const variables = new Map();
                for (const [name, encoded] of
                    Object.entries(entry.variables)) {
                    variables.set(name, this.#value(decode(encoded)));
                }
                replacements.push({ record, variables, creationOrder: entry.creationOrder, entry });
            }
            const restoredRecords = new Set(replacements.filter(entry => entry.creationOrder !== undefined).map(entry => entry.record));
            const usedOrders = new Set(replacements.filter(entry => entry.creationOrder !== undefined).map(entry => entry.creationOrder));
            let nextOrder = Math.max(this.#nextEntityCreationOrder, state.nextEntityCreationOrder ?? 1);
            for (const order of usedOrders) nextOrder = Math.max(nextOrder, order + 1);
            // Unsaved scopes may still exist when importing only part of a
            // session. Keep their identities while avoiding ordinal collisions.
            const retainedOrders = new Map();
            for (const record of this.#records.values()) {
                if (record.kind !== "entity" || restoredRecords.has(record)) continue;
                let order = record.creationOrder;
                if (usedOrders.has(order)) {
                    if (nextOrder >= Number.MAX_SAFE_INTEGER) fail("STATE_FORMAT", "Entity creation order limit exceeded during restoration.");
                    order = nextOrder++;
                }
                retainedOrders.set(record, order);
                usedOrders.add(order);
            }
            for (const { record, variables, creationOrder, entry } of replacements) {
                record.variables = variables;
                record.temporary.clear();
                if (creationOrder !== undefined) record.creationOrder = creationOrder;
                if (record.kind === "entity") {
                    record.entityId = entry.entityId ?? null;
                    record.retired = entry.retired === true;
                    if (entry.active === false || record.retired) {
                        if (record.active) this.#cancelFor(record.reference);
                        record.active = false;
                    }
                }
            }
            if (savedPlayer) this.#playerReference = this.#records.get(savedPlayer)?.reference ?? this.#playerReference;
            if (options.retireMissingEntities === true) {
                for (const record of this.#records.values()) {
                    if (record.kind !== "entity" || entries.has(record.key) || record.reference === this.#playerReference) continue;
                    this.#cancelFor(record.reference);
                    record.active = false;
                    record.retired = true;
                }
            }
            this.#rebuildEntityNames();
            for (const [record, order] of retainedOrders) record.creationOrder = order;
            this.#nextEntityCreationOrder = nextOrder;
            this.#random.restore(state.randomState);
            return {
                restoredScopes: replacements.length,
                missingScopes,
            };
        }

        evaluateFunction(program, functionName, args, context = {}) {
            if (! Array.isArray(args)) {
                fail("FUNCTION_ARGUMENTS", "Function arguments must be an array.");
            }
            const result = this.run(program, functionName, context, args);
            if (result.suspended) {
                fail("IMPURE_FUNCTION", "Pure function unexpectedly suspended.");
            }
            return result;
        }

        run(program, handlerName, context = {}, functionArguments = null) {
            if (this.#running) {
                fail("REENTRANCY", "Cannot run a nested host invocation.");
            }
            if (! compiledPrograms.has(program)) {
                fail("PROGRAM", "Run a program returned by BAStard.compile.");
            }
            if (program.helperIdentity !== this.#helpers.identity) {
                fail("HELPER_VERSION", "Compiled helper registry does not match runtime.");
            }
            const owner = this.#record(context.owner);
            const scopes = Object.assign(Object.create(null), context.scopes ?? {});
            for (const [name, reference] of Object.entries(scopes)) {
                if (! SCOPES.has(name) || this.#record(reference).kind !== name) {
                    fail("SCOPE_BINDING", `Invalid binding for '${name}'.`);
                }
            }
            if (SCOPES.has(owner.kind) && ! hasOwn(scopes, owner.kind)) {
                scopes[owner.kind] = context.owner;
            }
            const mapId = context.mapId ?? owner.mapId ??
                (scopes.map ? this.#record(scopes.map).key : null);
            const bindings = context.entities ?? {};
            // Capture per invocation, including resumptions. Host facts never
            // fall back to authored variables with these names.
            const entityReference = reference => this.exists(reference) &&
                this.#record(reference).kind === "entity" ? reference : false;
            const eventFact = name => scopes.event
                ? this.#record(scopes.event).properties.get(name) ?? false : false;
            const contextualReferences = Object.freeze(Object.fromEntries(
                [...CONTEXTUAL_REFERENCES].map(name => [name, entityReference(
                    context.contextualReferences?.[name] ?? (eventFact(name) ||
                        (name === "entity" ? context.owner : false)))])));
            for (const [id, reference] of Object.entries(bindings)) {
                if (! /^[A-Za-z_][A-Za-z0-9_-]*$/.test(id) ||
                    this.#record(reference).kind !== "entity") {
                    fail("ENTITY_BINDING", "Invalid explicit entity binding.");
                }
            }
            const result = {
                value: false, returned: false, operations: 0,
                output: [], logs: [], trace: [],
            };
            let actionOperations = 0;
            let currentSource = null;
            const tick = (source, cost = 1) => {
                currentSource = source;
                if (context.executionBudget && (context.executionBudget.remaining -= cost) < 0) {
                    fail("MOVEMENT_BUDGET", "Movement tick script budget exceeded.", source);
                }
                result.operations += cost;
                if ((actionOperations += cost) > this.#configuration.maxOperations) {
                    fail("OPERATION_LIMIT", "Invocation operation budget exceeded.", source);
                }
            };
            const log = (level, message, code, source) => {
                const entry = Object.freeze({ level, message, code, source });
                result.logs.push(entry);
                this.#onLog?.(entry, context.helperContext?.origin);
            };
            const resolve = target => {
                if (! target) {
                    return context.owner;
                }
                if (target.kind === "scope") {
                    return scopes[target.name] ?? false;
                }
                const reference = target.id === "player" ? this.#playerReference ?? bindings.player :
                    this.#entities.get(mapId)?.get(target.id);
                return this.exists(reference) ? reference : false;
            };
            const accessTarget = (node, frame) => {
                const reference = !node.target || ["scope", "reference"].includes(node.target.kind)
                    ? resolve(node.target) : evaluate(node.target, frame);
                if (node.declaredScope && !this.exists(reference))
                    fail("SCOPE_UNAVAILABLE", `Scope '${node.target.name === "visit" ? "map visit" : node.target.name}' is unavailable in this invocation.`, node.source);
                return reference;
            };
            const read = (node, frame) => {
                if (node.kind === "variable" && frame.parameters.has(node.name)) {
                    return frame.parameters.get(node.name);
                }
                if (node.kind === "variable" && frame.locals.has(node.name)) {
                    return frame.locals.get(node.name);
                }
                const reference = accessTarget(node, frame);
                if (node.variableOnly || node.hostOnly) {
                    return this.exists(reference)
                        ? this.#record(reference)[node.hostOnly ? "properties" : "variables"]
                            .get(node.name) ?? false : false;
                }
                return this.get(reference, node.name);
            };
            const destination = (node, frame, operation, value) => {
                if (node.kind === "variable" && frame.parameters.has(node.name)) {
                    if (operation === "temporary") {
                        fail("PARAMETER_LIFETIME", "Parameters already have call lifetime.",
                            node.source);
                    }
                    frame.parameters.set(node.name,
                        operation === "clear" ? false : this.#value(value));
                    return;
                }
                if (LOCAL_PLANNING_CONTEXTS.has(handlerName) && node.kind === "variable") {
                    if (operation === "temporary") return;
                    frame.locals.set(node.name,
                        operation === "clear" ? false : this.#value(value));
                    return;
                }
                const reference = accessTarget(node, frame);
                if (PLANNING_EVENT_CONTEXTS.has(handlerName) && reference !== context.owner) {
                    fail("HELPER_CONTEXT", "Planning may update only the owner's AI memory.",
                        node.source);
                }
                const record = this.#record(reference, true, node.source);
                if (! node.variableOnly && record.properties.has(node.name)) {
                    fail("READ_ONLY_PROPERTY", `Host property '${node.name}' is read-only.`,
                        node.source);
                }
                if (operation === "clear") {
                    record.variables.delete(node.name);
                } else if (operation === "temporary") {
                    record.temporary.add(node.name);
                } else {
                    if (node.variableOnly) {
                        record.variables.set(node.name, this.#value(value));
                    } else {
                        this.set(reference, node.name, value);
                    }
                }
            };
            const isEntity = value => {
                const record = references.get(value);
                return !! record && record.runtime === this &&
                    record.kind === "entity";
            };
            const validType = (value, type) => {
                switch (type) {
                    case "integer": {
                        return Number.isSafeInteger(value);
                    }
                    case "number": {
                        return typeof value === "number" &&
                            Number.isFinite(value);
                    }
                    case "string": {
                        return typeof value === "string";
                    }
                    case "boolean": {
                        return typeof value === "boolean";
                    }
                    case "scalarOrFalse": {
                        return ["string", "boolean"].includes(typeof value) ||
                            typeof value === "number" && Number.isFinite(value);
                    }
                    case "entity": {
                        return isEntity(value);
                    }
                    case "entityOrFalse": {
                        return value === false || isEntity(value);
                    }
                    case "member":
                    case "memberOrFalse":
                    case "actionOrFalse": {
                        if (value === false) {
                            return type.endsWith("OrFalse");
                        }
                        const record = references.get(value);
                        const kind = type.startsWith("member")
                            ? "member" : "action";
                        return Boolean(record &&
                            record.runtime === this &&
                            record.kind === kind &&
                            this.exists(value));
                    }
                    case "stringOrFalse": {
                        return value === false ||
                            typeof value === "string";
                    }
                    case "numberOrFalse": {
                        return value === false ||
                            typeof value === "number" &&
                            Number.isFinite(value);
                    }
                    default: {
                        return false;
                    }
                }
            };
            const evaluateNode = (node, frame) => {
                switch (node.kind) {
                    case "literal": return node.value;
                    case "contextualReference": return entityReference(contextualReferences[node.name]);
                    case "variable":
                    case "access": return read(node, frame);
                    case "reference": return resolve(node);
                    case "presence": {
                        const reference = accessTarget(node.value, frame);
                        const record = this.exists(reference) ? this.#record(reference) : null;
                        const present = node.value.kind === "variable" &&
                            (frame.parameters.has(node.value.name) ||
                                frame.locals.has(node.value.name)) ||
                            (node.value.variableOnly
                                ? record?.variables.has(node.value.name)
                                : node.value.hostOnly ? record?.properties.has(node.value.name)
                                    : this.has(reference, node.value.name));
                        return node.negate ? ! present : Boolean(present);
                    }
                    case "string": {
                        let value = "";
                        for (const part of node.parts) {
                            value += typeof part === "string" ? part :
                                display(evaluate(part, frame));
                            if (value.length > this.#configuration.maxStringLength) {
                                fail("STRING_LIMIT", "String is too long.", node.source);
                            }
                        }
                        return value;
                    }
                    case "native": {
                        const descriptor = this.#helpers.get(node.id);
                        const prohibited = ! descriptor.contexts.includes("*") &&
                            ! descriptor.contexts.includes(handlerName) ||
                            (descriptor.kind === "command" || descriptor.capability === "sequences") &&
                            PURE_EVENT_CONTEXTS.has(handlerName) ||
                            (descriptor.suspends || descriptor.capability === "sequences" && descriptor.kind === "command") &&
                            program.synchronousHandlers.has(handlerName);
                        if (prohibited) {
                            const message = descriptor.suspends &&
                                program.synchronousHandlers.has(handlerName)
                                ? `${descriptor.phrase} is not available in ` +
                                    `${handlerName} because ${handlerName} is ` +
                                    "synchronous."
                                : descriptor.kind === "command" &&
                                    PURE_EVENT_CONTEXTS.has(handlerName)
                                    ? `${descriptor.phrase} is not available in ` +
                                        `planning callback '${handlerName}'.`
                                    : "Helper is not allowed in this event.";
                            fail("HELPER_CONTEXT", message, node.source);
                        }
                        const args = node.args.map((argument, index) => {
                            if (argument.kind !== "duration") {
                                return evaluate(argument, frame);
                            }
                            const parameter = descriptor.parameters[index];
                            const amount = evaluate(argument.value, frame);
                            if (typeof amount !== "number" ||
                                ! Number.isFinite(amount)) {
                                fail("HELPER_ARGUMENT", `Invalid ${parameter.name} ` +
                                    `for ${descriptor.phrase}.`, argument.source);
                            }
                            const convertedMs = amount * argument.factor;
                            const roundedMs = parameter.type === "integer"
                                ? Math.round(convertedMs) : convertedMs;
                            const minimumMs = parameter.minimum ?? -Infinity;
                            const maximumMs = parameter.maximum ?? Infinity;
                            const clampedMs = Math.min(maximumMs,
                                Math.max(minimumMs, roundedMs));
                            if (clampedMs !== roundedMs) {
                                log("warn", `${descriptor.phrase}: ${parameter.name} ` +
                                    `(${amount} ${argument.unit}) is outside the ` +
                                    `allowed range; clamped to ${clampedMs} milliseconds.`,
                                    "DURATION_CLAMPED", argument.source);
                            }
                            return clampedMs;
                        });
                        descriptor.parameters.forEach((parameter, index) => {
                            const value = args[index];
                            const valid = validType(value, parameter.type) &&
                                (parameter.minimum === undefined ||
                                    value >= parameter.minimum) &&
                                (parameter.maximum === undefined ||
                                    value <= parameter.maximum);
                            if (! valid) {
                                fail("HELPER_ARGUMENT",
                                    `Invalid ${parameter.name} for ` +
                                    `${descriptor.phrase}.`,
                                    node.args[index].source);
                            }
                        });
                        const helperContext = { timers: this.#timers,
                            ...context.helperContext };
                        const missingService = descriptor.capability &&
                            ! helperContext[descriptor.capability];
                        if (missingService) {
                            fail("HELPER_CAPABILITY", `Missing ${descriptor.capability} service.`,
                                node.source);
                        }
                        const entityExists = reference => {
                            const record = references.get(reference);
                            return isEntity(reference) && this.exists(reference) &&
                                (reference === this.#playerReference || record.mapId === mapId ||
                                    Object.values(bindings).includes(reference));
                        };
                        const value = this.#helpers.invoke(node.id, args,
                            Object.freeze({ ...helperContext,
                                owner: context.owner, event: handlerName,
                                contextualReferences,
                                consumeOperations: cost => {
                                    if (!Number.isSafeInteger(cost) || cost < 0) fail("OPERATION_LIMIT", "Invalid helper operation cost.", node.source);
                                    tick(node.source, cost);
                                },
                                omittedParameters: Object.freeze(descriptor.parameters.filter((parameter, index) =>
                                    node.args[index]?.omitted).map(parameter => parameter.name)),
                                lockInput: Boolean(node.lockInput), source: node.source, entityExists,
                                entityProperty: (reference, name) =>
                                    entityExists(reference) ? this.get(reference, name) : false,
                            }));
                        if (descriptor.suspends &&
                            value && typeof value.then === "function") {
                            return value;
                        }
                        if (! validType(value, descriptor.returns)) {
                            fail("HELPER_RESULT", "Helper returned an invalid value.", node.source);
                        }
                        return this.#value(value);
                    }
                    case "invoke": {
                        const args = node.args.map(argument => evaluate(argument, frame));
                        const execution = execute.call(this, program.functions[node.name],
                            args, frame.depth + 1).next();
                        if (! execution.done) {
                            fail("SUSPENDING_EXPRESSION",
                                "Suspending calls must be statements.", node.source);
                        }
                        return execution.value.value;
                    }
                    case "unary": {
                        const value = evaluate(node.value, frame);
                        if (node.operator === "not") {
                            return ! truth(value);
                        }
                        if (node.operator === "exists") {
                            return this.exists(value);
                        }
                        if (node.operator === "~") {
                            return ~bitWord(value, node.source);
                        }
                        const numeric = number(value, node.source);
                        return finite(node.operator === "-" ? -numeric : numeric,
                            node.source);
                    }
                    case "binary": {
                        const left = evaluate(node.left, frame);
                        if (node.operator === "and") {
                            return truth(left) && truth(evaluate(node.right, frame));
                        }
                        if (node.operator === "or") {
                            return truth(left) || truth(evaluate(node.right, frame));
                        }
                        const value = binary(node.operator, left,
                            evaluate(node.right, frame), node.source);
                        return node.negate ? ! value : value;
                    }
                    default: fail("INTERNAL_EXPRESSION", "Unknown expression.", node.source);
                }
            };
            let evaluationDepth = 0;
            const evaluate = (node, frame) => {
                tick(node.source);
                if (++evaluationDepth > MAX_DEPTH) {
                    --evaluationDepth;
                    fail("EVALUATION_DEPTH", "Combined expression and call nesting is too deep.",
                        node.source);
                }
                try {
                    return evaluateNode(node, frame);
                } finally {
                    --evaluationDepth;
                }
            };
            const execute = function* (routine, args, depth) {
                if (depth > this.#configuration.maxCallDepth) {
                    fail("CALL_DEPTH", "Function call depth exceeded.", currentSource);
                }
                for (const [name, kind] of Object.entries(routine.bindings ?? {})) {
                    if (!this.exists(scopes[kind]))
                        fail("SCOPE_UNAVAILABLE", `Scope '${kind === "visit" ? "map visit" : kind}' is unavailable in this invocation.`, routine.bindingSources[name]);
                }
                const frame = {
                    locals: new Map(),
                    parameters: new Map(routine.parameters.map((name, index) =>
                        [name, args[index]])),
                    loops: new Map(), depth,
                };
                let pointer = 0;
                const menus = new Map();
                try {
                    while (pointer < routine.instructions.length) {
                        for (const [start, session] of [...menus].reverse()) {
                            const leftMenu = pointer < start ||
                                pointer >= routine.instructions[start].end;
                            if (leftMenu) {
                                session.close();
                                menus.delete(start);
                            }
                        }
                        const instruction = routine.instructions[pointer];
                        tick(instruction.source);
                        if (context.trace) {
                            result.trace.push({
                                routine: routine.name, depth, pointer,
                                op: instruction.op, source: instruction.source,
                            });
                        }
                        ++pointer;
                        switch (instruction.op) {
                            case "roll": {
                                if (functionInvocation || LOCAL_PLANNING_CONTEXTS.has(handlerName) || handlerName === "savePlan") {
                                    fail("RANDOM_CONTEXT", "Random values are unavailable in " +
                                        "deterministic callbacks.", instruction.source);
                                }
                                const value = instruction.probability
                                    ? this.#random.percent(evaluate(instruction.probability, frame))
                                    : this.#random.between(evaluate(instruction.minimum, frame),
                                        evaluate(instruction.maximum, frame),
                                        evaluate(instruction.precision, frame));
                                destination(instruction.destination, frame, "set", value);
                                break;
                            }
                            case "set":
                                destination(instruction.destination, frame, "set",
                                    evaluate(instruction.value, frame));
                                break;
                            case "clear":
                            case "temporary":
                                destination(instruction.destination, frame, instruction.op);
                                break;
                            case "increment":
                            case "decrement": {
                                const value = binary(instruction.op === "increment" ?
                                    "+" : "-", read(instruction.destination, frame),
                                evaluate(instruction.value, frame), instruction.source);
                                destination(instruction.destination, frame, "set", value);
                                break;
                            }
                            case "menu": {
                                const service = context.helperContext?.menus;
                                if (typeof service?.open !== "function") {
                                    fail("HELPER_CAPABILITY", "Missing menu service.",
                                        instruction.source);
                                }
                                const definition = {
                                    title: instruction.title
                                        ? display(evaluate(instruction.title, frame))
                                        : undefined,
                                    text: instruction.text
                                        ? display(evaluate(instruction.text, frame))
                                        : "",
                                    options: instruction.options.map(option => ({
                                        label: display(evaluate(option.label, frame)),
                                        description: option.description
                                            ? display(evaluate(option.description, frame))
                                            : "",
                                    })),
                                };
                                if (instruction.portrait) {
                                    const portrait = evaluate(instruction.portrait, frame);
                                    if (portrait !== false && typeof portrait !== "string") {
                                        fail("HELPER_ARGUMENT", "Portrait must be " +
                                            "an animation name or false.", instruction.source);
                                    }
                                    definition.portrait = portrait || null;
                                }
                                const start = pointer - 1;
                                let session = menus.get(start);
                                if (!session) {
                                    session = service.open(definition, () => task.cancel());
                                    menus.set(start, session);
                                }
                                const completion = session?.next?.(definition);
                                if (!completion || typeof completion.then !== "function") {
                                    fail("HELPER_RESULT", "Menu must return a promise.",
                                        instruction.source);
                                }
                                const selected = yield completion;
                                // Each player selection starts a bounded action.
                                actionOperations = 0;
                                if (selected === false) {
                                    session.close();
                                    menus.delete(start);
                                    pointer = instruction.end;
                                } else if (Number.isInteger(selected) &&
                                    selected >= 0 && selected < instruction.options.length) {
                                    pointer = instruction.options[selected].target;
                                } else {
                                    fail("HELPER_RESULT", "Invalid menu selection.",
                                        instruction.source);
                                }
                                break;
                            }
                            case "menuExit": {
                                menus.get(instruction.start)?.close();
                                menus.delete(instruction.start);
                                pointer = routine.instructions[instruction.start].end;
                                break;
                            }
                            case "dialogue": {
                                const service = context.helperContext?.dialogue;
                                const method = instruction.input ? "input" : "present";
                                if (typeof service?.[method] !== "function") {
                                    fail("HELPER_CAPABILITY",
                                        "Missing dialogue service.", instruction.source);
                                }
                                const message = display(evaluate(instruction.value, frame));
                                const labels = instruction.options?.map(option =>
                                    display(evaluate(option.label, frame))) ?? null;
                                const descriptions = instruction.options?.map(option =>
                                    option.description
                                        ? display(evaluate(option.description, frame)) : ""
                                ) ?? null;
                                const completion = service[method](message, labels,
                                    descriptions);
                                if (! completion || typeof completion.then !== "function") {
                                    fail("HELPER_RESULT", "Dialogue must return a promise.",
                                        instruction.source);
                                }
                                const selected = yield completion;
                                if (instruction.input) {
                                    const validInput = selected === false ||
                                        typeof selected === "string";
                                    if (! validInput) {
                                        fail("HELPER_RESULT", "Invalid text input result.",
                                            instruction.source);
                                    }
                                    destination(instruction.destination, frame,
                                        "set", selected);
                                } else if (labels) {
                                    if (selected === false) {
                                        pointer = instruction.cancelTarget;
                                    } else if (Number.isInteger(selected) &&
                                        selected >= 0 && selected < labels.length) {
                                        pointer = instruction.options[selected].target;
                                    } else {
                                        fail("HELPER_RESULT", "Invalid choice result.",
                                            instruction.source);
                                    }
                                } else if (selected !== "completed" &&
                                    selected !== "cancelled") {
                                    fail("HELPER_RESULT", "Invalid dialogue result.",
                                        instruction.source);
                                }
                                break;
                            }
                            case "print": {
                                const message = display(evaluate(instruction.value, frame));
                                result.output.push(message);
                                this.#onPrint?.(message, context.helperContext?.origin);
                                break;
                            }
                            case "log":
                                log(instruction.level,
                                    display(evaluate(instruction.value, frame)),
                                    "SCRIPT_LOG", instruction.source);
                                break;
                            case "call": {
                                let value;
                                if (instruction.call.kind === "invoke") {
                                    const call = instruction.call;
                                    const args = call.args.map(argument =>
                                        evaluate(argument, frame));
                                    const nested = yield* execute.call(this,
                                        program.functions[call.name], args, depth + 1);
                                    value = nested.value;
                                } else {
                                    value = evaluate(instruction.call, frame);
                                    if (value && typeof value.then === "function") {
                                        value = yield value;
                                        const descriptor = this.#helpers.get(
                                            instruction.call.id);
                                        const completionHelper = [
                                            "playViewportOverlay", "waitDuration",
                                            "playPortrait",
                                        ].includes(descriptor.id);
                                        const validResult = validType(value,
                                            descriptor.returns) && (! completionHelper ||
                                            ["completed", "cancelled", "replaced",
                                                "failed"].includes(value));
                                        if (! validResult) {
                                            fail("HELPER_RESULT",
                                                "Invalid asynchronous helper result.",
                                                instruction.source);
                                        }
                                    }
                                }
                                if (instruction.destination) {
                                    destination(instruction.destination, frame, "set", value);
                                }
                                break;
                            }
                            case "return":
                                return { value: evaluate(instruction.value, frame), returned: true };
                            case "jumpIfFalse":
                                if (! truth(evaluate(instruction.condition, frame))) {
                                    pointer = instruction.target;
                                }
                                break;
                            case "jump":
                                pointer = instruction.target;
                                break;
                            case "loopStart": {
                                const requested = number(evaluate(instruction.count, frame),
                                    instruction.source);
                                if (! Number.isSafeInteger(requested) || requested < 0) {
                                    fail("LOOP_COUNT", "Loop count must be a nonnegative safe integer.",
                                        instruction.source);
                                }
                                const count = Math.min(requested,
                                    this.#configuration.maxLoopIterations);
                                if (count === 0) {
                                    pointer = instruction.end;
                                    if (requested > 0) {
                                        log("warn", "Loop reached its configured iteration ceiling.",
                                            "LOOP_LIMIT", instruction.source);
                                    }
                                } else {
                                    frame.loops.set(instruction.id, {
                                        remaining: count, limited: requested > count,
                                    });
                                }
                                break;
                            }
                            case "loopNext": {
                                const loop = frame.loops.get(instruction.id);
                                if (--loop.remaining > 0) {
                                    pointer = instruction.body;
                                } else {
                                    frame.loops.delete(instruction.id);
                                    if (loop.limited) {
                                        log("warn", "Loop reached its configured iteration ceiling.",
                                            "LOOP_LIMIT", instruction.source);
                                    }
                                }
                                break;
                            }
                            case "loopBreak":
                                frame.loops.delete(instruction.id);
                                pointer = instruction.target;
                                break;
                            default: fail("INTERNAL_INSTRUCTION", "Unknown instruction.",
                                instruction.source);
                        }
                    }
                    return { value: false, returned: false };
                } catch (error) {
                    if (error instanceof ScriptError) {
                        error.frames.push({ routine: routine.name, depth });
                    }
                    throw error;
                } finally {
                    for (const session of [...menus.values()].reverse()) {
                        session?.close?.();
                    }
                }
            };
            const functionInvocation = functionArguments !== null;
            const routines = functionInvocation
                ? program.functions : program.handlers;
            const routine = routines[handlerName];
            if (! hasOwn(routines, handlerName)) {
                if (functionInvocation) {
                    fail("UNKNOWN_FUNCTION",
                        `Unknown function '${handlerName}'.`);
                }
                log("warn", `Handler '${handlerName}' is not implemented.`,
                    "MISSING_HANDLER", null);
                return result;
            }
            if (functionInvocation && ! routine.pure) {
                fail("IMPURE_FUNCTION",
                    `Function '${handlerName}' is not pure.`);
            }
            if (functionInvocation &&
                functionArguments.length !== routine.parameters.length) {
                fail("FUNCTION_ARGUMENTS",
                    `Function '${handlerName}' needs ` +
                    `${routine.parameters.length} arguments.`);
            }
            const arguments_ = functionInvocation
                ? functionArguments.map(value => this.#value(value)) : [];
            const execution = execute.call(this, routine, arguments_, 0);
            let resolveCompletion;
            let rejectCompletion;
            const task = {
                active: true, waiting: null,
                references: new Set([context.owner, ...Object.values(scopes),
                    ...Object.values(bindings), ...(context.cancellationScopes ?? [])]),
                cancel: () => {
                    if (! task.active) {
                        return;
                    }
                    task.active = false;
                    task.waiting?.cancel?.();
                    execution.return();
                    this.#pending.delete(task);
                    result.suspended = false;
                    result.cancelled = true;
                    resolveCompletion?.(result);
                },
            };
            Object.defineProperty(result, "cancel", { value: () => task.cancel() });
            const step = value => {
                if (context.isValid && ! context.isValid()) {
                    task.cancel();
                    return;
                }
                this.#running = true;
                try {
                    const next = execution.next(value);
                    if (next.done) {
                        Object.assign(result, next.value);
                        task.active = false;
                        this.#pending.delete(task);
                        if (resolveCompletion) {
                            result.suspended = false;
                            resolveCompletion(result);
                        }
                        return;
                    }
                    task.waiting = next.value;
                    if (! resolveCompletion) {
                        result.suspended = true;
                        result.completion = new Promise((resolve, reject) => {
                            resolveCompletion = resolve;
                            rejectCompletion = reject;
                        });
                        this.#pending.add(task);
                    }
                    Promise.resolve(next.value).then(outcome => {
                        if (task.active) {
                            step(outcome);
                        }
                    }, () => {
                        if (task.active) {
                            step("failed");
                        }
                    });
                } catch (error) {
                    task.active = false;
                    this.#pending.delete(task);
                    const diagnostic = error instanceof ScriptError ? error :
                        new ScriptError("HOST_ERROR", "Host callback failed.",
                            currentSource);
                    diagnostic.source ??= currentSource;
                    diagnostic.execution = result;
                    if (rejectCompletion) {
                        result.suspended = false;
                        rejectCompletion(diagnostic);
                    } else {
                        throw diagnostic;
                    }
                } finally {
                    this.#running = false;
                    context.onBoundary?.();
                }
            };
            step();
            return result;
        }
    }

    return Object.freeze({ VERSION, STATE_VERSION, compile, diagnose, tokenize, Runtime,
        ScriptError, Random, hostFacts, engineOnlyEntityEvents, contextualReferenceNames: Object.freeze([...CONTEXTUAL_REFERENCES]),
        HelperRegistry, helperRegistry, syntaxPhrases, completionKinds });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = BAStard;
}
