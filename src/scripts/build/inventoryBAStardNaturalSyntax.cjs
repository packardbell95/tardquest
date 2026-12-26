"use strict";

// Read-only source/package audit. Regenerates two documentation artifacts only.
const fs = require("node:fs/promises");
const path = require("node:path");
const BAStard = require("../engine/Scripting/BAStard.js");
const Zip = require("../TardQuestZipArchive.js");
const root = path.resolve(__dirname, "../..");
const output = "docs/BAStard-natural-syntax-inventory";
const migrations = [
    ["entity exists", "F", "reference exists (entity is also a valid contextual subject)"],
    ["toward entity", "F", "toward reference (entity alone is also a valid contextual target)"],
    ["remove entity after sequence", "F", "remove reference after sequence"],
    ["remove entity", "F", "remove reference (except remove entity environment dynamics and contextual entity removal)"],
    ["ending in", "F", "into result for viewport overlays; portrait grammar is unchanged"],
    ["targetUnavailable", "F", "target unavailable"],
    ["event entity", "B", "entity (context mapping required)"],
    ["event actor", "B", "actor (member/entity conversion required)"],
    ["event target", "B", "target (member/entity conversion required)"],
    ["trigger entity event", "B", 'trigger "name" [on reference]'],
    ["trigger entities at event", "B", 'trigger "name" on entities at x y'],
    ["entity has tag", "C", '[reference is] tagged with "tag"'],
    ["entity with tag", "C", 'entity tagged with "tag"'],
    ["entity home waypoint", "E", "home waypoint of reference"],
    ["entity patrol route", "E", "patrol route of reference"],
    ["entity spawner", "E", "spawner of reference"],
    ["face entity toward", "E", "face [reference] toward cell x y"],
    ["wait sequence task", "E", "wait for task task"],
    ["wait sequence event", "E", "wait for event name within duration milliseconds"],
    ["start waypoint movement", "E", "start moving reference toward waypoint id every duration milliseconds [within timeout milliseconds]"],
    ["start location movement", "E", "start moving reference toward location destination every duration milliseconds [within timeout milliseconds]"],
    ["start entity movement", "E", "start moving reference toward target every duration milliseconds [within timeout milliseconds]"],
    ["spawn entity at waypoint", "E", 'spawn entity "type" at waypoint "id" facing south'],
    ["spawn entity", "E", 'spawn entity "type" at cell x y facing direction'],
    ["set cell particles density", "E", "set cell particle density at x y to value"],
].map(([phrase, phase, replacement]) => ({ phrase, phase, replacement, locations: [] }));
const writes = [];
const packages = [];
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const category = file => file.startsWith("scripts/") ? "implementation" :
    file.startsWith("tests/fixtures/") ? "fixture" : file.startsWith("tests/") ? "test" :
        file.endsWith(".tqworld") || file.includes(".tqworld!") ? "package" : "documentation/data";

