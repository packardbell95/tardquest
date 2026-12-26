# BAStard natural syntax — Phase A usage inventory

Generated with `node scripts/build/inventoryBAStardNaturalSyntax.cjs` from `src/`.

BAStard version 33; 174 helpers; 617 text files; 16 World archives.

See [the JSON inventory](BAStard-natural-syntax-inventory.json) for all file/line occurrences, decoded package script locations, collision candidates, complete grammar trees, bounds, capabilities, completion rules and event contexts. This is a lexical audit: implementation declarations, negative tests, prose and proposals need different treatment from authored executable scripts. Prefix counts overlap for the two spawn forms. No package bytes were rewritten in Phase A.

## Migration locations

| Baseline phrase | Phase | Proposed form | Occurrences | Files/source fields |
| --- | --- | --- | ---: | ---: |
| entity exists | F | reference exists (entity is also a valid contextual subject) | 17 | 8 |
| toward entity | F | toward reference (entity alone is also a valid contextual target) | 13 | 8 |
| remove entity after sequence | F | remove reference after sequence | 8 | 5 |
| remove entity | F | remove reference (except remove entity environment dynamics and contextual entity removal) | 83 | 33 |
| ending in | F | into result for viewport overlays; portrait grammar is unchanged | 34 | 14 |
| targetUnavailable | F | target unavailable | 9 | 5 |
| event entity | B | entity (context mapping required) | 46 | 18 |
| event actor | B | actor (member/entity conversion required) | 66 | 34 |
| event target | B | target (member/entity conversion required) | 89 | 38 |
| trigger entity event | B | trigger "name" [on reference] | 8 | 6 |
| trigger entities at event | B | trigger "name" on entities at x y | 7 | 6 |
| entity has tag | C | [reference is] tagged with "tag" | 7 | 5 |
| entity with tag | C | entity tagged with "tag" | 10 | 7 |
| entity home waypoint | E | home waypoint of reference | 3 | 2 |
| entity patrol route | E | patrol route of reference | 2 | 1 |
| entity spawner | E | spawner of reference | 1 | 1 |
| face entity toward | E | face [reference] toward cell x y | 13 | 12 |
| wait sequence task | E | wait for task task | 3 | 2 |
| wait sequence event | E | wait for event name within duration milliseconds | 2 | 2 |
| start waypoint movement | E | start moving reference toward waypoint id every duration milliseconds [within timeout milliseconds] | 4 | 2 |
| start location movement | E | start moving reference toward location destination every duration milliseconds [within timeout milliseconds] | 0 | 0 |
| start entity movement | E | start moving reference toward target every duration milliseconds [within timeout milliseconds] | 0 | 0 |
| spawn entity at waypoint | E | spawn entity "type" at waypoint "id" facing south | 1 | 1 |
| spawn entity | E | spawn entity "type" at cell x y facing direction | 200 | 64 |
| set cell particles density | E | set cell particle density at x y to value | 7 | 4 |

## Packaged sources

| Archive | Script source fields |
| --- | ---: |
| examples/boosta-cutscene-laboratory.tqworld | 20 |
| examples/entity-identities.tqworld | 22 |
| examples/entity-lookups.tqworld | 18 |
| examples/movement-cutscene-laboratory.tqworld | 114 |
| examples/movement-knowledge.tqworld | 19 |
| examples/phase-d-status-effects.tqworld | 27 |
| examples/route-patrol-laboratory.tqworld | 28 |
| examples/scripted-sequences.tqworld | 16 |
| examples/spawned-entity-lifecycle.tqworld | 23 |
| examples/sprite-sheets-and-lods.tqworld | 10 |
| reversed-shading.tqworld | 3 |
| sound-example.tqworld | 12 |
| sound-problem.tqworld | 13 |
| sound-world.tqworld | 30 |
| speech-test.tqworld | 3 |
| worlds/TardQuest-Legacy-Compatibility-Laboratory.tqworld | 264 |

