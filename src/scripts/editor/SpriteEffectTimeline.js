"use strict";

/** Interactive editor timeline for an existing World Sprite Effect definition. */
class EditorSpriteEffectTimeline {
    constructor(options) {
        this.definition = options.definition;
        this.preview = options.preview;
        this.host = options.host;
        this.onCommit = options.onCommit;
        this.onAdd = options.onAdd;
        this.onSelect = options.onSelect;
        this.selectedIndex = options.selectedIndex ?? null;
        this.drag = null;
        this.disposed = false;
        this.markers = [];
        this.render();
    }

    static clampOffset(keyframes, index, position) {
        if (index <= 0 || index >= keyframes.length - 1 ||
            !Number.isFinite(position)) {
            return keyframes[index]?.offset ?? 0;
        }
        const before = keyframes[index - 1].offset;
        const after = keyframes[index + 1].offset;
        const minimum = before + 0.001;
        const maximum = after - 0.001;
        if (minimum > maximum) {
            return keyframes[index].offset;
        }
        const rounded = Math.round(position * 1000) / 1000;
        return Math.max(minimum, Math.min(maximum, rounded));
    }

    static insertionAt(keyframes, position) {
        if (keyframes.length >= 256) {
            return null;
        }
        const requested = Math.max(0, Math.min(1,
            Number.isFinite(position) ? position : 0.5));
        const rounded = Math.round(requested * 1000) / 1000;
        for (let i = 1; i < keyframes.length; i++) {
            const before = keyframes[i - 1].offset;
            const after = keyframes[i].offset;
            if (rounded > before && rounded < after) {
                return { index: i, offset: rounded };
            }
        }
        // When the playhead is on an existing marker, choose the widest gap.
        let widestGap = 0;
        let insertIndex = -1;
        for (let i = 1; i < keyframes.length; i++) {
            const gap = keyframes[i].offset - keyframes[i - 1].offset;
            if (gap > widestGap) {
                widestGap = gap;
                insertIndex = i;
            }
        }
        if (insertIndex < 0 || widestGap <= 0.000001) {
            return null;
        }
        const before = keyframes[insertIndex - 1].offset;
        const after = keyframes[insertIndex].offset;
        return { index: insertIndex, offset: (before + after) / 2 };
    }

    static insertedFrame(definition, position, sample) {
        const insertion = this.insertionAt(definition.keyframes, position);
        if (!insertion) {
            return null;
        }
        const { index, offset } = insertion;
        const before = definition.keyframes[index - 1];
        const after = definition.keyframes[index];
        const frame = { offset };
        if (definition.interpolation === "step") {
            // Copy the active pose so insertion doesn't introduce a jump.
            for (const [property, value] of Object.entries(before)) {
                if (property !== "offset") {
                    frame[property] = value;
                }
            }
        } else {
            const sampled = sample(definition, offset);
            const authored = new Set([
                ...Object.keys(before), ...Object.keys(after),
            ]);
            authored.delete("offset");
            for (const property of authored) {
                frame[property] = sampled[property];
            }
        }
        return { index, frame };
    }

    static progressFromEvent(track, event) {
        const bounds = track.getBoundingClientRect();
        if (!bounds.width) {
            return 0;
        }
        return Math.max(0, Math.min(1,
            (event.clientX - bounds.left) / bounds.width));
    }

    render() {
        const label = document.createElement("strong");
        label.textContent = "Keyframe Timeline";
        const help = document.createElement("p");
        help.className = "form-help";
        help.textContent = "Select a marker to inspect its frame. Drag " +
            "interior markers to change their timing; use Left/Right " +
            "Arrow keys to move by 0.001 of the duration (Shift: 0.01). " +
            "First and last keyframes stay fixed. Escape cancels a drag.";
        const ruler = document.createElement("div");
        ruler.className = "combat-effect-timeline-ruler";
        for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
            const tick = document.createElement("span");
            tick.textContent = `${Math.round(
                fraction * this.definition.durationMs)} ms`;
            ruler.appendChild(tick);
        }
        this.track = document.createElement("div");
        this.track.className = "combat-effect-timeline-track";
        this.track.setAttribute("aria-label", "Sprite Effect keyframe timeline");
        this.playhead = document.createElement("div");
        this.playhead.className = "combat-effect-timeline-playhead";
        this.track.appendChild(this.playhead);
        this.track.addEventListener("pointerdown", event => {
            if (event.target !== this.track || this.disposed ||
                event.button !== 0) {
                return;
            }
            this.preview.seek(EditorSpriteEffectTimeline.progressFromEvent(
                this.track, event));
        });

