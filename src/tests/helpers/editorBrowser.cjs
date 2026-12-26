"use strict";

function getEditorBrowser() {
    let playwright;
    try {
        playwright = require("playwright");
    } catch (error) {
        if (error.code !== "MODULE_NOT_FOUND") throw error;
        return null;
    }
    const name = process.env.BASTARD_BROWSER || "chromium";
    if (! ["chromium", "firefox"].includes(name)) {
        throw new Error(`Unsupported editor test browser: ${name}`);
    }
    return playwright[name];
}

async function launchEditorBrowser(browserType, context) {
    const options = {
        headless: true,
        executablePath: process.env.BASTARD_BROWSER_EXECUTABLE || undefined,
    };
    if (browserType.name() === "firefox") {
        options.firefoxUserPrefs = {
            "media.autoplay.default": 0,
            "media.autoplay.blocking_policy": 0,
        };
    } else {
        options.args = ["--no-sandbox", "--disable-dev-shm-usage",
            "--autoplay-policy=no-user-gesture-required"];
    }
    const browser = await browserType.launch(options);
    context.diagnostic(`${browserType.name()} ${browser.version()}`);
    return browser;
}

module.exports = { getEditorBrowser, launchEditorBrowser };
