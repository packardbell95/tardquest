"use strict";

/** Read-only quest journal built on the game's existing menu system. */
const QuestJournal = (() => {
    let questManager = null;
    let world = null;
    let unsubscribe = null;

    const statusLabels = Object.freeze({
        active: "Active",
        completed: "Completed",
        failed: "Failed",
    });

    function getEntries() {
        return questManager?.getJournalEntries() ?? [];
    }

    function formatValue(value) {
        if (typeof value === "boolean") {
            return value ? "Yes" : "No";
        }
        return String(value);
    }

    function formatOrigin(origin) {
        if (!origin) {
            return "Unknown";
        }
        const parts = [];
        if (origin.regionId) {
            const region = world?.getRegion?.(origin.regionId);
            parts.push(`Region: ${region?.name ?? origin.regionId}`);
        }
        if (origin.mapId) {
            const gameMap = world?.getMap?.(origin.mapId);
            parts.push(`Map: ${gameMap?.name ?? origin.mapId}`);
        }
        if (origin.entityId) {
            const gameMap = world?.getMap?.(origin.mapId);
            const placement = gameMap?.entityPlacements?.find(entry =>
                entry.id === origin.entityId
            );
            const definition = placement
                ? world?.getEntityDefinition?.(placement.definitionId)
                : null;
            const name = placement?.properties?.name ?? definition?.name;
            const giver = name && name !== origin.entityId
                ? `${name} (${origin.entityId})` : origin.entityId;
            parts.push(`Given by: ${giver}`);
        }
        if (origin.x !== null && origin.y !== null) {
            parts.push(`Position: (${origin.x}, ${origin.y})`);
        }
        return parts.join("\n") || "Unknown";
    }

    function formatDetails(entry) {
        if (!entry) {
            return "This quest is no longer available.";
        }
        const properties = Object.entries(entry.properties ?? {})
            .map(([key, value]) => `${key}: ${formatValue(value)}`);
        return [
            entry.description,
            `Status: ${statusLabels[entry.status] ?? entry.status}`,
            properties.length ? `Progress:\n${properties.join("\n")}` : null,
            `Origin:\n${formatOrigin(entry.origin)}`,
        ].filter(Boolean).join("\n\n");
    }

    function createDetailsMenu(questId) {
        return {
            id: "questJournalDetails",
            title: () => getEntries().find(entry => entry.id === questId)
                ?.title ?? "QUEST",
            text: () => formatDetails(
                getEntries().find(entry => entry.id === questId)
            ),
            getOptions: () => [{
                id: "_back",
                displayText: "[Back to quests]",
                description: "Return to the quest journal",
            }],
        };
    }

    const journalMenu = {
        id: "questJournal",
        title: "QUEST JOURNAL",
        text: () => getEntries().length
            ? "Choose a quest to view its details and progress."
            : "You haven't started any quests yet.",
        getOptions: () => [
            ...getEntries().map(entry => ({
                id: entry.id,
                displayText: entry.title,
                trailText: statusLabels[entry.status] ?? entry.status,
                description: entry.description,
            })),
            {
                id: "_back",
                displayText: "[Back]",
                description: "Return to the game menu",
            },
        ],
        select: questId => {
            menu.open(createDetailsMenu(questId));
        },
    };

    function refresh() {
        const count = getEntries().filter(entry =>
            entry.status === "active"
        ).length;
        const button = typeof document === "undefined" ? null
            : document.getElementById("questJournalButton");
        if (button) {
            button.textContent = count ? `Quests (${count})` : "Quests";
        }
        if (typeof menu !== "undefined" && menu.isOpen?.() &&
            menu.isOpenInBreadcrumbs?.("questJournal")) {
            menu.render();
        }
    }

    function connect(manager, gameWorld = null) {
        unsubscribe?.();
        unsubscribe = null;
        questManager = manager ?? null;
        world = gameWorld;
        if (questManager) {
            unsubscribe = questManager.subscribe(refresh);
        }
        refresh();
    }

    function open() {
        if (!questManager || typeof menu === "undefined") {
            return false;
        }
        if (menu.isOpenInBreadcrumbs?.("questJournal")) {
            return true;
        }
        menu.open(journalMenu);
        return true;
    }

    return {
        connect,
        open,
        getEntries,
        formatDetails,
        journalMenu,
    };
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = QuestJournal;
}
