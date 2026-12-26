"use strict";

/** Compiled programs belong to runtime memory, independently of saved source. */
class BAStardProgramCache {
    #entries = new WeakMap();
    #compiler;
    #scripts;
    helperRegistry;

    constructor(compiler, scripts, registry = null) {
        this.#compiler = compiler ?? (typeof BAStard !== "undefined"
            ? BAStard : require("./BAStard.js"));
        this.helperRegistry = registry ?? this.#compiler.helperRegistry;
        this.#scripts = scripts ?? (typeof ObjectScripts !== "undefined"
            ? ObjectScripts : require("./ObjectScripts.js"));
    }

    clear() {
        this.#entries = new WeakMap();
    }

    invalidate(owner) {
        this.#entries.delete(owner);
    }

    get(owner, sourceName = "object", defaults = null, defaultName = null,
        libraries = [], options = {}) {
        const ownerIsValid = owner !== null &&
            typeof owner === "object" && ! Array.isArray(owner);
        if (! ownerIsValid) {
            throw new TypeError("A script owner must be an object.");
        }
        let scripts;
        let defaultScripts;
        try {
            scripts = this.#scripts.fromData(
                owner.scripts, `${sourceName}.scripts`
            );
            defaultScripts = defaults ? this.#scripts.fromData(
                defaults.scripts, `${sourceName}.definition.scripts`
            ) : null;
        } catch (error) {
            this.invalidate(owner);
            return this.#failure(error, sourceName);
        }
        const events = Object.entries(scripts.events).sort(
            ([first], [second]) => first < second ? -1 : first > second ? 1 : 0
        );
        const collisions = [...new Set([owner, defaults].flatMap(object =>
            Object.keys(object?.variables ?? {}).filter(name =>
                this.#compiler.contextualReferenceNames?.includes(name.toLowerCase()))))].sort();
        // Exact source identity avoids hash collisions and detects in-place edits.
        const signature = JSON.stringify([
            this.#compiler.VERSION, this.helperRegistry?.identity, sourceName, scripts.common.source, events,
            defaultScripts,
            defaults?.id, defaultName, libraries,
            options.synchronousHandlers ?? [], options.mechanicsHandlers ?? [],
            collisions,
        ]);
        const previous = this.#entries.get(owner);
        if (previous?.signature === signature) {
            return previous.result;
        }

        let result;
        let definition;
        try {
            if (collisions.length) {
                throw new this.#compiler.ScriptError("CONTEXTUAL_REFERENCE_READ_ONLY",
                    `Rename authored variable(s) ${collisions.join(", ")}: entity, actor and target are read-only contextual references.`);
            }
            const sourceNames = {
                functions: `${sourceName}:functions`,
                handlers: Object.fromEntries(events.map(([name]) =>
                    [name, sourceName.startsWith("viewportOverlay:")
                        ? `${sourceName}:event:${name}`
                        : `${sourceName}:${name}`])),
            };
            if (defaultScripts) {
                scripts = this.#resolve(scripts, defaultScripts, sourceName,
                    defaultName ?? `entityDefinition:${defaults.id}`, sourceNames);
            }
            definition = {
                sourceName,
                sourceNames,
                helperRegistry: this.helperRegistry,
                functionUnits: [...libraries, {
                    source: scripts.common.source, name: sourceNames.functions,
                }],
                handlers: Object.fromEntries(Object.entries(scripts.events).map(
                    ([name, script]) => [name, script.source]
                )),
                synchronousHandlers: options.synchronousHandlers,
                mechanicsHandlers: options.mechanicsHandlers,
            };
            const program = this.#compiler.compile(definition);
            result = Object.freeze({
                program, diagnostics: Object.freeze([]),
            });
        } catch (error) {
            const errors = definition && typeof this.#compiler.diagnose === "function"
                ? this.#compiler.diagnose(definition, error) : [error];
            result = this.#failure(errors, sourceName);
        }
        this.#entries.set(owner, { signature, result });
        return result;
    }

    #resolve(scripts, defaults, sourceName, defaultName, sourceNames) {
        const select = (override, fallback, section) => {
            if (! override) {
                return fallback;
            }
            // We use the lexer so comment markers inside strings stay code.
            let tokens;
            try {
                tokens = this.#compiler.tokenize(
                    override.source, `${sourceName}:${section}`
                );
            } catch (error) {
                if (! (error instanceof this.#compiler.ScriptError)) throw error;
                // Keep invalid overrides for the diagnostic pass; do not let a
                // lexical error here prevent checking the remaining sections.
                return override;
            }
            const hasCode = tokens.some(token => token.kind !== "eof");
            if (! hasCode && fallback) {
                if (section === "functions") {
                    sourceNames.functions = `${defaultName}:functions`;
                } else {
                    sourceNames.handlers[section] = `${defaultName}:${section}`;
                }
            }
            return hasCode ? override : fallback ?? override;
        };
        const events = { ...defaults.events };
        for (const name of Object.keys(events)) {
            if (! Object.hasOwn(scripts.events, name)) {
                sourceNames.handlers[name] = `${defaultName}:${name}`;
            }
        }
        for (const [name, script] of Object.entries(scripts.events)) {
            events[name] = select(script, defaults.events[name], name);
        }
        return {
            common: select(scripts.common, defaults.common, "functions"),
            events,
        };
    }

    #failure(errors, sourceName) {
        const diagnostics = (Array.isArray(errors) ? errors : [errors]).map(error => {
            const expected = error instanceof this.#compiler.ScriptError ||
                error instanceof this.#scripts.DataError;
            if (! expected) throw error;
            return Object.freeze({
                code: error.code,
                message: error.message,
                owner: sourceName,
                source: error.source ? Object.freeze({ ...error.source }) : null,
                path: error.path ?? null,
            });
        });
        return Object.freeze({
            program: null, diagnostics: Object.freeze(diagnostics),
        });
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = BAStardProgramCache;
}
