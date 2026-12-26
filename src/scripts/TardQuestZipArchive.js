"use strict";

/** Narrow ZIP reader/writer for TardQuest World packages. */
class TardQuestZipArchive {
    static signatures = Object.freeze({
        localFile: 0x04034b50,
        centralFile: 0x02014b50,
        end: 0x06054b50,
    });

    static compression = Object.freeze({ stored: 0, deflated: 8 });

    static #crcTable = null;

    #blob;
    #entries;

    constructor(blob, entries) {
        this.#blob = blob;
        this.#entries = entries;
    }

    static crc32(bytes) {
        if (! this.#crcTable) {
            this.#crcTable = new Uint32Array(256);
            for (let i = 0; i < 256; ++i) {
                let value = i;
                for (let bit = 0; bit < 8; ++bit) {
                    value = value & 1
                        ? 0xedb88320 ^ (value >>> 1)
                        : value >>> 1;
                }
                this.#crcTable[i] = value >>> 0;
            }
        }

        let checksum = 0xffffffff;
        for (const byte of bytes) {
            const tableIndex = (checksum ^ byte) & 0xff;
            checksum = this.#crcTable[tableIndex] ^ (checksum >>> 8);
        }
        return (checksum ^ 0xffffffff) >>> 0;
    }

    static validatePath(path) {
        const valid = typeof path === "string" &&
            path !== "" &&
            ! path.includes("\\") &&
            ! path.includes("\0") &&
            ! path.startsWith("/") &&
            ! /^[A-Za-z]:/.test(path) &&
            path.split("/").every(part =>
                part !== "" && part !== "." && part !== ".."
            );
        if (! valid) {
            throw new Error(`Unsafe ZIP entry path: ${String(path)}`);
        }
        return path;
    }

