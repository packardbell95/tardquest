"use strict";

/** Generic authored-World minimap configuration helpers. */
const MinimapConfiguration = {
    states: Object.freeze({
        VOID: "void",
        UNEXPLORED: "unexplored",
        EXPLORED: "explored",
        VISIBLE: "visible",
    }),

    createDefaults() {
        return {
            viewport: {
                widthCells: 30,
                heightCells: 11,
                lockToMapBounds: true,
            },
            visibility: {
                showPreviouslyExplored: true,
            },
            appearance: {
                void: {
                    character: " ",
                    foreground: null,
                    background: "#000000",
                    opacity: 1,
                },
                unexplored: {
                    character: "?",
                    foreground: "#545454",
                    background: "#000000",
                    opacity: 1,
                },
                explored: { opacity: 0.45 },
                visible: { opacity: 1 },
                wall: {
                    character: "#",
                    foreground: "#e9ff00",
                    background: "#000000",
                    opacity: 1,
                },
                floor: {
                    character: ".",
                    foreground: "#999999",
                    background: "#000000",
                    opacity: 1,
                },
                player: {
                    character: "▲",
                    foreground: "#2aff00",
                    background: null,
                    scale: 1,
                    layer: 1000,
                },
            },
            tooltip: {
                void: { enabled: false, title: "The Void", description: "" },
            },
        };
    },

    isRecord(value) {
        return value !== null && typeof value === "object" &&
            ! Array.isArray(value);
    },

    merge(...sources) {
        const mergeRecords = (target, source) => {
            if (! this.isRecord(source)) {
                return target;
            }
            for (const [key, value] of Object.entries(source)) {
                if (this.isRecord(value)) {
                    target[key] = mergeRecords(
                        this.isRecord(target[key]) ? { ...target[key] } : {},
                        value
                    );
                } else {
                    target[key] = value;
                }
            }
            return target;
        };

        return sources.reduce(
            (result, source) => mergeRecords(result, source),
            {}
        );
    },

    normalizeAppearance(appearance, path, sparse = false, isVoid = false) {
        if (! this.isRecord(appearance)) {
            throw new TypeError(`${path} must be an object.`);
        }
        const normalized = {};
        for (const property of ["foreground", "background", "stroke"]) {
            if (appearance[property] === undefined) {
                continue;
            }
            if (appearance[property] !== null &&
                typeof appearance[property] !== "string") {
                throw new TypeError(`${path}.${property} must be a color or null.`);
            }
            normalized[property] = appearance[property];
        }
        if (appearance.fill !== undefined) {
            if (appearance.fill !== null &&
                typeof appearance.fill !== "string") {
                throw new TypeError(`${path}.fill must be a color or null.`);
            }
            const replacement = isVoid ? "background" : "foreground";
            normalized[replacement] ??= appearance.fill;
        }
        if (appearance.character !== undefined) {
            if (typeof appearance.character !== "string" ||
                Array.from(appearance.character).length > 1) {
                throw new TypeError(
                    `${path}.character must contain at most one character.`
                );
            }
            normalized.character = appearance.character;
        }
        if (appearance.opacity !== undefined) {
            if (! Number.isFinite(appearance.opacity) ||
                appearance.opacity < 0 || appearance.opacity > 1) {
                throw new TypeError(`${path}.opacity must be between 0 and 1.`);
            }
            normalized.opacity = appearance.opacity;
        }
        if (! sparse && Object.keys(normalized).length === 0) {
            throw new TypeError(`${path} must define an appearance property.`);
        }
        return normalized;
    },

    normalize(config, { sparse = false } = {}) {
        if (! this.isRecord(config)) {
            throw new TypeError("Minimap configuration must be an object.");
        }
        const normalized = {};
        if (config.viewport !== undefined) {
            if (! this.isRecord(config.viewport)) {
                throw new TypeError("Minimap viewport must be an object.");
            }
            normalized.viewport = {};
            for (const property of ["widthCells", "heightCells"]) {
                const value = config.viewport[property];
                if (value === undefined) {
                    continue;
                }
                if (! Number.isInteger(value) || value < 1 || value > 200) {
                    throw new TypeError(
                        `Minimap viewport ${property} must be an integer from 1 to 200.`
                    );
                }
                normalized.viewport[property] = value;
            }
            if (config.viewport.lockToMapBounds !== undefined) {
                if (typeof config.viewport.lockToMapBounds !== "boolean") {
                    throw new TypeError(
                        "Minimap viewport lockToMapBounds must be a boolean."
                    );
                }
                normalized.viewport.lockToMapBounds =
                    config.viewport.lockToMapBounds;
            }
        }
        if (config.visibility !== undefined) {
            if (! this.isRecord(config.visibility) ||
                config.visibility.showPreviouslyExplored !== undefined &&
                typeof config.visibility.showPreviouslyExplored !== "boolean") {
                throw new TypeError(
                    "Minimap showPreviouslyExplored must be a boolean."
                );
            }
            normalized.visibility = {};
            if (config.visibility.showPreviouslyExplored !== undefined) {
                normalized.visibility.showPreviouslyExplored =
                    config.visibility.showPreviouslyExplored;
            }
        }
        if (config.appearance !== undefined) {
            if (! this.isRecord(config.appearance)) {
                throw new TypeError("Minimap appearance must be an object.");
            }
            normalized.appearance = {};
            for (const [key, value] of Object.entries(config.appearance)) {
                if (["void", "unexplored", "explored", "visible", "wall",
                    "floor"].includes(key)) {
                    normalized.appearance[key] = this.normalizeAppearance(
                        value, `Minimap appearance ${key}`, true, key === "void"
                    );
                } else if (key === "player") {
                    normalized.appearance.player =
                        this.normalizeMarker(value, "Minimap player marker", true);
                }
            }
        }
        if (config.tooltip !== undefined) {
            if (! this.isRecord(config.tooltip) ||
                config.tooltip.void !== undefined &&
                ! this.isRecord(config.tooltip.void)) {
                throw new TypeError("Minimap tooltip must be an object.");
            }
            normalized.tooltip = {};
            if (config.tooltip.void !== undefined) {
                const source = config.tooltip.void;
                const value = {};
                if (source.enabled !== undefined) {
                    if (typeof source.enabled !== "boolean") {
                        throw new TypeError(
                            "Minimap void tooltip enabled must be a boolean."
                        );
                    }
                    value.enabled = source.enabled;
                }
                for (const property of ["title", "description"]) {
                    if (source[property] !== undefined) {
                        if (typeof source[property] !== "string") {
                            throw new TypeError(
                                `Minimap void tooltip ${property} must be a string.`
                            );
                        }
                        value[property] = source[property];
                    }
                }
                normalized.tooltip.void = value;
            }
        }
        return sparse
            ? normalized
            : this.merge(this.createDefaults(), normalized);
    },

    effective(worldConfig = {}, mapOverrides = {}) {
        return this.normalize(this.merge(
            this.createDefaults(),
            this.normalize(worldConfig ?? {}, { sparse: true }),
            this.normalize(mapOverrides ?? {}, { sparse: true })
        ));
    },

    normalizeMarker(marker, path = "Minimap marker", allowLayer = false) {
        if (! this.isRecord(marker)) {
            throw new TypeError(`${path} must be an object.`);
        }
        const normalized = {};
        const shapes = ["square", "circle", "diamond", "triangle", "cross"];
        if (marker.shape !== undefined) {
            if (! shapes.includes(marker.shape)) {
                throw new TypeError(`${path} has an unsupported shape.`);
            }
            normalized.shape = marker.shape;
        }
        if (marker.image !== undefined) {
            if (typeof marker.image !== "string" || marker.image === "") {
                throw new TypeError(`${path} image must be a nonempty string.`);
            }
            normalized.image = marker.image;
        }
        if (normalized.shape && normalized.image) {
            throw new TypeError(`${path} cannot define both shape and image.`);
        }
        for (const property of ["foreground", "background", "stroke"]) {
            if (marker[property] !== undefined) {
                if (marker[property] !== null &&
                    typeof marker[property] !== "string") {
                    throw new TypeError(`${path} ${property} must be a color or null.`);
                }
                normalized[property] = marker[property];
            }
        }
        if (marker.fill !== undefined) {
            if (marker.fill !== null && typeof marker.fill !== "string") {
                throw new TypeError(`${path} fill must be a color or null.`);
            }
            normalized.foreground ??= marker.fill;
        }
        if (marker.character !== undefined) {
            if (typeof marker.character !== "string" ||
                Array.from(marker.character).length > 1) {
                throw new TypeError(
                    `${path} character must contain at most one character.`
                );
            }
            normalized.character = marker.character;
        }
        if (marker.scale !== undefined) {
            if (! Number.isFinite(marker.scale) || marker.scale <= 0 ||
                marker.scale > 2) {
                throw new TypeError(`${path} scale must be greater than 0 and at most 2.`);
            }
            normalized.scale = marker.scale;
        }
        if (allowLayer && marker.layer !== undefined) {
            if (! Number.isFinite(marker.layer)) {
                throw new TypeError(`${path} layer must be a number.`);
            }
            normalized.layer = marker.layer;
        }
        return normalized;
    },

    normalizeEntityMinimap(config) {
        if (! this.isRecord(config)) {
            throw new TypeError("Entity definition minimap must be an object.");
        }
        const normalized = {};
        if (config.visible !== undefined) {
            if (typeof config.visible !== "boolean") {
                throw new TypeError("Entity minimap visible must be a boolean.");
            }
            normalized.visible = config.visible;
        }
        if (config.visibility !== undefined) {
            if (!["current", "explored", "always"].includes(config.visibility)) {
                throw new TypeError("Entity minimap visibility is invalid.");
            }
            normalized.visibility = config.visibility;
        }
        if (config.marker !== undefined) {
            normalized.marker = this.normalizeMarker(config.marker);
        }
        if (config.layer !== undefined) {
            if (! Number.isFinite(config.layer)) {
                throw new TypeError("Entity minimap layer must be a number.");
            }
            normalized.layer = config.layer;
        }
        return normalized;
    },

    cameraOrigin(mapWidth, mapHeight, playerX, playerY, viewport) {
        const width = viewport.widthCells;
        const height = viewport.heightCells;
        const desiredX = playerX - Math.floor(width / 2);
        const desiredY = playerY - Math.floor(height / 2);
        if (! viewport.lockToMapBounds) {
            return { x: desiredX, y: desiredY };
        }
        return {
            x: mapWidth < width
                ? -Math.floor((width - mapWidth) / 2)
                : Math.max(0, Math.min(desiredX, mapWidth - width)),
            y: mapHeight < height
                ? -Math.floor((height - mapHeight) / 2)
                : Math.max(0, Math.min(desiredY, mapHeight - height)),
        };
    },
};

