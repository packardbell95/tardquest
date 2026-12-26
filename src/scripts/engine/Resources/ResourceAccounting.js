"use strict";

/** Shared deterministic estimates for engine-owned decoded resources. */
const ResourceAccounting = (() => {
    const bytesPerRgbaPixel = 4;
    const bytesPerAudioSample = 4;
    const bytesPerMiB = 1024 * 1024;
    const categories = Object.freeze([
        "surfaces", "sprites", "backgrounds", "overlays", "portraits",
        "soundEffects", "reverb", "minimap", "other",
    ]);

    function dimension(value, name) {
        const number = Number(value);
        if (! Number.isFinite(number) || number < 0) {
            throw new TypeError(`${name} must be a non-negative number.`);
        }
        return Math.ceil(number);
    }

    function estimateImageBytes(width, height, copies = 1) {
        return dimension(width, "Image width") *
            dimension(height, "Image height") * bytesPerRgbaPixel *
            dimension(copies, "Image copies");
    }

    function estimateCanvasBytes(width, height, copies = 1) {
        return estimateImageBytes(width, height, copies);
    }

    function estimateImageDataBytes(imageData, copies = 1) {
        if (Number.isFinite(imageData?.data?.byteLength)) {
            return dimension(imageData.data.byteLength, "ImageData bytes") *
                dimension(copies, "ImageData copies");
        }
        return estimateImageBytes(imageData?.width ?? 0,
            imageData?.height ?? 0, copies);
    }

    function estimateAudioBufferBytes(buffer) {
        return dimension(buffer?.length ?? 0, "AudioBuffer length") *
            dimension(buffer?.numberOfChannels ?? 0, "AudioBuffer channels") *
            bytesPerAudioSample;
    }

    function bytesToMiB(bytes) {
        return dimension(bytes, "Bytes") / bytesPerMiB;
    }

    function miBToBytes(mib) {
        return dimension(Number(mib) * bytesPerMiB, "MiB");
    }

    return Object.freeze({ bytesPerRgbaPixel, bytesPerAudioSample,
        bytesPerMiB, categories, estimateImageBytes, estimateCanvasBytes,
        estimateImageDataBytes, estimateAudioBufferBytes, bytesToMiB,
        miBToBytes });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = ResourceAccounting;
}
