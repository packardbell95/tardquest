"use strict";

(() => {
    const element = id => document.getElementById(id);
    const stringify = value => JSON.stringify(value, null, 4);
    const scriptOwner = { scripts: ObjectScripts.create() };
    const programs = new BAStardProgramCache();
    let runtime;
    let owner;
    let context;
    let cellEnvironment;

    function status(message, error = false) {
        element("status").textContent = message;
        element("status").dataset.error = String(error);
    }

    function renderState() {
        element("state").textContent = stringify({
            scopes: runtime.snapshot(),
            cellEnvironment,
        });
    }

    function reset() {
        runtime = new BAStard.Runtime({
            maxLoopIterations: 3, maxOperations: 10000,
        });
        const world = runtime.createScope("world", { kind: "world" });
        const map = runtime.createScope("crypt", { kind: "map" });
        owner = runtime.createScope("crypt:guard", {
            mapId: "crypt", entityId: "guard",
        });
        runtime.createScope("crypt:player", {
            mapId: "crypt", entityId: "player",
            properties: { name: "Adventurer", hp: 15 },
        });
        cellEnvironment = Object.create(null);
        const updateCell = (x, y, properties) => {
            const key = `${x},${y}`;
            cellEnvironment[key] = {
                ...(cellEnvironment[key] ?? {}),
                ...properties,
            };
            renderState();
            return true;
        };
        context = {
            owner,
            scopes: { world, map },
            trace: true,
            helperContext: { audio: {
                emitSound: () => true,
                playSound: () => true,
            }, map: {
                setCellLighting: (x, y, red, green, blue) =>
                    updateCell(x, y, {
                        lighting: { red, green, blue },
                    }),
                setCellFog: (x, y, density, red, green, blue) =>
                    updateCell(x, y, {
                        fog: { density, red, green, blue },
                    }),
                setCellParticleDensity: (x, y, density) =>
                    updateCell(x, y, { atmosphericParticles: { density } }),
                setCellParticleColor: (x, y, red, green, blue) =>
                    updateCell(x, y, { atmosphericParticles: {
                        color: { red, green, blue },
                    } }),
                setCellParticleVerticalSpeed: (x, y, verticalSpeed) =>
                    updateCell(x, y, { atmosphericParticles: {
                        verticalSpeed,
                    } }),
                clearCellParticles: (x, y) => updateCell(x, y, {
                    atmosphericParticles: { density: 0 },
                }),
            } },
        };
        renderState();
        element("output").textContent = "Run an event to see its output.";
        element("trace").textContent = "Run an event to inspect executed instructions.";
        status("Scopes reset. The guard owns this event.");
    }

    function compile() {
        scriptOwner.scripts = ObjectScripts.fromData({
            common: { source: element("functions").value },
            events: { main: { source: element("handler").value } },
        });
        element("storedSource").textContent = stringify({
            scripts: ObjectScripts.toData(scriptOwner.scripts),
        });
        const { program, diagnostics } = programs.get(scriptOwner, "workbench");
        if (! program) {
            const diagnostic = diagnostics[0];
            throw Object.assign(new Error(diagnostic.message), diagnostic);
        }
        element("instructions").textContent = stringify(program);
        status("Compiled successfully.");
        return program;
    }

    function renderExecution(result) {
        element("output").textContent = [
            ...result.output,
            ...result.logs.map(entry => `[${entry.level}] ${entry.message}`),
            `Return: ${JSON.stringify(result.value)}`,
            `Explicit return: ${result.returned}; operations: ${result.operations}`,
        ].join("\n");
        element("trace").textContent = stringify(result.trace);
    }

    function guarded(action) {
        return async () => {
            try {
                await action();
            } catch (error) {
                if (error.execution) {
                    renderExecution(error.execution);
                } else {
                    element("instructions").textContent = "Compilation failed.";
                    element("trace").textContent = "No execution.";
                }
                const diagnostic = `${error.code ?? error.name}: ${error.message}`;
                element("output").textContent = (error.execution ?
                    element("output").textContent + "\n\n" : "") + diagnostic;
                status(diagnostic, true);
            }
            renderState();
        };
    }

    BAStardExamples.forEach((example, index) => {
        const option = document.createElement("option");
        option.value = String(index);
        option.textContent = example.title;
        element("example").append(option);
    });
    function loadExample() {
        const example = BAStardExamples[Number(element("example").value)];
        element("functions").value = example.functions;
        element("handler").value = example.handler;
        element("exampleDescription").textContent = example.description ?? "";
        element("instructions").textContent = "Compile an event to inspect the program.";
        element("storedSource").textContent =
            "Compile to inspect the saved object structure.";
        reset();
    }
    element("example").addEventListener("change", loadExample);
    element("compile").addEventListener("click", guarded(compile));
    element("run").addEventListener("click", guarded(async () => {
        const result = runtime.run(compile(), "main", context);
        renderExecution(result);
        if (result.suspended) {
            status("Execution suspended; the intermediate environment is visible.");
            await result.completion;
            renderExecution(result);
        }
        status(`Executed ${result.operations} operations. State is ready for another run.`);
    }));
    element("reset").addEventListener("click", reset);
    element("unload").addEventListener("click", guarded(() => {
        runtime.unload(owner);
        runtime.load(owner);
        status("Owner reloaded. Persistent variables remain; temporary values are cleared.");
    }));
    loadExample();
})();
