"use strict";

/** Editable backgrounds installed only when a new World is created. */
const StarterBackgroundPresets = Object.freeze({
    "darkness": {
        "id": "darkness",
        "name": "Darkness",
        "type": "radial",
        "projection": "fixed",
        "color": "#24243c",
        "angle": 0,
        "centerX": 0.5,
        "centerY": 0.5,
        "radius": 0.5,
        "stops": [
            {
                "position": 0,
                "color": "#000000"
            },
            {
                "position": 1,
                "color": "#010311"
            }
        ],
        "frameCount": 1,
        "frameDelayMs": 100,
        "quantize": true
    },
    "sea-blue": {
        "id": "sea-blue",
        "name": "Sea Blue",
        "type": "radial",
        "projection": "fixed",
        "color": "#24243c",
        "angle": 0,
        "centerX": 0.5,
        "centerY": 0.8,
        "radius": 0.65,
        "stops": [
            {
                "position": 0,
                "color": "#00020e"
            },
            {
                "position": 0.13,
                "color": "#030a34"
            },
            {
                "position": 0.27,
                "color": "#00114d"
            },
            {
                "position": 0.46,
                "color": "#00122e"
            },
            {
                "position": 0.62,
                "color": "#003867"
            },
            {
                "position": 0.83,
                "color": "#0a4968"
            },
            {
                "position": 1,
                "color": "#00333b"
            }
        ],
        "frameCount": 1,
        "frameDelayMs": 100,
        "quantize": true
    },
    "sunrise": {
        "id": "sunrise",
        "name": "Sunrise",
        "type": "linear",
        "projection": "fixed",
        "color": "#24243c",
        "angle": 0,
        "centerX": 0.5,
        "centerY": 1,
        "radius": 0.6,
        "stops": [
            {
                "position": 1,
                "color": "#e5f6fe"
            },
            {
                "position": 0.67,
                "color": "#fae204"
            },
            {
                "position": 0.5,
                "color": "#ff7800"
            },
            {
                "position": 0.32,
                "color": "#c061cb"
            },
            {
                "position": 0.16,
                "color": "#52b5ca"
            },
            {
                "position": 0,
                "color": "#52b5fa"
            }
        ],
        "frameCount": 1,
        "frameDelayMs": 100,
        "quantize": true
    },
    "sunset": {
        "id": "sunset",
        "name": "Sunset",
        "type": "linear",
        "projection": "fixed",
        "color": "#24243c",
        "angle": 0,
        "centerX": 0.5,
        "centerY": 0.5,
        "radius": 0.75,
        "stops": [
            {
                "position": 0,
                "color": "#333f65"
            },
            {
                "position": 0.2,
                "color": "#3d65a0"
            },
            {
                "position": 0.45,
                "color": "#a95a93"
            },
            {
                "position": 0.55,
                "color": "#ba545f"
            },
            {
                "position": 0.8,
                "color": "#f4a63a"
            },
            {
                "position": 1,
                "color": "#f1d05c"
            }
        ],
        "frameCount": 1,
        "frameDelayMs": 100,
        "quantize": true
    }
});

Object.assign(Editor, {
    addStarterBackgrounds() {
        for (const definition of Object.values(StarterBackgroundPresets)) {
            if (this.world.getBackgroundDefinition(definition.id)) {
                continue;
            }
            this.world.setBackgroundDefinition(structuredClone(definition));
        }
        for (const gameMap of this.world.maps) {
            if (gameMap.backgroundId === GameMap.defaultBackgroundId) {
                gameMap.backgroundId = "darkness";
            }
        }
    },
});
