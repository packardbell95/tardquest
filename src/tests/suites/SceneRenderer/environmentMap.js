"use strict";

function SceneRenderer_environmentMap() {
    const editorMap = new GameMap(5, 5);
    editorMap.updateCell(2, 3, {
        ambientLight: { r: 0.25, g: 0.5, b: 0.75 },
        fogDensity: 0.625,
        fogColor: { r: 0.8, g: 0.4, b: 0.2 },
    });

    const gameMap = GameMap.fromData(editorMap.toData());
    SceneRenderer.createEnvironmentMap(gameMap);

    const environmentIndex = 2 + 3 * gameMap.width;
    const environmentMap = SceneRenderer.environmentMap;

    test("Copies authored lighting into the render environment", () => {
        Assert.approximately(
            0.25,
            environmentMap.lightR[environmentIndex],
            1e-6
        );
        Assert.approximately(
            0.5,
            environmentMap.lightG[environmentIndex],
            1e-6
        );
        Assert.approximately(
            0.75,
            environmentMap.lightB[environmentIndex],
            1e-6
        );
    });

    test("Copies authored fog into the render environment", () => {
        Assert.approximately(
            0.625,
            environmentMap.fogDensity[environmentIndex],
            1e-6
        );
        Assert.approximately(
            0.8,
            environmentMap.fogR[environmentIndex],
            1e-6
        );
        Assert.approximately(
            0.4,
            environmentMap.fogG[environmentIndex],
            1e-6
        );
        Assert.approximately(
            0.2,
            environmentMap.fogB[environmentIndex],
            1e-6
        );
    });

    SceneRenderer.currentSightDistance = 2;
    SceneRenderer.currentSightSensitivity = 1;
    const staticLightVisibility = SceneRenderer.getStaticLightVisibilityAt(
        2.5,
        3.5,
        3
    );

    test("Authored lighting contributes to render visibility", () => {
        Assert.greaterThan(0, staticLightVisibility);
    });

    const fullLightVisibility = SceneRenderer.getStaticLightVisibilityAt(
        1.5,
        1.5,
        1.5
    );
    test("Full lighting removes the unassisted sight shadow", () => {
        Assert.equals(1, fullLightVisibility);
    });

    test("Authored lighting extends the render visibility horizon", () => {
        Assert.equals(
            SceneRenderer.defaultLightVisibilityDistance,
            SceneRenderer.getEnvironmentVisibilityDistance(
                SceneRenderer.currentSightDistance
            )
        );
    });
}
