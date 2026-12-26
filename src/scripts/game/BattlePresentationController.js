"use strict";

/** World-authored combat playback. BattleSystem owns all combat mechanics. */
const BattlePlaybackSchema = typeof BattlePresentationSchema !== "undefined"
    ? BattlePresentationSchema : require("../BattlePresentationSchema.js");

class BattlePresentationController {
    #worldProvider;
    #renderer;
    #video;
    #scheduleTask;
    #cancelTask;
    #active = null;
    #generation = 0;
    #playSound;
    #stopPresentationSounds;

    constructor(options = {}) {
        this.#worldProvider = options.worldProvider ?? (() => null);
        this.#renderer = options.renderer ?? null;
        this.#video = options.video ?? null;
        this.#playSound = options.playSound ?? (() => null);
        this.#stopPresentationSounds = options.stopPresentationSounds ?? (() => {});
        // Browser timers require the Window receiver (not this controller).
        this.#scheduleTask = options.scheduleTask ??
            ((callback, delayMs) => globalThis.setTimeout(callback, delayMs));
        this.#cancelTask = options.cancelTask ??
            (timerId => globalThis.clearTimeout(timerId));
    }

    resolve(actor, options = {}) {
        const world = this.#worldProvider();
        return world?.resolveBasicAttackPresentation?.({
            moveId: options.moveId ?? null,
            partyMemberDefinitionId: actor?.type ?? null,
            weaponId: actor?.equipped?.weapon ?? null,
            isPlayerCharacter: Boolean(options.isPlayerCharacter),
        }) ?? null;
    }

    resolveDefault(field) {
        const world = this.#worldProvider();
        const id = world?.battlePresentationDefaults?.[field];
        return id ? world.getBattlePresentationDefinition?.(id) ?? null : null;
    }

    interruptActivePresentation() {
        this.#active?.finish(true);
    }

    get generation() {
        return this.#generation;
    }

    cancel() {
        ++this.#generation;
        this.interruptActivePresentation();
        this.#stopPresentationSounds();
    }

    play(options = {}) {
        this.interruptActivePresentation();
        const world = this.#worldProvider();
        const presentation = options.hitResult === "prevented" ? null : options.presentation ?? null;
        const overlay = presentation?.overlayId
            ? world?.getViewportOverlayDefinition?.(presentation.overlayId)
            : null;
        const target = options.target;
        const hitResult = options.hitResult ?? false;
        const media = BattlePlaybackSchema.outcomeMedia(presentation, hitResult);
        const current = () => this.#worldProvider() === world && (options.current?.() ?? true);
        const video = this.#video;
        let finished = false;
        let completedNormally = false;
        let stopSound = null;
        let playbackStopped = false;
        let impacted = false;
        let timeout = null;
        let reactionTimer = null;
        let reactionEndsAtMs = 0;
        let frameRequest = null;
        const recordHold = (startedAtMs, durationMs) => {
            if (Number.isFinite(durationMs) && durationMs > 0) {
                reactionEndsAtMs = Math.max(
                    reactionEndsAtMs, startedAtMs + durationMs
                );
            }
        };
        const recordEffect = (effectId, startedAtMs, played) => {
            if (!effectId || played !== true) {
                return;
            }
            const durationMs = this.#renderer?.worldBattleSpriteEffects?.[
                effectId]?.durationMs ??
                world?.getSpriteEffectDefinition?.(effectId)?.durationMs ?? 0;
            recordHold(startedAtMs, durationMs);
        };
        const fired = new Set();
        const cues = [...(overlay?.cues ?? [])].sort(
            (first, second) => first.startMs - second.startMs
        );