/** Composes structured tooltip fragments from authoritative runtime state. */
class MinimapTooltipRegistry {
    constructor() {
        this.providers = new Map();
    }

    register(id, provider) {
        if (typeof id !== "string" || typeof provider !== "function") {
            throw new TypeError("Tooltip providers require an ID and function.");
        }
        this.providers.set(id, provider);
        return this;
    }

    compose(context) {
        const model = {
            title: "", entries: [], coordinate: null, icon: null,
        };
        for (const provider of this.providers.values()) {
            const fragment = provider(context);
            if (! fragment) {
                continue;
            }
            if (fragment.title) {
                model.title = fragment.title;
            }
            if (Array.isArray(fragment.entries)) {
                model.entries.push(...fragment.entries);
            }
            if (fragment.coordinate) {
                model.coordinate = { ...fragment.coordinate };
            }
            if (fragment.description) {
                model.description = fragment.description;
            }
            if (fragment.icon) {
                model.icon = { ...fragment.icon };
            }
        }
        return model.title || model.entries.length || model.description
            ? model
            : null;
    }
}

class MinimapRenderer {
    static cellWidth = 7.2;
    static cellHeight = 15;
    static fontSize = 15;
    static fontFamily = "DejaVuSansMono";

    constructor(container, gameMap, options = {}) {
        if (! container || typeof container.replaceChildren !== "function") {
            throw new TypeError("A minimap container is required.");
        }
        this.container = container;
        this.gameMap = gameMap;
        this.getWorldConfiguration = options.getWorldConfiguration ??
            (() => globalThis.World?.minimap ?? {});
        this.getEntityDefinition = options.getEntityDefinition ??
            (id => globalThis.World?.getEntityDefinition?.(id) ?? null);
        this.getPlayer = options.getPlayer ?? (() =>
            gameMap.entities.find(entity => entity.type === "player") ?? null
        );
        this.hoverTarget = null;
        this.hoverRevision = null;
        this.lastPointerPosition = null;
        this.camera = { x: 0, y: 0 };
        this.dirty = true;
        this.renderScheduled = false;
        this.imageCache = new Map();
        this.tooltipRegistry = options.tooltipRegistry ??
            this.createDefaultTooltipRegistry();

        this.canvas = document.createElement("canvas");
        this.canvas.className = "minimap-canvas";
        this.canvas.setAttribute("aria-label", "Map");
        this.canvas.setAttribute("role", "img");
        this.tooltip = document.createElement("div");
        this.tooltip.className = "minimap-tooltip";
        this.tooltip.setAttribute("role", "tooltip");
        this.tooltip.hidden = true;
        this.tooltip.setAttribute("inert", "");
        container.replaceChildren(this.canvas, this.tooltip);

        this.canvas.addEventListener("pointermove", event =>
            this.handlePointerMove(event));
        this.canvas.addEventListener("pointerleave", () => this.clearHover());
        this.resizeObserver = typeof ResizeObserver === "function"
            ? new ResizeObserver(() => this.render(true))
            : null;
        this.resizeObserver?.observe(container);
        document.fonts?.load?.(
            `${MinimapRenderer.fontSize}px "${MinimapRenderer.fontFamily}"`
        ).then(() => this.invalidateAll()).catch(() => {});
        this.render(true);
    }

