"use strict";

const CombatAccuracy = typeof BattleAccuracy !== "undefined" ? BattleAccuracy
    : typeof require === "function" ? require("./BattleAccuracy.js") : null;

const BattlePersuasionEvaluator =
    typeof PersuasionEvaluator !== "undefined"
        ? PersuasionEvaluator
        : typeof require === "function"
            ? require("../Persuasion/PersuasionEvaluator.js")
            : null;

/** Trusted, atomic HP boundary. Direct damage bypasses numeric Defense only. */
const BattleEffectResolver = {
    resolve(battle, { actor, target, amount, mode = "physical" }) {
        if (! battle.isActive || ! battle.isActiveBattleParticipant(actor) ||
            ! battle.isActiveBattleParticipant(target) ||
            ! Number.isSafeInteger(amount) || amount < 0 || amount > 1000000000 ||
            ! ["physical", "direct", "healing"].includes(mode)) return false;
        const statuses = target.statusService;
        if (statuses?.record(target)) {
            const version = battle.responseVersion;
            return statuses.resolve({ actor, target, amount, mode, battle,
                isValid: () => battle.isActive && battle.responseVersion === version });
        }
        const before = target.stats.core.hp;
        const calculatedDamage = mode === "healing" ? 0 : mode === "physical"
            ? Math.max(0, amount - Math.floor(target.getEffectiveCoreStat("defense") / 2)) : amount;
        if (mode === "healing") {
            target.heal(amount, false);
        } else {
            target.damage(calculatedDamage, false);
        }
        return Object.freeze({ requestedAmount: amount, calculatedDamage,
            actualHpLost: Math.max(0, before - target.stats.core.hp),
            actualHpGained: Math.max(0, target.stats.core.hp - before),
            targetWasDefeated: before > 0 && target.isDead(), mode });
    },
};

/**
 * One action lifecycle: execution gate -> resource/effect commit -> immediate
 * settlement snapshot -> actionResolved -> new memberDeath responses -> authored
 * afterUse/action presentation -> completion -> encounter settlement/next action.
 * Gameplay never waits for a presentation cue. Persistent status reactions and
 * action hooks settle before the snapshot in resolveResponse.
 * Only nextMove advances actions. A response may cancel remaining presentation,
 * but cannot refund a committed resource or restart its gameplay effects.
 */
