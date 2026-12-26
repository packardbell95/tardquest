"use strict";

const TardQuestEnvironmentPerception =
    typeof EnvironmentPerception !== "undefined"
        ? EnvironmentPerception
        : typeof require === "function"
            ? require("./engine/Perception/EnvironmentPerception.js")
            : Object.freeze({
                clamp: value => Math.max(0, Math.min(1, Number(value) || 0)),
                radialAmount(component, distance, timeMs = 0) {
                    const radius = Math.max(0, Number(component?.radius ?? 1));
                    if (radius === 0 || distance >= radius) return 0;
                    const softness = Math.max(Number.EPSILON,
                        Number(component?.softness ?? radius));
                    const edgeStart = Math.max(0, radius - softness);
                    const falloff = distance <= edgeStart ? 1 : Math.max(0,
                        1 - (distance - edgeStart) / softness);
                    const amount = Math.max(0,
                        Number(component?.pulseAmount ?? 0));
                    const speed = Number(component?.pulseSpeed ?? 1);
                    const pulse = Math.max(0, 1 + Math.sin(
                        Number(timeMs) * 0.001 * Math.PI * 2 * speed
                    ) * amount);
                    return falloff * pulse;
                },
                colorStrength: component => Math.max(0, Math.min(1, Math.max(
                    component?.red ?? 255, component?.green ?? 255,
                    component?.blue ?? 255
                ) / 255)),
                combine: values => 1 - values.reduce((remaining, value) =>
                    remaining * (1 - Math.max(0, Math.min(1,
                        Number(value) || 0))), 1),
            });
const TardQuestSightPerception =
    typeof SightPerceptionService !== "undefined"
        ? SightPerceptionService
        : typeof require === "function"
            ? require("./engine/Perception/SightPerceptionService.js")
            : null;

class MapCell {
    static atmosphericParticleLimits = Object.freeze({
        maximumSize: 16,
        maximumVerticalSpeed: 8,
        maximumHorizontalSpeed: 8,
        maximumSwayAmplitude: 0.5,
        maximumSwayFrequency: 8,
    });

    static normalizeAtmosphericParticles(value) {
        const source = value !== null && typeof value === "object" &&
            ! Array.isArray(value) ? value : {};
        const limits = MapCell.atmosphericParticleLimits;
        const finite = (candidate, fallback) => {
            const number = Number(candidate);
            return Number.isFinite(number) ? number : fallback;
        };
        const clamp = (candidate, minimum, maximum, fallback) =>
            Math.min(maximum, Math.max(minimum,
                finite(candidate, fallback)));
        return {
            density: clamp(source.density, 0, 1, 0),
            color: {
                r: clamp(source.color?.r, 0, 1, 1),
                g: clamp(source.color?.g, 0, 1, 1),
                b: clamp(source.color?.b, 0, 1, 1),
            },
            opacity: clamp(source.opacity, 0, 1, 1),
            size: clamp(source.size, 1, limits.maximumSize, 1),
            verticalSpeed: clamp(source.verticalSpeed,
                -limits.maximumVerticalSpeed,
                limits.maximumVerticalSpeed, 0),
            horizontalVelocity: {
                x: clamp(source.horizontalVelocity?.x,
                    -limits.maximumHorizontalSpeed,
                    limits.maximumHorizontalSpeed, 0),
                y: clamp(source.horizontalVelocity?.y,
                    -limits.maximumHorizontalSpeed,
                    limits.maximumHorizontalSpeed, 0),
            },
            sway: {
                amplitude: clamp(source.sway?.amplitude, 0,
                    limits.maximumSwayAmplitude, 0),
                frequency: clamp(source.sway?.frequency, 0,
                    limits.maximumSwayFrequency, 0),
            },
        };
    }

    constructor(type = "floor", options = {}) {
        const defaults = {
            x: null,
            y: null,
            // @TODO Obviously change this
            sceneArtId: type === "floor" ? "void" : "wall",
            displayName: "Unknown",
            mapCharacter: "?",
            isWall: false,
            onEnter: null,
            onTouch: null,
            onExplode: null,
            isExplored: true,
            currentlyVisible: false,
            ceilingTextureId: null,
            floorTextureId: null,
            ceilingTextureTransform: {
                direction: "north",
                flipHorizontal: false,
                flipVertical: false,
            },
            floorTextureTransform: {
                direction: "north",
                flipHorizontal: false,
                flipVertical: false,
            },
            wallTextureIds: {
                north: null,
                east: null,
                south: null,
                west: null,
            },
            wallTextureTransforms: {
                north: { rotation: 0, flipHorizontal: false, flipVertical: false },
                east: { rotation: 0, flipHorizontal: false, flipVertical: false },
                south: { rotation: 0, flipHorizontal: false, flipVertical: false },
                west: { rotation: 0, flipHorizontal: false, flipVertical: false },
            },
            ambientLight: {
                r: 1,
                g: 1,
                b: 1,
            },
            fogDensity: 0,
            fogColor: {
                r: 0,
                g: 0,
                b: 0,
            },
            atmosphericParticles: MapCell.normalizeAtmosphericParticles(),
        };

        this.x = Number.isInteger(options?.x) ? options.x : defaults.x;
        this.y = Number.isInteger(options?.y) ? options.y : defaults.y;
        this.type = type;
        this.sceneArtId = options?.sceneArtId;
        if (
            typeof this.sceneArtId !== "string" &&
            this.sceneArtId !== null
        ) {
            this.sceneArtId = defaults.sceneArtId;
        }

        this.displayName = options?.displayName || defaults.displayName;
        this.mapCharacter = options?.mapCharacter || defaults.mapCharacter;
        this.isWall = typeof options?.isWall === "boolean"
            ? options.isWall
            : defaults.isWall;
        this.onEnter = options?.onEnter || defaults.onEnter;
        this.onTouch = options?.onTouch || defaults.onTouch;
        this.onExplode = options?.onExplode || defaults.onExplode;
        this.isExplored = typeof options?.isExplored === "boolean"
            ? options.isExplored
            : defaults.isExplored;
        this.currentlyVisible = typeof options?.currentlyVisible === "boolean"
            ? options.currentlyVisible
            : defaults.currentlyVisible;

        this.ceilingTextureId = options?.ceilingTextureId;
        if (
            typeof this.ceilingTextureId !== "string" &&
            this.ceilingTextureId !== null
        ) {
            this.ceilingTextureId = defaults.ceilingTextureId;
        }

        this.floorTextureId = options?.floorTextureId;
        if (
            typeof this.floorTextureId !== "string" &&
            this.floorTextureId !== null
        ) {
            this.floorTextureId = defaults.floorTextureId;
        }

        const getHorizontalTextureTransform = (transform, fallback) => ({
            direction: ["north", "east", "south", "west"]
                .includes(transform?.direction)
                ? transform.direction
                : fallback.direction,
            flipHorizontal: typeof transform?.flipHorizontal === "boolean"
                ? transform.flipHorizontal
                : fallback.flipHorizontal,
            flipVertical: typeof transform?.flipVertical === "boolean"
                ? transform.flipVertical
                : fallback.flipVertical,
        });

        this.ceilingTextureTransform = getHorizontalTextureTransform(
            options?.ceilingTextureTransform,
            defaults.ceilingTextureTransform
        );
        this.floorTextureTransform = getHorizontalTextureTransform(
            options?.floorTextureTransform,
            defaults.floorTextureTransform
        );

        const getWallTextureTransform = wallFace => {
            const transform = options?.wallTextureTransforms?.[wallFace];
            const fallback = defaults.wallTextureTransforms[wallFace];

            return {
                rotation: [0, 90, 180, 270].includes(transform?.rotation)
                    ? transform.rotation
                    : fallback.rotation,
                flipHorizontal: typeof transform?.flipHorizontal === "boolean"
                    ? transform.flipHorizontal
                    : fallback.flipHorizontal,
                flipVertical: typeof transform?.flipVertical === "boolean"
                    ? transform.flipVertical
                    : fallback.flipVertical,
            };
        };

        this.wallTextureTransforms = {
            north: getWallTextureTransform("north"),
            east: getWallTextureTransform("east"),
            south: getWallTextureTransform("south"),
            west: getWallTextureTransform("west"),
        };

        if (this.isWall) {
            const getWallTextureId = wallFace => {
                const textureId = options?.wallTextureIds?.[wallFace];
                const textureIdIsValid =
                    typeof textureId === "string" || textureId === null;

                return textureIdIsValid
                    ? textureId
                    : defaults.wallTextureIds[wallFace];
            };

            this.wallTextureIds = {
                north: getWallTextureId("north"),
                east: getWallTextureId("east"),
                south: getWallTextureId("south"),
                west: getWallTextureId("west"),
            };
        } else {
            this.wallTextureIds = {
                north: null,
                east: null,
                south: null,
                west: null,
            };
        }

        this.ambientLight = {
            r:  options?.ambientLight?.r ??
                defaults.ambientLight.r,
            g:  options?.ambientLight?.g ??
                defaults.ambientLight.g,
            b:  options?.ambientLight?.b ??
                defaults.ambientLight.b,
        };

        this.fogDensity = options?.fogDensity ?? defaults.fogDensity;

        this.fogColor = {
            r: options?.fogColor?.r ?? defaults.fogColor.r,
            g: options?.fogColor?.g ?? defaults.fogColor.g,
            b: options?.fogColor?.b ?? defaults.fogColor.b,
        };

        this.atmosphericParticles = MapCell.normalizeAtmosphericParticles(
            options?.atmosphericParticles ?? defaults.atmosphericParticles
        );
    }

    // Keep DOM references, callbacks, and populated entities out of map data.
    toData() {
        return {
            type: this.type,
            sceneArtId: this.sceneArtId,
            displayName: this.displayName,
            mapCharacter: this.mapCharacter,
            isWall: this.isWall,
            isExplored: this.isExplored,
            ceilingTextureId: this.ceilingTextureId,
            floorTextureId: this.floorTextureId,
            ceilingTextureTransform: { ...this.ceilingTextureTransform },
            floorTextureTransform: { ...this.floorTextureTransform },
            wallTextureIds: { ...this.wallTextureIds },
            wallTextureTransforms: Object.fromEntries(
                Object.entries(this.wallTextureTransforms).map(
                    ([face, transform]) => [face, { ...transform }]
                )
            ),
            ambientLight: { ...this.ambientLight },
            fogDensity: this.fogDensity,
            fogColor: { ...this.fogColor },
            atmosphericParticles: structuredClone(this.atmosphericParticles),
        };
    }

    static fromData(cellData, x, y) {
        const dataIsValid =
            cellData !== null &&
            typeof cellData === "object" &&
            ! Array.isArray(cellData) &&
            typeof cellData.type === "string";
        if (! dataIsValid) {
            return null;
        }

        return new MapCell(cellData.type, {
            x,
            y,
            sceneArtId: cellData.sceneArtId,
            displayName: cellData.displayName,
            mapCharacter: cellData.mapCharacter,
            isWall: cellData.isWall,
            isExplored: cellData.isExplored,
            ceilingTextureId: cellData.ceilingTextureId,
            floorTextureId: cellData.floorTextureId,
            ceilingTextureTransform: cellData.ceilingTextureTransform,
            floorTextureTransform: cellData.floorTextureTransform,
            wallTextureIds: cellData.wallTextureIds,
            wallTextureTransforms: cellData.wallTextureTransforms,
            ambientLight: cellData.ambientLight,
            fogDensity: cellData.fogDensity,
            fogColor: cellData.fogColor,
            atmosphericParticles: cellData.atmosphericParticles,
        });
    }

    static defaultsByType(type) {
        /**
         * A MapCell can have the following properties:
         *
         * displayName
         *   The name that is displayed for the cell when hovering it on
         *   the minimap
         *
         * mapCharacter
         *   The character that represents the cell on the minimap
         *
         * isWall
         *   If true, the cell is a wall and does not allow entities to
         *   step onto it
         *
         * onEnter
         *   A function that runs when the player steps onto the cell.
         *   Always called with its own x, y coordinates. Won't work
         *   when isWall = true
         *
         * onTouch
         *   A function that runs when the player touches the cell.
         *   Won't work when isWall = false
         *
         * onExplode
         *   A function that runs when the player has blasted the cell
         *   with a brick of C4. Always called with its own x, y
         *   coordinates
         *
         * isExplored
         *   When false, the cell appears as "Unexplored" on the minimap
         */
        const defaults = {
            displayName: "Unknown",
            mapCharacter: "?",
            isWall: false,
            onEnter: null,
            onTouch: null,
            onExplode: null,
            isExplored: true,
        };

        return { ...defaults, ...(types[type] || {}) };
    }
}


/**
 * The game's map
 */
/** Compact private terrain memory. Never retains MapCell or live World references. */
class EntityKnowledgeMap {
    static maxCells = 1024 * 1024;
    static normalize(value = {}) {
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError("Starting knowledge must be an object.");
        const mode = value.mode ?? "snapshot";
        const unknown = value.unknown ?? "avoid";
        const radius = value.radius ?? 6;
        if (!["none", "local", "snapshot", "authored"].includes(mode) ||
            !["avoid", "attempt"].includes(unknown) || !Number.isInteger(radius) || radius < 0 || radius > 256) {
            throw new TypeError("Invalid starting knowledge mode, unknown policy, or radius.");
        }
        const cells = value.cells ?? [];
        if (!Array.isArray(cells) || cells.length > this.maxCells) throw new TypeError("Invalid authored knowledge cells.");
        const seen = new Set();
        for (const cell of cells) {
            const key = `${cell?.x},${cell?.y}`;
            if (!Number.isInteger(cell?.x) || !Number.isInteger(cell?.y) || cell.x < 0 || cell.y < 0 ||
                cell.x >= 1024 || cell.y >= 1024 || typeof cell.blocked !== "boolean" || seen.has(key)) {
                throw new TypeError("Knowledge cells require unique bounded coordinates and blocked booleans.");
            }
            seen.add(key);
        }
        return { mode, unknown, radius, cells: cells.map(({x, y, blocked}) => ({x, y, blocked})) };
    }

    constructor(map, observer, config = {}) {
        const settings = EntityKnowledgeMap.normalize(config);
        this.width = map.width;
        this.height = map.height;
        if (this.width > 1024 || this.height > 1024 || this.width * this.height > EntityKnowledgeMap.maxCells) throw new TypeError("Knowledge map is too large.");
        this.unknown = settings.unknown;
        this.revision = 0;
        // One byte per cell: 0 unknown, 1 floor, 2 wall. No hidden entity facts.
        this.cells = new Uint8Array(this.width * this.height);
        this.hazards = new Map();
        this.points = [];
        this.lastBlocked = null;
        if (["snapshot", "local"].includes(settings.mode)) {
            for (let y = 0; y < this.height; ++y) for (let x = 0; x < this.width; ++x) {
                if (settings.mode === "snapshot" || Math.abs(x - observer.x) + Math.abs(y - observer.y) <= settings.radius) {
                    this.cells[y * this.width + x] = map.getCell(x, y).isWall ? 2 : 1;
                }
            }
        }
        if (settings.mode === "authored") for (const cell of settings.cells) {
            // Definitions may be reused on smaller maps; crop their authored region.
            if (!map.inBounds(cell.x, cell.y)) continue;
            this.cells[cell.y * this.width + cell.x] = cell.blocked ? 2 : 1;
        }
    }

    inBounds(x, y) { return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < this.width && y < this.height; }
    passable(x, y) { const value = this.cells[y * this.width + x]; return this.inBounds(x, y) && (value === 1 || value === 0 && this.unknown === "attempt"); }
    observe({ source, x, y, blocked, hazard }) {
        if (!this.inBounds(x, y)) return false;
        let changed = false;
        if (source === "sound") {
            const point = `${x},${y}`;
            if (!this.points.includes(point)) { this.points.push(point); if (this.points.length > 32) this.points.shift(); changed = true; }
        } else if (["sight", "contact"].includes(source)) {
            if (typeof blocked === "boolean") {
                const index = y * this.width + x, next = blocked ? 2 : 1;
                changed = this.cells[index] !== next;
                this.cells[index] = next;
            }
            // Hazards require an explicit detection/contact observation; seeing
            // ordinary terrain never copies hidden placements into memory.
            if (source === "contact" && typeof hazard === "string" && hazard.length <= 80) {
                const key = `${x},${y}`;
                changed ||= this.hazards.get(key) !== hazard;
                this.hazards.set(key, hazard);
            }
        }
        if (changed) this.revision = this.revision === Number.MAX_SAFE_INTEGER ? 0 : this.revision + 1;
        return changed;
    }

