"use strict";

// Historical authored catalogue for tools/tests. Runtime assets belong to Worlds.
const TARDQUEST_SPRITE_SHEETS = {
    "bloodyCrater": {
        "id": "bloodyCrater",
        "name": "bloody-crater.png",
        "src": "assets/sprite-sheets/surfaces/bloody-crater.png",
        "width": 8,
        "height": 8,
        "sourceName": "bloody-crater.png",
        "sourcePath": "assets/sprite-sheets/surfaces/bloody-crater.png",
        "byteSize": 327,
        "mimeType": "image/png"
    },
    "burialPlot": {
        "id": "burialPlot",
        "name": "burial-plot.png",
        "src": "assets/sprite-sheets/surfaces/burial-plot.png",
        "width": 16,
        "height": 16,
        "sourceName": "burial-plot.png",
        "sourcePath": "assets/sprite-sheets/surfaces/burial-plot.png",
        "byteSize": 594,
        "mimeType": "image/png"
    },
    "bouldingBall": {
        "id": "bouldingBall",
        "name": "boulding-ball.png",
        "src": "assets/sprite-sheets/boulding-ball.png",
        "width": 272,
        "height": 272,
        "sourceName": "boulding-ball.png",
        "sourcePath": "assets/sprite-sheets/boulding-ball.png",
        "byteSize": 7724,
        "mimeType": "image/png"
    },
    "circularShadow": {
        "id": "circularShadow",
        "name": "circular-shadow.png",
        "src": "assets/sprite-sheets/surfaces/circular-shadow.png",
        "width": 8,
        "height": 8,
        "sourceName": "circular-shadow.png",
        "sourcePath": "assets/sprite-sheets/surfaces/circular-shadow.png",
        "byteSize": 269,
        "mimeType": "image/png"
    },
    "bobbingShadow": {
        "id": "bobbingShadow",
        "name": "bobbing-shadow.png",
        "src": "assets/sprite-sheets/surfaces/bobbing-shadow.png",
        "width": 8,
        "height": 32,
        "sourceName": "bobbing-shadow.png",
        "sourcePath": "assets/sprite-sheets/surfaces/bobbing-shadow.png",
        "byteSize": 407,
        "mimeType": "image/png"
    },
    "crackedFloorSlight": {
        "id": "crackedFloorSlight",
        "name": "slight.png",
        "src": "assets/sprite-sheets/surfaces/cracked-floor/slight.png",
        "width": 16,
        "height": 16,
        "sourceName": "slight.png",
        "sourcePath": "assets/sprite-sheets/surfaces/cracked-floor/slight.png",
        "byteSize": 252,
        "mimeType": "image/png"
    },
    "crackedFloorModerate": {
        "id": "crackedFloorModerate",
        "name": "moderate.png",
        "src": "assets/sprite-sheets/surfaces/cracked-floor/moderate.png",
        "width": 16,
        "height": 16,
        "sourceName": "moderate.png",
        "sourcePath": "assets/sprite-sheets/surfaces/cracked-floor/moderate.png",
        "byteSize": 277,
        "mimeType": "image/png"
    },
    "crackedFloorSevere": {
        "id": "crackedFloorSevere",
        "name": "severe.png",
        "src": "assets/sprite-sheets/surfaces/cracked-floor/severe.png",
        "width": 16,
        "height": 16,
        "sourceName": "severe.png",
        "sourcePath": "assets/sprite-sheets/surfaces/cracked-floor/severe.png",
        "byteSize": 304,
        "mimeType": "image/png"
    },
    "crater": {
        "id": "crater",
        "name": "crater.png",
        "src": "assets/sprite-sheets/surfaces/crater.png",
        "width": 20,
        "height": 20,
        "sourceName": "crater.png",
        "sourcePath": "assets/sprite-sheets/surfaces/crater.png",
        "byteSize": 1122,
        "mimeType": "image/png"
    },
    "erok": {
        "id": "erok",
        "name": "erok.png",
        "src": "assets/sprite-sheets/erok.png",
        "width": 30,
        "height": 30,
        "sourceName": "erok.png",
        "sourcePath": "assets/sprite-sheets/erok.png",
        "byteSize": 425,
        "mimeType": "image/png"
    },
    "exitArrow-1": {
        "id": "exitArrow-1",
        "name": "near.png",
        "src": "assets/sprite-sheets/billboards/exit-arrow/near.png",
        "width": 42,
        "height": 336,
        "sourceName": "near.png",
        "sourcePath": "assets/sprite-sheets/billboards/exit-arrow/near.png",
        "byteSize": 1929,
        "mimeType": "image/png"
    },
    "exitArrow-2": {
        "id": "exitArrow-2",
        "name": "far.png",
        "src": "assets/sprite-sheets/billboards/exit-arrow/far.png",
        "width": 21,
        "height": 168,
        "sourceName": "far.png",
        "sourcePath": "assets/sprite-sheets/billboards/exit-arrow/far.png",
        "byteSize": 701,
        "mimeType": "image/png"
    },
    "gambler": {
        "id": "gambler",
        "name": "gambler.png",
        "src": "assets/sprite-sheets/gambler.png",
        "width": 178,
        "height": 178,
        "sourceName": "gambler.png",
        "sourcePath": "assets/sprite-sheets/gambler.png",
        "byteSize": 944,
        "mimeType": "image/png"
    },
    "gravestone-1": {
        "id": "gravestone-1",
        "name": "near.png",
        "src": "assets/sprite-sheets/billboards/gravestone/near.png",
        "width": 154,
        "height": 154,
        "sourceName": "near.png",
        "sourcePath": "assets/sprite-sheets/billboards/gravestone/near.png",
        "byteSize": 423,
        "mimeType": "image/png"
    },
    "gravestone-2": {
        "id": "gravestone-2",
        "name": "far.png",
        "src": "assets/sprite-sheets/billboards/gravestone/far.png",
        "width": 77,
        "height": 77,
        "sourceName": "far.png",
        "sourcePath": "assets/sprite-sheets/billboards/gravestone/far.png",
        "byteSize": 449,
        "mimeType": "image/png"
    },
    "healingTile": {
        "id": "healingTile",
        "name": "healing-tile.png",
        "src": "assets/sprite-sheets/surfaces/healing-tile.png",
        "width": 8,
        "height": 256,
        "sourceName": "healing-tile.png",
        "sourcePath": "assets/sprite-sheets/surfaces/healing-tile.png",
        "byteSize": 263,
        "mimeType": "image/png"
    },
    "merchant": {
        "id": "merchant",
        "name": "merchant.png",
        "src": "assets/sprite-sheets/merchant.png",
        "width": 260,
        "height": 260,
        "sourceName": "merchant.png",
        "sourcePath": "assets/sprite-sheets/merchant.png",
        "byteSize": 1911,
        "mimeType": "image/png"
    },
    "roamingEnemy-1": {
        "id": "roamingEnemy-1",
        "name": "near.png",
        "src": "assets/sprite-sheets/directionals/roaming-enemy/near.png",
        "width": 320,
        "height": 80,
        "sourceName": "near.png",
        "sourcePath": "assets/sprite-sheets/directionals/roaming-enemy/near.png",
        "byteSize": 2794,
        "mimeType": "image/png"
    },
    "roamingEnemy-2": {
        "id": "roamingEnemy-2",
        "name": "mid.png",
        "src": "assets/sprite-sheets/directionals/roaming-enemy/mid.png",
        "width": 160,
        "height": 40,
        "sourceName": "mid.png",
        "sourcePath": "assets/sprite-sheets/directionals/roaming-enemy/mid.png",
        "byteSize": 872,
        "mimeType": "image/png"
    },
    "roamingEnemy-3": {
        "id": "roamingEnemy-3",
        "name": "far.png",
        "src": "assets/sprite-sheets/directionals/roaming-enemy/far.png",
        "width": 80,
        "height": 20,
        "sourceName": "far.png",
        "sourcePath": "assets/sprite-sheets/directionals/roaming-enemy/far.png",
        "byteSize": 449,
        "mimeType": "image/png"
    },
    "roamingEnemyStunned-1": {
        "id": "roamingEnemyStunned-1",
        "name": "near.png",
        "src": "assets/sprite-sheets/directionals/roaming-enemy-stunned/near.png",
        "width": 320,
        "height": 640,
        "sourceName": "near.png",
        "sourcePath": "assets/sprite-sheets/directionals/roaming-enemy-stunned/near.png",
        "byteSize": 22814,
        "mimeType": "image/png"
    },
    "roamingEnemyStunned-2": {
        "id": "roamingEnemyStunned-2",
        "name": "mid.png",
        "src": "assets/sprite-sheets/directionals/roaming-enemy-stunned/mid.png",
        "width": 160,
        "height": 320,
        "sourceName": "mid.png",
        "sourcePath": "assets/sprite-sheets/directionals/roaming-enemy-stunned/mid.png",
        "byteSize": 6215,
        "mimeType": "image/png"
    },
    "roamingEnemyStunned-3": {
        "id": "roamingEnemyStunned-3",
        "name": "far.png",
        "src": "assets/sprite-sheets/directionals/roaming-enemy-stunned/far.png",
        "width": 80,
        "height": 160,
        "sourceName": "far.png",
        "sourcePath": "assets/sprite-sheets/directionals/roaming-enemy-stunned/far.png",
        "byteSize": 2254,
        "mimeType": "image/png"
    },
    "sigil": {
        "id": "sigil",
        "name": "sigil.png",
        "src": "assets/sprite-sheets/surfaces/sigil.png",
        "width": 20,
        "height": 80,
        "sourceName": "sigil.png",
        "sourcePath": "assets/sprite-sheets/surfaces/sigil.png",
        "byteSize": 2251,
        "mimeType": "image/png"
    },
    "skeleton": {
        "id": "skeleton",
        "name": "skeleton.png",
        "src": "assets/sprite-sheets/billboards/skeleton.png",
        "width": 38,
        "height": 38,
        "sourceName": "skeleton.png",
        "sourcePath": "assets/sprite-sheets/billboards/skeleton.png",
        "byteSize": 285,
        "mimeType": "image/png"
    },
    "tardspireBanner": {
        "id": "tardspireBanner",
        "name": "tardspire-banner.png",
        "src": "assets/sprite-sheets/tardspire-banner.png",
        "width": 266,
        "height": 266,
        "sourceName": "tardspire-banner.png",
        "sourcePath": "assets/sprite-sheets/tardspire-banner.png",
        "byteSize": 1670,
        "mimeType": "image/png"
    },
    "treasureChest-1": {
        "id": "treasureChest-1",
        "name": "near.png",
        "src": "assets/sprite-sheets/billboards/treasure-chest/near.png",
        "width": 42,
        "height": 336,
        "sourceName": "near.png",
        "sourcePath": "assets/sprite-sheets/billboards/treasure-chest/near.png",
        "byteSize": 754,
        "mimeType": "image/png"
    },
    "treasureChest-2": {
        "id": "treasureChest-2",
        "name": "far.png",
        "src": "assets/sprite-sheets/billboards/treasure-chest/far.png",
        "width": 21,
        "height": 168,
        "sourceName": "far.png",
        "sourcePath": "assets/sprite-sheets/billboards/treasure-chest/far.png",
        "byteSize": 407,
        "mimeType": "image/png"
    },
    "vampireBat-1": {
        "id": "vampireBat-1",
        "name": "near.png",
        "src": "assets/sprite-sheets/billboards/vampire-bat/near.png",
        "width": 18,
        "height": 432,
        "sourceName": "near.png",
        "sourcePath": "assets/sprite-sheets/billboards/vampire-bat/near.png",
        "byteSize": 2292,
        "mimeType": "image/png"
    },
    "vampireBat-2": {
        "id": "vampireBat-2",
        "name": "mid.png",
        "src": "assets/sprite-sheets/billboards/vampire-bat/mid.png",
        "width": 9,
        "height": 216,
        "sourceName": "mid.png",
        "sourcePath": "assets/sprite-sheets/billboards/vampire-bat/mid.png",
        "byteSize": 932,
        "mimeType": "image/png"
    },
    "vampireBat-3": {
        "id": "vampireBat-3",
        "name": "far.png",
        "src": "assets/sprite-sheets/billboards/vampire-bat/far.png",
        "width": 5,
        "height": 120,
        "sourceName": "far.png",
        "sourcePath": "assets/sprite-sheets/billboards/vampire-bat/far.png",
        "byteSize": 593,
        "mimeType": "image/png"
    },
    "badassFlamingSkeleton": {
        "id": "badassFlamingSkeleton",
        "name": "badassFlamingSkeleton.png",
        "src": "assets/sprite-sheets/billboards/enemies/badassFlamingSkeleton.png",
        "width": 612,
        "height": 1224,
        "sourceName": "badassFlamingSkeleton.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/badassFlamingSkeleton.png",
        "byteSize": 21669,
        "mimeType": "image/png"
    },
    "fridgeOfForgottenLeftovers": {
        "id": "fridgeOfForgottenLeftovers",
        "name": "fridgeOfForgottenLeftovers.png",
        "src": "assets/sprite-sheets/billboards/enemies/fridgeOfForgottenLeftovers.png",
        "width": 612,
        "height": 1224,
        "sourceName": "fridgeOfForgottenLeftovers.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/fridgeOfForgottenLeftovers.png",
        "byteSize": 6976,
        "mimeType": "image/png"
    },
    "gayCocksuckingVampire": {
        "id": "gayCocksuckingVampire",
        "name": "vampire.png",
        "src": "assets/sprite-sheets/billboards/enemies/vampire.png",
        "width": 612,
        "height": 1224,
        "sourceName": "vampire.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/vampire.png",
        "byteSize": 15876,
        "mimeType": "image/png"
    },
    "keeperOfTheToiletBowl": {
        "id": "keeperOfTheToiletBowl",
        "name": "keeperOfTheToiletBowl.png",
        "src": "assets/sprite-sheets/billboards/enemies/keeperOfTheToiletBowl.png",
        "width": 612,
        "height": 1224,
        "sourceName": "keeperOfTheToiletBowl.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/keeperOfTheToiletBowl.png",
        "byteSize": 7500,
        "mimeType": "image/png"
    },
    "krampusElf": {
        "id": "krampusElf",
        "name": "krampusElf.png",
        "src": "assets/sprite-sheets/billboards/enemies/krampusElf.png",
        "width": 612,
        "height": 1224,
        "sourceName": "krampusElf.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/krampusElf.png",
        "byteSize": 11377,
        "mimeType": "image/png"
    },
    "lughead": {
        "id": "lughead",
        "name": "lughead.png",
        "src": "assets/sprite-sheets/billboards/enemies/lughead.png",
        "width": 612,
        "height": 1224,
        "sourceName": "lughead.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/lughead.png",
        "byteSize": 7419,
        "mimeType": "image/png"
    },
    "mimic": {
        "id": "mimic",
        "name": "mimic.png",
        "src": "assets/sprite-sheets/billboards/enemies/mimic.png",
        "width": 612,
        "height": 1224,
        "sourceName": "mimic.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/mimic.png",
        "byteSize": 7742,
        "mimeType": "image/png"
    },
    "mysteriousScooter": {
        "id": "mysteriousScooter",
        "name": "mysteriousScooter.png",
        "src": "assets/sprite-sheets/billboards/enemies/mysteriousScooter.png",
        "width": 612,
        "height": 1224,
        "sourceName": "mysteriousScooter.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/mysteriousScooter.png",
        "byteSize": 12070,
        "mimeType": "image/png"
    },
    "pissedOffPoultry": {
        "id": "pissedOffPoultry",
        "name": "pissedOffPoultry.png",
        "src": "assets/sprite-sheets/billboards/enemies/pissedOffPoultry.png",
        "width": 612,
        "height": 1224,
        "sourceName": "pissedOffPoultry.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/pissedOffPoultry.png",
        "byteSize": 8669,
        "mimeType": "image/png"
    },
    "snailSentinel": {
        "id": "snailSentinel",
        "name": "snailSentinel.png",
        "src": "assets/sprite-sheets/billboards/enemies/snailSentinel.png",
        "width": 612,
        "height": 1224,
        "sourceName": "snailSentinel.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/snailSentinel.png",
        "byteSize": 7810,
        "mimeType": "image/png"
    },
    "stupidDog": {
        "id": "stupidDog",
        "name": "stupidDog.png",
        "src": "assets/sprite-sheets/billboards/enemies/stupidDog.png",
        "width": 612,
        "height": 1224,
        "sourceName": "stupidDog.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/stupidDog.png",
        "byteSize": 5805,
        "mimeType": "image/png"
    },
    "torches": {
        "id": "torches",
        "name": "torches.png",
        "src": "assets/sprite-sheets/surfaces/torches.png",
        "width": 256,
        "height": 1280,
        "sourceName": "torches.png",
        "sourcePath": "assets/sprite-sheets/surfaces/torches.png",
        "byteSize": 20738,
        "mimeType": "image/png"
    },
    "wangRat": {
        "id": "wangRat",
        "name": "wangRat.png",
        "src": "assets/sprite-sheets/billboards/enemies/wangRat.png",
        "width": 630,
        "height": 1242,
        "sourceName": "wangRat.png",
        "sourcePath": "assets/sprite-sheets/billboards/enemies/wangRat.png",
        "byteSize": 7399,
        "mimeType": "image/png"
    }
};

