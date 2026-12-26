"use strict";

/** We isolate scripted overlays from combat animations and their callbacks. */
class BAStardOverlayAdapter {
    #video;
    #world;
    #mapId;
    #enabled = false;
    #generation = 0;
    #id = null;
    #source = null;
    #report;
    #frameCallbackId = null;
    onEvent = () => {};
    onScriptEvent = () => {};
    onDeactivate = () => {};
    #settle = null;
    #cueWaiters = [];
    #inputLocked = false;
    #lastOutcome = "cancelled";
    #host;
    #renderer;
    #createImage;
    #persistent = new Map();
    #transientSprites = new Map();
    #spriteTimers = new Map();
    #effectIds = new Set();
    #effectTimers = new Map();
    #shakeAnimation = null;
    #scheduleTask;
    #cancelTask;
    #playbackTimeout = null;
    #releaseInputLock = null;
    #effectOwners = new Map();

    #setInputLocked(locked) {
        this.#inputLocked = Boolean(locked);
        if (locked && !this.#releaseInputLock && typeof GameControl !== "undefined") {
            this.#releaseInputLock = GameControl.acquireInputLock?.("viewport overlay");
        } else if (!locked) {
            this.#releaseInputLock?.(); this.#releaseInputLock = null;
        }
    }

    get inputLocked() {
        return this.#inputLocked;
    }

    constructor(report = () => {}, video = null, options = {}) {
        this.#report = report;
        this.#host = options.host ?? (typeof document === "undefined" ? null :
            document.getElementById("viewport"));
        this.#renderer = options.renderer ??
            (typeof SceneRenderer === "undefined" ? null : SceneRenderer);
        this.#createImage = options.createImage ?? (() =>
            document.createElement("img"));
        this.#scheduleTask = options.scheduleTask ?? ((callback, delayMs) =>
            setTimeout(callback, delayMs));
        this.#cancelTask = options.cancelTask ?? (task => clearTimeout(task));
        this.#video = video ?? document.createElement("video");
        this.#video.id = "scriptViewportOverlay";
        this.#video.muted = false;
        this.#video.playsInline = true;
        this.#video.loop = false;
        this.#video.hidden = true;
        if (! video) {
            document.getElementById("viewport").appendChild(this.#video);
        }
    }

    // Scripted viewport sprites display the first authored Image frame.
    // The World never stores a Sprite Sheet or a source rectangle.
    #spriteSource(world, definition) {
        const frames = definition?.lods?.[0]?.frames;
        const frame = frames?.[definition?.defaultAnimation]?.[0];
        const imageId = frame?.imageId ?? frame?.directions?.[0]?.imageId;
        if (! imageId) {
            return null;
        }
        return world?.getImageDefinition?.(imageId)?.src ?? null;
    }

    apply(world, gameMap, preserveState = true) {
        const source = world.getViewportOverlayDefinition?.(this.#id)?.src;
        const shouldStop = this.#mapId !== gameMap.id || ! preserveState ||
            this.#id !== null && source !== this.#source;
        if (shouldStop) {
            this.stop();
        }
        if (this.#mapId !== gameMap.id || ! preserveState) {
            this.clearTransient();
        }
        if (! preserveState) {
            this.clearPersistent();
        }
        this.#world = world;
        this.#mapId = gameMap.id;
        for (const [id, record] of this.#persistent) {
            const definition = world.getSpriteDefinition?.(id);
            if (! definition || this.#spriteSource(world, definition) !== record.source ||
                ! definition.viewportPresentation) {
                this.hideSprite(id);
            }
        }
    }

    setSoundEnabled(enabled) {
        this.#video.muted = ! enabled;
    }

    setActive(active) {
        this.#enabled = Boolean(active);
        if (! this.#enabled) {
            this.onDeactivate();
            this.stop();
            this.clearPersistent();
            this.clearTransient();
        }
    }

    stop(outcome = "cancelled") {
        if (this.#playbackTimeout !== null) {
            this.#cancelTask(this.#playbackTimeout);
            this.#playbackTimeout = null;
        }
        this.#lastOutcome = outcome;
        const settle = this.#settle;
        this.#settle = null;
        this.#setInputLocked(false);
        settle?.(outcome);
        this.#settleCueWaiters(outcome);
        ++this.#generation;
        if (this.#frameCallbackId !== null) {
            this.#video.cancelVideoFrameCallback?.(this.#frameCallbackId);
            this.#frameCallbackId = null;
        }
        this.#video.ontimeupdate = null;
        this.#video.onplaying = null;
        this.#video.onended = null;
        this.#video.onerror = null;
        this.#video.pause();
        this.#video.hidden = true;
        this.#video.removeAttribute("src");
        this.#video.load();
        this.#id = null;
        this.#source = null;
        return true;
    }

    #settleCueWaiters(outcome, eventName = null) {
        const pending = this.#cueWaiters;
        this.#cueWaiters = [];
        for (const waiter of pending) {
            if (eventName !== null && waiter.eventName !== eventName) {
                this.#cueWaiters.push(waiter);
                continue;
            }
            waiter.resolve(eventName === null ? outcome : "cue");
        }
        if (pending.length !== this.#cueWaiters.length) {
            this.#setInputLocked(false);
        }
    }

    playRequest(id, context = {}) {
        const started = this.play(id, context);
        if (! started) {
            const unknown = ! this.#world?.getViewportOverlayDefinition(id);
            const outcome = unknown || this.#enabled ? "failed" : "cancelled";
            return Promise.resolve(outcome);
        }
        if (this.#id !== id) {
            return Promise.resolve(this.#lastOutcome);
        }
        const generation = this.#generation;
        this.#setInputLocked(Boolean(context.lockInput));
        const completion = new Promise(resolve => {
            this.#settle = resolve;
        });
        completion.cancel = () => {
            if (generation === this.#generation) {
                this.stop();
            }
        };
        return completion;
    }

    playUntilCue(id, eventName, context = {}) {
        const definition = this.#world?.getViewportOverlayDefinition(id);
        const knownCue = definition?.cues?.some(cue =>
            cue.event === eventName);
        if (!knownCue) {
            this.#report({ ...context.origin, source: context.source,
                helper: "play viewport overlay cue", level: "warn", code: "OVERLAY_REQUEST",
                message: definition ? `Unknown cue '${eventName}' for viewport overlay '${id}'.`
                    : `Unknown viewport overlay '${id}'.` });
        }
        const started = knownCue && this.play(id, context);
        if (! started) {
            const outcome = ! definition || ! knownCue || this.#enabled
                ? "failed" : "cancelled";
            return Promise.resolve(outcome);
        }
        const generation = this.#generation;
        this.#setInputLocked(context.lockInput !== false);
        const completion = new Promise(resolve => {
            this.#cueWaiters.push({ generation, eventName, resolve });
        });
        completion.cancel = () => {
            if (generation === this.#generation) {
                this.stop();
            }
        };
        return completion;
    }

    play(id, context = {}) {
        const definition = this.#world?.getViewportOverlayDefinition(id);
        const origin = { ...context.origin, source: context.source,
            helper: "play viewport overlay" };
        if (! definition) {
            this.#report({ ...origin, level: "warn", code: "OVERLAY_REQUEST",
                message: `Unknown viewport overlay '${id}'.` });
            return false;
        }
        if (! this.#enabled) {
            return false;
        }
        this.stop("replaced");
        const generation = this.#generation;
        this.#id = id;
        this.#source = definition.src;
        const finish = error => {
            if (generation !== this.#generation) {
                return;
            }
            this.stop(error ? "failed" : "completed");
            if (error) {
                this.#report({ ...origin, level: "warn",
                    code: "OVERLAY_PLAYBACK",
                    message: `Overlay '${id}' could not play: ${error.message}` });
            }
        };
        const fired = new Set();
        const scheduledCues = (definition.cues ?? []).map(cue =>
            ({ ...cue })).sort(
            (first, second) => first.startMs - second.startMs);
        const checkCues = mediaTime => {
            if (generation !== this.#generation) {
                return;
            }
            for (const [index, cue] of scheduledCues.entries()) {
                if (generation !== this.#generation) {
                    break;
                }
                if (fired.has(index) || cue.startMs > mediaTime * 1000) {
                    continue;
                }
                fired.add(index);
                try {
                    const detail = { overlayId: id, event: cue.event,
                        handler: "on" + cue.event[0].toUpperCase() +
                            cue.event.slice(1), cue: { ...cue }, mediaTime,
                        cueLatenessMs: Math.max(0, mediaTime * 1000 - cue.startMs),
                        origin };
                    this.#settleCueWaiters("cue", cue.event);
                    this.onEvent(structuredClone(detail));
                    if (generation === this.#generation) {
                        this.onScriptEvent(detail, context.overlayRequest);
                    }
                } catch (error) {
                    this.#report({ ...origin, level: "warn", code: "OVERLAY_EVENT",
                        message: error.message });
                }
            }
        };
        const frame = (nowMs, metadata) => {
            if (generation !== this.#generation) {
                return;
            }
            checkCues(metadata.mediaTime);
            if (generation === this.#generation) {
                this.#frameCallbackId = this.#video.requestVideoFrameCallback(frame);
            }
        };
        this.#video.ontimeupdate = () => checkCues(this.#video.currentTime);
        this.#video.onplaying = () => checkCues(this.#video.currentTime);
        if (this.#video.requestVideoFrameCallback) {
            this.#frameCallbackId = this.#video.requestVideoFrameCallback(frame);
        }
        this.#video.onended = () => {
            checkCues(this.#video.currentTime);
            if (generation === this.#generation) {
                finish();
            }
        };
        this.#video.onerror = () => finish(new Error(
            "The browser could not decode the video."));
        this.#video.hidden = false;
        this.#video.src = definition.src;
        if (Number.isSafeInteger(context.playbackTimeoutMs) &&
            context.playbackTimeoutMs > 0 && context.playbackTimeoutMs <= 60000) {
            this.#playbackTimeout = this.#scheduleTask(() =>
                finish(new Error("Viewport overlay timed out.")), context.playbackTimeoutMs);
        }
        try {
            const playback = this.#video.play();
            playback?.catch(finish);
        } catch (error) {
            finish(error);
            return false;
        }
        return true;
    }

    showSprite(id) {
        return this.#showSprite(id, this.#persistent);
    }

    showTransientSprite(id) {
        return this.#showSprite(id, this.#transientSprites);
    }

    flashSprite(id, durationMs) {
        if (! Number.isFinite(durationMs) || durationMs < 0 ||
            durationMs > 60000) {
            return false;
        }
        if (! this.showTransientSprite(id)) {
            return false;
        }
        this.#cancelSpriteTimer(id);
        const timer = this.#scheduleTask(() => {
            if (this.#spriteTimers.get(id) !== timer) {
                return;
            }
            this.#spriteTimers.delete(id);
            this.hideTransientSprite(id);
        }, durationMs);
        this.#spriteTimers.set(id, timer);
        return true;
    }

    #cancelSpriteTimer(id) {
        const timer = this.#spriteTimers.get(id);
        if (timer !== undefined) {
            this.#cancelTask(timer);
            this.#spriteTimers.delete(id);
        }
    }

    #showSprite(id, collection) {
        const definition = this.#world?.getSpriteDefinition?.(id);
        const source = this.#spriteSource(this.#world, definition);
        const layout = definition?.viewportPresentation;
        if (! this.#enabled || ! source || ! layout || ! this.#host) {
            return false;
        }
        this.#hideSprite(id, collection);
        const image = this.#createImage();
        image.alt = definition.name ?? "";
        image.src = source;
        image.classList?.add("script-viewport-sprite");
        image.dataset && (image.dataset.spriteId = id);
        Object.assign(image.style ?? {}, {
            position: "absolute",
            pointerEvents: "none",
            userSelect: "none",
            imageRendering: layout.pixelated === false ? "auto" : "pixelated",
            width: Number.isFinite(layout.width) ? `${layout.width}px` : "auto",
            height: Number.isFinite(layout.height) ? `${layout.height}px` : "auto",
            zIndex: String(Number.isInteger(layout.zIndex) ? layout.zIndex : 5),
        });
        const x = Number.isFinite(layout.x) ? layout.x : 0;
        const y = Number.isFinite(layout.y) ? layout.y : 0;
        const anchor = layout.anchor ?? "bottomLeft";
        if (anchor.includes("Right")) {
            image.style.right = `${x}px`;
        } else if (anchor === "center") {
            image.style.left = `calc(50% + ${x}px)`;
        } else {
            image.style.left = `${x}px`;
        }
        if (anchor.startsWith("top")) {
            image.style.top = `${y}px`;
        } else if (anchor === "center") {
            image.style.top = `calc(50% + ${y}px)`;
            image.style.transform = "translate(-50%, -50%)";
        } else {
            image.style.bottom = `${y}px`;
        }
        this.#host.appendChild(image);
        collection.set(id, { element: image, source });
        return true;
    }

    hideSprite(id) {
        return this.#hideSprite(id, this.#persistent);
    }

    hideTransientSprite(id) {
        this.#cancelSpriteTimer(id);
        return this.#hideSprite(id, this.#transientSprites);
    }

    #hideSprite(id, collection) {
        const record = collection.get(id);
        record?.element.remove?.();
        return collection.delete(id);
    }

    clearPersistent() {
        for (const id of [...this.#persistent.keys()]) {
            this.hideSprite(id);
        }
    }

    exportPresentationState() {
        return { sprites: [...this.#persistent.keys()] };
    }

    restorePresentationState(state) {
        this.clearPersistent();
        for (const id of state?.sprites ?? []) {
            this.showSprite(id);
        }
    }

    transitionEffect(id, value, durationMs) {
        if (! this.#enabled ||
            ! Object.hasOwn(this.#renderer?.effects ?? {}, id) ||
            ! Number.isFinite(value) || value < 0 || value > 1 ||
            ! Number.isFinite(durationMs) || durationMs < 0) {
            return false;
        }
        this.#cancelEffectTimer(id);
        this.#effectOwners.set(id, {});
        this.#renderer.transitionEffect(id, value, durationMs);
        this.#effectIds.add(id);
        return true;
    }

    #cancelEffectTimer(id) {
        const timer = this.#effectTimers.get(id);
        if (timer !== undefined) {
            this.#cancelTask(timer);
            this.#effectTimers.delete(id);
        }
    }

    pulseEffect(id, value, riseMs, holdMs, fallMs) {
        const durations = [riseMs, holdMs, fallMs];
        if (! this.#enabled ||
            ! Object.hasOwn(this.#renderer?.effects ?? {}, id) ||
            ! Number.isFinite(value) || value < 0 || value > 1 ||
            durations.some(duration => ! Number.isFinite(duration) ||
                duration < 0 || duration > 600000)) {
            return false;
        }
        this.#cancelEffectTimer(id);
        this.#effectOwners.set(id, {});
        this.#renderer.transitionEffect(id, value, riseMs);
        this.#effectIds.add(id);
        const timer = this.#scheduleTask(() => {
            if (this.#effectTimers.get(id) !== timer) {
                return;
            }
            this.#effectTimers.delete(id);
            if (this.#enabled && this.#effectIds.has(id)) {
                this.#renderer.transitionEffect(id, 0, fallMs);
            }
        }, riseMs + holdMs);
        this.#effectTimers.set(id, timer);
        return true;
    }

    shake(durationMs, intensity) {
        if (! this.#enabled || ! this.#host?.animate ||
            ! Number.isFinite(durationMs) ||
            durationMs < 0 || ! Number.isFinite(intensity) || intensity < 0) {
            return false;
        }
        this.#shakeAnimation?.cancel?.();
        const pixels = Math.min(40, intensity);
        this.#shakeAnimation = this.#host.animate([
            { transform: "translate(0, 0)" },
            { transform: `translate(${-pixels}px, ${pixels}px)` },
            { transform: `translate(${pixels}px, ${-pixels}px)` },
            { transform: "translate(0, 0)" },
        ], { duration: durationMs, iterations: Math.max(1,
            Math.ceil(durationMs / 80)) });
        return true;
    }

    ownTransient(method, args) {
        const value = this[method](...args), id = args[0];
        const sprite = method === "flashSprite" ? this.#transientSprites.get(id) : null;
        const effect = ["transitionEffect", "pulseEffect"].includes(method) ? this.#effectOwners.get(id) : null;
        const shake = method === "shake" ? this.#shakeAnimation : null;
        return {value, cancel: () => {
            if (!value) return;
            if (sprite && this.#transientSprites.get(id) === sprite) this.hideTransientSprite(id);
            if (effect && this.#effectOwners.get(id) === effect) {
                this.#cancelEffectTimer(id); this.#effectIds.delete(id); this.#effectOwners.delete(id);
                this.#renderer.transitionEffect(id, 0, 0);
            }
            if (shake && this.#shakeAnimation === shake) { shake.cancel?.(); this.#shakeAnimation = null; }
        }};
    }

    clearTransient() {
        this.#effectOwners.clear();
        for (const id of [...this.#spriteTimers.keys()]) {
            this.#cancelSpriteTimer(id);
        }
        for (const id of [...this.#transientSprites.keys()]) {
            this.hideTransientSprite(id);
        }
        this.#shakeAnimation?.cancel?.();
        this.#shakeAnimation = null;
        for (const id of [...this.#effectTimers.keys()]) {
            this.#cancelEffectTimer(id);
        }
        for (const id of this.#effectIds) {
            this.#renderer?.transitionEffect?.(id, 0, 0);
        }
        this.#effectIds.clear();
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = BAStardOverlayAdapter;
}