    observeSight(map, observer, options = {}) {
        const sight = Number(observer.leader?.getEffectiveTrait?.("sightRange") ?? observer.getEffectiveTrait?.("sightRange") ?? observer.sightRange ?? 0);
        // No terrain sight for blind observers, even at their own cell.
        if (!(sight > 0)) return false;
        let changed = false;
        options = {timeMs: globalThis.performance?.now?.() ?? Date.now(), ...options};
        const range = Math.min(Math.max(this.width, this.height), Math.ceil(map.getSightVisibilityRange(sight)));
        for (let y = Math.max(0, observer.y - range); y <= Math.min(this.height - 1, observer.y + range); y++) {
            for (let x = Math.max(0, observer.x - range); x <= Math.min(this.width - 1, observer.x + range); x++) {
                const blocked = map.getCell(x, y).isWall;
                const remembered = this.cells[y * this.width + x];
                // Terrain knowledge stores only wall/floor information.
                // An unchanged cell cannot add anything to that memory.
                if (remembered === (blocked ? 2 : 1)) {
                    continue;
                }
                const observation = map.observeCell(observer, x, y, {
                    ...options, classificationOnly: true,
                });
                if (observation.classification === "clear") {
                    changed = this.observe({
                        source: "sight", x, y, blocked,
                    }) || changed;
                }
            }
        }
        return changed;
    }

    movement(map, result, observer) {
        let changed = false;
        if (["moved", "arrived"].includes(result.kind)) changed = this.observe({source: "contact", x: observer.x, y: observer.y, blocked: false});
        if (result.kind === "blocked" && result.attempted) {
            this.lastBlocked = this.inBounds(result.attempted.x, result.attempted.y)
                ? { ...result.attempted, obstruction: result.obstruction } : null;
            // An occupying creature says nothing about permanent geometry.
            if (result.obstruction === "terrain") changed = this.observe({source: "contact", ...result.attempted, blocked: true}) || changed;
        }
        return changed;
    }

    snapshot() {
        return { width: this.width, height: this.height, unknown: this.unknown, revision: this.revision,
            cells: Array.from(this.cells).join(""), hazards: [...this.hazards], points: [...this.points], lastBlocked: this.lastBlocked && {...this.lastBlocked} };
    }
    static restore(state, map) {
        if (!state || !Number.isInteger(state.width) || !Number.isInteger(state.height) || state.width < 1 || state.height < 1 ||
            state.width > 1024 || state.height > 1024 || state.width * state.height > this.maxCells ||
            map && (state.width !== map.width || state.height !== map.height) ||
            !["avoid", "attempt"].includes(state.unknown) || !Number.isSafeInteger(state.revision) || state.revision < 0 ||
            typeof state.cells !== "string" || state.cells.length !== state.width * state.height || /[^012]/.test(state.cells)) throw new TypeError("Invalid saved entity knowledge.");
        const validPoint = key => typeof key === "string" && /^(0|[1-9]\d*),(0|[1-9]\d*)$/.test(key) &&
            Number(key.split(",")[0]) < state.width && Number(key.split(",")[1]) < state.height;
        if (!Array.isArray(state.hazards) || state.hazards.length > state.cells.length ||
            state.hazards.some(entry => !Array.isArray(entry) || entry.length !== 2 || !validPoint(entry[0]) || typeof entry[1] !== "string" || entry[1].length > 80) ||
            new Set(state.hazards.map(entry => entry[0])).size !== state.hazards.length ||
            !Array.isArray(state.points) || state.points.length > 32 || state.points.some(point => !validPoint(point)) ||
            state.lastBlocked !== null && (!validPoint(`${state.lastBlocked?.x},${state.lastBlocked?.y}`) || !["terrain", "entity", false].includes(state.lastBlocked?.obstruction))) throw new TypeError("Invalid saved knowledge observations.");
        const memory = Object.create(this.prototype);
        Object.assign(memory, {width: state.width, height: state.height, unknown: state.unknown, revision: state.revision,
            cells: Uint8Array.from(state.cells, Number), hazards: new Map(state.hazards), points: [...state.points], lastBlocked: state.lastBlocked && {...state.lastBlocked}});
        return memory;
    }
}

class GameMap {
    static Knowledge = EntityKnowledgeMap;
    static isValidMovementInterval(value) {
        return Number.isSafeInteger(value) && value >= 50 && value <= 60000;
    }
    static normalizeRealtimeMovement(value) {
        if (value === undefined) return undefined;
        if (!value || typeof value !== "object" || Array.isArray(value) ||
            Object.keys(value).length !== 1 || !Object.hasOwn(value, "intervalMs") ||
            !this.isValidMovementInterval(value.intervalMs)) {
            throw new TypeError("realtimeMovement must contain only intervalMs, an integer from 50 to 60000 ms.");
        }
        return {intervalMs: value.intervalMs};
    }
    static maximumSpatialResources = 10000;
    static maximumSpatialIdLength = 128;
    static isSpatialResourceId(id) {
        return typeof id === "string" && id.length <= this.maximumSpatialIdLength && /^[A-Za-z_][\w-]*$/.test(id);
    }
    // This matches the runtime party limit used by map entities.
    static maximumPartyMembers = 6;
    static defaultBackgroundId = "darkness";
    static visibilityThreshold = 0.2;
    static illuminatedSightRange = 10;
    static minimumCeilingHeight = 1;
    static maximumCeilingHeight = 8;
    static defaultCeilingHeight = 1;
    static defaultRenderPixelSize = 8;
    static minimumRenderPixelSize = 1;
    static maximumRenderPixelSize = 20;

    static isValidCeilingHeight(value) {
        return Number.isInteger(value) &&
            value >= GameMap.minimumCeilingHeight &&
            value <= GameMap.maximumCeilingHeight;
    }

    static isValidRenderPixelSize(value) {
        return Number.isInteger(value) &&
            value >= GameMap.minimumRenderPixelSize &&
            value <= GameMap.maximumRenderPixelSize;
    }

    static smoothstep(start, end, value) {
        if (end <= start) {
            return value < end ? 0 : 1;
        }

        const progress = Math.max(
            0,
            Math.min(1, (value - start) / (end - start))
        );

        return progress * progress * (3 - 2 * progress);
    }

    static getUnassistedSightVisibility(
        distance,
        sightRange,
        sightSensitivity
    ) {
        const valuesAreValid =
            Number.isFinite(distance) &&
            Number.isFinite(sightRange) &&
            sightRange > 0 &&
            distance < sightRange;
        if (! valuesAreValid) {
            return 0;
        }

        const fullDetailRange = Math.min(
            sightRange,
            Math.max(0, Number(sightSensitivity) || 0)
        );

        return 1 - GameMap.smoothstep(
            fullDetailRange,
            sightRange,
            distance
        );
    }

    static getIlluminatedSightVisibility(
        distance,
        sightRange,
        lightIntensity,
        illuminatedSightRange = GameMap.illuminatedSightRange
    ) {
        const observerCanSee = Number.isFinite(sightRange) && sightRange > 0;
        if (! observerCanSee || ! Number.isFinite(distance)) {
            return 0;
        }

        const intensity = Math.max(0, Math.min(1, lightIntensity || 0));
        const visibilityRange = Math.max(sightRange, illuminatedSightRange);
        if (intensity === 0 || distance >= visibilityRange) {
            return 0;
        }

        const distanceVisibility = distance <= sightRange
            ? 1
            : 1 - GameMap.smoothstep(
                sightRange,
                visibilityRange,
                distance
            );

        return intensity * distanceVisibility;
    }

    static isValidDirection(direction) {
        return (
            Number.isInteger(direction) &&
            direction >= 0 &&
            direction <= 3
        );
    }

    // The map's unique identifier within the world
    #id;

    // The map's display name
    #name;

    // The region in the world that this map belongs to
    #regionId;

    // The panoramic background shown beyond this map's geometry
    musicId = null;

    #backgroundId;

    // The EntityMovementPlanner instance used to plan entity movements
    #EntityMovementPlanner;

    // A counter to track how many times the map has been updated during runtime
    #revision = 0;
    #perceptionRevision = 0;
    #staticMinimapVisibility = null;

    // Sparse runtime changes are saved separately from authored map data.
    #runtimeCellOverrides = new Map();
    #runtimeCellBaselines = new Map();
    #activeAtmosphericParticleCells = new Set();

    // How many spaces from the edge are expected in the map
    #margin = 2;

    // The map's dimensions
    #width = null;
    #height = null;
    #ceilingHeight = GameMap.defaultCeilingHeight;
    #renderPixelSize = GameMap.defaultRenderPixelSize;

    // The 2D array of authored map cells
    #cells = [];

    // The player's entry point on this map
    #entrance = { x: null, y: null, direction: 0 };
    #namedEntrances = Object.create(null);
    #waypoints = [];
    #routes = [];