        const impact = detail => {
            if (impacted || !current() || finished) {
                return;
            }
            impacted = true;
            const latenessMs = Math.min(detail?.cueLatenessMs ?? 0, 50);
            const startedAtMs = performance.now() - latenessMs;
            const effectId = media.effectId;
            if (media.soundId) {
                try {
                    stopSound = this.#playSound(media.soundId, () =>
                        this.#worldProvider() === world &&
                        (completedNormally || (!finished && current())));
                    if (finished && !completedNormally) {
                        stopSound?.();
                        stopSound = null;
                    }
                } catch (error) {
                    console.warn("Battle impact sound failed", error);
                }
            }
            if (finished || !current()) {
                return;
            }
            if (options.enabled !== false) {
                try {
                    if (media.animation) {
                        const played = this.#renderer
                            ?.playBattleSpriteReaction?.(
                                target?.id,
                                media.animation,
                                effectId,
                                startedAtMs
                            );
                        if (played) {
                            const sprite = this.#renderer.getBattleSprite?.(
                                target?.id
                            );
                            if (sprite?.spriteAnimationId === media.animation &&
                                sprite.spriteAnimationStartedAtMs === startedAtMs) {
                                const definition =
                                    this.#renderer.spriteDefinitions?.[sprite.spriteId];
                                recordHold(startedAtMs, this.#renderer
                                    .getSpriteAnimationDurationMs?.(
                                        definition, media.animation
                                    ));
                            }
                            recordEffect(effectId, startedAtMs,
                                sprite?.effectId === effectId &&
                                sprite?.effectStartedAtMs === startedAtMs);
                        }
                    } else if (effectId) {
                        const played = this.#renderer
                            ?.playBattleSpriteEffect?.(
                                target?.id, effectId, startedAtMs
                            );
                        recordEffect(effectId, startedAtMs, played);
                    }
                } catch (error) {
                    console.error("Battle sprite reaction failed", error);
                }
            }
            try {
                options.onImpact?.(detail);
            } catch (error) {
                console.error("Battle impact UI failed", error);
            }
        };

        const cue = (record, mediaTime) => {
            if (!current() || finished) {
                return;
            }
            const detail = {
                event: record.event,
                cue: record,
                mediaTime,
                cueLatenessMs: Math.max(0, mediaTime * 1000 - record.startMs),
            };
            if (record.event === presentation?.impactEvent) {
                impact(detail);
            }
            if (finished || !current()) {
                return;
            }
            try {
                options.onCue?.(detail);
            } catch (error) {
                console.error("Battle presentation cue failed", error);
            }
            if (hitResult !== "hit" || options.enabled === false ||
                finished || !current()) {
                return;
            }
            for (const extra of presentation?.eventEffects ?? []) {
                if (extra.event === record.event) {
                    const startedAtMs = performance.now() -
                        Math.min(detail.cueLatenessMs, 50);
                    const played = this.#renderer
                        ?.playBattleSpriteEffect?.(
                            target?.id, extra.effectId, startedAtMs
                        );
                    recordEffect(extra.effectId, startedAtMs, played);
                }
            }
        };

        const checkCues = mediaTime => {
            if (!Number.isFinite(mediaTime)) {
                return;
            }
            cues.forEach((record, index) => {
                if (fired.has(index) || record.startMs > mediaTime * 1000) {
                    return;
                }
                fired.add(index);
                try {
                    cue(record, mediaTime);
                } catch (error) {
                    console.error("Battle cue failed", error);
                }
            });
        };

        return new Promise(resolve => {
            const stopVideo = () => {
                if (playbackStopped) {
                    return;
                }
                playbackStopped = true;
                if (timeout !== null) {
                    this.#cancelTask(timeout);
                    timeout = null;
                }
                if (!video) {
                    return;
                }
                if (frameRequest !== null) {
                    video.cancelVideoFrameCallback?.(frameRequest);
                }
                video.pause?.();
                video.ontimeupdate = null;
                video.onplaying = null;
                video.onended = null;
                video.onerror = null;
                video.hidden = true;
                video.removeAttribute?.("src");
            };
            const settle = (cancelled = false) => {
                if (finished) {
                    return;
                }
                completedNormally = !cancelled && current();
                finished = true;
                if (!completedNormally) {
                    stopSound?.();
                }
                stopSound = null;
                if (reactionTimer !== null) {
                    this.#cancelTask(reactionTimer);
                    reactionTimer = null;
                }
                if (this.#active?.finish === finish) {
                    this.#active = null;
                }
                let cleanup;
                try {
                    if (cancelled) {
                        cleanup = options.onCancel?.();
                    } else if (completedNormally) {
                        cleanup = options.onFinish?.();
                    }
                } catch (error) {
                    console.error("Battle cleanup failed", error);
                }
                // End-of-combat actions (notably escape) can themselves be
                // asynchronous. The battle must not advance past them.
                Promise.resolve(cleanup).then(resolve, error => {
                    console.error("Battle cleanup failed", error);
                    resolve();
                });
            };
            const finish = (cancelled = false) => {
                if (finished) {
                    return;
                }
                if (cancelled) {
                    stopVideo();
                    settle(true);
                    return;
                }
                if (playbackStopped) {
                    return;
                }
                if (current()) {
                    // Skipped media, missing cues, and playback errors still
                    // expose the committed action outcome at one impact.
                    impact({ fallback: true, cueLatenessMs: 0 });
                }
                if (finished) {
                    return;
                }
                stopVideo();
                // Keep the reaction alive if its final keyframe extends
                // beyond the end of the overlay (or there was no overlay).
                const remainingMs = Math.max(
                    0, reactionEndsAtMs - performance.now()
                );
                if (remainingMs > 0 && current()) {
                    reactionTimer = this.#scheduleTask(
                        () => settle(false), remainingMs
                    );
                } else {
                    settle(false);
                }
            };
            this.#active = { finish };
            if (!video || !overlay?.src || options.enabled === false) {
                finish();
                return;
            }
            // When no specific event is authored, the committed result is
            // visible immediately rather than being delayed until video end.
            if (!presentation?.impactEvent) {
                impact({ fallback: true, cueLatenessMs: 0 });
            }
            if (finished) {
                return;
            }
            const onFrame = (nowMs, metadata) => {
                if (finished || playbackStopped) {
                    return;
                }
                checkCues(metadata.mediaTime);
                if (!finished && !playbackStopped) {
                    frameRequest = video.requestVideoFrameCallback(onFrame);
                }
            };
            video.ontimeupdate = () => checkCues(video.currentTime);
            video.onplaying = () => checkCues(video.currentTime);
            video.onended = () => {
                checkCues(video.currentTime);
                finish();
            };
            video.onerror = () => finish();
            video.hidden = false;
            video.src = overlay.src;
            timeout = this.#scheduleTask(() => finish(), 30000);
            if (typeof video.requestVideoFrameCallback === "function") {
                frameRequest = video.requestVideoFrameCallback(onFrame);
            }
            try {
                video.play()?.catch(error => {
                    console.warn("Battle overlay playback failed", error);
                    finish();
                });
            } catch (error) {
                console.warn("Battle overlay playback failed", error);
                finish();
            }
        });
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = BattlePresentationController;
}
