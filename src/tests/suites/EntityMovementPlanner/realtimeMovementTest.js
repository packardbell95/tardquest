"use strict";

// Browser harness coverage for the neutral executor. Authored BAStard wall,
// same-species and ordinary/player contact cases live in runtimeRealtimeTests.cjs.
function EntityMovementPlanner_realtimeMovementTest() {
    const gameMap = new GameMap(9, 7);
    const entity = MapEntityBuilder("scriptedCourier");
    RuntimeEntityRealtimeAdapter.attach(entity, {intervalMs: 250});
    entity.prepareScriptMovement = () => entity.setTarget(7, 3, "script");
    entity.movesPerTurn = 1;
    gameMap.addEntity(entity, 2, 3, 1);
    const movements = [];
    for (let i = 0; i < 3; ++i) {
        gameMap.moveRealtimeEntities([entity]);
        movements.push({x: entity.x, y: entity.y});
    }
    test("Realtime Movement Test", () => {
        Assert.deepEquals([{x: 3, y: 3}, {x: 4, y: 3}, {x: 5, y: 3}], movements);
    });
}