    destroy() {
        this.resizeObserver?.disconnect();
        this.imageCache.clear();
        this.container.replaceChildren();
    }

    get configuration() {
        return MinimapConfiguration.effective(
            this.getWorldConfiguration() ?? {},
            this.gameMap.minimap ?? {}
        );
    }

    createDefaultTooltipRegistry() {
        return new MinimapTooltipRegistry()
            .register("terrain", context => {
                if (context.target.kind !== "cell") {
                    return null;
                }
                if (context.presentationState ===
                    MinimapConfiguration.states.UNEXPLORED) {
                    return {
                        coordinate: context.target,
                    };
                }
                return {
                    coordinate: context.target,
                };
            })
            .register("entities", context => {
                if (context.target.kind !== "cell" ||
                    context.semanticState !==
                        MinimapConfiguration.states.VISIBLE) {
                    return null;
                }
                const entities = this.getTooltipEntities(context);
                const entries = entities.length > 1
                    ? entities.map(entity => ({
                        type: "entity",
                        id: String(entity.id ?? entity.type ?? ""),
                        label: entity.getDisplayName?.() ?? entity.name ??
                            entity.type ?? "Entity",
                        stunned: entity.isStunned?.() === true,
                    })) : [];
                return entries.length ? { entries } : null;
            })
            .register("entrances", context => {
                if (context.target.kind !== "cell" ||
                    context.presentationState ===
                        MinimapConfiguration.states.UNEXPLORED) {
                    return null;
                }
                const entries = [];
                const defaultEntrance = context.map.getEntrance?.();
                if (defaultEntrance?.x === context.target.x &&
                    defaultEntrance?.y === context.target.y) {
                    entries.push({ type: "entrance", label: "Default entrance" });
                }
                for (const [label, point] of Object.entries(
                    context.map.getNamedEntrances?.() ?? {}
                )) {
                    if (point.x === context.target.x && point.y === context.target.y) {
                        entries.push({ type: "entrance", label });
                    }
                }
                return entries.length ? { entries } : null;
            })
            .register("primary", context =>
                this.getPrimaryTooltipFragment(context));
    }

