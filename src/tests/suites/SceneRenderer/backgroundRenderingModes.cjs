"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function rendererFixture() {
    const context = vm.createContext({
        console,
        performance,
        structuredClone,
    });
    const source = fs.readFileSync(path.resolve(
        __dirname, "../../../scripts/SceneRenderer.js"
    ), "utf8");
    vm.runInContext(source, context);
    return vm.runInContext("SceneRenderer", context);
}

function pixels(width, height, channel) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const index = (y * width + x) * 4;
            data[index] = channel(x, y);
            data[index + 3] = 255;
        }
    }
    return { width, height, data };
}

function redAt(buffer, x, y) {
    return buffer.data[(y * buffer.width + x) * 4];
}

function prepare(renderer, background, definition, size = 1) {
    renderer.displayWidth = 4;
    renderer.displayHeight = 4;
    renderer.stripWidth = size;
    renderer.backgroundDefinition = {
        frameCount: 1,
        frameDelayMs: 100,
        ...definition,
    };
    renderer.backgroundImageData = background;
    renderer.backgroundFrameImageData = [background];
    renderer.backBuffer = pixels(4, 4, () => 0);
    renderer.baseBuffer = pixels(4, 4, () => 0);
}

test("fixed backgrounds are independent of the camera orientation", () => {
    const renderer = rendererFixture();
    const background = pixels(4, 4, (x, y) => x + 10 * y);
    prepare(renderer, background, {
        projection: "fixed",
        quantize: false,
    });

    renderer.drawBackgroundToBackBuffer({ angle: 0 }, 0);
    const first = [...renderer.backBuffer.data];
    renderer.drawBackgroundToBackBuffer({ angle: Math.PI }, 0);

    assert.deepEqual([...renderer.backBuffer.data], first);
    assert.equal(redAt(renderer.backBuffer, 3, 2), 23);
});

test("panorama backgrounds continue to rotate with the camera", () => {
    const renderer = rendererFixture();
    const background = pixels(16, 4, x => x);
    prepare(renderer, background, {
        projection: "panorama",
        quantize: false,
    });

    renderer.drawBackgroundToBackBuffer({ angle: Math.PI / 2 }, 0);
    assert.equal(redAt(renderer.backBuffer, 0, 0), 0);
    renderer.drawBackgroundToBackBuffer({ angle: 0 }, 0);
    assert.equal(redAt(renderer.backBuffer, 0, 0), 4);
});

test("background quantization follows each background's preference", () => {
    const renderer = rendererFixture();
    const background = pixels(4, 4, (x, y) => x + y * 10);
    prepare(renderer, background, {
        projection: "fixed",
        quantize: true,
    }, 2);

    renderer.drawBackgroundToBackBuffer({ angle: 0 }, 0);
    for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 4; x++) {
            const sampleX = Math.floor(x / 2) * 2 + 1;
            const sampleY = Math.floor(y / 2) * 2 + 1;
            assert.equal(redAt(renderer.backBuffer, x, y),
                sampleX + sampleY * 10);
        }
    }

    // A smooth image ignores the map's large Render Pixel Size.
    renderer.backgroundDefinition.quantize = false;
    renderer.drawBackgroundToBackBuffer({ angle: 0 }, 0);
    assert.equal(redAt(renderer.backBuffer, 0, 0), 0);
    assert.equal(redAt(renderer.backBuffer, 1, 0), 1);

    renderer.stripWidth = 1;
    renderer.drawBackgroundToBackBuffer({ angle: 0 }, 0);
    assert.equal(redAt(renderer.backBuffer, 0, 0), 0);
    assert.equal(redAt(renderer.backBuffer, 1, 0), 1);
});

test("procedural gradients use the configured direction and stops", () => {
    const renderer = rendererFixture();
    const calls = [];
    const context = {
        createLinearGradient(...points) {
            calls.push(["linear", ...points]);
            return {
                addColorStop(position, color) {
                    calls.push(["stop", position, color]);
                },
            };
        },
        createRadialGradient(...points) {
            calls.push(["radial", ...points]);
            return {
                addColorStop(position, color) {
                    calls.push(["stop", position, color]);
                },
            };
        },
        fillRect(...bounds) {
            calls.push(["fill", ...bounds]);
        },
    };
    const stops = [
        { position: 1, color: "#ffffff" },
        { position: 0, color: "#000000" },
    ];
    renderer.paintProceduralBackground(context, 80, 40, {
        type: "linear", angle: 90, stops,
    });
    assert.equal(calls[0][0], "linear");
    for (const [index, expected] of [0, 20, 80, 20].entries()) {
        assert.ok(Math.abs(calls[0][index + 1] - expected) < 1e-8);
    }
    assert.deepEqual(calls[1], ["stop", 0, "#000000"]);
    assert.deepEqual(calls[2], ["stop", 1, "#ffffff"]);
    assert.deepEqual(calls[3], ["fill", 0, 0, 80, 40]);

    calls.length = 0;
    renderer.paintProceduralBackground(context, 80, 40, {
        type: "radial", centerX: 0.25, centerY: 0.5,
        radius: 0.75, stops,
    });
    assert.deepEqual(calls[0], ["radial", 20, 20, 0, 20, 20, 60]);
});


test("procedural definitions rebuild the scene background without an image", () => {
    const renderer = rendererFixture();
    const calls = [];
    const context = {
        clearRect() {},
        fillRect() { calls.push("painted"); },
        createLinearGradient() {
            return { addColorStop() {} };
        },
        getImageData(x, y, width, height) {
            return pixels(width, height, () => 81);
        },
    };
    renderer.displayWidth = 6;
    renderer.displayHeight = 3;
    renderer.$backgroundCanvas = { width: 0, height: 0 };
    renderer.backgroundContext = context;
    renderer.requestSceneRedraw = () => true;
    const created = renderer.setBackgroundDefinition({
        id: "sky", type: "linear", angle: 0,
        stops: [
            { position: 0, color: "#000000" },
            { position: 1, color: "#ffffff" },
        ],
    });
    assert.equal(created, true);
    assert.equal(renderer.backgroundImageData.width, 6);
    assert.equal(renderer.backgroundImageData.height, 3);
    assert.equal(renderer.backgroundFrameImageData.length, 1);
    assert.deepEqual(calls, ["painted"]);
    assert.equal(renderer.$backgroundImage, null);
});
