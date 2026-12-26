"use strict";

/** Model a media play request that may resolve even after its source is removed. */
module.exports = function controllableAudio() {
    const sounds = [];
    class Audio {
        constructor(src) {
            this.src = src;
            this.paused = true;
            this.pauseCount = 0;
            this.events = new Map();
            sounds.push(this);
        }

        play() {
            return new Promise((resolve, reject) => {
                this.complete = () => {
                    this.paused = false;
                    resolve();
                };
                this.reject = reject;
            });
        }

        pause() {
            this.paused = true;
            this.pauseCount++;
        }

        removeAttribute(name) {
            if (name === "src") this.src = "";
        }

        load() {}

        addEventListener(name, callback) {
            this.events.set(name, callback);
        }

        emit(name) {
            this.events.get(name)?.();
        }
    }
    return { Audio, sounds };
};
