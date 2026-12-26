"use strict";
// Code-authored canine jaws: a short presentation cue, with no injury or gameplay effect.
const {spawnSync} = require("node:child_process"), path = require("node:path");
const width = 320, height = 180, frames = 24, pixels = Buffer.alloc(width * height * 3 * frames);
for (let frame = 0; frame < frames; frame++) {
    const time = frame / (frames - 1), close = Math.sin(Math.min(1, time / .55) * Math.PI / 2);
    const gap = time < .55 ? 46 * (1 - close) : 20 * (time - .55) / .45;
    const top = 88 - gap, bottom = 92 + gap;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        let color = [22, 24, 29];
        const muzzle = Math.abs(x - 160) < 152;
        if (muzzle && (y < top || y > bottom)) color = [146, 98, 59];
        if (muzzle && (y > top - 30 && y < top || y > bottom && y < bottom + 20)) color = [211, 172, 117];
        const tooth = Math.abs((x - 15) % 32 - 16);
        if (x > 20 && x < 300 && (y >= top && y < top + 23 - tooth || y <= bottom && y > bottom - 18 + tooth)) color = [246, 239, 213];
        if (((x - 160) / 33) ** 2 + ((y - (top - 21)) / 14) ** 2 < 1) color = [35, 27, 25];
        const index = ((frame * height + y) * width + x) * 3;
        pixels[index] = color[0]; pixels[index + 1] = color[1]; pixels[index + 2] = color[2];
    }
}
const output = path.resolve(__dirname, "../../assets/viewport-overlays/dog-bite.webm");
const result = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "rawvideo", "-pixel_format", "rgb24",
    "-video_size", `${width}x${height}`, "-framerate", "24", "-i", "pipe:0", "-an", "-c:v", "libvpx-vp9", "-threads", "1", "-crf", "30", "-b:v", "0", "-y", output],
    {input: pixels, maxBuffer: 1024 * 1024, timeout: 30000});
if (result.error || result.status !== 0) throw result.error ?? new Error(result.stderr.toString());
console.log(output);
