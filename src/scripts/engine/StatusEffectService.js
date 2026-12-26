"use strict";
const StatusServiceClock = typeof GameplayClock !== "undefined" ? GameplayClock : require("./GameplayClock.js");

/** Persistent member-owned statuses and synchronous bounded causal exchanges.
 * Detached records retain the SAME member object; scene callbacks are excluded
 * off-map. Definitions, UI, movement, and authored presentation remain external.
 */
class StatusEffectService {
    constructor({ getWorld, onChange = () => {}, onDiagnostic = () => {}, dispatchScript = null } = {}) {
        this.getWorld = getWorld; this.onChange = onChange; this.onDiagnostic = onDiagnostic;
        this.dispatchScript = dispatchScript; this.clock = new StatusServiceClock();
        this.members = new Map(); this.exchange = null; this.generation = 0; this.battle = null; this.deathOutcomes = new WeakMap(); this.processingTick = null;
        this.pendingChanges = new Set(); this.pendingHealth = new Set();
        this.maximumReactions = 128; this.maximumDepth = 16;
    }
    reset(clearMembers = false) {
        for (const { member } of this.members.values()) if (member.statusService === this) {
            member.statusService = null;
            if (clearMembers) { member.statusEffects = []; member.statusOwnerKey = null; }
        }
        this.pendingChanges.clear(); this.pendingHealth.clear();
        this.members.clear(); this.clock = new StatusServiceClock(); this.exchange = null; this.generation++;
    }
    attach(member, key = null, { active = () => true, valid = () => true } = {}) {
        // The causal sequence guarantees uniqueness; the origin is only a
        // readable prefix and may contain several full-length authored IDs.
        key = member.statusOwnerKey ?? `${String(key ?? "member").slice(0, 256)}:owner:${this.clock.nextSequence()}`;
        for (const [otherKey, record] of this.members) if (record.member === member && otherKey !== key) this.members.delete(otherKey);
        const old = this.members.get(key)?.member;
        if (old && old !== member) old.statusService = null;
        member.statusOwnerKey = key; member.statusService = this; member.statusEffects ??= [];
        this.members.set(key, { member, active, valid });
        return member;
    }
    detach(member) {
        if (! member) return;
        if (this.members.get(member.statusOwnerKey)?.member === member) this.members.delete(member.statusOwnerKey);
        member.statusService = null;
    }
    record(member) {
        const record = this.members.get(member?.statusOwnerKey);
        return record && record.member === member && record.valid() ? record : null;
    }
    definition(id) { return this.getWorld()?.getStatusEffectDefinition?.(id) ?? null; }
    ordered(member) { return [...(member.statusEffects ?? [])].sort((a, b) => a.appliedSequence - b.appliedSequence || (a.instanceId < b.instanceId ? -1 : a.instanceId > b.instanceId ? 1 : 0)); }
    get(member, id) { return member?.statusEffects?.find(s => s.statusId === id) ?? null; }
    source(member) { return member && this.record(member) ? Object.freeze({ memberKey: member.statusOwnerKey }) : null; }
    diagnose(detail) { try { this.onDiagnostic(detail); } catch { /* Host reporting cannot interrupt mechanics. */ } }
    changed(member) {
        const maximum = member.getEffectiveCoreStat("maxHp");
        if (Number.isSafeInteger(maximum) && maximum >= 1 && member.stats.core.hp > maximum) { member.stats.core.hp = maximum; this.pendingHealth.add(member); }
        this.pendingChanges.add(member);
        this.flushChanges();
    }
    flushChanges() {
        if (this.exchange || this.processingTick) return;
        const health = [...this.pendingHealth], changes = [...this.pendingChanges];
        this.pendingHealth.clear(); this.pendingChanges.clear();
        for (const member of health) if (this.record(member)?.active()) {
            try { member.updateHp?.(); } catch (error) { this.diagnose({ code: "STATUS_PRESENTATION", message: error.message }); }
        }
        for (const member of changes) if (this.record(member)?.active()) {
            try { member.refreshStats?.(); this.onChange(member); }
            catch (error) { this.diagnose({ code: "STATUS_PRESENTATION", message: error.message }); }
        }
    }
    apply(member, id, source = null) {
        const d = this.definition(id);
        if (! d || ! this.record(member) || member.isDead() && ! d.persistence.throughDeath) return false;
        let instance = this.get(member, id);
        if (! instance && member.statusEffects.length >= 256) return false;
        if (instance) {
            if (d.reapply === "ignore") return true;
            const previous = instance.stacks;
            if (["stack", "stackRefresh"].includes(d.reapply)) instance.stacks = Math.min(d.maxStacks, instance.stacks + 1);
            if (["refresh", "stackRefresh"].includes(d.reapply)) {
                instance.remainingTimeUnits = d.duration.timeUnits ?? null;
                instance.remainingActivations = d.duration.activations ?? null;
                instance.appliedAt = { tick: this.processingTick?.tick ?? this.clock.tick, unit: this.processingTick?.unit ?? this.clock.currentUnit, eventSequence: this.clock.nextSequence() };
            }
            if (instance.stacks !== previous) this.emit(member, "onStackChange", { statusInstance: instance });
        } else {
            const sequence = this.clock.nextSequence();
            instance = { instanceId: `${member.statusOwnerKey}:status:${sequence}`, statusId: id,
                stacks: 1, appliedSequence: sequence,
                appliedAt: { tick: this.processingTick?.tick ?? this.clock.tick, unit: this.processingTick?.unit ?? this.clock.currentUnit, eventSequence: sequence },
                remainingTimeUnits: d.duration.timeUnits ?? null, remainingActivations: d.duration.activations ?? null,
                source: this.source(source), state: {} };
            member.statusEffects.push(instance);
            this.emit(member, "onApply", { statusInstance: instance });
        }
        this.changed(member); return true;
    }
    remove(member, id, reason = "remove") {
        const instance = this.get(member, id);
        if (! instance || ! this.record(member)) return false;
        member.statusEffects.splice(member.statusEffects.indexOf(instance), 1);
        this.emit(member, reason === "expire" ? "onExpire" : "onRemove", { statusInstance: instance, retired: true });
        this.changed(member); return true;
    }
    validateInstances(entries, clock = this.clock.snapshot(), ownerKey = null) {
        if (! Array.isArray(entries) || entries.length > 256) throw new TypeError("Invalid saved status list.");
        const ids = new Set(), sequences = new Set();
        for (const s of entries) {
            const d = this.definition(s?.statusId), at = s?.appliedAt;
            const counter = (value, maximum) => maximum === undefined ? value === null : Number.isSafeInteger(value) && value > 0 && value <= maximum;
            if (! d || Object.keys(s).some(key => ! ["instanceId", "statusId", "stacks", "appliedSequence", "appliedAt", "remainingTimeUnits", "remainingActivations", "source", "state"].includes(key)) || ids.has(s.statusId) || typeof s.instanceId !== "string" || s.instanceId.length > 1024 || ! s.instanceId.endsWith(`:status:${s.appliedSequence}`) || ownerKey && ! s.instanceId.startsWith(`${ownerKey}:status:`) ||
                ! Number.isSafeInteger(s.stacks) || s.stacks < 1 || s.stacks > d.maxStacks || ! Number.isSafeInteger(s.appliedSequence) || s.appliedSequence < 1 || s.appliedSequence > clock.sequence || sequences.has(s.appliedSequence) ||
                ! at || Object.keys(at).some(key => ! ["tick", "unit", "eventSequence"].includes(key)) || ! Number.isSafeInteger(at.tick) || at.tick < 0 || at.tick > clock.tick || ! Number.isSafeInteger(at.eventSequence) || at.eventSequence < s.appliedSequence || at.eventSequence > clock.sequence || at.unit !== null && (! Number.isSafeInteger(at.unit) || at.unit < 1 || at.unit > clock.unitSequence) ||
                ! counter(s.remainingTimeUnits, d.duration.timeUnits) || ! counter(s.remainingActivations, d.duration.activations) ||
                s.source !== null && (! s.source || Object.keys(s.source).length !== 1 || typeof s.source.memberKey !== "string" || s.source.memberKey.length > 512) ||
                ! s.state || Array.isArray(s.state) || Object.keys(s.state).length > 64 || Object.values(s.state).some(v => ! ["string", "number", "boolean"].includes(typeof v) || typeof v === "number" && ! Number.isFinite(v) || typeof v === "string" && v.length > 4096))
                throw new TypeError("Invalid or incompatible saved status instance.");
            ids.add(s.statusId); sequences.add(s.appliedSequence);
        }
        return structuredClone(entries);
    }
    validateMemberSnapshot(state, clock) {
        const entries = this.validateInstances(state.statusEffects ?? [], clock, state.statusOwnerKey);
        if (! entries.length) return entries;
        if (typeof state.statusOwnerKey !== "string" || ! state.statusOwnerKey || state.statusOwnerKey.length > 512) throw new TypeError("Saved status owner identity is required.");
        const core = state.stats?.core;
        if (! core || ! Number.isSafeInteger(core.hp) || core.hp < 0 || ! Number.isSafeInteger(core.maxHp) || core.maxHp < 1) throw new TypeError("Saved status owner HP is invalid.");
        let baseline = core.maxHp;
        for (const [collection, id] of [["weaponDefinitions", state.equipped?.weapon], ["armorDefinitions", state.equipped?.armor], ["ringDefinitions", state.equipped?.ring?.left], ["ringDefinitions", state.equipped?.ring?.right]]) baseline += this.getWorld()?.[collection]?.[id]?.coreStatModifiers?.maxHp ?? 0;
        const maximum = this.effective({ statusEffects: entries, isDead: () => core.hp <= 0 }, "core", "maxHp", baseline);
        if (! Number.isSafeInteger(maximum) || maximum < 1 || core.hp > maximum) throw new TypeError("Saved HP exceeds the status-adjusted maximum.");
        return entries;
    }

