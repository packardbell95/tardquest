// Tests GameMap.seeFrom()

// Tests the field of vision without any walls in the way
function GameMap_fieldOfVisionUnobstructed()
{
    const testMap = new GameMap(50, 40);
    testMap.fill(0, 0, 40, 40, "wall");
    testMap.fill(1, 1, 39, 39, "floor");
    testMap.addEntity({ id: "foo", isActive: true }, 20, 21);
    testMap.addEntity({ id: "bar", isActive: true }, 28, 20);
    testMap.addEntity({ id: "baz", isActive: true }, 30, 18);

    // North
    const northData = {
        x: 22,
        y: 24,
        direction: 0,
        visionDistance: 3,
    };
    const lookingNorth = testMap.seeFrom(
        northData.x,
        northData.y,
        northData.direction,
        northData.visionDistance
    ).map(e => [e.x, e.y]);
    const expectedNorth = [
        [21, 23], [20, 22], [21, 22], [20, 21], [22, 23], [21, 21], [22, 22],
        [22, 21], [23, 21], [23, 22], [23, 23], [24, 21], [24, 22],
    ];

    test(
        "Looking north, unobstructed",
        () => {
            Assert.deepEquals(expectedNorth.sort(), lookingNorth.sort());
        },
        renderGameMapContext(testMap, lookingNorth, "fov", northData)
    );

    const northEntities = testMap.seeEntitiesFrom(
        northData.x,
        northData.y,
        northData.direction,
        northData.visionDistance
    );
    const expectedEntitiesNorth = [{ id: "foo", x: 20, y: 21 }];
    test(
        "Finding entities north, unobstructed",
        () => {
            Assert.deepEquals(
                expectedEntitiesNorth.sort(),
                northEntities.sort()
            );
        },
    );

    // East
    const eastData = {
        x: 27,
        y: 31,
        direction: 1,
        visionDistance: 4,
    };
    const lookingEast = testMap.seeFrom(
        eastData.x,
        eastData.y,
        eastData.direction,
        eastData.visionDistance
    ).map(e => [e.x, e.y]);
    const expectedEast = [
        [28, 30], [29, 29], [30, 28], [29, 30], [30, 29], [28, 31], [30, 30],
        [31, 29], [31, 30], [29, 31], [30, 31], [31, 31], [31, 32], [30, 32],
        [29, 32], [31, 33], [30, 33], [28, 32], [29, 33], [30, 34],
    ];

    test(
        "Looking east, unobstructed",
        () => {
            Assert.deepEquals(expectedEast.sort(), lookingEast.sort());
        },
        renderGameMapContext(testMap, lookingEast, "fov", eastData)
    );

    const eastEntities = testMap.seeEntitiesFrom(
        eastData.x,
        eastData.y,
        eastData.direction,
        eastData.visionDistance
    );
    const expectedEntitiesEast = [];
    test(
        "Finding entities east, unobstructed",
        () => {
            Assert.deepEquals(
                expectedEntitiesEast.sort(),
                eastEntities.sort()
            );
        },
    );

    // South
    const southData = {
        x: 16,
        y: 4,
        direction: 2,
        visionDistance: 6,
    };
    const lookingSouth = testMap.seeFrom(
        southData.x,
        southData.y,
        southData.direction,
        southData.visionDistance
    ).map(e => [e.x, e.y]);
    const expectedSouth = [
        [17,  5], [18,  6], [19,  7], [20,  8], [19,  8], [17,  6], [20,  9],
        [18,  7], [19,  9], [16,  5], [17,  7], [18,  8], [18,  9], [18, 10],
        [17,  8], [17,  9], [16,  6], [17, 10], [16,  7], [16,  8], [16,  9],
        [16, 10], [15, 10], [15,  9], [15,  8], [15,  7], [15,  6], [14, 10],
        [14,  9], [14,  8], [13,  9], [14,  7], [15,  5], [13,  8], [14,  6],
        [12,  9], [13,  7], [12,  8],
    ];

    test(
        "Looking south, unobstructed",
        () => {
            Assert.deepEquals(expectedSouth.sort(), lookingSouth.sort());
        },
        renderGameMapContext(testMap, lookingSouth, "fov", southData)
    );

    const southEntities = testMap.seeEntitiesFrom(
        southData.x,
        southData.y,
        southData.direction,
        southData.visionDistance
    );
    const expectedEntitiesSouth = [];
    test(
        "Finding entities south, unobstructed",
        () => {
            Assert.deepEquals(
                expectedEntitiesSouth.sort(),
                southEntities.sort()
            );
        },
    );

    // West
    const westData = {
        x: 37,
        y: 25,
        direction: 3,
        visionDistance: 10,
    };
    const lookingWest = testMap.seeFrom(
        westData.x,
        westData.y,
        westData.direction,
        westData.visionDistance
    ).map(e => [e.x, e.y]);
    const expectedWest = [
        [36, 26], [35, 27], [34, 28], [33, 29], [32, 30], [31, 31], [30, 32],
        [33, 28], [31, 30], [30, 31], [35, 26], [32, 29], [29, 32], [29, 31],
        [34, 27], [31, 29], [30, 30], [32, 28], [30, 29], [29, 30], [28, 30],
        [36, 25], [34, 26], [33, 27], [31, 28], [29, 29], [32, 27], [30, 28],
        [28, 29], [31, 27], [33, 26], [29, 28], [30, 27], [28, 28], [32, 26],
        [29, 27], [27, 28], [28, 27], [35, 25], [31, 26], [27, 27], [30, 26],
        [34, 25], [29, 26], [28, 26], [33, 25], [27, 26], [32, 25], [31, 25],
        [30, 25], [29, 25], [28, 25], [27, 25], [27, 24], [31, 24], [30, 24],
        [29, 24], [28, 24], [32, 24], [33, 24], [27, 23], [34, 24], [29, 23],
        [28, 23], [30, 23], [35, 24], [31, 23], [27, 22], [28, 22], [32, 23],
        [29, 22], [30, 22], [28, 21], [33, 23], [31, 22], [29, 21], [32, 22],
        [30, 21], [28, 20], [34, 23], [36, 24], [33, 22], [31, 21], [29, 20],
        [35, 23], [30, 20], [29, 19], [32, 21], [31, 20], [34, 22], [30, 19],
        [32, 20], [29, 18], [33, 21], [30, 18], [31, 19]
    ];

    test(
        "Looking west, unobstructed",
        () => {
            Assert.deepEquals(expectedWest.sort(), lookingWest.sort());
        },
        renderGameMapContext(testMap, lookingWest, "fov", westData)
    );

    const westEntities = testMap.seeEntitiesFrom(
        westData.x,
        westData.y,
        westData.direction,
        westData.visionDistance
    );
    const expectedEntitiesWest = [
        { id: "bar", x: 28, y: 20 },
        { id: "baz", x: 30, y: 18 },
    ];
    test(
        "Finding entities west, unobstructed",
        () => {
            Assert.deepEquals(
                expectedEntitiesWest.sort(),
                westEntities.sort()
            );
        },
    );
}

