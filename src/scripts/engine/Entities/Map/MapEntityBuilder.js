"use strict";

const EnvironmentDynamicIdPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/;

function normalizeEnvironmentDynamicNumber(value, name, minimum, maximum) {
    if (! Number.isFinite(value) || value < minimum || value > maximum) {
        throw new TypeError(
            `${name} must be a finite number from ${minimum} through ${maximum}.`
        );
    }
    return value;
}

function normalizeEnvironmentDynamicComponent(component, type) {
    if (! component || typeof component !== "object" ||
        Array.isArray(component)) {
        throw new TypeError(`Environment ${type} must be an object.`);
    }
    const allowed = type === "light"
        ? new Set(["red", "green", "blue", "intensity", "radius",
            "softness", "pulseAmount", "pulseSpeed", "visibilityDistance"])
        : new Set(["red", "green", "blue", "density", "radius",
            "softness", "pulseAmount", "pulseSpeed", "cappedToCeiling"]);
    if (Object.keys(component).some(key => ! allowed.has(key))) {
        throw new TypeError(`Environment ${type} contains an unknown field.`);
    }
    const normalized = {};
    for (const color of ["red", "green", "blue"]) {
        if (component[color] !== undefined) {
            normalized[color] = normalizeEnvironmentDynamicNumber(
                component[color], `${type}.${color}`, 0, 255
            );
        }
    }
    const ranges = {
        intensity: [0, 10], density: [0, 1], radius: [0, 64],
        softness: [0, 64], pulseAmount: [0, 10], pulseSpeed: [0, 100],
        visibilityDistance: [0, 64],
    };
    for (const [name, range] of Object.entries(ranges)) {
        if (component[name] !== undefined && allowed.has(name)) {
            normalized[name] = normalizeEnvironmentDynamicNumber(
                component[name], `${type}.${name}`, ...range
            );
        }
    }
    if (type === "fog" && component.cappedToCeiling !== undefined) {
        if (typeof component.cappedToCeiling !== "boolean") {
            throw new TypeError("fog.cappedToCeiling must be a boolean.");
        }
        normalized.cappedToCeiling = component.cappedToCeiling;
    }
    return normalized;
}

function normalizeEnvironmentDynamics(dynamics, forcedId = null) {
    if (! Array.isArray(dynamics) || dynamics.length > 64) {
        throw new TypeError("Environment dynamics must be an array of at most 64 entries.");
    }
    if (forcedId !== null && (typeof forcedId !== "string" ||
        ! EnvironmentDynamicIdPattern.test(forcedId))) {
        throw new TypeError("Environment dynamic ID is invalid.");
    }
    return dynamics.map(dynamic => {
        if (! dynamic || typeof dynamic !== "object" || Array.isArray(dynamic)) {
            throw new TypeError("Environment dynamic entries must be objects.");
        }
        const id = forcedId ?? dynamic.id;
        if (typeof id !== "string" || ! EnvironmentDynamicIdPattern.test(id)) {
            throw new TypeError("Environment dynamic ID is invalid.");
        }
        if (Object.keys(dynamic).some(key =>
            ! ["id", "light", "fog"].includes(key))) {
            throw new TypeError("Environment dynamic contains an unknown field.");
        }
        if (! dynamic.light && ! dynamic.fog) {
            throw new TypeError("Environment dynamic requires a light or fog.");
        }
        const normalized = { id };
        if (dynamic.light) {
            normalized.light = normalizeEnvironmentDynamicComponent(
                dynamic.light, "light"
            );
        }
        if (dynamic.fog) {
            normalized.fog = normalizeEnvironmentDynamicComponent(
                dynamic.fog, "fog"
            );
        }
        return normalized;
    });
}

/**
 * The MapEntityBuilder creates entities that appear in the game's map
 *
 * @return object A new map entity that can be included in the GameMap
 */