const BattleSystem = {
    // Whether or not the battle system is active
    isActive: false,

    // The player entity that's participating in the fight
    playerEntity: null,

    // The opponent entity that's participating in the fight
    enemyEntity: null,

    // Which side, if either, gets a free turn
    // Valid values include "player", "enemy", or null
    entityAdvantage: null,

    // A randomized list of all party member IDs used to break speed ties
    // This list is generated at the start of each battle
    tiebreakerScale: [],

    // The moves that are registered and executed for a given turn
    queuedMoves: [],

    // @TODO Implement persuasion limits
    // The number of persuasion attempts used, keyed by party member ID
    persuasionAttempts: {},

    // Which members of either side will change teams post-battle
    persuadedMembers: {
        joiningPlayer: [],
        joiningEnemy: [],
    },

    // Party members removed from this encounter without being defeated.
    battleDepartures: new Map(),

    // Speed stat adjustments based on the type of move being made
    _moveSpeed: {
        run: 10,
        "use item": 7,
        persuade: 5,
        "equip ring": 6,
        "equip weapon": 5,
        "equip armor": 4,
        attack: 0,
    },

    /**
     * Set of flags that can exist on each participating entity to dictate which
     * moves can or can't be executed for the duration of the battle
     *
     * Battle constraint flags include:
     * - "playerEntityAttack"
     * - "playerEntityPersuade"
     * - "playerEntityRun"
     * - "playerEntityUseItem"
     * - "playerEntityEquipWeapon"
     * - "playerEntityEquipArmor"
     * - "playerEntityEquipRing"
     * - "enemyEntityAttack"
     * - "enemyEntityPersuade"
     * - "enemyEntityRun"
     * - "enemyEntityUseItem"
     * - "enemyEntityEquipWeapon"
     * - "enemyEntityEquipArmor"
     * - "enemyEntityEquipRing"
     */
    battleRestrictions: [],

    // Tracks which of the player's party members are queuing moves
    // This is updated outside of the battle system, but is reset within it
    playerPartyMemberIndex: 0,

    // Various event callbacks used to tie into the battle system
    onBattleResponse: null,
    onEntityDefeat: null,
    responseRoster: { player: [], enemy: [] },
    responseVersion: 0,
    responsePending: 0,
    _responseDeaths: new Set(),
    _endingResponse: false,
    _battleEnded: false,
    _settledDefeats: new WeakSet(),
    random: () => Math.random(),
    getCombatWorld: () => null,

    getHitChance(actor, target, move = null) {
        if (!this.isActive || !this.isActiveBattleParticipant(actor) ||
            !this.isActiveBattleParticipant(target)) return false;
        try {
            return CombatAccuracy.forAction(this.getCombatWorld(), actor, target, move);
        } catch (error) {
            console.warn("Invalid combat accuracy inputs", error);
            return false;
        }
    },
    resolveAccuracy(hitChance) {
        const connected = CombatAccuracy.roll(hitChance, () => this.random());
        return CombatAccuracy.facts({ hitChance, accuracyChecked: true,
            attackConnected: connected, hitResult: connected ? "hit" : "miss" });
    },
    animationsEnabled: true,
    statusEffects: null,
    onPendingOrderChanged: null,
    activeAction: null,
    roundCommitted: false,
    committedOrder: [],
    onCancelAction: null,
    onEncounterCancelled: null,
    onMoveScript: null,
    onMoveCanUse: null,
    onLearnedMoveEnd: null,
    onMoveCancelled: null,

    invalidateResponses() {
        this.statusEffects?.clock.cancelRound();
        const wasActive = this.isActive;
        ++this.responseVersion;
        this.activeAction?.cancel?.();
        if (this.activeAction) this.onCancelAction?.();
        this.activeAction = null;
        this.roundCommitted = false;
        this.committedOrder = [];
        this.responsePending = 0;
        this._endingResponse = false;
        this.isActive = false;
        this.queuedMoves = [];
        if (this.enemyEntity) this.enemyEntity.deferCombatDefeat = false;
        if (wasActive) this.onEncounterCancelled?.();
    },

    async notifyResponse(name, detail) {
        const version = this.responseVersion;
        ++this.responsePending;
        try {
            await this.onBattleResponse?.(name, detail, this);
        } catch (error) {
            console.error("Battle response failed", error);
        } finally {
            if (this.responseVersion === version) {
                --this.responsePending;
            }
        }
        return this.responseVersion === version;
    },

    async resolveResponse(detail) {
        const version = this.responseVersion;
        const targetWasAlive = detail.target?.isDead?.() === false;
        if (detail.actor?.statusService) {
            detail.actor.statusService.emit(detail.actor, "afterAction", detail);
            detail.actor.statusService.emit(detail.actor, "turnEnd", detail);
        }
        if (this.activeAction) this.activeAction.actionResponded = true;
        // The immediate effects are complete. Capture results and new deaths
        // before any suspended response; never infer them again after media.
        const attackAction = ["attack", "learned move"].includes(detail.actionType);
        const targetWasDefeated = detail.targetWasDefeated === true ||
            !attackAction && targetWasAlive && detail.target?.isDead?.() === true;
        const outcome = Object.freeze({ ...detail, ...CombatAccuracy.facts(detail), targetWasDefeated });
        const participants = [...this.responseRoster.player,
            ...this.responseRoster.enemy];
        const deceased = participants.filter(member =>
            member.isDead() && ! this._responseDeaths.has(member));
        this._responseDeaths = new Set(participants.filter(member =>
            member.isDead()));
        const actionCurrent = await this.notifyResponse("actionResolved", outcome);
        if (! actionCurrent || this.responseVersion !== version || ! this.isActive) {
            return false;
        }
        for (const member of deceased) {
            const deathCurrent = await this.notifyResponse("memberDeath", Object.freeze({
                ...outcome, deceased: member,
            }));
            if (! deathCurrent || this.responseVersion !== version || ! this.isActive) {
                return false;
            }
        }
        return true;
    },

    onEncounter: null,
    onQueueMove: null,
    onRequeueMove: null,
    onMoveStart: null,
    onMoveEnd: null,
    onActionPhaseStart: null,
    onActionPhaseEnd: null,
    onCommandPhaseStart: null,
    onCommandPhaseEnd: null,
    onAttackEnd: null,
    onPersuasionAttempt: null,
    onPersuasionPhrase: null,
    onPersuadeEnd: null,
    onRunEnd: null,
    onUseItemEnd: null,
    onEquipWeaponEnd: null,
    onEquipArmorEnd: null,
    onEquipRingEnd: null,
    onEncounterEnd: null,

    /**
     * Start a fight between two opponents
     *
     * @param MapEntity playerEntity The player's entity
     * @param MapEntity enemyEntity The opponent's entity
     * @param "player"|"enemy"|null entityAdvantage Which side gets a free turn
     */
    startEncounter: function(
        playerEntity,
        enemyEntity,
        entityAdvantage = null
    ) {
        if (this.isActive || this._endingResponse) {
            console.warn("An encounter is already active");
            return;
        }

        if (! this.hasParty(playerEntity)) {
            console.warn(
                "Player entity has no party. Cannot start battle",
                { playerEntity }
            );
            return;
        }

        if (! this.hasParty(enemyEntity)) {
            console.warn(
                "Enemy entity has no party. Cannot start battle",
                { enemyEntity }
            );
            return;
        }

        this.invalidateResponses();
        this.responseRoster = { player: [...playerEntity.party],
            enemy: [...enemyEntity.party] };
        this._responseDeaths = new Set([...playerEntity.party,
            ...enemyEntity.party].filter(member => member.isDead()));
        this._battleEnded = false;
        this._settledDefeats = new WeakSet();
        this.isActive = true;
        if (this.statusEffects) this.statusEffects.battle = this;
        this.queuedMoves = [];
        this.persuasionAttempts = {};
        this.persuadedMembers = {
            joiningPlayer: [],
            joiningEnemy: [],
        };
        this.battleDepartures = new Map();
        this.playerEntity = playerEntity;
        this.enemyEntity = enemyEntity;
        // Party-member damage calls checkForDeath immediately. Keep the
        // opponent bound until encounter settlement can run its before-defeat
        // script. Player death retains its established behavior.
        enemyEntity.deferCombatDefeat = true;
        for (const member of [...playerEntity.party, ...enemyEntity.party]) {
            // Explicit compatibility adapter: persuasion enrage remains a
            // nonpersistent encounter-only multiplier until authored content
            // migrates. It does not share/reset persistent status instances.
            member.battleStatuses = {};
            if (this.statusEffects && ! this.statusEffects.record(member)) this.statusEffects.attach(member, null, {
                active: () => Boolean(member.parent?.isActive && member.parent?.isAlive),
                valid: () => member.parent?.party?.includes(member) === true,
            });
        }
        this.generateTiebreakerScale();
        this.setBattleRestrictions();

        this.entityAdvantage = ["player", "enemy"].includes(entityAdvantage)
             ? entityAdvantage
             : null;

        // Encounter callbacks can complete synchronously if no transition
        // overlay was authored. The party cursor must already be valid.
        this.playerPartyMemberIndex = 0;
        this.onEncounter?.(
            this.playerEntity,
            this.enemyEntity,
            this.entityAdvantage
        );

        if (this.entityAdvantage !== "player") {
            this.queueEnemyMoves();
        }
        if (this.entityAdvantage !== "enemy") {
            this.onCommandPhaseStart?.();
        }
    },

    /**
     * Sets restrictions on any moves within the battle system
     *
     * Restrictions may be set on either MapEntity via a "battleRestrictions"
     * array. These will prevent moves of those class from being registered or
     * executed. For instance, if either MapEntity has a battleRestrictions
     * array containing "playerEntityRun", then the player's team cannot run
     * from the battle for the duration of the fight
     */
    setBattleRestrictions: function() {
        const validRestrictions = [
            "playerEntityAttack",
            "playerEntityPersuade",
            "playerEntityRun",
            "playerEntityUseItem",
            "playerEntityEquipWeapon",
            "playerEntityEquipArmor",
            "playerEntityEquipRing",
            "enemyEntityAttack",
            "enemyEntityPersuade",
            "enemyEntityRun",
            "enemyEntityUseItem",
            "enemyEntityEquipWeapon",
            "enemyEntityEquipArmor",
            "enemyEntityEquipRing",
            "playerEntityMoves",
            "enemyEntityMoves",
        ];

        // Restricting these because they aren't implemented yet
        this.battleRestrictions = [
            "playerEntityEquipWeapon",
            "playerEntityEquipArmor",
            "playerEntityEquipRing",
        ];

        for (const entity of [this.playerEntity, this.enemyEntity]) {
            if (! Array.isArray(entity.battleRestrictions)) {
                continue;
            }

            for (const restriction of entity.battleRestrictions) {
                const addRestriction =
                    validRestrictions.includes(restriction) &&
                    ! this.battleRestrictions.includes(restriction);

                if (addRestriction) {
                    this.battleRestrictions.push(restriction);
                }
            }
        }
    },

    actorIsPlayer: function(partyMember) {
        return this.playerEntity?.party?.includes(partyMember) === true;
    },

    // @TODO Make sure that these checks also include effective trait lookups
    //       for the given party member, eg:
    //       partyMember?.getEffectiveTrait("canAttack")
    attackRestricted: function(partyMember) {
        return this._hasBattleRestriction(partyMember, "Attack");
    },

    persuadeRestricted: function(partyMember) {
        return this._hasBattleRestriction(partyMember, "Persuade");
    },

    runRestricted: function(partyMember) {
        return this._hasBattleRestriction(partyMember, "Run");
    },

    useItemRestricted: function(partyMember) {
        return this._hasBattleRestriction(partyMember, "UseItem");
    },

    equipWeaponRestricted: function(partyMember) {
        return this._hasBattleRestriction(partyMember, "EquipWeapon");
    },

    equipArmorRestricted: function(partyMember) {
        return this._hasBattleRestriction(partyMember, "EquipArmor");
    },

    equipRingRestricted: function(partyMember) {
        return this._hasBattleRestriction(partyMember, "EquipRing");
    },

    _hasBattleRestriction: function(partyMember, move) {
        if (! partyMember) {
            return true;
        }

        const type = { Attack: "attack", Persuade: "persuade", Run: "run", UseItem: "use item", Moves: "learned move" }[move];
        if (type && partyMember.statusService && ! partyMember.statusService.actionAllowed(partyMember, type)) return true;
        return this.battleRestrictions.includes(
            (this.actorIsPlayer(partyMember) ? "playerEntity" : "enemyEntity") +
            move
        );
    },

    hasPersuasionAttempts: function(partyMember) {
        const attempts = this.persuasionAttempts[partyMemberId] ?? 0;
        const maxAttempts = partyMember.traits.persuasionAttempts ?? 0;
        return attempts < maxAttempts;
    },

    hasParty: function(entity) {
        return entity?.party?.filter(e => ! e.isDead()).length > 0;
    },

    isActiveBattleParticipant(member) {
        if (! member || member.isDead?.() ||
            this.battleDepartures?.has(member)) {
            return false;
        }
        return this.playerEntity?.party?.includes(member) === true ||
            this.enemyEntity?.party?.includes(member) === true;
    },

    getLivingBattleMembers(entity) {
        return (entity?.party ?? []).filter(member =>
            this.isActiveBattleParticipant(member));
    },

    getBattleRoster(entity) {
        if (entity === this.playerEntity) {
            return this.responseRoster?.player ?? [];
        }
        if (entity === this.enemyEntity) {
            return this.responseRoster?.enemy ?? [];
        }
        return [];
    },

    getBattleResolution(entity) {
        const resolution = { defeated: [], joined: [], left: [] };
        for (const member of this.getBattleRoster(entity)) {
            const departure = this.battleDepartures?.get(member);
            if (departure === "joined" || departure === "left") {
                resolution[departure].push(member);
            } else if (member.isDead?.()) {
                resolution.defeated.push(member);
            }
        }
        return resolution;
    },

    getDefeatedBattleMembers(entity) {
        return this.getBattleResolution(entity).defeated;
    },

    removePartyMemberFromBattle(member, options = {}) {
        if (! this.isActive || ! this.isActiveBattleParticipant(member)) {
            return false;
        }
        const reason = ["left", "joined"].includes(options.reason)
            ? options.reason : "left";
        if (! (this.battleDepartures instanceof Map)) {
            this.battleDepartures = new Map();
        }
        this.battleDepartures.set(member, reason);
        const active = this.activeAction;
        if (active?.currentMove?.actor === member ||
            active?.resolutionContext?.resolvedTarget === member) active.cancel?.();
        this.queuedMoves = this.queuedMoves.filter(move => move.actor !== member);
        member.parent.party = member.parent.party.filter(candidate =>
            candidate !== member);
        return true;
    },

    attemptRecruitPartyMember(actor, target, phrase) {
        if (! this.isActiveBattleParticipant(actor) ||
            ! this.isActiveBattleParticipant(target) ||
            actor.parent === target.parent) {
            return false;
        }

        const actorIsPlayer = this.actorIsPlayer(actor);
        const destination = actorIsPlayer
            ? this.playerEntity : this.enemyEntity;
        const targetParty = actorIsPlayer
            ? "joiningPlayer" : "joiningEnemy";
        const reservedPlaces = this.persuadedMembers[targetParty]?.length ?? 0;
        const maximum = Number.isSafeInteger(destination?.maxPartyMembers)
            ? destination.maxPartyMembers : Infinity;
        if (! destination?.party ||
            destination.party.length + reservedPlaces >= maximum) {
            return false;
        }

        target.persuadedBy = {
            partyMemberId: actor.id,
            name: actor.name,
            utteranceIds: phrase.map(utterance => utterance.id),
        };
        this.persuadedMembers[targetParty].push(target);
        if (! this.removePartyMemberFromBattle(target, { reason: "joined" })) {
            this.persuadedMembers[targetParty].pop();
            delete target.persuadedBy;
            return false;
        }
        return true;
    },

    transferPersuadedPartyMembers(destination, targetParty) {
        const members = this.persuadedMembers?.[targetParty] ?? [];
        const transferred = [];
        for (const member of members) {
            if (destination?.party?.includes(member)) {
                transferred.push(member);
            } else if (destination?.addPartyMember?.(member) === true) {
                transferred.push(member);
            }
        }
        return transferred;
    },

    settleBattleEntity(entity, options = {}) {
        const resolution = this.getBattleResolution(entity);
        const transferred = options.destination && options.targetParty
            ? this.transferPersuadedPartyMembers(
                options.destination,
                options.targetParty
            )
            : [];
        const combatDefeat = entity === this.enemyEntity &&
            resolution.defeated.length > 0 &&
            this.getLivingBattleMembers(entity).length === 0;
        if (entity) {
            entity.deferCombatDefeat = false;
        }
        if (combatDefeat && ! this._settledDefeats.has(entity)) {
            this._settledDefeats.add(entity);
            this.onEntityDefeat?.(entity, this.playerEntity, resolution);
        }
        entity?.checkForDeath?.();
        return { ...resolution, transferred };
    },

    getPlayerVictoryMessage(resolution) {
        return (resolution?.defeated?.length ?? 0) > 0
            ? "The enemy has been vanquished!"
            : "The battle is over.";
    },

    getDepartureOutcome(entity, winningOutcome) {
        const resolution = this.getBattleResolution(entity);
        if (resolution.joined.length > 0 ||
            resolution.defeated.length > 0) {
            return winningOutcome;
        }
        if (resolution.left.length === 0) {
            return winningOutcome;
        }
        return entity === this.playerEntity
            ? "player departed" : "enemy departed";
    },

    shuffle: function(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(this.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
    },

    generateTiebreakerScale: function() {
        this.tiebreakerScale = this.playerEntity.party.map(e => e.id).concat(
            this.enemyEntity.party.map(e => e.id)
        );

        this.shuffle(this.tiebreakerScale);
    },

    getActivePartyMembers: function() {
        return this.getLivingBattleMembers(this.playerEntity).map(e => ({
            party: "player",
            id: e.id,
            speed: e.getEffectiveCoreStat("speed"),
        })).concat(this.getLivingBattleMembers(this.enemyEntity).map(e => ({
            party: "enemy",
            id: e.id,
            speed: e.getEffectiveCoreStat("speed"),
        })));
    },

    /**
     * @param string outcome "player won"|"enemy won"|"player ran"|"enemy ran"
     */
    async endEncounter(outcome) {
        if (this._endingResponse || this._battleEnded) {
            return;
        }
        this._endingResponse = true;
        this.statusEffects?.clock.cancelRound();
        this.statusEffects?.boundary("battleEnd", [...this.responseRoster.player, ...this.responseRoster.enemy]);
        for (const member of [...this.responseRoster.player, ...this.responseRoster.enemy]) member.battleStatuses = {};
        const deathSettlement = this.settleStatusDeaths();
        if (deathSettlement?.then && ! await deathSettlement) return;
        this.isActive = false;
        this.activeAction?.cancel?.();
        if (this.activeAction) this.onCancelAction?.({ encounterEnded: true });
        this.queuedMoves = [];
        const current = await this.notifyResponse("battleEnd", { outcome });
        if (! current) {
            return;
        }
        if (outcome !== "player won" && this.enemyEntity) {
            // A flee, departure, or scripted end must not leave the former
            // opponent permanently protected by combat-defeat deferral.
            this.enemyEntity.deferCombatDefeat = false;
            this.enemyEntity.checkForDeath?.();
        }
        this._endingResponse = false;
        this._battleEnded = true;
        this.onEncounterEnd?.(outcome, this.playerEntity, this.enemyEntity);
    },

    attack: function(actor, target) {
        if (this.attackRestricted(actor)) {
            return false;
        }

        this.queueMove({ type: "attack", actor, target });
        return true;
    },

    persuade: function(actor, target, persuasionPhrase) {
        const actorIsActive = this.isActiveBattleParticipant(actor);
        const targetIsActive = this.isActiveBattleParticipant(target);
        const opposingSides = actor?.parent !== target?.parent;
        if (this.persuadeRestricted(actor) || ! actorIsActive ||
            ! targetIsActive || ! opposingSides) {
            return false;
        }

        let phrase;
        try {
            phrase = BattlePersuasionEvaluator.createPhrase(
                persuasionPhrase
            );
        } catch (error) {
            console.warn("Invalid persuasion phrase", error);
            return false;
        }

        this.queueMove({ type: "persuade", actor, target,
            persuasionPhrase: phrase });
        return true;
    },

    run: function(actor) {
        if (this.runRestricted(actor)) {
            return false;
        }

        this.queueMove({ type: "run", actor });
        return true;
    },

    getMoveDefinition(actor, moveId) {
        return actor?.resolveMoveDefinition?.(moveId) ?? null;
    },

    getEffectiveAction(selectedAction) { return selectedAction.actor?.statusService?.effectiveAction(selectedAction) ?? selectedAction; },
    getEffectiveTargetPolicy(action, definition) { return action?.effectiveTargetPolicy ?? definition.targetPolicy; },
    getMovePowerPointCost(actor, definition, target) { return actor.statusService?.effective(actor, "ppCost", null, 1) ?? 1; },

    getMoveTargetPool(actor, policy) {
        if (policy === "self") return [actor];
        const allies = this.playerEntity?.party?.includes(actor)
            ? this.playerEntity : this.enemyEntity;
        const entity = policy === "singleAlly" ? allies :
            allies === this.playerEntity ? this.enemyEntity : this.playerEntity;
        return this.getLivingBattleMembers(entity);
    },

    resolveMoveTarget(actor, target, policy, retarget = false, pool = null) {
        const eligible = (pool ?? this.getMoveTargetPool(actor, policy))
            .filter(member => this.isActiveBattleParticipant(member));
        if (policy === "self") return eligible.includes(actor) ? actor : null;
        if (eligible.includes(target)) return target;
        if (! retarget || policy !== "singleEnemy") return null;
        return [...eligible].sort((a, b) =>
            this.tiebreakerScale.indexOf(a.id) - this.tiebreakerScale.indexOf(b.id))[0] ?? null;
    },

    getMoveAvailability(actor, moveId, target, options = {}) {
        const definition = this.getMoveDefinition(actor, moveId);
        const reject = reason => ({ allowed: false, reason });
        if (! this.isActive || ! this.isActiveBattleParticipant(actor))
            return reject("Actor is no longer in battle.");
        if (actor.statusService && !actor.statusService.actionAllowed(actor, "learned move")) return reject("Moves are restricted.");
        if (this._hasBattleRestriction(actor, "Moves")) return reject("Moves are restricted.");
        if (! definition || ! actor.knowsMove?.(moveId)) return reject("Move is not learned.");
        if (! definition.scripts?.events?.use?.source?.trim()) return reject("Move has no Use script.");
        const policy = options.policy ?? this.getEffectiveTargetPolicy(options.action ?? this.getEffectiveAction({ type: "learned move", actor, moveId, target }), definition);
        const resolvedTarget = this.resolveMoveTarget(actor, target, policy, options.retarget);
        if (! resolvedTarget) return reject("No eligible target.");
        const cost = this.getMovePowerPointCost(actor, definition, resolvedTarget);
        if (! Number.isSafeInteger(cost) || cost < 0 || actor.getMovePowerPoints(moveId) < cost)
            return reject("Not enough Power Points.");
        try {
            const prospectiveTarget = target === resolvedTarget || options.retarget
                ? resolvedTarget : null;
            if (this.onMoveCanUse?.(moveId, actor, resolvedTarget, prospectiveTarget) !== true)
                return reject("Move script disallows use or has errors.");
        } catch (error) {
            console.error("Move eligibility failed", error);
            return reject("Move eligibility failed.");
        }
        return { allowed: true, definition, target: resolvedTarget, policy, cost };
    },

    useMove(actor, moveId, target) {
        if (this.roundCommitted || this.activeAction) return false;
        const available = this.getMoveAvailability(actor, moveId, target);
        if (! available.allowed) return false;
        this.queueMove({ type: "learned move", actor, moveId, target: available.target });
        return true;
    },

    async performMove(selectedAction) {
        const effectiveAction = this.getEffectiveAction(selectedAction);
        const { actor, moveId } = effectiveAction;
        const available = this.getMoveAvailability(actor, moveId, effectiveAction.target,
            { retarget: true, action: effectiveAction });
        if (! available.allowed) {
            const outcome = { actor, moveId, committed: false, successful: false,
                cancelled: true, executionError: available.reason };
            await this.onMoveCancelled?.(Object.freeze(outcome));
            return outcome;
        }
        const version = this.responseVersion;
        const token = this.activeAction;
        const isValid = () => this.isActive && this.responseVersion === version &&
            this.activeAction === token &&
            [this.playerEntity, this.enemyEntity].some(entity => entity?.party?.includes(actor)) &&
            [this.playerEntity, this.enemyEntity].some(entity => entity?.party?.includes(available.target)) &&
            ! this.battleDepartures.has(actor) && ! this.battleDepartures.has(available.target);
        const hitChance = available.definition.accuracyCheck
            ? this.getHitChance(actor, available.target, available.definition) : false;
        if (!isValid() || !this.isActiveBattleParticipant(actor) ||
            !this.isActiveBattleParticipant(available.target) ||
            available.definition.accuracyCheck && hitChance === false) return { committed: false };
        const outcome = { ...CombatAccuracy.facts(), actionType: "learned move", moveId, actor,
            target: available.target, initialTarget: selectedAction.target,
            committed: true, successful: false, powerPointsSpent: available.cost,
            requestedAmount: 0, calculatedDamage: 0, actualHpLost: 0,
            actualHpGained: 0, targetWasDefeated: false, effectApplied: false, executionError: false, cancelled: false };
        let using = true;
        const resolutionContext = Object.freeze({ selectedAction: Object.freeze({ ...selectedAction }),
            effectiveAction: Object.freeze({ ...effectiveAction }),
            authoredTargetPolicy: available.definition.targetPolicy,
            effectiveTargetPolicy: available.policy, selectedTarget: selectedAction.target,
            resolvedTarget: available.target, version, isValid,
            allowsMutation: member => using && isValid() && this.isActiveBattleParticipant(member) &&
                (outcome.hitResult !== "miss" || member !== available.target),
            recordMutation: member => {
                if (using && member === available.target) outcome.effectApplied = true;
            } });
        if (token) token.resolutionContext = resolutionContext;
        if (! actor.spendMovePowerPoints(moveId, available.cost)) return { committed: false };
        if (!isValid() || !this.isActiveBattleParticipant(actor) ||
            !this.isActiveBattleParticipant(available.target)) {
            outcome.cancelled = true;
            return outcome;
        }
        if (available.definition.accuracyCheck)
            Object.assign(outcome, this.resolveAccuracy(hitChance));
        let damageAttempts = 0;
        const effects = Object.freeze({ apply: (target, amount, mode) => {
            if (target !== available.target || !resolutionContext.allowsMutation(target)) return false;
            const result = BattleEffectResolver.resolve(this, { actor, target, amount, mode });
            if (! result) return false;
            outcome.effectApplied = true;
            if (mode !== "healing") {
                damageAttempts++;
                outcome.attackConnected = true;
                outcome.hitResult = "hit";
            }
            for (const name of ["requestedAmount", "calculatedDamage", "actualHpLost", "actualHpGained"])
                outcome[name] += result[name];
            outcome.targetWasDefeated ||= result.targetWasDefeated;
            return true;
        } });
        const dispatch = async eventName => {
            const result = this.onMoveScript?.(moveId, eventName, actor, available.target,
                Object.freeze({ ...outcome }), effects, resolutionContext);
            if (result?.suspended && token) token.cancel = () => result.cancel?.();
            let settled;
            try { settled = result?.suspended ? await result.completion : result; }
            finally { if (token) token.cancel = null; }
            if (result?.cancelled || settled?.cancelled) outcome.cancelled = true;
            return settled?.value;
        };
        try {
            const success = await dispatch("use");
            outcome.successful = success === true;
            if (typeof success !== "boolean") outcome.executionError = "Use must return true or false.";
        } catch (error) {
            outcome.executionError = error.message;
            console.error("Move use failed (PP remains spent)", error);
        }
        using = false;
        if (outcome.hitResult === "miss") outcome.successful = false;
        else if (damageAttempts && outcome.actualHpLost === 0) outcome.hitResult = "blocked";
        if (! isValid()) return outcome;
        const current = await this.resolveResponse(Object.freeze({ ...outcome }));
        if (! current || ! isValid()) return outcome;
        try { await dispatch("afterUse"); }
        catch (error) { console.error("Move presentation failed", error); }
        if (! isValid()) return outcome;
        await this.onLearnedMoveEnd?.(Object.freeze({ ...outcome }));
        return outcome;
    },

    useItem: function(actor, itemId, target = null, context = {}) {
        const definition = typeof ITEMS !== "undefined" ? ITEMS[itemId] : null;
        if (this.useItemRestricted(actor) ||
            ! ItemUseCoordinator.canUse(
                definition, actor, target, { ...context, name: "battle" },
                itemId)) {
            return false;
        }

        this.queueMove({ type: "use item", actor, itemId, target, context });
        return true;
    },

    equipWeapon: function(actor, weaponId) {
        if (this.equipWeaponRestricted(actor)) {
            return false;
        }

        this.queueMove({ type: "equip weapon", actor, weaponId });
        return true;
    },

    equipArmor: function(actor, armorId) {
        if (this.equipArmorRestricted(actor)) {
            return false;
        }

        this.queueMove({ type: "equip armor", actor, armorId });
        return true;
    },

    equipRing: function(actor, hand, ringId) {
        if (this.equipRingRestricted(actor)) {
            return false;
        }

        this.queueMove({ type: "equip ring", actor, ringId, hand });
        return true;
    },

    queueMove: function(move) {
        if (move.type === "learned move" &&
            ! this.getMoveAvailability(move.actor, move.moveId, move.target).allowed) return false;
        if (! this.isActive || this.roundCommitted || this.activeAction) {
            console.warn(
                "Cannot queue moves outside the command phase",
                { move }
            );
            return;
        }

        this.queuedMoves =
            this.queuedMoves.filter(e => e.actor.id !== move.actor.id);
        this.queuedMoves.push(move);

        this.onQueueMove?.(move);
    },

    setPlayerPartyMemberIndex: function(index) {
        if (! Number.isInteger(index)) {
            return;
        }

        const partyMember = this.playerEntity.party[index];

        if (! partyMember || partyMember.isDead()) {
            return;
        }

        this.playerPartyMemberIndex = index;
        this.onRequeueMove?.(index);
    },

    /**
     * Returns the party member whose turn it is during the command phase
     *
     * @return Object|null The player party member
     */
    getActivePlayerPartyMember: function() {
        if (! this.isActive) {
            return null;
        }

        return this.playerEntity?.party?.[this.playerPartyMemberIndex] || null;
    },

    getRandomPlayerPartyMember: function() {
        const aliveMembers = this.playerEntity.party.filter(e => ! e.isDead());
        return aliveMembers[Math.floor(this.random() * aliveMembers.length)];
    },

    queueEnemyMoves: function() {
        for (const actor of this.enemyEntity.party) {
            if (! this.isActiveBattleParticipant(actor)) {
                continue;
            }

            if (typeof actor.planBattle === "function") {
                let decision = null;
                try {
                    decision = actor.planBattle(this);
                } catch (error) {
                    console.error("Battle plan failed", error);
                }
                if (! this.isActive ||
                    ! this.isActiveBattleParticipant(actor)) {
                    continue;
                }
                const target = decision?.target;
                if (decision?.type === "learned move" && decision.actor === actor &&
                    this.useMove(actor, decision.moveId, target)) continue;
                const validAttack = decision?.type === "attack" &&
                    decision.actor === actor &&
                    this.playerEntity.party.includes(target) &&
                    ! target.isDead() && ! this.attackRestricted(actor);
                if (validAttack) {
                    this.attack(actor, target);
                } else {
                    const definition = typeof ITEMS !== "undefined"
                        ? ITEMS[decision?.itemId] : null;
                    const validItem = decision?.type === "use item" &&
                        decision.actor === actor &&
                        ! this.useItemRestricted(actor) &&
                        typeof ItemUseCoordinator !== "undefined" &&
                        ItemUseCoordinator.canUse(
                            definition, actor, target, { name: "battle" },
                            decision.itemId);
                    if (validItem) {
                        this.useItem(actor, decision.itemId, target);
                    } else {
                        console.warn("Battle plan unavailable; waiting", actor.name);
                        this.queueMove({ type: "wait", actor });
                    }
                }
                continue;
            }

            const target = this.getRandomPlayerPartyMember();
            target
                ? this.attack(actor, target)
                : console.error(
                    "No random player party member selected",
                    { playerEntity: this.playerEntity }
                );
        }
    },

    getBackfilledOrderedMoves: function(tentativeMoves = []) {
        if (this.roundCommitted) return this.statusEffects ? this.getOrderedMoves(this.queuedMoves) : [...this.committedOrder];
        const tentativeActors = new Set(tentativeMoves.map(move => move.actor));
        const backfilledMoves = [...this.queuedMoves.filter(move => ! tentativeActors.has(move.actor)), ...tentativeMoves];

        const partyMembers = this.playerEntity.party
            .concat(this.enemyEntity.party);

        for (const partyMember of partyMembers) {
            const skipBackfill = backfilledMoves
                .some(e => e.actor.id === partyMember.id);

            if (skipBackfill) {
                continue;
            }

            const isPlayer = this.actorIsPlayer(partyMember);
            const type = isPlayer && ! partyMember.isDead() ? "attack" : null;

            backfilledMoves.push({ actor: partyMember, type });
        }

        return this.getOrderedMoves(backfilledMoves);
    },

    getOrderedMoves: function(tentativeMoves = []) {
        const seenActorIds = [];
        const filteredTentativeMoves = [];

        for (const move of tentativeMoves) {
            if (! Number.isInteger(move?.actor?.id)) {
                console.error("Invalid move encountered", { move });
                continue;
            }

            if (seenActorIds.includes(move.actor.id)) {
                console.error(
                    "The same actor was supplied with multiple tentative moves",
                    { move }
                );
                continue;
            }

            seenActorIds.push(move.actor.id);
            filteredTentativeMoves.push(move);
        }

        return this.queuedMoves
            .filter(e => ! seenActorIds.includes(e.actor.id))
            .concat(filteredTentativeMoves)
            .sort((a, b) => {
                const aSuppressed = ! a.type;
                const bSuppressed = ! b.type;

                if (aSuppressed && ! bSuppressed) {
                    return 1;
                } else if (! aSuppressed && bSuppressed) {
                    return -1;
                }

                const aIsDead = a.actor.isDead();
                const bIsDead = b.actor.isDead();

                if (aIsDead && ! bIsDead) {
                    return 1;
                } else if (bIsDead && ! aIsDead) {
                    return -1;
                }

                const aPartyMemberSpeed = a.actor.getEffectiveCoreStat("speed");
                const bPartyMemberSpeed = b.actor.getEffectiveCoreStat("speed");

                const aMoveSpeed = this.getActionSpeedModifier(a);
                const bMoveSpeed = this.getActionSpeedModifier(b);

                const aSpeed = aPartyMemberSpeed + aMoveSpeed;
                const bSpeed = bPartyMemberSpeed + bMoveSpeed;

                if (aSpeed < bSpeed) {
                    return 1;
                }

                if (aSpeed > bSpeed) {
                    return -1;
                }

                return (
                    this.tiebreakerScale.indexOf(a.actor.id) <
                    this.tiebreakerScale.indexOf(b.actor.id)
                ) ? 1 : -1;
            });
    },

    getActionSpeedModifier(action) {
        return action.type === "learned move"
            ? this.getMoveDefinition(action.actor, action.moveId)?.speedModifier ?? 0
            : this._moveSpeed[action.type] ?? 0;
    },

    orderMoves: function() {
        this.queuedMoves = this.getOrderedMoves();
    },

    settleStatusDeaths() {
        if (! this.statusEffects) return true;
        const roster = [...this.responseRoster.player, ...this.responseRoster.enemy];
        const deceased = roster.filter(member => member.isDead() && ! this._responseDeaths.has(member));
        for (const member of deceased) this._responseDeaths.add(member);
        if (! deceased.length) return true;
        return this.dispatchStatusDeaths(deceased);
    },

    async dispatchStatusDeaths(deceased) {
        for (const member of deceased) {
            const outcome = this.statusEffects.deathOutcomes.get(member) ?? {};
            const current = await this.notifyResponse("memberDeath", Object.freeze({ ...outcome, deceased: member, target: member, cause: outcome.cause ?? "status" }));
            if (! current || ! this.isActive) return false;
        }
        return true;
    },

    async completeLogicalRound() {
        if (this.statusEffects?.clock.currentUnit != null) {
            this.statusEffects.boundary("roundEnd", [...this.responseRoster.player, ...this.responseRoster.enemy]);
            this.statusEffects.advance("round");
            await this.settleStatusDeaths();
        }
    },

    commit: function() {
        if (! this.isActive || this.roundCommitted || this.activeAction) return;
        this.orderMoves();
        this.committedOrder = [...this.queuedMoves];
        this.roundCommitted = true;
        this.statusEffects?.clock.beginRound();
        this.statusEffects?.boundary("roundStart", [...this.responseRoster.player, ...this.responseRoster.enemy]);
        this.onCommandPhaseEnd?.();
        this.onActionPhaseStart?.();
        return this.nextMove();
    },

    hasMoves: function() {
        return this.queuedMoves.length > 0;
    },

    async nextMove() {
        if (! this.isActive || this.activeAction || this.responsePending > 0 || this._endingResponse) return;
        if (! this.roundCommitted) {
            this.orderMoves();
            this.roundCommitted = true;
            this.statusEffects?.clock.beginRound();
            this.statusEffects?.boundary("roundStart", [...this.responseRoster.player, ...this.responseRoster.enemy]);
            this.committedOrder = [...this.queuedMoves];
        }
        const version = this.responseVersion;
        const token = {};
        this.activeAction = token;
        try {
            while (this.isActive && this.responseVersion === version) {
                const playerLost = this.getLivingBattleMembers(this.playerEntity).length === 0;
                const enemyLost = this.getLivingBattleMembers(this.enemyEntity).length === 0;
                if (playerLost || enemyLost) {
                    if (! await this.settleStatusDeaths()) return;
                    await this.endEncounter(playerLost
                        ? this.getDepartureOutcome(this.playerEntity, "enemy won")
                        : this.getDepartureOutcome(this.enemyEntity, "player won"));
                    this.onActionPhaseEnd?.();
                    return;
                }
                const selected = this.queuedMoves.shift();
                let move = selected ? this.getEffectiveAction(selected) : null;
                if (! move) {
                    await this.completeLogicalRound();
                    // Periodic damage can end combat at the completed-round boundary.
                    if (! this.getLivingBattleMembers(this.playerEntity).length || ! this.getLivingBattleMembers(this.enemyEntity).length) continue;
                    this.roundCommitted = false;
                    this.onActionPhaseEnd?.();
                    this.playerPartyMemberIndex = 0;
                    this.activeAction = null;
                    this.queueEnemyMoves();
                    this.onCommandPhaseStart?.();
                    return;
                }
                if (! this.isActiveBattleParticipant(move.actor)) continue;
                if (move.type === "wait") {
                    move.actor.statusService?.emit(move.actor, "turnStart", { actor: move.actor, battle: this });
                    move.actor.statusService?.emit(move.actor, "turnEnd", { actor: move.actor, battle: this });
                    await this.settleStatusDeaths();
                    continue;
                }
                if (move.type === "attack" && ! this.isActiveBattleParticipant(move.target))
                    move.target = this.retarget(move.actor);
                if (move.actor.statusService && ! move.actor.statusService.actionAllowed(move.actor, move.type)) continue;
                move.actor.statusService?.emit(move.actor, "turnStart", { actor: move.actor, target: move.target, battle: this });
                move.actor.statusService?.emit(move.actor, "beforeAction", { actor: move.actor, target: move.target, battle: this });
                if (! this.isActive || this.responseVersion !== version) return;
                move = this.getEffectiveAction(selected);
                if (! this.isActiveBattleParticipant(move.actor)) { await this.settleStatusDeaths(); continue; }
                if (move.type === "attack" && ! this.isActiveBattleParticipant(move.target)) move.target = this.retarget(move.actor);
                token.currentMove = move;
                token.actionResponded = false;
                this.onMoveStart?.(move);
                try {
                    switch (move.type) {
                        case "attack":
                            if (move.target) await this.performAttack(move.actor, move.target);
                            break;
                        case "learned move": await this.performMove(move); break;
                        case "persuade": await this.performPersuade(move.actor, move.target, move.persuasionPhrase); break;
                        case "run": await this.performRun(move.actor); break;
                        case "use item": await this.performUseItem(move.actor, move.itemId, move.target); break;
                        default: console.error("Unsupported battle action", move.type);
                    }
                } catch (error) { console.error("Battle action failed", error); }
                if (this.responseVersion !== version || ! this.isActive ||
                    this.activeAction !== token) return;
                if (! token.actionResponded) {
                    move.actor.statusService?.emit(move.actor, "turnEnd", { actor: move.actor, target: move.target, battle: this });
                    await this.settleStatusDeaths();
                }
                await this.onMoveEnd?.(move);
                if (! this.isActive) return;
                if (! this.queuedMoves.length) await this.completeLogicalRound();
                if (this.statusEffects) {
                    this.queuedMoves = this.getOrderedMoves(this.queuedMoves);
                    this.onPendingOrderChanged?.([...this.queuedMoves]);
                }
            }
        } finally {
            if (this.activeAction === token) this.activeAction = null;
        }
    },

    retarget: function(actor) {
        const targetEntity = this.actorIsPlayer(actor)
            ? this.enemyEntity
            : this.playerEntity;

        let currentTarget = null;
        let targetTiebreakerIndex = Infinity;

        for (let i = 0; i < targetEntity.party.length; i++) {
            const partyMember = targetEntity.party[i];

            if (! this.isActiveBattleParticipant(partyMember)) {
                continue;
            }

            const index = this.tiebreakerScale.indexOf(partyMember.id);

            if (index >= 0 && index < targetTiebreakerIndex) {
                currentTarget = partyMember;
                targetTiebreakerIndex = index;

                if (index === 0) {
                    break;
                }
            }
        }

        return currentTarget;
    },

    async performAttack(actor, target) {
        const version = this.responseVersion;
        const token = this.activeAction;
        const isCurrent = () => this.isActive && this.responseVersion === version &&
            this.activeAction === token;
        if (!isCurrent() || !this.isActiveBattleParticipant(actor) ||
            !this.isActiveBattleParticipant(target)) return false;
        const settle = async outcome => {
            const response = Object.freeze({ actionType: "attack", actor, target,
                requestedAmount: 0, calculatedDamage: 0, actualHpLost: 0,
                actualHpGained: 0, damage: 0, targetWasDefeated: false, ...outcome });
            const current = await this.resolveResponse(response);
            if (current && isCurrent() &&
                [actor, target].every(member => !this.battleDepartures.has(member) &&
                    [this.playerEntity, this.enemyEntity].some(entity => entity?.party?.includes(member)))) {
                await this.onAttackEnd?.(actor, target, response.actualHpLost,
                    response.targetWasDefeated, response);
            }
        };
        if (this.attackRestricted(actor) ||
            actor.statusService && !actor.statusService.actionAllowed(actor, "attack")) {
            await settle({ ...CombatAccuracy.facts({ hitResult: "prevented" }),
                committed: false, successful: false });
            return false;
        }
        const chance = this.getHitChance(actor, target);
        if (chance === false) return false;
        const accuracy = this.resolveAccuracy(chance);
        if (!accuracy.attackConnected) {
            await settle({ ...accuracy, committed: true, successful: false });
            return false;
        }

        const critChance = actor.getEffectiveCoreStat("luck") * 0.01;
        const isCriticalHit = this.random() < critChance;
        const damageMultiplier = isCriticalHit ? 1.2 : 1;

        const weaponDefinition = typeof WEAPONS !== "undefined" && actor.equipped?.weapon
            ? WEAPONS[actor.equipped.weapon] ?? {} : {};
        const weapon = weaponDefinition.damage ??
            { base: 1, randomMultiplier: 4 };
        const randomDamageBonus = Math.floor(
            this.random() * weapon.randomMultiplier
        );
        const maximumRandomDamageBonus = Number.isFinite(
            weaponDefinition.maxRandomDamageBonus
        )
            ? weaponDefinition.maxRandomDamageBonus
            : randomDamageBonus;

        const weaponDamage =
            Math.min(randomDamageBonus, maximumRandomDamageBonus) + weapon.base;

        const outgoingDamageMultiplier = Number.isFinite(
            actor.battleStatuses?.enraged?.outgoingDamageMultiplier
        ) ? actor.battleStatuses.enraged.outgoingDamageMultiplier : 1;
        const damagePoints = Math.max(
            0,
            Math.ceil(
                (
                    actor.getEffectiveCoreStat("strength") +
                    weaponDamage -
                    Math.floor(target.getEffectiveCoreStat("defense") / 2)
                ) *
                damageMultiplier * outgoingDamageMultiplier * (actor.statusService?.effective(actor, "outgoingDamage", null, 1) ?? 1)
            )
        );

        const effect = BattleEffectResolver.resolve(this, { actor, target, amount: damagePoints, mode: "direct" });
        if (! effect) return false;
        await settle({ ...accuracy, ...effect, criticalHit: isCriticalHit,
            hitResult: effect.actualHpLost > 0 ? "hit" : "blocked",
            successful: true, committed: true, damage: damagePoints });
        return true;
    },

    async performPersuade(actor, target, persuasionPhrase = null) {
        const version = this.responseVersion;
        let phrase;
        try {
            phrase = BattlePersuasionEvaluator.createPhrase(
                persuasionPhrase
            );
        } catch {
            phrase = null;
        }

        const canPersuade =
            ! this.persuadeRestricted(actor) &&
            this.isActiveBattleParticipant(actor) &&
            this.isActiveBattleParticipant(target) &&
            actor.parent !== target.parent && phrase !== null;

        if (! canPersuade) {
            const current = await this.resolveResponse({ actionType: "persuade",
                actor, target, successful: false });
            if (current && this.responseVersion === version) {
                await this.onPersuadeEnd?.(actor, target, false);
            }
            return false;
        }

        try {
            this.onPersuasionPhrase?.(actor, target, phrase);
        } catch (error) {
            console.error("Persuasion phrase presentation failed", error);
        }

        let scriptedResult = null;
        try {
            scriptedResult = await this.onPersuasionAttempt?.(
                actor,
                target,
                phrase,
                this
            ) ?? null;
        } catch (error) {
            console.error("Persuade event failed", error);
        }
        if (this.responseVersion !== version || ! this.isActive) {
            return false;
        }

        const recognizedOverrides = new Set([
            "join", "leave", "reject", "enrage",
        ]);
        const scriptedDeparture = this.battleDepartures?.get(target);
        let override = scriptedDeparture === "left" ? "leave" :
            scriptedDeparture === "joined" ? "join" :
            recognizedOverrides.has(scriptedResult) ? scriptedResult : null;
        let evaluation = null;
        let persuasionSucceeded = false;
        if (! override) {
            evaluation = BattlePersuasionEvaluator.evaluate(
                phrase,
                target
            );
            const baseChance = actor.getEffectiveCoreStat("persuasion") / 100;
            // Bounded weights feed a bounded adjustment, leaving authored
            // vocabulary room to matter without immediately forcing 0%/100%.
            const qualityAdjustment = evaluation.effectiveness * 0.35;
            const totalChance = Math.max(
                0,
                Math.min(1, baseChance + qualityAdjustment)
            );
            persuasionSucceeded = this.random() < totalChance;
        } else {
            persuasionSucceeded = ["join", "leave"].includes(override);
        }

        if (persuasionSucceeded && override !== "leave") {
            persuasionSucceeded = this.attemptRecruitPartyMember(
                actor, target, phrase
            );
            if (! persuasionSucceeded) {
                override = "reject";
            }
        } else if (override === "leave") {
            this.removePartyMemberFromBattle(target, { reason: "left" });
        } else if (override === "enrage") {
            target.battleStatuses ??= {};
            target.battleStatuses.enraged = {
                outgoingDamageMultiplier: 1.25,
            };
        }

        const current = await this.resolveResponse({ actionType: "persuade",
            actor, target, successful: persuasionSucceeded, override,
            evaluation,
            utteranceIds: phrase.map(utterance => utterance.id) });
        if (current && this.responseVersion === version) {
            await this.onPersuadeEnd?.(
                actor,
                target,
                persuasionSucceeded,
                { override, evaluation,
                    utteranceIds: phrase.map(utterance => utterance.id) }
            );
        }
        return true;
    },

    async performRun(actor) {
        const version = this.responseVersion;
        // @TODO Run success should be tied to stats, not a fixed value
        const runSucceeded = ! this.runRestricted(actor) && this.random() < 0.3;

        // Await presentation; the central action loop owns further progression.
        const current = await this.resolveResponse({ actionType: "run", actor,
            successful: runSucceeded });
        if (current && this.responseVersion === version) {
            await this.onRunEnd?.(actor, runSucceeded);
        }
    },

    async performUseItem(actor, itemId, target) {
        const version = this.responseVersion;
        const action = this.activeAction;
        const isCurrent = () => this.isActive && this.responseVersion === version &&
            this.activeAction === action;
        let responded = false;
        let responseCurrent = false;
        const settle = async result => {
            if (responded) return responseCurrent && isCurrent();
            responded = true;
            if (! isCurrent()) return false;
            responseCurrent = await this.resolveResponse({ ...result,
                actionType: "use item", actor, itemId });
            return responseCurrent && isCurrent();
        };
        // This trusted, battle-only handoff travels unchanged through
        // PartyMemberBuilder.useItem. The coordinator still owns consumption.
        const battleSettlement = Object.freeze({ isCurrent, onCommitted: settle,
            trackScript: result => {
                if (! action || ! result?.suspended) return;
                const cancel = () => result.cancel?.();
                action.cancel = cancel;
                return () => { if (action.cancel === cancel) action.cancel = null; };
            },
        });
        let successful = false;
        try {
            if (! this.useItemRestricted(actor)) {
                successful = Boolean(await actor.useItem(
                    itemId, target, { name: "battle", battleSettlement }));
            }
        } catch (error) {
            console.error("Item use failed", error);
        }
        if (! isCurrent()) return successful;
        // Rejected/failed items never reach the commit handoff. Legacy host
        // implementations also retain a single fallback response here.
        if (! responded) await settle({ target, successful, committed: successful,
            actualHpLost: 0, actualHpGained: 0, targetWasDefeated: false });
        if (! responseCurrent || ! isCurrent()) return successful;
        await this.onUseItemEnd?.(actor, itemId, target, successful);
        return successful;
    },
};

if (typeof module !== "undefined" && module.exports) {
    module.exports = BattleSystem;
}
