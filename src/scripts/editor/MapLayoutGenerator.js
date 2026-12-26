"use strict";

/** Deterministic editor-only generation. true is wall; false is floor. */
const MapLayoutGenerator = (() => {
    const minimumDimension = 5;
    const maximumDimension = 200;
    const minimumFloorPercent = 10;
    const maximumFloorPercent = 80;
    const directions = [{ x: 0, y: -1 }, { x: 1, y: 0 },
        { x: 0, y: 1 }, { x: -1, y: 0 }];
    const openAreaStyles = Object.freeze({
        "open-field": { label: "Open Field",
            description: "A broad field with sparse obstacle clusters." },
        "woodland-clearing": { label: "Woodland Clearing",
            description: "Irregular clusters surrounding connected clearings." },
        "town-square": { label: "Town Square",
            description: "A civic plaza, streets, and building footprints." },
        courtyard: { label: "Courtyard",
            description: "An enclosed court with gates and sparse features." },
        "grand-hall": { label: "Grand Hall",
            description: "A symmetric interior with an aisle and pillars." },
        arena: { label: "Arena",
            description: "A centered combat floor with edge obstacles." },
    });
    const townVariants = Object.freeze({ "central-plaza": "Central Plaza",
        crossroads: "Crossroads", marketplace: "Marketplace" });
    const registry = Object.freeze({
        empty: { label: "Empty",
            description: "An open floor enclosed by perimeter walls." },
        "agent-dungeon": { label: "Agent-based Dungeon",
            description: "An organic wandering-digger dungeon.",
            defaults: { floorPercent: 40 } },
        labyrinth: { label: "Labyrinth",
            description: "Maze passages, dead ends, and optional loops.",
            defaults: { corridorWidth: 1, braidPercent: 15 } },
        blocks: { label: "Blocks",
            description: "Broad lanes around rectangular obstacles.",
            defaults: { minimumBlockSize: 3, maximumBlockSize: 8,
                passageWidth: 2, blockDensity: 25 } },
        "rooms-corridors": { label: "Rooms and Corridors",
            description: "Discrete rooms linked by deliberate corridors.",
            defaults: { minimumRoomSize: 3, maximumRoomSize: 9,
                corridorWidth: 1 } },
        caverns: { label: "Caverns",
            description: "Irregular cellular-automata chambers.",
            defaults: { initialWallDensity: 45, smoothingIterations: 4,
                connectionWidth: 1 } },
        "open-areas": { label: "Open Areas",
            description: "Fields, settlements, courts, halls, and arenas.",
            defaults: { style: "open-field" }, styles: openAreaStyles },
        ruins: { label: "Ruins",
            description: "Broken room architecture with breached walls.",
            defaults: { deteriorationPercent: 25, openingFrequency: 35,
                minimumRoomSize: 3, maximumRoomSize: 9, corridorWidth: 1 } },
    });

    function hashSeed(seed) {
        let hash = 2166136261;
        for (const character of String(seed)) {
            hash ^= character.charCodeAt(0);
            hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
    }

    function createRandom(seed) {
        let state = hashSeed(seed);
        return () => {
            state += 0x6D2B79F5;
            let value = state;
            value = Math.imul(value ^ value >>> 15, value | 1);
            value ^= value + Math.imul(value ^ value >>> 7, value | 61);
            return ((value ^ value >>> 14) >>> 0) / 4294967296;
        };
    }

    function validateDimensions(options) {
        const width = Number(options.width);
        const height = Number(options.height);
        if (! Number.isInteger(width) || ! Number.isInteger(height) ||
            width < minimumDimension || height < minimumDimension ||
            width > maximumDimension || height > maximumDimension) {
            throw new RangeError(`Dimensions must be integers from ${
                minimumDimension} to ${maximumDimension}.`);
        }
        return { width, height };
    }

    function numberOption(options, name, fallback, minimum, maximum,
        integer = true) {
        const value = options[name] === undefined || options[name] === ""
            ? fallback : Number(options[name]);
        if (! Number.isFinite(value) || integer && ! Number.isInteger(value) ||
            value < minimum || value > maximum) {
            throw new RangeError(`${name} must be ${integer ? "an integer " : ""}` +
                `from ${minimum} to ${maximum}.`);
        }
        return value;
    }

    function validateAgentOptions(options) {
        const dimensions = validateDimensions(options);
        const floorPercent = numberOption(options, "floorPercent", 40,
            minimumFloorPercent, maximumFloorPercent, false);
        const targetFloorCount = Math.ceil(dimensions.width * dimensions.height *
            floorPercent / 100);
        const interior = (dimensions.width - 2) * (dimensions.height - 2);
        if (targetFloorCount > interior) {
            const maximum = Math.floor(interior * 100 /
                (dimensions.width * dimensions.height));
            throw new RangeError(`A ${dimensions.width} × ${dimensions.height} ` +
                `map can contain at most ${maximum}% floor while retaining ` +
                "its perimeter walls.");
        }
        return { ...dimensions, floorPercent, targetFloorCount };
    }

    function createGrid(width, height, wall = true) {
        return Array.from({ length: height }, () =>
            Array.from({ length: width }, () => wall));
    }
    const isInterior = (cells, x, y) => x > 0 && y > 0 &&
        x < cells[0].length - 1 && y < cells.length - 1;
    function setCell(cells, x, y, wall) {
        if (! isInterior(cells, x, y)) return false;
        const changed = cells[y][x] !== wall;
        cells[y][x] = wall;
        return changed;
    }
    function rectangle(cells, x, y, width, height, wall = false) {
        for (let row = y; row < y + height; ++row) {
            for (let column = x; column < x + width; ++column) {
                setCell(cells, column, row, wall);
            }
        }
    }
    function ellipse(cells, cx, cy, rx, ry, wall = false) {
        rx = Math.max(1, rx); ry = Math.max(1, ry);
        for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); ++y) {
            for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); ++x) {
                if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) {
                    setCell(cells, x, y, wall);
                }
            }
        }
    }
    function createRoundedMask(width, height) {
        const mask = createGrid(width, height, false);
        const cx = (width - 1) / 2;
        const cy = (height - 1) / 2;
        const rx = Math.max(1, (width - 3) / 2);
        const ry = Math.max(1, (height - 3) / 2);
        if (width <= 7 || height <= 7) {
            for (let y = 1; y < height - 1; ++y) {
                for (let x = 1; x < width - 1; ++x) mask[y][x] = true;
            }
            return mask;
        }
        for (let y = 1; y < height - 1; ++y) {
            const normalizedY = (y - cy) / ry;
            if (Math.abs(normalizedY) > 1) continue;
            const halfSpan = rx * Math.sqrt(1 - normalizedY ** 2);
            const left = Math.ceil(cx - halfSpan);
            const right = Math.floor(cx + halfSpan);
            if (right - left + 1 < 3) continue;
            for (let x = left; x <= right; ++x) mask[y][x] = true;
        }
        for (const x of [1, width - 2]) {
            const rows = [];
            for (let y = 1; y < height - 1; ++y) {
                if (mask[y][x]) rows.push(y);
            }
            if (rows.length === 1) mask[rows[0]][x] = false;
        }
        return mask;
    }
    function paintMask(cells, mask, wall = false) {
        for (let y = 1; y < cells.length - 1; ++y) {
            for (let x = 1; x < cells[0].length - 1; ++x) {
                if (mask[y]?.[x]) setCell(cells, x, y, wall);
            }
        }
    }
    function corridor(cells, first, second, width = 1, horizontal = true) {
        const before = Math.floor((width - 1) / 2);
        const after = Math.ceil((width - 1) / 2);
        const paint = (x, y) => rectangle(cells, x - before, y - before,
            before + after + 1, before + after + 1, false);
        let { x, y } = first;
        const moveX = () => { while (x !== second.x) {
            x += Math.sign(second.x - x); paint(x, y); } };
        const moveY = () => { while (y !== second.y) {
            y += Math.sign(second.y - y); paint(x, y); } };
        paint(x, y);
        if (horizontal) { moveX(); moveY(); } else { moveY(); moveX(); }
    }
    const randomInteger = (random, minimum, maximum) => maximum <= minimum
        ? minimum : minimum + Math.floor(random() * (maximum - minimum + 1));
    function shuffle(values, random) {
        for (let index = values.length - 1; index > 0; --index) {
            const other = Math.floor(random() * (index + 1));
            [values[index], values[other]] = [values[other], values[index]];
        }
        return values;
    }

    function floorComponents(cells) {
        const seen = createGrid(cells[0].length, cells.length, false);
        const components = [];
        for (let y = 1; y < cells.length - 1; ++y) {
            for (let x = 1; x < cells[0].length - 1; ++x) {
                if (cells[y][x] || seen[y][x]) continue;
                const queue = [{ x, y }];
                const component = [];
                seen[y][x] = true;
                for (let index = 0; index < queue.length; ++index) {
                    const point = queue[index];
                    component.push(point);
                    for (const direction of directions) {
                        const nx = point.x + direction.x;
                        const ny = point.y + direction.y;
                        if (isInterior(cells, nx, ny) && ! cells[ny][nx] &&
                            ! seen[ny][nx]) {
                            seen[ny][nx] = true; queue.push({ x: nx, y: ny });
                        }
                    }
                }
                components.push(component);
            }
        }
        return components.sort((a, b) => b.length - a.length);
    }
    function ensureConnected(cells, width = 1) {
        const components = floorComponents(cells);
        if (! components.length) {
            setCell(cells, Math.floor(cells[0].length / 2),
                Math.floor(cells.length / 2), false);
            return;
        }
        const anchor = components[0][Math.floor(components[0].length / 2)];
        for (const component of components.slice(1)) {
            const point = component.reduce((best, candidate) => {
                const distance = Math.abs(candidate.x - anchor.x) +
                    Math.abs(candidate.y - anchor.y);
                return ! best || distance < best.distance
                    ? { ...candidate, distance } : best;
            }, null);
            corridor(cells, point, anchor, width,
                (point.x + point.y) % 2 === 0);
        }
    }
    function perimeter(cells) {
        cells[0].fill(true); cells.at(-1).fill(true);
        for (const row of cells) { row[0] = true; row[row.length - 1] = true; }
    }
    function findEntrance(cells) {
        const cx = Math.floor(cells[0].length / 2);
        const cy = Math.floor(cells.length / 2);
        let best = null;
        for (let y = 1; y < cells.length - 1; ++y) {
            for (let x = 1; x < cells[0].length - 1; ++x) {
                if (cells[y][x]) continue;
                const distance = Math.abs(x - cx) + Math.abs(y - cy);
                if (! best || distance < best.distance) best = { x, y, distance };
            }
        }
        return best ? { x: best.x, y: best.y, direction: 0 } : null;
    }
    function finish(algorithm, seed, cells, metadata = {}, width = 1) {
        perimeter(cells); ensureConnected(cells, width); perimeter(cells);
        const floorCount = cells.reduce((total, row) => total +
            row.filter(cell => ! cell).length, 0);
        const entrance = findEntrance(cells);
        if (! entrance) throw new Error("The generator did not create a floor.");
        return { algorithm, seed, width: cells[0].length, height: cells.length,
            floorCount, actualFloorPercent: floorCount * 100 /
                (cells.length * cells[0].length), cells, entrance, ...metadata };
    }

    function generateAgentDungeon(options = {}) {
        const normalized = validateAgentOptions(options);
        const seed = String(options.seed ?? "default");
        const random = createRandom(seed);
        const cells = createGrid(normalized.width, normalized.height);
        const digger = { x: 1 + Math.floor(random() * (normalized.width - 2)),
            y: 1 + Math.floor(random() * (normalized.height - 2)),
            direction: Math.floor(random() * directions.length) };
        let floorCount = 0;
        let directionChancePercent = 5;
        let roomChancePercent = 5;
        const carve = (x, y) => {
            if (! isInterior(cells, x, y) || ! cells[y][x]) return false;
            cells[y][x] = false; ++floorCount; return true;
        };
        const turn = () => { digger.direction = Math.floor(
            random() * directions.length); };
        const move = () => {
            const direction = directions[digger.direction];
            const nx = digger.x + direction.x;
            const ny = digger.y + direction.y;
            if (! isInterior(cells, nx, ny)) { turn(); return; }
            digger.x = nx; digger.y = ny; carve(nx, ny);
        };
        const carveRoom = () => {
            const maxW = Math.min(7, normalized.width - 2);
            const maxH = Math.min(7, normalized.height - 2);
            const minW = Math.min(3, maxW);
            const minH = Math.min(3, maxH);
            const width = randomInteger(random, minW, maxW);
            const height = randomInteger(random, minH, maxH);
            const x = Math.floor(digger.x - width / 2);
            const y = Math.floor(digger.y - height / 2);
            for (let row = y; row < y + height; ++row) {
                for (let column = x; column < x + width; ++column) {
                    carve(column, row);
                }
            }
        };
        carve(digger.x, digger.y);
        const maximumIterations = normalized.width * normalized.height * 80;
        for (let iteration = 0; floorCount < normalized.targetFloorCount &&
            iteration < maximumIterations; ++iteration) {
            move();
            if (random() * 100 < directionChancePercent) {
                turn(); directionChancePercent = 0;
            } else directionChancePercent = Math.min(100,
                directionChancePercent + 5);
            if (random() * 100 < roomChancePercent) {
                carveRoom(); roomChancePercent = 0;
            } else roomChancePercent = Math.min(100, roomChancePercent + 5);
        }
        if (floorCount < normalized.targetFloorCount) {
            throw new Error("The generator could not reach the requested floor coverage.");
        }
        return { algorithm: "agent-dungeon", seed, width: normalized.width,
            height: normalized.height,
            requestedFloorPercent: normalized.floorPercent,
            actualFloorPercent: floorCount * 100 /
                (normalized.width * normalized.height), floorCount, cells,
            entrance: findEntrance(cells) };
    }

    function generateLabyrinth(options, size, random, seed) {
        const corridorWidth = numberOption(options, "corridorWidth", 1, 1, 3);
        const braidPercent = numberOption(options, "braidPercent", 15, 0, 100,
            false);
        const cells = createGrid(size.width, size.height);
        const pitch = corridorWidth + 1;
        const logicalWidth = Math.max(1, Math.floor(
            (size.width - 1) / pitch));
        const logicalHeight = Math.max(1, Math.floor(
            (size.height - 1) / pitch));
        const usedWidth = logicalWidth * corridorWidth + logicalWidth - 1;
        const usedHeight = logicalHeight * corridorWidth + logicalHeight - 1;
        const origin = {
            x: 1 + Math.floor((size.width - 2 - usedWidth) / 2),
            y: 1 + Math.floor((size.height - 2 - usedHeight) / 2),
        };
        const nodes = [];
        for (let y = 0; y < logicalHeight; ++y) {
            for (let x = 0; x < logicalWidth; ++x) nodes.push({ x, y });
        }
        const visited = new Set();
        const key = point => `${point.x},${point.y}`;
        const edgeKey = (first, second) => [key(first), key(second)].sort().join("|");
        const connections = new Set();
        const carveNode = point => rectangle(cells,
            origin.x + point.x * pitch, origin.y + point.y * pitch,
            corridorWidth, corridorWidth, false);
        const carveConnection = (first, second) => {
            const firstX = origin.x + first.x * pitch;
            const firstY = origin.y + first.y * pitch;
            if (first.x !== second.x) {
                rectangle(cells, Math.min(firstX,
                    origin.x + second.x * pitch) + corridorWidth,
                firstY, 1, corridorWidth, false);
            } else {
                rectangle(cells, firstX, Math.min(firstY,
                    origin.y + second.y * pitch) + corridorWidth,
                corridorWidth, 1, false);
            }
            connections.add(edgeKey(first, second));
        };
        const stack = [nodes[Math.floor(random() * nodes.length)]];
        carveNode(stack[0]);
        visited.add(key(stack[0]));
        while (stack.length) {
            const current = stack.at(-1);
            const candidates = shuffle(directions.map(direction => ({
                x: current.x + direction.x,
                y: current.y + direction.y,
            })).filter(point => point.x >= 0 && point.y >= 0 &&
                point.x < logicalWidth && point.y < logicalHeight &&
                ! visited.has(key(point))), random);
            if (! candidates.length) { stack.pop(); continue; }
            const next = candidates[0];
            carveConnection(current, next);
            carveNode(next);
            visited.add(key(next)); stack.push(next);
        }
        const neighbors = point => directions.map(direction => ({
            x: point.x + direction.x, y: point.y + direction.y,
        })).filter(candidate => candidate.x >= 0 && candidate.y >= 0 &&
            candidate.x < logicalWidth && candidate.y < logicalHeight);
        const deadEnds = nodes.filter(point => neighbors(point).filter(candidate =>
            connections.has(edgeKey(point, candidate))).length === 1);
        let braidedConnectionCount = 0;
        for (const point of shuffle(deadEnds, random)) {
            if (random() * 100 >= braidPercent) continue;
            const choices = shuffle(neighbors(point).filter(candidate =>
                ! connections.has(edgeKey(point, candidate))), random);
            if (choices[0]) {
                carveConnection(point, choices[0]);
                ++braidedConnectionCount;
            }
        }
        return finish("labyrinth", seed, cells, { corridorWidth, braidPercent,
            logicalWidth, logicalHeight, logicalConnectionCount: connections.size,
            braidedConnectionCount, mazeOrigin: origin, mazePitch: pitch });
    }

    function generateBlocks(options, size, random, seed) {
        const minimumBlockSize = numberOption(options, "minimumBlockSize", 3,
            1, 20);
        const maximumBlockSize = numberOption(options, "maximumBlockSize", 8,
            1, 40);
        if (minimumBlockSize > maximumBlockSize) throw new RangeError(
            "minimumBlockSize cannot exceed maximumBlockSize.");
        const passageWidth = numberOption(options, "passageWidth", 2, 1, 8);
        const blockDensity = numberOption(options, "blockDensity", 25, 0, 70,
            false);
        const cells = createGrid(size.width, size.height, false);
        perimeter(cells);
        const interiorArea = (size.width - 2) * (size.height - 2);
        const target = Math.floor(interiorArea * blockDensity / 100);
        const verticalLaneStart = Math.floor((size.width - passageWidth) / 2);
        const horizontalLaneStart = Math.floor((size.height - passageWidth) / 2);
        const verticalLaneEnd = verticalLaneStart + passageWidth;
        const horizontalLaneEnd = horizontalLaneStart + passageWidth;
        const intersectsLane = candidate =>
            candidate.x < verticalLaneStart + passageWidth &&
                candidate.x + candidate.width > verticalLaneStart ||
            candidate.y < horizontalLaneStart + passageWidth &&
                candidate.y + candidate.height > horizontalLaneStart;
        const candidates = [];
        for (let y = 2; y <= size.height - 3 - minimumBlockSize + 1; ++y) {
            for (let x = 2; x <= size.width - 3 - minimumBlockSize + 1; ++x) {
                if (x >= verticalLaneStart && x < verticalLaneEnd ||
                    y >= horizontalLaneStart && y < horizontalLaneEnd) continue;
                const zoneRight = x < verticalLaneStart
                    ? verticalLaneStart - 1 : size.width - 3;
                const zoneBottom = y < horizontalLaneStart
                    ? horizontalLaneStart - 1 : size.height - 3;
                const variation = Math.min(size.width, size.height) < 20 ? 1 :
                    maximumBlockSize;
                const fitWidth = Math.min(maximumBlockSize,
                    minimumBlockSize + variation, zoneRight - x + 1);
                const fitHeight = Math.min(maximumBlockSize,
                    minimumBlockSize + variation, zoneBottom - y + 1);
                if (fitWidth < minimumBlockSize || fitHeight < minimumBlockSize) {
                    continue;
                }
                candidates.push({ x, y,
                    width: randomInteger(random, minimumBlockSize, fitWidth),
                    height: randomInteger(random, minimumBlockSize, fitHeight) });
            }
        }
        shuffle(candidates, random);
        const blocks = [];
        let walls = 0;
        for (const candidate of candidates) {
            if (walls >= target || intersectsLane(candidate)) continue;
            const overlapsClearance = blocks.some(block =>
                candidate.x <= block.x + block.width - 1 + passageWidth &&
                candidate.x + candidate.width - 1 >= block.x - passageWidth &&
                candidate.y <= block.y + block.height - 1 + passageWidth &&
                candidate.y + candidate.height - 1 >= block.y - passageWidth);
            if (overlapsClearance) continue;
            blocks.push(candidate);
            for (let row = candidate.y;
                row < candidate.y + candidate.height; ++row) {
                for (let column = candidate.x;
                    column < candidate.x + candidate.width; ++column) {
                    if (setCell(cells, column, row, true)) ++walls;
                }
            }
        }
        return finish("blocks", seed, cells, { minimumBlockSize,
            maximumBlockSize, passageWidth, blockDensity,
            achievedBlockDensity: walls * 100 / interiorArea,
            blockCount: blocks.length, blocks }, 1);
    }

    function roomsCells(options, size, random) {
        const minimumRoomSize = numberOption(options, "minimumRoomSize", 3, 2, 20);
        const maximumRoomSize = numberOption(options, "maximumRoomSize", 9, 2, 40);
        if (minimumRoomSize > maximumRoomSize) throw new RangeError(
            "minimumRoomSize cannot exceed maximumRoomSize.");
        const corridorWidth = numberOption(options, "corridorWidth", 1, 1, 5);
        const cells = createGrid(size.width, size.height);
        const leaves = [{ x: 1, y: 1, width: size.width - 2,
            height: size.height - 2 }];
        const maximumLeaves = Math.min(256, Math.max(24,
            Math.ceil(size.width * size.height /
                Math.max(24, minimumRoomSize * minimumRoomSize * 3))));
        for (let index = 0; index < leaves.length &&
            leaves.length < maximumLeaves; ++index) {
            const leaf = leaves[index];
            const vertical = leaf.width > leaf.height ||
                leaf.width === leaf.height && random() < 0.5;
            const span = vertical ? leaf.width : leaf.height;
            if (span < minimumRoomSize * 2 + 3) continue;
            const split = randomInteger(random, minimumRoomSize + 1,
                span - minimumRoomSize - 1);
            leaves.splice(index, 1,
                vertical ? { ...leaf, width: split } : { ...leaf, height: split },
                vertical ? { ...leaf, x: leaf.x + split,
                    width: leaf.width - split } : { ...leaf, y: leaf.y + split,
                    height: leaf.height - split });
            --index;
        }
        const rooms = leaves.map(leaf => {
            const width = Math.max(1, Math.min(maximumRoomSize, leaf.width - 1,
                randomInteger(random, minimumRoomSize,
                    Math.max(minimumRoomSize, leaf.width - 1))));
            const height = Math.max(1, Math.min(maximumRoomSize, leaf.height - 1,
                randomInteger(random, minimumRoomSize,
                    Math.max(minimumRoomSize, leaf.height - 1))));
            const x = leaf.x + Math.floor((leaf.width - width) * random());
            const y = leaf.y + Math.floor((leaf.height - height) * random());
            rectangle(cells, x, y, width, height, false);
            return { center: { x: x + Math.floor(width / 2),
                y: y + Math.floor(height / 2) } };
        }).sort((a, b) => a.center.x + a.center.y -
            b.center.x - b.center.y);
        for (let index = 1; index < rooms.length; ++index) {
            corridor(cells, rooms[index - 1].center, rooms[index].center,
                corridorWidth, random() < 0.5);
        }
        return { cells, rooms, minimumRoomSize, maximumRoomSize, corridorWidth };
    }

    function generateRooms(options, size, random, seed) {
        const result = roomsCells(options, size, random);
        return finish("rooms-corridors", seed, result.cells, {
            minimumRoomSize: result.minimumRoomSize,
            maximumRoomSize: result.maximumRoomSize,
            corridorWidth: result.corridorWidth,
            roomCount: result.rooms.length }, result.corridorWidth);
    }

    function generateCaverns(options, size, random, seed) {
        const initialWallDensity = numberOption(options, "initialWallDensity", 45,
            0, 100, false);
        const smoothingIterations = numberOption(options, "smoothingIterations",
            4, 0, 10);
        const connectionWidth = numberOption(options, "connectionWidth", 1, 1, 4);
        let cells = createGrid(size.width, size.height);
        for (let y = 1; y < size.height - 1; ++y) {
            for (let x = 1; x < size.width - 1; ++x) {
                cells[y][x] = random() * 100 < initialWallDensity;
            }
        }
        for (let iteration = 0; iteration < smoothingIterations; ++iteration) {
            const next = createGrid(size.width, size.height);
            for (let y = 1; y < size.height - 1; ++y) {
                for (let x = 1; x < size.width - 1; ++x) {
                    let walls = 0;
                    for (let dy = -1; dy <= 1; ++dy) {
                        for (let dx = -1; dx <= 1; ++dx) {
                            if ((dx || dy) && cells[y + dy][x + dx]) ++walls;
                        }
                    }
                    next[y][x] = walls >= 5;
                }
            }
            cells = next;
        }
        return finish("caverns", seed, cells, { initialWallDensity,
            smoothingIterations, connectionWidth }, connectionWidth);
    }

    function scatterClusters(cells, random, density, clusterSize, reserved) {
        const target = Math.floor((cells[0].length - 2) * (cells.length - 2) *
            density / 100);
        let walls = 0;
        for (let attempt = 0; attempt < target * 6 + 20 && walls < target;
            ++attempt) {
            const x = randomInteger(random, 1, cells[0].length - 2);
            const y = randomInteger(random, 1, cells.length - 2);
            const radius = randomInteger(random, 0, clusterSize - 1);
            for (let dy = -radius; dy <= radius; ++dy) {
                for (let dx = -radius; dx <= radius; ++dx) {
                    if (dx * dx + dy * dy <= radius * radius + 1 &&
                        ! reserved(x + dx, y + dy) &&
                        setCell(cells, x + dx, y + dy, true)) ++walls;
                }
            }
        }
    }

    function scatterRectangles(cells, random, density, reserved) {
        const target = Math.floor((cells[0].length - 2) *
            (cells.length - 2) * density / 100);
        let walls = 0;
        const maximumAttempts = cells[0].length * cells.length * 2;
        for (let attempt = 0; attempt < maximumAttempts && walls < target;
            ++attempt) {
            const width = randomInteger(random, 2,
                Math.min(7, cells[0].length - 2));
            const height = randomInteger(random, 2,
                Math.min(6, cells.length - 2));
            const x = randomInteger(random, 1,
                Math.max(1, cells[0].length - width - 1));
            const y = randomInteger(random, 1,
                Math.max(1, cells.length - height - 1));
            let valid = true;
            for (let row = y - 1; row <= y + height && valid; ++row) {
                for (let column = x - 1; column <= x + width; ++column) {
                    if (reserved(column, row)) { valid = false; break; }
                }
            }
            if (! valid) continue;
            for (let row = y; row < y + height; ++row) {
                for (let column = x; column < x + width; ++column) {
                    if (setCell(cells, column, row, true)) ++walls;
                }
            }
        }
    }

    function generateOpenAreas(options, size, random, seed) {
        const style = options.style ?? "open-field";
        if (! Object.hasOwn(openAreaStyles, style)) {
            throw new RangeError(`Unknown Open Areas style: ${style}`);
        }
        const cells = createGrid(size.width, size.height, false);
        perimeter(cells);
        const center = { x: Math.floor(size.width / 2),
            y: Math.floor(size.height / 2) };
        const metadata = { style };
        if (style === "open-field") {
            const obstacleDensity = numberOption(options, "obstacleDensity", 6,
                0, 60, false);
            const clusterSize = numberOption(options, "clusterSize", 2, 1, 6);
            Object.assign(metadata, { obstacleDensity, clusterSize });
            scatterClusters(cells, random, obstacleDensity, clusterSize,
                (x, y) => Math.abs(x - center.x) <= 2 &&
                    Math.abs(y - center.y) <= 2);
        } else if (style === "woodland-clearing") {
            const obstacleDensity = numberOption(options, "obstacleDensity", 20,
                0, 65, false);
            const clearingSize = numberOption(options, "clearingSize", 5, 2, 20);
            const pathWidth = numberOption(options, "pathWidth", 2, 1, 6);
            Object.assign(metadata, { obstacleDensity, clearingSize, pathWidth });
            scatterClusters(cells, random, obstacleDensity, 4, () => false);
            ellipse(cells, center.x, center.y,
                Math.min(clearingSize, (size.width - 3) / 3),
                Math.min(clearingSize, (size.height - 3) / 3), false);
            corridor(cells, { x: 1, y: center.y }, center, pathWidth);
            corridor(cells, center, { x: size.width - 2, y: center.y }, pathWidth);
        } else if (style === "town-square") {
            const variant = options.variant ?? "central-plaza";
            if (! Object.hasOwn(townVariants, variant)) {
                throw new RangeError(`Unknown Town Square variant: ${variant}`);
            }
            const buildingDensity = numberOption(options, "buildingDensity", 25,
                0, 65, false);
            const streetWidth = numberOption(options, "streetWidth", 2, 1, 8);
            const plazaSize = numberOption(options, "plazaSize", 7, 3, 30);
            Object.assign(metadata, { variant, buildingDensity, streetWidth,
                plazaSize });
            const halfX = Math.min(Math.floor(plazaSize / 2),
                Math.max(1, Math.floor((size.width - 3) / 4)));
            const halfY = Math.min(Math.floor(plazaSize / 2),
                Math.max(1, Math.floor((size.height - 3) / 4)));
            const approachWidth = variant === "crossroads" ? streetWidth :
                Math.max(1, Math.ceil(streetWidth / 2));
            const inPlaza = (x, y) => Math.abs(x - center.x) <= halfX &&
                Math.abs(y - center.y) <= halfY;
            const inHorizontalStreet = (x, y, width = approachWidth) =>
                Math.abs(y - center.y) < width &&
                (variant === "crossroads" || x <= center.x - halfX ||
                    x >= center.x + halfX);
            const inVerticalStreet = (x, y, width = approachWidth) =>
                Math.abs(x - center.x) < width &&
                (variant === "crossroads" || y <= center.y - halfY ||
                    y >= center.y + halfY);
            const reserved = (x, y) => inPlaza(x, y) ||
                inHorizontalStreet(x, y) || inVerticalStreet(x, y);
            scatterRectangles(cells, random, buildingDensity, reserved);
            rectangle(cells, center.x - halfX, center.y - halfY,
                halfX * 2 + 1, halfY * 2 + 1, false);
            corridor(cells, { x: 1, y: center.y },
                { x: size.width - 2, y: center.y }, approachWidth);
            corridor(cells, { x: center.x, y: 1 },
                { x: center.x, y: size.height - 2 }, approachWidth);
            if (variant === "marketplace") {
                for (let y = center.y - halfY + 1; y < center.y + halfY; y += 3) {
                    for (let x = center.x - halfX + 1; x < center.x + halfX;
                        x += 3) {
                        if (Math.abs(x - center.x) > 1 &&
                            Math.abs(y - center.y) > 1) setCell(cells, x, y, true);
                    }
                }
            }
        } else if (style === "courtyard") {
            const courtSize = numberOption(options, "courtSize", 70, 30, 95,
                false);
            const pillarSpacing = numberOption(options, "pillarSpacing", 5, 2, 12);
            Object.assign(metadata, { courtSize, pillarSpacing });
            const width = Math.max(3, Math.floor((size.width - 2) * courtSize / 100));
            const height = Math.max(3, Math.floor((size.height - 2) * courtSize / 100));
            const left = center.x - Math.floor(width / 2);
            const top = center.y - Math.floor(height / 2);
            for (let x = left; x < left + width; ++x) {
                setCell(cells, x, top, true); setCell(cells, x, top + height - 1, true);
            }
            for (let y = top; y < top + height; ++y) {
                setCell(cells, left, y, true); setCell(cells, left + width - 1, y, true);
            }
            for (let offset = -1; offset <= 1; ++offset) {
                setCell(cells, center.x + offset, top, false);
                setCell(cells, center.x + offset, top + height - 1, false);
            }
            for (let x = left + pillarSpacing; x < left + width - 1;
                x += pillarSpacing) {
                setCell(cells, x, top + 2, true);
                setCell(cells, x, top + height - 3, true);
            }
        } else if (style === "grand-hall") {
            const aisleWidth = numberOption(options, "aisleWidth", 3, 1, 9);
            const pillarSpacing = numberOption(options, "pillarSpacing", 4, 2, 12);
            const sideAlcoves = options.sideAlcoves === undefined
                ? true : Boolean(options.sideAlcoves);
            Object.assign(metadata, { aisleWidth, pillarSpacing, sideAlcoves });
            const offset = Math.max(2, Math.floor(aisleWidth / 2) + 2);
            for (let y = 2; y < size.height - 2; y += pillarSpacing) {
                setCell(cells, center.x - offset, y, true);
                setCell(cells, center.x + offset, y, true);
            }
            corridor(cells, { x: center.x, y: 1 },
                { x: center.x, y: size.height - 2 }, aisleWidth);
            if (sideAlcoves && size.width >= 11) {
                for (let y = 3; y < size.height - 3; y += pillarSpacing * 2) {
                    rectangle(cells, 1, y, 2, 2, true);
                    rectangle(cells, size.width - 3, y, 2, 2, true);
                }
            }
        } else {
            const arenaShape = options.arenaShape ?? "rounded";
            if (! ["rounded", "rectangular"].includes(arenaShape)) {
                throw new RangeError(`Unknown Arena shape: ${arenaShape}`);
            }
            const centerClearance = numberOption(options, "centerClearance", 5,
                2, 30);
            const obstacleDensity = numberOption(options, "obstacleDensity", 5,
                0, 30, false);
            Object.assign(metadata, { arenaShape, centerClearance,
                obstacleDensity });
            cells.forEach(row => row.fill(true));
            const arenaMask = arenaShape === "rounded"
                ? createRoundedMask(size.width, size.height) : null;
            if (arenaMask) paintMask(cells, arenaMask, false);
            else rectangle(cells, 2, 2, size.width - 4, size.height - 4, false);
            scatterClusters(cells, random, obstacleDensity, 1,
                (x, y) => Math.abs(x - center.x) + Math.abs(y - center.y) <=
                    centerClearance);
            if (arenaMask) {
                const clearanceMask = createGrid(size.width, size.height, false);
                ellipse(clearanceMask, center.x, center.y,
                    Math.min(centerClearance, (size.width - 3) / 2),
                    Math.min(centerClearance, (size.height - 3) / 2), true);
                for (let y = 1; y < size.height - 1; ++y) {
                    for (let x = 1; x < size.width - 1; ++x) {
                        if (arenaMask[y][x] && clearanceMask[y][x]) {
                            setCell(cells, x, y, false);
                        }
                    }
                }
            } else ellipse(cells, center.x, center.y,
                Math.min(centerClearance, (size.width - 3) / 2),
                Math.min(centerClearance, (size.height - 3) / 2), false);
        }
        return finish("open-areas", seed, cells, metadata,
            metadata.pathWidth ?? metadata.streetWidth ?? 1);
    }

    function generateRuins(options, size, random, seed) {
        const deteriorationPercent = numberOption(options,
            "deteriorationPercent", 25, 0, 100, false);
        const openingFrequency = numberOption(options, "openingFrequency", 35,
            0, 100, false);
        const structure = roomsCells(options, size, random);
        const walls = [];
        for (let y = 1; y < size.height - 1; ++y) {
            for (let x = 1; x < size.width - 1; ++x) {
                if (structure.cells[y][x]) walls.push({ x, y });
            }
        }
        shuffle(walls, random);
        const count = Math.floor(walls.length * deteriorationPercent / 100);
        for (const point of walls.slice(0, count)) {
            if (random() * 100 <= openingFrequency ||
                (point.x + point.y) % 2 === 0) {
                structure.cells[point.y][point.x] = false;
            }
        }
        return finish("ruins", seed, structure.cells, { deteriorationPercent,
            openingFrequency, roomCount: structure.rooms.length },
        structure.corridorWidth);
    }

    function generate(options = {}) {
        const algorithm = options.algorithm ?? "agent-dungeon";
        if (! Object.hasOwn(registry, algorithm)) {
            throw new RangeError(`Unknown map algorithm: ${algorithm}`);
        }
        if (algorithm === "agent-dungeon") return generateAgentDungeon(options);
        const size = validateDimensions(options);
        const seed = String(options.seed ?? "default");
        if (algorithm === "empty") {
            return finish("empty", seed,
                createGrid(size.width, size.height, false));
        }
        const random = createRandom(seed);
        const handlers = { labyrinth: generateLabyrinth, blocks: generateBlocks,
            "rooms-corridors": generateRooms, caverns: generateCaverns,
            "open-areas": generateOpenAreas, ruins: generateRuins };
        return handlers[algorithm](options, size, random, seed);
    }

    return Object.freeze({ createRandom, createGrid, floorComponents, generate,
        generateAgentDungeon, registry, openAreaStyles, townVariants,
        limits: Object.freeze({ minimumDimension, maximumDimension,
            minimumFloorPercent, maximumFloorPercent }) });
})();

if (typeof module !== "undefined" && module.exports) {
    module.exports = MapLayoutGenerator;
}
