"use strict";

// We retain legacy cue windows without rounding away authored precision.
const ViewportOverlayCues = {
    parse(source) {
        const lines = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n")
            .split("\n");
        if (! /^WEBVTT(?:[ \t].*)?$/.test(lines[0])) {
            throw new Error("Line 1: expected a WEBVTT header.");
        }
        const timestamp = value => {
            const match = /^(?:(\d{2,}):)?([0-5]\d):([0-5]\d)\.(\d{3})$/
                .exec(value);
            if (! match) {
                throw new Error(`Invalid timestamp: ${value}`);
            }
            return ((Number(match[1] ?? 0) * 60 + Number(match[2])) * 60 +
                Number(match[3])) * 1000 + Number(match[4]);
        };
        const cues = [];
        let index = 1;
        while (index < lines.length && lines[index].trim()) {
            if (lines[index].includes("-->")) {
                throw new Error("Expected a blank line after the VTT header.");
            }
            ++index;
        }
        while (index < lines.length) {
            if (! lines[index].trim()) {
                ++index;
                continue;
            }
            const firstLine = index + 1;
            const block = [];
            while (index < lines.length && lines[index].trim()) {
                block.push(lines[index++]);
            }
            if (/^(NOTE(?:[ \t]|$)|STYLE$|REGION$)/.test(block[0])) {
                continue;
            }
            try {
                const timingIndex = block[0].includes("-->") ? 0 : 1;
                const match = /^(\S+)\s+-->\s+(\S+)(?:[ \t].*)?$/
                    .exec(block[timingIndex] ?? "");
                if (! match) {
                    throw new Error("Expected a cue timing line.");
                }
                const startMs = timestamp(match[1]);
                const endMs = timestamp(match[2]);
                const payload = block.slice(timingIndex + 1);
                const event = payload[0]?.trim();
                const validEvent = payload.length === 1 &&
                    /^[A-Za-z_][A-Za-z0-9_]*$/.test(event ?? "");
                if (! validEvent) {
                    throw new Error("Expected one plain event name per cue.");
                }
                if (endMs <= startMs) {
                    throw new Error("Cue end must be later than its start.");
                }
                cues.push({ event, startMs, endMs });
            } catch (error) {
                throw new Error(`Line ${firstLine}: ${error.message}`);
            }
        }
        return cues;
    },
};

if (typeof module !== "undefined") {
    module.exports = ViewportOverlayCues;
}
