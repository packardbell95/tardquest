"use strict";

const MenuStats = {
    getClassName: function(currentValue, newValue, higherIsBetter = true) {
        if (currentValue === newValue) {
            return "";
        }

        const isImprovement =
            (higherIsBetter && newValue > currentValue) ||
            (! higherIsBetter && newValue < currentValue);

        return isImprovement ? "good" : "bad";
    },

    getStatsHtml: function(captionText, stats) {
        const keys = Object.keys(stats);
        if (keys.length < 1) {
            return "";
        }

        const tableRows = [];
        for (const key of keys) {
            if (typeof stats[key].value === "undefined") {
                console.error("Undefined value", { key, stat: stats[key] });
            }

            const displayValue =
                (stats[key].value || 0).toLocaleString(undefined);
            const rowHtml = `<tr>
                <td>${key}</td>
                <td class="value ${stats[key].className}">
                    ${displayValue}
                </td>
            </tr>`;

            tableRows.push(rowHtml);
        }

        return `<div class="stats-container"><table>
            <caption>${captionText}</caption>
            <tbody>${tableRows.join("")}</tbody>
        </table></div>`;
    },

    getRequirementsHtml: function(requirements) {
        const stats = Object.keys(requirements);
        if (stats.length < 1) {
            return "";
        }

        const tableRows = [];
        for (const stat of stats) {
            const statName =
                stat.slice(0, 1).toLocaleUpperCase() + stat.slice(1);
            const value = requirements[stat];
            const playerValue = playerEntity.leader.stats.core[stat];
            const displayValue = value.toLocaleString(undefined);
            const displayPlayerValue =
                playerValue.toLocaleString(undefined);
            const playerMeetsRequirement = playerValue >= value;
            const requirementClass = playerMeetsRequirement
                ? "good"
                : "tooExpensive";

            const rowHtml = `<tr>
                <td>${statName}</td>
                <td class="value">${displayValue}</td>
                <td class="value ${requirementClass}">
                    ${displayPlayerValue}
                </td>
            </tr>`;

            tableRows.push(rowHtml);
        }

        return `<div class="stats-container"><table>
            <caption>Requirements</caption>
            <thead>
                <tr>
                    <th></th>
                    <th>Needed</th>
                    <th>Have</th>
                </tr>
            </thead>
            <tbody>${tableRows.join("")}</tbody>
        </table></div>`;
    },
};
