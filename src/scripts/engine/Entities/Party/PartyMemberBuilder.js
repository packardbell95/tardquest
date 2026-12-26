"use strict";

const PartyMemberBuilderMoves = typeof PartyMemberMoves !== "undefined" ? PartyMemberMoves
    : typeof require === "function" ? require("./PartyMemberMoves.js") : null;

const PartyMemberBuilderVoice =
    typeof PartyMemberVoice !== "undefined"
        ? PartyMemberVoice
        : typeof require === "function"
            ? require("./PartyMemberVoice.js")
            : null;

/**
 * The PartyMemberBuilder creates party members
 *
 * Party members are typically contained within a MapEntity's party
 */
function PartyMemberBuilder(name, stats = {}) {
    PartyMemberBuilder.partyMemberId = PartyMemberBuilder.partyMemberId || 1;

    const partyMember = {
        ...PartyMemberBuilderMoves.methods,
        learnedMoves: [],
        id: PartyMemberBuilder.partyMemberId++,
        name: typeof name === "string" && name.length > 0
            ? name
            : "Anonymous",
        battleSpriteId: name.split(/[ -]/).map((e, i) =>
            i === 0
                ? e.toLowerCase()
                : e.slice(0, 1).toUpperCase() + e.slice(1)
        ).join(""),
        visible: true,
        portrait: { },
        // statusConditions: {},
        statPoints: 0,
        equipped: {
            weapon: null,
            armor: null,
            ring: {
                left: null,
                right: null,
            },
        },
        persuadedBy: {
            partyMemberId: null,
            name: null,
            utteranceIds: [],
        },
        persuasion: { disposition: {} },
        battleStatuses: {}, // Compatibility-only persuasion enrage; never persistent.
        statusEffects: [],
        statusService: null,
        statusOwnerKey: null,

        rename: function(newName) {
            if (! typeof newName === "string") {
                console.log("Party member's name must be a string", { newName });
                return false;
            }

            const formattedName = newName.trim();
            if (formattedName.length === 0) {
                console.log("Party member's name can't be empty", { newName });
                return false;
            }

            if (formattedName === this.name) {
                console.log(
                    "Party member's new name is the same as the old one",
                    { newName }
                );
                return false;
            }

            const oldName = this.name;
            this.name = newName;
            this.onRename?.(oldName, newName);
            return true;
        },

        getWeight: function() {
            return (
                (WEAPONS[this.equipped.weapon]?.weight || 0) +
                (ARMOR[this.equipped.armor]?.weight || 0) +
                (RINGS[this.equipped.ring.left]?.weight || 0) +
                (RINGS[this.equipped.ring.right]?.weight || 0)
            );
        },

        stats: { ...stats },

        isCoreStat: function(name) {
            return [
                "hp", "maxHp", "defense", "strength", "persuasion",
                "endurance", "speed", "luck",
            ].includes(name);
        },

        isProgressionStat: function(name) {
            return ["level", "experience"].includes(name);
        },

        statEventHandlers: {
            core: {},
            progression: {},
        },

        incrementCoreStat: function(name, amount = 1) {
            if (! this.isCoreStat(name)) {
                console.error("Unrecognized core stat", { name, amount });
                return;
            }

            if (! Number.isInteger(amount)) {
                console.error("Amount is not an integer", { name, amount });
                return;
            }

            this.stats.core[name] += amount;

            if (typeof this.statEventHandlers.core[name] === "function") {
                this.statEventHandlers.core[name](
                    this.getEffectiveCoreStat(name),
                    this.stats.core[name],
                );
            }
        },

        /**
         * Adjusts a persistent, non-HP base core stat without allowing the
         * runtime value to leave the same bounds accepted by World data.
         *
         * HP deliberately has its own damage/healing paths so those changes
         * cannot bypass death and UI notifications.
         */
        adjustBaseCoreStat: function(name, amount) {
            const adjustable = [
                "maxHp", "defense", "strength", "persuasion",
                "endurance", "speed", "luck",
            ];
            const current = this.stats?.core?.[name];
            if (! adjustable.includes(name) ||
                ! Number.isSafeInteger(amount) ||
                ! Number.isSafeInteger(current)) {
                return false;
            }
            const result = current + amount;
            const minimum = name === "maxHp" ? 1 : 0;
            if (! Number.isSafeInteger(result) || result < minimum) {
                return false;
            }
            let nextEffectiveMaximum = null;
            if (name === "maxHp") {
                this.stats.core[name] = result;
                try { nextEffectiveMaximum = this.getEffectiveCoreStat("maxHp"); }
                finally { this.stats.core[name] = current; }
            }
            if (name === "maxHp" &&
                (! Number.isSafeInteger(nextEffectiveMaximum) ||
                    nextEffectiveMaximum < 0)) {
                return false;
            }
            if (result === current) {
                return true;
            }

            this.stats.core[name] = result;
            this.statEventHandlers.core[name]?.(
                this.getEffectiveCoreStat(name), result
            );

            if (name === "maxHp") {
                const previousHp = this.stats.core.hp;
                this.stats.core.hp = Math.min(previousHp, nextEffectiveMaximum);
                if (this.stats.core.hp !== previousHp) {
                    this.updateHp();
                }
            }
            return true;
        },

        /** Heal a living member and report the number of HP actually restored. */
        healCoreHp: function(amount) {
            if (! Number.isSafeInteger(amount) || amount < 0 ||
                ! Number.isSafeInteger(this.stats?.core?.hp) ||
                this.isDead()) {
                return 0;
            }
            const before = this.stats.core.hp;
            const maximum = Math.max(0, this.getEffectiveCoreStat("maxHp"));
            if (! Number.isSafeInteger(maximum)) {
                return 0;
            }
            const after = Math.min(before + amount, maximum);
            if (! Number.isSafeInteger(after) || after <= before) {
                return 0;
            }
            this.stats.core.hp = after;
            this.updateHp();
            return after - before;
        },

        getEffectiveCoreStat: function(statName) {
            const value = this.getEquipmentCoreStat(statName);
            return statName === "hp" || ! this.statusService ? value : this.statusService.effective(this, "core", statName, value);
        },

        getEquipmentCoreStat: function(statName) {
            if (! this.isCoreStat(statName)) {
                console.error(
                    "Unrecognized core stat",
                    { statName, amount }
                );
                return;
            }

            return this.stats.core[statName] +
                (
                    WEAPONS[this.equipped?.weapon]
                        ?.coreStatModifiers?.[statName] || 0
                ) + (
                    ARMOR[this.equipped?.armor]
                        ?.coreStatModifiers?.[statName] || 0
                ) + (
                    RINGS[this.equipped?.ring?.left]
                        ?.coreStatModifiers?.[statName] || 0
                ) + (
                    RINGS[this.equipped?.ring?.right]
                        ?.coreStatModifiers?.[statName] || 0
                );
        },

        getEffectiveStat: function(stat) {
            /**
             * @TODO Fill this in with actual functionality based on inventory
            const equippedArmor = player.inventory.getEquippedArmor();
            const equippedRings = player.inventory.getEquippedRings();

            function getRingEffect(stat) {
                return (
                    (equippedRings?.leftHand?.effects?.[stat] || 0) +
                    (equippedRings?.rightHand?.effects?.[stat] || 0)
                );
            }

            return {
                hp: player.hp,
                maxHp: player.maxHp + getRingEffect('maxHp'),
                defense:
                    player.defense +
                    (equippedArmor?.defense || 0) +
                    getRingEffect('defense'),
                strength: player.strength,
                persuasion: getEffectiveStat('persuasion'),
                maxPersuasionAttempts:
                    getEffectiveStat("persuasionAttempts"),
                speed: player.speed + getRingEffect('speed'),
                luck: player.luck + getRingEffect('luck'),
                endurance: player.endurance,
                carryWeight: player.inventory.getWeight(),
                carryWeightLimit: player.getCarryWeightLimit(),
            };
            */

            return this.stats.core[stat] || null;
        },

        traits: {
            sightRange: 2,
            sightSensitivity: 1,
            fieldOfView: 90,
            hearingRange: 5,
            hearingSensitivity: 1,
            persuasionAttempts: 0,
            hands: ["left", "right"], // @TODO Remove?
            canAttack: true,
            canPersuade: false,
            canRun: true,
            canUse: false,
            canEquip: true,
            isFlying: false,
        },

        rewards: {
            exp: {
                base: 10,
                levelMultiplier: 1.25,
            },
        },

        getEffectiveTrait: function(traitName) {
            const value = this.getEquipmentTrait(traitName);
            return this.statusService ? this.statusService.effective(this, "trait", traitName, value) : value;
        },

        getEquipmentTrait: function(traitName) {
            switch (traitName) {
                // Integer values
                case "sightRange":
                case "sightSensitivity":
                case "fieldOfView":
                case "hearingRange":
                case "hearingSensitivity":
                case "persuasionAttempts":
                    return (
                        (this.traits?.[traitName] || 0) +
                        (
                            WEAPONS[this.equipped?.weapon]
                                ?.coreTraitModifiers?.[traitName] || 0
                        ) + (
                            ARMOR[this.equipped?.armor]
                                ?.coreTraitModifiers?.[traitName] || 0
                        ) + (
                            RINGS[this.equipped?.ring?.left]
                                ?.coreTraitModifiers?.[traitName] || 0
                        ) + (
                            RINGS[this.equipped?.ring?.right]
                                ?.coreTraitModifiers?.[traitName] || 0
                        )
                    );

                // Boolean values
                // @TODO Figure out how to handle tiebreakers
                //       This shouldn't happen normally, but if two pieces of
                //       gear affect the same trait oppositely, one must win
                case "canAttack":
                case "canPersuade":
                case "canRun":
                case "canUse":
                case "canEquip":
                case "isFlying":
                    const weaponHasTrait =
                        typeof WEAPONS[this.equipped?.weapon]
                            ?.coreTraitModifiers?.[traitName] === "boolean";
                    if (weaponHasTrait) {
                        return WEAPONS[this.equipped.weapon]
                            .coreTraitModifiers[traitName];
                    }

                    const armorHasTrait =
                        typeof ARMOR[this.equipped?.armor]
                            ?.coreTraitModifiers?.[traitName] === "boolean";
                    if (armorHasTrait) {
                        return ARMOR[this.equipped.armor]
                            .coreTraitModifiers[traitName];
                    }

                    const leftRingHasTrait =
                        typeof RINGS[this.equipped?.ring?.left]
                            ?.coreTraitModifiers?.[traitName] === "boolean";
                    if (leftRingHasTrait) {
                        return RINGS[this.equipped.ring.left]
                            .coreTraitModifiers[traitName];
                    }

                    const rightRingHasTrait =
                        typeof RINGS[this.equipped?.ring?.right]
                            ?.coreTraitModifiers?.[traitName] === "boolean";
                    if (rightRingHasTrait) {
                        return RINGS[this.equipped.ring.right]
                            .coreTraitModifiers[traitName];
                    }

                    break;
            }

            return this.traits?.[traitName] || null;
        },

        release: function() {
            if (! this.parent) {
                return;
            }

            this.parent.releasePartyMember(this);
            this.onRelease?.();
        },

        isDead: function() {
            return this.stats.core.hp <= 0;
        },

        getExperienceRequiredForLevelUp: function() {
            return this.stats.progression.level * 40;
        },

        giveExperience: function(experiencePoints) {
            this.stats.progression.experience += experiencePoints;
            this.onGiveExperience?.(experiencePoints);

            const shouldLevelUp =
                this.stats.progression.experience >=
                this.getExperienceRequiredForLevelUp();

            if (shouldLevelUp) {
                this.levelUp();
            }
        },

        // @TODO Fix leveling so rolled over experience can level multiple times
        levelUp: function() {
            const experienceRequired = this.getExperienceRequiredForLevelUp();
            const diff = this.stats.progression.experience - experienceRequired;
            const rolledOverExp = Math.max(0, diff);
            if (this.stats.progression.hasOwnProperty("totalExperience")) {
                this.stats.progression.totalExperience += experienceRequired;
            }

            const wasDead = this.isDead();
            this.stats.progression.level++;
            this.stats.progression.experience = rolledOverExp;
            this.stats.core.hp = this.getEffectiveCoreStat("maxHp");

            if (wasDead) this.statusService?.boundary("revival", [this]);
            this.onLevelUp?.();
        },

        // @TODO Make these functions respect effective stats
        /**
         * Heals a living party member
         *
         * @param Number hp The number of hit points to heal by
         * @param bool refreshStats True if the stats should be auto-refreshed
         * @return bool True if the healing was effective
         */
        heal: function(hp, refreshStats = true) {
            if (this.isDead()) {
                return false;
            }

            this.stats.core.hp = Math.min(
                this.stats.core.hp + hp,
                this.getEffectiveCoreStat("maxHp")
            );

            if (refreshStats) {
                this.updateHp();
            }

            return true;
        },

        /**
         * Damages a living party member
         *
         * @param Number hp The number of hit points to deduct
         * @param bool refreshStats True if the stats should be auto-refreshed
         * @return bool True if the damage was effective
         */
        damage: function(hp, refreshStats = true) {
            if (this.isDead()) {
                return false;
            }

            this.stats.core.hp = Math.max(this.stats.core.hp - hp, 0);
            if (refreshStats) {
                this.updateHp();
            }

            return true;
        },

        updateHp: function() {
            const hasHpEventHandler =
                typeof this.statEventHandlers?.core?.hp === "function";
            if (hasHpEventHandler) {
                this.statEventHandlers.core.hp(
                    this.getEffectiveCoreStat("hp"),
                    this.stats.core.hp
                );
            }

            if (this.stats.core.hp <= 0) {
                if (this.parent) {
                    this.parent.checkForDeath();
                }

                this.onDie?.();
            }
        },

        refreshStats: function() {
            const handlers = this.statEventHandlers ?? { core: {}, progression: {} };

            // Core stats
            for (const key of Object.keys(this.stats?.core || {})) {
                const hasCallback = typeof handlers.core[key] === "function";

                if (hasCallback) {
                    handlers.core[key](
                        this.getEffectiveCoreStat(key),
                        this.stats.core[key],
                    );
                }
            }

            // Progression stats
            const hasExperienceCallback =
                typeof handlers.progression?.experience === "function";
            if (hasExperienceCallback) {
                handlers.progression.experience(
                    this.stats.progression.experience,
                    this.getExperienceRequiredForLevelUp()
                );
            }

            const hasLevelCallback =
                typeof handlers.progression?.level === "function";
            if (hasLevelCallback) {
                handlers.progression.level(this.stats.progression.level);
            }
        },

        _statsMeetRequirements(requirements) {
            if (! requirements) {
                return true;
            }

            const keys = Object.keys(requirements);

            for (const key of keys) {
                if (requirements[key] > this.stats.core[key]) {
                    return false;
                }
            }

            return true;
        },

        canEquipWeapon(weaponId) {
            const weapon = WEAPONS[weaponId];
            if (! weapon) {
                console.error("Unknown weapon", { weaponId });
                return false;
            }

            return this._statsMeetRequirements(weapon.coreStatRequirements);
        },

        canEquipArmor(armorId) {
            const armor = ARMOR[armorId];
            if (! armor) {
                console.error("Unknown armor", { armorId });
                return false;
            }

            return this._statsMeetRequirements(armor.coreStatRequirements);
        },

        canEquipRing(ringId) {
            const ring = RINGS[ringId];
            if (! ring) {
                console.error("Unknown ring", { ringId });
                return false;
            }

            return this._statsMeetRequirements(ring.coreStatRequirements);
        },

        async useItem(itemId, target, context) {
            if (! ITEMS[itemId]) {
                console.error(
                    "Tried to use an item that doesn't exist",
                    { itemId, target, context }
                );
                return false;
            }

            const definition = ITEMS[itemId];
            const itemUsed = await ItemUseCoordinator.use(
                definition, this, target, context, itemId);
            if (! itemUsed) {
                console.log(
                    "Item could not be used",
                    { itemId, target, context }
                );
            }
            return itemUsed;
        },

        _notifyEquipmentScripts(type, previousId, nextId, slot) {
            this.statusService?.changed(this);
            const definitions = type === "weapon" ? WEAPONS :
                type === "armor" ? ARMOR : RINGS;
            const events = [
                [previousId, "afterRemove"], [nextId, "afterEquip"],
            ];
            for (const [id, callback] of events) {
                if (! id || ! definitions[id]?.[callback]) {
                    continue;
                }
                try {
                    definitions[id][callback](this, slot);
                } catch (error) {
                    console.error("Equipment script failed", error);
                }
            }
        },

        unequipWeapon() {
            return this._unequipWeapon();
        },

        _unequipWeapon(suppressCallback = false) {
            if (! this.equipped.weapon) {
                return true;
            }

            const previousWeaponId = this.equipped.weapon;
            this.parent.inventory.addWeapon(previousWeaponId);
            this.equipped.weapon = null;

            if (! suppressCallback) {
                this._notifyEquipmentScripts("weapon",
                    previousWeaponId, null, "weapon");
                this.onWeaponChange?.(previousWeaponId, null);
            }

            return true;
        },

        equipWeapon(weaponId) {
            if (! this.parent.inventory.hasWeapon(weaponId)) {
                console.warn(
                    "Cannot equip a weapon that the map entity doesn't have",
                    { weaponId }
                );
                return false;
            }

            if (! this.canEquipWeapon(weaponId)) {
                console.info(
                    "Party member is not strong enough for this weapon",
                    { weaponId }
                );
                return false;
            }

            const previousWeaponId = this.equipped.weapon;

            if (! this.parent.inventory.deductWeapon(weaponId)) {
                console.error(
                    "Failed to take weapon from the inventory",
                    { weaponId }
                );
                return false;
            }

            if (! this._unequipWeapon(true)) {
                return false;
            }

            this.equipped.weapon = weaponId;
            this._notifyEquipmentScripts("weapon",
                previousWeaponId, weaponId, "weapon");
            this.onWeaponChange?.(previousWeaponId, weaponId);

            return true;
        },

        unequipArmor() {
            return this._unequipArmor();
        },

        _unequipArmor(suppressCallback = false) {
            if (! this.equipped.armor) {
                return true;
            }

            const previousArmorId = this.equipped.armor;
            this.parent.inventory.addArmor(previousArmorId);
            this.equipped.armor = null;

            if (! suppressCallback) {
                this._notifyEquipmentScripts("armor",
                    previousArmorId, null, "armor");
                this.onArmorChange?.(previousArmorId, null);
            }

            return true;
        },

        equipArmor(armorId) {
            if (! this.parent.inventory.hasArmor(armorId)) {
                console.warn(
                    "Cannot equip armor that the map entity doesn't have",
                    { armorId }
                );
                return false;
            }

            if (! this.canEquipArmor(armorId)) {
                console.info(
                    "Party member is not strong enough for this armor",
                    { armorId }
                );
                return false;
            }

            const previousArmorId = this.equipped.armor;

            if (! this.parent.inventory.deductArmor(armorId)) {
                console.error(
                    "Failed to take armor from the inventory",
                    { armorId }
                );
                return false;
            }

            if (! this._unequipArmor(true)) {
                return false;
            }

            this.equipped.armor = armorId;
            this._notifyEquipmentScripts("armor",
                previousArmorId, armorId, "armor");
            this.onArmorChange?.(previousArmorId, armorId);

            return true;
        },

        unequipRing(hand) {
            console.log("unequipRing()", { hand });
            return this._unequipRing(false, hand);
        },

        _unequipRing(suppressCallback, hand) {
            if (! ["left", "right"].includes(hand)) {
                console.warn(
                    "Tried to unequip a ring from an unknown hand",
                    { hand }
                );
                return false;
            }

            const previousRingId = this.equipped.ring[hand];
            if (! previousRingId) {
                return true;
            }

            this.parent.inventory.addRing(previousRingId);
            this.equipped.ring[hand] = null;

            if (! suppressCallback) {
                this._notifyEquipmentScripts("ring", previousRingId, null,
                    hand);
                this.onRingChange?.(hand, previousRingId, null);
            }

            return true;
        },

        equipRing(hand, ringId) {
            console.log("equipRing()", { hand, ringId });
            if (! ["left", "right"].includes(hand)) {
                console.warn(
                    "Tried to equip a ring on an unknown hand",
                    { hand }
                );
                return false;
            }

            if (! this.parent.inventory.hasRing(ringId)) {
                console.warn(
                    "Cannot equip a ring that the map entity doesn't have",
                    { ringId }
                );
                return false;
            }

            if (! this.canEquipRing(ringId)) {
                console.info(
                    "Party member is not strong enough for this ring",
                    { ringId }
                );
                return false;
            }

            const previousRingId = this.equipped.ring[hand];

            if (! this.parent.inventory.deductRing(ringId)) {
                console.error(
                    "Ring could not be taken from the inventory",
                    { ringId }
                );
                return false;
            }

            if (! this._unequipRing(true, hand)) {
                return false;
            }

            this.equipped.ring[hand] = ringId;
            this._notifyEquipmentScripts("ring", previousRingId, ringId, hand);
            this.onRingChange?.(hand, previousRingId, ringId);

            return true;
        },

        voice: PartyMemberBuilderVoice.normalize(),

        // @TODO Move voice-related stuff elsewhere (maybe? Might be fine here
        // since party member voices are associated with each instance)
        // This does a null check that defaults to [], but this should be
        // the talkSlots override, if any
        talkSlots: Array.isArray(null)
            ? []
            : [
                [
                    "You", "I", "What", "Hey", "Listen here, you", "They",
                    "He", "She"
                ],
                [
                    "are", "can't", "should", "will", "must", "need to",
                    "need", "needs", "needed"
                ],
                [
                    "go", "find a", "smack a", "kill the", "eat a",
                    "snack on a", "pick my", "pick your", "obey my",
                    "obey your"
                ],
                [
                    "pot roast", "many pot roasts", "total dumbass", "gay",
                    "friend", "sandwich", "nose", "orbital laser",
                    "Burnout Revenge on the PS2", "one big dandruff"
                ],
                [
                    "?", "!", "!!!", "?!", "...", ".",
                ],
            ],

        allowPlayerMessageTalkSlotOverride: true,

        generateStatement: function(playerMessage) {
            const chosen = this.talkSlots.map(slot => randomEntry(slot));
            const hasPlayerMessage = typeof playerMessage === "string";
            let statement = "";

            const playerMessageFragments =
                this.allowPlayerMessageTalkSlotOverride && hasPlayerMessage
                    ? shuffle(
                        playerMessage
                            .split(/\s+/)
                            // Remove trailing punctuation, convert to lowercase
                            .map(e => e.replace(/\p{P}+$/u, "").toLowerCase())
                            // Return anything that starts with a word character
                            .filter(e => /^\w/.test(e))
                    )
                    : [];

            for (let i = 0; i < chosen.length; i++) {
                if (i === 0) {
                    statement = chosen[i];
                    continue;
                }

                const usePlayerMessageFragment =
                    playerMessageFragments.length > 0 &&
                    Math.random() < 0.5;

                const fragment = usePlayerMessageFragment
                    ? playerMessageFragments.pop()
                    : chosen[i];

                // Add a space if the selected part starts with an alphanumeric
                if (/^\w/.test(fragment)) {
                    statement += " ";
                }

                statement += usePlayerMessageFragment
                    ? `<span class="player">${fragment}</span>`
                    : fragment;
            }

            return statement;
        },

        say: function(message, showPortrait = true, onComplete = null,
            options = {}) {
            if (this.voice) {
                if (showPortrait) {
                    Portrait.showPartyMember(this);
                }

                const callback = () => {
                    showPortrait && Portrait.hide();
                    onComplete?.();
                };

                // Remove any syntax from the message before speaking it
                const $message = document.createElement("span");
                $message.innerHTML = message;
                const spokenMessage = $message.textContent;

                // @TODO Suppress speech synthesis as a flag on the speech
                // synthesizer itself
                const spatialSource = this.parent ?? null;
                const usesSpatialPlayback = spatialSource &&
                    typeof SpeechSynthesizer.spatialPlayback === "function";
                let acousticProfile = options?.acousticProfile;
                if (acousticProfile === undefined && ! usesSpatialPlayback &&
                    SpeechSynthesizer.enabled !== false) {
                    try {
                        acousticProfile =
                            PartyMemberBuilder.acousticProfileProvider?.();
                    } catch (error) {
                        console.error(
                            "Failed to calculate the speech environment",
                            error
                        );
                    }
                }
                SpeechSynthesizer.speak(
                    spokenMessage,
                    this.voice,
                    callback,
                    {
                        acousticProfile,
                        spatialSource,
                        getAcousticProfile: options?.getAcousticProfile,
                        onError: options?.onSpeechError,
                    }
                );
            } else {
                onComplete?.();
            }

            const portraitTint = this.portrait?.tint;

            const nameColorHtml = portraitTint
                ? ` style="color: ${portraitTint}"`
                : "";
            const nameHtml =
                `<span class="name"${nameColorHtml}>` +
                `&lt;${this.name}&gt;</span>`;

            // @TODO: Ensure that updateBattleLog() can handle elements
            updateBattleLog(`<span>${nameHtml} "${message}"</span>`);
        },
    };

    Object.defineProperty(partyMember, "id", {
        writable: false,
        configurable: false,
    });

    return partyMember;
}

PartyMemberBuilder.acousticProfileProvider = null;

PartyMemberBuilder.setAcousticProfileProvider = function(provider = null) {
    if (provider !== null && typeof provider !== "function") {
        throw new TypeError("The acoustic profile provider must be a function.");
    }
    PartyMemberBuilder.acousticProfileProvider = provider;
};

if (typeof module !== "undefined") {
    module.exports = PartyMemberBuilder;
}
