"use strict";

/** Read-only editor preview of the renderer's World-authored sprite effects. */
class EditorSpriteEffectPreview {
    constructor(options) {
        this.definition = options.definition;
        this.world = options.world;
        this.renderer = options.renderer;
        this.canvas = options.canvas;
        this.slider = options.slider;
        this.timeLabel = options.timeLabel;
        this.playButton = options.playButton;
        this.status = options.status;
        this.context = this.canvas.getContext("2d");
        this.source = this.makeSampleSprite();
        this.sourceRectangle = { x: 0, y: 0, width: 32, height: 32 };
        this.loadedSpriteId = "";
        // The combined Battle Preview can choose a different animation row
        // without changing the Sprite Effect editor's original source frame.
        this.frameResolver = options.frameResolver ?? null;
        this.onSpriteReady = options.onSpriteReady ?? null;
        this.progress = 0;
        this.playing = false;
        this.requestId = null;
        this.loadVersion = 0;
        this.disposed = false;
        this.paint();
    }

    // Rebuilding the definition inspector must not briefly display the
    // sample in place of a World Sprite that has already loaded.
    static loadedSpriteImages = new WeakMap();

    static cachedSpriteImage(world, src) {
        return this.loadedSpriteImages.get(world)?.get(src) ?? null;
    }

    static rememberSpriteImage(world, src, image) {
        let images = this.loadedSpriteImages.get(world);
        if (!images) {
            images = new Map();
            this.loadedSpriteImages.set(world, images);
        }
        images.set(src, image);
    }

    static resolveSpriteFrame(world, spriteId) {
        const sprite = spriteId && world.getSpriteDefinition(spriteId);
        if (!sprite || sprite.type !== "billboard") {
            return null;
        }
        const frame = sprite.lods?.[0]?.frames?.[
            sprite.defaultAnimation]?.[0];
        const imageId = frame?.imageId ??
            frame?.directions?.[0]?.imageId;
        const image = world.getImageDefinition(imageId);
        if (!image?.src) {
            return null;
        }
        return {
            src: image.src,
            rectangle: { x: 0, y: 0, width: image.width,
                height: image.height },
        };
    }

    makeSampleSprite() {
        const canvas = document.createElement("canvas");
        canvas.width = 32;
        canvas.height = 32;
        const context = canvas.getContext("2d");
        context.fillStyle = "#56728a";
        context.fillRect(6, 7, 20, 21);
        context.fillRect(10, 3, 12, 5);
        context.fillStyle = "#91bbd0";
        context.fillRect(7, 8, 18, 4);
        context.fillStyle = "#f5f0d6";
        context.fillRect(10, 14, 4, 5);
        context.fillRect(19, 14, 4, 5);
        context.fillStyle = "#1a222e";
        context.fillRect(12, 16, 2, 3);
        context.fillRect(21, 16, 2, 3);
        context.fillStyle = "#e0a58a";
        context.fillRect(14, 24, 6, 3);
        return canvas;
    }

    loadSprite(spriteId) {
        const generation = ++this.loadVersion;
        const frame = EditorSpriteEffectPreview.resolveSpriteFrame(
            this.world, spriteId
        );
        if (!frame) {
            this.source = this.makeSampleSprite();
            this.sourceRectangle = { x: 0, y: 0, width: 32, height: 32 };
            this.loadedSpriteId = "";
            this.status.textContent =
                "Sample sprite (no World sprite selected)";
            this.onSpriteReady?.();
            this.paint();
            return;
        }
        const cached = EditorSpriteEffectPreview.cachedSpriteImage(
            this.world, frame.src
        );
        if (cached) {
            this.source = cached;
            this.sourceRectangle = frame.rectangle;
            this.loadedSpriteId = spriteId;
            this.status.textContent = "Using the selected World Sprite";
            this.onSpriteReady?.();
            this.paint();
            return;
        }
        // While switching sprites, keep the previous frame visible until
        // the replacement has loaded instead of flashing the sample.
        this.status.textContent = "Loading sprite…";
        const image = new Image();
        image.onload = () => {
            if (this.disposed || generation !== this.loadVersion) {
                return;
            }
            EditorSpriteEffectPreview.rememberSpriteImage(
                this.world, frame.src, image
            );
            this.source = image;
            this.sourceRectangle = frame.rectangle;
            this.loadedSpriteId = spriteId;
            this.status.textContent = "Using the selected World Sprite";
            this.onSpriteReady?.();
            this.paint();
        };
        image.onerror = () => {
            if (this.disposed || generation !== this.loadVersion) {
                return;
            }
            this.source = this.makeSampleSprite();
            this.sourceRectangle = { x: 0, y: 0, width: 32, height: 32 };
            this.loadedSpriteId = "";
            this.status.textContent =
                "Could not load that Sprite Image; showing sample sprite";
            this.onSpriteReady?.();
            this.paint();
        };
        image.src = frame.src;
    }

