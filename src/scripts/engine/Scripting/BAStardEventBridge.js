"use strict";

/** Invocation-owned presentation tasks. All physical steps use GameMap's executor. */
class BAStardSequenceService {
    static maximumSequences = 32;
    static maximumTasks = 64;
    static maximumDurationMs = 120000;
    static instanceSequence = 0;
    #namespace = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}_${++BAStardSequenceService.instanceSequence}`;
    #sessions = new Map();
    #nextId = 1;
    #timer = null;
    #cursor = 0;
    #allowances = new WeakMap();
    constructor(options = {}) {
        this.now = options.now ?? (() => globalThis.performance?.now?.() ?? Date.now());
        this.schedule = options.schedule ?? ((callback, delay) => setTimeout(callback, delay));
        this.unschedule = options.unschedule ?? (timer => clearTimeout(timer));
    }
    get active() { return this.#sessions.size > 0; }
    get inputLocked() { return [...this.#sessions.values()].some(session => session.locked); }
    inspect() {
        return [...this.#sessions.values()].map(session => ({id: session.id, visitId: session.context.visitId,
            owner: session.context.ownerId, locked: session.locked, tasks: [...session.tasks.values()].map(task =>
                ({id: task.id, kind: task.kind, outcome: task.outcome, actorId: task.actor?.placementId ?? task.actor?.id ?? false}))}));
    }
    open(context) {
        if (this.#sessions.size >= BAStardSequenceService.maximumSequences || this.#nextId >= Number.MAX_SAFE_INTEGER) {
            context.report?.({level: "warn", code: "SEQUENCE_BUDGET", message: "Active sequence budget exceeded."});
            throw new Error("Active sequence budget exceeded.");
        }
        const session = {id: `sequence_${this.#namespace}_${this.#nextId++}`, context, active: true, locked: false,
            tasks: new Map(), requests: new Set(), deadline: this.now() + BAStardSequenceService.maximumDurationMs};
        this.#sessions.set(session.id, session);
        this.#schedule();
        return session;
    }
    lock(session) {
        if (!session.active) return false;
        if (!session.locked) {
            session.releaseLock = session.context.acquireLock?.(session.id);
            session.locked = true;
        }
        return true;
    }
    unlock(session) {
        const locked = session.locked;
        session.locked = false;
        const release = session.releaseLock;
        session.releaseLock = null;
        release?.();
        return locked;
    }
    close(session, outcome = "cancelled", cancelInvocation = false) {
        if (!session?.active) return;
        session.active = false;
        this.#sessions.delete(session.id);
        const errors = [];
        const cleanup = action => { try { action(); } catch (error) { errors.push(error); } };
        if (!this.active && this.#timer !== null) {
            const timer = this.#timer; this.#timer = null;
            cleanup(() => this.unschedule(timer));
        }
        for (const task of session.tasks.values()) cleanup(() => this.#settle(task, outcome));
        const requests = [...session.requests]; session.requests.clear();
        for (const cancel of requests) cleanup(cancel);
        cleanup(() => this.unlock(session));
        if (cancelInvocation) cleanup(() => session.cancelInvocation?.());
        for (const error of errors) {
            // A broken reporter must not interrupt teardown of other owners.
            try { this.#diagnose(session, `Sequence cleanup failed: ${error?.message ?? error}`, "SEQUENCE_CLEANUP"); } catch {}
        }
    }
    cancelAll() { for (const session of [...this.#sessions.values()]) this.close(session, "cancelled", true); }
    own(session, cancel) {
        if (typeof cancel !== "function") return;
        if (!session.active) { cancel(); return; }
        if (session.requests.size >= BAStardSequenceService.maximumTasks) {
            this.#diagnose(session, "Sequence media/effect budget exceeded.", "SEQUENCE_BUDGET"); cancel(); return;
        }
        session.requests.add(cancel);
    }
    // Transient layers never modify manual/authored overrides. Removing one
    // invocation's layer reveals the remaining layer or the exact original state.
    movementAllowance(actor) {
        return [...(this.#allowances.get(actor)?.values() ?? [])].at(-1);
    }
    setMovementAllowance(session, reference, steps) {
        const actor = session.context.resolve(reference);
        if (!session.active || !actor || !Number.isSafeInteger(steps) || steps < 0) return false;
        let layers = this.#allowances.get(actor);
        if (!layers) this.#allowances.set(actor, layers = new Map());
        if (!layers.has(session)) {
            if (session.requests.size >= BAStardSequenceService.maximumTasks) return false;
            this.own(session, () => layers.delete(session));
        }
        layers.set(session, steps);
        return true;
    }
    #diagnose(session, message, code = "SEQUENCE_TASK") { session.context.report?.({level: "warn", code, message}); }
    #create(session, kind, durationMs) {
        if (!session.active || session.tasks.size >= BAStardSequenceService.maximumTasks) {
            this.#diagnose(session, "Sequence task budget exceeded.", "SEQUENCE_BUDGET"); return null;
        }
        const task = {id: `${session.id}_task_${session.tasks.size + 1}`, kind, session,
            outcome: "running", deadline: this.now() + durationMs, nextDue: this.now()};
        task.completion = new Promise(resolve => { task.resolve = resolve; });
        session.tasks.set(task.id, task);
        return task;
    }
    #settle(task, outcome) {
        if (task.outcome !== "running") return;
        task.outcome = outcome;
        try {
            if (task.actor?.scriptedMovementOwner === task) {
                delete task.actor.scriptedMovementOwner;
                if (task.actor.targetReason === "sequence") {
                    Object.assign(task.actor, task.previousGoal);
                }
            }
            if (task.actor?.scriptedFacingOwner === task) delete task.actor.scriptedFacingOwner;
        } finally { task.resolve(outcome); }
    }
    wait(session, id) {
        const task = session.tasks.get(id);
        const completion = task?.completion ?? Promise.resolve("failed");
        // The interpreter owns this wait, but cancelling it only cancels its own task.
        const pending = completion.then(outcome => outcome);
        pending.cancel = () => { if (task) this.#settle(task, "cancelled"); };
        return pending;
    }
    outcome(session, id) { return session.tasks.get(id)?.outcome ?? false; }
    cancelTask(session, id) {
        const task = session.tasks.get(id);
        if (!task || task.outcome !== "running") return false;
        this.#settle(task, "cancelled"); return true;
    }
    startMovement(session, actorReference, destination, cadenceMs, durationMs) {
        const actor = session.context.resolve(actorReference);
        if (!actor || actor.scriptedMovementOwner) {
            this.#diagnose(session, "Movement actor is unavailable or already controlled.", "SEQUENCE_ACTOR"); return false;
        }
        const task = this.#create(session, "movement", durationMs);
        if (!task) return false;
        Object.assign(task, {actor, destination, cadenceMs, previousGoal: {
            target: structuredClone(actor.target), targetReason: actor.targetReason,
            targetEntityId: actor.targetEntityId, _lastMovementArrival: actor._lastMovementArrival,
        }});
        actor.scriptedMovementOwner = task;
        return task.id;
    }
    track(session, target, cadenceMs, durationMs) {
        const actor = session.context.player;
        if (!actor || actor.scriptedFacingOwner) {
            this.#diagnose(session, "Player facing is already controlled.", "SEQUENCE_FACING"); return false;
        }
        const task = this.#create(session, "tracking", durationMs);
        if (!task) return false;
        Object.assign(task, {actor, target, cadenceMs}); actor.scriptedFacingOwner = task;
        return task.id;
    }
    face(session, reference) {
        const {context} = session, target = context.resolve(reference), player = context.player;
        if (!session.active || !context.valid() || context.interrupted?.() || context.paused?.() ||
            !target || !player?.isAlive || !context.map.canRunMovement() ||
            player.scriptedFacingOwner && player.scriptedFacingOwner.session !== session) return false;
        const dx = target.x - player.x, dy = target.y - player.y;
        if (!dx && !dy) return true;
        const desired = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0);
        const difference = (desired - player.direction + 4) % 4;
        if (difference) {
            difference === 3 ? player.turnLeft() : player.turnRight();
            context.changed?.();
            if (!session.active) return false;
            if (!context.valid() || context.interrupted?.()) { this.close(session, "cancelled", true); return false; }
        }
        return true;
    }
    waitEvent(session, name, durationMs) {
        const task = this.#create(session, "event", durationMs);
        if (!task) return Promise.resolve("failed");
        task.eventName = name;
        return this.wait(session, task.id);
    }
    notify(entity, eventName) {
        for (const session of this.#sessions.values()) if (session.context.ownerEntity === entity) {
            for (const task of session.tasks.values()) if (task.kind === "event" && task.eventName === eventName) this.#settle(task, "event");
        }
    }
    #schedule() {
        if (this.#timer !== null || !this.active) return;
        this.#timer = this.schedule(() => { this.#timer = null; this.tick(); }, 16);
    }
    tick() {
        const now = this.now(), tasks = [];
        for (const session of [...this.#sessions.values()]) {
            if (!session.context.valid() || session.context.interrupted?.()) { this.close(session, "cancelled", true); continue; }
            if (now >= session.deadline) { this.#diagnose(session, "Sequence exceeded its time limit.", "SEQUENCE_TIMEOUT"); this.close(session, "failed", true); continue; }
            for (const task of session.tasks.values()) if (task.outcome === "running") {
                if (now >= task.deadline) {
                    this.#diagnose(session, "Sequence task exceeded its time limit.", "SEQUENCE_TIMEOUT"); this.#settle(task, "failed");
                } else if (task.kind !== "event" && !session.context.paused?.() && session.context.map.canRunMovement()) tasks.push(task);
            }
        }
        // Stable round-robin work, no catch-up loops after a delayed browser frame.
        const count = Math.min(tasks.length, 32);
        for (let i = 0; i < count; i++) {
            const task = tasks[(this.#cursor + i) % tasks.length];
            if (task.outcome !== "running" || !task.session.active || now < task.nextDue) continue;
            // Earlier tasks can unload a visit, start battle/dialogue, or remove
            // another invocation's owner. The collected work list is only a snapshot.
            const {context} = task.session;
            if (!context.valid() || context.interrupted?.()) {
                this.close(task.session, "cancelled", true);
                continue;
            }
            if (context.paused?.() || !context.map.canRunMovement()) continue;
            task.nextDue = now + task.cadenceMs;
            try { this.#step(task); } catch (error) {
                this.#diagnose(task.session, error.message); this.#settle(task, "failed");
            }
        }
        this.#cursor = tasks.length ? (this.#cursor + count) % tasks.length : 0;
        this.#schedule();
    }
    #step(task) {
        const session = task.session, {context} = session, map = context.map;
        if (task.kind === "tracking") {
            if (!context.resolve(task.target)) this.#settle(task, "target unavailable");
            else this.face(session, task.target);
            return;
        }
        if (!task.actor.isActive || !task.actor.isAlive || !map.entities.includes(task.actor)) { this.#settle(task, "target unavailable"); return; }
        task.actor.knowledge?.observeSight(map, task.actor, {timeMs: this.now()});
        let destination;
        if (task.destination.kind === "entity") {
            const target = context.resolve(task.destination.value);
            if (!target) { this.#settle(task, "target unavailable"); return; }
            if (Math.abs(task.actor.x - target.x) + Math.abs(task.actor.y - target.y) <= 1) { this.#settle(task, "arrived"); return; }
            destination = map.findAdjacentDestination(task.actor, target);
        } else if (task.destination.kind === "waypoint") destination = map.getWaypoint(task.destination.value);
        else {
            const coordinate = /^(-?\d+),(-?\d+)$/.exec(task.destination.value);
            if (coordinate) destination = {x: Number(coordinate[1]), y: Number(coordinate[2])};
        }
        if (!destination || !map.inBounds(destination.x, destination.y)) {
            this.#diagnose(session, "Movement destination is missing or unreachable.", "SEQUENCE_DESTINATION"); this.#settle(task, "blocked"); return;
        }
        const results = map.moveScriptedEntity(task.actor, destination, {
            sequence: true, isCurrent: () => session.active && task.outcome === "running" && context.valid() &&
                !context.interrupted?.() && !context.paused?.(),
        });
        if (!session.active || task.outcome !== "running") return;
        if (!context.valid() || context.interrupted?.()) { this.close(session, "cancelled", true); return; }
        if (context.paused?.() || !map.canRunMovement()) return;
        context.changed?.();
        if (!session.active || task.outcome !== "running") return;
        if (!context.valid() || context.interrupted?.()) { this.close(session, "cancelled", true); return; }
        if (context.paused?.() || !map.canRunMovement()) return;
        if (task.actor.x === destination.x && task.actor.y === destination.y) this.#settle(task, "arrived");
        else if (results.some(result => result.kind === "blocked")) this.#settle(task, "blocked");
        else if (results.some(result => result.kind === "cancelled")) this.#settle(task, "cancelled");
    }
}

/** Binds authored and runtime entity scripts to game lifecycle events. */
class BAStardEventBridge {
    static saveStateVersion = 3;
    static SequenceService = BAStardSequenceService;
    sequences = new BAStardSequenceService();
    static maximumDeferredEntityEventsPerFlush = 128;
    static maximumEventAncestryDepth = 64;
    static maximumEventsPerCascade = 128;
    static maximumEntityLookupCandidates = 4096;
    static maximumEntityLookupCells = 65536;
    static engineOnlyEvents = BAStard.engineOnlyEntityEvents;
    #activeInvocation = null;
    static maximumLiveRuntimeEntities = 256;
    static maximumRuntimeRecords = 512;
    #visit = null;
    #nextVisitId = 1;
    #endingVisit = false;
    #dispatchingRestoredMapLoad = false;

    #runtime;
    #records = new Map();
    #bindings = new Map();
    #world;
    #questManager = null;
    #unsubscribeQuest = null;
    #questEventQueue = [];
    #drainingQuestEvents = false;
    #questScriptOwners = new Map();
    static maximumQuestEventsPerFlush = 128;
    static maximumQuestUpdatesPerFlush = 16;
    #map;
    #player;
    #playerCapabilities = Object.freeze({canOpenInventory: true});
    get playerCapabilities() { return this.#playerCapabilities; }
    onPlayerCapabilitiesChange = () => {};
    setPlayerInventoryAccess(allowed) {
        if (typeof allowed !== "boolean") throw new TypeError("Player inventory access must be a boolean.");
        if (this.#playerCapabilities.canOpenInventory !== allowed) {
            this.#playerCapabilities = Object.freeze({canOpenInventory: allowed});
            this.onPlayerCapabilitiesChange(this.#playerCapabilities);
            this.#onAppearanceChange();
        }
        return true;
    }
    #scopes;
    #output;
    #current = { owner: "preview", event: "load" };
    #sequence = 0;
    #entities = [];
    #movementGoals = new Map();
    #spriteOverrides = new Map();
    statusEffects = null;
    audio;
    overlays;
    dialogue;
    menus;
    inventory;
    saves = null;
    navigation = null;
    #onAppearanceChange;
    #playerBaseSprites;
    #battle;
    #partyInstances = new Map();
    #inventories = new Map();
    #entityStates = new Map();
    #partyStates = new Map();
    #lifecycleWorldOwner;
    #heldScopes = new Map();
    #interactionEvents = new Map();
    #runtimeEntityStates = new Map();
    #nextRuntimeEntityId = 1;
    #deferredEntityEvents = [];
    #flushingEntityEvents = false;
    #runningScripts = 0;
    #defeatedEntities = new WeakSet();
    #sightObservers = new Map();
    #sensoryTracker = typeof SensoryEventTracker === "undefined"
        ? null : new SensoryEventTracker();
    #lastSightRevision = -1;
    #lastSightSampleMs = -Infinity;
    #lastSightSignature = "";
    #hearingListeners = new Map();
    #spatialEmitters = new Map();
    #nextSpatialEmitterId = 1;
    #lastSpatialAudioSignature = "";
    #lastSpatialPerceptionRevision = -1;

    constructor(onOutput = () => {}, onAppearanceChange = () => {}) {
        this.#output = onOutput;
        this.#onAppearanceChange = onAppearanceChange;
        this.audio = new BAStardAudioAdapter(entry => this.#output(entry));
        this.overlays = new BAStardOverlayAdapter(entry => this.#output(entry));
        this.overlays.onScriptEvent = (detail, request) =>
            this.#dispatchOverlay(detail, request);
        this.overlays.onDeactivate = () => {
            this.sequences.cancelAll();
            this.dialogue?.setActive(false);
            this.menus?.setActive(false);
            this.#runtime?.cancelAll();
            if (typeof BattleSystem !== "undefined") {
                BattleSystem.invalidateResponses();
            }
        };
        this.menus = typeof BAStardMenuAdapter === "undefined" ? null
            : new BAStardMenuAdapter(typeof menu === "undefined" ? null : menu);
        this.dialogue = new BAStardDialogueAdapter(
            typeof document === "undefined" ? null : document, this.menus
        );
        this.inventory = new BAStardInventoryAdapter(
            reference => [...this.#bindings].find(
                ([object, bound]) => bound === reference && object.isActive &&
                    object.isAlive
            )?.[0] ?? this.#resolveMemberEntity(reference),
            entry => this.#output(entry)
        );
        if (typeof StatusEffectService !== "undefined") this.statusEffects = new StatusEffectService({
            getWorld: () => this.#world,
            onDiagnostic: entry => this.#output({ owner: "statuses", event: "mechanics", level: "error", ...entry }),
            onChange: () => {
                this.#lastSightRevision = -1;
                this.#map?.invalidatePerception?.();
                if (typeof updateSeenTiles === "function") updateSeenTiles();
                this.#onAppearanceChange();
            },
            dispatchScript: (...args) => this.dispatchStatusScript(...args),
        });
        this.#reset();
    }

    #attachStatusMember(member) {
        if (! this.statusEffects) return;
        this.statusEffects.attach(member, member.scriptScopeKey, {
            active: () => member.parent === this.#player || member.parent?.gameMap === this.#map && member.parent?.isActive && member.parent?.isAlive,
            valid: () => member.parent?.party?.includes(member) !== false,
        });
    }

    setQuestManager(manager) {
        if (manager !== null && (!manager ||
            typeof manager.getStatus !== "function" ||
            typeof manager.begin !== "function" ||
            typeof manager.subscribe !== "function")) {
            throw new TypeError("Invalid quest manager.");
        }
        this.#unsubscribeQuest?.();
        this.#unsubscribeQuest = null;
        this.#questManager = manager;
        this.#questEventQueue = [];
        this.#questScriptOwners.clear();
        if (manager) {
            this.#unsubscribeQuest = manager.subscribe(event => {
                this.#queueQuestEvent(event);
            });
        }
    }

    #queueQuestEvent(event) {
        if (event.type === "restored") {
            // Saving and loading can replace progress before queued
            // lifecycle work runs. Never replay stale pre-restore events.
            this.#questEventQueue = [];
            return;
        }
        const lifecycle = {
            started: "start",
            propertyChanged: "update",
            completed: "complete",
            failed: "fail",
        }[event.type];
        // Restoring a saved state must not replay any authored effects.
        if (!lifecycle || !this.#world || !this.#scopes) {
            return;
        }
        if (lifecycle === "update" && this.#questManager?.getStatus(
            event.questId) !== "active") {
            return;
        }
        if (lifecycle === "update" && this.#questEventQueue.some(
            pending => pending.questId === event.questId &&
                pending.lifecycle === "update")) {
            return;
        }
        if (this.#questEventQueue.length >=
            BAStardEventBridge.maximumQuestEventsPerFlush) {
            this.#emit("warn", "Quest event queue limit reached.",
                "QUEST_EVENT_LIMIT");
            return;
        }
        this.#questEventQueue.push({
            questId: event.questId,
            lifecycle,
            details: event,
        });
        if (!this.#runningScripts) {
            this.#flushQuestEvents();
        }
    }

    #flushQuestEvents() {
        if (this.#drainingQuestEvents || this.#runningScripts ||
            !this.#map || !this.#scopes) {
            return;
        }
        this.#drainingQuestEvents = true;
        let remaining = BAStardEventBridge.maximumQuestEventsPerFlush;
        const updateCounts = new Map();
        try {
            while (this.#questEventQueue.length && remaining-- > 0) {
                const next = this.#questEventQueue.shift();
                if (next.lifecycle === "update") {
                    if (this.#questManager?.getStatus(next.questId) !==
                        "active") {
                        continue;
                    }
                    const count = (updateCounts.get(next.questId) ?? 0) + 1;
                    updateCounts.set(next.questId, count);
                    if (count >
                        BAStardEventBridge.maximumQuestUpdatesPerFlush) {
                        this.#emit("warn", `Quest ${next.questId} update ` +
                            "loop stopped.", "QUEST_UPDATE_LIMIT");
                        continue;
                    }
                }
                this.#dispatchQuestEvent(next);
            }
            if (this.#questEventQueue.length) {
                this.#emit("warn", "Quest event cascade limit reached.",
                    "QUEST_EVENT_LIMIT");
            }
        } finally {
            // Pending events from this bounded cascade must not execute
            // during a later, unrelated action.
            this.#questEventQueue.length = 0;
            this.#drainingQuestEvents = false;
        }
    }

    #dispatchQuestEvent({ questId, lifecycle, details }) {
        const definition = this.#world?.getQuestDefinition(questId);
        if (!definition || !this.#scopes?.world || !this.#map) {
            return;
        }
        let owner = this.#questScriptOwners.get(questId);
        if (!owner) {
            owner = { scripts: { common: { source: "" }, events: {} } };
            this.#questScriptOwners.set(questId, owner);
        }
        owner.scripts.events = Object.fromEntries(
            Object.entries(definition.scripts).map(([name, source]) => [
                name, { source },
            ])
        );
        const sourceName = `quest:${questId}`;
        const previous = this.#current;
        this.#current = { owner: sourceName, event: lifecycle };
        let eventReference = null;
        try {
            const { program, diagnostics } = this.#world.scriptPrograms.get(
                owner, sourceName, null, null,
                this.#world.getCommonScriptLibraries()
            );
            if (!program) {
                for (const diagnostic of diagnostics) {
                    this.#emit("error", diagnostic.message, diagnostic.code);
                }
                return;
            }
            if (!program.handlers[lifecycle]?.instructions.length) {
                return;
            }
            eventReference = this.#runtime.createScope(
                this.#key("event", ++this.#sequence), {
                    kind: "event",
                    properties: {
                        name: lifecycle,
                        questId,
                        mapId: this.#map.id,
                        visitId: this.#visit?.id ?? false,
                        property: details.property ?? false,
                        previousValue: details.previousValue ?? false,
                        value: details.value ?? false,
                        actor: false,
                    },
                }
            );
            this.#run(program, lifecycle, {
                owner: this.#scopes.world,
                mapId: this.#map.id,
                scopes: { ...this.#scopes, event: eventReference },
                entities: { player: this.#bindings.get(this.#player) },
                helperContext: {
                    origin: { ...this.#current },
                    audio: this.#audioHelpers(),
                    overlays: this.#overlayHelpers(eventReference),
                    sprites: {
                        change: (...args) => this.#changeSprite(...args),
                    },
                    map: this.#mapHelpers(),
                },
            });
        } catch (error) {
            this.#emit("error", error.message,
                error.code ?? "QUEST_SCRIPT_ERROR");
        } finally {
            if (eventReference) {
                this.#releaseScope(eventReference);
            }
            this.#current = previous;
        }
    }

    get currentVisit() { return this.#visit && { ...this.#visit }; }

    inspectVisit(entityId) {
        const entity = this.#entities.find(entity => entity.placementId === entityId && entity.isActive && entity.isAlive);
        return entity?.visitScope ? this.#runtime.inspect(entity.visitScope) : null;
    }

    entitySpawnerId(entity) {
        const record = this.#runtimeEntityStates.get(entity?.runtimeEntityId);
        const owner = record?.visitId === this.#visit?.id ? this.#records.get(record.spawnedByKey)?.object : null;
        return owner?.isActive && owner.isAlive && !owner.pendingScriptRemoval ? owner.placementId : false;
    }

    #entityKey(entity) {
        return entity?.runtimeEntityId ? this.#key("runtimeEntity", entity.runtimeEntityId)
            : entity?.placementId ? this.#key("entity", this.#map.id, entity.placementId) : null;
    }

    #ensureVisitScope(entity) {
        const key = this.#key("visit", this.#visit.id, this.#entityKey(entity));
        let reference = this.#runtime.getScopeReference(key);
        if (!reference) reference = this.#runtime.createScope(key, {kind: "visit", mapId: this.#map.id});
        else if (!this.#runtime.exists(reference)) this.#runtime.load(reference);
        entity.visitScope = reference;
        return reference;
    }