    getSemanticState(x, y) {
        if (! this.gameMap.inBounds(x, y)) {
            return MinimapConfiguration.states.VOID;
        }
        const cell = this.gameMap.getCell(x, y);
        if (cell.currentlyVisible) {
            return MinimapConfiguration.states.VISIBLE;
        }
        return cell.isExplored
            ? MinimapConfiguration.states.EXPLORED
            : MinimapConfiguration.states.UNEXPLORED;
    }

    getPresentationState(semanticState, config = this.configuration) {
        return semanticState === MinimapConfiguration.states.EXPLORED &&
            ! config.visibility.showPreviouslyExplored
            ? MinimapConfiguration.states.UNEXPLORED
            : semanticState;
    }

    updateCamera(config = this.configuration) {
        const player = this.getPlayer() ?? { x: 0, y: 0 };
        this.camera = MinimapConfiguration.cameraOrigin(
            this.gameMap.width,
            this.gameMap.height,
            Number.isInteger(player.x) ? player.x : 0,
            Number.isInteger(player.y) ? player.y : 0,
            config.viewport
        );
        return this.camera;
    }

    resizeCanvas(config) {
        const width = config.viewport.widthCells * MinimapRenderer.cellWidth;
        const height = config.viewport.heightCells * MinimapRenderer.cellHeight;
        const ratio = Math.max(1, globalThis.devicePixelRatio ?? 1);
        if (this.canvas.width !== Math.round(width * ratio) ||
            this.canvas.height !== Math.round(height * ratio)) {
            this.canvas.width = Math.round(width * ratio);
            this.canvas.height = Math.round(height * ratio);
            this.canvas.style.width = `${width}px`;
            this.canvas.style.aspectRatio = `${width} / ${height}`;
        }
        return { width, height, ratio };
    }

    render(force = false) {
        if (! force && ! this.dirty) {
            return;
        }
        const config = this.configuration;
        const size = this.resizeCanvas(config);
        const previousCamera = this.camera;
        this.updateCamera(config);
        if (this.lastPointerPosition && (
            force ||
            previousCamera.x !== this.camera.x ||
            previousCamera.y !== this.camera.y
        )) {
            this.updateHoverTarget(this.lastPointerPosition);
        }
        const context = this.canvas.getContext("2d");
        if (! context) {
            return;
        }
        context.setTransform(size.ratio, 0, 0, size.ratio, 0, 0);
        context.clearRect(0, 0, size.width, size.height);
        context.fillStyle = "#000000";
        context.fillRect(0, 0, size.width, size.height);
        const voidAppearance = config.appearance.void;
        if (voidAppearance.background) {
            context.save();
            context.globalAlpha = voidAppearance.opacity ?? 1;
            context.fillStyle = voidAppearance.background;
            context.fillRect(0, 0, size.width, size.height);
            context.restore();
        }

        const topmostEntities = this.getTopmostMinimapEntities(config);

        for (let viewportY = 0;
            viewportY < config.viewport.heightCells; viewportY++) {
            for (let viewportX = 0;
                viewportX < config.viewport.widthCells; viewportX++) {
                const x = this.camera.x + viewportX;
                const y = this.camera.y + viewportY;
                const hasEntity = topmostEntities.has(`${x},${y}`);
                this.drawCell(
                    context, x, y, viewportX, viewportY, config, hasEntity
                );
            }
        }
        this.drawEntities(context, config, topmostEntities);
        this.drawHoverHighlight(context, config, topmostEntities);
        this.dirty = false;
    }

