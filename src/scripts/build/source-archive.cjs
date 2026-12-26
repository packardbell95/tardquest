"use strict";

// Build a complete source/web handoff from the current tree, including the
// renderer preview host. Existing ZIPs are historical inputs, never build inputs.
const fs = require("node:fs/promises");
const path = require("node:path");
const TardQuestZipArchive = require("../TardQuestZipArchive.js");
const sourceRoot = path.resolve(__dirname, "../..");

async function createSourceArchive(root, destination) {
    const entries = [];
    const scan = async relative => {
        const directory = path.join(root, relative);
        const children = await fs.readdir(directory, { withFileTypes: true });
        for (const child of children.sort((a, b) => a.name.localeCompare(b.name))) {
            if (child.name.startsWith(".") || child.name === "node_modules" || child.name.endsWith(".zip")) continue;
            const entryPath = relative ? `${relative}/${child.name}` : child.name;
            const absolute = path.join(root, entryPath);
            if (path.resolve(absolute) === path.resolve(destination)) continue;
            if (child.isDirectory()) await scan(entryPath);
            else if (child.isFile()) entries.push({ path: entryPath, data: await fs.readFile(absolute), compress: true });
        }
    };
    await scan("");
    const preview = entries.find(entry => entry.path === "sprite-preview.html");
    if (! preview) throw new Error("Source handoff is missing sprite-preview.html.");
    for (const [, dependency] of preview.data.toString().matchAll(/<script src="([^"]+)"/g)) {
        const assetPath = dependency.split(/[?#]/, 1)[0];
        if (! entries.some(entry => entry.path === assetPath)) {
            throw new Error(`Preview dependency is missing: ${assetPath}`);
        }
    }
    const archive = await TardQuestZipArchive.create(entries);
    await fs.writeFile(destination, new Uint8Array(await archive.arrayBuffer()));
    return entries.map(entry => entry.path);
}

module.exports = { createSourceArchive };

if (require.main === module) {
    const destination = process.argv[2];
    if (! destination) {
        console.error("Usage: node scripts/build/source-archive.cjs /path/to/tardquest-source.zip");
        process.exitCode = 1;
    } else createSourceArchive(sourceRoot, path.resolve(destination)).then(entries => {
        console.log(`Packaged ${entries.length} files into ${path.resolve(destination)}`);
    }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
