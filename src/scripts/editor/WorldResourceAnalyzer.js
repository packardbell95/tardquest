"use strict";

const TardQuestEditorResourceAccounting =
    typeof ResourceAccounting !== "undefined" ? ResourceAccounting :
        typeof require === "function"
            ? require("../engine/Resources/ResourceAccounting.js") : null;

/** Best-effort active-map estimates; never decodes assets to analyze them. */
class WorldResourceAnalyzer {
    static advisoryBudgetBytes = 512 * 1024 * 1024;
    static surfaceTextureSize = 200;
    static sceneWidth = 368;
    static sceneHeight = 348;

    constructor(world, options = {}) {
        this.world = world;
        this.runtimeResourceManager = options.runtimeResourceManager ?? null;
    }

    analyzeMap(gameMap) {
        if (! gameMap) return this.#emptyMap(null);
        const resources = new Map();
        const add = (id, type, bytes, label = id) => {
            if (! id || resources.has(`${type}:${id}`)) return;
            resources.set(`${type}:${id}`, {
                id, label, type, bytes: Math.max(0, Math.ceil(bytes || 0)),
                active: true,
            });
        };
        const data = gameMap.toData();
        const textureIds = new Set();
        for (const row of data.cells ?? []) {
            for (const cell of row) {
                if (cell.floorTextureId) textureIds.add(cell.floorTextureId);
                if (cell.ceilingTextureId) textureIds.add(cell.ceilingTextureId);
                for (const id of Object.values(cell.wallTextureIds ?? {})) {
                    if (id) textureIds.add(id);
                }
            }
        }
        for (const id of textureIds) {
            const definition = this.world.getTextureDefinition?.(id);
            add(id, "surfaces", TardQuestEditorResourceAccounting
                .estimateImageBytes(WorldResourceAnalyzer.surfaceTextureSize,
                    WorldResourceAnalyzer.surfaceTextureSize),
            definition?.name ?? id);
        }

        const presentationIds = new Set(Object.values(this.world.battlePresentationDefaults ?? {}).filter(Boolean));
        const addCombatMedia = owner => {
            if (owner?.basicAttackPresentationId) presentationIds.add(owner.basicAttackPresentationId);
            const weapon = this.world.getWeaponDefinition?.(owner?.equipped?.weapon);
            if (weapon?.attackPresentationId) presentationIds.add(weapon.attackPresentationId);
            for (const learned of owner?.learnedMoves ?? []) {
                const move = this.world.getMoveDefinition?.(learned.moveId);
                if (move?.battlePresentationId) presentationIds.add(move.battlePresentationId);
            }
        };
        const spriteIds = new Set();
        const addOwnerSprites = owner => {
            addCombatMedia(owner);
            if (owner?.spriteId) spriteIds.add(owner.spriteId);
            for (const id of owner?.spriteIds ?? []) spriteIds.add(id);
            if (owner?.battleSpriteId) spriteIds.add(owner.battleSpriteId);
        };
        for (const placement of data.entityPlacements ?? []) {
            addOwnerSprites(this.world.getEntityDefinition?.(
                placement.definitionId
            ));
            addOwnerSprites(placement.properties);
            const sourcePlacement = gameMap.getEntityPlacement?.(placement.id)
                ?? placement;
            for (const member of this.world.resolveEffectiveEntityParty?.(
                gameMap, sourcePlacement) ?? placement.party ?? []) {
                addOwnerSprites(this.world.getPartyMemberDefinition?.(
                    member.definitionId
                ));
                addOwnerSprites(member.overrides);
            }
        }
        addOwnerSprites(this.world.getPlayerEntityDefinition?.());
        addOwnerSprites(this.world.getPlayerPartyMemberDefinition?.());
        for (const id of spriteIds) {
            const definition = this.world.getSpriteDefinition?.(id);
            if (!definition) {
                continue;
            }
            for (const [lodIndex, lod] of (definition.lods ?? []).entries()) {
                let frameWidth = 0;
                let frameHeight = 0;
                let rows = 0;
                for (const frames of Object.values(lod.frames ?? {})) {
                    rows += frames.length;
                    for (const frame of frames) {
                        for (const view of frame.directions ?? [frame]) {
                            const image = this.world.getImageDefinition?.(
                                view.imageId);
                            if (!image) {
                                continue;
                            }
                            frameWidth = Math.max(frameWidth, image.width);
                            frameHeight = Math.max(frameHeight, image.height);
                            add(image.id, "sprites",
                                TardQuestEditorResourceAccounting
                                    .estimateImageBytes(image.width,
                                        image.height),
                                image.name ?? image.id);
                        }
                    }
                }
                if (frameWidth && frameHeight && rows) {
                    add(`${id}-lod-${lodIndex}`, "sprites",
                        TardQuestEditorResourceAccounting
                            .estimateImageBytes(frameWidth *
                                (definition.directional ? 8 : 1),
                                frameHeight * rows, 2),
                        `${definition.name ?? id} LOD ${lodIndex + 1}`);
                }
            }
        }

        const background = this.world.getBackgroundDefinition?.(
            gameMap.backgroundId
        );
        if (background) {
            const frameCount = Math.max(1, background.frameCount ?? 1);
            add(background.id, "backgrounds",
                TardQuestEditorResourceAccounting.estimateImageBytes(
                    WorldResourceAnalyzer.sceneWidth * (
                        background.type === "image" &&
                        background.projection !== "fixed" ? 4 : 1
                    ),
                    WorldResourceAnalyzer.sceneHeight
                ) * frameCount,
                background.name ?? background.id);
        }

        for (const id of presentationIds) {
            const presentation = this.world.getBattlePresentationDefinition?.(id);
            for (const field of ["hitSoundId", "missSoundId", "blockedSoundId"]) {
                const sound = this.world.getSoundEffectDefinition?.(presentation?.[field]);
                if (sound) add(sound.id, "soundEffects", 0, sound.name ?? sound.id);
            }
        }

        const list = [...resources.values()].sort((first, second) =>
            second.bytes - first.bytes || first.id.localeCompare(second.id));
        const categories = Object.fromEntries(
            TardQuestEditorResourceAccounting.categories.map(name => [name, 0])
        );
        for (const resource of list) categories[resource.type] += resource.bytes;
        return Object.freeze({ mapId: gameMap.id, mapName: gameMap.name,
            totalBytes: list.reduce((sum, resource) => sum + resource.bytes, 0),
            categories: Object.freeze(categories),
            resources: Object.freeze(list.map(Object.freeze)),
            music: gameMap.musicId ? "media-element playback" : "none" });
    }

    analyzeWorld(selectedMapId = null) {
        const maps = this.world.maps.map(gameMap => this.analyzeMap(gameMap));
        const selected = maps.find(result => result.mapId === selectedMapId) ??
            maps[0] ?? this.#emptyMap(null);
        const largest = maps.reduce((largest, result) =>
            result.totalBytes > largest.totalBytes ? result : largest,
        this.#emptyMap(null));
        const decodedCache = this.runtimeResourceManager?.getUsageSnapshot?.() ??
            { activeBytes: 0, cachedBytes: 0, categories: {}, resources: [] };
        return Object.freeze({ selected, largest,
            maps: Object.freeze(maps), decodedCache });
    }

    #emptyMap(gameMap) {
        return Object.freeze({ mapId: gameMap?.id ?? null,
            mapName: gameMap?.name ?? "None", totalBytes: 0,
            categories: Object.freeze({}), resources: Object.freeze([]),
            music: "none" });
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = WorldResourceAnalyzer;
}