    drawCell(context, x, y, viewportX, viewportY, config, hasEntity = false) {
        const semantic = this.getSemanticState(x, y);
        const presentation = this.getPresentationState(semantic, config);
        const appearance = this.getCellGlyphAppearance(
            x, y, presentation, config
        );
        if (presentation === MinimapConfiguration.states.VOID) {
            if (appearance.character?.trim()) {
                this.drawGlyph(context, viewportX, viewportY, {
                    ...appearance,
                    background: null,
                });
            }
            return;
        }
        // Keep the terrain background, but let the entity replace its glyph.
        this.drawGlyph(context, viewportX, viewportY, hasEntity
            ? { ...appearance, character: "" }
            : appearance
        );
    }

    entityDefinition(entity) {
        return this.getEntityDefinition(entity.definitionId ?? entity.type);
    }

    getCellGlyphAppearance(x, y, presentation, config = this.configuration) {
        const cell = presentation === MinimapConfiguration.states.VOID
            ? null
            : this.gameMap.getCell(x, y);
        const terrain = cell?.isWall ? config.appearance.wall :
            config.appearance.floor;
        const stateAppearance = config.appearance[presentation] ?? {};
        const appearance = presentation === MinimapConfiguration.states.VOID ||
            presentation === MinimapConfiguration.states.UNEXPLORED
            ? stateAppearance
            : MinimapConfiguration.merge(terrain, stateAppearance);
        const character = presentation === MinimapConfiguration.states.VOID ||
            presentation === MinimapConfiguration.states.UNEXPLORED
            ? appearance.character
            : cell?.mapCharacter ?? appearance.character;
        return { ...appearance, character };
    }

    getEntityGlyphAppearance(entity, config = this.configuration) {
        const player = this.getPlayer();
        const definition = this.entityDefinition(entity);
        const minimap = entity === player
            ? { marker: config.appearance.player }
            : definition?.minimap ?? {};
        const marker = minimap.marker ?? {};
        return {
            character: entity.getDisplayCharacter?.() ??
                marker.character ?? definition?.mapCharacter ??
                String(entity.type ?? "?").charAt(0).toUpperCase(),
            foreground: marker.foreground ?? "#ffffff",
            background: marker.background ?? null,
            stroke: marker.stroke ?? null,
            scale: marker.scale ?? 1,
            opacity: marker.opacity ?? 1,
            layer: entity === player
                ? config.appearance.player.layer ?? 1000
                : minimap.layer ?? 20,
        };
    }

    sortMinimapEntities(entities, config = this.configuration) {
        // GameMap supplies the canonical tie order for entities in a cell.
        const player = this.getPlayer();
        const priority = entity => {
            if (entity === player || entity.type === "player") {
                return 0;
            }
            return typeof entity.onTouch === "function" ? 1 : 2;
        };
        const ordered = typeof this.gameMap.sortEntities === "function"
            ? this.gameMap.sortEntities(entities)
            : entities.sort((a, b) => {
                const aEnterable = typeof a.onEnter === "function";
                const bEnterable = typeof b.onEnter === "function";
                return priority(a) - priority(b) ||
                    Number(bEnterable) - Number(aEnterable) ||
                    String(b.id ?? "").localeCompare(String(a.id ?? ""));
            });
        const canonicalOrder = new Map(ordered.map((entity, index) =>
            [entity, index]
        ));
        return ordered.sort((a, b) => {
            const aLayer = this.getEntityGlyphAppearance(a, config).layer;
            const bLayer = this.getEntityGlyphAppearance(b, config).layer;
            return priority(a) - priority(b) || bLayer - aLayer ||
                (b.zIndex ?? -1) - (a.zIndex ?? -1) ||
                canonicalOrder.get(a) - canonicalOrder.get(b);
        });
    }

