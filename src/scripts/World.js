"use strict";

const WorldCombatAccuracy = typeof BattleAccuracy !== "undefined" ? BattleAccuracy
    : typeof require === "function" ? require("./engine/Battle/BattleAccuracy.js") : null;

const WorldBattleSchema = typeof BattlePresentationSchema !== "undefined"
    ? BattlePresentationSchema
    : typeof require === "function"
        ? require("./BattlePresentationSchema.js") : null;

const WorldQuestSchema = typeof QuestDefinitionSchema !== "undefined"
    ? QuestDefinitionSchema
    : typeof require === "function"
        ? require("./QuestDefinitionSchema.js") : null;

const WorldImageSchema = typeof ImageAssetSchema !== "undefined"
    ? ImageAssetSchema
    : typeof require === "function"
        ? require("./ImageAssetSchema.js") : null;

const WorldSpriteSchema = typeof SpriteDefinitionSchema !== "undefined" ? SpriteDefinitionSchema
    : typeof require === "function" ? require("./SpriteDefinitionSchema.js") : null;

const WorldStatuses = typeof StatusEffectDefinitions !== "undefined" ? StatusEffectDefinitions
    : typeof require === "function" ? require("./engine/StatusEffectDefinitions.js") : null;

const WorldMemberMoves = typeof PartyMemberMoves !== "undefined" ? PartyMemberMoves
    : typeof require === "function" ? require("./engine/Entities/Party/PartyMemberMoves.js") : null;

const TardQuestSightSettings =
    typeof SightPerceptionService !== "undefined"
        ? SightPerceptionService
        : typeof require === "function"
            ? require("./engine/Perception/SightPerceptionService.js")
            : null;
const TardQuestHearingSettings =
    typeof SoundPropagationService !== "undefined"
        ? SoundPropagationService
        : typeof require === "function"
            ? require("./engine/Perception/SoundPropagationService.js")
            : null;
const WorldPartyMemberVoice =
    typeof PartyMemberVoice !== "undefined"
        ? PartyMemberVoice
        : typeof require === "function"
            ? require("./engine/Entities/Party/PartyMemberVoice.js")
            : null;

const createTardQuestWorldId = () => {
    const randomUuid = globalThis.crypto?.randomUUID?.();
    if (randomUuid) {
        return `world_${randomUuid.replaceAll("-", "_")}`;
    }

    const timestamp = Date.now().toString(36);
    const randomPart = Math.random().toString(36).slice(2);
    return `world_${timestamp}_${randomPart}`;
};

