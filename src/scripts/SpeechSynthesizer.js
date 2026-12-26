"use strict";

/**
 * Speech Synthesizer wrapper and handler for TardQuest
 *
 * This interfaces with the SAM Software Automatic Mouth library (sam.js)
 */
const SpeechSynthesizer = {
    enabled: true,
    isSpeaking: false,
    neutralAcousticProfile: Object.freeze({
        wetGain: 0,
        dryGain: 1,
        delayTimeSeconds: 0,
        decay: 0,
        totalDelays: 0,
        lowpassFilterCutoffHz: 22050,
    }),
    _speechModes: {
        ignore: {
            name: "Ignore",
            description: "Won't speak new sentences if currently speaking",
        },
        interrupt: {
            name: "Interrupt",
            description: "Stops any active speech to speak new sentences",
        },
        queue: {
            name: "Queue",
            description: "Speaks all sentences in order",
        },
    },
    _speechMode: "ignore",
    _speechToken: 0,
    _isStopping: false,
    queue: [],
    activeSource: null,
    activeOnEnded: null,
    _activeRequest: null,
    spatialPlayback: null,
    pronunciationOverrides: {
        "gauge": "gayge",
        "ps2": "pee ess too",
        "lughead": "lug head",
        "the": "thuh",
        "goodbye": "good bye",
        "tasty": "tay stee",
        "consent": "cun sent",
        "date": "daytt",
        "id": "eye dee",
        "delivered": "deliv urd",
        "adventurer": "advent ur rehr",
        "motorcycles": "motor psy culls",
    },

    normalizeAcousticProfile: function(profile) {
        const source = profile && typeof profile === "object"
            ? profile : this.neutralAcousticProfile;
        const number = (name, minimum, maximum) => {
            const fallback = this.neutralAcousticProfile[name];
            const value = Number(source[name] ?? fallback);
            return Number.isFinite(value)
                ? Math.max(minimum, Math.min(maximum, value))
                : fallback;
        };
        const wetGain = number("wetGain", 0, 0.25);
        const totalDelays = Math.round(number("totalDelays", 0, 4));
        const hasReflections = wetGain > 0 && totalDelays > 0;
        return {
            wetGain,
            dryGain: number("dryGain", 0.9, 1),
            delayTimeSeconds: hasReflections
                ? number("delayTimeSeconds", 0.006, 0.045) : 0,
            decay: number("decay", 0, 0.5),
            totalDelays,
            lowpassFilterCutoffHz: number(
                "lowpassFilterCutoffHz", 20, 22050
            ),
        };
    },

    _completeSafely: function(callback, label = "speech completion") {
        if (typeof callback !== "function") return;
        try {
            callback();
        } catch (error) {
            console.error(`Failed during ${label}`, error);
        }
    },

    _settleSpeechRequest: function(speechToken, error = null,
        disposition = {}) {
        const request = this._activeRequest;
        if (! request || request.token !== speechToken || request.settled) {
            return false;
        }

        request.settled = true;
        const source = this.activeSource;
        const completed = request.onEnded;
        this._activeRequest = null;
        this.activeSource = null;
        this.activeOnEnded = null;
        this.isSpeaking = false;

        if (disposition.stopSource === true) {
            // Invalidate source creation and ended notifications before stop(),
            // since Web Audio implementations may report onended synchronously.
            this._speechToken++;
            if (source) {
                try {
                    source.stop();
                } catch (stopError) {
                    console.error("Failed to stop active speech source",
                        stopError);
                }
            }
        }

        if (error) {
            try {
                request.onError?.(error);
            } catch (reportError) {
                console.error("Failed to report speech playback error",
                    reportError);
            }
        }
        this._completeSafely(completed);

        if (disposition.advance !== false && ! this.isSpeaking &&
            this.queue.length > 0) {
            const [nextSentence, nextVoiceOptions, nextOnEnded,
                nextBehavior] = this.queue.shift();
            this.speak(nextSentence, nextVoiceOptions, nextOnEnded,
                nextBehavior);
        }
        return true;
    },

    speak: function(sentence, voiceOptions, onEnded, behavior = {}) {
        behavior ??= {};
        // A request made by a cancellation callback belongs to the cancelled
        // generation. Refuse it without invoking another callback, which also
        // prevents callback-created requests from recursing without bound.
        if (this._isStopping) {
            return;
        }
        if (! this.enabled && behavior.force !== true) {
            this._completeSafely(onEnded);
            return;
        }

        if (! sentence) {
            this._completeSafely(onEnded);
            return;
        }

        if (this.isSpeaking) {
            switch (this._speechMode) {
                case "ignore":
                    this._completeSafely(onEnded);
                    return;

                case "interrupt":
                    this.stop();
                    break;

                case "queue":
                    this.queue.push([
                        sentence, voiceOptions, onEnded, behavior,
                    ]);
                    return;
            }
        }

        let normalizedSentence = this.normalizeNumbers(sentence);
        normalizedSentence = this.expandAcronyms(normalizedSentence);
        normalizedSentence =
            this.applyPronunciationOverrides(normalizedSentence);

        const speechToken = ++this._speechToken;
        this.isSpeaking = true;
        this.activeOnEnded = onEnded ?? null;
        this._activeRequest = {
            token: speechToken,
            onEnded: onEnded ?? null,
            onError: behavior.onError ?? null,
            settled: false,
        };
        const options = structuredClone(voiceOptions);
        options.singmode = behavior.singmode ?? Math.random() < 0.5;
        options.reverb = this.normalizeAcousticProfile(
            behavior.acousticProfile
        );
        options.onSourceCreated = (source) => {
            // An interrupted speech request can finish creating its source
            // after a replacement request has already started.
            if (speechToken !== this._speechToken ||
                this._activeRequest?.token !== speechToken) {
                try {
                    source.stop();
                } catch (error) {
                    console.error(
                        "Failed to stop stale speech source",
                        error
                    );
                }
                return;
            }

            this.activeSource = source;
        };
        options.onEnded = () =>
            this._settleSpeechRequest(speechToken);

        let sam;
        try {
            sam = new SamJs(options);
        } catch (error) {
            this._settleSpeechRequest(speechToken, error);
            return;
        }
        if (typeof this.spatialPlayback === "function" &&
            behavior.force !== true && behavior.spatialSource) {
            const fail = error => this._settleSpeechRequest(
                speechToken,
                error ?? new Error("Spatial speech playback failed.")
            );
            try {
                const samples = sam.buf32(normalizedSentence);
                if (!(samples instanceof Float32Array) || ! samples.length) {
                    throw new Error("SAM did not generate speech samples.");
                }
                const playback = this.spatialPlayback(samples, {
                    sampleRate: 22050,
                    sourceEntity: behavior.spatialSource,
                    acousticProfile: options.reverb,
                    getAcousticProfile: behavior.getAcousticProfile,
                    onEnded: options.onEnded,
                    onError: fail,
                });
                if (! playback) {
                    throw new Error("Spatial speech playback could not start.");
                }
                if (speechToken === this._speechToken && this.isSpeaking) {
                    this.activeSource = playback;
                }
            } catch (error) {
                fail(error);
            }
            return;
        }
        try {
            sam.speak(normalizedSentence);
        } catch (error) {
            this._settleSpeechRequest(speechToken, error);
        }
    },

    setSpatialPlayback: function(playback) {
        if (playback !== null && typeof playback !== "function") {
            throw new TypeError("Spatial speech playback must be a function.");
        }
        this.spatialPlayback = playback;
    },

    preview: function(sentence, voiceOptions, onEnded) {
        this.stop();
        this.speak(sentence, voiceOptions, onEnded, {
            force: true,
            singmode: false,
            acousticProfile: this.neutralAcousticProfile,
        });
    },

    _cancelSpeech: function(queued = this.queue) {
        this.queue = [];
        const request = this._activeRequest;
        const source = this.activeSource;

        // Detach and invalidate everything before stop() or a completion
        // callback can synchronously reenter the synthesizer.
        this._speechToken++;
        this._activeRequest = null;
        this.activeSource = null;
        this.activeOnEnded = null;
        this.isSpeaking = false;

        if (source) {
            try {
                source.stop();
            } catch (error) {
                console.error("Failed to stop active speech source", error);
            }
        }
        if (request && ! request.settled) {
            request.settled = true;
            this._completeSafely(request.onEnded);
        }
        for (const queuedRequest of queued) {
            this._completeSafely(queuedRequest[2], "queued speech completion");
        }
    },

    _duringCancellation: function(cancel) {
        if (this._isStopping) return false;
        this._isStopping = true;
        try {
            cancel();
        } finally {
            this._isStopping = false;
        }
        return true;
    },

    stop: function () {
        this._duringCancellation(() => this._cancelSpeech());
    },

    setMode: function(mode) {
        if (! this._speechModes.hasOwnProperty(mode)) {
            console.error("Unknown speech mode", { mode });
            return;
        }

        this._speechMode = mode;
    },

    getModes: function() {
        return this._speechModes;
    },

    getMode: function() {
        return this._speechMode;
    },

    getModeName: function() {
        return this._speechModes[this._speechMode].name;
    },

    getModeDescription: function() {
        return this._speechModes[this._speechMode].description;
    },

    skipToLast: function () {
        if (this.queue.length <= 1) {
            return;
        }

        const retained = this.queue.pop();
        const discarded = this.queue;
        this.queue = [];

        // Keep the guard active through every discarded callback. The retained
        // request starts explicitly only after that transaction has ended.
        this._duringCancellation(() => this._cancelSpeech(discarded));
        const [sentence, voiceOptions, onEnded, behavior] = retained;
        this.speak(sentence, voiceOptions, onEnded, behavior);
    },

    applyPronunciationOverrides: function (text) {
        return text.replace(/\b([\w']+)\b/g, (m, w) => {
            const lower = w.toLowerCase();
            const hasOverride =
                Object.hasOwn(this.pronunciationOverrides, lower);

            if (hasOverride) {
                const repl = this.pronunciationOverrides[lower];
                if (w === w.toUpperCase()) {
                    return /[\s-]/.test(repl) ? repl : repl.toUpperCase();
                }

                if (w[0] === w[0].toUpperCase()) {
                    return repl.charAt(0).toUpperCase() + repl.slice(1);
                }

                return repl;
            }

            return m;
        });
    },

    // VOCAP: use known acronyms to avoid expanding common ones,
    // such as "HAHA" (whoops).
    expandAcronyms: function (text) {
        // VOCAP: not much use for this feature now but maybe in the future?
        const knownAcronyms = [ "HP", "EXP", "BTC" ];

        return text.replace(/\b([A-Z]{2,6})\b/g, (m, w) => {
            if (! knownAcronyms.includes(w)) {
                return w;
            }

            const lower = w.toLowerCase();
            const hasOverride =
                Object.hasOwn(this.pronunciationOverrides, lower);

            if (hasOverride) {
                return w;
            }

            if (w.includes("'")) {
                return w;
            }

            return w.split("").join(" ");
        });
    },

    normalizeNumbers: function (text) {
        // Pass 1: fractions
        let out = text.replace(/(^|[^A-Za-z0-9+/-])([+-]?)(\d+)\s*\/\s*(\d+)(?=$|[^A-Za-z0-9/])/g,
            (full, pre, sign, numStr, denStr) => {
                const num = Number(numStr);
                const den = Number(denStr);
                const isUnsafeFraction =
                    ! Number.isSafeInteger(num) ||
                    ! Number.isSafeInteger(den) ||
                    den === 0;

                if (isUnsafeFraction) {
                    return full;
                }

                if (numStr.length > 15 || denStr.length > 15) {
                    return full;
                }
                const words = this.fractionToWords(
                    sign === "-" ? -1 : (sign === "+" ? 1 : 0),
                    num,
                    den
                );
                return pre + words;
            });

        // Pass 2: decimals
        out = out.replace(/(^|[^A-Za-z0-9.])([+-]?)(\d{1,3}(?:,\d{3})*|\d+)\.(\d+)(?=$|[^0-9.])/g,
            (full, pre, sign, intPart, fracPart) => {
                const cleanInt = intPart.replace(/,/g, "");
                if (cleanInt.length > 15 || fracPart.length > 30) {
                    return full;
                }

                const isInvalidDecimal =
                    ! /^\d+$/.test(cleanInt) ||
                    !/^\d+$/.test(fracPart);

                if (isInvalidDecimal) {
                    return full;
                }

                const intNum = Number(cleanInt);
                const isUnsafeNumber =
                    ! Number.isSafeInteger(intNum) ||
                    intNum > 999_999_999_999;

                if (isUnsafeNumber) {
                    return full;
                }

                return pre + this.decimalToWords(sign, intNum, fracPart);
            });

        // Pass 3: signed / unsigned integers
        out = out.replace(/(^|[^A-Za-z0-9])([+-]?)(\d{1,3}(?:,\d{3})*|\d{1,15})(?=$|[^0-9])/g,
            (full, pre, sign, body) => {
                const clean = body.replace(/,/g, "");
                if (clean.length > 15) {
                    return full;
                }

                if (! /^\d+$/.test(clean)) {
                    return full;
                }

                const n = Number(clean);
                if (! Number.isSafeInteger(n) || n > 999_999_999_999) {
                    return full;
                }

                return pre + this.signedIntegerToWords(sign, n);
            });

        return out;
    },

    signedIntegerToWords: function (sign, n) {
        if (n === 0) {
            return "zero";
        }

        const core = this.numberToWordsLarge(n);

        if (sign === "-") {
            return `negative ${core}`;
        } else if (sign === "+") {
            return `positive ${core}`;
        }

        return core;
    },

    decimalToWords: function (sign, intNum, fracStr) {
        const intWords = this.numberToWordsLarge(intNum);
        const fracDigits =
            fracStr.split("").map(d => this.numberToWordsSmall(Number(d)));
        const signWord = sign === "-"
            ? "negative "
            : (sign === "+" ? "positive " : "");

        return `${signWord}${intWords} point ${fracDigits.join(" ")}`
            .replace(/\s+/g, " ").trim();
    },

    fractionToWords: function (signFlag, numerator, denominator) {
        // Reduce fraction
        const gcd = (a, b) => b ? gcd(b, a % b) : a;
        const g = gcd(numerator, denominator);
        numerator = numerator / g;
        denominator = denominator / g;

        const signWord = signFlag < 0
            ? "negative "
            : (signFlag > 0 ? "positive " : "");

        const numWords = this.numberToWordsLarge(numerator);
        const denomWords =
            this.fractionDenominatorToWords(denominator, numerator !== 1);

        if (! denomWords) {
            const denomFallback = this.numberToWordsLarge(denominator);
            return `${signWord}${numWords} over ${denomFallback}`.trim();
        }

        return `${signWord}${numWords} ${denomWords}`.trim();
    },

    fractionDenominatorToWords: function (den, plural) {
        const map = {
            2: ["half", "halves"],
            3: ["third", "thirds"],
            4: ["fourth", "fourths"],
            5: ["fifth", "fifths"],
            6: ["sixth", "sixths"],
            7: ["seventh", "sevenths"],
            8: ["eighth", "eighths"],
            9: ["ninth", "ninths"],
            10: ["tenth", "tenths"],
            11: ["eleventh", "elevenths"],
            12: ["twelfth", "twelfths"],
        }[den];

        if (! map) {
            return null;
        }

        return plural ? map[1] : map[0];
    },

    numberToWordsSmall: function (n) {
        const ones = [
            "zero", "one", "two", "three", "four", "five", "six",
            "seven", "eight", "nine", "ten", "eleven", "twelve",
            "thirteen", "fourteen", "fifteen", "sixteen", "seventeen",
            "eighteen", "nineteen",
        ];

        const tens = [
            "", "", "twenty", "thirty", "forty", "fifty", "sixty",
            "seventy", "eighty", "ninety",
        ];

        if (n < 20) {
            return ones[n];
        }

        if (n < 100) {
            const t = Math.floor(n / 10);
            const o = n % 10;
            return o ? `${tens[t]}-${ones[o]}` : tens[t];
        }

        const h = Math.floor(n / 100);
        const r = n % 100;
        return r
            ? `${ones[h]} hundred ${this.numberToWordsSmall(r)}`
            : `${ones[h]} hundred`;
    },

    numberToWordsLarge: function (n) {
        if (n === 0) {
            return "zero";
        }

        const scales = ["", "thousand", "million", "billion", "trillion"];
        const parts = [];

        let scaleIndex = 0;
        while (n > 0 && scaleIndex < scales.length) {
            const chunk = n % 1000;
            if (chunk) {
                const words = this.numberToWordsSmall(chunk);
                const scaleWord = scales[scaleIndex];
                parts.unshift(scaleWord ? `${words} ${scaleWord}` : words);
            }

            n = Math.floor(n / 1000);
            scaleIndex++;
        }

        return parts.join(" ").replace(/\s+/g, " ").trim();
    },
};