    getVisibleMinimapEntities(entities, semanticState,
        config = this.configuration) {
        const player = this.getPlayer();
        const eligible = entities.filter(entity => {
            if (entity === player) {
                return entity.isVisibleOnMinimap !== false &&
                    entity.isActive !== false &&
                    this.entityDefinition(entity)?.minimap?.visible !== false;
            }
            return this.entityIsVisible(entity, { semanticState });
        });
        return this.sortMinimapEntities(eligible, config);
    }

    getTooltipEntities(context) {
        if (context.semanticState !== MinimapConfiguration.states.VISIBLE) {
            return [];
        }
        const entities = context.map.getEntitiesAt(
            context.target.x, context.target.y
        );
        return this.getVisibleMinimapEntities(
            entities, context.semanticState, context.configuration
        );
    }

    getPrimaryTooltipFragment(context) {
        if (context.target.kind !== "cell") {
            return null;
        }
        if (context.presentationState ===
            MinimapConfiguration.states.UNEXPLORED) {
            return {
                title: "Unexplored",
                icon: this.getCellGlyphAppearance(
                    context.target.x,
                    context.target.y,
                    context.presentationState,
                    context.configuration
                ),
            };
        }
        const entities = this.getTooltipEntities(context);
        const primaryEntity = entities[0];
        if (primaryEntity) {
            return {
                title: entities.length > 1 ? "Entities" :
                    primaryEntity.getDisplayName?.() ??
                    primaryEntity.name ?? primaryEntity.type ?? "Entity",
                icon: this.getEntityGlyphAppearance(
                    primaryEntity, context.configuration
                ),
            };
        }
        const cell = context.map.getCell(context.target.x, context.target.y);
        return {
            title: cell.displayName || (cell.isWall ? "Wall" : "Floor"),
            icon: this.getCellGlyphAppearance(
                context.target.x,
                context.target.y,
                context.presentationState,
                context.configuration
            ),
        };
    }

    entityIsVisible(entity, context = null) {
        if (entity.isVisibleOnMinimap === false || entity.isActive === false) {
            return false;
        }
        const definition = this.entityDefinition(entity);
        const minimap = definition?.minimap ?? {};
        if (minimap.visible === false) {
            return false;
        }
        const semantic = context?.semanticState ??
            this.getSemanticState(entity.x, entity.y);
        const visibility = minimap.visibility ?? "current";
        return visibility === "always" ||
            visibility === "explored" && semantic !==
                MinimapConfiguration.states.UNEXPLORED ||
            semantic === MinimapConfiguration.states.VISIBLE;
    }

    getTopmostMinimapEntities(config = this.configuration) {
        const player = this.getPlayer();
        const cells = new Map();
        const entities = [...this.gameMap.entities];
        if (player && ! entities.includes(player)) {
            entities.push(player);
        }
        for (const entity of entities) {
            if (! this.gameMap.inBounds(entity.x, entity.y)) {
                continue;
            }
            const viewportX = entity.x - this.camera.x;
            const viewportY = entity.y - this.camera.y;
            if (viewportX < 0 || viewportY < 0 ||
                viewportX >= config.viewport.widthCells ||
                viewportY >= config.viewport.heightCells) {
                continue;
            }
            const key = `${entity.x},${entity.y}`;
            if (! cells.has(key)) {
                cells.set(key, []);
            }
            cells.get(key).push(entity);
        }
        const topmostEntities = new Map();
        for (const [key, candidates] of cells) {
            const [x, y] = key.split(",").map(Number);
            const semanticState = this.getSemanticState(x, y);
            const entity = this.getVisibleMinimapEntities(
                candidates, semanticState, config
            )[0];
            if (entity) {
                topmostEntities.set(key, entity);
            }
        }
        return topmostEntities;
    }

    drawEntities(
        context,
        config,
        topmostEntities = this.getTopmostMinimapEntities(config)
    ) {
        for (const [key, entity] of topmostEntities) {
            const [x, y] = key.split(",").map(Number);
            this.drawGlyph(context, x - this.camera.x, y - this.camera.y,
                this.getEntityGlyphAppearance(entity, config));
        }
    }

    drawHoverHighlight(
        context,
        config,
        topmostEntities = this.getTopmostMinimapEntities(config)
    ) {
        if (this.hoverTarget?.kind !== "cell") {
            return;
        }
        const { x, y } = this.hoverTarget;
        const viewportX = x - this.camera.x;
        const viewportY = y - this.camera.y;
        if (viewportX < 0 || viewportY < 0 ||
            viewportX >= config.viewport.widthCells ||
            viewportY >= config.viewport.heightCells) {
            return;
        }
        const semanticState = this.getSemanticState(x, y);
        const presentationState = this.getPresentationState(
            semanticState, config
        );
        const primaryEntity = topmostEntities.get(`${x},${y}`);
        const appearance = primaryEntity
            ? this.getEntityGlyphAppearance(primaryEntity, config)
            : this.getCellGlyphAppearance(x, y, presentationState, config);
        this.drawGlyph(context, viewportX, viewportY, {
            ...appearance,
            foreground: "#000000",
            background: "#ffffff",
            stroke: null,
            opacity: 1,
        });
    }