## Helper descriptors

`pattern` means a special parser path owns some or all of the surface grammar. Generic commands and explicit query calls retain `into`; special parser paths have the exceptions described in the Phase A grammar guide. Parameter clauses are ordered unless a declarative grammar says otherwise. Full metadata is in the JSON inventory.

| ID / phrase | Kind | Parameters / defaults / resource completion | Return | Contexts |
| --- | --- | --- | --- | --- |
| addSprite: add sprite | command | entity: entityOrFalse → entityReference; spriteId: string → sprite | boolean | * |
| adjustMemberCoreStat: adjust member core stat | command | member: memberOrFalse; stat: string; delta: integer | boolean | * |
| adjustMemberMoveMaximumPowerPoints: adjust member move maximum power points | command | member: memberOrFalse; moveId: string → moveDefinition; delta: integer | boolean | * |
| adjustPendingDamage: adjust pending damage | command | amount: integer | boolean | beforeDamage |
| applyEntityFog: apply entity fog | command | entity: entityOrFalse; id: string; red: number; green: number; blue: number; density: number; radius: number; softness: number; pulseAmount: number; pulseSpeed: number; cappedToCeiling: boolean | boolean | * |
| applyEntityLight: apply entity light | command | entity: entityOrFalse; id: string; red: number; green: number; blue: number; intensity: number; radius: number; softness: number; pulseAmount: number; pulseSpeed: number; visibilityDistance: number | boolean | * |
| applyMemberStatus: apply member status | command | member: memberOrFalse; statusId: string → statusEffectDefinition | boolean | use, touch, enter, act, mapLoad, mapUnload, explode, onApply, onStackChange, onExpire, onRemove, timeTick, beforeAction, beforeDamage, afterDamage, afterAction, memberDeath, battleEnd, turnStart, turnEnd, roundStart, roundEnd |
| attackAction: attack action | query (pattern) | target: memberOrFalse | actionOrFalse | battlePlan |
| battleActor: battle actor | query |  | member | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| battleDirectDamage: battle direct damage | query | target: member; amount: integer | boolean | use |
| battleHealing: battle healing | query | target: member; amount: integer | boolean | use |
| battleLowestHpMember: battle member with lowest hp | query | side: string; typeId: stringOrFalse = false [of type] | memberOrFalse | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| battleMemberAt: battle member at | query | side: string; index: integer | memberOrFalse | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| battleMemberCount: battle member count | query | side: string | integer | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| battleMemberCountOfType: battle member count of type | query | side: string; typeId: string | integer | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| battleMemberOfTypeAt: battle member of type at | query | side: string; typeId: string; index: integer | memberOrFalse | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| battleMostMissingHpMember: battle member with most missing hp | query | side: string; typeId: stringOrFalse = false [of type] | memberOrFalse | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| battlePhysicalDamage: battle physical damage | query | target: member; amount: integer | boolean | use |
| beginTerrainBatch: begin terrain batch | command |  | boolean | * |
| buyInventory: buy inventory | command (pattern) | category: string; definitionId: string; quantity: integer; counterparty: entityOrFalse; price: integer | boolean | * |
| cancelSequence: cancel sequence | command (suspends) |  | string | * |
| cancelSequenceTask: cancel sequence task | command | task: stringOrFalse | boolean | * |
| cellAt: cell at | query | x: integer; y: integer | stringOrFalse | * |
| cellIsExplored: cell is explored at | query | x: integer; y: integer | boolean | * |
| cellIsOccupied: cell is occupied at | query | x: integer; y: integer | boolean | * |
| cellIsWall: cell is wall at | query | x: integer; y: integer | boolean | * |
| cellSightClassification: cell sight classification | query | observer: entityOrFalse; x: integer; y: integer | stringOrFalse | * |
| cellSightVisibility: cell sight visibility | query | observer: entityOrFalse; x: integer; y: integer | numberOrFalse | * |
| clearCellParticles: clear cell particles | command | x: integer; y: integer | boolean | * |
| closestTaggedEntity: closest | query | direct: boolean = false; absolute: boolean = false; visible: boolean = false; tag: string | entityOrFalse | * |
| commitTerrainBatch: commit terrain batch | command |  | boolean | * |
| damageEntityParty: damage entity party | command | entity: entityOrFalse; damage: integer | boolean | * |
| damageEntityPartyFraction: damage entity party fraction | command | entity: entityOrFalse; fraction: number | boolean | * |
| defeatEntity: defeat entity | command | entity: entityOrFalse | boolean | * |
| emitRepeatingSound: emit repeating sound | command (pattern) | soundId: string → soundEffect; sourceKind: string; entity: entityOrFalse; x: numberOrFalse; y: numberOrFalse | boolean | * |
| emitSound: emit sound | command (pattern) | soundId: string → soundEffect; sourceKind: string; entity: entityOrFalse; x: numberOrFalse; y: numberOrFalse | boolean | * |
| endBattle: end battle | command |  | boolean | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| entity_direction: entity direction | query | entity: entityOrFalse | numberOrFalse | * |
| entity_exists: exists | query | entity: entityOrFalse | boolean | * |
| entity_name: entity name | query | entity: entityOrFalse | stringOrFalse | * |
| entity_x: entity x | query | entity: entityOrFalse | numberOrFalse | * |
| entity_y: entity y | query | entity: entityOrFalse | numberOrFalse | * |
| entityAt: entity at | query | x: integer; y: integer | entityOrFalse | * |
| entityAtWaypoint: entity at waypoint | query | entity: entityOrFalse; id: string → waypoint | boolean | * |
| entityCanSee: entity can see | query | observer: entityOrFalse; target: entityOrFalse | boolean | * |
| entityCanSeeCell: entity can see cell | query | observer: entityOrFalse; x: integer; y: integer | boolean | * |
| entityHasTrait: entity has trait | query | entity: entityOrFalse; trait: string | boolean | * |
| entityHomeWaypoint: home waypoint of | query | entity: entityOrFalse | stringOrFalse | * |
| entityPatrolRoute: patrol route of | query | entity: entityOrFalse | stringOrFalse | * |
| entityScriptId: script id of | query | entity: entityOrFalse → entityReference | stringOrFalse | * |
| entitySightClassification: entity sight classification | query | observer: entityOrFalse; target: entityOrFalse | stringOrFalse | * |
| entitySightVisibility: entity sight visibility | query | observer: entityOrFalse; target: entityOrFalse | numberOrFalse | * |
| entitySpawner: spawner of | query | entity: entityOrFalse | entityOrFalse | * |
| entityTaggedWith: entity tagged with | query | tag: string | entityOrFalse | * |
| equipmentEquipped: equipment equipped by | query (pattern) | member: memberOrFalse; category: string; slot: stringOrFalse | stringOrFalse | * |
| equipmentHas: has equipment | query (pattern) | member: memberOrFalse; definitionId: string; category: string; slot: stringOrFalse | boolean | * |
| eventSoundHasTag: event sound has tag | query | tag: string | boolean | hear |
| faceEntityToward: face | command | entity: entityOrFalse = false → entityReference; x: integer; y: integer | boolean | * |
| facePlayerToward: face player toward | command | target: entityOrFalse | boolean | * |
| farthestTaggedEntity: farthest | query | direct: boolean = false; absolute: boolean = false; visible: boolean = false; tag: string | entityOrFalse | * |
| flashViewportSprite: flash viewport sprite | command | spriteId: string → sprite; durationMs: number | boolean | * |
| forgetMemberMove: forget member move | command | member: memberOrFalse; moveId: string → moveDefinition | boolean | * |
| giveBitcoins: give bitcoins | command (pattern) | quantity: integer; entity: entityOrFalse = false [to entity] | boolean | * |
| giveInventory: give inventory | command (pattern) | category: string; definitionId: string; quantity: integer; entity: entityOrFalse = false [to entity] | boolean | * |
| healPartyMember: heal party member | command | member: memberOrFalse; amount: integer | integer | * |
| healPartyMemberFraction: heal party member fraction | command | member: memberOrFalse; fraction: number | integer | * |
| hideViewportSprite: hide viewport sprite | command | spriteId: string → sprite | boolean | * |
| inventoryBitcoins: inventory bitcoins | query (pattern) | entity: entityOrFalse = false [for entity] | integer | * |
| inventoryCount: inventory count | query (pattern) | category: string; definitionId: string; entity: entityOrFalse = false [for entity] | integer | * |
| inventoryName: inventory name | query (pattern) | category: string; definitionId: string | stringOrFalse | * |
| inventoryPrice: inventory price | query (pattern) | category: string; definitionId: string | numberOrFalse | * |
| itemCount: item count | query | itemId: string → item | integer | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| itemHealAmount: item heal amount | query | itemId: string → item; target: memberOrFalse | numberOrFalse | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| learnMemberMove: learn member move | command | member: memberOrFalse; moveId: string → moveDefinition | boolean | * |
| leaveBattle: leave battle | command |  | boolean | battlePlan, persuade, actionResolved, memberDeath, battleEnd |
| lightLevelAt: light level at | query | x: integer; y: integer | numberOrFalse | * |
| lockSequenceInput: lock sequence input | command |  | boolean | * |
| member_alive: member alive | query | member: memberOrFalse | boolean | battlePlan, canUse, use, afterUse, equip, remove, persuade, actionResolved, memberDeath, battleEnd, timeTick, beforeDamage, afterDamage, onApply, onStackChange, onRemove, onExpire, beforeAction, afterAction, roundStart, roundEnd, turnStart, turnEnd |
| member_hp: member hp | query | member: memberOrFalse | numberOrFalse | battlePlan, canUse, use, afterUse, equip, remove, persuade, actionResolved, memberDeath, battleEnd, timeTick, beforeDamage, afterDamage, onApply, onStackChange, onRemove, onExpire, beforeAction, afterAction, roundStart, roundEnd, turnStart, turnEnd |
| member_id: member id | query | member: memberOrFalse | stringOrFalse | battlePlan, canUse, use, afterUse, equip, remove, persuade, actionResolved, memberDeath, battleEnd, timeTick, beforeDamage, afterDamage, onApply, onStackChange, onRemove, onExpire, beforeAction, afterAction, roundStart, roundEnd, turnStart, turnEnd |
| member_maxHp: member max hp | query | member: memberOrFalse | numberOrFalse | battlePlan, canUse, use, afterUse, equip, remove, persuade, actionResolved, memberDeath, battleEnd, timeTick, beforeDamage, afterDamage, onApply, onStackChange, onRemove, onExpire, beforeAction, afterAction, roundStart, roundEnd, turnStart, turnEnd |
| member_name: member name | query | member: memberOrFalse | stringOrFalse | battlePlan, canUse, use, afterUse, equip, remove, persuade, actionResolved, memberDeath, battleEnd, timeTick, beforeDamage, afterDamage, onApply, onStackChange, onRemove, onExpire, beforeAction, afterAction, roundStart, roundEnd, turnStart, turnEnd |
| member_playerCharacter: member is player character | query | member: memberOrFalse | boolean | battlePlan, canUse, use, afterUse, equip, remove, persuade, actionResolved, memberDeath, battleEnd, timeTick, beforeDamage, afterDamage, onApply, onStackChange, onRemove, onExpire, beforeAction, afterAction, roundStart, roundEnd, turnStart, turnEnd |
| member_type: member type | query | member: memberOrFalse | stringOrFalse | battlePlan, canUse, use, afterUse, equip, remove, persuade, actionResolved, memberDeath, battleEnd, timeTick, beforeDamage, afterDamage, onApply, onStackChange, onRemove, onExpire, beforeAction, afterAction, roundStart, roundEnd, turnStart, turnEnd |
| memberBaseStat: member base stat | query | member: memberOrFalse; stat: string | numberOrFalse | * |
| memberEffectiveStat: member effective stat | query | member: memberOrFalse; stat: string | numberOrFalse | * |
| memberHasStatus: member has status | query | member: memberOrFalse; statusId: string → statusEffectDefinition | boolean | * |
| memberKnowsMove: member knows move | query | member: memberOrFalse; moveId: string → moveDefinition | boolean | * |
| memberMoveAt: member move at | query | member: memberOrFalse; index: integer | stringOrFalse | * |
| memberMoveCount: member move count | query | member: memberOrFalse | integer | * |
| memberMoveMaximumPowerPoints: member move maximum power points | query | member: memberOrFalse; moveId: string → moveDefinition | numberOrFalse | * |
| memberMovePowerPoints: member move power points | query | member: memberOrFalse; moveId: string → moveDefinition | numberOrFalse | * |
| memberProgressionStat: member progression stat | query (pattern) | member: memberOrFalse; stat: string | numberOrFalse | * |
| memberStatusActivations: member status remaining activations | query | member: memberOrFalse; statusId: string → statusEffectDefinition | numberOrFalse | * |
| memberStatusStacks: member status stacks | query | member: memberOrFalse; statusId: string → statusEffectDefinition | numberOrFalse | * |
| memberStatusTime: member status remaining time | query | member: memberOrFalse; statusId: string → statusEffectDefinition | numberOrFalse | * |
| memberTrait: member trait | query (pattern) | member: memberOrFalse; trait: string; effective: boolean | scalarOrFalse | * |
| openSaveMenu: open save menu | command (suspends) |  | string | touch, enter, use, mapLoad |
| partyEffectiveStat: party effective stat | query (pattern) | entity: entityOrFalse; stat: string | numberOrFalse | * |
| partyLeader: party leader | query | entity: entityOrFalse | memberOrFalse | * |
| partyMemberAt: party member at | query | entity: entityOrFalse; index: integer | memberOrFalse | * |
| partyMemberCount: party member count | query | entity: entityOrFalse | integer | * |
| pauseMusic: pause music | command |  | boolean | * |
| playerCanOpenInventory: player can open inventory | query |  | boolean | * |
| playerUsedUtterance: player used utterance | query | utteranceId: string | boolean | persuade |
| playMusic: play music | command | musicId: string → music | boolean | * |
| playPortrait: play portrait | command (suspends) | animationName: string | string | touch, enter |
| playSound: play sound | command | soundId: string → soundEffect; volume: number = 1 [at volume] | boolean | * |
| playSoundPerformance: play sound performance | command (suspends) | soundId: string → soundEffect; spriteId: stringOrFalse = false [with viewport sprite] → sprite; volume: number = 1 [at volume]; suppressMusic: boolean = true [while suppressing music] | string | * |
| playViewportOverlay: play viewport overlay | command (suspends) | overlayId: string | string | * |
| playViewportOverlayCue: play viewport overlay cue | command (suspends) | overlayId: string; cueName: string | string | * |
| pulseSceneEffect: pulse scene effect | command | effectId: string; value: number; riseMs: number; holdMs: number; fallMs: number | boolean | * |
| queueStatusDamage: queue status damage | command | member: memberOrFalse; amount: integer | boolean | onApply, onStackChange, onExpire, onRemove, timeTick, afterDamage, memberDeath, beforeAction, afterAction, turnStart, turnEnd, roundStart, roundEnd, battleEnd |
| queueStatusHealing: queue status healing | command | member: memberOrFalse; amount: integer | boolean | onApply, onStackChange, onExpire, onRemove, timeTick, afterDamage, memberDeath, beforeAction, afterAction, turnStart, turnEnd, roundStart, roundEnd, battleEnd |
| releaseSequenceInput: release sequence input | command |  | boolean | * |
| removeEntity: remove | command | entity: entityOrFalse → entityReference; afterSequence: boolean = false | boolean | * |
| removeEntityAfterSequence: remove after sequence | command (pattern) | actor: entityOrFalse → entityReference | boolean | * |
| removeEntityEnvironmentDynamics: remove entity environment dynamics | command | entity: entityOrFalse; id: string | boolean | * |
| removeMemberStatus: remove member status | command | member: memberOrFalse; statusId: string → statusEffectDefinition | boolean | use, touch, enter, act, mapLoad, mapUnload, explode, onApply, onStackChange, onExpire, onRemove, timeTick, beforeAction, beforeDamage, afterDamage, afterAction, memberDeath, battleEnd, turnStart, turnEnd, roundStart, roundEnd |
| removeSprite: remove sprite | command | entity: entityOrFalse → entityReference; spriteId: string → sprite | boolean | * |
| requestAutomaticSave: request automatic save | command | trigger: string | boolean | * |
| resetEntityMovementAllowance: reset entity movement allowance | command | entity: entityOrFalse | boolean | * |
| restoreMemberMovePowerPoints: restore member move power points | command | member: memberOrFalse; moveId: string → moveDefinition; amount: integer | numberOrFalse | * |
| resumeMusic: resume music | command |  | boolean | * |
| revealCell: reveal cell | command | x: integer; y: integer; radius: integer | boolean | * |
| revealCurrentMap: reveal current map | command |  | boolean | * |
| routeLength: route length | query | id: string → route | numberOrFalse | * |
| routeWaypoint: route waypoint | query | id: string → route; index: integer | stringOrFalse | * |
| say: say | command (suspends) | message: string; definitionId: stringOrFalse = false [as party member] → partyMemberDefinition | boolean | * |
| sellInventory: sell inventory | command (pattern) | category: string; definitionId: string; quantity: integer; counterparty: entityOrFalse; price: integer | boolean | * |
| sequenceTaskOutcome: sequence task outcome | query | task: stringOrFalse | stringOrFalse | * |
| setCellExplored: set cell explored | command | x: integer; y: integer; explored: boolean | boolean | * |
| setCellFog: set cell fog | command | x: integer; y: integer; density: number; red: number; green: number; blue: number | boolean | * |
| setCellLighting: set cell lighting | command | x: integer; y: integer; red: number; green: number; blue: number | boolean | * |
| setCellParticleColor: set cell particles color | command | x: integer; y: integer; red: number; green: number; blue: number | boolean | * |
| setCellParticleDensity: set cell particle density | command | x: integer; y: integer; density: number | boolean | * |
| setCellParticleOpacity: set cell particles opacity | command | x: integer; y: integer; opacity: number | boolean | * |
| setCellParticleSize: set cell particles size | command | x: integer; y: integer; size: number | boolean | * |
| setCellParticleSway: set cell particles sway | command | x: integer; y: integer; amplitude: number; frequency: number | boolean | * |
| setCellParticleVelocity: set cell particles velocity | command | x: integer; y: integer; velocityX: number; velocityY: number | boolean | * |
| setCellParticleVerticalSpeed: set cell particles vertical speed | command | x: integer; y: integer; speed: number | boolean | * |
| setCellSurface: set cell surface | command | x: integer; y: integer; surface: string; face: stringOrFalse; textureId: stringOrFalse → texture | boolean | * |
| setCellTerrain: set cell terrain | command | x: integer; y: integer; type: string | boolean | * |
| setEntityMovementAllowance: set entity movement allowance | command | entity: entityOrFalse; steps: integer | boolean | * |
| setEntityScriptId: set script id of | command | entity: entityOrFalse → entityReference; id: stringOrFalse | boolean | * |
| setPlayerInventoryAccess: set player inventory access | command | allowed: boolean | boolean | * |
| setSequenceMovementAllowance: set sequence movement allowance | command | actor: entityOrFalse → entityReference; steps: integer | boolean | * |
| setSprite: set sprite | command | entity: entityOrFalse → entityReference; spriteId: string → sprite | boolean | * |
| shakeViewport: shake viewport | command | durationMs: number; intensity: number | boolean | * |
| showViewportSprite: show viewport sprite | command | spriteId: string → sprite | boolean | * |
| soundPerformanceActive: sound performance is active | query | soundId: string → soundEffect | boolean | * |
| spawnEntity: spawn entity | command | definitionId: string → entityDefinition; variantId: stringOrFalse = false; x: integer = 0; y: integer = 0; direction: integer; waypointId: string = "" → waypoint; scriptId: stringOrFalse = false | entityOrFalse | * |
| spendMemberMovePowerPoints: spend member move power points | command | member: memberOrFalse; moveId: string → moveDefinition; amount: integer | boolean | * |
| startBattle: start battle | command (suspends) |  | boolean | touch, enter |
| startMovement: start moving | command | actor: entityOrFalse → entityReference; destinationKind: string; waypoint: stringOrFalse = false → waypoint; location: stringOrFalse = false; target: entityOrFalse = false → entityReference; x: integer = 0; y: integer = 0; cadenceMs: integer; timeoutMs: integer = 10000 | stringOrFalse | * |
| stopMusic: stop music | command |  | boolean | * |
| stopRepeatingSound: stop repeating sound | command (pattern) | soundId: stringOrFalse → soundEffect; sourceKind: string; x: numberOrFalse; y: numberOrFalse | boolean | * |
| stopSpatialSound: stop sound | command (pattern) | soundId: stringOrFalse → soundEffect; sourceKind: string; x: numberOrFalse; y: numberOrFalse | boolean | * |
| stopViewportOverlay: stop viewport overlay | command |  | boolean | * |
| subjectTaggedWith: tagged with | query | subject: entityOrFalse; tag: string | boolean | * |
| taggedWith: tagged with | query | tag: string | boolean | * |
| takeBitcoins: take bitcoins | command (pattern) | quantity: integer; entity: entityOrFalse = false [from entity] | boolean | * |
| takeInventory: take inventory | command (pattern) | category: string; definitionId: string; quantity: integer; entity: entityOrFalse = false [from entity] | boolean | * |
| teleportMap: teleport | command (pattern) | region: stringOrFalse → region; map: string → map; mode: string; x: numberOrFalse; y: numberOrFalse; entrance: stringOrFalse → entrance; facing: stringOrFalse | boolean | touch, enter |
| trackPlayerFacing: track player facing | command | target: entityOrFalse; cadenceMs: integer; timeoutMs: integer = 10000 | stringOrFalse | * |
| tradeMenu: trade with | command (pattern) (suspends) | counterparty: entityOrFalse; sellingRate: number; buyingRate: number; pricingFunction: stringOrFalse | string | touch, enter |
| transitionSceneEffect: transition scene effect | command | effectId: string; value: number; durationMs: number | boolean | * |
| trigger: trigger | command | name: string → entityEvent; recipient: entityOrFalse = false → entityReference; x: numberOrFalse = false; y: numberOrFalse = false | boolean | * |
| useItemAction: use item action | query (pattern) | itemId: string → item; target: memberOrFalse | actionOrFalse | battlePlan |
| useMoveAction: use move | query (pattern) | moveId: string → moveDefinition; target: memberOrFalse | actionOrFalse | battlePlan |
| waitDuration: wait | command (suspends) | durationMs: number | string | * |
| waitSequenceEvent: wait for event | command (suspends) | event: string; timeoutMs: integer | string | * |
| waitSequenceTask: wait for task | command (suspends) | task: stringOrFalse | string | * |
| waypointLocation: waypoint location | query | id: string → waypoint | stringOrFalse | * |
