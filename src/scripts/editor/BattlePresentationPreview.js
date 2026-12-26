"use strict";

/** Read-only, cue-synchronized preview of a World Battle Presentation. */
const BattlePreviewSchema = typeof BattlePresentationSchema !== "undefined"
    ? BattlePresentationSchema : require("../BattlePresentationSchema.js");

class EditorBattlePresentationPreview {
    static neutralEffect = Object.freeze({
        durationMs: 1, interpolation: "linear", keyframes: [],
    });

    static mediaDurationMs(overlay, knownDurationMs = 0) {
        if (!overlay?.src) {
            return 0;
        }
        const frames = overlay.frameTimesMs ?? [];
        const last = frames.at(-1) ?? 0;
        const spacing = frames.length > 1
            ? Math.max(1, last - frames[frames.length - 2]) : 40;
        const lastCue = Math.max(0, ...(overlay.cues ?? [])
            .map(cue => cue.startMs));
        return Math.max(knownDurationMs, last + spacing, lastCue + 40);
    }

    static events(definition, overlay, hitResult, mediaDurationMs) {
        const hasMedia = Boolean(overlay?.src);
        const cues = hasMedia ? [...(overlay.cues ?? [])].sort(
            (first, second) => first.startMs - second.startMs
        ) : [];
        const impactCue = definition.impactEvent && cues.find(cue =>
            cue.event === definition.impactEvent);
        // Runtime fires the impact immediately when no event is specified,
        // and at video completion if an authored impact cue never arrives.
        const impactMs = !hasMedia || !definition.impactEvent ? 0 :
            impactCue?.startMs ?? mediaDurationMs;
        const events = [{
            timeMs: impactMs,
            event: definition.impactEvent ?? "Impact",
            effectId: BattlePreviewSchema.outcomeMedia(definition, hitResult).effectId,
            impact: true,
        }];
        if (hitResult === "hit") {
            for (const cue of cues) {
                for (const extra of definition.eventEffects ?? []) {
                    if (cue.event === extra.event) {
                        events.push({
                            timeMs: cue.startMs,
                            event: cue.event,
                            effectId: extra.effectId,
                            impact: false,
                        });
                    }
                }
            }
        }
        // At identical timestamps the additional cue effect supersedes
        // the impact effect, matching the renderer's last-effect-wins logic.
        return events.sort((a, b) => a.timeMs - b.timeMs ||
            Number(b.impact) - Number(a.impact));
    }

    static reactionAt(events, world, timeMs) {
        let latest = null;
        let lastEffect = null;
        for (const entry of events) {
            if (entry.timeMs > timeMs) {
                break;
            }
            latest = entry;
            const effect = entry.effectId &&
                world.getSpriteEffectDefinition(entry.effectId);
            if (effect) {
                // An event without a transformation does not cancel an
                // earlier one; each played effect replaces the preceding one.
                lastEffect = { entry, effect };
            }
        }
        if (!lastEffect) {
            return { event: latest, effect: null, progress: 0 };
        }
        const elapsedMs = timeMs - lastEffect.entry.timeMs;
        if (elapsedMs >= lastEffect.effect.durationMs) {
            return { event: latest, effect: null, progress: 0 };
        }
        return {
            event: latest, effect: lastEffect.effect,
            progress: Math.max(0, elapsedMs / lastEffect.effect.durationMs),
        };
    }

    /** Frame sampling delegates to the same animation rules as gameplay. */
    static spriteAnimationAt(
        sprite, hitAnimation, hit, timeMs, impactMs, renderer
    ) {
        if (!sprite || !renderer) {
            return null;
        }
        const reacts = hit && hitAnimation &&
            sprite.animations?.[hitAnimation] && timeMs >= impactMs;
        const animationId = reacts ? hitAnimation :
            sprite.defaultAnimation ?? "idle";
        const animation = sprite.animations?.[animationId];
        if (!animation) {
            return null;
        }
        const animationState = renderer.getSpriteAnimationState({
            spriteAnimationId: animationId,
            spriteAnimationStartedAtMs: reacts ? impactMs : 0,
        }, sprite, timeMs);
        const row = renderer.getSpriteAnimationRow({
            animationId,
            animationFrame: animationState.animationFrame,
        }, sprite);
        return {
            animationId,
            frame: animationState.animationFrame,
            frameCount: renderer.getSpriteAnimationFrameCount(
                sprite, animationId),
            row,
        };
    }

