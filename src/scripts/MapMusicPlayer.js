"use strict";

/** Loop one map track, retaining its position while its identity is unchanged. */
class MapMusicPlayer {
    audio = null;
    trackId = null;
    source = null;
    active = false;
    pending = false;
    onError = null;

    update(trackId, source, active) {
        const nextSource = source || null;
        const nextId = nextSource ? trackId : null;
        const changed = this.trackId !== nextId || this.source !== nextSource;
        if (changed) {
            this.audio?.pause();
            if (this.audio) {
                this.audio.removeAttribute("src");
                this.audio.load();
            }
            this.audio = nextSource ? new Audio(nextSource) : null;
            if (this.audio) {
                this.audio.loop = true;
                const audio = this.audio;
                audio.addEventListener("error", () => {
                    if (this.audio === audio) {
                        this.onError?.(audio.error);
                    }
                });
            }
            this.trackId = nextId;
            this.source = nextSource;
            this.pending = false;
        }
        const wasActive = this.active;
        this.active = Boolean(active && this.audio);
        if (! this.active) {
            this.audio?.pause();
            return;
        }
        if (changed || ! wasActive) {
            this.retry();
        }
    }

    retry() {
        const audio = this.audio;
        if (! this.active || ! audio?.paused || this.pending) {
            return;
        }
        this.pending = true;
        Promise.resolve().then(() => {
            if (this.audio === audio && this.active) {
                return audio.play();
            }
        }).catch(error => {
            if (this.audio !== audio || ! this.active) {
                return;
            }
            this.onError?.(error);
            if (!["NotAllowedError", "AbortError"].includes(error.name)) {
                console.warn("Map music could not play", error);
            }
        }).finally(() => {
            if (this.audio === audio) {
                this.pending = false;
                if (! this.active) {
                    audio.pause();
                }
            } else {
                audio.pause();
            }
        });
    }
}