// Tests the field of vision when obstructed by walls
function GameMap_fieldOfVisionObstructed()
{
    const testMap = new GameMap(50, 40);
    testMap.fill(0, 0, testMap.width - 1, testMap.height - 1, "wall");
    testMap.fill(1, 1, testMap.width - 1, testMap.height - 1, "floor");
    testMap.circle(12, 17, 9);
    testMap.circle(20, 25, 6);

    // North
    const northData = {
        x: 22,
        y: 21,
        direction: 0,
        visionDistance: 30,
    };
    const lookingNorth = testMap.seeFrom(
        northData.x,
        northData.y,
        northData.direction,
        northData.visionDistance
    ).map(e => [e.x, e.y]);

    const expectedNorth = [
        [21, 19], [21, 20], [22, 19], [22, 20], [23, 20],
    ];

    test(
        "Looking north, obstructed",
        () => {
            Assert.deepEquals(expectedNorth.sort(), lookingNorth.sort());
        },
        renderGameMapContext(testMap, lookingNorth, "fov", northData)
    );

    // East
    const eastData = {
        x: 15,
        y: 23,
        direction: 1,
        visionDistance: 80,
    };
    const lookingEast = testMap.seeFrom(
        eastData.x,
        eastData.y,
        eastData.direction,
        eastData.visionDistance
    ).map(e => [e.x, e.y]);
    const expectedEast = [
        [16, 22], [16, 23], [16, 24], [17, 21], [17, 22], [17, 23], [17, 24],
        [18, 20], [18, 21], [18, 22], [18, 23], [18, 24], [19, 19], [19, 20],
        [19, 21], [19, 22], [19, 23], [20, 20], [20, 21],
    ];

    test(
        "Looking east, obstructed",
        () => {
            Assert.deepEquals(expectedEast.sort(), lookingEast.sort());
        },
        renderGameMapContext(testMap, lookingEast, "fov", eastData)
    );

    // South
    const southData = {
        x: 16,
        y: 4,
        direction: 2,
        visionDistance: 6,
    };
    const lookingSouth = testMap.seeFrom(
        southData.x,
        southData.y,
        southData.direction,
        southData.visionDistance
    ).map(e => [e.x, e.y]);
    const expectedSouth = [
        [12,  8], [13,  7], [13,  8], [14,  6], [14,  7], [14,  8], [15,  5],
        [15,  6], [15,  7], [15,  8], [15,  9], [16,  5], [16,  6], [16,  7],
        [16,  8], [16,  9], [17, 10], [17,  5], [17,  6], [17,  7], [17,  8],
        [17,  9], [18, 10], [18,  6], [18,  7], [18,  8], [18,  9], [19,  7],
        [19,  8], [19,  9], [20,  8], [20,  9],
    ];

    test(
        "Looking south, obstructed",
        () => {
            Assert.deepEquals(expectedSouth.sort(), lookingSouth.sort());
        },
        renderGameMapContext(testMap, lookingSouth, "fov", southData)
    );

    // West
    const westData = {
        x: 32,
        y: 25,
        direction: 3,
        visionDistance: 50,
    };
    const lookingWest = testMap.seeFrom(
        westData.x,
        westData.y,
        westData.direction,
        westData.visionDistance
    ).map(e => [e.x, e.y]);
    const expectedWest = [
        [11, 39], [12, 38], [12, 39], [13, 38], [13, 39], [14, 36], [14, 37],
        [14, 38], [14, 39], [15, 36], [15, 37], [15, 38], [15, 39], [16, 35],
        [16, 36], [16, 37], [16, 38], [16, 39], [17, 35], [17, 36], [17, 37],
        [17, 38], [17, 39], [18, 34], [18, 35], [18, 36], [18, 37], [18, 38],
        [18, 39], [19, 33], [19, 34], [19, 35], [19, 36], [19, 37], [19, 38],
        [20, 13], [20, 33], [20, 34], [20, 35], [20, 36], [20, 37], [21, 14],
        [21, 15], [21, 16], [21, 17], [21, 18], [21, 32], [21, 33], [21, 34],
        [21, 35], [21, 36], [22, 15], [22, 16], [22, 17], [22, 18], [22, 19],
        [22, 31], [22, 32], [22, 33], [22, 34], [22, 35], [23, 16], [23, 17],
        [23, 18], [23, 19], [23, 20], [23, 30], [23, 31], [23, 32], [23, 33],
        [23, 34], [24, 17], [24, 18], [24, 19], [24, 20], [24, 21], [24, 29],
        [24, 30], [24, 31], [24, 32], [24, 33], [25, 18], [25, 19], [25, 20],
        [25, 21], [25, 22], [25, 28], [25, 29], [25, 30], [25, 31], [25, 32],
        [26, 19], [26, 20], [26, 21], [26, 22], [26, 23], [26, 24], [26, 25],
        [26, 26], [26, 27], [26, 28], [26, 29], [26, 30], [26, 31], [27, 20],
        [27, 21], [27, 22], [27, 23], [27, 24], [27, 25], [27, 26], [27, 27],
        [27, 28], [27, 29], [27, 30], [28, 21], [28, 22], [28, 23], [28, 24],
        [28, 25], [28, 26], [28, 27], [28, 28], [28, 29], [29, 22], [29, 23],
        [29, 24], [29, 25], [29, 26], [29, 27], [29, 28], [30, 23], [30, 24],
        [30, 25], [30, 26], [30, 27], [31, 24], [31, 25], [31, 26],
    ];

    test(
        "Looking west, obstructed",
        () => {
            Assert.deepEquals(expectedWest.sort(), lookingWest.sort());
        },
        renderGameMapContext(testMap, lookingWest, "fov", westData)
    );
}