    static hitAnimationEndMs(definition, sprite, hitResult, impactMs, renderer) {
        const animationId = BattlePreviewSchema.outcomeMedia(definition, hitResult).animation;
        const durationMs = renderer?.getSpriteAnimationDurationMs(sprite, animationId);
        return durationMs > 0 ? impactMs + durationMs : 0;
    }

    /** Deterministic sample UI; never reads or changes BattleSystem HP. */
    static feedbackAt(timeMs, impactMs, hitResult, startingHp, damagePoints) {
        const maxHp = Math.max(1, Math.floor(Number(startingHp) || 1));
        const requestedDamage = Math.max(0,
            Math.floor(Number(damagePoints) || 0));
        const impacted = timeMs >= impactMs;
        const actualDamage = hitResult === "hit" ? Math.min(maxHp, requestedDamage) : 0;
        const lostHp = impacted ? actualDamage : 0;
        const visibleHp = maxHp - lostHp;
        const outcome = !impacted ? "pending" : visibleHp === 0 ? "defeated" : hitResult || "neutral";
        return {
            maxHp, visibleHp, lostHp, outcome,
            rumbling: impacted && lostHp > 0 &&
                timeMs < impactMs + 800,
        };
    }

    constructor(options) {
        Object.assign(this, options);
        this.overlay = this.definition.overlayId
            ? this.world.getViewportOverlayDefinition(
                this.definition.overlayId) : null;
        this.hasVideo = Boolean(this.overlay?.src);
        this.videoDurationMs = 0;
        this.timeMs = 0;
        this.playing = false;
        this.disposed = false;
        this.requestId = null;
        this.startedAtMs = 0;
        this.hitResult = options.hitResult ?? "hit";
        this.soundFired = false;
        this.stopSound = null;
        this.playbackGeneration = 0;
        this.visualGeneration = 0;
        this.onSoundPreferenceChange = event => {
            if (event.key === "sfxEnabled" && event.newValue === "false") {
                this.stopImpactSound();
                this.video.muted = true;
            }
        };
        globalThis.addEventListener?.("storage", this.onSoundPreferenceChange);
        this.startingHp = options.startingHp ?? 50;
        this.damagePoints = options.damagePoints ?? 12;
        this.spriteId = options.spriteId ?? "";
        this.spritePreview = new EditorSpriteEffectPreview({
            definition: EditorBattlePresentationPreview.neutralEffect,
            world: this.world,
            renderer: this.renderer,
            canvas: this.canvas,
            slider: { value: "0" },
            timeLabel: { textContent: "" },
            playButton: { textContent: "Play" },
            status: this.spriteStatus,
            frameResolver: (loadedSpriteId, baseRectangle) =>
                this.frameRectangleAt(loadedSpriteId, baseRectangle),
            onSpriteReady: () => this.renderAt(this.timeMs),
        });
        this.video.muted = true;
        this.video.playsInline = true;
        this.video.hidden = !this.hasVideo;
        if (this.hasVideo) {
            this.video.preload = "auto";
            this.video.src = this.overlay.src;
        }
        this.video.addEventListener("loadedmetadata", () => {
            if (this.disposed) {
                return;
            }
            this.videoDurationMs = Number.isFinite(this.video.duration)
                ? this.video.duration * 1000 : 0;
            this.refreshTimeline();
            this.renderAt(this.timeMs);
        });
        this.video.addEventListener("error", () => {
            if (this.disposed || !this.hasVideo) {
                return;
            }
            this.hasVideo = false;
            this.video.hidden = true;
            this.refreshTimeline();
            this.renderAt(this.timeMs);
        });
        this.refreshTimeline();
        this.seek(options.timeMs ?? 0);
        this.loadSprite(this.spriteId);
    }