function MapEntityBuilder(type) {
    MapEntityBuilder.entityId = MapEntityBuilder.entityId || 1;

    const mapEntity = {
        id: MapEntityBuilder.entityId++,
        type, // @TODO Could we just use leader.type instead?
        className: "generic-entity",
        isActive: true,
        isAlive: true,
        // @TODO If this ever gets set, add a helper and call entityChanged()
        isVisibleOnMinimap: true,
        x: null,
        y: null,
        direction: null,
        xOffset: 0,
        yOffset: 0,
        angleOffsetDegrees: 0,
        target: null,
        targetReason: null,
        targetEntityId: null,
        movesPerTurn: 1,
        alertLevel: 0,
        stunTurns: 0,
        objectsOfInterest: [],
        stepsTakenOnCurrentFloor: 0,
        environmentDynamics: [],
        spriteIds: [ type ],
        spriteAnimationId: "idle",
        spriteAnimationStartedAtMs: performance.now(),

        getClassName: function() {
            const className = `${this.className} ${this.type}`;
            return this.isStunned() ? `${className} stunned` : className;
        },

        clearTarget: function() {
            this.target = null;
            this.targetReason = null;
            this.targetEntityId = null;
        },

        setTarget: function(x, y, reason, entityId = null) {
            this.mode = "chase";
            this.target = { x, y };
            this.targetEntityId = Number.isInteger(entityId) ? entityId : null;

            if (typeof reason !== "string") {
                this.targetReason = null;
                return;
            }

            // The entity saw something new and interesting
            const isAlerted = this.targetReason !== reason && (
                reason === "player" ||
                this.objectsOfInterest.includes(reason)
            );

            if (isAlerted) {
                this.alertLevel = Math.max(this.alertLevel, 1);
            }

            this.targetReason = reason;
        },

        // @TODO Make this a normal function, not a getter
        get isAutonomous() {
            return this.type !== "player" && typeof this.onTouch === "function";
        },
        getMovementPriority: function() {
            return 10;
        },
        turnLeft: function() {
            this.direction = (this.direction + 3) % 4;
            this.gameMap.entityChanged(this);
        },
        turnRight: function() {
            this.direction = (this.direction + 1) % 4;
            this.gameMap.entityChanged(this);
        },
        turnAround: function() {
            this.direction = (this.direction + 2) % 4;
            this.gameMap.entityChanged(this);
        },

        _directionMatrix: {
            x: [0, 1, 0, -1],
            y: [-1, 0, 1, 0],
        },

        getCoordinateInFront: function() {
            return {
                x: this.x + this._directionMatrix.x[this.direction],
                y: this.y + this._directionMatrix.y[this.direction],
            };
        },
        getCoordinateBehind: function() {
            return {
                x: this.x - this._directionMatrix.x[this.direction],
                y: this.y - this._directionMatrix.y[this.direction],
            };
        },
        getCoordinateLeft: function() {
            return {
                x: this.x + this._directionMatrix.x[(this.direction + 3) % 4],
                y: this.y + this._directionMatrix.y[(this.direction + 3) % 4],
            };
        },
        getCoordinateRight: function() {
            return {
                x: this.x + this._directionMatrix.x[(this.direction + 1) % 4],
                y: this.y + this._directionMatrix.y[(this.direction + 1) % 4],
            };
        },

        // Moves the entity without incrementing steps or firing events
        teleportTo: function(x, y, direction = null) {
            const previousX = this.x;
            const previousY = this.y;

            this.x = x;
            this.y = y;

            if (direction !== null) {
                this.direction = direction;
            }

            this.gameMap.entityMoved(this, previousX, previousY);
        },

        setCoordinate: function(gameMap, coordinate) {
            const validCoordinate =
                Number.isInteger(coordinate.x) &&
                Number.isInteger(coordinate.y);

            if (! validCoordinate) {
                console.error(
                    "Coordinate must consist of integers",
                    { coordinate }
                );
                return;
            }

            if (this.x === coordinate.x && this.y === coordinate.y) {
                // Already on the target coordinate
                return;
            }

            const previousX = this.x;
            const previousY = this.y;
            const deltaX = coordinate.x - previousX;
            const deltaY = coordinate.y - previousY;
            const direction = deltaX === 0 && deltaY === -1 ? "north" :
                deltaX === 1 && deltaY === 0 ? "east" :
                    deltaX === 0 && deltaY === 1 ? "south" :
                        deltaX === -1 && deltaY === 0 ? "west" : false;
            const facts = Object.freeze({
                fromX: previousX,
                fromY: previousY,
                toX: coordinate.x,
                toY: coordinate.y,
                direction,
            });

            if (this._validateMovementCommit &&
                ! this._validateMovementCommit(coordinate)) return;
            this.onBeforeMove?.(gameMap, this, facts);
            if (this._validateMovementCommit &&
                ! this._validateMovementCommit(coordinate)) return;

            this.x = coordinate.x;
            this.y = coordinate.y;
            this.stepsTakenOnCurrentFloor++;

            gameMap.entityMoved(this, previousX, previousY);
            this.onAfterMove?.(gameMap, this, facts);
            if (this._movementAttemptActive?.() === false) return;
            gameMap.triggerEnterEventsForActor(this);
        },

        /**
         * Helper function to determine if two entities share an axis
         *
         * @param entity The entity to compare against
         * @return bool True if the entities share an axis
         */
        isOnSameAxisAs: function(entity) {
            const entitiesShareAnAxis =
                this.x === entity.x || this.y === entity.y;
            const entitiesOccupyTheSameSpace =
                this.x === entity.x && this.y === entity.y;

            return entitiesShareAnAxis && ! entitiesOccupyTheSameSpace;
        },

        /**
         * Determines if this is facing a specified entity
         * @TODO Rename this to isFacingEntity
         *
         * @param entity The entity to compare against
         * @return bool True if the two entities are facing each other
         */
        isFacing: function(entity) {
            if (! this.isOnSameAxisAs(entity)) {
                return false;
            }

            if (this.x === entity.x) {
                return Boolean(this.x > entity.x
                    ? (this.direction === 3 && entity.direction === 1)
                    : (this.direction === 1 && entity.direction === 3)
                );
            }

            return Boolean(this.y > entity.y
                ? (this.direction === 0 && entity.direction === 2)
                : (this.direction === 2 && entity.direction === 0)
            );
        },

        isFacingCell: function(cell) {
            const coordinate = this.getCoordinateInFront();
            return coordinate.x === cell.x && coordinate.y === cell.y;
        },

        /**
         * Determines if the target entity is being approached from behind
         * @TODO Change this to use line of sight, not direction + position
         *
         * @param entity The entity to compare against
         * @return bool True if the entity is being approached from behind
         */
        isAmbushing: function(entity) {
            if (! this.isOnSameAxisAs(entity)) {
                return false;
            }

            if (this.y === entity.y) {
                return Boolean(this.x > entity.x
                    ? (this.direction === 3 && entity.direction === 3)
                    : (this.direction === 1 && entity.direction === 1)
                );
            }

            return Boolean(this.y > entity.y
                ? (this.direction === 0 && entity.direction === 0)
                : (this.direction === 2 && entity.direction === 2)
            );
        },

        /**
         * Determines if the target entity is approaching from behind
         *
         * @param entity The entity to compare against
         * @return bool True if the entity is approaching from behind
         */
        isBeingAmbushedBy: function(entity) {
            if (! this.isOnSameAxisAs(entity)) {
                return false;
            }

            if (this.y === entity.y) {
                return Boolean(this.x > entity.x
                    ? (this.direction === 1 && entity.direction === 1)
                    : (this.direction === 3 && entity.direction === 3)
                );
            }

            return Boolean(this.y > entity.y
                ? (this.direction === 2 && entity.direction === 2)
                : (this.direction === 0 && entity.direction === 0)
            );
        },

        isStunned: function() {
            return this.stunTurns > 0;
        },

        reduceStun: function() {
            this.stunTurns = Math.max(this.stunTurns - 1, 0);

            if (! this.isStunned()) {
                this.onStunEnd?.();
            }
        },

        stun: function(stunTurns = 1) {
            if (! Number.isInteger(stunTurns)) {
                console.warn("stunTurns must be an integer", { stunTurns });
                return;
            }

            this.stunTurns = Math.max(this.stunTurns, stunTurns);

            if (this.isStunned()) {
                this.onStun?.();
            }
        },

        movementDisabled: false,

        canMoveTo: function(gameMap, coordinate) {
            return ! gameMap.getCell(coordinate.x, coordinate.y).isWall;
        },

        moveForward: function(gameMap) {
            if (this.movementDisabled) {
                return false;
            }

            const destination = this.getCoordinateInFront();
            if (! this.canMoveTo(gameMap, destination)) {
                return false;
            }

            this.setCoordinate(gameMap, destination);
            return true;
        },
        moveBackward: function(gameMap) {
            if (this.movementDisabled) {
                return false;
            }

            const destination = this.getCoordinateBehind();
            if (! this.canMoveTo(gameMap, destination)) {
                return false;
            }

            this.setCoordinate(gameMap, destination);
            return true;
        },
        strafeLeft: function(gameMap) {
            if (this.movementDisabled) {
                return false;
            }

            const destination = this.getCoordinateLeft();
            if (! this.canMoveTo(gameMap, destination)) {
                return false;
            }

            this.setCoordinate(gameMap, destination);
            return true;
        },
        strafeRight: function(gameMap) {
            if (this.movementDisabled) {
                return false;
            }

            const destination = this.getCoordinateRight();
            if (! this.canMoveTo(gameMap, destination)) {
                return false;
            }

            this.setCoordinate(gameMap, destination);
            return true;
        },

        /**
         * If the entity is targeting something directly behind them, this
         * determines which direction they should turn first if they are not
         * moving hastily
         *
         * This is set to random by default to give the entity some variability
         *
         * @return bool True to turn left to face a target behind the entity
         */
        get preferLeftTurnFirst() {
            return Math.random() < 0.5;
        },

        turnTowards: function(target) {
            if (! Number.isInteger(target?.x) && Number.isInteger(target?.y)) {
                console.warn(
                    "Target coordinate must consist of integers",
                    { target }
                );
                return false;
            }

            if (this.x === target.x && this.y === target.y) {
                // Coordinates are the same. No turn necessary
                return false;
            }

            const differenceX = this.x - target.x;
            const differenceY = this.y - target.y;
            const absoluteDiffX = Math.abs(differenceX);
            const absoluteDiffY = Math.abs(differenceY);
            const sameDistance = absoluteDiffX === absoluteDiffY;
            const previousDirection = this.direction;
            const turnX =
                absoluteDiffX > absoluteDiffY ||
                (sameDistance && this.preferLeftTurnFirst);

            this.direction = turnX
                ? (differenceX > 0 ? 3 : 1)
                : (differenceY > 0 ? 0 : 2);

            if (this.direction !== previousDirection) {
                this.gameMap?.entityChanged(this);
            }

            return true;
        },

        hasTarget: function() {
            return (
                Number.isInteger(this.target?.x) &&
                Number.isInteger(this.target?.y)
            );
        },

        // Helper function to determine if the entity reached its target
        isOnTarget: function() {
            return (
                this.hasTarget() &&
                this.target.x === this.x &&
                this.target.y === this.y
            );
        },

        scan: function(gameMap) {
            if (this.leader === null) {
                console.debug("Entity has no leader, so it cannot see");
                return [];
            }

            return gameMap.entities.filter(entity =>
                entity !== this && entity.isActive !== false &&
                entity.isAlive !== false &&
                gameMap.observeEntity(this, entity).visible
            ).map(entity => ({
                id: entity.id || String(gameMap.entities.indexOf(entity)),
                x: entity.x,
                y: entity.y,
                type: entity.type,
            }));
        },

        scanForNewTarget: function(gameMap) {
            const seenObjectsOfInterest = this.scan(gameMap).filter(
                e => this.objectsOfInterest.includes(e.type)
            );

            if (seenObjectsOfInterest.length > 0) {
                let shortestLength = Infinity;

                for (const seenObjectOfInterest of seenObjectsOfInterest) {
                    const path = gameMap.findBelievedPath(this,
                        [this.x, this.y],
                        [seenObjectOfInterest.x, seenObjectOfInterest.y]
                    );

                    if (path !== null && path.length < shortestLength) {
                        this.setTarget(
                            seenObjectOfInterest.x,
                            seenObjectOfInterest.y,
                            "interest",
                            seenObjectOfInterest.id || null
                        );
                        shortestLength = path.length;
                    }
                }
                return;
            }
        },

        targetCheck: function(gameMap) {
            this.scanForNewTarget(gameMap);

            if (! this.isOnTarget()) {
                return;
            }

            const entity = this;
            const hasPatrolPoints =
                Array.isArray(this.patrolPoints) &&
                Number.isInteger(this.patrolIndex);

            if (hasPatrolPoints) {
                const hasReachedPatrolPoint =
                    this.patrolPoints[this.patrolIndex].x === this.x &&
                    this.patrolPoints[this.patrolIndex].y === this.y;

                if (hasReachedPatrolPoint) {
                    const isAtEndOfPatrol =
                        this.patrolIndex >= this.patrolPoints.length - 1;

                    this.patrolIndex = isAtEndOfPatrol
                        ? 0
                        : this.patrolIndex + 1;
                }

                const nextTarget = this.patrolPoints[this.patrolIndex];
                this.setTarget(nextTarget.x, nextTarget.y, "patrol");
            }
        },

        /**
         * Determines if a move is hasty or not
         * A hasty move is one that does not count a turn as a move
         * Target reason determines hastiness, eg: chasing the player
         *
         * This is intended to be overridden by movement traits
         *
         * @return bool True if the move is hasty
         */
        isHastyMove: function() {
            return false;
        },

        /**
         * Moves the entity towards the coordinate
         *
         * Only runs if the coordinate is next to the current cell
         * The entity will move into the next cell if:
         *   - It's already facing that cell
         *   - It's in "hasty" mode, meaning that something has alerted it
         * Otherwise, the entity will gradually turn towards the coordinate
         */
        moveTowards: function(coordinate, gameMap) {
            if (this.movementDisabled) {
                return;
            }

            this.targetCheck(gameMap);

            const distance =
                Math.abs(this.x - coordinate.x) +
                Math.abs(this.y - coordinate.y);

            if (distance > 1) {
                return;
            }

            if (! this.isFacingCell(coordinate)) {
                if (! this.isHastyMove()) {
                    this.graduallyTurnTowards(coordinate.x, coordinate.y);
                    this.targetCheck(gameMap);
                    return;
                }

                this.turnTowards(coordinate);
            }

            if (this.hasTarget() && this.targetEntityId !== null) {
                const targetCoordinate = this.getCoordinateInFront();
                const checkingEntity = this;
                const targetEntity = gameMap.entities.find(e =>
                    e.x === targetCoordinate.x &&
                    e.y === targetCoordinate.y &&
                    e.id === this.targetEntityId
                );

                if (targetEntity) {
                    targetEntity?.onTouch(gameMap, this);
                    this.targetCheck(gameMap);
                    return;
                }
            }

            const alreadyOnTarget =
                this.hasTarget() &&
                this.x === coordinate.x &&
                this.y === coordinate.y;

            if (alreadyOnTarget) {
                return;
            }

            const targetCoordinate = this.getCoordinateInFront();
            const cellIsOccupied = gameMap.cellIsOccupied(
                targetCoordinate.x,
                targetCoordinate.y
            );

            ! gameMap.cellIsOccupied(targetCoordinate.x, targetCoordinate.y) &&
                this.moveForward(gameMap);

            this.targetCheck(gameMap);
        },

        graduallyTurnTowardsDirection: function(targetDirection) {
            if (targetDirection === this.direction) {
                // The entity is already facing the right way
                return;
            }

            // If the target is behind the entity, turn in either direction
            if (Math.abs(targetDirection - this.direction) === 2) {
                this.preferLeftTurnFirst ? this.turnLeft() : this.turnRight();
                return;
            }

            ((this.direction + 3) % 4) === targetDirection
                ? this.turnLeft()
                : this.turnRight();
        },

        graduallyTurnTowards: function(targetX, targetY) {
            const DX = [0, 1, 0, -1];
            const DY = [-1, 0, 1, 0];

            for (let i = 0; i < 4; i++) {
                const directionFound =
                    this.x + DX[i] === targetX &&
                    this.y + DY[i] === targetY;

                if (directionFound) {
                    this.graduallyTurnTowardsDirection(i);
                }
            }
        },

        getDisplayName: function() {
            console.warn(
                "Using default display name. Override it, programmer!",
                { entityType: this.type }
            );

            return typeof this.type === "string" && this.type.length > 0
                ? this.type.charAt(0).toUpperCase() + this.type.slice(1)
                : "(Unnamed Entity)";
        },

        getDisplayCharacter: function() {
            if (typeof this.mapCharacter === "string") {
                return this.mapCharacter;
            }
            console.warn(
                "Using default display character. Override it, programmer!",
                { entityType: this.type }
            );

            return this.type.substr(0, 1).toUpperCase();
        },

        getSceneArtId: function(seenFromX, seenFromY) {
            return this?.leader?.type || "void";
        },

        getExpReward: function(partyMembers = this.party) {
            let totalExperience = 0;

            for (const partyMember of partyMembers) {
                totalExperience += (
                    (partyMember.rewards.exp.base ?? 0) *
                    (partyMember.rewards.exp.levelMultiplier ?? 0) *
                    (partyMember.stats.progression.level ?? 0)
                );
            }

            return Math.round(totalExperience);
        },

        getWeight: function() {
            const contents = this.inventory.contents;

            const itemWeight = Object.keys(contents.items).map(
                e => contents.items[e] * (ITEMS[e]?.weight || 0)
            ).reduce((a, c) => a + c, 0);

            const weaponWeight = Object.keys(contents.weapons).map(
                e => contents.weapons[e] * (WEAPONS[e]?.weight || 0)
            ).reduce((a, c) => a + c, 0);

            const armorWeight = Object.keys(contents.armor).map(
                e => contents.armor[e] * (ARMOR[e]?.weight || 0)
            ).reduce((a, c) => a + c, 0);

            const ringWeight = Object.keys(contents.rings).map(
                e => contents.rings[e] * (RINGS[e]?.weight || 0)
            ).reduce((a, c) => a + c, 0);

            const partyWeight =
                this.party.map(e => e.getWeight()).reduce((a, c) => a + c, 0);

            return (
                itemWeight +
                weaponWeight +
                armorWeight +
                ringWeight +
                partyWeight
            );
        },

        getWeightCapacity: function() {
            const partyEndurance = this.party
                .filter(e => ! e.isDead())
                .map(e => e.getEffectiveCoreStat("endurance"))
                .reduce((total, current) => total + current, 0);

            return 20 + (Math.max(1, Math.round(partyEndurance)) * 3);
        },

        inventory: {
            contents: {
                bitcoins: 0,
                items: {},
                weapons: {},
                armor: {},
                rings: {},
            },

            /**
             * Add a given amount to the bitcoin count
             *
             * @param Number amount Bitcoins to add to the inventory
             * @return bool True if the addition was successful
             */
            giveBitcoins(amount) {
                if (! Number.isInteger(amount) || amount < 0) {
                    console.error(
                        "Amount must be a non-negative integer",
                        { amount }
                    );
                    return false;
                }

                this.contents.bitcoins += amount;
                if (amount !== 0) {
                    this.onBitcoinChange?.(this.contents.bitcoins);
                }

                return true;
            },

            /**
             * Deduct a given amount to the bitcoin count
             *
             * @param Number amount Bitcoins to subtract from the inventory
             * @return bool True if the subtraction was successful
             */
            takeBitcoins(amount) {
                if (! Number.isInteger(amount) || amount < 0) {
                    console.error(
                        "Amount must be a non-negative integer",
                        { amount }
                    );
                    return false;
                }

                if (this.contents.bitcoins - amount < 0) {
                    return false;
                }

                this.contents.bitcoins -= amount;
                if (amount !== 0) {
                    this.onBitcoinChange?.(this.contents.bitcoins);
                }

                return true;
            },

            async useItem(id, actorMember, targetMember = null, context = {}) {
                if (actorMember?.parent !== mapEntity) {
                    console.error("Item actor does not belong to this entity", {
                        id, actorMember, targetMember,
                    });
                    return false;
                }
                return actorMember.useItem(id, targetMember, context);
            },

            _add(category, id, quantity) {
                if (! Number.isInteger(quantity) || quantity < 1) {
                    console.error(
                        "Quantity must be a positive integer",
                        { quantity }
                    );
                    return;
                }

                if (! Object.hasOwn(this.contents[category], id)) {
                    this.contents[category][id] = 0;
                }

                this.contents[category][id] += quantity;

                this.onInventoryContentsChanged?.(category, id);
            },
            addItem(itemId, quantity = 1) {
                this._add("items", itemId, quantity);
            },
            addWeapon(weaponId, quantity = 1) {
                this._add("weapons", weaponId, quantity);
            },
            addArmor(armorId, quantity = 1) {
                this._add("armor", armorId, quantity);
            },
            addRing(ringId, quantity = 1) {
                this._add("rings", ringId, quantity);
            },

            _deduct(category, id, quantity) {
                if (! Number.isInteger(quantity) || quantity < 1) {
                    console.error(
                        "Quantity must be a positive integer",
                        { quantity }
                    );
                    return false;
                }

                if ((this.contents[category]?.[id] || 0) < quantity) {
                    return false;
                }

                this.contents[category][id] -= quantity;

                if (this.contents[category][id] < 1) {
                    delete this.contents[category][id];
                }

                this.onInventoryContentsChanged?.(category, id);

                return quantity > 0;
            },
            deductItem(itemId, quantity = 1) {
                return this._deduct("items", itemId, quantity);
            },
            deductWeapon(weaponId, quantity = 1) {
                return this._deduct("weapons", weaponId, quantity);
            },
            deductArmor(armorId, quantity = 1) {
                return this._deduct("armor", armorId, quantity);
            },
            deductRing(ringId, quantity = 1) {
                return this._deduct("rings", ringId, quantity);
            },

            _has(category, id, quantity) {
                if (! Number.isInteger(quantity) || quantity < 1) {
                    console.error(
                        "Quantity must be a positive integer",
                        { quantity }
                    );
                    return;
                }

                return Boolean(
                    Object.hasOwn(this.contents[category], id) &&
                    this.contents[category][id] >= quantity
                );
            },
            hasItem(itemId, quantity = 1) {
                return this._has("items", itemId, quantity);
            },
            hasAnyItem() {
                return Object.keys(this.contents.items).length > 0;
            },
            hasWeapon(weaponId, quantity = 1) {
                return this._has("weapons", weaponId, quantity);
            },
            hasAnyWeapon() {
                return Object.keys(this.contents.weapons).length > 0;
            },
            hasArmor(armorId, quantity = 1) {
                return this._has("armor", armorId, quantity);
            },
            hasAnyArmor() {
                return Object.keys(this.contents.armor).length > 0;
            },
            hasRing(ringId, quantity = 1) {
                return this._has("rings", ringId, quantity);
            },
            hasAnyRing() {
                return Object.keys(this.contents.rings).length > 0;
            },

            isEmpty: function() {
                return Boolean(
                    ! this.hasAnyItem() &&
                    ! this.hasAnyWeapon() &&
                    ! this.hasAnyArmor() &&
                    ! this.hasAnyRing()
                );
            },
        },

        partyOwnsWeapon(weaponId) {
            return (
                this.inventory.hasWeapon(weaponId) ||
                this.party.some(e => e.equipped.weapon === weaponId)
            );
        },

        partyOwnsArmor(armorId) {
            return (
                this.inventory.hasArmor(armorId) ||
                this.party.some(e => e.equipped.armor === armorId)
            );
        },

        partyOwnsRing(ringId) {
            return (
                this.inventory.hasRing(ringId) ||
                this.party.some(e =>
                    e.equipped.ring.left === ringId ||
                    e.equipped.ring.right === ringId
                )
            );
        },

        // Returns "normal", "warning", or "danger" depending on load
        getWeightLevel: function() {
            const percentage =
                this.getWeight() / this.getWeightCapacity();

            return percentage < 0.5
                ? "normal"
                : (percentage < 0.8 ? "warning" : "danger");
        },

        getPartyWeapons: function() {
            const weapons = structuredClone(this.inventory.contents.weapons);

            for (const partyMember of this.party) {
                const memberWeapon = partyMember.equipped.weapon;
                if (memberWeapon) {
                    weapons[memberWeapon] = (weapons[memberWeapon] || 0) + 1;
                }
            }

            const sortedWeapons = {};
            for (const weaponId of Object.keys(WEAPONS)) {
                if (Object.hasOwn(weapons, weaponId)) {
                    sortedWeapons[weaponId] = weapons[weaponId];
                }
            }

            return sortedWeapons;
        },

        getPartyArmor: function() {
            const armor = structuredClone(this.inventory.contents.armor);

            for (const partyMember of this.party) {
                const memberArmor = partyMember.equipped.armor;
                if (memberArmor) {
                    armor[memberArmor] = (armor[memberArmor] || 0) + 1;
                }
            }

            const sortedArmor = {};
            for (const armorId of Object.keys(ARMOR)) {
                if (Object.hasOwn(armor, armorId)) {
                    sortedArmor[armorId] = armor[armorId];
                }
            }

            return sortedArmor;
        },

        getPartyRings: function() {
            const rings = structuredClone(this.inventory.contents.rings);

            for (const partyMember of this.party) {
                const memberRings =
                    Object.values(partyMember.equipped.ring).filter(e => e);

                for (const ringId of memberRings) {
                    rings[ringId] = (rings[ringId] || 0) + 1;
                }
            }

            const sortedRings = {};
            for (const ringId of Object.keys(RINGS)) {
                if (Object.hasOwn(rings, ringId)) {
                    sortedRings[ringId] = rings[ringId];
                }
            }

            return sortedRings;
        },

        getFullInventoryContents: function() {
            const contents = structuredClone(this.inventory.contents);

            for (const partyMember of this.party) {
                const equipment = partyMember.equipped;

                if (equipment.weapon !== null) {
                    contents.weapons[equipment.weapon] =
                        (contents.weapons[equipment.weapon] || 0) + 1;
                }

                if (equipment.armor !== null) {
                    contents.armor[equipment.armor] =
                        (contents.armor[equipment.armor] || 0) + 1;
                }

                if (equipment.ring.left !== null) {
                    contents.rings[equipment.ring.left] =
                        (contents.rings[equipment.ring.left] || 0) + 1;
                }

                if (equipment.ring.right !== null) {
                    contents.rings[equipment.ring.right] =
                        (contents.rings[equipment.ring.right] || 0) + 1;
                }
            }

            return contents;
        },

        party: [],
        get leader() {
            return this.party[0] ?? null;
        },
        maxPartyMembers: 6,
        addPartyMember: function(partyMember) {
            if (this.party.length >= this.maxPartyMembers) {
                console.warn(
                    "Cannot add a new member because the party is full",
                    { partyMember }
                );
                return false;
            }

            partyMember.parent = this;
            this.party.push(partyMember);
            const statuses = this.statusEffectService ?? partyMember.statusService;
            if (statuses && ! statuses.record(partyMember)) statuses.attach(partyMember, null, {
                active: () => Boolean(partyMember.parent?.isActive && partyMember.parent?.isAlive),
                valid: () => partyMember.parent?.party?.includes(partyMember) === true,
            });
            this.onAddPartyMember?.(partyMember);
            this.onPartyChange?.();
            return true;
        },
        releasePartyMember: function(partyMember) {
            const partyCountBeforeRelease = this.party.length;
            this.party = this.party.filter(e => e.id !== partyMember.id);

            if (this.party.length === partyCountBeforeRelease) {
                console.warn("No party member was released", { partyMember });
                return false;
            }

            this.onReleasePartyMember?.(partyMember);
            this.onPartyChange?.();

            return true;
        },
        partyIsFull: function() {
            return this.party.length >= this.maxPartyMembers;
        },
        purgeDeadPartyMembers: function() {
            this.party = this.party.filter(e => ! e.isDead());
        },

        getEffectivePartyHp: function() {
            const hpValues = {};
            for (const p of this.party) {
                hpValues[p.id] = {
                    hp: p.getEffectiveCoreStat("hp"),
                    maxHp: p.getEffectiveCoreStat("maxHp"),
                };
            }

            return hpValues;
        },

        describeEffectivePartyHpDiff: function(
            previousHpValues,
            currentHpValues
        ) {
            if (typeof previousHpValues !== "object") {
                console.error(
                    "previousHpValues must be an object",
                    { previousHpValues }
                );
                return "";
            }

            if (typeof currentHpValues !== "object") {
                console.error(
                    "currentHpValues must be an object",
                    { currentHpValues }
                );
                return "";
            }

            const diff = [];
            const className =
                this.id === playerEntity.id ? "friendly" : "enemy";

            for (const stringId of Object.keys(previousHpValues)) {
                const id = parseInt(stringId, 10);
                const previousHp = previousHpValues[id].hp;
                const previousMaxHp = previousHpValues[id].maxHp;
                const validPreviousValues =
                    Number.isInteger(previousHp) &&
                    Number.isInteger(previousMaxHp);

                if (! validPreviousValues) {
                    console.error(
                        "Invalid previous HP values",
                        { id, values: previousHpValues[id] }
                    );
                    continue;
                }

                const { hp, maxHp } = currentHpValues[id];

                const validValues =
                    Number.isInteger(hp) &&
                    Number.isInteger(maxHp);

                if (! validValues) {
                    console.error(
                        "Invalid HP values",
                        { id, values: currentHpValues[id] }
                    );
                    continue;
                }

                if (previousHp === hp && previousMaxHp === maxHp) {
                    continue;
                }

                const partyMember = this.party.find(e => e.id === id);
                if (! partyMember) {
                    console.error("Party member disappeared", { id });
                    continue;
                }

                const displayName =
                    `<span class="${className}">${partyMember.name}</span>`;

                if (previousHp > hp) {
                    const displayHp = `${previousHp - hp} HP`;
                    const suffix = partyMember.isDead()
                        ? ` and <span class="bad">fucking died!</span>`
                        : ".";

                    diff.push(
                        `${displayName} lost <span class="bad">${displayHp}` +
                        `</span>${suffix}`
                    );
                } else if (previousHp < hp) {
                    const displayHp = `+${previousHp - hp} HP`;
                    const suffix = hp === maxHp
                        ? ` and <span class="good">is back to full health!` +
                            `</span>`
                        : ".";

                    diff.push(
                        `${displayName} recovered <span class="good">` +
                        `${displayHp}</span>${suffix}`
                    );
                }
            }

            return diff.length === 0
                ? `Nothing happened.`
                : `<ul>` + diff.map(e => `<li>${e}</li>`).join("") + `</ul>`;
        },

        healParty: function(hp) {
            for (const partyMember of this?.party || []) {
                partyMember.heal(hp);
            }
        },

        /**
         * Damages all party members
         *
         * @param hp Number|function Damage or function that determines it
         * @return bool True if the damage was effective against the party
         */
        applyPartyMemberDamage(partyMember, amount, source = null) {
            const statuses = partyMember.statusService;
            if (Number.isSafeInteger(amount) && amount >= 0 && statuses?.record(partyMember)) {
                const battle = statuses.battle?.isActive && statuses.battle.isActiveBattleParticipant(partyMember) ? statuses.battle : null;
                const version = battle?.responseVersion;
                return Boolean(statuses.resolve({ actor: source, target: partyMember, amount, mode: "direct", battle,
                    isValid: () => ! battle || battle.isActive && battle.responseVersion === version }));
            }
            return partyMember.damage(amount);
        },

        damageParty: function(hp, source = null) {
            const hpIsValid =
                typeof hp === "function" ||
                Number.isInteger(hp) ||
                hp === Infinity;

            if (! hpIsValid) {
                console.error("hp must be an integer or a function", { hp });
                return false;
            }

            let damageWasEffective = false;

            for (const partyMember of this?.party || []) {
                const damaged =
                    this.applyPartyMemberDamage(partyMember, typeof hp === "function" ? hp() : hp, source);
                damageWasEffective ||= damaged;
            }

            return damageWasEffective;
        },

        checkForDeath: function() {
            if (! this.isAlive) {
                return;
            }

            const partyIsDead =
                this.party.filter(e => ! e.isDead()).length === 0;

            if (partyIsDead && ! this.deferCombatDefeat) {
                this.die();
            }
        },

        die: function(killedByEntity = null) {
            killedByEntity?.killedMonsters?.(this.party.length);
            this.isAlive = false;
            this.onDie?.(killedByEntity);
            this.gameMap?.entityChanged(this);
        },

        // Fires after all party members have died
        onDie: function() {
            this.isActive = false;
        },

        /**
         * Heals the whole party relative to each member's max HP
         *
         * Note that this applies 3x as much to the player
         * This logic may move to the healing tile specifically since the
         * healing tile should heal 0.3x the player's max HP, but 0.1 for
         * everyone else
         *
         * @param float fractionalHp The fractional value of the member's max HP
         */
        healPartyFractional: function(fractionalHp) {
            for (const partyMember of this?.party || []) {
                const multiplier =
                    fractionalHp * (partyMember.name === "player" ? 3 : 1);

                const healHp = Math.ceil(
                    partyMember.getEffectiveCoreStat("maxHp") * fractionalHp
                );

                partyMember.heal(healHp);
            }
        },

        /**
         * Damages the whole party relative to each member's max HP
         *
         * @param float fractionalHp The fractional value of the member's max HP
         * @return Array of objects containing party damage values
         */
        damagePartyFractional: function(fractionalHp, source = null) {
            const damageValues = [];

            for (const partyMember of this?.party || []) {
                const damageHp = Math.ceil(
                    partyMember.getEffectiveCoreStat("maxHp") * fractionalHp
                );

                this.applyPartyMemberDamage(partyMember, damageHp, source);
                damageValues.push({ partyMemberId: partyMember.id, damageHp });
            }

            return damageValues;
        },

        givePartyExperience: function(experiencePoints) {
            for (const partyMember of this?.party || []) {
                partyMember.giveExperience(experiencePoints);
            }
        },

        partyMemberHasRingEquipped: function(ringId) {
            for (const partyMember of this?.party || []) {
                const hasRingEquipped = (
                    partyMember?.equipped?.ring?.leftHand === ringId ||
                    partyMember?.equipped?.ring?.rightHand === ringId
                );

                if (hasRingEquipped) {
                    return true;
                }
            }

            return false;
        },

        talk: function(
            partyMemberId = null,
            playerMessage = null,
            onTalkEnd = null
        ) {
            const partyMember = partyMemberId
                ? this.party.find(e => e.id === partyMemberId)
                : randomEntry(
                    this.party.filter(e =>
                        Array.isArray(e?.talkSlots) &&
                        e.talkSlots.length > 0
                    )
                );

            if (! partyMember) {
                console.debug("No party members to talk to", { partyMemberId });
                return;
            }

            if (partyMember.isDead()) {
                updateBattleLog(
                    `<span class="friendly">${partyMember.name}</span> isn't ` +
                    `saying much anymore...`
                );

                return;
            }

            updateBattleLog(
                `<span class="player">--you pull out your translator-- </span>`
            );

            const showPortrait = ! BattleSystem.isActive && partyMember?.type;
            partyMember.say(
                partyMember.generateStatement(playerMessage),
                showPortrait,
                onTalkEnd
            );
        },

        applyEnvironmentDynamics: function(id, dynamics = []) {
            let normalized;
            try {
                normalized = normalizeEnvironmentDynamics(dynamics, id);
            } catch (error) {
                console.error(error.message, { id, dynamics });
                return false;
            }

            this.removeEnvironmentDynamics(id);
            this.environmentDynamics.push(...normalized);
            return true;
        },

        removeEnvironmentDynamics: function(id) {
            if (typeof id !== "string" ||
                ! EnvironmentDynamicIdPattern.test(id)) {
                return false;
            }
            const previousLength = this.environmentDynamics.length;
            this.environmentDynamics =
                this.environmentDynamics.filter(e => e.id !== id);
            return this.environmentDynamics.length !== previousLength;
        },
    };

    Object.defineProperty(mapEntity, "id", {
        writable: false,
        configurable: false,
    });

    return mapEntity;
}

MapEntityBuilder.normalizeEnvironmentDynamics = normalizeEnvironmentDynamics;

if (typeof module !== "undefined") {
    module.exports = MapEntityBuilder;
}