// Tests different field of view levels
function GameMap_fieldOfVisionLevels()
{
    const testMap = new GameMap(50, 40);
    testMap.fill(0, 0, testMap.width - 1, testMap.height - 1, "wall");
    testMap.fill(1, 1, testMap.width - 1, testMap.height - 1, "floor");

    // North
    const northData = {
        x: 18,
        y: 38,
        direction: 0,
        visionDistance: 16,
        fov: 12,
    };
    const lookingNorth = testMap.seeFrom(
        northData.x,
        northData.y,
        northData.direction,
        northData.visionDistance,
        northData.fov
    ).map(e => [e.x, e.y]);
    const expectedNorth = [
        [16, 22], [16, 23], [17, 22], [17, 23], [17, 24], [17, 25], [17, 26],
        [17, 27], [17, 28], [17, 29], [17, 30], [17, 31], [17, 32], [17, 33],
        [18, 22], [18, 23], [18, 24], [18, 25], [18, 26], [18, 27], [18, 28],
        [18, 29], [18, 30], [18, 31], [18, 32], [18, 33], [18, 34], [18, 35],
        [18, 36], [18, 37], [19, 22], [19, 23], [19, 24], [19, 25], [19, 26],
        [19, 27], [19, 28], [19, 29], [19, 30], [19, 31], [19, 32], [19, 33],
        [20, 22], [20, 23],
    ];

    test(
        `Looking north, FOV of ${northData.fov} degrees`,
        () => {
            Assert.deepEquals(expectedNorth.sort(), lookingNorth.sort());
        },
        renderGameMapContext(testMap, lookingNorth, "fov", northData)
    );

    // East
    const eastData = {
        x: 3,
        y: 17,
        direction: 1,
        visionDistance: 22,
        fov: 180,
    };
    const lookingEast = testMap.seeFrom(
        eastData.x,
        eastData.y,
        eastData.direction,
        eastData.visionDistance,
        eastData.fov
    ).map(e => [e.x, e.y]);
    const expectedEast = [
        [10,  0], [10,  1], [10, 10], [10, 11], [10, 12], [10, 13], [10, 14],
        [10, 15], [10, 16], [10, 17], [10, 18], [10, 19], [10,  2], [10, 20],
        [10, 21], [10, 22], [10, 23], [10, 24], [10, 25], [10, 26], [10, 27],
        [10, 28], [10, 29], [10,  3], [10, 30], [10, 31], [10, 32], [10, 33],
        [10, 34], [10, 35], [10, 36], [10, 37], [10, 38], [10,  4], [10,  5],
        [10,  6], [10,  7], [10,  8], [10,  9], [11,  0], [11,  1], [11, 10],
        [11, 11], [11, 12], [11, 13], [11, 14], [11, 15], [11, 16], [11, 17],
        [11, 18], [11, 19], [11,  2], [11, 20], [11, 21], [11, 22], [11, 23],
        [11, 24], [11, 25], [11, 26], [11, 27], [11, 28], [11, 29], [11,  3],
        [11, 30], [11, 31], [11, 32], [11, 33], [11, 34], [11, 35], [11, 36],
        [11, 37], [11, 38], [11,  4], [11,  5], [11,  6], [11,  7], [11,  8],
        [11,  9], [12,  0], [12,  1], [12, 10], [12, 11], [12, 12], [12, 13],
        [12, 14], [12, 15], [12, 16], [12, 17], [12, 18], [12, 19], [12,  2],
        [12, 20], [12, 21], [12, 22], [12, 23], [12, 24], [12, 25], [12, 26],
        [12, 27], [12, 28], [12, 29], [12,  3], [12, 30], [12, 31], [12, 32],
        [12, 33], [12, 34], [12, 35], [12, 36], [12, 37], [12,  4], [12,  5],
        [12,  6], [12,  7], [12,  8], [12,  9], [13,  0], [13,  1], [13, 10],
        [13, 11], [13, 12], [13, 13], [13, 14], [13, 15], [13, 16], [13, 17],
        [13, 18], [13, 19], [13,  2], [13, 20], [13, 21], [13, 22], [13, 23],
        [13, 24], [13, 25], [13, 26], [13, 27], [13, 28], [13, 29], [13,  3],
        [13, 30], [13, 31], [13, 32], [13, 33], [13, 34], [13, 35], [13, 36],
        [13, 37], [13,  4], [13,  5], [13,  6], [13,  7], [13,  8], [13,  9],
        [14,  0], [14,  1], [14, 10], [14, 11], [14, 12], [14, 13], [14, 14],
        [14, 15], [14, 16], [14, 17], [14, 18], [14, 19], [14,  2], [14, 20],
        [14, 21], [14, 22], [14, 23], [14, 24], [14, 25], [14, 26], [14, 27],
        [14, 28], [14, 29], [14,  3], [14, 30], [14, 31], [14, 32], [14, 33],
        [14, 34], [14, 35], [14, 36], [14,  4], [14,  5], [14,  6], [14,  7],
        [14,  8], [14,  9], [15,  0], [15,  1], [15, 10], [15, 11], [15, 12],
        [15, 13], [15, 14], [15, 15], [15, 16], [15, 17], [15, 18], [15, 19],
        [15,  2], [15, 20], [15, 21], [15, 22], [15, 23], [15, 24], [15, 25],
        [15, 26], [15, 27], [15, 28], [15, 29], [15,  3], [15, 30], [15, 31],
        [15, 32], [15, 33], [15, 34], [15, 35], [15, 36], [15,  4], [15,  5],
        [15,  6], [15,  7], [15,  8], [15,  9], [16,  0], [16,  1], [16, 10],
        [16, 11], [16, 12], [16, 13], [16, 14], [16, 15], [16, 16], [16, 17],
        [16, 18], [16, 19], [16,  2], [16, 20], [16, 21], [16, 22], [16, 23],
        [16, 24], [16, 25], [16, 26], [16, 27], [16, 28], [16, 29], [16,  3],
        [16, 30], [16, 31], [16, 32], [16, 33], [16, 34], [16, 35], [16,  4],
        [16,  5], [16,  6], [16,  7], [16,  8], [16,  9], [17,  0], [17,  1],
        [17, 10], [17, 11], [17, 12], [17, 13], [17, 14], [17, 15], [17, 16],
        [17, 17], [17, 18], [17, 19], [17,  2], [17, 20], [17, 21], [17, 22],
        [17, 23], [17, 24], [17, 25], [17, 26], [17, 27], [17, 28], [17, 29],
        [17,  3], [17, 30], [17, 31], [17, 32], [17, 33], [17, 34], [17,  4],
        [17,  5], [17,  6], [17,  7], [17,  8], [17,  9], [18,  1], [18, 10],
        [18, 11], [18, 12], [18, 13], [18, 14], [18, 15], [18, 16], [18, 17],
        [18, 18], [18, 19], [18,  2], [18, 20], [18, 21], [18, 22], [18, 23],
        [18, 24], [18, 25], [18, 26], [18, 27], [18, 28], [18, 29], [18,  3],
        [18, 30], [18, 31], [18, 32], [18, 33], [18,  4], [18,  5], [18,  6],
        [18,  7], [18,  8], [18,  9], [19,  1], [19, 10], [19, 11], [19, 12],
        [19, 13], [19, 14], [19, 15], [19, 16], [19, 17], [19, 18], [19, 19],
        [19,  2], [19, 20], [19, 21], [19, 22], [19, 23], [19, 24], [19, 25],
        [19, 26], [19, 27], [19, 28], [19, 29], [19,  3], [19, 30], [19, 31],
        [19, 32], [19, 33], [19,  4], [19,  5], [19,  6], [19,  7], [19,  8],
        [19,  9], [20, 10], [20, 11], [20, 12], [20, 13], [20, 14], [20, 15],
        [20, 16], [20, 17], [20, 18], [20, 19], [20, 20], [20, 21], [20, 22],
        [20, 23], [20, 24], [20, 25], [20, 26], [20, 27], [20, 28], [20, 29],
        [20,  3], [20, 30], [20, 31], [20,  4], [20,  5], [20,  6], [20,  7],
        [20,  8], [20,  9], [21, 10], [21, 11], [21, 12], [21, 13], [21, 14],
        [21, 15], [21, 16], [21, 17], [21, 18], [21, 19], [21, 20], [21, 21],
        [21, 22], [21, 23], [21, 24], [21, 25], [21, 26], [21, 27], [21, 28],
        [21, 29], [21, 30], [21,  4], [21,  5], [21,  6], [21,  7], [21,  8],
        [21,  9], [22, 10], [22, 11], [22, 12], [22, 13], [22, 14], [22, 15],
        [22, 16], [22, 17], [22, 18], [22, 19], [22, 20], [22, 21], [22, 22],
        [22, 23], [22, 24], [22, 25], [22, 26], [22, 27], [22, 28], [22, 29],
        [22,  5], [22,  6], [22,  7], [22,  8], [22,  9], [23, 10], [23, 11],
        [23, 12], [23, 13], [23, 14], [23, 15], [23, 16], [23, 17], [23, 18],
        [23, 19], [23, 20], [23, 21], [23, 22], [23, 23], [23, 24], [23, 25],
        [23, 26], [23, 27], [23,  7], [23,  8], [23,  9], [24, 10], [24, 11],
        [24, 12], [24, 13], [24, 14], [24, 15], [24, 16], [24, 17], [24, 18],
        [24, 19], [24, 20], [24, 21], [24, 22], [24, 23], [24, 24], [24, 25],
        [24,  9], [25, 12], [25, 13], [25, 14], [25, 15], [25, 16], [25, 17],
        [25, 18], [25, 19], [25, 20], [25, 21], [25, 22], [ 3,  0], [ 3,  1],
        [ 3, 10], [ 3, 11], [ 3, 12], [ 3, 13], [ 3, 14], [ 3, 15], [ 3, 16],
        [ 3, 18], [ 3, 19], [ 3,  2], [ 3, 20], [ 3, 21], [ 3, 22], [ 3, 23],
        [ 3, 24], [ 3, 25], [ 3, 26], [ 3, 27], [ 3, 28], [ 3, 29], [ 3,  3],
        [ 3, 30], [ 3, 31], [ 3, 32], [ 3, 33], [ 3, 34], [ 3, 35], [ 3, 36],
        [ 3, 37], [ 3, 38], [ 3, 39], [ 3,  4], [ 3,  5], [ 3,  6], [ 3,  7],
        [ 3,  8], [ 3,  9], [ 4,  0], [ 4,  1], [ 4, 10], [ 4, 11], [ 4, 12],
        [ 4, 13], [ 4, 14], [ 4, 15], [ 4, 16], [ 4, 17], [ 4, 18], [ 4, 19],
        [ 4,  2], [ 4, 20], [ 4, 21], [ 4, 22], [ 4, 23], [ 4, 24], [ 4, 25],
        [ 4, 26], [ 4, 27], [ 4, 28], [ 4, 29], [ 4,  3], [ 4, 30], [ 4, 31],
        [ 4, 32], [ 4, 33], [ 4, 34], [ 4, 35], [ 4, 36], [ 4, 37], [ 4, 38],
        [ 4, 39], [ 4,  4], [ 4,  5], [ 4,  6], [ 4,  7], [ 4,  8], [ 4,  9],
        [ 5,  0], [ 5,  1], [ 5, 10], [ 5, 11], [ 5, 12], [ 5, 13], [ 5, 14],
        [ 5, 15], [ 5, 16], [ 5, 17], [ 5, 18], [ 5, 19], [ 5,  2], [ 5, 20],
        [ 5, 21], [ 5, 22], [ 5, 23], [ 5, 24], [ 5, 25], [ 5, 26], [ 5, 27],
        [ 5, 28], [ 5, 29], [ 5,  3], [ 5, 30], [ 5, 31], [ 5, 32], [ 5, 33],
        [ 5, 34], [ 5, 35], [ 5, 36], [ 5, 37], [ 5, 38], [ 5, 39], [ 5,  4],
        [ 5,  5], [ 5,  6], [ 5,  7], [ 5,  8], [ 5,  9], [ 6,  0], [ 6,  1],
        [ 6, 10], [ 6, 11], [ 6, 12], [ 6, 13], [ 6, 14], [ 6, 15], [ 6, 16],
        [ 6, 17], [ 6, 18], [ 6, 19], [ 6,  2], [ 6, 20], [ 6, 21], [ 6, 22],
        [ 6, 23], [ 6, 24], [ 6, 25], [ 6, 26], [ 6, 27], [ 6, 28], [ 6, 29],
        [ 6,  3], [ 6, 30], [ 6, 31], [ 6, 32], [ 6, 33], [ 6, 34], [ 6, 35],
        [ 6, 36], [ 6, 37], [ 6, 38], [ 6, 39], [ 6,  4], [ 6,  5], [ 6,  6],
        [ 6,  7], [ 6,  8], [ 6,  9], [ 7,  0], [ 7,  1], [ 7, 10], [ 7, 11],
        [ 7, 12], [ 7, 13], [ 7, 14], [ 7, 15], [ 7, 16], [ 7, 17], [ 7, 18],
        [ 7, 19], [ 7,  2], [ 7, 20], [ 7, 21], [ 7, 22], [ 7, 23], [ 7, 24],
        [ 7, 25], [ 7, 26], [ 7, 27], [ 7, 28], [ 7, 29], [ 7,  3], [ 7, 30],
        [ 7, 31], [ 7, 32], [ 7, 33], [ 7, 34], [ 7, 35], [ 7, 36], [ 7, 37],
        [ 7, 38], [ 7, 39], [ 7,  4], [ 7,  5], [ 7,  6], [ 7,  7], [ 7,  8],
        [ 7,  9], [ 8,  0], [ 8,  1], [ 8, 10], [ 8, 11], [ 8, 12], [ 8, 13],
        [ 8, 14], [ 8, 15], [ 8, 16], [ 8, 17], [ 8, 18], [ 8, 19], [ 8,  2],
        [ 8, 20], [ 8, 21], [ 8, 22], [ 8, 23], [ 8, 24], [ 8, 25], [ 8, 26],
        [ 8, 27], [ 8, 28], [ 8, 29], [ 8,  3], [ 8, 30], [ 8, 31], [ 8, 32],
        [ 8, 33], [ 8, 34], [ 8, 35], [ 8, 36], [ 8, 37], [ 8, 38], [ 8, 39],
        [ 8,  4], [ 8,  5], [ 8,  6], [ 8,  7], [ 8,  8], [ 8,  9], [ 9,  0],
        [ 9,  1], [ 9, 10], [ 9, 11], [ 9, 12], [ 9, 13], [ 9, 14], [ 9, 15],
        [ 9, 16], [ 9, 17], [ 9, 18], [ 9, 19], [ 9,  2], [ 9, 20], [ 9, 21],
        [ 9, 22], [ 9, 23], [ 9, 24], [ 9, 25], [ 9, 26], [ 9, 27], [ 9, 28],
        [ 9, 29], [ 9,  3], [ 9, 30], [ 9, 31], [ 9, 32], [ 9, 33], [ 9, 34],
        [ 9, 35], [ 9, 36], [ 9, 37], [ 9, 38], [ 9,  4], [ 9,  5], [ 9,  6],
        [ 9,  7], [ 9,  8], [ 9,  9],
    ];

    test(
        `Looking east, FOV of ${eastData.fov} degrees`,
        () => {
            Assert.deepEquals(expectedEast.sort(), lookingEast.sort());
        },
        renderGameMapContext(testMap, lookingEast, "fov", eastData)
    );

    // South
    const southData = {
        x: 16,
        y: 4,
        direction: 2,
        visionDistance: 26,
        fov: 2,
    };
    const lookingSouth = testMap.seeFrom(
        southData.x,
        southData.y,
        southData.direction,
        southData.visionDistance,
        southData.fov
    ).map(e => [e.x, e.y]);
    const expectedSouth = [
        [16, 10], [16, 11], [16, 12], [16, 13], [16, 14], [16, 15], [16, 16],
        [16, 17], [16, 18], [16, 19], [16, 20], [16, 21], [16, 22], [16, 23],
        [16, 24], [16, 25], [16, 26], [16, 27], [16, 28], [16, 29], [16, 30],
        [16,  5], [16,  6], [16,  7], [16,  8], [16,  9],
    ];

    test(
        `Looking south, FOV of ${southData.fov} degrees`,
        () => {
            Assert.deepEquals(expectedSouth.sort(), lookingSouth.sort());
        },
        renderGameMapContext(testMap, lookingSouth, "fov", southData)
    );

    // West
    const westData = {
        x: 17,
        y: 15,
        direction: 3,
        visionDistance: 10,
        fov: 300,
    };
    const lookingWest = testMap.seeFrom(
        westData.x,
        westData.y,
        westData.direction,
        westData.visionDistance,
        westData.fov
    ).map(e => [e.x, e.y]);
    const expectedWest = [
        [10, 10], [10, 11], [10, 12], [10, 13], [10, 14], [10, 15], [10, 16],
        [10, 17], [10, 18], [10, 19], [10, 20], [10, 21], [10, 22], [10, 23],
        [10,  7], [10,  8], [10,  9], [11, 10], [11, 11], [11, 12], [11, 13],
        [11, 14], [11, 15], [11, 16], [11, 17], [11, 18], [11, 19], [11, 20],
        [11, 21], [11, 22], [11, 23], [11,  7], [11,  8], [11,  9], [12, 10],
        [12, 11], [12, 12], [12, 13], [12, 14], [12, 15], [12, 16], [12, 17],
        [12, 18], [12, 19], [12, 20], [12, 21], [12, 22], [12, 23], [12, 24],
        [12,  6], [12,  7], [12,  8], [12,  9], [13, 10], [13, 11], [13, 12],
        [13, 13], [13, 14], [13, 15], [13, 16], [13, 17], [13, 18], [13, 19],
        [13, 20], [13, 21], [13, 22], [13, 23], [13, 24], [13,  6], [13,  7],
        [13,  8], [13,  9], [14, 10], [14, 11], [14, 12], [14, 13], [14, 14],
        [14, 15], [14, 16], [14, 17], [14, 18], [14, 19], [14, 20], [14, 21],
        [14, 22], [14, 23], [14, 24], [14, 25], [14,  5], [14,  6], [14,  7],
        [14,  8], [14,  9], [15, 10], [15, 11], [15, 12], [15, 13], [15, 14],
        [15, 15], [15, 16], [15, 17], [15, 18], [15, 19], [15, 20], [15, 21],
        [15, 22], [15, 23], [15, 24], [15, 25], [15,  5], [15,  6], [15,  7],
        [15,  8], [15,  9], [16, 10], [16, 11], [16, 12], [16, 13], [16, 14],
        [16, 15], [16, 16], [16, 17], [16, 18], [16, 19], [16, 20], [16, 21],
        [16, 22], [16, 23], [16, 24], [16, 25], [16,  5], [16,  6], [16,  7],
        [16,  8], [16,  9], [17, 10], [17, 11], [17, 12], [17, 13], [17, 14],
        [17, 16], [17, 17], [17, 18], [17, 19], [17, 20], [17, 21], [17, 22],
        [17, 23], [17, 24], [17, 25], [17,  5], [17,  6], [17,  7], [17,  8],
        [17,  9], [18, 10], [18, 11], [18, 12], [18, 13], [18, 14], [18, 15],
        [18, 16], [18, 17], [18, 18], [18, 19], [18, 20], [18, 21], [18, 22],
        [18, 23], [18, 24], [18, 25], [18,  5], [18,  6], [18,  7], [18,  8],
        [18,  9], [19, 10], [19, 11], [19, 12], [19, 13], [19, 14], [19, 16],
        [19, 17], [19, 18], [19, 19], [19, 20], [19, 21], [19, 22], [19, 23],
        [19, 24], [19, 25], [19,  5], [19,  6], [19,  7], [19,  8], [19,  9],
        [20, 10], [20, 11], [20, 12], [20, 13], [20, 17], [20, 18], [20, 19],
        [20, 20], [20, 21], [20, 22], [20, 23], [20, 24], [20, 25], [20,  5],
        [20,  6], [20,  7], [20,  8], [20,  9], [21, 10], [21, 11], [21, 12],
        [21, 18], [21, 19], [21, 20], [21, 21], [21, 22], [21, 23], [21, 24],
        [21,  6], [21,  7], [21,  8], [21,  9], [22, 10], [22, 11], [22, 12],
        [22, 18], [22, 19], [22, 20], [22, 21], [22, 22], [22, 23], [22, 24],
        [22,  6], [22,  7], [22,  8], [22,  9], [23, 10], [23, 11], [23, 19],
        [23, 20], [23, 21], [23, 22], [23, 23], [23,  7], [23,  8], [23,  9],
        [24, 10], [24, 11], [24, 19], [24, 20], [24, 21], [24, 22], [24, 23],
        [24,  7], [24,  8], [24,  9], [25, 10], [25, 20], [25, 21], [25, 22],
        [25,  8], [25,  9], [26, 10], [26, 20], [ 7, 12], [ 7, 13], [ 7, 14],
        [ 7, 15], [ 7, 16], [ 7, 17], [ 7, 18], [ 8, 10], [ 8, 11], [ 8, 12],
        [ 8, 13], [ 8, 14], [ 8, 15], [ 8, 16], [ 8, 17], [ 8, 18], [ 8, 19],
        [ 8, 20], [ 9, 10], [ 9, 11], [ 9, 12], [ 9, 13], [ 9, 14], [ 9, 15],
        [ 9, 16], [ 9, 17], [ 9, 18], [ 9, 19], [ 9, 20], [ 9, 21], [ 9, 22],
        [ 9,  8], [ 9,  9],
    ];

    test(
        `Looking west, FOV of ${westData.fov} degrees`,
        () => {
            Assert.deepEquals(expectedWest.sort(), lookingWest.sort());
        },
        renderGameMapContext(testMap, lookingWest, "fov", westData)
    );
}