    getMediaDurationMs() {
        return this.hasVideo
            ? EditorBattlePresentationPreview.mediaDurationMs(
                this.overlay, this.videoDurationMs) : 0;
    }

    outcomeMedia() {
        return BattlePreviewSchema.outcomeMedia(this.definition, this.hitResult);
    }

    setSampleValues(startingHp, damagePoints) {
        this.startingHp = startingHp;
        this.damagePoints = damagePoints;
        this.refreshTimeline();
        this.renderAt(this.timeMs);
    }

    refreshTimeline() {
        if (this.disposed) {
            return;
        }
        const mediaDurationMs = this.getMediaDurationMs();
        this.events = EditorBattlePresentationPreview.events(
            this.definition,
            this.hasVideo ? this.overlay : null,
            this.hitResult, mediaDurationMs
        );
        const effectEndMs = Math.max(0, ...this.events.map(event => {
            const effect = this.world.getSpriteEffectDefinition(
                event.effectId);
            return event.timeMs + (effect?.durationMs ?? 0);
        }));
        const impact = this.events.find(event => event.impact);
        const sprite = this.world.getSpriteDefinition?.(this.spriteId);
        const animationEndMs = impact
            ? EditorBattlePresentationPreview.hitAnimationEndMs(
                this.definition, sprite, this.hitResult,
                impact.timeMs, this.renderer
            ) : 0;
        this.durationMs = Math.max(350, mediaDurationMs,
            effectEndMs + 100, animationEndMs + 100);
        this.markers.replaceChildren();
        const cueList = this.hasVideo ? (this.overlay?.cues ?? []) : [];
        for (const cue of cueList) {
            const marker = document.createElement("button");
            marker.type = "button";
            marker.className = "battle-preview-cue";
            marker.style.left = `${cue.startMs / this.durationMs * 100}%`;
            marker.title = `${cue.event} · ${Math.round(cue.startMs)} ms`;
            marker.setAttribute("aria-label", marker.title);
            marker.addEventListener("click", () => {
                this.seek(cue.startMs);
            });
            this.markers.appendChild(marker);
        }
        if (impact) {
            this.impactMarker.style.left =
                `${impact.timeMs / this.durationMs * 100}%`;
        }
        this.impactMarker.hidden = !impact;
    }

    frameRectangleAt(loadedSpriteId, baseRectangle) {
        if (!loadedSpriteId || loadedSpriteId !== this.spriteId) {
            return baseRectangle;
        }
        const sprite = this.world.getSpriteDefinition(loadedSpriteId);
        const animation = this.animationAt(sprite);
        const frame = sprite?.lods?.[0]?.frames?.[
            animation?.animationId]?.[animation?.frame];
        const imageId = frame?.imageId ??
            frame?.directions?.[0]?.imageId;
        const image = this.world.getImageDefinition(imageId);
        if (!image?.src) {
            return baseRectangle;
        }
        const cached = this.spritePreview.constructor.cachedSpriteImage(
            this.world, image.src);
        if (cached) {
            this.spritePreview.source = cached;
            return { x: 0, y: 0, width: image.width,
                height: image.height };
        }
        if (this.pendingFrameSource !== image.src) {
            this.pendingFrameSource = image.src;
            const bitmap = new Image();
            bitmap.onload = () => {
                if (this.disposed) {
                    return;
                }
                this.spritePreview.constructor.rememberSpriteImage(
                    this.world, image.src, bitmap);
                this.spritePreview.paint();
            };
            bitmap.src = image.src;
        }
        return baseRectangle;
    }

    animationAt(sprite) {
        const impact = this.events.find(event => event.impact);
        return EditorBattlePresentationPreview.spriteAnimationAt(
            sprite, this.outcomeMedia().animation,
            Boolean(this.outcomeMedia().animation), this.timeMs,
            impact?.timeMs ?? 0, this.renderer
        );
    }

