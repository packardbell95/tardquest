"use strict";

/** We read WebM presentation timestamps without estimating a frame rate. */
const VideoFrameTimings = (() => {
    function webm(buffer) {
        const bytes = new Uint8Array(buffer);
        let scaleNs = 1000000;
        const videoTracks = new Set();
        const blocks = [];

        function vint(offset, identifier = false) {
            const first = bytes[offset];
            if (! first) {
                throw new Error("Invalid WebM integer.");
            }
            let width = 1;
            let mask = 128;
            while (! (first & mask)) {
                ++width;
                mask >>= 1;
            }
            if (offset + width > bytes.length) {
                throw new Error("Truncated WebM integer.");
            }
            let value = identifier ? first : first & (mask - 1);
            let unknown = ! identifier && value === mask - 1;
            for (let index = 1; index < width; ++index) {
                value = value * 256 + bytes[offset + index];
                unknown = unknown && bytes[offset + index] === 255;
            }
            if (! unknown && ! Number.isSafeInteger(value)) {
                throw new Error("WebM integer exceeds the supported range.");
            }
            return { value, width, unknown };
        }

        function unsigned(start, end) {
            let value = 0;
            for (let index = start; index < end; ++index) {
                value = value * 256 + bytes[index];
            }
            if (! Number.isSafeInteger(value)) {
                throw new Error("Invalid WebM timestamp.");
            }
            return value;
        }

        function elements(start, end) {
            const result = [];
            let offset = start;
            while (offset < end) {
                const identifier = vint(offset, true);
                offset += identifier.width;
                const size = vint(offset);
                offset += size.width;
                if (size.unknown && identifier.value !== 0x18538067) {
                    throw new Error("Unknown-sized WebM elements need manual timing.");
                }
                const boundary = size.unknown ? end : offset + size.value;
                if (boundary > end || boundary <= offset) {
                    if (boundary === offset) {
                        continue;
                    }
                    throw new Error("Invalid WebM element boundary.");
                }
                result.push({ id: identifier.value, start: offset, end: boundary });
                offset = boundary;
            }
            return result;
        }

        const segment = elements(0, bytes.length).find(
            element => element.id === 0x18538067);
        if (! segment) {
            throw new Error("This file has no WebM segment.");
        }
        const contents = elements(segment.start, segment.end);
        for (const element of contents) {
            if (element.id === 0x1549a966) {
                for (const info of elements(element.start, element.end)) {
                    if (info.id === 0x2ad7b1) {
                        scaleNs = unsigned(info.start, info.end);
                    }
                }
            }
            if (element.id === 0x1654ae6b) {
                for (const entry of elements(element.start, element.end)) {
                    if (entry.id !== 0xae) {
                        continue;
                    }
                    const fields = elements(entry.start, entry.end);
                    const number = fields.find(field => field.id === 0xd7);
                    const type = fields.find(field => field.id === 0x83);
                    if (number && type && unsigned(type.start, type.end) === 1) {
                        videoTracks.add(unsigned(number.start, number.end));
                    }
                }
            }
        }
        if (videoTracks.size !== 1 || scaleNs <= 0) {
            throw new Error("Frame timing requires one video track.");
        }
        for (const cluster of contents) {
            if (cluster.id !== 0x1f43b675) {
                continue;
            }
            const fields = elements(cluster.start, cluster.end);
            const timestamp = fields.find(field => field.id === 0xe7);
            const clusterTime = timestamp
                ? unsigned(timestamp.start, timestamp.end) : 0;
            const candidates = [];
            for (const field of fields) {
                if (field.id === 0xa3) {
                    candidates.push(field);
                } else if (field.id === 0xa0) {
                    candidates.push(...elements(field.start, field.end).filter(
                        child => child.id === 0xa1));
                }
            }
            for (const block of candidates) {
                const track = vint(block.start);
                if (! videoTracks.has(track.value)) {
                    continue;
                }
                const offset = block.start + track.width;
                if (offset + 3 > block.end || bytes[offset + 2] & 6) {
                    throw new Error("Laced/truncated video blocks are unsupported.");
                }
                let relative = bytes[offset] * 256 + bytes[offset + 1];
                if (relative >= 32768) {
                    relative -= 65536;
                }
                const timeMs = (clusterTime + relative) * scaleNs / 1000000;
                if (timeMs >= 0) {
                    blocks.push(timeMs);
                }
            }
        }
        return [...new Set(blocks)].sort((first, second) => first - second);
    }

    function preceding(timestampsMs, timeMs) {
        let result = null;
        for (const timestampMs of timestampsMs) {
            if (timestampMs > timeMs) {
                break;
            }
            result = timestampMs;
        }
        return result;
    }

    return { webm, preceding };
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = VideoFrameTimings;
}