function inspect(text, file) {
    for (const migration of migrations) {
        const expression = new RegExp(`\\b${migration.phrase.split(" ").map(escape).join("\\s+")}\\b`, "gi");
        const occurrences = [...text.matchAll(expression)].map(match => {
            const following = text.slice(match.index + match[0].length);
            const line = text.slice(0, match.index).split("\n").length;
            const canonicalException = migration.phrase === "entity exists" && /^\s*(?:then|and|or|end|["'`]|$)/i.test(following) ||
                migration.phrase === "toward entity" && /^\s+every\b/i.test(following) ||
                migration.phrase === "remove entity" && /^\s*(?:environment\s+dynamics\b|after\s+sequence\b|end\b|["'`]|$)/i.test(following) ||
                migration.phrase === "ending in" && /portrait/i.test(text.slice(Math.max(0, match.index - 120), match.index));
            const usage = canonicalException ? "retained canonical contextual/helper/portrait usage" :
                file.startsWith("scripts/") ? "implementation or diagnostic text" :
                file.startsWith("tests/suites/") ? "test source; may intentionally reject retired syntax" :
                /\.(?:md|txt|html)$/.test(file) ? "documentation/history/migration text; not a runnable example" :
                "authored-source review location; lexical match alone does not establish obsolete syntax";
            return { line, usage };
        });
        if (occurrences.length) migration.locations.push({ file, category: category(file),
            lines: occurrences.map(occurrence => occurrence.line), occurrences });
    }
    const expression = /\b(?:set|clear|increment|decrement|into)\s+(?:(?:world|region|map|event|battle|visit)\s+variable\s+)?(entity|actor|target)\b/gi;
    const candidates = [...text.matchAll(expression)].map(match => ({
        name: match[1].toLowerCase(), line: text.slice(0, match.index).split("\n").length,
    }));
    if (candidates.length) writes.push({ file, category: category(file), candidates });
}

async function scan(directory = root) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    const files = [];
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (["node_modules", ".git", ".agents", ".codex", ".aws"].includes(entry.name)) continue;
        const absolute = path.join(directory, entry.name);
        const relative = path.relative(root, absolute).split(path.sep).join("/");
        if (relative.startsWith(output) || absolute === __filename) continue;
        if (entry.isDirectory()) files.push(...await scan(absolute));
        else if (entry.isFile()) files.push({ absolute, relative });
    }
    return files;
}

function scriptSources(value, jsonPath = "$", result = []) {
    if (! value || typeof value !== "object") return result;
    for (const [key, child] of Object.entries(value)) {
        const location = `${jsonPath}[${JSON.stringify(key)}]`;
        if (key === "source" && typeof child === "string") result.push({ location, source: child });
        else if (child && typeof child === "object") scriptSources(child, location, result);
    }
    return result;
}

async function main() {
    const files = await scan();
    let textFiles = 0;
    for (const { absolute, relative } of files) {
        if (relative.endsWith(".tqworld")) {
            const zip = await Zip.open(new Blob([await fs.readFile(absolute)]));
            const scripts = [];
            for (const entry of zip.paths().filter(name => name.endsWith(".json")).sort()) {
                for (const script of scriptSources(JSON.parse(await zip.text(entry)))) {
                    const location = `${relative}!${entry}:${script.location}`;
                    inspect(script.source, location);
                    scripts.push({ entry, jsonPath: script.location,
                        lines: script.source.split("\n").length });
                }
            }
            packages.push({ file: relative, scripts });
        } else if (/\.(?:[cm]?js|json|md|txt|html)$/i.test(relative)) {
            inspect(await fs.readFile(absolute, "utf8"), relative);
            ++textFiles;
        }
    }
    const report = {
        version: BAStard.VERSION,
        scope: "All source text under src excluding dependencies, private tool directories and this audit's own artifacts; every JSON source field in every .tqworld archive.",
        caveats: "Lexical occurrences include implementation strings, prose, negative tests and proposals; they are review locations, not automatic replacements. Package lines are relative to decoded source fields. The spawn entity and face entity toward prefixes also count valid Phase E phrases. Variable writes are collision candidates, not necessarily writes to contextual references.",
        textFiles, packages, helpers: BAStard.helperRegistry.descriptors,
        migrations, contextualWriteCandidates: writes,
    };
    await fs.writeFile(path.join(root, `${output}.json`), JSON.stringify(report, null, 2) + "\n");
    const cell = value => String(value).replaceAll("|", "\\|").replaceAll("\n", " ");
    const parameter = entry => `${entry.name}: ${entry.type}` +
        (Object.hasOwn(entry, "default") ? ` = ${JSON.stringify(entry.default)}` : "") +
        (entry.clause ? ` [${entry.clause.join(" ")}]` : "") +
        (entry.completionKind ? ` → ${entry.completionKind}` : "");
    const lines = [
        "# BAStard natural syntax — Phase A usage inventory", "",
        "Generated with `node scripts/build/inventoryBAStardNaturalSyntax.cjs` from `src/`.", "",
        `BAStard version ${report.version}; ${report.helpers.length} helpers; ${textFiles} text files; ${packages.length} World archives.`, "",
        "See [the JSON inventory](BAStard-natural-syntax-inventory.json) for all file/line occurrences, decoded package script locations, collision candidates, complete grammar trees, bounds, capabilities, completion rules and event contexts. This is a lexical audit: implementation declarations, negative tests, prose and proposals need different treatment from authored executable scripts. Prefix counts overlap for the two spawn forms. No package bytes were rewritten in Phase A.", "",
        "## Migration locations", "",
        "| Baseline phrase | Phase | Proposed form | Occurrences | Files/source fields |", "| --- | --- | --- | ---: | ---: |",
        ...migrations.map(item => `| ${cell(item.phrase)} | ${item.phase} | ${cell(item.replacement)} | ${item.locations.reduce((sum, location) => sum + location.lines.length, 0)} | ${item.locations.length} |`), "",
        "## Packaged sources", "",
        "| Archive | Script source fields |", "| --- | ---: |",
        ...packages.map(item => `| ${item.file} | ${item.scripts.length} |`), "",
        "## Helper descriptors", "",
        "`pattern` means a special parser path owns some or all of the surface grammar. Generic commands and explicit query calls retain `into`; special parser paths have the exceptions described in the Phase A grammar guide. Parameter clauses are ordered unless a declarative grammar says otherwise. Full metadata is in the JSON inventory.", "",
        "| ID / phrase | Kind | Parameters / defaults / resource completion | Return | Contexts |", "| --- | --- | --- | --- | --- |",
        ...report.helpers.map(entry => `| ${entry.id}: ${cell(entry.phrase)} | ${entry.kind}${entry.patternOnly ? " (pattern)" : ""}${entry.suspends ? " (suspends)" : ""} | ${cell(entry.parameters.map(parameter).join("; "))} | ${entry.returns} | ${cell(entry.contexts.join(", "))} |`), "",
    ];
    await fs.writeFile(path.join(root, `${output}.md`), lines.join("\n"));
    console.log(`Inventoried ${report.helpers.length} helpers, ${textFiles} text files and ${packages.length} World archives.`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
