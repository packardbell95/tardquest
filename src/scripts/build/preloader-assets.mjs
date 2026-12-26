"use strict";

/**
 * Preloader Asset List Builder
 *
 * This script builds the preload asset list for TardQuest. This should be
 * run any time the assets change before publishing the game live
 */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import util from "node:util";

const scriptFilePath = fileURLToPath(import.meta.url);
const scriptDirectoryPath = path.dirname(scriptFilePath);
const projectRootPath = path.resolve(scriptDirectoryPath, "..", "..");

const outputFilePath = path.join(
    projectRootPath,
    "static-manifest.generated.js"
);

const scanDirectoryNames = [ "assets", "audio", "data", "fonts", "scripts" ];

const allowedExtensions = new Set([
    ".avif", ".cur", ".gif", ".ico", ".jpeg", ".jpg", ".png", ".svg", ".webp",
    ".flac", ".m4a", ".mp3", ".ogg", ".wav",
    ".mp4", ".ogv", ".txt", ".webm",
    ".otf", ".ttf", ".woff", ".woff2",
]);

const excludedPathPatterns = [
    /(^|[/\\])\.DS_Store$/i,
    /(^|[/\\])Thumbs\.db$/i,
    /(^|[/\\])desktop\.ini$/i,
    /(^|[/\\])\.git([/\\]|$)/i,
    /(^|[/\\])node_modules([/\\]|$)/i,
    /\.map$/i
];

function isExcludedPath(filePath) {
    return excludedPathPatterns.some(pattern => pattern.test(filePath));
}

function getAssetType(extension) {
    if (
        [
            ".png",
            ".jpg",
            ".jpeg",
            ".gif",
            ".webp",
            ".avif",
            ".svg",
            ".bmp",
            ".ico",
            ".cur"
        ].includes(extension)
    ) {
        return "image";
    }

    if ([".mp3", ".ogg", ".wav", ".m4a", ".flac"].includes(extension)) {
        return "audio";
    }

    if ([".mp4", ".webm", ".ogv"].includes(extension)) {
        return "video";
    }

    if ([".woff", ".woff2", ".ttf", ".otf"].includes(extension)) {
        return "font";
    }

    return "file";
}

function toBrowserPath(filePath) {
    const relativePath = path.relative(projectRootPath, filePath);

    return `./${relativePath.split(path.sep).join("/")}`;
}

async function walkDirectory(directoryPath, files = []) {
    let entries;

    try {
        entries = await fs.readdir(directoryPath, {
            withFileTypes: true
        });
    } catch (error) {
        if (error.code === "ENOENT") {
            return files;
        }

        throw error;
    }

    for (const entry of entries) {
        const entryPath = path.join(directoryPath, entry.name);

        if (isExcludedPath(entryPath)) {
            continue;
        }

        if (entry.isDirectory()) {
            await walkDirectory(entryPath, files);

            continue;
        }

        if (! entry.isFile()) {
            continue;
        }

        files.push(entryPath);
    }

    return files;
}

async function buildManifest() {
    const allFilePaths = [];

    for (const directoryName of scanDirectoryNames) {
        const directoryPath = path.join(projectRootPath, directoryName);
        const filePaths = await walkDirectory(directoryPath);

        allFilePaths.push(...filePaths);
    }

    const manifest = [];

    for (const filePath of allFilePaths) {
        const extension = path.extname(filePath).toLowerCase();

        if (! allowedExtensions.has(extension)) {
            continue;
        }

        const stats = await fs.stat(filePath);

        manifest.push({
            path: toBrowserPath(filePath),
            bytes: stats.size,
            type: getAssetType(extension)
        });
    }

    manifest.sort((firstItem, secondItem) => {
        return firstItem.path.localeCompare(secondItem.path);
    });

    return manifest;
}

function createOutputSource(manifest) {
    const json = JSON.stringify(manifest, null, 4);

    return [
        "/* This file is generated. Do not edit manually. */",
        `window.STATIC_MANIFEST = ${json};`,
        ""
    ].join("\n");
}

const manifest = await buildManifest();
// const outputSource = createOutputSource(manifest);

console.log(
    util.inspect(manifest, {
        depth: null,
        colors: true,
        maxArrayLength: null,
        maxStringLength: null
    })
);

// await fs.writeFile(outputFilePath, outputSource, "utf8");
/*
console.log(
    `Wrote ${manifest.length} static assets to ${path.relative(
        projectRootPath,
        outputFilePath
    )}`
);
*/