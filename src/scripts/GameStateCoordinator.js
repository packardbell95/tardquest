"use strict";

const GameStateMemberMoves = typeof PartyMemberMoves !== "undefined" ? PartyMemberMoves
    : typeof require === "function" ? require("./engine/Entities/Party/PartyMemberMoves.js") : null;

const GameStateMapEntityBuilder = typeof MapEntityBuilder !== "undefined"
    ? MapEntityBuilder
    : typeof require === "function"
        ? require("./engine/Entities/Map/MapEntityBuilder.js")
        : null;

/** Coordinates complete mutable game state independently of save storage. */
class GameStateCoordinator {
    static formatVersion = 1;

    #getWorld;
    #getMap;
    #getPlayer;
    #getScriptBridge;
    #getQuestManager;
    #loadMap;
    #createPartyMember;
    #afterRestore;

    constructor(options = {}) {
        const requiredFunctions = [
            "getWorld", "getMap", "getPlayer", "getScriptBridge", "loadMap",
        ];
        for (const name of requiredFunctions) {
            if (typeof options[name] !== "function") {
                throw new TypeError(`${name} must be a function.`);
            }
        }
        this.#getWorld = options.getWorld;
        this.#getMap = options.getMap;
        this.#getPlayer = options.getPlayer;
        this.#getScriptBridge = options.getScriptBridge;
        this.#getQuestManager = options.getQuestManager ?? (() => null);
        this.#loadMap = options.loadMap;
        this.#createPartyMember = options.createPartyMember ?? (() => null);
        this.#afterRestore = options.afterRestore ?? (() => {});
    }

