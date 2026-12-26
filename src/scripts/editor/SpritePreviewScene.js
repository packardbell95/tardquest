"use strict";

/* This iframe owns its renderer, map snapshot, caches and clock. It creates no
 * gameplay entities, runs no scripts and never accesses the parent's World. */
window.SpritePreview = {
    generation: 0,
    frameId: null,
    elapsedMs: 0,
    lastTime: null,
    playing: false,
    ready: false,
    map: null,
    target: null,
    viewer: null,
    sprite: null,
    settings: null,

    configure(data) {
        this.requestId = data.requestId;
        this.desiredPlaying = Boolean(data.settings?.playing);
        this.setPlaying(false);
        this.ready = false;
        this.diagnostics = null;
        const generation = ++this.generation;
        const run = () => this.configureScene(data, generation);
        this.loading = (this.loading ?? Promise.resolve()).then(run, run);
        return this.loading;
    },

    async configureScene(data, generation) {
        if (generation !== this.generation) return;
        try {
            this.resolveAssets(data);
            const errors = SpriteDefinitionSchema.spriteErrors(data.sprite, data.images);
            if (errors.length) throw new Error(errors.join(" "));
            const geometryKey = JSON.stringify([data.map, data.map ? data.entityDefinitions : null,
                data.sprite.type, data.sprite.plane, data.settings.distance, data.settings.anchorX,
                data.settings.anchorY, data.settings.cameraFacing, data.viewport]);
            const spriteKey = JSON.stringify([data.sprite,
                Object.values(data.images ?? {}).map(image =>
                    [image.id, image.src, image.width, image.height])]);
            const environmentKey = JSON.stringify([data.map ? data.textures : null,
                data.map ? data.backgrounds[data.map.backgroundId] : null]);
            const rebuildGeometry = geometryKey !== this.geometryKey || ! this.map;
            const reloadSprite = spriteKey !== this.spriteKey;
            const reloadEnvironment = environmentKey !== this.environmentKey;
            this.sprite = data.sprite;
            this.settings = data.settings;
            if (! rebuildGeometry && ! reloadEnvironment) {
                SceneRenderer.spriteDefinitions = { [data.sprite.id]: data.sprite };
                SceneRenderer.spriteImageDefinitions = data.images;
                this.viewer.getEffectiveTrait = name => this.settings[name];
                this.target.spriteAnimationId = data.settings.animation;
                const camera = SceneRenderer.getCameraPose(this.viewer);
                const angle = SceneRenderer.normalizeAngle(Math.atan2(this.target.y + 0.5 - camera.y, camera.x - this.target.x - 0.5));
                SceneRenderer.setEntityPoseOverride(this.target.id, { x: this.target.x, y: this.target.y,
                    angle: angle + data.settings.facing * Math.PI / 4 });
                if (reloadSprite) {
                    this.post("sprite-preview-loading");
                    await SceneRenderer.loadSpriteDefinitions({ [data.sprite.id]: data.sprite }, data.images);
                    if (generation !== this.generation) return;
                }
                if (! reloadEnvironment) {
                    this.spriteKey = spriteKey;
                    this.ready = true;
                    this.render();
                    this.setPlaying(this.desiredPlaying);
                    return { ready: true };
                }
            }
            if (reloadSprite || reloadEnvironment) this.post("sprite-preview-loading");
            this.map = data.map ? GameMap.fromData(data.map) : new GameMap(70, 5, { id: "sprite-chamber", name: "Neutral test chamber" });
            if (! this.map) throw new Error("The selected map snapshot is invalid.");
            const direction = data.settings.cameraFacing;
            const vectors = [[0, -1], [1, 0], [0, 1], [-1, 0]];
            // Neutral chamber follows a fixed eastward lane; map mode respects
            // authored geometry at the user's chosen camera cell.
            const facing = data.map ? direction : 1;
            const [dx, dy] = vectors[facing];
            const x = data.map ? data.settings.anchorX : 1;
            const y = data.map ? data.settings.anchorY : 2;
            const distance = data.settings.distance;
            if (! this.map.inBounds(x, y) || this.map.getCell(x, y).isWall) throw new Error("Choose a walkable camera cell or Reset to clear chamber.");
            const targetX = x + dx * distance;
            const targetY = y + dy * distance;
            if (! this.map.inBounds(targetX, targetY)) throw new Error("Target is outside the selected map. Reduce distance, move the camera, or Reset to clear chamber.");
            const viewer = this.viewer = { id: "sprite-preview-viewer", isActive: true, x, y, direction: facing, gameMap: this.map,
                getEffectiveTrait: name => data.settings[name] };
            this.target = { id: "sprite-preview-target", isActive: true, x: targetX, y: targetY, direction: (facing + 2) % 4,
                spriteIds: [data.sprite.id], spriteAnimationId: data.settings.animation, spriteAnimationStartedAtMs: 0 };
            this.map.addEntity(viewer, x, y, facing);
            this.map.addEntity(this.target, targetX, targetY, (facing + 2) % 4);
            if (data.map) {
                // Keep authored environmental emitters as passive values; no AI,
                // party, timers or event callbacks are instantiated.
                for (const placement of data.map.entityPlacements ?? []) {
                    const dynamics = placement.properties?.environmentDynamics ?? data.entityDefinitions?.[placement.definitionId]?.environmentDynamics;
                    if (dynamics) this.map.addEntity({ id: placement.id, isActive: true,
                        environmentDynamics: structuredClone(dynamics) }, placement.x, placement.y, placement.direction);
                }
            }
            if (! data.map && data.sprite.type === "surface" && data.sprite.plane === "wall") {
                this.target.direction = facing;
                const wall = this.map.getCell(targetX + dx, targetY + dy);
                if (wall) wall.isWall = true;
            }
            const canvas = document.getElementById("scene");
            canvas.width = data.viewport.width; canvas.height = data.viewport.height;
            SceneRenderer.presentationManagedExternally = true;
            SceneRenderer.spriteDiagnosticsEnabled = true;
            SceneRenderer.setStripSquare(this.map.renderPixelSize);
            SceneRenderer.setCanvas(canvas);
            await SceneRenderer.initialize(viewer);
            if (reloadEnvironment) {
                SceneRenderer.$backgroundImage = null;
                SceneRenderer.backgroundImageData = null;
                SceneRenderer.backgroundFrameImageData = [];
            }
            const textures = data.map ? data.textures : {};
            if (! data.map) {
                const texture = document.createElement("canvas"); texture.width = 16; texture.height = 16;
                const context = texture.getContext("2d");
                context.fillStyle = "#434754"; context.fillRect(0, 0, 16, 16);
                context.fillStyle = "#555b6a"; context.fillRect(0, 0, 8, 8); context.fillRect(8, 8, 8, 8);
                textures["preview-floor"] = { id: "preview-floor", src: texture.toDataURL() };
                for (let cellY = 0; cellY < this.map.height; cellY++) for (let cellX = 0; cellX < this.map.width; cellX++) {
                    const cell = this.map.getCell(cellX, cellY);
                    cell.floorTextureId = "preview-floor";
                    cell.ceilingTextureId = "preview-floor";
                    if (cell.isWall) for (const face of ["north", "south", "east", "west"]) cell.wallTextureIds[face] = "preview-floor";
                }
            }
            const background = data.backgrounds[this.map.backgroundId];
            if (reloadEnvironment) await SceneRenderer.loadTextureDefinitions(textures);
            if (generation !== this.generation) return;
            if (reloadEnvironment) {
                if (["solid", "linear", "radial"].includes(background?.type)) {
                    SceneRenderer.setBackgroundDefinition(background);
                } else if (background?.src) {
                    const image = new Image();
                    image.src = background.src;
                    await image.decode();
                    if (generation !== this.generation) {
                        return;
                    }
                    SceneRenderer.setBackgroundImage(image, background);
                } else {
                    SceneRenderer.clearBackgroundImage();
                }
                SceneRenderer.backgroundStartedAtMs = 0;
            }
            SceneRenderer.spriteDefinitions = { [data.sprite.id]: data.sprite };
            SceneRenderer.spriteImageDefinitions = data.images;
            if (reloadSprite) await SceneRenderer.loadSpriteDefinitions({ [data.sprite.id]: data.sprite }, data.images);
            if (generation !== this.generation) return;
            this.geometryKey = geometryKey;
            this.spriteKey = spriteKey;
            this.environmentKey = environmentKey;
            const camera = SceneRenderer.getCameraPose(viewer);
            const angleToCamera = SceneRenderer.normalizeAngle(Math.atan2(this.target.y + 0.5 - camera.y, camera.x - this.target.x - 0.5));
            SceneRenderer.setEntityPoseOverride(this.target.id, { x: targetX, y: targetY, angle: angleToCamera + data.settings.facing * Math.PI / 4 });
            this.ready = true;
            this.render();
            this.setPlaying(this.desiredPlaying);
            return { ready: true };
        } catch (error) {
            if (generation !== this.generation) return;
            const context = document.getElementById("scene").getContext("2d");
            context.clearRect(0, 0, 368, 348);
            console.error("Sprite preview scene failed", error);
            this.report({ error: error.message, errorType: "scene" });
            return { error: error.message };
        }
    },

    resolveAssets(data) {
        this.assetSources ??= new Map();
        const retained = new Set();
        for (const asset of data.assets ?? []) {
            retained.add(asset.source);
            if (this.assetSources.has(asset.source)) continue;
            this.assetStore ??= new TardQuestAssetStore();
            this.assetSequence = (this.assetSequence ?? 0) + 1;
            const path = `preview-assets/${this.assetSequence}`;
            const url = this.assetStore.register(path, asset.blob);
            this.assetSources.set(asset.source, { path, url });
        }
        for (const [source, asset] of this.assetSources) {
            if (retained.has(source)) continue;
            this.assetStore.remove(asset.path);
            this.assetSources.delete(source);
        }
        // Reuse the game's source traversal and asset owner. Opaque file frames
        // cannot safely decode the parent's Blob URLs; each owns its own URLs.
        TardQuestWorldPackage.visitSources({ imageDefinitions: data.images,
            spriteDefinitions: { [data.sprite.id]: data.sprite },
            textureDefinitions: data.textures, backgroundDefinitions: data.backgrounds,
        }, source => {
            const resolved = this.assetSources.get(source.src);
            if (resolved) source.src = resolved.url;
        });
    },

    render() {
        if (! this.ready || ! this.map || ! this.target) return;
        SceneRenderer.renderScene(this.map, this.elapsedMs);
        SceneRenderer.presentFrame(this.elapsedMs);
        const sprite = SceneRenderer.sprites[0] ?? SceneRenderer.surfaceSpritesByCell.values().next().value?.[0] ?? SceneRenderer.wallSurfaceSpritesByFace.values().next().value?.[0];
        const lodIndex = SceneRenderer.getSpriteLodIndex(this.target, this.sprite, this.viewer);
        const imageIds = Object.values(
            this.sprite.lods[lodIndex].frames ?? {}).flat().flatMap(frame =>
                frame.directions?.map(view => view.imageId) ??
                    [frame.imageId]);
        const camera = SceneRenderer.getCameraPose(this.viewer);
        const rectangle = sprite ? SceneRenderer.spriteScreenPosition(sprite, camera) : null;
        const distance = rectangle?.worldDistance ?? this.settings.distance;
        const light = SceneRenderer.getWorldVisibilityAt(this.target.x + 0.5, this.target.y + 0.5, distance, this.elapsedMs);
        const profile = SceneRenderer.fogProfilesByStrip[Math.floor(SceneRenderer.rayCount / 2)];
        const fogIndex = SceneRenderer.getFogSampleIndex(profile, rectangle?.cameraDepth ?? distance);
        const fog = profile?.fogTransmittance[fogIndex] ?? 1;
        const painted = SceneRenderer.spriteRenderDiagnostics?.get(this.target.id);
        const occluded = painted ? painted.totalStrips > 0 && painted.occludedStrips === painted.totalStrips :
            rectangle ? SceneRenderer.wallDepthByStrip[Math.floor(SceneRenderer.rayCount / 2)] < rectangle.cameraDepth : false;
        const blocked = this.map.getCell(this.target.x, this.target.y).isWall;
        const visibility = occluded || blocked ? 0 : painted?.maxTransmittance ?? light * fog;
        const partiallyOccluded = painted && painted.occludedStrips > 0;
        const bands = [];
        let previous = null;
        for (let cell = 1; cell <= 64; cell++) {
            const lod = SceneRenderer.getSpriteLodIndex({ x: this.viewer.x + cell, y: this.viewer.y }, this.sprite, this.viewer);
            if (lod !== previous) bands.push(`${cell}: LOD ${lod + 1}`);
            previous = lod;
        }
        const diagnostics = {
            distance: SceneRenderer.getEntityCellDistance(this.target, this.viewer), lodIndex,
            sheetName: `${new Set(imageIds).size} shared Image(s)`,
            row: sprite ? SceneRenderer.getSpriteAnimationRow(sprite, this.sprite) : 0,
            column: sprite?.directionIndex ?? 0,
            visibility: visibility <= SceneRenderer.epsilon ? "Not visible" : (visibility < 0.99 || partiallyOccluded) ? "Partially visible" : "Visible",
            reason: occluded || blocked ? "Map geometry blocks the target." : partiallyOccluded ? "Map geometry partially hides the target." : visibility <= SceneRenderer.epsilon ? "Sight, lighting or fog hides the target." : fog < 0.99 ? "Fog reduces visibility." : "Production sight and lighting rules apply.",
            bands: `${bands.join("; ")}; last LOD extends to farther visible cells`,
            rectangle, light, fog, occluded, painted, elapsedMs: this.elapsedMs,
        };
        this.diagnostics = diagnostics;
        this.report(diagnostics);
    },

    post(type, payload = {}) {
        if (window.SpritePreviewTransport) return SpritePreviewTransport.post(type, { requestId: this.requestId, ...payload });
        try {
            parent.postMessage({ type, requestId: this.requestId, ...payload }, location.protocol === "file:" || location.origin === "null" ? "*" : location.origin);
            return true;
        } catch (error) {
            console.error("Sprite preview reporting failed", error);
            return false;
        }
    },

    report(diagnostics) {
        this.post("sprite-preview-diagnostics", { diagnostics });
    },

    invalidate() {
        ++this.generation;
        this.ready = false;
        this.setPlaying(false);
        document.getElementById("scene").getContext("2d").clearRect(0, 0, 368, 348);
    },

    setPlaying(playing) {
        this.playing = playing;
        if (this.frameId !== null) cancelAnimationFrame(this.frameId);
        this.frameId = null; this.lastTime = null;
        if (! playing || ! this.map || ! this.ready) return;
        const tick = time => {
            if (! this.playing) return;
            if (this.lastTime !== null) this.elapsedMs += Math.min(100, time - this.lastTime);
            this.lastTime = time;
            if (this.elapsedMs >= SceneRenderer.nextSpriteAnimationTimeMs ||
                ((SceneRenderer.hasAnimatedEnvironmentDynamics() || SceneRenderer.hasAnimatedBackground() || SceneRenderer.animatedAtmosphericParticlesPresent) &&
                    this.elapsedMs - (this.lastRenderMs ?? 0) >= 1000 / 30)) {
                this.render();
                this.lastRenderMs = this.elapsedMs;
            }
            this.frameId = requestAnimationFrame(tick);
        };
        this.frameId = requestAnimationFrame(tick);
    },

    reset() { this.elapsedMs = 0; if (this.map) this.render(); },

    dispose() {
        this.generation++;
        this.assetStore?.close();
        this.assetStore = null;
        this.assetSources?.clear();
        this.geometryKey = null;
        this.spriteKey = null;
        this.environmentKey = null;
        this.ready = false;
        this.setPlaying(false);
        SceneRenderer.spriteLoadGeneration = (SceneRenderer.spriteLoadGeneration ?? 0) + 1;
        if (SceneRenderer.animationFrameId !== null) cancelAnimationFrame(SceneRenderer.animationFrameId);
        SceneRenderer.animationFrameId = null;
        ++SceneRenderer.presentationGeneration;
        SceneRenderer.spriteCanvasById = Object.create(null);
        SceneRenderer.spriteImageDataById = Object.create(null);
        SceneRenderer.spriteImagePromises?.clear();
        SceneRenderer.spriteAtlasPixelCache = new WeakMap();
        SceneRenderer.mapEntity = null;
        SceneRenderer.spriteDefinitions = null;
        SceneRenderer.spriteImageDefinitions = {};
        SceneRenderer.sprites = [];
        SceneRenderer.surfaceSpritesByCell.clear();
        SceneRenderer.wallSurfaceSpritesByFace.clear();
        SceneRenderer.surfaceTextures = Object.create(null);
        SceneRenderer.surfaceTextureTransformCache = new WeakMap();
        SceneRenderer.$backgroundImage = null;
        SceneRenderer.backgroundImageData = null;
        SceneRenderer.backgroundFrameImageData = [];
        SceneRenderer.environmentMapGameMap = null;
        SceneRenderer.environmentMap = null;
        SceneRenderer.fogProfilesByStrip = [];
        SceneRenderer.dynamicLightsByCell = [];
        SceneRenderer.dynamicFogsByCell = [];
        SceneRenderer.environmentDynamics = [];
        SceneRenderer.clearEntityPoseOverride("sprite-preview-target");
        this.map = null; this.target = null; this.viewer = null;
    },
};
window.addEventListener("pagehide", () => window.SpritePreview.dispose());

window.addEventListener("message", async event => {
    const transport = window.SpritePreviewTransport;
    if (event.source !== parent || event.data?.type !== "sprite-preview-command" ||
        event.data.token !== transport?.token ||
        (location.protocol !== "file:" && location.origin !== "null" && event.origin !== location.origin)) return;
    const { action, data } = event.data;
    try {
        if (action === "configure") await SpritePreview.configure(data);
        else if (action === "playing") {
            SpritePreview.desiredPlaying = Boolean(data);
            SpritePreview.setPlaying(SpritePreview.desiredPlaying);
        }
        else if (action === "reset") SpritePreview.reset();
        else if (action === "invalidate") SpritePreview.invalidate();
        else if (action === "dispose") SpritePreview.dispose();
    } catch (error) {
        console.error("Sprite preview command failed", error);
        SpritePreview.report({ error: error.message, errorType: "scene" });
    }
});
SpritePreview.post("sprite-preview-ready");
