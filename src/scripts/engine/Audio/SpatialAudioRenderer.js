"use strict";

class SpatialAudioRenderer {
    #context = null;
    #cache = null;
    #master = null;
    #voices = new Map();
    #cancelledVoiceIds = new Set();
    #sequence = 0;
    enabled = false;

    constructor(options = {}) {
        this.maximumCachedBytes = options.maximumCachedBytes;
        this.resourceManager = options.resourceManager ?? null;
    }

    static parameters(result, options = {}) {
        const direction = result.relativeDirection;
        const acoustic = options.acousticProfile ?? null;
        const rearLowpass = direction === "back" &&
            options.rearMuffleEnabled !== false ? 1400 : 20000;
        return {
            gain: Math.max(0, Math.min(1,
                result.perceivedAmplitude * Number(options.volume ?? 1))),
            pan: Math.max(-1, Math.min(1,
                Number.isFinite(result.relativeBearing)
                    ? result.relativeBearing
                    : direction === "left" ? -1 : direction === "right" ? 1 : 0)),
            lowpassHz: Math.min(rearLowpass,
                Number(acoustic?.lowpassFilterCutoffHz) || 20000),
            dry: Math.max(0, Math.min(1, Number(acoustic?.dryGain ?? 1))),
            wet: acoustic
                ? Math.max(0, Math.min(0.25, Number(acoustic.wetGain) || 0))
                : Math.max(0, Math.min(0.65,
                    (result.turns * 0.08 + result.pathDistance * 0.005) *
                    Number(options.reverbInfluence ?? 0.15))),
            delaySeconds: acoustic
                ? Math.max(0.006, Math.min(0.045,
                    Number(acoustic.delayTimeSeconds) || 0.006))
                : Math.min(0.35, 0.04 + result.turns * 0.025),
            decay: acoustic
                ? Math.max(0, Math.min(0.5, Number(acoustic.decay) || 0))
                : 1,
            totalDelays: acoustic
                ? Math.max(0, Math.min(4,
                    Math.round(Number(acoustic.totalDelays) || 0))) : 1,
        };
    }

    setActive(active) {
        this.enabled = Boolean(active);
        if (this.enabled) this.#ensureContext()?.resume?.().catch(() => {});
        else this.stopAll();
    }