    static async #bytes(value) {
        if (value instanceof Uint8Array) {
            return value;
        }
        if (value instanceof ArrayBuffer) {
            return new Uint8Array(value);
        }
        if (ArrayBuffer.isView(value)) {
            return new Uint8Array(
                value.buffer,
                value.byteOffset,
                value.byteLength
            );
        }
        if (value instanceof Blob) {
            return new Uint8Array(await value.arrayBuffer());
        }
        if (typeof value === "string") {
            return new TextEncoder().encode(value);
        }
        throw new TypeError("ZIP entries require binary data or text.");
    }

    static async #deflate(bytes) {
        if (typeof CompressionStream !== "function") {
            return null;
        }
        try {
            const stream = new Blob([bytes]).stream().pipeThrough(
                new CompressionStream("deflate-raw")
            );
            return new Uint8Array(await new Response(stream).arrayBuffer());
        } catch {
            return null;
        }
    }

    static async #inflate(blob) {
        if (typeof DecompressionStream !== "function") {
            throw new Error("This browser cannot decompress the World file.");
        }
        try {
            const stream = blob.stream().pipeThrough(
                new DecompressionStream("deflate-raw")
            );
            return new Uint8Array(await new Response(stream).arrayBuffer());
        } catch (error) {
            throw new Error("A compressed ZIP entry is invalid.", {
                cause: error,
            });
        }
    }

    static #dosDateTime(date = new Date()) {
        const year = Math.max(1980, Math.min(2107, date.getFullYear()));
        const time = (date.getHours() << 11) |
            (date.getMinutes() << 5) |
            Math.floor(date.getSeconds() / 2);
        const day = (year - 1980) << 9 |
            (date.getMonth() + 1) << 5 |
            date.getDate();
        return { time, date: day };
    }

    static #header(size) {
        const bytes = new Uint8Array(size);
        return { bytes, view: new DataView(bytes.buffer) };
    }

    static async create(entries, options = {}) {
        if (! Array.isArray(entries) || entries.length === 0) {
            throw new TypeError("A ZIP archive requires at least one entry.");
        }
        if (entries.length > 0xffff) {
            throw new RangeError("ZIP64 archives are not supported.");
        }

        const seen = new Set();
        const prepared = [];
        let localOffset = 0;
        const timestamp = this.#dosDateTime(options.date);
        for (const source of entries) {
            const path = this.validatePath(source.path);
            if (seen.has(path)) {
                throw new Error(`Duplicate ZIP entry: ${path}`);
            }
            seen.add(path);
            const name = new TextEncoder().encode(path);
            if (name.byteLength > 0xffff) {
                throw new RangeError(`ZIP entry name is too long: ${path}`);
            }
            const bytes = await this.#bytes(source.data);
            let compressed = bytes;
            let method = this.compression.stored;
            if (source.compress) {
                const candidate = await this.#deflate(bytes);
                if (candidate && candidate.byteLength < bytes.byteLength) {
                    compressed = candidate;
                    method = this.compression.deflated;
                }
            }
            const maximumSize = Math.max(
                bytes.byteLength,
                compressed.byteLength,
                localOffset
            );
            if (maximumSize > 0xffffffff) {
                throw new RangeError("ZIP64 archives are not supported.");
            }
            const record = {
                path,
                name,
                bytes,
                compressed,
                method,
                checksum: this.crc32(bytes),
                localOffset,
                ...timestamp,
            };
            localOffset += 30 + name.byteLength + compressed.byteLength;
            if (localOffset > 0xffffffff) {
                throw new RangeError("ZIP64 archives are not supported.");
            }
            prepared.push(record);
        }

        const localParts = [];
        const centralParts = [];
        let centralSize = 0;
        const utf8Flag = 0x0800;
        for (const entry of prepared) {
            const local = this.#header(30);
            local.view.setUint32(0, this.signatures.localFile, true);
            local.view.setUint16(4, 20, true);
            local.view.setUint16(6, utf8Flag, true);
            local.view.setUint16(8, entry.method, true);
            local.view.setUint16(10, entry.time, true);
            local.view.setUint16(12, entry.date, true);
            local.view.setUint32(14, entry.checksum, true);
            local.view.setUint32(
                18,
                entry.compressed.byteLength,
                true
            );
            local.view.setUint32(22, entry.bytes.byteLength, true);
            local.view.setUint16(26, entry.name.byteLength, true);
            localParts.push(local.bytes, entry.name, entry.compressed);

            const central = this.#header(46);
            central.view.setUint32(0, this.signatures.centralFile, true);
            central.view.setUint16(4, 20, true);
            central.view.setUint16(6, 20, true);
            central.view.setUint16(8, utf8Flag, true);
            central.view.setUint16(10, entry.method, true);
            central.view.setUint16(12, entry.time, true);
            central.view.setUint16(14, entry.date, true);
            central.view.setUint32(16, entry.checksum, true);
            central.view.setUint32(
                20,
                entry.compressed.byteLength,
                true
            );
            central.view.setUint32(24, entry.bytes.byteLength, true);
            central.view.setUint16(28, entry.name.byteLength, true);
            central.view.setUint32(42, entry.localOffset, true);
            centralParts.push(central.bytes, entry.name);
            centralSize += central.bytes.byteLength + entry.name.byteLength;
        }

        const end = this.#header(22);
        end.view.setUint32(0, this.signatures.end, true);
        end.view.setUint16(8, prepared.length, true);
        end.view.setUint16(10, prepared.length, true);
        end.view.setUint32(12, centralSize, true);
        end.view.setUint32(16, localOffset, true);
        return new Blob([...localParts, ...centralParts, end.bytes], {
            type: "application/zip",
        });
    }

    static async open(blob) {
        if (! (blob instanceof Blob)) {
            throw new TypeError("A ZIP package must be a Blob or File.");
        }
        if (blob.size < 22) {
            throw new Error("The ZIP package is truncated.");
        }
        const tailSize = Math.min(blob.size, 22 + 0xffff);
        const tailStart = blob.size - tailSize;
        const tailBytes = new Uint8Array(
            await blob.slice(tailStart).arrayBuffer()
        );
        const tailView = new DataView(
            tailBytes.buffer,
            tailBytes.byteOffset,
            tailBytes.byteLength
        );
        let endOffset = -1;
        for (let offset = tailBytes.byteLength - 22; offset >= 0; --offset) {
            if (tailView.getUint32(offset, true) === this.signatures.end) {
                endOffset = offset;
                break;
            }
        }
        if (endOffset < 0) {
            throw new Error("The ZIP package has no central directory.");
        }
        const disk = tailView.getUint16(endOffset + 4, true);
        const centralDisk = tailView.getUint16(endOffset + 6, true);
        const diskEntries = tailView.getUint16(endOffset + 8, true);
        const entryCount = tailView.getUint16(endOffset + 10, true);
        const centralSize = tailView.getUint32(endOffset + 12, true);
        const centralOffset = tailView.getUint32(endOffset + 16, true);
        const commentLength = tailView.getUint16(endOffset + 20, true);
        const endIsComplete = endOffset + 22 + commentLength ===
            tailBytes.byteLength;
        const unsupported = disk !== 0 || centralDisk !== 0 ||
            diskEntries !== entryCount || entryCount === 0xffff ||
            centralSize === 0xffffffff || centralOffset === 0xffffffff;
        if (! endIsComplete || unsupported) {
            throw new Error("Unsupported multi-disk or ZIP64 package.");
        }
        if (centralOffset + centralSize > tailStart + endOffset) {
            throw new Error("The ZIP central directory is invalid.");
        }

        const centralBytes = new Uint8Array(await blob.slice(
            centralOffset,
            centralOffset + centralSize
        ).arrayBuffer());
        const view = new DataView(
            centralBytes.buffer,
            centralBytes.byteOffset,
            centralBytes.byteLength
        );
        const entries = new Map();
        let offset = 0;
        for (let i = 0; i < entryCount; ++i) {
            if (offset + 46 > centralBytes.byteLength ||
                view.getUint32(offset, true) !==
                    this.signatures.centralFile) {
                throw new Error("The ZIP central directory is invalid.");
            }
            const flags = view.getUint16(offset + 8, true);
            const method = view.getUint16(offset + 10, true);
            const checksum = view.getUint32(offset + 16, true);
            const compressedSize = view.getUint32(offset + 20, true);
            const size = view.getUint32(offset + 24, true);
            const nameLength = view.getUint16(offset + 28, true);
            const extraLength = view.getUint16(offset + 30, true);
            const entryCommentLength = view.getUint16(offset + 32, true);
            const localOffset = view.getUint32(offset + 42, true);
            const recordSize = 46 + nameLength + extraLength +
                entryCommentLength;
            if (offset + recordSize > centralBytes.byteLength) {
                throw new Error("The ZIP central directory is truncated.");
            }
            if (flags & 0x0001) {
                throw new Error("Encrypted ZIP entries are not supported.");
            }
            if (! [this.compression.stored,
                this.compression.deflated].includes(method)) {
                throw new Error(
                    `Unsupported ZIP compression method ${method}.`
                );
            }
            const nameBytes = centralBytes.subarray(
                offset + 46,
                offset + 46 + nameLength
            );
            const path = this.validatePath(
                new TextDecoder("utf-8", { fatal: true }).decode(nameBytes)
            );
            if (entries.has(path)) {
                throw new Error(`Duplicate ZIP entry: ${path}`);
            }
            entries.set(path, Object.freeze({
                path,
                flags,
                method,
                checksum,
                compressedSize,
                size,
                localOffset,
            }));
            offset += recordSize;
        }
        if (offset !== centralBytes.byteLength) {
            throw new Error("The ZIP central directory size is invalid.");
        }
        return new TardQuestZipArchive(blob, entries);
    }

    paths() {
        return [...this.#entries.keys()];
    }

    has(path) {
        return this.#entries.has(path);
    }

    async blob(path, mimeType = "") {
        const entry = this.#entries.get(path);
        if (! entry) {
            throw new Error(`ZIP entry does not exist: ${path}`);
        }
        const headerBytes = new Uint8Array(await this.#blob.slice(
            entry.localOffset,
            entry.localOffset + 30
        ).arrayBuffer());
        if (headerBytes.byteLength !== 30) {
            throw new Error(`ZIP entry is truncated: ${path}`);
        }
        const header = new DataView(headerBytes.buffer);
        if (header.getUint32(0, true) !==
            this.constructor.signatures.localFile) {
            throw new Error(`ZIP entry header is invalid: ${path}`);
        }
        const nameLength = header.getUint16(26, true);
        const extraLength = header.getUint16(28, true);
        const dataStart = entry.localOffset + 30 + nameLength + extraLength;
        const dataEnd = dataStart + entry.compressedSize;
        if (dataEnd > this.#blob.size) {
            throw new Error(`ZIP entry data is truncated: ${path}`);
        }
        const compressedBlob = this.#blob.slice(dataStart, dataEnd);
        let bytes;
        if (entry.method === this.constructor.compression.stored) {
            bytes = new Uint8Array(await compressedBlob.arrayBuffer());
        } else {
            bytes = await this.constructor.#inflate(compressedBlob);
        }
        const validSize = bytes.byteLength === entry.size;
        const validChecksum = this.constructor.crc32(bytes) ===
            entry.checksum;
        if (! validSize || ! validChecksum) {
            throw new Error(`ZIP entry failed validation: ${path}`);
        }
        if (entry.method === this.constructor.compression.stored) {
            return this.#blob.slice(dataStart, dataEnd, mimeType);
        }
        return new Blob([bytes], { type: mimeType });
    }

    async text(path) {
        return (await this.blob(path, "application/json")).text();
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = TardQuestZipArchive;
}
