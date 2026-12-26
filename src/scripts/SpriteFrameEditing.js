"use strict";

/** Shared, LOD-synchronized editing operations for authored Sprite frames. */
class SpriteFrameEditing {
    static frames(sprite, animationName) {
        const lods = sprite?.lods;
        if (!Array.isArray(lods) || !lods.length ||
            !Object.hasOwn(sprite.animations ?? {}, animationName)) {
            throw new RangeError("Unknown Sprite animation.");
        }
        const lists = lods.map(lod => lod.frames?.[animationName]);
        if (lists.some(list => !Array.isArray(list)) ||
            lists.some(list => list.length !== lists[0].length)) {
            throw new RangeError("Animation frames differ between LODs.");
        }
        return lists;
    }

    static frameFromImage(imageId, directional) {
        const image = () => ({ imageId });
        if (directional) {
            return {
                directions: Array.from({ length: 8 }, image),
            };
        }
        return image();
    }

    static insert(sprite, animationName, index, imageId = null) {
        const lists = this.frames(sprite, animationName);
        if (!Number.isInteger(index) || index < 0 ||
            index > lists[0].length) {
            throw new RangeError("Invalid insertion position.");
        }
        if (imageId !== null && typeof imageId !== "string") {
            throw new TypeError("An Image ID is required.");
        }
        for (const frames of lists) {
            const preceding = frames[Math.max(0, index - 1)] ??
                frames[index];
            const frame = imageId !== null ?
                this.frameFromImage(imageId, sprite.directional) :
                structuredClone(preceding);
            frames.splice(index, 0, frame);
        }
    }

    static duplicate(sprite, animationName, index) {
        const lists = this.frames(sprite, animationName);
        this.requireIndex(lists, index);
        for (const frames of lists) {
            frames.splice(index + 1, 0, structuredClone(frames[index]));
        }
    }

    static move(sprite, animationName, from, to) {
        const lists = this.frames(sprite, animationName);
        this.requireIndex(lists, from);
        this.requireIndex(lists, to);
        for (const frames of lists) {
            const [frame] = frames.splice(from, 1);
            frames.splice(to, 0, frame);
        }
    }

    static remove(sprite, animationName, index) {
        const lists = this.frames(sprite, animationName);
        this.requireIndex(lists, index);
        if (lists[0].length <= 1) {
            throw new RangeError("An animation must retain a frame.");
        }
        for (const frames of lists) {
            frames.splice(index, 1);
        }
    }

    static replace(sprite, animationName, lodIndex, index, imageId,
        directionIndex = null) {
        const lists = this.frames(sprite, animationName);
        if (!Number.isInteger(lodIndex) || lodIndex < 0 ||
            lodIndex >= lists.length || typeof imageId !== "string") {
            throw new RangeError("Invalid Sprite Image assignment.");
        }
        this.requireIndex(lists, index);
        const frame = lists[lodIndex][index];
        if (sprite.directional) {
            // Directional edits must never implicitly replace all eight views.
            if (!Array.isArray(frame.directions) ||
                !Number.isInteger(directionIndex) ||
                directionIndex < 0 ||
                directionIndex >= frame.directions.length) {
                throw new RangeError("Select a valid Sprite direction.");
            }
            frame.directions[directionIndex].imageId = imageId;
        } else {
            if (directionIndex !== null && directionIndex !== 0) {
                throw new RangeError("Non-directional Sprites have one view.");
            }
            frame.imageId = imageId;
        }
    }

    static requireIndex(lists, index) {
        if (!Number.isInteger(index) || index < 0 ||
            index >= lists[0].length) {
            throw new RangeError("Invalid animation frame index.");
        }
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = SpriteFrameEditing;
}