    #destroyVisitScopes() {
        for (const scope of this.#runtime.exportState().scopes) {
            if (scope.kind === "visit") this.#runtime.destroy(this.#runtime.getScopeReference(scope.key));
        }
    }

    #forgetRuntimeRecord(record) {
        // A recruited party member still needs its assignment scripts and
        // provenance after the source map actor ends. Retain that small origin
        // record as inactive session data; never recreate its actor.
        const claimed = [...this.#partyInstances.values()].some(member =>
            member.parent === this.#player && this.#player.party.includes(member) &&
            member.scriptOrigin?.mapId === record.mapId && member.scriptOrigin?.runtimeEntityId === record.id);
        if (claimed) {
            record.lifetime = "session";
            record.spawnedByKey = null;
            record.state.isActive = false;
            record.state.isAlive = false;
            return;
        }
        const key = this.#key("runtimeEntity", record.id), bound = this.#records.get(key);
        const visitReference = this.#runtime.getScopeReference(this.#key("visit", this.#visit?.id, key));
        if (visitReference) this.#runtime.destroy(visitReference);
        if (bound) {
            bound.object.isActive = false;
            bound.object.isAlive = false;
        }
        if (bound) this.#runtime.destroy(bound.reference);
        this.#records.delete(key);
        for (const resourceKey of [key]) {
            this.#movementGoals.delete(resourceKey);
            this.#spriteOverrides.delete(resourceKey);
            this.#inventories.delete(resourceKey);
        }
        if (bound) {
            this.#bindings.delete(bound.object);
            this.#sightObservers.delete(bound.object);
            this.#hearingListeners.delete(bound.object);
        }
        this.#entities = this.#entities.filter(entity => entity.runtimeEntityId !== record.id);
        this.#map?.clearDeactivatedEntities();
        for (const [memberKey, member] of this.#partyInstances) {
            let parts;
            try { parts = JSON.parse(memberKey); } catch { continue; }
            if (parts[0] !== "runtimeMember" || parts[1] !== record.mapId || parts[2] !== record.id || member.parent === this.#player) continue;
            this.statusEffects?.detach(member);
            this.#partyInstances.delete(memberKey);
            this.#partyStates.delete(memberKey);
            this.#records.delete(memberKey);
            const reference = this.#runtime.getScopeReference(memberKey);
            if (reference) this.#runtime.destroy(reference);
        }
        this.#runtimeEntityStates.delete(record.id);
    }

    #finishEntity(entity, reason, actor = null) {
        // Called only after the entity's own Defeat/Remove callback settles.
        // Store the terminal flag before queueing its owner's notification.
        const record = this.#runtimeEntityStates.get(entity.runtimeEntityId);
        if (record && !record.lifecycleReason) {
            record.lifecycleReason = reason;
            record.state = this.#entityState(entity);
            const owner = this.#records.get(record.spawnedByKey)?.object;
            if (record.visitId === this.#visit?.id && owner?.isActive && owner.isAlive && !owner.pendingScriptRemoval) {
                this.#queueEntityEvent(owner.scriptOwner, owner, "childEnded", actor, null, {
                    child: this.#bindings.get(entity) ?? false, childId: record.id,
                    lifecycleReason: reason, visitId: record.visitId,
                });
            }
        }
        const key = this.#entityKey(entity);
        // Children survive the owner but become independent; they cannot call
        // back into a removed spawner. All still end at the visit boundary.
        for (const child of this.#runtimeEntityStates.values()) if (child.spawnedByKey === key) child.spawnedByKey = null;
        const reference = this.#bindings.get(entity);
        if (reference && this.#runtime.exists(reference)) this.#runtime.retireEntity(reference);
        if (entity.visitScope && this.#runtime.exists(entity.visitScope)) this.#runtime.destroy(entity.visitScope);
    }

    #endVisit() {
        for (const entity of [...this.#entities]) {
            const record = this.#runtimeEntityStates.get(entity.runtimeEntityId);
            if (!record) continue;
            if (record.lifetime !== "visit") {record.spawnedByKey = null; continue;}
            if (!entity.isActive || !entity.isAlive) continue;
            entity.isActive = false; entity.isAlive = false;
            this.#finishEntity(entity, "despawnedOnVisitEnd");
        }
        this.#flushEntityEvents();
        this.#destroyVisitScopes();
        for (const record of [...this.#runtimeEntityStates.values()]) if (record.lifetime === "visit") this.#forgetRuntimeRecord(record);
        this.#deferredEntityEvents = [];
    }

    advanceGameplayTime(cause) {
        if (! this.statusEffects) return false;
        const tick = this.statusEffects.advance(cause);
        this.#rememberEntities();
        return tick;
    }

    dispatchStatusScript(definition, instance, eventName, detail, service) {
        const { program, diagnostics } = this.#world.getScriptProgram(definition);
        if (! program) { for (const diagnostic of diagnostics) this.#output({ level: "error", ...diagnostic }); return; }
        if (! program.handlers[eventName]?.instructions.length) return;
        const runtime = new BAStard.Runtime({ maxOperations: 5000, maxLoopIterations: 100, randomSeed: 0,
            onPrint: message => this.#output({ owner: definition.id, event: eventName, level: "info", message }),
            onLog: entry => this.#output(entry) });
        const members = new Map(), refs = new Map();
        for (const member of new Set([detail.owner, detail.actor, detail.target, detail.source].filter(Boolean))) {
            const reference = runtime.createScope(`statusMember:${member.statusOwnerKey}`, { kind: "member", properties: { name: member.name, hp: member.stats.core.hp } });
            members.set(reference, member); refs.set(member, reference);
        }
        const owner = runtime.createScope(instance.instanceId, { kind: "statusEffect", properties: { id: definition.id } });
        for (const [key, value] of Object.entries(instance.state)) runtime.set(owner, key, value);
        const event = runtime.createScope("statusEvent", { kind: "event", properties: {
            name: eventName, owner: refs.get(detail.owner), actor: refs.get(detail.actor) ?? false,
            attacker: refs.get(detail.actor) ?? false, target: refs.get(detail.target) ?? false,
            source: refs.get(detail.source) ?? false, stacks: instance.stacks, statusId: instance.statusId,
            exchangeId: detail.exchangeId ?? false, eventId: detail.eventId ?? false,
            parentEventId: detail.parentEventId ?? false, requestedAmount: detail.requestedAmount ?? 0,
            preventedDamage: detail.preventedDamage ?? 0, actualHpLost: detail.actualHpLost ?? 0,
            actualHpGained: detail.actualHpGained ?? 0, calculatedDamage: detail.calculatedDamage ?? 0,
            hitChance: detail.hitChance ?? false, accuracyChecked: detail.accuracyChecked ?? false,
            attackConnected: detail.attackConnected ?? false, hitResult: detail.hitResult ?? false,
            criticalHit: detail.criticalHit ?? false,
            logicalTick: detail.tick ?? service.processingTick?.tick ?? service.clock.tick, cause: detail.cause ?? false,
        } });
        const result = runtime.run(program, eventName, { owner, scopes: { event }, mapId: this.#map?.id,
            contextualReferences: this.#snapshotContextualReferences(runtime, {
                entity: detail.owner, actor: detail.actor, target: detail.target,
            }).references,
            executionBudget: this.#map?._movementBudget, helperContext: {
            map: {
                memberStatus: (operation, reference, id) => {
                    const member = members.get(reference); if (! service.record(member)) return false;
                    if (["apply", "remove"].includes(operation)) return service[operation](member, id, detail.owner);
                    const status = service.get(member, id); return operation === "has" ? Boolean(status) : status?.[operation] ?? false;
                },
                memberBaseStat: (reference, stat) => members.get(reference)?.stats.core[stat] ?? false,
                memberEffectiveStat: (reference, stat) => members.get(reference)?.getEffectiveCoreStat(stat) ?? false,
                memberBaseTrait: (reference, trait) => members.get(reference)?.traits?.[trait] ?? false,
                memberEffectiveTrait: (reference, trait) => members.get(reference)?.getEffectiveTrait(trait) ?? false,
            },
            battle: { property: (reference, property) => {
                const m = members.get(reference); return m ? ({ hp: m.stats.core.hp, maxHp: m.getEffectiveCoreStat("maxHp"), alive: ! m.isDead(), name: m.name, id: m.statusOwnerKey, type: m.type })[property] ?? false : false;
            } },
            statusRequests: {
                adjustDamage: amount => { detail.adjustDamage?.(amount); return Boolean(detail.adjustDamage); },
                queue: (reference, amount, mode) => {
                    const target = members.get(reference);
                    if (! service.record(target) || ! Number.isSafeInteger(amount) || amount < 0 || amount > 1000000000) return false;
                    service.exchange.queue.push({ effect: true, owner: detail.owner, actor: eventName === "timeTick" ? detail.source : detail.owner, target, amount, mode, facts: detail, depth: service.exchange.depth + 1 }); return true;
                },
            },
        } });
        if (result.suspended) { result.cancel(); throw new Error("Status mechanics cannot suspend."); }
        const state = runtime.inspect(owner).variables;
        if (Object.keys(state).length > 64 || Object.values(state).some(v => ! ["number", "boolean", "string"].includes(typeof v) || typeof v === "number" && ! Number.isFinite(v) || typeof v === "string" && v.length > 4096)) throw new Error("Invalid bounded status script state.");
        instance.state = structuredClone(state);
    }

    randomFraction() { return this.#runtime.randomFraction(); }

    exportSaveState() {
        return {
            formatVersion: BAStardEventBridge.saveStateVersion,
            currentMapId: this.#map?.id ?? null,
            runtime: this.#runtime.exportState(),
        };
    }

    exportGameplayState() {
        if (this.sequences.active) throw new Error("Finish the active scripted sequence before saving.");
        this.#rememberEntities();
        for (const [key, member] of this.#partyInstances) {
            this.#partyStates.set(key, this.#memberState(member));
        }
        return {
            formatVersion: BAStardEventBridge.saveStateVersion,
            entityIdentityVersion: 1,
            currentMapId: this.#map?.id ?? null,
            visit: this.currentVisit,
            playerCapabilities: {...this.#playerCapabilities},
            nextVisitId: this.#nextVisitId,
            nextRuntimeEntityId: this.#nextRuntimeEntityId,
            scripts: this.exportSaveState(),
            ...(this.statusEffects && { gameplayClock: this.statusEffects.clock.snapshot() }),
            entities: [...this.#entityStates].map(([key, state]) => ({
                key,
                state: structuredClone(state),
            })),
            partyMembers: [...this.#partyStates].map(([key, state]) => ({
                key,
                state: structuredClone(state),
            })),
            inventories: [...this.#inventories].map(([key, inventory]) => ({
                key,
                signature: inventory.signature,
                contents: structuredClone(inventory.contents),
            })),
            movementGoals: [...this.#movementGoals].map(([key, goal]) => ({
                key,
                goal: structuredClone(goal),
            })),
            spriteOverrides: [...this.#spriteOverrides].map(
                ([key, spriteIds]) => ({ key, spriteIds: [...spriteIds] })
            ),
            runtimeEntities: [...this.#runtimeEntityStates.values()].map(
                record => structuredClone(record)
            ),
            presentation: this.overlays.exportPresentationState(),
        };
    }

    normalizeSavedEntityIdentities(source) {
        const bridge = source?.bridge ?? source;
        if (!bridge || typeof bridge !== "object") return source;
        if (bridge.entityIdentityVersion === 1) return source;
        if (bridge.entityIdentityVersion !== undefined) throw new TypeError("Unsupported saved entity identity data.");
        if (!Array.isArray(bridge.runtimeEntities) || !Array.isArray(bridge.scripts?.runtime?.scopes)) return source;
        const migrated = structuredClone(source), data = migrated.bridge ?? migrated, names = new Map();
        for (const record of data.runtimeEntities) {
            // Old gameplay saves used the placement namespace for spawned
            // resources. Only migrate keys that cannot name an authored actor.
            if (!this.#world.getMap(record.mapId)?.getEntityPlacement(record.id)) {
                names.set(this.#key("entity", record.mapId, record.id), this.#key("runtimeEntity", record.id));
            }
            for (const assignment of record.partyAssignments ?? []) {
                names.set(this.#key("member", record.mapId, record.id, assignment.id),
                    this.#key("runtimeMember", record.mapId, record.id, assignment.id));
            }
        }
        const metadata = new Set(["key", "referenceKey", "statusOwnerKey", "memberKey"]);
        const visit = (value, authoredValues = false) => {
            if (!value || typeof value !== "object") return;
            for (const [property, child] of Object.entries(value)) {
                if (!authoredValues && metadata.has(property) && names.has(child)) value[property] = names.get(child);
                else if (!authoredValues && property === "instanceId" && typeof child === "string") {
                    for (const [before, after] of names) if (child.startsWith(`${before}:status:`)) { value[property] = after + child.slice(before.length); break; }
                } else if (!authoredValues && property === "scriptOrigin" && child && !child.runtimeEntityId) {
                    if (data.runtimeEntities.some(record => record.id === child.entityId && record.mapId === child.mapId &&
                        record.partyAssignments?.some(assignment => assignment.id === child.assignmentId))) child.runtimeEntityId = child.entityId;
                }
                visit(child, property === "variables" || property === "state" && typeof value.statusId === "string");
            }
        };
        visit(migrated);
        const states = new Map(data.entities.map(record => [record.key, record.state]));
        for (const record of data.runtimeEntities) states.set(this.#key("runtimeEntity", record.id), record.state);
        for (const scope of data.scripts.runtime.scopes) {
            if (scope.kind !== "entity" || scope.active !== undefined) continue;
            const actor = states.get(scope.key), player = scope.key === this.#key("player");
            scope.retired = !player && Boolean(actor && (!actor.isActive || !actor.isAlive));
            scope.active = !scope.retired && (player || scope.mapId === data.currentMapId);
        }
        data.entityIdentityVersion = 1;
        return migrated;
    }

    validateGameplayState(
        state,
        currentMapId = this.#map?.id ?? null
    ) {
        state = this.normalizeSavedEntityIdentities(state);
        if (typeof state?.playerCapabilities?.canOpenInventory !== "boolean") throw new TypeError("Invalid saved player inventory access.");
        this.#world.normalizePlayerCapabilities(state.playerCapabilities);
        if (this.statusEffects) {
            if (state?.gameplayClock) {
                GameplayClock.validate(state.gameplayClock);
                if (state.gameplayClock.currentUnit !== null) throw new TypeError("Unresolved logical rounds cannot be restored.");
            }
            else if ((state?.partyMembers ?? []).some(r => r.state?.statusEffects?.length)) throw new TypeError("Status snapshots require their gameplay clock.");
        }
        const arraysAreValid = [
            "entities", "partyMembers", "inventories", "movementGoals",
            "spriteOverrides",
        ].every(name => Array.isArray(state?.[name]));
        const valid = state && typeof state === "object" &&
            ! Array.isArray(state) &&
            state.formatVersion === BAStardEventBridge.saveStateVersion &&
            state.currentMapId === currentMapId && arraysAreValid &&
            state.scripts && typeof state.scripts === "object" &&
            ! Array.isArray(state.scripts) &&
            state.scripts.formatVersion ===
                BAStardEventBridge.saveStateVersion &&
            state.scripts.currentMapId === currentMapId;
        if (! valid) {
            throw new TypeError("Unsupported gameplay bridge save state.");
        }
        const visitNumber = /^visit_([1-9][0-9]*)$/.exec(state.visit?.id ?? "");
        if (!visitNumber || state.visit.mapId !== currentMapId ||
            !Number.isSafeInteger(state.nextVisitId) || state.nextVisitId <= Number(visitNumber[1]) ||
            !Number.isSafeInteger(state.nextRuntimeEntityId) || state.nextRuntimeEntityId < 1 ||
            (state.runtimeEntities?.length ?? 0) > BAStardEventBridge.maximumRuntimeRecords) {
            throw new TypeError("Invalid saved map visit or spawn identity bounds.");
        }
        const validateRecords = (records, valueIsValid) => {
            const keys = new Set();
            const recordsAreValid = records.every(record => {
                const keyIsValid = typeof record?.key === "string" &&
                    record.key.length > 0 && ! keys.has(record.key);
                if (keyIsValid) {
                    keys.add(record.key);
                }
                return keyIsValid && valueIsValid(record);
            });
            if (! recordsAreValid) {
                throw new TypeError("Invalid gameplay bridge records.");
            }
        };
        const stateIsRecord = record => {
            const isRecord = record.state &&
                typeof record.state === "object" &&
                ! Array.isArray(record.state);
            if (isRecord) {
                MapEntityBuilder.normalizeEnvironmentDynamics(
                    record.state.environmentDynamics ?? []
                );
                if (record.state.knowledge !== undefined) GameMap.Knowledge.restore(record.state.knowledge);
                if (record.state.movementAllowanceOverride !== undefined &&
                    (!Number.isSafeInteger(record.state.movementAllowanceOverride) || record.state.movementAllowanceOverride < 0)) throw new TypeError("Invalid saved movement allowance override.");
            }
            return isRecord;
        };
        validateRecords(state.entities, record => {
            if (!stateIsRecord(record)) return false;
            if (record.state.knowledge !== undefined) {
                let parts;
                try { parts = JSON.parse(record.key); } catch { throw new TypeError("Invalid knowledge owner key."); }
                const map = Array.isArray(parts) && parts[0] === "entity" ? this.#world.getMap(parts[1]) : null;
                if (!map) throw new TypeError("Saved knowledge owner map is missing.");
                GameMap.Knowledge.restore(record.state.knowledge, map);
            }
            return true;
        });
        validateRecords(state.partyMembers, record => {
            if (! stateIsRecord(record)) return false;
            this.#world.normalizeLearnedMoves(record.state.learnedMoves === undefined ? [] : record.state.learnedMoves, true);
            this.statusEffects?.validateMemberSnapshot(record.state, state.gameplayClock ?? { tick: 0, sequence: 0, unitSequence: 0, currentUnit: null });
            return true;
        });
        validateRecords(state.inventories, record =>
            typeof record.signature === "string" &&
            record.contents && typeof record.contents === "object" &&
            ! Array.isArray(record.contents)
        );
        validateRecords(state.movementGoals, record =>
            record.goal && typeof record.goal === "object" &&
            ! Array.isArray(record.goal)
        );
        validateRecords(state.spriteOverrides, record =>
            Array.isArray(record.spriteIds) &&
            record.spriteIds.every(id => typeof id === "string")
        );
        const runtimeIds = new Set();
        const runtimeEntities = state.runtimeEntities ?? [];
        const runtimeEntitiesAreValid = Array.isArray(runtimeEntities) &&
            runtimeEntities.every(record => {
            const assignmentIds = new Set();
            const assignmentsAreValid = record?.partyAssignments === undefined ||
                Array.isArray(record.partyAssignments) &&
                record.partyAssignments.every(assignment => {
                    const validAssignment =
                        typeof assignment?.id === "string" && assignment.id &&
                        ! assignmentIds.has(assignment.id) &&
                        typeof assignment.definitionId === "string" &&
                        assignment.definitionId &&
                        assignment.overrides &&
                        typeof assignment.overrides === "object" &&
                        ! Array.isArray(assignment.overrides) &&
                        assignment.scripts &&
                        typeof assignment.scripts === "object" &&
                        ! Array.isArray(assignment.scripts);
                    if (validAssignment && Object.hasOwn(assignment.overrides, "learnedMoves")) {
                        this.#world.normalizeLearnedMoves(assignment.overrides.learnedMoves);
                    }
                    assignmentIds.add(assignment?.id);
                    return Boolean(validAssignment);
                });
            const valid = typeof record?.id === "string" && record.id &&
                ! runtimeIds.has(record.id) &&
                typeof record.mapId === "string" && record.mapId &&
                typeof record.definitionId === "string" &&
                record.definitionId && assignmentsAreValid &&
                (record.partyVariantId === undefined ||
                    record.partyVariantId === null ||
                    typeof record.partyVariantId === "string") &&
                stateIsRecord(record) &&
                Number.isInteger(record.state.x) &&
                Number.isInteger(record.state.y) &&
                typeof record.state.isActive === "boolean" && typeof record.state.isAlive === "boolean" &&
                Number.isInteger(record.state.direction) &&
                record.state.direction >= 0 && record.state.direction <= 3;
            if (valid && record.state.knowledge !== undefined) {
                const map = this.#world.getMap(record.mapId);
                if (!map) throw new TypeError("Saved knowledge owner map is missing.");
                GameMap.Knowledge.restore(record.state.knowledge, map);
            }
            runtimeIds.add(record?.id);
            return Boolean(valid);
        });
        if (!runtimeEntitiesAreValid) throw new TypeError("Invalid runtime entity records.");
        const byId = new Map(runtimeEntities.map(record => [record.id, record]));
        const scopes = new Map((state.scripts.runtime?.scopes ?? []).map(scope => [scope.key, scope]));
        if (state.scripts.runtime?.playerKey !== undefined && state.scripts.runtime.playerKey !== this.#key("player")) {
            throw new TypeError("Invalid saved universal player identity.");
        }
        const playerScope = scopes.get(this.#key("player"));
        if (!playerScope || playerScope.kind !== "entity" || playerScope.active === false || playerScope.retired ||
            playerScope.entityId && playerScope.entityId !== "player") throw new TypeError("Invalid saved universal player scope.");
        const savedActors = new Map(state.entities.map(record => [record.key, record.state]));
        for (const scope of scopes.values()) {
            if (scope.kind !== "entity" || scope.key === this.#key("player")) continue;
            let owner;
            try { owner = JSON.parse(scope.key); } catch { throw new TypeError("Invalid saved entity identity."); }
            if (!Array.isArray(owner) || !["entity", "runtimeEntity"].includes(owner[0]) || scope.entityId === "player" ||
                scope.active === true && scope.mapId !== currentMapId) throw new TypeError("Invalid saved entity script ID or map scope.");
            if (owner[0] === "entity") {
                const placement = this.#world.getMap(owner[1])?.getEntityPlacement(owner[2]);
                const expectedId = /^[A-Za-z_][A-Za-z0-9_-]*$/.test(owner[2]) ? owner[2] : null;
                if (placement && (scope.mapId !== owner[1] || scope.entityId !== expectedId)) throw new TypeError("Saved authored script ID differs from its placement.");
                const actor = savedActors.get(scope.key);
                if (actor && (scope.retired && actor.isActive && actor.isAlive ||
                    scope.active === true && (!actor.isActive || !actor.isAlive))) throw new TypeError("Saved authored entity lifetime is inconsistent.");
            }
        }
        for (const record of runtimeEntities) {
            const sequence = /^runtime_([1-9][0-9]*)$/.exec(record.id);
            const originVisit = Number(record.visitId?.slice(6));
            if (!Number.isSafeInteger(originVisit) || originVisit < 1 || originVisit >= state.nextVisitId || !sequence || Number(sequence[1]) >= state.nextRuntimeEntityId || !/^visit_[1-9][0-9]*$/.test(record.visitId) || !["visit", "session"].includes(record.lifetime) ||
                record.lifetime === "visit" && (record.visitId !== state.visit.id || record.mapId !== currentMapId) || ![null, "defeated", "removedByScript", "despawnedOnVisitEnd"].includes(record.lifecycleReason) ||
                record.lifecycleReason && (record.state.isActive || record.state.isAlive)) throw new TypeError("Invalid saved spawned entity provenance.");
            const scope = scopes.get(this.#key("runtimeEntity", record.id));
            if (!scope || scope.kind !== "entity" || scope.mapId !== record.mapId ||
                scope.retired && record.state.isActive && record.state.isAlive ||
                scope.active === true && (!record.state.isActive || !record.state.isAlive)) {
                throw new TypeError("Saved spawned entity identity/lifetime is inconsistent.");
            }
            if (record.spawnedByKey !== null) {
                let owner;
                try {owner = JSON.parse(record.spawnedByKey);} catch {throw new TypeError("Invalid saved spawner reference.");}
                const scope = scopes.get(record.spawnedByKey);
                if (!Array.isArray(owner) || !["entity", "runtimeEntity"].includes(owner[0]) || scope?.kind !== "entity" ||
                    scope.mapId !== currentMapId || record.visitId !== state.visit.id || record.spawnedByKey === this.#key("runtimeEntity",record.id) ||
                    owner[0] === "runtimeEntity" && (!byId.has(owner[1]) ||
                        Number(owner[1].slice(8)) >= Number(sequence[1]))) throw new TypeError("Invalid saved spawner reference.");
            }
        }
        if (runtimeEntities.filter(record => record.state.isActive && record.state.isAlive).length > BAStardEventBridge.maximumLiveRuntimeEntities) throw new TypeError("Saved spawn budget exceeded.");
        for (const scope of scopes.values()) if (scope.kind === "visit") {
            let key;
            try {key = JSON.parse(scope.key);} catch {throw new TypeError("Invalid saved visit scope.");}
            if (!Array.isArray(key) || key.length !== 3 || key[0] !== "visit" || key[1] !== state.visit.id ||
                scopes.get(key[2])?.kind !== "entity" || scopes.get(key[2])?.mapId !== currentMapId || scope.mapId !== currentMapId) throw new TypeError("Invalid saved visit scope.");
        }
        if (! runtimeEntitiesAreValid) {
            throw new TypeError("Invalid runtime entity records.");
        }
        const presentation = state.presentation ?? { sprites: [] };
        if (! presentation || typeof presentation !== "object" ||
            ! Array.isArray(presentation.sprites) ||
            presentation.sprites.some(id => typeof id !== "string") ||
            new Set(presentation.sprites).size !== presentation.sprites.length) {
            throw new TypeError("Invalid presentation state.");
        }
        this.#runtime.validateState(state.scripts.runtime, {
            createMissing: true,
            retireMissingEntities: true,
        });
        return true;
    }

    restoreGameplayState(state) {
        state = this.normalizeSavedEntityIdentities(state);
        this.validateGameplayState(state);
        this.sequences.cancelAll();
        this.#runtime.cancelAll();
        this.#deferredEntityEvents = [];
        this.setPlayerInventoryAccess(state.playerCapabilities.canOpenInventory);
        if (this.#visit?.id !== state.visit.id) this.#destroyVisitScopes();
        this.#visit = structuredClone(state.visit);
        this.#nextVisitId = state.nextVisitId;
        const retainedIds = new Set((state.runtimeEntities ?? []).map(record => record.id));
        for (const record of [...this.#runtimeEntityStates.values()]) if (!retainedIds.has(record.id)) this.#forgetRuntimeRecord(record);
        if (this.statusEffects) {
            this.statusEffects.reset();
            if (state.gameplayClock) this.statusEffects.clock.restore(state.gameplayClock);
        }
        const entries = (records, property) => new Map(records.map(record => {
            return [record.key, structuredClone(record[property])];
        }));
        this.#entityStates = entries(state.entities, "state");
        this.#partyStates = entries(state.partyMembers, "state");
        this.#movementGoals = entries(state.movementGoals, "goal");
        this.#spriteOverrides = entries(
            state.spriteOverrides,
            "spriteIds"
        );
        const runtimeEntities = state.runtimeEntities ?? [];
        this.#runtimeEntityStates = new Map(runtimeEntities.map(record =>
            [record.id, structuredClone(record)]
        ));
        this.#nextRuntimeEntityId = Math.max(this.#nextRuntimeEntityId, state.nextRuntimeEntityId);
        // Restore aliases and lifetime flags as one transaction before any
        // scene actor reloads its scope (names may have been swapped since save).
        const result = this.restoreSaveState(state.scripts);
        this.#refreshRuntimeEntitiesForMap();
        this.overlays.restorePresentationState(
            state.presentation ?? { sprites: [] }
        );
        this.#inventories = new Map(state.inventories.map(record => {
            return [record.key, {
                signature: record.signature,
                contents: structuredClone(record.contents),
            }];
        }));
        this.#restorePlayerPartyScripts();
        for (const member of this.#player.party) this.#attachStatusMember(member);
        // Materialize saved off-map members once, without scene entities or AI.
        // Re-entry reuses these exact objects and their updated authoritative HP.
        if (this.statusEffects) for (const [key, memberState] of this.#partyStates) {
            if (! this.#partyInstances.has(key) && memberState.statusEffects?.length) {
                const definition = this.#world.getPartyMemberDefinition(memberState.type);
                if (! definition) throw new TypeError("Saved status owner definition is missing.");
                const member = PartyMemberDefinitionRepository.create(definition, this.#world);
                this.#partyInstances.set(key, member);
            }
        }
        for (const [key, member] of this.#partyInstances) {
            const memberState = this.#partyStates.get(key);
            if (memberState) {
                this.#applyMemberState(member, memberState);
            }
        }
        for (const entity of this.#entities) {
            const key = this.#entityKey(entity);
            const entityState = entity.runtimeEntityId ? this.#runtimeEntityStates.get(entity.runtimeEntityId)?.state : this.#entityStates.get(key);
            if (entityState) {
                this.#applyEntityState(entity, entityState, this.#map);
            }
            const inventory = this.#inventories.get(key);
            if (inventory) {
                entity.inventory.contents = inventory.contents;
            }
        }
        this.#map.clearDeactivatedEntities();
        for (const entity of this.#entities) if (entity.isActive && entity.isAlive) {
            const reference = this.#bindings.get(entity);
            if (reference && !this.#runtime.exists(reference)) this.#runtime.load(reference);
            this.#ensureVisitScope(entity);
        } else {
            const reference = this.#bindings.get(entity);
            if (this.#runtime.exists(reference)) this.#runtime.retireEntity(reference);
        }
        this.#onAppearanceChange();
        return result;
    }

    restoreSaveState(state) {
        const valid = state && typeof state === "object" &&
            ! Array.isArray(state) &&
            state.formatVersion === BAStardEventBridge.saveStateVersion &&
            state.currentMapId === (this.#map?.id ?? null);
        if (! valid) {
            throw new TypeError("Unsupported BAStard bridge save state.");
        }
        this.sequences.cancelAll();
        this.#runtime.cancelAll();
        return this.#runtime.importState(state.runtime, {
            createMissing: true,
            retireMissingEntities: true,
        });
    }

    #emit(level, message, code = "SCRIPT_OUTPUT") {
        this.#output({ ...this.#current, level, message, code });
    }

    #resolveMemberEntity(reference) {
        const entity = this.#resolveMember(reference)?.parent;
        return entity?.isActive && entity?.isAlive ? entity : null;
    }

    #resolveMember(reference) {
        if (! this.#runtime?.exists(reference)) {
            return null;
        }
        const record = this.#runtime.inspect(reference);
        if (record.kind !== "member") {
            return null;
        }
        const persistent = this.#partyInstances.get(record.key);
        if (persistent) {
            return persistent;
        }
        for (const entity of this.#bindings.keys()) {
            const member = entity.party?.find(candidate =>
                (candidate.scriptScopeKey ?? `runtime:${candidate.id}`) ===
                    record.key
            );
            if (member) {
                return member;
            }
        }
        return null;
    }

    #equipmentService(resolveMember = reference =>
        this.#resolveMember(reference)) {
        const equipped = (reference, category, slot = false) => {
            const member = resolveMember(reference);
            if (! member?.equipped) {
                return false;
            }
            if (category === "weapons") {
                return member.equipped.weapon || false;
            }
            if (category === "armor") {
                return member.equipped.armor || false;
            }
            if (category === "rings" && ["left", "right"].includes(slot)) {
                return member.equipped.ring?.[slot] || false;
            }
            return false;
        };
        return Object.freeze({
            equipped,
            has: (reference, id, category, slot = false) => {
                if (category !== "rings" || slot) {
                    return equipped(reference, category, slot) === id;
                }
                return ["left", "right"].some(hand =>
                    equipped(reference, category, hand) === id
                );
            },
        });
    }

    #eventActor(actor) {
        const live = entity => entity?.isActive !== false && entity?.isAlive !== false &&
            this.#runtime.exists(this.#bindings.get(entity));
        if (this.#bindings.has(actor)) return live(actor) ? actor : null;
        const parent = actor?.parent;
        return parent?.party?.includes(actor) && this.#bindings.has(parent) && live(parent)
            ? parent : null;
    }

    // Isolated mechanics/planning runtimes cannot borrow handles from the live
    // runtime. Give them typed, read-only entity snapshots with shared identity
    // when several participants belong to the same party.
    #snapshotContextualReferences(runtime, participants, objects = null) {
        const handles = new Map();
        const snapshot = participant => {
            const entity = this.#eventActor(participant);
            if (!entity) return false;
            if (!handles.has(entity)) {
                const reference = runtime.createScope(`contextEntity:${handles.size}`, {
                    kind: "entity", mapId: this.#map?.id,
                    entityId: entity === this.#player ? "player" : this.#runtime.entityScriptId(this.#bindings.get(entity)) || null,
                    properties: this.#facts(entity, entity.name),
                });
                handles.set(entity, reference);
                objects?.set(reference, entity);
            }
            return handles.get(entity);
        };
        snapshot(this.#player);
        return { referenceEntity: snapshot, references: Object.fromEntries(Object.entries(participants).map(([name, participant]) => {
            return [name, snapshot(participant)];
        })) };
    }

    #mapHelpers(gameMap = this.#map, readOnly = false,
        localMemberResolver = null, localMemberReference = null,
        invocationActor = null, allowStatusMutation = false, invocationOwner = null,
        localEntityResolver = null, localEntityReference = null, allowsMutation = () => true, recordMutation = () => {}) {
        const invocationVisitId = this.#visit?.id;
        const actor = () => this.#eventActor(invocationActor);
        const pending = new Map();
        let batching = false;
        const coordinate = (x, y) => gameMap?.inBounds?.(x, y);
        const editAt = (x, y) => {
            const key = `${x},${y}`;
            if (! pending.has(key)) {
                pending.set(key, { x, y });
            }
            return pending.get(key);
        };
        const mutationService = ! readOnly &&
            typeof MapCellMutationService !== "undefined"
            ? new MapCellMutationService({
                textureExists: id => Boolean(
                    this.#world?.getTextureDefinition?.(id)),
            }) : null;
        const changed = successful => {
            if (successful) {
                this.#onAppearanceChange();
            }
            return successful;
        };
        const entityEnvironmentChanged = successful => {
            if (successful) {
                gameMap?.invalidatePerception?.();
            }
            return changed(successful);
        };
        const resolveEntity = reference => localEntityResolver?.(reference) ?? [...this.#bindings].find(
            ([candidate, bound]) => bound === reference &&
                candidate.isActive !== false && candidate.isAlive !== false
        )?.[0];
        const referenceEntity = entity => localEntityReference ? localEntityReference(entity) : this.#bindings.get(entity) ?? false;
        const resolveMember = reference => {
            const member = localMemberResolver?.(reference) ??
                this.#resolveMember(reference);
            const parent = member?.parent;
            return parent?.isActive !== false && parent?.isAlive !== false &&
                parent?.party?.includes(member) && this.#bindings.has(parent)
                ? member : null;
        };
        const referenceMember = member => localMemberReference?.(member) ??
            this.#battle.reference(member);
        const perceptionOptions = () => ({
            thresholds: this.#world?.sensory?.sight,
            timeMs: globalThis.performance?.now?.() ?? Date.now(),
        });
        const observeEntity = (observerReference, targetReference) => {
            const observer = resolveEntity(observerReference);
            const target = resolveEntity(targetReference);
            return observer && target
                ? gameMap.observeEntity(
                    observer, target, perceptionOptions()
                )
                : null;
        };
        const observeCell = (observerReference, x, y) => {
            const observer = resolveEntity(observerReference);
            return observer && coordinate(x, y)
                ? gameMap.observeCell(observer, x, y, perceptionOptions())
                : null;
        };
        const spatialProblems = new Set();
        const missingSpatial = (code, message, context = {}, level = "warn") => {
            const key = `${code}:${message}`;
            if (spatialProblems.has(key) || spatialProblems.size >= 32) return false;
            spatialProblems.add(key);
            this.#output({...this.#current, ...context.origin, source: context.source,
                level, code, message});
            return false;
        };
        const helpers = {
            entityScriptId: (reference, context) => {
                const entity = resolveEntity(reference);
                return entity && !entity.pendingScriptRemoval ? this.#runtime.entityScriptId(this.#bindings.get(entity)) : false;
            },
            setEntityScriptId: (reference, id, context) => {
                const entity = resolveEntity(reference);
                if (readOnly || gameMap !== this.#map || invocationVisitId !== this.#visit?.id || !entity ||
                    entity.gameMap !== gameMap || !gameMap.entities.includes(entity) || !entity.runtimeEntityId ||
                    entity.pendingScriptRemoval || !this.#runtime.setEntityScriptId(this.#bindings.get(entity), id)) {
                    return missingSpatial("ENTITY_SCRIPT_ID", "Script ID assignment failed: use a live spawned entity and an unused identifier (or false to clear it). The player and authored placement IDs cannot be renamed here.", context);
                }
                return true;
            },
            width: gameMap?.width,
            playerCanOpenInventory: () => this.#playerCapabilities.canOpenInventory,
            setPlayerInventoryAccess: allowed => !readOnly && this.setPlayerInventoryAccess(allowed),
            spawnEntityAtWaypoint: (definitionId, waypointId, direction, variantId, scriptId, commandContext) => {
                const point = gameMap?.getWaypoint(waypointId);
                if (!point) {
                    return missingSpatial("SPAWN_WAYPOINT", `Unknown spawn waypoint '${waypointId}'.`, commandContext);
                }
                return helpers.spawnEntity(definitionId, variantId, point.x, point.y, direction, scriptId, commandContext);
            },
            waypointLocation: (id, commandContext) => {
                const point = gameMap?.getWaypoint(id);
                return point ? `${point.x},${point.y}` : missingSpatial("WAYPOINT_REFERENCE", `Unknown waypoint '${id}'.`, commandContext);
            },
            routeWaypoint: (id, index, commandContext) => {
                const route = gameMap?.getRoute(id);
                if (!route) return missingSpatial("ROUTE_REFERENCE", `Unknown route '${id}'.`, commandContext);
                const waypointId = route.waypointIds[index];
                if (waypointId === undefined) return false;
                const point = gameMap.getWaypoint(waypointId);
                return point ? `${point.x},${point.y}` : missingSpatial("WAYPOINT_REFERENCE", `Route '${id}' references missing waypoint '${waypointId}'.`, commandContext);
            },
            routeLength: (id, commandContext) => gameMap?.getRoute(id)?.waypointIds.length ??
                missingSpatial("ROUTE_REFERENCE", `Unknown route '${id}'.`, commandContext),
            spatialBinding: (reference, binding) => resolveEntity(reference)?.scriptOwner?.properties?.[binding] ?? false,
            entityAtWaypoint: (reference, id) => {
                const entity = resolveEntity(reference), point = gameMap?.getWaypoint(id);
                return Boolean(entity && point && entity.x === point.x && entity.y === point.y);
            },
            height: gameMap?.height,
            isWall: (x, y) => coordinate(x, y) &&
                gameMap.getCell(x, y).isWall === true,
            isExplored: (x, y) => coordinate(x, y) &&
                gameMap.isExplored(x, y),
            isOccupied: (x, y) => coordinate(x, y) &&
                gameMap.getEntitiesAt(x, y).some(entity =>
                    entity.isActive !== false && entity.isAlive !== false),
            taggedWith: (reference, tag, context) => {
                const entity = resolveEntity(reference);
                if (!entity || entity.gameMap !== gameMap || !gameMap.entities.includes(entity) ||
                    entity.pendingScriptRemoval || !this.#runtime.exists(this.#bindings.get(entity))) {
                    return missingSpatial("ENTITY_TAG_SUBJECT", "Tag predicates require a live entity; this context may have no entity or actor.", context, "error");
                }
                return Boolean(entity.tags?.includes(tag));
            },
            selectTaggedEntity: (tag, rank, direct, absolute, visible, context) => {
                if (gameMap !== this.#map || invocationVisitId !== this.#visit?.id) {
                    return missingSpatial("ENTITY_LOOKUP_CONTEXT", "Entity lookup belongs to a retired map visit.", context);
                }
                const observer = rank ? resolveEntity(context.contextualReferences.entity) : null;
                if (rank && (!observer || observer.pendingScriptRemoval)) {
                    return missingSpatial("ENTITY_LOOKUP_OBSERVER", "Ranked entity lookup requires a current live Map Entity; World/Map contexts have no implicit player origin.", context);
                }
                const limit = BAStardEventBridge.maximumEntityLookupCandidates;
                const snapshot = gameMap.snapshotEntitiesForLookup(limit);
                if (this.#bindings.size > limit || !snapshot) {
                    return missingSpatial("ENTITY_LOOKUP_BUDGET", `Entity lookup exceeds the ${limit}-entity scan budget.`, context);
                }
                const present = new Set(snapshot);
                if (rank && !present.has(observer)) {
                    return missingSpatial("ENTITY_LOOKUP_OBSERVER", "Ranked entity lookup requires an observer on the active map.", context);
                }
                const candidates = [], ordinals = new Map();
                const options = perceptionOptions();
                const charge = count => context.consumeOperations(count);
                charge(snapshot.length);
                for (const [candidate, reference] of this.#bindings) {
                    charge(1);
                    if (!present.has(candidate) || candidate.gameMap !== gameMap || !this.#runtime.exists(reference) || candidate.isActive === false || candidate.isAlive === false ||
                        candidate.pendingScriptRemoval || !coordinate(candidate.x, candidate.y) || !candidate.tags?.includes(tag)) continue;
                    if (rank && !absolute && (!observer.knowledge ||
                        observer.knowledge.cells[candidate.y * observer.knowledge.width + candidate.x] === 0)) continue;
                    if (rank && visible) {
                        charge(1 + Math.max(Math.abs(observer.x - candidate.x), Math.abs(observer.y - candidate.y)));
                        if (!gameMap.observeEntity(observer, candidate, options).visible) continue;
                    }
                    candidates.push(candidate);
                    ordinals.set(candidate, this.#runtime.entityCreationOrder(reference));
                }
                let distances;
                if (rank && !direct && candidates.length) {
                    const field = gameMap.findEntityTravelDistances(observer, candidates, {
                        absolute, perceptionOptions: options, charge,
                        maximumVisitedCells: BAStardEventBridge.maximumEntityLookupCells, maximumEntities: limit,
                    });
                    if (field.exhausted) return missingSpatial("ENTITY_LOOKUP_BUDGET", "Entity lookup exceeded its bounded distance-field budget; no partial result was selected.", context);
                    distances = field.distances;
                }
                let selected = null, best = rank === "farthest" ? -Infinity : Infinity;
                for (const candidate of candidates) {
                    charge(1);
                    const distance = !rank ? 0 : direct
                        ? (observer.x - candidate.x) ** 2 + (observer.y - candidate.y) ** 2 : distances?.get(candidate);
                    if (distance === undefined) continue;
                    if (!selected || (rank === "farthest" ? distance > best : distance < best) ||
                        distance === best && ordinals.get(candidate) < ordinals.get(selected)) {
                        selected = candidate; best = distance;
                    }
                }
                return selected ? referenceEntity(selected) : false;
            },
            entityAt: (x, y) => {
                if (! coordinate(x, y)) {
                    return false;
                }
                const entity = gameMap.getEntitiesAt(x, y).find(candidate =>
                    candidate.isActive !== false && candidate.isAlive !== false);
                return this.#bindings.get(entity) ?? false;
            },
            entityHasTrait: (reference, trait) => {
                const entity = resolveEntity(reference);
                return Boolean(entity && typeof trait === "string" &&
                    entity.leader?.getEffectiveTrait?.(trait));
            },
            partyMemberCount: reference =>
                resolveEntity(reference)?.party?.length ?? 0,
            partyMemberAt: (reference, index) => {
                const member = resolveEntity(reference)?.party?.[index];
                return member ? referenceMember(member) : false;
            },
            memberMoveCount: reference => resolveMember(reference)?.learnedMoves?.length ?? 0,
            memberMoveAt: (reference, index) => resolveMember(reference)?.learnedMoves?.[index]?.moveId ?? false,
            memberStatus: (operation, reference, id) => {
                const member = localMemberResolver?.(reference) ?? this.#resolveMember(reference);
                if (! member || ! this.statusEffects?.record(member)) return false;
                if (operation === "apply" || operation === "remove") {
                    if (readOnly && ! allowStatusMutation || !allowsMutation(member)) return false;
                    const result = this.statusEffects[operation](member, id, invocationActor?.parent ? invocationActor : actor()?.leader);
                    if (result) recordMutation(member);
                    return result;
                }
                const status = this.statusEffects.get(member, id);
                if (operation === "has") return Boolean(status);
                return status ? status[operation] ?? false : false;
            },
            memberMove: (operation, reference, moveId, amount) => {
                const member = resolveMember(reference);
                if (! member) return false;
                const query = ["knowsMove", "getMovePowerPoints", "maximum"].includes(operation);
                if (readOnly && ! query) return false;
                if (operation === "maximum") return member.getMovePowerPoints?.(moveId, true) ?? false;
                const result = member[operation]?.(moveId, amount) ?? false;
                if (! query && result !== false && result !== 0) this.#onAppearanceChange();
                return result;
            },
            memberBaseStat: (reference, stat) => {
                const member = resolveMember(reference);
                const value = member?.isCoreStat?.(stat)
                    ? member.stats?.core?.[stat] : undefined;
                return Number.isFinite(value) ? value : false;
            },
            memberEffectiveStat: (reference, stat) => {
                const member = resolveMember(reference);
                if (! member?.isCoreStat?.(stat)) {
                    return false;
                }
                const value = member.getEffectiveCoreStat(stat);
                return Number.isFinite(value) ? value : false;
            },
            memberProgressionStat: (reference, stat) => {
                const member = resolveMember(reference);
                const value = member?.isProgressionStat?.(stat) || stat === "totalExperience"
                    ? member?.stats?.progression?.[stat] : undefined;
                return Number.isFinite(value) ? value : false;
            },
            memberTrait: (reference, trait, effective) => {
                const member = resolveMember(reference);
                if (! member?.traits || ! Object.hasOwn(member.traits, trait)) return false;
                const value = effective ? member.getEffectiveTrait(trait) : member.traits[trait];
                return ["string", "boolean"].includes(typeof value) ||
                    typeof value === "number" && Number.isFinite(value) ? value : false;
            },
            partyEffectiveStat: (reference, stat) => {
                const entity = resolveEntity(reference);
                if (! entity || stat !== "endurance") return false;
                const value = (entity.party ?? []).filter(member => ! member.isDead())
                    .reduce((total, member) => total + member.getEffectiveCoreStat(stat), 0);
                return Number.isFinite(value) ? value : false;
            },
            adjustMemberCoreStat: (reference, stat, delta) => {
                if (readOnly) {
                    return false;
                }
                const member = resolveMember(reference);
                if (! member) {
                    return false;
                }
                const previous = member.stats?.core?.[stat];
                const adjusted = member.adjustBaseCoreStat?.(stat, delta) === true;
                if (adjusted && member.stats.core[stat] !== previous) {
                    this.#onAppearanceChange();
                }
                return adjusted;
            },
            healPartyMember: (reference, amount) => {
                if (readOnly) {
                    return 0;
                }
                const healed = resolveMember(reference)?.healCoreHp?.(amount) ?? 0;
                if (healed > 0) {
                    this.#onAppearanceChange();
                }
                return healed;
            },
            healPartyMemberFraction: (reference, fraction) => {
                if (readOnly || ! Number.isFinite(fraction) || fraction < 0 ||
                    fraction > 1) {
                    return 0;
                }
                const member = resolveMember(reference);
                if (! member) {
                    return 0;
                }
                const amount = Math.ceil(
                    member.getEffectiveCoreStat("maxHp") * fraction
                );
                if (! Number.isSafeInteger(amount) || amount < 0) {
                    return 0;
                }
                const healed = member.healCoreHp?.(amount) ?? 0;
                if (healed > 0) {
                    this.#onAppearanceChange();
                }
                return healed;
            },
            entityCanSee: (...args) =>
                observeEntity(...args)?.visible ?? false,
            entitySightVisibility: (...args) =>
                observeEntity(...args)?.visibility ?? false,
            entitySightClassification: (...args) =>
                observeEntity(...args)?.classification ?? false,
            entityCanSeeCell: (...args) =>
                observeCell(...args)?.visible ?? false,
            cellSightVisibility: (...args) =>
                observeCell(...args)?.visibility ?? false,
            cellSightClassification: (...args) =>
                observeCell(...args)?.classification ?? false,
            lightLevelAt: (x, y) => coordinate(x, y)
                ? gameMap.getLightLevelAt(
                    x, y, perceptionOptions().timeMs
                )
                : false,
            applyEntityLight: (reference, id, red, green, blue, intensity,
                radius, softness, pulseAmount, pulseSpeed,
                visibilityDistance) => {
                const entity = resolveEntity(reference);
                if (readOnly || ! entity?.applyEnvironmentDynamics) {
                    return false;
                }
                return entityEnvironmentChanged(
                    entity.applyEnvironmentDynamics(id, [{
                        light: { red, green, blue, intensity, radius, softness,
                            pulseAmount, pulseSpeed, visibilityDistance },
                    }])
                );
            },
            applyEntityFog: (reference, id, red, green, blue, density,
                radius, softness, pulseAmount, pulseSpeed,
                cappedToCeiling) => {
                const entity = resolveEntity(reference);
                if (readOnly || ! entity?.applyEnvironmentDynamics) {
                    return false;
                }
                return entityEnvironmentChanged(
                    entity.applyEnvironmentDynamics(id, [{
                        fog: { red, green, blue, density, radius, softness,
                            pulseAmount, pulseSpeed, cappedToCeiling },
                    }])
                );
            },
            removeEntityEnvironmentDynamics: (reference, id) => {
                const entity = resolveEntity(reference);
                if (readOnly || ! entity?.removeEnvironmentDynamics) {
                    return false;
                }
                return entityEnvironmentChanged(
                    entity.removeEnvironmentDynamics(id)
                );
            },
            entitySpawner: reference => {
                const child = resolveEntity(reference);
                const record = this.#runtimeEntityStates.get(child?.runtimeEntityId);
                const owner = record?.visitId === this.#visit?.id ? this.#records.get(record.spawnedByKey)?.object : null;
                return owner?.isActive && owner.isAlive && !owner.pendingScriptRemoval ? this.#bindings.get(owner) ?? false : false;
            },
            setEntityMovementAllowance: (reference, steps) => {
                const entity = resolveEntity(reference);
                if (readOnly || !entity || !Number.isSafeInteger(steps) || steps < 0) return false;
                entity.movementAllowanceOverride = steps;
                return true;
            },
            faceEntityToward: (reference, x, y) => {
                const entity = resolveEntity(reference);
                if (readOnly || !entity || !Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return false;
                entity.turnTowards({x, y});
                return true;
            },
            resetEntityMovementAllowance: reference => {
                const entity = resolveEntity(reference);
                if (readOnly || !entity) return false;
                delete entity.movementAllowanceOverride;
                return true;
            },
            spawnEntity: (definitionId, variantId, x, y, direction, scriptId = false, commandContext = {}) => {
                const definition = this.#world?.getEntityDefinition?.(
                    definitionId
                );
                if (readOnly || this.#endingVisit || invocationVisitId !== this.#visit?.id || gameMap !== this.#map ||
                    invocationOwner && (!invocationOwner.isActive || !invocationOwner.isAlive || invocationOwner.pendingScriptRemoval) ||
                    ! definition || ! coordinate(x, y) ||
                    gameMap.getCell(x, y).isWall ||
                    ! Number.isInteger(direction) || direction < 0 ||
                    direction > 3) {
                    return false;
                }
                if (scriptId !== false && !this.#runtime.isEntityScriptIdAvailable(gameMap.id, scriptId)) {
                    return missingSpatial("SPAWN_SCRIPT_ID", "Spawn failed: script ID must be an unused map-local identifier; player is reserved. No entity was created.", commandContext);
                }
                if ([...this.#runtimeEntityStates.values()].filter(record => record.state.isActive && record.state.isAlive).length >= BAStardEventBridge.maximumLiveRuntimeEntities ||
                    this.#nextRuntimeEntityId >= Number.MAX_SAFE_INTEGER) {
                    this.#emit("warn", "Live spawned-entity budget exceeded.", "SPAWN_BUDGET");
                    return false;
                }
                const id = `runtime_${this.#nextRuntimeEntityId++}`;
                const configurationId = definition.partyConfigurationId ?? null;
                const configuration = configurationId
                    ? this.#world.getPartyConfigurationDefinition(
                        configurationId
                    ) : null;
                let variant = configuration && variantId !== false
                    ? this.#world.resolvePartyConfigurationVariant(
                        configurationId, variantId
                    ) : null;
                if (configuration && variantId !== false && ! variant) {
                    this.#emit("warn",
                        `Unknown party variant '${variantId}' for entity ` +
                        `'${definitionId}'; using the default variant.`,
                        "SPAWN_PARTY_VARIANT");
                }
                variant ??= configuration
                    ? this.#world.resolvePartyConfigurationVariant(
                        configurationId
                    ) : null;
                const partyAssignments = (variant?.members ?? []).map(member => ({
                    id: `runtime:${id}:${variant.id}:${member.slotId}`,
                    definitionId: member.definitionId,
                    overrides: structuredClone(member.overrides),
                    scripts: ObjectScripts.fromData(member.scripts),
                    resolvedPartyOrigin: {
                        mapId: gameMap.id,
                        placementId: id,
                        runtimeEntityId: id,
                        configurationId,
                        variantId: variant.id,
                        slotId: member.slotId,
                    },
                }));
                const record = {
                    id, mapId: gameMap.id, definitionId,
                    visitId: this.#visit.id,
                    lifetime: definition.spawnLifetime ?? "session",
                    spawnedByKey: invocationOwner ? this.#entityKey(invocationOwner) : null,
                    lifecycleReason: null,
                    partyConfigurationId: configurationId,
                    partyVariantId: variant?.id ?? null,
                    startingInventory: structuredClone(
                        variant?.inventory ?? definition.inventory ?? {}
                    ),
                    partyAssignments,
                    state: {
                        x, y, direction, isActive: true, isAlive: true,
                        target: null, targetReason: null, targetEntityId: null,
                        alertLevel: 0, stunTurns: 0,
                        stepsTakenOnCurrentFloor: 0,
                        environmentDynamics: [],
                        spriteIds: [...(definition.spriteIds ??
                            (definition.spriteId ? [definition.spriteId] : []))],
                    },
                };
                this.#runtimeEntityStates.set(id, record);
                const reference = this.#createRuntimeEntity(record, true, scriptId === false ? null : scriptId);
                if (! reference) {
                    this.#runtimeEntityStates.delete(id);
                    for (const assignment of partyAssignments) {
                        const key = this.#key("runtimeMember", gameMap.id, id,
                            assignment.id);
                        this.statusEffects?.detach(this.#partyInstances.get(key));
                        this.#partyInstances.delete(key);
                        this.#partyStates.delete(key);
                    }
                    --this.#nextRuntimeEntityId;
                }
                return reference;
            },
            removeEntity: reference => {
                if (readOnly) {
                    return false;
                }
                const entity = [...this.#bindings].find(
                    ([candidate, bound]) => bound === reference &&
                        candidate.isActive !== false
                )?.[0];
                if (! entity || entity === this.#player) {
                    return false;
                }
                if (entity.pendingScriptRemoval) {
                    return true;
                }
                const owner = entity.scriptOwner ?? gameMap.getEntityPlacement(
                    entity.placementId
                );
                entity.pendingScriptRemoval = true;
                const finalize = () => {
                    for (const emitter of [...this.#spatialEmitters.values()]) {
                        if (emitter.owner === reference) {
                            this.#removeSpatialEmitter(emitter, true);
                        }
                    }
                    for (const member of entity.party ?? []) {
                        this.statusEffects?.detach(member); member.statusEffects = [];
                    }
                    entity.isAlive = false;
                    entity.isActive = false;
                    const state = this.#entityState(entity);
                    if (entity.runtimeEntityId) {
                        const record = this.#runtimeEntityStates.get(
                            entity.runtimeEntityId
                        );
                        if (record) {
                            record.state = state;
                        }
                    } else {
                        this.#entityStates.set(this.#key("entity", gameMap.id,
                            entity.placementId), state);
                    }
                    this.#finishEntity(entity, "removedByScript", actor());
                    gameMap.clearDeactivatedEntities();
                    this.#onAppearanceChange();
                };
                owner ? this.#queueEntityEvent(
                    owner, entity, "remove", actor(), finalize
                ) : finalize();
                return true;
            },
            trigger: (eventName, reference, x, y, spatial, context) => {
                const report = (code, message, level = "warn") => {
                    const key = `${code}:${message}`;
                    const reported = this.#activeInvocation?.cascade.reported;
                    if (reported?.has(key)) return false;
                    reported?.add(key);
                    this.#output({ ...context.origin, source: context.source, code, message, level });
                    return false;
                };
                if (readOnly || invocationVisitId !== this.#visit?.id || gameMap !== this.#map) {
                    return report("TRIGGER_CONTEXT", "Cannot trigger events in this read-only or retired context.");
                }
                if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(eventName) ||
                    BAStardEventBridge.engineOnlyEvents.includes(eventName)) {
                    return report("TRIGGER_EVENT", `Event '${eventName}' is invalid or engine-owned; trigger an authored custom event instead.`);
                }
                const recipients = spatial ? (Number.isSafeInteger(x) && Number.isSafeInteger(y) && coordinate(x, y)
                    ? gameMap.getEntitiesAt(x, y) : null) : [resolveEntity(reference)];
                const present = new Set(gameMap.entities);
                const liveRecipient = entity => entity && present.has(entity) && entity.gameMap === gameMap &&
                    entity.isActive !== false && entity.isAlive !== false && !entity.pendingScriptRemoval &&
                    this.#runtime.exists(this.#bindings.get(entity));
                if (!recipients || !spatial && !liveRecipient(recipients[0])) {
                    return report("TRIGGER_RECIPIENT", "Trigger needs a live map entity (or valid cell); this context may have no entity or actor.");
                }
                const sender = resolveEntity(context.contextualReferences.entity);
                for (const entity of recipients) {
                    if (!liveRecipient(entity)) continue;
                    const owner = entity.scriptOwner ?? gameMap.getEntityPlacement(entity.placementId);
                    const program = entity.scriptProgram;
                    if (!owner || !program?.handlers[eventName]?.instructions.length) {
                        report("TRIGGER_HANDLER_MISSING", `Entity '${entity.placementId ?? entity.name}' has no '${eventName}' handler.`, "debug");
                        continue;
                    }
                    this.#queueEntityEvent(owner, entity, eventName, sender);
                }
                return true;
            },
            damageEntityParty: (reference, damage) => {
                if (readOnly || ! Number.isSafeInteger(damage) || damage < 1) {
                    return false;
                }
                const entity = [...this.#bindings].find(
                    ([candidate, bound]) => bound === reference &&
                        candidate.isActive !== false && candidate.isAlive !== false
                )?.[0];
                if (! entity?.party?.length) {
                    return false;
                }
                const damaged = entity.damageParty(damage, invocationActor?.parent ? invocationActor : actor()?.leader);
                entity.checkForDeath();
                if (entity === this.#player && ! entity.isAlive) {
                    this.overlays.clearPersistent();
                    this.overlays.clearTransient();
                }
                this.#onAppearanceChange();
                return damaged;
            },
            damageEntityPartyFraction: (reference, fraction) => {
                if (readOnly || ! Number.isFinite(fraction) || fraction <= 0 ||
                    fraction > 1) {
                    return false;
                }
                const entity = [...this.#bindings].find(
                    ([candidate, bound]) => bound === reference &&
                        candidate.isActive !== false && candidate.isAlive !== false
                )?.[0];
                if (! entity?.party?.length) {
                    return false;
                }
                entity.damagePartyFractional(fraction, invocationActor?.parent ? invocationActor : actor()?.leader);
                entity.checkForDeath();
                if (entity === this.#player && ! entity.isAlive) {
                    this.overlays.clearPersistent();
                    this.overlays.clearTransient();
                }
                this.#onAppearanceChange();
                return true;
            },
            defeatEntity: reference => {
                if (readOnly) {
                    return false;
                }
                const entity = [...this.#bindings].find(
                    ([candidate, bound]) => bound === reference &&
                        candidate.isActive !== false && candidate.isAlive !== false
                )?.[0];
                if (! entity) {
                    return false;
                }
                const finalize = () => {
                    entity.damageParty?.(Infinity);
                    (entity._commitScriptDefeat ?? entity.die).call(entity);
                    const state = this.#entityState(entity);
                    if (entity.runtimeEntityId) {
                        this.#runtimeEntityStates.get(
                            entity.runtimeEntityId).state = state;
                    } else {
                        this.#entityStates.set(this.#key("entity", gameMap.id,
                            entity.placementId), state);
                    }
                    this.#onAppearanceChange();
                };
                return this.#dispatchDefeat(entity, actor(), finalize) ||
                    entity.pendingScriptRemoval === true;
            },
            setCellLighting: (x, y, red, green, blue) =>
                mutationService ? changed(mutationService.setLighting(
                    gameMap, x, y, red, green, blue
                )) : false,
            setCellFog: (x, y, density, red, green, blue) =>
                mutationService ? changed(mutationService.setFog(
                    gameMap, x, y, density, red, green, blue
                )) : false,
            setCellParticleDensity: (x, y, density) =>
                mutationService ? changed(mutationService.setParticleDensity(
                    gameMap, x, y, density)) : false,
            setCellParticleColor: (x, y, red, green, blue) =>
                mutationService ? changed(mutationService.setParticleColor(
                    gameMap, x, y, red, green, blue)) : false,
            setCellParticleOpacity: (x, y, opacity) =>
                mutationService ? changed(mutationService.setParticleOpacity(
                    gameMap, x, y, opacity)) : false,
            setCellParticleSize: (x, y, size) =>
                mutationService ? changed(mutationService.setParticleSize(
                    gameMap, x, y, size)) : false,
            setCellParticleVerticalSpeed: (x, y, speed) =>
                mutationService ? changed(
                    mutationService.setParticleVerticalSpeed(
                        gameMap, x, y, speed)) : false,
            setCellParticleVelocity: (x, y, velocityX, velocityY) =>
                mutationService ? changed(mutationService.setParticleVelocity(
                    gameMap, x, y, velocityX, velocityY)) : false,
            setCellParticleSway: (x, y, amplitude, frequency) =>
                mutationService ? changed(mutationService.setParticleSway(
                    gameMap, x, y, amplitude, frequency)) : false,
            clearCellParticles: (x, y) => mutationService
                ? changed(mutationService.clearParticles(gameMap, x, y))
                : false,
            beginTerrainBatch: () => {
                if (! mutationService) {
                    return false;
                }
                pending.clear();
                batching = true;
                return true;
            },
            setTerrain: (x, y, type) => {
                if (! batching || ! coordinate(x, y) ||
                    ! ["floor", "wall"].includes(type)) {
                    return false;
                }
                editAt(x, y).type = type;
                return true;
            },
            setSurface: (x, y, surface, face, textureId) => {
                if (! batching || ! coordinate(x, y) ||
                    ! ["floor", "ceiling", "wall"].includes(surface) ||
                    textureId !== false && typeof textureId !== "string") {
                    return false;
                }
                const edit = editAt(x, y);
                const normalizedTexture = textureId === false
                    ? null : textureId;
                if (surface === "floor" || surface === "ceiling") {
                    if (face !== false) {
                        return false;
                    }
                    edit[`${surface}TextureId`] = normalizedTexture;
                    return true;
                }
                if (! ["north", "east", "south", "west", "all"]
                    .includes(face)) {
                    return false;
                }
                edit.wallTextureIds ??= {};
                const faces = face === "all"
                    ? ["north", "east", "south", "west"] : [face];
                for (const wallFace of faces) {
                    edit.wallTextureIds[wallFace] = normalizedTexture;
                }
                return true;
            },
            setExplored: (x, y, explored) => {
                if (! batching || ! coordinate(x, y) ||
                    typeof explored !== "boolean") {
                    return false;
                }
                editAt(x, y).isExplored = explored;
                return true;
            },
            commitTerrainBatch: () => {
                if (! batching || ! mutationService || pending.size === 0) {
                    return false;
                }
                batching = false;
                const edits = [...pending.values()];
                pending.clear();
                return changed(mutationService.applyBatch(gameMap, edits));
            },
            revealCell: (x, y, radius) => {
                if (! mutationService || ! coordinate(x, y)) {
                    return false;
                }
                return changed(mutationService.reveal(gameMap,
                    [{ x, y, radius }]));
            },
            revealMap: () => mutationService
                ? changed(mutationService.reveal(gameMap)) : false,
        };
        return Object.freeze(helpers);
    }

    #reset() {
        this.sequences.cancelAll();
        this.#runtime?.cancelAll();
        this.statusEffects?.reset(true);
        this.#heldScopes.clear();
        this.#interactionEvents.clear();
        this.#partyInstances.clear();
        this.#inventories.clear();
        this.#entityStates.clear();
        this.#partyStates.clear();
        this.#records.clear();
        this.#movementGoals.clear();
        this.#spriteOverrides.clear();
        this.#runtimeEntityStates.clear();
        this.#nextRuntimeEntityId = 1;
        this.#visit = null;
        this.#nextVisitId = 1;
        this.#endingVisit = false;
        this.#deferredEntityEvents = [];
        this.#flushingEntityEvents = false;
        this.#runningScripts = 0;
        this.#questEventQueue = [];
        this.#questScriptOwners.clear();
        this.#sightObservers.clear();
        this.#hearingListeners.clear();
        this.#sensoryTracker?.clear();
        this.#lastSightRevision = -1;
        this.#lastSightSampleMs = -Infinity;
        this.#lastSightSignature = "";
        this.#runtime = new BAStard.Runtime({
            onPrint: (message, origin) => {
                updateBattleLog(message);
                this.#output({ ...origin, level: "info", message, code: "PRINT" });
            },
            onLog: (entry, origin) => this.#output({ ...origin, ...entry }),
        });
        this.#battle = new BAStardBattleAdapter(this.#output, null, this.#runtime);
        if (typeof BattleSystem !== "undefined") {
            BattleSystem.invalidateResponses();
        }
    }

    #key(kind, ...parts) {
        return JSON.stringify([kind, ...parts]);
    }

    #facts(object, name) {
        return {
            name: String(name ?? "Unnamed"),
            baseMovementAllowance: object?.baseMovementAllowance ?? 1,
            x: Number.isFinite(object?.x) ? object.x : false,
            y: Number.isFinite(object?.y) ? object.y : false,
            direction: Number.isFinite(object?.direction)
                ? object.direction : false,
        };
    }

    #memberState(member) {
        return {
            statusEffects: structuredClone(member.statusEffects ?? []),
            statusOwnerKey: member.statusOwnerKey ?? null,
            name: member.name,
            learnedMoves: member.getLearnedMoves?.() ?? [],
            type: member.type ?? null,
            stats: structuredClone(member.stats),
            traits: structuredClone(member.traits),
            equipped: structuredClone(member.equipped),
            persuadedBy: structuredClone(member.persuadedBy),
            visible: member.visible !== false,
            battleSpriteId: member.battleSpriteId ?? null,
            portrait: structuredClone(member.portrait),
            statPoints: member.statPoints ?? 0,
            voice: structuredClone(member.voice),
            talkSlots: structuredClone(member.talkSlots),
            releaseMessages: structuredClone(member.releaseMessages ?? []),
        };
    }

    #applyMemberState(member, state) {
        member.statusEffects = this.statusEffects?.validateInstances(state.statusEffects ?? []) ?? [];
        member.statusOwnerKey = state.statusOwnerKey ?? null;
        this.#attachStatusMember(member);
        member.learnedMoves = this.#world.normalizeLearnedMoves(state.learnedMoves === undefined ? [] : state.learnedMoves, true);
        member.resolveMoveDefinition = id => this.#world.getMoveDefinition(id);
        member.name = state.name;
        member.type = state.type;
        member.stats = structuredClone(state.stats);
        member.traits = structuredClone(state.traits);
        member.equipped = structuredClone(state.equipped);
        member.persuadedBy = structuredClone(state.persuadedBy);
        member.visible = state.visible !== false;
        member.battleSpriteId = state.battleSpriteId;
        member.portrait = structuredClone(state.portrait);
        member.statPoints = state.statPoints;
        member.voice = structuredClone(state.voice);
        member.talkSlots = structuredClone(state.talkSlots);
        if (state.releaseMessages !== undefined) {
            member.releaseMessages = structuredClone(state.releaseMessages);
        }
    }

    #partyAssignmentsFor(mapId, entityId, runtimeEntityId = null) {
        const gameMap = this.#world.getMap(mapId);
        // Explicit runtime provenance wins. The fallback reads older recruited
        // member origins only when no authored placement can be confused with it.
        const runtimeRecord = this.#runtimeEntityStates.get(runtimeEntityId ??
            (!gameMap?.getEntityPlacement(entityId) ? entityId : null));
        if (runtimeRecord?.mapId === mapId) {
            return runtimeRecord.partyAssignments ?? [];
        }
        const placement = gameMap?.getEntityPlacement(entityId);
        return placement
            ? this.#world.resolveEffectiveEntityParty(gameMap, placement)
            : [];
    }

    #buildEntityParty(entity, assignments, mapId, entityId) {
        let playerOwnedAssignments = 0;
        for (const assignment of assignments) {
            const memberDefinition = this.#world.getPartyMemberDefinition(
                assignment.definitionId
            );
            if (! memberDefinition) {
                continue;
            }
            const overrides = assignment.overrides ?? {};
            const partyKey = this.#key(entity.runtimeEntityId ? "runtimeMember" : "member", mapId, entityId,
                assignment.id);
            const stats = { ...PartyMemberDefinitionRepository.baseStats,
                ...memberDefinition.baseStats,
                ...(overrides.baseStats ?? {}) };
            let member = this.#partyInstances.get(partyKey);
            const isNewMember = ! member;
            if (! member) {
                member = PartyMemberDefinitionRepository.create({
                    ...memberDefinition,
                    baseStats: stats,
                    learnedMoves: overrides.learnedMoves === undefined ? memberDefinition.learnedMoves ?? [] : overrides.learnedMoves,
                }, this.#world);
                this.#partyInstances.set(partyKey, member);
            } else {
                const hp = Math.min(member.stats.core.hp, stats.maxHp);
                member.stats.core = { ...stats, hp };
                member.stats.progression.level = stats.level ?? 1;
            }
            member.resolveMoveDefinition = id => this.#world.getMoveDefinition(id);
            member.traits = { ...member.traits,
                ...memberDefinition.traits, ...(overrides.traits ?? {}) };
            member.type = assignment.definitionId;
            member.name = overrides.name ?? memberDefinition.name;
            member.battleSpriteId = overrides.battleSpriteId ??
                memberDefinition.battleSpriteId;
            member.portrait = { ...memberDefinition.portrait,
                ...(overrides.portrait ?? {}) };
            if (isNewMember && overrides.equipped) {
                const equipment = overrides.equipped;
                member.equipped = {
                    weapon: Object.hasOwn(equipment, "weapon")
                        ? equipment.weapon : member.equipped.weapon,
                    armor: Object.hasOwn(equipment, "armor")
                        ? equipment.armor : member.equipped.armor,
                    ring: {
                        left: Object.hasOwn(equipment.ring ?? {}, "left")
                            ? equipment.ring.left : member.equipped.ring.left,
                        right: Object.hasOwn(equipment.ring ?? {}, "right")
                            ? equipment.ring.right : member.equipped.ring.right,
                    },
                };
            }
            member.assignmentId = assignment.id;
            this.#bindMemberScripts(member, {
                mapId,
                entityId,
                ...(entity.runtimeEntityId && {runtimeEntityId: entity.runtimeEntityId}),
                assignmentId: assignment.id,
            });
            const savedMemberState = this.#partyStates.get(partyKey);
            if (savedMemberState) {
                this.#applyMemberState(member, savedMemberState);
            }
            const belongsToPlayer = member.parent === this.#player &&
                this.#player.party.includes(member);
            if (belongsToPlayer) {
                ++playerOwnedAssignments;
                continue;
            }
            entity.addPartyMember(member);
        }
        return assignments.length > 0 &&
            playerOwnedAssignments === assignments.length;
    }

    #bindMemberScripts(member, origin) {
        const validOrigin = origin && typeof origin === "object" &&
            typeof origin.mapId === "string" &&
            typeof origin.entityId === "string" &&
            typeof origin.assignmentId === "string";
        if (! validOrigin) {
            return false;
        }
        const assignment = this.#partyAssignmentsFor(
            origin.mapId, origin.entityId, origin.runtimeEntityId
        ).find(value => value.id === origin.assignmentId);
        const definition = assignment &&
            this.#world.getPartyMemberDefinition(assignment.definitionId);
        if (! assignment || ! definition) {
            return false;
        }
        const runtimeEntityId = origin.runtimeEntityId ?? assignment.resolvedPartyOrigin?.runtimeEntityId;
        const key = this.#key(
            runtimeEntityId ? "runtimeMember" : "member",
            origin.mapId,
            origin.entityId,
            origin.assignmentId
        );
        member.scriptOrigin = {
            mapId: origin.mapId,
            entityId: origin.entityId,
            ...(runtimeEntityId && {runtimeEntityId}),
            assignmentId: origin.assignmentId,
        };
        member.scriptScopeKey = key;
        member.scriptOwner = assignment;
        member.scriptDefaults = definition;
        this.#attachStatusMember(member);
        member.planBattle = battle => this.#battle.plan(
            member,
            battle,
            this.#world,
            null,
            {
                mapId: this.#map.id,
                scopes: this.#scopes,
                entityFor: participant => this.#bindings.get(participant?.parent) ?? false,
                entities: {
                    player: this.#bindings.get(this.#player),
                },
                helperContext: { inventory: this.inventory,
                    map: this.#mapHelpers(this.#map, true) },
            }
        );
        this.#partyInstances.set(key, member);
        return true;
    }

    #restorePlayerPartyScripts() {
        const claimedKeys = new Set();
        for (const member of this.#player.party ?? []) {
            if (this.#bindMemberScripts(member, member.scriptOrigin)) {
                claimedKeys.add(member.scriptScopeKey);
            }
        }
        if (! claimedKeys.size) {
            return;
        }
        const activeEntities = [];
        for (const entity of this.#entities) {
            entity.party = entity.party.filter(member =>
                ! claimedKeys.has(member.scriptScopeKey)
            );
            const effectiveParty = this.#partyAssignmentsFor(
                this.#map.id, entity.placementId, entity.runtimeEntityId
            );
            const sourceWasClaimed = effectiveParty.length > 0 &&
                effectiveParty.every(assignment => claimedKeys.has(
                    this.#key(
                        entity.runtimeEntityId ? "runtimeMember" : "member",
                        this.#map.id,
                        entity.placementId,
                        assignment.id
                    )
                ));
            if (! sourceWasClaimed) {
                activeEntities.push(entity);
                continue;
            }
            entity.isActive = false;
            entity.isAlive = false;
            const reference = this.#bindings.get(entity);
            if (reference) {
                this.#runtime.unload(reference);
                this.#bindings.delete(entity);
            }
        }
        this.#entities = activeEntities;
        this.#map.clearDeactivatedEntities();
    }

    #entityState(entity) {
        return {
            x: entity.x,
            y: entity.y,
            direction: entity.direction,
            ...(entity.knowledge && { knowledge: entity.knowledge.snapshot() }),
            ...(entity.movementAllowanceOverride !== undefined && {movementAllowanceOverride: entity.movementAllowanceOverride}),
            isActive: entity.isActive !== false,
            isAlive: entity.isAlive !== false,
            target: structuredClone(entity.target),
            targetReason: entity.targetReason ?? null,
            targetEntityId: entity.targetEntityId ?? null,
            alertLevel: entity.alertLevel ?? 0,
            stunTurns: entity.stunTurns ?? 0,
            stepsTakenOnCurrentFloor: entity.stepsTakenOnCurrentFloor ?? 0,
            environmentDynamics:
                MapEntityBuilder.normalizeEnvironmentDynamics(
                    entity.environmentDynamics ?? []
                ),
            spriteIds: [...(entity.spriteIds ?? [])],
        };
    }

    #applyEntityState(entity, state, gameMap) {
        const positionIsValid = Number.isInteger(state.x) &&
            Number.isInteger(state.y) && gameMap.inBounds(state.x, state.y) &&
            ! gameMap.getCell(state.x, state.y).isWall;
        if (! positionIsValid) {
            this.#emit(
                "warn",
                `Saved position for ${entity.placementId} is not walkable.`,
                "SAVE_POSITION"
            );
            return false;
        }
        if (state.knowledge !== undefined) entity.knowledge = GameMap.Knowledge.restore(state.knowledge, gameMap);
        if (state.movementAllowanceOverride === undefined) delete entity.movementAllowanceOverride;
        else entity.movementAllowanceOverride = state.movementAllowanceOverride;
        entity.x = state.x;
        entity.y = state.y;
        entity.direction = state.direction;
        entity.isActive = state.isActive !== false;
        entity.isAlive = state.isAlive !== false;
        entity.pendingScriptRemoval = false;
        this.#defeatedEntities.delete(entity);
        entity.target = structuredClone(state.target);
        entity.targetReason = state.targetReason;
        entity.targetEntityId = state.targetEntityId;
        entity.alertLevel = state.alertLevel;
        entity.stunTurns = state.stunTurns;
        entity.stepsTakenOnCurrentFloor = state.stepsTakenOnCurrentFloor;
        entity.environmentDynamics =
            MapEntityBuilder.normalizeEnvironmentDynamics(
                state.environmentDynamics ?? []
            );
        entity.spriteIds = [...(state.spriteIds ?? [])];
        return true;
    }

    #rememberEntities() {
        if (! this.#map) {
            return;
        }
        for (const [key, member] of this.#partyInstances) {
            this.#partyStates.set(key, this.#memberState(member));
        }
        for (const entity of this.#entities) {
            if (entity.runtimeEntityId) {
                const record = this.#runtimeEntityStates.get(
                    entity.runtimeEntityId
                );
                if (record) {
                    record.state = this.#entityState(entity);
                }
                continue;
            }
            const key = this.#entityKey(entity);
            this.#entityStates.set(key, this.#entityState(entity));
        }
    }

    #runtimeOwner(record, definition) {
        return {
            id: record.id,
            runtimeEntityId: record.id,
            runtimeDefinitionId: record.definitionId,
            definitionId: record.definitionId,
            properties: {},
            variables: structuredClone(definition.variables ?? {}),
            scripts: ObjectScripts.create(),
        };
    }

    #queueEntityEvent(owner, entity, eventName, actor, finalize = null,
        facts = {}) {
        this.#deferredEntityEvents.push({ owner, entity, eventName, actor,
            finalize, facts, visitId: this.#visit?.id, cause: this.#activeInvocation });
    }

    #dispatchEntityLifecycle(eventName) {
        // Authored placements precede runtime entities in stable creation
        // order. Snapshotting prevents removals or spawns from changing this
        // lifecycle pass.
        for (const entity of [...this.#entities]) {
            if (entity.isActive === false || entity.isAlive === false ||
                ! this.#bindings.has(entity)) {
                continue;
            }
            const owner = entity.scriptOwner ??
                this.#map.getEntityPlacement(entity.placementId);
            if (! owner) {
                continue;
            }
            const program = entity.scriptProgram;
            if (! program?.handlers[eventName]?.instructions.length) {
                continue;
            }
            const result = this.dispatch(
                owner, entity, eventName, this.#map, null
            );
            if (result?.suspended) {
                this.#emit("error",
                    `Entity ${eventName} unexpectedly suspended.`,
                    "ENTITY_LIFECYCLE_SUSPENDED");
                const reference = this.#bindings.get(entity);
                // Compilation rejects suspension. This is a backstop for a
                // stale or externally supplied compiled program.
                this.#runtime.unload(reference);
                this.#runtime.load(reference);
            }
        }
        this.#flushEntityEvents();
    }

    #dispatchDefeat(entity, actor, finalize) {
        if (! entity || entity.isActive === false || entity.isAlive === false ||
            ! this.#bindings.has(entity) ||
            this.#defeatedEntities.has(entity) ||
            entity.pendingScriptRemoval) {
            return false;
        }
        this.#defeatedEntities.add(entity);
        entity.pendingScriptRemoval = true;
        const owner = entity.scriptOwner ??
            this.#map.getEntityPlacement(entity.placementId);
        if (owner) {
            this.#queueEntityEvent(owner, entity, "defeat", actor, () => {
                try { finalize(); } finally { this.#finishEntity(entity, "defeated", actor); }
            });
            if (this.#runningScripts === 0) {
                this.#flushEntityEvents();
            }
        } else {
            finalize();
        }
        return true;
    }

    dispatchCombatDefeat(entity, actor = null) {
        if (entity === this.#player) {
            return false;
        }
        return this.#dispatchDefeat(entity, actor, () => {
            (entity._commitScriptDefeat ?? entity.die)?.call(entity);
            const state = this.#entityState(entity);
            if (entity.runtimeEntityId) {
                const record = this.#runtimeEntityStates.get(
                    entity.runtimeEntityId
                );
                if (record) {
                    record.state = state;
                }
            } else {
                this.#entityStates.set(this.#key(
                    "entity", this.#map.id, entity.placementId
                ), state);
            }
            this.#onAppearanceChange();
        });
    }

    #flushEntityEvents() {
        if (this.#flushingEntityEvents) {
            return;
        }
        this.#flushingEntityEvents = true;
        let processed = 0;
        try {
            while (this.#deferredEntityEvents.length) {
                if (++processed >
                    BAStardEventBridge.maximumDeferredEntityEventsPerFlush) {
                    const discarded = this.#deferredEntityEvents.splice(0);
                    discarded.forEach(request => request.finalize?.());
                    this.#emit("error", "Deferred entity-event cascade limit exceeded.",
                        "EVENT_CASCADE_LIMIT");
                    break;
                }
                const request = this.#deferredEntityEvents.shift();
                if (request.visitId !== this.#visit?.id) continue;
                if (request.entity.isActive !== false &&
                    request.entity.isAlive !== false) {
                    this.dispatch(request.owner, request.entity,
                        request.eventName, this.#map, request.actor,
                        request.facts, request.cause);
                }
                request.finalize?.();
            }
        } finally {
            this.#flushingEntityEvents = false;
            // Retain a bounded recent set of terminal records for inspection.
            for (const record of [...this.#runtimeEntityStates.values()]) {
                if (this.#runtimeEntityStates.size <= BAStardEventBridge.maximumRuntimeRecords) break;
                if (record.lifecycleReason || record.state.isActive === false) this.#forgetRuntimeRecord(record);
            }
        }
    }

    #runtimeProgram(owner) {
        const definition = this.#world.getEntityDefinition(
            owner.runtimeDefinitionId
        );
        return definition ? this.#world.getScriptProgram(definition) : {
            program: null,
            diagnostics: [{ code: "RUNTIME_DEFINITION",
                message: `Unknown runtime entity definition '${owner.runtimeDefinitionId}'.` }],
        };
    }

    #attachEntityScriptHandlers(owner, entity, program, definition) {
        const functional = eventName => Boolean(
            program?.handlers[eventName]?.instructions.length
        );
        this.#ensureVisitScope(entity);
        const die = entity.die.bind(entity);
        entity._commitScriptDefeat = die;
        entity.die = killer => this.#dispatchDefeat(entity, killer, () => die(killer));
        entity.baseMovementAllowance = owner.properties?.movementAllowance ??
            definition?.movementAllowance ?? 1;
        entity.movesPerTurn = entity.baseMovementAllowance;
        const moves = functional("movePlan");
        if (moves || owner.properties?.realtimeMovement || definition?.realtimeMovement || owner.properties?.startingKnowledge || definition?.startingKnowledge) {
            entity.knowledge ??= new GameMap.Knowledge(this.#map, entity,
                owner.properties?.startingKnowledge ?? definition?.startingKnowledge ?? {});
            entity.knowledge.observe({source: "contact", x: entity.x, y: entity.y, blocked: false});
        }
        Object.defineProperty(entity, "isAutonomous", { value: moves, configurable: true });
        entity.targetCheck = () => {};
        if (moves) entity.prepareScriptMovement = map => this.prepareMovement(owner, entity, map);
        entity.resolveMovementAllowance = map => {
            const temporary = this.sequences.movementAllowance(entity);
            if (temporary !== undefined) return temporary;
            if (entity.movementAllowanceOverride !== undefined) return entity.movementAllowanceOverride;
            if (! functional("movementAllowance")) return entity.baseMovementAllowance;
            const value = this.dispatch(owner, entity, "movementAllowance", map, entity)?.value;
            if (Number.isSafeInteger(value) && value >= 0) return value;
            this.#emit("warn", "movementAllowance must return a nonnegative safe integer.", "MOVE_ALLOWANCE");
            return 0;
        };
        const directHandlers = [
            ["touch", "onTouch"],
            ["enter", "onEnter"],
            ["beforeMove", "onBeforeMove"],
            ["afterMove", "onAfterMove"],
            ["movementBlocked", "onMovementBlocked"],
            ["destinationReached", "onDestinationReached"],
            ["pathUnavailable", "onPathUnavailable"],
            ["explode", "onExplode"],
        ];
        for (const [eventName, property] of directHandlers) {
            if (functional(eventName)) {
                entity[property] = (map, actor, facts) => this.dispatch(
                    owner, entity, eventName, map, actor, facts
                );
            }
        }
        if (functional("act")) {
            // GameMap deliberately calls this after turn-based movement. Act
            // remains author terminology; tick is only the engine hook.
            entity.tick = map => this.dispatch(
                owner, entity, "act", map, entity
            );
        }
        const sightEvents = ["sightEnter", "sightChange", "sightLeave"]
            .filter(functional);
        if (sightEvents.length || entity.knowledge) {
            this.#sightObservers.set(entity, {
                owner,
                events: new Set(sightEvents),
            });
        }
        if (functional("hear") || entity.knowledge) {
            this.#hearingListeners.set(entity, owner);
        }
        entity.scriptOwner = owner;
        // Keep the program with this incarnation. Preview source replacement
        // can detach the outgoing placement from World before mapUnload runs.
        entity.scriptProgram = program;

        if (typeof RuntimeEntityRealtimeAdapter !== "undefined") {
            RuntimeEntityRealtimeAdapter.attach(entity, {
                resolveInterval: () => owner.properties?.movementTiming ===
                    "turn" ? undefined : (owner.properties?.realtimeMovement ??
                    this.#world.getEntityDefinition(owner.runtimeDefinitionId ??
                        owner.definitionId ?? definition?.id)
                        ?.realtimeMovement)?.intervalMs,
            });
            this.#map.onEntityChange?.();
        }
    }

    #createRuntimeEntity(record, triggerEnter = false, scriptId = null) {
        if (! this.#map || record.mapId !== this.#map.id ||
            record.state.isActive === false || record.state.isAlive === false) {
            return false;
        }
        const definition = this.#world.getEntityDefinition(record.definitionId);
        const state = record.state;
        const validPosition = definition && this.#map.inBounds(state.x, state.y) &&
            ! this.#map.getCell(state.x, state.y).isWall;
        if (! validPosition) {
            return false;
        }
        const owner = this.#runtimeOwner(record, definition);
        const entity = MapEntityBuilder(record.definitionId);
        entity.runtimeEntityId = record.id;
        entity.placementId = record.id;
        entity.name = definition.name ?? record.definitionId;
        entity.party = [];
        entity.movesPerTurn = 0;
        entity.tags = [...(definition.tags ?? [])];
        entity.spriteIds = [...(definition.spriteIds ??
            (definition.spriteId ? [definition.spriteId] : []))];
        entity.getDisplayName = () => entity.name;
        entity.getDisplayCharacter = () => definition.mapCharacter ??
            entity.name.charAt(0) ?? "?";
        this.#applyEntityState(entity, state, this.#map);
        const partyJoinedPlayer = this.#buildEntityParty(
            entity,
            record.partyAssignments ?? [],
            record.mapId,
            record.id
        );
        if (partyJoinedPlayer || entity.party.length > 0 &&
            entity.party.every(member => member.isDead())) {
            record.state.isActive = false;
            record.state.isAlive = false;
            return false;
        }
        this.#initializeEntityInventory(
            entity,
            this.#key("runtimeEntity", record.id),
            record.startingInventory ?? definition.inventory ?? {}
        );
        this.#map.addEntity(entity, entity.x, entity.y, entity.direction);
        const key = this.#key("runtimeEntity", record.id);
        const reference = this.#scope(key, "entity", {
            ...entity, variables: owner.variables,
        }, entity.name, this.#map.id, scriptId);
        this.#records.get(key).object = entity;
        this.#bindings.set(entity, reference);
        this.#entities.push(entity);
        entity.scriptOwner = owner;

        const { program, diagnostics } = this.#runtimeProgram(owner);
        for (const diagnostic of diagnostics) {
            this.#emit("error", diagnostic.message, diagnostic.code);
        }
        this.#attachEntityScriptHandlers(owner, entity, program, definition);
        if (triggerEnter && entity.onEnter) {
            for (const actor of this.#map.entities.filter(candidate =>
                candidate !== entity && candidate.isActive !== false &&
                candidate.isAlive !== false && candidate.x === entity.x &&
                candidate.y === entity.y)) {
                this.#queueEntityEvent(owner, entity, "enter", actor);
            }
        }
        this.#onAppearanceChange();
        return reference;
    }

    #refreshRuntimeEntitiesForMap() {
        if (! this.#map) {
            return;
        }
        for (const entity of this.#entities.filter(value =>
            value.runtimeEntityId)) {
            entity.isActive = false;
            const reference = this.#bindings.get(entity);
            if (this.#runtime.exists(reference)) this.#runtime.unload(reference);
            this.#bindings.delete(entity);
        }
        this.#map.clearDeactivatedEntities();
        this.#entities = this.#entities.filter(value => ! value.runtimeEntityId);
        for (const record of this.#runtimeEntityStates.values()) {
            this.#createRuntimeEntity(record);
        }
    }

    #initializeEntityInventory(entity, inventoryKey, startingInventory) {
        const normalized = {
            bitcoins: startingInventory?.bitcoins ?? 0,
            items: startingInventory?.items ?? {},
            weapons: startingInventory?.weapons ?? {},
            armor: startingInventory?.armor ?? {},
            rings: startingInventory?.rings ?? {},
        };
        const signature = JSON.stringify(normalized);
        let inventory = this.#inventories.get(inventoryKey);
        if (! inventory || inventory.signature !== signature) {
            inventory = {
                signature,
                contents: MapEntityDefinitionRepository.normalizeInventory(
                    normalized, this.#world
                ),
            };
            this.#inventories.set(inventoryKey, inventory);
        }
        entity.inventory.contents = inventory.contents;
    }

        #scope(key, kind, object, name, mapId = null, entityId = null) {
            let record = this.#records.get(key);
            const properties = this.#facts(object, name);
            if (! record) {
                const restoredReference =
                    this.#runtime.getScopeReference(key);
                const reference = restoredReference ??
                    this.#runtime.createScope(key, {
                        kind, mapId, entityId, properties,
                    });
                if (restoredReference) {
                    this.#runtime.load(reference);
                    this.#runtime.replaceProperties(reference, properties);
                }
                record = { reference, object, name };
                this.#records.set(key, record);
                for (const [variable, value] of Object.entries(
                    restoredReference ? {} : object.variables ?? {}
                )) {
                    try {
                        this.#runtime.set(reference, variable, value);
                } catch (error) {
                    this.#emit("warn", `${key}: ${error.message}`, "STATE_VALUE");
                }
            }
        } else {
            this.#runtime.load(record.reference);
            this.#runtime.updateProperties(record.reference, properties);
            record.object = object;
            record.name = name;
        }
        return record.reference;
    }

    apply(world, gameMap, player, preserveState = true, options = {}) {
        this.sequences.cancelAll();
        this.#map?.cancelMovement();
        gameMap.onMovementDiagnostic = diagnostic => this.#output({
            owner: gameMap.id, event: "movement", ...diagnostic,
        });
        gameMap.onMovementOpportunityResolved = () => {
            if (this.#map === gameMap) this.updateSightPerception();
        };
        const dispatchLifecycle = options.dispatchLifecycle !== false;
        const changedWorld = this.#world && this.#world !== world;
        const transition = ! this.#map || changedWorld ||
            this.#map.id !== gameMap.id || ! preserveState;
        if (transition && this.#map) {
            this.#endingVisit = true;
            this.statusEffects?.boundary("mapUnload", this.#map.entities.flatMap(entity => entity.party ?? []));
            // Establish the speech cancellation boundary before map-unload
            // callbacks or emitter teardown can advance an old queue.
            if (typeof SpeechSynthesizer !== "undefined") {
                SpeechSynthesizer.stop();
            }
            this.#runtime.cancelAll();
            if (typeof BattleSystem !== "undefined") {
                BattleSystem.invalidateResponses();
            }
            if (dispatchLifecycle) {
                this.#dispatchEntityLifecycle("mapUnload");
                this.#dispatchLifecycle(
                    this.#map,
                    "mapUnload",
                    this.#scopes.map
                );
                this.#dispatchLifecycle(
                    this.#lifecycleWorldOwner,
                    "mapUnload",
                    this.#scopes.world
                );
            }
            this.#clearSpatialEmitters();
            this.#endVisit();
        }
        this.#rememberEntities();
        // We retire previous preview actors without retaining their callbacks.
        for (const entity of this.#entities) {
            entity.isActive = false;
            entity.isAlive = false;
        }
        this.#map?.clearDeactivatedEntities();
        this.#entities = [];
        this.#bindings.clear();
        this.#current = { owner: "preview", event: "load" };
        if (! preserveState || changedWorld) {
            player.environmentDynamics = [];
            this.#reset();
        }
        if (!this.#world || !preserveState || changedWorld) {
            this.setPlayerInventoryAccess(world.playerCapabilities?.canOpenInventory ?? true);
        }
        this.#sightObservers.clear();
        this.#hearingListeners.clear();
        this.#sensoryTracker?.clear();
        this.#lastSightRevision = -1;
        this.#lastSightSampleMs = -Infinity;
        this.#lastSightSignature = "";
        this.#lastSpatialAudioSignature = "";
        this.#lastSpatialPerceptionRevision = -1;
        if (transition) {
            this.#runtime.cancelAll();
        }
        this.audio.apply(world, gameMap, preserveState);
        this.overlays.apply(world, gameMap, preserveState);
        this.#endingVisit = false;
        if (transition || !this.#visit) {
            if (this.#nextVisitId >= Number.MAX_SAFE_INTEGER) throw new TypeError("Map visit identity budget exceeded.");
            this.#visit = {id: `visit_${this.#nextVisitId++}`, mapId: gameMap.id};
        }
        this.#world = world;
        this.inventory.apply(world);
        if (typeof InventoryDefinitionRepository !== "undefined") {
            InventoryDefinitionRepository.primaryUseDispatcher =
                (itemId, actor, target, context) =>
                    this.dispatchItem(itemId, "use", actor, target, context);
            InventoryDefinitionRepository.afterUseDispatcher =
                (itemId, actor, target, context) =>
                    this.dispatchItem(
                        itemId, "afterUse", actor, target, context);
            InventoryDefinitionRepository.scriptDispatcher =
                InventoryDefinitionRepository.afterUseDispatcher;
            InventoryDefinitionRepository.canUseDispatcher =
                (itemId, actor, target, context) =>
                    this.evaluateItemCanUse(itemId, actor, target, context);
            InventoryDefinitionRepository.equipmentDispatcher = (...args) =>
                this.dispatchEquipment(...args);
        }
        this.#map = gameMap;
        this.#player = player;
        player.statusEffectService = this.statusEffects;
        player.advanceGameplayTime = cause => this.advanceGameplayTime(cause);
        for (const member of player.party ?? []) this.#attachStatusMember(member);
        if (typeof BattleSystem !== "undefined") {
            BattleSystem.statusEffects = this.statusEffects;
            BattleSystem.getCombatWorld = () => this.#world;
        }
        this.#playerBaseSprites ??= [...(player.spriteIds ?? [])];
        const playerSprites = this.#spriteOverrides.get(this.#key("player"));
        player.spriteIds = [...(playerSprites ?? this.#playerBaseSprites)];

        const available = new Set([
            this.#key("world"), this.#key("player"),
        ]);
        for (const record of this.#runtimeEntityStates.values()) {
            available.add(this.#key("runtimeEntity", record.id));
        }
        for (const overlay of world.getViewportOverlayDefinitions?.() ?? []) {
            available.add(this.#key("overlay", overlay.id));
        }
        for (const definition of world.getMoveDefinitions?.() ?? []) {
            available.add(this.#key("move", definition.id));
        }
        for (const item of world.getItemDefinitions?.() ?? []) {
            available.add(this.#key("item", item.id));
        }
        for (const type of ["weapon", "armor", "ring"]) {
            for (const definition of Object.values(world[`${type}Definitions`]
                ?? {})) {
                available.add(this.#key("equipment", type, definition.id));
            }
        }
        for (const region of world.regions) {
            available.add(this.#key("region", region.id));
        }
        for (const map of world.maps) {
            available.add(this.#key("map", map.id));
            for (const placement of map.entityPlacements) {
                available.add(this.#key("entity", map.id, placement.id));
            }
        }
        for (const [key, record] of this.#records) {
            if (! available.has(key)) {
                this.#runtime.destroy(record.reference);
                this.#records.delete(key);
                this.#spriteOverrides.delete(key);
            }
        }

        const active = new Set();
        const bind = (key, ...args) => {
            active.add(key);
            return this.#scope(key, ...args);
        };
        for (const overlay of world.getViewportOverlayDefinitions?.() ?? []) {
            bind(this.#key("overlay", overlay.id), "overlay", overlay,
                overlay.name);
        }
        for (const definition of world.getMoveDefinitions?.() ?? []) {
            bind(this.#key("move", definition.id), "move", definition, definition.name);
        }
        for (const item of world.getItemDefinitions?.() ?? []) {
            bind(this.#key("item", item.id), "item", item, item.name);
        }
        for (const type of ["weapon", "armor", "ring"]) {
            for (const definition of Object.values(world[`${type}Definitions`]
                ?? {})) {
                bind(this.#key("equipment", type, definition.id), "equipment",
                    definition, definition.name);
            }
        }
        const worldReference = bind(this.#key("world"), "world", world,
            world.name);
        const region = world.getRegion(gameMap.regionId);
        const regionReference = region ? bind(this.#key("region", region.id),
            "region", region, region.name) : null;
        const mapReference = bind(this.#key("map", gameMap.id), "map", gameMap,
            gameMap.name, gameMap.id);
        const playerReference = bind(this.#key("player"), "entity", player,
            player.leader?.name ?? player.name ?? "Player");
        this.#runtime.bindPlayer(playerReference);
        this.#bindings.set(player, playerReference);
        this.#scopes = { world: worldReference, map: mapReference };
        if (regionReference) {
            this.#scopes.region = regionReference;
        }

        for (const placement of gameMap.entityPlacements) {
            const definition = world.getEntityDefinition(placement.definitionId);
            const name = placement.properties.name ?? definition?.name ??
                placement.definitionId;
            const entity = MapEntityBuilder(placement.definitionId);
            entity.name = name;
            entity.placementId = placement.id;
            entity.party = [];
            const effectiveParty = world.resolveEffectiveEntityParty(
                gameMap, placement);
            const partyJoinedPlayer = this.#buildEntityParty(
                entity, effectiveParty, gameMap.id, placement.id
            );
            if (partyJoinedPlayer) {
                entity.isActive = false;
                entity.isAlive = false;
                continue;
            }
            if (entity.party.length > 0 &&
                entity.party.every(member => member.isDead())) {
                continue;
            }
            const inventoryKey = this.#key("entity", gameMap.id, placement.id);
            const startingInventory = world.resolveEffectiveEntityInventory(
                placement
            );
            this.#initializeEntityInventory(
                entity, inventoryKey, startingInventory);
            entity.movesPerTurn = 0;
            const { program, diagnostics } = world.getScriptProgram(placement);
            for (const diagnostic of diagnostics) {
                this.#current = {
                    owner: `${gameMap.id}/${placement.id}`, event: "compile",
                };
                this.#emit("error", diagnostic.message, diagnostic.code);
            }
            this.#current = { owner: "preview", event: "load" };
            const functional = eventName => Boolean(
                program?.handlers[eventName]?.instructions.length
            );
            entity.getDisplayName = () => name;
            entity.getDisplayCharacter = () => definition?.mapCharacter ??
                name.charAt(0) ?? "?";
            const leaderAssignment = effectiveParty[0];
            const leader = leaderAssignment ? world.getPartyMemberDefinition(
                leaderAssignment.definitionId
            ) : null;
            entity.tags = placement.properties.tags ?? definition?.tags ?? [];
            const spriteOwner = Object.hasOwn(placement.properties, "spriteIds") ||
                Object.hasOwn(placement.properties, "spriteId")
                ? placement.properties
                : Array.isArray(definition?.spriteIds) || definition?.spriteId
                    ? definition : leader ?? definition ?? {};
            entity.spriteIds = Array.isArray(spriteOwner.spriteIds)
                ? [...new Set(spriteOwner.spriteIds.filter(Boolean))]
                : spriteOwner.spriteId ? [spriteOwner.spriteId] : [];
            const spriteKey = this.#key("entity", gameMap.id, placement.id);
            const override = this.#spriteOverrides.get(spriteKey);
            if (override) {
                entity.spriteIds = override.filter(id =>
                    world.getSpriteDefinition(id));
            }
            const key = this.#key("entity", gameMap.id, placement.id);
            const savedEntityState = this.#entityStates.get(key);
            if (savedEntityState) {
                this.#applyEntityState(entity, savedEntityState, gameMap);
            }
            if (! entity.isActive || ! entity.isAlive) {
                continue;
            }
            gameMap.addEntity(entity, entity.x ?? placement.x,
                entity.y ?? placement.y,
                entity.direction ?? placement.direction);
            const authoredId = /^[A-Za-z_][A-Za-z0-9_-]*$/.test(placement.id)
                ? placement.id : null;
            const reference = bind(key, "entity", {
                ...entity, variables: placement.variables,
            }, name, gameMap.id, authoredId);
            this.#records.get(key).object = entity;
            this.#bindings.set(entity, reference);
            this.#entities.push(entity);
            const previousGoal = this.#movementGoals.get(key);
            if (previousGoal) {
                entity.setTarget(previousGoal.x, previousGoal.y, "script");
            }

            this.#attachEntityScriptHandlers(
                placement, entity, program, definition
            );

        }
        for (const record of this.#runtimeEntityStates.values()) {
            if (this.#createRuntimeEntity(record)) {
                active.add(this.#key("runtimeEntity", record.id));
            }
        }
        for (const [key, record] of this.#records) {
            const shouldUnload = ! active.has(key) &&
                this.#runtime.exists(record.reference);
            if (shouldUnload) {
                this.#runtime.unload(record.reference);
            }
        }
        const activeMembers = [
            ...this.#entities.flatMap(entity => entity.party),
            ...(player.party ?? []),
        ];
        // Raw player members use runtime IDs rather than authored assignment keys.
        // Load their handles before scripts run: reference() cannot reload a
        // previously unloaded handle while an invocation is executing.
        const activeMemberKeys = new Set(activeMembers.map(member =>
            member.scriptScopeKey ?? `runtime:${member.id}`));
        for (const member of activeMembers) {
            const key = member.scriptScopeKey ?? `runtime:${member.id}`;
            if (this.#runtime.getScopeReference(key)) {
                this.#battle.reference(member);
            }
        }
        this.#battle.unloadExcept(activeMemberKeys);
        this.#lifecycleWorldOwner = {
            scripts: ObjectScripts.fromData(world.scripts),
        };
        if (transition && dispatchLifecycle) {
            this.#dispatchLifecycle(this.#lifecycleWorldOwner, "mapLoad",
                this.#scopes.world);
            this.#dispatchLifecycle(gameMap, "mapLoad", this.#scopes.map);
            this.#dispatchEntityLifecycle("mapLoad");
        }
        this.updateSightPerception(
            globalThis.performance?.now?.() ?? Date.now(),
            { force: true, silent: true }
        );
        return this.#entities.length;
    }

    dispatchRestoredMapLoad() {
        if (! this.#world || ! this.#map || ! this.#scopes) {
            return false;
        }
        this.#dispatchingRestoredMapLoad = true;
        try {
            this.#dispatchLifecycle(this.#lifecycleWorldOwner, "mapLoad", this.#scopes.world);
            this.#dispatchLifecycle(this.#map, "mapLoad", this.#scopes.map);
            this.#dispatchEntityLifecycle("mapLoad");
        } finally {
            this.#dispatchingRestoredMapLoad = false;
        }
        this.updateSightPerception(
            globalThis.performance?.now?.() ?? Date.now(),
            { force: true, silent: true }
        );
        return true;
    }

    evaluateSavePlan(request) {
        if (! this.#world || ! this.#scopes?.world) {
            return {
                implemented: true,
                error: {
                    code: "SAVE_PLAN_CONTEXT",
                    message: "Save Plan requires an active World and map.",
                },
            };
        }

        const result = this.#world.getScriptProgram(this.#world);
        if (! result.program) {
            for (const diagnostic of result.diagnostics) {
                this.#emit("error", diagnostic.message, diagnostic.code);
            }
            return {
                implemented: true,
                error: result.diagnostics[0] ?? {
                    code: "SAVE_PLAN_COMPILE",
                    message: "Save Plan could not be compiled.",
                },
            };
        }
        const handler = result.program.handlers.savePlan;
        if (! handler?.instructions.length) {
            return { implemented: false };
        }

        let eventReference;
        const previous = this.#current;
        this.#current = { owner: "world", event: "savePlan" };
        try {
            eventReference = this.#runtime.createScope(
                this.#key("event", ++this.#sequence),
                {
                    kind: "event",
                    properties: {
                        name: "savePlan",
                        kind: request.kind,
                        source: request.source,
                        trigger: request.trigger,
                        mapId: request.mapId,
                        regionId: request.regionId,
                        requester: request.requester,
                    },
                }
            );
            const execution = this.#runtime.run(
                result.program,
                "savePlan",
                {
                    owner: this.#scopes.world,
                    mapId: this.#map.id,
                    scopes: { ...this.#scopes, event: eventReference },
                    entities: {
                        player: this.#bindings.get(this.#player),
                    },
                    helperContext: {
                        origin: { ...this.#current },
                    },
                }
            );
            if (execution.suspended) {
                throw Object.assign(
                    new Error("Save Plan unexpectedly suspended."),
                    { code: "IMPURE_SAVE_PLAN" }
                );
            }
            return { implemented: true, value: execution.value };
        } catch (error) {
            this.#emit("error", error.message,
                error.code ?? "SAVE_PLAN_ERROR");
            return { implemented: true, error };
        } finally {
            if (eventReference) {
                this.#releaseScope(eventReference);
            }
            this.#current = previous;
        }
    }

    #dispatchLifecycle(owner, eventName, reference) {
        const previous = this.#current;
        const worldEvent = owner === this.#lifecycleWorldOwner;
        const sourceName = worldEvent ? "world" : `map:${owner.id}`;
        this.#current = { owner: sourceName, event: eventName };
        let event;
        try {
            const libraries = worldEvent ? [] : [{
                source: this.#lifecycleWorldOwner.scripts.common.source,
                name: "world:functions",
            }];
            const { program, diagnostics } = this.#world.scriptPrograms.get(
                owner, sourceName, null, null, libraries);
            if (! program) {
                for (const diagnostic of diagnostics) {
                    this.#emit("error", diagnostic.message, diagnostic.code);
                }
                return;
            }
            if (! program.handlers[eventName]?.instructions.length) {
                return;
            }
            event = this.#runtime.createScope(
                this.#key("event", ++this.#sequence), {
                    kind: "event", properties: {
                        name: eventName, mapId: this.#map.id,
                        visitId: this.#visit?.id ?? false,
                        restored: this.#dispatchingRestoredMapLoad,
                        actor: false,
                    },
                }
            );
            this.#run(program, eventName, {
                owner: reference, mapId: this.#map.id,
                scopes: { ...this.#scopes, event },
                entities: { player: this.#bindings.get(this.#player) },
                helperContext: {
                    origin: { ...this.#current }, audio: this.#audioHelpers(),
                    overlays: this.#overlayHelpers(event),
                    sprites: { change: (...args) => this.#changeSprite(...args) },
                    map: this.#mapHelpers(),
                },
            });
        } catch (error) {
            this.#emit("error", error.message, error.code ?? "DISPATCH_ERROR");
        } finally {
            if (event) {
                this.#releaseScope(event);
            }
            this.#current = previous;
        }
    }

    prepareMovement(placement, entity, gameMap) {
        const goalKey = this.#entityKey(entity);
        const clearGoal = () => {
            entity.clearTarget();
            this.#movementGoals.delete(goalKey);
        };
        entity.knowledge?.observeSight(gameMap, entity, {thresholds: this.#world.sensory.sight});
        const result = this.dispatch(placement, entity, "movePlan", gameMap, entity);
        if (! result) {
            clearGoal();
            return;
        }
        const value = result.value;
        if (value === "continue") {
            return;
        }
        const targetEntity = [...this.#bindings].find(
            ([object, reference]) => reference === value && object.isActive
        )?.[0];
        let destination;
        if (targetEntity) {
            const distance = Math.abs(entity.x - targetEntity.x) +
                Math.abs(entity.y - targetEntity.y);
            if (distance <= 1) {
                clearGoal();
                return;
            }
            destination = gameMap.findAdjacentDestination(entity, targetEntity);
            if (!destination) {
                clearGoal();
                entity.onPathUnavailable?.(gameMap, entity, {
                    kind: "blocked", actorId: String(entity.placementId ?? entity.id),
                    attemptedX: false, attemptedY: false, obstruction: false,
                    stepConsumed: true, knowledgeChanged: false,
                });
                return;
            }
        } else if (typeof value === "string") {
            const coordinates = /^(-?\d+)\s*,\s*(-?\d+)$/.exec(value);
            if (coordinates) {
                destination = { x: Number(coordinates[1]),
                    y: Number(coordinates[2]) };
            }
        }
        if (! destination || ! gameMap.inBounds(destination.x, destination.y)) {
            clearGoal();
            if (value !== false && value !== "wait") {
                this.#emit("warn", "Invalid movement destination.", "MOVE_GOAL");
            }
            return;
        }
        entity.setTarget(destination.x, destination.y, "script");
        this.#movementGoals.set(goalKey, destination);
    }

    updateSightPerception(timeMs = globalThis.performance?.now?.() ??
        Date.now(), options = {}) {
        if (! this.#map || ! this.#sensoryTracker ||
            this.#sightObservers.size === 0) {
            return 0;
        }
        const animated = this.#map.entities.some(entity =>
            (entity.environmentDynamics ?? []).some(dynamic =>
                (dynamic.light?.pulseAmount ?? 0) > 0 ||
                (dynamic.fog?.pulseAmount ?? 0) > 0
            )
        );
        const revision = this.#map.perceptionRevision;
        const signature = JSON.stringify([
            ...this.#sightObservers.keys(),
        ].map(observer => [
            this.#bindings.get(observer),
            observer.leader?.getEffectiveTrait?.("sightRange") ??
                observer.getEffectiveTrait?.("sightRange") ??
                observer.sightRange ?? 0,
            observer.leader?.getEffectiveTrait?.("sightSensitivity") ??
                observer.getEffectiveTrait?.("sightSensitivity") ??
                observer.sightSensitivity ?? 1,
            observer.leader?.getEffectiveTrait?.("fieldOfView") ??
                observer.getEffectiveTrait?.("fieldOfView") ??
                observer.fieldOfView ?? 90,
        ]));
        const elapsed = timeMs - this.#lastSightSampleMs;
        if (! options.force && revision === this.#lastSightRevision &&
            signature === this.#lastSightSignature &&
            (! animated || elapsed < 250)) {
            return 0;
        }
        this.#lastSightRevision = revision;
        this.#lastSightSampleMs = timeMs;
        this.#lastSightSignature = signature;
        const activeKeys = new Set();
        let emitted = 0;
        const queueTransition = (observer, configuration, target,
            transition) => {
            if (! transition || ! configuration.events.has(
                transition.eventName
            )) {
                return;
            }
            const current = transition.current;
            const previous = transition.previous;
            this.#queueEntityEvent(
                configuration.owner,
                observer,
                transition.eventName,
                observer,
                null,
                {
                    target: this.#bindings.get(target) ?? false,
                    visibility: current.visibility,
                    previousVisibility: previous.visibility,
                    sightClassification: current.classification,
                    previousSightClassification: previous.classification,
                    distance: current.distance,
                    targetX: current.targetX,
                    targetY: current.targetY,
                    lightLevel: current.lightLevel,
                    inFieldOfView: current.inFieldOfView,
                    lineOfSight: current.lineOfSight,
                }
            );
            emitted++;
        };
        for (const [observer, configuration] of this.#sightObservers) {
            const observerReference = this.#bindings.get(observer);
            const sightRange = Number(
                observer.leader?.getEffectiveTrait?.("sightRange") ??
                observer.getEffectiveTrait?.("sightRange") ??
                observer.sightRange ?? 0
            );
            if (! observerReference || observer.isActive === false ||
                observer.isAlive === false || sightRange <= 0) {
                continue;
            }
            observer.knowledge?.observeSight(this.#map, observer, {
                timeMs, thresholds: this.#world.sensory.sight,
            });
            // Knowledge-only observers do not consume entity sight events.
            if (configuration.events.size === 0) {
                continue;
            }
            for (const target of this.#map.entities) {
                const targetReference = this.#bindings.get(target);
                if (target === observer || ! targetReference ||
                    target.isActive === false || target.isAlive === false) {
                    continue;
                }
                const key = this.#key(
                    "sight", observerReference, targetReference
                );
                activeKeys.add(key);
                const result = this.#map.observeEntity(observer, target, {
                    timeMs,
                    thresholds: this.#world.sensory.sight,
                });
                const state = { ...result, observer, target };
                const transition = this.#sensoryTracker.update(key, state, {
                    silent: options.silent === true,
                });
                queueTransition(observer, configuration, target, transition);
            }
        }
        for (const [key, previous] of this.#sensoryTracker.entries()) {
            if (activeKeys.has(key)) {
                continue;
            }
            const configuration = this.#sightObservers.get(previous.observer);
            if (! configuration || previous.classification === "hidden") {
                continue;
            }
            activeKeys.add(key);
            const current = {
                ...previous,
                visibility: 0,
                classification: "hidden",
                visible: false,
                inFieldOfView: false,
                lineOfSight: false,
                withinMaximumRange: false,
            };
            const transition = this.#sensoryTracker.update(key, current, {
                silent: options.silent === true,
            });
            queueTransition(
                previous.observer,
                configuration,
                previous.target,
                transition
            );
        }
        this.#sensoryTracker.retain(activeKeys);
        this.#flushEntityEvents();
        return emitted;
    }

    emitSoundAt(soundId, x, y, sourceEntity = null, commandContext = null,
        options = {}) {
        const definition = this.#world?.getSoundEffectDefinition?.(soundId);
        if (! definition || ! this.#map?.inBounds?.(x, y)) {
            return false;
        }
        let spatial;
        try {
            spatial = SoundPropagationService.normalizeSpatial(
                definition.spatial, this.#world.sensory.hearing
            );
        } catch (error) {
            this.#emit("error", error.message, "SOUND_CONFIGURATION");
            return false;
        }
        const emission = SoundPropagationService.createEmission(
            this.#map, soundId, x, y, {
                spatial,
                hearing: this.#world.sensory.hearing,
                sourceEntity,
                category: definition.category ?? null,
                tags: definition.tags ?? [],
            }
        );
        // Memory observers can remember audible points without a Hear script.
        // Decorative entities remain outside the listener set.
        const listeners = new Set(this.#hearingListeners.keys());
        if (this.#player) listeners.add(this.#player);
        const activeEntities = new Set(this.#map.entities);
        const activeListeners = [...listeners].filter(listener =>
            activeEntities.has(listener) && listener.isActive !== false &&
            listener.isAlive !== false
        );
        const propagation = SoundPropagationService.propagate(
            this.#map, emission, { listeners: activeListeners }
        );
        for (const listener of activeListeners) {
            const result = SoundPropagationService.perceive(
                this.#map, emission, listener, propagation
            );
            if (! result.audible) {
                continue;
            }
            if (listener === this.#player) {
                if (options.emitter) {
                    options.emitter.result = result;
                    this.#syncRepeatingEmitter(options.emitter, result,
                        commandContext);
                } else {
                    this.#playTrackedOneShot(definition, result, {
                        owner: commandContext?.owner ?? null,
                        soundId, sourceEntity,
                        source: sourceEntity
                            ? { kind: "entity", entity: sourceEntity }
                            : { kind: "cell", x, y },
                        commandContext,
                    });
                }
            }
            listener.knowledge?.observe({source: "sound", x, y});
            const owner = this.#hearingListeners.get(listener);
            if (! owner || !listener.scriptProgram?.handlers.hear?.instructions.length) {
                continue;
            }
            this.#queueEntityEvent(owner, listener, "hear", listener, null, {
                sound: result.soundId ?? false,
                soundRecognized: result.recognized,
                soundRecognition: result.recognition,
                soundTags: JSON.stringify(result.tags),
                soundEventId: emission.id,
                source: `${x},${y}`,
                sourceX: x,
                sourceY: y,
                sourceEntity: this.#bindings.get(sourceEntity) ?? false,
                amplitude: result.amplitude,
                perceivedAmplitude: result.perceivedAmplitude,
                arrivalDirection: result.arrivalDirection,
                relativeDirection: result.relativeDirection,
                pathDistance: result.pathDistance,
                reflectionCount: result.reflectionCount,
                propagationMode: result.propagationMode,
            });
        }
        if (this.#runningScripts === 0) {
            this.#flushEntityEvents();
        }
        return true;
    }

    #playTrackedOneShot(definition, result, details) {
        if (! details.commandContext?.owner) {
            return this.audio.playSpatialSound?.(definition, result,
                details.commandContext);
        }
        const id = `spatialEmitter_${this.#nextSpatialEmitterId++}`;
        const emitter = { id, owner: details.owner, soundId: details.soundId,
            definition, source: details.source, sourceEntity: details.sourceEntity,
            repeating: false, pendingNaturalStop: false, voiceActive: false,
            mapId: this.#map?.id, result };
        this.#spatialEmitters.set(id, emitter);
        const accepted = this.audio.playSpatialSound?.(definition, result,
            details.commandContext, {
                voiceId: id,
                onStarted: () => { emitter.voiceActive = true; },
                onEnded: () => this.#spatialEmitters.delete(id),
                onSuppressed: () => this.#spatialEmitters.delete(id),
                onFailed: () => this.#spatialEmitters.delete(id),
            });
        if (! accepted) this.#spatialEmitters.delete(id);
        return accepted;
    }

    #resolveSoundSource(source, commandContext, helper) {
        const report = message => {
            this.#output({ ...commandContext.origin, level: "warn",
                code: "SOUND_SOURCE", source: commandContext.source,
                helper, message });
            return null;
        };
        if (source?.kind === "cell") {
            if (! Number.isInteger(source.x) || ! Number.isInteger(source.y) ||
                ! this.#map?.inBounds?.(source.x, source.y)) {
                return report(`${helper} requires an in-bounds integer cell source.`);
            }
            return { source: { kind: "cell", x: source.x, y: source.y },
                sourceEntity: null, x: source.x, y: source.y };
        }
        const reference = source?.kind === "entity"
            ? source.entity : commandContext.owner;
        const entity = [...this.#bindings].find(([candidate, bound]) =>
            bound === reference && candidate.isActive !== false &&
            candidate.isAlive !== false)?.[0] ?? null;
        if (! entity) {
            return report(source?.kind === "entity"
                ? `${helper} requires an active entity source.`
                : `${helper} requires a current event entity or an explicit source.`);
        }
        return { source: { kind: "entity", entity }, sourceEntity: entity,
            x: entity.x, y: entity.y };
    }

    emitSound(soundId, source, commandContext = {}) {
        const report = (code, message) => {
            this.#output({ ...commandContext.origin, level: "warn", code,
                source: commandContext.source, helper: "emit sound", message });
            return false;
        };
        const definition = this.#world?.getSoundEffectDefinition?.(soundId);
        if (! definition) {
            return report("ASSET_MISSING", `Unknown sound '${soundId}'.`);
        }
        const resolved = this.#resolveSoundSource(source, commandContext,
            "emit sound");
        return resolved ? this.emitSoundAt(soundId, resolved.x, resolved.y,
            resolved.sourceEntity, commandContext) : false;
    }

    emitRepeatingSound(soundId, source, commandContext = {}) {
        const definition = this.#world?.getSoundEffectDefinition?.(soundId);
        if (! definition) {
            this.#output({ ...commandContext.origin, level: "warn",
                code: "ASSET_MISSING", source: commandContext.source,
                helper: "emit repeating sound",
                message: `Unknown sound '${soundId}'.` });
            return false;
        }
        const resolved = this.#resolveSoundSource(source, commandContext,
            "emit repeating sound");
        if (! resolved) return false;
        const sameSource = emitter => emitter.source.kind ===
            resolved.source.kind && (resolved.source.kind === "cell"
                ? emitter.source.x === resolved.source.x &&
                    emitter.source.y === resolved.source.y
                : emitter.source.entity === resolved.source.entity);
        const existing = [...this.#spatialEmitters.values()].find(emitter =>
            emitter.repeating && emitter.owner === commandContext.owner &&
            emitter.soundId === soundId && sameSource(emitter));
        if (existing && ! existing.pendingNaturalStop) return true;
        if (existing) this.#removeSpatialEmitter(existing, true);
        const id = `spatialEmitter_${this.#nextSpatialEmitterId++}`;
        const emitter = { id, owner: commandContext.owner, soundId, definition,
            source: resolved.source, sourceEntity: resolved.sourceEntity,
            repeating: true, pendingNaturalStop: false, voiceActive: false,
            startedAt: (globalThis.performance?.now?.() ?? Date.now()) / 1000,
            loopDuration: 0, stopTimer: null, stopAt: null,
            mapId: this.#map?.id, result: null };
        this.#spatialEmitters.set(id, emitter);
        const emitted = this.emitSoundAt(soundId, resolved.x, resolved.y,
            resolved.sourceEntity, commandContext, { emitter });
        if (! emitted) this.#removeSpatialEmitter(emitter, false);
        return emitted;
    }

    stopSpatialSound(soundId, source = { kind: "any" }, graceful = false,
        commandContext = {}) {
        const cellFilter = source.kind === "cell";
        if (cellFilter && (! Number.isInteger(source.x) ||
            ! Number.isInteger(source.y) || ! this.#map?.inBounds?.(
                source.x, source.y))) {
            this.#output({ ...commandContext.origin, level: "warn",
                code: "SOUND_SOURCE", source: commandContext.source,
                helper: graceful ? "stop repeating sound" : "stop sound",
                message: "Sound stop requires an in-bounds integer cell filter." });
            return false;
        }
        const matches = [...this.#spatialEmitters.values()].filter(emitter =>
            emitter.owner === commandContext.owner &&
            (! graceful || emitter.repeating) &&
            (! soundId || emitter.soundId === soundId) &&
            (! cellFilter || emitter.source.kind === "cell" &&
                emitter.source.x === source.x && emitter.source.y === source.y));
        for (const emitter of matches) {
            if (graceful) this.#gracefullyStopSpatialEmitter(emitter);
            else this.#removeSpatialEmitter(emitter, true);
        }
        return true;
    }

    playSpatialSpeech(samples, options = {}) {
        const sourceEntity = options.sourceEntity;
        const validSource = sourceEntity && this.#map?.entities?.includes(
            sourceEntity) && sourceEntity.isActive !== false &&
            sourceEntity.isAlive !== false;
        if (!(samples instanceof Float32Array) || ! samples.length ||
            ! validSource || ! this.#player) {
            options.onError?.(new Error(
                "Spatial speech requires samples and an active speaker."
            ));
            return false;
        }
        const id = `spatialSpeech_${this.#nextSpatialEmitterId++}`;
        const definition = { id, spatial: {
            loudness: 1,
            propagationMode: "environment",
            reverbInfluence: 1,
        } };
        const emission = SoundPropagationService.createEmission(
            this.#map, id, sourceEntity.x, sourceEntity.y, {
                spatial: definition.spatial,
                hearing: this.#world.sensory.hearing,
                sourceEntity,
            }
        );
        const propagation = SoundPropagationService.propagate(
            this.#map, emission, { listeners: [this.#player] }
        );
        const result = SoundPropagationService.perceive(
            this.#map, emission, this.#player, propagation
        );
        const emitter = { id, owner: null, soundId: id, definition,
            source: { kind: "entity", entity: sourceEntity }, sourceEntity,
            repeating: false, speech: true, pendingNaturalStop: false,
            voiceActive: false, mapId: this.#map.id, result,
            getAcousticProfile: options.getAcousticProfile ?? null,
            onStopped: null };
        this.#spatialEmitters.set(id, emitter);
        let settlement = null;
        const finish = error => {
            if (settlement !== null) return false;
            settlement = error ? "failed" : "ended";
            if (this.#spatialEmitters.get(id) === emitter) {
                this.#spatialEmitters.delete(id);
            }
            emitter.voiceActive = false;
            emitter.onStopped = null;
            if (error) {
                // The adapter may have created a voice before throwing or
                // synchronously rejecting initialization.
                try {
                    this.audio.stopSpatialVoice?.(id, false);
                } catch (stopError) {
                    this.#output({ level: "warn",
                        code: "SPATIAL_SPEECH_PLAYBACK",
                        owner: "speech", event: "initialize",
                        message: stopError.message });
                }
                try {
                    options.onError?.(error);
                } catch (reportError) {
                    this.#output({ level: "warn",
                        code: "SPATIAL_SPEECH_PLAYBACK",
                        owner: "speech", event: "initialize",
                        message: reportError.message });
                }
            } else {
                options.onEnded?.();
            }
            return true;
        };
        emitter.onStopped = () => finish(null);
        let accepted;
        try {
            const acousticProfile = emitter.getAcousticProfile?.() ??
                options.acousticProfile ?? null;
            accepted = this.audio.playSpatialSpeech?.(samples, result, {
                voiceId: id,
                sampleRate: options.sampleRate ?? 22050,
                acousticProfile,
                onStarted: () => {
                    if (settlement !== null ||
                        this.#spatialEmitters.get(id) !== emitter) {
                        this.audio.stopSpatialVoice?.(id, false);
                        return;
                    }
                    emitter.voiceActive = true;
                },
                onEnded: () => finish(null),
                onFailed: error => finish(error ?? new Error(
                    "Spatial speech playback could not start."
                )),
            });
        } catch (error) {
            finish(error);
            return false;
        }
        if (! accepted || settlement === "failed") {
            finish(new Error("Spatial speech playback is inactive."));
            return false;
        }
        return Object.freeze({ id,
            stop: () => this.#removeSpatialEmitter(emitter, true) });
    }

    #syncRepeatingEmitter(emitter, result, commandContext = null) {
        if (emitter.pendingNaturalStop || ! result.audible) return false;
        if (emitter.voiceActive) {
            return this.audio.updateSpatialVoice?.(emitter.id, result) ?? false;
        }
        const now = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
        const voiceId = this.audio.playPersistentSpatialSound?.(
            emitter.definition, result, {
                voiceId: emitter.id,
                offsetSeconds: Math.max(0, now - emitter.startedAt),
                onStarted: details => {
                    if (! this.#spatialEmitters.has(emitter.id)) {
                        this.audio.stopSpatialVoice?.(emitter.id);
                        return;
                    }
                    emitter.voiceActive = true;
                    emitter.loopDuration = details.duration;
                },
                onEnded: () => {
                    emitter.voiceActive = false;
                    this.#lastSpatialAudioSignature = "";
                    if (emitter.pendingNaturalStop) {
                        this.#removeSpatialEmitter(emitter, false);
                    }
                },
                onFailed: () => {
                    emitter.voiceActive = false;
                    this.#lastSpatialAudioSignature = "";
                },
            }, commandContext
        );
        return Boolean(voiceId);
    }

    #gracefullyStopSpatialEmitter(emitter) {
        if (emitter.pendingNaturalStop) return;
        emitter.pendingNaturalStop = true;
        if (emitter.voiceActive) {
            this.audio.stopSpatialVoice?.(emitter.id, true);
            return;
        }
        const duration = emitter.loopDuration ||
            Number(emitter.definition.duration) || 1;
        const now = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
        const elapsed = Math.max(0, now - emitter.startedAt);
        const remaining = duration - elapsed % duration;
        emitter.stopAt = now + remaining;
        emitter.stopTimer = globalThis.setTimeout?.(() =>
            this.#removeSpatialEmitter(emitter, false), remaining * 1000) ?? null;
    }

    #removeSpatialEmitter(emitter, stopVoice = true) {
        if (! this.#spatialEmitters.delete(emitter.id)) return false;
        if (emitter.stopTimer != null) {
            globalThis.clearTimeout?.(emitter.stopTimer);
        }
        emitter.stopTimer = null;
        emitter.stopAt = null;
        if (stopVoice || emitter.voiceActive) {
            this.audio.stopSpatialVoice?.(emitter.id, false);
        }
        emitter.voiceActive = false;
        const onStopped = emitter.onStopped;
        emitter.onStopped = null;
        onStopped?.();
        return true;
    }

    #clearSpatialEmitters() {
        if ([...this.#spatialEmitters.values()].some(emitter =>
            emitter.speech) && typeof SpeechSynthesizer !== "undefined") {
            SpeechSynthesizer.stop();
        }
        for (const emitter of [...this.#spatialEmitters.values()]) {
            this.#removeSpatialEmitter(emitter, true);
        }
        this.#lastSpatialAudioSignature = "";
        this.#lastSpatialPerceptionRevision = -1;
    }

    updateSpatialAudio(options = {}) {
        if (! this.#map || ! this.#player || ! this.#spatialEmitters.size) {
            return 0;
        }
        const sourcePosition = emitter => emitter.source.kind === "entity"
            ? [emitter.source.entity.x, emitter.source.entity.y]
            : [emitter.source.x, emitter.source.y];
        const hearing = HearingPerceptionService.getTraits(this.#player);
        const signature = JSON.stringify([
            this.#player.x, this.#player.y, this.#player.direction,
            hearing.hearingRange, hearing.hearingSensitivity,
            this.#world.sensory.hearing,
            ...[...this.#spatialEmitters.values()].map(emitter => [
                emitter.id, ...sourcePosition(emitter),
                emitter.pendingNaturalStop,
            ]),
        ]);
        const revision = this.#map.perceptionRevision;
        if (! options.force && signature === this.#lastSpatialAudioSignature &&
            revision === this.#lastSpatialPerceptionRevision) return 0;
        this.#lastSpatialAudioSignature = signature;
        this.#lastSpatialPerceptionRevision = revision;
        let updated = 0;
        for (const emitter of [...this.#spatialEmitters.values()]) {
            const now = (globalThis.performance?.now?.() ?? Date.now()) / 1000;
            if (emitter.pendingNaturalStop && ! emitter.voiceActive &&
                emitter.stopAt !== null && now >= emitter.stopAt) {
                this.#removeSpatialEmitter(emitter, false);
                continue;
            }
            const sourceEntity = emitter.source.kind === "entity"
                ? emitter.source.entity : null;
            const ownerExists = ! emitter.owner ||
                this.#runtime.exists(emitter.owner);
            if (emitter.mapId !== this.#map.id || ! ownerExists ||
                sourceEntity && (! this.#map.entities.includes(sourceEntity) ||
                    sourceEntity.isActive === false ||
                    sourceEntity.isAlive === false)) {
                if (emitter.speech &&
                    typeof SpeechSynthesizer !== "undefined") {
                    SpeechSynthesizer.stop();
                }
                this.#removeSpatialEmitter(emitter, true);
                continue;
            }
            const [x, y] = sourcePosition(emitter);
            const emission = SoundPropagationService.createEmission(
                this.#map, emitter.soundId, x, y, {
                    spatial: emitter.definition.spatial,
                    hearing: this.#world.sensory.hearing,
                    sourceEntity,
                    category: emitter.definition.category ?? null,
                    tags: emitter.definition.tags ?? [],
                }
            );
            if (! emission) {
                if (emitter.speech &&
                    typeof SpeechSynthesizer !== "undefined") {
                    SpeechSynthesizer.stop();
                }
                this.#removeSpatialEmitter(emitter, true);
                continue;
            }
            const propagation = SoundPropagationService.propagate(
                this.#map, emission, { listeners: [this.#player] }
            );
            const result = SoundPropagationService.perceive(
                this.#map, emission, this.#player, propagation
            );
            emitter.result = result;
            if (emitter.pendingNaturalStop) {
                if (emitter.voiceActive) {
                    this.audio.updateSpatialVoice?.(emitter.id, result);
                }
                updated++;
                continue;
            }
            if (emitter.repeating) {
                if (! result.audible && emitter.voiceActive) {
                    emitter.voiceActive = false;
                    this.audio.stopSpatialVoice?.(emitter.id, false);
                } else if (result.audible) {
                    this.#syncRepeatingEmitter(emitter, result);
                }
            } else if (emitter.voiceActive) {
                let acousticProfile = null;
                if (emitter.speech && emitter.getAcousticProfile) {
                    try {
                        acousticProfile = emitter.getAcousticProfile();
                    } catch (error) {
                        this.#output({ level: "warn",
                            code: "SPATIAL_SPEECH_PLAYBACK",
                            owner: "speech", event: "update",
                            message: error.message });
                    }
                }
                this.audio.updateSpatialVoice?.(
                    emitter.id, result, acousticProfile
                );
            }
            updated++;
        }
        return updated;
    }

    getSpatialEmitters() {
        return Object.freeze([...this.#spatialEmitters.values()].map(emitter =>
            Object.freeze({ id: emitter.id, owner: emitter.owner,
                soundId: emitter.soundId, source: emitter.source,
                repeating: emitter.repeating,
                state: emitter.pendingNaturalStop ? "pendingNaturalStop"
                    : emitter.voiceActive ? "active" : "virtualized" })
        ));
    }

    #startBattle(entity, actor, gameMap) {
        const runtime = this.#runtime;
        let cancelled = false;
        // The encounter starts on the next microtask. Retire this movement
        // pass now so extra opportunities cannot outrun a valid battle request.
        if (typeof BattleSystem !== "undefined" && gameMap === this.#map &&
            entity.isActive && entity.isAlive && actor === this.#player &&
            entity !== actor && ! BattleSystem.isActive && ! BattleSystem._endingResponse &&
            BattleSystem.hasParty(actor) && BattleSystem.hasParty(entity)) {
            gameMap.cancelMovement();
        }
        // We start after the script segment so battle plans can use the runtime.
        const completion = Promise.resolve().then(() => {
            const canStart = ! cancelled && runtime === this.#runtime &&
                gameMap === this.#map && this.#bindings.has(entity) &&
                entity.isActive && entity.isAlive && actor === this.#player &&
                entity !== actor && ! BattleSystem.isActive &&
                ! BattleSystem._endingResponse && BattleSystem.hasParty(actor) &&
                BattleSystem.hasParty(entity);
            if (! canStart) {
                return false;
            }
            BattleSystem.startEncounter(actor, entity);
            return BattleSystem.isActive && BattleSystem.enemyEntity === entity;
        });
        completion.cancel = () => { cancelled = true; };
        return completion;
    }

    async dispatchPersuade(actor, target, utterances, battle =
        typeof BattleSystem !== "undefined" ? BattleSystem : null) {
        if (! target?.scriptOwner || ! target?.scriptDefaults || ! actor ||
            ! this.#map || ! battle || ! Array.isArray(utterances)) {
            return null;
        }
        const utteranceIds = utterances.map(utterance => utterance.id);
        const runtime = this.#runtime;
        const mapId = this.#map.id;
        const version = battle.responseVersion;
        const result = this.#battle.plan(target, battle, this.#world, {
            name: "persuade", actor, target, utteranceIds,
        }, {
            mapId,
            scopes: this.#scopes,
            entityFor: member => this.#bindings.get(member?.parent) ?? false,
            overlayHelpers: event => this.#overlayHelpers(event),
            entities: { player: this.#bindings.get(this.#player) },
            isValid: () => runtime === this.#runtime &&
                this.#map?.id === mapId && battle.responseVersion === version,
            helperContext: {
                audio: this.#audioHelpers(),
                inventory: this.inventory,
                dialogue: this.#dialogueService({
                    entity: target.parent, leader: target,
                }),
                speech: this.#speechService({
                    entity: target.parent, member: target,
                }),
                overlays: this.overlays,
                sprites: { change: (...args) => this.#changeSprite(...args) },
                map: this.#mapHelpers(this.#map, false, null, null, actor),
            }
        });
        if (result?.suspended) {
            try {
                await result.completion;
            } catch (error) {
                this.#emit("error", error.message,
                    error.code ?? "DISPATCH_ERROR");
                return null;
            }
        }
        this.#flushEntityEvents();
        return result?.cancelled ? null : result?.value ?? null;
    }

    dispatch(placement, entity, eventName, gameMap, actor, facts = {}, cause = this.#activeInvocation) {
        actor = this.#eventActor(actor);
        const canDispatch = gameMap === this.#map && entity.isActive &&
            entity.isAlive && this.#bindings.has(entity);
        if (! canDispatch) {
            return null;
        }
        const previous = this.#current;
        this.#current = {
            owner: `${gameMap.id}/${placement.id}`, event: eventName,
        };
        let eventReference;
        const interaction = ["touch", "enter"].includes(eventName);
        const interactionKey = this.#key("interaction", gameMap.id,
            placement.id, eventName);
        let recognizedSoundTags = [];
        if (eventName === "hear" && facts.soundRecognized === true) {
            try {
                const parsed = JSON.parse(facts.soundTags ?? "[]");
                if (Array.isArray(parsed)) recognizedSoundTags = parsed;
            } catch {
                recognizedSoundTags = [];
            }
        }
        const soundTagSet = new Set(recognizedSoundTags);
        try {
            const { program, diagnostics } = entity.scriptProgram
                ? { program: entity.scriptProgram, diagnostics: [] }
                : placement.runtimeDefinitionId
                    ? this.#runtimeProgram(placement)
                    : this.#world.getScriptProgram(placement);
            if (! program) {
                for (const diagnostic of diagnostics) {
                    this.#emit("error", diagnostic.message, diagnostic.code);
                }
                return null;
            }
            if (interaction) {
                const previousEvent = this.#interactionEvents.get(interactionKey);
                if (this.#runtime.exists(previousEvent)) {
                    // We retire the prior sequence before starting its replacement.
                    this.#runtime.destroy(previousEvent);
                }
            }
            for (const record of this.#records.values()) {
                if (this.#runtime.exists(record.reference)) {
                    this.#runtime.updateProperties(record.reference,
                        this.#facts(record.object, record.name));
                }
            }
            eventReference = this.#runtime.createScope(
                this.#key("event", ++this.#sequence), {
                    kind: "event",
                    properties: {
                        visitId: this.#visit?.id ?? false,
                        restored: this.#dispatchingRestoredMapLoad,
                        ...facts,
                        name: eventName,
                        actor: this.#bindings.get(actor) ?? false,
                        entity: this.#bindings.get(entity) ?? false,
                    },
                }
            );
            if (interaction) {
                this.#interactionEvents.set(interactionKey, eventReference);
            }
            return this.#run(program, eventName, {
                eventCause: cause,
                helperContext: {
                    origin: { ...this.#current }, audio: this.#audioHelpers(),
                    encounters: { start: () => this.#startBattle(entity, actor,
                        gameMap) },
                    navigation: { teleport: args =>
                        this.navigation?.teleport(args, actor, gameMap) ?? false },
                    overlays: this.#overlayHelpers(eventReference),
                    sprites: { change: (...args) => this.#changeSprite(...args) },
                    map: this.#mapHelpers(gameMap, false, null, null, actor, false, entity),
                    soundEvent: {
                        hasTag: tag => soundTagSet.has(tag),
                    },
                },
                owner: this.#bindings.get(entity),
                mapId: gameMap.id,
                scopes: { ...this.#scopes, visit: entity.visitScope, event: eventReference },
                entities: { player: this.#bindings.get(this.#player) },
            });
        } catch (error) {
            this.#emit("error", error.message, error.code ?? "DISPATCH_ERROR");
            return null;
        } finally {
            if (eventReference) {
                this.#releaseScope(eventReference);
                const synchronous = ! this.#heldScopes.has(eventReference);
                const current = this.#interactionEvents.get(interactionKey);
                if (synchronous && current === eventReference) {
                    this.#interactionEvents.delete(interactionKey);
                }
            }
            this.sequences.notify(entity, eventName);
            this.#current = previous;
            this.#flushEntityEvents();
        }
    }

    async dispatchBattleResponse(eventName, detail, battle) {
        const runtime = this.#runtime;
        const mapId = this.#map?.id;
        const version = battle.responseVersion;
        const participants = [...battle.responseRoster.player,
            ...battle.responseRoster.enemy];
        for (const member of participants) {
            const current = runtime === this.#runtime && this.#map?.id === mapId &&
                battle.responseVersion === version;
            if (! current) {
                return;
            }
            if (! member.scriptOwner || ! member.scriptDefaults) {
                continue;
            }
            const result = this.#battle.plan(member, battle, this.#world,
                { ...detail, name: eventName }, {
                    mapId, scopes: this.#scopes,
                    entityFor: member => this.#bindings.get(member?.parent) ?? false,
                    overlayHelpers: event => this.#overlayHelpers(event),
                    entities: { player: this.#bindings.get(this.#player) },
                    isValid: () => runtime === this.#runtime &&
                        this.#map?.id === mapId && battle.responseVersion === version,
                    helperContext: {
                        audio: this.#audioHelpers(),
                        inventory: this.inventory,
                        dialogue: this.#dialogueService({
                            entity: member.parent, leader: member,
                        }),
                        speech: this.#speechService({
                            entity: member.parent, member,
                        }),
                        overlays: this.overlays,
                        sprites: { change: (...args) => this.#changeSprite(...args) },
                        // Battle settlement may read live stats but must not
                        // mutate party state midway through resolution.
                        map: this.#mapHelpers(this.#map, true),
                    },
                });
            if (result?.suspended) {
                try {
                    await result.completion;
                    if (result.cancelled) {
                        return;
                    }
                } catch (error) {
                    // We report script errors in the adapter and keep battle mechanics moving.
                }
            }
        }
    }

    dispatchItem(itemId, eventName, actor, target, context = {}) {
        const contextName = typeof context === "string" ? context :
            context.name ?? context.context ?? "exploration";
        return this.#dispatchInventory(
            "item", itemId, eventName, actor, target, {
                context: contextName,
            }, null, contextName === "battle" ? context.battleSettlement : null);
    }

    evaluateMoveCanUse(moveId, actor, target, prospectiveTarget = target) {
        return this.evaluateItemCanUse(moveId, actor, target, "move", prospectiveTarget);
    }

    dispatchMove(moveId, eventName, actor, target, facts, effects, resolution) {
        return this.#dispatchInventory("move", moveId, eventName, actor, target,
            facts, { effects, resolution });
    }

    evaluateItemCanUse(itemId, actor, target, type = "item", prospectiveTarget = target) {
        type = type === "move" ? "move" : "item";
        const definition = type === "move" ? this.#world?.getMoveDefinition(itemId) :
            this.#world?.getItemDefinition(itemId);
        if (! definition) {
            return type !== "move";
        }
        const { program, diagnostics } =
            this.#world.getScriptProgram(definition);
        if (! program || diagnostics.length) {
            return false;
        }
        if (type === "move" && ! program.handlers.use?.instructions.length) return false;
        if (! program.handlers.canUse?.instructions.length) {
            return true;
        }
        const runtime = new BAStard.Runtime({
            randomSeed: 0,
            maxLoopIterations: 100,
            maxOperations: 5000,
            maxCallDepth: 16,
            maxStringLength: 4096,
            onPrint: () => {},
            onLog: () => {},
        });
        const moveTarget = type === "move" ? target : target ?? actor;
        const prospectiveChance = () => {
            if (type !== "move" || !definition.accuracyCheck || !prospectiveTarget ||
                typeof BattleSystem === "undefined" || !BattleSystem.isActiveBattleParticipant(actor) ||
                !actor.knowsMove?.(itemId)) return false;
            const action = BattleSystem.getEffectiveAction({ type: "learned move", actor, target: prospectiveTarget, moveId: itemId });
            const policy = BattleSystem.getEffectiveTargetPolicy(action, definition);
            if (BattleSystem.resolveMoveTarget(actor, prospectiveTarget, policy) !== prospectiveTarget) return false;
            return BattleSystem.getHitChance(actor, prospectiveTarget, definition);
        };
        const memberFacts = member => ({
            id: String(member?.scriptOwner?.id ?? member?.name ?? ""),
            type: String(member?.scriptDefaults?.id ?? member?.type ?? ""),
            name: String(member?.name ?? ""),
            hp: Number(member?.stats?.core?.hp ?? 0),
            maxHp: Number(member?.getEffectiveCoreStat?.("maxHp") ?? 0),
            alive: Boolean(member && ! member.isDead()),
            playerCharacter: member?.traits?.isPlayerCharacter === true,
        });
        try {
            const actorFacts = memberFacts(actor);
            const targetFacts = memberFacts(moveTarget);
            const actorReference = runtime.createScope("canUse:actor", {
                kind: "member", properties: actorFacts,
            });
            const targetReference = runtime.createScope("canUse:target", {
                kind: "member", properties: targetFacts,
            });
            const event = runtime.createScope("canUse:event", {
                kind: "event", properties: {
                    name: "canUse", itemId, moveId: type === "move" ? itemId : false,
                    actor: actorReference, target: moveTarget ? targetReference : false,
                    hitChance: prospectiveChance(),
                    accuracyChecked: false, attackConnected: false, hitResult: false, criticalHit: false,
                },
            });
            const owner = runtime.createScope(`item:${itemId}`, {
                kind: type, properties: { id: itemId },
            });
            const liveOwner = this.#runtime.getScopeReference(
                this.#key(type, itemId));
            if (liveOwner) {
                for (const [name, value] of Object.entries(
                    this.#runtime.inspect(liveOwner).variables
                )) {
                    if (["boolean", "number", "string"].includes(
                        typeof value)) {
                        runtime.set(owner, name, value);
                    }
                }
            } else {
                for (const [name, value] of Object.entries(
                    definition.variables ?? {}
                )) {
                    if (["boolean", "number", "string"].includes(
                        typeof value)) {
                        runtime.set(owner, name, value);
                    }
                }
            }
            const members = new Map([
                [actorReference, { ...actorFacts, combatant: actor }],
                [targetReference, { ...targetFacts,
                    combatant: moveTarget }],
            ]);
            const entityObjects = new Map();
            const snapshots = this.#snapshotContextualReferences(runtime, {
                entity: actor, actor, target: moveTarget,
            }, entityObjects);
            const memberReference = member => {
                const existing = [...members].find(([, facts]) => facts.combatant === member)?.[0];
                if (existing) return existing;
                const facts = memberFacts(member);
                const reference = runtime.createScope(`canUse:member:${members.size}`, { kind: "member", properties: facts });
                members.set(reference, { ...facts, combatant: member });
                return reference;
            };
            const result = runtime.run(program, "canUse", {
                owner,
                mapId: this.#map?.id,
                contextualReferences: snapshots.references,
                scopes: { event },
                helperContext: {
                    audio: this.#audioHelpers(),
                    battle: { property: (reference, property) =>
                        members.get(reference)?.[property] ?? false },
                    map: this.#mapHelpers(this.#map, true,
                        reference => members.get(reference)?.combatant, memberReference,
                        null, false, null, reference => entityObjects.get(reference), snapshots.referenceEntity),
                },
            });
            if (result.suspended || typeof result.value !== "boolean") {
                this.#output({ owner: `${type}:${itemId}`, event: "canUse", level: "error",
                    code: "CAN_USE_RESULT", message: "Can Use must return true or false." });
                return false;
            }
            return result.value;
        } catch (error) {
            this.#output({ owner: `${type}:${itemId}`, event: "canUse",
                level: "error", code: error.code ?? "CAN_USE",
                message: error.message, source: error.source });
            return false;
        }
    }

    dispatchEquipment(type, equipmentId, eventName, actor, position) {
        const hand = type === "ring" ? position : false;
        return this.#dispatchInventory(type, equipmentId, eventName, actor,
            actor, { equipmentId, equipmentType: type, hand });
    }

    #dispatchInventory(type, itemId, eventName, actor, target, facts = {}, move = null,
        battleSettlement = null) {
        const battlePresentation = Boolean(move || battleSettlement);
        const isActionCurrent = move?.resolution.isValid ?? battleSettlement?.isCurrent;
        const definition = type === "move" ? this.#world?.getMoveDefinition(itemId) :
            this.#world?.getInventoryDefinition(`${type}Definitions`, itemId);
        const kind = ["item", "move"].includes(type) ? type : "equipment";
        const key = kind !== "equipment" ? this.#key(type, itemId) :
            this.#key(kind, type, itemId);
        const entity = actor?.parent;
        const canDispatch = definition && this.#bindings.has(entity) &&
            entity.isActive && entity.isAlive;
        if (! canDispatch) {
            return null;
        }
        const mapId = this.#map.id;
        const previous = this.#current;
        this.#current = { owner: `${type}:${itemId}`, event: eventName };
        const temporary = [];
        try {
            for (const record of this.#records.values()) {
                if (this.#runtime.exists(record.reference)) {
                    this.#runtime.updateProperties(record.reference,
                        this.#facts(record.object, record.name));
                }
            }
            const { program, diagnostics } =
                this.#world.getScriptProgram(definition);
            if (! program) {
                for (const diagnostic of diagnostics) {
                    this.#emit("error", diagnostic.message, diagnostic.code);
                }
                return null;
            }
            if (! program.handlers[eventName]?.instructions.length) {
                return null;
            }
            const members = new Map();
            const references = new Map();
            for (const member of new Set([actor, target ?? actor, ...(facts.initialTarget ? [facts.initialTarget] : [])])) {
                const facts = {
                    id: String(member.scriptOwner?.id ?? member.name),
                    type: String(member.scriptDefaults?.id ?? member.type ?? ""),
                    name: String(member.name),
                    hp: Number(member.stats.core.hp),
                    maxHp: Number(member.getEffectiveCoreStat("maxHp")),
                    alive: ! member.isDead(),
                    playerCharacter:
                        member.traits?.isPlayerCharacter === true,
                };
                const reference = move ? this.#battle.reference(member) : this.#runtime.createScope(
                    this.#key("useMember", ++this.#sequence), {
                        kind: "member", properties: facts,
                    }
                );
                if (! move) temporary.push(reference);
                members.set(reference, { ...facts, combatant: member });
                references.set(member, reference);
            }
            const event = this.#runtime.createScope(
                this.#key("event", ++this.#sequence), {
                    kind: "event", properties: {
                        name: eventName,
                        ...(type === "item" ? { itemId } : {}),
                        ...facts,
                        ...(move && { initialTarget: references.get(facts.initialTarget) ?? false }),
                        actor: references.get(actor),
                        target: references.get(target ?? actor),
                        entity: this.#bindings.get(entity),
                        targetEntity: this.#bindings.get((target ?? actor).parent)
                            ?? false,
                    },
                }
            );
            temporary.push(event);
            const owner = this.#scope(key, kind,
                definition, definition.name);
            return this.#run(program, eventName, {
                owner, mapId: this.#map.id,
                contextualReferences: {
                    entity: this.#bindings.get(entity) ?? false,
                    actor: this.#bindings.get(actor.parent) ?? false,
                    target: this.#bindings.get((target ?? actor).parent) ?? false,
                },
                ...(isActionCurrent && { isValid: () => this.#map?.id === mapId && isActionCurrent() }),
                scopes: { ...this.#scopes, event },
                entities: { player: this.#bindings.get(this.#player) },
                helperContext: {
                    origin: { ...this.#current }, audio: this.#audioHelpers(),
                    ...(move && { speech: this.#speechService({ entity, member: actor }),
                        dialogue: this.#dialogueService({ entity, leader: actor }), moveEffects: { apply: (reference, amount, mode) =>
                        eventName === "use" && move.effects.apply(members.get(reference)?.combatant, amount, mode) } }),
                    overlays: battlePresentation && typeof BattleSystem !== "undefined" && ! BattleSystem.animationsEnabled
                        ? this.#skippedBattleOverlays() : this.#overlayHelpers(event, battlePresentation),
                    sprites: { change: (...args) => this.#changeSprite(...args) },
                    map: this.#mapHelpers(this.#map, Boolean(move),
                        reference => members.get(reference)?.combatant, null, actor, Boolean(move && eventName === "use"),
                        null, null, null, move?.resolution.allowsMutation, move?.resolution.recordMutation),
                    battle: { property: (reference, property) =>
                        members.get(reference)?.[property] ?? false },
                    equipment: this.#equipmentService(reference =>
                        members.get(reference)?.combatant ?? null),
                },
            });
        } catch (error) {
            this.#emit("error", error.message, error.code ?? "DISPATCH_ERROR");
            if (move) throw error;
            return null;
        } finally {
            for (const reference of temporary) {
                this.#releaseScope(reference);
            }
            this.#current = previous;
            this.#flushEntityEvents();
        }
    }

    #releaseScope(reference) {
        const held = this.#heldScopes.get(reference);
        if (held) {
            held.release = true;
        } else if (this.#runtime.exists(reference)) {
            this.#runtime.destroy(reference);
        }
    }

    #dialogueService(data) {
        return {
            present: (message, options, descriptions) => this.dialogue.present(
                message, options, false, data, descriptions
            ),
            input: message => this.dialogue.input(message),
        };
    }

    #speechService(data = {}) {
        return {
            say: (message, definitionId, commandContext) => {
                const entity = data.entity;
                const requested = definitionId
                    ? entity?.party?.find(member =>
                        member.isActive !== false &&
                        member.type === definitionId) ?? null
                    : null;
                const speaker = definitionId
                    ? requested
                    : data.member ?? entity?.leader ?? null;
                if (! speaker || typeof speaker.say !== "function") {
                    this.#output({
                        ...commandContext.origin,
                        level: "warn",
                        code: "SPEAKER_NOT_FOUND",
                        source: commandContext.source,
                        message: definitionId
                            ? `No active party member uses definition ` +
                                `'${definitionId}'.`
                            : "The script has no party-member speaker.",
                    });
                    return Promise.resolve(false);
                }

                let resolveCompletion;
                let settled = false;
                const completion = new Promise(resolve => {
                    resolveCompletion = resolve;
                });
                const finish = value => {
                    if (! settled) {
                        settled = true;
                        resolveCompletion(value);
                    }
                };
                completion.cancel = () => {
                    if (settled) return;
                    if (typeof SpeechSynthesizer !== "undefined") {
                        SpeechSynthesizer.stop();
                    }
                    if (typeof Portrait !== "undefined") {
                        Portrait.hide();
                    }
                    finish(false);
                };
                try {
                    speaker.say(message, true, () => finish(true), {
                        onSpeechError: error => {
                            this.#output({
                                ...commandContext.origin,
                                level: "error",
                                code: error?.code ?? "SPEECH_SYNTHESIS",
                                source: commandContext.source,
                                message: error?.message ??
                                    "Speech synthesis failed.",
                            });
                            finish(false);
                        },
                    });
                } catch (error) {
                    this.#output({
                        ...commandContext.origin,
                        level: "error",
                        code: "SPEECH_FAILED",
                        source: commandContext.source,
                        message: error.message,
                    });
                    finish(false);
                }
                return completion;
            },
        };
    }

    #run(program, eventName, context) {
        const runtime = this.#runtime;
        const inherited = context.eventCause ?? this.#activeInvocation;
        // A synchronous host boundary can change maps while its sender is
        // still unwinding. Fresh lifecycle work must start a fresh cascade.
        const cause = inherited?.runtime === runtime && inherited.visitId === this.#visit?.id
            ? inherited : null;
        const chain = cause?.chain ?? [];
        const cascade = cause?.cascade ?? { remaining: BAStardEventBridge.maximumEventsPerCascade, reported: new Set() };
        const label = `${context.helperContext?.origin?.owner ?? "script"}.${eventName}`;
        const cycle = chain.some(entry => entry.owner === context.owner && entry.event === eventName);
        const code = cycle ? "EVENT_CYCLE" : chain.length >= BAStardEventBridge.maximumEventAncestryDepth
            ? "EVENT_ANCESTRY_LIMIT" : cascade.remaining <= 0 ? "EVENT_CASCADE_LIMIT" : null;
        if (code) {
            if (!cascade.reported.has(code)) {
                cascade.reported.add(code);
                this.#output({ ...context.helperContext?.origin, level: "warn", code,
                    message: `Event rejected (${code}): ${[...chain.map(entry => entry.label), label].join(" → ")}` });
            }
            return null;
        }
        --cascade.remaining;
        const invocation = { runtime, visitId: this.#visit?.id, cascade, chain: Object.freeze([...chain,
            Object.freeze({ owner: context.owner, event: eventName, label })]) };
        // Only synchronous execution installs this value. Each helper closure
        // carries its own invocation so resumed scripts never borrow a global
        // stack from another suspended or independent engine event.
        const withinInvocation = operation => {
            const previous = this.#activeInvocation;
            this.#activeInvocation = invocation;
            try { return operation(); } finally { this.#activeInvocation = previous; }
        };
        const entityFor = reference => {
            if (!runtime.exists(reference)) return false;
            if (runtime.inspect(reference).kind === "entity") return reference;
            return this.#bindings.get(this.#resolveMember(reference)?.parent) ?? false;
        };
        const event = context.scopes.event;
        context = { ...context, contextualReferences: context.contextualReferences ?? {
            entity: entityFor(runtime.get(event, "entity")),
            actor: entityFor(runtime.get(event, "actor")),
            target: entityFor(runtime.get(event, "targetEntity")) || entityFor(runtime.get(event, "target")),
        } };
        const cancellationScopes = ["actor", "target", "entity", "targetEntity",
            "requester"].map(name => runtime.get(context.scopes.event, name))
            .filter(reference => runtime.exists(reference));
        const entity = [...this.#bindings].find(
            ([entity, reference]) => reference === context.owner
        )?.[0];
        const member = this.#resolveMember(context.owner);
        const map = this.#map, visitId = this.#visit?.id;
        let sequence = null;
        const ensureSequence = () => sequence ??= this.sequences.open({
            map, visitId, ownerId: context.helperContext?.origin?.owner ?? "script", ownerEntity: entity ?? member?.parent,
            player: this.#player,
            valid: () => runtime === this.#runtime && map === this.#map && visitId === this.#visit?.id &&
                runtime.exists(context.owner) && (!entity || entity.isActive && entity.isAlive && !entity.pendingScriptRemoval),
            resolve: reference => [...this.#bindings].find(([actor, bound]) => bound === reference &&
                actor.isActive && actor.isAlive && !actor.pendingScriptRemoval && map.entities.includes(actor))?.[0] ?? null,
            interrupted: () => typeof BattleSystem !== "undefined" && (BattleSystem.isActive || BattleSystem._endingResponse),
            paused: () => (typeof document !== "undefined" && document.hidden === true) ||
                (typeof Modal !== "undefined" && Modal.isOpen()) ||
                this.dialogue.inputLocked || Boolean(this.menus?.inputLocked),
            acquireLock: owner => typeof GameControl === "undefined" ? null : GameControl.acquireInputLock(owner),
            changed: () => { this.updateSightPerception(); this.#onAppearanceChange(); },
            report: diagnostic => this.#output({...context.helperContext?.origin, ...diagnostic}),
        });
        const ownOverlay = (name, args) => {
            const adapter = context.helperContext?.overlays;
            if (sequence && ["flashSprite", "transitionEffect", "pulseEffect", "shake"].includes(name)) {
                const owned = this.overlays.ownTransient(name, args);
                this.sequences.own(sequence, owned.cancel);
                return owned.value;
            }
            if (sequence && ["play", "playRequest", "playUntilCue"].includes(name)) {
                args[args.length - 1] = {...args.at(-1), playbackTimeoutMs: 30000};
            }
            const result = adapter?.[name]?.(...args);
            if (sequence && result?.cancel) this.sequences.own(sequence, () => result.cancel());
            return result;
        };
        const pricingErrors = new Set();
        const reportPricingError = error => {
            const key = `${error.code}:${error.message}`;
            if (pricingErrors.has(key)) {
                return;
            }
            pricingErrors.add(key);
            this.#output({ ...context.helperContext?.origin, level: "error",
                message: error.message, code: error.code ?? "PRICING_ERROR",
                source: error.source });
        };
        let helperContext;
        const price = (functionName, details) => {
            const result = runtime.evaluateFunction(program, functionName, [
                details.action,
                details.category,
                details.definitionId,
                details.basePrice,
                details.listedPrice,
                details.customer,
            ], {
                ...context, cancellationScopes,
                executionBudget: this.#map?._movementBudget, helperContext,
            });
            return result.value;
        };
        const questOrigin = () => {
            const actor = entity ?? member?.parent ?? null;
            const coordinates = actor ?? this.#player;
            return map ? {
                regionId: map.regionId ?? null,
                mapId: map.id,
                entityId: actor?.placementId ?? actor?.runtimeEntityId ?? null,
                x: Number.isSafeInteger(coordinates?.x) ? coordinates.x : null,
                y: Number.isSafeInteger(coordinates?.y) ? coordinates.y : null,
            } : null;
        };
        const manager = this.#questManager;
        helperContext = {
            ...context.helperContext,
            quests: manager ? {
                begin: id => manager.begin(id, questOrigin()),
                complete: id => manager.complete(id),
                fail: id => manager.fail(id),
                getStatus: id => manager.getStatus(id),
                getProperty: (id, property) => manager.getProperty(id, property),
                setProperty: (id, property, value) =>
                    manager.setProperty(id, property, value),
                increment: (id, property, amount) =>
                    manager.incrementProperty(id, property, amount),
            } : null,
            map: context.helperContext?.map && Object.fromEntries(Object.entries(context.helperContext.map)
                .map(([name, operation]) => [name, typeof operation === "function"
                    ? (...args) => withinInvocation(() => operation(...args)) : operation])),
            audio: context.helperContext?.audio && Object.fromEntries(Object.entries(context.helperContext.audio)
                .map(([name, operation]) => [name, (...args) => withinInvocation(() => operation(...args))])),
            sequences: {
                setMovementAllowance: (actor, steps) => this.sequences.setMovementAllowance(ensureSequence(), actor, steps),
                removeEntityAfter: reference => {
                    const session = ensureSequence(), actor = session.context.resolve(reference);
                    if (!actor || actor === session.context.player || session.requests.size >= BAStardSequenceService.maximumTasks) return false;
                    this.sequences.own(session, () => {
                        helperContext.map.removeEntity(reference);
                        // Cancellation may originate from the scheduler or host,
                        // with no interpreter boundary left to drain Remove.
                        if (this.#runningScripts === 0) this.#flushEntityEvents();
                    });
                    return true;
                },
                move: (actor, kind, value, cadence, timeout) => this.sequences.startMovement(ensureSequence(), actor, {kind, value}, cadence, timeout),
                track: (target, cadence, timeout) => this.sequences.track(ensureSequence(), target, cadence, timeout),
                face: target => this.sequences.face(ensureSequence(), target),
                lock: () => this.sequences.lock(ensureSequence()), unlock: () => this.sequences.unlock(ensureSequence()),
                wait: task => this.sequences.wait(ensureSequence(), task),
                outcome: task => sequence ? this.sequences.outcome(sequence, task) : false,
                cancelTask: task => this.sequences.cancelTask(ensureSequence(), task),
                waitEvent: (name, timeout) => this.sequences.waitEvent(ensureSequence(), name, timeout),
                cancel: () => { this.sequences.close(ensureSequence()); return Promise.resolve("cancelled"); },
            },
            overlays: context.helperContext?.overlays && Object.fromEntries(Object.keys(context.helperContext.overlays)
                .map(name => [name, (...args) => withinInvocation(() => ownOverlay(name, args))])),
            inventory: this.inventory,
            saves: context.helperContext?.saves ?? this.saves,
            equipment: context.helperContext?.equipment ??
                this.#equipmentService(),
            dialogue: context.helperContext?.dialogue ?? this.#dialogueService({ entity }),
            speech: context.helperContext?.speech ?? this.#speechService({
                entity: entity ?? member?.parent ?? null,
                member,
            }),
            commerce: {
                open: (owner, counterparty, sellingRate, buyingRate,
                    pricingFunction, commandContext) => Promise.resolve().then(
                    () => this.menus?.openTrade({
                        owner,
                        counterparty,
                        sellingRate,
                        buyingRate,
                        inventory: this.inventory,
                        requestQuantity: message =>
                            this.dialogue.input(message),
                        price: pricingFunction
                            ? details => price(pricingFunction, details)
                            : null,
                        onPriceError: reportPricingError,
                        transactionContext: {
                            origin: commandContext.origin,
                            source: commandContext.source,
                            helper: "trade with",
                        },
                    }, { entity }) ?? "failed"
                ),
            },
            menus: {
                playPortrait: name => this.menus?.playPortrait(name),
                open: (definition, onDismiss) => {
                    return this.menus?.open(definition, { entity }, onDismiss);
                },
            },
        };
        let result;
        ++this.#runningScripts;
        try {
            result = withinInvocation(() => runtime.run(program, eventName, {
                ...context, cancellationScopes,
                executionBudget: this.#map?._movementBudget,
                helperContext,
                onBoundary: () => {
                    if (sequence && result) sequence.cancelInvocation = () => result.cancel();
                    if (runtime === this.#runtime && this.#runningScripts === 0) {
                        this.#flushEntityEvents();
                    }
                },
                isValid: () => {
                    const binding = [...this.#bindings.entries()].find(
                        ([entity, reference]) => reference === context.owner);
                    return (!sequence || sequence.active) && (context.isValid?.() ?? true) && runtime === this.#runtime &&
                        runtime.exists(context.owner) &&
                        (! binding || binding[0].isActive && binding[0].isAlive);
                },
            }));
        } catch (error) {
            this.sequences.close(sequence, "failed");
            throw error;
        } finally {
            --this.#runningScripts;
            if (this.#runningScripts === 0) {
                this.#flushQuestEvents();
                this.#flushEntityEvents();
            }
        }
        if (! result.suspended) {
            this.sequences.close(sequence);
            return result;
        }
        if (sequence) sequence.cancelInvocation = () => result.cancel();
        const references = [event, runtime.get(event, "initialTarget"), runtime.get(event, "actor"),
            runtime.get(event, "target")].filter(reference =>
            runtime.exists(reference) &&
            ["event", "member"].includes(runtime.inspect(reference).kind));
        const held = references.map(reference => {
            const record = { reference, release: false };
            this.#heldScopes.set(reference, record);
            return record;
        });
        const finish = error => {
            this.sequences.close(sequence, error ? "failed" : "cancelled");
            if (error) {
                this.#output({ ...context.helperContext.origin, level: "error",
                    message: error.message, code: error.code ?? "DISPATCH_ERROR",
                    source: error.source });
            }
            for (const record of held) {
                this.#heldScopes.delete(record.reference);
                for (const [key, reference] of this.#interactionEvents) {
                    if (reference === record.reference) {
                        this.#interactionEvents.delete(key);
                    }
                }
                if (record.release && runtime.exists(record.reference)) {
                    runtime.destroy(record.reference);
                }
            }
        };
        result.completion.then(() => finish(), finish);
        return result;
    }

    #skippedBattleOverlays() {
        return { play: id => Promise.resolve(this.#world.getViewportOverlayDefinition(id) ? "completed" : "failed"),
            playUntilCue: (id, cue) => Promise.resolve(this.#world.getViewportOverlayDefinition(id)
                ?.cues?.some(entry => entry.event === cue) ? "cue" : "failed"), stop: () => true,
            showSprite: () => true, hideSprite: () => true, flashSprite: () => true,
            transitionEffect: () => Promise.resolve(true), pulseEffect: () => Promise.resolve(true),
            shake: () => Promise.resolve(true) };
    }

    #overlayHelpers(event, battlePresentation = false) {
        const request = (id, context, start) => {
                const definition = this.#world.getViewportOverlayDefinition(id);
                if (! definition) {
                    return start(null, context);
                }
                const { program, diagnostics } = this.#world.getScriptProgram(
                    definition);
                for (const diagnostic of diagnostics) {
                    this.#output({ ...diagnostic, level: "error" });
                }
                const property = name => this.#runtime.get(event, name);
                const entityReference = reference =>
                    [...this.#bindings.values()].includes(reference)
                        ? reference : false;
                const nested = this.#runtime.has(event, "requester");
                const actorReference = property("actor");
                const actorMember = this.#resolveMemberEntity(actorReference);
                const actor = entityReference(actorReference) ||
                    this.#bindings.get(actorMember) ||
                    (this.#runtime.exists(actorReference) &&
                        this.#runtime.inspect(actorReference).kind === "member"
                        ? entityReference(property("entity")) : false);
                const request = {
                    // Battle media cues are presentation checkpoints. Gameplay and RNG
                    // belong to Move use/afterUse so skipping video cannot skip effects.
                    program: battlePresentation ? null : program, mapId: this.#map.id,
                    runtime: this.#runtime, visitId: this.#visit?.id, eventCause: this.#activeInvocation,
                    requester: nested ? property("requester") : context.owner,
                    requesterName: property("requesterName") ||
                        context.origin?.owner || "",
                    actor: actor || false,
                    target: entityReference(property("targetEntity") ||
                        property("target") || context.owner),
                    entity: entityReference(property("entity") || context.owner),
                };
                return start(definition, { ...context,
                    ...(battlePresentation && { playbackTimeoutMs: 30000 }),
                    overlayRequest: request });
        };
        return {
            stop: () => this.overlays.stop(),
            play: (id, context) => request(id, context,
                (definition, next) => this.overlays.playRequest(id, next)),
            playUntilCue: (id, cue, context) => request(id, context,
                (definition, next) =>
                    this.overlays.playUntilCue(id, cue, next)),
            showSprite: id => this.overlays.showSprite(id),
            hideSprite: id => this.overlays.hideSprite(id),
            flashSprite: (...args) => this.overlays.flashSprite(...args),
            transitionEffect: (...args) =>
                this.overlays.transitionEffect(...args),
            pulseEffect: (...args) =>
                this.overlays.pulseEffect(...args),
            shake: (...args) => this.overlays.shake(...args),
        };
    }

    #audioHelpers() {
        return {
            playSound: (...args) => this.audio.playSound(...args),
            emitSound: (...args) => this.emitSound(...args),
            emitRepeatingSound: (...args) =>
                this.emitRepeatingSound(...args),
            stopSpatialSound: (...args) =>
                this.stopSpatialSound(...args),
            playMusic: (...args) => this.audio.playMusic(...args),
            pauseMusic: (...args) => this.audio.pauseMusic(...args),
            resumeMusic: (...args) => this.audio.resumeMusic(...args),
            stopMusic: (...args) => this.audio.stopMusic(...args),
            isPerformanceActive: id => this.audio.isPerformanceActive(id),
            playSoundPerformance: (id, spriteId, volume, suppressMusic,
                context) => {
                const shown = spriteId &&
                    this.overlays.showTransientSprite(spriteId);
                const performance = this.audio.playSoundPerformance(
                    id, volume, suppressMusic, context
                );
                const cleanup = () => {
                    if (shown) {
                        this.overlays.hideTransientSprite(spriteId);
                    }
                };
                const completion = performance.then(outcome => {
                    cleanup();
                    return outcome;
                }, error => {
                    cleanup();
                    throw error;
                });
                completion.cancel = () => performance.cancel?.();
                return completion;
            },
        };
    }

    #dispatchOverlay(detail, request) {
        const definition = this.#world?.getViewportOverlayDefinition(
            detail.overlayId);
        const canDispatch = definition && request?.program &&
            request.runtime === this.#runtime &&
            request.mapId === this.#map?.id &&
            request.visitId === this.#visit?.id &&
            request.program.handlers[detail.event]?.instructions.length;
        if (! canDispatch) {
            return;
        }
        const previous = this.#current;
        this.#current = { owner: `viewportOverlay:${detail.overlayId}`,
            event: detail.event };
        let event;
        try {
            const liveReference = reference => {
                if (! this.#runtime.exists(reference)) {
                    return false;
                }
                const binding = [...this.#bindings.entries()].find(
                    ([entity, bound]) => bound === reference);
                const inactiveEntity = binding &&
                    (! binding[0].isActive || ! binding[0].isAlive);
                return inactiveEntity ? false : reference;
            };
            for (const record of this.#records.values()) {
                if (this.#runtime.exists(record.reference)) {
                    this.#runtime.updateProperties(record.reference,
                        this.#facts(record.object, record.name));
                }
            }
            const owner = this.#scope(this.#key("overlay", definition.id),
                "overlay", definition, definition.name);
            event = this.#runtime.createScope(
                this.#key("event", ++this.#sequence), {
                    kind: "event", properties: {
                        name: detail.event, overlayId: detail.overlayId,
                        startMs: detail.cue.startMs,
                        mediaTimeMs: detail.mediaTime * 1000,
                        cueLatenessMs: detail.cueLatenessMs,
                        requester: liveReference(request.requester),
                        requesterName: request.requesterName,
                        actor: liveReference(request.actor),
                        target: liveReference(request.target),
                        entity: liveReference(request.entity),
                    },
                }
            );
            this.#run(request.program, detail.event, {
                owner, mapId: this.#map.id,
                eventCause: request.eventCause,
                scopes: { ...this.#scopes, event },
                entities: { player: this.#bindings.get(this.#player) },
                helperContext: {
                    origin: { ...this.#current }, audio: this.#audioHelpers(),
                    overlays: this.#overlayHelpers(event),
                    sprites: { change: (...args) => this.#changeSprite(...args) },
                    map: this.#mapHelpers(this.#map, false, null, null,
                        [...this.#bindings].find(([, reference]) =>
                            reference === liveReference(request.actor))?.[0]),
                },
            });
        } catch (error) {
            this.#emit("error", error.message, error.code ?? "DISPATCH_ERROR");
        } finally {
            if (event) {
                this.#releaseScope(event);
            }
            this.#current = previous;
        }
    }

    #changeSprite(operation, reference, spriteId, context) {
        const origin = { ...context.origin, source: context.source,
            helper: `${operation} sprite` };
        const entity = [...this.#bindings].find(
            ([object, bound]) => bound === reference && object.isActive &&
                object.isAlive && object.gameMap === this.#map
        )?.[0];
        if (! entity || ! this.#world.getSpriteDefinition(spriteId)) {
            this.#output({ ...origin, level: "warn", code: "SPRITE_REQUEST",
                message: ! entity ? "Sprite target is unavailable." :
                    `Unknown sprite '${spriteId}'.` });
            return false;
        }
        const spriteIds = entity.spriteIds ?? [];
        entity.spriteIds = operation === "set" ? [spriteId] :
            operation === "add" ? [...new Set([...spriteIds, spriteId])] :
                spriteIds.filter(id => id !== spriteId);
        const key = entity === this.#player ? this.#key("player") :
            this.#entityKey(entity);
        this.#spriteOverrides.set(key, [...entity.spriteIds]);
        this.#onAppearanceChange();
        return true;
    }

    inspectOverlay(overlayId) {
        const record = this.#records.get(this.#key("overlay", overlayId));
        return record ? this.#runtime.inspect(record.reference) : null;
    }

    inspectEntity(mapId, placementId) {
        const record = this.#records.get(this.#key("entity", mapId, placementId));
        return record ? this.#runtime.inspect(record.reference) : null;
    }

    inspectRuntimeEntity(runtimeEntityId) {
        const record = this.#records.get(this.#key(
            "runtimeEntity", runtimeEntityId
        ));
        return record ? this.#runtime.inspect(record.reference) : null;
    }
}