    loadSprite(spriteId) {
        this.spriteId = spriteId;
        this.refreshTimeline();
        this.seek(this.timeMs);
        this.spritePreview.loadSprite(spriteId);
    }

    setOutcome(hitResult) {
        this.hitResult = hitResult;
        this.refreshTimeline();
        this.seek(this.timeMs);
    }

    seek(timeMs, updateVideo = true) {
        if (this.disposed) return;
        this.pause();
        this.renderAt(timeMs, updateVideo);
        const impactMs = this.events.find(event => event.impact)?.timeMs ?? 0;
        this.soundFired = this.timeMs > impactMs;
    }

    renderAt(timeMs, updateVideo = true) {
        if (this.disposed) {
            return;
        }
        this.timeMs = Math.max(0, Math.min(this.durationMs,
            Number(timeMs) || 0));
        if (updateVideo && this.hasVideo && this.video.readyState > 0) {
            const duration = Number.isFinite(this.video.duration)
                ? this.video.duration : this.getMediaDurationMs() / 1000;
            const position = Math.min(duration,
                Math.max(0, this.timeMs / 1000));
            if (Math.abs(this.video.currentTime - position) > 0.015) {
                this.video.currentTime = position;
            }
        }
        const reaction = EditorBattlePresentationPreview.reactionAt(
            this.events, this.world, this.timeMs);
        this.spritePreview.definition = reaction.effect ??
            EditorBattlePresentationPreview.neutralEffect;
        this.spritePreview.seek(reaction.progress);
        this.slider.value = String(Math.round(
            this.timeMs / this.durationMs * 1000));
        this.timeLabel.textContent =
            `${Math.round(this.timeMs)} / ${Math.round(this.durationMs)} ms`;
        this.playhead.style.left =
            `${this.timeMs / this.durationMs * 100}%`;
        const latest = reaction.event;
        const eventLabel = latest ? (latest.impact
            ? "Impact" : latest.event) : "Awaiting impact";
        const effectLabel = reaction.effect
            ? ` — ${reaction.effect.name}` : "";
        this.status.textContent = `${eventLabel}${effectLabel}${this.soundError ?? ""}`;
        this.paintFeedback();
        if (this.spritePreview.loadedSpriteId === this.spriteId &&
            this.spriteId) {
            const sprite = this.world.getSpriteDefinition(this.spriteId);
            const animation = this.animationAt(sprite);
            if (animation) {
                this.status.textContent += ` · ${animation.animationId} ` +
                    `${animation.frame + 1}/${animation.frameCount}`;
            }
            if (this.outcomeMedia().animation &&
                !sprite?.animations?.[this.outcomeMedia().animation]) {
                this.status.textContent += " · Target animation unavailable";
            }
        }
        if (!this.hasVideo && this.overlay?.src) {
            this.status.textContent += " (video unavailable)";
        }
    }

    paintFeedback() {
        if (!this.feedbackHpMeter) {
            return;
        }
        const impact = this.events.find(event => event.impact);
        const feedback = EditorBattlePresentationPreview.feedbackAt(
            this.timeMs, impact?.timeMs ?? 0, this.hitResult,
            this.startingHp, this.damagePoints
        );
        const sprite = this.world.getSpriteDefinition?.(this.spriteId);
        const target = sprite?.name ?? "Target";
        this.feedbackHpMeter.max = feedback.maxHp;
        this.feedbackHpMeter.value = feedback.visibleHp;
        this.feedbackHpText.textContent =
            `${feedback.visibleHp} / ${feedback.maxHp} HP`;
        const log = {
            pending: "Awaiting impact — HP and log remain unchanged.",
            miss: `Attack misses ${target}!`,
            blocked: `Attack can't even scratch ${target}!`,
            hit: feedback.lostHp ? `${target} takes ${feedback.lostHp} HP damage!` : `Attack connects with ${target}!`,
            neutral: "Action resolves.",
            defeated: `${target} takes ${feedback.lostHp} HP damage ` +
                "and is defeated!",
        };
        this.feedbackLog.textContent = log[feedback.outcome];
        this.feedbackHost.classList.toggle("is-rumbling",
            feedback.rumbling && this.playing);
        this.feedbackHost.dataset.outcome = feedback.outcome;
    }