    seek(progress, pause = true) {
        if (pause) {
            this.pause();
        }
        this.progress = Math.max(0, Math.min(1, Number(progress) || 0));
        this.paint();
    }

    play() {
        if (this.disposed || this.playing) {
            return;
        }
        if (this.progress >= 1) {
            this.progress = 0;
        }
        this.playing = true;
        this.playButton.textContent = "Pause";
        this.startedAtMs = performance.now() -
            this.progress * this.definition.durationMs;
        this.requestId = requestAnimationFrame(timeMs => this.tick(timeMs));
    }

    tick(timeMs) {
        this.requestId = null;
        if (!this.playing || this.disposed) {
            return;
        }
        this.seek((timeMs - this.startedAtMs) /
            this.definition.durationMs, false);
        if (this.progress >= 1) {
            this.pause();
            return;
        }
        this.requestId = requestAnimationFrame(nextMs => this.tick(nextMs));
    }

    pause() {
        this.playing = false;
        this.playButton.textContent = "Play";
        if (this.requestId !== null) {
            cancelAnimationFrame(this.requestId);
            this.requestId = null;
        }
    }

    paint() {
        if (this.disposed) {
            return;
        }
        const context = this.context;
        const canvas = this.canvas;
        const width = canvas.width;
        const height = canvas.height;
        context.clearRect(0, 0, width, height);
        context.fillStyle = "#202633";
        context.fillRect(0, 0, width, height);
        context.fillStyle = "#333d50";
        context.fillRect(0, height - 48, width, 48);
        context.fillStyle = "#48536b";
        context.fillRect(0, height - 48, width, 2);

        // The editor samples exactly the same keyframe interpolation and
        // frame tint pipeline used by battle rendering.
        const effect = this.renderer.sampleBattleSpriteEffect(
            this.definition, this.progress
        );
        const sourceRectangle = this.frameResolver?.(
            this.loadedSpriteId, this.sourceRectangle
        ) ?? this.sourceRectangle;
        const prepared = this.renderer.prepareBattleSpriteFrame(
            this.source, sourceRectangle, effect
        );
        const aspect = sourceRectangle.width / sourceRectangle.height;
        const drawHeight = Math.min(134, 145 / aspect);
        const drawWidth = drawHeight * aspect;
        const radians = Math.PI / 180;
        context.save();
        context.imageSmoothingEnabled = false;
        context.translate(
            width / 2 + effect.translateX,
            (height - 48) / 2 + effect.translateY
        );
        context.transform(1, Math.tan(effect.skewY * radians),
            Math.tan(effect.skewX * radians), 1, 0, 0);
        context.rotate(effect.rotation * radians);
        context.scale(effect.scaleX, effect.scaleY);
        context.globalAlpha = Math.max(0, Math.min(1, effect.opacity));
        context.filter =
            `brightness(${Math.max(0, effect.brightness)}) ` +
            `contrast(${Math.max(0, effect.contrast)}) ` +
            `hue-rotate(${effect.hueRotation}deg) ` +
            `invert(${Math.max(0, Math.min(1, effect.invert))})`;
        context.drawImage(prepared, -drawWidth / 2, -drawHeight / 2,
            drawWidth, drawHeight);
        context.restore();
        this.slider.value = String(Math.round(this.progress * 1000));
        const elapsedMs = Math.round(
            this.definition.durationMs * this.progress
        );
        this.timeLabel.textContent =
            `${elapsedMs} / ${this.definition.durationMs} ms`;
        this.onProgress?.(this.progress);
    }

    dispose() {
        this.pause();
        ++this.loadVersion;
        this.disposed = true;
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = EditorSpriteEffectPreview;
}
