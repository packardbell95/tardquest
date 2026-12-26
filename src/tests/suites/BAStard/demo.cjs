"use strict";

const BAStard = require("../../../scripts/engine/Scripting/BAStard.js");
const examples = require("./examples.js");

const runtime = new BAStard.Runtime({
    maxLoopIterations: 3,
    onPrint: message => console.log(message),
    onLog: entry => console.log(`[${entry.level}] ${entry.message}`),
    timers: { wait: () => Promise.resolve("completed") },
});
const world = runtime.createScope("world", { kind: "world" });
const map = runtime.createScope("crypt", { kind: "map" });
const owner = runtime.createScope("crypt:guard", {
    mapId: "crypt", entityId: "guard",
});
runtime.createScope("crypt:player", {
    mapId: "crypt", entityId: "player",
    properties: { name: "Adventurer", hp: 15 },
});
const cellEnvironment = Object.create(null);
const context = { owner, scopes: { world, map }, helperContext: {
    audio: {
        emitSound: () => true,
        playSound: () => true,
    },
    map: {
    setCellParticleDensity: (x, y, density) => {
        cellEnvironment[`${x},${y}`] = { atmosphericParticles: { density } };
        return true;
    },
    setCellParticleColor: () => true,
    setCellParticleVerticalSpeed: () => true,
    clearCellParticles: (x, y) => {
        cellEnvironment[`${x},${y}`].atmosphericParticles.density = 0;
        return true;
    },
    },
} };

(async () => {
    for (const example of examples) {
        console.log(`\n${example.title}`);
        if (example.description) {
            console.log(example.description);
        }
        const program = BAStard.compile({
            functions: example.functions, handlers: { main: example.handler },
        });
        const result = runtime.run(program, "main", context);
        if (result.suspended) {
            await result.completion;
        }
        console.log(`Returned: ${result.value}; operations: ${result.operations}`);
    }
    console.log("\nFinal scope state:");
    console.log(JSON.stringify({
        scopes: runtime.snapshot(),
        cellEnvironment,
    }, null, 4));
})().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
