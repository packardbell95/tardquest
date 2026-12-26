"use strict";

/** One cancellable timer for movement deadlines and presentation on the active map. */
const MapEntityRealtimeMovementHandler = {
    _timerId: null,
    _gameMap: null,
    _entries: new Map(), // Object identity distinguishes successive incarnations.
    _poses: new Map(),
    _session: 0,
    _running: false,
    _paused: false,
    heartbeatMs: 25,
    animationsEnabled: true,
    now: () => performance.now(),
    schedule: (callback, delay) => setTimeout(callback, delay),
    unschedule: id => clearTimeout(id),

    canMove() { return true; },

    // Hosts call this on visibility/preview suspension even if timers are
    // throttled before the next heartbeat can observe the simulation gate.
    suspend() {
        this._paused = true;
        this._clearPoseOverrides();
    },

    start(gameMap) {
        if (this._gameMap === gameMap) {
            if (this._generation !== (gameMap.movementGeneration ?? 0)) {
                this._generation = gameMap.movementGeneration ?? 0;
                this._entries.clear();
                this._clearPoseOverrides();
            }
            this._sync(this.now());
            return;
        }
        this.stop();
        if (!(gameMap instanceof GameMap)) throw new TypeError("Expected a GameMap.");
        this._gameMap = gameMap;
        this._generation = gameMap.movementGeneration ?? 0;
        this._paused = !this.canMove() || !gameMap.canRunMovement();
        this._sync(this.now());
        this._arm();
    },

    stop() {
        ++this._session;
        if (this._timerId !== null) this.unschedule(this._timerId);
        this._timerId = null;
        this._gameMap?.cancelMovement();
        this._gameMap = null;
        this._entries.clear();
        this._clearPoseOverrides();
    },

    _clearPose(entity) {
        if (!this._poses.delete(entity)) return false;
        SceneRenderer.clearEntityPoseOverride(entity.id);
        return true;
    },

    _clearPoseOverrides() {
        for (const entity of this._poses.keys()) this._clearPose(entity);
    },

    _sync(now) {
        const live = new Set(this._gameMap.entities.filter(entity =>
            entity.isActive && entity.isAlive && !entity.pendingScriptRemoval &&
            entity.isRealtime && GameMap.isValidMovementInterval(entity.realtimeIntervalMs)));
        let changed = false;
        for (const entity of this._entries.keys()) {
            if (!live.has(entity)) {
                this._entries.delete(entity);
                changed = this._clearPose(entity) || changed;
            }
        }
        for (const entity of live) {
            const intervalMs = entity.realtimeIntervalMs;
            if (this._entries.get(entity)?.intervalMs !== intervalMs) {
                this._entries.set(entity, {intervalMs, nextDueMs: now + intervalMs});
                changed = this._clearPose(entity) || changed;
            }
        }
        return changed;
    },

    _arm() {
        if (!this._gameMap || this._timerId !== null || this._running) return;
        const session = this._session;
        const now = this.now();
        let delay = this.heartbeatMs;
        if (!this._paused) {
            for (const entry of this._entries.values()) delay = Math.min(delay, Math.max(entry.nextDueMs, entry.retryAtMs ?? 0) - now);
            for (const pose of this._poses.values()) delay = Math.min(delay, pose.untilMs - now);
        }
        this._timerId = this.schedule(() => {
            if (session !== this._session) return;
            this._timerId = null;
            this._tick();
            this._arm();
        }, Math.max(1, delay));
    },

    _tick() {
        const gameMap = this._gameMap;
        if (!gameMap || this._running) return;
        const session = this._session;
        const generation = gameMap.movementGeneration ?? 0;
        const current = () => this._gameMap === gameMap && this._session === session &&
            (gameMap.movementGeneration ?? 0) === generation;
        const now = this.now();
        let changed = this._sync(now);
        if (this._generation !== generation) {
            this._generation = generation;
            this._clearPoseOverrides();
            for (const entry of this._entries.values()) entry.nextDueMs = now + entry.intervalMs;
            changed = true;
        }
        if (!this.canMove() || !gameMap.canRunMovement()) {
            this._paused = true;
            this._clearPoseOverrides();
            for (const entry of this._entries.values()) entry.nextDueMs = now + entry.intervalMs;
            return;
        }
        if (this._paused) {
            this._paused = false;
            for (const entry of this._entries.values()) entry.nextDueMs = now + entry.intervalMs;
        }
        for (const [entity, pose] of this._poses) {
            if (!this.animationsEnabled || pose.untilMs <= now) changed = this._clearPose(entity) || changed;
        }
        const due = [...this._entries].filter(([, entry]) => entry.nextDueMs <= now && (entry.retryAtMs ?? 0) <= now)
            .sort(([a, first], [b, second]) => first.nextDueMs - second.nextDueMs ||
                (String(a.placementId ?? a.id) < String(b.placementId ?? b.id) ? -1 :
                    String(a.placementId ?? a.id) > String(b.placementId ?? b.id) ? 1 : a.id - b.id));
        if (!due.length) {
            if (changed && current()) render();
            return;
        }
        this._running = true;
        try {
            const previous = new Map(due.map(([entity]) => [entity, {x: entity.x, y: entity.y}]));
            for (const [entity] of due) this._clearPose(entity);
            const results = gameMap.moveRealtimeEntities(due.map(([entity]) => entity), {ordered: true});
            if (!current()) return;

            // An opportunity may have started a battle or opened a modal.
            // Do not reinstall halfway poses after the host suspended us.
            if (this._paused || !this.canMove() ||
                !gameMap.canRunMovement()) {
                this.suspend();
                this._sync(now);
                if (current()) {
                    render();
                }
                return;
            }
            for (const [entity, entry] of due) {
                // Unattempted actors retain their earlier deadline, so bounded
                // batches cannot starve them behind the next faster actor.
                const actorResults = results.filter(result => result.actorRuntimeId !== undefined
                    ? result.actorRuntimeId === entity.id : result.actorId === (entity.placementId ?? entity.id));
                if (actorResults.length || !entity.prepareScriptMovement ||
                    entity.movementDisabled || entity.scriptedMovementOwner ||
                    entity.isStunned?.() || entity._movementTurnDebug?.allowance === 0) {
                    const next = entry.nextDueMs + entry.intervalMs;
                    entry.nextDueMs = next > now ? next : now + entry.intervalMs;
                    delete entry.retryAtMs;
                } else entry.retryAtMs = now + this.heartbeatMs;
                if (!this.animationsEnabled || !entity.isActive || !entity.isAlive) continue;
                const committed = actorResults.filter(result =>
                    ["moved", "arrived"].includes(result.kind) && result.stepConsumed);
                // Multi-step routes may turn corners; never draw their chord.
                if (committed.length !== 1) continue;
                const from = previous.get(entity);
                if (entity.x === from.x && entity.y === from.y) continue;
                SceneRenderer.setEntityPoseOverride(entity.id, {
                    x: (from.x + entity.x) / 2, y: (from.y + entity.y) / 2,
                });
                this._poses.set(entity, {untilMs: now + entry.intervalMs / 2});
            }
            this._sync(now);
            if (current()) render();
        } finally {
            this._running = false;
        }
    },
};
