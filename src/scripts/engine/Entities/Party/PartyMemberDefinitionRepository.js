"use strict";

const PartyMemberRepositoryMoves = typeof PartyMemberMoves !== "undefined" ? PartyMemberMoves
    : typeof require === "function" ? require("./PartyMemberMoves.js") : null;

const PartyMemberDefinitionBuilder = typeof PartyMemberBuilder !== "undefined"
    ? PartyMemberBuilder
    : typeof require === "function"
        ? require("./PartyMemberBuilder.js")
        : null;
const PartyMemberRepositoryVoice =
    typeof PartyMemberVoice !== "undefined"
        ? PartyMemberVoice
        : typeof require === "function"
            ? require("./PartyMemberVoice.js")
            : null;

/** Creates runtime party members from serializable World definitions. */
const PartyMemberDefinitionRepository = {
    baseStats: Object.freeze({
        level: 1,
        maxHp: 10,
        defense: 0,
        strength: 0,
        persuasion: 0,
        endurance: 0,
        speed: 0,
        luck: 0,
    }),

    create(definition, world = typeof World !== "undefined" ? World : null) {
        if (! definition || typeof definition !== "object" ||
            Array.isArray(definition)) {
            throw new TypeError("A party member definition is required.");
        }
        const id = typeof definition.id === "string" && definition.id
            ? definition.id : null;
        if (! id) {
            throw new TypeError("Party member definitions require an ID.");
        }

        const stats = this.createStats(definition.baseStats);
        const member = PartyMemberDefinitionBuilder(
            definition.name ?? id,
            stats
        );
        return this.apply(member, definition, { resetStats: false, world });
    },

    createStats(baseStats = {}) {
        const values = { ...this.baseStats, ...(baseStats ?? {}) };
        return {
            core: {
                hp: values.maxHp,
                maxHp: values.maxHp,
                defense: values.defense,
                strength: values.strength,
                persuasion: values.persuasion,
                endurance: values.endurance,
                speed: values.speed,
                luck: values.luck,
            },
            progression: {
                level: values.level,
                experience: values.experience ?? 0,
                totalExperience: values.totalExperience ?? 0,
            },
        };
    },

    apply(member, definition, options = {}) {
        if (! member || typeof member !== "object") {
            throw new TypeError("A runtime party member is required.");
        }
        if (! definition || typeof definition !== "object" ||
            Array.isArray(definition) || typeof definition.id !== "string" ||
            definition.id.length === 0) {
            throw new TypeError("A valid party member definition is required.");
        }

        const world = options.world ?? (typeof World !== "undefined" ? World : null);
        const resolveMove = id => world?.getMoveDefinition?.(id) ?? null;
        const learnedMoves = options.preserveLearnedMoves
            ? null : PartyMemberRepositoryMoves.initialize(definition.learnedMoves === undefined ? [] : definition.learnedMoves, resolveMove);
        if (options.resetStats !== false) {
            member.stats = this.createStats(definition.baseStats);
        }
        member.resolveMoveDefinition = resolveMove;
        if (learnedMoves) member.learnedMoves = learnedMoves;
        member.type = definition.id;
        member.name = definition.name ?? definition.id;
        member.battleSpriteId = definition.battleSpriteId ?? null;
        member.traits = {
            sightRange: 2,
            sightSensitivity: 1,
            fieldOfView: 90,
            hearingRange: 5,
            hearingSensitivity: 1,
            persuasionAttempts: 0,
            hands: ["left", "right"],
            canAttack: true,
            canPersuade: false,
            canRun: true,
            canUse: false,
            canEquip: true,
            isFlying: false,
            ...structuredClone(definition.traits ?? {}),
        };
        member.portrait = {
            name: definition.portraitId ?? definition.portrait?.name ?? "",
            tint: definition.portrait?.tint ?? null,
            flipped: definition.portrait?.flipped === true,
        };
        member.voice = PartyMemberRepositoryVoice.normalize(definition.voice);
        member.persuasion = structuredClone(
            definition.persuasion ?? { disposition: {} }
        );
        if (Array.isArray(definition.talkSlots)) {
            member.talkSlots = structuredClone(definition.talkSlots);
        }
        member.statPoints = Number.isSafeInteger(definition.statPoints) &&
            definition.statPoints >= 0 ? definition.statPoints : 0;
        member.equipped = {
            weapon: definition.equipped?.weapon ?? null,
            armor: definition.equipped?.armor ?? null,
            ring: {
                left: definition.equipped?.ring?.left ?? null,
                right: definition.equipped?.ring?.right ?? null,
            },
        };
        if (Array.isArray(definition.releaseMessages)) {
            member.releaseMessages = structuredClone(
                definition.releaseMessages
            );
        } else {
            delete member.releaseMessages;
        }
        return member;
    },

    createRestoreShell(state, world = null) {
        const definition = typeof state?.type === "string"
            ? world?.getPartyMemberDefinition?.(state.type) : null;
        return definition
            ? this.create(definition, world)
            : PartyMemberDefinitionBuilder(state?.name, state?.stats);
    },
};

if (typeof module !== "undefined") {
    module.exports = PartyMemberDefinitionRepository;
}
