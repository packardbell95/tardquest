"use strict";

/** Game audio transport stays independent of editor audio and script lifetimes. */
class BAStardAudioAdapter {
    musicPlayer;
    #world;
    #mapId = null;
    #defaultId = null;
    #overrideId = null;
    #transport = "playing";
    #enabled = false;
    #soundEnabled = true;
    #effects = new Set();
    #presentationSounds = new Set();
    #performances = new Map();
    #report;
    #requestSequence = 0;
    #effectGeneration = 0;
    #transportRevision = 0;
    #pendingSpatialSounds = new Map();
    #spatialFlushScheduled = false;
    #spatialFlushGeneration = 0;
    #spatialVoiceSequence = 0;
    #spatialCounters = {
        spatialEmissionsReceived: 0,
        spatialVoicesRendered: 0,
        spatialDuplicateVoicesSuppressed: 0,
    };
    spatial = typeof SpatialAudioRenderer === "undefined"
        ? null : new SpatialAudioRenderer();

    constructor(report = () => {}, musicPlayer = new MapMusicPlayer()) {
        this.musicPlayer = musicPlayer;
        this.#report = report;
    }

    apply(world, gameMap, preserveState = true) {
        const changedWorld = this.#world !== null && this.#world !== world;
        if (changedWorld) {
            this.spatial?.clearDecodedResources?.();
        }
        const changedMap = this.#mapId !== gameMap.id;
        if (changedWorld || changedMap || ! preserveState) {
            this.stopPresentationSounds();
            this.#clearPendingSpatialSounds();
            this.spatial?.stopAll?.();
            this.#cancelPerformances();
            ++this.#effectGeneration;
            this.musicPlayer.onError = null;
            this.#overrideId = null;
            this.#transport = "playing";
            for (const audio of this.#effects) {
                audio.pause();
                audio.removeAttribute("src");
                audio.load();
            }
            this.#effects.clear();
        }
        this.#world = world;
        this.#mapId = gameMap.id;
        this.#defaultId = gameMap.musicId;
        if (! preserveState) {
            this.musicPlayer.update(null, null, false);
        }
        this.sync();
    }

    getRuntimeResourceUsage() {
        return this.spatial?.getUsageSnapshot?.() ?? null;
    }

    getSpatialPlaybackStats() {
        return Object.freeze({ ...this.#spatialCounters,
            pendingSpatialVoices: this.#pendingSpatialSounds.size });
    }

    setActive(active) {
        this.#enabled = Boolean(active);
        this.spatial?.setActive(this.#enabled && this.#soundEnabled);
        if (! this.#enabled) {
            this.stopPresentationSounds();
            this.#clearPendingSpatialSounds();
            this.#cancelPerformances();
            ++this.#effectGeneration;
            for (const audio of this.#effects) {
                audio.pause();
            }
            this.#effects.clear();
        }
        this.sync();
    }

    setSoundEnabled(enabled) {
        this.#soundEnabled = Boolean(enabled);
        this.spatial?.setActive(this.#enabled && this.#soundEnabled);
        if (! this.#soundEnabled) {
            this.stopPresentationSounds();
            this.#clearPendingSpatialSounds();
            this.#cancelPerformances();
            ++this.#effectGeneration;
            for (const audio of this.#effects) {
                audio.pause();
                audio.removeAttribute("src");
                audio.load();
            }
            this.#effects.clear();
        }
    }

    sync() {
        const id = this.#overrideId ?? this.#defaultId;
        const source = this.#world?.getMusicDefinition(id)?.src;
        this.musicPlayer.update(id, source,
            this.#enabled && this.#transport === "playing");
    }

    #origin(context, helper) {
        return { ...context.origin, source: context.source, helper,
            requestId: `audio_${++this.#requestSequence}` };
    }

    #failure(origin, message, code = "AUDIO_REQUEST") {
        this.#report({ ...origin, level: "warn", message, code });
        return false;
    }

    #observe(audio, origin) {
        let reported = false;
        const generation = this.#effectGeneration;
        const failed = error => {
            if (! reported && generation === this.#effectGeneration) {
                reported = true;
                this.#failure(origin, error?.message ?? "Audio could not play.",
                    "AUDIO_PLAYBACK");
            }
        };
        audio.addEventListener("error", () => failed(audio.error), { once: true });
        return failed;
    }

    stopPresentationSounds() {
        for (const stop of this.#presentationSounds) stop();
        this.#presentationSounds.clear();
    }

    /** Owned, nonspatial World sound usable by both game and editor preview. */
    static playWorldOneShot(world, id, { current = () => true, volume = 1,
        onError = () => {}, onEnd = () => {} } = {}) {
        const source = world?.getSoundEffectDefinition?.(id)?.src;
        if (!current()) return null;
        if (!source) {
            onError(new Error(`Unknown sound '${id}'.`));
            return null;
        }
        let audio;
        let stopped = false;
        const stop = () => {
            if (stopped) return;
            stopped = true;
            if (audio) {
                audio.pause();
                audio.removeAttribute("src");
                audio.load();
            }
            onEnd();
        };
        const fail = error => {
            if (!stopped && current()) onError(error);
            stop();
        };
        try {
            audio = new Audio(source);
            audio.volume = volume;
            audio.addEventListener("ended", stop, { once: true });
            audio.addEventListener("error", () => fail(audio.error), { once: true });
            Promise.resolve(audio.play()).then(() => {
                if (stopped) audio.pause();
                else if (!current()) stop();
            }, fail);
        } catch (error) {
            fail(error);
        }
        return stopped ? null : stop;
    }

    playPresentationSound(id, current = () => true) {
        const world = this.#world;
        const generation = this.#effectGeneration;
        let stop;
        stop = BAStardAudioAdapter.playWorldOneShot(world, id, {
            current: () => this.#world === world &&
                this.#effectGeneration === generation &&
                this.#enabled && this.#soundEnabled && current(),
            onError: error => console.warn("Battle impact sound failed", error),
            onEnd: () => this.#presentationSounds.delete(stop),
        });
        if (stop) this.#presentationSounds.add(stop);
        return stop;
    }

    playSound(id, volume, context) {
        const origin = this.#origin(context, "play sound");
        const source = this.#world?.getSoundEffectDefinition(id)?.src;
        if (! source) {
            return this.#failure(origin, `Unknown sound '${id}'.`, "ASSET_MISSING");
        }
        if (! this.#enabled || ! this.#soundEnabled) {
            return this.#failure(origin, "Game audio is inactive.");
        }
        const audio = new Audio(source);
        audio.volume = volume;
        this.#effects.add(audio);
        const failed = this.#observe(audio, origin);
        audio.addEventListener("ended", () => this.#effects.delete(audio),
            { once: true });
        audio.addEventListener("error", () => this.#effects.delete(audio),
            { once: true });
        try {
            Promise.resolve(audio.play()).catch(error => {
                this.#effects.delete(audio);
                failed(error);
            });
        } catch (error) {
            this.#effects.delete(audio);
            failed(error);
            return false;
        }
        return true;
    }

    playSpatialSound(definition, result, context = null, playback = {}) {
        if (! this.#enabled || ! this.#soundEnabled) {
            return context
                ? this.#failure(this.#origin(context, "emit sound"),
                    "Game audio is inactive.")
                : false;
        }
        const origin = context ? this.#origin(context, "emit sound") : {};
        const soundId = definition?.id ?? definition?.src;
        if (! soundId) {
            return this.#failure(origin, "Spatial sound has no asset ID.",
                "SOUND_SOURCE");
        }
        ++this.#spatialCounters.spatialEmissionsReceived;
        const pending = this.#pendingSpatialSounds.get(soundId);
        if (pending) {
            ++this.#spatialCounters.spatialDuplicateVoicesSuppressed;
        }
        if (! pending || result.perceivedAmplitude >
            pending.result.perceivedAmplitude) {
            pending?.playback?.onSuppressed?.();
            this.#pendingSpatialSounds.set(soundId,
                { definition, result, origin, playback });
        } else {
            playback.onSuppressed?.();
        }
        if (! this.#spatialFlushScheduled) {
            this.#spatialFlushScheduled = true;
            const generation = ++this.#spatialFlushGeneration;
            Promise.resolve().then(() => {
                if (generation === this.#spatialFlushGeneration) {
                    this.flushSpatialSounds();
                }
            });
        }
        return true;
    }

    flushSpatialSounds() {
        this.#spatialFlushScheduled = false;
        const sounds = [...this.#pendingSpatialSounds.values()];
        this.#pendingSpatialSounds.clear();
        if (! this.#enabled || ! this.#soundEnabled) {
            return 0;
        }
        for (const { definition, result, origin, playback } of sounds) {
            ++this.#spatialCounters.spatialVoicesRendered;
            const voiceId = playback.voiceId ??
                `spatialVoice_${++this.#spatialVoiceSequence}`;
            try {
                Promise.resolve(this.spatial?.play(definition, result, {
                    ...playback,
                    voiceId,
                    rearMuffleEnabled:
                        this.#world?.sensory?.hearing?.rearMuffleEnabled,
                })).then(value => {
                    if (value === false) playback.onFailed?.();
                }).catch(error => {
                    playback.onFailed?.(error);
                    this.#report({ ...origin, level: "warn",
                        message: error.message, code: "SPATIAL_AUDIO_PLAYBACK" });
                });
            } catch (error) {
                playback.onFailed?.(error);
                this.#report({ ...origin, level: "warn",
                    message: error.message, code: "SPATIAL_AUDIO_PLAYBACK" });
            }
        }
        return sounds.length;
    }

    playPersistentSpatialSound(definition, result, playback = {}, context = null) {
        if (! this.#enabled || ! this.#soundEnabled) return false;
        const voiceId = playback.voiceId ??
            `spatialVoice_${++this.#spatialVoiceSequence}`;
        const origin = context ? this.#origin(context, "emit repeating sound") : {};
        try {
            Promise.resolve(this.spatial?.play(definition, result, {
                ...playback, voiceId, repeating: true,
                rearMuffleEnabled:
                    this.#world?.sensory?.hearing?.rearMuffleEnabled,
            })).then(value => {
                if (value === false) playback.onFailed?.();
            }).catch(error => {
                playback.onFailed?.(error);
                this.#report({ ...origin, level: "warn", message: error.message,
                    code: "SPATIAL_AUDIO_PLAYBACK" });
            });
        } catch (error) {
            playback.onFailed?.(error);
            this.#report({ ...origin, level: "warn", message: error.message,
                code: "SPATIAL_AUDIO_PLAYBACK" });
            return false;
        }
        return voiceId;
    }

    playSpatialSpeech(samples, result, playback = {}) {
        if (! this.#enabled || ! this.#soundEnabled) return false;
        const voiceId = playback.voiceId ??
            `spatialSpeech_${++this.#spatialVoiceSequence}`;
        try {
            Promise.resolve(this.spatial?.playSamples(
                samples, playback.sampleRate ?? 22050, result, {
                    ...playback, voiceId,
                    rearMuffleEnabled:
                        this.#world?.sensory?.hearing?.rearMuffleEnabled,
                }
            )).then(value => {
                if (value === false) playback.onFailed?.();
            }).catch(error => playback.onFailed?.(error));
        } catch (error) {
            playback.onFailed?.(error);
            return false;
        }
        return voiceId;
    }

    updateSpatialVoice(id, result, acousticProfile = null) {
        return this.spatial?.updateVoice?.(id, result, {
            rampSeconds: 0.15,
            ...(acousticProfile ? { acousticProfile } : {}),
            rearMuffleEnabled:
                this.#world?.sensory?.hearing?.rearMuffleEnabled,
        }) ?? false;
    }

    stopSpatialVoice(id, graceful = false) {
        return this.spatial?.stopVoice?.(id, { graceful }) ?? false;
    }

    #clearPendingSpatialSounds() {
        this.#pendingSpatialSounds.clear();
        this.#spatialFlushScheduled = false;
        ++this.#spatialFlushGeneration;
    }

    isPerformanceActive(id) {
        return this.#performances.has(id);
    }

    isMusicSuppressedByPerformance() {
        return [...this.#performances.values()].some(
            performance => performance.suppressesMusic
        );
    }

    playSoundPerformance(id, volume, suppressMusic, context) {
        const origin = this.#origin(context, "play sound performance");
        const source = this.#world?.getSoundEffectDefinition(id)?.src;
        if (! source) {
            this.#failure(origin, `Unknown sound '${id}'.`, "ASSET_MISSING");
            return Promise.resolve("failed");
        }
        if (! this.#enabled || ! this.#soundEnabled) {
            this.#failure(origin, "Game audio is inactive.");
            return Promise.resolve("cancelled");
        }
        if (this.#performances.has(id)) {
            this.#failure(origin, `Sound performance '${id}' is already active.`,
                "AUDIO_ACTIVE");
            return Promise.resolve("failed");
        }

        const audio = new Audio(source);
        audio.volume = volume;
        this.#effects.add(audio);
        const priorTransport = this.#transport;
        const transportRevision = this.#transportRevision;
        const shouldRestoreMusic = suppressMusic && priorTransport === "playing";
        if (shouldRestoreMusic) {
            this.#transport = "paused";
            this.sync();
        }

        let resolveCompletion;
        let settled = false;
        const completion = new Promise(resolve => {
            resolveCompletion = resolve;
        });
        const finish = (outcome, error = null) => {
            if (settled) {
                return;
            }
            settled = true;
            this.#performances.delete(id);
            this.#effects.delete(audio);
            audio.pause();
            if (outcome !== "completed") {
                audio.removeAttribute("src");
                audio.load();
            }
            if (shouldRestoreMusic &&
                this.#transportRevision === transportRevision &&
                this.#transport === "paused") {
                this.#transport = priorTransport;
                this.sync();
            }
            if (error) {
                this.#failure(origin,
                    error.message ?? "Audio could not play.",
                    "AUDIO_PLAYBACK");
            }
            resolveCompletion(outcome);
        };
        completion.cancel = () => finish("cancelled");
        this.#performances.set(id, {
            cancel: completion.cancel,
            suppressesMusic: Boolean(suppressMusic),
        });
        audio.addEventListener("ended", () => finish("completed"), {
            once: true,
        });
        audio.addEventListener("error", () => finish(
            "failed", audio.error ?? new Error("Audio could not play.")), {
            once: true,
        });
        try {
            Promise.resolve(audio.play()).catch(error => finish("failed", error));
        } catch (error) {
            finish("failed", error);
        }
        return completion;
    }

    #cancelPerformances() {
        for (const performance of [...this.#performances.values()]) {
            performance.cancel();
        }
    }

    playMusic(id, context, helper = "play music") {
        const origin = this.#origin(context, helper);
        if (! this.#world?.getMusicDefinition(id)?.src) {
            return this.#failure(origin, `Unknown music '${id}'.`, "ASSET_MISSING");
        }
        this.#overrideId = id;
        ++this.#transportRevision;
        this.#transport = "playing";
        this.sync();
        this.#watchMusic(origin);
        return true;
    }

    #watchMusic(origin) {
        let reported = false;
        this.musicPlayer.onError = error => {
            if (! reported) {
                reported = true;
                this.#failure(origin, error?.message ?? "Music could not play.",
                    "AUDIO_PLAYBACK");
            }
        };
    }

    pauseMusic() {
        ++this.#transportRevision;
        this.#transport = "paused";
        this.sync();
        return true;
    }

    resumeMusic(context) {
        const id = this.#overrideId ?? this.#defaultId;
        if (! id) {
            return true;
        }
        const origin = this.#origin(context, "resume music");
        if (! this.#world?.getMusicDefinition(id)?.src) {
            return this.#failure(origin, `Unknown music '${id}'.`, "ASSET_MISSING");
        }
        ++this.#transportRevision;
        this.#transport = "playing";
        this.sync();
        this.#watchMusic(origin);
        return true;
    }

    stopMusic() {
        ++this.#transportRevision;
        this.#transport = "stopped";
        this.sync();
        if (this.musicPlayer.audio) {
            this.musicPlayer.audio.currentTime = 0;
        }
        return true;
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = BAStardAudioAdapter;
}
