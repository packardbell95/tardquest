"use strict";

/** One logical unit per completed round, successful cell move, or explicit Wait.
 * A status applied inside a round skips that partial unit. Aborting the round
 * retires its unit ID; the next exploration unit is fully eligible. No action
 * ticks or wall-clock fractions are fabricated. This conservative rounding can
 * extend a mid-round effect by less than one round; it never shortens it.
 */
class GameplayClock {
    tick = 0;
    sequence = 0;
    unitSequence = 0;
    currentUnit = null;
    nextSequence() {
        if (! Number.isSafeInteger(this.sequence + 1)) throw new RangeError("Gameplay sequence exhausted.");
        return ++this.sequence;
    }
    beginRound() {
        if (this.currentUnit !== null) throw new Error("A logical round is already in progress.");
        if (! Number.isSafeInteger(this.unitSequence + 1)) throw new RangeError("Gameplay unit sequence exhausted.");
        this.currentUnit = ++this.unitSequence;
        return this.currentUnit;
    }
    cancelRound() { this.currentUnit = null; }
    advance(cause, settle = () => {}) {
        if (! ["move", "wait", "round"].includes(cause)) throw new TypeError("Invalid logical tick cause.");
        if (cause !== "round" && this.currentUnit !== null || cause === "round" && this.currentUnit === null)
            throw new Error("Logical time source conflicts with the current round.");
        if (! Number.isSafeInteger(this.tick + 1) || ! Number.isSafeInteger(this.unitSequence + 1)) throw new RangeError("Gameplay time exhausted.");
        const unit = cause === "round" ? this.currentUnit : ++this.unitSequence;
        const detail = Object.freeze({ tick: this.tick + 1, unit, cause });
        settle(detail);
        this.tick = detail.tick; this.currentUnit = null;
        return this.tick;
    }
    snapshot() { return { tick: this.tick, sequence: this.sequence, unitSequence: this.unitSequence, currentUnit: this.currentUnit }; }
    static validate(state) {
        if (! state || Object.keys(state).some(key => ! ["tick", "sequence", "unitSequence", "currentUnit"].includes(key)) || ! [state.tick, state.sequence, state.unitSequence].every(value => Number.isSafeInteger(value) && value >= 0) ||
            state.tick > state.unitSequence || state.currentUnit !== null && (! Number.isSafeInteger(state.currentUnit) || state.currentUnit !== state.unitSequence || state.currentUnit <= state.tick))
            throw new TypeError("Invalid logical gameplay clock.");
        return structuredClone(state);
    }
    restore(state) { Object.assign(this, GameplayClock.validate(state)); }
}
if (typeof module !== "undefined" && module.exports) module.exports = GameplayClock;