    drawGlyph(context, viewportX, viewportY, appearance) {
        const cellWidth = MinimapRenderer.cellWidth;
        const cellHeight = MinimapRenderer.cellHeight;
        const centerX = (viewportX + 0.5) * cellWidth;
        const centerY = (viewportY + 0.5) * cellHeight;
        const scale = Math.min(2, Math.max(0.05, appearance.scale ?? 1));
        const fontSize = MinimapRenderer.fontSize * scale;
        context.save();
        context.globalAlpha = appearance.opacity ?? 1;
        if (appearance.background) {
            context.fillStyle = appearance.background;
            context.fillRect(
                viewportX * cellWidth,
                viewportY * cellHeight,
                cellWidth,
                cellHeight
            );
        }
        const character = Array.from(appearance.character ?? "")[0] ?? "";
        if (character) {
            context.font = `${fontSize}px "${MinimapRenderer.fontFamily}", monospace`;
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fontKerning = "none";
            if (appearance.stroke) {
                context.strokeStyle = appearance.stroke;
                context.lineWidth = 1;
                context.strokeText(character, centerX, centerY);
            }
            if (appearance.foreground) {
                context.fillStyle = appearance.foreground;
                context.fillText(character, centerX, centerY);
            }
        }
        context.restore();
    }

    getMarkerImage(source) {
        if (this.imageCache.has(source)) {
            return this.imageCache.get(source);
        }
        const image = new Image();
        image.addEventListener("load", () => this.invalidateAll());
        image.src = source;
        this.imageCache.set(source, image);
        return image;
    }

    pointerToTarget(event) {
        const rect = this.canvas.getBoundingClientRect();
        const localX = event.clientX - rect.left;
        const localY = event.clientY - rect.top;
        if (localX < 0 || localY < 0 || localX >= rect.width ||
            localY >= rect.height || rect.width <= 0 || rect.height <= 0) {
            return { kind: "outsideCanvas" };
        }
        const config = this.configuration;
        const viewportX = Math.min(
            config.viewport.widthCells - 1,
            Math.floor(localX / rect.width * config.viewport.widthCells)
        );
        const viewportY = Math.min(
            config.viewport.heightCells - 1,
            Math.floor(localY / rect.height * config.viewport.heightCells)
        );
        const x = this.camera.x + viewportX;
        const y = this.camera.y + viewportY;
        return this.gameMap.inBounds(x, y)
            ? { kind: "cell", x, y }
            : { kind: "void" };
    }

    targetsEqual(a, b) {
        return a?.kind === b?.kind &&
            (a?.kind !== "cell" || a.x === b.x && a.y === b.y);
    }

    handlePointerMove(event) {
        this.lastPointerPosition = {
            clientX: event.clientX,
            clientY: event.clientY,
        };
        const target = this.pointerToTarget(this.lastPointerPosition);
        if (! this.targetsEqual(target, this.hoverTarget)) {
            this.hoverTarget = target;
            this.dirty = true;
            this.scheduleRender();
            this.refreshTooltip(event);
        } else if (! this.tooltip.hidden) {
            this.positionTooltip(event);
        }
    }

    clearHover() {
        const highlightedCell = this.hoverTarget?.kind === "cell";
        this.lastPointerPosition = null;
        this.hoverTarget = null;
        this.hoverRevision = null;
        this.tooltip.hidden = true;
        this.tooltip.replaceChildren();
        if (highlightedCell) {
            this.dirty = true;
            this.scheduleRender();
        }
    }

    updateHoverTarget(pointerPosition) {
        const target = this.pointerToTarget(pointerPosition);
        if (this.targetsEqual(target, this.hoverTarget)) {
            return false;
        }
        this.hoverTarget = target;
        this.refreshTooltip();
        return true;
    }

    refreshHoveredCell(x, y) {
        if (this.hoverTarget?.kind === "cell" &&
            this.hoverTarget.x === x && this.hoverTarget.y === y) {
            this.refreshTooltip();
        }
    }

    refreshTooltip(event = null) {
        const target = this.hoverTarget;
        if (! target || target.kind === "outsideCanvas") {
            this.clearHover();
            return;
        }
        const config = this.configuration;
        let model;
        if (target.kind === "void") {
            const voidTooltip = config.tooltip.void;
            model = voidTooltip.enabled ? {
                title: voidTooltip.title,
                description: voidTooltip.description,
                entries: [],
                coordinate: null,
            } : null;
            this.hoverRevision = "void";
        } else {
            const semanticState = this.getSemanticState(target.x, target.y);
            const presentationState = this.getPresentationState(
                semanticState, config
            );
            model = this.tooltipRegistry.compose({
                map: this.gameMap,
                target,
                semanticState,
                presentationState,
                configuration: config,
            });
            this.hoverRevision = this.gameMap.getMinimapCellRevision?.(
                target.x, target.y
            ) ?? 0;
        }
        this.renderTooltipModel(model);
        if (event) {
            this.positionTooltip(event);
        }
    }