    get waypoints() { return structuredClone(this.#waypoints); }
    get routes() { return structuredClone(this.#routes); }
    getWaypoint(id) { return structuredClone(this.#waypoints.find(point => point.id === id) ?? null); }
    getRoute(id) { return structuredClone(this.#routes.find(route => route.id === id) ?? null); }
    // Validate a complete editor transaction before changing any spatial data.
    // Placement bindings are partial property updates; other properties survive.
    replaceSpatialResources({ waypoints, routes, bindings = [] }) {
        if (!Array.isArray(waypoints) || !Array.isArray(routes) || !Array.isArray(bindings) ||
            waypoints.length > GameMap.maximumSpatialResources ||
            routes.length > GameMap.maximumSpatialResources) return false;
        const validIds = records => new Set(records.map(record => record?.id)).size === records.length;
        if (!validIds(waypoints) || !validIds(routes) || !validIds(bindings)) return false;
        if (waypoints.some(point => !point || !GameMap.isSpatialResourceId(point.id) ||
            typeof point.name !== "string" || !Number.isInteger(point.x) ||
            !Number.isInteger(point.y) || !this.inBounds(point.x, point.y))) return false;
        if (routes.some(route => !route || !GameMap.isSpatialResourceId(route.id) ||
            typeof route.name !== "string" || !Array.isArray(route.waypointIds) ||
            route.waypointIds.length > GameMap.maximumSpatialResources ||
            !route.waypointIds.every(id => GameMap.isSpatialResourceId(id)))) return false;
        const updates = [];
        for (const binding of bindings) {
            const placement = this.getEntityPlacement(binding?.id);
            if (!placement) return false;
            const properties = { ...placement.properties };
            for (const key of ["homeWaypointId", "patrolRouteId"]) {
                if (binding[key] === undefined) delete properties[key];
                else if (!GameMap.isSpatialResourceId(binding[key])) return false;
                else properties[key] = binding[key];
            }
            updates.push({ placement, properties });
        }
        const points = waypoints.map(({ id, name, x, y }) => ({ id, name, x, y }));
        const paths = routes.map(({ id, name, waypointIds }) => ({ id, name, waypointIds: [...waypointIds] }));
        this.#waypoints = points;
        this.#routes = paths;
        for (const { placement, properties } of updates) placement.properties = properties;
        return true;
    }
    setWaypoint(point) {
        if (!point || !GameMap.isSpatialResourceId(point.id) ||
            typeof point.name !== "string" || !Number.isInteger(point.x) ||
            !Number.isInteger(point.y) || !this.inBounds(point.x, point.y)) return false;
        const next = { id: point.id, name: point.name, x: point.x, y: point.y };
        const index = this.#waypoints.findIndex(entry => entry.id === point.id);
        if (index < 0 && this.#waypoints.length >= GameMap.maximumSpatialResources) return false;
        if (index < 0) this.#waypoints.push(next); else this.#waypoints[index] = next;
        return true;
    }
    setRoute(route) {
        if (!route || !GameMap.isSpatialResourceId(route.id) || typeof route.name !== "string" ||
            !Array.isArray(route.waypointIds) || route.waypointIds.length > GameMap.maximumSpatialResources ||
            !route.waypointIds.every(id => GameMap.isSpatialResourceId(id))) return false;
        const next = { id: route.id, name: route.name, waypointIds: [...route.waypointIds] };
        const index = this.#routes.findIndex(entry => entry.id === route.id);
        if (index < 0 && this.#routes.length >= GameMap.maximumSpatialResources) return false;
        if (index < 0) this.#routes.push(next); else this.#routes[index] = next;
        return true;
    }
    removeWaypoint(id) {
        const count = this.#waypoints.length;
        this.#waypoints = this.#waypoints.filter(point => point.id !== id);
        return count !== this.#waypoints.length;
    }
    removeRoute(id) {
        const count = this.#routes.length;
        this.#routes = this.#routes.filter(route => route.id !== id);
        return count !== this.#routes.length;
    }

    setEntrance(x, y, direction = 0) {
        const coordinateIsValid =
            this.inBounds(x, y) &&
            ! this.getCell(x, y).isWall;
        const directionIsValid = GameMap.isValidDirection(direction);

        if (! coordinateIsValid || ! directionIsValid) {
            return false;
        }

        const previous = this.#entrance;
        this.#entrance = { x, y, direction };
        if (Number.isInteger(previous.x) && Number.isInteger(previous.y)) {
            this.#markMinimapCoordinateForRerender(previous.x, previous.y);
        }
        this.#markMinimapCoordinateForRerender(x, y);

        return true;
    }

    clearEntrance() {
        const entranceWasSet =
            Number.isInteger(this.#entrance.x) &&
            Number.isInteger(this.#entrance.y);

        const previous = this.#entrance;
        this.#entrance = { x: null, y: null, direction: 0 };
        if (entranceWasSet) {
            this.#markMinimapCoordinateForRerender(previous.x, previous.y);
        }

        return entranceWasSet;
    }

    getEntrance(label = null) {
        if (label === null) {
            return { ...this.#entrance };
        }
        const entrance = Object.hasOwn(this.#namedEntrances, label)
            ? this.#namedEntrances[label] : null;
        return entrance ? { ...entrance } : null;
    }

    getNamedEntrances() {
        return structuredClone(this.#namedEntrances);
    }

    setNamedEntrance(label, x, y, direction = null) {
        const validLabel = typeof label === "string" &&
            /^[A-Za-z_][A-Za-z0-9_]*$/.test(label);
        const validPosition = this.inBounds(x, y) &&
            ! this.getCell(x, y).isWall;
        if (! validLabel || ! validPosition ||
            direction !== null && ! GameMap.isValidDirection(direction)) {
            return false;
        }
        const previous = this.#namedEntrances[label];
        this.#namedEntrances[label] = { x, y, direction };
        if (previous) {
            this.#markMinimapCoordinateForRerender(previous.x, previous.y);
        }
        this.#markMinimapCoordinateForRerender(x, y);
        return true;
    }

    removeNamedEntrance(label) {
        if (! Object.hasOwn(this.#namedEntrances, label)) {
            return false;
        }
        const previous = this.#namedEntrances[label];
        delete this.#namedEntrances[label];
        this.#markMinimapCoordinateForRerender(previous.x, previous.y);
        return true;
    }

    // The types of cells that the map supports. Walls and floors are a minimum
    // This is overwritten by setCellTypes()
    #cellTypes = {
        wall: {
            displayName: "Wall",
            mapCharacter: "#",
            isWall: true,
        },
        floor: {
            displayName: "Floor",
            mapCharacter: ".",
        },
    };

    // Entities that exist within the map that are not fixed in place, such as
    // the player or any wandering NPCs
    #entities = [];

    // Serializable entity instances placed by the level author
    #entityPlacements = [];
    #entityPlacementIds = new Set();
    #nextEntityPlacementId = 1;
    #partyMemberAssignmentIds = new Set();
    #nextPartyMemberAssignmentId = 1;

    // Canvas rendering and tooltip refresh share the same cell revisions.
    #minimapRenderer = null;
    #minimapRerenderCoordinates = new Set();
    #minimapCellRevisions = new Map();
    #nextMinimapRevision = 1;

    #coordinateKey(x, y) {
        return `${x}_${y}`;
    }

    #cellHasActiveAtmosphericParticles(cell) {
        return cell?.atmosphericParticles?.density > 0 &&
            cell?.atmosphericParticles?.opacity > 0;
    }

    #syncActiveAtmosphericParticleCell(x, y) {
        const key = this.#coordinateKey(x, y);
        if (this.#cellHasActiveAtmosphericParticles(this.#cells?.[y]?.[x])) {
            this.#activeAtmosphericParticleCells.add(key);
        } else {
            this.#activeAtmosphericParticleCells.delete(key);
        }
    }

    #rebuildActiveAtmosphericParticleCells() {
        this.#activeAtmosphericParticleCells.clear();
        for (let y = 0; y < this.#height; y++) {
            for (let x = 0; x < this.#width; x++) {
                this.#syncActiveAtmosphericParticleCell(x, y);
            }
        }
    }

    #markMinimapCoordinateForRerender(x, y) {
        if (this.inBounds(x, y)) {
            const key = this.#coordinateKey(x, y);
            this.#minimapRerenderCoordinates.add(key);
            this.#minimapCellRevisions.set(key, this.#nextMinimapRevision++);
            this.#minimapRenderer?.invalidateCell(x, y);
        }
    }

    invalidateCell(x, y) {
        if (! this.inBounds(x, y)) {
            return false;
        }
        this.#markMinimapCoordinateForRerender(x, y);
        return true;
    }

    getMinimapCellRevision(x, y) {
        return this.#minimapCellRevisions.get(this.#coordinateKey(x, y)) ?? 0;
    }

    coordinateChanged(x, y) {
        this.#perceptionRevision++;
        this.#markMinimapCoordinateForRerender(x, y);
    }

    entityChanged(entity) {
        this.#perceptionRevision++;
        this.#markMinimapCoordinateForRerender(entity.x, entity.y);
    }

    entityMoved(entity, previousX, previousY) {
        this.#perceptionRevision++;
        this.#markMinimapCoordinateForRerender(previousX, previousY);
        this.#markMinimapCoordinateForRerender(entity.x, entity.y);
    }

    constructor(width, height, options = {}) {
        this.scripts = ObjectScripts.fromData(options.scripts, "map.scripts");
        this.#id = options.id ?? null;
        this.#name = options.name ?? "Untitled Map";
        this.#regionId = options.regionId ?? null;
        this.minimap = typeof MinimapConfiguration !== "undefined"
            ? MinimapConfiguration.normalize(options.minimap ?? {}, {
                sparse: true,
            })
            : structuredClone(options.minimap ?? {});
        this.musicId = typeof options.musicId === "string"
            ? options.musicId || null : null;
        this.#backgroundId =
            typeof options.backgroundId === "string" &&
            options.backgroundId !== ""
                ? options.backgroundId
                : GameMap.defaultBackgroundId;
        const ceilingHeight = options.ceilingHeight ??
            GameMap.defaultCeilingHeight;
        if (! GameMap.isValidCeilingHeight(ceilingHeight)) {
            throw new RangeError(
                `Map ceilingHeight must be an integer from ` +
                `${GameMap.minimumCeilingHeight} through ` +
                `${GameMap.maximumCeilingHeight}`
            );
        }
        this.#ceilingHeight = ceilingHeight;
        const renderPixelSize = options.renderPixelSize ??
            GameMap.defaultRenderPixelSize;
        if (! GameMap.isValidRenderPixelSize(renderPixelSize)) {
            throw new RangeError(
                `Map renderPixelSize must be an integer from ` +
                `${GameMap.minimumRenderPixelSize} through ` +
                `${GameMap.maximumRenderPixelSize}`
            );
        }
        this.#renderPixelSize = renderPixelSize;

        if (! Number.isInteger(width) || ! Number.isInteger(height)) {
            console.error(
                "Map dimensions must be provided as integers",
                { width, height }
            );
            return;
        }

        const minSize = (this.#margin * 2) + 1;
        if (width < minSize || height < minSize) {
            throw new Error(
                `GameMap size must be at least ${minSize}x${minSize}`
            );
        }

        this.#EntityMovementPlanner = EntityMovementPlanner;
        this.#width = width;
        this.#height = height;
        this.#cells = [];

        for (let y = 0; y < height; y++) {
            this.#cells[y] = [];
            for (let x = 0; x < width; x++) {
                const isMapEdge =
                    x === 0 || y === 0 ||
                    x === width - 1 || y === height - 1;
                const cellType = isMapEdge ? "wall" : "floor";

                this.#cells[y][x] = this.generateCell(
                    cellType,
                    { x, y, isExplored: false }
                );
            }
        }

        this.#entrance = {
            x: Math.floor(width / 2),
            y: Math.floor(height / 2),
            direction: 0,
        };
    }

    static fromData(mapData) {
        const dataIsObject =
            mapData !== null &&
            typeof mapData === "object" &&
            ! Array.isArray(mapData);
        const identityIsValid =
            (typeof mapData?.id === "string" || mapData?.id === null) &&
            typeof mapData?.name === "string" &&
            (
                typeof mapData?.regionId === "string" ||
                mapData?.regionId === null
            );
        const dimensionsAreValid =
            Number.isInteger(mapData?.width) &&
            Number.isInteger(mapData?.height);
        const cellsHaveExpectedDimensions =
            Array.isArray(mapData?.cells) &&
            mapData.cells.length === mapData.height &&
            mapData.cells.every(row =>
                Array.isArray(row) && row.length === mapData.width
            );
        const placementsAreValid = Array.isArray(
            mapData?.entityPlacements
        );

        const mapDataIsValid =
            dataIsObject &&
            identityIsValid &&
            dimensionsAreValid &&
            cellsHaveExpectedDimensions &&
            placementsAreValid;
        if (! mapDataIsValid) {
            console.error("Map data is invalid", { mapData });
            return null;
        }

        let gameMap;
        try {
            gameMap = new GameMap(mapData.width, mapData.height, {
                id: mapData.id,
                name: mapData.name,
                regionId: mapData.regionId,
                musicId: mapData.musicId,
                backgroundId: mapData.backgroundId,
                ceilingHeight: mapData.ceilingHeight,
                renderPixelSize: mapData.renderPixelSize,
                minimap: mapData.minimap,
                scripts: mapData.scripts,
            });
        } catch (error) {
            console.error("Map dimensions or script data are invalid", {
                mapData,
                error,
            });
            return null;
        }

        for (let y = 0; y < mapData.height; y++) {
            for (let x = 0; x < mapData.width; x++) {
                const cell = MapCell.fromData(mapData.cells[y][x], x, y);
                if (! cell) {
                    console.error("Map data has an invalid cell", {
                        mapId: mapData.id,
                        x,
                        y,
                    });
                    return null;
                }

                gameMap.#cells[y][x] = cell;
            }
        }
        gameMap.#rebuildActiveAtmosphericParticleCells();
        for (const [key, setter] of [["waypoints", "setWaypoint"], ["routes", "setRoute"]]) {
            const entries = mapData[key] ?? [];
            if (!Array.isArray(entries) || entries.length > GameMap.maximumSpatialResources ||
                new Set(entries.map(entry => entry?.id)).size !== entries.length ||
                !entries.every(entry => gameMap[setter](entry))) return null;
        }

        const entrance = mapData.entrance;
        const entranceIsSet =
            Number.isInteger(entrance?.x) &&
            Number.isInteger(entrance?.y) &&
            gameMap.inBounds(entrance.x, entrance.y) &&
            ! gameMap.getCell(entrance.x, entrance.y).isWall;
        const entranceIsValid =
            entranceIsSet &&
            GameMap.isValidDirection(entrance?.direction);
        if (! entranceIsValid) {
            console.error("Map data has an invalid entrance", {
                mapId: mapData.id,
                entrance,
            });
            return null;
        }

        gameMap.#entrance = structuredClone(entrance);
        const namedEntrances = mapData.namedEntrances ?? {};
        const validCollection = namedEntrances !== null &&
            typeof namedEntrances === "object" &&
            ! Array.isArray(namedEntrances);
        if (! validCollection || Object.entries(namedEntrances).some(
            ([label, point]) => ! gameMap.setNamedEntrance(
                label, point?.x, point?.y, point?.direction ?? null
            )
        )) {
            console.error("Map data has invalid named entrances");
            return null;
        }

        const isRecord = value =>
            value !== null &&
            typeof value === "object" &&
            ! Array.isArray(value);
        const entityPlacementIds = new Set();
        const partyMemberIds = new Set();

        for (const placementData of mapData.entityPlacements) {
            const party = placementData?.party ?? [];
            const partyIsValid =
                Array.isArray(party) &&
                party.length <= GameMap.maximumPartyMembers &&
                party.every(assignment => {
                    const assignmentIsValid =
                        typeof assignment?.id === "string" &&
                        assignment.id !== "" &&
                        ! partyMemberIds.has(assignment.id) &&
                        typeof assignment.definitionId === "string" &&
                        assignment.definitionId !== "" &&
                        isRecord(assignment.overrides);

                    if (assignmentIsValid) {
                        partyMemberIds.add(assignment.id);
                    }

                    return assignmentIsValid;
                });
            const placementIsValid =
                typeof placementData?.id === "string" &&
                placementData.id !== "" &&
                placementData.id !== "player" &&
                ! entityPlacementIds.has(placementData.id) &&
                typeof placementData.definitionId === "string" &&
                placementData.definitionId !== "" &&
                Number.isInteger(placementData.x) &&
                Number.isInteger(placementData.y) &&
                gameMap.inBounds(placementData.x, placementData.y) &&
                Number.isInteger(placementData.direction) &&
                isRecord(placementData.properties) &&
                isRecord(placementData.variables) &&
                (placementData.partyConfigurationId === undefined ||
                    placementData.partyConfigurationId === null ||
                    typeof placementData.partyConfigurationId === "string" &&
                    placementData.partyConfigurationId !== "") &&
                (placementData.partyVariantId === undefined ||
                    placementData.partyVariantId === null ||
                    typeof placementData.partyVariantId === "string") &&
                (placementData.overrideParty === undefined ||
                    typeof placementData.overrideParty === "boolean") &&
                (
                    placementData.scripts === undefined ||
                    isRecord(placementData.scripts)
                ) &&
                partyIsValid;
            if (! placementIsValid) {
                console.error("Map data has an invalid entity placement", {
                    mapId: mapData.id,
                    placementData,
                });
                return null;
            }

            entityPlacementIds.add(placementData.id);

            const placement = gameMap.addEntityPlacement(
                placementData.definitionId,
                placementData.x,
                placementData.y,
                placementData
            );
            if (! placement || placement.id !== placementData.id) {
                console.error("Map entity placement could not be restored", {
                    mapId: mapData.id,
                    placementId: placementData.id,
                });
                return null;
            }
        }

        return gameMap;
    }

    get id() {
        return this.#id;
    }

    get name() {
        return this.#name;
    }

    set name(name) {
        if (typeof name !== "string") {
            return;
        }

        this.#name = name;
    }

    get regionId() {
        return this.#regionId;
    }

    set regionId(regionId) {
        this.#regionId = regionId;
    }

    get backgroundId() {
        return this.#backgroundId;
    }

    set backgroundId(backgroundId) {
        if (typeof backgroundId !== "string" || backgroundId === "") {
            return;
        }

        this.#backgroundId = backgroundId;
    }

    get width() {
        return this.#width;
    }

    get height() {
        return this.#height;
    }

    get ceilingHeight() {
        return this.#ceilingHeight;
    }

    set ceilingHeight(ceilingHeight) {
        if (! GameMap.isValidCeilingHeight(ceilingHeight)) {
            throw new RangeError(
                `Map ceilingHeight must be an integer from ` +
                `${GameMap.minimumCeilingHeight} through ` +
                `${GameMap.maximumCeilingHeight}`
            );
        }
        if (ceilingHeight !== this.#ceilingHeight) {
            this.#ceilingHeight = ceilingHeight;
            this.#revision++;
        }
    }

    get renderPixelSize() {
        return this.#renderPixelSize;
    }

    set renderPixelSize(renderPixelSize) {
        if (! GameMap.isValidRenderPixelSize(renderPixelSize)) {
            throw new RangeError(
                `Map renderPixelSize must be an integer from ` +
                `${GameMap.minimumRenderPixelSize} through ` +
                `${GameMap.maximumRenderPixelSize}`
            );
        }
        if (renderPixelSize !== this.#renderPixelSize) {
            this.#renderPixelSize = renderPixelSize;
            this.#revision++;
        }
    }

    get cells() {
        return this.#cells;
    }

    get revision() {
        return this.#revision;
    }

    get perceptionRevision() {
        return this.#perceptionRevision;
    }

    get activeAtmosphericParticleCellCount() {
        return this.#activeAtmosphericParticleCells.size;
    }

    hasActiveAtmosphericParticles() {
        return this.#activeAtmosphericParticleCells.size > 0;
    }

    invalidatePerception() {
        this.#perceptionRevision++;
        return this.#perceptionRevision;
    }

    recordRuntimeCellOverride(x, y, baseline = null) {
        if (! this.inBounds(x, y)) {
            return false;
        }
        const key = `${x},${y}`;
        if (! this.#runtimeCellBaselines.has(key)) {
            this.#runtimeCellBaselines.set(key, {
                x,
                y,
                cell: structuredClone(
                    baseline ?? this.getCell(x, y).toData()),
            });
        }
        this.#runtimeCellOverrides.set(key, {
            x,
            y,
            cell: this.getCell(x, y).toData(),
        });
        return true;
    }

    exportRuntimeCellOverrides() {
        return structuredClone([...this.#runtimeCellOverrides.values()]);
    }

    restoreRuntimeCellOverrides(overrides = []) {
        if (! Array.isArray(overrides)) {
            return false;
        }
        const prepared = [];
        const coordinates = new Set();
        for (const override of overrides) {
            const key = `${override?.x},${override?.y}`;
            const cell = MapCell.fromData(
                override?.cell, override?.x, override?.y);
            if (! this.inBounds(override?.x, override?.y) || ! cell ||
                coordinates.has(key)) {
                return false;
            }
            const defaultEntrance = this.getEntrance();
            const namedEntrances = Object.values(this.getNamedEntrances());
            if (cell.isWall && [defaultEntrance, ...namedEntrances].some(
                point => point.x === override.x && point.y === override.y
            )) {
                return false;
            }
            coordinates.add(key);
            prepared.push({ x: override.x, y: override.y, cell });
        }
        for (const baseline of this.#runtimeCellBaselines.values()) {
            this.setCell(baseline.x, baseline.y, baseline.cell.type,
                baseline.cell);
        }
        this.#runtimeCellOverrides.clear();
        this.#runtimeCellBaselines.clear();
        for (const override of prepared) {
            const baseline = this.getCell(override.x, override.y).toData();
            this.setCell(override.x, override.y, override.cell.type,
                override.cell.toData());
            this.recordRuntimeCellOverride(override.x, override.y, baseline);
        }
        return true;
    }

    // Runtime entities, revisions, and rendering state remain outside the data.
    toData() {
        return {
            id: this.#id,
            name: this.#name,
            regionId: this.#regionId,
            musicId: this.musicId,
            backgroundId: this.#backgroundId,
            ceilingHeight: this.#ceilingHeight,
            renderPixelSize: this.#renderPixelSize,
            ...(Object.keys(this.minimap).length > 0
                ? { minimap: structuredClone(this.minimap) }
                : {}),
            scripts: ObjectScripts.toData(this.scripts, `map:${this.#id}.scripts`),
            width: this.#width,
            height: this.#height,
            entrance: structuredClone(this.#entrance),
            namedEntrances: this.getNamedEntrances(),
            waypoints: this.waypoints,
            routes: this.routes,
            cells: this.#cells.map(row =>
                row.map(cell => cell.toData())
            ),
            entityPlacements: this.#entityPlacements.map(placement => ({
                id: placement.id,
                definitionId: placement.definitionId,
                x: placement.x,
                y: placement.y,
                direction: placement.direction,
                properties: structuredClone(placement.properties),
                variables: structuredClone(placement.variables),
                scripts: ObjectScripts.toData(
                    placement.scripts, `entity:${placement.id}.scripts`
                ),
                ...(Object.hasOwn(placement, "partyConfigurationId")
                    ? { partyConfigurationId:
                        placement.partyConfigurationId }
                    : {}),
                partyVariantId: placement.partyVariantId,
                overrideParty: placement.overrideParty,
                party: placement.party.map(assignment => ({
                    id: assignment.id,
                    definitionId: assignment.definitionId,
                    overrides: structuredClone(assignment.overrides),
                    scripts: ObjectScripts.toData(
                        assignment.scripts, `member:${assignment.id}.scripts`
                    ),
                })),
            })),
        };
    }

    // Sets the reference to the game's minimap element
    setMinimap($element, options = {}) {
        this.#minimapRenderer?.destroy();
        this.#minimapRenderer = null;
        if ($element instanceof Element &&
            typeof MinimapRenderer !== "undefined") {
            this.#minimapRenderer = new MinimapRenderer(
                $element, this, options
            );
        }
    }

    // Sets the types of cells available in the map
    setCellTypes(cellTypes) {
        this.#cellTypes = { ...this.#cellTypes, ...cellTypes };
    }

    /**
     * Determines if a coordinate is obstructed
     * Obstruction means that the cell is impassible due to it being a wall or
     * if there is an entity that's occupying it
     *
     * @param x Map coordinate
     * @param y Map coordinate
     * @return bool True if the map is impassible at the given coordinates
     */
    isObstructed(x, y) {
        return Boolean(
            this.getCell(x, y).isWall ||
            this.#entities.some(e =>
                e.x === x &&
                e.y === y &&
                e.isAlive &&
                e.blocksMovement !== false &&
                typeof e.onTouch === "function"
            )
        );
    }

    touchEntitiesAt(actorEntity, x, y) {
        const entities = this.entities.filter(entity =>
            entity !== actorEntity && entity.isAlive &&
            entity.isActive !== false && entity.x === x && entity.y === y &&
            typeof entity.onTouch === "function"
        );
        const blockingEntity = entities.find(entity =>
            entity.blocksMovement !== false
        );
        if (blockingEntity) {
            blockingEntity.onTouch(this, actorEntity);
            return true;
        }
        if (! this.getCell(x, y).isWall) {
            for (const entity of entities) {
                entity.onTouch(this, actorEntity);
            }
        }
        return false;
    }

    // Returns a cell at a given coordinate
    // Will return a wall if out of bounds/undefined to simulate blocking
    getCell(x, y) {
        return this.#cells[y]?.[x] || this.generateCell("wall");
    }

    // Returns a cell at a given coordinate with entities and handlers attached
    getPopulatedCell(x, y) {
        const cell = this.getCell(x, y);
        cell.entities = this.getEntitiesAt(x, y);

        cell.onTouch = function(gameMap, actorEntity) {
            for (const entity of this.entities) {
                const canTouch = typeof entity.onTouch === "function";

                if (canTouch) {
                    entity.onTouch(gameMap, actorEntity);
                }
            }
        };

        cell.onEnter = function(gameMap, actorEntity) {
            for (const entity of this.entities) {
                const canEnter = typeof entity.onEnter === "function";

                if (canEnter) {
                    entity.onEnter(gameMap, actorEntity);
                }
            }
        }

        cell.onExplode = function(gameMap, actorEntity) {
            for (const entity of this.entities) {
                const canExplode = typeof entity.onExplode === "function";

                if (canExplode) {
                    entity.onExplode(gameMap, actorEntity);
                }
            }

            // @TODO Add overrides or settings for how the wall should crumble
            // and for how floors should be affected
            if (this.isWall) {
                this.isWall = false;
                this.type = "floor";
                this.sceneArtId = "floor";
                this.displayName = "Floor";
                this.mapCharacter = ".";
                gameMap.coordinateChanged(this.x, this.y);
            }

            this.wallTextureIds = {};
        };

        return cell;
    }

    inBounds(x, y) {
        return (
            Number.isInteger(x) &&
            Number.isInteger(y) &&
            Boolean(this.#cells?.[y]?.[x])
        );
    }

    coordinateInBounds(coordinate) {
        return (
            Number.isInteger(coordinate.x) &&
            Number.isInteger(coordinate.y) &&
            Boolean(this.#cells?.[coordinate.y]?.[coordinate.x])
        );
    }

    // Sets a cell on the map at a given coordinate
    // This can only overwrite cells in locations that already exist on the map
    setCell(x, y, type = "floor", options = {}) {
        if (! this.inBounds(x, y)) {
            console.warn(
                "Cell is outside of map boundaries and cannot be set",
                { x, y, type, options }
            );
            return;
        }

        this.#cells[y][x] = this.generateCell(type, {
            isExplored: typeof this.#cells[y][x].isExplored === "boolean"
                ? this.#cells[y][x].isExplored
                : true,
            x,
            y,
            ...options
        });
        this.#syncActiveAtmosphericParticleCell(x, y);

        const entranceWasObstructed =
            this.#entrance.x === x &&
            this.#entrance.y === y &&
            this.#cells[y][x].isWall;
        if (entranceWasObstructed) {
            this.clearEntrance();
        }
        if (this.#cells[y][x].isWall) {
            for (const [label, point] of Object.entries(
                this.#namedEntrances
            )) {
                if (point.x === x && point.y === y) {
                    delete this.#namedEntrances[label];
                }
            }
        }

        this.#revision++;
        this.#perceptionRevision++;
        this.#markMinimapCoordinateForRerender(x, y);
    }

    updateCell(x, y, properties = {}) {
        if (! this.inBounds(x, y)) {
            console.warn("Cell is out of bounds", { x, y, properties });
            return;
        }

        const cell = this.#cells[y][x];

        if (Object.hasOwn(properties, "atmosphericParticles")) {
            properties = {
                ...properties,
                atmosphericParticles: MapCell.normalizeAtmosphericParticles({
                    ...cell.atmosphericParticles,
                    ...properties.atmosphericParticles,
                    color: {
                        ...cell.atmosphericParticles.color,
                        ...properties.atmosphericParticles?.color,
                    },
                    horizontalVelocity: {
                        ...cell.atmosphericParticles.horizontalVelocity,
                        ...properties.atmosphericParticles
                            ?.horizontalVelocity,
                    },
                    sway: {
                        ...cell.atmosphericParticles.sway,
                        ...properties.atmosphericParticles?.sway,
                    },
                }),
            };
        }

        for (const [property, value] of Object.entries(properties)) {
            const currentValue = cell[property];

            const merge =
                currentValue &&
                value &&
                typeof currentValue === "object" &&
                typeof value === "object" &&
                ! Array.isArray(currentValue) &&
                ! Array.isArray(value);

            cell[property] = merge ? { ...currentValue, ...value } : value;
        }
        this.#syncActiveAtmosphericParticleCell(x, y);

        const entranceWasObstructed =
            this.#entrance.x === x &&
            this.#entrance.y === y &&
            cell.isWall;
        if (entranceWasObstructed) {
            this.clearEntrance();
        }
        if (cell.isWall) {
            for (const [label, point] of Object.entries(
                this.#namedEntrances
            )) {
                if (point.x === x && point.y === y) {
                    delete this.#namedEntrances[label];
                }
            }
        }

        this.#revision++;
        this.#perceptionRevision++;
        this.#markMinimapCoordinateForRerender(x, y);
    }

    // Helper function to set up MapCell objects based on defined cell types
    generateCell(type = "floor", options = {}) {
        return new MapCell(
            type,
            { ...(this.#cellTypes[type] || {}), ...options }
        );
    }

    // Finds and returns the coordinates of the first instance of a cell by type
    // This does not return the positions of entities (eg: the player)
    locate(cellType) {
        for (let y = 0; y < this.#cells.length; y++) {
            for (let x = 0; x < this.#cells[y].length; x++) {
                if (this.#cells[y][x]?.type === cellType) {
                    return { x, y };
                }
            }
        }

        return null;
    }

    // @TODO Ensure that not all entities contribute to a cell being occupied
    cellIsOccupied(x, y) {
        return Boolean(
            this.#entities.some(e =>
                e?.x === x &&
                e?.y === y &&
                e.isAlive &&
                e.blocksMovement !== false &&
                typeof e.onTouch === "function"
            ) ||
            this.getCell(x, y)?.type !== "floor"
        );
    }

    getEmptyCellCoordinates() {
        const coordinates = [];

        for (let y = 0; y < this.#cells.length; y++) {
            for (let x = 0; x < this.#cells[y].length; x++) {
                if (! this.cellIsOccupied(x, y)) {
                    coordinates.push({ x, y });
                }
            }
        }

        return coordinates;
    }

    #createEntityPlacementId() {
        let id;

        do {
            id = `entity_${this.#nextEntityPlacementId++}`;
        } while (this.#entityPlacementIds.has(id));

        return id;
    }

    #createPartyMemberAssignmentId() {
        let id;

        do {
            id = `party_member_${this.#nextPartyMemberAssignmentId++}`;
        } while (this.#partyMemberAssignmentIds.has(id));

        return id;
    }

    #createPartyMemberAssignment(definitionId, options = {}, reusableIds) {
        if (typeof definitionId !== "string" || definitionId === "") {
            return null;
        }

        let scripts;
        try {
            scripts = ObjectScripts.fromData(options.scripts, "member.scripts");
        } catch (error) {
            console.error("Invalid party member script data", error);
            return null;
        }

        const preferredId = typeof options.id === "string" && options.id !== ""
            ? options.id
            : null;
        const preferredIdIsAvailable =
            preferredId !== null &&
            (
                reusableIds?.has(preferredId) ||
                ! this.#partyMemberAssignmentIds.has(preferredId)
            );
        const id = preferredIdIsAvailable
            ? preferredId
            : this.#createPartyMemberAssignmentId();
        const overrides =
            options.overrides &&
            typeof options.overrides === "object" &&
            ! Array.isArray(options.overrides)
                ? structuredClone(options.overrides)
                : {};

        this.#partyMemberAssignmentIds.add(id);
        reusableIds?.delete(id);

        return { id, definitionId, overrides, scripts };
    }

    #normalizePartyMemberAssignments(party, reusableIds = new Set()) {
        if (! Array.isArray(party)) {
            return [];
        }

        const assignments = [];

        for (const assignmentData of party) {
            const assignment = this.#createPartyMemberAssignment(
                assignmentData?.definitionId,
                assignmentData,
                reusableIds
            );
            if (assignment) {
                assignments.push(assignment);
            }

            if (assignments.length >= GameMap.maximumPartyMembers) {
                break;
            }
        }

        return assignments;
    }

