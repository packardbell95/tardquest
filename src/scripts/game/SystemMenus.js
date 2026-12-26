"use strict";

const SystemMenus = (() => {
    const musicIsSuppressed = () =>
        globalThis.TardQuestWorldRuntime?.scriptBridge?.audio
            ?.isMusicSuppressedByPerformance?.() === true;

    const definitions = {
        gameSettings: {
            id: "gameSettings",
            portrait: { name: "settings", text: "Settings" },
            title: "GAME SETTINGS",
            onOpen: () => GameSettingsButton.opened(),
            onClose: () => GameSettingsButton.closed(),
            getOptions: () => [
                {
                    id: "_back",
                    displayText: "Return to the game",
                    description: "Continue your quest",
                },
                {
                    id: "questJournal",
                    displayText: "Quest Journal",
                    description: "Review active, completed, and failed quests",
                },
                {
                    id: "remapControllerButtons",
                    displayText: "Remap gamepad buttons",
                    description: "Customize your controller's layout",
                    className: TqGamepad.connected ? undefined : "muted",
                },
                {
                    id: "toggleMusic",
                    displayText:
                        `${music.isEnabled() ? "Disable" : "Enable"} music`,
                    description: musicIsSuppressed()
                        ? "Wait for the active performance to finish first"
                        : `Turn ${music.isEnabled() ? "off" : "on"} the ` +
                            `in-game music`,
                    className: musicIsSuppressed() ? "muted" : undefined,
                },
                {
                    id: "musicSettings",
                    displayText: "Music selection",
                    description:
                        "Choose which music tracks are able to play at " +
                        "random",
                },
                {
                    id: "toggleSFX",
                    displayText:
                        `${sfxEnabled ? "Disable" : "Enable"} SFX`,
                    description:
                        `${sfxEnabled ? "Disable" : "Enable"} sound effects`
                },
                {
                    id: "toggleSpeech",
                    displayText: "Speech Synthesizer: " + (
                        SpeechSynthesizer.enabled
                            ? SpeechSynthesizer.getModeName()
                            : "Disabled"
                    ),
                    description: SpeechSynthesizer.enabled
                        ? SpeechSynthesizer.getModeDescription()
                        : "Party member and NPC speaking voices are disabled",
                },
                {
                    id: "toggleSkipTitleScreen",
                    displayText: skipTitleScreen
                        ? "Disable quickstart"
                        : "Enable quickstart",
                    description: skipTitleScreen
                        ? "Enable the title screen upon starting the game " +
                            "(enables preloader by default)"
                        : "Skip the title screen automatically upon starting the " +
                            "game (disables preloader by default)",
                },
                {
                    id: "toggleEatRatAnimation",
                    displayText: eatRatAnimationEnabled
                        ? "Disable stat allocation animation"
                        : "Enable stat allocation animation",
                    description: eatRatAnimationEnabled
                        ? "Disable the World's stat allocation presentation"
                        : "Enable the World's stat allocation presentation",
                },
                {
                    id: "toggleBattleAnimations",
                    displayText: `Battle Animations: ${BattleSystem.animationsEnabled ? "On" : "Off"}`,
                    description: "Toggle battle video effects. Dialogue and gameplay still resolve.",
                },
                {
                    id: "toggleBattleTransitionAnimations",
                    displayText: battleTransitionAnimationsEnabled
                        ? "Disable battle transitions"
                        : "Enable battle transitions",
                    description: battleTransitionAnimationsEnabled
                        ? "Disable the curtain animation when entering/leaving " +
                            "battles"
                        : "Enable the curtain animation when entering/leaving " +
                            "battles",
                },
                {
                    id: "toggleAutoDiceroll",
                    displayText: autoDicerollEnabled
                        ? "Disable auto diceroll"
                        : "Enable auto diceroll",
                    description: autoDicerollEnabled
                        ? "Allocate level-up stat points manually"
                        : "Automatically roll stat points on level up",
                },
                {
                    id: "togglePreloader",
                    displayText: preloaderEnabled
                        ? "Disable preloader"
                        : "Enable preloader",
                    description: preloaderEnabled
                        ? "Disable preloading assets (not recommended)"
                        : "Enable preloading assets (recommended)" ,
                },
                {
                    id: "quickSave",
                    displayText: "Quick save",
                    description: GameSaveMenus.getSaveRestriction({
                        kind: "quick",
                        source: "systemMenu",
                    }) || "Update this World's single quick-save record.",
                    disabled: Boolean(GameSaveMenus.getSaveRestriction({
                        kind: "quick",
                        source: "systemMenu",
                    })),
                },
                {
                    id: "saveGame",
                    displayText: "Save game",
                    description: GameSaveMenus.getSaveRestriction() ||
                        "Create or overwrite a save for this World.",
                    disabled: Boolean(GameSaveMenus.getSaveRestriction()),
                },
                {
                    id: "loadGame",
                    displayText: "Load game",
                    description: GameSaveMenus.getLoadRestriction() ||
                        "Restore a saved game for this World.",
                    disabled: Boolean(GameSaveMenus.getLoadRestriction()),
                },
                {
                    id: "resetGame",
                    displayText: "Reset the game",
                    description:
                        "Abandon your current game and return to the title screen",
                },
            ],
            select: (selectedOptionId) => {
                switch (selectedOptionId) {
                    case "questJournal":
                        QuestJournal.open();
                        break;
                    case "remapControllerButtons":
                        if (! TqGamepad.connected) {
                            updateBattleLog(
                                `<span class="bad">Buttons cannot be remapped ` +
                                `until you <span class="action">connect your ` +
                                `controller.</span>`
                            );
                            break;
                        }

                        menu.open(definitions.remapControllerButtons);
                        break;
                    case "toggleMusic":
                        if (musicIsSuppressed()) {
                            break;
                        }
                        music.toggle();
                        saveSettings();
                        menu.render();
                        break;
                    case "musicSettings":
                        menu.open(definitions.musicSettings);
                        break;
                    case "toggleSFX":
                        sfxEnabled = ! sfxEnabled;
                        const battleVideo = document.getElementById(
                            "battlePresentationVideo"
                        );
                        if (battleVideo) {
                            battleVideo.muted = !sfxEnabled;
                        }
                        globalThis.TardQuestWorldRuntime?.scriptBridge?.audio
                            ?.setSoundEnabled?.(sfxEnabled);
                        saveSettings();
                        menu.render();
                        break;
                    case "toggleSpeech":
                        const speechModes =
                            Object.keys(SpeechSynthesizer.getModes());
                        if (! SpeechSynthesizer.enabled) {
                            SpeechSynthesizer.enabled = true;
                            SpeechSynthesizer.setMode(speechModes[0]);
                        } else {
                            const speechMode = SpeechSynthesizer.getMode();
                            const speechModeIndex = speechModes.indexOf(speechMode);
                            const nextIndex = speechModeIndex + 1;
                            nextIndex >= speechModes.length
                                ? SpeechSynthesizer.enabled = false
                                : SpeechSynthesizer.setMode(speechModes[nextIndex]);
                        }
                        saveSettings();
                        menu.render();
                        break;
                    case "toggleSkipTitleScreen":
                        skipTitleScreen = ! skipTitleScreen;
                        preloaderEnabled = ! skipTitleScreen;
                        saveSettings();
                        menu.render();
                        break;
                    case "toggleEatRatAnimation":
                        eatRatAnimationEnabled = ! eatRatAnimationEnabled;
                        saveSettings();
                        menu.render();
                        break;
                    case "toggleBattleAnimations":
                        BattleSystem.animationsEnabled = ! BattleSystem.animationsEnabled;
                        localStorage.setItem("battleAnimationsEnabled", String(BattleSystem.animationsEnabled));
                        menu.render();
                        break;
                    case "toggleBattleTransitionAnimations":
                        battleTransitionAnimationsEnabled =
                            ! battleTransitionAnimationsEnabled;
                        saveSettings();
                        menu.render();
                        break;
                    case "toggleAutoDiceroll":
                        autoDicerollEnabled = ! autoDicerollEnabled;
                        saveSettings();
                        menu.render();
                        break;
                    case "togglePreloader":
                        preloaderEnabled = ! preloaderEnabled;
                        saveSettings();
                        menu.render();
                        break;
                    case "saveGame":
                        GameSaveMenus.openSaveMenu();
                        break;
                    case "quickSave":
                        GameSaveMenus.quickSave();
                        break;
                    case "loadGame":
                        GameSaveMenus.openLoadMenu();
                        break;
                    case "resetGame":
                        menu.open(definitions.resetGameConfirmation);
                        break;
                }
            },
        },

        remapControllerButtons: {
            title: "REMAP CONTROLLER BUTTONS",
            getOptions: () => [
                {
                    id: "primary",
                    displayText: "Primary Action",
                    description:
                        "Used for confirmation in menus or waiting during " +
                        "exploration",
                    trailText: TqGamepad.getMappedButtonLabel("primary"),
                    className:
                        TqGamepad.isMapped("primary") ? undefined : "bad",
                },
                {
                    id: "cancel",
                    displayText: "Cancel",
                    description:
                        "Used for backing out of menus and closing modals",
                    trailText: TqGamepad.getMappedButtonLabel("cancel"),
                    className:
                        TqGamepad.isMapped("cancel") ? undefined : "bad",
                },
                {
                    id: "menu",
                    displayText: "Pause / Game Settings Menu",
                    description: "Used for pausing the game and changing settings",
                    trailText: TqGamepad.getMappedButtonLabel("menu"),
                    className:
                        TqGamepad.isMapped("menu") ? undefined : "bad",
                },
                {
                    id: "inventory",
                    displayText: "Inventory",
                    description: "Opens your inventory",
                    trailText: TqGamepad.getMappedButtonLabel("inventory"),
                    className:
                        TqGamepad.isMapped("inventory") ? undefined : "bad",
                },
                {
                    id: "talk",
                    displayText: "Talk to Party",
                    description: "Talk to your party members",
                    trailText: TqGamepad.getMappedButtonLabel("talk"),
                    className:
                        TqGamepad.isMapped("talk") ? undefined : "bad",
                },
                {
                    id: "strafeLeft",
                    displayText: "Strafe Left",
                    description: "Step one space to the left during exploration",
                    trailText: TqGamepad.getMappedButtonLabel("strafeLeft"),
                    className:
                        TqGamepad.isMapped("strafeLeft") ? undefined : "bad",
                },
                {
                    id: "strafeRight",
                    displayText: "Strafe Right",
                    description: "Step one space to the right during exploration",
                    trailText: TqGamepad.getMappedButtonLabel("strafeRight"),
                    className:
                        TqGamepad.isMapped("strafeRight") ? undefined : "bad",
                },
                {
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to game settings",
                },
            ],
            select: action => {
                const splitName = action.replace(/([A-Z])/g, " $1");
                const actionDisplayName =
                    splitName.charAt(0).toUpperCase() + splitName.slice(1);
                const actionDisplayHtml =
                    `<span class="friendly">${actionDisplayName}</span>`;

                updateBattleLog(
                    `Press the controller button that you want to use for ` +
                    `${actionDisplayHtml}`
                );

                TqGamepad.captureNextButton({
                    action,
                    onCapture: function(input) {
                        for (const key in TqGamepad.inputMap) {
                            if (TqGamepad.inputMap[key] === input.index) {
                                TqGamepad.inputMap[key] = null;
                            }
                        }

                        TqGamepad.inputMap[action] = input.index;
                        updateBattleLog(
                            `${actionDisplayHtml} is now mapped to ` +
                            `<span class="good">${input.label}</span>`
                        );

                        menu.render();
                    },
                    onCancel: function() {
                        console.log("No button selected.");
                    },
                });
            },
            onClose: () => TqGamepad.cancelCapture(),
        },

        musicSettings: {
            title: "MUSIC SETTINGS",
            getOptions: () => [
                {
                    id: "explorationMusicSettings",
                    displayText: "Exploration music",
                    description: "Pick which songs play during exploration",
                },
                {
                    id: "battleMusicSettings",
                    displayText: "Battle music",
                    description: "Pick which songs play during battle",
                },
                {
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to game settings",
                },
            ],
            select: (selectedMenuId) => {
                const selectedMenu = {
                    explorationMusicSettings:
                        definitions.explorationMusicSettings,
                    battleMusicSettings: definitions.battleMusicSettings,
                }[selectedMenuId];

                if (selectedMenu) {
                    menu.open(selectedMenu);
                }
            },
        },

        explorationMusicSettings: {
            title: "EXPLORATION MUSIC",
            landingHtml: () =>
                "Select which exploration tracks to include in rotation",
            getOptions: () => {
                const tracks = music.getTracks("exploration");
                const options = tracks.map(track => {
                    const verb = track.enabled ? "disable" : "enable";
                    const description = `Select to ${verb} this track`
                    const className = track.enabled ? undefined : "muted";

                    return {
                        id: track.id,
                        displayText: `${track.title} - ${track.artist}`,
                        description,
                        className,
                    };
                });

                options.push({
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to music settings",
                });

                return options;
            },
            select: (trackId) => {
                music.tagToggle("exploration", trackId);
                saveSettings();
                menu.render();
            },
        },

        battleMusicSettings: {
            title: "BATTLE MUSIC",
            landingHtml: () => "Select which battle tracks to include in rotation",
            getOptions: () => {
                const options = music.getTracks("battle").map(track => {
                    const verb = track.enabled ? "disable" : "enable";
                    const description = `Select to ${verb} this track`
                    const className = track.enabled ? undefined : "muted";

                    return {
                        id: track.id,
                        displayText: `${track.title} - ${track.artist}`,
                        description,
                        className,
                    };
                });

                options.push({
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to music settings",
                });

                return options;
            },
            select: (trackId) => {
                music.tagToggle("battle", trackId);
                saveSettings();
                menu.render();
            },
        },

        resetGameConfirmation: {
            title: "RESET GAME",
            landingHtml: () =>
                "Are you sure you want to reset the game?",
            getOptions: () => [
                {
                    id: "_back",
                    displayText: "NO! Do not reset the game!",
                    description: "Go back to the previous menu",
                },
                {
                    id: "reset",
                    displayText: "Yes, waste my progress",
                    description:
                        "Abandon the current game and start again from the first " +
                        "floor",
                },
            ],
            select: () => window.location.reload(),
        },

        inventory: {
            id: "inventory",
            portrait: { name: "inventory", text: "Inventory" },
            title: "INVENTORY",
            landingHtml: () => {
                return playerEntity.inventory.isEmpty()
                    ? "You own nothing. Klaus Schwab would be proud"
                    : null;
            },
            itemsRestricted: () => (
                BattleSystem.isActive && (
                    ! BattleSystem
                        .playerEntity
                        .party[BattleSystem?.playerPartyMemberIndex]
                        ?.getEffectiveTrait("canUse") ||
                    BattleSystem.battleRestrictions.includes("playerEntityUseItem")
                ) || (
                    ! BattleSystem.isActive &&
                    ! playerEntity.leader.getEffectiveTrait("canUse")
                )
            ),
            getOptions: () => [
                {
                    id: "inventoryItems",
                    displayText: "Items",
                    description: "View your consumable items.",
                    className: menu.getCurrentMenuData()?.itemsRestricted()
                        ? "tooExpensive"
                        : undefined,
                },
                {
                    id: "inventoryEquipment",
                    displayText: "Equipment",
                    description: "View and change your equipped weapon and armor.",
                    className: BattleSystem.isActive
                        ? "tooExpensive"
                        : undefined,
                },
                {
                    id: "_back",
                    displayText: "[Back]",
                    description: "Get back to playing the game",
                }
            ],
            select: (selectedOptionId) => {
                const itemsRestricted =
                    selectedOptionId === "inventoryItems" &&
                    menu.getCurrentMenuData()?.itemsRestricted();

                if (itemsRestricted) {
                    updateBattleLog(
                        `Items are <span class="bad">off limits!</span>`
                    );
                    return;
                }

                // When in battle, disable equipment submenus
                const submenuDisabled =
                    selectedOptionId === "inventoryEquipment" &&
                    BattleSystem.isActive;

                if (submenuDisabled) {
                    updateBattleLog(
                        `Your foe's <span class="action">deathly stare</span> ` +
                        `prevents you from wanting to strip down into a new set ` +
                        `of equipment!`
                    );
                    return;
                }
                const selectedMenu = {
                    inventoryItems: definitions.inventoryItems,
                    inventoryEquipment: definitions.inventoryEquipment,
                }[selectedOptionId];

                if (selectedMenu) {
                    menu.open(selectedMenu);
                }
            },
        },

        inventoryItems: {
            title: "ITEMS",
            landingHtml: () => {
                return ! playerEntity.inventory.hasAnyItem()
                    ? "You own nothing. Klaus Schwab would be proud"
                    : null;
            },
            getOptions: () => {
                const itemKeys =
                    Object.keys(playerEntity.inventory.contents.items);
                const options = [];

                for (const key of itemKeys) {
                    const definition = ITEMS[key];
                    if (! definition) {
                        console.warn("Item definition not found", { key });
                        continue;
                    }

                    const itemIsAvailable = (
                        BattleSystem.isActive &&
                        definition.usage.availability.includes("battle")
                    ) || (
                        ! BattleSystem.isActive &&
                        definition.usage.availability.includes("exploration")
                    );

                    const className = itemIsAvailable ? undefined : "muted";

                    options.push({
                        id: key,
                        displayText: definition?.name || "Unknown Item",
                        description: definition?.description || "???",
                        trailText:
                            playerEntity.inventory.contents.items[key]
                                .toLocaleString(undefined),
                        className,
                    });
                }

                options.push({
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to the inventory menu",
                });

                return options;
            },
            select: (selectedOptionId) => {
                const item = ITEMS[selectedOptionId];

                // @TODO Allow party member selection so items can be used on others
                if (BattleSystem.isActive) {
                    if (! item.usage.availability.includes("battle")) {
                        console.warn(
                            "Item is not available for use during battle",
                            { selectedOptionId }
                        );
                        return;
                    }

                    const index = BattleSystem.playerPartyMemberIndex;
                    const activePartyMember =
                        BattleSystem.playerEntity?.party?.[index];
                    if (! activePartyMember) {
                        console.warn(
                            "No active party members can queue item usage"
                        );
                        return;
                    }

                    menu.closeAll();
                    ItemUsageUiRouter.route(selectedOptionId, activePartyMember);

                    return;
                }

                ItemUsageUiRouter.route(
                    selectedOptionId,
                    playerEntity.leader,
                    itemUsed => ! itemUsed
                        ? console.error(
                            "Failed to use an item",
                            { selectedOptionId }
                        )
                        : menu.closeAll()
                );
            },
        },

        inventoryEquipment: {
            title: "EQUIPMENT",
            getOptions: () => {
                const equipment = playerEntity.leader.equipped;

                const weapon = equipment.weapon
                    ? WEAPONS[equipment.weapon]
                    : null;
                const armor = equipment.armor
                    ? ARMOR[equipment.armor]
                    : null;
                const rings = {
                    leftHand: equipment.ring.left
                        ? RINGS[equipment.ring.left]
                        : null,
                    rightHand: equipment.ring.right
                        ? RINGS[equipment.ring.right]
                        : null,
                };

                return [
                    {
                        id: "equipHand",
                        displayText: `Hand:   ${weapon?.name || "None"}`,
                        description: "View and equip your weapons.",
                    },
                    {
                        id: "equipBody",
                        displayText: `Body:   ${armor?.name || "None"}`,
                        description: "View and equip your armor.",
                    },
                    {
                        id: "equipRings",
                        // The second line is deliberately offset because
                        // the cursor adds two spaces to the first line
                        displayText:
                            `Rings:  ${rings.leftHand?.name || "None"}\n` +
                            `        ${rings.rightHand?.name || "None"}`,
                        description: "View and equip your rings.",
                    },
                    {
                        id: "_back",
                        displayText: "[Back]",
                        description: "Return to the inventory menu",
                    }
                ];
            },
            select: (selectedOptionId) => {
                const selectedMenu = {
                    equipHand: definitions.equipHand,
                    equipBody: definitions.equipBody,
                    equipRings: definitions.equipRings,
                }[selectedOptionId];

                if (selectedMenu) {
                    menu.open(selectedMenu);
                }
            },
        },

        equipHand: {
            title: "EQUIP WEAPON",
            getOptions: () => {
                const equippedWeaponId = playerEntity.leader.equipped.weapon;
                const equippedWeapon = WEAPONS[equippedWeaponId];
                const ownedWeapons = Object.keys(playerEntity.getPartyWeapons());

                return ownedWeapons.map(weaponId => {
                    const weapon = WEAPONS[weaponId];
                    if (! weapon) {
                        console.error(
                            "Player is holding an unknown weapon",
                            { weaponId }
                        );
                        return null;
                    }

                    const statsHtml = MenuStats.getStatsHtml("Weapon Stats", {
                        "Base Damage": {
                            value: weapon.damage.base,
                            className: MenuStats.getClassName(
                                equippedWeapon?.damage.base || 0,
                                weapon.damage.base
                            ),
                        },
                        "Random Multiplier": {
                            value: weapon.damage.randomMultiplier,
                            className: MenuStats.getClassName(
                                equippedWeapon?.damage.randomMultiplier || 1,
                                weapon.damage.randomMultiplier
                            ),
                        },
                        "Load": {
                            value: weapon.weight,
                            className: "",
                        }
                    });

                    const requirementsHtml =
                        MenuStats.getRequirementsHtml(
                            weapon.coreStatRequirements
                        );

                    const descriptionHtml = `
                        <div class="description">${weapon.description}</div>
                        <div class="stats-section">
                            ${statsHtml}
                            ${requirementsHtml}
                        </div>
                    `;

                    const isEquipped = weaponId === equippedWeaponId;
                    const playerMeetsReqirements =
                        playerEntity.leader.canEquipWeapon(weaponId);

                    return {
                        id: weaponId,
                        displayText:
                            weapon.name + (isEquipped ? " (Equipped)" : ""),
                        description: descriptionHtml,
                        className: playerMeetsReqirements
                            ? (isEquipped ? "friendly" : undefined)
                            : "tooExpensive",
                    };
                }).concat([{
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to equipment menu",
                }]);
            },
            select: (selectedOptionId) => {
                const weapon = WEAPONS[selectedOptionId];
                if (! weapon) {
                    console.error(
                        "Selected an inventory weapon that does not exist",
                        { selectedOptionId }
                    );
                    return;
                }

                if (! playerEntity.leader.canEquipWeapon(selectedOptionId)) {
                    // @TODO Don't assume that a lack of strength is the reason
                    updateBattleLog(
                        `You <span class="enemy">require</span> ` +
                        `<span class="STR">${requiredStrength} STR` +
                        `</span> to handle this weapon!`
                    );
                    return;
                }

                if (! playerEntity.leader.equipWeapon(selectedOptionId)) {
                    console.error(
                        "Could not equip the selected weapon",
                        { selectedOptionId }
                    );
                } else {
                    menu.close();
                }
            },
        },

        equipBody: {
            title: "EQUIP ARMOR",
            getOptions: () => {
                const equippedArmorId = playerEntity.leader.equipped.armor;
                const equippedArmor = ARMOR[equippedArmorId];
                const ownedArmor = Object.keys(playerEntity.getPartyArmor());

                return ownedArmor.map(armorId => {
                    const armor = ARMOR[armorId];
                    if (! armor) {
                        console.error(
                            "Player is holding an unknown piece of armor",
                            { armorId }
                        );
                        return null;
                    }

                    const statsHtml = MenuStats.getStatsHtml("Armor Stats", {
                        "Defense": {
                            value: armor.coreStatModifiers.defense,
                            className: MenuStats.getClassName(
                                equippedArmor?.coreStatModifiers.defense || 0,
                                armor.coreStatModifiers.defense,
                            ),
                        },
                        "Load": {
                            value: armor.weight,
                            className: "",
                        },
                    });

                    const requirementsHtml =
                        MenuStats.getRequirementsHtml(
                            armor.coreStatRequirements
                        );

                    const descriptionHtml = `
                        <div class="description">${armor.description}</div>
                        <div class="stats-section">
                            ${statsHtml}
                            ${requirementsHtml}
                        </div>
                    `;

                    const isEquipped = armorId === equippedArmorId;
                    const playerMeetsReqirements =
                        playerEntity.leader.canEquipArmor(armorId);

                    return {
                        id: armorId,
                        displayText:
                            armor.name + (isEquipped ? " (Equipped)" : ""),
                        description: descriptionHtml,
                        className: ! playerMeetsReqirements
                            ? "tooExpensive"
                            : (isEquipped ? "friendly" : undefined),
                    };
                }).concat([{
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to equipment menu",
                }]);
            },
            select: (selectedOptionId) => {
                const armor = ARMOR[selectedOptionId];
                if (! armor) {
                    console.error(
                        "Selected inventory armor that does not exist",
                        { selectedOptionId }
                    );
                    return;
                }

                if (! playerEntity.leader.canEquipArmor(selectedOptionId)) {
                    // @TODO Don't assume that a lack of endurance is the reason
                    updateBattleLog(
                        `You need <span class="END">${requiredEndurance} ` +
                        `END</span> to wear this garment!`
                    );
                    return;
                }

                if (! playerEntity.leader.equipArmor(selectedOptionId)) {
                    console.error(
                        "Could not equip the selected armor",
                        { selectedOptionId }
                    );
                } else {
                    menu.close();
                }
            },
        },

        equipRings: {
            title: "EQUIP RINGS",
            getOptions: () => {
                const rings = playerEntity.leader.equipped.ring;
                const leftRing = RINGS[rings.left];
                const rightRing = RINGS[rings.right];

                return [
                    {
                        id: "ringLeftHand",
                        displayText: "Left Hand:  " + (leftRing?.name || "None"),
                        description: "Equip a ring on your left hand",
                    },
                    {
                        id: "ringRightHand",
                        displayText: "Right Hand: " + (rightRing?.name || "None"),
                        description: "Equip a ring on your right hand",
                    },
                    {
                        id: "_back",
                        displayText: "[Back]",
                        description: "Return to equipment menu",
                    }
                ];
            },
            select: (selectedOptionId) => {
                if (selectedOptionId === "ringLeftHand") {
                    menu.open(definitions.ringLeftHandSelect);
                } else if (selectedOptionId === "ringRightHand") {
                    menu.open(definitions.ringRightHandSelect);
                } else {
                    const shouldHeal = playerEntity.leader.stats.core.hp >
                        getEffectiveStat("maxHp");

                    if (shouldHeal) {
                        playerEntity.leader.stats.core.hp =
                            getEffectiveStat("maxHp");
                    }
                    menu.close();
                }
            },
        },

        ringLeftHandSelect: {
            title: "LEFT HAND",
            getOptions: () => {
                const equippedRingId = playerEntity.leader.equipped.ring.left;
                const equippedRing = RINGS[equippedRingId];
                const ownedRings = Object.keys(playerEntity.getPartyRings());

                const options = ownedRings.map(ringId => {
                    const ring = RINGS[ringId];
                    if (! ring) {
                        console.error(
                            "Player is holding an unknown ring",
                            { ringId }
                        );
                        return null;
                    }

                    // @TODO Include other ring properties here
                    //       They're not included since we don't yet have a way to
                    //       translate stat and trait names to display names
                    const statsHtml = MenuStats.getStatsHtml("Ring Stats", {
                        "Load": {
                            value: ring.weight,
                            className: "",
                        },
                    });

                    const requirementsHtml =
                        MenuStats.getRequirementsHtml(ring.coreStatRequirements);

                    const descriptionHtml = `
                        <div class="description">${ring.description}</div>
                        <div class="stats-section">
                            ${statsHtml}
                            ${requirementsHtml}
                        </div>
                    `;

                    const isEquipped = Object
                        .values(playerEntity.leader.equipped.ring)
                        .includes(ringId);
                    const displayText =
                        ring.name + (isEquipped ? " (Equipped)" : "");
                    const className = isEquipped
                        ? (isEquipped ? "friendly" : "muted")
                        : undefined;
                    const playerMeetsReqirements =
                        playerEntity.leader.canEquipRing(ringId);

                    return {
                        id: ringId,
                        displayText,
                        description: descriptionHtml,
                        className: ! playerMeetsReqirements
                            ? "tooExpensive"
                            : (isEquipped ? "friendly" : undefined),
                    };
                });

                options.unshift({
                    id: null,
                    displayText: "None",
                    description: "Unequip the ring on this hand",
                });

                options.push({
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to rings menu",
                });

                return options;
            },
            select: (selectedOptionId) => {
                if (! selectedOptionId) {
                    // Only update if a ring has been equipped
                    ! playerEntity.leader.unequipRing("left")
                        ? console.error("Could not unequip ring")
                        : menu.close();

                    return;
                }

                const ring = RINGS[selectedOptionId];
                if (! ring) {
                    console.error(
                        "Selected an inventory ring that does not exist",
                        { selectedOptionId }
                    );
                    return;
                }

                const ringIsAlreadyEquippedOnOppositeHand =
                    playerEntity.leader.equipped.ring.right === selectedOptionId;
                if (ringIsAlreadyEquippedOnOppositeHand) {
                    const articleText = ring.article ? "the " : "";
                    updateBattleLog(
                        `You are <span class="action">already wearing` +
                        `</span> ${articleText}<span class="friendly">` +
                        `${ring.name}</span> on your right hand, fool!`
                    );
                    return;
                }

                if (! playerEntity.leader.canEquipRing(selectedOptionId)) {
                    // @TODO No rings have requirements yet, but print the message
                    //       for failure here
                    updateBattleLog(`You don't qualify to wear this ring!`);
                    return;
                }

                if (! playerEntity.leader.equipRing("left", selectedOptionId)) {
                    console.error(
                        "Could not equip the selected ring",
                        { selectedOptionId }
                    );
                } else {
                    menu.close();
                }
            },
        },

        ringRightHandSelect: {
            title: "RIGHT HAND",
            getOptions: () => {
                const equippedRingId = playerEntity.leader.equipped.ring.right;
                const equippedRing = RINGS[equippedRingId];
                const ownedRings = Object.keys(playerEntity.getPartyRings());

                const options = ownedRings.map(ringId => {
                    const ring = RINGS[ringId];
                    if (! ring) {
                        console.error(
                            "Player is holding an unknown ring",
                            { ringId }
                        );
                        return null;
                    }

                    // @TODO Include other ring properties here
                    //       They're not included since we don't yet have a way to
                    //       translate stat and trait names to display names
                    const statsHtml = MenuStats.getStatsHtml("Ring Stats", {
                        "Load": {
                            value: ring.weight,
                            className: "",
                        },
                    });

                    const requirementsHtml =
                        MenuStats.getRequirementsHtml(ring.coreStatRequirements);

                    const descriptionHtml = `
                        <div class="description">${ring.description}</div>
                        <div class="stats-section">
                            ${statsHtml}
                            ${requirementsHtml}
                        </div>
                    `;

                    const isEquipped = Object
                        .values(playerEntity.leader.equipped.ring)
                        .includes(ringId);
                    const displayText =
                        ring.name + (isEquipped ? " (Equipped)" : "");
                    const className = isEquipped
                        ? (isEquipped ? "friendly" : "muted")
                        : undefined;
                    const playerMeetsReqirements =
                        playerEntity.leader.canEquipRing(ringId);

                    return {
                        id: ringId,
                        displayText,
                        description: descriptionHtml,
                        className: ! playerMeetsReqirements
                            ? "tooExpensive"
                            : (isEquipped ? "friendly" : undefined),
                    };
                });

                options.unshift({
                    id: null,
                    displayText: "None",
                    description: "Unequip the ring on this hand",
                });

                options.push({
                    id: "_back",
                    displayText: "[Back]",
                    description: "Return to rings menu",
                });

                return options;
            },
            select: (selectedOptionId) => {
                if (! selectedOptionId) {
                    // Only update if a ring has been equipped
                    ! playerEntity.leader.unequipRing("right")
                        ? console.error("Could not unequip ring")
                        : menu.close();

                    return;
                }

                const ring = RINGS[selectedOptionId];
                if (! ring) {
                    console.error(
                        "Selected an inventory ring that does not exist",
                        { selectedOptionId }
                    );
                    return;
                }

                const ringIsAlreadyEquippedOnOppositeHand =
                    playerEntity.leader.equipped.ring.left === selectedOptionId;
                if (ringIsAlreadyEquippedOnOppositeHand) {
                    const articleText = ring.article ? "the " : "";
                    updateBattleLog(
                        `You are <span class="action">already wearing` +
                        `</span> ${articleText}<span class="friendly">` +
                        `${ring.name}</span> on your left hand, fool!`
                    );
                    return;
                }

                if (! playerEntity.leader.equipRing("right", selectedOptionId)) {
                    console.error(
                        "Could not equip the selected ring",
                        { selectedOptionId }
                    );
                } else {
                    menu.close();
                }
            },
        },

        statAllocation: {
            id: "statAllocation",
            itemsPerPage: 12,
            // Prevent menu from being closed with the Escape key
            escapeDisabled: true,
            title: () => isLevelUpAllocation
                ? "Level Up"
                : "Stat Allocation",
            landingHtml: () => {
                const statPointDisplay = playerEntity.leader.statPoints
                    .toLocaleString(undefined);

                return isLevelUpAllocation
                    ?   `You leveled up! Allocate <span class="action">` +
                        `${statPointDisplay}</span> points to your stats.`
                    :   `Build your character using the ` +
                        `<span class="action">${statPointDisplay}</span> ` +
                        `points you have been allotted. Use them wisely...`;
            },
            getOptions: () => {
                // Helper to determine if a stat should be red
                function isStatCapped(statKey) {
                    return isLevelUpAllocation &&
                        levelUpStatPointsAllocated[statKey] >= 2;
                }
                return [
                    {
                        id: "rollDice",
                        displayText: "[Diceroll]",
                        description: "Randomly allocate your points.",
                    },
                    {
                        id: "hp",
                        displayText:
                            `HP: ${playerEntity.leader.stats.core.maxHp}`,
                        className: isStatCapped("maxHp")
                            ? "tooExpensive"
                            : (
                                playerEntity.leader.statPoints < 1
                                    ? "tooExpensive"
                                    : undefined
                            ),
                        description: "Increases Health Points.",
                    },
                    {
                        id: "defense",
                        displayText:
                            `DEF: ${playerEntity.leader.stats.core.defense}`,
                        className: isStatCapped("defense")
                            ? "tooExpensive"
                            : (
                                playerEntity.leader.statPoints < 1
                                    ? "tooExpensive"
                                    : undefined
                            ),
                        description: "Increases defense against enemy attacks.",
                    },
                    {
                        id: "strength",
                        displayText:
                            `STR: ${playerEntity.leader.stats.core.strength}`,
                        className: isStatCapped("strength")
                            ? "tooExpensive"
                            : (
                                playerEntity.leader.statPoints < 1
                                    ? "tooExpensive"
                                    : undefined
                            ),
                        description:
                            "Increases your base ATK by 1 and allows you to " +
                            "equip higher grade weapons.",
                    },
                    {
                        id: "persuasion",
                        displayText:
                            `PRS: ${playerEntity.leader.stats.core.persuasion}`,
                        className: isStatCapped("persuasion")
                            ? "tooExpensive"
                            : (
                                playerEntity.leader.statPoints < 1
                                    ? "tooExpensive"
                                    : undefined
                            ),
                        description:
                            "Increases your chances at persuading monsters to " +
                            "join your party.",
                    },
                    {
                        id: "endurance",
                        displayText:
                            `END: ${playerEntity.leader.stats.core.endurance}`,
                        className: isStatCapped("endurance")
                            ? "tooExpensive"
                            : (
                                playerEntity.leader.statPoints < 1
                                    ? "tooExpensive"
                                    : undefined
                            ),
                        description:
                            "Increases your carry load and allows you to equip " +
                            "higher grade armor.",
                    },
                    {
                        id: "speed",
                        displayText:
                            `SPD: ${playerEntity.leader.stats.core.speed}`,
                        className: isStatCapped("speed")
                            ? "tooExpensive"
                            : (
                                playerEntity.leader.statPoints < 1
                                    ? "tooExpensive"
                                    : undefined
                            ),
                        description:
                            "Determines battle action order. Move Speed Modifiers " +
                            "adjust the speed of individual actions.",
                    },
                    {
                        id: "luck",
                        displayText:
                            `LUK: ${playerEntity.leader.stats.core.luck}`,
                        className: isStatCapped("luck")
                            ? "tooExpensive"
                            : (
                                playerEntity.leader.statPoints < 1
                                    ? "tooExpensive"
                                    : undefined
                            ),
                        description:
                            "Increases crit rates and BTC rewards from chests.",
                    },
                    {
                        id: "reset",
                        displayText: "[Reset]",
                        description: isLevelUpAllocation
                            ? "Reset your level up stat allocation."
                            : "Reset your stat allocation.",
                    },
                    {
                        id: "confirm",
                        displayText: "[Confirm]",
                        className: playerEntity.leader.statPoints > 0
                            ? "tooExpensive"
                            : undefined,
                        description: isLevelUpAllocation
                            ? "Finish your level up and continue your adventure!"
                            : "Begin YOUR TardQuest!",
                    },
                ];
            },
            select: (selectedOptionId) => {
                function resetStats() {
                    const definition =
                        World.getPlayerPartyMemberDefinition();
                    if (! definition) {
                        throw new Error(
                            "The active World has no player definition."
                        );
                    }
                    const stats = PartyMemberDefinitionRepository.createStats(
                        definition.baseStats
                    );
                    playerEntity.leader.statPoints =
                        definition.statPoints ?? 0;
                    playerEntity.leader.stats.core = stats.core;
                    playerEntity.refreshStats();
                    updateBattleLog("Stat allocation has been reset. Start over!");
                }

                function rollDiceForStats() {
                    resetStats();
                    const stats = [
                        "hp", "defense", "strength", "persuasion", "endurance",
                        "speed", "luck"
                    ];

                    while (playerEntity.leader.statPoints > 0) {
                        const stat = randomEntry(stats);
                        switch (stat) {
                            case "hp":
                                playerEntity.leader.incrementCoreStat("maxHp");
                                // Intentional fallthrough
                            case "defense":
                            case "strength":
                            case "persuasion":
                            case "endurance":
                            case "speed":
                            case "luck":
                                playerEntity.leader.incrementCoreStat(stat);
                                break;
                        }
                        playerEntity.leader.statPoints--;
                    }
                    updateBattleLog(
                        "Points have been randomly allocated. Good luck!"
                    );
                }

                function rollDiceForLevelUp() {
                    playerEntity.leader.stats.core.hp =
                        playerEntity.leader.stats.core.maxHp =
                        levelUpAllocatedStats.base.maxHp;
                    playerEntity.leader.stats.core.defense =
                        levelUpAllocatedStats.base.defense;
                    playerEntity.leader.stats.core.strength =
                        levelUpAllocatedStats.base.strength;
                    playerEntity.leader.stats.core.persuasion =
                        levelUpAllocatedStats.base.persuasion;
                    playerEntity.leader.stats.core.endurance =
                        levelUpAllocatedStats.base.endurance;
                    playerEntity.leader.stats.core.speed =
                        levelUpAllocatedStats.base.speed;
                    playerEntity.leader.stats.core.luck =
                        levelUpAllocatedStats.base.luck;
                    playerEntity.leader.statPoints = 6;

                    levelUpStatPointsAllocated = {
                        maxHp: 0,
                        defense: 0,
                        strength: 0,
                        persuasion: 0,
                        endurance: 0,
                        speed: 0,
                        luck: 0
                    };

                    const stats = [
                        "hp",
                        "defense",
                        "strength",
                        "persuasion",
                        "endurance",
                        "speed",
                        "luck"
                    ];

                    while (playerEntity.leader.statPoints > 0) {
                        const availableStats = stats.filter(stat => {
                            const statKey = stat === "hp" ? "maxHp" : stat;
                            return levelUpStatPointsAllocated[statKey] < 2;
                        });

                        if (availableStats.length === 0) {
                            break;
                        }

                        const stat = randomEntry(availableStats);
                        const statKey = stat === "hp" ? "maxHp" : stat;

                        if (stat === "hp") {
                            playerEntity.leader.stats.core.maxHp++;
                            playerEntity.leader.stats.core.hp =
                                playerEntity.leader.stats.core.maxHp;
                        } else {
                            playerEntity.leader.stats.core[stat]++;
                        }

                        levelUpStatPointsAllocated[statKey]++;
                        playerEntity.leader.statPoints--;
                    }

                    playerEntity.refreshStats();

                    updateBattleLog(
                        "Level up points have been randomly allocated. Good luck!"
                    );
                }

                if (selectedOptionId === "confirm") {
                    if (playerEntity.leader.statPoints > 0) {
                        updateBattleLog(
                            "You must allocate all points before continuing!"
                        );
                        return;
                    }

                    if (isLevelUpAllocation) {
                        isLevelUpAllocation = false;
                        updateBattleLog(
                            `${waveText("Stats increased!", "gold").outerHTML} ` +
                            `You consume an unsuspecting rat to ` +
                            `<span class="good">restore your health.</span> ` +
                            `Poor feller...`
                        );
                    } else {
                        updateBattleLog(
                            `<span class="gold">Stat allocation complete!</span> ` +
                            `You consume an unsuspecting rat to ensure you are ` +
                            `<span class="good">in good health</span> and ` +
                            `<span class="friendly">your adventure begins...</span>`
                        );
                    }
                    menu.close();

                    playStatAllocationPresentation();
                } else if (selectedOptionId === "reset") {
                    if (! isLevelUpAllocation) {
                        resetStats();
                        return;
                    }

                    const coreStats = levelUpAllocatedStats.base;
                    playerEntity.leader.stats.core.hp =
                        playerEntity.leader.stats.core.maxHp =
                        coreStats.maxHp;
                    playerEntity.leader.stats.core.defense = coreStats.defense;
                    playerEntity.leader.stats.core.strength = coreStats.strength;
                    playerEntity.leader.stats.core.persuasion =
                        coreStats.persuasion;
                    playerEntity.leader.stats.core.endurance = coreStats.endurance;
                    playerEntity.leader.stats.core.speed = coreStats.speed;
                    playerEntity.leader.stats.core.luck = coreStats.luck;
                    playerEntity.leader.statPoints = 6;

                    // Reset the per-stat allocation tracker
                    levelUpStatPointsAllocated = {
                        maxHp: 0,
                        defense: 0,
                        strength: 0,
                        persuasion: 0,
                        endurance: 0,
                        speed: 0,
                        luck: 0,
                    };

                    playerEntity.refreshStats();
                    updateBattleLog("Level up stat allocation has been reset.");
                } else if (selectedOptionId === "rollDice") {
                    isLevelUpAllocation
                        ? rollDiceForLevelUp()
                        : rollDiceForStats();
                } else if (playerEntity.leader.statPoints > 0) {
                    // Only restrict during level up, not initial allocation
                    if (isLevelUpAllocation) {
                        // @TODO Simplify this
                        let statKey = null;
                        switch (selectedOptionId) {
                            case "hp": statKey = "maxHp"; break;
                            case "defense": statKey = "defense"; break;
                            case "strength": statKey = "strength"; break;
                            case "persuasion": statKey = "persuasion"; break;
                            case "endurance": statKey = "endurance"; break;
                            case "speed": statKey = "speed"; break;
                            case "luck": statKey = "luck"; break;
                        }
                        if (statKey && levelUpStatPointsAllocated[statKey] >= 2) {
                            updateBattleLog(
                                `<span class="action">You are only allowed 2 ` +
                                `points per stat at a time!</span>`
                            );
                            return;
                        }
                        if (statKey) {
                            playerEntity.leader.incrementCoreStat(statKey);
                            if (statKey === "maxHp") {
                                // Heal before setting the max to ensure that HP
                                // is adjusted before refreshing UI health bars
                                playerEntity.leader.heal(
                                    playerEntity.leader.stats.core.maxHp
                                );
                            }

                            levelUpStatPointsAllocated[statKey]++;
                            playerEntity.leader.statPoints--;
                            return;
                        }
                    } else {
                        switch (selectedOptionId) {
                            case "hp":
                                playerEntity.leader.incrementCoreStat("maxHp");
                                // Intentional fallthrough
                            case "defense":
                            case "strength":
                            case "persuasion":
                            case "endurance":
                            case "speed":
                            case "luck":
                                playerEntity.leader
                                    .incrementCoreStat(selectedOptionId);
                                break;
                        }

                        playerEntity.leader.statPoints--;
                        // menu.render();
                        // render();
                    }
                } else {
                    updateBattleLog("No points remaining to allocate!");
                }
            },
        }
    };

    return {
        closeSettings: () => menu.closeThrough("gameSettings"),
        isSettingsOpen: () => menu.isOpenInBreadcrumbs("gameSettings"),
        openInventory: () => {
            if (typeof GameControl !== "undefined" &&
                (GameControl.canOpenInventory?.() === false || GameControl.canAcceptInput?.("inventory") === false)) return false;
            return menu.open(definitions.inventory);
        },
        closeInventory: () => { if (menu.isOpenInBreadcrumbs("inventory")) menu.closeThrough("inventory"); },
        openSettings: () => menu.open(definitions.gameSettings),
        openQuestJournal: () => QuestJournal.open(),
        openStatAllocation: () => menu.open(definitions.statAllocation),
    };
})();
