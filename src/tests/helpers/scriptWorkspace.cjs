"use strict";

// Select through the visible toolbar before using an existing source ID.
async function selectScriptSection(page, source) {
    const input = typeof source === "string" ? page.locator(source) : source;
    const binding = await input.evaluate(input => {
        if (typeof BAStardScriptSectionWorkspace === "undefined") {
            for (let node = input.parentElement; node; node = node.parentElement) {
                if (node.tagName === "DETAILS") node.open = true;
            }
            return null;
        }
        const workspace = BAStardScriptSectionWorkspace.bindings.get(input);
        if (! workspace) return null;
        const section = [...workspace.sections.values()].find(section =>
            section.input === input || section.id === input.id);
        return { selector: workspace.selector.id, section: section.name, id: section.id };
    });
    if (! binding) return input;
    await page.locator(`#${binding.selector}`).selectOption(binding.section);
    return page.locator(`#${binding.id}`);
}

module.exports = { selectScriptSection };