    play() {
        if (this.disposed || this.playing) {
            return;
        }
        if (this.timeMs >= this.durationMs) {
            this.seek(0);
        }
        this.stopImpactSound();
        const generation = ++this.visualGeneration;
        this.soundError = "";
        this.playing = true;
        this.video.muted = globalThis.localStorage?.getItem("sfxEnabled") === "false";
        this.playImpactSound();
        this.playButton.textContent = "Pause";
        this.paintFeedback();
        this.startedAtMs = performance.now() - this.timeMs;
        if (this.hasVideo) {
            try {
                const result = this.video.play();
                result?.catch(() => {
                    if (this.disposed || !this.playing ||
                        this.visualGeneration !== generation) {
                        return;
                    }
                    this.hasVideo = false;
                    this.video.hidden = true;
                    this.refreshTimeline();
                    this.startedAtMs = performance.now() - this.timeMs;
                });
            } catch (error) {
                this.hasVideo = false;
                this.video.hidden = true;
                this.refreshTimeline();
            }
        }
        this.requestId = requestAnimationFrame(timeMs => this.tick(timeMs, generation));
    }

    tick(nowMs, generation = this.visualGeneration) {
        if (generation !== this.visualGeneration) {
            return;
        }
        this.requestId = null;
        if (this.disposed || !this.playing) {
            return;
        }
        let timeMs = nowMs - this.startedAtMs;
        // The decoded media time, not the JS clock, determines cue timing.
        // Once the video ends, continue the clock for the sprite effect tail.
        if (this.hasVideo && !this.video.ended) {
            timeMs = this.video.currentTime * 1000;
            this.startedAtMs = nowMs - timeMs;
        }
        this.renderAt(timeMs, false);
        this.playImpactSound();
        if (this.timeMs >= this.durationMs) {
            this.finishVisualPlayback();
            return;
        }
        this.requestId = requestAnimationFrame(nextMs => this.tick(nextMs, generation));
    }

    playImpactSound() {
        if (!this.playing || this.soundFired ||
            this.timeMs < (this.events.find(event => event.impact)?.timeMs ?? 0)) return;
        this.soundFired = true;
        const id = this.outcomeMedia().soundId;
        if (id && typeof BAStardAudioAdapter !== "undefined" &&
            globalThis.localStorage?.getItem("sfxEnabled") !== "false") {
            const generation = this.playbackGeneration;
            const current = () => !this.disposed &&
                this.playbackGeneration === generation &&
                globalThis.localStorage?.getItem("sfxEnabled") !== "false";
            this.stopSound = BAStardAudioAdapter.playWorldOneShot(this.world, id, {
                current,
                onError: () => {
                    if (!current()) return;
                    this.soundError = " · Impact sound unavailable";
                    this.status.textContent += this.soundError;
                },
                onEnd: () => {
                    if (this.playbackGeneration === generation) {
                        this.stopSound = null;
                    }
                },
            });
        }
    }

    stopImpactSound() {
        ++this.playbackGeneration;
        this.stopSound?.();
        this.stopSound = null;
    }

    pause() {
        this.stopImpactSound();
        this.finishVisualPlayback();
    }

    finishVisualPlayback() {
        ++this.visualGeneration;
        this.playing = false;
        this.playButton.textContent = "Play";
        this.paintFeedback();
        if (this.requestId !== null) {
            cancelAnimationFrame(this.requestId);
            this.requestId = null;
        }
        this.video.pause();
        this.video.muted = true;
    }

    dispose() {
        this.pause();
        this.disposed = true;
        globalThis.removeEventListener?.("storage", this.onSoundPreferenceChange);
        this.spritePreview.dispose();
        this.video.removeAttribute("src");
        this.video.load();
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = EditorBattlePresentationPreview;
}