    #clone(value, label) {
        try {
            return structuredClone(value);
        } catch {
            throw new TypeError(`${label} must contain cloneable data.`);
        }
    }

    #inventory(contents) {
        const source = contents ?? {};
        const inventory = {
            bitcoins: source.bitcoins ?? 0,
            items: source.items ?? {},
            weapons: source.weapons ?? {},
            armor: source.armor ?? {},
            rings: source.rings ?? {},
        };
        const validBitcoins = Number.isSafeInteger(inventory.bitcoins) &&
            inventory.bitcoins >= 0;
        if (! validBitcoins) {
            throw new TypeError("Saved bitcoins must be nonnegative integers.");
        }
        for (const category of ["items", "weapons", "armor", "rings"]) {
            const values = inventory[category];
            const validCategory = values && typeof values === "object" &&
                ! Array.isArray(values) && Object.entries(values).every(
                    ([id, quantity]) => id &&
                        Number.isSafeInteger(quantity) && quantity > 0
                );
            if (! validCategory) {
                throw new TypeError(`Saved ${category} are invalid.`);
            }
        }
        return this.#clone(inventory, "Inventory");
    }

    #isRecord(value) {
        return value && typeof value === "object" &&
            ! Array.isArray(value);
    }

    #isNullableString(value) {
        return value === null || typeof value === "string";
    }

    #validateMemberState(state, clock = null) {
        const statuses = this.#getScriptBridge()?.statusEffects;
        if (statuses) statuses.validateMemberSnapshot(state ?? {}, clock ?? { tick: 0, sequence: 0, unitSequence: 0, currentUnit: null });
        if (state?.statusOwnerKey != null && (typeof state.statusOwnerKey !== "string" || state.statusOwnerKey.length > 512)) throw new TypeError("Invalid status owner identity.");
        GameStateMemberMoves.normalize(state?.learnedMoves === undefined ? [] : state.learnedMoves,
            id => this.#getWorld()?.getMoveDefinition?.(id), true);
        const statsAreValid = this.#isRecord(state?.stats) &&
            this.#isRecord(state.stats.core) &&
            this.#isRecord(state.stats.progression) &&
            [...Object.values(state.stats.core),
                ...Object.values(state.stats.progression)]
                .every(Number.isFinite);
        const ring = state?.equipped?.ring;
        const equipmentIsValid = this.#isRecord(state?.equipped) &&
            this.#isNullableString(state.equipped.weapon) &&
            this.#isNullableString(state.equipped.armor) &&
            this.#isRecord(ring) &&
            this.#isNullableString(ring.left) &&
            this.#isNullableString(ring.right);
        const speechIsValid = Array.isArray(state?.talkSlots) &&
            state.talkSlots.every(slot => Array.isArray(slot) &&
                slot.every(line => typeof line === "string"));
        const releaseMessagesAreValid =
            state?.releaseMessages === undefined ||
            Array.isArray(state.releaseMessages) &&
            state.releaseMessages.every(message =>
                typeof message === "string");
        const origin = state?.scriptOrigin;
        const originIsValid = origin === null ||
            this.#isRecord(origin) && [
                origin.mapId,
                origin.entityId,
                origin.assignmentId,
            ].every(value => typeof value === "string" && value.length > 0) &&
            (origin.runtimeEntityId === undefined || typeof origin.runtimeEntityId === "string" && origin.runtimeEntityId === origin.entityId);
        const valid = this.#isRecord(state) &&
            typeof state.id === "string" && state.id.length > 0 &&
            (state.type === null || typeof state.type === "string") &&
            this.#isNullableString(state.assignmentId) &&
            typeof state.name === "string" && statsAreValid &&
            this.#isRecord(state.traits) && equipmentIsValid &&
            this.#isRecord(state.persuadedBy) &&
            typeof state.visible === "boolean" &&
            this.#isNullableString(state.battleSpriteId) &&
            this.#isRecord(state.portrait) &&
            Number.isSafeInteger(state.statPoints) &&
            state.statPoints >= 0 && this.#isRecord(state.voice) &&
            speechIsValid && releaseMessagesAreValid && originIsValid;
        if (! valid) {
            throw new TypeError("Saved party member state is invalid.");
        }
    }

    #validateEntityState(state, clock = null) {
        const targetIsValid = state.target === null ||
            this.#isRecord(state.target) &&
            Number.isInteger(state.target.x) &&
            Number.isInteger(state.target.y);
        const booleanFieldsAreValid = [
            state.isActive,
            state.isAlive,
            state.movementDisabled,
        ].every(value => typeof value === "boolean");
        const counterFieldsAreValid = [
            state.alertLevel,
            state.stunTurns,
            state.stepsTakenOnCurrentFloor,
        ].every(value => Number.isSafeInteger(value) && value >= 0);
        const spriteIdsAreValid = Array.isArray(state.spriteIds) &&
            state.spriteIds.every(id => typeof id === "string" && id) &&
            new Set(state.spriteIds).size === state.spriteIds.length;
        const valid = Number.isInteger(state.x) &&
            Number.isInteger(state.y) && Number.isInteger(state.direction) &&
            state.direction >= 0 && state.direction <= 3 &&
            booleanFieldsAreValid && targetIsValid &&
            this.#isNullableString(state.targetReason) &&
            (state.targetEntityId === null ||
                Number.isSafeInteger(state.targetEntityId)) &&
            counterFieldsAreValid && spriteIdsAreValid &&
            Array.isArray(state.party);
        if (! valid) {
            throw new TypeError("Saved player state is invalid.");
        }
        GameStateMapEntityBuilder.normalizeEnvironmentDynamics(
            state.environmentDynamics ?? []
        );
        this.#inventory(state.inventory);
        const memberIds = new Set();
        for (const member of state.party) {
            this.#validateMemberState(member, clock);
            if (memberIds.has(member.id)) {
                throw new TypeError("Saved party member IDs must be unique.");
            }
            memberIds.add(member.id);
        }
    }

    #scriptMemberId(member) {
        const origin = member.scriptOrigin;
        if (!origin || typeof origin.mapId !== "string" ||
            typeof origin.entityId !== "string" ||
            typeof origin.assignmentId !== "string") return null;
        return JSON.stringify([
            origin.runtimeEntityId ? "runtimeMember" : "member",
            origin.mapId, origin.entityId, origin.assignmentId,
        ]);
    }

    #member(member, index) {
        const type = typeof member.type === "string" ? member.type : null;
        const stableId = this.#scriptMemberId(member) ?? member.saveId ?? member.assignmentId ??
            `${type ?? "member"}_${member.id ?? index}`;
        return {
            statusEffects: structuredClone(member.statusEffects ?? []),
            statusOwnerKey: member.statusOwnerKey ?? null,
            learnedMoves: member.getLearnedMoves?.() ?? structuredClone(member.learnedMoves ?? []),
            id: String(stableId),
            type,
            assignmentId: member.assignmentId ?? null,
            name: member.name,
            stats: this.#clone(member.stats, "Party member stats"),
            traits: this.#clone(member.traits, "Party member traits"),
            equipped: this.#clone(member.equipped, "Party member equipment"),
            persuadedBy: this.#clone(
                member.persuadedBy,
                "Party member persuasion state"
            ),
            visible: member.visible !== false,
            battleSpriteId: member.battleSpriteId ?? null,
            portrait: this.#clone(member.portrait, "Party member portrait"),
            statPoints: member.statPoints ?? 0,
            voice: this.#clone(member.voice, "Party member voice"),
            talkSlots: this.#clone(member.talkSlots, "Party member speech"),
            releaseMessages: this.#clone(
                member.releaseMessages ?? [],
                "Party member release messages"
            ),
            scriptOrigin: this.#clone(
                member.scriptOrigin ?? null,
                "Party member script origin"
            ),
        };
    }

    #entity(entity) {
        return {
            x: entity.x,
            y: entity.y,
            direction: entity.direction,
            isActive: entity.isActive !== false,
            isAlive: entity.isAlive !== false,
            movementDisabled: entity.movementDisabled === true,
            target: this.#clone(entity.target, "Entity target"),
            targetReason: entity.targetReason ?? null,
            targetEntityId: entity.targetEntityId ?? null,
            alertLevel: entity.alertLevel ?? 0,
            stunTurns: entity.stunTurns ?? 0,
            stepsTakenOnCurrentFloor: entity.stepsTakenOnCurrentFloor ?? 0,
            spriteIds: this.#clone(entity.spriteIds ?? [], "Entity sprites"),
            environmentDynamics:
                GameStateMapEntityBuilder.normalizeEnvironmentDynamics(
                    entity.environmentDynamics ?? []
                ),
            inventory: this.#inventory(entity.inventory?.contents),
            party: (entity.party ?? []).map((member, index) =>
                this.#member(member, index)
            ),
        };
    }

    #maps(world) {
        return (world.maps ?? []).map(gameMap => {
            const explored = [];
            for (let y = 0; y < gameMap.height; ++y) {
                for (let x = 0; x < gameMap.width; ++x) {
                    if (gameMap.getCell(x, y).isExplored) {
                        explored.push(y * gameMap.width + x);
                    }
                }
            }
            const state = {
                id: gameMap.id,
                width: gameMap.width,
                height: gameMap.height,
                explored,
            };
            const cellOverrides = gameMap.exportRuntimeCellOverrides?.() ?? [];
            if (cellOverrides.length > 0) {
                state.cellOverrides = cellOverrides;
            }
            return state;
        });
    }

    capture() {
        if (typeof BattleSystem !== "undefined" && BattleSystem.activeAction) {
            throw new Error("Finish the current battle action before saving.");
        }
        const statusService = this.#getScriptBridge()?.statusEffects;
        if (statusService && (statusService.clock.currentUnit !== null || statusService.processingTick || statusService.exchange)) throw new Error("Finish the logical gameplay unit before saving.");
        const world = this.#getWorld();
        const gameMap = this.#getMap();
        const player = this.#getPlayer();
        const scriptBridge = this.#getScriptBridge();
        if (typeof world?.id !== "string" || ! world.id ||
            typeof gameMap?.id !== "string" || ! gameMap.id || ! player) {
            throw new Error("The active game is not ready to save.");
        }
        const bridgeState = typeof scriptBridge?.exportGameplayState ===
            "function"
            ? scriptBridge.exportGameplayState()
            : { scripts: scriptBridge?.exportSaveState?.() ?? null };
        return {
            format: "tardquest-game-state",
            formatVersion: GameStateCoordinator.formatVersion,
            worldId: world.id,
            currentMapId: gameMap.id,
            maps: this.#maps(world),
            player: this.#entity(player),
            bridge: this.#clone(bridgeState, "Script bridge state"),
            ...(this.#getQuestManager()?.exportState
                ? { quests: this.#getQuestManager().exportState() }
                : {}),
        };
    }

    #validateState(state) {
        const valid = state && typeof state === "object" &&
            ! Array.isArray(state) &&
            state.format === "tardquest-game-state" &&
            state.formatVersion === GameStateCoordinator.formatVersion &&
            typeof state.worldId === "string" && state.worldId &&
            typeof state.currentMapId === "string" && state.currentMapId &&
            (state.maps === undefined || Array.isArray(state.maps)) &&
            state.player && typeof state.player === "object" &&
            ! Array.isArray(state.player) &&
            Number.isInteger(state.player.x) &&
            Number.isInteger(state.player.y) &&
            Number.isInteger(state.player.direction) &&
            Array.isArray(state.player.party) &&
            state.bridge && typeof state.bridge === "object" &&
            ! Array.isArray(state.bridge);
        if (! valid) {
            throw new TypeError("Unsupported gameplay save state.");
        }
        this.#validateEntityState(state.player, state.bridge?.gameplayClock);
        if (state.quests !== undefined) {
            const manager = this.#getQuestManager();
            if (!manager) {
                throw new TypeError("Quest state requires a QuestManager.");
            }
            manager.validateState(state.quests);
        }
        const mapIds = new Set();
        for (const mapState of state.maps ?? []) {
            const validMap = mapState && typeof mapState === "object" &&
                ! Array.isArray(mapState) && typeof mapState.id === "string" &&
                Number.isInteger(mapState.width) && mapState.width > 0 &&
                Number.isInteger(mapState.height) && mapState.height > 0 &&
                Array.isArray(mapState.explored) &&
                mapState.explored.every(index =>
                    Number.isInteger(index) && index >= 0 &&
                    index < mapState.width * mapState.height
                ) && new Set(mapState.explored).size ===
                    mapState.explored.length && ! mapIds.has(mapState.id) &&
                (mapState.cellOverrides === undefined ||
                    Array.isArray(mapState.cellOverrides) &&
                    mapState.cellOverrides.every(override =>
                        Number.isInteger(override?.x) &&
                        Number.isInteger(override?.y) &&
                        override.x >= 0 && override.x < mapState.width &&
                        override.y >= 0 && override.y < mapState.height &&
                        this.#isRecord(override.cell) &&
                        typeof override.cell.type === "string"));
            if (! validMap) {
                throw new TypeError("Saved map exploration state is invalid.");
            }
            mapIds.add(mapState.id);
        }
        return this.#clone(state, "Gameplay save state");
    }

    #validatePlayerPosition(state, world) {
        const gameMap = world.getMap?.(state.currentMapId) ??
            world.maps?.find(value => value.id === state.currentMapId);
        if (! gameMap) {
            throw new Error("The saved map does not exist in this World.");
        }
        const mapState = state.maps?.find(value =>
            value.id === state.currentMapId);
        const cellOverride = mapState?.cellOverrides?.find(value =>
            value.x === state.player.x && value.y === state.player.y);
        const positionIsInBounds = gameMap.inBounds(
            state.player.x,
            state.player.y
        );
        const cellIsWall = positionIsInBounds &&
            (cellOverride?.cell?.isWall ?? gameMap.getCell(
                state.player.x, state.player.y).isWall);
        const positionIsValid = positionIsInBounds && ! cellIsWall;
        if (! positionIsValid) {
            throw new Error("The saved player position is not walkable.");
        }
    }

    #restoreMaps(states, world) {
        for (const state of states ?? []) {
            const gameMap = world.getMap?.(state.id) ??
                world.maps?.find(value => value.id === state.id);
            if (! gameMap) {
                continue;
            }
            if (gameMap.width !== state.width ||
                gameMap.height !== state.height) {
                throw new Error(
                    `Saved exploration does not match map ${state.id}.`
                );
            }
            if (typeof gameMap.restoreRuntimeCellOverrides === "function" &&
                ! gameMap.restoreRuntimeCellOverrides(
                    state.cellOverrides ?? [])) {
                throw new Error(
                    `Saved terrain changes are invalid for map ${state.id}.`
                );
            }
            const explored = new Set(state.explored);
            for (let y = 0; y < gameMap.height; ++y) {
                for (let x = 0; x < gameMap.width; ++x) {
                    const cell = gameMap.getCell(x, y);
                    cell.isExplored = explored.has(y * gameMap.width + x);
                    cell.currentlyVisible = false;
                }
            }
        }
    }

    #validateMapCompatibility(states, world) {
        for (const state of states ?? []) {
            const gameMap = world.getMap?.(state.id) ??
                world.maps?.find(value => value.id === state.id);
            if (! gameMap) {
                continue;
            }
            if (gameMap.width !== state.width ||
                gameMap.height !== state.height) {
                throw new Error(
                    `Saved exploration does not match map ${state.id}.`
                );
            }
        }
    }

    #restoreMember(member, state) {
        member.statusEffects = structuredClone(state.statusEffects ?? []);
        member.statusOwnerKey = state.statusOwnerKey ?? null;
        member.learnedMoves = GameStateMemberMoves.normalize(state.learnedMoves === undefined ? [] : state.learnedMoves,
            id => this.#getWorld()?.getMoveDefinition?.(id), true);
        member.resolveMoveDefinition = id => this.#getWorld()?.getMoveDefinition?.(id);
        member.saveId = state.id;
        member.assignmentId = state.assignmentId ?? member.assignmentId;
        member.type = state.type;
        member.name = state.name;
        member.stats = this.#clone(state.stats, "Party member stats");
        member.traits = this.#clone(state.traits, "Party member traits");
        member.equipped = this.#clone(
            state.equipped,
            "Party member equipment"
        );
        member.persuadedBy = this.#clone(
            state.persuadedBy,
            "Party member persuasion state"
        );
        member.visible = state.visible !== false;
        member.battleSpriteId = state.battleSpriteId;
        member.portrait = this.#clone(state.portrait, "Party member portrait");
        member.statPoints = state.statPoints;
        member.voice = this.#clone(state.voice, "Party member voice");
        member.talkSlots = this.#clone(state.talkSlots, "Party member speech");
        if (state.releaseMessages !== undefined) {
            member.releaseMessages = this.#clone(
                state.releaseMessages,
                "Party member release messages"
            );
        }
        member.scriptOrigin = this.#clone(
            state.scriptOrigin ?? null,
            "Party member script origin"
        );
    }

    #restoreParty(entity, states) {
        const available = [...(entity.party ?? [])];
        const restored = [];
        for (let i = 0; i < states.length; ++i) {
            const state = states[i];
            const originId = this.#scriptMemberId(state);
            let index = available.findIndex(member => originId
                ? this.#scriptMemberId(member) === originId
                : String(member.saveId ?? member.assignmentId ?? "") === state.id);
            if (index === -1 && !originId && i === 0 && available[0]?.type === state.type) {
                index = 0;
            }
            if (index === -1 && !originId) {
                index = available.findIndex(member =>
                    member.type === state.type
                );
            }
            const member = index === -1
                ? this.#createPartyMember(state, entity)
                : available.splice(index, 1)[0];
            if (! member) {
                throw new Error(
                    `Party member ${state.id} could not be restored.`
                );
            }
            this.#restoreMember(member, state);
            member.parent = entity;
            restored.push(member);
        }
        entity.party = restored;
    }

    #restoreEntity(entity, state, gameMap) {
        const positionIsValid = gameMap.inBounds(state.x, state.y) &&
            ! gameMap.getCell(state.x, state.y).isWall;
        if (! positionIsValid) {
            throw new Error("The saved player position is not walkable.");
        }
        entity.x = state.x;
        entity.y = state.y;
        entity.direction = state.direction;
        entity.isActive = state.isActive !== false;
        entity.isAlive = state.isAlive !== false;
        entity.movementDisabled = state.movementDisabled === true;
        entity.target = this.#clone(state.target, "Entity target");
        entity.targetReason = state.targetReason;
        entity.targetEntityId = state.targetEntityId;
        entity.alertLevel = state.alertLevel;
        entity.stunTurns = state.stunTurns;
        entity.stepsTakenOnCurrentFloor = state.stepsTakenOnCurrentFloor;
        entity.spriteIds = this.#clone(state.spriteIds, "Entity sprites");
        entity.environmentDynamics =
            GameStateMapEntityBuilder.normalizeEnvironmentDynamics(
                state.environmentDynamics ?? []
            );
        entity.inventory.contents = this.#inventory(state.inventory);
        this.#restoreParty(entity, state.party);
    }

    async #applyState(state, scriptBridge) {
        await this.#loadMap(state.currentMapId);
        const gameMap = this.#getMap();
        const player = this.#getPlayer();
        if (gameMap?.id !== state.currentMapId || ! player) {
            throw new Error("The saved map could not be loaded.");
        }
        this.#restoreMaps(state.maps, this.#getWorld());
        this.#restoreEntity(player, state.player, gameMap);
        if (typeof scriptBridge?.restoreGameplayState === "function") {
            scriptBridge.restoreGameplayState(state.bridge);
        } else if (state.bridge.scripts) {
            scriptBridge?.restoreSaveState?.(state.bridge.scripts);
        }
        this.#getQuestManager()?.restoreState(state.quests ?? {});
        scriptBridge?.dispatchRestoredMapLoad?.();
    }

    async restore(sourceState) {
        const scriptBridge = this.#getScriptBridge();
        const state = this.#validateState(scriptBridge?.normalizeSavedEntityIdentities?.(sourceState) ?? sourceState);
        const world = this.#getWorld();
        if (state.worldId !== world?.id) {
            throw new Error("This save belongs to a different World.");
        }
        this.#validateMapCompatibility(state.maps, world);
        this.#validatePlayerPosition(state, world);
        scriptBridge?.validateGameplayState?.(
            state.bridge,
            state.currentMapId
        );
        this.#getQuestManager()?.validateState(state.quests ?? {});
        const rollbackState = this.capture();
        try {
            await this.#applyState(state, scriptBridge);
        } catch (error) {
            try {
                await this.#applyState(rollbackState, scriptBridge);
                await this.#afterRestore(rollbackState);
            } catch (rollbackError) {
                throw new AggregateError(
                    [error, rollbackError],
                    "The save could not be restored or rolled back."
                );
            }
            throw error;
        }
        await this.#afterRestore(state);
        return this.#clone(state, "Restored gameplay state");
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = GameStateCoordinator;
}
