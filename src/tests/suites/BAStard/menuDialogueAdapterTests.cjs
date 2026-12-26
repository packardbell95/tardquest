"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Dialogue = require("../../../scripts/engine/Scripting/BAStardDialogueAdapter.js");
const flush = () => new Promise(resolve => setImmediate(resolve));
function harness() {
    const requests = [];
    const menus = { open(definition, data) {
        const request = { definition, data, closed: false };
        requests.push(request);
        return {
            next() {
                return new Promise(resolve => { request.select = resolve; });
            },
            close() {
                request.closed = true;
                request.select(false);
            },
        };
    }, handleInput() { return true; } };
    const dialogue = new Dialogue(null, menus);
    dialogue.setActive(true);
    return { dialogue, requests };
}

test("one-shot Menu dialogue preserves data and completion outcomes", async () => {
    const { dialogue, requests } = harness();
    const data = { entity: { name: "Guide" } };
    const completion = dialogue.present("Hello", null, false, data);
    assert.equal(dialogue.inputLocked, true);
    assert.equal(dialogue.modalInputLocked, false);
    assert.equal(requests[0].data, data);
    assert.deepEqual(requests[0].definition.options, [
        { label: "Continue", description: "" },
    ]);
    requests[0].select(0);
    assert.equal(await completion, "completed");
    assert.equal(requests[0].closed, true);
    assert.equal(dialogue.inputLocked, false);
    const cancelled = dialogue.present("Again");
    cancelled.cancel();
    assert.equal(await cancelled, "cancelled");
});

test("prompt Menu descriptions and explicit Cancel retain false semantics", async () => {
    const { dialogue, requests } = harness();
    const choice = dialogue.present("Choose", ["Yes", "No"], false, {},
        ["Agree", "Decline"]);
    assert.deepEqual(requests[0].definition.options, [
        { label: "Yes", description: "Agree" },
        { label: "No", description: "Decline" },
        { label: "Cancel", description: "Go back." },
    ]);
    requests[0].select(1);
    assert.equal(await choice, 1);
    const cancelled = dialogue.present("Choose", ["Yes"]);
    requests[1].select(1);
    assert.equal(await cancelled, false);
    const backed = dialogue.present("Choose", ["Yes"]);
    requests[2].select(false);
    assert.equal(await backed, false);
});

test("cancelling queued requests leaves the active page and subsequent queue intact", async () => {
    const { dialogue, requests } = harness();
    const first = dialogue.present("First");
    const second = dialogue.present("Second");
    const third = dialogue.present("Third");
    second.cancel();
    assert.equal(requests.length, 1);
    assert.equal(requests[0].closed, false);
    requests[0].select(0);
    await flush();
    assert.equal(requests[1].definition.text, "Third");
    dialogue.setActive(false);
    assert.deepEqual(await Promise.all([first, second, third]),
        ["completed", "cancelled", "cancelled"]);
    assert.equal(requests[1].closed, true);
});

test("text input presenter preserves values and supports routed controls", async () => {
    const { dialogue } = harness();
    const inputs = [];
    dialogue.setTextInputPresenter({
        open({ message, submit, cancel }) {
            const input = { message, submit, cancel, value: "", closed: false };
            inputs.push(input);
            return {
                submit: () => submit(input.value),
                cancel,
                close: () => { input.closed = true; },
            };
        },
    });

    const submitted = dialogue.input("Your name?");
    assert.equal(dialogue.modalInputLocked, true);
    assert.equal(inputs[0].message, "Your name?");
    inputs[0].value = "  Sam Smith  ";
    assert.equal(dialogue.handleInput("primary"), true);
    assert.equal(await submitted, "  Sam Smith  ");
    assert.equal(inputs[0].closed, true);

    const cancelled = dialogue.input("Again?");
    assert.equal(dialogue.handleInput("cancel"), true);
    assert.equal(await cancelled, false);
    assert.equal(inputs[1].closed, true);
});
