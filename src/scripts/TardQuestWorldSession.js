"use strict";

const SessionQuestManager = typeof QuestManager !== "undefined"
    ? QuestManager
    : typeof require === "function"
        ? require("./QuestManager.js") : null;

/**
 * Owns one authored World play session independently of its presentation host.
 */
class TardQuestWorldSession {
    #world;
    #player;
    #map;
    #scriptBridge;
    #saveRepository;
    #stateCoordinator;
    #questManager;
    #savePolicy;
    #saveSlots;
    #setMap;
    #applyWorldDefinitions;
    #configurePlayer;
    #stopMovement;
    #configureMap;
    #loadTextureDefinitions;
    #loadSpriteDefinitions;
    #createEnvironmentMap;
    #setBackground;
    #clearPlayerPose;
    #refresh;
    #beginScenePresentationHold;
    #endScenePresentationHold;
    #getEngineRestriction;
    #clockMs;
    #scheduleTask;
    #onOutput;
    #onSaveError;
    #pendingAutomaticSaveRequest = null;
    #restoringGameState = false;
    #restoredStateReady = false;
    #failedPresentationHold = null;
    #restoredPlayTimeMs = 0;
    #playTimeStartedAtMs;

    constructor(options = {}) {
        if (! options.world || typeof options.world.fromData !== "function") {
            throw new TypeError("TardQuestWorldSession requires a World.");
        }
        if (! options.player || typeof options.player !== "object") {
            throw new TypeError("TardQuestWorldSession requires a player.");
        }

        this.#world = options.world;
        this.#player = options.player;
        this.#map = options.initialMap ?? null;
        this.#setMap = this.#callback(options.setMap);
        this.#applyWorldDefinitions = this.#callback(
            options.applyWorldDefinitions
        );
        this.#configurePlayer = this.#callback(options.configurePlayer);
        this.#stopMovement = this.#callback(options.stopMovement);
        this.#configureMap = this.#callback(options.configureMap);
        this.#loadTextureDefinitions = this.#asyncCallback(
            options.loadTextureDefinitions
        );
        this.#loadSpriteDefinitions = this.#asyncCallback(
            options.loadSpriteDefinitions
        );
        this.#createEnvironmentMap = this.#callback(
            options.createEnvironmentMap
        );
        this.#setBackground = this.#callback(options.setBackground);
        this.#clearPlayerPose = this.#callback(options.clearPlayerPose);
        this.#refresh = this.#callback(options.refresh);
        this.#beginScenePresentationHold = this.#callback(
            options.beginScenePresentationHold,
            () => null
        );
        this.#endScenePresentationHold = this.#callback(
            options.endScenePresentationHold
        );
        this.#getEngineRestriction = this.#callback(
            options.getEngineRestriction,
            () => null
        );
        this.#clockMs = options.clockMs ?? (() => performance.now());
        this.#scheduleTask = options.scheduleTask ?? (callback =>
            queueMicrotask(callback)
        );
        this.#onOutput = this.#callback(options.onOutput);
        this.#onSaveError = this.#callback(
            options.onSaveError,
            error => console.error(error)
        );

        let appearanceRefreshScheduled = false;
        const onAppearanceChange = () => {
            // GameStateCoordinator performs one authoritative refresh after
            // state and restored mapLoad handlers have completed. Appearance
            // changes during that transaction are included in that frame.
            if (this.#restoringGameState || appearanceRefreshScheduled) {
                return;
            }
            appearanceRefreshScheduled = true;
            this.#scheduleTask(() => {
                appearanceRefreshScheduled = false;
                if (this.#restoringGameState) {
                    return;
                }
                this.#refresh();
                this.flushPendingAutomaticSave().catch(this.#onSaveError);
            });
        };
        if (options.scriptBridge) {
            this.#scriptBridge = options.scriptBridge;
        } else {
            const createScriptBridge = options.createScriptBridge ??
                ((onOutput, onAppearance) => new BAStardEventBridge(
                    onOutput,
                    onAppearance
                ));
            this.#scriptBridge = createScriptBridge(
                entry => this.#onOutput(entry),
                onAppearanceChange
            );
        }
        if (! this.#scriptBridge ||
            typeof this.#scriptBridge.apply !== "function") {
            throw new TypeError(
                "TardQuestWorldSession requires a BAStard event bridge."
            );
        }

        this.#questManager = options.questManager ??
            new SessionQuestManager({
                getWorld: () => this.#world,
                getContext: () => {
                    const map = this.#map;
                    if (!map) {
                        return null;
                    }
                    return {
                        regionId: map.regionId ?? null,
                        mapId: map.id,
                        entityId: null,
                        x: this.#player.x,
                        y: this.#player.y,
                    };
                },
            });

        this.#scriptBridge.setQuestManager?.(this.#questManager);

        this.#saveRepository = options.saveRepository ??
            new GameSaveRepository();
        const createPartyMember = options.createPartyMember ?? (() => {
            throw new Error("The host cannot restore party members.");
        });
        this.#stateCoordinator = options.stateCoordinator ??
            new GameStateCoordinator({
                getWorld: () => this.#world,
                getMap: () => this.#map,
                getPlayer: () => this.#player,
                getScriptBridge: () => this.#scriptBridge,
                getQuestManager: () => this.#questManager,
                loadMap: mapId => this.applyWorld({
                    worldData: this.#world.toData(),
                    startMapId: mapId,
                    preserveState: false,
                    dispatchLifecycle: false,
                    deferRefresh: true,
                }).then(result => {
                    if (! result.success) {
                        throw new Error(result.message);
                    }
                }),
                createPartyMember,
                afterRestore: () => {
                    this.#restoredStateReady = true;
                },
            });
        this.#savePolicy = options.savePolicy ?? new GameSavePolicy({
            getWorld: () => this.#world,
            getEngineRestriction: () => this.getStateRestriction(),
            evaluateSavePlan: request =>
                this.#scriptBridge.evaluateSavePlan(request),
        });
        this.#saveSlots = options.saveSlots ?? new GameSaveSlotManager({
            list: () => this.listSaves(),
            save: (saveId, saveOptions, request) =>
                this.#writeSave(saveId, saveOptions, request),
        });
        this.#playTimeStartedAtMs = this.#clockMs();
    }

    #callback(value, fallback = () => {}) {
        if (value !== undefined && typeof value !== "function") {
            throw new TypeError(
                "World session host callbacks must be functions."
            );
        }
        return value ?? fallback;
    }

    #asyncCallback(value) {
        return this.#callback(value, () => Promise.resolve());
    }

    get world() {
        return this.#world;
    }

    get map() {
        return this.#map;
    }

    get player() {
        return this.#player;
    }

    get gameplayClock() { return this.#scriptBridge.statusEffects?.clock ?? null; }
    get statusEffects() { return this.#scriptBridge.statusEffects ?? null; }

    get scriptBridge() {
        return this.#scriptBridge;
    }

    get saveRepository() {
        return this.#saveRepository;
    }

    get stateCoordinator() {
        return this.#stateCoordinator;
    }

    get questManager() {
        return this.#questManager;
    }

    get isRestoring() {
        return this.#restoringGameState;
    }

    #selectMap(startMapId, previousMapId, preserveState) {
        const preservedMap = preserveState
            ? this.#world.getMap(previousMapId)
            : null;
        const requestedMap = this.#world.getMap(startMapId);
        return {
            preservedMap,
            nextMap: requestedMap ?? preservedMap ??
                this.#world.getMap(this.#world.startingLocation?.mapId) ??
                this.#world.maps[0],
        };
    }

    #getPlayerPosition(gameMap, preservedMap, previousState, entranceId) {
        const canPreservePosition = preservedMap !== null &&
            gameMap.id === preservedMap.id &&
            gameMap.inBounds(previousState.x, previousState.y) &&
            ! gameMap.getCell(previousState.x, previousState.y).isWall;
        const entrance = gameMap.getEntrance(entranceId);
        return {
            canPreservePosition,
            position: canPreservePosition ? previousState : {
                ...entrance,
                direction: entrance.direction ??
                    gameMap.getEntrance().direction ?? 0,
            },
        };
    }

    async applyWorld(options = {}) {
        const recoveryPresentationHold = ! this.#restoringGameState
            ? this.#failedPresentationHold
            : null;
        const previousWorldId = this.#world.id;
        const previousMapId = this.#map?.id ?? null;
        const previousPlayerState = {
            x: this.#player.x,
            y: this.#player.y,
            direction: this.#player.direction,
        };
        if (! this.#world.fromData(options.worldData)) {
            return {
                success: false,
                message: this.#world.lastLoadError ??
                    "The supplied World data is invalid.",
            };
        }

        const sameWorld = previousWorldId === this.#world.id;
        const preserveState = Boolean(options.preserveState) && sameWorld;
        if (!preserveState) {
            this.#questManager.reset();
        }
        if (! sameWorld) {
            // A session object can host several Worlds, but their mutable
            // state, deferred saves, and play clocks must never cross the
            // stable World identity boundary.
            this.#pendingAutomaticSaveRequest = null;
            this.#restoredPlayTimeMs = 0;
            this.#playTimeStartedAtMs = this.#clockMs();
        }

        await this.#applyWorldDefinitions(this.#world);
        this.#configurePlayer(this.#world, this.#player, {
            preserveState,
        });
        const selection = this.#selectMap(
            options.startMapId,
            previousMapId,
            preserveState
        );
        if (! selection.nextMap) {
            return {
                success: false,
                message: "The World does not contain a playable map.",
            };
        }

        await this.#loadTextureDefinitions(
            this.#world.getTextureDefinitions()
        );
        const entranceId = options.startMapId
            ? null : this.#world.startingLocation?.entranceId ?? null;
        const playerPosition = this.#getPlayerPosition(
            selection.nextMap, selection.preservedMap, previousPlayerState,
            entranceId
        );
        const result = await this.#activateMap(selection.nextMap,
            playerPosition.position, playerPosition.canPreservePosition,
            preserveState,
            options.dispatchLifecycle !== false, previousMapId,
            options.deferRefresh === true || recoveryPresentationHold !== null);
        if (recoveryPresentationHold) {
            this.#endScenePresentationHold(recoveryPresentationHold);
            this.#failedPresentationHold = null;
            this.#refresh();
        }
        return result;
    }

    async #activateMap(nextMap, position, positionPreserved,
        preserveState, dispatchLifecycle, previousMapId,
        deferRefresh = false) {
        if (this.#map !== nextMap) {
            this.#map?.detachEntity?.(this.#player);
        }
        this.#stopMovement();
        this.#map = nextMap;
        this.#setMap(this.#map);
        this.#configureMap(this.#map);
        this.#map.addEntity(
            this.#player,
            position.x,
            position.y,
            position.direction
        );
        const activePlacementCount = this.#scriptBridge.apply(
            this.#world,
            this.#map,
            this.#player,
            preserveState,
            { dispatchLifecycle }
        );
        try {
            await this.#loadSpriteDefinitions(
                this.#world.spriteDefinitions, this.#world.imageDefinitions
            );
        } catch (error) {
            this.#onOutput({
                level: "error",
                owner: this.#map.id,
                event: "load",
                message: error.message,
            });
            throw new Error(`Sprite images could not be loaded: ${error.message}`, { cause: error });
        }

        this.#createEnvironmentMap(this.#map);
        this.#setBackground(this.#map);
        this.#player.movementDisabled = false;
        this.#player.turningDirection = null;
        this.#clearPlayerPose(this.#player);
        if (! deferRefresh) {
            this.#refresh();
        }

        const enteredDifferentMap = previousMapId !== null &&
            previousMapId !== this.#map.id;
        if (enteredDifferentMap && ! this.#restoringGameState) {
            this.requestAutomaticSave("mapEntered");
            await this.flushPendingAutomaticSave();
        }

        return {
            success: true,
            mapId: this.#map.id,
            mapName: this.#map.name,
            preservedState: positionPreserved,
            activePlacementCount,
        };
    }

    async teleport(options = {}) {
        const currentMap = this.#map;
        const currentRegion = this.#world.getRegion(currentMap?.regionId);
        const regions = options.regionName === undefined
            ? [currentRegion] : this.#world.regions.filter(region =>
                region.name === options.regionName);
        const matches = this.#world.maps.filter(gameMap =>
            gameMap.name === options.mapName &&
            regions.some(region => region?.id === gameMap.regionId)
        );
        const destination = matches.length === 1 ? matches[0] : null;
        if (! destination) {
            return { success: false, message: "Destination map was not found." };
        }
        const entrance = options.entranceName === undefined
            ? null : destination.getEntrance(options.entranceName);
        if (options.entranceName !== undefined && ! entrance) {
            return { success: false, message: "Entrance was not found." };
        }
        const x = entrance?.x ?? options.x ?? this.#player.x;
        const y = entrance?.y ?? options.y ?? this.#player.y;
        const directionNames = ["north", "east", "south", "west"];
        const requestedDirection = options.facing === undefined
            ? null : typeof options.facing === "string"
                ? directionNames.indexOf(options.facing.toLowerCase()) : -1;
        const direction = requestedDirection ??
            entrance?.direction ?? this.#player.direction;
        const validPosition = Number.isInteger(x) &&
            Number.isInteger(y) && destination.inBounds(x, y) &&
            ! destination.getCell(x, y).isWall;
        if (! validPosition) {
            return { success: false, message: "Destination is not walkable." };
        }
        if (! Number.isInteger(direction) || direction < 0 ||
            direction > 3) {
            return { success: false, message: "Invalid facing direction." };
        }
        if (destination.id === currentMap?.id) {
            const previousX = this.#player.x;
            const previousY = this.#player.y;
            this.#player.x = x;
            this.#player.y = y;
            this.#player.direction = direction;
            currentMap.entityMoved?.(this.#player, previousX, previousY);
            this.#refresh();
            return { success: true, mapId: destination.id };
        }
        return this.#activateMap(destination, { x, y, direction }, false,
            true, true, currentMap?.id ?? null);
    }

    getPlayTimeMs() {
        const elapsedTimeMs = Math.max(
            0,
            Math.round(this.#clockMs() - this.#playTimeStartedAtMs)
        );
        return this.#restoredPlayTimeMs + elapsedTimeMs;
    }

    #saveRequestContext(request = {}) {
        const gameMap = this.#world.getMap(this.#map?.id);
        return {
            kind: request.kind ?? "manual",
            source: request.source ?? "systemMenu",
            trigger: request.trigger,
            requester: request.requester,
            mapId: gameMap?.id ?? false,
            regionId: gameMap?.regionId ?? false,
        };
    }

    async #writeSave(saveId, options = {}, request = {}) {
        const worldId = request.worldId ?? this.#world.id;
        if (worldId !== this.#world.id) {
            throw new Error(
                "The active World changed before the save could be written."
            );
        }
        const state = this.#stateCoordinator.capture();
        const saveOptions = {
            ...options,
            mapId: state.currentMapId,
            playTimeMs: options.playTimeMs ?? this.getPlayTimeMs(),
        };
        if (saveId) {
            return this.#saveRepository.save(
                worldId,
                saveId,
                state,
                saveOptions
            );
        }
        return this.#saveRepository.create(
            worldId,
            state,
            saveOptions
        );
    }

    async save(saveId = null, options = {}, request = {}) {
        const decision = this.#savePolicy.evaluate(
            this.#saveRequestContext(request)
        );
        if (! decision.allowed) {
            throw Object.assign(new Error(decision.reason), {
                code: decision.code,
            });
        }
        return this.#writeSave(saveId, options, request);
    }

    createSave(options = {}, request = {}) {
        return this.save(null, options, request);
    }

    async loadSave(saveId) {
        const record = await this.#saveRepository.load(
            this.#world.id,
            saveId
        );
        if (! record) {
            throw new Error(`Save ${saveId} does not exist.`);
        }
        this.#pendingAutomaticSaveRequest = null;
        await this.restoreGameState(record.state);
        this.#restoredPlayTimeMs = record.playTimeMs;
        this.#playTimeStartedAtMs = this.#clockMs();
        return record;
    }

    async restoreGameState(state) {
        this.#pendingAutomaticSaveRequest = null;
        const presentationHold = this.#beginScenePresentationHold();
        this.#restoredStateReady = false;
        this.#restoringGameState = true;
        try {
            const result = await this.#stateCoordinator.restore(state);
            this.#endScenePresentationHold(presentationHold);
            if (this.#failedPresentationHold) {
                this.#endScenePresentationHold(this.#failedPresentationHold);
                this.#failedPresentationHold = null;
            }
            this.#refresh();
            return result;
        } catch (error) {
            if (this.#restoredStateReady) {
                this.#endScenePresentationHold(presentationHold);
                if (this.#failedPresentationHold) {
                    this.#endScenePresentationHold(
                        this.#failedPresentationHold
                    );
                    this.#failedPresentationHold = null;
                }
                this.#refresh();
            } else if (error instanceof AggregateError) {
                // Both application and rollback failed. Retain the last valid
                // canvas until a deliberate World apply or successful restore.
                if (this.#failedPresentationHold) {
                    this.#endScenePresentationHold(presentationHold);
                } else {
                    this.#failedPresentationHold = presentationHold;
                }
            } else {
                // Validation failed before a destination could be applied.
                // Suspending presentation canceled any live animation frame,
                // so redraw the unchanged scene after releasing this attempt's
                // token. An older fail-closed hold must remain authoritative.
                this.#endScenePresentationHold(presentationHold);
                if (! this.#failedPresentationHold && this.#map) {
                    this.#refresh();
                }
            }
            throw error;
        } finally {
            this.#restoringGameState = false;
        }
    }

    captureGameState() {
        return this.#stateCoordinator.capture();
    }

    getStateRestriction() {
        if (this.#scriptBridge.sequences?.active) return "Finish the active scripted sequence before saving.";
        const authoredMapIsActive = typeof this.#map?.id === "string" &&
            this.#world.getMap(this.#map.id) === this.#map;
        if (! authoredMapIsActive) {
            return "Saving requires an authored TardQuest World.";
        }
        return this.#getEngineRestriction() ?? null;
    }

    getSaveRestriction(request = {}) {
        return this.#savePolicy.getRestriction(
            this.#saveRequestContext(request)
        );
    }

    async quickSave(source = "keyboard") {
        const request = {
            kind: "quick",
            source,
            worldId: this.#world.id,
        };
        const restriction = this.getSaveRestriction(request);
        if (restriction) {
            throw new Error(restriction);
        }
        return this.#saveSlots.quick({}, request);
    }

    async automaticSave(trigger, source = "engine") {
        const request = {
            kind: "automatic",
            source,
            trigger,
            worldId: this.#world.id,
        };
        const restriction = this.getSaveRestriction(request);
        if (restriction) {
            throw new Error(restriction);
        }
        return this.#saveSlots.automatic(
            this.#world.savePolicy.automaticSlots,
            {},
            request
        );
    }

    async flushPendingAutomaticSave() {
        if (! this.#pendingAutomaticSaveRequest ||
            this.#restoringGameState) {
            return null;
        }
        const request = this.#pendingAutomaticSaveRequest;
        const decision = this.#savePolicy.evaluate(
            this.#saveRequestContext(request)
        );
        if (! decision.allowed) {
            if (decision.code !== "ENGINE_RESTRICTION") {
                this.#pendingAutomaticSaveRequest = null;
                return false;
            }
            return null;
        }
        this.#pendingAutomaticSaveRequest = null;
        return this.#saveSlots.automatic(
            this.#world.savePolicy.automaticSlots,
            {},
            request
        );
    }

    requestAutomaticSave(
        trigger,
        source = "engine",
        requester = false
    ) {
        if (typeof trigger !== "string" || ! trigger.trim()) {
            throw new TypeError(
                "An automatic save trigger must be nonempty text."
            );
        }
        this.#pendingAutomaticSaveRequest = {
            kind: "automatic",
            source,
            trigger,
            requester,
            worldId: this.#world.id,
        };
        this.#scheduleTask(() => {
            this.flushPendingAutomaticSave().catch(this.#onSaveError);
        });
        return true;
    }

    listSaves() {
        return this.#saveRepository.list(this.#world.id);
    }

    deleteSave(saveId) {
        return this.#saveRepository.delete(this.#world.id, saveId);
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = TardQuestWorldSession;
}