    renderTooltipModel(model) {
        this.tooltip.replaceChildren();
        if (! model) {
            this.tooltip.hidden = true;
            return;
        }
        const $content = document.createElement("div");
        $content.className = "minimap-tooltip-content";
        if (model.icon) {
            const $icon = document.createElement("div");
            $icon.className = "minimap-tooltip-icon";
            $icon.textContent = Array.from(model.icon.character ?? "")[0] ?? "";
            $icon.style.color = model.icon.foreground ?? "transparent";
            $icon.style.backgroundColor = model.icon.background ?? "#000000";
            $content.appendChild($icon);
        }
        const $body = document.createElement("div");
        $body.className = "minimap-tooltip-body";
        const $header = document.createElement("div");
        $header.className = "minimap-tooltip-header";
        const $title = document.createElement("strong");
        this.appendSafeInlineMarkup($title, model.title || "Map");
        $header.appendChild($title);
        if (model.coordinate) {
            const $coordinate = document.createElement("span");
            $coordinate.textContent = `(${model.coordinate.x}, ${model.coordinate.y})`;
            $header.appendChild($coordinate);
        }
        $body.appendChild($header);
        if (model.description) {
            const $description = document.createElement("p");
            $description.textContent = model.description;
            $body.appendChild($description);
        }
        if (model.entries?.length) {
            const $list = document.createElement("ul");
            for (const entry of model.entries) {
                const $item = document.createElement("li");
                $item.dataset.type = entry.type ?? "entry";
                this.appendSafeInlineMarkup($item, entry.label ?? "");
                if (entry.stunned) {
                    $item.append(" (Stunned!)");
                }
                $list.appendChild($item);
            }
            $body.appendChild($list);
        }
        $content.appendChild($body);
        this.tooltip.appendChild($content);
        this.tooltip.hidden = false;
    }

    appendSafeInlineMarkup(parent, markup) {
        const $template = document.createElement("template");
        $template.innerHTML = String(markup);
        const nodeType = document.defaultView?.Node ?? globalThis.Node;
        const allowedElements = new Set(["SPAN", "EM", "STRONG"]);
        const append = (source, target) => {
            for (const node of source.childNodes) {
                if (node.nodeType === nodeType.TEXT_NODE) {
                    target.append(node.textContent);
                    continue;
                }
                if (node.nodeType !== nodeType.ELEMENT_NODE) {
                    continue;
                }
                if (! allowedElements.has(node.tagName)) {
                    append(node, target);
                    continue;
                }
                const $element = document.createElement(
                    node.tagName.toLowerCase()
                );
                $element.className = Array.from(node.classList)
                    .filter(name => /^[A-Za-z0-9_-]+$/.test(name))
                    .join(" ");
                append(node, $element);
                target.appendChild($element);
            }
        };
        append($template.content, parent);
    }

    positionTooltip(event) {
        const margin = 12;
        const width = this.tooltip.offsetWidth;
        const height = this.tooltip.offsetHeight;
        const viewportWidth = globalThis.innerWidth ?? Number.POSITIVE_INFINITY;
        const viewportHeight = globalThis.innerHeight ??
            Number.POSITIVE_INFINITY;
        const x = Math.max(margin, Math.min(
            event.clientX + margin,
            viewportWidth - width - margin
        ));
        const y = Math.max(margin, Math.min(
            event.clientY + margin,
            viewportHeight - height - margin
        ));
        this.tooltip.style.left = `${x}px`;
        this.tooltip.style.top = `${y}px`;
    }

    invalidateCell(x, y) {
        this.dirty = true;
        this.refreshHoveredCell(x, y);
        this.scheduleRender();
    }

    invalidateAll() {
        this.dirty = true;
        if (this.hoverTarget) {
            this.refreshTooltip();
        }
        this.scheduleRender();
    }

    scheduleRender() {
        if (this.renderScheduled) {
            return;
        }
        this.renderScheduled = true;
        const schedule = globalThis.requestAnimationFrame ??
            (callback => setTimeout(callback, 0));
        schedule(() => {
            this.renderScheduled = false;
            this.render();
        });
    }
}

if (typeof module !== "undefined") {
    module.exports = {
        MinimapConfiguration,
        MinimapTooltipRegistry,
        MinimapRenderer,
    };
}