// Touching diagonal walls form a solid corner for every visibility system.
function GameMap_fieldOfVisionTouchingCorners()
{
    const testMap = new GameMap(7, 7);
    testMap.setCell(2, 2, "wall");
    testMap.setCell(3, 3, "wall");
    testMap.addEntity(
        { id: "behind-corner", isActive: true },
        4,
        1
    );

    const origin = { x: 1, y: 4 };
    const hiddenCoordinate = { x: 4, y: 1 };

    testMap.conceal();
    testMap.revealFieldOfView(origin.x, origin.y, 5);

    test(
        "Minimap visibility cannot pass between touching wall corners",
        () => Assert.isFalse(
            testMap.isExplored(hiddenCoordinate.x, hiddenCoordinate.y)
        )
    );

    const seenCoordinates = testMap.seeFrom(
        origin.x,
        origin.y,
        0,
        5,
        90
    );
    test(
        "Directional visibility cannot pass between touching wall corners",
        () => Assert.isFalse(seenCoordinates.some(coordinate =>
            coordinate.x === hiddenCoordinate.x &&
            coordinate.y === hiddenCoordinate.y
        ))
    );

    const seenEntities = testMap.seeEntitiesFrom(
        origin.x,
        origin.y,
        0,
        5,
        90
    );
    test(
        "Entities cannot see through touching wall corners",
        () => Assert.isFalse(seenEntities.some(entity =>
            entity.id === "behind-corner"
        ))
    );

    testMap.setCell(3, 3, "floor");
    testMap.conceal();
    testMap.revealFieldOfView(origin.x, origin.y, 5);

    test(
        "A diagonal sight line remains open when only one side is a wall",
        () => Assert.isTrue(
            testMap.isExplored(hiddenCoordinate.x, hiddenCoordinate.y)
        )
    );
}

