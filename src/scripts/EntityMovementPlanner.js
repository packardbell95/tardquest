"use strict";

const EntityMovementPlanner = {
    // Separate bounds for physical opportunities and all BAStard work invoked
    // by a movement tick (including reactions). Neither advances GameplayClock.
    maxAttemptsPerTick: 256,
    maxScriptOperationsPerTick: 100000,

    stableOrder(entities) {
        return [...entities].sort((a, b) => {
            const first = String(a.placementId ?? a.id);
            const second = String(b.placementId ?? b.id);
            return first < second ? -1 : first > second ? 1 : a.id - b.id;
        });
    },

    runTurn(gameMap, entities, { source = "turn", destination, opportunities, ordered = false, isCurrent = () => true } = {}) {
        if (gameMap._movementBudget) return [];
        const generation = gameMap.movementGeneration ?? 0;
        const budget = { remaining: this.maxScriptOperationsPerTick };
        const results = [];
        const active = () => (gameMap.movementGeneration ?? 0) === generation &&
            gameMap.canRunMovement();
        const eligible = entity => active() && entity.isActive && entity.isAlive &&
            ! entity.pendingScriptRemoval && ! entity.movementDisabled && isCurrent() &&
            (source === "sequence" || !entity.scriptedMovementOwner) &&
            gameMap.entities.includes(entity);
        gameMap._movementBudget = budget;
        let attempts = 0;
        let exceeded = false;
        try {
            const turns = [];
            // Freeze every participant before any actor can react to a step.
            for (const entity of ordered ? entities : this.stableOrder(entities)) {
                if (! eligible(entity) || entity.isStunned?.()) continue;
                if (budget.remaining <= 0 || turns.length >= this.maxAttemptsPerTick) {
                    exceeded = true;
                    break;
                }
                --budget.remaining;
                const allowance = opportunities ?? (entity.resolveMovementAllowance?.(gameMap) ??
                    entity.movesPerTurn ?? 1);
                turns.push({ entity, remaining: Number.isSafeInteger(allowance) &&
                    allowance >= 0 ? allowance : 0, route: null, goal: null, occupancy: [] });
                entity._movementTurnDebug = {source, allowance: turns.at(-1).remaining, remaining: turns.at(-1).remaining};
            }
            while (active() && turns.some(turn => turn.remaining > 0)) {
                for (const turn of turns) {
                    if (! turn.remaining) continue;
                    if (attempts >= this.maxAttemptsPerTick || budget.remaining <= 0) {
                        exceeded = true;
                        break;
                    }
                    --turn.remaining;
                    turn.entity._movementTurnDebug.remaining = turn.remaining;
                    ++attempts;
                    --budget.remaining;
                    const result = this.executeStep(gameMap, turn, {
                        source, destination, eligible: () => eligible(turn.entity) &&
                            budget.remaining > 0,
                    });
                    results.push(result);
                    if (active() && budget.remaining > 0) gameMap.onMovementOpportunityResolved?.(result);
                    if (["cancelled", "arrived"].includes(result.kind)) turn.remaining = 0;
                    if (! active()) break;
                }
                if (exceeded) break;
            }
            exceeded ||= budget.remaining <= 0;
        } finally {
            for (const entity of entities) if (entity._movementTurnDebug) entity._movementTurnDebug.remaining = 0;
            delete gameMap._movementBudget;
        }
        if (exceeded) {
            const diagnostic = { code: "MOVEMENT_BUDGET", level: "warn",
                message: "Movement tick execution budget exceeded; remaining opportunities cancelled." };
            gameMap.onMovementDiagnostic?.(diagnostic);
            if (! gameMap.onMovementDiagnostic) console.warn(diagnostic.message);
        }
        return results;
    },

    obstruction(gameMap, entity, coordinate) {
        if (! gameMap.inBounds(coordinate.x, coordinate.y) ||
            gameMap.getCell(coordinate.x, coordinate.y)?.isWall) return "terrain";
        return gameMap.entities.some(other => other !== entity &&
            other.isActive && other.isAlive && other.blocksMovement !== false &&
            (entity.isRealtime || other.type === "player" && entity.scriptedMovementOwner || other.scriptedMovementOwner || other.isAutonomous || other.isRealtime || typeof other.onTouch === "function") &&
            other.x === coordinate.x && other.y === coordinate.y) ? "entity" : false;
    },

    executeStep(gameMap, turn, { source, destination, eligible }) {
        const { entity } = turn;
        const result = { kind: "cancelled", actorId: entity.placementId ?? entity.id, actorRuntimeId: entity.id,
            attempted: null, obstruction: false, stepConsumed: false,
            knowledgeChanged: false };
        const notify = name => entity[name]?.(gameMap,
            name === "onMovementBlocked" && result.obstruction === "entity"
                ? gameMap.entities.find(other => other !== entity && other.isActive &&
                    other.isAlive && other.blocksMovement !== false &&
                    other.x === result.attempted?.x && other.y === result.attempted?.y) ?? entity
                : entity, {
            kind: result.kind, actorId: String(result.actorId),
            attemptedX: result.attempted?.x ?? false,
            attemptedY: result.attempted?.y ?? false,
            obstruction: result.obstruction, stepConsumed: result.stepConsumed,
            knowledgeChanged: result.knowledgeChanged,
        });
        if (! eligible()) return result;
        if (source === "realtime" && !entity.prepareScriptMovement) {
            return {...result, kind: "waited", stepConsumed: true};
        }
        {
            if (destination) entity.setTarget(destination.x, destination.y, source === "sequence" ? "sequence" : "script");
            else if (entity.prepareScriptMovement) entity.prepareScriptMovement(gameMap);
            else entity.targetCheck?.(gameMap);
            if (! eligible()) return result;
            if (! entity.hasTarget()) {
                entity._lastMovementArrival = null;
                turn.route = null;
                return { ...result, kind: "waited", stepConsumed: true };
            }
            if (entity.isOnTarget()) {
                result.kind = "arrived";
                const arrival = `${entity.target.x},${entity.target.y}`;
                if (entity._lastMovementArrival !== arrival) {
                    entity._lastMovementArrival = arrival;
                    notify("onDestinationReached");
                }
                return result;
            }
            entity._lastMovementArrival = null;
            const goal = `${entity.target.x},${entity.target.y}`;
            const origin = `${entity.x},${entity.y}`;
            // A realtime script returning an adjacent cell expresses a local
            // attempt, including contact with a known wall or occupant. Longer
            // goals still use believed routing. No bounce/contact is implicit.
            if (source === "realtime" && Math.abs(entity.target.x - entity.x) +
                Math.abs(entity.target.y - entity.y) === 1) {
                turn.route = [[entity.target.x, entity.target.y]];
            } else if (! turn.route || turn.goal !== goal || turn.origin !== origin ||
                turn.knowledgeRevision !== entity.knowledge?.revision) {
                turn.goal = goal;
                // Believed routing never consults unseen terrain or occupants.
                const blocked = gameMap.entities.filter(other => other !== entity &&
                    other.id !== entity.targetEntityId &&
                    this.obstruction(gameMap, entity, other) === "entity" &&
                    (!entity.knowledge ||
                        gameMap.observeEntity(entity, other, {
                            classificationOnly: true,
                        }).classification === "clear"))
                    .map(other => ({ x: other.x, y: other.y }));
                turn.route = gameMap.findBelievedPath(entity, [entity.x, entity.y],
                    [entity.target.x, entity.target.y], [...blocked, ...(turn.occupancy ?? [])])?.slice(1) ?? null;
                turn.knowledgeRevision = entity.knowledge?.revision;
                turn.origin = origin;
            }
            if (! turn.route?.length) {
                result.kind = "blocked";
                result.stepConsumed = true;
                notify("onPathUnavailable");
                turn.remaining = 0;
                return result;
            }
            result.attempted = { x: turn.route[0][0], y: turn.route[0][1] };
        }

        const previous = { x: entity.x, y: entity.y };
        result.stepConsumed = true;
        // setCoordinate calls this again AFTER beforeMove, so scripts cannot
        // invalidate a checked cell and then commit stale movement into it.
        entity._validateMovementCommit = coordinate => {
            result.attempted = { ...coordinate };
            if (! eligible() || entity.x !== previous.x || entity.y !== previous.y) {
                result.kind = "cancelled";
                return false;
            }
            result.obstruction = this.obstruction(gameMap, entity, coordinate);
            if (result.obstruction) result.kind = "blocked";
            return ! result.obstruction;
        };
        result.kind = "waited";
        entity._movementAttemptActive = eligible;
        try {
            if (gameMap.entities.some(other => other.id === entity.targetEntityId &&
                other.x === result.attempted.x && other.y === result.attempted.y &&
                typeof other.onTouch === "function")) {
                // Legacy pursuit spends an opportunity contacting its target;
                // the commit validator still forbids overlapping cell claims.
                entity.moveTowards(result.attempted, gameMap);
            } else if (this.obstruction(gameMap, entity, result.attempted)) {
                result.obstruction = this.obstruction(gameMap, entity, result.attempted);
                result.kind = "blocked";
                turn.route = null;
            } else entity.moveTowards(result.attempted, gameMap);
        } finally {
            delete entity._validateMovementCommit;
            delete entity._movementAttemptActive;
        }
        if (! eligible() || result.kind === "cancelled") return { ...result, kind: "cancelled" };
        const moved = entity.x !== previous.x || entity.y !== previous.y;
        if (moved) {
            result.obstruction = false;
            result.kind = entity.isOnTarget() ? "arrived" : "moved";
            turn.route?.shift();
            if (entity.x !== result.attempted.x || entity.y !== result.attempted.y) turn.route = null;
            turn.origin = `${entity.x},${entity.y}`;
            result.knowledgeChanged = entity.knowledge?.movement(gameMap, result, entity) ?? false;
            if (result.kind === "arrived") {
                entity._lastMovementArrival = `${entity.target.x},${entity.target.y}`;
                notify("onDestinationReached");
            }
        } else if (result.kind === "blocked") {
            turn.route = null;
            result.knowledgeChanged = entity.knowledge?.movement(gameMap, result, entity) ?? false;
            if (result.obstruction === "entity") (turn.occupancy ??= []).push({...result.attempted});
            notify("onMovementBlocked");
        }
        return result;
    },

    // How many steps into the future the planner should anticipate
    windowSize: 20,

    currentPlan: [],

    // Tracks the last map revision
    lastMapRevision: -1,

    // Mechanism that identifies corridors in the map
    corridorTagger: new CorridorTagger(),

    // Corridors that exist in the map
    corridors: {},

    // Identifies corridors for movement planning purposes
    identifyCorridors: function(gameMap) {
        this.corridors = this.corridorTagger.tagCorridors(gameMap.cells);
    },

    currentMovesArePossible: function(gameMap) {
        if (this.currentPlan.length < 1) {
            return false;
        }

        for (const move of this.currentPlan[0]) {
            const { entityId, destination } = move;

            const entityExists = gameMap.entities.some(e => e.id === entityId);
            if (! entityExists) {
                return false;
            }

            const destinationIsObstructed =
                gameMap.isObstructed(destination.x, destination.y);
            if (destinationIsObstructed) {
                return false;
            }
        }

        return true;
    },

    claim: function(claimedSpacesInTime, interval, entity, x, y) {
        if (interval < 0 || interval >= claimedSpacesInTime.length) {
            console.error(
                "Interval is out of bounds",
                { claimedSpacesInTime, interval }
            );
            return false;
        }

        const alreadyClaimed = claimedSpacesInTime[interval].some(e =>
            e.x === x &&
            e.y === y &&
            e.entityId !== entity.id &&
            e.entityId !== entity.targetEntityId
        );

        if (alreadyClaimed) {
            return false;
        }

        const existingClaim =
            claimedSpacesInTime[interval].find(e => e.entityId === entity.id);

        if (existingClaim) {
            existingClaim.x = x;
            existingClaim.y = y;
            return true;
        }

        claimedSpacesInTime[interval].push({ entityId: entity.id, x, y });
        return true;
    },

    generatePlan: function(gameMap, orderedEntityIds = []) {
        const finishedEntityIds = new Set();
        const availableCorridorEntrances = {};
        const claimedSpacesInTime = Array.from(
            { length: this.windowSize },
            () => []
        );

        // For any entities that have reached their destinations, claim all
        // of their spaces into the future to avoid pathing through them by
        // others
        for (const entityId of orderedEntityIds) {
            const entity = gameMap.entities.find(e => e.id === entityId);
            if (! entity) {
                console.error(
                    "Entity disappeared during planning!",
                    { entityId }
                );
                continue;
            }

            const { x, y } = entity;
            const entityIsAtDestination = ! entity.hasTarget() || (
                x === entity.target.x &&
                y === entity.target.y
            );

            if (entityIsAtDestination) {
                for (let i = 0; i < this.windowSize; i++) {
                    this.claim(claimedSpacesInTime, i, entity, x, y);
                }

                finishedEntityIds.add(entityId);
            } else {
                this.claim(claimedSpacesInTime, 0, entity, x, y);
            }
        }

        for (const entityId of orderedEntityIds) {
            // Skip if the current entity has already reached its destination
            if (finishedEntityIds.has(entityId)) {
                continue;
            }

            const entity = gameMap.entities.find(e => e.id === entityId);
            if (! entity) {
                console.error(
                    "Entity disappeared during planning!",
                    { entityId }
                );
                continue;
            }

            const startingCoordinate = { x: entity.x, y: entity.y };
            const targetCoordinate = entity.hasTarget()
                ? { x: entity.target.x, y: entity.target.y }
                : startingCoordinate;

            const path = gameMap.findPathCoordinated(
                startingCoordinate,
                targetCoordinate,
                claimedSpacesInTime,
                this.corridors,
                availableCorridorEntrances,
                entity
            );

            if (path === null) {
                // No way to get to the target. Wait for the remaining time
                for (let i = 0; i < this.windowSize; i++) {
                    this.claim(
                        claimedSpacesInTime,
                        i,
                        entity,
                        entity.x,
                        entity.y
                    );
                }

                finishedEntityIds.add(entityId);
                continue;
            }

            // Apply the path
            let waitOffset = 0;
            for (let i = 0; i < this.windowSize; i++) {
                const step = i >= path.length
                    ? path[path.length - 1]
                    : path[i - waitOffset];

                const previousStep = i > 0 && claimedSpacesInTime[i - 1]
                    .find(e => e.entityId === entityId);

                const stepIsAlreadyClaimed = claimedSpacesInTime[i].some(e =>
                    e.x === step.x &&
                    e.y === step.y &&
                    e.entityId !== entityId &&
                    e.entityId !== entity.targetEntityId
                );

                if (stepIsAlreadyClaimed) {
                    // Wait instead of move
                    waitOffset++;

                    if (previousStep) {
                        this.claim(
                            claimedSpacesInTime,
                            i,
                            entity,
                            previousStep.x,
                            previousStep.y
                        );
                    }

                    continue;
                }

                this.claim(claimedSpacesInTime, i, entity, step.x, step.y);

                const stepCorridorId = this.identifyCorridor(step.x, step.y);
                const shouldBlockCorridor =
                    stepCorridorId !== null &&
                    ! availableCorridorEntrances.hasOwnProperty(stepCorridorId);

                if (shouldBlockCorridor) {
                    availableCorridorEntrances[stepCorridorId] = {
                        x: step.x,
                        y: step.y,
                    };
                } else if (stepCorridorId === null && previousStep) {
                    const lastCorridorId = this.identifyCorridor(
                        previousStep.x,
                        previousStep.y
                    );

                    if (lastCorridorId !== null) {
                        const releaseCorridor = this.shouldReleaseCorridor(
                            lastCorridorId,
                            claimedSpacesInTime.slice(-2).reverse()
                        );

                        if (releaseCorridor) {
                            delete availableCorridorEntrances[lastCorridorId];
                        }
                    }
                }

                const entityIsAtDestination =
                    targetCoordinate.x === step.x &&
                    targetCoordinate.y === step.y;

                if (entityIsAtDestination) {
                    for (let j = i; j < this.windowSize; j++) {
                        this.claim(
                            claimedSpacesInTime,
                            j,
                            entity,
                            step.x,
                            step.y
                        );
                    }
                }
            }
        }

        return claimedSpacesInTime;
    },

    identifyCorridor: function(x, y) {
        const corridorIds = Object.keys(this.corridors);

        for (const id of corridorIds) {
            const corridor = this.corridors[id];

            if (! Array.isArray(corridor)) {
                console.error("Corridor is not an array", { corridor, id });
                continue;
            }

            if (corridor.some(e => e.x === x && e.y === y)) {
                return id;
            }
        }

        return null;
    },

    /**
     * Determines if a corridor can be unlocked based on the latest activity
     *
     * This works by looking at the latest claimed spaces to see where entities
     * currently reside and comparing those coordinates with the corridor's
     *
     * If any entity is still inside of a corridor, it should remain locked
     *
     * @param string corridorId The ID of the locked corridor
     * @param Array lastClaimedSpaces The latest spaces to check for occupation
     * @return bool True if the corridor should be released
     */
    shouldReleaseCorridor: function(corridorId, lastClaimedSpaces = []) {
        if (corridorId === null) {
            return false;
        }

        if (! this.corridors.hasOwnProperty(corridorId)) {
            console.warn(
                "Cannot release corridor because it does not exist",
                { corridorId }
            );

            return false;
        }

        const corridor = this.corridors[corridorId];
        if (! Array.isArray(corridor)) {
            console.error(
                "Cannot release corridor because it is not an array",
                { corridorId }
            );

            return false;
        }

        const seenEntityIds = [];

        for (let i = 0; i < Math.min(lastClaimedSpaces.length, 2); i++) {
            const space = lastClaimedSpaces[i];

            for (const entry of space) {
                if (seenEntityIds.some(e => e === entry.entityId)) {
                    continue;
                }

                seenEntityIds.push(entry.entityId);

                const corridorIsStillOccupied =
                    corridor.some(e => e.x === entry.x && e.y === entry.y);
                if (corridorIsStillOccupied) {
                    return false;
                }
            }
        }

        return true;
    },

    score: function(plan) {
        let total = 0;
        const waitingSteps = {};

        for (let i = 0; i < plan.length; i++) {
            for (const move of plan[i]) {
                const isWaiting = i > 0 && plan[i - 1].some(e =>
                    e.entityId === move.entityId &&
                    e.x === move.x &&
                    e.y === move.y
                );

                if (isWaiting) {
                    if (! waitingSteps.hasOwnProperty(move.entityId)) {
                        waitingSteps[move.entityId] = 0;
                    }

                    waitingSteps[move.entityId]++;
                    total +=
                        Math.ceil(Math.log2(waitingSteps[move.entityId] ** 2));
                } else {
                    delete waitingSteps[move.entityId];
                    total++;
                }
            }
        }

        return total;
    },

    planMovement: function(gameMap) {
        // Abandon any existing plans
        this.currentPlan = [];

        // Recalculate corridors if the map has changed
        if (gameMap.revision !== this.lastMapRevision) {
            this.identifyCorridors(gameMap);
            this.lastMapRevision = gameMap.revision;
        }

        const prioritizedEntityIds = this.getPrioritizedEntityIds(gameMap);

        // No autonomous entities are on the map. Nothing to do
        if (prioritizedEntityIds.length === 0) {
            return;
        }

        this.currentPlan = this.generatePlan(gameMap, prioritizedEntityIds);
    },

    getNextPlannedMove: function() {
        return this.currentPlan.shift() || null;
    },

    move: function(gameMap) {
        const shouldReplan =
            gameMap.revision !== this.lastMapRevision ||
            this.currentPlan.length === 0;

        if (shouldReplan) {
            this.planMovement(gameMap);
        }

        if (this.currentPlan.length === 0) {
            return;
        }

        const moves = this.currentPlan.shift();

        for (const move of moves) {
            const entity =
                gameMap.entities.find(e => e.id === move.entityId);
            if (! entity) {
                console.error(
                    "Entity disappeared before move!",
                    { entityId: move.entityId }
                );
                continue;
            }

            const hasCoordinate =
                typeof move.x === "number" &&
                typeof move.y === "number";

            if (! hasCoordinate) {
                console.error(
                    "No coordinate set for move",
                    { move, moves, currentPlan: this.currentPlan }
                );
                return;
            }

            if (gameMap.cellIsOccupied(move.x, move.y)) {
                if (entity.x === move.x && entity.y === move.y) {
                    // Entity is already here. Nothing to do
                    continue;
                }

                // Invalidate all future moves for this entity this round
                this.currentPlan =
                    this.currentPlan.filter(e => e.entityId !== entity.id);

                continue;
            }

            entity.setCoordinate(
                entity.gameMap,
                {
                    x: move.x,
                    y: move.y
                }
            );
        }
    },

    getPrioritizedEntityIds: function(gameMap) {
        return gameMap.entities
            .filter(e =>
                e.isAlive &&
                e.isAutonomous &&
                ! e.isRealtime &&
                ! e.isStunned()
            )
            .sort(
                (a, b) => {
                    const aPriority = a.getMovementPriority();
                    const bPriority = b.getMovementPriority();

                    return aPriority === bPriority
                        ? String(a.id).localeCompare(String(b.id))
                        : bPriority - aPriority;
                }
            )
            .map(e => e.id);
    },
};