        this.definition.keyframes.forEach((frame, index) => {
            const marker = document.createElement("button");
            marker.type = "button";
            marker.className = "combat-effect-timeline-marker";
            marker.style.left = `${frame.offset * 100}%`;
            marker.setAttribute("aria-label", `Keyframe ${index + 1}, ` +
                `${Math.round(frame.offset * this.definition.durationMs)} ms`);
            marker.title = `Keyframe ${index + 1} · ` +
                `${Math.round(frame.offset * 1000) / 10}%`;
            const fixed = index === 0 ||
                index === this.definition.keyframes.length - 1;
            marker.classList.toggle("is-fixed", fixed);
            marker.addEventListener("pointerdown", event => {
                this.startDrag(index, marker, event);
            });
            marker.addEventListener("pointermove", event => {
                this.moveDrag(index, event);
            });
            marker.addEventListener("pointerup", event => {
                this.finishDrag(index, event);
            });
            marker.addEventListener("pointercancel", event => {
                this.finishDrag(index, event, true);
            });
            marker.addEventListener("click", () => {
                if (!this.disposed) {
                    this.select(index);
                }
            });
            marker.addEventListener("keydown", event => {
                this.adjustWithKeyboard(index, event);
            });
            this.track.appendChild(marker);
            this.markers.push(marker);
        });
        const actions = document.createElement("div");
        actions.className = "combat-effect-timeline-actions";
        const add = document.createElement("button");
        add.type = "button";
        add.textContent = "+ Keyframe at Playhead";
        add.disabled = this.definition.keyframes.length >= 256;
        add.addEventListener("click", () => {
            if (this.disposed) {
                return;
            }
            const insertion = EditorSpriteEffectTimeline.insertedFrame(
                this.definition, this.preview.progress,
                (definition, progress) =>
                    this.preview.renderer.sampleBattleSpriteEffect(
                        definition, progress));
            if (insertion) {
                this.onAdd(insertion);
            }
        });
        actions.appendChild(add);
        this.host.append(label, help, ruler, this.track, actions);
        this.selectMarker(this.selectedIndex);
        this.setPlayhead(this.preview.progress);
    }

    setPlayhead(progress) {
        if (this.disposed) {
            return;
        }
        this.playhead.style.left = `${Math.max(0, Math.min(1,
            progress)) * 100}%`;
    }

    selectMarker(index) {
        this.selectedIndex = index;
        this.markers.forEach((marker, frameIndex) => {
            const selected = frameIndex === index;
            marker.classList.toggle("is-selected", selected);
            marker.setAttribute("aria-pressed", String(selected));
        });
        this.onSelect?.(index);
    }

    select(index) {
        this.selectMarker(index);
        this.preview.seek(this.definition.keyframes[index].offset);
    }

    startDrag(index, marker, event) {
        if (this.disposed || event.button !== 0 || !event.isPrimary) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        this.select(index);
        const fixed = index === 0 ||
            index === this.definition.keyframes.length - 1;
        if (fixed) {
            return;
        }
        this.drag = {
            index,
            pointerId: event.pointerId,
            original: this.definition.keyframes[index].offset,
            offset: this.definition.keyframes[index].offset,
        };
        marker.setPointerCapture?.(event.pointerId);
    }

    moveDrag(index, event) {
        if (!this.drag || this.drag.index !== index ||
            this.drag.pointerId !== event.pointerId || this.disposed) {
            return;
        }
        const position = EditorSpriteEffectTimeline.progressFromEvent(
            this.track, event);
        const offset = EditorSpriteEffectTimeline.clampOffset(
            this.definition.keyframes, index, position);
        this.drag.offset = offset;
        this.markers[index].style.left = `${offset * 100}%`;
        const keyframes = this.definition.keyframes.map(frame => ({
            ...frame,
        }));
        keyframes[index].offset = offset;
        this.preview.definition = { ...this.definition, keyframes };
        this.preview.seek(offset);
    }

    finishDrag(index, event, cancelled = false) {
        if (!this.drag || this.drag.index !== index ||
            this.drag.pointerId !== event.pointerId) {
            return;
        }
        const { original, offset } = this.drag;
        this.drag = null;
        const marker = this.markers[index];
        if (marker.hasPointerCapture?.(event.pointerId)) {
            marker.releasePointerCapture(event.pointerId);
        }
        if (this.disposed) {
            return;
        }
        if (!cancelled && offset !== original) {
            this.onCommit(index, offset);
            return;
        }
        this.preview.definition = this.definition;
        this.markers[index].style.left = `${original * 100}%`;
        this.preview.seek(original);
    }

    adjustWithKeyboard(index, event) {
        if (event.key === "Escape" && this.drag?.index === index) {
            event.preventDefault();
            this.finishDrag(index, {
                pointerId: this.drag.pointerId,
            }, true);
            return;
        }
        const direction = event.key === "ArrowRight" ? 1 :
            event.key === "ArrowLeft" ? -1 : 0;
        if (!direction || this.disposed) {
            return;
        }
        event.preventDefault();
        if (index === 0 || index === this.definition.keyframes.length - 1) {
            this.select(index);
            return;
        }
        const current = this.definition.keyframes[index].offset;
        const step = event.shiftKey ? 0.01 : 0.001;
        const offset = EditorSpriteEffectTimeline.clampOffset(
            this.definition.keyframes, index, current + direction * step);
        this.selectMarker(index);
        if (offset !== current) {
            this.onCommit(index, offset, true);
        } else {
            this.preview.seek(current);
        }
    }

    dispose() {
        this.disposed = true;
        this.drag = null;
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = EditorSpriteEffectTimeline;
}
