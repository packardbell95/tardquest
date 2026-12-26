"use strict";

// Phase A grammar contracts, deliberately separate from the production helpers.
// Production Phases B/C supply these event, reference and lookup behaviors.
const BAStard = require("../../scripts/engine/Scripting/BAStard.js");
const parameter = name => ({ parameter: name });
const modifiers = ["direct", "absolute", "visible"].map(keyword => ({ keyword, parameter: keyword }));

function registry(onTrigger = () => {}) {
    return new BAStard.HelperRegistry([
        { id: "naturalTrigger", phrase: "trigger", kind: "command", statementOnly: true,
            contexts: ["touch", "enter", "explode", "custom"],
            parameters: [
                { name: "name", type: "string" },
                { name: "recipient", type: "entityOrFalse", default: false,
                    completionKind: "entityReference" },
                { name: "x", type: "numberOrFalse", default: false },
                { name: "y", type: "numberOrFalse", default: false },
            ],
            grammar: [parameter("name"), { optional: ["on", { choice: [
                ["entities", "at", parameter("x"), parameter("y")],
                [parameter("recipient")],
            ] }] }],
            invoke: args => { onTrigger(args); return true; } },
        { id: "implicitTag", phrase: "tagged with", kind: "query",
            parameters: [{ name: "tag", type: "string" }], invoke: ([tag]) => tag === "enemy" },
        { id: "subjectTag", phrase: "tagged with", kind: "query",
            subject: { parameter: "subject", connector: ["is"] },
            parameters: [{ name: "subject", type: "entityOrFalse" },
                { name: "tag", type: "string" }],
            invoke: ([subject, tag]) => Boolean(subject) && tag === "enemy" },
        { id: "tagSelection", phrase: "entity tagged with", kind: "query",
            parameters: [{ name: "tag", type: "string" }],
            returns: "entityOrFalse", invoke: () => false },
        ...["closest", "farthest"].map(rank => ({
            id: rank, phrase: rank, kind: "query", returns: "string",
            parameters: [...modifiers.map(({ parameter: name }) =>
                ({ name, type: "boolean", default: false })),
                { name: "tag", type: "string", completionKind: "item" }],
            grammar: [{ modifiers }, "entity", "tagged", "with", parameter("tag")],
            invoke: args => JSON.stringify(args),
        })),
        { id: "density", phrase: "set cell particle density", kind: "command",
            parameters: [{ name: "x", type: "integer" }, { name: "y", type: "integer" },
                { name: "value", type: "number", minimum: 0, maximum: 1 }],
            grammar: ["at", parameter("x"), parameter("y"), "to", parameter("value")],
            invoke: () => true },
        { id: "returningCommand", phrase: "compute value", kind: "command", returns: "number",
            parameters: [{ name: "value", type: "number" }], invoke: ([value]) => value * 2 },
    ]);
}

module.exports = { registry };