    addEntityPlacement(definitionId, x, y, options = {}) {
        if (typeof definitionId !== "string") {
            console.error(
                "Entity placement requires a definition ID",
                { definitionId }
            );
            return null;
        }

        if (! this.inBounds(x, y)) {
            console.error(
                "Entity placement is outside map boundaries",
                { definitionId, x, y }
            );
            return null;
        }

        if (Object.hasOwn(options, "partyConfigurationId") &&
            options.partyConfigurationId !== undefined &&
            options.partyConfigurationId !== null &&
            (typeof options.partyConfigurationId !== "string" ||
                options.partyConfigurationId === "")) {
            return null;
        }

        if (["homeWaypointId", "patrolRouteId"].some(key => options.properties?.[key] !== undefined &&
            !GameMap.isSpatialResourceId(options.properties[key]))) return null;
        try {
            GameMap.normalizeRealtimeMovement(options.properties?.realtimeMovement);
            if (options.properties?.startingKnowledge !== undefined) EntityKnowledgeMap.normalize(options.properties.startingKnowledge);
        } catch { return null; }
        const allowance = options.properties?.movementAllowance;
        if (allowance !== undefined &&
            (! Number.isSafeInteger(allowance) || allowance < 0)) return null;

        let scripts;
        try {
            scripts = ObjectScripts.fromData(options.scripts, "entity.scripts");
            for (const assignment of options.party ?? []) {
                ObjectScripts.fromData(assignment?.scripts, "member.scripts");
            }
        } catch (error) {
            console.error("Invalid entity placement script data", error);
            return null;
        }

        const preferredId =
            typeof options.id === "string" && options.id !== ""
                ? options.id
                : null;
        if (preferredId !== null && (preferredId === "player" ||
            ! /^[A-Za-z_][A-Za-z0-9_-]*$/.test(preferredId))) {
            return null;
        }
        if (preferredId && this.#entityPlacementIds.has(preferredId)) {
            console.error("Entity placement ID is already in use", {
                id: preferredId,
            });
            return null;
        }

        const placement = {
            id: preferredId ?? this.#createEntityPlacementId(),
            definitionId,
            x,
            y,
            direction: Number.isInteger(options.direction)
                ? options.direction
                : 0,
            properties: structuredClone(options.properties ?? {}),
            variables: structuredClone(options.variables ?? {}),
            scripts,
            partyVariantId: typeof options.partyVariantId === "string"
                ? options.partyVariantId
                : null,
            overrideParty: typeof options.overrideParty === "boolean"
                ? options.overrideParty
                : Object.hasOwn(options, "party"),
            party: this.#normalizePartyMemberAssignments(options.party),
        };
        if (Object.hasOwn(options, "partyConfigurationId")) {
            if (options.partyConfigurationId === null) {
                placement.partyConfigurationId = null;
            } else if (typeof options.partyConfigurationId === "string" &&
                options.partyConfigurationId !== "") {
                placement.partyConfigurationId = options.partyConfigurationId;
            }
        }

        this.#entityPlacementIds.add(placement.id);
        this.#entityPlacements.push(placement);
        return placement;
    }

    getEntityPlacementsAt(x, y) {
        return this.#entityPlacements.filter(e => e.x === x && e.y === y);
    }

    getEntityPlacement(id) {
        return this.#entityPlacements.find(e => e.id === id) ?? null;
    }

    get entityPlacements() {
        return this.#entityPlacements;
    }

    renameEntityPlacement(id, newId) {
        const placement = this.getEntityPlacement(id);
        if (! placement || newId === "player" ||
            ! /^[A-Za-z_][A-Za-z0-9_-]*$/.test(newId)) {
            return false;
        }
        if (id === newId) {
            return true;
        }
        if (this.#entityPlacementIds.has(newId)) {
            return false;
        }
        this.#entityPlacementIds.delete(id);
        this.#entityPlacementIds.add(newId);
        placement.id = newId;
        return true;
    }

    updateEntityPlacement(id, properties = {}) {
        const placement = this.getEntityPlacement(id);
        if (! placement) {
            return false;
        }
        const previousInterval = placement.properties.realtimeMovement?.intervalMs;

        if (["homeWaypointId", "patrolRouteId"].some(key => properties.properties?.[key] !== undefined &&
            !GameMap.isSpatialResourceId(properties.properties[key]))) return false;
        try {
            GameMap.normalizeRealtimeMovement(properties.properties?.realtimeMovement);
            if (properties.properties?.startingKnowledge !== undefined) EntityKnowledgeMap.normalize(properties.properties.startingKnowledge);
        } catch { return false; }
        const allowance = properties.properties?.movementAllowance;
        if (allowance !== undefined &&
            (! Number.isSafeInteger(allowance) || allowance < 0)) return false;

        if (Object.hasOwn(properties, "partyConfigurationId") &&
            properties.partyConfigurationId !== undefined &&
            properties.partyConfigurationId !== null &&
            (typeof properties.partyConfigurationId !== "string" ||
                properties.partyConfigurationId === "")) {
            return false;
        }

        let scripts;
        try {
            if (Object.hasOwn(properties, "scripts")) {
                scripts = ObjectScripts.fromData(properties.scripts);
            }
            for (const assignment of properties.party ?? []) {
                ObjectScripts.fromData(assignment?.scripts, "member.scripts");
            }
        } catch (error) {
            console.error("Invalid entity placement script data", error);
            return false;
        }

        if (Number.isInteger(properties.direction)) {
            placement.direction = properties.direction;
        }

        if (properties.properties) {
            placement.properties = structuredClone(properties.properties);
        }

        if (properties.variables) {
            placement.variables = structuredClone(properties.variables);
        }

        if (scripts !== undefined) {
            placement.scripts = scripts;
        }

        if (Object.hasOwn(properties, "partyVariantId")) {
            placement.partyVariantId =
                typeof properties.partyVariantId === "string" &&
                properties.partyVariantId !== ""
                    ? properties.partyVariantId
                    : null;
        }

        if (Object.hasOwn(properties, "partyConfigurationId")) {
            if (properties.partyConfigurationId === undefined) {
                delete placement.partyConfigurationId;
            } else {
                placement.partyConfigurationId =
                    properties.partyConfigurationId;
            }
        }

        if (typeof properties.overrideParty === "boolean") {
            placement.overrideParty = properties.overrideParty;
        }

        if (Array.isArray(properties.party)) {
            if (! Object.hasOwn(properties, "overrideParty")) {
                placement.overrideParty = true;
            }
            const reusableIds = new Set(
                placement.party.map(assignment => assignment.id)
            );
            placement.party = this.#normalizePartyMemberAssignments(
                properties.party,
                reusableIds
            );
            for (const unusedId of reusableIds) {
                this.#partyMemberAssignmentIds.delete(unusedId);
            }
        } else if (properties.overrideParty === false) {
            for (const assignment of placement.party) {
                this.#partyMemberAssignmentIds.delete(assignment.id);
            }
            placement.party = [];
        }