const TARDQUEST_SPRITES = {
    "bloodyCrater": {
        "type": "surface",
        "plane": "floor",
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "bloodyCrater",
                "frameWidth": 8,
                "frameHeight": 8
            }
        ],
        "id": "bloodyCrater",
        "name": "bloodyCrater",
        "directional": false,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "burialPlot": {
        "type": "surface",
        "plane": "floor",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "burialPlot",
                "frameWidth": 16,
                "frameHeight": 16
            }
        ],
        "id": "burialPlot",
        "name": "burialPlot",
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "bouldingBall": {
        "type": "billboard",
        "directional": true,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 8,
                "frameDurationMs": 500,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "bouldingBall",
                "frameWidth": 34,
                "frameHeight": 34
            }
        ],
        "id": "bouldingBall",
        "name": "bouldingBall",
        "defaultAnimation": "idle"
    },
    "circularShadow": {
        "type": "surface",
        "plane": "floor",
        "worldWidth": 1,
        "worldHeight": 1,
        "lods": [
            {
                "sheetId": "circularShadow",
                "frameWidth": 8,
                "frameHeight": 8
            }
        ],
        "id": "circularShadow",
        "name": "circularShadow",
        "directional": false,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "bobbingShadow": {
        "type": "surface",
        "plane": "floor",
        "worldWidth": 1,
        "worldHeight": 1,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 4,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "bobbingShadow",
                "frameWidth": 8,
                "frameHeight": 8
            }
        ],
        "id": "bobbingShadow",
        "name": "bobbingShadow",
        "directional": false,
        "depthOffset": 0,
        "defaultAnimation": "idle"
    },
    "crackedFloorSlight": {
        "type": "surface",
        "plane": "floor",
        "worldWidth": 1,
        "worldHeight": 1,
        "lods": [
            {
                "sheetId": "crackedFloorSlight",
                "frameWidth": 16,
                "frameHeight": 16
            }
        ],
        "id": "crackedFloorSlight",
        "name": "crackedFloorSlight",
        "directional": false,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "crackedFloorModerate": {
        "type": "surface",
        "plane": "floor",
        "worldWidth": 1,
        "worldHeight": 1,
        "lods": [
            {
                "sheetId": "crackedFloorModerate",
                "frameWidth": 16,
                "frameHeight": 16
            }
        ],
        "id": "crackedFloorModerate",
        "name": "crackedFloorModerate",
        "directional": false,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "crackedFloorSevere": {
        "type": "surface",
        "plane": "floor",
        "worldWidth": 1,
        "worldHeight": 1,
        "lods": [
            {
                "sheetId": "crackedFloorSevere",
                "frameWidth": 16,
                "frameHeight": 16
            }
        ],
        "id": "crackedFloorSevere",
        "name": "crackedFloorSevere",
        "directional": false,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "crater": {
        "type": "surface",
        "plane": "floor",
        "worldWidth": 1,
        "worldHeight": 1,
        "lods": [
            {
                "sheetId": "crater",
                "frameWidth": 20,
                "frameHeight": 20
            }
        ],
        "id": "crater",
        "name": "crater",
        "directional": false,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "erok": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "erok",
                "frameWidth": 30,
                "frameHeight": 30
            }
        ],
        "id": "erok",
        "name": "erok",
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "exitArrow": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "exitArrow-1",
                "frameWidth": 42,
                "frameHeight": 42
            },
            {
                "sheetId": "exitArrow-2",
                "frameWidth": 21,
                "frameHeight": 21
            }
        ],
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 8,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "id": "exitArrow",
        "name": "exitArrow",
        "defaultAnimation": "idle"
    },
    "gambler": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "gambler",
                "frameWidth": 178,
                "frameHeight": 178
            }
        ],
        "id": "gambler",
        "name": "gambler",
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "gravestone": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": -0.4,
        "lods": [
            {
                "sheetId": "gravestone-1",
                "frameWidth": 154,
                "frameHeight": 154
            },
            {
                "sheetId": "gravestone-2",
                "frameWidth": 77,
                "frameHeight": 77
            }
        ],
        "id": "gravestone",
        "name": "gravestone",
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "healingTile": {
        "type": "surface",
        "plane": "floor",
        "worldWidth": 1,
        "worldHeight": 1,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 32,
                "frameDurationMs": 125,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "healingTile",
                "frameWidth": 8,
                "frameHeight": 8
            }
        ],
        "id": "healingTile",
        "name": "healingTile",
        "directional": false,
        "depthOffset": 0,
        "defaultAnimation": "idle"
    },
    "merchant": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "merchant",
                "frameWidth": 260,
                "frameHeight": 260
            }
        ],
        "id": "merchant",
        "name": "merchant",
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "roamingEnemy": {
        "type": "billboard",
        "directional": true,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "roamingEnemy-1",
                "frameWidth": 40,
                "frameHeight": 40
            },
            {
                "sheetId": "roamingEnemy-2",
                "frameWidth": 20,
                "frameHeight": 20
            },
            {
                "sheetId": "roamingEnemy-3",
                "frameWidth": 10,
                "frameHeight": 10
            }
        ],
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 2,
                "frameDurationMs": 1000,
                "loop": true
            }
        },
        "id": "roamingEnemy",
        "name": "roamingEnemy",
        "defaultAnimation": "idle"
    },
    "roamingEnemyStunned": {
        "type": "billboard",
        "directional": true,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "roamingEnemyStunned-1",
                "frameWidth": 40,
                "frameHeight": 40
            },
            {
                "sheetId": "roamingEnemyStunned-2",
                "frameWidth": 20,
                "frameHeight": 20
            },
            {
                "sheetId": "roamingEnemyStunned-3",
                "frameWidth": 10,
                "frameHeight": 10
            }
        ],
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 16,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "id": "roamingEnemyStunned",
        "name": "roamingEnemyStunned",
        "defaultAnimation": "idle"
    },
    "sigil": {
        "type": "surface",
        "plane": "floor",
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 4,
                "frameDurationMs": 250,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "sigil",
                "frameWidth": 20,
                "frameHeight": 20
            }
        ],
        "id": "sigil",
        "name": "sigil",
        "directional": false,
        "defaultAnimation": "idle"
    },
    "skeleton": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "skeleton",
                "frameWidth": 38,
                "frameHeight": 38
            }
        ],
        "id": "skeleton",
        "name": "skeleton",
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "tardspireBanner": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "tardspireBanner",
                "frameWidth": 266,
                "frameHeight": 266
            }
        ],
        "id": "tardspireBanner",
        "name": "tardspireBanner",
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "defaultAnimation": "idle"
    },
    "treasureChest": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "treasureChest-1",
                "frameWidth": 42,
                "frameHeight": 42
            },
            {
                "sheetId": "treasureChest-2",
                "frameWidth": 21,
                "frameHeight": 21
            }
        ],
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 8,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "id": "treasureChest",
        "name": "treasureChest",
        "defaultAnimation": "idle"
    },
    "vampireBat": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "lods": [
            {
                "sheetId": "vampireBat-1",
                "frameWidth": 18,
                "frameHeight": 18
            },
            {
                "sheetId": "vampireBat-2",
                "frameWidth": 9,
                "frameHeight": 9
            },
            {
                "sheetId": "vampireBat-3",
                "frameWidth": 5,
                "frameHeight": 5
            }
        ],
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 24,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "id": "vampireBat",
        "name": "vampireBat",
        "defaultAnimation": "idle"
    },
    "badassFlamingSkeleton": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "badassFlamingSkeleton",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "badassFlamingSkeleton",
        "name": "badassFlamingSkeleton",
        "defaultAnimation": "idle"
    },
    "fridgeOfForgottenLeftovers": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "fridgeOfForgottenLeftovers",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "fridgeOfForgottenLeftovers",
        "name": "fridgeOfForgottenLeftovers",
        "defaultAnimation": "idle"
    },
    "gayCocksuckingVampire": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "gayCocksuckingVampire",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "gayCocksuckingVampire",
        "name": "gayCocksuckingVampire",
        "defaultAnimation": "idle"
    },
    "keeperOfTheToiletBowl": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "keeperOfTheToiletBowl",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "keeperOfTheToiletBowl",
        "name": "keeperOfTheToiletBowl",
        "defaultAnimation": "idle"
    },
    "krampusElf": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "krampusElf",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "krampusElf",
        "name": "krampusElf",
        "defaultAnimation": "idle"
    },
    "lughead": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "lughead",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "lughead",
        "name": "lughead",
        "defaultAnimation": "idle"
    },
    "mimic": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "mimic",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "mimic",
        "name": "mimic",
        "defaultAnimation": "idle"
    },
    "mysteriousScooter": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "mysteriousScooter",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "mysteriousScooter",
        "name": "mysteriousScooter",
        "defaultAnimation": "idle"
    },
    "pissedOffPoultry": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "pissedOffPoultry",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "pissedOffPoultry",
        "name": "pissedOffPoultry",
        "defaultAnimation": "idle"
    },
    "snailSentinel": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "snailSentinel",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "snailSentinel",
        "name": "snailSentinel",
        "defaultAnimation": "idle"
    },
    "stupidDog": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "stupidDog",
                "frameWidth": 612,
                "frameHeight": 612
            }
        ],
        "id": "stupidDog",
        "name": "stupidDog",
        "defaultAnimation": "idle"
    },
    "torches": {
        "type": "surface",
        "plane": "wall",
        "worldWidth": 1,
        "worldHeight": 1,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 5,
                "frameDurationMs": 200,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "torches",
                "frameWidth": 256,
                "frameHeight": 256
            }
        ],
        "id": "torches",
        "name": "torches",
        "directional": false,
        "depthOffset": 0,
        "defaultAnimation": "idle"
    },
    "wangRat": {
        "type": "billboard",
        "directional": false,
        "worldWidth": 1,
        "worldHeight": 1,
        "depthOffset": 0,
        "animations": {
            "idle": {
                "firstFrame": 0,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            },
            "hurt": {
                "firstFrame": 1,
                "frameCount": 1,
                "frameDurationMs": 100,
                "loop": true
            }
        },
        "lods": [
            {
                "sheetId": "wangRat",
                "frameWidth": 630,
                "frameHeight": 630
            }
        ],
        "id": "wangRat",
        "name": "wangRat",
        "defaultAnimation": "idle"
    }
};
