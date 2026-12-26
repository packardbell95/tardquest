"use strict";

/** Assigns stable quick-save and rotating automatic-save record IDs. */
class GameSaveSlotManager {
    static quickSaveId = "quicksave";
    static automaticSavePrefix = "autosave_";

    #list;
    #save;

    constructor(options = {}) {
        for (const name of ["list", "save"]) {
            if (typeof options[name] !== "function") {
                throw new TypeError(`GameSaveSlotManager requires ${name}.`);
            }
        }
        this.#list = options.list;
        this.#save = options.save;
    }

    async quick(options = {}, request = {}) {
        return this.#save(
            GameSaveSlotManager.quickSaveId,
            { ...options, name: options.name ?? "Quick Save" },
            {
                ...request,
                kind: "quick",
                source: request.source ?? "keyboard",
            }
        );
    }

    async automatic(slotCount, options = {}, request = {}) {
        if (! Number.isInteger(slotCount) || slotCount < 1 || slotCount > 10) {
            throw new RangeError(
                "Automatic saves require between 1 and 10 slots."
            );
        }
        const slots = Array.from({ length: slotCount }, (_, index) => ({
            index: index + 1,
            saveId: GameSaveSlotManager.automaticSavePrefix + (index + 1),
        }));
        const listedRecords = await this.#list();
        const records = new Map(listedRecords.map(record => [
            record.saveId,
            record,
        ]));
        const available = slots.find(slot => ! records.has(slot.saveId));
        const healthySlots = slots.filter(slot =>
            records.get(slot.saveId)?.invalid !== true
        );
        if (! available && healthySlots.length === 0) {
            throw new Error(
                "All automatic save slots are corrupted. Delete an invalid " +
                "autosave before saving again."
            );
        }
        const selected = available ?? healthySlots.reduce((oldest, slot) => {
            const record = records.get(slot.saveId);
            const oldestRecord = records.get(oldest.saveId);
            const updatedTimeMs = Date.parse(record.updatedAt);
            const oldestTimeMs = Date.parse(oldestRecord.updatedAt);
            const normalizedTimeMs = Number.isFinite(updatedTimeMs)
                ? updatedTimeMs : 0;
            const normalizedOldestTimeMs = Number.isFinite(oldestTimeMs)
                ? oldestTimeMs : 0;
            return normalizedTimeMs < normalizedOldestTimeMs
                ? slot : oldest;
        });
        return this.#save(
            selected.saveId,
            { ...options, name: options.name ?? `Autosave ${selected.index}` },
            {
                ...request,
                kind: "automatic",
                source: request.source ?? "engine",
            }
        );
    }

    static isManagedSaveId(saveId) {
        return saveId === this.quickSaveId ||
            /^autosave_[1-9]\d*$/.test(saveId);
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = GameSaveSlotManager;
}
