"use strict";

/** Presents arbitrary named saves through the shared Menu instance. */
const GameSaveMenus = (() => {
    let services = null;
    let message = "";
    let records = [];
    const defaultManualRequest = Object.freeze({
        kind: "manual",
        source: "systemMenu",
    });
    let manualRequest = defaultManualRequest;

    const requiredServices = [
        "menu", "list", "create", "save", "quickSave", "load", "delete",
        "requestText", "report", "getSaveRestriction",
        "getLoadRestriction",
    ];

    function configure(options) {
        for (const name of requiredServices) {
            const value = options?.[name];
            const valid = name === "menu"
                ? value && typeof value.open === "function"
                : typeof value === "function";
            if (! valid) {
                throw new TypeError(`GameSaveMenus requires ${name}.`);
            }
        }
        services = options;
        records = [];
    }

    function formatPlayTime(playTimeMs) {
        const totalSeconds = Math.floor(playTimeMs / 1000);
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor(totalSeconds % 3600 / 60);
        const seconds = totalSeconds % 60;
        return [hours, minutes, seconds]
            .map(value => String(value).padStart(2, "0"))
            .join(":");
    }

    function describe(record) {
        if (record.invalid) {
            return record.error || "This save record is corrupted.";
        }
        const updated = new Date(record.updatedAt);
        const timestamp = Number.isFinite(updated.getTime())
            ? updated.toLocaleString()
            : "Unknown date";
        const map = record.mapId ? `Map: ${record.mapId}. ` : "";
        return `${map}Played ${formatPlayTime(record.playTimeMs)}. ` +
            `Saved ${timestamp}.`;
    }

    function list() {
        return records;
    }

    async function refreshRecords() {
        records = services ? await services.list() : [];
        return records;
    }

    function isManagedSave(record) {
        return record.saveId === "quicksave" ||
            /^autosave_[1-9]\d*$/.test(record.saveId);
    }

    function getSaveRestriction(request = {}) {
        return services
            ? services.getSaveRestriction(request)
            : "Saving is not available right now.";
    }

    function getLoadRestriction() {
        return services
            ? services.getLoadRestriction()
            : "Loading is not available right now.";
    }

    function report(text, level = "info") {
        message = text;
        services?.report(text, level);
    }

    function saveOptions() {
        const restriction = getSaveRestriction(manualRequest);
        const records = list().filter(record =>
            ! isManagedSave(record)
        );
        const options = [{
            id: "_new",
            displayText: "Create a new save",
            description: restriction ||
                "Create another independent save for this World.",
            disabled: Boolean(restriction),
        }];
        for (const record of records) {
            options.push({
                id: record.saveId,
                displayText: record.name,
                trailText: record.invalid
                    ? "Invalid"
                    : formatPlayTime(record.playTimeMs),
                description: describe(record),
            });
        }
        options.push({
            id: "_back",
            displayText: "[Back]",
            description: "Return to game settings.",
        });
        return options;
    }

    function loadOptions() {
        const restriction = getLoadRestriction();
        const records = list();
        const options = records.map(record => ({
            id: record.saveId,
            displayText: record.name,
            trailText: record.invalid
                ? "Invalid"
                : formatPlayTime(record.playTimeMs),
            description: record.invalid
                ? describe(record)
                : restriction || describe(record),
            disabled: Boolean(restriction),
        }));
        options.push({
            id: "_back",
            displayText: "[Back]",
            description: "Return to game settings.",
        });
        return options;
    }

    async function createSave() {
        const restriction = getSaveRestriction(manualRequest);
        if (restriction) {
            report(restriction, "warn");
            return;
        }
        const manualSaveCount = list().filter(record =>
            ! isManagedSave(record)
        ).length;
        const suggestedName = `Save ${manualSaveCount + 1}`;
        services.menu.blur();
        const answer = await services.requestText(
            `Save name (default: ${suggestedName})`,
            128
        );
        if (answer === false) {
            services.menu.focus();
            return;
        }
        try {
            const name = String(answer).trim() || suggestedName;
            const record = await services.create({ name }, manualRequest);
            await refreshRecords();
            report(`Saved as ${record.name}.`);
        } catch (error) {
            report(`The game could not be saved: ${error.message}`, "error");
        }
        services.menu.focus();
        services.menu.render();
    }

    async function overwrite(record) {
        const restriction = getSaveRestriction(manualRequest);
        if (restriction) {
            report(restriction, "warn");
            return;
        }
        try {
            const updated = await services.save(record.saveId, {
                name: record.name,
            }, manualRequest);
            await refreshRecords();
            report(`Overwrote ${updated.name}.`);
            services.menu.close();
        } catch (error) {
            report(`The game could not be saved: ${error.message}`, "error");
        }
        services.menu.render();
    }

    async function quickSave() {
        const request = { kind: "quick", source: "systemMenu" };
        const restriction = getSaveRestriction(request);
        if (restriction) {
            report(restriction, "warn");
            return null;
        }
        try {
            const record = await services.quickSave();
            await refreshRecords();
            report(`Updated ${record.name}.`);
            services.menu.closeAll();
            return record;
        } catch (error) {
            report(`The game could not be saved: ${error.message}`, "error");
            services.menu.render();
            return null;
        }
    }

    async function load(record) {
        if (record.invalid) {
            report(describe(record), "error");
            services.menu.render();
            return;
        }
        const restriction = getLoadRestriction();
        if (restriction) {
            report(restriction, "warn");
            return;
        }
        services.menu.closeAll();
        try {
            await services.load(record.saveId);
            report(`Loaded ${record.name}.`);
        } catch (error) {
            report(`The game could not be loaded: ${error.message}`, "error");
        }
    }

    async function deleteSave(record) {
        try {
            if (! await services.delete(record.saveId)) {
                throw new Error("The save no longer exists.");
            }
            await refreshRecords();
            report(`Deleted ${record.name}.`);
            services.menu.close();
            services.menu.close();
        } catch (error) {
            report(`The save could not be deleted: ${error.message}`, "error");
        }
        services.menu.render();
    }

    const definitions = {
        saveList: {
            id: "saveGame",
            title: "SAVE GAME",
            text: () => message,
            getOptions: saveOptions,
            select(saveId) {
                if (saveId === "_new") {
                    return createSave();
                }
                const record = list().find(value => value.saveId === saveId);
                if (record) {
                    services.menu.open(definitions.saveRecord, { record });
                }
            },
        },
        saveRecord: {
            title: data => `SAVE: ${data.record.name}`,
            text: data => describe(data.record),
            getOptions: data => [
                ...(data.record.invalid ? [] : [{
                    id: "overwrite",
                    displayText: "Overwrite this save",
                    description: getSaveRestriction(manualRequest) ||
                        "Replace this save with the current game state.",
                    disabled: Boolean(getSaveRestriction(manualRequest)),
                    select: () => services.menu.open(
                        definitions.overwriteConfirmation,
                        data
                    ),
                }]),
                {
                    id: "delete",
                    displayText: "Delete this save",
                    description: "Permanently remove this save record.",
                    select: () => services.menu.open(
                        definitions.deleteConfirmation,
                        data
                    ),
                }, {
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to the save list.",
                },
            ],
        },
        overwriteConfirmation: {
            title: "OVERWRITE SAVE",
            text: data => `Overwrite ${data.record.name}?`,
            getOptions: data => [{
                id: "confirm",
                displayText: "Yes, overwrite it",
                description: "The previous state cannot be recovered.",
                disabled: Boolean(getSaveRestriction(manualRequest)),
                select: () => overwrite(data.record),
            }, {
                id: "_back",
                displayText: "No, keep it",
                description: "Return without saving.",
            }],
        },
        loadList: {
            id: "loadGame",
            title: "LOAD GAME",
            text: () => message || (
                list().length ? "Choose a save to load." : "No saves exist."
            ),
            getOptions: loadOptions,
            select(saveId) {
                const record = list().find(value => value.saveId === saveId);
                if (record) {
                    services.menu.open(definitions.loadConfirmation, {
                        record,
                    });
                }
            },
        },
        loadConfirmation: {
            title: "LOAD SAVE",
            text: data => `Load ${data.record.name}?`,
            getOptions: data => [{
                id: "confirm",
                displayText: "Yes, load it",
                description: data.record.invalid
                    ? describe(data.record)
                    : getLoadRestriction() ||
                        "Unsaved progress will be lost.",
                disabled: data.record.invalid ||
                    Boolean(getLoadRestriction()),
                select: () => load(data.record),
            }, {
                id: "delete",
                displayText: "Delete this save",
                description: "Permanently remove this save record.",
                select: () => services.menu.open(
                    definitions.deleteConfirmation,
                    data
                ),
            }, {
                id: "_back",
                displayText: "No, go back",
                description: "Return to the load list.",
            }],
        },
        deleteConfirmation: {
            title: "DELETE SAVE",
            text: data => `Delete ${data.record.name}?`,
            getOptions: data => [{
                id: "confirm",
                displayText: "Yes, delete it",
                description: "This cannot be undone.",
                select: () => deleteSave(data.record),
            }, {
                id: "_back",
                displayText: "No, keep it",
                description: "Return without deleting the save.",
            }],
        },
    };

    async function openSaveMenu(request = {}, onClose = null) {
        if (! services) {
            return false;
        }
        message = "";
        manualRequest = Object.freeze({
            ...defaultManualRequest,
            ...request,
            kind: "manual",
        });
        try {
            await refreshRecords();
        } catch (error) {
            report(`Saves could not be listed: ${error.message}`, "error");
            manualRequest = defaultManualRequest;
            return false;
        }
        services.menu.open(definitions.saveList, {}, () => {
            manualRequest = defaultManualRequest;
            onClose?.();
        });
        return true;
    }

    async function openLoadMenu() {
        if (! services) {
            return false;
        }
        message = "";
        try {
            await refreshRecords();
        } catch (error) {
            report(`Saves could not be listed: ${error.message}`, "error");
            return false;
        }
        services.menu.open(definitions.loadList);
        return true;
    }

    return {
        configure,
        openSaveMenu,
        openLoadMenu,
        quickSave,
        isConfigured: () => services !== null,
        getSaveRestriction,
        getLoadRestriction,
    };
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = GameSaveMenus;
}
