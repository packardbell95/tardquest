"use strict";

/** Read-only battle snapshots and engine-owned action references. */
class BAStardBattleAdapter {
    #runtime;
    #records = new Map();
    #sequence = 0;
    #output;
    #origin = {};
    #effects;
    #itemUse;
    #itemDefinitions;

    constructor(onOutput = () => {}, itemDefinitions = null, runtime = null) {
        this.#itemDefinitions = itemDefinitions;
        this.#effects = typeof ItemEffectService !== "undefined"
            ? ItemEffectService : require("../../ItemEffectService.js");
        this.#itemUse = typeof ItemUseCoordinator !== "undefined"
            ? ItemUseCoordinator : require("../../ItemUseCoordinator.js");
        this.#output = onOutput;
        const compiler = typeof BAStard !== "undefined" ? BAStard :
            require("./BAStard.js");
        this.#runtime = runtime ?? new compiler.Runtime({
            onLog: entry => this.#output({ ...this.#origin, ...entry }),
        });
    }

    /** Return the stable typed handle shared by battle and map scripts. */
    reference(member) {
        const key = member.scriptScopeKey ?? `runtime:${member.id}`;
        let reference = this.#records.get(key);
        // Composed party queries may request the same handle several times
        // during one invocation. Never reload or refresh host properties while
        // that invocation is executing; live stat reads use the map service.
        const existing = reference ?? this.#runtime.getScopeReference(key);
        if (existing && this.#runtime.isRunning) {
            return this.#runtime.exists(existing) ? existing : false;
        }
        const properties = {
            id: String(member.assignmentId ?? member.id),
            type: String(member.scriptDefaults?.id ?? member.type ?? ""),
            name: String(member.name ?? "Unnamed"),
            hp: Number(member.stats.core.hp),
            maxHp: Number(member.getEffectiveCoreStat("maxHp")),
            alive: ! member.isDead(),
            playerCharacter: member.traits?.isPlayerCharacter === true,
        };
        if (! reference) {
            reference = this.#runtime.getScopeReference(key) ??
                this.#runtime.createScope(key, {
                    kind: "member", properties,
                });
            if (! this.#runtime.exists(reference)) {
                this.#runtime.load(reference);
                this.#runtime.replaceProperties(reference, properties);
            }
            this.#records.set(key, reference);
        } else {
            this.#runtime.load(reference);
            this.#runtime.updateProperties(reference, properties);
        }
        return reference;
    }

    unloadExcept(activeKeys) {
        for (const [key, reference] of this.#records) {
            if (! activeKeys.has(key)) {
                this.#runtime.unload(reference);
            }
        }
    }

    plan(member, battle, world, response = null, context = {}) {
        const eventName = response?.name ?? "battlePlan";
        let suspended = null;
        this.#origin = { owner: member.scriptScopeKey, event: eventName };
        const emit = (code, message, source = null) => this.#output({
            ...this.#origin, level: "warn", code, message, source,
        });
        const temporary = [];
        try {
            const sourceName = `partyMember:${member.scriptScopeKey}`;
            const { program, diagnostics } = world.scriptPrograms.get(
                member.scriptOwner, sourceName, member.scriptDefaults,
                `partyMemberDefinition:${member.scriptDefaults.id}`,
                world.getCommonScriptLibraries?.() ?? []
            );
            if (! program) {
                for (const diagnostic of diagnostics) {
                    emit(diagnostic.code, diagnostic.message, diagnostic.source);
                }
                return null;
            }
            if (! program.handlers[eventName]?.instructions.length) {
                if (! response) {
                    emit("NOT_IMPLEMENTED", "Party member battlePlan is not implemented.");
                }
                return null;
            }
            const player = response ? battle.responseRoster.player :
                battle.playerEntity.party;
            const enemy = response ? battle.responseRoster.enemy :
                battle.enemyEntity.party;
            const allies = player.includes(member) ? player : enemy;
            if (allies !== player && allies !== enemy ||
                ! allies.includes(member) || ! response && member.isDead()) {
                emit("BATTLE_ACTOR", "Actor is not an active battle participant.");
                return null;
            }
            const opponents = allies === player ? enemy : player;
            const members = new Map();
            for (const combatant of [...allies, ...opponents]) {
                const reference = this.reference(combatant);
                members.set(reference, {
                    combatant,
                    id: String(combatant.assignmentId ?? combatant.id),
                    type: String(combatant.scriptDefaults?.id ??
                        combatant.type ?? ""),
                    name: String(combatant.name), hp: combatant.stats.core.hp,
                    maxHp: combatant.getEffectiveCoreStat("maxHp"),
                    alive: ! combatant.isDead(),
                    playerCharacter:
                        combatant.traits?.isPlayerCharacter === true,
                });
            }
            const owner = this.reference(member);
            const actions = new Map();
            const attacks = new Map();
            const canAttack = typeof member.getEffectiveTrait !== "function" ||
                member.getEffectiveTrait("canAttack") === true;
            for (const [reference, facts] of members) {
                if (! opponents.includes(facts.combatant) || ! facts.alive ||
                    ! canAttack || battle.attackRestricted(member)) {
                    continue;
                }
                const action = this.#runtime.createScope(
                    `action:${++this.#sequence}`, { kind: "action" }
                );
                temporary.push(action);
                attacks.set(reference, action);
                actions.set(action, {
                    type: "attack", actor: member, target: facts.combatant,
                });
            }
            const itemDefinitions = this.#itemDefinitions ??
                (typeof ITEMS !== "undefined" ? ITEMS : {});
            const inventory = { ...member.parent.inventory?.contents.items };
            const itemActions = new Map();
            for (const [itemId, quantity] of Object.entries(inventory)) {
                const definition = itemDefinitions[itemId];
                const unavailableItem = ! Number.isSafeInteger(quantity) ||
                    quantity < 1 || battle.useItemRestricted?.(member);
                if (unavailableItem) {
                    continue;
                }
                const targets = new Map();
                for (const [reference, facts] of members) {
                    if (! this.#itemUse.canUse(definition, member,
                        facts.combatant, { name: "battle" })) {
                        continue;
                    }
                    const action = this.#runtime.createScope(
                        `action:${++this.#sequence}`, { kind: "action" }
                    );
                    temporary.push(action);
                    targets.set(reference, action);
                    actions.set(action, { type: "use item", actor: member,
                        itemId, target: facts.combatant });
                }
                itemActions.set(itemId, targets);
            }
            const moveActions = new Map();
            for (const learned of member.getLearnedMoves?.() ?? []) {
                const targets = new Map();
                for (const [reference, facts] of members) {
                    if (! battle.getMoveAvailability?.(member, learned.moveId, facts.combatant).allowed) continue;
                    const action = this.#runtime.createScope(`action:${++this.#sequence}`, { kind: "action" });
                    temporary.push(action);
                    targets.set(reference, action);
                    actions.set(action, { type: "learned move", actor: member,
                        moveId: learned.moveId, target: facts.combatant });
                }
                moveActions.set(learned.moveId, targets);
            }
            const sideMembers = side => {
                if (side !== "allies" && side !== "opponents") {
                    throw new Error('Battle side must be "allies" or "opponents".');
                }
                return side === "allies" ? allies : opponents;
            };
            // We preserve roster order so selection ties remain predictable.
            const roster = side => {
                const party = sideMembers(side);
                return [...members].filter(([, facts]) =>
                    party.includes(facts.combatant));
            };
            const livingOfType = (side, typeId) => roster(side).filter(
                ([, facts]) => facts.alive && facts.type === typeId
            );
            const selectByHp = (side, missingHp, typeId) => {
                let selected = false;
                let best = missingHp ? 0 : Infinity;
                for (const [reference, facts] of roster(side)) {
                    const matchesType = typeId === false ||
                        facts.type === typeId;
                    if (! facts.alive || ! matchesType) {
                        continue;
                    }
                    const score = missingHp
                        ? Math.max(0, facts.maxHp - facts.hp) : facts.hp;
                    const isBetter = missingHp ? score > best : score < best;
                    if (isBetter) {
                        best = score;
                        selected = reference;
                    }
                }
                return selected;
            };
            const snapshot = Object.freeze({
                actor: () => owner,
                count: side => sideMembers(side).length,
                lowestHp: (side, typeId) => selectByHp(side, false, typeId),
                mostMissingHp: (side, typeId) => selectByHp(side, true, typeId),
                countOfType: (side, typeId) => livingOfType(side, typeId).length,
                ofTypeAt: (side, typeId, index) =>
                    livingOfType(side, typeId)[index]?.[0] ?? false,
                at: (side, index) => {
                    const combatant = sideMembers(side)[index];
                    for (const [reference, facts] of members) {
                        if (facts.combatant === combatant) {
                            return reference;
                        }
                    }
                    return false;
                },
                property: (reference, property) =>
                    members.get(reference)?.[property] ?? false,
                attack: reference => attacks.get(reference) ?? false,
                itemCount: itemId => {
                    const quantity = inventory[itemId];
                    return Number.isSafeInteger(quantity) && quantity > 0
                        ? quantity : 0;
                },
                itemHealAmount: (itemId, reference) =>
                    this.#effects.estimateHeal(itemDefinitions[itemId], member,
                        members.get(reference)?.combatant),
                useMove: (moveId, reference) => {
                    if (! member.knowsMove?.(moveId)) {
                        emit("BATTLE_MOVE", `Actor does not know Move '${moveId}'.`);
                        return false;
                    }
                    return moveActions.get(moveId)?.get(reference) ?? false;
                },
                useItem: (itemId, reference) =>
                    itemActions.get(itemId)?.get(reference) ?? false,
                usedUtterance: utteranceId =>
                    response?.name === "persuade" &&
                    response.utteranceIds?.includes(utteranceId) === true,
                leave: () => battle.removePartyMemberFromBattle?.(
                    member, { reason: "left" }
                ) === true,
                end: () => {
                    if (! battle.isActive) {
                        return false;
                    }
                    void battle.endEncounter("scripted");
                    return true;
                },
            });
            const equipment = Object.freeze({
                equipped: (reference, category, slot = false) => {
                    const equipped = members.get(reference)?.combatant?.equipped;
                    if (category === "weapons") {
                        return equipped?.weapon || false;
                    }
                    if (category === "armor") {
                        return equipped?.armor || false;
                    }
                    if (category === "rings" &&
                        ["left", "right"].includes(slot)) {
                        return equipped?.ring?.[slot] || false;
                    }
                    return false;
                },
                has(reference, id, category, slot = false) {
                    if (category !== "rings" || slot) {
                        return this.equipped(reference, category, slot) === id;
                    }
                    return ["left", "right"].some(hand =>
                        this.equipped(reference, category, hand) === id
                    );
                },
            });
            const InventoryAdapter =
                typeof BAStardInventoryAdapter !== "undefined"
                    ? BAStardInventoryAdapter
                    : require("./BAStardInventoryAdapter.js");
            const resolveInventoryEntity = reference =>
                members.get(reference)?.combatant?.parent ?? null;
            const forwardInventoryOutput = entry =>
                this.#output({ ...this.#origin, ...entry });
            const inventoryHelpers = new InventoryAdapter(
                resolveInventoryEntity, forwardInventoryOutput
            );
            inventoryHelpers.apply(world);
            let event = null;
            if (response) {
                const referenceFor = combatant => [...members].find(
                    ([, facts]) => facts.combatant === combatant)?.[0] ?? false;
                event = this.#runtime.createScope(`battleEvent:${++this.#sequence}`, {
                    kind: "event", properties: {
                        name: eventName, actionType: response.actionType ?? false,
                        actor: referenceFor(response.actor),
                        target: referenceFor(response.target),
                        deceased: referenceFor(response.deceased),
                        entity: context.entityFor?.(member) ?? false,
                        targetEntity: context.entityFor?.(response.target) ?? false,
                        itemId: response.itemId ?? false,
                        successful: response.successful ?? false,
                        damage: response.damage ?? false,
                        hitChance: response.hitChance ?? false,
                        accuracyChecked: response.accuracyChecked ?? false,
                        attackConnected: response.attackConnected ?? false,
                        hitResult: response.hitResult ?? false,
                        criticalHit: response.criticalHit ?? false,
                        moveId: response.moveId ?? false,
                        initialTarget: referenceFor(response.initialTarget),
                        committed: response.committed ?? false,
                        powerPointsSpent: response.powerPointsSpent ?? 0,
                        requestedAmount: response.requestedAmount ?? 0,
                        calculatedDamage: response.calculatedDamage ?? 0,
                        actualHpLost: response.actualHpLost ?? 0,
                        actualHpGained: response.actualHpGained ?? 0,
                        targetWasDefeated: response.targetWasDefeated ?? false,
                        executionError: response.executionError ?? false,
                        cancelled: response.cancelled ?? false,
                        outcome: response.outcome ?? false,
                        utterances: response.utteranceIds
                            ? JSON.stringify(response.utteranceIds) : false,
                    },
                });
                temporary.push(event);
            }
            const result = this.#runtime.run(program, eventName, {
                ...context, owner,
                contextualReferences: {
                    entity: context.entityFor?.(member) ?? false,
                    actor: context.entityFor?.(response?.actor ?? (response ? null : member)) ?? false,
                    target: context.entityFor?.(response?.target) ?? false,
                },
                scopes: { ...context.scopes, ...(event && { event }) },
                helperContext: { ...context.helperContext,
                    ...(response && context.overlayHelpers && {
                        overlays: context.overlayHelpers(event),
                    }), battle: snapshot, equipment,
                    inventory: inventoryHelpers,
                    origin: { ...this.#origin } },
            });
            if (response) {
                if (result.suspended) {
                    suspended = result;
                }
                return result;
            }
            if (result.value === false) {
                return null;
            }
            const decision = actions.get(result.value);
            const legalAttack = decision?.type === "attack" &&
                opponents.includes(decision.target) &&
                ! decision.target.isDead() && ! battle.attackRestricted(member);
            const legalItem = decision?.type === "use item" &&
                ! battle.useItemRestricted?.(member) &&
                this.#itemUse.canUse(itemDefinitions[decision.itemId], member,
                    decision.target, { name: "battle" });
            const legalMove = decision?.type === "learned move" &&
                battle.getMoveAvailability?.(member, decision.moveId, decision.target).allowed;
            if (! legalAttack && ! legalItem && ! legalMove) {
                emit("BATTLE_ACTION", "Battle plan returned no valid current action.");
                return null;
            }
            return decision;
        } catch (error) {
            emit(error.code ?? (response ? "BATTLE_RESPONSE" : "BATTLE_PLAN"),
                error.message, error.source);
            return null;
        } finally {
            const release = () => {
                for (const reference of temporary) {
                    if (this.#runtime.exists(reference)) {
                        this.#runtime.destroy(reference);
                    }
                }
            };
            if (suspended) {
                suspended.completion.then(release, error => {
                    this.#output({ owner: member.scriptScopeKey, event: eventName,
                        level: "error", code: error.code ?? "BATTLE_RESPONSE",
                        message: error.message, source: error.source });
                    release();
                });
            } else {
                release();
            }
        }
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = BAStardBattleAdapter;
}