function GameMap_lightingVisibility()
{
    const testMap = new GameMap(12, 7);
    for (let y = 0; y < testMap.height; y++) {
        for (let x = 0; x < testMap.width; x++) {
            testMap.updateCell(x, y, {
                ambientLight: { r: 0, g: 0, b: 0 },
            });
        }
    }

    const observer = { x: 1, y: 3 };
    const sightRange = 3;
    const sightSensitivity = 1;
    const distantTarget = { x: 8, y: 3 };

    for (let x = observer.x + 1; x <= distantTarget.x; x++) {
        testMap.updateCell(x, observer.y, {
            ambientLight: { r: 1, g: 1, b: 1 },
        });
    }
    testMap.revealFieldOfView(
        observer.x,
        observer.y,
        sightRange,
        sightSensitivity
    );

    test(
        "Continuous full lighting reveals beyond unassisted sight range",
        () => Assert.isTrue(testMap.isCurrentlyVisible(
            distantTarget.x,
            distantTarget.y
        ))
    );

    const openMap = new GameMap(25, 25);
    const openMapObserver = { x: 12, y: 12 };
    const coverageSightRange = 12;
    const expectedVisibleCells = [];
    openMap.revealFieldOfView(
        openMapObserver.x,
        openMapObserver.y,
        coverageSightRange,
        sightSensitivity
    );

    for (let y = 0; y < openMap.height; y++) {
        for (let x = 0; x < openMap.width; x++) {
            if (openMap.getSightVisibilityAt(
                openMapObserver.x,
                openMapObserver.y,
                x,
                y,
                coverageSightRange,
                sightSensitivity
            ) >= GameMap.visibilityThreshold) {
                expectedVisibleCells.push({ x, y });
            }
        }
    }

    test(
        "Full lighting has no isolated visibility gaps",
        () => Assert.isTrue(expectedVisibleCells.every(cell =>
            openMap.isCurrentlyVisible(cell.x, cell.y)
        ))
    );

    const wallStripMap = new GameMap(16, 12);
    const wallStripObserver = { x: 1, y: 8 };
    for (let y = 1; y <= 9; y++) {
        wallStripMap.setCell(0, y, "wall");
    }
    for (let x = 1; x <= 10; x++) {
        wallStripMap.setCell(x, 9, "wall");
    }
    wallStripMap.revealFieldOfView(
        wallStripObserver.x,
        wallStripObserver.y,
        6,
        sightSensitivity
    );
    const wallStripCoordinates = [
        ...Array.from({ length: 8 }, (_, index) => ({
            x: 0,
            y: index + 1,
        })),
        ...Array.from({ length: 10 }, (_, index) => ({
            x: index + 1,
            y: 9,
        })),
    ].filter(cell => wallStripMap.getSightVisibilityAt(
        wallStripObserver.x,
        wallStripObserver.y,
        cell.x,
        cell.y,
        6,
        sightSensitivity
    ) >= GameMap.visibilityThreshold);

    test(
        "Visible wall faces do not contain isolated blind spots",
        () => Assert.isTrue(wallStripCoordinates.every(cell =>
            wallStripMap.isCurrentlyVisible(cell.x, cell.y)
        ))
    );

    testMap.updateCell(distantTarget.x, distantTarget.y, {
        ambientLight: { r: 0.5, g: 0.5, b: 0.5 },
    });
    testMap.revealFieldOfView(
        observer.x,
        observer.y,
        sightRange,
        sightSensitivity
    );

    test(
        "Half lighting falls below the visibility threshold at long range",
        () => Assert.isFalse(testMap.isCurrentlyVisible(
            distantTarget.x,
            distantTarget.y
        ))
    );
    test(
        "Cells remain explored after leaving current visibility",
        () => Assert.isTrue(testMap.isExplored(
            distantTarget.x,
            distantTarget.y
        ))
    );

    const litEntity = { id: "lit-target", isActive: true };
    testMap.addEntity(litEntity, 7, 3);
    testMap.updateCell(7, 3, {
        ambientLight: { r: 1, g: 1, b: 1 },
    });

    const seenLitEntities = testMap.seeEntitiesFrom(
        observer.x,
        observer.y,
        1,
        sightRange,
        90,
        sightSensitivity
    );
    test(
        "Entity scanning uses target-cell lighting",
        () => Assert.isTrue(seenLitEntities.some(entity =>
            entity.id === litEntity.id
        ))
    );

    testMap.updateCell(7, 3, {
        ambientLight: { r: 0, g: 0, b: 0 },
    });
    const unseenDarkEntities = testMap.seeEntitiesFrom(
        observer.x,
        observer.y,
        1,
        sightRange,
        90,
        sightSensitivity
    );
    test(
        "A distant entity is hidden when its cell is dark",
        () => Assert.isFalse(unseenDarkEntities.some(entity =>
            entity.id === litEntity.id
        ))
    );

    const lightSource = {
        id: "light-source",
        isActive: true,
        environmentDynamics: [{
            light: {
                red: 255,
                green: 255,
                blue: 255,
                intensity: 1,
                radius: 8,
                softness: 1,
            },
        }],
    };
    testMap.addEntity(lightSource, observer.x, observer.y);
    testMap.revealFieldOfView(
        observer.x,
        observer.y,
        sightRange,
        sightSensitivity
    );

    test(
        "Dynamic lighting contributes to current visibility",
        () => Assert.isTrue(testMap.isCurrentlyVisible(7, 3))
    );

    const blindVisibility = testMap.getSightVisibilityAt(
        observer.x,
        observer.y,
        7,
        3,
        0,
        sightSensitivity
    );
    test(
        "Lighting does not override a sight range of zero",
        () => Assert.equals(0, blindVisibility)
    );

    const torchBearer = PartyMemberBuilder("Torch Bearer");
    torchBearer.traits.sightRange = 4;
    torchBearer.parent = { isHoldingTorch: true };
    test(
        "Holding a torch no longer modifies sight range",
        () => Assert.equals(
            4,
            torchBearer.getEffectiveTrait("sightRange")
        )
    );
}
