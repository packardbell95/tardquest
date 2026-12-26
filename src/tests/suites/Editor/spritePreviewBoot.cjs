"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const os = require("node:os");
const { createSourceArchive } = require("../../../scripts/build/source-archive.cjs");
const { inflateRawSync } = require("node:zlib");
const root = path.resolve(__dirname, "../../..");
const host = fs.readFileSync(path.join(root, "sprite-preview.html"), "utf8");
const scene = fs.readFileSync(path.join(root, "scripts/editor/SpritePreviewScene.js"), "utf8");
const dependencies = [...host.matchAll(/<script src="([^"]+)"/g)]
    .map(match => match[1].split(/[?#]/, 1)[0]);

test("the preview host and every production dependency exist without requiring browser tooling", () => {
    assert.match(host, /<canvas id="scene"[^>]+width="368"[^>]+height="348"/);
    assert.ok(dependencies.includes("scripts/SceneRenderer.js"));
    assert.equal(dependencies.at(-1), "scripts/editor/SpritePreviewScene.js");
    for (const dependency of dependencies) assert.ok(fs.existsSync(path.join(root, dependency)), dependency);
    assert.ok(dependencies.indexOf("scripts/Map.js") < dependencies.indexOf("scripts/SceneRenderer.js"));
});

// Independently inspect the source ZIP produced by the handoff command.
function sourceArchive(buffer) {
    const end = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    assert.ok(end >= 0, "Source bundle needs a ZIP central directory");
    const entries = new Map();
    let offset = buffer.readUInt32LE(end + 16);
    for (let index = 0; index < buffer.readUInt16LE(end + 10); index++) {
        assert.equal(buffer.readUInt32LE(offset), 0x02014b50);
        const nameLength = buffer.readUInt16LE(offset + 28);
        const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
        entries.set(name, { method: buffer.readUInt16LE(offset + 10), size: buffer.readUInt32LE(offset + 20), local: buffer.readUInt32LE(offset + 42) });
        offset += 46 + nameLength + buffer.readUInt16LE(offset + 30) + buffer.readUInt16LE(offset + 32);
    }
    return {
        has: name => entries.has(name),
        text(name) {
            const entry = entries.get(name);
            assert.ok(entry, `Missing source entry: ${name}`);
            const start = entry.local + 30 + buffer.readUInt16LE(entry.local + 26) + buffer.readUInt16LE(entry.local + 28);
            const compressed = buffer.subarray(start, start + entry.size);
            return (entry.method === 0 ? compressed : inflateRawSync(compressed)).toString("utf8");
        },
    };
}

test("a freshly built source handoff includes the current preview host and its dependencies", async context => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "tardquest-source-"));
    context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
    const destination = path.join(directory, "source.zip");
    const files = await createSourceArchive(root, destination);
    assert.ok(! files.some(file => file.startsWith("node_modules/") || file.endsWith(".zip")), "Do not recursively package dependencies or historical archives");
    const archive = sourceArchive(fs.readFileSync(destination));
    assert.ok(archive.has("sprite-preview.html"), "Source bundle must include sprite-preview.html");
    assert.equal(await archive.text("sprite-preview.html"), host);
    for (const dependency of dependencies) assert.ok(archive.has(dependency), dependency);
    for (const file of ["scripts/editor/SpritePreviewScene.js", "scripts/editor/SpriteRendererPreview.js", "scripts/editor/SpriteCompositionEditor.js", "scripts/editor/EditorAssetWorkspace.js"]) {
        assert.equal(await archive.text(file), fs.readFileSync(path.join(root, file), "utf8"), `${file} must be current in the bundle`);
    }
});

for (const origin of ["null", "file://", "http://localhost:8080"]) {
    test(`preview reporting preserves errors and uses a valid target origin (${origin})`, async () => {
        const messages = [], errors = [], listeners = new Map();
        let rejectMessages = false;
        const parent = { postMessage(message, target) {
            if (rejectMessages) throw new Error("Transport unavailable");
            messages.push({ message, target });
        } };
        const original = new Error("Original image initialization failure");
        const context = vm.createContext({ URLSearchParams, location: { origin, protocol: origin === "file://" ? "file:" : "http:", search: "?previewToken=capability" }, parent,
            console: { error: (...args) => errors.push(args) },
            document: { getElementById: () => ({ getContext: () => ({ clearRect() {} }) }) },
            SpriteDefinitionSchema: { spriteErrors() { throw original; } },
            TardQuestWorldPackage: { visitSources() {} },
        });
        vm.runInContext("window = globalThis", context);
        context.addEventListener = (type, listener) => listeners.set(type, listener);
        vm.runInContext(host.match(/<script>([\s\S]*?)<\/script>/)[1], context);
        vm.runInContext(scene, context);
        vm.runInContext('SpritePreview.report({ distance: 1 })', context);
        assert.equal(messages.at(-1).target, origin === "null" || origin === "file://" ? "*" : origin);
        assert.equal(messages.at(-1).message.token, "capability");
        rejectMessages = true;
        const result = await vm.runInContext('SpritePreview.configure({ requestId: 1, sprite: { id: "broken" } })', context);
        assert.equal(result.error, original.message);
        assert.ok(errors.some(args => args.includes(original)), "The original stack must remain in the console");
        assert.ok(errors.some(args => args[0] === "Sprite preview reporting failed"));
    });
}