    combatModifier(member, kind) {
        let total = 0;
        for (const status of this.ordered(member)) {
            const definition = this.definition(status.statusId);
            if (!definition || member.isDead() && !definition.persistence.activeWhileDead ||
                definition.activationScope === "battle" && !this.battle?.isActive ||
                definition.activationScope === "activeMap" && !this.record(member)?.active()) continue;
            for (const modifier of definition.modifiers) {
                if (modifier.kind === kind)
                    total += modifier.value * (modifier.perStack ? status.stacks : 1);
            }
        }
        return total;
    }

    effective(member, kind, stat, baseline) {
        let value = baseline, touched = false;
        for (const s of this.ordered(member)) {
            const d = this.definition(s.statusId);
            if (! d || member.isDead() && ! d.persistence.activeWhileDead) continue;
            for (const m of d.modifiers) if (m.kind === kind && (m.stat === stat || ! ["core", "trait"].includes(kind))) {
                touched = true;
                const intensity = m.perStack ? s.stacks : 1;
                if (m.operation === "override") value = m.value;
                if (m.operation === "add") value += m.value * intensity;
                if (m.operation === "multiply") value *= m.stackScaling === "compound" ? Math.pow(m.value, intensity) : 1 + (m.value - 1) * intensity;
                // Saturate an overflow, preserving its sign. Never return NaN.
                if (typeof value === "number" && ! Number.isFinite(value)) value = value < 0 ? -Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
            }
        }
        if (! touched || typeof value === "boolean") return value;
        const cap = this.getWorld()?.statusRules?.[kind === "core" ? "coreStatCaps" : "traitCaps"]?.[stat] ?? {};
        const minimum = Math.max(stat === "maxHp" ? 1 : 0, cap.minimum ?? 0);
        const relative = cap.multiplierMax === undefined ? Number.MAX_SAFE_INTEGER : baseline === 0 ? cap.zeroMaximum ?? cap.maximum ?? Number.MAX_SAFE_INTEGER : baseline * cap.multiplierMax;
        const maximum = Math.max(minimum, Math.min(Number.MAX_SAFE_INTEGER, cap.maximum ?? Number.MAX_SAFE_INTEGER, relative));
        value = Math.max(minimum, Math.min(maximum, value));
        return kind === "core" || kind === "ppCost" ? Math.floor(value) : value;
    }
    actionAllowed(member, type) {
        const trait = { attack: "canAttack", persuade: "canPersuade", run: "canRun", "use item": "canUse" }[type];
        if (trait && member.getEffectiveTrait(trait) === false) return false;
        return ! this.ordered(member).some(s => this.definition(s.statusId)?.actionRules.prevent?.includes(type));
    }
    effectiveAction(action) {
        let result = { ...action };
        for (const s of this.ordered(action.actor)) {
            const rules = this.definition(s.statusId)?.actionRules;
            if (rules?.replaceWithAttack) result = { ...result, type: "attack", moveId: undefined };
            if (rules?.targetPolicy) result.effectiveTargetPolicy = rules.targetPolicy;
        }
        return result;
    }
    /** Queue first; revalidate when executing. All descendants inherit exchange. */
    emit(owner, event, facts = {}) {
        if (! this.record(owner)) return;
        facts = { ...facts, battle: facts.battle ?? (this.battle?.isActive && this.battle.isActiveBattleParticipant(owner) ? this.battle : null) };
        return this.inExchange(() => {
            for (const s of facts.statusInstance ? [facts.statusInstance] : this.ordered(owner)) {
                const d = this.definition(s.statusId);
                if (! d) continue;
                if (d.activationScope === "battle" && ! facts.battle?.isActive || d.activationScope === "activeMap" && ! this.record(owner).active()) continue;
                const effects = d.effects.filter(e => e.event === event && (! e.battleOnly || facts.battle?.isActive));
                if (! effects.length && ! d.scripts?.events?.[event]?.source?.trim()) continue;
                this.exchange.queue.push({ owner, instance: s, event, facts: Object.freeze({ ...facts }), depth: this.exchange.depth + 1, effects });
            }
        });
    }
    inExchange(work, options = {}) {
        if (this.exchange) return work(this.exchange);
        const exchange = { id: `exchange:${this.clock.nextSequence()}`, queue: [], seen: new Set(), count: 0, depth: 0, isValid: options.isValid ?? (() => true), generation: this.generation };
        this.exchange = exchange;
        try {
            const result = work(exchange);
            while (exchange.queue.length && exchange.isValid() && this.generation === exchange.generation) {
                const request = exchange.queue.shift();
                if (request.effect) { this.runEffect(request); continue; }
                if (request.deathCleanup) {
                    for (const s of this.ordered(request.deathCleanup)) if (! this.definition(s.statusId)?.persistence.throughDeath) this.remove(request.deathCleanup, s.statusId);
                    continue;
                }
                const { owner, instance: s, event, facts, effects } = request;
                // Each handler may run once; distinct events on this instance
                // remain eligible within the same causal exchange.
                const seenKey = `${s.instanceId}:${event}`;
                const d = this.definition(s.statusId);
                if (! this.record(owner) || ! d || ! facts.retired && this.get(owner, s.statusId) !== s || exchange.seen.has(seenKey) ||
                    owner.isDead() && event !== "memberDeath" && ! d.persistence.activeWhileDead && ! effects.some(e => e.allowDead) ||
                    facts.actualHpLost === 0 && ["afterDamage", "memberDeath"].includes(event) && ! d.includeZero && ! effects.some(e => e.includeZero)) continue;
                if (++exchange.count > this.maximumReactions || request.depth > this.maximumDepth) {
                    this.diagnose({ code: "STATUS_REACTION_BUDGET", message: "Status reaction budget exceeded; remaining reactions dropped." }); break;
                }
                exchange.seen.add(seenKey); exchange.depth = request.depth;
                const detail = Object.freeze({ ...facts, parentEventId: facts.eventId ?? null, eventId: this.clock.nextSequence(), exchangeId: exchange.id,
                    owner, source: this.record(this.members.get(s.source?.memberKey)?.member) ? this.members.get(s.source.memberKey).member : null, stacks: s.stacks, statusId: s.statusId, statusInstance: s, tick: this.processingTick?.tick ?? this.clock.tick });
                try {
                    for (const e of effects) {
                        if (e.battleOnly && ! facts.battle || owner.isDead() && event !== "memberDeath" && ! d.persistence.activeWhileDead && ! e.allowDead) continue;
                        const amount = ((e.amount ?? 0) + (e.ratio ?? 0) * (facts.actualHpLost ?? facts.calculatedDamage ?? 0)) * (e.perStack === false ? 1 : s.stacks);
                        if (e.type === "adjustDamage") facts.adjustDamage?.(amount);
                        else {
                            const target = e.type === "retaliate" ? facts.actor : owner;
                            if (this.record(target) && ! target.isDead()) exchange.queue.push({ effect: true, owner, actor: event === "timeTick" ? detail.source : owner, target, amount: Math.min(1000000000, Math.max(0, Math.floor(amount))), mode: e.type === "heal" ? "healing" : "direct", facts: detail, depth: request.depth + 1 });
                        }
                    }
                    this.dispatchScript?.(d, s, event, detail, this);
                } catch (error) { this.diagnose({ code: "STATUS_HANDLER", message: error.message }); }
                if (! ["onApply", "onStackChange", "onRemove", "onExpire"].includes(event) && ! facts.retired && this.get(owner, s.statusId) === s && s.remainingActivations !== null) {
                    if (--s.remainingActivations === 0) this.remove(owner, s.statusId, "expire");
                }
                // Drain requested HP operations through the same boundary. Their
                // reactions append behind already queued older subscribers.
                while (exchange.queue[0]?.effect) this.runEffect(exchange.queue.shift());
            }
            return result;
        } finally { this.exchange = null; this.flushChanges(); }
    }
    runEffect(request) {
        if (! this.exchange || ! this.record(request.owner) || ! this.record(request.target) || ! this.exchange.isValid()) return;
        // Inactive maps settle member-local mechanics only; no cross-map
        // targeting, AI, scene work, or replayed presentation is simulated.
        if (! this.record(request.owner).active() && request.target !== request.owner) return;
        if (request.facts.battle && (! request.facts.battle.isActive || ! request.facts.battle.isActiveBattleParticipant(request.target))) return;
        if (++this.exchange.count > this.maximumReactions || request.depth > this.maximumDepth) {
            this.diagnose({ code: "STATUS_REACTION_BUDGET", message: "Status reaction budget exceeded; effect dropped." });
            return;
        }
        this.exchange.depth = request.depth;
        this.resolve({ actor: request.actor ?? null, target: request.target, amount: request.amount, mode: request.mode, battle: request.facts.battle, cause: request.facts.cause === "periodic" ? "periodic" : "reaction", parentEventId: request.facts.eventId ?? null });
    }
    resolve({ actor = null, target, amount, mode = "direct", battle = null, cause = "ordinary", parentEventId = null, isValid = () => true }) {
        if (! this.record(target) || target.isDead() || ! Number.isSafeInteger(amount) || amount < 0 || amount > Number.MAX_SAFE_INTEGER || ! ["physical", "direct", "healing"].includes(mode) || ! isValid()) return false;
        actor = this.record(actor) ? actor : null;
        const result = this.inExchange(exchange => {
            const eventId = this.clock.nextSequence();
            let calculatedDamage = mode === "healing" ? 0 : mode === "physical" ? Math.max(0, amount - Math.floor(target.getEffectiveCoreStat("defense") / 2)) : amount;
            if (mode !== "healing") {
                // Before-damage handlers settle synchronously before the HP
                // write. Their only damage access is this validated adjustment.
                const beforeQueue = exchange.queue;
                exchange.queue = [];
                this.emit(target, "beforeDamage", { actor, target, requestedAmount: amount, eventId, calculatedDamage, battle, cause,
                    adjustDamage: adjustment => { if (Number.isFinite(adjustment)) calculatedDamage = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, calculatedDamage + Math.floor(adjustment))); } });
                this.drainBefore(exchange);
                exchange.queue.push(...beforeQueue);
                if (! isValid()) return false;
                calculatedDamage = Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, calculatedDamage));
            }
            const before = target.stats.core.hp;
            mode === "healing" ? target.heal(amount, false) : target.damage(calculatedDamage, false);
            const outcome = Object.freeze({ actor, target, requestedAmount: amount, calculatedDamage,
                preventedDamage: mode === "healing" ? 0 : Math.max(0, amount - calculatedDamage),
                actualHpLost: Math.max(0, before - target.stats.core.hp), actualHpGained: Math.max(0, target.stats.core.hp - before),
                targetWasDefeated: before > 0 && target.isDead(), exchangeId: exchange.id,
                eventId, parentEventId, source: this.source(actor), tick: this.processingTick?.tick ?? this.clock.tick, cause, battle, mode });
            this.pendingHealth.add(target);
            if (mode !== "healing") this.emit(target, "afterDamage", outcome);
            if (outcome.targetWasDefeated) {
                this.deathOutcomes.set(target, outcome);
                this.emit(target, "memberDeath", outcome);
                // Remove after death subscriptions have been queued; dispatch
                // revalidates them with an explicit death-event exception.
                exchange.queue.push({ deathCleanup: target });
            }
            return outcome;
        }, { isValid });
        // Trigger facts describe each individual hit. The returned settlement
        // additionally knows whether its target died in a descendant reaction.
        return result ? Object.freeze({ ...result, targetWasDefeated: result.targetWasDefeated || target.isDead() }) : result;
    }
    drainBefore(exchange) {
        const requests = exchange.queue.splice(0);
        for (const request of requests) {
            const { owner, instance, facts } = request, d = this.definition(instance.statusId);
            const seenKey = `${instance.instanceId}:beforeDamage`;
            if (! d || ! this.record(owner) || this.get(owner, instance.statusId) !== instance || exchange.seen.has(seenKey)) continue;
            if (++exchange.count > this.maximumReactions || request.depth > this.maximumDepth) { this.diagnose({ code: "STATUS_REACTION_BUDGET", message: "Status reaction budget exceeded." }); break; }
            exchange.seen.add(seenKey);
            exchange.depth = request.depth;
            const detail = Object.freeze({ ...facts, owner,
                source: this.record(this.members.get(instance.source?.memberKey)?.member) ? this.members.get(instance.source.memberKey).member : null,
                stacks: instance.stacks, statusId: instance.statusId, statusInstance: instance,
                parentEventId: facts.eventId ?? null, eventId: this.clock.nextSequence(), exchangeId: exchange.id,
                tick: this.processingTick?.tick ?? this.clock.tick });
            try {
                for (const effect of request.effects) {
                    if (effect.battleOnly && ! facts.battle?.isActive) continue;
                    const amount = ((effect.amount ?? 0) + (effect.ratio ?? 0) * facts.calculatedDamage) * (effect.perStack === false ? 1 : instance.stacks);
                    if (effect.type === "adjustDamage") facts.adjustDamage?.(amount);
                    else exchange.queue.push({ effect: true, owner, actor: owner, target: owner,
                        amount: Math.min(1000000000, Math.max(0, Math.floor(amount))), mode: effect.type === "heal" ? "healing" : "direct",
                        facts: detail, depth: request.depth + 1 });
                }
                this.dispatchScript?.(d, instance, "beforeDamage", detail, this);
            } catch (error) { this.diagnose({ code: "STATUS_HANDLER", message: error.message }); }
            if (this.get(owner, instance.statusId) === instance && instance.remainingActivations !== null && --instance.remainingActivations === 0) this.remove(owner, instance.statusId, "expire");
        }
    }
    advance(cause) {
        try { return this.clock.advance(cause, detail => {
            this.processingTick = detail;
            const records = [...this.members.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
            // Snapshot the entire transaction before any handler can apply a
            // new status to a later owner in this same logical unit.
            const scheduled = records.flatMap(([, record]) => this.ordered(record.member).map(instance => ({ member: record.member, instance })));
            for (const { member, instance } of scheduled) {
                if (! this.record(member) || this.get(member, instance.statusId) !== instance) continue;
                if (instance.appliedAt.unit === detail.unit) continue;
                this.emit(member, "timeTick", { statusInstance: instance, cause: "periodic" });
                if (this.get(member, instance.statusId) === instance && instance.remainingTimeUnits !== null && --instance.remainingTimeUnits === 0) this.remove(member, instance.statusId, "expire");
            }
        }); } finally { this.processingTick = null; this.flushChanges(); }
    }
    boundary(name, members = [...this.members.values()].map(r => r.member)) {
        for (const member of members) if (this.record(member)) {
            this.emit(member, name, {});
            if (name === "battleEnd") for (const s of this.ordered(member)) if (! this.definition(s.statusId)?.persistence.throughBattle) this.remove(member, s.statusId);
            if (name === "revival") for (const s of this.ordered(member)) if (! this.definition(s.statusId)?.persistence.throughRevival) this.remove(member, s.statusId);
            if (name === "mapUnload") for (const s of this.ordered(member)) if (! this.definition(s.statusId)?.persistence.throughMap) this.remove(member, s.statusId);
        }
    }
}
if (typeof module !== "undefined" && module.exports) module.exports = StatusEffectService;
