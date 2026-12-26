"use strict";

/** Sprite animations use independently authored Image assets at every LOD. */
const SpriteDefinitionSchema = {
    isViewportPresentation(layout) {
        if (layout === undefined) {
            return true;
        }
        return layout !== null && typeof layout === "object" &&
            !Array.isArray(layout) &&
            ["bottomLeft", "bottomRight", "topLeft", "topRight", "center"]
                .includes(layout.anchor) &&
            Number.isFinite(layout.x) && Number.isFinite(layout.y) &&
            Number.isFinite(layout.width) && layout.width > 0 &&
            Number.isFinite(layout.height) && layout.height > 0 &&
            Number.isInteger(layout.zIndex) && layout.zIndex >= -1000 &&
            layout.zIndex <= 1000 && typeof layout.pixelated === "boolean";
    },

    spriteErrors(sprite, images = {}) {
        const errors = [];
        const fail = message => errors.push(
            `Sprite ${String(sprite?.id ?? "(new)")}: ${message}`
        );
        if (!sprite || typeof sprite !== "object" ||
            Array.isArray(sprite)) {
            return ["Sprite must be an object."];
        }
        if (typeof sprite.id !== "string" || !sprite.id.trim()) {
            fail("requires an ID.");
        }
        if (!this.isViewportPresentation(sprite.viewportPresentation)) {
            fail("invalid viewport presentation.");
        }
        if (!["billboard", "surface"].includes(sprite.type)) {
            fail("type must be billboard or surface.");
        }
        if (typeof sprite.directional !== "boolean") {
            fail("directional must be a boolean.");
        }
        if (sprite.type === "surface" && sprite.directional) {
            fail("only billboards can have eight directional views.");
        }
        if (sprite.type === "surface" &&
            !["floor", "ceiling", "wall"].includes(sprite.plane)) {
            fail("surface requires a floor, ceiling or wall plane.");
        }
        for (const property of ["worldWidth", "worldHeight"]) {
            if (!Number.isFinite(sprite[property]) || sprite[property] <= 0) {
                fail(`${property} must be positive.`);
            }
        }
        if (!Number.isFinite(sprite.depthOffset)) {
            fail("depthOffset must be finite.");
        }
        const hasEmbeddedSource = value => {
            if (!value || typeof value !== "object") {
                return false;
            }
            return Object.hasOwn(value, "src") || Object.values(value)
                .some(hasEmbeddedSource);
        };
        if (hasEmbeddedSource(sprite)) {
            fail("embedded image sources belong to shared Images.");
        }
        for (const property of ["src", "sheetId", "frameWidth",
            "frameHeight", "spriteSheetId"]) {
            if (Object.hasOwn(sprite, property)) {
                fail(`${property} is not a Sprite property.`);
            }
        }
        const animations = sprite.animations;
        if (!animations || typeof animations !== "object" ||
            Array.isArray(animations) || !Object.keys(animations).length) {
            fail("at least one animation is required.");
            return errors;
        }
        if (!Object.hasOwn(animations, sprite.defaultAnimation)) {
            fail("defaultAnimation must reference an animation.");
        }
        for (const [name, animation] of Object.entries(animations)) {
            if (!animation ||
                !Number.isFinite(animation.frameDurationMs) ||
                animation.frameDurationMs <= 0 ||
                typeof animation.loop !== "boolean") {
                fail(`animation ${name} needs a positive duration and loop.`);
            }
            if (animation?.nextAnimation != null &&
                !Object.hasOwn(animations, animation.nextAnimation)) {
                fail(`animation ${name} has an unknown nextAnimation.`);
            }
            if (animation && ["firstFrame", "frameCount", "frames"]
                .some(property => Object.hasOwn(animation, property))) {
                fail(`animation ${name} stores frames in each LOD only.`);
            }
        }
        if (!Array.isArray(sprite.lods) || !sprite.lods.length) {
            fail("at least one image LOD is required.");
            return errors;
        }
        const directions = sprite.directional ? 8 : 1;
        let expectedCounts = null;
        sprite.lods.forEach((lod, index) => {
            if (!lod || typeof lod !== "object" ||
                Array.isArray(lod) || !lod.frames ||
                typeof lod.frames !== "object" ||
                Array.isArray(lod.frames)) {
                fail(`LOD ${index + 1} requires animation frame lists.`);
                return;
            }
            if (Object.keys(lod).some(key => key !== "frames")) {
                fail(`LOD ${index + 1} must contain frames only.`);
            }
            const counts = {};
            for (const name of Object.keys(animations)) {
                const frames = lod.frames[name];
                if (!Array.isArray(frames) || !frames.length) {
                    fail(`LOD ${index + 1} animation ${name} needs frames.`);
                    continue;
                }
                counts[name] = frames.length;
                if (expectedCounts?.[name] !== undefined &&
                    expectedCounts[name] !== frames.length) {
                    fail(`LOD ${index + 1} ${name} needs ` +
                        `${expectedCounts[name]} frame(s) to match LOD 1.`);
                }
                frames.forEach((frame, frameIndex) => {
                    const views = directions === 8 ? frame?.directions :
                        [frame];
                    if (!Array.isArray(views) ||
                        views.length !== directions ||
                        directions === 1 && frame?.directions) {
                        fail(`LOD ${index + 1} ${name} frame ` +
                            `${frameIndex + 1} requires ${directions} view(s).`);
                        return;
                    }
                    views.forEach((view, directionIndex) => {
                        const imageId = view?.imageId;
                        if (typeof imageId !== "string" ||
                            !Object.hasOwn(images, imageId)) {
                            fail(`LOD ${index + 1} ${name} frame ` +
                                `${frameIndex + 1} view ${directionIndex + 1} ` +
                                "requires an existing Image.");
                        }
                        if (!view || Object.keys(view).some(
                            key => key !== "imageId")) {
                            fail("Frames may only reference imageId.");
                        }
                    });
                });
            }
            if (Object.keys(lod.frames).some(
                name => !Object.hasOwn(animations, name))) {
                fail(`LOD ${index + 1} includes an unknown animation.`);
            }
            expectedCounts ??= counts;
        });
        return errors;
    },

    worldErrors(world) {
        const errors = [];
        const sprites = world.spriteDefinitions ?? {};
        const images = world.imageDefinitions ?? {};
        if (!sprites || typeof sprites !== "object" ||
            Array.isArray(sprites)) {
            return ["spriteDefinitions must be an object."];
        }
        if (Object.hasOwn(world, "spriteSheetDefinitions")) {
            errors.push("spriteSheetDefinitions is retired; use Images.");
        }
        for (const [id, sprite] of Object.entries(sprites)) {
            if (sprite?.id !== id) {
                errors.push(`Sprite ${id}: mismatched ID.`);
            }
            errors.push(...this.spriteErrors(sprite, images));
        }
        return errors;
    },

    assertWorld(world) {
        const errors = this.worldErrors(world);
        if (errors.length) {
            throw new TypeError(errors.join("\n"));
        }
    },
};

if (typeof module !== "undefined" && module.exports) {
    module.exports = SpriteDefinitionSchema;
}