        if (previousInterval !== placement.properties.realtimeMovement?.intervalMs) this.onEntityChange?.();
        return true;
    }

    addPartyMemberAssignment(placementId, definitionId, options = {}) {
        const placement = this.getEntityPlacement(placementId);
        if (
            ! placement ||
            placement.party.length >= GameMap.maximumPartyMembers
        ) {
            return null;
        }

        const assignment = this.#createPartyMemberAssignment(
            definitionId,
            options
        );
        if (! assignment) {
            return null;
        }

        placement.party.push(assignment);
        placement.overrideParty = true;
        return assignment;
    }

    removePartyMemberAssignment(placementId, assignmentId) {
        const placement = this.getEntityPlacement(placementId);
        const index = placement?.party.findIndex(
            assignment => assignment.id === assignmentId
        ) ?? -1;
        if (index === -1) {
            return false;
        }

        const [removed] = placement.party.splice(index, 1);
        this.#partyMemberAssignmentIds.delete(removed.id);
        return true;
    }

    movePartyMemberAssignment(placementId, assignmentId, offset) {
        const placement = this.getEntityPlacement(placementId);
        if (! placement || ! Number.isInteger(offset) || offset === 0) {
            return false;
        }

        const index = placement.party.findIndex(
            assignment => assignment.id === assignmentId
        );
        const targetIndex = index + offset;
        if (
            index === -1 ||
            targetIndex < 0 ||
            targetIndex >= placement.party.length
        ) {
            return false;
        }

        const [assignment] = placement.party.splice(index, 1);
        placement.party.splice(targetIndex, 0, assignment);
        return true;
    }

    removeEntityPlacement(id) {
        const index = this.#entityPlacements.findIndex(e => e.id === id);
        if (index === -1) {
            return false;
        }

        const [removed] = this.#entityPlacements.splice(index, 1);
        this.#entityPlacementIds.delete(removed.id);
        for (const assignment of removed.party) {
            this.#partyMemberAssignmentIds.delete(assignment.id);
        }
        return true;
    }

    moveEntityPlacement(id, x, y) {
        const placement = this.getEntityPlacement(id);
        if (! placement || ! this.inBounds(x, y)) return false;
        placement.x = x;
        placement.y = y;
        return true;
    }

    replaceEntityPlacements(placementData = []) {
        if (! Array.isArray(placementData)) return false;
        const previous = this.toData().entityPlacements;
        const replace = values => {
            for (const placement of [...this.#entityPlacements]) {
                this.removeEntityPlacement(placement.id);
            }
            for (const data of values) {
                const placement = this.addEntityPlacement(
                    data?.definitionId, data?.x, data?.y, data
                );
                if (! placement || placement.id !== data.id ||
                    placement.party.length !== (data.party?.length ?? 0) ||
                    placement.party.some((assignment, index) =>
                        assignment.id !== data.party[index].id)) return false;
            }
            return true;
        };
        if (replace(placementData)) return true;
        replace(previous);
        return false;
    }

    addEntity(entity, x = null, y = null, direction = 0) {
        if (typeof entity !== "object") {
            console.error(
                "Entity must be an object",
                { entity, x, y, direction }
            );
            return;
        }

        if (! Number.isInteger(x) || ! Number.isInteger(y)) {
            console.error(
                "Coordinates must be finite numbers",
                { x, y, entity }
            );
            return;
        }

        entity.gameMap = this;
        entity.x = x;
        entity.y = y;
        entity.direction = direction;
        this.#entities.push(entity);
        this.#perceptionRevision++;
        this.#markMinimapCoordinateForRerender(x, y);
        this.onEntityChange?.();
    }

    detachEntity(entity) {
        const index = this.#entities.indexOf(entity);
        if (index === -1) {
            return false;
        }
        this.#entities.splice(index, 1);
        this.#perceptionRevision++;
        this.#markMinimapCoordinateForRerender(entity.x, entity.y);
        this.onEntityChange?.();
        return true;
    }

    sortEntities(entities = []) {
        return entities.sort((a, b) => {
            const aIsPlayer = a.type === "player";
            const bIsPlayer = b.type === "player";

            if (aIsPlayer && ! bIsPlayer) {
                return -1;
            } else if (! aIsPlayer && bIsPlayer) {
                return 1;
            }

            const aIsTangible = typeof a.onTouch === "function";
            const bIsTangible = typeof b.onTouch === "function";

            if (aIsTangible && ! bIsTangible) {
                return -1;
            } else if (! aIsTangible && bIsTangible) {
                return 1;
            }

            const aIsEnterable = typeof a.onEnter === "function";
            const bIsEnterable = typeof b.onEnter === "function";

            if (aIsEnterable && ! bIsEnterable) {
                return -1;
            } else if (! aIsEnterable && bIsEnterable) {
                return 1;
            }

            if (a.id > b.id) {
                return -1;
            } else if (a.id < b.id) {
                return 1;
            }

            return 0;
        });
    }

    getEntitiesAt(x, y) {
        const out = this.entities.filter(e => e.x === x && e.y === y);

        if (out.length === 0) {
            return [];
        }

        return this.sortEntities(out);
    }

    /**
     * Getter for entities on the map
     *
     * This filters out "deactivated" entities by checking the isActive flag.
     * This flag is set on entities that should no longer be included within
     * the game's map and will be purged in the next cycle anyways.
     * @see clearDeactivatedEntities()
     */
    get entities() {
        return this.#entities.filter(e => e.isActive);
    }

    snapshotEntitiesForLookup(maximumEntities = 4096) {
        return this.#entities.length > maximumEntities ? null :
            this.#entities.filter(entity => entity.isActive && entity.isAlive);
    }

    filterEntities(preserveTypes = []) {
        if (! Array.isArray(preserveTypes)) {
            console.error("preserveTypes must be an array", { preserveTypes });
            return;
        }

        const removedEntities =
            this.#entities.filter(e => ! preserveTypes.includes(e.type));

        for (const entity of removedEntities) {
            this.#markMinimapCoordinateForRerender(entity.x, entity.y);
        }

        this.#entities =
            this.#entities.filter(e => preserveTypes.includes(e.type));

        if (removedEntities.length > 0) {
            this.onEntityChange?.();
        }
    }

    updateEntities() {
        const generation = this.movementGeneration ?? 0;
        const results = this.moveEntities();
        if ((this.movementGeneration ?? 0) === generation && this.canRunMovement()) {
            this.tickEntities();
        }
        return results;
    }

    canRunMovement() {
        return ! this.simulationPaused && ! this.entities.some(e => e.inCombat) &&
            this.canSimulateMovement?.() !== false;
    }

    // Input locks are deliberately absent here. Hosts arbitrate modal/battle
    // pauses separately; scripted callers never synthesize player commands.
    cancelMovement() {
        this.movementGeneration = (this.movementGeneration ?? 0) + 1;
    }

    moveEntities() {
        this.clearDeactivatedEntities();
        const results = this.#EntityMovementPlanner.runTurn(this,
            this.entities.filter(entity => entity.isAutonomous && ! entity.isRealtime));
        this.onMoveEntitiesEnd?.();
        return results;
    }

    moveScriptedEntity(entity, destination, options = {}) {
        if (! destination || ! Number.isInteger(destination.x) ||
            ! Number.isInteger(destination.y)) return [];
        return this.#EntityMovementPlanner.runTurn(this, [entity],
            { source: options.sequence ? "sequence" : "script", destination,
                opportunities: options.sequence ? 1 : undefined, isCurrent: options.isCurrent });
    }

    tickEntities() {
        const generation = this.movementGeneration ?? 0;
        for (const entity of this.entities) {
            if ((this.movementGeneration ?? 0) !== generation || ! this.canRunMovement()) break;
            if (! entity.isActive || ! entity.isAlive || entity.pendingScriptRemoval) continue;
            entity.tick?.(this);
        }
    }

    moveRealtimeEntities(eligibleEntities = this.entities, {ordered = false} = {}) {
        this.clearDeactivatedEntities();
        return this.#EntityMovementPlanner.runTurn(this,
            eligibleEntities.filter(entity => entity.isRealtime &&
                typeof entity.prepareScriptMovement === "function"), { source: "realtime", ordered });
    }

    clearDeactivatedEntities() {
        const deactivatedEntities = this.#entities.filter(e => ! e.isActive);
        for (const entity of deactivatedEntities) {
            this.#markMinimapCoordinateForRerender(entity.x, entity.y);
        }

        this.#entities = this.#entities.filter(e => e.isActive);

        if (deactivatedEntities.length > 0) {
            this.#perceptionRevision++;
            this.onEntityChange?.();
        }
    }

    /**
     * Helper function to force an onEnter() event on behalf of a given entity
     * for any other entities that are on top of it
     *
     * Used for instances where a new enterable entity is placed on the map
     * beneath other entities, eg: the pit of spikes
     *
     * @param Object entity The entity whose onEnter event should be fired
     */
    triggerOnEnterEvent(entity) {
        if (! entity.isActive) {
            console.error("Entity is inactive", { entity });
            return;
        }

        if (typeof entity.onEnter !== "function") {
            console.error("Entity has no onEnter() function", { entity });
            return;
        }

        const actorEntities = this.entities.filter(e =>
            e.x === entity.x &&
            e.y === entity.y &&
            e.id !== entity.id
        );

        for (const actorEntity of actorEntities) {
            entity.onEnter(this, actorEntity);
        }
    }

    triggerEnterEventsForActor(actorEntity) {
        const generation = this.movementGeneration ?? 0;
        const enterableEntities = this.entities.filter(entity =>
            entity.id !== actorEntity.id &&
            entity.x === actorEntity.x &&
            entity.y === actorEntity.y &&
            typeof entity.onEnter === "function"
        );

        for (const entity of enterableEntities) {
            if ((this.movementGeneration ?? 0) !== generation ||
                actorEntity.isActive === false || actorEntity.isAlive === false ||
                actorEntity._movementAttemptActive?.() === false) break;
            if (entity.isActive === false || entity.isAlive === false) continue;
            entity.onEnter(this, actorEntity);
        }
    }

    line(startX, startY, endX, endY, options = {}) {
        const {
            fourConnected = false, // If true, the line is fully traversible
            splitOrder = "auto", // "horizontal-first" | "vertical-first" | "auto"
            cellType = "wall",
        } = options;

        const dx = Math.abs(endX - startX);
        const dy = Math.abs(endY - startY);
        const sx = startX < endX ? 1 : -1;
        const sy = startY < endY ? 1 : -1;
        let err = dx - dy;

        // Decide preferred split direction if needed
        const chooseSplitOrder = () => {
            if (["horizontal-first", "vertical-first"].includes(splitOrder)) {
                return splitOrder;
            }

            // auto: prefer the dominant axis
            return dx >= dy ? "horizontal-first" : "vertical-first";
        };

        while (true) {
            this.setCell(startX, startY, cellType);

            if (startX === endX && startY === endY) {
                break;
            }

            let e2 = 2 * err;

            if (fourConnected && e2 > -dy && e2 < dx) {
                // A diagonal would occur; split into two orthogonal steps.
                const order = chooseSplitOrder();

                if (order === "horizontal-first") {
                    // Step X
                    err -= dy;
                    startX += sx;
                    this.setCell(startX, startY, cellType);
                    if (startX === endX && startY === endY) {
                        break;
                    }

                    // Step Y
                    err += dx;
                    startY += sy;
                    // next loop iteration will draw (startX,startY)
                    continue;
                } else {
                    // vertical-first
                    err += dx;
                    startY += sy;
                    this.setCell(startX, startY, cellType);
                    if (startX === endX && startY === endY) {
                        break;
                    }

                    err -= dy;
                    startX += sx;
                    continue;
                }
            }

            if (e2 > -dy) {
                err -= dy;
                startX += sx;
            }

            if (e2 < dx) {
                err += dx;
                startY += sy;
            }
        }
    }

    /**
     * @TODO Rename to rect?
     */
    fill(startX, startY, endX, endY, cellType = "wall") {
        for (let y = startY; y < endY; y++) {
            for (let x = startX; x < endX; x++) {
                if (! this.inBounds(x, y)) {
                    continue;
                }

                this.#cells[y][x] = this.generateCell(
                    cellType,
                    { x, y, isExplored: false }
                );
            }
        }
    }

    room(x, y, w, h, options = {}) {
        const {
            wallCellType = "wall",
            floorCellType = "floor",
        } = options;

        const x2 = x + w - 1;
        const y2 = y + h - 1;

        // Draw walls (outline)
        for (let cx = x; cx <= x2; cx++) {
            this.setCell(cx, y,  wallCellType);
            this.setCell(cx, y2, wallCellType);
        }
        for (let cy = y; cy <= y2; cy++) {
            this.setCell(x,  cy, wallCellType);
            this.setCell(x2, cy, wallCellType);
        }

        // Fill interior with floor
        for (let cy = y + 1; cy <= y2 - 1; cy++) {
            for (let cx = x + 1; cx <= x2 - 1; cx++) {
                this.setCell(cx, cy, floorCellType);
            }
        }

        const center = {
            x: Math.floor((x + x2) / 2),
            y: Math.floor((y + y2) / 2),
        };

        return { x, y, w, h, center };
    }


    // Fisherâ€“Yates shuffle
    shuffleInPlace(arr, rng) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = (rng() * (i + 1)) | 0;
            const tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
        }
    }

    // Create a single cell opening on a border and ensure it meets a corridor
    carveCenteredOpening(bx, by, dx, dy, floorCellType) {
        // bx,by is on the border; step one inward until we hit non-wall or go out of bounds
        const x1 = bx + dx, y1 = by + dy;
        if (! this.inBounds(bx, by)) {
            return;
        }

        this.setCell(bx, by, floorCellType);
        if (this.inBounds(x1, y1)) {
            this.setCell(map, x1, y1, floorCell);
        }
    }

    /**
     * Midpoint circle: collect unique perimeter points at integer radius r.
     * Returns an array of {x, y}.
     */
    circlePerimeterPoints(cx, cy, r) {
        const pts = new Map(); // key "x,y" -> {x,y}
        let x = r;
        let y = 0;
        let err = 1 - r;

        const put8 = (px, py) => {
            const add = (ax, ay) => {
                pts.set(`${ax},${ay}`, { x: ax, y: ay });
            };

            add(cx + px, cy + py);
            add(cx + py, cy + px);
            add(cx - py, cy + px);
            add(cx - px, cy + py);
            add(cx - px, cy - py);
            add(cx - py, cy - px);
            add(cx + py, cy - px);
            add(cx + px, cy - py);
        };

        while (x >= y) {
            put8(x, y);
            y++;
            if (err < 0) {
                err += 2 * y + 1;
            } else {
                x--;
                err += 2 * (y - x) + 1;
            }
        }

        return Array.from(pts.values());
    }

    /**
     * Draw a thin circle outline.
     * Options:
     *   - cell:        cell object to place (default CELL.WALL)
     *   - fourConnected: boolean; if true, stitches perimeter into a 4-connected loop
     *   - splitOrder:  "auto" | "horizontal-first" | "vertical-first" (used when stitching)
     */
    circleOutline(cx, cy, r, options = {}) {
        const {
            cellType = "wall",
            fourConnected = false,
            splitOrder = "auto",
        } = options;

        if (r < 0) {
            return;
        }

        const pts = this.circlePerimeterPoints(cx, cy, r)
            .filter(p => this.inBounds(p.x, p.y));

        if (!fourConnected) {
            for (const p of pts) {
                this.setCell(p.x, p.y, cellType);
            }
            return;
        }

        // To guarantee 4-connected traversal, sort by angle and connect neighbors.
        const ordered = pts
            .map(p => ({ ...p, angle: Math.atan2(p.y - cy, p.x - cx) }))
            .sort((a, b) => a.angle - b.angle);

        for (let i = 0; i < ordered.length; i++) {
            const a = ordered[i];
            const b = ordered[(i + 1) % ordered.length];
            // Stitch between successive perimeter points using 4-connected lines.
            this.line(a.x, a.y, b.x, b.y, {
                fourConnected: true,
                splitOrder,
                cellType,
            });
        }
    }

    /**
     * Fill a solid disk of radius r.
     * Always 4-connected as a region (walkable if cell.isWall === false).
     */
    fillCircle(cx, cy, r, options = {}) {
        const { cellType = "wall" } = options;
        if (r < 0) {
            return;
        }

        const r2 = r * r;
        for (let y = cy - r; y <= cy + r; y++) {
            for (let x = cx - r; x <= cx + r; x++) {
                if (! this.inBounds(x, y)) {
                    continue;
                }

                const dx = x - cx, dy = y - cy;
                if (dx * dx + dy * dy <= r2) {
                    this.setCell(x, y, cellType);
                }
            }
        }
    }

    // --- Metric helpers ------------------------------------------------------
    metricDistance(dx, dy, metric) {
        switch (metric) {
            case "manhattan":
                // L1
                return Math.abs(dx) + Math.abs(dy);
            case "chebyshev":
                // Lâˆž
                return Math.max(Math.abs(dx), Math.abs(dy));
            default:
                // L2 (euclidean)
                return Math.hypot(dx, dy);
        }
    }

    manhattan(x1, y1, x2, y2) {
        return Math.abs(x1 - x2) + Math.abs(y1 - y2);
    }

    coordinatedManhattan(start, end) {
        return Math.abs(start.x - end.x) + Math.abs(start.y - end.y);
    }

    perimeterPointsMetric(cx, cy, r, metric = "euclidean") {
        if (r < 0) {
            return [];
        }

        const pts = new Map();
        const put = (x, y) => pts.set(`${x},${y}`, { x, y });

        if (metric === "euclidean") {
            // Use midpoint circle for crisp round outlines
            let x = r, y = 0, err = 1 - r;
            const put8 = (px, py) => {
                put(cx + px, cy + py);
                put(cx + py, cy + px);
                put(cx - py, cy + px);
                put(cx - px, cy + py);
                put(cx - px, cy - py);
                put(cx - py, cy - px);
                put(cx + py, cy - px);
                put(cx + px, cy - py);
            };
            while (x >= y) {
                put8(x, y);
                y++;
                if (err < 0) {
                    err += 2 * y + 1;
                } else {
                    x--;
                    err += 2 * (y - x) + 1;
                }
            }
        } else if (metric === "manhattan") {
            // Diamond perimeter: |dx| + |dy| == r
            for (let t = -r; t <= r; t++) {
                const k = r - Math.abs(t);
                put(cx + t, cy + k);
                put(cx + t, cy - k);
            }
            for (let t = -r + 1; t <= r - 1; t++) {
                const k = r - Math.abs(t);
                put(cx + k, cy + t);
                put(cx - k, cy + t);
            }
        } else {
            // Chebyshev square perimeter: max(|dx|,|dy|) == r
            for (let x = cx - r; x <= cx + r; x++) {
                put(x, cy - r);
                put(x, cy + r);
            }
            for (let y = cy - r + 1; y <= cy + r - 1; y++) {
                put(cx - r, y);
                put(cx + r, y);
            }
        }

        return Array.from(pts.values());
    }

    // --- Filled / ring rasterizers for any metric -------------------------------
    fillCircleMetric(cx, cy, r, { cellType = "wall", metric = "euclidean" } = {}) {
        if (r < 0) {
            return;
        }

        const rBox = r; // bounding square half-size
        for (let y = cy - rBox; y <= cy + rBox; y++) {
            for (let x = cx - rBox; x <= cx + rBox; x++) {
                if (! this.inBounds(x, y)) {
                    continue;
                }

                const d = metricDistance(x - cx, y - cy, metric);
                if (d <= r + 1e-9) {
                    this.setCell(x, y, cell);
                }
            }
        }
    }

    ringMetric(cx, cy, r, thickness = 1, {
        cellType = "wall",
        metric = "euclidean",
        mode = "centered",
    } = {}) {
        if (r < 0 || thickness < 1) {
            return;
        }

        let rIn, rOut;
        if (mode === "outer") {
            rIn = Math.max(0, r);
            rOut = r + thickness - 1;
        } else if (mode === "inner") {
            rIn = Math.max(0, r - thickness + 1);
            rOut = Math.max(r, rIn);
        } else {
            const half = (thickness - 1) / 2;
            rIn = Math.max(0, Math.floor(r - half));
            rOut = Math.floor(r + Math.ceil(half));
        }

        const rBox = rOut;
        for (let y = cy - rBox; y <= cy + rBox; y++) {
            for (let x = cx - rBox; x <= cx + rBox; x++) {
                if (! this.inBounds(x, y)) {
                    continue;
                }

                const d = this.metricDistance(x - cx, y - cy, metric);
                if (d >= rIn - 1e-9 && d <= rOut + 1e-9) {
                    this.setCell(x, y, cellType);
                }
            }
        }
    }

    // --- Thin outline with optional 4-connected stitching --------------------
    circleOutlineMetric(cx, cy, r, {
        cellType = "wall",
        metric = "euclidean",
        fourConnected = false,
        splitOrder = "auto",
    } = {}) {
        const pts = this.perimeterPointsMetric(cx, cy, r, metric)
            .filter(p => this.inBounds(p.x, p.y));

        if (!fourConnected) {
            for (const p of pts) {
                this.setCell(p.x, p.y, cellType);
            }

            return;
        }

        // Stitch successive perimeter points (sorted by angle) with 4-connected lines
        const ordered = pts
            .map(p => ({ ...p, angle: Math.atan2(p.y - cy, p.x - cx) }))
            .sort((a, b) => a.angle - b.angle);

        for (let i = 0; i < ordered.length; i++) {
            const a = ordered[i];
            const b = ordered[(i + 1) % ordered.length];
            this.line(a.x, a.y, b.x, b.y, {
                fourConnected: true,
                splitOrder,
                cellType,
            });
        }
    }

    // --- Unified convenience wrapper ---
    circle(cx, cy, r, options = {}) {
        const {
            filled = false,
            traversable = false,
            thickness = 1,
            splitOrder = "auto",
            cellType = "wall",
            mode = "centered",
            metric = "euclidean", // "euclidean" | "manhattan" | "chebyshev"
        } = options;

        if (filled) {
            this.fillCircleMetric(cx, cy, r, { cellType, metric });
            return;
        }

        if (thickness > 1) {
            this.ringMetric(cx, cy, r, thickness, { cellType, metric, mode });
            return;
        }

        this.circleOutlineMetric(cx, cy, r, {
            cellType,
            metric,
            fourConnected: traversable,
            splitOrder,
        });
    }

    // Retained as a compatibility entry point; the canvas owns its own setup.
    initializeMinimap() {
        this.#minimapRenderer?.invalidateAll();
    }

    #getRerenderCoordinates(forceFullRefresh = false) {
        if (forceFullRefresh) {
            const coordinates = [];

            for (let y = 0; y < this.height; y++) {
                for (let x = 0; x < this.width; x++) {
                    coordinates.push({ x, y });
                }
            }

            return coordinates;
        }

        return [...this.#minimapRerenderCoordinates].map(key => {
            const [x, y] = key.split("_").map(Number);
            return { x, y };
        });
    }

    // Updates the cells on the minimap
    refreshMinimap(forceFullRefresh = false) {
        if (! this.#minimapRenderer) {
            return;
        }
        const hasChanges = this.#minimapRerenderCoordinates.size > 0;
        this.#minimapRerenderCoordinates.clear();
        this.#minimapRenderer.render(forceFullRefresh || hasChanges);
    }

    isExplored(x, y) {
        return this.#cells?.[y]?.[x].isExplored ?? false;
    }

    isCurrentlyVisible(x, y) {
        return this.#cells?.[y]?.[x].currentlyVisible ?? false;
    }

    // Reveals a spot on the map, regardless of walls
    revealSpot(spotX, spotY, radius = 0) {
        for (let y = spotY - radius; y <= spotY + radius; y++) {
            for (let x = spotX - radius; x <= spotX + radius; x++) {
                if (typeof this.#cells[y]?.[x] !== "undefined") {
                    this.#cells[y][x].isExplored = true;
                    this.#markMinimapCoordinateForRerender(x, y);
                }
            }
        }
    }

    // Hides the entire map
    conceal() {
        this.#changeCellVisibility(false);
    }

    // Reveals the entire map
    reveal() {
        this.#changeCellVisibility(true);
    }

    #changeCellVisibility(isExplored) {
        for (let y = 0; y < this.#cells.length; y++) {
            for (let x = 0; x < this.#cells[y].length; x++) {
                this.#cells[y][x].isExplored = isExplored;
                this.#cells[y][x].currentlyVisible = false;
                this.#markMinimapCoordinateForRerender(x, y);
            }
        }
    }

    #setCurrentlyVisible(x, y, currentlyVisible) {
        const cell = this.#cells?.[y]?.[x];
        if (! cell) {
            return;
        }

        const explored = cell.isExplored || currentlyVisible;
        if (
            cell.currentlyVisible === currentlyVisible &&
            cell.isExplored === explored
        ) {
            return;
        }

        cell.currentlyVisible = currentlyVisible;
        cell.isExplored = explored;
        this.#markMinimapCoordinateForRerender(x, y);
    }

    #applyCurrentVisibility(visible) {
        for (let y = 0; y < this.#cells.length; y++) {
            for (let x = 0; x < this.#cells[y].length; x++) {
                const currentlyVisible = visible.has(y * this.width + x);
                this.#setCurrentlyVisible(x, y, currentlyVisible);
            }
        }
    }

    hasClearLightPath(sourceX, sourceY, targetCellX, targetCellY) {
        const endX = targetCellX + 0.5;
        const endY = targetCellY + 0.5;
        let cellX = Math.floor(sourceX);
        let cellY = Math.floor(sourceY);

        if (cellX === targetCellX && cellY === targetCellY) {
            return true;
        }

        const deltaX = endX - sourceX;
        const deltaY = endY - sourceY;
        const stepX = Math.sign(deltaX);
        const stepY = Math.sign(deltaY);
        const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / deltaX);
        const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / deltaY);
        const nextBoundaryX = stepX > 0 ? cellX + 1 : cellX;
        const nextBoundaryY = stepY > 0 ? cellY + 1 : cellY;

        let tMaxX = stepX === 0
            ? Infinity
            : (nextBoundaryX - sourceX) / deltaX;
        let tMaxY = stepY === 0
            ? Infinity
            : (nextBoundaryY - sourceY) / deltaY;
        const maximumSteps = this.width + this.height + 4;

        for (let step = 0; step < maximumSteps; step++) {
            if (tMaxX < tMaxY) {
                cellX += stepX;
                tMaxX += tDeltaX;
            } else if (tMaxY < tMaxX) {
                cellY += stepY;
                tMaxY += tDeltaY;
            } else {
                const sideXBlocked =
                    this.getCell(cellX + stepX, cellY).isWall;
                const sideYBlocked =
                    this.getCell(cellX, cellY + stepY).isWall;

                if (sideXBlocked || sideYBlocked) {
                    return false;
                }

                cellX += stepX;
                cellY += stepY;
                tMaxX += tDeltaX;
                tMaxY += tDeltaY;
            }

            // A wall target receives light on the first surface reached.
            if (cellX === targetCellX && cellY === targetCellY) {
                return true;
            }

            if (this.getCell(cellX, cellY).isWall) {
                return false;
            }
        }

        return false;
    }

    getDynamicLightContributionsAt(cellX, cellY, timeMs = 0) {
        const contributions = [];
        const targetX = cellX + 0.5;
        const targetY = cellY + 0.5;

        for (const entity of this.#entities) {
            if (! entity.isActive) {
                continue;
            }
            const sourceX = entity.x + 0.5;
            const sourceY = entity.y + 0.5;

            for (const dynamic of entity.environmentDynamics ?? []) {
                const light = dynamic?.light;
                if (! light) {
                    continue;
                }

                const radius = Math.max(0, Number(light.radius ?? 1));
                const differenceX = targetX - sourceX;
                const differenceY = targetY - sourceY;
                const distance = Math.hypot(differenceX, differenceY);
                if (radius === 0 || distance >= radius) {
                    continue;
                }

                if (! this.hasClearLightPath(
                    sourceX,
                    sourceY,
                    cellX,
                    cellY
                )) {
                    continue;
                }

                const localAmount = TardQuestEnvironmentPerception
                    .radialAmount(light, distance, timeMs);
                const colorStrength = TardQuestEnvironmentPerception
                    .colorStrength(light);
                const intensity = Math.max(0, Math.min(
                    1,
                    localAmount *
                        Number(light.intensity ?? 1) *
                        colorStrength
                ));

                if (intensity > 0) {
                    contributions.push({
                        intensity,
                        visibilityRange: Math.max(
                            0,
                            Number(
                                light.visibilityDistance ??
                                GameMap.illuminatedSightRange
                            )
                        ),
                    });
                }
            }
        }

        return contributions;
    }

    getLightLevelAt(cellX, cellY, timeMs = 0) {
        if (! this.inBounds(cellX, cellY)) {
            return 0;
        }
        const cell = this.getCell(cellX, cellY);
        const ambient = TardQuestEnvironmentPerception.clamp(Math.max(
            cell.ambientLight?.r ?? 1,
            cell.ambientLight?.g ?? 1,
            cell.ambientLight?.b ?? 1
        ));
        return TardQuestEnvironmentPerception.combine([
            ambient,
            ...this.getDynamicLightContributionsAt(
                cellX, cellY, timeMs
            ).map(contribution => contribution.intensity),
        ]);
    }

    getFogDensityAt(cellX, cellY, timeMs = 0) {
        if (! this.inBounds(cellX, cellY)) {
            return 0;
        }
        const targetX = cellX + 0.5;
        const targetY = cellY + 0.5;
        let density = Math.max(0, Number(
            this.getCell(cellX, cellY).fogDensity ?? 0
        ));
        for (const entity of this.#entities) {
            if (! entity.isActive) {
                continue;
            }
            for (const dynamic of entity.environmentDynamics ?? []) {
                const fog = dynamic?.fog;
                if (! fog) {
                    continue;
                }
                const distance = Math.hypot(
                    targetX - (entity.x + 0.5),
                    targetY - (entity.y + 0.5)
                );
                density += Math.max(0, Number(fog.density ?? 0)) *
                    TardQuestEnvironmentPerception.radialAmount(
                        fog, distance, timeMs
                    );
            }
        }
        return Math.max(0, density);
    }

    getFogObscuranceAt(cellX, cellY, timeMs = 0, distance = 1) {
        const density = this.getFogDensityAt(cellX, cellY, timeMs);
        return TardQuestEnvironmentPerception.clamp(
            1 - Math.exp(-density * Math.max(1, Number(distance) || 1))
        );
    }

    getFogObscuranceAlongRay(
        observerX,
        observerY,
        targetX,
        targetY,
        timeMs = 0
    ) {
        if (! this.inBounds(observerX, observerY) ||
            ! this.inBounds(targetX, targetY)) {
            return 0;
        }
        const transmittance = TardQuestEnvironmentPerception
            .integrateGridTransmittance(
                observerX + 0.5,
                observerY + 0.5,
                targetX + 0.5,
                targetY + 0.5,
                (cellX, cellY) => this.getFogDensityAt(
                    cellX, cellY, timeMs
                )
            );
        return TardQuestEnvironmentPerception.clamp(1 - transmittance);
    }

    getSightVisibilityAt(
        observerX,
        observerY,
        targetX,
        targetY,
        sightRange,
        sightSensitivity = 1,
        timeMs = 0,
        options = {}
    ) {
        if (! this.inBounds(targetX, targetY) || sightRange <= 0) {
            return 0;
        }

        const distance = Math.hypot(targetX - observerX, targetY - observerY);
        const unassistedVisibility = GameMap.getUnassistedSightVisibility(
            distance,
            sightRange,
            sightSensitivity
        );
        const cell = this.getCell(targetX, targetY);
        const ambientLightIntensity = Math.max(
            cell.ambientLight?.r ?? 1,
            cell.ambientLight?.g ?? 1,
            cell.ambientLight?.b ?? 1
        );
        let lightVisibility = GameMap.getIlluminatedSightVisibility(
            distance,
            sightRange,
            ambientLightIntensity
        );

        const dynamicLights = options.skipDynamicLight
            ? [] : this.getDynamicLightContributionsAt(
                targetX, targetY, timeMs
            );
        for (const light of dynamicLights) {
            const contribution = GameMap.getIlluminatedSightVisibility(
                distance,
                sightRange,
                light.intensity,
                light.visibilityRange
            );

            lightVisibility =
                1 - (1 - lightVisibility) * (1 - contribution);
        }

        return Math.max(unassistedVisibility, lightVisibility);
    }

    getMinimapSightVisibilityAt(
        observerX,
        observerY,
        targetX,
        targetY,
        sightRange,
        sightSensitivity = 1,
        timeMs = 0,
        options = {}
    ) {
        const sightVisibility = this.getSightVisibilityAt(
            observerX,
            observerY,
            targetX,
            targetY,
            sightRange,
            sightSensitivity,
            timeMs,
            options
        );
        if (sightVisibility <= 0) {
            return 0;
        }
        if (options.skipFog) {
            return sightVisibility;
        }
        const fogObscurance = this.getFogObscuranceAlongRay(
            observerX,
            observerY,
            targetX,
            targetY,
            timeMs
        );
        return sightVisibility * (1 - fogObscurance);
    }

    getSightVisibilityRange(sightRange) {
        if (! Number.isFinite(sightRange) || sightRange <= 0) {
            return 0;
        }

        let visibilityRange = Math.max(
            sightRange,
            GameMap.illuminatedSightRange
        );

        for (const entity of this.entities) {
            for (const dynamic of entity.environmentDynamics ?? []) {
                if (! dynamic?.light) {
                    continue;
                }

                const dynamicRange = Number(
                    dynamic.light.visibilityDistance ??
                    GameMap.illuminatedSightRange
                );
                if (Number.isFinite(dynamicRange)) {
                    visibilityRange = Math.max(
                        visibilityRange,
                        dynamicRange
                    );
                }
            }
        }

        return visibilityRange;
    }

    observeCell(observer, x, y, options = {}) {
        return TardQuestSightPerception.observeCell(
            this, observer, x, y, options
        );
    }

    observeEntity(observer, target, options = {}) {
        return TardQuestSightPerception.observeEntity(
            this, observer, target, options
        );
    }

    #isVisionStepBlockedByCorner(previousX, previousY, nextX, nextY) {
        const deltaX = nextX - previousX;
        const deltaY = nextY - previousY;

        return (
            deltaX !== 0 &&
            deltaY !== 0 &&
            this.getCell(previousX + deltaX, previousY).isWall &&
            this.getCell(previousX, previousY + deltaY).isWall
        );
    }

    #hasClearSightPath(
        sourceCellX,
        sourceCellY,
        targetCellX,
        targetCellY,
        canTraverseCell = null
    ) {
        if (
            sourceCellX === targetCellX &&
            sourceCellY === targetCellY
        ) {
            return true;
        }

        const sourceX = sourceCellX + 0.5;
        const sourceY = sourceCellY + 0.5;
        const targetCell = this.getCell(targetCellX, targetCellY);
        const edgeInset = 1e-6;
        const targetPoints = [{
            x: targetCellX + 0.5,
            y: targetCellY + 0.5,
        }];

        if (targetCell.isWall) {
            // A long wall is visible at its near face even when its center is
            // hidden behind a nearer section of that same wall. Test the
            // observer-facing surfaces so continuous walls stay continuous.
            if (sourceX < targetCellX) {
                targetPoints.push({
                    x: targetCellX + edgeInset,
                    y: targetCellY + 0.5,
                });
            } else if (sourceX > targetCellX + 1) {
                targetPoints.push({
                    x: targetCellX + 1 - edgeInset,
                    y: targetCellY + 0.5,
                });
            }

            if (sourceY < targetCellY) {
                targetPoints.push({
                    x: targetCellX + 0.5,
                    y: targetCellY + edgeInset,
                });
            } else if (sourceY > targetCellY + 1) {
                targetPoints.push({
                    x: targetCellX + 0.5,
                    y: targetCellY + 1 - edgeInset,
                });
            }
        }

        return targetPoints.some(targetPoint => {
            const deltaX = targetPoint.x - sourceX;
            const deltaY = targetPoint.y - sourceY;
            const stepX = Math.sign(deltaX);
            const stepY = Math.sign(deltaY);
            const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / deltaX);
            const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / deltaY);
            let cellX = sourceCellX;
            let cellY = sourceCellY;
            let tMaxX = stepX === 0
                ? Infinity
                : 0.5 / Math.abs(deltaX);
            let tMaxY = stepY === 0
                ? Infinity
                : 0.5 / Math.abs(deltaY);
            const maximumSteps = this.width + this.height + 4;

            for (let step = 0; step < maximumSteps; step++) {
                if (tMaxX < tMaxY) {
                    cellX += stepX;
                    tMaxX += tDeltaX;
                } else if (tMaxY < tMaxX) {
                    cellY += stepY;
                    tMaxY += tDeltaY;
                } else {
                    // A sight line can pass one wall corner, but two touching
                    // corners form the same solid seam as in the viewport.
                    if (
                        this.getCell(cellX + stepX, cellY).isWall &&
                        this.getCell(cellX, cellY + stepY).isWall
                    ) {
                        return false;
                    }

                    cellX += stepX;
                    cellY += stepY;
                    tMaxX += tDeltaX;
                    tMaxY += tDeltaY;
                }

                // A wall's face is visible, but it hides cells behind it.
                if (cellX === targetCellX && cellY === targetCellY) {
                    return true;
                }

                if (this.getCell(cellX, cellY).isWall) {
                    return false;
                }

                if (canTraverseCell && ! canTraverseCell(cellX, cellY)) {
                    return false;
                }
            }

            return false;
        });
    }

    hasClearSightPath(sourceCellX, sourceCellY, targetCellX, targetCellY) {
        return this.#hasClearSightPath(
            sourceCellX,
            sourceCellY,
            targetCellX,
            targetCellY
        );
    }

    hasContinuousMinimapSightPath(
        sourceCellX,
        sourceCellY,
        targetCellX,
        targetCellY,
        isVisible
    ) {
        return this.#hasClearSightPath(
            sourceCellX,
            sourceCellY,
            targetCellX,
            targetCellY,
            isVisible
        );
    }

    // Reveals the field of view around a point
    // Does not reveal anything obscured by solid surfaces
    revealFieldOfView(
        x,
        y,
        sightRange,
        sightSensitivity = 1,
        timeMs = 0
    ) {
        const visible = new Set();
        if (! this.inBounds(x, y)) {
            this.#staticMinimapVisibility = null;
            this.#applyCurrentVisibility(visible);
            return;
        }

        // The observer always knows their own position.
        visible.add(y * this.width + x);

        const visibilityRange = this.getSightVisibilityRange(sightRange);
        if (visibilityRange === 0) {
            this.#staticMinimapVisibility = null;
            this.#applyCurrentVisibility(visible);
            return;
        }

        const searchRadius = Math.ceil(visibilityRange);
        const minimumX = Math.max(0, x - searchRadius);
        const maximumX = Math.min(this.width - 1, x + searchRadius);
        const minimumY = Math.max(0, y - searchRadius);
        const maximumY = Math.min(this.height - 1, y + searchRadius);

        // Moving entities do not affect terrain visibility unless they emit
        // light or fog. Inspect actual cell values so even direct terrain
        // edits, rather than only revisioned edits, invalidate the cache.
        const hasDynamicEnvironment = this.#entities.some(entity =>
            entity.isActive && (entity.environmentDynamics ?? []).some(
                dynamic => dynamic?.light || dynamic?.fog
            )
        );
        let signature = null;
        let hasFog = hasDynamicEnvironment;
        if (! hasDynamicEnvironment) {
            const values = [x, y, sightRange, sightSensitivity,
                this.width, this.height, this.#revision,
                GameMap.visibilityThreshold];
            for (let ty = minimumY; ty <= maximumY; ty++) {
                for (let tx = minimumX; tx <= maximumX; tx++) {
                    const cell = this.getCell(tx, ty);
                    const fog = Number(cell.fogDensity ?? 0);
                    hasFog ||= fog > 0;
                    values.push(cell.isWall, cell.ambientLight?.r ?? 1,
                        cell.ambientLight?.g ?? 1, cell.ambientLight?.b ?? 1,
                        fog);
                }
            }
            signature = JSON.stringify(values);
            const cached = this.#staticMinimapVisibility;
            if (cached?.signature === signature &&
                cached.sample === this.getMinimapSightVisibilityAt) {
                this.#applyCurrentVisibility(cached.visible);
                return;
            }
        }
        const options = {
            skipDynamicLight: ! hasDynamicEnvironment,
            skipFog: ! hasFog,
        };
        const visibilityByCoordinate = new Map();
        const getVisibility = (targetX, targetY) => {
            const key = `${targetX},${targetY}`;
            if (! visibilityByCoordinate.has(key)) {
                visibilityByCoordinate.set(key,
                    this.getMinimapSightVisibilityAt(
                        x,
                        y,
                        targetX,
                        targetY,
                        sightRange,
                        sightSensitivity,
                        timeMs,
                        options
                    ));
            }
            return visibilityByCoordinate.get(key);
        };
        const isVisible = (targetX, targetY) =>
            getVisibility(targetX, targetY) >= GameMap.visibilityThreshold;

        for (let ty = minimumY; ty <= maximumY; ty++) {
            for (let tx = minimumX; tx <= maximumX; tx++) {
                if (tx === x && ty === y) {
                    continue;
                }

                if (! isVisible(tx, ty)) {
                    continue;
                }

                if (this.hasContinuousMinimapSightPath(
                    x,
                    y,
                    tx,
                    ty,
                    isVisible
                )) {
                    visible.add(ty * this.width + tx);
                }
            }
        }

        this.#staticMinimapVisibility = signature === null ? null : {
            signature,
            sample: this.getMinimapSightVisibilityAt,
            visible,
        };
        this.#applyCurrentVisibility(visible);
    }

    #seeFrom(
        x,
        y,
        direction,
        visionDistance,
        fieldOfView,
        returnEntities,
        sightSensitivity
    ) {
        const defaultFieldOfView = 90;
        const seen = [];
        const mappedEntities = returnEntities
            ? Object.entries(this.entities).map(e => {
                const o = e[1];
                // @TODO It should not be necessary to set IDs here
                return { id: o.id || e[0], x: o.x, y: o.y, type: o.type };
            })
            : [];

        const isValidFov =
            typeof fieldOfView === "number" &&
            fieldOfView > 0 &&
            fieldOfView <= 360;

        const fov = isValidFov ? fieldOfView : defaultFieldOfView;
        const halfFov = fov / 2;

        // The direction is an integer from 0-3 starting north, moving clockwise
        // 0 => N, 1 => E, 2 => S, W => 3
        const startingDirection = -90 + (90 * (direction % 4));
        const angleStart = startingDirection - halfFov;
        const angleEnd = startingDirection + halfFov;
        const lightingIsEnabled = Number.isFinite(sightSensitivity);
        const maximumDistance = lightingIsEnabled
            ? this.getSightVisibilityRange(visionDistance)
            : visionDistance;

        if (visionDistance <= 0) {
            return seen;
        }

        for (let angle = angleStart; angle <= angleEnd; angle++) {
            const rad = angle * Math.PI / 180;
            let previousX = x;
            let previousY = y;

            for (let d = 1; d <= maximumDistance; d++) {
                const tx = Math.round(x + Math.cos(rad) * d);
                const ty = Math.round(y + Math.sin(rad) * d);
                if (tx === previousX && ty === previousY) {
                    continue;
                }

                // Prevent rays from moving between touching corners
                if (this.#isVisionStepBlockedByCorner(
                    previousX,
                    previousY,
                    tx,
                    ty
                )) {
                    break;
                }

                const visibility = lightingIsEnabled
                    ? this.getSightVisibilityAt(
                        x,
                        y,
                        tx,
                        ty,
                        visionDistance,
                        sightSensitivity
                    )
                    : 1;
                const targetIsVisible =
                    visibility >= GameMap.visibilityThreshold;

                if (! returnEntities && targetIsVisible) {
                    if (! seen.find(e => e.x === tx && e.y === ty)) {
                        seen.push({ x: tx, y: ty });
                    }
                } else if (returnEntities && targetIsVisible) {
                    if (seen.find(e => e.x === tx && e.y === ty)) {
                        continue;
                    }

                    const seenEntities =
                        mappedEntities.filter(e => e.x === tx && e.y === ty);

                    if (seenEntities.length > 0) {
                        seen.push(...seenEntities);
                    }
                }

                if (this.getCell(tx, ty).isWall) {
                    break;
                }

                previousX = tx;
                previousY = ty;
            }
        }

        return seen;
    }

    seeFrom(
        x,
        y,
        direction,
        visionDistance,
        fieldOfView,
        sightSensitivity
    ) {
        return this
            .#seeFrom(
                x,
                y,
                direction,
                visionDistance,
                fieldOfView,
                false,
                sightSensitivity
            );
    }

    seeEntitiesFrom(
        x,
        y,
        direction,
        visionDistance,
        fieldOfView,
        sightSensitivity
    ) {
        if (Number.isFinite(sightSensitivity)) {
            const observer = {
                x,
                y,
                direction,
                sightRange: visionDistance,
                fieldOfView,
                sightSensitivity,
            };
            return this.entities.filter(entity =>
                (entity.x !== x || entity.y !== y) &&
                this.observeEntity(observer, entity).visible
            ).map((entity, index) => ({
                id: entity.id || String(index),
                x: entity.x,
                y: entity.y,
                type: entity.type,
            }));
        }
        return this
            .#seeFrom(
                x,
                y,
                direction,
                visionDistance,
                fieldOfView,
                true,
                sightSensitivity
            );
    }

    /**
     * @TODO Make sure this can handle ignoring entities
     * @TODO Also consolidate this with findPathCoordinated() which should be
     *       used instead
     *
     * Find a path with the A* pathfinding algorithm
     * - this.#cells[y][x].isWall === true  -> wall (blocked)
     * - this.#cells[y][x].isWall === false -> floor (walkable)
     *
     * Returns: Array<[x, y]> path from start to goal (inclusive),
     *          or null if unreachable.
     *
     * Movement: 4-directional (no diagonals)
     * Heuristic: Manhattan distance (admissible for 4-directional movement)
     *
     * @param start An array of the starting coordinates ([x, y])
     * @param goal An array of the target coordinates ([x, y])
     * @param blockedCoordinates Pairs of X, Y coordinates that are inaccessible
     * @return array|null Array of [x, y] steps, or null if path is impossible
     */
    findAdjacentDestination(entity, target) {
        const blocked = this.entities.filter(other => other !== entity && other.isActive && other.isAlive &&
            other.blocksMovement !== false && (other.type === "player" || other.scriptedMovementOwner || other.isAutonomous || other.isRealtime || typeof other.onTouch === "function") &&
            (!entity.knowledge || this.observeEntity(entity, other).classification === "clear"))
            .map(other => ({x: other.x, y: other.y}));
        return [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([x, y]) => ({x: target.x + x, y: target.y + y}))
            .filter(cell => this.inBounds(cell.x, cell.y) &&
                (entity.knowledge ? entity.knowledge.passable(cell.x, cell.y) : !this.getCell(cell.x, cell.y).isWall))
            .map(cell => ({cell, path: this.findBelievedPath(entity, [entity.x, entity.y], [cell.x, cell.y], blocked)}))
            .filter(candidate => candidate.path !== null)
            .sort((a, b) => a.path.length - b.path.length)[0]?.cell ?? null;
    }

    findBelievedPath(entity, start, goal, blockedCoordinates = []) {
        return this.findPath(start, goal, blockedCoordinates, entity.knowledge ?? null);
    }

    /** Read-only, bounded single-source distances for entity selection. Each
     * cardinal step costs one, as in findPath. No route or observation is stored.
     * A blocking target is approached through its nearest reachable neighbor.
     */
    findEntityTravelDistances(observer, candidates, {
        absolute = false, maximumVisitedCells = 65536, maximumEntities = 4096,
        perceptionOptions = {}, charge = () => {},
    } = {}) {
        const distances = new Map();
        const knowledge = absolute ? null : observer?.knowledge;
        if (!this.inBounds(observer?.x, observer?.y) || !absolute && !knowledge) return { distances, exhausted: false };
        if (this.#entities.length > maximumEntities || candidates.length > maximumEntities) return { distances, exhausted: true };
        const blocking = entity => entity !== observer && entity.isActive && entity.isAlive && entity.blocksMovement !== false &&
            (observer.isRealtime || entity.type === "player" || entity.scriptedMovementOwner || entity.isAutonomous ||
                entity.isRealtime || typeof entity.onTouch === "function");
        const index = (x, y) => y * this.width + x;
        const blocked = new Set();
        for (const entity of this.#entities) {
            charge(1);
            if (!blocking(entity) || !this.inBounds(entity.x, entity.y)) continue;
            if (!absolute) {
                charge(1 + Math.max(Math.abs(observer.x - entity.x), Math.abs(observer.y - entity.y)));
                if (this.observeEntity(observer, entity, perceptionOptions).classification !== "clear") continue;
            }
            blocked.add(index(entity.x, entity.y));
        }
        const passable = (x, y) => this.inBounds(x, y) && !blocked.has(index(x, y)) &&
            (knowledge ? knowledge.passable(x, y) : !this.#cells[y][x].isWall);
        const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        const goals = new Map();
        let remaining = 0;
        for (const target of candidates) {
            charge(1);
            if (target.x === observer.x && target.y === observer.y) { distances.set(target, 0); continue; }
            const cells = blocking(target)
                ? directions.map(([dx, dy]) => [target.x + dx, target.y + dy]) : [[target.x, target.y]];
            let eligible = false;
            for (const [x, y] of cells) {
                if (!passable(x, y) && (x !== observer.x || y !== observer.y)) continue;
                const key = index(x, y);
                if (!goals.has(key)) goals.set(key, []);
                goals.get(key).push(target);
                eligible = true;
            }
            if (eligible) ++remaining;
        }
        if (!remaining) return { distances, exhausted: false };
        // As in findPath, a stationary goal is valid even when its origin is
        // obstructed. Longer paths require a passable origin.
        const start = index(observer.x, observer.y);
        for (const target of goals.get(start) ?? []) {
            if (!distances.has(target)) { distances.set(target, 0); --remaining; }
        }
        if (!remaining || !passable(observer.x, observer.y)) return { distances, exhausted: false };
        const visited = new Map([[start, 0]]), queue = [start];
        for (let head = 0; head < queue.length && remaining; ++head) {
            charge(1);
            const current = queue[head], x = current % this.width, y = Math.floor(current / this.width);
            const nextDistance = visited.get(current) + 1;
            for (const [dx, dy] of directions) {
                const nx = x + dx, ny = y + dy, key = index(nx, ny);
                if (!passable(nx, ny) || visited.has(key)) continue;
                if (visited.size >= maximumVisitedCells) return { distances: new Map(), exhausted: true };
                visited.set(key, nextDistance);
                queue.push(key);
                for (const target of goals.get(key) ?? []) {
                    if (!distances.has(target)) { distances.set(target, nextDistance); --remaining; }
                }
            }
        }
        return { distances, exhausted: false };
    }

    findPath(start, goal, blockedCoordinates = [], knowledgeView = null) {
        const blocked = new Set(blockedCoordinates.map(cell => `${cell.x},${cell.y}`));
        const passable = (x, y) => !blocked.has(`${x},${y}`) &&
            (knowledgeView ? knowledgeView.passable(x, y) : !this.#cells[y][x].isWall);
        const width = this.#cells[0]?.length ?? 0;
        const height = this.#cells.length;

        if (width === 0 || height === 0) {
            console.error("The map is empty", { width, height });
            return null;
        }

        const [sx, sy] = start;
        const [gx, gy] = goal;
        if (
            ! this.inBounds(sx, sy, width, height) ||
            ! this.inBounds(gx, gy, width, height)
        ) {
            console.error(
                "Coordinates are not in bounds",
                { start, goal, mapDimensions: [width, height] }
            );
            return null;
        }

        if (sx === gx && sy === gy) {
            console.info("Target acquired", {sx, sy});
            return [[sx, sy]];
        }

        // Exit early if the start or end is a wall
        const isObstructed =
            !passable(sx, sy) || !passable(gx, gy);

        if (isObstructed) {
            console.info(
                "Hit an obstruction",
                {
                    start: `(${sx}, ${sy})`,
                    goal: `(${gx}, ${gy})`,
                }
            );
            return null;
        }

        // Index helper
        function idx(x, y) {
            return y * width + x;
        }

        // Scores & bookkeeping
        const total = width * height;
        const gScore = new Float32Array(total);
        const fScore = new Float32Array(total);
        const openSetFlag = new Uint8Array(total);   // 0/1 flags if a node is currently in the heap
        const closedSet = new Uint8Array(total);     // 0/1 visited (finalized)
        const cameFrom = new Int32Array(total);      // stores predecessor index or -1
        cameFrom.fill(-1);
        gScore.fill(Infinity);
        fScore.fill(Infinity);

        const sIndex = idx(sx, sy);
        const gIndex = idx(gx, gy);
        gScore[sIndex] = 0;
        fScore[sIndex] = this.manhattan(sx, sy, gx, gy);

        // Min-heap priority queue by fScore
        const heap = new MinHeap((a, b) => fScore[a] - fScore[b]);
        heap.push(sIndex);
        openSetFlag[sIndex] = 1;

        // 4-directional neighbors
        const dirs = [
            [ 1,  0],
            [-1,  0],
            [ 0,  1],
            [ 0, -1],
        ];

        while (heap.size() > 0) {
            const current = heap.pop();
            openSetFlag[current] = 0;

            if (current === gIndex) {
                return reconstructPath(cameFrom, current, width);
            }

            if (closedSet[current]) {
                continue;
            }

            closedSet[current] = 1;

            const cx = current % width;
            const cy = (current / width) | 0;

            for (let i = 0; i < 4; i++) {
                const nx = cx + dirs[i][0];
                const ny = cy + dirs[i][1];

                if (! this.inBounds(nx, ny, width, height)) {
                    continue;
                }

                if (!passable(nx, ny)) {
                    continue;
                }

                const nIndex = idx(nx, ny);
                if (closedSet[nIndex]) {
                    continue;
                }

                // Uniform cost for 4-directional grid
                const tentativeG = gScore[current] + 1;

                if (tentativeG < gScore[nIndex]) {
                    cameFrom[nIndex] = current;
                    gScore[nIndex] = tentativeG;
                    fScore[nIndex] =
                        tentativeG + this.manhattan(nx, ny, gx, gy);

                    if (!openSetFlag[nIndex]) {
                        heap.push(nIndex);
                        openSetFlag[nIndex] = 1;
                    } else {
                        // Decrease-key
                        heap.rescore(nIndex);
                    }
                }
            }
        }

        // No path was found
        return null;

        function reconstructPath(cameFrom, currentIndex, width) {
            const path = [];
            let current = currentIndex;
            while (current !== -1) {
                const x = current % width;
                const y = (current / width) | 0;
                path.push([x, y]);
                current = cameFrom[current];
            }
            path.reverse();
            return path;
        }
    }

    findPathCoordinated(
        start,
        goal,
        claimedSpacesInTime = [],
        corridors = {},
        availableCorridorEntrances = {},
        entity
    ) {
        const width = this.#cells[0]?.length ?? 0;
        const height = this.#cells.length;

        if (width === 0 || height === 0) {
            console.error("The map is empty", { width, height });
            return null;
        }

        if (
            ! this.coordinateInBounds(start) ||
            ! this.coordinateInBounds(goal)
        ) {
            console.error(
                "Coordinates are not in bounds",
                { start, goal, mapDimensions: [width, height] }
            );
            return null;
        }

        if (start.x === goal.x && start.y === goal.y) {
            console.info("Already on the goal", { start, goal });
            return null;
        }

        // Planning horizon: we only reason about reservations inside this window.
        // If window is 8, valid times are 0..7 and moves advance time by +1.
        const maxTime = Math.max(0, claimedSpacesInTime.length - 1);
        if (maxTime < 1) {
            console.info("Planning horizon is empty");
            return null;
        }

        const cellCount = width * height;
        const stateCount = cellCount * (maxTime + 1);

        function cellIndex(coordinate) {
            return coordinate.y * width + coordinate.x;
        }

        function stateIndex(cellIdx, time) {
            return time * cellCount + cellIdx;
        }

        function decodeStateIndex(index) {
            const time = (index / cellCount) | 0;
            const cellIdx = index - (time * cellCount);
            const x = cellIdx % width;
            const y = (cellIdx / width) | 0;
            return { x, y, time, cellIdx };
        }

        function isClaimedAt(time, x, y) {
            if (time < 0 || time >= claimedSpacesInTime.length) {
                return false;
            }

            return claimedSpacesInTime[time].some(e =>
                e.x === x &&
                e.y === y &&
                e.entityId !== entity?.id &&
                e.entityId !== entity?.targetEntityId
            );
        }

        function reconstructPath(cameFrom, endStateIndex) {
            const path = [];
            let current = endStateIndex;

            while (current !== -1) {
                const decoded = decodeStateIndex(current);
                path.push({ x: decoded.x, y: decoded.y });
                current = cameFrom[current];
            }

            path.reverse();

            return path;
        }

        // Scores & bookkeeping
        const gScore = new Float32Array(stateCount);
        const fScore = new Float32Array(stateCount);
        const openSetFlag = new Uint8Array(stateCount);
        const closedSet = new Uint8Array(stateCount);
        const cameFrom = new Int32Array(stateCount);

        cameFrom.fill(-1);
        gScore.fill(Infinity);
        fScore.fill(Infinity);

        const startCellIdx = cellIndex(start);
        const goalCellIdx = cellIndex(goal);

        const startState = stateIndex(startCellIdx, 0);
        gScore[startState] = 0;
        fScore[startState] = this.coordinatedManhattan(start, goal);

        const heap = new MinHeap((a, b) => fScore[a] - fScore[b]);
        heap.push(startState);
        openSetFlag[startState] = 1;

        // 4-directional + wait
        const dirs = [
            [ 1,  0],
            [-1,  0],
            [ 0,  1],
            [ 0, -1],
            [ 0,  0],
        ];

        let expansions = 0;
        let bestState = startState;
        let bestH = Infinity; // this.coordinatedManhattan(start, goal);

        while (heap.size() > 0 && expansions++ < 100000) {
            const currentState = heap.pop();
            openSetFlag[currentState] = 0;

            if (closedSet[currentState]) {
                continue;
            }

            closedSet[currentState] = 1;

            const currentDecoded = decodeStateIndex(currentState);
            const currentCoordinate = {
                x: currentDecoded.x,
                y: currentDecoded.y
            };
            const currentTime = currentDecoded.time;
            const h = this.coordinatedManhattan(currentDecoded, goal);

            if (h < bestH) {
                bestH = h;
                bestState = currentState;
            }

            // If we reached the goal at any time within the horizon, we're done
            if (currentDecoded.cellIdx === goalCellIdx) {
                return reconstructPath(cameFrom, currentState);
            }

            // We can't expand beyond the horizon
            if (currentTime >= maxTime) {
                continue;
            }

            const currentCorridorId = this.identifyCorridor(
                currentCoordinate.x,
                currentCoordinate.y,
                corridors
            );

            for (const dir of dirs) {
                const nextX = currentCoordinate.x + dir[0];
                const nextY = currentCoordinate.y + dir[1];
                const nextTime = currentTime + 1;

                if (
                    nextX < 0 ||
                    nextY < 0 ||
                    nextX >= width ||
                    nextY >= height
                ) {
                    continue;
                }

                if (this.getCell(nextX, nextY).isWall) {
                    continue;
                }

                // Blocked at the time we would arrive
                if (isClaimedAt(nextTime, nextX, nextY)) {
                    continue;
                }

                // Prevent edge-swap collisions:
                // If someone is in (nextX, nextY) at currentTime and is in the
                // current cell at nextTime, entities would be swapping
                const wouldSwap =
                    isClaimedAt(currentTime, nextX, nextY) &&
                    isClaimedAt(
                        nextTime,
                        currentCoordinate.x,
                        currentCoordinate.y
                    );

                if (wouldSwap) {
                    continue;
                }

                const nextCorridorId = this.identifyCorridor(
                    nextX,
                    nextY,
                    corridors
                );

                const isEnteringCorridor =
                    currentCorridorId === null &&
                    nextCorridorId !== null;

                const corridorOpeningIsBlocked =
                    isEnteringCorridor &&
                    availableCorridorEntrances.hasOwnProperty(nextCorridorId) &&
                    (
                        availableCorridorEntrances[nextCorridorId].x !==
                            nextX ||
                        availableCorridorEntrances[nextCorridorId].y !==
                            nextY
                    );

                if (corridorOpeningIsBlocked) {
                    continue;
                }

                const nextCellIdx = nextY * width + nextX;
                const nextState = stateIndex(nextCellIdx, nextTime);

                if (closedSet[nextState]) {
                    continue;
                }

                const tentativeG = gScore[currentState] + 1;

                if (tentativeG < gScore[nextState]) {
                    cameFrom[nextState] = currentState;
                    gScore[nextState] = tentativeG;

                    fScore[nextState] =
                        tentativeG +
                        this.coordinatedManhattan({ x: nextX, y: nextY }, goal);

                    if (! openSetFlag[nextState]) {
                        heap.push(nextState);
                        openSetFlag[nextState] = 1;
                    } else {
                        heap.rescore(nextState);
                    }
                }
            }
        }

        // If we didn't reach the goal within the horizon, still return a partial route
        const bestPath = reconstructPath(cameFrom, bestState);

        // If the best path is just "stand still", treat as no move
        if (bestPath.length <= 1) {
            console.warn("The best path is to stand still apparently", { cameFrom, bestState, bestPath });
            return null;
        }

        console.info("Returning the best path", { bestPath });
        return bestPath;
    }



    identifyCorridor(x, y, corridors) {
        const corridorIds = Object.keys(corridors);

        for (const id of corridorIds) {
            const corridor = corridors[id];
            if (! Array.isArray(corridor)) {
                console.error("Corridor is not an array", { corridor, id });
                continue;
            }

            if (corridor.some(e => e.x === x && e.y === y)) {
                return id;
            }
        }

        return null;
    }
}

/** Simple binary min-heap with decrease-key support via rescore(node). */
class MinHeap {
    constructor(compareFn) {
        this._cmp = compareFn;
        this._data = [];
        this._pos = new Map(); // node -> index
    }
    size() {
        return this._data.length;
    }
    push(node) {
        this._data.push(node);
        this._pos.set(node, this._data.length - 1);
        this._siftUp(this._data.length - 1);
    }
    pop() {
        const data = this._data;
        const last = data.pop();
        if (data.length === 0) {
            this._pos.delete(last);
            return last;
        }
        const top = data[0];
        data[0] = last;
        this._pos.set(last, 0);
        this._pos.delete(top);
        this._siftDown(0);
        return top;
    }
    rescore(node) {
        // Node's priority decreased; fix heap position both ways just in case
        const i = this._pos.get(node);
        if (i === undefined) {
            return;
        }

        this._siftUp(i);
        this._siftDown(i);
    }
    _siftUp(i) {
        const data = this._data;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (this._cmp(data[i], data[p]) < 0) {
                this._swap(i, p);
                i = p;
            } else break;
        }
    }
    _siftDown(i) {
        const data = this._data;
        const n = data.length;
        while (true) {
            let smallest = i;
            const l = (i << 1) + 1;
            const r = l + 1;
            if (l < n && this._cmp(data[l], data[smallest]) < 0) smallest = l;
            if (r < n && this._cmp(data[r], data[smallest]) < 0) smallest = r;
            if (smallest !== i) {
                this._swap(i, smallest);
                i = smallest;
            } else break;
        }
    }
    _swap(i, j) {
        const d = this._data;
        const ni = d[i], nj = d[j];
        d[i] = nj; d[j] = ni;
        this._pos.set(nj, i);
        this._pos.set(ni, j);
    }
}