    #ensureContext() {
        if (this.#context) return this.#context;
        const Constructor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (! Constructor) return null;
        this.#context = new Constructor();
        this.#cache = new AudioBufferCache(this.#context, {
            maximumCachedBytes: this.maximumCachedBytes,
            resourceManager: this.resourceManager,
        });
        this.#master = this.#context.createGain();
        this.#master.connect(this.#context.destination);
        return this.#context;
    }

    async play(definition, result, options = {}) {
        const context = this.#ensureContext();
        if (! this.enabled || ! context || ! definition?.src) return false;
        await context.resume();
        const buffer = await this.#cache.get(definition.src);
        return this.#playBuffer(buffer, result, {
            ...options,
            reverbInfluence: definition.spatial?.reverbInfluence,
        });
    }

    async playSamples(samples, sampleRate, result, options = {}) {
        const context = this.#ensureContext();
        if (! this.enabled || ! context || !(samples instanceof Float32Array) ||
            samples.length === 0) return false;
        await context.resume();
        const rate = Number(sampleRate);
        if (! Number.isFinite(rate) || rate <= 0) {
            throw new TypeError("Spatial audio samples require a sample rate.");
        }
        const buffer = context.createBuffer(1, samples.length, rate);
        if (typeof buffer.copyToChannel === "function") {
            buffer.copyToChannel(samples, 0);
        } else {
            buffer.getChannelData(0).set(samples);
        }
        return this.#playBuffer(buffer, result, options);
    }

    #playBuffer(buffer, result, options) {
        const id = options.voiceId ?? `spatialVoice_${++this.#sequence}`;
        if (this.#cancelledVoiceIds.delete(id) || ! this.enabled) return false;
        if (this.#voices.has(id)) this.stopVoice(id);
        const parameters = SpatialAudioRenderer.parameters(result, options);
        const context = this.#context;
        const source = context.createBufferSource();
        const gain = context.createGain();
        const filter = context.createBiquadFilter();
        const panner = context.createStereoPanner();
        const dry = context.createGain();
        const wet = context.createGain();
        source.buffer = buffer;
        source.loop = options.repeating === true;
        gain.gain.value = parameters.gain;
        filter.type = "lowpass";
        filter.frequency.value = parameters.lowpassHz;
        panner.pan.value = parameters.pan;
        dry.gain.value = parameters.dry;
        wet.gain.value = parameters.wet;
        source.connect(gain).connect(filter).connect(panner)
            .connect(dry).connect(this.#master);
        // Reflections intentionally branch before the dry-path panner: the
        // direct voice is directional while the room response stays diffuse.
        // Shared upstream gain still attenuates both paths with listener range.
        // Binaural reflections and blended listener-room acoustics are future
        // enhancements, not reasons to move this wet branch behind the panner.
        const maximumTaps = options.acousticProfile ? 4 : 1;
        const delays = [];
        const reflections = [];
        for (let index = 0; index < maximumTaps; index++) {
            const delay = context.createDelay(1);
            const reflection = context.createGain();
            delay.delayTime.value = parameters.delaySeconds * (index + 1);
            reflection.gain.value = index < parameters.totalDelays
                ? parameters.decay / (index + 1) : 0;
            filter.connect(delay).connect(reflection).connect(wet);
            delays.push(delay);
            reflections.push(reflection);
        }
        wet.connect(this.#master);
        const voice = { id, source, gain, filter, panner, dry, wet,
            delays, reflections, delay: delays[0],
            repeating: source.loop, stopping: false,
            acoustic: Boolean(options.acousticProfile),
            onEnded: options.onEnded ?? null };
        this.#voices.set(id, voice);
        source.onended = () => {
            if (this.#voices.get(id) !== voice) return;
            this.#voices.delete(id);
            voice.onEnded?.({ id, natural: voice.stopping !== "immediate" });
        };
        const duration = Number(buffer.duration) || 0;
        const offset = source.loop && duration > 0
            ? Math.max(0, Number(options.offsetSeconds) || 0) % duration : 0;
        source.start(0, offset);
        options.onStarted?.({ id, duration, offset });
        return id;
    }

    updateVoice(id, result, options = {}) {
        const voice = this.#voices.get(id);
        if (! voice || ! result) return false;
        const parameters = SpatialAudioRenderer.parameters(result, options);
        const now = this.#context?.currentTime ?? 0;
        const end = now + Math.max(0, Number(options.rampSeconds) || 0.15);
        const ramp = (parameter, value) => {
            parameter.cancelScheduledValues?.(now);
            parameter.setValueAtTime?.(parameter.value, now);
            if (typeof parameter.linearRampToValueAtTime === "function") {
                parameter.linearRampToValueAtTime(value, end);
            } else {
                parameter.value = value;
            }
        };
        ramp(voice.gain.gain, parameters.gain);
        ramp(voice.panner.pan, parameters.pan);
        ramp(voice.filter.frequency, parameters.lowpassHz);
        ramp(voice.dry.gain, parameters.dry);
        ramp(voice.wet.gain, parameters.wet);
        for (let index = 0; index < voice.delays.length; index++) {
            ramp(voice.delays[index].delayTime,
                parameters.delaySeconds * (index + 1));
            ramp(voice.reflections[index].gain,
                index < parameters.totalDelays
                    ? parameters.decay / (index + 1) : 0);
        }
        return true;
    }

    stopVoice(id, options = {}) {
        const voice = this.#voices.get(id);
        if (! voice) {
            this.#cancelledVoiceIds.add(id);
            return false;
        }
        if (options.graceful && voice.repeating) {
            voice.stopping = "natural";
            voice.repeating = false;
            voice.source.loop = false;
            return true;
        }
        voice.stopping = "immediate";
        this.#voices.delete(id);
        try { voice.source.stop(); } catch {}
        voice.onEnded?.({ id, natural: false });
        return true;
    }

    stopAll() {
        for (const id of [...this.#voices.keys()]) this.stopVoice(id);
        this.#cancelledVoiceIds.clear();
    }

    getActiveVoices() {
        return Object.freeze([...this.#voices.values()].map(voice =>
            Object.freeze({ id: voice.id, repeating: voice.repeating,
                stopping: Boolean(voice.stopping) })
        ));
    }

    getUsageSnapshot() {
        return this.#cache?.getUsageSnapshot() ?? Object.freeze({
            activeBytes: 0, cachedBytes: 0, maximumCachedBytes: 0,
            categories: Object.freeze({}), resources: Object.freeze([]),
        });
    }

    clearDecodedResources() { this.#cache?.clear(); }

    async close() {
        this.stopAll();
        this.clearDecodedResources();
        const context = this.#context;
        this.#cache = null;
        this.#master = null;
        this.#context = null;
        this.enabled = false;
        await context?.close?.();
    }
}

if (typeof module !== "undefined" && module.exports) module.exports = SpatialAudioRenderer;
