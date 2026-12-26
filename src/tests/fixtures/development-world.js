"use strict";

// Development-only authored fixture, using the shared Image schema.
globalThis.TARDQUEST_DEVELOPMENT_WORLD_FIXTURE = {
    "formatVersion": 0,
    "id": "tardquest_starter_world",
    "name": "Starter World",
    "scripts": {
        "common": {
            "source": ""
        },
        "events": {}
    },
    "authors": [],
    "description": "An authored starting map for TardQuest.",
    "changelog": [],
    "tags": [],
    "savePolicy": {
        "manual": true,
        "quick": false,
        "automaticSlots": 0
    },
    "soundEffectDefinitions": {
        "lean": {
            "id": "lean",
            "name": "Lean",
            "src": "audio/sfx/lean.mp3",
            "sourcePath": "lean.mp3",
            "mimeType": "audio/mpeg"
        },
        "torch": {
            "id": "torch",
            "name": "Light torch",
            "src": "audio/sfx/torch.mp3",
            "sourcePath": "torch.mp3",
            "mimeType": "audio/mpeg"
        },
        "trombone": {
            "id": "trombone",
            "name": "Trom-BONE performance",
            "src": "audio/sfx/tromBONE.mp3",
            "sourcePath": "tromBONE.mp3",
            "mimeType": "audio/mpeg"
        },
        "pitDrop": {
            "id": "pitDrop",
            "name": "Pit drop",
            "src": "audio/sfx/pitDrop.ogg",
            "sourcePath": "pitDrop.ogg",
            "mimeType": "audio/ogg"
        },
        "floorBreakScreamDie": {
            "id": "floorBreakScreamDie",
            "name": "Fall into pit",
            "src": "audio/sfx/floorBreakScreamDie.mp3",
            "sourcePath": "floorBreakScreamDie.mp3",
            "mimeType": "audio/mpeg"
        },
        "bouldingBallStrike": {
            "id": "bouldingBallStrike",
            "name": "Boulding Ball strike",
            "src": "audio/sfx/boulding-ball-strike.ogg",
            "sourcePath": "boulding-ball-strike.ogg",
            "mimeType": "audio/ogg"
        }
    },
    "musicDefinitions": {},
    "viewportOverlayDefinitions": {
        "explosion": {
            "id": "explosion",
            "name": "Explosion",
            "src": "assets/viewport-overlays/explosion.webm",
            "sourcePath": "explosion.webm",
            "mimeType": "video/webm",
            "frameTimesMs": [],
            "cues": [
                {
                    "event": "explode",
                    "startMs": 42
                }
            ],
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "explode": {
                        "source": "shake viewport 400 milliseconds 12"
                    }
                }
            }
        },
        "lodeGun": {
            "id": "lodeGun",
            "name": "Lode Gun",
            "src": "assets/viewport-overlays/lode-gun.webm",
            "sourcePath": "lode-gun.webm",
            "mimeType": "video/webm",
            "frameTimesMs": [],
            "cues": [
                {
                    "event": "groundImpact",
                    "startMs": 1000
                },
                {
                    "event": "holeFormed",
                    "startMs": 1600
                }
            ],
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "groundImpact": {
                        "source": "shake viewport 300 milliseconds 10"
                    }
                }
            }
        },
        "ballzooka": {
            "id": "ballzooka",
            "name": "Ballzooka",
            "src": "assets/viewport-overlays/ballzooka.webm",
            "sourcePath": "ballzooka.webm",
            "mimeType": "video/webm",
            "frameTimesMs": [],
            "cues": [
                {
                    "event": "bouldingBallSpawned",
                    "startMs": 700
                }
            ],
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "bouldingBallSpawned": {
                        "source": "shake viewport 250 milliseconds 6"
                    }
                }
            }
        }
    },
    "spriteDefinitions": {
        "heldTorch": {
            "id": "heldTorch",
            "name": "Held torch",
            "viewportPresentation": {
                "anchor": "bottomLeft",
                "x": 0,
                "y": 10,
                "width": 176,
                "height": 256,
                "zIndex": 5,
                "pixelated": true
            },
            "lods": [
                {
                    "frames": {
                        "idle": [
                            {
                                "imageId": "heldTorch"
                            }
                        ]
                    }
                }
            ],
            "type": "billboard",
            "directional": false,
            "worldWidth": 1,
            "worldHeight": 1,
            "depthOffset": 0,
            "animations": {
                "idle": {
                    "frameDurationMs": 100,
                    "loop": true
                }
            },
            "defaultAnimation": "idle"
        },
        "playedTrombone": {
            "id": "playedTrombone",
            "name": "Played trom-BONE",
            "viewportPresentation": {
                "anchor": "bottomLeft",
                "x": 200,
                "y": 100,
                "width": 300,
                "height": 300,
                "zIndex": 5,
                "pixelated": true
            },
            "lods": [
                {
                    "frames": {
                        "idle": [
                            {
                                "imageId": "playedTrombone"
                            }
                        ]
                    }
                }
            ],
            "type": "billboard",
            "directional": false,
            "worldWidth": 1,
            "worldHeight": 1,
            "depthOffset": 0,
            "animations": {
                "idle": {
                    "frameDurationMs": 100,
                    "loop": true
                }
            },
            "defaultAnimation": "idle"
        },
        "bouldingBallStrike": {
            "id": "bouldingBallStrike",
            "name": "Boulding Ball strike",
            "viewportPresentation": {
                "anchor": "topRight",
                "x": 20,
                "y": 20,
                "width": 41,
                "height": 64,
                "zIndex": 1000,
                "pixelated": true
            },
            "lods": [
                {
                    "frames": {
                        "idle": [
                            {
                                "imageId": "bouldingBallStrike"
                            }
                        ]
                    }
                }
            ],
            "type": "billboard",
            "directional": false,
            "worldWidth": 1,
            "worldHeight": 1,
            "depthOffset": 0,
            "animations": {
                "idle": {
                    "frameDurationMs": 100,
                    "loop": true
                }
            },
            "defaultAnimation": "idle"
        }
    },
    "portraitDefinitions": {},
    "imageDefinitions": {
        "rubble-art": {
            "id": "rubble-art",
            "name": "Rubble Artwork",
            "src": "assets/sprite-sheets/surfaces/cracked-floor/severe.png",
            "width": 32,
            "height": 32
        },
        "heldTorch": {
            "id": "heldTorch",
            "name": "fp-torch.gif",
            "src": "assets/fp-anim/fp-torch.gif",
            "width": 159,
            "height": 256,
            "sourceName": "fp-torch.gif",
            "sourcePath": "fp-torch.gif",
            "byteSize": 8543,
            "mimeType": "image/gif"
        },
        "playedTrombone": {
            "id": "playedTrombone",
            "name": "fp-trombone.gif",
            "src": "assets/fp-anim/fp-trombone.gif",
            "width": 163,
            "height": 221,
            "sourceName": "fp-trombone.gif",
            "sourcePath": "fp-trombone.gif",
            "byteSize": 10812,
            "mimeType": "image/gif"
        },
        "bouldingBallStrike": {
            "id": "bouldingBallStrike",
            "name": "boulding-ball-strike.gif",
            "src": "assets/interface/ui/boulding-ball-strike.gif",
            "width": 41,
            "height": 64,
            "sourceName": "boulding-ball-strike.gif",
            "sourcePath": "boulding-ball-strike.gif",
            "byteSize": 1392,
            "mimeType": "image/gif"
        }
    },
    "textureDefinitions": {
        "rubble": {
            "id": "rubble",
            "name": "Rubble",
            "imageId": "rubble-art"
        }
    },
    "backgroundDefinitions": {},
    "entityDefinitions": {
        "player": {
            "id": "player",
            "name": "Player",
            "spriteIds": [
                "player"
            ],
            "tags": [
                "player"
            ],
            "maxPartyMembers": 4,
            "inventory": {
                "bitcoins": 0,
                "items": {
                    "canOfHamms": 2,
                    "cupOfLean": 2,
                    "torch": 2,
                    "brickOfC4": 2,
                    "dowsingRod": 2
                },
                "weapons": {},
                "armor": {},
                "rings": {}
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {}
            }
        },
        "pit": {
            "id": "pit",
            "name": "Pit",
            "mapCharacter": "●",
            "spriteIds": [
                "crater"
            ],
            "tags": [
                "hazard",
                "pit",
                "projectileImmune"
            ],
            "variables": {
                "turns": 3,
                "collapse": true
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "enter": {
                        "source": "if entity has trait actor \"isFlying\" then return false end if actor is tagged with \"hazardImmune\" then return false end if actor is @player then play sound \"floorBreakScreamDie\" at volume 1 shake viewport 900 milliseconds 8 else play sound \"pitDrop\" at volume 1 shake viewport 300 milliseconds 4 end defeat entity actor if collapse then remove entity end return true"
                    },
                    "act": {
                        "source": "decrement turns if turns is at most 0 then remove entity end"
                    },
                    "explode": {
                        "source": "remove entity"
                    }
                }
            },
            "minimap": {
                "visible": true,
                "marker": {
                    "character": "●",
                    "foreground": "#ff0000",
                    "scale": 1
                },
                "layer": 20
            }
        },
        "bloodyCrater": {
            "id": "bloodyCrater",
            "name": "Bloody Crater",
            "mapCharacter": "◌",
            "spriteIds": [
                "bloodyCrater",
                "skeleton"
            ],
            "tags": [
                "debris"
            ],
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "explode": {
                        "source": "remove entity"
                    }
                }
            },
            "minimap": {
                "visible": true,
                "marker": {
                    "character": "◌",
                    "foreground": "#990000",
                    "scale": 1
                },
                "layer": 10
            }
        },
        "destroyedTreasureChest": {
            "id": "destroyedTreasureChest",
            "name": "Destroyed Treasure Chest",
            "mapCharacter": "◌",
            "tags": [
                "debris"
            ],
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "explode": {
                        "source": "remove entity"
                    }
                }
            },
            "minimap": {
                "visible": true,
                "marker": {
                    "character": "◌",
                    "foreground": "#f19b32",
                    "scale": 1
                },
                "layer": 10
            }
        },
        "bouldingBall": {
            "id": "bouldingBall",
            "name": "Boulding Ball",
            "mapCharacter": "●",
            "spriteIds": [
                "bouldingBall"
            ],
            "tags": [
                "projectile"
            ],
            "variables": {
                "rebounds": 0
            },
            "realtimeMovement": {
                "intervalMs": 500
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "collision": {
                        "source": "if entity has trait contactEntity \"isFlying\" then return false end if contactEntity is tagged with \"projectileImmune\" then return false end if contactEntity is @player then play sound \"bouldingBallStrike\" at volume 1 flash viewport sprite \"bouldingBallStrike\" 400 milliseconds shake viewport 400 milliseconds 10 damage entity party fraction contactEntity 0.3333333333333333 return true end set victimX to entity x contactEntity set victimY to entity y contactEntity play sound \"bouldingBallStrike\" at volume 0.5 if contactEntity is tagged with \"treasure\" then defeat entity contactEntity spawn entity \"destroyedTreasureChest\" at cell victimX victimY facing north return true end defeat entity contactEntity spawn entity \"bloodyCrater\" at cell victimX victimY facing north return true"
                    },
                    "wallImpact": {
                        "source": "increment rebounds play sound \"bouldingBallStrike\" at volume 0.25"
                    },
                    "explode": {
                        "source": "remove entity"
                    },
                    "movePlan": {
                        "source": "set nextX to x\nset nextY to y\nif direction is 0 then decrement nextY by 1 end\nif direction is 1 then increment nextX by 1 end\nif direction is 2 then increment nextY by 1 end\nif direction is 3 then decrement nextX by 1 end\nreturn cell at nextX nextY"
                    },
                    "rebound": {
                        "source": "set faceX to x\nset faceY to y\nif direction is 0 then increment faceY by 1 end\nif direction is 1 then decrement faceX by 1 end\nif direction is 2 then decrement faceY by 1 end\nif direction is 3 then increment faceX by 1 end\nface entity toward cell faceX faceY"
                    },
                    "movementBlocked": {
                        "source": "set faceX to x\nset faceY to y\nif direction is 0 then increment faceY by 1 end\nif direction is 1 then decrement faceX by 1 end\nif direction is 2 then decrement faceY by 1 end\nif direction is 3 then increment faceX by 1 end\nface entity toward cell faceX faceY\nif event obstruction is \"terrain\" then\n trigger \"wallImpact\"\n return\nend\nif actor is not false and actor is tagged with \"projectile\" then\n trigger \"rebound\" on actor\n return\nend\nset contactEntity to actor trigger \"collision\""
                    },
                    "pathUnavailable": {
                        "source": "set faceX to x\nset faceY to y\nif direction is 0 then increment faceY by 1 end\nif direction is 1 then decrement faceX by 1 end\nif direction is 2 then decrement faceY by 1 end\nif direction is 3 then increment faceX by 1 end\nface entity toward cell faceX faceY"
                    },
                    "touch": {
                        "source": "set contactEntity to actor trigger \"collision\""
                    }
                }
            },
            "minimap": {
                "visible": true,
                "marker": {
                    "character": "●",
                    "foreground": "#8b5a28",
                    "scale": 1
                },
                "layer": 30
            }
        }
    },
    "playerEntityDefinitionId": "player",
    "partyMemberDefinitions": {
        "player": {
            "id": "player",
            "name": "Player",
            "battleSpriteId": "player",
            "portraitId": "player",
            "portrait": {
                "name": "player",
                "tint": "#bbffff",
                "flipped": false
            },
            "baseStats": {
                "level": 1,
                "experience": 0,
                "totalExperience": 0,
                "maxHp": 20,
                "defense": 5,
                "strength": 2,
                "persuasion": 15,
                "endurance": 0,
                "speed": 12,
                "luck": 17
            },
            "traits": {
                "canUse": true,
                "canPersuade": true,
                "isPlayerCharacter": true,
                "sightRange": 2,
                "fieldOfView": 90,
                "hearingRange": 2,
                "persuasionAttempts": 2
            },
            "voice": {
                "pitch": 38,
                "speed": 153,
                "mouth": 213,
                "throat": 163
            },
            "talkSlots": [],
            "statPoints": 15,
            "equipped": {
                "weapon": "fingerNail",
                "armor": "pectoralMass",
                "ring": {
                    "left": null,
                    "right": null
                }
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {}
            }
        }
    },
    "playerPartyMemberDefinitionId": "player",
    "itemDefinitions": {
        "ballzooka": {
            "id": "ballzooka",
            "article": "a",
            "name": "BALLZOOKA",
            "description": "Launches a persistent ricocheting Boulding Ball.",
            "price": 20,
            "weight": 5,
            "usePolicy": {
                "contexts": [
                    "exploration"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "none",
                    "allegiance": "sameParty",
                    "allowSelf": true,
                    "living": true,
                    "wounded": false,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "scripted"
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "use": {
                        "source": "set actorEntity to entity set targetX to entity x actorEntity set targetY to entity y actorEntity set facing to entity direction actorEntity if facing is 0 then decrement targetY end if facing is 1 then increment targetX end if facing is 2 then increment targetY end if facing is 3 then decrement targetX end if cell at targetX, targetY is false or cell is wall at targetX, targetY then return false end set occupant to entity at targetX targetY if occupant exists and not occupant is tagged with \"projectile\" then return false end call play viewport overlay cue \"ballzooka\" \"bouldingBallSpawned\" into outcome spawn entity \"bouldingBall\" at cell targetX targetY facing direction facing into spawned return spawned exists"
                    },
                    "afterUse": {
                        "source": "print \"The Ballzooka launches a hungry stone projectile.\""
                    }
                }
            },
            "icon": {
                "src": "assets/interface/items/ballzooka.png",
                "sourcePath": "ballzooka.png"
            }
        },
        "canOfHamms": {
            "id": "canOfHamms",
            "article": "a",
            "name": "CAN OF HAMM'S",
            "description": "A warm can of beer. Delicious..?",
            "price": 10,
            "weight": 0.4,
            "effect": {
                "type": "heal",
                "amount": 5
            },
            "messages": {
                "useSuccess": "{actor} restores {amount} HP to {target}."
            },
            "usePolicy": {
                "contexts": [
                    "exploration",
                    "battle"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "member",
                    "allegiance": "sameParty",
                    "allowSelf": true,
                    "living": true,
                    "wounded": true,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "builtIn"
            },
            "icon": {
                "src": "assets/interface/items/hamms.png",
                "sourcePath": "hamms.png"
            }
        },
        "cupOfLean": {
            "id": "cupOfLean",
            "article": "a",
            "name": "CUP OF LEAN",
            "description": "A crusty cup filled with strange purple syrup.",
            "price": 20,
            "weight": 0.8,
            "effect": {
                "type": "heal",
                "amount": 20
            },
            "messages": {
                "useSuccess": "{actor} restores {amount} HP to {target}."
            },
            "usePolicy": {
                "contexts": [
                    "exploration",
                    "battle"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "member",
                    "allegiance": "sameParty",
                    "allowSelf": true,
                    "living": true,
                    "wounded": true,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "builtIn"
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "afterUse": {
                        "source": "play sound \"lean\" at volume 1 if member is player character event target then pulse scene effect \"drunkenness\" 1 4800 milliseconds 20000 milliseconds 4000 milliseconds end"
                    }
                }
            },
            "icon": {
                "src": "assets/interface/items/lean.png",
                "sourcePath": "lean.png"
            }
        },
        "glassOfToiletWater": {
            "id": "glassOfToiletWater",
            "article": "a",
            "name": "GLASS OF TOILET WATER",
            "description": "A glass filled to the rim with suspicious restorative water.",
            "price": 35,
            "weight": 1,
            "effect": {
                "type": "heal",
                "amount": 50
            },
            "messages": {
                "useSuccess": "{actor} restores {amount} HP to {target}."
            },
            "usePolicy": {
                "contexts": [
                    "exploration",
                    "battle"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "member",
                    "allegiance": "sameParty",
                    "allowSelf": true,
                    "living": true,
                    "wounded": true,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "builtIn"
            },
            "icon": {
                "src": "assets/interface/items/toilet-water.png",
                "sourcePath": "toilet-water.png"
            }
        },
        "alaskaRaisins": {
            "id": "alaskaRaisins",
            "article": "a",
            "name": "THE ALASKA RAISINS",
            "description": "A singing box of remarkably potent raisins.",
            "price": 45,
            "weight": 1.5,
            "effect": {
                "type": "heal",
                "amount": 70
            },
            "messages": {
                "useSuccess": "{actor} restores {amount} HP to {target}."
            },
            "usePolicy": {
                "contexts": [
                    "exploration",
                    "battle"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "member",
                    "allegiance": "sameParty",
                    "allowSelf": true,
                    "living": true,
                    "wounded": true,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "builtIn"
            },
            "icon": {
                "src": "assets/interface/items/raisins.png",
                "sourcePath": "raisins.png"
            }
        },
        "phialOfSeed": {
            "id": "phialOfSeed",
            "article": "a",
            "name": "PHIAL OF SEED",
            "description": "Restores forty percent of a companion's maximum health.",
            "price": 60,
            "weight": 0.2,
            "effect": {
                "type": "healPercentage",
                "percentage": 0.4
            },
            "messages": {
                "useSuccess": "{actor} restores {amount} HP to {target}."
            },
            "usePolicy": {
                "contexts": [
                    "exploration",
                    "battle"
                ],
                "actor": {
                    "role": "playerCharacter",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "member",
                    "allegiance": "sameParty",
                    "allowSelf": false,
                    "living": true,
                    "wounded": true,
                    "required": true
                },
                "consumption": "onSuccess",
                "effectMode": "builtIn"
            },
            "icon": {
                "src": "assets/interface/items/seed.png",
                "sourcePath": "seed.png"
            }
        },
        "dowsingRod": {
            "id": "dowsingRod",
            "article": "a",
            "name": "DOWSING ROD",
            "description": "Reveals a nearby area around the first destination tagged exit.",
            "price": 15,
            "weight": 1.2,
            "usePolicy": {
                "contexts": [
                    "exploration"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "none",
                    "allegiance": "sameParty",
                    "allowSelf": true,
                    "living": true,
                    "wounded": false,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "scripted"
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "use": {
                        "source": "set destination to entity tagged with \"exit\" if destination is false then return false end set destinationX to entity x destination set destinationY to entity y destination if cell is explored at destinationX, destinationY then return false end reveal cell destinationX, destinationY 1 into revealed return revealed"
                    },
                    "afterUse": {
                        "source": "print \"The destination has been revealed.\""
                    }
                }
            },
            "icon": {
                "src": "assets/interface/items/dowsing-rod.png",
                "sourcePath": "dowsing-rod.png"
            }
        },
        "torch": {
            "id": "torch",
            "article": "a",
            "name": "TORCH",
            "description": "Reveals the current map and remains active in this World.",
            "price": 40,
            "weight": 0.9,
            "variables": {
                "active": false
            },
            "usePolicy": {
                "contexts": [
                    "exploration"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "none",
                    "allegiance": "sameParty",
                    "allowSelf": true,
                    "living": true,
                    "wounded": false,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "scripted"
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "canUse": {
                        "source": "return active is false"
                    },
                    "use": {
                        "source": "reveal current map into revealed if revealed then set active to true return true end return false"
                    },
                    "afterUse": {
                        "source": "play sound \"torch\" at volume 1 apply entity light @player \"torch.outer\" 128 128 128 0.3 5 3 0.2 1 10 apply entity light @player \"torch.middle\" 64 64 0 0.5 4 2 0.8 2 10 apply entity light @player \"torch.inner\" 64 0 0 0.8 3 1 0.6 5 10 show viewport sprite \"heldTorch\" print \"The way has been made clear.\""
                    }
                }
            },
            "icon": {
                "src": "assets/interface/items/torch.png",
                "sourcePath": "torch.png"
            }
        },
        "tromBone": {
            "id": "tromBone",
            "article": "a",
            "name": "TROM-BONE",
            "description": "A trom-BONE. It sounds like a trombone, looks like a trombone, but is somehow bonier.",
            "price": 5,
            "weight": 1.3,
            "usePolicy": {
                "contexts": [
                    "exploration"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "none",
                    "allegiance": "sameParty",
                    "allowSelf": true,
                    "living": true,
                    "wounded": false,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "scripted"
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "canUse": {
                        "source": "if sound performance is active \"trombone\" then return false end return true"
                    },
                    "use": {
                        "source": "return true"
                    },
                    "afterUse": {
                        "source": "call play sound performance \"trombone\" with viewport sprite \"playedTrombone\" into outcome if outcome is \"completed\" then print \"You play the trom-BONE. It shatters in your hands after the song.\" end"
                    }
                }
            },
            "icon": {
                "src": "assets/interface/items/trombone.png",
                "sourcePath": "trombone.png"
            }
        },
        "brickOfC4": {
            "id": "brickOfC4",
            "article": "a",
            "name": "BRICK OF C-4",
            "description": "Turns a validated three-by-three forward blast into rubble.",
            "price": 80,
            "weight": 2,
            "usePolicy": {
                "contexts": [
                    "exploration",
                    "battle"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "member",
                    "allegiance": "enemy",
                    "allowSelf": true,
                    "living": true,
                    "wounded": false,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "scripted"
            },
            "scripts": {
                "common": {
                    "source": "function queueRubble x y set cell terrain x, y \"floor\" set cell surface x, y \"floor\" false \"rubble\" set cell explored x, y true end function triggerExplosion x y trigger \"explode\" on entities at x y end"
                },
                "events": {
                    "use": {
                        "source": "if event context is \"battle\" then set victim to event targetEntity if victim is entity then return false end call play viewport overlay cue \"explosion\" \"explode\" into outcome damage entity party victim 25 into damaged if damaged then set craterX to entity x victim set craterY to entity y victim spawn entity \"bloodyCrater\" at cell craterX craterY facing north end return damaged end set actorEntity to entity set originX to entity x actorEntity set originY to entity y actorEntity set facing to entity direction actorEntity if facing is false then return false end set forwardX to 0 set forwardY to 0 if facing is 0 then set forwardY to -1 end if facing is 1 then set forwardX to 1 end if facing is 2 then set forwardY to 1 end if facing is 3 then set forwardX to -1 end set sideX to 0 - forwardY set sideY to forwardX set distance to 1 loop 3 times set centerX to originX + forwardX * distance set centerY to originY + forwardY * distance set leftX to centerX - sideX set leftY to centerY - sideY set rightX to centerX + sideX set rightY to centerY + sideY if cell at leftX, leftY is false or cell at centerX, centerY is false or cell at rightX, rightY is false then return false end increment distance end call play viewport overlay cue \"explosion\" \"explode\" into outcome begin terrain batch set distance to 1 loop 3 times set centerX to originX + forwardX * distance set centerY to originY + forwardY * distance set leftX to centerX - sideX set leftY to centerY - sideY set rightX to centerX + sideX set rightY to centerY + sideY call queueRubble leftX leftY call queueRubble centerX centerY call queueRubble rightX rightY increment distance end commit terrain batch into committed if committed then set distance to 1 loop 3 times set centerX to originX + forwardX * distance set centerY to originY + forwardY * distance set leftX to centerX - sideX set leftY to centerY - sideY set rightX to centerX + sideX set rightY to centerY + sideY call triggerExplosion leftX leftY call triggerExplosion centerX centerY call triggerExplosion rightX rightY increment distance end end return committed"
                    },
                    "afterUse": {
                        "source": "print \"KABOOM! The walls crumble into rubble.\""
                    }
                }
            },
            "icon": {
                "src": "assets/interface/items/c4.png",
                "sourcePath": "c4.png"
            }
        },
        "lodeGun": {
            "id": "lodeGun",
            "article": "a",
            "name": "LODE GUN",
            "description": "Blasts a temporary pit into the floor directly ahead.",
            "price": 20,
            "weight": 3,
            "usePolicy": {
                "contexts": [
                    "exploration"
                ],
                "actor": {
                    "role": "partyMember",
                    "living": true,
                    "canUseItems": true
                },
                "target": {
                    "kind": "none",
                    "allegiance": "sameParty",
                    "allowSelf": true,
                    "living": true,
                    "wounded": false,
                    "required": false
                },
                "consumption": "onSuccess",
                "effectMode": "scripted"
            },
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "use": {
                        "source": "set actorEntity to entity set targetX to entity x actorEntity set targetY to entity y actorEntity set facing to entity direction actorEntity if facing is 0 then decrement targetY end if facing is 1 then increment targetX end if facing is 2 then increment targetY end if facing is 3 then decrement targetX end if cell at targetX, targetY is false or cell is wall at targetX, targetY then return false end set occupant to entity at targetX, targetY if occupant is not false then if occupant is tagged with \"protected\" or occupant is tagged with \"pit\" then return false end end call play viewport overlay cue \"lodeGun\" \"holeFormed\" into outcome spawn entity \"pit\" at cell targetX targetY facing direction facing into spawned return spawned exists"
                    },
                    "afterUse": {
                        "source": "print \"The Lode Gun tears open a pit in the floor.\""
                    }
                }
            },
            "icon": {
                "src": "assets/interface/items/lode-gun.png",
                "sourcePath": "lode-gun.png"
            }
        }
    },
    "weaponDefinitions": {
        "fingerNail": {
            "id": "fingerNail",
            "article": "a",
            "name": "FINGERNAIL",
            "description": "Your very own fingernail! Careful not to break it!",
            "coreStatRequirements": {
                "strength": 0
            },
            "damage": {
                "base": 1,
                "randomMultiplier": 4
            },
            "coreStatModifiers": {
                "strength": 1
            },
            "coreTraitModifiers": {},
            "maxRandomDamageBonus": 4,
            "price": 0,
            "weight": 0,
            "icon": {
                "src": "assets/interface/weapons/fingernail.png",
                "sourcePath": "fingernail.png"
            }
        },
        "pointyStick": {
            "id": "pointyStick",
            "article": "a",
            "name": "POINTY STICK",
            "description": "A stick that fell off of a tree somewhere.",
            "coreStatRequirements": {
                "strength": 7
            },
            "damage": {
                "base": 4,
                "randomMultiplier": 6
            },
            "coreStatModifiers": {
                "strength": 4
            },
            "coreTraitModifiers": {},
            "maxRandomDamageBonus": 6,
            "price": 20,
            "weight": 3,
            "icon": {
                "src": "assets/interface/weapons/pointy-stick.png",
                "sourcePath": "pointy-stick.png"
            }
        },
        "wiffleBallBat": {
            "id": "wiffleBallBat",
            "article": "a",
            "name": "WIFFLE BALL BAT",
            "description": "A hollow bat made of plastic.",
            "coreStatRequirements": {
                "strength": 11
            },
            "damage": {
                "base": 6,
                "randomMultiplier": 8
            },
            "coreStatModifiers": {
                "strength": 6
            },
            "coreTraitModifiers": {},
            "maxRandomDamageBonus": 8,
            "price": 30,
            "weight": 5,
            "icon": {
                "src": "assets/interface/weapons/wiffle-ball-bat.png",
                "sourcePath": "wiffle-ball-bat.png"
            }
        },
        "nunchucks": {
            "id": "nunchucks",
            "article": "",
            "name": "NUNCHUCKS",
            "description": "Two pieces of wood connected by a chain.",
            "coreStatRequirements": {
                "strength": 14
            },
            "damage": {
                "base": 9,
                "randomMultiplier": 12
            },
            "coreStatModifiers": {
                "strength": 9
            },
            "coreTraitModifiers": {},
            "maxRandomDamageBonus": 12,
            "price": 70,
            "weight": 7,
            "icon": {
                "src": "assets/interface/weapons/nunchucks.png",
                "sourcePath": "nunchucks.png"
            }
        },
        "atlatlSpear": {
            "id": "atlatlSpear",
            "article": "an",
            "name": "ATLATL SPEAR",
            "description": "A spear with a throwing lever.",
            "coreStatRequirements": {
                "strength": 17
            },
            "damage": {
                "base": 13,
                "randomMultiplier": 16
            },
            "coreStatModifiers": {
                "strength": 13
            },
            "coreTraitModifiers": {},
            "maxRandomDamageBonus": 16,
            "price": 90,
            "weight": 10,
            "icon": {
                "src": "assets/interface/weapons/atlatl-spear.png",
                "sourcePath": "atlatl-spear.png"
            }
        },
        "bludgeoningMace": {
            "id": "bludgeoningMace",
            "article": "a",
            "name": "BLUDGEONING MACE",
            "description": "A stick with a spikey metal ball at the end.",
            "coreStatRequirements": {
                "strength": 20
            },
            "damage": {
                "base": 16,
                "randomMultiplier": 19
            },
            "coreStatModifiers": {
                "strength": 16
            },
            "coreTraitModifiers": {},
            "maxRandomDamageBonus": 19,
            "price": 150,
            "weight": 12,
            "icon": {
                "src": "assets/interface/weapons/bludgeon-mace.png",
                "sourcePath": "bludgeon-mace.png"
            }
        },
        "danceClub": {
            "id": "danceClub",
            "article": "a",
            "name": "DANCE CLUB",
            "description": "A club long enough to pole dance on. Maybe it is one? You don't know. Legend has it, an obscure forum user once wielded one...",
            "coreStatRequirements": {
                "strength": 24
            },
            "damage": {
                "base": 20,
                "randomMultiplier": 23
            },
            "coreStatModifiers": {
                "strength": 20
            },
            "coreTraitModifiers": {},
            "maxRandomDamageBonus": 23,
            "price": 200,
            "weight": 13,
            "icon": {
                "src": "assets/interface/weapons/dance-club.png",
                "sourcePath": "dance-club.png"
            }
        },
        "cathodeRayTubeMonitor": {
            "id": "cathodeRayTubeMonitor",
            "article": "a",
            "name": "CATHODE RAY TUBE MONITOR",
            "description": "A CRT monitor. Heavy as piss.",
            "coreStatRequirements": {
                "strength": 32
            },
            "damage": {
                "base": 30,
                "randomMultiplier": 35
            },
            "coreStatModifiers": {
                "strength": 30
            },
            "coreTraitModifiers": {
                "sightRange": 1,
                "sightSensitivity": 1
            },
            "maxRandomDamageBonus": 35,
            "price": 400,
            "weight": 20,
            "icon": {
                "src": "assets/interface/weapons/crt.png",
                "sourcePath": "crt.png"
            }
        },
        "magicPencil": {
            "id": "magicPencil",
            "article": "a",
            "name": "MAGIC PENCIL",
            "description": "SpongeBob SquarePants - Season 2, Episode 14B - Frankendoodle.",
            "coreStatRequirements": {
                "strength": 38
            },
            "damage": {
                "base": 12,
                "randomMultiplier": 50
            },
            "coreStatModifiers": {
                "strength": 12
            },
            "coreTraitModifiers": {},
            "maxRandomDamageBonus": 50,
            "price": 700,
            "weight": 3,
            "icon": {
                "src": "assets/interface/weapons/magic-pencil.gif",
                "sourcePath": "magic-pencil.gif"
            }
        },
        "goldenWang": {
            "id": "goldenWang",
            "article": "a",
            "name": "GOLDEN WANG",
            "description": "With the power of the Golden Wang, the Discordian parasite shall perish!",
            "coreStatRequirements": {
                "strength": 69
            },
            "damage": {
                "base": 69,
                "randomMultiplier": 69
            },
            "coreStatModifiers": {
                "strength": 69
            },
            "coreTraitModifiers": {},
            "maxRandomDamageBonus": 69,
            "price": 6900,
            "weight": 69,
            "icon": {
                "src": "assets/interface/weapons/golden-wang.gif",
                "sourcePath": "golden-wang.gif"
            }
        }
    },
    "armorDefinitions": {
        "pectoralMass": {
            "id": "pectoralMass",
            "article": "a",
            "name": "PECTORAL MASS",
            "description": "Your totally big, meaty pectorals! You're not fat at all...",
            "coreStatRequirements": {
                "endurance": 0
            },
            "coreStatModifiers": {
                "defense": 1
            },
            "coreTraitModifiers": {},
            "price": 0,
            "weight": 0,
            "icon": {
                "src": "assets/interface/armor/pectoral-mass.png",
                "sourcePath": "pectoral-mass.png"
            }
        },
        "graphicTee": {
            "id": "graphicTee",
            "article": "a",
            "name": "GRAPHIC TEE",
            "description": "A t-shirt that says 'Normal people scare me.'",
            "coreStatRequirements": {
                "endurance": 6
            },
            "coreStatModifiers": {
                "defense": 5
            },
            "coreTraitModifiers": {},
            "price": 20,
            "weight": 3,
            "icon": {
                "src": "assets/interface/armor/graphic-tee.png",
                "sourcePath": "graphic-tee.png"
            }
        },
        "barrelWithSuspenders": {
            "id": "barrelWithSuspenders",
            "article": "a",
            "name": "BARREL (with suspenders)",
            "description": "An empty barrel that sort of covers your torso and legs. Smells like whisky too!",
            "coreStatRequirements": {
                "endurance": 10
            },
            "coreStatModifiers": {
                "defense": 8
            },
            "coreTraitModifiers": {},
            "price": 50,
            "weight": 5,
            "icon": {
                "src": "assets/interface/armor/barrel.png",
                "sourcePath": "barrel.png"
            }
        },
        "leatherArmor": {
            "id": "leatherArmor",
            "article": "",
            "name": "LEATHER ARMOR",
            "description": "The finest in leather, fitted with a tight top, codpiece, cat o' nine tails... (uh, are you sure this is actually armor?)",
            "coreStatRequirements": {
                "endurance": 14
            },
            "coreStatModifiers": {
                "defense": 13
            },
            "coreTraitModifiers": {},
            "price": 100,
            "weight": 6,
            "icon": {
                "src": "assets/interface/armor/leather-armor.png",
                "sourcePath": "leather-armor.png"
            }
        },
        "milaneseArmor": {
            "id": "milaneseArmor",
            "article": "",
            "name": "MILANESE ARMOR",
            "description": "A classic suit of armor. Looks kind of like a Renaissance-era Robocop if you squint hard enough.",
            "coreStatRequirements": {
                "endurance": 20
            },
            "coreStatModifiers": {
                "defense": 18
            },
            "coreTraitModifiers": {},
            "price": 130,
            "weight": 8,
            "icon": {
                "src": "assets/interface/armor/milanese-armor.png",
                "sourcePath": "milanese-armor.png"
            }
        },
        "blackPlateArmor": {
            "id": "blackPlateArmor",
            "article": "",
            "name": "BLACK PLATE ARMOR",
            "description": "Literally a giant black dinner plate. Deceptively protective.",
            "coreStatRequirements": {
                "endurance": 25
            },
            "coreStatModifiers": {
                "defense": 25
            },
            "coreTraitModifiers": {},
            "price": 200,
            "weight": 13,
            "icon": {
                "src": "assets/interface/armor/black-plate-armor.png",
                "sourcePath": "black-plate-armor.png"
            }
        },
        "nokiaMail": {
            "id": "nokiaMail",
            "article": "",
            "name": "NOKIA MAIL",
            "description": "A Nokia branded mail. No, not like an email. More like a chainmail. But Nokia.",
            "coreStatRequirements": {
                "endurance": 35
            },
            "coreStatModifiers": {
                "defense": 35
            },
            "coreTraitModifiers": {},
            "price": 500,
            "weight": 15,
            "icon": {
                "src": "assets/interface/armor/nokia-mail.png",
                "sourcePath": "nokia-mail.png"
            }
        }
    },
    "ringDefinitions": {
        "ringOfSexyUnderwear": {
            "id": "ringOfSexyUnderwear",
            "article": "a",
            "name": "RING OF SEXY UNDERWEAR",
            "description": "A ring with an engraving of a pair of strangely attractive undergarments.",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "persuasion": 5
            },
            "coreTraitModifiers": {},
            "price": 60,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/underwear.png",
                "sourcePath": "underwear.png"
            }
        },
        "ringOfFrenchAccent": {
            "id": "ringOfFrenchAccent",
            "article": "a",
            "name": "FRENCHLY ACCENTED RING",
            "description": "A ring that somehow magically forces you to speak in a French accent. VERY sexy!",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "persuasion": 7
            },
            "coreTraitModifiers": {},
            "price": 100,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/french.png",
                "sourcePath": "french.png"
            }
        },
        "ringValentines": {
            "id": "ringValentines",
            "article": "a",
            "name": "VALENTINE'S DAY RING",
            "description": "A ring that was given to somebody by their Valentine... and dumped down a hole. You see 'Amy' engraved onto a heart. How sad.",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "maxHp": 5
            },
            "coreTraitModifiers": {},
            "price": 60,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/valentine.png",
                "sourcePath": "valentine.png"
            }
        },
        "ringBloodstream": {
            "id": "ringBloodstream",
            "article": "a",
            "name": "BLOODSTREAM NOSERING",
            "description": "A nosering that injects blood into your veins. Sounds painful...",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "maxHp": 8
            },
            "coreTraitModifiers": {},
            "price": 100,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/bloodstream-nosering.png",
                "sourcePath": "bloodstream-nosering.png"
            }
        },
        "ringOfHardening": {
            "id": "ringOfHardening",
            "article": "a",
            "name": "COCKRING OF HARDENING",
            "description": "A piercing for your cock that doubles as a sort of penis pill. One size fits all!",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "defense": 2
            },
            "coreTraitModifiers": {},
            "price": 60,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/cockring.png",
                "sourcePath": "cockring.png"
            }
        },
        "ringPectoralPiercing": {
            "id": "ringPectoralPiercing",
            "article": "a",
            "name": "PECTORAL PIERCING",
            "description": "A piercing that can fit anywhere on your big, juicy pectorals.",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "defense": 5
            },
            "coreTraitModifiers": {},
            "price": 100,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/pectoral-piercing.png",
                "sourcePath": "pectoral-piercing.png"
            }
        },
        "ringPinkyToe": {
            "id": "ringPinkyToe",
            "article": "a",
            "name": "PINKY TOE RING",
            "description": "A ring for your pinky toe. The only way for this to work is by putting it directly through the toenail... kinda like that SpongeBob episode!",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "speed": 1
            },
            "coreTraitModifiers": {},
            "price": 60,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/pinkytoe.png",
                "sourcePath": "pinkytoe.png"
            }
        },
        "ringCrack": {
            "id": "ringCrack",
            "article": "a",
            "name": "CRACK INFUSED RING",
            "description": "A ring infused with crack cocaine.",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "speed": 2
            },
            "coreTraitModifiers": {},
            "price": 100,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/crack.png",
                "sourcePath": "crack.png"
            }
        },
        "ringGamble": {
            "id": "ringGamble",
            "article": "the",
            "name": "GAMBLER'S RING",
            "description": "A cheap looking ring with a 240p image of a slot machine on it.",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "luck": 5
            },
            "coreTraitModifiers": {},
            "price": 150,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/gambler.png",
                "sourcePath": "gambler.png"
            }
        },
        "ringEscobar": {
            "id": "ringEscobar",
            "article": "",
            "name": "PABLO ESCOBAR'S GOLDEN RING",
            "description": "A golden ring that once belonged to Pablo Escobar. It smells rather illegal, but who give a shit?",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "luck": 10
            },
            "coreTraitModifiers": {},
            "price": 200,
            "weight": 1,
            "icon": {
                "src": "assets/interface/rings/escobar.png",
                "sourcePath": "escobar.png"
            }
        },
        "ringOfSightliness": {
            "id": "ringOfSightliness",
            "article": "a",
            "name": "RING OF SIGHTLINESS",
            "description": "A ring with an eyeball so realistic looking, it could actually be real. Allows you to see better in the Tardspire.",
            "coreStatRequirements": {},
            "coreStatModifiers": {},
            "coreTraitModifiers": {
                "sightRange": 3,
                "sightSensitivity": 2
            },
            "price": 180,
            "weight": 2,
            "icon": {
                "src": "assets/interface/rings/sightliness.png",
                "sourcePath": "sightliness.png"
            }
        },
        "ringOfStinky": {
            "id": "ringOfStinky",
            "article": "a",
            "name": "RING OF STINKY",
            "description": "A ring so putrid that it surrounds its wearer with a visible stink cloud.",
            "coreStatRequirements": {},
            "coreStatModifiers": {},
            "coreTraitModifiers": {},
            "price": 200,
            "weight": 2,
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {
                    "equip": {
                        "source": "apply entity fog entity \"ringOfStinky.inner\" 196 90 44 0.5 1 0 0.26 0.23 true apply entity fog entity \"ringOfStinky.outer\" 0 142 3 0.5 2 1 0.71 0.05 true"
                    },
                    "remove": {
                        "source": "if event actor has a \"ringOfStinky\" ring equipped then return true end remove entity environment dynamics entity \"ringOfStinky.inner\" remove entity environment dynamics entity \"ringOfStinky.outer\""
                    }
                }
            },
            "icon": {
                "src": "assets/interface/rings/stinky.png",
                "sourcePath": "stinky.png"
            }
        },
        "ringOfAmplifiedAudio": {
            "id": "ringOfAmplifiedAudio",
            "article": "a",
            "name": "RING OF AMPLIFIED AUDIO",
            "description": "A ring with a tiny, yet deceptively loud megaphone. Miniphone? idk. Improves persuasion.",
            "coreStatRequirements": {},
            "coreStatModifiers": {
                "persuasion": 10
            },
            "coreTraitModifiers": {},
            "price": 130,
            "weight": 2,
            "icon": {
                "src": "assets/interface/rings/amp-audio.png",
                "sourcePath": "amp-audio.png"
            }
        }
    },
    "regions": [
        {
            "id": "region-1",
            "name": "Dungeon",
            "variables": {},
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {}
            }
        }
    ],
    "startingLocation": {
        "mapId": "map-1",
        "entranceId": null
    },
    "maps": [
        {
            "id": "map-1",
            "name": "Entrance",
            "regionId": "region-1",
            "musicId": null,
            "backgroundId": "default",
            "scripts": {
                "common": {
                    "source": ""
                },
                "events": {}
            },
            "width": 30,
            "height": 11,
            "entrance": {
                "x": 15,
                "y": 5,
                "direction": 0
            },
            "cells": [
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "floor",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ],
                [
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    },
                    {
                        "type": "wall",
                        "isExplored": false
                    }
                ]
            ],
            "entityPlacements": []
        }
    ],
    "minimap": {
        "viewport": {
            "widthCells": 30,
            "heightCells": 11,
            "lockToMapBounds": true
        },
        "visibility": {
            "showPreviouslyExplored": true
        },
        "appearance": {
            "void": {
                "character": " ",
                "foreground": null,
                "background": "#000000",
                "opacity": 1
            },
            "unexplored": {
                "character": "?",
                "foreground": "#545454",
                "background": "#000000",
                "opacity": 1
            },
            "explored": {
                "opacity": 0.45
            },
            "visible": {
                "opacity": 1
            },
            "wall": {
                "character": "#",
                "foreground": "#e9ff00",
                "background": "#000000",
                "opacity": 1
            },
            "floor": {
                "character": ".",
                "foreground": "#999999",
                "background": "#000000",
                "opacity": 1
            },
            "player": {
                "character": "▲",
                "foreground": "#2aff00",
                "background": null,
                "scale": 1,
                "layer": 1000
            }
        },
        "tooltip": {
            "void": {
                "enabled": false,
                "title": "The Void",
                "description": ""
            }
        }
    }
};