const createWorldMinimapDefaults = () =>
    typeof MinimapConfiguration !== "undefined"
        ? MinimapConfiguration.createDefaults()
        : {
            viewport: {
                widthCells: 30,
                heightCells: 11,
                lockToMapBounds: true,
            },
            visibility: { showPreviouslyExplored: true },
            appearance: {
                void: {
                    character: " ", foreground: null,
                    background: "#000000", opacity: 1,
                },
                unexplored: {
                    character: "?", foreground: "#545454",
                    background: "#000000", opacity: 1,
                },
                explored: { opacity: 0.45 },
                visible: { opacity: 1 },
                wall: {
                    character: "#", foreground: "#e9ff00",
                    background: "#000000", opacity: 1,
                },
                floor: {
                    character: ".", foreground: "#999999",
                    background: "#000000", opacity: 1,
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

const createWorldSensoryDefaults = () => ({
    sight: {
        detectableThreshold: 0.2,
        clearThreshold: 0.7,
    },
    hearing: {
        defaultTurnFactor: 0.85,
        defaultWallTransmission: 0.25,
        rearMuffleEnabled: true,
    },
});

const normalizeWorldSoundDefinition = (definition, hearing) => {
    if (! definition || typeof definition !== "object" ||
        Array.isArray(definition)) {
        throw new TypeError("Invalid sound definition.");
    }
    // Development Worlds may still contain the old per-asset perception
    // fields. The propagation normalizer accepts but drops them, so saving
    // writes only intrinsic source/spatial properties.
    const spatial = TardQuestHearingSettings.normalizeSpatial(
        definition.spatial ?? {}, hearing
    );
    const rawTags = definition.tags ?? [];
    const tags = TardQuestHearingSettings?.normalizeTags
        ? TardQuestHearingSettings.normalizeTags(rawTags)
        : (() => {
            if (! Array.isArray(rawTags) || rawTags.some(tag =>
                typeof tag !== "string" || tag.trim() === "")) {
                throw new TypeError("Sound tags must be non-empty strings.");
            }
            return [...new Set(rawTags.map(tag => tag.trim()))];
        })();
    const normalized = structuredClone(definition);
    normalized.tags = tags;
    normalized.spatial = spatial;
    delete normalized.recognition;
    return normalized;
};

/**
 * World data and structures for TardQuest
 */
const World = {
    // Development schema. Version 0 intentionally carries no compatibility
    // guarantee; fixtures and authored packages move forward with the code.
    dataFormatVersion: 0,
    lastLoadError: null,

    // Stable identity used to associate runtime save records with this world.
    id: createTardQuestWorldId(),

    // Name of the world
    name: "Unknown World",

    /* Array of objects consisting of world authors and roles, eg:
     * [{
     *     name: "Worldbuilder Bob",
     *     contactMethods: [{ type: "email", value: "bob@worldbuilder.fake" }],
     *     roles: ["art", "code"],
     *     notes: "Rip the system!"
     * }] */
    authors: [],

    // Enticing text to make someone want to play this world
    description: "",

    // Optional shared Image used for this World’s 16:9 overview artwork.
    splashImageId: null,

    /* Array of objects explaining the latest changes, eg:
     * [{
     *     date: "2026-08-30T15:24:14.053Z",
     *     summary: "Initialized World",
     *     description: "- Created the game and its levels"
     * }] */
    changelog: [],

    // Arbitrary tags used to find and categorize the world
    tags: new Set(),

    // Declarative defaults consulted before the optional savePlan script.
    savePolicy: {
        manual: true,
        quick: false,
        automaticSlots: 0,
    },

    playerCapabilities: { canOpenInventory: true },
    normalizePlayerCapabilities(value = {}) {
        if (!value || typeof value !== "object" || Array.isArray(value) ||
            Object.keys(value).some(key => key !== "canOpenInventory") ||
            Object.hasOwn(value, "canOpenInventory") && typeof value.canOpenInventory !== "boolean") {
            throw new TypeError("Player inventory access must be a boolean.");
        }
        return {canOpenInventory: value.canOpenInventory ?? true};
    },

    minimap: createWorldMinimapDefaults(),
    sensory: createWorldSensoryDefaults(),

    soundEffectDefinitions: {},
    musicDefinitions: {},
    viewportOverlayDefinitions: {},
    imageDefinitions: {},
    spriteDefinitions: {},
    portraitDefinitions: {},
    textureDefinitions: {},
    backgroundDefinitions: {},
    persuasionQualityDefinitions: {},
    utteranceDefinitions: {},
    entityDefinitions: {},
    questDefinitions: {},
    spriteEffectDefinitions: {},
    battlePresentationDefinitions: {},
    battlePresentationDefaults: WorldBattleSchema.normalizeDefaults(),
    playerEntityDefinitionId: null,
    moveDefinitions: {},
    statusEffectDefinitions: {},
    combatRules: WorldCombatAccuracy.normalizeRules(),
    statusRules: { coreStatCaps: {}, traitCaps: {} },
    partyMemberDefinitions: {},
    partyConfigurationDefinitions: {},
    playerPartyMemberDefinitionId: null,
    itemDefinitions: {},
    weaponDefinitions: {},
    armorDefinitions: {},
    ringDefinitions: {},
    regions: [],
    maps: [],
    startingLocation: null,
    scripts: ObjectScripts.create(),
    scriptPrograms: new BAStardProgramCache(),

    clear: function() {
        this.lastLoadError = null;
        this.id = createTardQuestWorldId();
        this.name = "Unknown World";
        this.authors = [];
        this.description = "";
        this.splashImageId = null;
        this.changelog = [];
        this.tags = new Set();
        this.savePolicy = this.createSavePolicy();
        this.playerCapabilities = this.normalizePlayerCapabilities();
        this.minimap = createWorldMinimapDefaults();
        this.sensory = createWorldSensoryDefaults();
        this.soundEffectDefinitions = {};
        this.musicDefinitions = {};
        this.viewportOverlayDefinitions = {};
        this.imageDefinitions = {};
        this.spriteDefinitions = {};
        this.portraitDefinitions = {};
        this.textureDefinitions = {};
        this.backgroundDefinitions = {};
        this.persuasionQualityDefinitions = {};
        this.utteranceDefinitions = {};
        this.entityDefinitions = {};
        this.questDefinitions = {};
        this.spriteEffectDefinitions = {};
        this.battlePresentationDefinitions = {};
        this.battlePresentationDefaults = WorldBattleSchema.normalizeDefaults();
        this.playerEntityDefinitionId = null;
        this.moveDefinitions = {};
        this.statusEffectDefinitions = {};
        this.combatRules = WorldCombatAccuracy.normalizeRules();
        this.statusRules = { coreStatCaps: {}, traitCaps: {} };
        this.partyMemberDefinitions = {};
        this.partyConfigurationDefinitions = {};
        this.playerPartyMemberDefinitionId = null;
        this.itemDefinitions = {};
        this.weaponDefinitions = {};
        this.armorDefinitions = {};
        this.ringDefinitions = {};
        this.regions = [];
        this.maps = [];
        this.startingLocation = null;
        this.scripts = ObjectScripts.create();
        this.scriptPrograms.clear();
    },

    initialize: function(worldData) {
        return this.fromData(worldData);
    },

    fromData: function(worldData) {
        this.lastLoadError = null;
        const requestedFormatVersion = worldData?.formatVersion;
        if (requestedFormatVersion !== this.dataFormatVersion) {
            this.lastLoadError =
                `Unsupported World format version: ${String(
                    requestedFormatVersion
                )}. Expected development format version: ` +
                `${this.dataFormatVersion}.`;
            console.error(this.lastLoadError);
            return false;
        }
        if (typeof worldData?.name !== "string") {
            console.error("🌐 World has no name", { worldData });
            return false;
        }
        worldData = structuredClone(worldData);

        const id = worldData.id ?? createTardQuestWorldId();
        if (typeof id !== "string" ||
            ! /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/.test(id)) {
            console.error("World has an invalid internal ID", { id });
            return false;
        }

        const isRecord = value =>
            value !== null &&
            typeof value === "object" &&
            ! Array.isArray(value);

        let savePolicy, playerCapabilities;
        try {
            savePolicy = this.normalizeSavePolicy(worldData.savePolicy);
            playerCapabilities = this.normalizePlayerCapabilities(worldData.playerCapabilities);
        } catch (error) {
            this.lastLoadError = error.message;
            console.error("World has invalid gameplay configuration", error);
            return false;
        }

        let minimap;
        try {
            minimap = typeof MinimapConfiguration !== "undefined"
                ? MinimapConfiguration.normalize(worldData.minimap ?? {})
                : structuredClone(worldData.minimap ??
                    createWorldMinimapDefaults());
        } catch (error) {
            console.error("World has invalid minimap configuration", error);
            return false;
        }

        let sensory;
        try {
            const requestedSight = worldData.sensory?.sight ??
                createWorldSensoryDefaults().sight;
            const sight = TardQuestSightSettings
                ? TardQuestSightSettings.normalizeThresholds(requestedSight)
                : (() => {
                    const detectableThreshold = Number(
                        requestedSight.detectableThreshold
                    );
                    const clearThreshold = Number(
                        requestedSight.clearThreshold
                    );
                    if (! Number.isFinite(detectableThreshold) ||
                        ! Number.isFinite(clearThreshold) ||
                        detectableThreshold < 0 || detectableThreshold > 1 ||
                        clearThreshold < 0 || clearThreshold > 1 ||
                        clearThreshold <= detectableThreshold) {
                        throw new TypeError("Invalid sight thresholds.");
                    }
                    return { detectableThreshold, clearThreshold };
                })();
            const hearing = TardQuestHearingSettings
                ? TardQuestHearingSettings.normalizeDefaults(
                    worldData.sensory?.hearing
                )
                : createWorldSensoryDefaults().hearing;
            sensory = { sight, hearing };
        } catch (error) {
            console.error("World has invalid sensory configuration", error);
            return false;
        }

        let imageDefinitions;
        try {
            const authoredImages = worldData.imageDefinitions ?? {};
            if (! WorldImageSchema && Object.keys(authoredImages).length) {
                throw new Error("ImageAssetSchema is not loaded.");
            }
            imageDefinitions = WorldImageSchema
                ? WorldImageSchema.normalizeCollection(authoredImages)
                : {};
            WorldImageSchema?.assertReferences({
                ...worldData, imageDefinitions,
            });
        } catch (error) {
            this.lastLoadError = error.message;
            console.error("World has invalid Image definitions", error);
            return false;
        }
        const spriteDefinitions = isRecord(worldData.spriteDefinitions)
            ? structuredClone(worldData.spriteDefinitions)
            : {};
        const portraitDefinitions = isRecord(worldData.portraitDefinitions)
            ? structuredClone(worldData.portraitDefinitions)
            : {};
        const textureDefinitions = isRecord(worldData.textureDefinitions)
            ? structuredClone(worldData.textureDefinitions)
            : {};
        // Normalize background image references against the incoming pool.
        const previousImages = this.imageDefinitions;
        this.imageDefinitions = imageDefinitions;
        let backgroundDefinitions;
        try {
            const authoredBackgrounds = isRecord(worldData.backgroundDefinitions)
                ? worldData.backgroundDefinitions
                : {};
            backgroundDefinitions = Object.fromEntries(Object.entries(
                authoredBackgrounds
            ).map(([key, definition]) => {
                if (definition?.id !== key) {
                    throw new TypeError(
                        `Background ${key} has a mismatched ID.`
                    );
                }
                return [key, this.normalizeBackgroundDefinition(definition)];
            }));
        } catch (error) {
            this.imageDefinitions = previousImages;
            console.error("World has invalid background definitions", error);
            return false;
        }
        this.imageDefinitions = previousImages;
        try {
            WorldImageSchema?.assertConsumers?.({
                textureDefinitions, backgroundDefinitions,
                portraitDefinitions, imageDefinitions,
            });
        } catch (error) {
            this.lastLoadError = error.message;
            console.error("World has invalid Image consumers", error);
            return false;
        }

        let questDefinitions;
        try {
            const authored = worldData.questDefinitions ?? {};
            if (!isRecord(authored)) {
                throw new TypeError("Quest definitions must be an object.");
            }
            questDefinitions = Object.fromEntries(Object.entries(authored)
                .map(([id, definition]) => {
                    if (definition?.id !== id) {
                        throw new TypeError(`Quest ${id} has a mismatched ID.`);
                    }
                    return [id, WorldQuestSchema.normalize(definition)];
                }));
        } catch (error) {
            this.lastLoadError = error.message;
            console.error("World has invalid quest definitions", error);
            return false;
        }

        let spriteEffectDefinitions;
        let battlePresentationDefinitions;
        let battlePresentationDefaults;
        try {
            const normalizeCollection = (value, label, normalize) => {
                if (!WorldBattleSchema.isRecord(value)) {
                    throw new TypeError(`${label} must be an object.`);
                }
                return Object.fromEntries(Object.entries(value).map(
                    ([id, definition]) => {
                        if (definition?.id !== id) {
                            throw new TypeError(`${label} ID mismatch: ${id}`);
                        }
                        return [id, normalize.call(WorldBattleSchema,
                            definition)];
                    }));
            };
            spriteEffectDefinitions = normalizeCollection(
                worldData.spriteEffectDefinitions ?? {}, "Sprite Effects",
                WorldBattleSchema.normalizeEffect);
            battlePresentationDefinitions = normalizeCollection(
                worldData.battlePresentationDefinitions ?? {},
                "Battle Presentations", WorldBattleSchema.normalizePresentation);
            battlePresentationDefaults = WorldBattleSchema.normalizeDefaults(
                worldData.battlePresentationDefaults);
        } catch (error) {
            this.lastLoadError = error.message;
            console.error("World has invalid battle presentations", error);
            return false;
        }

        let persuasionQualityDefinitions;
        let utteranceDefinitions;
        try {
            const authoredQualities = worldData.persuasionQualityDefinitions ??
                {};
            if (! isRecord(authoredQualities)) {
                throw new TypeError(
                    "Persuasion quality definitions must be an object."
                );
            }
            persuasionQualityDefinitions = Object.fromEntries(Object.entries(
                authoredQualities
            ).map(([key, definition]) => {
                if (definition?.id !== key) {
                    throw new TypeError(
                        `Persuasion quality ${key} has a mismatched ID.`
                    );
                }
                return [key,
                    this.normalizePersuasionQualityDefinition(definition)];
            }));

            const authoredUtterances = worldData.utteranceDefinitions ?? {};
            if (! isRecord(authoredUtterances)) {
                throw new TypeError("Utterance definitions must be an object.");
            }
            utteranceDefinitions = Object.fromEntries(Object.entries(
                authoredUtterances
            ).map(([key, definition]) => {
                if (definition?.id !== key) {
                    throw new TypeError(
                        `Utterance ${key} has a mismatched ID.`
                    );
                }
                return [key, this.normalizeUtteranceDefinition(
                    definition,
                    persuasionQualityDefinitions
                )];
            }));
        } catch (error) {
            console.error("World has invalid persuasion vocabulary", error);
            return false;
        }

        if (Object.hasOwn(worldData, "spriteSheetDefinitions") ||
            (worldData.spriteDefinitions !== undefined &&
                ! isRecord(worldData.spriteDefinitions))) return false;
        const spriteErrors = WorldSpriteSchema.worldErrors({
            spriteDefinitions, imageDefinitions,
        });
        if (spriteErrors.length) {
            this.lastLoadError = spriteErrors.join("\n");
            console.error("World has invalid sprites", spriteErrors);
            return false;
        }
        for (const [id, definition] of Object.entries(spriteDefinitions)) {
            const valid = isRecord(definition) && definition.id === id &&
                this.isDefinitionId(id) &&
                this.isViewportPresentation(definition.viewportPresentation);
            if (! valid) {
                console.error("World has invalid sprite presentation data.", {
                    id, definition,
                });
                return false;
            }
        }

        if (! isRecord(worldData.entityDefinitions)) {
            console.error(
                "🌐 World has no entity definitions",
                { worldData }
            );
            return false;
        }

        if (! isRecord(worldData.partyMemberDefinitions)) {
            console.error(
                "🌐 World has no party member definitions",
                { worldData }
            );
            return false;
        }

        const viewportOverlays = worldData.viewportOverlayDefinitions === undefined
            ? {} : worldData.viewportOverlayDefinitions;
        if (! isRecord(viewportOverlays)) {
            return false;
        }
        for (const [id, definition] of Object.entries(viewportOverlays)) {
            const valid = this.isViewportOverlayDefinition(definition) &&
                definition.id === id;
            if (! valid) {
                console.error("World has invalid viewport overlay data.");
                return false;
            }
        }

        let scripts;
        let entityDefinitions;
        let moveDefinitions;
        let statusEffectDefinitions;
        let statusRules;
        let combatRules;
        let partyMemberDefinitions;
        let partyConfigurationDefinitions;
        try {
            const statuses = worldData.statusEffectDefinitions ?? {};
            if (! this.isRecord(statuses)) throw new TypeError("Status Effects must be an object.");
            statusEffectDefinitions = Object.fromEntries(Object.entries(statuses).map(([key, d]) => {
                if (d?.id !== key) throw new TypeError("Status Effect key must match its ID.");
                return [key, WorldStatuses.normalize(d)];
            }));
            combatRules = WorldCombatAccuracy.normalizeRules(worldData.combatRules);
            statusRules = WorldStatuses ? WorldStatuses.normalizeRules(worldData.statusRules) : { coreStatCaps: {}, traitCaps: {} };
            const moves = worldData.moveDefinitions ?? {};
            if (! this.isRecord(moves)) throw new TypeError("Move Definitions must be an object.");
            moveDefinitions = Object.fromEntries(Object.entries(moves).map(([key, definition]) => {
                if (definition?.id !== key) throw new TypeError("Move definition key must match its ID.");
                return [key, this.normalizeMoveDefinition(definition)];
            }));
            scripts = ObjectScripts.fromData(worldData.scripts, "world.scripts");
            entityDefinitions = ObjectScripts.copyDefinitions(
                worldData.entityDefinitions, "entityDefinitions"
            );
            partyMemberDefinitions = ObjectScripts.copyDefinitions(
                worldData.partyMemberDefinitions, "partyMemberDefinitions"
            );
            entityDefinitions = Object.fromEntries(Object.entries(
                entityDefinitions
            ).map(([key, definition]) => {
                if (definition.id !== key) {
                    throw new TypeError(
                        `Entity definition ${key} has a mismatched ID.`
                    );
                }
                return [key, this.normalizeEntityDefinition(
                    definition,
                    persuasionQualityDefinitions
                )];
            }));
            partyMemberDefinitions = Object.fromEntries(Object.entries(
                partyMemberDefinitions
            ).map(([key, definition]) => {
                if (definition.id !== key) {
                    throw new TypeError(
                        `Party member definition ${key} has a mismatched ID.`
                    );
                }
                return [key, this.normalizePartyMemberDefinition(
                    definition,
                    persuasionQualityDefinitions, moveDefinitions
                )];
            }));
            const authoredPartyConfigurations =
                worldData.partyConfigurationDefinitions ?? {};
            if (! isRecord(authoredPartyConfigurations)) {
                throw new TypeError(
                    "Party configuration definitions must be an object."
                );
            }
            partyConfigurationDefinitions = Object.fromEntries(
                Object.entries(authoredPartyConfigurations).map(
                    ([key, definition]) => {
                        if (definition?.id !== key) {
                            throw new TypeError(
                                `Party configuration ${key} has a mismatched ID.`
                            );
                        }
                        return [key, this.normalizePartyConfigurationDefinition(
                            definition, partyMemberDefinitions, null, moveDefinitions
                        )];
                    }
                )
            );
            for (const definition of Object.values(entityDefinitions)) {
                if (definition.partyConfigurationId !== undefined &&
                    definition.partyConfigurationId !== null &&
                    ! partyConfigurationDefinitions[
                        definition.partyConfigurationId]) {
                    throw new TypeError(
                        `Entity ${definition.id} references a missing party ` +
                        `configuration: ${definition.partyConfigurationId}.`
                    );
                }
                const configuration = partyConfigurationDefinitions[
                    definition.partyConfigurationId];
                const maximum = definition.maxPartyMembers ??
                    GameMap.maximumPartyMembers;
                if (configuration?.variants.some(variant =>
                    variant.members.length > maximum)) {
                    throw new TypeError(
                        `Party configuration ${configuration.id} exceeds ` +
                        `entity ${definition.id}'s party limit.`
                    );
                }
            }
        } catch (error) {
            console.error("World has invalid definition data", error);
            return false;
        }
        const requestedPlayerDefinitionId =
            worldData.playerPartyMemberDefinitionId === undefined
                ? (partyMemberDefinitions.player ? "player" : null)
                : worldData.playerPartyMemberDefinitionId;
        if (requestedPlayerDefinitionId !== null &&
            (typeof requestedPlayerDefinitionId !== "string" ||
                ! partyMemberDefinitions[requestedPlayerDefinitionId])) {
            console.error("World has an invalid player party member definition.");
            return false;
        }
        const requestedPlayerEntityDefinitionId =
            worldData.playerEntityDefinitionId === undefined
                ? (entityDefinitions.player ? "player" : null)
                : worldData.playerEntityDefinitionId;
        if (requestedPlayerEntityDefinitionId !== null &&
            (typeof requestedPlayerEntityDefinitionId !== "string" ||
                ! entityDefinitions[requestedPlayerEntityDefinitionId])) {
            console.error("World has an invalid player entity definition.");
            return false;
        }
        const inventoryDefinitionCollections = [
            ["itemDefinitions", "item"],
            ["weaponDefinitions", "weapon"],
            ["armorDefinitions", "armor"],
            ["ringDefinitions", "ring"],
        ];
        const inventoryDefinitions = {};

        for (const [ property, label ] of inventoryDefinitionCollections) {
            const definitions = worldData[property];
            if (definitions === undefined) {
                inventoryDefinitions[property] = {};
                continue;
            }

            if (! isRecord(definitions)) {
                console.error(
                    `🌐 World ${label} definitions must be an object`,
                    { worldData }
                );
                return false;
            }

            const normalized = {};
            for (const [ key, definition ] of Object.entries(definitions)) {
                if (! isRecord(definition)) {
                    console.error(
                        `🌐 World has an invalid ${label} definition`,
                        { key, definition }
                    );
                    return false;
                }

                const id = definition.id ?? key;
                if (! this.isInventoryDefinitionId(id) || id !== key) {
                    console.error(
                        `🌐 World has an invalid ${label} definition ID`,
                        { key, definition }
                    );
                    return false;
                }

                try {
                    normalized[id] = this.normalizeInventoryDefinition({
                        ...definition, id,
                    }, label);
                } catch (error) {
                    console.error(error.message);
                    return false;
                }
            }

            inventoryDefinitions[property] = normalized;
        }

        try {
            partyConfigurationDefinitions = Object.fromEntries(
                Object.entries(partyConfigurationDefinitions).map(
                    ([id, definition]) => [id,
                        this.normalizePartyConfigurationDefinition(
                            definition,
                            partyMemberDefinitions,
                            inventoryDefinitions, moveDefinitions
                        )]
                )
            );
        } catch (error) {
            console.error("World has invalid party configuration inventory",
                error);
            return false;
        }

        let soundEffectDefinitions;
        try {
            soundEffectDefinitions = Object.fromEntries(Object.entries(
                isRecord(worldData.soundEffectDefinitions)
                    ? worldData.soundEffectDefinitions : {}
            ).map(([key, definition]) => {
                if (definition?.id !== key || !this.isDefinitionId(key))
                    throw new TypeError("Invalid Sound Effect ID.");
                return [key, normalizeWorldSoundDefinition(definition, sensory.hearing)];
            }));
        } catch (error) {
            this.lastLoadError = error.message;
            console.error("World has invalid spatial sound data", error);
            return false;
        }
        try {
            WorldBattleSchema.validateReferences({
                spriteEffectDefinitions,
                soundEffectDefinitions,
                battlePresentationDefinitions,
                battlePresentationDefaults,
                viewportOverlayDefinitions: viewportOverlays,
                partyMemberDefinitions,
                weaponDefinitions: inventoryDefinitions.weaponDefinitions,
                moveDefinitions,
            });
        } catch (error) {
            this.lastLoadError = error.message;
            console.error("World has invalid battle presentation references", error);
            return false;
        }

        if (! Array.isArray(worldData?.regions)) {
            console.error("🌐 World regions must be an array", { worldData });
            return false;
        }

        if (! Array.isArray(worldData?.maps)) {
            console.error("🌐 World maps must be an array", worldData);
            return false;
        }

        const regionIds = new Set();
        const regionsAreValid = worldData.regions.every(region => {
            const regionIsValid =
                isRecord(region) &&
                typeof region.id === "string" &&
                region.id !== "" &&
                ! regionIds.has(region.id) &&
                typeof region.name === "string";

            if (regionIsValid) {
                regionIds.add(region.id);
            }

            return regionIsValid;
        });
        if (! regionsAreValid) {
            console.error("🌐 World has invalid regions", { worldData });
            return false;
        }

        let regions;
        try {
            regions = worldData.regions.map(region =>
                ObjectScripts.copyOwner(region, `region:${region.id}`)
            );
        } catch (error) {
            console.error("World has invalid region script data", error);
            return false;
        }

        const mapIds = new Set();
        const maps = [];
        for (const mapData of worldData.maps) {
            const gameMap = GameMap.fromData(mapData);
            const mapIsValid =
                gameMap !== null &&
                typeof gameMap.id === "string" &&
                ! mapIds.has(gameMap.id) &&
                regionIds.has(gameMap.regionId);
            if (! mapIsValid) {
                console.error("🌐 World has an invalid map", { mapData });
                return false;
            }

            mapIds.add(gameMap.id);
            maps.push(gameMap);
        }

        for (const gameMap of maps) {
            for (const placement of gameMap.entityPlacements) {
                try {
                    for (const assignment of placement.party ?? []) {
                        if (Object.hasOwn(assignment.overrides ?? {}, "learnedMoves")) {
                            WorldMemberMoves.normalize(assignment.overrides.learnedMoves, moveDefinitions);
                        }
                    }
                } catch (error) {
                    this.lastLoadError = error.message;
                    return false;
                }
                const entity = entityDefinitions[placement.definitionId];
                const configurationId = Object.hasOwn(
                    placement, "partyConfigurationId")
                    ? placement.partyConfigurationId
                    : entity?.partyConfigurationId ?? null;
                const configuration = partyConfigurationDefinitions[
                    configurationId];
                if (configurationId !== null && ! configuration) {
                    console.error(
                        "World has a dangling placement party configuration.",
                        { mapId: gameMap.id, placementId: placement.id,
                            configurationId }
                    );
                    return false;
                }
                const maximum = entity?.maxPartyMembers ??
                    GameMap.maximumPartyMembers;
                if (configuration?.variants.some(variant =>
                    variant.members.length > maximum)) {
                    console.error(
                        "Placement party configuration exceeds its entity limit.",
                        { mapId: gameMap.id, placementId: placement.id,
                            configurationId }
                    );
                    return false;
                }
                if (placement.partyVariantId !== null &&
                    placement.partyVariantId !== undefined &&
                    ! (placement.overrideParty === true &&
                        configurationId === null) &&
                    ! configuration?.variants.some(variant =>
                    variant.id === placement.partyVariantId)) {
                    console.error(
                        "World has a dangling placement party variant.",
                        { mapId: gameMap.id, placementId: placement.id,
                            variantId: placement.partyVariantId }
                    );
                    return false;
                }
            }
        }

        const requestedStart = worldData.startingLocation ?? null;
        const startMap = requestedStart === null ? maps[0] :
            maps.find(gameMap => gameMap.id === requestedStart.mapId);
        const validStart = requestedStart === null ||
            isRecord(requestedStart) && startMap &&
            (requestedStart.entranceId === null ||
                requestedStart.entranceId === undefined ||
                startMap.getEntrance(requestedStart.entranceId) !== null);
        if (! validStart) {
            console.error("World has an invalid starting location");
            return false;
        }

        const tags = Array.isArray(worldData.tags)
            ? worldData.tags.filter(tag => typeof tag === "string")
            : [];

        this.id = id;
        this.name = worldData.name;
        this.authors = Array.isArray(worldData.authors)
            ? structuredClone(worldData.authors)
            : [];
        this.description = typeof worldData.description === "string"
            ? worldData.description
            : "";
        this.splashImageId = typeof worldData.splashImageId === "string"
            ? worldData.splashImageId : null;
        this.changelog = Array.isArray(worldData.changelog)
            ? structuredClone(worldData.changelog)
            : [];
        this.tags = new Set(tags);
        this.savePolicy = savePolicy;
        this.playerCapabilities = playerCapabilities;
        this.minimap = minimap;
        this.sensory = sensory;
        this.soundEffectDefinitions = soundEffectDefinitions;
        this.musicDefinitions = isRecord(worldData.musicDefinitions)
            ? structuredClone(worldData.musicDefinitions)
            : {};
        const normalizedOverlays = Object.fromEntries(Object.entries(
            viewportOverlays).map(([id, definition]) => [id, {
                ...definition,
                cues: (definition.cues ?? []).map(cue => ({
                    event: cue.event, startMs: cue.startMs,
                })),
            }]));
        this.viewportOverlayDefinitions = ObjectScripts.copyDefinitions(
            normalizedOverlays, "viewportOverlayDefinitions");
        this.imageDefinitions = imageDefinitions;
        this.spriteDefinitions = spriteDefinitions;
        this.portraitDefinitions = portraitDefinitions;
        this.textureDefinitions = textureDefinitions;
        this.backgroundDefinitions = backgroundDefinitions;
        this.persuasionQualityDefinitions = persuasionQualityDefinitions;
        this.utteranceDefinitions = utteranceDefinitions;
        this.entityDefinitions = entityDefinitions;
        this.questDefinitions = questDefinitions;
        this.spriteEffectDefinitions = spriteEffectDefinitions;
        this.battlePresentationDefinitions = battlePresentationDefinitions;
        this.battlePresentationDefaults = battlePresentationDefaults;
        this.playerEntityDefinitionId = requestedPlayerEntityDefinitionId;
        this.moveDefinitions = moveDefinitions;
        this.statusEffectDefinitions = statusEffectDefinitions;
        this.statusRules = statusRules;
        this.combatRules = combatRules;
        this.partyMemberDefinitions = partyMemberDefinitions;
        this.partyConfigurationDefinitions = partyConfigurationDefinitions;
        this.playerPartyMemberDefinitionId = requestedPlayerDefinitionId;
        this.itemDefinitions = inventoryDefinitions.itemDefinitions;
        this.weaponDefinitions = inventoryDefinitions.weaponDefinitions;
        this.armorDefinitions = inventoryDefinitions.armorDefinitions;
        this.ringDefinitions = inventoryDefinitions.ringDefinitions;
        this.regions = regions;
        this.maps = maps;
        this.startingLocation = requestedStart === null ?
            (startMap ? { mapId: startMap.id, entranceId: null } : null) :
            { mapId: startMap.id,
                entranceId: requestedStart.entranceId ?? null };
        this.scripts = scripts;
        this.scriptPrograms.clear();

        // We retain invalid source for editing and expose its diagnostics.
        for (const diagnostic of this.compileScripts().diagnostics) {
            console.warn("Script compilation failed", diagnostic);
        }

        console.log(`🌐 Loaded world ${this.name}`);
        return true;
    },

    toData: function() {
        return {
            formatVersion: this.dataFormatVersion,
            id: this.id,
            name: this.name,
            scripts: ObjectScripts.toData(this.scripts, "world.scripts"),
            authors: structuredClone(this.authors),
            description: this.description,
            splashImageId: this.splashImageId,
            changelog: structuredClone(this.changelog),
            tags: [...this.tags],
            savePolicy: structuredClone(this.savePolicy),
            playerCapabilities: this.normalizePlayerCapabilities(this.playerCapabilities),
            minimap: structuredClone(this.minimap),
            sensory: structuredClone(this.sensory),
            soundEffectDefinitions: Object.fromEntries(Object.entries(
                this.soundEffectDefinitions
            ).map(([id, definition]) => [id,
                normalizeWorldSoundDefinition(definition,
                    this.sensory.hearing)])),
            musicDefinitions: structuredClone(this.musicDefinitions),
            viewportOverlayDefinitions: ObjectScripts.copyDefinitions(
                this.viewportOverlayDefinitions, "viewportOverlayDefinitions"),
            imageDefinitions: structuredClone(this.imageDefinitions),
            spriteDefinitions: structuredClone(this.spriteDefinitions),
            portraitDefinitions: structuredClone(this.portraitDefinitions),
            textureDefinitions: structuredClone(this.textureDefinitions),
            backgroundDefinitions: structuredClone(
                this.backgroundDefinitions
            ),
            persuasionQualityDefinitions: structuredClone(
                this.persuasionQualityDefinitions
            ),
            utteranceDefinitions: structuredClone(this.utteranceDefinitions),
            entityDefinitions: ObjectScripts.copyDefinitions(
                this.entityDefinitions, "entityDefinitions"
            ),
            questDefinitions: structuredClone(this.questDefinitions),
            spriteEffectDefinitions: structuredClone(this.spriteEffectDefinitions),
            battlePresentationDefinitions: structuredClone(
                this.battlePresentationDefinitions),
            battlePresentationDefaults: structuredClone(
                this.battlePresentationDefaults),
            playerEntityDefinitionId: this.playerEntityDefinitionId,
            moveDefinitions: structuredClone(this.moveDefinitions),
            statusEffectDefinitions: structuredClone(this.statusEffectDefinitions),
            statusRules: structuredClone(this.statusRules),
            combatRules: WorldCombatAccuracy.normalizeRules(this.combatRules),
            partyMemberDefinitions: ObjectScripts.copyDefinitions(
                this.partyMemberDefinitions, "partyMemberDefinitions"
            ),
            partyConfigurationDefinitions: Object.fromEntries(
                Object.entries(this.partyConfigurationDefinitions).map(
                    ([id, definition]) => [id,
                        this.partyConfigurationDefinitionToData(definition)]
                )
            ),
            playerPartyMemberDefinitionId:
                this.playerPartyMemberDefinitionId,
            itemDefinitions: structuredClone(this.itemDefinitions),
            weaponDefinitions: structuredClone(this.weaponDefinitions),
            armorDefinitions: structuredClone(this.armorDefinitions),
            ringDefinitions: structuredClone(this.ringDefinitions),
            regions: this.regions.map(region =>
                ObjectScripts.copyOwner(region, `region:${region.id}`)
            ),
            maps: this.maps.map(gameMap => gameMap.toData()),
            startingLocation: structuredClone(this.startingLocation),
        };
    },

    createSavePolicy() {
        return {
            manual: true,
            quick: false,
            automaticSlots: 0,
        };
    },

    normalizeSavePolicy(savePolicy) {
        if (savePolicy === undefined) {
            return this.createSavePolicy();
        }
        const valid = savePolicy !== null &&
            typeof savePolicy === "object" &&
            ! Array.isArray(savePolicy) &&
            typeof savePolicy.manual === "boolean" &&
            typeof savePolicy.quick === "boolean" &&
            Number.isInteger(savePolicy.automaticSlots) &&
            savePolicy.automaticSlots >= 0 &&
            savePolicy.automaticSlots <= 10;
        if (! valid) {
            throw new TypeError(
                "Save policy requires manual and quick booleans and 0-10 " +
                "automatic slots."
            );
        }
        return {
            manual: savePolicy.manual,
            quick: savePolicy.quick,
            automaticSlots: savePolicy.automaticSlots,
        };
    },

    getCommonScriptLibraries() {
        return [{ source: this.scripts.common.source, name: "world:functions" }];
    },

    getScriptOwners() {
        const owners = [{ owner: this, path: "world" }];
        for (const region of this.regions) {
            owners.push({ owner: region, path: `region:${region.id}` });
        }
        for (const [collection, label] of [
            [this.entityDefinitions, "entityDefinition"],
            [this.partyMemberDefinitions, "partyMemberDefinition"],
            [this.moveDefinitions, "moveDefinition"],
            [this.statusEffectDefinitions, "statusEffectDefinition"],
            [this.itemDefinitions, "itemDefinition"],
            [this.weaponDefinitions, "weaponDefinition"],
            [this.armorDefinitions, "armorDefinition"],
            [this.ringDefinitions, "ringDefinition"],
            [this.viewportOverlayDefinitions, "viewportOverlay"],
        ]) {
            for (const [id, owner] of Object.entries(collection)) {
                owners.push({ owner, path: `${label}:${id}` });
            }
        }
        for (const [configurationId, configuration] of Object.entries(
            this.partyConfigurationDefinitions
        )) {
            for (const variant of configuration.variants) {
                for (const member of variant.members) {
                    owners.push({
                        owner: member,
                        path: `partyConfiguration:${configurationId}/` +
                            `variant:${variant.id}/member:${member.slotId}`,
                    });
                }
            }
        }
        for (const gameMap of this.maps) {
            const path = `map:${gameMap.id}`;
            owners.push({ owner: gameMap, path });
            for (const placement of gameMap.entityPlacements) {
                const entityPath = `${path}/entity:${placement.id}`;
                owners.push({ owner: placement, path: entityPath });
                for (const assignment of placement.party) {
                    owners.push({
                        owner: assignment,
                        path: `${entityPath}/member:${assignment.id}`,
                    });
                }
            }
        }
        return owners;
    },

    getScriptProgram(owner) {
        const entry = this.getScriptOwners().find(entry => entry.owner === owner);
        const resolvedOrigin = owner?.resolvedPartyOrigin;
        if (! entry && ! resolvedOrigin) {
            throw new Error("Script owner does not belong to this world.");
        }
        const path = entry?.path ??
            `map:${resolvedOrigin.mapId}/entity:${resolvedOrigin.placementId}` +
            `/member:${owner.id}`;
        const isMember = path.includes("/member:");
        const entityLifecycleOwner = ! isMember && (
            path.startsWith("entityDefinition:") ||
            path.includes("/entity:")
        );
        const defaults = owner.definitionId
            ? isMember ? this.getPartyMemberDefinition(owner.definitionId)
                : this.getEntityDefinition(owner.definitionId) : null;
        const defaultName = isMember && defaults
            ? `partyMemberDefinition:${defaults.id}` : null;
        return this.scriptPrograms.get(owner, path, defaults, defaultName,
            owner === this ? [] : this.getCommonScriptLibraries(), {
                mechanicsHandlers: path.startsWith("statusEffectDefinition:") ? WorldStatuses.events : [],
                synchronousHandlers: path.startsWith("statusEffectDefinition:") ? WorldStatuses.events : entityLifecycleOwner
                    ? ["mapLoad", "mapUnload", "remove", "defeat", "childEnded"] : [],
            });
    },

    setObjectScripts(owner, scripts) {
        const entry = this.getScriptOwners().find(entry => entry.owner === owner);
        if (! entry) {
            return false;
        }
        try {
            let normalized = ObjectScripts.fromData(scripts, `${entry.path}.scripts`);
            if (entry.path.startsWith("moveDefinition:")) {
                normalized = this.normalizeMoveDefinition({ ...owner, scripts: normalized }).scripts;
            }
            if (entry.path.startsWith("statusEffectDefinition:")) normalized = WorldStatuses.normalize({ ...owner, scripts: normalized }).scripts;
            owner.scripts = normalized;
        } catch (error) {
            console.error("Invalid object script data", error);
            return false;
        }
        this.scriptPrograms.invalidate(owner);
        return true;
    },

    compileScripts() {
        const entries = this.getScriptOwners().map(({ owner, path }) => ({
            owner,
            path,
            ...this.getScriptProgram(owner),
        }));
        return {
            entries,
            diagnostics: entries.flatMap(entry => entry.diagnostics),
        };
    },

    isViewportOverlayDefinition(definition) {
        const cues = definition?.cues ?? [];
        const frames = definition?.frameTimesMs ?? [];
        const validCues = Array.isArray(cues) && cues.every(cue =>
            cue && typeof cue.event === "string" &&
            /^[A-Za-z_][A-Za-z0-9_]*$/.test(cue.event) &&
            Number.isFinite(cue.startMs) && cue.startMs >= 0 &&
            (Array.isArray(frames) && (frames.length === 0 ||
                frames.some(timestampMs =>
                    Math.abs(timestampMs - cue.startMs) < 0.001))));
        const validFrames = Array.isArray(frames) && frames.every(
            (timeMs, index) => Number.isFinite(timeMs) && timeMs >= 0 &&
                (index === 0 || timeMs > frames[index - 1]));
        try {
            ObjectScripts.fromData(definition?.scripts, "viewportOverlay.scripts");
        } catch {
            return false;
        }
        const source = definition?.src;
        const safeBundledSource = typeof source === "string" &&
            /^assets\/[A-Za-z0-9_.\/-]+\.webm$/.test(source) &&
            ! source.split("/").includes("..");
        const validSource = typeof source === "string" && (
            /^data:video\/webm;base64,[A-Za-z0-9+/]+=*$/.test(source) ||
            /^blob:/.test(source) || safeBundledSource
        );
        return validCues && validFrames && this.isDefinitionId(definition?.id) &&
            typeof definition.name === "string" &&
            validSource;
    },

    getViewportOverlayDefinitions() {
        return Object.values(this.viewportOverlayDefinitions);
    },

    getViewportOverlayDefinition(id) {
        return Object.hasOwn(this.viewportOverlayDefinitions, id)
            ? this.viewportOverlayDefinitions[id] : null;
    },

    setViewportOverlayDefinition(definition) {
        if (! this.isViewportOverlayDefinition(definition)) {
            return false;
        }
        const cueNames = new Set((definition.cues ?? [])
            .map(cue => cue.event));
        const references = Object.values(
            this.battlePresentationDefinitions).filter(presentation =>
            presentation.overlayId === definition.id);
        for (const presentation of references) {
            const required = [presentation.impactEvent,
                ...(presentation.eventEffects ?? []).map(entry => entry.event)]
                .filter(Boolean);
            if (required.some(name => !cueNames.has(name))) {
                this.lastBattlePresentationError =
                    `Overlay '${definition.id}' contains a cue used by ` +
                    `'${presentation.id}'.`;
                return false;
            }
        }
        const normalized = {
            ...definition,
            cues: (definition.cues ?? []).map(cue => ({
                event: cue.event, startMs: cue.startMs,
            })),
        };
        Object.defineProperty(this.viewportOverlayDefinitions, definition.id, {
            value: ObjectScripts.copyOwner(normalized,
                `viewportOverlay:${definition.id}`), enumerable: true,
            configurable: true, writable: true,
        });
        return true;
    },

    removeViewportOverlayDefinition(id) {
        if (Object.values(this.battlePresentationDefinitions).some(
            definition => definition.overlayId === id)) {
            this.lastBattlePresentationError =
                "This overlay is used by a Battle Presentation.";
            return false;
        }
        if (! Object.hasOwn(this.viewportOverlayDefinitions, id)) {
            return false;
        }
        delete this.viewportOverlayDefinitions[id];
        return true;
    },

    getSoundEffectDefinitions() {
        return Object.values(this.soundEffectDefinitions);
    },

    getSoundEffectDefinition(id) {
        return Object.hasOwn(this.soundEffectDefinitions, id)
            ? this.soundEffectDefinitions[id]
            : null;
    },

    setSoundEffectDefinition(definition) {
        if (! this.isDefinitionId(definition?.id)) {
            return false;
        }
        let normalized;
        try {
            normalized = normalizeWorldSoundDefinition(
                definition, this.sensory.hearing
            );
        } catch {
            return false;
        }
        Object.defineProperty(this.soundEffectDefinitions, definition.id, {
            value: normalized,
            enumerable: true,
            configurable: true,
            writable: true,
        });
        return true;
    },

    getBattlePresentationSoundReferences(id) {
        return Object.values(this.battlePresentationDefinitions).flatMap(owner =>
            WorldBattleSchema.outcomes.map(outcome => outcome + "SoundId")
                .filter(field => owner[field] === id).map(field => ({ owner, field })));
    },

    renameSoundEffectDefinition(id, newId) {
        const definition = this.getSoundEffectDefinition(id);
        if (!definition || !this.isDefinitionId(newId) || (id !== newId && this.getSoundEffectDefinition(newId))) return false;
        if (id === newId) return true;
        if (!this.setSoundEffectDefinition({ ...definition, id: newId })) return false;
        for (const { owner, field } of this.getBattlePresentationSoundReferences(id))
            owner[field] = newId;
        delete this.soundEffectDefinitions[id];
        return true;
    },

    removeSoundEffectDefinition(id) {
        if (! Object.hasOwn(this.soundEffectDefinitions, id) ||
            this.getBattlePresentationSoundReferences(id).length) {
            return false;
        }
        delete this.soundEffectDefinitions[id];
        return true;
    },

    getMusicDefinitions() {
        return Object.values(this.musicDefinitions);
    },

    getMusicDefinition(id) {
        return Object.hasOwn(this.musicDefinitions, id)
            ? this.musicDefinitions[id]
            : null;
    },

    setMusicDefinition(definition) {
        if (! this.isDefinitionId(definition?.id)) {
            return false;
        }
        Object.defineProperty(this.musicDefinitions, definition.id, {
            value: structuredClone(definition),
            enumerable: true,
            configurable: true,
            writable: true,
        });
        return true;
    },

    removeMusicDefinition(id) {
        if (! Object.hasOwn(this.musicDefinitions, id)) {
            return false;
        }
        delete this.musicDefinitions[id];
        return true;
    },

    getSpriteDefinition(id) {
        return Object.hasOwn(this.spriteDefinitions, id) ? this.spriteDefinitions[id] : null;
    },

    renameSpriteDefinition(id, newId) {
        return this.renameImageDefinition("sprite", id, newId);
    },

    renamePortraitDefinition(id, newId) {
        return this.renameImageDefinition("portrait", id, newId);
    },

    renameImageDefinition(type, id, newId) {
        const collection = type === "sprite"
            ? this.spriteDefinitions
            : this.portraitDefinitions;
        if (! Object.hasOwn(collection, id) ||
            ! this.isDefinitionId(newId)) {
            return false;
        }
        if (id === newId) {
            return true;
        }
        if (Object.hasOwn(collection, newId)) {
            return false;
        }

        const scriptEdits = type === "sprite" ? this.getSpriteRenameScriptEdits(id, newId) : [];
        Object.defineProperty(collection, newId, { value: { ...structuredClone(collection[id]), id: newId },
            enumerable: true, configurable: true, writable: true });
        delete collection[id];

        const visitedImageOwners = new WeakSet();
        const updateReferences = owner => {
            if (! owner || typeof owner !== "object" || visitedImageOwners.has(owner)) {
                return;
            }
            visitedImageOwners.add(owner);
            const properties = type === "sprite"
                ? ["spriteId", "battleSpriteId"]
                : ["portraitId"];
            for (const property of properties) {
                if (owner[property] === id) {
                    owner[property] = newId;
                }
            }
            if (type === "sprite" && Array.isArray(owner.spriteIds)) {
                owner.spriteIds = owner.spriteIds.map(spriteId =>
                    spriteId === id ? newId : spriteId
                );
            }
            if (type === "portrait" && owner.portrait?.name === id) {
                owner.portrait.name = newId;
            }
            for (const value of Object.values(owner)) {
                if (value && typeof value === "object") updateReferences(value);
            }
        };

        for (const owner of [
            ...this.getEntityDefinitions(),
            ...this.getPartyMemberDefinitions(),
        ]) {
            updateReferences(owner);
        }
        for (const gameMap of this.maps) {
            for (const placement of gameMap.entityPlacements ?? []) {
                updateReferences(placement.properties);
                for (const assignment of placement.party ?? []) {
                    updateReferences(assignment.overrides);
                }
            }
        }
        updateReferences(this.partyConfigurationDefinitions);
        updateReferences(this.viewportOverlayDefinitions);
        updateReferences(this.spriteDefinitions);
        for (const { unit, source } of scriptEdits) unit.source = source;
        if (scriptEdits.length) this.scriptPrograms.clear();
        if (type === "portrait") {
            for (const portrait of Object.values(
                this.portraitDefinitions
            )) {
                if (portrait.nextAnimation === id) {
                    portrait.nextAnimation = newId;
                }
            }
        }
        return true;
    },

    getSpriteRenameScriptEdits(id, newId) {
        const units = new Map();
        for (const { owner, path } of this.getScriptOwners()) {
            if (owner.scripts?.common) units.set(`${path}:functions`, owner.scripts.common);
            for (const [event, unit] of Object.entries(owner.scripts?.events ?? {})) {
                units.set(path.startsWith("viewportOverlay:") ? `${path}:event:${event}` : `${path}:${event}`, unit);
            }
        }
        const byUnit = new Map();
        for (const reference of this.getMoveScriptReferences(id, "sprite")) {
            const unit = units.get(reference.source?.name);
            if (! unit) continue;
            if (! byUnit.has(unit)) byUnit.set(unit, new Map());
            byUnit.get(unit).set(reference.source.start, reference.source.end);
        }
        return [...byUnit].map(([unit, spans]) => {
            let source = unit.source;
            for (const [start, end] of [...spans].sort((a, b) => b[0] - a[0])) {
                source = source.slice(0, start) + JSON.stringify(newId) + source.slice(end);
            }
            return { unit, source };
        });
    },

    getSpriteDefinitions() {
        return Object.values(this.spriteDefinitions);
    },

    isViewportPresentation(layout) {
        return WorldSpriteSchema.isViewportPresentation(layout);
    },

    getImageDefinition(id) {
        return Object.hasOwn(this.imageDefinitions, id)
            ? this.imageDefinitions[id] : null;
    },

    getImageDefinitions() {
        return Object.values(this.imageDefinitions);
    },

    getImageUsages(id) {
        return WorldImageSchema.usages(this, id);
    },

    setImageDefinition(definition) {
        let normalized;
        try {
            normalized = WorldImageSchema.normalize(definition);
        } catch (error) {
            this.lastImageError = error.message;
            return false;
        }
        Object.defineProperty(this.imageDefinitions, normalized.id, {
            value: normalized,
            enumerable: true,
            configurable: true,
            writable: true,
        });
        this.lastImageError = null;
        return true;
    },

    renamePoolImageDefinition(id, newId) {
        if (! Object.hasOwn(this.imageDefinitions, id) ||
            id === newId || ! this.isDefinitionId(newId) ||
            Object.hasOwn(this.imageDefinitions, newId)) {
            return false;
        }
        const original = this.imageDefinitions[id];
        let renamed;
        try {
            renamed = WorldImageSchema.normalize({
                ...original, id: newId,
            });
        } catch (error) {
            this.lastImageError = error.message;
            return false;
        }
        Object.defineProperty(this.imageDefinitions, newId, {
            value: renamed,
            enumerable: true,
            configurable: true,
            writable: true,
        });
        delete this.imageDefinitions[id];
        const rename = value => {
            if (! value || typeof value !== "object") {
                return;
            }
            if (value.imageId === id) {
                value.imageId = newId;
            }
            for (const [key, child] of Object.entries(value)) {
                if (key !== "imageId") {
                    rename(child);
                }
            }
        };
        for (const name of [
            "textureDefinitions", "backgroundDefinitions",
            "portraitDefinitions", "spriteDefinitions",
        ]) {
            rename(this[name]);
        }
        if (this.splashImageId === id) {
            this.splashImageId = newId;
        }
        return true;
    },

    removeImageDefinition(id) {
        if (! Object.hasOwn(this.imageDefinitions, id)) {
            return false;
        }
        const usages = this.getImageUsages(id);
        if (usages.length) {
            this.lastImageError = `Image '${id}' is used by ` +
                usages.map(usage => `${usage.type} ${usage.name}`)
                    .join(", ") + ".";
            return false;
        }
        delete this.imageDefinitions[id];
        this.lastImageError = null;
        return true;
    },

    getSpriteDefinitionErrors(definition) {
        const errors = WorldSpriteSchema.spriteErrors(definition, this.imageDefinitions);
        if (! this.isDefinitionId(definition?.id)) errors.push("Sprite requires a valid ID.");
        return errors;
    },

    assertValidSprites() {
        WorldSpriteSchema.assertWorld(this);
        for (const sprite of this.getSpriteDefinitions()) {
            if (! this.isViewportPresentation(sprite.viewportPresentation)) throw new TypeError(`Sprite ${sprite.id}: invalid viewport presentation.`);
        }
    },

    setSpriteDefinition(definition) {
        const errors = this.getSpriteDefinitionErrors(definition);
        this.lastSpriteError = errors.join("\n");
        if (errors.length) return false;
        Object.defineProperty(this.spriteDefinitions, definition.id, { value: structuredClone(definition),
            enumerable: true, configurable: true, writable: true });
        return true;
    },

    getSpriteUsages(id) {
        const usages = [];
        const visit = (value, path) => {
            if (! value || typeof value !== "object") return;
            for (const [key, child] of Object.entries(value)) {
                if ((["spriteId", "battleSpriteId"].includes(key) && child === id) ||
                    (key === "spriteIds" && Array.isArray(child) && child.includes(id))) usages.push(path);
                else if (typeof child === "object") visit(child, `${path}.${key}`);
            }
        };
        for (const key of ["entityDefinitions", "partyMemberDefinitions", "partyConfigurationDefinitions", "viewportOverlayDefinitions"]) visit(this[key], key);
        for (const map of this.maps) visit(map.entityPlacements, `map:${map.id}`);
        for (const reference of this.getMoveScriptReferences(id, "sprite")) usages.push(reference.path);
        return [...new Set(usages)];
    },

    removeSpriteDefinition(id) {
        const usages = this.getSpriteUsages(id);
        if (usages.length) {
            this.lastSpriteError = `Sprite ${id} is used by: ${usages.join(", ")}. Remove those assignments first.`;
            return false;
        }
        if (! Object.hasOwn(this.spriteDefinitions, id)) return false;
        delete this.spriteDefinitions[id];
        return true;
    },

    /** Only the Image pool stores raster sources and their dimensions. */
    resolveImageConsumer(definition) {
        if (! definition) {
            return null;
        }
        const image = this.getImageDefinition(definition.imageId);
        if (! image) {
            return definition;
        }
        return {
            ...definition,
            src: image.src,
            width: image.width,
            height: image.height,
            sourceName: image.sourceName,
            sourcePath: image.sourcePath,
            byteSize: image.byteSize,
            mimeType: image.mimeType,
        };
    },

    stripImageSource(definition) {
        const next = structuredClone(definition);
        for (const field of [
            "src", "width", "height", "sourceName", "sourcePath",
            "byteSize", "mimeType", "lastModified", "generator",
        ]) {
            delete next[field];
        }
        return next;
    },

    validImageReference(imageId, optional = false) {
        return optional && (imageId === null || imageId === undefined) ||
            typeof imageId === "string" &&
                Boolean(this.getImageDefinition(imageId));
    },

    getPortraitDefinition(id) {
        return this.resolveImageConsumer(this.portraitDefinitions[id]);
    },

    getPortraitDefinitions() {
        return Object.keys(this.portraitDefinitions).map(id =>
            this.getPortraitDefinition(id));
    },

    setPortraitDefinition(definition) {
        if (! this.isDefinitionId(definition?.id) ||
            ! this.validImageReference(definition.imageId, true)) {
            return false;
        }
        this.portraitDefinitions[definition.id] =
            this.stripImageSource(definition);
        return true;
    },

    removePortraitDefinition(id) {
        if (! this.portraitDefinitions[id]) {
            return false;
        }
        delete this.portraitDefinitions[id];
        return true;
    },

    getTextureDefinition(id) {
        return this.resolveImageConsumer(this.textureDefinitions[id]);
    },

    getTextureDefinitions() {
        return Object.keys(this.textureDefinitions).map(id =>
            this.getTextureDefinition(id));
    },

    setTextureDefinition(definition) {
        if (! this.isDefinitionId(definition?.id) ||
            ! this.validImageReference(definition.imageId)) {
            return false;
        }
        this.textureDefinitions[definition.id] =
            this.stripImageSource(definition);
        return true;
    },

    renameTextureDefinition(id, newId) {
        const definition = this.textureDefinitions[id];
        const newIdIsValid =
            typeof newId === "string" &&
            newId !== "" &&
            ! /\s/.test(newId);

        if (! definition || ! newIdIsValid) {
            return false;
        }

        if (id === newId) {
            return true;
        }

        if (this.textureDefinitions[newId]) {
            return false;
        }

        this.textureDefinitions[newId] = {
            ...structuredClone(definition),
            id: newId,
        };
        delete this.textureDefinitions[id];

        for (const gameMap of this.maps) {
            for (const row of gameMap.cells) {
                for (const cell of row) {
                    if (cell.floorTextureId === id) {
                        cell.floorTextureId = newId;
                    }

                    if (cell.ceilingTextureId === id) {
                        cell.ceilingTextureId = newId;
                    }

                    for (const face of Object.keys(cell.wallTextureIds ?? {})) {
                        if (cell.wallTextureIds[face] === id) {
                            cell.wallTextureIds[face] = newId;
                        }
                    }
                }
            }
        }

        return true;
    },

    removeTextureDefinition(id) {
        if (! this.textureDefinitions[id]) {
            return false;
        }

        delete this.textureDefinitions[id];
        return true;
    },

    getBackgroundDefinition(id) {
        return this.resolveImageConsumer(this.backgroundDefinitions[id]);
    },

    getBackgroundDefinitions() {
        return Object.keys(this.backgroundDefinitions).map(id =>
            this.getBackgroundDefinition(id));
    },

    normalizeBackgroundDefinition(definition) {
        const type = definition?.type ?? "image";
        if (! ["image", "solid", "linear", "radial"].includes(type)) {
            throw new TypeError("Unknown background type.");
        }
        const projection = type === "image"
            ? definition?.projection ?? "panorama" : "fixed";
        if (! ["panorama", "fixed"].includes(projection)) {
            throw new TypeError("Invalid background image projection.");
        }
        const validColor = color =>
            typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color);
        const gradient = type === "linear" || type === "radial";
        if (type === "solid" && ! validColor(definition.color)) {
            throw new TypeError("Solid backgrounds need a six-digit color.");
        }
        if (gradient) {
            const stops = definition.stops;
            if (! Array.isArray(stops) || stops.length < 2 ||
                stops.length > 16 || stops.some(stop =>
                    ! validColor(stop?.color) ||
                    ! Number.isFinite(stop?.position) ||
                    stop.position < 0 || stop.position > 1
                )) {
                throw new TypeError("Invalid gradient color stops.");
            }
            if (type === "linear" &&
                (! Number.isFinite(definition.angle) ||
                    definition.angle < 0 || definition.angle > 360)) {
                throw new TypeError("Invalid linear gradient angle.");
            }
            if (type === "radial" && [
                definition.centerX, definition.centerY,
            ].some(value => ! Number.isFinite(value) ||
                value < 0 || value > 1)) {
                throw new TypeError("Invalid radial gradient center.");
            }
            if (type === "radial" &&
                (! Number.isFinite(definition.radius) ||
                    definition.radius <= 0 || definition.radius > 2)) {
                throw new TypeError("Invalid radial gradient radius.");
            }
        }
        const frameCount = type === "image"
            ? definition?.frameCount ?? 1 : 1;
        const frameDelayMs = definition?.frameDelayMs ?? 100;
        const sourceImage = this.getImageDefinition(definition.imageId);
        if (type === "image" && ! sourceImage) {
            throw new TypeError("Image backgrounds require an Image ID.");
        }
        const dimensionsAreKnown = Boolean(sourceImage);
        const animationIsValid =
            Number.isInteger(frameCount) && frameCount > 0 &&
            Number.isFinite(frameDelayMs) && frameDelayMs > 0 &&
            (! dimensionsAreKnown ||
                sourceImage.height % frameCount === 0);

        if (! animationIsValid) {
            throw new TypeError(
                "Background animation requires a positive integer frameCount, " +
                "a positive frameDelayMs, and evenly divisible image height."
            );
        }

        const normalized = {
            ...structuredClone(definition),
            type,
            projection,
            frameCount,
            frameDelayMs,
        };
        // Imported images remain smooth unless explicitly quantized.
        // Procedural backgrounds start quantized, with author overrides.
        normalized.quantize = typeof definition.quantize === "boolean"
            ? definition.quantize : type !== "image";
        if (gradient) {
            for (const stop of normalized.stops) {
                stop.position = Math.round(stop.position * 10000) / 10000;
            }
        }
        // Asset payload metadata belongs exclusively to the shared pool.
        const result = this.stripImageSource(normalized);
        if (type !== "image") {
            delete result.imageId;
        }
        return result;
    },

    setBackgroundDefinition(definition) {
        if (
            typeof definition?.id !== "string" ||
            definition.id === "" ||
            /\s/.test(definition.id)
        ) {
            console.error("Background definition requires an ID", {
                definition,
            });
            return false;
        }

        let normalized;
        try {
            normalized = this.normalizeBackgroundDefinition(definition);
        } catch (error) {
            console.error("Background definition is invalid", {
                definition,
                error,
            });
            return false;
        }

        this.backgroundDefinitions[definition.id] = normalized;
        return true;
    },

    renameBackgroundDefinition(id, newId) {
        const definition = this.backgroundDefinitions[id];
        const newIdIsValid =
            typeof newId === "string" &&
            newId !== "" &&
            ! /\s/.test(newId);

        if (! definition || ! newIdIsValid) {
            return false;
        }

        if (id === newId) {
            return true;
        }

        if (this.backgroundDefinitions[newId]) {
            return false;
        }

        this.backgroundDefinitions[newId] = {
            ...structuredClone(definition),
            id: newId,
        };
        delete this.backgroundDefinitions[id];

        for (const gameMap of this.maps) {
            if (gameMap.backgroundId === id) {
                gameMap.backgroundId = newId;
            }
        }

        return true;
    },

    removeBackgroundDefinition(id) {
        if (! this.backgroundDefinitions[id]) {
            return false;
        }

        delete this.backgroundDefinitions[id];
        return true;
    },

    getPersuasionQualityDefinition(id) {
        return this.persuasionQualityDefinitions[id] ?? null;
    },

    getPersuasionQualityDefinitions() {
        return Object.values(this.persuasionQualityDefinitions);
    },

    setPersuasionQualityDefinition(definition) {
        try {
            const normalized =
                this.normalizePersuasionQualityDefinition(definition);
            this.persuasionQualityDefinitions[normalized.id] = normalized;
            return true;
        } catch (error) {
            console.error("Invalid persuasion quality definition", error);
            return false;
        }
    },

    renamePersuasionQualityDefinition(id, newId) {
        const definition = this.persuasionQualityDefinitions[id];
        if (! definition || ! this.isDefinitionId(newId) ||
            this.persuasionQualityDefinitions[newId]) {
            return id === newId && Boolean(definition);
        }
        this.persuasionQualityDefinitions[newId] = {
            ...structuredClone(definition), id: newId,
        };
        delete this.persuasionQualityDefinitions[id];
        for (const utterance of this.getUtteranceDefinitions()) {
            if (Object.hasOwn(utterance.qualities, id)) {
                utterance.qualities[newId] = utterance.qualities[id];
                delete utterance.qualities[id];
            }
        }
        for (const member of this.getPartyMemberDefinitions()) {
            const disposition = member.persuasion?.disposition;
            if (disposition && Object.hasOwn(disposition, id)) {
                disposition[newId] = disposition[id];
                delete disposition[id];
            }
        }
        return true;
    },

    removePersuasionQualityDefinition(id) {
        if (! this.persuasionQualityDefinitions[id]) {
            return false;
        }
        delete this.persuasionQualityDefinitions[id];
        for (const utterance of this.getUtteranceDefinitions()) {
            delete utterance.qualities[id];
        }
        for (const member of this.getPartyMemberDefinitions()) {
            delete member.persuasion?.disposition?.[id];
        }
        return true;
    },

    getUtteranceDefinition(id) {
        return this.utteranceDefinitions[id] ?? null;
    },

    getUtteranceDefinitions() {
        return Object.values(this.utteranceDefinitions);
    },

    setUtteranceDefinition(definition) {
        try {
            const normalized = this.normalizeUtteranceDefinition(definition);
            this.utteranceDefinitions[normalized.id] = normalized;
            return true;
        } catch (error) {
            console.error("Invalid utterance definition", error);
            return false;
        }
    },

    renameUtteranceDefinition(id, newId) {
        const definition = this.utteranceDefinitions[id];
        if (! definition || ! this.isDefinitionId(newId) ||
            this.utteranceDefinitions[newId]) {
            return id === newId && Boolean(definition);
        }
        this.utteranceDefinitions[newId] = {
            ...structuredClone(definition), id: newId,
        };
        delete this.utteranceDefinitions[id];
        return true;
    },

    removeUtteranceDefinition(id) {
        if (! this.utteranceDefinitions[id]) {
            return false;
        }
        delete this.utteranceDefinitions[id];
        return true;
    },

    getEntityDefinition(id) {
        return this.entityDefinitions[id] ?? null;
    },

    getEntityDefinitions() {
        return Object.values(this.entityDefinitions);
    },

    getPlayerEntityDefinition() {
        return this.getEntityDefinition(this.playerEntityDefinitionId);
    },

    setEntityDefinition(definition) {
        if (! this.isDefinitionId(definition?.id)) {
            console.error("Entity definition requires an ID", { definition });
            return false;
        }
        if (definition.partyConfigurationId !== undefined &&
            definition.partyConfigurationId !== null &&
            ! this.partyConfigurationDefinitions[
                definition.partyConfigurationId]) {
            console.error("Entity definition references a missing party " +
                "configuration.");
            return false;
        }
        const selectedConfiguration = this.partyConfigurationDefinitions[
            definition.partyConfigurationId];
        if (selectedConfiguration && definition.maxPartyMembers !== undefined &&
            selectedConfiguration.variants.some(variant =>
                variant.members.length > definition.maxPartyMembers)) {
            console.error("Party configuration exceeds the entity party limit.");
            return false;
        }
        const maximum = definition.maxPartyMembers ??
            GameMap.maximumPartyMembers;
        const oversizedPlacementConfiguration = this.maps.some(gameMap =>
            gameMap.entityPlacements.some(placement => {
                if (placement.definitionId !== definition.id ||
                    ! Object.hasOwn(placement, "partyConfigurationId") ||
                    placement.partyConfigurationId === null) return false;
                return this.partyConfigurationDefinitions[
                    placement.partyConfigurationId]?.variants.some(variant =>
                    variant.members.length > maximum);
            }));
        if (oversizedPlacementConfiguration) {
            console.error("An explicit placement party configuration exceeds " +
                "the entity party limit.");
            return false;
        }
        const selectedVariantIds = new Set(
            selectedConfiguration?.variants.map(variant => variant.id) ?? []
        );
        const danglingPlacement = this.maps.flatMap(gameMap =>
            gameMap.entityPlacements.map(placement => ({ gameMap, placement }))
        ).find(({ placement }) =>
            placement.definitionId === definition.id &&
            ! Object.hasOwn(placement, "partyConfigurationId") &&
            placement.partyVariantId !== null &&
            placement.partyVariantId !== undefined &&
            ! selectedVariantIds.has(placement.partyVariantId)
        );
        if (danglingPlacement) {
            console.error(
                "Entity definition update would strand an explicit party " +
                "variant reference.",
                { mapId: danglingPlacement.gameMap.id,
                    placementId: danglingPlacement.placement.id,
                    variantId: danglingPlacement.placement.partyVariantId }
            );
            return false;
        }

        const previousInterval = this.entityDefinitions[definition.id]?.realtimeMovement?.intervalMs;
        try {
            this.entityDefinitions[definition.id] =
                this.normalizeEntityDefinition(ObjectScripts.copyOwner(
                    definition, `entityDefinition:${definition.id}`
                ));
        } catch (error) {
            console.error("Invalid entity definition data", error);
            return false;
        }
        if (previousInterval !== this.entityDefinitions[definition.id].realtimeMovement?.intervalMs) {
            for (const gameMap of this.maps) {
                if (gameMap.entities.some(entity => entity.type === definition.id)) gameMap.onEntityChange?.();
            }
        }
        return true;
    },

    renameEntityDefinition(id, newId) {
        const definition = this.entityDefinitions[id];
        if (! definition || ! this.isDefinitionId(newId)) {
            return false;
        }

        if (id === newId) {
            return true;
        }

        if (this.entityDefinitions[newId]) {
            return false;
        }

        this.entityDefinitions[newId] = {
            ...structuredClone(definition),
            id: newId,
        };
        delete this.entityDefinitions[id];

        if (this.playerEntityDefinitionId === id) {
            this.playerEntityDefinitionId = newId;
        }

        for (const gameMap of this.maps) {
            for (const placement of gameMap.entityPlacements ?? []) {
                if (placement.definitionId === id) {
                    placement.definitionId = newId;
                }
            }
        }

        return true;
    },

    removeEntityDefinition(id) {
        if (! this.entityDefinitions[id] || this.maps.some(gameMap =>
            gameMap.entityPlacements.some(placement =>
                placement.definitionId === id))) {
            return false;
        }

        delete this.entityDefinitions[id];
        if (this.playerEntityDefinitionId === id) {
            this.playerEntityDefinitionId = null;
        }
        return true;
    },

    getPartyConfigurationDefinition(id) {
        return this.partyConfigurationDefinitions[id] ?? null;
    },

    getPartyConfigurationDefinitions() {
        return Object.values(this.partyConfigurationDefinitions);
    },

    getPartyConfigurationPlacementReferences(configurationId,
        entityDefinitions = this.entityDefinitions) {
        return this.maps.flatMap(gameMap =>
            gameMap.entityPlacements
                .filter(placement => {
                    const inheritedId = entityDefinitions[
                        placement.definitionId]?.partyConfigurationId ?? null;
                    const effectiveId = Object.hasOwn(
                        placement, "partyConfigurationId")
                        ? placement.partyConfigurationId : inheritedId;
                    return effectiveId === configurationId;
                })
                .map(placement => ({ gameMap, placement }))
        );
    },

    resolveEntityPartyConfigurationId(placement) {
        if (! placement) return null;
        if (Object.hasOwn(placement, "partyConfigurationId")) {
            return placement.partyConfigurationId;
        }
        return this.getEntityDefinition(
            placement.definitionId)?.partyConfigurationId ?? null;
    },

    validateEntityPlacementPartySelection(definitionId,
        partyConfigurationId) {
        const entity = this.getEntityDefinition(definitionId);
        if (! entity) return false;
        if (partyConfigurationId === null) return true;
        const configuration = this.getPartyConfigurationDefinition(
            partyConfigurationId);
        const maximum = entity.maxPartyMembers ?? GameMap.maximumPartyMembers;
        return Boolean(configuration && configuration.variants.every(variant =>
            variant.members.length <= maximum));
    },

    getPartyConfigurationMemberLimit(configurationId) {
        const limits = Object.values(this.entityDefinitions)
            .filter(entity => entity.partyConfigurationId === configurationId)
            .map(entity => entity.maxPartyMembers ??
                GameMap.maximumPartyMembers);
        for (const { placement } of
            this.getPartyConfigurationPlacementReferences(configurationId)) {
            limits.push(this.getEntityDefinition(
                placement.definitionId)?.maxPartyMembers ??
                GameMap.maximumPartyMembers);
        }
        return Math.min(GameMap.maximumPartyMembers, ...limits);
    },

    setPartyConfigurationDefinition(definition) {
        if (! this.isDefinitionId(definition?.id)) return false;
        try {
            const normalized = this.normalizePartyConfigurationDefinition(
                definition);
            const memberLimit = this.getPartyConfigurationMemberLimit(
                definition.id);
            if (normalized.variants.some(variant =>
                variant.members.length > memberLimit)) {
                throw new TypeError(
                    "Party configuration exceeds a linked entity party limit."
                );
            }
            const variantIds = new Set(normalized.variants.map(variant =>
                variant.id));
            const danglingReference =
                this.getPartyConfigurationPlacementReferences(
                    definition.id
                ).find(({ placement }) =>
                placement.partyVariantId !== null &&
                placement.partyVariantId !== undefined &&
                ! variantIds.has(placement.partyVariantId)
            );
            if (danglingReference) {
                throw new TypeError(
                    `Party variant '${danglingReference.placement.partyVariantId}' ` +
                    `is explicitly selected by entity '${danglingReference.placement.id}' ` +
                    `on map '${danglingReference.gameMap.id}'.`
                );
            }
            this.partyConfigurationDefinitions[definition.id] = normalized;
            return true;
        } catch (error) {
            console.error("Invalid party configuration data", error);
            return false;
        }
    },

    renamePartyConfigurationVariant(configurationId, oldId, newId) {
        const definition = this.partyConfigurationDefinitions[configurationId];
        if (! definition || ! this.isDefinitionId(oldId) ||
            ! this.isDefinitionId(newId)) {
            return false;
        }
        const variantIndex = definition.variants.findIndex(variant =>
            variant.id === oldId);
        if (variantIndex < 0 || definition.variants.some((variant, index) =>
            index !== variantIndex && variant.id === newId)) {
            return false;
        }
        if (oldId === newId) {
            return { success: true, updatedReferences: 0 };
        }

        let normalized;
        let references;
        try {
            const candidate = structuredClone(definition);
            candidate.variants[variantIndex].id = newId;
            normalized = this.normalizePartyConfigurationDefinition(candidate);
            const limits = Object.values(this.entityDefinitions)
                .filter(entity =>
                    entity.partyConfigurationId === configurationId)
                .map(entity => entity.maxPartyMembers ??
                    GameMap.maximumPartyMembers);
            for (const { placement } of
                this.getPartyConfigurationPlacementReferences(
                    configurationId)) {
                limits.push(this.getEntityDefinition(
                    placement.definitionId)?.maxPartyMembers ??
                    GameMap.maximumPartyMembers);
            }
            if (limits.some(limit => normalized.variants.some(variant =>
                variant.members.length > limit))) {
                throw new TypeError(
                    "Party configuration exceeds a linked entity party limit."
                );
            }
            const variantIds = new Set(normalized.variants.map(variant =>
                variant.id));
            references = this.getPartyConfigurationPlacementReferences(
                configurationId);
            const danglingReference = references.find(({ placement }) => {
                const proposedId = placement.partyVariantId === oldId
                    ? newId : placement.partyVariantId;
                return proposedId !== null && proposedId !== undefined &&
                    ! variantIds.has(proposedId);
            });
            if (danglingReference) {
                throw new TypeError(
                    "Variant rename would leave a dangling placement reference."
                );
            }
        } catch (error) {
            console.error("Could not rename party configuration variant", error);
            return false;
        }

        const changedReferences = references.filter(({ placement }) =>
            placement.partyVariantId === oldId);
        const originalDefinition = definition;
        const originalIds = changedReferences.map(({ placement }) =>
            placement.partyVariantId);
        try {
            this.partyConfigurationDefinitions[configurationId] = normalized;
            changedReferences.forEach(({ placement }) => {
                placement.partyVariantId = newId;
            });
        } catch (error) {
            try {
                this.partyConfigurationDefinitions[configurationId] =
                    originalDefinition;
            } catch {}
            changedReferences.forEach(({ placement }, index) => {
                try {
                    placement.partyVariantId = originalIds[index];
                } catch {}
            });
            console.error("Could not commit party variant rename", error);
            return false;
        }
        return {
            success: true,
            updatedReferences: changedReferences.length,
        };
    },

    previewChangeEntityPartyConfiguration(entityDefinitionId,
        newConfigurationId) {
        const definition = this.entityDefinitions[entityDefinitionId];
        const requestedId = newConfigurationId ?? null;
        if (! definition || requestedId !== null &&
            ! this.partyConfigurationDefinitions[requestedId]) {
            return false;
        }

        if ((definition.partyConfigurationId ?? null) === requestedId) {
            return {
                success: true,
                entityDefinitionId,
                previousConfigurationId: requestedId,
                newConfigurationId: requestedId,
                resetCount: 0,
                normalizedEntity: definition,
                resetReferences: [],
                noChange: true,
            };
        }

        try {
            const candidate = structuredClone(definition);
            candidate.partyConfigurationId = requestedId;
            const normalizedEntity = this.normalizeEntityDefinition(
                ObjectScripts.copyOwner(
                    candidate, `entityDefinition:${entityDefinitionId}`
                )
            );
            const configuration = requestedId === null ? null :
                this.partyConfigurationDefinitions[requestedId];
            const maximum = normalizedEntity.maxPartyMembers ??
                GameMap.maximumPartyMembers;
            if (configuration?.variants.some(variant =>
                variant.members.length > maximum)) {
                throw new TypeError(
                    "Party configuration exceeds the entity party limit."
                );
            }
            const validVariantIds = new Set(
                configuration?.variants.map(variant => variant.id) ?? []
            );
            const placements = this.maps.flatMap(gameMap =>
                gameMap.entityPlacements
                    .filter(placement =>
                        placement.definitionId === entityDefinitionId &&
                        ! Object.hasOwn(placement, "partyConfigurationId"))
                    .map(placement => ({ gameMap, placement }))
            );
            const resetReferences = placements.filter(({ placement }) =>
                placement.partyVariantId !== null &&
                placement.partyVariantId !== undefined &&
                ! validVariantIds.has(placement.partyVariantId));
            return {
                success: true,
                entityDefinitionId,
                previousConfigurationId:
                    definition.partyConfigurationId ?? null,
                newConfigurationId: requestedId,
                resetCount: resetReferences.length,
                normalizedEntity,
                resetReferences,
            };
        } catch (error) {
            console.error("Invalid entity party configuration change", error);
            return false;
        }
    },

    previewEntityPartyConfigurationChange(entityDefinitionId,
        newConfigurationId) {
        return this.previewChangeEntityPartyConfiguration(
            entityDefinitionId, newConfigurationId);
    },

    changeEntityPartyConfiguration(entityDefinitionId, newConfigurationId) {
        const preview = this.previewChangeEntityPartyConfiguration(
            entityDefinitionId, newConfigurationId);
        if (! preview) return false;

        if (preview.noChange) {
            return { success: true, resetCount: 0 };
        }

        const originalDefinition = this.entityDefinitions[entityDefinitionId];
        const originalIds = preview.resetReferences.map(({ placement }) =>
            placement.partyVariantId);
        try {
            this.entityDefinitions[entityDefinitionId] =
                preview.normalizedEntity;
            preview.resetReferences.forEach(({ placement }) => {
                placement.partyVariantId = null;
            });
        } catch (error) {
            try {
                this.entityDefinitions[entityDefinitionId] = originalDefinition;
            } catch {}
            preview.resetReferences.forEach(({ placement }, index) => {
                try {
                    placement.partyVariantId = originalIds[index];
                } catch {}
            });
            console.error("Could not commit entity party configuration change",
                error);
            return false;
        }
        return { success: true, resetCount: preview.resetCount };
    },

    renamePartyConfigurationDefinition(id, newId) {
        const definition = this.partyConfigurationDefinitions[id];
        if (! definition || ! this.isDefinitionId(newId) ||
            id !== newId && this.partyConfigurationDefinitions[newId]) {
            return false;
        }
        if (id === newId) return true;
        const entities = Object.values(this.entityDefinitions).filter(entity =>
            entity.partyConfigurationId === id);
        const placements = this.maps.flatMap(gameMap =>
            gameMap.entityPlacements.filter(placement =>
                Object.hasOwn(placement, "partyConfigurationId") &&
                placement.partyConfigurationId === id));
        try {
            this.partyConfigurationDefinitions[newId] = {
                ...definition,
                id: newId,
            };
            for (const entity of entities) {
                entity.partyConfigurationId = newId;
            }
            for (const placement of placements) {
                placement.partyConfigurationId = newId;
            }
            if (! delete this.partyConfigurationDefinitions[id]) {
                throw new TypeError("Configuration could not be renamed.");
            }
            return true;
        } catch (error) {
            for (const entity of entities) {
                try { entity.partyConfigurationId = id; } catch {}
            }
            for (const placement of placements) {
                try { placement.partyConfigurationId = id; } catch {}
            }
            try { delete this.partyConfigurationDefinitions[newId]; } catch {}
            console.error("Could not rename party configuration", error);
            return false;
        }
    },

    removePartyConfigurationDefinition(id) {
        if (! this.partyConfigurationDefinitions[id] ||
            Object.values(this.entityDefinitions).some(definition =>
                definition.partyConfigurationId === id) ||
            this.getPartyConfigurationPlacementReferences(id).length > 0) {
            return false;
        }
        delete this.partyConfigurationDefinitions[id];
        return true;
    },

    resolvePartyConfigurationVariant(configurationId, variantId = null) {
        const configuration = this.getPartyConfigurationDefinition(
            configurationId
        );
        if (! configuration) return null;
        return variantId === null || variantId === undefined
            ? configuration.variants[0] ?? null
            : configuration.variants.find(variant =>
                variant.id === variantId) ?? null;
    },

    resolveEffectiveEntityInventory(placement, options = {}) {
        const definition = this.getEntityDefinition(
            placement?.definitionId
        );
        const configurationId = this.resolveEntityPartyConfigurationId(
            placement
        );
        const variant = this.resolvePartyConfigurationVariant(
            configurationId, placement?.partyVariantId ?? null
        );
        const base = variant?.inventory ?? definition?.inventory ?? {};
        const override = options.includePlacementOverrides === false
            ? {}
            : placement?.properties?.inventory ?? {};
        const result = {
            bitcoins: override.bitcoins ?? base.bitcoins ?? 0,
        };
        for (const category of ["items", "weapons", "armor", "rings"]) {
            result[category] = structuredClone(
                override[category] ?? base[category] ?? {}
            );
        }
        return result;
    },

    resolveEffectiveEntityParty(gameMap, placement) {
        if (! placement) return [];
        if (placement.overrideParty === true) {
            return placement.party ?? [];
        }
        const configurationId = this.resolveEntityPartyConfigurationId(
            placement);
        const variant = this.resolvePartyConfigurationVariant(
            configurationId,
            placement.partyVariantId ?? null
        );
        if (! variant) return [];
        const occupiedIds = new Set((gameMap?.entityPlacements ?? [])
            .flatMap(candidate => candidate.party ?? [])
            .map(assignment => assignment.id));
        return variant.members.map(member => {
            const baseId = `shared:${placement.id}:${variant.id}:` +
                member.slotId;
            let id = baseId;
            let suffix = 2;
            while (occupiedIds.has(id)) id = `${baseId}:${suffix++}`;
            occupiedIds.add(id);
            return {
                id,
                definitionId: member.definitionId,
                overrides: structuredClone(member.overrides),
                scripts: ObjectScripts.fromData(member.scripts),
                resolvedPartyOrigin: {
                    mapId: gameMap?.id ?? "",
                    placementId: placement.id,
                    configurationId,
                    variantId: variant.id,
                    slotId: member.slotId,
                },
            };
        });
    },

    normalizeMoveDefinition(definition) {
        const normalized = WorldMemberMoves.normalizeDefinition(definition);
        if (definition.battlePresentationId !== undefined) {
            normalized.battlePresentationId = WorldBattleSchema.optionalId(
                definition.battlePresentationId, "Move presentation");
        }
        return normalized;
    },

    normalizeLearnedMoves(entries, runtime = false) {
        return WorldMemberMoves.normalize(entries, this.moveDefinitions, runtime);
    },

    getMoveDefinition(id) {
        return this.isDefinitionId(id) && Object.hasOwn(this.moveDefinitions, id)
            ? this.moveDefinitions[id] : null;
    },

    getMoveDefinitions() { return Object.values(this.moveDefinitions); },

    getAuthoredLearnedMoveLists() {
        const lists = [];
        const add = (owner, path, label) => {
            if (owner?.learnedMoves !== undefined) lists.push({ owner, path, label });
        };
        for (const member of this.getPartyMemberDefinitions()) {
            add(member, `partyMemberDefinition:${member.id}`, `Party Member: ${member.name ?? member.id}`);
        }
        for (const configuration of this.getPartyConfigurationDefinitions()) {
            for (const variant of configuration.variants) {
                for (const member of variant.members) {
                    add(member.overrides, `partyConfigurationDefinition:${configuration.id}`,
                        `${configuration.name} / ${variant.name} / ${member.slotId}`);
                }
            }
        }
        for (const map of this.maps) {
            for (const placement of map.entityPlacements) {
                for (const member of placement.party ?? []) {
                    add(member.overrides, `map:${map.id}/entity:${placement.id}/member:${member.id}`,
                        `${map.name} / ${placement.id} / ${member.id}`);
                }
            }
        }
        return lists;
    },

    getMoveDefinitionReferences(id) {
        return this.getAuthoredLearnedMoveLists().filter(({ owner }) =>
            owner.learnedMoves.some(entry => entry.moveId === id));
    },

    getMoveScriptReferences(id = null, completionKind = "moveDefinition") {
        const references = [];
        const registry = this.scriptPrograms.helperRegistry;
        for (const { owner, path } of this.getScriptOwners()) {
            const { program } = this.getScriptProgram(owner);
            const visit = node => {
                if (! node || typeof node !== "object") return;
                if (node.kind === "native") {
                    const descriptor = registry.get(node.id);
                    descriptor?.parameters.forEach((parameter, index) => {
                        if (parameter.completionKind !== completionKind) return;
                        const argument = node.args[index];
                        const moveId = argument?.kind === "string" &&
                            argument.parts.every(part => typeof part === "string")
                            ? argument.parts.join("") : null;
                        if (moveId !== null && (id === null || id === moveId)) {
                            references.push({ owner, path, moveId, source: argument.source });
                        }
                    });
                }
                for (const value of Object.values(node)) {
                    if (Array.isArray(value)) value.forEach(visit);
                    else if (value && typeof value === "object") visit(value);
                }
            };
            visit(program);
        }
        return references;
    },

    getMoveProblems() {
        const problems = [];
        const add = (owner, path, error, source = null) => problems.push({ owner, path,
            diagnostic: { code: "MOVE_REFERENCE", message: error.message, source }, diagnosticOrdinal: 0 });
        for (const definition of this.getMoveDefinitions()) {
            try { this.normalizeMoveDefinition(definition); }
            catch (error) { add(definition, `moveDefinition:${definition.id}`, error); }
        }
        for (const { owner, path } of this.getAuthoredLearnedMoveLists()) {
            try { this.normalizeLearnedMoves(owner.learnedMoves); }
            catch (error) { add(owner, path, error); }
        }
        for (const reference of this.getMoveScriptReferences()) {
            if (! this.getMoveDefinition(reference.moveId)) {
                add(reference.owner, reference.path,
                    new Error(`BAStard references missing Move '${reference.moveId}'. Update the move ID in the script.`),
                    reference.source);
            }
        }
        return problems;
    },

    setMoveDefinition(definition) {
        try {
            const normalized = this.normalizeMoveDefinition(definition);
            if (!this.isKnownBattlePresentationId(
                normalized.battlePresentationId)) {
                return false;
            }
            const definitions = { ...this.moveDefinitions, [normalized.id]: normalized };
            for (const { owner } of this.getAuthoredLearnedMoveLists()) {
                WorldMemberMoves.normalize(owner.learnedMoves, definitions);
            }
            this.moveDefinitions = definitions;
            return true;
        } catch (error) {
            console.error("Invalid Move Definition", error);
            return false;
        }
    },

    renameMoveDefinition(id, newId) {
        const definition = this.getMoveDefinition(id);
        if (! definition || ! this.isDefinitionId(newId) ||
            newId !== id && this.getMoveDefinition(newId)) return false;
        if (id === newId) return true;
        const references = this.getMoveDefinitionReferences(id);
        // Prepare independent lists before writing any reference.
        const replacements = references.map(({ owner }) => ({ owner,
            learnedMoves: owner.learnedMoves.map(entry => ({ ...entry,
                moveId: entry.moveId === id ? newId : entry.moveId })) }));
        this.moveDefinitions = { ...this.moveDefinitions, [newId]: { ...definition, id: newId } };
        for (const { owner, learnedMoves } of replacements) owner.learnedMoves = learnedMoves;
        delete this.moveDefinitions[id];
        return true;
    },

    removeMoveDefinition(id) {
        if (! this.getMoveDefinition(id) || this.getMoveDefinitionReferences(id).length) return false;
        delete this.moveDefinitions[id];
        return true;
    },

    getStatusEffectDefinition(id) { return Object.hasOwn(this.statusEffectDefinitions, id) ? this.statusEffectDefinitions[id] : null; },
    getStatusEffectDefinitions() { return Object.values(this.statusEffectDefinitions); },
    setStatusEffectDefinition(definition) {
        try { const d = WorldStatuses.normalize(definition); this.statusEffectDefinitions = { ...this.statusEffectDefinitions, [d.id]: d }; return true; }
        catch (error) { console.error("Invalid Status Effect Definition", error); return false; }
    },
    setStatusRules(rules) {
        try { this.statusRules = WorldStatuses.normalizeRules(rules); return true; }
        catch (error) { console.error("Invalid status caps", error); return false; }
    },
    getStatusEffectReferences(id = null) {
        return this.getMoveScriptReferences(id, "statusEffectDefinition").map(({ moveId, ...reference }) => ({ ...reference, statusId: moveId }));
    },
    renameStatusEffectDefinition(id, newId) {
        const d = this.getStatusEffectDefinition(id);
        if (! d || ! this.isDefinitionId(newId) || newId !== id && this.getStatusEffectDefinition(newId)) return false;
        if (id === newId) return true;
        if (this.getStatusEffectReferences(id).length) return false;
        let replacement;
        try { replacement = WorldStatuses.normalize({ ...d, id: newId }); } catch { return false; }
        this.statusEffectDefinitions = { ...this.statusEffectDefinitions, [newId]: replacement };
        delete this.statusEffectDefinitions[id]; return true;
    },
    removeStatusEffectDefinition(id) {
        if (! this.getStatusEffectDefinition(id) || this.getStatusEffectReferences(id).length) return false;
        delete this.statusEffectDefinitions[id]; return true;
    },
    getStatusProblems() {
        return this.getStatusEffectReferences().filter(r => ! this.getStatusEffectDefinition(r.statusId)).map(r => ({
            owner: r.owner, path: r.path, diagnosticOrdinal: 0,
            diagnostic: { code: "STATUS_REFERENCE", message: `Missing Status Effect '${r.statusId}'.`, source: r.source },
        }));
    },

    getPartyMemberDefinition(id) {
        return this.partyMemberDefinitions[id] ?? null;
    },

    getPartyMemberDefinitions() {
        return Object.values(this.partyMemberDefinitions);
    },

    getPlayerPartyMemberDefinition() {
        return this.getPartyMemberDefinition(
            this.playerPartyMemberDefinitionId
        );
    },

    setPartyMemberDefinition(definition) {
        if (!this.isKnownBattlePresentationId(
            definition?.basicAttackPresentationId)) {
            return false;
        }
        if (! this.isDefinitionId(definition?.id)) {
            return false;
        }

        try {
            this.partyMemberDefinitions[definition.id] =
                this.normalizePartyMemberDefinition(ObjectScripts.copyOwner(
                    definition, `partyMemberDefinition:${definition.id}`
                ));
        } catch (error) {
            console.error("Invalid party member definition data", error);
            return false;
        }
        return true;
    },

    renamePartyMemberDefinition(id, newId) {
        const definition = this.partyMemberDefinitions[id];
        if (! definition || ! this.isDefinitionId(newId)) {
            return false;
        }

        if (id === newId) {
            return true;
        }

        if (this.partyMemberDefinitions[newId]) {
            return false;
        }

        this.partyMemberDefinitions[newId] = {
            ...structuredClone(definition),
            id: newId,
        };
        delete this.partyMemberDefinitions[id];

        if (this.playerPartyMemberDefinitionId === id) {
            this.playerPartyMemberDefinitionId = newId;
        }

        for (const gameMap of this.maps) {
            for (const placement of gameMap.entityPlacements ?? []) {
                for (const assignment of placement.party ?? []) {
                    if (assignment.definitionId === id) {
                        assignment.definitionId = newId;
                    }
                }
            }
        }
        for (const configuration of Object.values(
            this.partyConfigurationDefinitions
        )) {
            for (const variant of configuration.variants) {
                for (const member of variant.members) {
                    if (member.definitionId === id) {
                        member.definitionId = newId;
                    }
                }
            }
        }

        return true;
    },

    removePartyMemberDefinition(id) {
        const configurationUsesMember = Object.values(
            this.partyConfigurationDefinitions
        ).some(configuration => configuration.variants.some(variant =>
            variant.members.some(member => member.definitionId === id)));
        const placementUsesMember = this.maps.some(gameMap =>
            gameMap.entityPlacements.some(placement =>
                placement.party.some(member => member.definitionId === id)));
        if (! this.partyMemberDefinitions[id] || configurationUsesMember ||
            placementUsesMember) {
            return false;
        }

        delete this.partyMemberDefinitions[id];
        if (this.playerPartyMemberDefinitionId === id) {
            this.playerPartyMemberDefinitionId = null;
        }
        return true;
    },

    isKnownBattlePresentationId(id) {
        const valid = !id || this.getBattlePresentationDefinition(id);
        if (!valid) {
            this.lastBattlePresentationError =
                `Unknown Battle Presentation '${id}'.`;
        }
        return Boolean(valid);
    },

    resolveBasicAttackPresentation(options = {}) {
        const memberId = options.partyMemberDefinitionId;
        const move = options.moveId
            ? this.getMoveDefinition(options.moveId) : null;
        const member = memberId
            ? this.getPartyMemberDefinition(memberId) : null;
        const weapon = options.isPlayerCharacter && options.weaponId
            ? this.getWeaponDefinition(options.weaponId) : null;
        const presentationId = move?.battlePresentationId ||
            weapon?.attackPresentationId ||
            member?.basicAttackPresentationId ||
            this.battlePresentationDefaults.basicAttackId;
        return presentationId
            ? this.getBattlePresentationDefinition(presentationId) : null;
    },

    getSpriteEffectDefinition(id) {
        return Object.hasOwn(this.spriteEffectDefinitions, id)
            ? structuredClone(this.spriteEffectDefinitions[id]) : null;
    },

    getSpriteEffectDefinitions() {
        return Object.values(this.spriteEffectDefinitions).map(definition =>
            structuredClone(definition));
    },

    getBattlePresentationDefinition(id) {
        return Object.hasOwn(this.battlePresentationDefinitions, id)
            ? structuredClone(this.battlePresentationDefinitions[id]) : null;
    },

    getBattlePresentationProblems() {
        const problems = [];
        for (const owner of Object.values(this.battlePresentationDefinitions)) {
            try {
                WorldBattleSchema.validateReferences({
                    spriteEffectDefinitions: this.spriteEffectDefinitions,
                    soundEffectDefinitions: this.soundEffectDefinitions,
                    battlePresentationDefinitions: { [owner.id]: WorldBattleSchema.normalizePresentation(owner) },
                    battlePresentationDefaults: {}, viewportOverlayDefinitions: this.viewportOverlayDefinitions,
                    partyMemberDefinitions: {}, weaponDefinitions: {}, moveDefinitions: {},
                });
            } catch (error) {
                problems.push({ owner, path: `battlePresentationDefinition:${owner.id}`,
                    diagnostic: { code: "BATTLE_PRESENTATION_REFERENCE", message: error.message }, diagnosticOrdinal: 0 });
            }
        }
        return problems;
    },

    getBattlePresentationDefinitions() {
        return Object.values(this.battlePresentationDefinitions).map(
            definition => structuredClone(definition));
    },

    getBattlePresentationReferences(id) {
        const refs = [];
        const add = (owner, field) => {
            if (owner[field] === id) {
                refs.push({ owner, field });
            }
        };
        for (const owner of Object.values(this.partyMemberDefinitions)) {
            add(owner, "basicAttackPresentationId");
        }
        for (const owner of Object.values(this.weaponDefinitions)) {
            add(owner, "attackPresentationId");
        }
        for (const owner of Object.values(this.moveDefinitions)) {
            add(owner, "battlePresentationId");
        }
        for (const field of WorldBattleSchema.defaults) {
            add(this.battlePresentationDefaults, field);
        }
        return refs;
    },

    getSpriteEffectReferences(id) {
        const refs = [];
        for (const owner of Object.values(this.battlePresentationDefinitions)) {
            for (const field of WorldBattleSchema.outcomes.map(outcome => outcome + "EffectId")) {
                if (owner[field] === id) {
                    refs.push({ owner, field });
                }
            }
            for (const entry of owner.eventEffects ?? []) {
                if (entry.effectId === id) {
                    refs.push({ owner: entry, field: "effectId" });
                }
            }
        }
        return refs;
    },

    setSpriteEffectDefinition(definition) {
        try {
            const normalized = WorldBattleSchema.normalizeEffect(definition);
            this.spriteEffectDefinitions[normalized.id] = normalized;
            return true;
        } catch (error) {
            this.lastBattlePresentationError = error.message;
            return false;
        }
    },

    setBattlePresentationDefinition(definition) {
        try {
            const normalized = WorldBattleSchema.normalizePresentation(
                definition);
            WorldBattleSchema.validateReferences({
                spriteEffectDefinitions: this.spriteEffectDefinitions,
                soundEffectDefinitions: this.soundEffectDefinitions,
                battlePresentationDefinitions: {
                    [normalized.id]: normalized,
                },
                battlePresentationDefaults: {},
                viewportOverlayDefinitions: this.viewportOverlayDefinitions,
                partyMemberDefinitions: {},
                weaponDefinitions: {},
                moveDefinitions: {},
            });
            this.battlePresentationDefinitions[normalized.id] = normalized;
            return true;
        } catch (error) {
            this.lastBattlePresentationError = error.message;
            return false;
        }
    },

    setBattlePresentationDefaults(value) {
        try {
            const defaults = WorldBattleSchema.normalizeDefaults(value);
            for (const id of Object.values(defaults)) {
                if (id && !this.getBattlePresentationDefinition(id)) {
                    throw new TypeError(`Unknown Battle Presentation: ${id}`);
                }
            }
            this.battlePresentationDefaults = defaults;
            return true;
        } catch (error) {
            this.lastBattlePresentationError = error.message;
            return false;
        }
    },

    renameSpriteEffectDefinition(id, newId) {
        const definition = this.getSpriteEffectDefinition(id);
        if (!definition || !this.isDefinitionId(newId) ||
            (id !== newId && this.getSpriteEffectDefinition(newId))) {
            return false;
        }
        if (id === newId) {
            return true;
        }
        this.spriteEffectDefinitions[newId] = { ...definition, id: newId };
        delete this.spriteEffectDefinitions[id];
        for (const { owner, field } of this.getSpriteEffectReferences(id)) {
            owner[field] = newId;
        }
        return true;
    },

    renameBattlePresentationDefinition(id, newId) {
        const definition = this.getBattlePresentationDefinition(id);
        if (!definition || !this.isDefinitionId(newId) ||
            (id !== newId && this.getBattlePresentationDefinition(newId))) {
            return false;
        }
        if (id === newId) {
            return true;
        }
        this.battlePresentationDefinitions[newId] = {
            ...definition, id: newId,
        };
        delete this.battlePresentationDefinitions[id];
        for (const { owner, field } of this.getBattlePresentationReferences(id)) {
            owner[field] = newId;
        }
        return true;
    },

    removeSpriteEffectDefinition(id) {
        if (!this.getSpriteEffectDefinition(id) ||
            this.getSpriteEffectReferences(id).length) {
            this.lastBattlePresentationError =
                "This Sprite Effect is still referenced by a presentation.";
            return false;
        }
        delete this.spriteEffectDefinitions[id];
        return true;
    },

    removeBattlePresentationDefinition(id) {
        if (!this.getBattlePresentationDefinition(id) ||
            this.getBattlePresentationReferences(id).length) {
            this.lastBattlePresentationError =
                "This Battle Presentation is still referenced by a move, " +
                "weapon, party member, or World default.";
            return false;
        }
        delete this.battlePresentationDefinitions[id];
        return true;
    },

    renameViewportOverlayDefinition(id, newId) {
        const definition = this.getViewportOverlayDefinition(id);
        if (!definition || !this.isDefinitionId(newId) ||
            (id !== newId && this.getViewportOverlayDefinition(newId))) {
            return false;
        }
        if (id === newId) {
            return true;
        }
        if (!this.setViewportOverlayDefinition({ ...definition, id: newId })) {
            return false;
        }
        for (const presentation of Object.values(
            this.battlePresentationDefinitions)) {
            if (presentation.overlayId === id) {
                presentation.overlayId = newId;
            }
        }
        delete this.viewportOverlayDefinitions[id];
        return true;
    },

    getQuestDefinition(id) {
        return Object.hasOwn(this.questDefinitions, id)
            ? structuredClone(this.questDefinitions[id]) : null;
    },

    getQuestDefinitions() {
        return Object.values(this.questDefinitions).map(definition =>
            structuredClone(definition));
    },

    setQuestDefinition(definition) {
        try {
            const normalized = WorldQuestSchema.normalize(definition);
            this.questDefinitions[normalized.id] = normalized;
            return true;
        } catch (error) {
            console.error("Invalid quest definition", error);
            return false;
        }
    },

    renameQuestDefinition(id, newId) {
        const existing = this.getQuestDefinition(id);
        if (!existing || !this.isDefinitionId(newId) ||
            (newId !== id && this.getQuestDefinition(newId))) {
            return false;
        }
        if (id === newId) {
            return true;
        }
        this.questDefinitions[newId] = { ...existing, id: newId };
        delete this.questDefinitions[id];
        return true;
    },

    removeQuestDefinition(id) {
        if (!Object.hasOwn(this.questDefinitions, id)) {
            return false;
        }
        delete this.questDefinitions[id];
        return true;
    },

    isDefinitionId(id) {
        return typeof id === "string" && /^[A-Za-z0-9_-]+$/.test(id) &&
            id !== "prototype" && ! Object.hasOwn(Object.prototype, id);
    },

    isInventoryDefinitionId(id) {
        return this.isDefinitionId(id);
    },

    isRecord(value) {
        return value !== null && typeof value === "object" &&
            ! Array.isArray(value);
    },

    normalizePersuasionWeights(weights, qualityDefinitions =
        this.persuasionQualityDefinitions) {
        if (! this.isRecord(weights)) {
            throw new TypeError("Persuasion weights must be an object.");
        }
        const normalized = {};
        for (const [qualityId, weight] of Object.entries(weights)) {
            if (! Object.hasOwn(qualityDefinitions, qualityId)) {
                throw new TypeError(
                    `Unknown persuasion quality: ${qualityId}.`
                );
            }
            if (! Number.isFinite(weight) || weight < -1 || weight > 1) {
                throw new TypeError(
                    "Persuasion weights must be numbers from -1 through 1."
                );
            }
            normalized[qualityId] = weight;
        }
        return normalized;
    },

    normalizePersuasionQualityDefinition(definition) {
        if (! this.isRecord(definition) ||
            ! this.isDefinitionId(definition.id)) {
            throw new TypeError(
                "Persuasion quality definitions require a name/ID."
            );
        }
        if (definition.description !== undefined &&
            typeof definition.description !== "string") {
            throw new TypeError(
                "Persuasion quality descriptions must be strings."
            );
        }
        const normalized = structuredClone(definition);
        delete normalized.name;
        return normalized;
    },

    normalizeUtteranceDefinition(definition, qualityDefinitions =
        this.persuasionQualityDefinitions) {
        if (! this.isRecord(definition) ||
            ! this.isDefinitionId(definition.id) ||
            typeof definition.displayText !== "string" ||
            definition.displayText.trim() === "") {
            throw new TypeError(
                "Utterance definitions require an ID and display text."
            );
        }
        const normalized = structuredClone(definition);
        normalized.qualities = this.normalizePersuasionWeights(
            definition.qualities ?? {},
            qualityDefinitions
        );
        return normalized;
    },

    normalizePersuasionDefinition(persuasion, qualityDefinitions =
        this.persuasionQualityDefinitions) {
        if (! this.isRecord(persuasion)) {
            throw new TypeError(
                "Party member persuasion data must be an object."
            );
        }
        const normalized = structuredClone(persuasion);
        normalized.disposition = this.normalizePersuasionWeights(
            persuasion.disposition ?? {},
            qualityDefinitions
        );
        return normalized;
    },

    normalizeEntityInventory(inventory) {
        if (! this.isRecord(inventory)) {
            throw new TypeError("Entity inventory must be an object.");
        }
        const normalized = structuredClone(inventory);
        if (normalized.bitcoins !== undefined &&
            (! Number.isSafeInteger(normalized.bitcoins) ||
                normalized.bitcoins < 0)) {
            throw new TypeError(
                "Entity inventory bitcoins must be a nonnegative integer."
            );
        }
        for (const category of ["items", "weapons", "armor", "rings"]) {
            if (normalized[category] === undefined) {
                continue;
            }
            if (! this.isRecord(normalized[category]) ||
                Object.entries(normalized[category]).some(([id, quantity]) =>
                    ! this.isInventoryDefinitionId(id) ||
                    ! Number.isSafeInteger(quantity) || quantity <= 0)) {
                throw new TypeError(
                    `Entity inventory ${category} must contain positive ` +
                    "integer quantities keyed by definition ID."
                );
            }
        }
        return normalized;
    },

    normalizePartyConfigurationInventory(inventory,
        inventoryDefinitions = {
            itemDefinitions: this.itemDefinitions,
            weaponDefinitions: this.weaponDefinitions,
            armorDefinitions: this.armorDefinitions,
            ringDefinitions: this.ringDefinitions,
        }) {
        const normalized = this.normalizeEntityInventory(inventory);
        normalized.bitcoins ??= 0;
        for (const [category, collection] of [
            ["items", "itemDefinitions"],
            ["weapons", "weaponDefinitions"],
            ["armor", "armorDefinitions"],
            ["rings", "ringDefinitions"],
        ]) {
            normalized[category] ??= {};
            if (inventoryDefinitions && Object.keys(normalized[category])
                .some(id => ! inventoryDefinitions[collection]?.[id])) {
                throw new TypeError(
                    `Party configuration inventory references an unknown ` +
                    `${category} definition.`
                );
            }
        }
        return normalized;
    },

    normalizePartyConfigurationMemberOverrides(overrides,
        inventoryDefinitions = {
            weaponDefinitions: this.weaponDefinitions,
            armorDefinitions: this.armorDefinitions,
            ringDefinitions: this.ringDefinitions,
        }, moveDefinitions = this.moveDefinitions) {
        if (! this.isRecord(overrides)) {
            throw new TypeError("Party member overrides must be an object.");
        }
        const normalized = structuredClone(overrides);
        if (overrides.initialStatuses !== undefined || overrides.statusEffects !== undefined) throw new TypeError("Initial authored statuses are deferred; apply them through a validated gameplay script.");
        if (Object.hasOwn(overrides, "learnedMoves")) {
            normalized.learnedMoves = WorldMemberMoves.normalize(overrides.learnedMoves, moveDefinitions);
        }

        if (normalized.name !== undefined &&
            typeof normalized.name !== "string") {
            throw new TypeError("Party member override name must be a string.");
        }
        if (normalized.baseStats !== undefined) {
            const integerStats = new Set([
                "level", "experience", "totalExperience", "maxHp",
                "defense", "strength", "persuasion", "endurance",
                "speed", "luck",
            ]);
            if (! this.isRecord(normalized.baseStats) ||
                Object.entries(normalized.baseStats).some(([name, value]) =>
                    ! Number.isFinite(value) ||
                    integerStats.has(name) && ! Number.isSafeInteger(value) ||
                    ["level", "maxHp"].includes(name) && value < 1 ||
                    ! ["level", "maxHp"].includes(name) && value < 0)) {
                throw new TypeError(
                    "Party member base-stat overrides are invalid."
                );
            }
        }
        if (normalized.traits !== undefined &&
            ! this.isRecord(normalized.traits)) {
            throw new TypeError("Party member trait overrides are invalid.");
        }
        if (normalized.battleSpriteId !== undefined &&
            normalized.battleSpriteId !== null &&
            typeof normalized.battleSpriteId !== "string") {
            throw new TypeError("Party member battle sprite override is invalid.");
        }
        if (normalized.portrait !== undefined) {
            const portrait = normalized.portrait;
            const valid = this.isRecord(portrait) &&
                (portrait.name === undefined || portrait.name === null ||
                    typeof portrait.name === "string") &&
                (portrait.tint === undefined || portrait.tint === null ||
                    typeof portrait.tint === "string") &&
                (portrait.flipped === undefined ||
                    typeof portrait.flipped === "boolean");
            if (! valid) {
                throw new TypeError("Party member portrait override is invalid.");
            }
        }
        if (normalized.equipped !== undefined) {
            const equipped = normalized.equipped;
            const validId = (value, collection) => value === undefined ||
                value === null || typeof value === "string" &&
                (! inventoryDefinitions ||
                    Boolean(inventoryDefinitions[collection]?.[value]));
            const valid = this.isRecord(equipped) &&
                validId(equipped.weapon, "weaponDefinitions") &&
                validId(equipped.armor, "armorDefinitions") &&
                (equipped.ring === undefined ||
                    this.isRecord(equipped.ring) &&
                    validId(equipped.ring.left, "ringDefinitions") &&
                    validId(equipped.ring.right, "ringDefinitions"));
            if (! valid) {
                throw new TypeError(
                    "Party member equipment overrides are invalid."
                );
            }
        }
        return normalized;
    },

    normalizeEntityDefinition(definition, qualityDefinitions =
        this.persuasionQualityDefinitions) {
        if (! this.isRecord(definition) ||
            ! this.isDefinitionId(definition.id)) {
            throw new TypeError("Entity definition requires an ID.");
        }
        const normalized = structuredClone(definition);
        if (normalized.name !== undefined &&
            typeof normalized.name !== "string") {
            throw new TypeError(
                "Entity definition name must be a string."
            );
        }
        if (normalized.movementAllowance !== undefined &&
            (! Number.isSafeInteger(normalized.movementAllowance) ||
                normalized.movementAllowance < 0)) {
            throw new TypeError("Entity movementAllowance must be a nonnegative safe integer.");
        }
        if (normalized.spawnLifetime !== undefined && !["session", "visit"].includes(normalized.spawnLifetime)) {
            throw new TypeError("Entity spawnLifetime must be session or visit.");
        }
        if (normalized.startingKnowledge !== undefined) {
            normalized.startingKnowledge = GameMap.Knowledge.normalize(normalized.startingKnowledge);
        }
        if (normalized.mapCharacter !== undefined &&
            normalized.mapCharacter !== null &&
            typeof normalized.mapCharacter !== "string") {
            throw new TypeError(
                "Entity definition mapCharacter must be a string or null."
            );
        }
        if (normalized.minimap !== undefined) {
            normalized.minimap = typeof MinimapConfiguration !== "undefined"
                ? MinimapConfiguration.normalizeEntityMinimap(
                    normalized.minimap
                )
                : structuredClone(normalized.minimap);
        }
        delete normalized.minimapClassName;
        if (normalized.spriteId !== undefined &&
            normalized.spriteId !== null &&
            typeof normalized.spriteId !== "string") {
            throw new TypeError(
                "Entity definition spriteId must be a string or null."
            );
        }
        for (const property of ["spriteIds", "tags"]) {
            if (normalized[property] === undefined) {
                continue;
            }
            if (! Array.isArray(normalized[property]) ||
                normalized[property].some(value =>
                    typeof value !== "string" || value.length === 0)) {
                throw new TypeError(
                    `Entity definition ${property} must contain strings.`
                );
            }
            normalized[property] = [...new Set(normalized[property])];
        }
        for (const property of ["variables", "properties"]) {
            if (normalized[property] !== undefined &&
                ! this.isRecord(normalized[property])) {
                throw new TypeError(
                    `Entity definition ${property} must be an object.`
                );
            }
        }
        if (normalized.maxPartyMembers !== undefined &&
            (! Number.isSafeInteger(normalized.maxPartyMembers) ||
                normalized.maxPartyMembers < 1)) {
            throw new TypeError(
                "Entity maxPartyMembers must be a positive integer."
            );
        }
        if (normalized.partyConfigurationId !== undefined &&
            normalized.partyConfigurationId !== null &&
            ! this.isDefinitionId(normalized.partyConfigurationId)) {
            throw new TypeError(
                "Entity partyConfigurationId must be a definition ID or null."
            );
        }
        if (normalized.inventory !== undefined) {
            normalized.inventory = this.normalizeEntityInventory(
                normalized.inventory
            );
        }
        if (normalized.persuasion !== undefined) {
            throw new TypeError(
                "Persuasion disposition belongs to party member definitions."
            );
        }
        if (normalized.realtimeMovement !== undefined) {
            normalized.realtimeMovement = GameMap.normalizeRealtimeMovement(normalized.realtimeMovement);
        }
        return normalized;
    },

    normalizePartyConfigurationDefinition(definition, partyMemberDefinitions =
        this.partyMemberDefinitions, inventoryDefinitions = {
            itemDefinitions: this.itemDefinitions,
            weaponDefinitions: this.weaponDefinitions,
            armorDefinitions: this.armorDefinitions,
            ringDefinitions: this.ringDefinitions,
        }, moveDefinitions = this.moveDefinitions) {
        if (! this.isRecord(definition) ||
            ! this.isDefinitionId(definition.id) ||
            typeof definition.name !== "string" ||
            definition.name.trim() === "" ||
            ! Array.isArray(definition.variants) ||
            definition.variants.length === 0) {
            throw new TypeError(
                "Party configurations require an ID, name, and variant."
            );
        }
        const variantIds = new Set();
        const normalized = {
            id: definition.id,
            name: definition.name,
            variants: definition.variants.map((variant, variantIndex) => {
                if (! this.isRecord(variant) ||
                    ! this.isDefinitionId(variant.id) ||
                    variantIds.has(variant.id) ||
                    typeof variant.name !== "string" ||
                    variant.name.trim() === "" ||
                    ! Array.isArray(variant.members) ||
                    variant.members.length > GameMap.maximumPartyMembers) {
                    throw new TypeError(
                        `Party configuration ${definition.id} has an invalid ` +
                        `variant at index ${variantIndex}.`
                    );
                }
                variantIds.add(variant.id);
                const slotIds = new Set();
                const normalizedVariant = {
                    id: variant.id,
                    name: variant.name,
                    members: variant.members.map((member, memberIndex) => {
                        const valid = this.isRecord(member) &&
                            this.isDefinitionId(member.slotId) &&
                            ! slotIds.has(member.slotId) &&
                            this.isDefinitionId(member.definitionId) &&
                            Boolean(partyMemberDefinitions[
                                member.definitionId]) &&
                            (member.overrides === undefined ||
                                this.isRecord(member.overrides));
                        if (! valid) {
                            throw new TypeError(
                                `Party configuration ${definition.id}, ` +
                                `variant ${variant.id}, has an invalid member ` +
                                `at index ${memberIndex}.`
                            );
                        }
                        slotIds.add(member.slotId);
                        return {
                            slotId: member.slotId,
                            definitionId: member.definitionId,
                            overrides:
                                this.normalizePartyConfigurationMemberOverrides(
                                    member.overrides ?? {},
                                    inventoryDefinitions, moveDefinitions
                                ),
                            scripts: ObjectScripts.fromData(
                                member.scripts,
                                `partyConfiguration:${definition.id}/` +
                                `variant:${variant.id}/member:${member.slotId}`
                            ),
                        };
                    }),
                };
                if (variant.inventory !== undefined) {
                    normalizedVariant.inventory =
                        this.normalizePartyConfigurationInventory(
                            variant.inventory, inventoryDefinitions);
                }
                return normalizedVariant;
            }),
        };
        return normalized;
    },

    partyConfigurationDefinitionToData(definition) {
        return {
            id: definition.id,
            name: definition.name,
            variants: definition.variants.map(variant => ({
                id: variant.id,
                name: variant.name,
                ...(variant.inventory !== undefined
                    ? { inventory: structuredClone(variant.inventory) }
                    : {}),
                members: variant.members.map(member => ({
                    slotId: member.slotId,
                    definitionId: member.definitionId,
                    overrides: structuredClone(member.overrides),
                    scripts: ObjectScripts.toData(member.scripts),
                })),
            })),
        };
    },

    normalizePartyMemberDefinition(definition, qualityDefinitions =
        this.persuasionQualityDefinitions, moveDefinitions = this.moveDefinitions) {
        if (! this.isRecord(definition) ||
            ! this.isDefinitionId(definition.id)) {
            throw new TypeError("Party member definition requires an ID.");
        }
        const normalized = structuredClone(definition);
        if (definition.basicAttackPresentationId !== undefined) {
            normalized.basicAttackPresentationId =
                WorldBattleSchema.optionalId(
                    definition.basicAttackPresentationId,
                    "Party member basic attack presentation");
        }
        if (definition.initialStatuses !== undefined || definition.statusEffects !== undefined) throw new TypeError("Initial authored statuses are deferred; apply them through a validated gameplay script.");
        normalized.learnedMoves = WorldMemberMoves.normalize(definition.learnedMoves === undefined ? [] : definition.learnedMoves, moveDefinitions);

        if (normalized.name !== undefined &&
            typeof normalized.name !== "string") {
            throw new TypeError("Party member name must be a string.");
        }
        for (const property of ["battleSpriteId", "portraitId"]) {
            if (normalized[property] !== undefined &&
                normalized[property] !== null &&
                typeof normalized[property] !== "string") {
                throw new TypeError(
                    `Party member ${property} must be a string or null.`
                );
            }
        }
        if (normalized.baseStats !== undefined) {
            const integerStats = new Set([
                "level", "experience", "totalExperience", "maxHp",
                "defense", "strength", "persuasion", "endurance",
                "speed", "luck",
            ]);
            if (! this.isRecord(normalized.baseStats) ||
                Object.entries(normalized.baseStats).some(([name, value]) =>
                    ! Number.isFinite(value) ||
                    integerStats.has(name) &&
                        ! Number.isSafeInteger(value) ||
                    ["level", "maxHp"].includes(name) && value < 1 ||
                    ! ["level", "maxHp"].includes(name) && value < 0)) {
                throw new TypeError("Party member baseStats are invalid.");
            }
        }
        if (normalized.traits !== undefined &&
            ! this.isRecord(normalized.traits)) {
            throw new TypeError("Party member traits must be an object.");
        }
        if (normalized.persuasion !== undefined) {
            normalized.persuasion = this.normalizePersuasionDefinition(
                normalized.persuasion,
                qualityDefinitions
            );
        }
        if (normalized.portrait !== undefined) {
            const portrait = normalized.portrait;
            const valid = this.isRecord(portrait) &&
                (portrait.name === undefined ||
                    typeof portrait.name === "string") &&
                (portrait.tint === undefined || portrait.tint === null ||
                    typeof portrait.tint === "string") &&
                (portrait.flipped === undefined ||
                    typeof portrait.flipped === "boolean");
            if (! valid) {
                throw new TypeError("Party member portrait is invalid.");
            }
        }
        if (normalized.voice !== undefined) {
            normalized.voice = WorldPartyMemberVoice.normalize(
                normalized.voice
            );
        }
        if (normalized.talkSlots !== undefined &&
            (! Array.isArray(normalized.talkSlots) ||
                normalized.talkSlots.some(slot =>
                    ! Array.isArray(slot) || slot.some(line =>
                        typeof line !== "string")))) {
            throw new TypeError("Party member talkSlots are invalid.");
        }
        if (normalized.releaseMessages !== undefined &&
            (! Array.isArray(normalized.releaseMessages) ||
                normalized.releaseMessages.some(message =>
                    typeof message !== "string"))) {
            throw new TypeError("Party member releaseMessages are invalid.");
        }
        if (normalized.statPoints !== undefined &&
            (! Number.isSafeInteger(normalized.statPoints) ||
                normalized.statPoints < 0)) {
            throw new TypeError(
                "Party member statPoints must be a nonnegative integer."
            );
        }
        if (normalized.equipped !== undefined) {
            const equipped = normalized.equipped;
            const nullableId = value => value === undefined ||
                value === null || typeof value === "string";
            const valid = this.isRecord(equipped) &&
                nullableId(equipped.weapon) && nullableId(equipped.armor) &&
                (equipped.ring === undefined ||
                    this.isRecord(equipped.ring) &&
                    nullableId(equipped.ring.left) &&
                    nullableId(equipped.ring.right));
            if (! valid) {
                throw new TypeError("Party member equipped data is invalid.");
            }
        }
        return normalized;
    },

    normalizeInventoryDefinition(definition, type = "item") {
        const normalized = structuredClone(definition);
        if (normalized.legacyAdapterId !== undefined ||
            normalized.legacyUse !== undefined) {
            throw new TypeError(
                `Inventory definition '${definition.id}' uses a retired ` +
                "legacy adapter field.");
        }
        normalized.scripts = ObjectScripts.copyOwner(definition,
            `${type}Definition:${definition.id}`).scripts;
        if (["weapon", "armor", "ring"].includes(type)) {
            for (const field of ["accuracyModifier", "evasionModifier"])
                normalized[field] = WorldCombatAccuracy.normalizeModifier(definition[field]);
        }
        if (type === "weapon" &&
            definition.attackPresentationId !== undefined) {
            normalized.attackPresentationId = WorldBattleSchema.optionalId(
                definition.attackPresentationId, "Weapon attack presentation");
        }
        if (normalized.icon !== undefined &&
            (! this.isRecord(normalized.icon) ||
                typeof normalized.icon.src !== "string" ||
                normalized.icon.src.trim() === "" ||
                normalized.icon.mimeType !== undefined &&
                typeof normalized.icon.mimeType !== "string" ||
                normalized.icon.sourcePath !== undefined &&
                typeof normalized.icon.sourcePath !== "string")) {
            throw new TypeError(
                `Inventory definition '${definition.id}' has an invalid icon.`);
        }
        if (type === "item") {
            const effect = normalized.effect;
            const validEffect = effect === undefined ||
                effect?.type === "heal" &&
                    Number.isSafeInteger(effect.amount) && effect.amount > 0 ||
                effect?.type === "healPercentage" &&
                    Number.isFinite(effect.percentage) &&
                    effect.percentage > 0 && effect.percentage <= 1;
            if (! validEffect) {
                throw new TypeError(
                    `Item '${definition.id}' has an invalid effect.`);
            }
            const policy = normalized.usePolicy;
            const validPolicy = policy === undefined ||
                policy !== null && typeof policy === "object" &&
                ! Array.isArray(policy) &&
                Array.isArray(policy.contexts) &&
                policy.contexts.every(context =>
                    ["exploration", "battle"].includes(context)) &&
                new Set(policy.contexts).size === policy.contexts.length &&
                ["onSuccess", "never"].includes(policy.consumption) &&
                ["builtIn", "scripted"].includes(
                    policy.effectMode) &&
                ["partyMember", "playerCharacter"].includes(
                    policy.actor?.role) &&
                ["none", "member"].includes(policy.target?.kind) &&
                ["sameParty", "enemy"].includes(policy.target?.allegiance) &&
                [policy.actor.living, policy.actor.canUseItems,
                    policy.target.allowSelf, policy.target.living,
                    policy.target.wounded, policy.target.required]
                    .every(value => typeof value === "boolean");
            if (! validPolicy) {
                throw new TypeError(
                    `Item '${definition.id}' has an invalid use policy.`);
            }
            const messages = normalized.messages;
            const validMessages = messages === undefined ||
                messages !== null && typeof messages === "object" &&
                ! Array.isArray(messages) &&
                (messages.useSuccess === undefined ||
                    typeof messages.useSuccess === "string");
            if (! validMessages) {
                throw new TypeError(
                    `Item '${definition.id}' has invalid messages.`);
            }
        }
        delete normalized.chestDrop;
        delete normalized.chestDropChance;
        delete normalized.merchantStockChance;
        return normalized;
    },

    getInventoryDefinition(collection, id) {
        return this[collection]?.[id] ?? null;
    },

    getInventoryDefinitions(collection) {
        return Object.values(this[collection] ?? {});
    },

    setInventoryDefinition(collection, label, definition) {
        if (collection === "weaponDefinitions" &&
            !this.isKnownBattlePresentationId(
                definition?.attackPresentationId)) {
            return false;
        }
        if (! this.isInventoryDefinitionId(definition?.id)) {
            console.error(
                `${label} definition ID must use letters, numbers, hyphens or underscores`,
                { definition }
            );
            return false;
        }

        try {
            this[collection][definition.id] =
                this.normalizeInventoryDefinition(definition,
                    label.toLowerCase());
        } catch (error) {
            console.error(error.message);
            return false;
        }
        return true;
    },

    visitInventoryDefinitionReferences(collection, id, visit = () => {}) {
        const category = {
            itemDefinitions: "items",
            weaponDefinitions: "weapons",
            armorDefinitions: "armor",
            ringDefinitions: "rings",
        }[collection];
        const equipmentPath = {
            weaponDefinitions: ["weapon"],
            armorDefinitions: ["armor"],
            ringDefinitions: ["ring", "left"],
        }[collection];
        let count = 0;
        const inventory = owner => {
            if (owner?.inventory?.[category] &&
                Object.hasOwn(owner.inventory[category], id)) {
                count++;
                visit(owner.inventory[category], id, "inventory");
            }
        };
        const equipped = owner => {
            const value = owner?.equipped;
            if (! value || ! equipmentPath) return;
            const paths = collection === "ringDefinitions"
                ? [["ring", "left"], ["ring", "right"]]
                : [equipmentPath];
            for (const path of paths) {
                const parent = path.length === 1 ? value : value[path[0]];
                const key = path.at(-1);
                if (parent?.[key] === id) {
                    count++;
                    visit(parent, key, "equipment");
                }
            }
        };
        for (const entity of Object.values(this.entityDefinitions)) {
            inventory(entity);
        }
        for (const member of Object.values(this.partyMemberDefinitions)) {
            equipped(member);
        }
        for (const configuration of Object.values(
            this.partyConfigurationDefinitions)) {
            for (const variant of configuration.variants) {
                inventory(variant);
                for (const member of variant.members) {
                    equipped(member.overrides);
                }
            }
        }
        for (const gameMap of this.maps) {
            for (const placement of gameMap.entityPlacements) {
                inventory({ inventory: placement.properties?.inventory });
                for (const member of placement.party ?? []) {
                    equipped(member.overrides);
                }
            }
        }
        return count;
    },

    renameInventoryDefinition(collection, id, newId) {
        const definition = this[collection]?.[id];
        if (! definition || ! this.isInventoryDefinitionId(newId)) {
            return false;
        }

        if (id === newId) {
            return true;
        }

        if (this[collection][newId]) {
            return false;
        }

        this[collection][newId] = {
            ...structuredClone(definition),
            id: newId,
        };
        delete this[collection][id];
        this.visitInventoryDefinitionReferences(collection, id,
            (owner, key, referenceType) => {
                if (referenceType === "inventory") {
                    owner[newId] = owner[id];
                    delete owner[id];
                } else {
                    owner[key] = newId;
                }
            });
        return true;
    },

    removeInventoryDefinition(collection, id) {
        if (! this[collection]?.[id] ||
            this.visitInventoryDefinitionReferences(collection, id) > 0) {
            return false;
        }

        delete this[collection][id];
        return true;
    },

    getItemDefinition(id) {
        return this.getInventoryDefinition("itemDefinitions", id);
    },

    getItemDefinitions() {
        return this.getInventoryDefinitions("itemDefinitions");
    },

    setItemDefinition(definition) {
        return this.setInventoryDefinition(
            "itemDefinitions",
            "Item",
            definition
        );
    },

    renameItemDefinition(id, newId) {
        return this.renameInventoryDefinition("itemDefinitions", id, newId);
    },

    removeItemDefinition(id) {
        return this.removeInventoryDefinition("itemDefinitions", id);
    },

    getWeaponDefinition(id) {
        return this.getInventoryDefinition("weaponDefinitions", id);
    },

    getWeaponDefinitions() {
        return this.getInventoryDefinitions("weaponDefinitions");
    },

    setWeaponDefinition(definition) {
        return this.setInventoryDefinition(
            "weaponDefinitions",
            "Weapon",
            definition
        );
    },

    renameWeaponDefinition(id, newId) {
        return this.renameInventoryDefinition("weaponDefinitions", id, newId);
    },

    removeWeaponDefinition(id) {
        return this.removeInventoryDefinition("weaponDefinitions", id);
    },

    getArmorDefinition(id) {
        return this.getInventoryDefinition("armorDefinitions", id);
    },

    getArmorDefinitions() {
        return this.getInventoryDefinitions("armorDefinitions");
    },

    setArmorDefinition(definition) {
        return this.setInventoryDefinition(
            "armorDefinitions",
            "Armor",
            definition
        );
    },

    renameArmorDefinition(id, newId) {
        return this.renameInventoryDefinition("armorDefinitions", id, newId);
    },

    removeArmorDefinition(id) {
        return this.removeInventoryDefinition("armorDefinitions", id);
    },

    getRingDefinition(id) {
        return this.getInventoryDefinition("ringDefinitions", id);
    },

    getRingDefinitions() {
        return this.getInventoryDefinitions("ringDefinitions");
    },

    setRingDefinition(definition) {
        return this.setInventoryDefinition(
            "ringDefinitions",
            "Ring",
            definition
        );
    },

    renameRingDefinition(id, newId) {
        return this.renameInventoryDefinition("ringDefinitions", id, newId);
    },

    removeRingDefinition(id) {
        return this.removeInventoryDefinition("ringDefinitions", id);
    },

    getRegion(id) {
        return this.regions.find(region => region.id === id) ?? null;
    },

    createRegion(name) {
        const ids = new Set(this.regions.map(region => region.id));
        const region = {
            id: this.createUniqueId("region", ids),
            name,
            variables: {},
            scripts: ObjectScripts.create(),
        };

        this.regions.push(region);
        return region;
    },

    renameRegion(id, name) {
        const region = this.getRegion(id);
        if (! region || typeof name !== "string") {
            return false;
        }

        const trimmedName = name.trim();
        if (! trimmedName) {
            return false;
        }

        region.name = trimmedName;
        return true;
    },

    removeRegion(id) {
        const index = this.regions.findIndex(e => e.id === id);
        if (index === -1) {
            return false;
        }

        if (this.getMapsForRegion(id).length > 0) {
            return false;
        }

        this.regions.splice(index, 1);
        return true;
    },

    getMap(id) {
        return this.maps.find(gameMap => gameMap.id === id) ?? null;
    },

    getMapsForRegion(regionId) {
        return this.maps.filter(gameMap => gameMap.regionId === regionId);
    },

    createMap(regionId, name, width, height) {
        if (! this.getRegion(regionId)) {
            return null;
        }

        const ids = new Set(this.maps.map(gameMap => gameMap.id));
        const gameMap = new GameMap(width, height, {
            id: this.createUniqueId("map", ids),
            name,
            regionId,
        });

        this.maps.push(gameMap);
        this.startingLocation ??= { mapId: gameMap.id, entranceId: null };
        return gameMap;
    },

    moveMapToRegion(mapId, regionId) {
        const gameMap = this.getMap(mapId);
        const region = this.getRegion(regionId);

        if (! gameMap || ! region || gameMap.regionId === regionId) {
            return false;
        }

        gameMap.regionId = regionId;
        return true;
    },

    removeMap(id) {
        const index = this.maps.findIndex(gameMap => gameMap.id === id);
        if (index === -1) {
            return false;
        }

        this.maps.splice(index, 1);
        if (this.startingLocation?.mapId === id) {
            this.startingLocation = this.maps[0]
                ? { mapId: this.maps[0].id, entranceId: null } : null;
        }
        return true;
    },

    createUniqueId(prefix, existingIds) {
        let number = 1;
        let id = `${prefix}-${number}`;

        while (existingIds.has(id)) {
            number++;
            id = `${prefix}-${number}`;
        }

        return id;
    },
};
